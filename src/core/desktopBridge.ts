import { mcpJsonRpcCall } from "./openAgentic";

export interface BridgeCallResult<T = unknown> {
  ok: boolean;
  data?: T;
  error?: string;
  latencyMs: number;
  receipt?: {
    id: string;
    chainHash: string;
    tool: string;
    elapsedMs: number;
  };
}

export interface DesktopStatusData {
  desktopVersion: string;
  bridgeVersion: string;
  installDirExists: boolean;
  whisperTinyReady: boolean;
  tesseractOcrReady: boolean;
  playwrightBrowser: string;
  ollama: { online: boolean; version: string; models: string[] };
  pythonVersion: string;
  nodeVersion: string;
  desktopUserDataDir: string;
}

export interface SystemHealthData {
  platform: string;
  arch: string;
  hostname: string;
  cpus: number;
  cpuModel: string;
  totalRamGb: number;
  freeRamGb: number;
  uptimeMinutes: number;
}

export interface WhisperStatusData {
  ok: boolean;
  tier?: string;
  moduleLoaded?: boolean;
  encoderBytes?: number;
  decoderBytes?: number;
  elapsedMs?: number;
  error?: string;
}

export interface DesktopOcrData {
  ok: boolean;
  text: string;
  confidence: number;
  elapsedMs: number;
}

export interface PlaywrightBrowseData {
  ok: boolean;
  url: string;
  status: number;
  title: string;
  textExcerpt: string;
  browser: string;
  elapsedMs: number;
}

export interface PythonCheckData {
  ok: boolean;
  validSyntax: boolean;
  stderr: string;
}

/**
 * Calls a real tool on the local AYUNEX 5.0 Desktop Bridge (127.0.0.1:47826/mcp).
 * Never returns mock data — surfaces clear errors if bridge/token is unavailable.
 */
export async function callDesktopBridgeTool<T = unknown>(
  endpointUrl: string,
  token: string,
  toolName: string,
  args: Record<string, unknown> = {},
): Promise<BridgeCallResult<T>> {
  if (!endpointUrl.trim()) {
    return { ok: false, error: "Desktop MCP Bridge URL is not configured.", latencyMs: 0 };
  }
  const rpc = await mcpJsonRpcCall(
    endpointUrl.trim(),
    "tools/call",
    { name: toolName, arguments: args },
    token.trim(),
  );
  if (!rpc.ok) {
    return {
      ok: false,
      error: rpc.error || "AYUNEX Local Intelligence Bridge unreachable. Start AYUNEX Power Mode and paste your Bearer token in Settings.",
      latencyMs: rpc.latencyMs,
    };
  }
  const payload = rpc.result as {
    isError?: boolean;
    content?: Array<{ type: string; text?: string }>;
  } | undefined;
  const text = payload?.content?.[0]?.text || "";
  if (!text) {
    return { ok: !payload?.isError, latencyMs: rpc.latencyMs };
  }
  try {
    const parsed = JSON.parse(text) as T & { ok?: boolean; error?: string; receipt?: BridgeCallResult["receipt"] };
    if (payload?.isError || parsed?.ok === false) {
      return {
        ok: false,
        data: parsed,
        error: parsed?.error || `Bridge tool "${toolName}" returned an error.`,
        latencyMs: rpc.latencyMs,
      };
    }
    return {
      ok: true,
      data: parsed,
      receipt: parsed?.receipt,
      latencyMs: rpc.latencyMs,
    };
  } catch {
    return { ok: !payload?.isError, data: text as unknown as T, latencyMs: rpc.latencyMs };
  }
}

/** Unauthenticated loopback /healthz check to detect if AYUNEX 5.0 Bridge is running. */
export async function pingDesktopBridge(endpointUrl: string): Promise<{ online: boolean; version?: string; tools?: number }> {
  try {
    const base = new URL(endpointUrl).origin;
    const res = await fetch(`${base}/healthz`, { signal: AbortSignal.timeout(2000) });
    if (!res.ok) return { online: false };
    const data = (await res.json()) as { ok?: boolean; version?: string; tools?: number };
    return { online: Boolean(data.ok), version: data.version, tools: data.tools };
  } catch {
    return { online: false };
  }
}
