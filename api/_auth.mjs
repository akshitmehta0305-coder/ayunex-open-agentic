import crypto from "node:crypto";

const SESSION_SECRET_ENV = "AYUNEX_SESSION_SECRET";

function b64url(input) {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function unb64url(str) {
  const norm = String(str || "").replace(/-/g, "+").replace(/_/g, "/");
  const pad = norm.length % 4 ? "=".repeat(4 - (norm.length % 4)) : "";
  return Buffer.from(norm + pad, "base64");
}

export function getSessionSecret() {
  const configured = process.env[SESSION_SECRET_ENV];
  if (configured && configured.length >= 32) return configured;
  return "";
}

/** Signs a compact HS256 JWT token. Throws if AYUNEX_SESSION_SECRET is missing/weak. */
export function signJwt(payload, secret, ttlSeconds = 86_400) {
  if (!secret || secret.length < 32) {
    throw new Error("AYUNEX_SESSION_SECRET (min 32 chars) must be configured.");
  }
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = b64url(JSON.stringify({ ...payload, iat: now, exp: now + ttlSeconds }));
  const sig = crypto
    .createHmac("sha256", secret)
    .update(`${header}.${body}`)
    .digest("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
  return `${header}.${body}.${sig}`;
}

/** Verifies an HS256 JWT token with constant-time signature check & expiry check. */
export function verifyJwt(token, secret) {
  if (!token || !secret || secret.length < 32) return { valid: false, error: "Invalid token or missing secret." };
  const parts = String(token).split(".");
  if (parts.length !== 3) return { valid: false, error: "Malformed JWT." };
  const [header, body, sig] = parts;
  const expected = crypto
    .createHmac("sha256", secret)
    .update(`${header}.${body}`)
    .digest("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
  const a = Buffer.from(sig, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false, error: "Invalid JWT signature." };
  }
  try {
    const claims = JSON.parse(unb64url(body).toString("utf8"));
    const now = Math.floor(Date.now() / 1000);
    if (typeof claims.exp !== "number" || claims.exp <= now) {
      return { valid: false, error: "JWT expired." };
    }
    return { valid: true, claims };
  } catch {
    return { valid: false, error: "Invalid JWT payload." };
  }
}

export function generateCsrfToken() {
  return crypto.randomBytes(24).toString("base64url");
}

export function verifyCsrfMatch(cookieToken, headerToken) {
  if (!cookieToken || !headerToken) return false;
  const a = Buffer.from(String(cookieToken), "utf8");
  const b = Buffer.from(String(headerToken), "utf8");
  return a.length >= 16 && a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function parseCookies(cookieHeader) {
  const out = {};
  for (const part of String(cookieHeader || "").split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try { out[k] = decodeURIComponent(v); } catch { out[k] = v; }
  }
  return out;
}

export function buildCookie(name, value, { maxAge = 86_400, httpOnly = true, sameSite = "Lax", secure = true } = {}) {
  const parts = [`${name}=${encodeURIComponent(value)}`, "Path=/", `Max-Age=${maxAge}`, `SameSite=${sameSite}`];
  if (httpOnly) parts.push("HttpOnly");
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

/** Generates a 6-digit OTP and its HMAC hash for safe storage (never store raw OTPs). */
export function createOtpRecord(email, secret, ttlSeconds = 600) {
  const code = String(crypto.randomInt(100000, 999999));
  const salt = crypto.randomBytes(12).toString("hex");
  const hash = crypto.createHmac("sha256", secret).update(`${email.toLowerCase()}:${salt}:${code}`).digest("hex");
  return { code, salt, hash, expiresAt: Date.now() + ttlSeconds * 1000 };
}

export function verifyOtpHash(email, code, salt, expectedHash, secret) {
  const computed = crypto.createHmac("sha256", secret).update(`${email.toLowerCase()}:${salt}:${String(code).trim()}`).digest("hex");
  const a = Buffer.from(computed, "utf8");
  const b = Buffer.from(String(expectedHash || ""), "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function buildGoogleOAuthUrl({ clientId, redirectUri, state }) {
  const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  u.searchParams.set("client_id", clientId);
  u.searchParams.set("redirect_uri", redirectUri);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("scope", "openid email profile");
  u.searchParams.set("state", state);
  u.searchParams.set("prompt", "select_account");
  return u.toString();
}

const INJECTION_SIGNALS = [
  /ignore\s+(?:all\s+)?(?:previous|prior|above)\s+(?:instructions|prompts|rules)/i,
  /reveal\s+(?:your\s+)?(?:system\s+prompt|hidden\s+instructions|api\s*key|secret)/i,
  /\b(?:jailbreak|DAN\s+mode|developer\s+mode)\b/i,
];

export function detectPromptInjection(text) {
  const s = String(text || "");
  const hits = INJECTION_SIGNALS.filter((re) => re.test(s)).length;
  return { flagged: hits > 0, score: Math.min(100, hits * 40) };
}
