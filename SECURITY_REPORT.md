# AYUNEX 8.0 — Enterprise Security Report

## Zero-Trust Controls Implemented & Verified

| Boundary | Control | Location |
|---|---|---|
| **SSRF Defense** | Blocks `http://`, embedded creds, `localhost`, `127.*`, `0.0.0.0`, `::`, `::1`, `::ffff:*`, `fe80::`, `fc00::`/`fd00::` ULA, `100.64.0.0/10` CGNAT, numeric/hex IPs (`2130706433`, `0x7f000001`), RFC 1918 private LAN, `169.254.*`, `metadata.google.internal`, `.local`/`.internal`, plus **post-redirect** re-validation | `api/_security.mjs`, `src/core/security.ts` |
| **HTTP & Browser Headers** | `Content-Security-Policy` **without `'unsafe-eval'`** (`wasm-unsafe-eval` only for `tesseract.js`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`/`SAMEORIGIN`, `Referrer-Policy`, `Permissions-Policy: camera=(), microphone=(), geolocation=()` | `index.html`, `vercel.json`, `api/_security.mjs` |
| **Prototype Pollution** | Recursive stripping of `__proto__`, `constructor`, `prototype` on every JSON request body | `api/_security.mjs` (`stripDangerousKeys`) |
| **CSRF & Auth Boundaries** | Double-submit `ayunex_csrf` cookie + `X-CSRF-Token`, HS256 JWT sessions, `HttpOnly`/`SameSite` cookies, `CRON_SECRET` Bearer guard on `/api/cron` & `DELETE /api/jobs` | `api/_auth.mjs`, `api/auth.mjs`, `api/cron.mjs`, `api/jobs.mjs` |
| **Rate Limiting** | Sliding-window per-IP rate limits with `429` + `Retry-After` on `/api/search`, `/api/browse`, `/api/chat`, `/api/workflow`, `/api/jobs`, `/api/stt`, `/api/auth` | `api/_security.mjs` |
| **File Upload Security** | Rejects `.exe`, `.msi`, `.bat`, `.cmd`, `.ps1`, `.sh`, `.dll`, `.scr`, `.vbs`, `.jar`, null bytes, path traversal, and files `> 10 MB`; strict extension allowlist | `src/core/security.ts` (`validateFileUpload`) |
| **DLP & Prompt Injection** | Redacts OpenAI/Groq/Google/Anthropic/NVIDIA/GitHub/AWS/Slack keys, private keys, emails, phones; detects override/exfiltration/jailbreak & Base64 evasion | `src/core/security.ts`, `api/_security.mjs` |
| **AI Trust & Grounding** | `verifyGroundedResponse()` flags fabricated action claims without tool execution; `"Why this answer?"` evidence panel (`Plans · Executes · Verifies · Explains` with color-coded `VERIFIED` / `PARTIAL` / `CAUTION` pill) + per-task confidence & reasoning | `src/core/security.ts`, `src/components/CommandView.tsx` |
| **Data Encryption & Isolation** | Client-side PBKDF2 (`120,000` iterations) + **AES-256-GCM** encrypted user vaults & files with permission scopes and TTL auto-deletion; strict `user_id` FK isolation in `db/schema.sql` | `src/core/cloudVault.ts`, `db/schema.sql` |
| **Human Approval Gates** | Explicit approval modal before `save_note` writes, MCP/A2A calls, and external URL mission steps (`requireApprovalForNetwork`) | `src/components/ApprovalModal.tsx`, `src/core/autonomousEngine.ts` |
| **Plugin Isolation** | Custom JS plugins execute inside isolated Blob Web Workers (no DOM, no storage); static ban on `eval`, `Function`, `globalThis` | `src/core/plugins.ts` |
| **Audit Integrity** | SHA-256 hash-chained execution receipt ledger with live `Verify Chain` check | `src/core/security.ts` |

## Honest Security Limitations
1. **Desktop `4.1.0-pilot.1` binaries** (external product, untouched): 13/14 binaries are unsigned and AYUNEX Orb binds plaintext `0.0.0.0:47821` on launch (documented in audit report).
2. **Server env vars currently unset on Vercel:** rate limits run per warm serverless instance; attach `UPSTASH_REDIS` or Cloudflare WAF for global multi-region rate limiting at high commercial scale, and set `CRON_SECRET` to lock `/api/cron` and `DELETE /api/jobs`.
3. **BYOK keys:** stored strictly in browser tab memory only (never sent to AYUNEX servers).
