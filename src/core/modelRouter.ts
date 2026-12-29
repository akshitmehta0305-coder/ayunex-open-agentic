import type { ProviderConfig, ProviderTelemetry, ProviderType } from "../types/agentic";
import { scanAndRedactInput, validateSafeUrl } from "./security";

export const DEFAULT_PROVIDERS: ProviderConfig[] = [
  {
    id: "ollama-local",
    name: "Ollama (Local CPU/GPU)",
    type: "ollama",
    baseUrl: "http://127.0.0.1:11434/v1",
    model: "llama3.2:1b",
    codingModel: "qwen2.5-coder:1.5b",
    visionModel: "moondream:latest",
    enabled: true,
    priority: 1,
    isLocal: true,
    supportsVision: true,
    requiresKey: false,
  },
  {
    id: "groq-cloud",
    name: "Groq Cloud",
    type: "groq",
    baseUrl: "https://api.groq.com/openai/v1",
    model: "llama-3.3-70b-versatile",
    codingModel: "llama-3.3-70b-versatile",
    enabled: true,
    priority: 2,
    isLocal: false,
    supportsVision: false,
    requiresKey: true,
  },
  {
    id: "gemini-cloud",
    name: "Google Gemini",
    type: "gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    model: "gemini-2.0-flash",
    codingModel: "gemini-2.0-flash",
    visionModel: "gemini-2.0-flash",
    enabled: true,
    priority: 3,
    isLocal: false,
    supportsVision: true,
    requiresKey: true,
  },
  {
    id: "openai-cloud",
    name: "OpenAI",
    type: "openai",
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4o-mini",
    codingModel: "gpt-4o-mini",
    visionModel: "gpt-4o-mini",
    enabled: true,
    priority: 4,
    isLocal: false,
    supportsVision: true,
    requiresKey: true,
  },
  {
    id: "anthropic-cloud",
    name: "Anthropic Claude",
    type: "anthropic",
    baseUrl: "https://api.anthropic.com/v1",
    model: "claude-3-5-haiku-latest",
    codingModel: "claude-3-5-sonnet-latest",
    visionModel: "claude-3-5-sonnet-latest",
    enabled: true,
    priority: 5,
    isLocal: false,
    supportsVision: true,
    requiresKey: true,
  },
  {
    id: "openrouter-cloud",
    name: "OpenRouter",
    type: "openrouter",
    baseUrl: "https://openrouter.ai/api/v1",
    model: "meta-llama/llama-3.3-70b-instruct",
    enabled: false,
    priority: 6,
    isLocal: false,
    supportsVision: true,
    requiresKey: true,
  },
  {
    id: "deepseek-cloud",
    name: "DeepSeek",
    type: "deepseek",
    baseUrl: "https://api.deepseek.com/v1",
    model: "deepseek-chat",
    codingModel: "deepseek-coder",
    enabled: false,
    priority: 7,
    isLocal: false,
    supportsVision: false,
    requiresKey: true,
  },
  {
    id: "mistral-cloud",
    name: "Mistral AI",
    type: "mistral",
    baseUrl: "https://api.mistral.ai/v1",
    model: "mistral-small-latest",
    enabled: false,
    priority: 8,
    isLocal: false,
    supportsVision: false,
    requiresKey: true,
  },
  {
    id: "nvidia-nim",
    name: "NVIDIA NIM",
    type: "nvidia",
    baseUrl: "https://integrate.api.nvidia.com/v1",
    model: "meta/llama-3.1-8b-instruct",
    enabled: false,
    priority: 9,
    isLocal: false,
    supportsVision: false,
    requiresKey: true,
  },
];

export type TaskKind = "general" | "code" | "vision" | "reasoning" | "fast";

export interface RouteDecision {
  candidates: ProviderConfig[];
  selectedModelByProvider: Record<string, string>;
  reason: string;
}

