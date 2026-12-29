# AYUNEX

> **AYUNEX is an open agentic web operating layer where AI agents can discover, collaborate, execute workflows, and provide verifiable trust.**

[![Live Demo](https://img.shields.io/badge/Live_Demo-ayunex--open--agentic.vercel.app-0ea5e9?style=for-the-badge)](https://ayunex-open-agentic.vercel.app)
[![Open Agentic Web](https://img.shields.io/badge/Spec-open--agentic--web%2F1.0-2dd4bf?style=for-the-badge)](https://ayunex-open-agentic.vercel.app/agent-manifest.json)
[![Tests](https://img.shields.io/badge/Vitest-63%2F63_passing-22c55e?style=for-the-badge)](#verification)
[![Security](https://img.shields.io/badge/npm_audit-0_vulnerabilities-22c55e?style=for-the-badge)](#security--verifiable-trust)
[![License: MIT](https://img.shields.io/badge/License-MIT-818cf8?style=for-the-badge)](LICENSE)

Built for the **Open Agentic Web Challenge 2027** (Cognizant AI Lab · MIT NANDA · Mozilla Otari · AWS).

- **Live Website:** https://ayunex-open-agentic.vercel.app
- **Repository:** https://github.com/akshitmehta0305-coder/ayunex-open-agentic
- **Zero-Install Guest Mode:** Open the URL on desktop or mobile — no download, no signup, no API key, and no localhost required.

![AYUNEX Open Agentic OS](submission-package/Screenshots/homepage.png)

---

## Why AYUNEX?

Today's agent experiences force a false trade-off between accessibility and trust:
- Proprietary cloud interfaces hide tool execution, drop source verification, and expose sensitive prompts or keys to opaque servers.
- Local multi-agent stacks require gigabytes of Python, Docker, and model downloads that lock out everyday users on phones or 8 GB laptops.

**AYUNEX solves both** with a standards-compliant, browser-native operating layer that executes multi-agent DAG workflows directly in the browser, enforces zero-trust boundaries at runtime, and proves every action through a **SHA-256 hash-chained receipt ledger**.

---

## Core Capabilities

| Capability | Implementation |
|---|---|
| **Open Agentic Web Discovery** | Live `/agent-manifest.json` (`17` tool schemas), `/.well-known/agent.json` (A2A `1.0`), `/agentic/ayunex_assistant.network.json`, `/llms.txt`, `/llms-full.txt`, CORS `GET, OPTIONS`, WebMCP (`navigator.modelContext`) |
| **11-Agent Collaboration Network** | `Coordinator`, `Planner`, `Research`, `Browser`, `Vision`, `OCR`, `Speech`, `Memory`, `Code`, `Reasoning`, and `Writer` with ECDSA P-256 DID fingerprints and Laplace-smoothed dynamic trust scores |
| **Autonomous 4-Wave Mission DAG** | Decomposes goals into `Context → Parallel Research → Verification → Synthesis`, with live **`Replay Live`**, per-task **`Why:` reasoning**, and **Timeline JSON export** |
| **Verifiable Trust Layer** | Tamper-evident **SHA-256 hash-chained receipt ledger**, one-click **`Verify SHA-256 Chain`**, and `"Why this answer?"` grounding panel (`VERIFIED` / `PARTIAL` / `CAUTION`) |
| **Zero-Trust Security** | HTTP + meta CSP (no `'unsafe-eval'`), `X-Frame-Options: DENY`, DLP secret/PII redaction, prompt-injection & Base64 evasion guard, SSRF blocking (post-redirect, IPv6 ULA, CGNAT, numeric/hex IPs), `sly_data` stripping, isolated Blob Web Worker plugins |
| **Client-Side Multimodal Stack** | Zero-install WASM OCR (`tesseract.js@7`), zero-dep PDF/DOCX/XLSX/CSV parsers, Canvas vision metrics, Web Speech STT/TTS (EN / Indian EN / Hindi / Hinglish) |
| **User-Controlled Memory & Vault** | IndexedDB 4-tier memory (`conversation`, `task`, `knowledge`, `long_term`), sparse TF-IDF cosine search, interactive SVG Knowledge Graph, Private Ephemeral Mode, PBKDF2 (`120k`) + **AES-256-GCM** encrypted vault |
| **Multi-Provider Router & Power Mode** | Cloud-first BYOK router (Groq, Gemini, OpenAI, Anthropic, OpenRouter, DeepSeek, Mistral, NVIDIA, etc.) + optional loopback **AYUNEX Power Mode** (`127.0.0.1:47826/mcp`, `shell: false`, strict human approval modal) |

---

## Live Product Gallery

| 4-Wave Autonomous Mission DAG | Zero-Trust Security Center |
|---|---|
| ![Mission DAG](submission-package/Screenshots/mission-planner-dag.png) | ![Security Center](submission-package/Screenshots/security-center.png) |

| SHA-256 Receipt Verification | 11-Agent Network Graph |
|---|---|
| ![Trust Receipts](submission-package/Screenshots/receipt-chain-verified.png) | ![Agent Graph](submission-package/Screenshots/agent-graph.png) |

| Client-Side WASM OCR | Optional Power Mode Approval Gate |
|---|---|
| ![WASM OCR](submission-package/Screenshots/vision-ocr.png) | ![Approval Modal](submission-package/Screenshots/approval-modal.png) |

---

## Architecture

![AYUNEX Architecture](submission-package/Diagrams/architecture.png)

1. **Browser OS Layer (`src/`):** React 18 + TypeScript + Vite 6 PWA, lazy-loaded studio views, Service Worker shell cache, IndexedDB memory, WASM OCR, and isolated Blob Web Worker plugin sandbox.
2. **Open Agentic Runtime (`src/core/`):**
   - `openAgentic.ts` — manifest/card validators, ECDSA P-256 agent identities, Laplace trust scoring, capability negotiation, `AgentMessageBus` (`sly_data` stripping), A2A peer discovery, MCP JSON-RPC 2.0 client, WebMCP registration.
   - `autonomousEngine.ts` — 4-wave DAG planner, parallel task runner, verifier, replay trace, approval checkpoints.
   - `security.ts` — DLP redaction, Base64 evasion detection, SSRF guard, SHA-256 receipt chaining, upload validation.
3. **Serverless API Layer (`api/`):** 10 Vercel functions (`health`, `chat`, `search` + Google News RSS, `browse`, `workflow`, `jobs`, `cron`, `stt`, `auth`, `billing`) with shared `_security.mjs` and `_auth.mjs`.
4. **Database Schema (`db/schema.sql`):** 16-table PostgreSQL schema with strict `user_id` isolation (optional for cloud persistence).
5. **Optional Local Power Mode (`desktop-bridge/`):** Opt-in loopback bridge (`127.0.0.1:47826/mcp`, never probed on load) for allowlisted host actions and local Ollama inference.

---

## Open Agentic Web Endpoints

| Endpoint | Purpose |
|---|---|
| [`/.well-known/agent.json`](https://ayunex-open-agentic.vercel.app/.well-known/agent.json) | A2A Agent Card (`protocolVersion: 1.0`, `open-agentic-web/1.0`, 11 skills) |
| [`/agent-manifest.json`](https://ayunex-open-agentic.vercel.app/agent-manifest.json) | Open Agentic Web manifest with cloud-first router & JSON Schemas for all 17 tools |
| [`/agentic/ayunex_assistant.network.json`](https://ayunex-open-agentic.vercel.app/agentic/ayunex_assistant.network.json) | Data-only 11-agent network definition graph with `sly_data` policy |
| [`/llms.txt`](https://ayunex-open-agentic.vercel.app/llms.txt) | Concise crawler/agent discovery summary |
| [`/llms-full.txt`](https://ayunex-open-agentic.vercel.app/llms-full.txt) | Extended architecture, protocol, and security reference |
| [`/api/health`](https://ayunex-open-agentic.vercel.app/api/health) | Serverless readiness probe |

---

## Installation & Local Development

**Requirements:** Node.js `>= 20` and npm.

```bash
git clone https://github.com/akshitmehta0305-coder/ayunex-open-agentic.git
cd ayunex-open-agentic
npm install
```

### Run Locally
```bash
npm run dev        # Starts Vite dev server at http://127.0.0.1:5173
npm run typecheck  # Strict TypeScript check
npm test           # Run Vitest unit & security suite
npm run build      # Production build to dist/
npm start          # Serve dist/ via Node Express server (server.mjs)
```

### Optional Environment Setup
AYUNEX works immediately in **Guest Mode** with zero `.env` file. For optional server-managed providers, PostgreSQL sync, OAuth, or billing:

```bash
cp .env.example .env.local
# Fill in only the optional keys you want to enable. Never commit .env files.
```

See [`.env.example`](.env.example) for the complete list (`GROQ_API_KEY`, `GEMINI_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `DATABASE_URL`, `JWT_SECRET`, `CRON_SECRET`, `STRIPE_*`, etc.).

### Optional Local Ollama (Power Mode)
```powershell
$env:OLLAMA_ORIGINS = "http://127.0.0.1:5173,https://ayunex-open-agentic.vercel.app"
ollama serve
```

---

## Security & Verifiable Trust

- **No hardcoded secrets:** All API keys in tests (`sk-1234...`, `gsk_1234...`) are intentional synthetic strings used to prove DLP redaction; real BYOK keys stay strictly in browser tab memory.
- **Defense-in-depth:** Post-redirect SSRF guards, recursive prototype-pollution stripping (`__proto__`/`constructor`/`prototype`), executable upload rejection, HTTP + meta CSP without `'unsafe-eval'`, isolated Blob Web Workers (static ban on `eval`/`Function`/`globalThis`), human approval modal (`Deny Action` focused by default), and SHA-256 hash-chained receipts.
- **Honest limitations:** Managed server LLM keys, Postgres (`DATABASE_URL`), OAuth/OTP, Stripe, and `CRON_SECRET` are optional and show `Env Needed` / `503` until configured in Vercel. See [SECURITY_REPORT.md](SECURITY_REPORT.md) and [docs/OPEN-AGENTIC-COMPLIANCE.md](docs/OPEN-AGENTIC-COMPLIANCE.md).

---

## Verification

Latest automated checks executed before submission:
- `npm run typecheck` — exit `0`
- `npm test` — `11/11` test files, `63/63` tests passed
- `npm run build` — exit `0` (clean Vite 6 production bundle)
- `npm audit --omit=dev` — `0` vulnerabilities

---

## Documentation

- [Open Agentic Web Compliance & Judge Review](docs/OPEN-AGENTIC-COMPLIANCE.md)
- [Final Architecture](FINAL_ARCHITECTURE.md) · [Detailed Architecture Docs](docs/ARCHITECTURE.md)
- [Security Report](SECURITY_REPORT.md)
- [API & MCP Reference](docs/API.md)
- [Sandboxed Plugin SDK](docs/PLUGINS.md)
- [Deployment Guide](docs/DEPLOYMENT.md)
- [Devpost Submission Text](devpost/SUBMISSION.md)
- [Final Submission Checklist](FINAL_SUBMISSION_CHECKLIST.md)
- [Human-Voice Demo Script (<2 min)](submission-package/Video/human-final/HUMAN-NARRATION-SCRIPT.md)

## Repository Layout

```text
ayunex-open-agentic/
├── api/                 # 10 Vercel serverless functions + _security.mjs / _auth.mjs
├── db/                  # PostgreSQL 16-table schema (user_id isolated)
├── desktop-bridge/      # Optional allowlisted loopback Power Mode bridge
├── devpost/             # Devpost submission copy & vector diagram
├── docs/                # Architecture, API, compliance, plugins, deployment guides
├── public/              # Open Agentic Web manifests, .well-known/agent.json, llms.txt, PWA
├── src/
│   ├── components/      # 17 modular UI views & modals (lazy-loaded studios)
│   ├── core/            # Open Agentic runtime, DAG engine, security, memory, router, tools
│   └── types/           # Strict TypeScript definitions
├── submission-package/  # Screenshots, SVG/PNG diagrams, branding, docs, human demo guide
├── tests/               # 11 Vitest unit, security, routing, and compliance suites
├── .env.example         # Safe optional environment variable template
├── server.mjs           # Node/Express production static server (Railway/self-host)
└── vercel.json          # Vercel routing, cron, CORS & hardened security headers
```

## License

[MIT License](LICENSE) © 2026 AYUNEX Contributors
