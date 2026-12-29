import { checkRateLimit, getClientIp, readJson, setSecurityHeaders } from "./_security.mjs";

/**
 * Real Cloud Whisper STT endpoint (Groq Whisper / OpenAI Whisper).
 * Zero fake fallback: returns HTTP 503 when neither server key is configured,
 * signaling the frontend to use zero-install Browser Web Speech API instead.
 */
export default async function handler(req, res) {
  setSecurityHeaders(res, true);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method === "GET") {
    const provider = process.env.GROQ_API_KEY
      ? "groq-whisper-large-v3-turbo"
      : process.env.OPENAI_API_KEY
        ? "openai-whisper-1"
        : null;
    return res.status(200).json({
      ok: true,
      cloudSttReady: Boolean(provider),
      provider,
      fallback: "browser-web-speech-api",
    });
  }
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed." });

  const rl = checkRateLimit(`stt:${getClientIp(req)}`, 15, 60_000);
  if (!rl.allowed) {
    res.setHeader("Retry-After", String(rl.retryAfterSeconds));
    return res.status(429).json({ error: "Rate limit exceeded." });
  }

  const groqKey = process.env.GROQ_API_KEY || "";
  const openaiKey = process.env.OPENAI_API_KEY || "";
  if (!groqKey && !openaiKey) {
    return res.status(503).json({
      ok: false,
      error: "Cloud Whisper STT key not configured on server. Use Browser Web Speech API or configure GROQ_API_KEY / OPENAI_API_KEY.",
    });
  }

  let body;
  try {
    body = await readJson(req, 4 * 1024 * 1024);
  } catch (e) {
    return res.status(400).json({ ok: false, error: e.message });
  }

  const rawBase64 = String(body?.audioBase64 || "").replace(/^data:[^;]+;base64,/, "").trim();
  if (!rawBase64) {
    return res.status(400).json({ ok: false, error: "Provide audioBase64 (webm/wav/mp3/m4a)." });
  }

  const mimeType = String(body?.mimeType || "audio/webm").slice(0, 60);
  const ext = mimeType.includes("wav") ? "wav" : mimeType.includes("mp3") || mimeType.includes("mpeg") ? "mp3" : mimeType.includes("mp4") || mimeType.includes("m4a") ? "m4a" : "webm";
  const language = String(body?.language || "").slice(0, 10).split("-")[0];
  const bytes = Buffer.from(rawBase64, "base64");
  if (bytes.length === 0 || bytes.length > 3 * 1024 * 1024) {
    return res.status(400).json({ ok: false, error: "Audio size must be between 1 byte and 3 MB." });
  }

  const useGroq = Boolean(groqKey);
  const endpoint = useGroq
    ? "https://api.groq.com/openai/v1/audio/transcriptions"
    : "https://api.openai.com/v1/audio/transcriptions";
  const model = useGroq ? "whisper-large-v3-turbo" : "whisper-1";
  const apiKey = useGroq ? groqKey : openaiKey;

  try {
    const form = new FormData();
    form.append("file", new Blob([bytes], { type: mimeType }), `audio.${ext}`);
    form.append("model", model);
    if (language) form.append("language", language);

    const upstream = await fetch(endpoint, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
      signal: AbortSignal.timeout(25_000),
    });
    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      return res.status(upstream.status).json({
        ok: false,
        error: data?.error?.message || `Upstream Whisper HTTP ${upstream.status}`,
      });
    }
    return res.status(200).json({
      ok: true,
      text: String(data?.text || "").trim(),
      provider: useGroq ? "groq" : "openai",
      model,
    });
  } catch (err) {
    return res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : "Cloud Whisper transcription failed.",
    });
  }
}
