import type {
  A2AAgentCard,
  AgentDescriptor,
  AgentIdentity,
  AgentManifest,
  AgentMessageEnvelope,
  PermissionScope,
} from "../types/agentic";
import { sha256Hex, stripSlyData, validateSafeUrl } from "./security";

/** Validates an Open Agentic Web agent-manifest.json object. */
export function validateAgentManifest(raw: unknown): { valid: boolean; errors: string[]; manifest?: AgentManifest } {
  const errors: string[] = [];
  if (!raw || typeof raw !== "object") {
    return { valid: false, errors: ["Manifest must be a JSON object."] };
  }
  const obj = raw as Record<string, unknown>;
  if (typeof obj.version !== "number" || obj.version < 1) errors.push("Missing or invalid numeric 'version'.");
  if (!Array.isArray(obj.networks) || obj.networks.length === 0) {
    errors.push("'networks' must be a non-empty array.");
  } else {
    obj.networks.forEach((n, idx) => {
      const rec = n as Record<string, unknown>;
      if (!rec || typeof rec.name !== "string" || !rec.name.trim()) errors.push(`networks[${idx}].name missing.`);
      if (!rec || typeof rec.front_man !== "string" || !rec.front_man.trim()) errors.push(`networks[${idx}].front_man missing.`);
      if (!rec || typeof rec.hocon !== "string" || !rec.hocon.trim()) errors.push(`networks[${idx}].hocon missing.`);
    });
  }
  if (errors.length > 0) return { valid: false, errors };
  return { valid: true, errors: [], manifest: raw as AgentManifest };
}

/** Validates an A2A Agent Card (/.well-known/agent.json). */
export function validateAgentCard(raw: unknown): { valid: boolean; errors: string[]; card?: A2AAgentCard } {
  const errors: string[] = [];
  if (!raw || typeof raw !== "object") return { valid: false, errors: ["Agent card must be a JSON object."] };
  const obj = raw as Record<string, unknown>;
  for (const field of ["name", "description", "version", "protocolVersion"]) {
    if (typeof obj[field] !== "string" || !(obj[field] as string).trim()) {
      errors.push(`Missing string field '${field}'.`);
    }
  }
  if (!Array.isArray(obj.skills)) errors.push("'skills' must be an array.");
  if (errors.length > 0) return { valid: false, errors };
  return { valid: true, errors: [], card: raw as A2AAgentCard };
}

/** Generates a real Web Crypto ECDSA P-256 identity for an agent (falls back to SHA-256 fingerprint). */
export async function createAgentIdentity(agent: Pick<AgentDescriptor, "id" | "role" | "name">): Promise<AgentIdentity> {
  try {
    if (crypto?.subtle?.generateKey) {
      const pair = await crypto.subtle.generateKey(
        { name: "ECDSA", namedCurve: "P-256" },
        true,
        ["sign", "verify"],
      );
      const spki = await crypto.subtle.exportKey("spki", pair.publicKey);
      const hex = Array.from(new Uint8Array(spki))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
      const fingerprint = (await sha256Hex(hex)).slice(0, 16);
      return {
        agentId: agent.id,
        role: agent.role,
        displayName: agent.name,
        publicKeyFingerprint: `did:ayunex:${fingerprint}`,
        algorithm: "ECDSA-P256",
        createdAt: Date.now(),
      };
    }
  } catch {
    /* fallback below */
  }
  const fp = (await sha256Hex(`${agent.id}:${agent.role}:${Date.now()}`)).slice(0, 16);
  return {
    agentId: agent.id,
    role: agent.role,
    displayName: agent.name,
    publicKeyFingerprint: `did:ayunex:${fp}`,
    algorithm: "SHA256-DERIVED",
    createdAt: Date.now(),
  };
}

/** Computes dynamic trust score from base trust and historical run outcomes (Laplace-smoothed). */
export function computeTrustScore(baseTrust: number, completed: number, failed: number): number {
  const safeBase = Math.max(0.1, Math.min(1, baseTrust));
  const total = completed + failed;
  if (total === 0) return Number(safeBase.toFixed(3));
  const observedRate = (completed + safeBase * 4) / (total + 4);
  return Number(Math.max(0.05, Math.min(0.99, observedRate)).toFixed(3));
}

