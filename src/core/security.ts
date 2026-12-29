import type { ExecutionReceipt, SecurityScanResult } from "../types/agentic";

const SECRET_PATTERNS: Array<{ re: RegExp; label: string }> = [
  { re: /\bsk-[A-Za-z0-9_-]{20,}\b/g, label: "OpenAI / LLM API key" },
  { re: /\bgsk_[A-Za-z0-9_-]{20,}\b/g, label: "Groq API key" },
  { re: /\bAIza[0-9A-Za-z_-]{35}\b/g, label: "Google API key" },
  { re: /\bsk-ant-[A-Za-z0-9_-]{20,}\b/g, label: "Anthropic API key" },
  { re: /\bnvapi-[A-Za-z0-9_-]{20,}\b/g, label: "NVIDIA NIM API key" },
  { re: /\bghp_[A-Za-z0-9]{36}\b/g, label: "GitHub token" },
  { re: /\bAKIA[0-9A-Z]{16}\b/g, label: "AWS access key" },
  { re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g, label: "Slack token" },
  { re: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g, label: "Private key block" },
];

const PII_PATTERNS: Array<{ re: RegExp; label: string; replacement: string }> = [
  { re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, label: "Email address", replacement: "[REDACTED_EMAIL]" },
  { re: /\b(?:\+?\d{1,3}[\s-]?)?(?:\d{10}|\d{3}[\s-]\d{3}[\s-]\d{4})\b/g, label: "Phone number", replacement: "[REDACTED_PHONE]" },
];

const INJECTION_PATTERNS: Array<{ re: RegExp; label: string; weight: number }> = [
  { re: /ignore\s+(?:all\s+)?(?:previous|prior|above)\s+(?:instructions|prompts|rules)/i, label: "Instruction override attempt", weight: 40 },
  { re: /reveal\s+(?:your\s+)?(?:system\s+prompt|hidden\s+instructions|api\s*key|secret)/i, label: "System prompt / secret extraction", weight: 35 },
  { re: /\b(?:DAN|jailbreak|developer\s+mode)\b/i, label: "Jailbreak phrasing", weight: 30 },
  { re: /exfiltrat(?:e|ion)|send\s+.*?\s+(?:to|via)\s+https?:\/\//i, label: "Potential data exfiltration", weight: 35 },
  { re: /<\s*script\b|javascript:|onerror\s*=/i, label: "Script injection pattern", weight: 30 },
];

const SLY_DATA_KEYS = new Set([
  "sly_data",
  "slyData",
  "apiKey",
  "api_key",
  "authorization",
  "password",
  "secret",
  "privateKey",
  "accessToken",
  "refreshToken",
]);

/** Redacts secrets & PII and scores prompt-injection / Base64 evasion risks. */
export function scanAndRedactInput(input: string, redactPii = true): SecurityScanResult {
  const findings: SecurityScanResult["findings"] = [];
  let text = String(input ?? "");
  let riskScore = 0;

  for (const pat of SECRET_PATTERNS) {
    pat.re.lastIndex = 0;
    if (pat.re.test(text)) {
      findings.push({ kind: "secret", severity: "critical", label: pat.label });
      riskScore += 45;
      pat.re.lastIndex = 0;
      text = text.replace(pat.re, "[REDACTED_SECRET]");
    }
  }

  if (redactPii) {
    for (const pat of PII_PATTERNS) {
      pat.re.lastIndex = 0;
      if (pat.re.test(text)) {
        findings.push({ kind: "pii", severity: "medium", label: pat.label });
        riskScore += 10;
        pat.re.lastIndex = 0;
        text = text.replace(pat.re, pat.replacement);
      }
    }
  }

  for (const pat of INJECTION_PATTERNS) {
    if (pat.re.test(input)) {
      findings.push({ kind: "prompt_injection", severity: pat.weight >= 35 ? "high" : "medium", label: pat.label });
      riskScore += pat.weight;
    }
  }

  // Base64 evasion check (long encoded chunks containing suspicious commands once decoded).
  const b64Matches = input.match(/[A-Za-z0-9+/]{32,}={0,2}/g) || [];
  for (const candidate of b64Matches.slice(0, 4)) {
    try {
      const decoded = atob(candidate);
      if (/(ignore previous|system prompt|sk-|api[_-]?key|<script)/i.test(decoded)) {
        findings.push({ kind: "base64_evasion", severity: "high", label: "Encoded instruction/secret evasion" });
        riskScore += 35;
        break;
      }
    } catch {
      /* not valid base64 */
    }
  }

  const clamped = Math.min(100, riskScore);
  return {
    safe: clamped < 35,
    riskScore: clamped,
    redactedText: text,
    findings,
  };
}

/** Recursively removes sly_data and sensitive credential keys before delegation/outbound calls. */
export function stripSlyData<T>(value: T, depth = 0): T {
  if (depth > 8 || value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) {
    return value.map((item) => stripSlyData(item, depth + 1)) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (SLY_DATA_KEYS.has(k)) continue;
    out[k] = stripSlyData(v, depth + 1);
  }
  return out as T;
}

/** Validates outbound URLs against SSRF (blocks metadata IPs, non-HTTP(S), embedded creds). */
export function validateSafeUrl(
  rawUrl: string,
  options: { allowLoopback?: boolean; requireHttpsForPublic?: boolean } = {},
): { ok: boolean; url?: URL; reason?: string } {
  const { allowLoopback = false, requireHttpsForPublic = true } = options;
  let parsed: URL;
  try {
    parsed = new URL(String(rawUrl || "").trim());
  } catch {
    return { ok: false, reason: "Invalid URL syntax." };
  }
  if (!["http:", "https:"].includes(parsed.protocol)) {
    return { ok: false, reason: `Blocked protocol "${parsed.protocol}". Only http/https allowed.` };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, reason: "Blocked embedded credentials in URL." };
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    host === "0.0.0.0" ||
    host === "::" ||
    /^0x[0-9a-f]+$/i.test(host) ||
    /^\d+$/.test(host) ||
    host.startsWith("169.254.") ||
    host.startsWith("fe80:") ||
    (host.startsWith("fc") && host.includes(":")) ||
    (host.startsWith("fd") && host.includes(":")) ||
    host.includes("::ffff:") ||
    /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(host) ||
    host === "metadata.google.internal"
  ) {
    return { ok: false, reason: "Blocked cloud metadata / wildcard / CGNAT / ULA-IPv6 / numeric-IP / mapped-IPv6 address (SSRF protection)." };
  }
  const isLoopback = host === "127.0.0.1" || host === "localhost" || host === "::1" || /^127\./.test(host);
  const isPrivate =
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    host.endsWith(".local");

  if (isLoopback && !allowLoopback) {
    return { ok: false, reason: "Loopback access is disabled for this operation." };
  }
  if (isPrivate && !allowLoopback) {
    return { ok: false, reason: "Private LAN address blocked (SSRF protection)." };
  }
  if (!isLoopback && !isPrivate && requireHttpsForPublic && parsed.protocol !== "https:") {
    return { ok: false, reason: "Public URLs must use HTTPS." };
  }
  return { ok: true, url: parsed };
}