/** Selects the optimal model per provider based on task kind and available keys. */
export function selectRoute(
  providers: ProviderConfig[],
  apiKeys: Record<string, string>,
  options: {
    taskKind: TaskKind;
    defaultProviderId?: string;
    preferLocalOllama?: boolean;
    availableOllamaModels?: string[];
  },
): RouteDecision {
  const { taskKind, defaultProviderId, preferLocalOllama = true, availableOllamaModels = [] } = options;

  const usable = providers.filter((p) => {
    if (!p.enabled) return false;
    if (p.requiresKey && !apiKeys[p.id]?.trim()) return false;
    return true;
  });

  const sorted = [...usable].sort((a, b) => {
    if (taskKind === "vision") {
      if (a.supportsVision !== b.supportsVision) return a.supportsVision ? -1 : 1;
    }
    if (preferLocalOllama && a.type === "ollama" && b.type !== "ollama") return -1;
    if (preferLocalOllama && b.type === "ollama" && a.type !== "ollama") return 1;
    if (a.id === defaultProviderId && b.id !== defaultProviderId) return -1;
    if (b.id === defaultProviderId && a.id !== defaultProviderId) return 1;
    if (taskKind === "fast" && a.type === "groq") return -1;
    if (taskKind === "fast" && b.type === "groq") return 1;
    return a.priority - b.priority;
  });

  const selectedModelByProvider: Record<string, string> = {};
  for (const p of sorted) {
    let model = p.model;
    if (taskKind === "code" && p.codingModel) model = p.codingModel;
    if (taskKind === "vision" && p.visionModel) model = p.visionModel;

    // Auto-match against actually pulled local Ollama models so requests never 404.
    if (p.type === "ollama" && availableOllamaModels.length > 0) {
      const exact = availableOllamaModels.find((m) => m === model || m.startsWith(model));
      if (exact) {
        model = exact;
      } else if (taskKind === "code") {
        model = availableOllamaModels.find((m) => /coder/i.test(m)) || availableOllamaModels[0];
      } else if (taskKind === "vision") {
        model = availableOllamaModels.find((m) => /vision|moondream|vl/i.test(m)) || availableOllamaModels[0];
      } else {
        model = availableOllamaModels.find((m) => !/coder/i.test(m)) || availableOllamaModels[0];
      }
    }
    selectedModelByProvider[p.id] = model;
  }

  const top = sorted[0];
  const reason = top
    ? `Routed ${taskKind} task to ${top.name} (${selectedModelByProvider[top.id]})${sorted.length > 1 ? ` with ${sorted.length - 1} fallback(s)` : ""}.`
    : "No enabled provider with credentials found. Configure Ollama or add a BYOK API key in Settings.";

  return { candidates: sorted, selectedModelByProvider, reason };
}

/** Probes local Ollama instance and returns pulled models + latency. */
export async function probeOllama(
  baseUrl = "http://127.0.0.1:11434",
  fetchImpl: typeof fetch = fetch,
): Promise<{ online: boolean; version: string; models: string[]; latencyMs: number; error?: string }> {
  const clean = baseUrl.replace(/\/+$/, "").replace(/\/v1$/i, "");
  const check = validateSafeUrl(clean, { allowLoopback: true, requireHttpsForPublic: true });
  if (!check.ok) {
    return { online: false, version: "", models: [], latencyMs: 0, error: check.reason };
  }
  const t0 = performance.now();
  try {
    const [verRes, tagsRes] = await Promise.all([
      fetchImpl(`${clean}/api/version`, { signal: AbortSignal.timeout(2500) }),
      fetchImpl(`${clean}/api/tags`, { signal: AbortSignal.timeout(2500) }),
    ]);
    if (!verRes.ok || !tagsRes.ok) {
      return {
        online: false,
        version: "",
        models: [],
        latencyMs: Math.round(performance.now() - t0),
        error: `HTTP ${verRes.status}/${tagsRes.status}`,
      };
    }
    const ver = (await verRes.json()) as { version?: string };
    const tags = (await tagsRes.json()) as { models?: Array<{ name?: string }> };
    const models = (tags.models || []).map((m) => String(m.name || "")).filter(Boolean);
    return {
      online: true,
      version: String(ver.version || ""),
      models,
      latencyMs: Math.round(performance.now() - t0),
    };
  } catch (err) {
    return {
      online: false,
      version: "",
      models: [],
      latencyMs: Math.round(performance.now() - t0),
      error: err instanceof Error ? err.message : "Ollama unreachable (check CORS OLLAMA_ORIGINS if hosted over HTTPS).",
    };
  }
}

