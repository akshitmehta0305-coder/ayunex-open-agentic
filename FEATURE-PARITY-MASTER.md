# AYUNEX 7.0 — Master Feature Parity Audit (`app.asar` Source of Truth)

Audited directly from `C:\Users\HP\AppData\Local\Programs\AYUNEX\resources\app.asar` (`ayunex-desktop@4.1.0-pilot.1`, all 51 entries) against **AYUNEX 7.0 Cloud OS** (`https://ayunex-open-agentic.vercel.app`).

**Legend:**
- `Cloud Native` — works in any browser with zero install, zero localhost, zero EXE.
- `Cloud + Desktop Enhanced` — works independently in browser/cloud; optional Desktop Power Mode (`127.0.0.1:47826/mcp`) adds offline/native OS enhancements.
- `Desktop Only (OS Privilege)` — requires Windows Win32/UAC/USB/LAN APIs inaccessible to standard web browsers; preserved intact in AYUNEX Desktop `4.1.0-pilot.1`.

---

## 1. Complete `app.asar` Module-by-Module Matrix

| Feature Name | `app.asar` File | Desktop Implementation | Cloud Implementation | Browser Implementation | Status |
|---|---|---|---|---|---|
| Multi-Provider AI Chat | `electron/provider-runtime.js` | `ProviderRuntime` HTTP router | `api/chat.mjs` (SSE, Fast → Powerful fallback) | Client BYOK router (`src/core/modelRouter.ts`, 8+ providers, multi-turn history) | Cloud + Desktop Enhanced |
| Unified AI Engine | `electron/native-core/unified-ai-engine.js` | `UnifiedAIEngine` prompt orchestration | `api/chat.mjs`, `api/jobs.mjs` | `src/core/agents.ts` + `src/core/autonomousEngine.ts` | Cloud Native |
| Autonomous Agent Loop | `electron/native-core/autonomous-agent.js` | `AutonomousAgent` JSON tool loop + `inferFallbackToolForGoal` | `api/jobs.mjs` (Planner → parallel workers → Verifier) | 11-agent DAG + Pause/Resume/Cancel + Fast-Native deterministic tools | Cloud + Desktop Enhanced |
| Task Helper & Caching | `electron/native-core/task-helper-model.js` + `task-helper-weights.json` | Domain policy + `ReadOnlyResultCache` + perf tracker | Serverless rate limiting & caching | `LRUCache` + `READ_ONLY_CACHE_TTLS_MS` in `src/core/nativeCore.ts` | Cloud Native |
| Expert Rule Engine | `electron/native-core/expert-systems.js` | `ExpertSystemEngine` (10 domain rules) | Server DLP + SSRF rules in `api/_security.mjs` | `ExpertSystemEngine` (7 rules incl. `ZERO_LOCALHOST_CLOUD_GUARD`, `LANG_CODE_MIXED_HINT`) | Cloud Native |
| CS Foundations (DSA/Security/NLP) | `electron/native-core/cs-foundations.js` | `LRUCache`, KMP secret scan, language script detection, Kalman/PID | `api/_security.mjs` secret redaction | `LRUCache`, `detectLanguageAndScript` (`en`/`hi`/`hi-latn`), DLP scanner | Cloud + Desktop Enhanced |
| Localized Bilingual Copy | `electron/native-core/response.js` | `resolveLocale`, `localizedCopy` (EN/HI) | `?hl=en-IN` news RSS support | `localizedCopy` (`en-IN` / `hi-IN` / `en-US`) + personalization profile | Cloud Native |
| Knowledge Graph & Memory | `electron/native-core/knowledge-graph.js` | `LocalKnowledgeGraph` JSON store | `db/schema.sql` (`memories`, `conversations`, `messages`) | IndexedDB 4-tier memory, sparse TF-IDF cosine search, SVG KG, Memory ON/OFF toggle | Cloud + Desktop Enhanced |
| Speech-to-Text (Whisper) | `electron/local-speech.js` + `assets/speech/whisper-tiny/*.onnx` | `sherpa-onnx-node` offline INT8 Whisper-tiny | `api/stt.mjs` (Groq/OpenAI Whisper proxy when key set) | Zero-install Browser Web Speech API (`en-US`, `en-IN`, `hi-IN`) | Cloud + Desktop Enhanced |
| Wake Word & Floating Orb | `orb/index.html`, `orb/orb.js`, `orb/wake-command.js` | Always-on-top Electron Orb + continuous mic wake-word | N/A (browser tabs cannot stay always-on-top) | Hands-free mic button inside AI Workspace & Voice Studio | Desktop Only (OS Privilege) |
| Vision Analysis | `electron/local-vision.js` | Ollama CPU vision models (`granite3.2-vision:2b`) | Vision LLM routing via BYOK / `/api/chat` | Canvas quality metrics (resolution, luminance, contrast, sharpness, dominant color) + `Ctrl+V` paste | Cloud + Desktop Enhanced |
| OCR Extraction | `tesseract.js` + `@tesseract.js-data/eng` | Offline `tesseract.js` + desktop `ocr_image` MCP tool | Zero-install browser WASM execution | Lazy-loaded `tesseract.js@7.0.0` WASM OCR (`eng`/`hin`, verified 94% conf) | Cloud + Desktop Enhanced |
| Browser Automation | `electron/automation-runtime.js` | `playwright-core` + `assertHttpsUrl` | `api/browse.mjs` + `api/workflow.mjs` (SSRF-guarded, post-redirect check) | Browser Agent UI + Automation Timeline + optional Playwright MCP (`47826`) | Cloud + Desktop Enhanced |
| Live Search / Weather / News | `electron/native-automation.js` (`fetchWeather`, `fetchNews`, `fetchKnowledge`) | Node HTTPS fetchers | `api/search.mjs` (Wikipedia OpenSearch + `?mode=news` Google News RSS) | `web_search`, `weather_lookup` (Open-Meteo), `news_headlines` (5m LRU cache) | Cloud Native |
| File Intelligence & Office Parsing | `officeparser` (`8.9.0`), `performUserFileOp` | Local Office/PDF parsing + Desktop file ops | `db/schema.sql` (`files` w/ TTL & scopes) | Zero-dep **DOCX**, **XLSX**, **PDF**, **CSV** IQR stats, TXT/MD/JSON/code, `create_text_file` download, AES-256-GCM Encrypted File Vault | Cloud + Desktop Enhanced |
| Workflow Scheduler | `electron/native-core/workflow-scheduler.js` | Local `setInterval` templates (Morning Briefing, etc.) | `api/cron.mjs` (24/7 Vercel Cron `0 3 * * *` UTC) + `api/jobs.mjs` | Cloud Workflow Scheduler (daily/interval, Run Now, Pause/Enable, Delete) | Cloud + Desktop Enhanced |
| Clipboard History | `electron/native-core/power-features.js` (`ClipboardHistoryStore`) | Host OS clipboard polling + disk/RAM/process metrics | N/A (privacy boundary) | Session `ClipboardHistoryStore` (`clipboard_write` + `clipboard_history`) | Cloud + Desktop Enhanced |
| Plugin / Skill Registry | `electron/automation-runtime.js` (`createSkillRegistry`) | Node skill execution | N/A | Isolated **Blob Web Worker** plugins + Sandbox Monitor + Custom Agent Creator/Share | Cloud Native |
| Local MCP Server | `electron/native-core/local-mcp-server.js` | `127.0.0.1:47825` MCP JSON-RPC | Open Agentic Web discovery endpoints (`CORS=*`) | WebMCP + consent-gated MCP JSON-RPC client (`47826` sidecar bridge) | Cloud + Desktop Enhanced |
| Security & Crypto | `electron/native-core/security.js` | ReplayGuard, timingSafeMatch, AES envelope | `api/_security.mjs` + `api/_auth.mjs` (HS256 JWT, CSRF, rate limit, SSRF, DLP) | PBKDF2 (`120k`) + AES-256-GCM vault, CSP without `'unsafe-eval'`, SHA-256 receipt chain | Cloud Native |
| Auth & Commercial Plans | `electron/native-core/commercial-readiness.js` | Offline license checksum & state JSON | `api/auth.mjs` (Google OAuth / Email OTP) + `api/billing.mjs` (Stripe-ready) | Guest Mode + Free / Pro / Enterprise quota & plan dashboard | Cloud + Desktop Enhanced |
| OAuth Loopback Connectors | `electron/connectors-oauth.js` | `127.0.0.1` PKCE OAuth for Google/Microsoft/Telegram | `api/auth.mjs` web OAuth callback | `email_draft` (`mailto:`) + `calendar_ics` (`.ics` RFC 5545) | Cloud + Desktop Enhanced |
| Runtime Core Index | `electron/native-core/index.js` | `NativeCoreRuntime` wiring | Serverless module graph (`10/12` Hobby functions) | `src/core/nativeCore.ts` + `src/App.tsx` | Cloud Native |
| Electron Main & Preload | `electron/main.js`, `electron/preload.js`, `electron/startup-error.html`, `assets/icon.*` | 217 IPC handlers, tray, window hardening | Vercel HTTPS hosting | Responsive React 18 + Vite 6 PWA (`manifest.webmanifest`, `sw.js`, `/icon.svg`) | Cloud Native |
| Windows Input & UIA | `electron/win-input.js`, `electron/universal-control.js`, `electron/native-core/accessibility-nav.js`, `electron/native-core/screen-grid.js` | Win32 SendKeys, UIA tree, HWND focus, screen grid | Browser Agent alternative | Web UI interaction only | Desktop Only (OS Privilege) |
| Windows Admin & Power | `electron/native-core/admin-power.js`, `electron/native-core/power-continuity.js` | UAC tasks, `powercfg`, lid action | N/A | N/A | Desktop Only (OS Privilege) |
| Android Phone Control | `electron/native-core/phone-control.js` | `adb` + `scrcpy` USB/Wi-Fi control | N/A | Mobile-responsive web UI (`390×844` verified) | Desktop Only (OS Privilege) |
| Remote Companion / Tunnel / Alexa | `electron/native-core/remote-access.js`, `electron/native-core/wan-tunnel.js`, `electron/mobile-companion.js`, `electron/alexa-bridge.js`, `electron/alexa-services.js` | LAN HTTP server, `cloudflared` tunnel, Alexa skill | Public HTTPS SaaS URL replaces tunneling | Works directly in any mobile browser without tunneling | Cloud Native Replacement |
| Host Readiness Probe | `electron/native-core/readiness-check.js` | Local binary/RAM/disk probe | `api/health.mjs` (cloud readiness probe) | Live Agent Brain status pills (zero localhost in Cloud Mode) | Cloud + Desktop Enhanced |

---

## 2. Verification Summary
- **Zero install / zero localhost in Cloud Mode:** verified via automated Vitest (`src/core/agents.ts`) and live Playwright E2E (`0` requests to `127.0.0.1` / `localhost`, `0` console errors, `0` pageerrors, `0` CSP violations).
- **Desktop `4.1.0-pilot.1` untouched:** preserved intact as optional Power Mode via `AYUNEX 5.0 Open Agentic.lnk`.