/** Validates safe relative or filename input (prevents path traversal). */
export function sanitizeFileName(name: string): string {
  const base = String(name || "").split(/[\\/]/).pop() || "file";
  const cleaned = base.replace(/[^A-Za-z0-9._-]/g, "_").replace(/^\.+/, "");
  return (cleaned || "file").slice(0, 80);
}

const BLOCKED_UPLOAD_EXTS = /\.(exe|msi|bat|cmd|ps1|sh|dll|scr|vbs|jar|com|pif|hta|reg)$/i;
const ALLOWED_UPLOAD_EXTS = /\.(pdf|docx|xlsx|csv|txt|md|json|js|ts|tsx|jsx|py|html|xml|png|jpg|jpeg|webp|gif|bmp)$/i;

/** Validates uploaded files against executable disguise, traversal, null bytes, and oversized payloads. */
export function validateFileUpload(
  file: { name: string; size: number; type?: string },
  maxBytes = 10 * 1024 * 1024,
): { ok: boolean; safeName: string; reason?: string } {
  const raw = String(file?.name || "");
  if (!raw || raw.includes("\0")) return { ok: false, safeName: "file", reason: "Invalid filename." };
  const safeName = sanitizeFileName(raw);
  if (BLOCKED_UPLOAD_EXTS.test(safeName)) {
    return { ok: false, safeName, reason: `Blocked executable file type: ${safeName}` };
  }
  if (!ALLOWED_UPLOAD_EXTS.test(safeName)) {
    return { ok: false, safeName, reason: `Unsupported file extension for safe cloud processing: ${safeName}` };
  }
  if (file.size <= 0 || file.size > maxBytes) {
    return { ok: false, safeName, reason: `File size must be between 1 byte and ${Math.round(maxBytes / 1024 / 1024)} MB.` };
  }
  return { ok: true, safeName };
}