export interface ChatCompletionParams {
  provider: ProviderConfig;
  apiKey: string;
  model: string;
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>;
  temperature?: number;
  maxTokens?: number;
  numCtx?: number;
  dlpRedact?: boolean;
  fetchImpl?: typeof fetch;
}

export interface ChatCompletionResult {
  ok: boolean;
  text: string;
  providerId: string;
  providerName: string;
  model: string;
  latencyMs: number;
  error?: string;
}

function buildProviderUrl(type: ProviderType, baseUrl: string, model: string): string {
  const clean = baseUrl.replace(/\/+$/, "");
  if (type === "gemini") return `${clean}/models/${encodeURIComponent(model)}:generateContent`;
  if (type === "anthropic") return `${clean}/messages`;
  return `${clean}/chat/completions`;
}

/** Real multi-provider client-side completion call with DLP redaction & SSRF protection. */
export async function callProvider(params: ChatCompletionParams): Promise<ChatCompletionResult> {
  const {
    provider,
    apiKey,
    model,
    messages,
    temperature = 0.2,
    maxTokens = 768,
    numCtx = 2048,
    dlpRedact = true,
    fetchImpl = fetch,
  } = params;

  const t0 = performance.now();
  const safeMessages = dlpRedact
    ? messages.map((m) => ({
        ...m,
        content: m.role === "system" ? m.content : scanAndRedactInput(m.content, false).redactedText,
      }))
    : messages;

  const targetUrl = buildProviderUrl(provider.type, provider.baseUrl, model);
  const urlCheck = validateSafeUrl(targetUrl, { allowLoopback: provider.isLocal, requireHttpsForPublic: true });
  if (!urlCheck.ok) {
    return {
      ok: false,
      text: "",
      providerId: provider.id,
      providerName: provider.name,
      model,
      latencyMs: 0,
      error: urlCheck.reason,
    };
  }

  try {
    let response: Response;
    if (provider.type === "gemini") {
      const systemText = safeMessages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
      const contents = safeMessages
        .filter((m) => m.role !== "system")
        .map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] }));
      response = await fetchImpl(targetUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({
          ...(systemText ? { systemInstruction: { parts: [{ text: systemText }] } } : {}),
          contents,
          generationConfig: { temperature, maxOutputTokens: maxTokens },
        }),
        signal: AbortSignal.timeout(45_000),
      });
    } else if (provider.type === "anthropic") {
      const systemText = safeMessages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
      const conv = safeMessages.filter((m) => m.role !== "system");
      response = await fetchImpl(targetUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
          "anthropic-dangerous-direct-browser-access": "true",
        },
        body: JSON.stringify({
          model,
          ...(systemText ? { system: systemText } : {}),
          messages: conv,
          temperature,
          max_tokens: maxTokens,
        }),
        signal: AbortSignal.timeout(45_000),
      });
    } else {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (provider.type !== "ollama" && apiKey) headers.Authorization = `Bearer ${apiKey}`;
      response = await fetchImpl(targetUrl, {
        method: "POST",
        headers,
        body: JSON.stringify({
          model,
          messages: safeMessages,
          temperature,
          max_tokens: maxTokens,
          stream: false,
          ...(provider.type === "ollama" ? { options: { num_ctx: numCtx } } : {}),
        }),
        signal: AbortSignal.timeout(provider.type === "ollama" ? 120_000 : 45_000),
      });
    }

    if (!response.ok) {
      const errBody = await response.text().catch(() => "");
      return {
        ok: false,
        text: "",
        providerId: provider.id,
        providerName: provider.name,
        model,
        latencyMs: Math.round(performance.now() - t0),
        error: `HTTP ${response.status}: ${errBody.slice(0, 160) || response.statusText}`,
      };
    }

    const data = (await response.json()) as Record<string, unknown>;
    let text = "";
    if (provider.type === "gemini") {
      const candidates = data.candidates as Array<{ content?: { parts?: Array<{ text?: string }> } }> | undefined;
      text = candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
    } else if (provider.type === "anthropic") {
      const content = data.content as Array<{ text?: string }> | undefined;
      text = content?.map((c) => c.text || "").join("") || "";
    } else {
      const choices = data.choices as Array<{ message?: { content?: string } }> | undefined;
      text = choices?.[0]?.message?.content || "";
    }

    return {
      ok: true,
      text: text.trim(),
      providerId: provider.id,
      providerName: provider.name,
      model,
      latencyMs: Math.round(performance.now() - t0),
    };
  } catch (err) {
    return {
      ok: false,
      text: "",
      providerId: provider.id,
      providerName: provider.name,
      model,
      latencyMs: Math.round(performance.now() - t0),
      error: err instanceof Error ? err.message : "Network error",
    };
  }
}

