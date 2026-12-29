# AYUNEX — Open Agentic Web Challenge 2027 (Devpost Submission)

**Project Title:** AYUNEX  
**Live Website:** https://ayunex-open-agentic.vercel.app  
**GitHub Repository:** https://github.com/akshitmehta0305-coder/ayunex-open-agentic  
**Challenge:** Open Agentic Web Challenge 2027 (Cognizant AI Lab · MIT NANDA · Mozilla Otari · AWS)  
**License:** MIT

---

## Positioning Statement
> **AYUNEX is an open agentic web operating layer where AI agents can discover, collaborate, execute workflows, and provide verifiable trust.**

---

## Short Description (Tagline / Elevator Pitch)
AYUNEX is an open agentic web operating layer where AI agents discover one another, collaborate across parallel DAG workflows, enforce zero-trust security boundaries, and produce cryptographically verifiable SHA-256 trust receipts — running zero-install in any browser with optional local Power Mode.

---

## Long Description

### The Problem
Today's web lacks a trustworthy execution layer for autonomous multi-agent systems:
- Closed, proprietary platforms hide how answers are produced, drop verifiable source chains, and send sensitive prompts or API keys straight to opaque third-party servers.
- Local multi-agent frameworks demand gigabytes of Python, Docker, and model downloads — excluding everyday users on phones, Chromebooks, and 8 GB RAM laptops.
- Existing web agents rarely expose open discovery metadata, capability schemas, least-privilege permissions, or tamper-evident audit trails so peers and humans can verify what actually ran.

### Our Solution: AYUNEX
**AYUNEX** is an open agentic web operating layer built natively on the `open-agentic-web/1.0` specification. Open a single URL on desktop or mobile and you immediately have a live 11-agent collaborative network — zero download, zero signup, zero localhost required.

- **Left Rail:** Specialist studios and runtime mode switcher (`Cloud Mode`, `Private Ephemeral Mode`, optional `Power Mode`).
- **Center Workspace:** Goal-driven mission execution, multimodal WASM OCR, Hindi/English Voice Studio, Browser Agent, Agent Marketplace, Memory Center, and Security Center.
- **Right Rail (Live Agent Brain):** Real-time pipeline trace, verification state, active receipt ledger, and opt-in Desktop Power Mode status.

### What Makes It Complete
- **11-Agent Collaborative Network:** `Coordinator`, `Planner`, `Research`, `Browser`, `Vision`, `OCR`, `Speech`, `Memory`, `Code`, `Reasoning`, and `Writer` — each carrying an ECDSA P-256 DID fingerprint, least-privilege permission scope, and dynamic Laplace-smoothed trust score.
- **Autonomous 4-Wave Mission DAG:** Goals decompose automatically into `Context → Parallel Research → Verification → Synthesis`, complete with `Replay Live`, per-task **`Why:` reasoning**, confidence scoring, and **Timeline JSON export**.
- **Verifiable Trust Receipts:** Every tool invocation, delegation, and synthesis step appends to a **SHA-256 hash-chained receipt ledger** with one-click integrity verification (`Verify SHA-256 Chain`) plus a `"Why this answer?"` evidence panel (`VERIFIED` / `PARTIAL` / `CAUTION`).
- **Zero-Trust Security Layer:** HTTP + meta CSP without `'unsafe-eval'`, DLP secret/PII redaction, prompt-injection & Base64 evasion scanner, post-redirect SSRF guards (blocking metadata `169.254.169.254`, IPv6 ULA, CGNAT, numeric/hex IPs), `sly_data` stripping on every cross-agent message, human approval gates (`Deny Action` focused by default), and isolated Blob Web Worker plugins.
- **User-Controlled Memory & Vault:** IndexedDB 4-tier memory with sparse TF-IDF cosine search, interactive SVG Knowledge Graph, one-click export/wipe, and client-side PBKDF2 (`120k`) + **AES-256-GCM** encrypted vaults.
- **Optional Power Mode:** Never probed on load; users can explicitly connect an allowlisted loopback bridge (`127.0.0.1:47826/mcp`, `shell: false`) for local Ollama inference and host apps behind mandatory human approval modals.

---

## Technical Explanation