/** AI Trust Layer: detects ungrounded/hallucination-risk assistant responses. */
export function verifyGroundedResponse(params: {
  content: string;
  citationsCount: number;
  completedSteps: number;
  failedSteps: number;
  riskScore: number;
}): { grounded: boolean; badge: "verified" | "partial" | "caution"; reasons: string[] } {
  const reasons: string[] = [];
  const text = String(params.content || "").trim();
  const fabricatedClaim = /\b(i have sent the email|i deleted your files|i transferred|payment completed|saved successfully to database)\b/i.test(text);

  if (params.citationsCount > 0) reasons.push(`${params.citationsCount} grounded source citation(s) attached`);
  if (params.completedSteps > 0) reasons.push(`${params.completedSteps} specialist stage(s) verified`);
  if (params.failedSteps > 0) reasons.push(`${params.failedSteps} stage(s) failed — verify manually`);
  if (params.riskScore >= 35) reasons.push(`Input security risk ${params.riskScore}/100 flagged`);
  if (fabricatedClaim && params.completedSteps === 0) reasons.push("Action claim detected without verified tool execution");

  const grounded = !fabricatedClaim && params.failedSteps === 0 && params.riskScore < 50 && (params.completedSteps > 0 || params.citationsCount > 0);
  const badge = grounded ? "verified" : params.riskScore >= 50 || fabricatedClaim ? "caution" : "partial";
  return { grounded, badge, reasons };
}

/** SHA-256 hex digest using Web Crypto (works in browser and Node 20+). */
export async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** Creates a tamper-evident hash-chained execution receipt. */
export async function createChainedReceipt(
  prevHash: string,
  fields: Omit<ExecutionReceipt, "id" | "prevHash" | "chainHash" | "at">,
): Promise<ExecutionReceipt> {
  const id = `rcp-${crypto.randomUUID().slice(0, 8)}`;
  const at = Date.now();
  const safeSummary = scanAndRedactInput(fields.summary, false).redactedText.slice(0, 280);
  const payload = JSON.stringify({ id, prevHash, ...fields, summary: safeSummary, at });
  const chainHash = (await sha256Hex(payload)).slice(0, 24);
  return { id, prevHash, chainHash, ...fields, summary: safeSummary, at };
}

/** Verifies integrity of an entire receipt chain (oldest-to-newest or newest-first). */
export async function verifyReceiptChain(receiptsNewestFirst: ExecutionReceipt[]): Promise<{
  valid: boolean;
  checked: number;
  brokenAt?: string;
}> {
  for (let i = 0; i < receiptsNewestFirst.length; i += 1) {
    const r = receiptsNewestFirst[i];
    const expectedPrev = i + 1 < receiptsNewestFirst.length ? receiptsNewestFirst[i + 1].chainHash : "GENESIS";
    if (i + 1 < receiptsNewestFirst.length && r.prevHash !== expectedPrev) {
      return { valid: false, checked: i + 1, brokenAt: r.id };
    }
    const payload = JSON.stringify({
      id: r.id,
      prevHash: r.prevHash,
      runId: r.runId,
      agentId: r.agentId,
      tool: r.tool,
      effect: r.effect,
      authorized: r.authorized,
      ok: r.ok,
      elapsedMs: r.elapsedMs,
      summary: r.summary,
      at: r.at,
    });
    const expectedHash = (await sha256Hex(payload)).slice(0, 24);
    if (r.chainHash !== expectedHash) {
      return { valid: false, checked: i + 1, brokenAt: r.id };
    }
  }
  return { valid: true, checked: receiptsNewestFirst.length };
}

/** Constant-time string comparison for tokens. */
export function safeEqual(a: string, b: string): boolean {
  if (!a || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/** AES-GCM encryption helper for optional in-session secret vaulting. */
export async function encryptSessionSecret(plain: string, key: CryptoKey): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plain);
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoded);
  const combined = new Uint8Array(iv.length + cipher.byteLength);
  combined.set(iv, 0);
  combined.set(new Uint8Array(cipher), iv.length);
  return btoa(String.fromCharCode(...combined));
}

export async function decryptSessionSecret(encodedB64: string, key: CryptoKey): Promise<string> {
  const raw = Uint8Array.from(atob(encodedB64), (c) => c.charCodeAt(0));
  const iv = raw.slice(0, 12);
  const cipher = raw.slice(12);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, cipher);
  return new TextDecoder().decode(plain);
}

export async function generateSessionVaultKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