/** Negotiates capabilities between a requested task requirement and registered agents. */
export function negotiateCapabilities(
  registry: AgentDescriptor[],
  requiredCapabilities: string[],
  requiredPermissions: PermissionScope[] = [],
): AgentDescriptor[] {
  const reqCaps = requiredCapabilities.map((c) => c.toLowerCase());
  return registry
    .filter((agent) => {
      const capMatch = reqCaps.every((rc) => agent.capabilities.some((ac) => ac.toLowerCase().includes(rc)));
      const permMatch = requiredPermissions.every((rp) => agent.permissions.includes(rp));
      return capMatch && permMatch;
    })
    .sort((a, b) => b.trustScore - a.trustScore);
}

/** Signs a canonicalized cross-agent payload using SHA-256 HMAC-like integrity tag or ECDSA when CryptoKey is supplied. */
export async function signEnvelopePayload(
  payload: Record<string, unknown>,
  privateKey?: CryptoKey,
): Promise<string> {
  const canonical = JSON.stringify(stripSlyData(payload));
  if (privateKey && crypto?.subtle?.sign) {
    const sig = await crypto.subtle.sign(
      { name: "ECDSA", hash: "SHA-256" },
      privateKey,
      new TextEncoder().encode(canonical),
    );
    return Array.from(new Uint8Array(sig))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("")
      .slice(0, 48);
  }
  return (await sha256Hex(canonical)).slice(0, 24);
}

/** Builds a portable A2A Agent Card JSON for a single agent or the full network. */
export function buildPortableAgentCard(agent: AgentDescriptor, identity?: AgentIdentity): string {
  return JSON.stringify(
    {
      name: `AYUNEX ${agent.name} Agent`,
      id: agent.id,
      description: agent.description,
      version: "5.0.0",
      protocolVersion: "1.0",
      identity: identity
        ? { did: identity.publicKeyFingerprint, algorithm: identity.algorithm }
        : { did: `did:ayunex:${agent.id}`, algorithm: "SHA256-DERIVED" },
      trustScore: agent.trustScore,
      capabilities: agent.capabilities,
      permissions: agent.permissions,
      tools: agent.tools,
      security: { slyDataStripped: true, leastPrivilege: true },
      exportedAt: new Date().toISOString(),
    },
    null,
    2,
  );
}

/** Cross-agent message bus with automatic sly_data stripping and subscriber history. */
export class AgentMessageBus {
  private listeners = new Map<string, Array<(msg: AgentMessageEnvelope) => void>>();
  public history: AgentMessageEnvelope[] = [];
  private maxHistory: number;

  constructor(maxHistory = 150) {
    this.maxHistory = maxHistory;
  }

  subscribe(agentId: string, handler: (msg: AgentMessageEnvelope) => void): () => void {
    const list = this.listeners.get(agentId) || [];
    list.push(handler);
    this.listeners.set(agentId, list);
    return () => {
      const current = this.listeners.get(agentId) || [];
      this.listeners.set(agentId, current.filter((h) => h !== handler));
    };
  }

  publish(input: Omit<AgentMessageEnvelope, "id" | "timestamp">): AgentMessageEnvelope {
    const envelope: AgentMessageEnvelope = {
      ...input,
      id: `msg-${crypto.randomUUID().slice(0, 8)}`,
      timestamp: Date.now(),
      payload: stripSlyData(input.payload),
    };
    this.history.unshift(envelope);
    if (this.history.length > this.maxHistory) this.history.length = this.maxHistory;
    const direct = this.listeners.get(envelope.to) || [];
    const wildcard = this.listeners.get("*") || [];
    for (const fn of [...direct, ...wildcard]) {
      try { fn(envelope); } catch { /* isolate subscriber errors */ }
    }
    return envelope;
  }

  clear(): void {
    this.history = [];
  }
}

