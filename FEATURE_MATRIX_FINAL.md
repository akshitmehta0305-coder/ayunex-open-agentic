# AYUNEX 8.0 — Final Feature Matrix Summary

Full 51-file `app.asar` audit lives in [FEATURE-PARITY-MASTER.md](./FEATURE-PARITY-MASTER.md). Below is the executive summary.

| Capability | Cloud Mode (Zero Install) | Browser-Only | Optional Desktop Power Mode |
|---|---|---|---|
| Multi-Provider Orchestration + History | `/api/chat` (SSE, Fast → Powerful) | BYOK (8+ providers, last 6 turns) | Local Ollama (`llama3.2:1b`, `qwen2.5-coder:1.5b`) |
| Autonomous DAG Engine | `/api/jobs` + 24/7 `/api/cron` | Planner → Parallel → Verifier → Writer, Pause/Resume/Replay/Export | `orchestrate_task` MCP tool |
| AI Trust Layer | Receipt SHA-256 hash | Confidence %, `Why this answer?`, grounding & DLP checks | Host receipt ledger |
| Voice AI (EN / Hindi / Hinglish) | `/api/stt` (Groq/OpenAI Whisper proxy) | Web Speech STT + `speechSynthesis` TTS | Offline `whisper-tiny` ONNX |
| Vision & OCR | Vision LLM routing | Canvas metrics + lazy WASM OCR (`tesseract.js@7`) | Desktop `ocr_image` + MediaPipe |
| File Intelligence | Encrypted vault schema (`db/schema.sql`) | PDF, DOCX, XLSX, CSV stats, TXT/code, `create_text_file`, upload security guard | Local `officeparser` |
| Browser Automation | `/api/browse`, `/api/search` (+ News RSS), `/api/workflow` | SSRF-guarded Automation Timeline + Cloud Scheduler | Headless Playwright (`47826`) |
| Memory & Personalization | Postgres schema ready | 4-tier IndexedDB + TF-IDF + KG + Profile + `Memory ON/OFF` | Reads Desktop `%APPDATA%` memory |
| Agent Marketplace & Plugins | Discovery endpoints (`CORS=*`) | Create/Edit/Share/Export/Delete agents + Blob Worker plugins | Native skills registry |
| Security & Privacy | JWT, CSRF, rate limits, SSRF, prototype guard | PBKDF2 + AES-256-GCM vault, CSP w/o `unsafe-eval`, Guest/Free/Pro/Enterprise | DPAPI `safeStorage` + Bearer token |
| OS-Privilege Automation | N/A | N/A | Win32 UIA/SendKeys, UAC, `powercfg`, ADB/`scrcpy`, wake-word Orb |