| Layer | Technologies & Implementation |
|---|---|
| **Open Agentic Web Spec** | Public `/.well-known/agent.json` (A2A `1.0`), `/agent-manifest.json` (all `17` JSON tool schemas + cloud-first `llm_router`), `/agentic/ayunex_assistant.network.json` (`sly_data` policy + trust baselines), `/llms.txt`, `/llms-full.txt`, CORS `GET, OPTIONS`, MCP JSON-RPC 2.0 client, and WebMCP (`navigator.modelContext`) registration. |
| **Browser-Native Runtime** | `src/core/openAgentic.ts` (validators, ECDSA P-256 DIDs, trust scoring, capability negotiation, `AgentMessageBus` with `sly_data` stripping, peer discovery) + `src/core/autonomousEngine.ts` (4-wave parallel DAG planner/runner/verifier/replay) + `src/core/modelRouter.ts` (cloud-first BYOK + optional Ollama). |
| **Zero-Install Multimodal** | Client-side WASM OCR (`tesseract.js@7.0.0`), zero-dependency PDF/DOCX/XLSX/CSV text extractors, Canvas vision metrics, Web Speech STT/TTS (EN, Indian EN, Hindi, Hinglish). |
| **Serverless Cloud Layer** | 10 Vercel functions (`health`, `chat`, `search` + Google News RSS, `browse`, `workflow`, `jobs`, `cron`, `stt`, `auth`, `billing`) with shared `_security.mjs` and `_auth.mjs` hardening. |
| **Data & Persistence** | Browser IndexedDB + sparse TF-IDF cosine vectors; optional 16-table PostgreSQL schema (`db/schema.sql`) with strict `user_id` FK isolation. |
| **Security & Plugin Sandbox** | HTTP + meta CSP (`wasm-unsafe-eval` only for OCR), `X-Frame-Options: DENY`, `Permissions-Policy`, static ban on `eval`/`Function`/`globalThis` inside Blob Web Worker plugins, PBKDF2 (`120k`) + AES-256-GCM encrypted vault. |
| **Verification** | `npm run typecheck` (`0`), `npm test` (`11/11` files, `63/63` tests passed), `npm run build` (`0`), `npm audit --omit=dev` (`0` vulnerabilities). |

---

## Innovation Explanation

1. **Verifiable Trust as a First-Class Web Primitive:** Most multi-agent demos show text boxes with no proof of execution. AYUNEX links every action into a tamper-evident **SHA-256 hash chain** paired with ECDSA P-256 agent identities, Laplace-smoothed reputation scores, and a live `"Why this answer?"` grounding panel.
2. **True Open-Web Interoperability:** Any external peer or crawler can inspect `/agent-manifest.json`, `/.well-known/agent.json`, `/agentic/ayunex_assistant.network.json`, and `/llms.txt` over HTTPS with CORS enabled, validate all 17 live tool schemas, and negotiate capabilities with `sly_data` stripping enforced on the message bus.
3. **Zero-Install Meets Zero-Trust on Consumer Hardware:** By combining Fast-Native deterministic tools, lazy WASM OCR, sparse TF-IDF vectors, and isolated Blob Web Workers, AYUNEX executes real multi-agent workflows smoothly on phones (`390×844`) and 8 GB RAM dual-core laptops — with no API key required to evaluate.
4. **Consent-Gated Hybrid Bridge:** Keeps the open web pure (`0` localhost requests on boot) while letting advanced users opt into local Ollama or allowlisted host actions behind explicit human approval modals.

---

## Impact Explanation

- **Democratizes Open Agentic Computing:** Anyone — students, researchers, small teams, and developers in emerging markets — gets real multi-agent orchestration, Hindi/Hinglish voice, private OCR, and document intelligence from a single browser link without expensive GPUs or technical setup.
- **Unlocks Enterprise & Regulated Adoption:** By shipping DLP secret redaction, prompt-injection defense, SSRF blocking, `sly_data` stripping, human approval gates, and verifiable SHA-256 receipt chains at the operating layer, AYUNEX addresses the core security blockers preventing enterprises from trusting autonomous web agents.
- **Advances the Open Agentic Web Ecosystem:** Open-sourced under MIT with reusable validators, manifests, sandboxed plugin workers, and a 4-tier SaaS readiness model (**Guest** → **Free** → **Pro** → **Enterprise**), giving builders a reference architecture for interoperable, verifiable web agents.

---

## Demo & Honest Limitations
- **Live URL:** https://ayunex-open-agentic.vercel.app
- **Human-Voice Demo Script (<2 min):** [`submission-package/Video/human-final/HUMAN-NARRATION-SCRIPT.md`](../submission-package/Video/human-final/HUMAN-NARRATION-SCRIPT.md)
- **Honest Limitations:** Managed server LLM keys, Postgres (`DATABASE_URL`), OAuth/OTP, Stripe billing, and `CRON_SECRET` are optional environment variables (surfaces report `Env Needed` / `503` cleanly when unset); custom domain `ayunex.com` is not yet DNS-bound; once-daily Vercel Hobby cron (`0 3 * * *` UTC).