/** Discovers a remote or local Open Agentic Web peer by fetching manifest & A2A agent card. */
export async function discoverPeerSite(
  rawBaseUrl: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{
  ok: boolean;
  baseUrl: string;
  manifest?: AgentManifest;
  agentCard?: A2AAgentCard;
  errors: string[];
}> {
  const check = validateSafeUrl(rawBaseUrl, { allowLoopback: true, requireHttpsForPublic: true });
  if (!check.ok || !check.url) {
    return { ok: false, baseUrl: rawBaseUrl, errors: [check.reason || "Invalid URL"] };
  }
  const base = check.url.origin;
  const errors: string[] = [];
  let manifest: AgentManifest | undefined;
  let agentCard: A2AAgentCard | undefined;

  try {
    const r = await fetchImpl(`${base}/agent-manifest.json`, { signal: AbortSignal.timeout(5000) });
    if (r.ok) {
      const v = validateAgentManifest(await r.json());
      if (v.valid) manifest = v.manifest;
      else errors.push(`Manifest invalid: ${v.errors.join("; ")}`);
    } else {
      errors.push(`/agent-manifest.json returned HTTP ${r.status}`);
    }
  } catch (e) {
    errors.push(`Manifest fetch failed: ${e instanceof Error ? e.message : "error"}`);
  }

  try {
    const r = await fetchImpl(`${base}/.well-known/agent.json`, { signal: AbortSignal.timeout(5000) });
    if (r.ok) {
      const v = validateAgentCard(await r.json());
      if (v.valid) agentCard = v.card;
      else errors.push(`Agent card invalid: ${v.errors.join("; ")}`);
    } else {
      errors.push(`/.well-known/agent.json returned HTTP ${r.status}`);
    }
  } catch (e) {
    errors.push(`Agent card fetch failed: ${e instanceof Error ? e.message : "error"}`);
  }

  return { ok: Boolean(manifest || agentCard), baseUrl: base, manifest, agentCard, errors };
}

/** Real MCP JSON-RPC 2.0 Streamable HTTP Client (works with AYUNEX Desktop 127.0.0.1:47825/mcp). */
export async function mcpJsonRpcCall(
  endpointUrl: string,
  method: "initialize" | "tools/list" | "tools/call",
  params: Record<string, unknown> = {},
  token = "",
  fetchImpl: typeof fetch = fetch,
): Promise<{ ok: boolean; result?: unknown; error?: string; latencyMs: number }> {
  const check = validateSafeUrl(endpointUrl, { allowLoopback: true, requireHttpsForPublic: true });
  if (!check.ok) return { ok: false, error: check.reason, latencyMs: 0 };
  const t0 = performance.now();
  try {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json",
    };
    if (token.trim()) headers.Authorization = `Bearer ${token.trim()}`;
    const res = await fetchImpl(endpointUrl, {
      method: "POST",
      headers,
      body: JSON.stringify({ jsonrpc: "2.0", id: Date.now(), method, params }),
      signal: AbortSignal.timeout(10_000),
    });
    const latencyMs = Math.round(performance.now() - t0);
    if (!res.ok) return { ok: false, error: `MCP HTTP ${res.status}`, latencyMs };
    const body = (await res.json()) as { result?: unknown; error?: { message?: string } };
    if (body.error) return { ok: false, error: body.error.message || "MCP RPC error", latencyMs };
    return { ok: true, result: body.result, latencyMs };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "MCP endpoint unreachable",
      latencyMs: Math.round(performance.now() - t0),
    };
  }
}

/** Feature-detected experimental WebMCP (navigator.modelContext) registration. */
export function registerWebMcpTools(
  tools: Array<{
    name: string;
    description: string;
    inputSchema: Record<string, unknown>;
    execute: (input: Record<string, unknown>) => Promise<unknown>;
  }>,
): { supported: boolean; registered: number } {
  if (typeof navigator === "undefined") return { supported: false, registered: 0 };
  const nav = navigator as unknown as {
    modelContext?: {
      registerTool?: (t: {
        name: string;
        description: string;
        inputSchema: Record<string, unknown>;
        execute: (input: Record<string, unknown>) => Promise<unknown>;
      }) => void;
    };
  };
  if (!nav.modelContext?.registerTool) return { supported: false, registered: 0 };
  let registered = 0;
  for (const tool of tools) {
    try {
      nav.modelContext.registerTool(tool);
      registered += 1;
    } catch {
      /* ignore duplicate or rejected registrations */
    }
  }
  return { supported: true, registered };
}
