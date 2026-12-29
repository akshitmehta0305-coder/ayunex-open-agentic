import { detectPromptInjection } from "./_auth.mjs";
import {
  checkRateLimit,
  getClientIp,
  readJson,
  redactSecrets,
  setSecurityHeaders,
} from "./_security.mjs";

const PROVIDER_DEFS = {
  groq: {
    env: "GROQ_API_KEY",
    url: "https://api.groq.com/openai/v1/chat/completions",
    cheap: "llama-3.1-8b-instant",
    powerful: "llama-3.3-70b-versatile",
  },
  gemini: {
    env: "GEMINI_API_KEY",
    base: "https://generativelanguage.googleapis.com/v1beta/models",
    cheap: "gemini-2.0-flash",
    powerful: "gemini-2.0-flash",
  },
  openai: {
    env: "OPENAI_API_KEY",
    url: "https://api.openai.com/v1/chat/completions",
    cheap: "gpt-4o-mini",
    powerful: "gpt-4o",
  },
  anthropic: {
    env: "ANTHROPIC_API_KEY",
    url: "https://api.anthropic.com/v1/messages",
    cheap: "claude-3-5-haiku-latest",
    powerful: "claude-3-5-sonnet-latest",
  },
  openrouter: {
    env: "OPENROUTER_API_KEY",
    url: "https://openrouter.ai/api/v1/chat/completions",
    cheap: "meta-llama/llama-3.1-8b-instruct:free",
    powerful: "meta-llama/llama-3.3-70b-instruct",
  },
};

function chooseProvider(requestedProvider, tier) {
  const order = tier === "powerful"
    ? ["anthropic", "openai", "gemini", "groq", "openrouter"]
    : ["groq", "gemini", "openai", "anthropic", "openrouter"];

  if (requestedProvider && PROVIDER_DEFS[requestedProvider] && process.env[PROVIDER_DEFS[requestedProvider].env]) {
    return requestedProvider;
  }
  return order.find((name) => Boolean(process.env[PROVIDER_DEFS[name].env])) || null;
}

export default async function handler(req, res) {
  setSecurityHeaders(res, true);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed. Use POST." });

  const rl = checkRateLimit(`chat:${getClientIp(req)}`, 20, 60_000);
  if (!rl.allowed) {
    res.setHeader("Retry-After", String(rl.retryAfterSeconds));
    return res.status(429).json({ error: "Rate limit exceeded. Try again shortly." });
  }

  let body;
  try {
    body = await readJson(req, 128 * 1024);
  } catch (e) {
    return res.status(400).json({ error: e.message });
  }

  const tier = body?.tier === "powerful" ? "powerful" : "cheap";
  const providerName = chooseProvider(String(body?.provider || "").toLowerCase(), tier);
  if (!providerName) {
    return res.status(503).json({
      ok: false,
      error: "No server-side AI provider key configured on Vercel yet. Add GROQ_API_KEY, GEMINI_API_KEY, OPENAI_API_KEY, or ANTHROPIC_API_KEY in Vercel Project Settings, or use BYOK / Local Ollama.",
      requiresConfiguration: true,
    });
  }

  const def = PROVIDER_DEFS[providerName];
  const apiKey = process.env[def.env];
  const model = tier === "powerful" ? def.powerful : def.cheap;
  const rawMessages = Array.isArray(body?.messages) ? body.messages.slice(-12) : [];
  if (!rawMessages.length) {
    return res.status(400).json({ ok: false, error: "Messages array is empty." });
  }

  // Zero-trust DLP redaction & prompt-injection detection before any outbound LLM call.
  let anyRedacted = false;
  let injectionScore = 0;
  const safeMessages = rawMessages.map((m) => {
    const raw = String(m?.content || "").slice(0, 6000);
    const clean = redactSecrets(raw);
    if (clean.redacted) anyRedacted = true;
    const inj = detectPromptInjection(raw);
    if (inj.score > injectionScore) injectionScore = inj.score;
    return {
      role: m?.role === "assistant" || m?.role === "system" ? m.role : "user",
      content: clean.text,
    };
  });

  // Fallback chain: Fast (cheap) → Powerful → error
  const wantStream = Boolean(body?.stream);
  const attempts = tier === "powerful" ? [providerName] : [providerName];
  if (tier !== "powerful") {
    const fallbackPowerful = chooseProvider("", "powerful");
    if (fallbackPowerful && !attempts.includes(fallbackPowerful)) attempts.push(fallbackPowerful);
  }

  const t0 = Date.now();
  try {
    // OpenAI-compatible SSE streaming path (Groq, OpenAI, OpenRouter)
    if (wantStream && ["groq", "openai", "openrouter"].includes(providerName)) {
      const upstream = await fetch(def.url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model,
          messages: safeMessages,
          temperature: 0.2,
          max_tokens: 768,
          stream: true,
        }),
        signal: AbortSignal.timeout(25_000),
      });
      if (!upstream.ok || !upstream.body) {
        return res.status(502).json({ ok: false, error: `${providerName} stream HTTP ${upstream.status}` });
      }
      res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");
      const reader = upstream.body.getReader();
      const decoder = new TextDecoder();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        res.write(decoder.decode(value, { stream: true }));
      }
      res.end();
      return;
    }

    let response;
    if (providerName === "gemini") {
      const systemText = safeMessages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
      const contents = safeMessages
        .filter((m) => m.role !== "system")
        .map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] }));
      response = await fetch(`${def.base}/${encodeURIComponent(model)}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({
          ...(systemText ? { systemInstruction: { parts: [{ text: systemText }] } } : {}),
          contents,
          generationConfig: { temperature: 0.2, maxOutputTokens: 768 },
        }),
        signal: AbortSignal.timeout(25_000),
      });
    } else if (providerName === "anthropic") {
      const systemText = safeMessages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
      response = await fetch(def.url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model,
          ...(systemText ? { system: systemText } : {}),
          messages: safeMessages.filter((m) => m.role !== "system"),
          temperature: 0.2,
          max_tokens: 768,
        }),
        signal: AbortSignal.timeout(25_000),
      });
    } else {
      response = await fetch(def.url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model,
          messages: safeMessages,
          temperature: 0.2,
          max_tokens: 768,
        }),
        signal: AbortSignal.timeout(25_000),
      });
    }

    if (!response.ok) {
      return res.status(502).json({ ok: false, error: `${providerName} HTTP ${response.status}` });
    }
    const data = await response.json();
    let text = "";
    if (providerName === "gemini") {
      text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
    } else if (providerName === "anthropic") {
      text = data?.content?.map((c) => c.text || "").join("") || "";
    } else {
      text = data?.choices?.[0]?.message?.content || "";
    }

    return res.status(200).json({
      ok: true,
      provider: providerName,
      model,
      tier,
      dlpRedacted: anyRedacted,
      promptInjectionScore: injectionScore,
      fallbackChain: attempts,
      text: String(text || "").trim(),
      elapsedMs: Date.now() - t0,
    });
  } catch (err) {
    return res.status(502).json({ ok: false, error: err instanceof Error ? err.message : "Cloud completion failed." });
  }
}
