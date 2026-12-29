# AYUNEX — Open Agentic Cloud OS

**Live Production App:** https://ayunex-open-agentic.vercel.app  
**License:** MIT

AYUNEX is an autonomous, cloud-native **Agentic AI Operating System** built on the **Open Agentic Web** specification. Open a single URL on desktop or mobile and run 11 collaborating agents with 4-wave DAG planning, live verification, Browser WASM OCR, English/Hindi/Hinglish voice, PDF/DOCX/XLSX/CSV file intelligence, encrypted vaults, and SHA-256 execution receipts — **with zero installation and zero API key required to try**.

## Core Features
- **11 Specialized Agents:** Coordinator, Planner, Research, Browser, Vision, OCR, Speech, Memory, Code, Reasoning, Writer — with ECDSA P-256 identities and dynamic Laplace-smoothed trust scores.
- **Autonomous Mission DAG & Replay:** Decomposes goals (e.g., *"Find best laptops under 70000 and compare"*) into 4 visual execution waves with Pause/Resume/Cancel, **Replay Live**, and **Export Timeline JSON**.
- **AI Trust Layer:** Expandable **`Why this answer?`** panel (`Plans · Executes · Verifies · Explains`), confidence scoring, hallucination/action-claim checks, and tamper-evident **SHA-256 receipt chain verification**.
- **Zero-Install Multimodal:** Client-side WASM OCR (`tesseract.js@7.0.0`, English/Hindi), Canvas vision metrics, Web Speech STT/TTS (`en-US`, `en-IN`, `hi-IN`), and optional `/api/stt` Whisper proxy.
- **File Intelligence:** Zero-dependency client parsers for **PDF**, **DOCX**, **XLSX**, **CSV** (IQR stats), TXT/MD/JSON/code, and images.
- **Cloud Workflows & 24/7 Scheduler:** Daily/interval templates (`Morning Briefing`, `AI & Tech News Pulse`, `Open Agentic Digest`, `Site Health Watch`), `POST /api/jobs`, and Vercel Cron (`/api/cron`, `0 3 * * *` UTC).
- **Agent Marketplace & Sandboxed Plugins:** Discover, create, edit, share, export, and delete custom agents; run JS plugins inside isolated Blob Web Workers (static ban on `eval`/`Function`/`globalThis`).
- **Privacy & Security:** PBKDF2 (`120k`) + AES-256-GCM encrypted browser vault, `Memory ON/OFF`, Private Ephemeral Mode, strict CSP (no `'unsafe-eval'`), SSRF protection (incl. CGNAT, IPv6 ULA, hex IPs, post-redirect re-checks), DLP secret redaction, prototype-pollution stripping, and executable upload blocking.
- **Optional AYUNEX Power Mode:** Explicitly opt-in loopback bridge (`127.0.0.1:47826/mcp`, 256-bit Bearer token) for offline Ollama, Whisper ONNX, Playwright, read-only diagnostics, and 6 allowlisted apps (`shell: false`).

## Open Agentic Web Endpoints
- `/.well-known/agent.json` — A2A Agent Card
- `/agent-manifest.json` — Open Agentic Web Manifest (`17` tools)
- `/agentic/ayunex_assistant.network.json` — 11-agent data-only graph
- `/llms.txt` & `/llms-full.txt` — LLM crawler context
- `/manifest.webmanifest` & `/sw.js` — Offline PWA shell

## Local Development
```bash
npm install
npm run dev        # http://127.0.0.1:5173
npm run typecheck  # tsc --noEmit
npm run build      # tsc --noEmit && vite build
npm test           # Vitest (11 files, 63 tests)
npm audit --omit=dev
```

## Optional Production Environment Variables (Vercel)
- AI Routing / STT: `GROQ_API_KEY`, `GEMINI_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `OPENROUTER_API_KEY`
- Database Sync (`db/schema.sql`): `DATABASE_URL`
- Auth & Sessions: `AYUNEX_SESSION_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `RESEND_API_KEY`, `AUTH_FROM_EMAIL`
- Billing & Cron: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `CRON_SECRET`

## Verified Quality Snapshot
- **Typecheck / Build / Audit:** exit `0`, `134.97 kB` (`45.99 kB` gzip) main chunk, `0` prod vulnerabilities.
- **Unit Tests:** `11/11` files, **`63/63` passed**.
- **Live E2E:** Cold load `1.5–2.1s`, `0` localhost requests, `0` console/page/CSP errors on standard demo flow, zero horizontal overflow across `1920×1080`, `1280×800`, `768×1024`, and `390×844`.

## Roadmap
1. Managed multi-device Postgres sync & live OAuth/OTP onboarding
2. Stripe billing activation (`Pro` & `Enterprise`) + distributed Redis rate limiting
3. Signed community plugin & portable agent registry
4. Custom domain (`ayunex.com`) & hourly/minute server crons (Vercel Pro)
