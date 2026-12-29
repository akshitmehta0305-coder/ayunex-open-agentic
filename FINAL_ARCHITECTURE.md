# AYUNEX 8.0 — Final Architecture

## Problem
Most AI assistants are thin cloud chatbots that lock users into a single model provider, hide credentials on opaque servers, require fragile desktop installs for real tools, and fabricate tool outcomes without cryptographic verification.

## Solution
**AYUNEX 8.0** is an independent, cloud-native **Agentic AI Operating System** that runs directly in any modern browser with **zero installation and zero localhost dependency**, while preserving **AYUNEX Desktop `4.1.0-pilot.1`** untouched as an optional Power Mode runtime.

## System Architecture

```text
Browser (React 18 + TypeScript + Vite 6 PWA, Service Worker, IndexedDB)
├── Left Rail: Navigation, Agents, Tools, Memory, Workflows
├── Center Workspace: AI Chat (multi-turn + attachments), Vision/OCR, Voice, Browser Agent, Marketplace, Privacy
└── Right Rail: Live Agent Brain (Steps, Verified Receipts, Memory, Pipeline Trace)
          │
          ├── Client Runtime (Zero Localhost in Cloud Mode)
          │     ├── autonomousEngine.ts (Planner → DAG → Parallel Agents → Verifier → Replay/Export)
          │     ├── nativeCore.ts (LRU TTL Cache, Expert System, EN/HI/Hinglish Detection, Scheduler)
          │     ├── tools.ts (17 manifest-synced tools incl. DOCX/XLSX/PDF/CSV, news, weather, time)
          │     ├── cloudVault.ts (PBKDF2 120k + AES-256-GCM accounts & encrypted file vault)
          │     ├── memory.ts (4-tier IndexedDB memory, sparse TF-IDF cosine search, SVG KG)
          │     ├── plugins.ts (Isolated Blob Web Worker sandbox)
          │     └── security.ts (DLP, injection, Base64 evasion, SSRF, upload check, trust verifier)
          │
          ├── Vercel Serverless APIs (10/12 Hobby limit)
          │     ├── /api/health    — readiness probe
          │     ├── /api/chat      — SSE streaming multi-provider router (Fast → Powerful fallback)
          │     ├── /api/search    — Wikipedia OpenSearch + Google News RSS (?mode=news)
          │     ├── /api/browse    — SSRF-guarded HTTPS page extractor (post-redirect check)
          │     ├── /api/workflow  — Search → Browse → Verify chain
          │     ├── /api/jobs      — Autonomous cloud background jobs + notifications
          │     ├── /api/cron      — 24/7 Vercel Cron (0 3 * * * UTC daily)
          │     ├── /api/stt       — Real Groq/OpenAI Whisper STT proxy (honest 503 w/o key)
          │     ├── /api/auth      — HS256 JWT, CSRF, Google OAuth, Email OTP
          │     └── /api/billing   — Free/Pro/Enterprise quota & Stripe readiness
          │
          ├── PostgreSQL Schema (db/schema.sql)
          │     users, sessions, conversations, messages, memories, files, oauth_accounts,
          │     email_otps, agents, agent_usage, subscriptions, workflows, permissions,
          │     background_jobs, notifications, audit_logs
          │
          └── Optional Desktop Power Mode (127.0.0.1:47826/mcp, Bearer token)
                Local Ollama, offline whisper-tiny ONNX, native Playwright, Win32 UIA/admin
```

## Cloud vs. Desktop Separation
- **Cloud Mode (default):** `0` requests to `127.0.0.1` / `localhost`. Runs on Windows, macOS, Linux, Android, and iPhone browsers.
- **Private Ephemeral Mode:** disables persistence of chats, memories, workflows, and notifications.
- **Desktop Power Mode (optional):** connects to `AYUNEX Desktop 4.1.0-pilot.1` via the authenticated sidecar bridge for OS-privileged automation and offline local inference.

## Business Scalability
- **Guest** ($0, no account) → **Free** ($0, encrypted vault + 100 runs/mo) → **Pro** ($19/mo, 2,500 runs/mo + Postgres sync) → **Enterprise** (custom, 100k runs/mo + SSO/SAML + private deployment).
- Serverless horizontal scaling on Vercel + Neon/Supabase Postgres (`db/schema.sql`).
