// Shared zero-trust security utilities for AYUNEX Cloud Serverless APIs

const rateBuckets = new Map();

export function setSecurityHeaders(res, allowCors = false) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.setHeader("Cache-Control", "no-store");
  if (allowCors) {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-BYOK-Key, X-CSRF-Token");
  }
}

export function getClientIp(req) {
  const fwd = String(req.headers?.["x-forwarded-for"] || "");
  return fwd.split(",")[0].trim() || req.socket?.remoteAddress || "unknown";
}

export function checkRateLimit(key, maxRequests = 30, windowMs = 60_000) {
  const now = Date.now();
  const bucket = rateBuckets.get(key) || [];
  const fresh = bucket.filter((ts) => now - ts < windowMs);
  if (fresh.length >= maxRequests) {
    rateBuckets.set(key, fresh);
    return { allowed: false, retryAfterSeconds: Math.ceil((windowMs - (now - fresh[0])) / 1000) };
  }
  fresh.push(now);
  rateBuckets.set(key, fresh);
  // Prevent unbounded growth on warm instances
  if (rateBuckets.size > 500) {
    const oldest = rateBuckets.keys().next().value;
    rateBuckets.delete(oldest);
  }
  return { allowed: true, retryAfterSeconds: 0 };
}

export function validateCloudTargetUrl(rawUrl) {
  let u;
  try {
    u = new URL(String(rawUrl || "").trim());
  } catch {
    return { ok: false, reason: "Invalid URL syntax." };
  }
  if (u.protocol !== "https:") {
    return { ok: false, reason: "Cloud browser agent requires HTTPS URLs." };
  }
  if (u.username || u.password) {
    return { ok: false, reason: "Embedded credentials in URL are blocked." };
  }
  const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    h === "localhost" ||
    h === "127.0.0.1" ||
    h === "::1" ||
    h === "::" ||
    h === "0.0.0.0" ||
    /^0x[0-9a-f]+$/i.test(h) ||
    /^\d+$/.test(h) ||
    /^127\./.test(h) ||
    h.startsWith("169.254.") ||
    h.startsWith("fe80:") ||
    h.startsWith("fc") && h.includes(":") ||
    h.startsWith("fd") && h.includes(":") ||
    h.includes("::ffff:") ||
    h === "metadata.google.internal" ||
    /^10\./.test(h) ||
    /^192\.168\./.test(h) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(h) ||
    /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(h) ||
    h.endsWith(".local") ||
    h.endsWith(".internal")
  ) {
    return { ok: false, reason: "Private, loopback, CGNAT, ULA/link-local IPv6, numeric-IP, and metadata addresses are blocked (SSRF protection)." };
  }
  return { ok: true, url: u };
}

const SECRET_PATTERNS = [
  /\bsk-[A-Za-z0-9_-]{20,}\b/g,
  /\bgsk_[A-Za-z0-9_-]{20,}\b/g,
  /\bAIza[0-9A-Za-z_-]{35}\b/g,
  /\bsk-ant-[A-Za-z0-9_-]{20,}\b/g,
  /\bnvapi-[A-Za-z0-9_-]{20,}\b/g,
  /\bghp_[A-Za-z0-9]{36}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g,
];

export function redactSecrets(text) {
  let out = String(text || "");
  let redacted = false;
  for (const re of SECRET_PATTERNS) {
    re.lastIndex = 0;
    if (re.test(out)) {
      redacted = true;
      re.lastIndex = 0;
      out = out.replace(re, "[REDACTED_SECRET]");
    }
  }
  return { text: out, redacted };
}

const DANGEROUS_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export function stripDangerousKeys(value, depth = 0) {
  if (depth > 8 || value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((item) => stripDangerousKeys(item, depth + 1));
  const clean = {};
  for (const [k, v] of Object.entries(value)) {
    if (DANGEROUS_KEYS.has(k)) continue;
    clean[k] = stripDangerousKeys(v, depth + 1);
  }
  return clean;
}

export async function readJson(req, maxBytes = 128 * 1024) {
  if (req.body && typeof req.body === "object") return stripDangerousKeys(req.body);
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error("Request payload too large."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        resolve(stripDangerousKeys(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}")));
      } catch {
        reject(new Error("Invalid JSON payload."));
      }
    });
    req.on("error", reject);
  });
}

export function listConfiguredServerProviders() {
  const providers = [];
  if (process.env.GROQ_API_KEY) providers.push("groq");
  if (process.env.GEMINI_API_KEY) providers.push("gemini");
  if (process.env.OPENAI_API_KEY) providers.push("openai");
  if (process.env.ANTHROPIC_API_KEY) providers.push("anthropic");
  if (process.env.OPENROUTER_API_KEY) providers.push("openrouter");
  return providers;
}
