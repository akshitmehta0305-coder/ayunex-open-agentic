# AYUNEX 5.0 Cloud Operating System Guide

AYUNEX 5.0 runs **cloud-first in any browser** with zero software installation, while keeping **AYUNEX Desktop 4.1 + Ollama + MCP Bridge** as an optional Advanced Private Runtime.

## Three Operating Modes
1. **Cloud Mode (Default):** Uses Vercel Serverless APIs (`/api/health`, `/api/search`, `/api/browse`, `/api/chat`) + browser-side AES-256-GCM encrypted account vaults. Zero desktop install required.
2. **Private Ephemeral Mode:** Zero persistence — conversations, memories, workflows, and receipts remain in tab RAM only and vanish when the tab closes.
3. **Advanced Desktop Mode (Optional):** Connects to your local AYUNEX Desktop `4.1` MCP Bridge (`127.0.0.1:47826/mcp`) for native offline Whisper-tiny STT, Tesseract OCR, Playwright automation, Python checks, and local Ollama (`127.0.0.1:11434`).

## Serverless Cloud API (`api/`)
| Endpoint | Method | Security Controls |
|---|---|---|
| `/api/health` | `GET` | Never returns secret values; reports configured provider names only |
| `/api/search?q=` | `GET` | Rate limited (`30/min/IP`), returns grounded Wikipedia citations |
| `/api/browse` | `POST` | Rate limited (`20/min/IP`), strict HTTPS + SSRF guard (blocks private/loopback/metadata/IPv6-mapped + post-redirect check) |
| `/api/chat` | `POST` | Rate limited (`20/min/IP`), automatic DLP secret redaction, `cheap` vs `powerful` routing tier |

## Optional Vercel Environment Variables
Add any combination in Vercel Project Settings → Environment Variables to enable zero-BYOK cloud chat:
- `GROQ_API_KEY` (recommended fast free tier)
- `GEMINI_API_KEY`
- `OPENAI_API_KEY`
- `ANTHROPIC_API_KEY`
- `OPENROUTER_API_KEY`
- `DATABASE_URL` (optional Postgres connection flag for multi-device sync)

## Encryption & Privacy
- Per-user accounts derive an `AES-GCM` `256`-bit key via `PBKDF2` (`120,000` iterations, `SHA-256`, random `16`-byte salt).
- Each user's vault payload is encrypted with a fresh `12`-byte random IV on every write.
- Users can export all data, delete memories only, delete their account, or wipe everything from **Privacy & Account**.