/** Routes through candidates with automatic fallback on failure. */
export async function routeWithFallback(
  decision: RouteDecision,
  apiKeys: Record<string, string>,
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>,
  options: {
    autoFallback?: boolean;
    temperature?: number;
    maxTokens?: number;
    numCtx?: number;
    dlpRedact?: boolean;
    fetchImpl?: typeof fetch;
    onTelemetry?: (evt: { providerId: string; ok: boolean; latencyMs: number; error?: string }) => void;
  } = {},
): Promise<ChatCompletionResult> {
  const { autoFallback = true, onTelemetry } = options;
  if (!decision.candidates.length) {
    return {
      ok: false,
      text: "",
      providerId: "none",
      providerName: "None",
      model: "",
      latencyMs: 0,
      error: decision.reason,
    };
  }

  let lastResult: ChatCompletionResult | null = null;
  const attempts = autoFallback ? decision.candidates : decision.candidates.slice(0, 1);

  for (const provider of attempts) {
    const model = decision.selectedModelByProvider[provider.id] || provider.model;
    const res = await callProvider({
      provider,
      apiKey: apiKeys[provider.id] || "",
      model,
      messages,
      temperature: options.temperature,
      maxTokens: options.maxTokens,
      numCtx: options.numCtx,
      dlpRedact: options.dlpRedact,
      fetchImpl: options.fetchImpl,
    });
    onTelemetry?.({ providerId: provider.id, ok: res.ok, latencyMs: res.latencyMs, error: res.error });
    if (res.ok) return res;
    lastResult = res;
  }

  return lastResult!;
}

export function updateTelemetry(
  map: Record<string, ProviderTelemetry>,
  providerId: string,
  evt: { ok: boolean; latencyMs: number; error?: string },
): Record<string, ProviderTelemetry> {
  const prev = map[providerId] || {
    providerId,
    requests: 0,
    successes: 0,
    failures: 0,
    avgLatencyMs: 0,
    lastLatencyMs: 0,
    lastError: "",
    lastStatus: "unknown" as const,
    lastCheckedAt: 0,
  };
  const requests = prev.requests + 1;
  const successes = prev.successes + (evt.ok ? 1 : 0);
  const failures = prev.failures + (evt.ok ? 0 : 1);
  const avgLatencyMs = Math.round(((prev.avgLatencyMs * prev.requests) + evt.latencyMs) / requests);
  return {
    ...map,
    [providerId]: {
      providerId,
      requests,
      successes,
      failures,
      avgLatencyMs,
      lastLatencyMs: evt.latencyMs,
      lastError: evt.ok ? "" : (evt.error || "Unknown error"),
      lastStatus: evt.ok ? "online" : "error",
      lastCheckedAt: Date.now(),
    },
  };
}
