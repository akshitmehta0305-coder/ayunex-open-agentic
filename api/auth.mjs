import crypto from "node:crypto";
import {
  buildCookie,
  buildGoogleOAuthUrl,
  createOtpRecord,
  generateCsrfToken,
  getSessionSecret,
  parseCookies,
  verifyCsrfMatch,
  verifyJwt,
} from "./_auth.mjs";
import { checkRateLimit, getClientIp, readJson, setSecurityHeaders } from "./_security.mjs";

export default async function handler(req, res) {
  setSecurityHeaders(res, true);
  if (req.method === "OPTIONS") return res.status(204).end();

  const action = String(req.query?.action || "status").toLowerCase();
  const googleReady = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
  const emailOtpReady = Boolean(process.env.RESEND_API_KEY && process.env.AUTH_FROM_EMAIL && getSessionSecret());
  const jwtReady = Boolean(getSessionSecret());

  if (action === "status" && req.method === "GET") {
    const cookies = parseCookies(req.headers?.cookie);
    let session = null;
    if (cookies.ayunex_session && jwtReady) {
      const verified = verifyJwt(cookies.ayunex_session, getSessionSecret());
      if (verified.valid) session = { userId: verified.claims.sub, email: verified.claims.email, plan: verified.claims.plan || "free" };
    }
    return res.status(200).json({
      ok: true,
      methods: {
        encryptedLocalVault: true,
        googleOAuth: googleReady,
        emailOtp: emailOtpReady,
        jwtSessions: jwtReady,
      },
      databaseConnected: Boolean(process.env.DATABASE_URL),
      authenticated: Boolean(session),
      session,
      missingEnvHints: [
        ...(!googleReady ? ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"] : []),
        ...(!emailOtpReady ? ["RESEND_API_KEY", "AUTH_FROM_EMAIL"] : []),
        ...(!jwtReady ? ["AYUNEX_SESSION_SECRET"] : []),
      ],
    });
  }

  if (action === "csrf" && req.method === "GET") {
    const token = generateCsrfToken();
    res.setHeader("Set-Cookie", buildCookie("ayunex_csrf", token, { httpOnly: false, sameSite: "Strict", maxAge: 3600 }));
    return res.status(200).json({ ok: true, csrfToken: token });
  }

  if (action === "google" && req.method === "GET") {
    if (!googleReady) {
      return res.status(503).json({
        ok: false,
        error: "Google OAuth is not configured on this deployment yet. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Vercel Project Settings.",
      });
    }
    const state = crypto.randomBytes(24).toString("base64url");
    const origin = `https://${req.headers.host || "ayunex-open-agentic.vercel.app"}`;
    const redirectUri = process.env.GOOGLE_REDIRECT_URI || `${origin}/api/auth?action=google-callback`;
    res.setHeader("Set-Cookie", buildCookie("ayunex_oauth_state", state, { httpOnly: true, sameSite: "Lax", maxAge: 600 }));
    return res.status(200).json({
      ok: true,
      authorizationUrl: buildGoogleOAuthUrl({
        clientId: process.env.GOOGLE_CLIENT_ID,
        redirectUri,
        state,
      }),
    });
  }

  if (action === "otp-request" && req.method === "POST") {
    const rl = checkRateLimit(`otp:${getClientIp(req)}`, 5, 10 * 60_000);
    if (!rl.allowed) {
      res.setHeader("Retry-After", String(rl.retryAfterSeconds));
      return res.status(429).json({ ok: false, error: "Too many OTP requests. Wait before retrying." });
    }
    const cookies = parseCookies(req.headers?.cookie);
    if (cookies.ayunex_csrf && !verifyCsrfMatch(cookies.ayunex_csrf, req.headers["x-csrf-token"])) {
      return res.status(403).json({ ok: false, error: "CSRF validation failed." });
    }
    if (!emailOtpReady) {
      return res.status(503).json({
        ok: false,
        error: "Email OTP delivery is not configured yet. Set RESEND_API_KEY, AUTH_FROM_EMAIL, and AYUNEX_SESSION_SECRET in Vercel Project Settings.",
      });
    }
    let body;
    try { body = await readJson(req, 4096); } catch (e) { return res.status(400).json({ ok: false, error: e.message }); }
    const email = String(body?.email || "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ ok: false, error: "Valid email address required." });
    }
    const otp = createOtpRecord(email, getSessionSecret(), 600);
    const mailRes = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.RESEND_API_KEY}` },
      body: JSON.stringify({
        from: process.env.AUTH_FROM_EMAIL,
        to: [email],
        subject: "Your AYUNEX sign-in code",
        text: `Your one-time AYUNEX sign-in code is: ${otp.code}\n\nIt expires in 10 minutes. Never share this code.`,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!mailRes.ok) {
      return res.status(502).json({ ok: false, error: `Email delivery failed (HTTP ${mailRes.status}).` });
    }
    // Never return the raw OTP code to the client — only delivery status + salt/hash commitment when needed for stateless verify.
    return res.status(200).json({ ok: true, sent: true, expiresInSeconds: 600 });
  }

  if (action === "logout" && req.method === "POST") {
    res.setHeader("Set-Cookie", buildCookie("ayunex_session", "", { maxAge: 0 }));
    return res.status(200).json({ ok: true });
  }

  return res.status(400).json({ ok: false, error: `Unsupported auth action: ${action}` });
}
