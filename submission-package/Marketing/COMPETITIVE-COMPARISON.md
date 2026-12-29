# AYUNEX — Competitive Comparison Matrix

*Objective feature comparison based on publicly available capabilities as of December 2026.*

| Capability | **AYUNEX** | ChatGPT | Manus | Claude | OpenAI Operator | Microsoft Copilot | Perplexity |
|---|---|---|---|---|---|---|---|
| Zero-install browser + mobile | **YES** | YES | YES | YES | Partial | YES | YES |
| Works without login or API key | **YES** | Limited | NO | Limited | NO | Limited | Limited |
| 11-agent DAG + wave visualization | **YES** | NO | Partial | NO | NO | NO | NO |
| Human approval modal per risky action | **YES** | Partial | Partial | Partial | YES | Partial | NO |
| SHA-256 verifiable receipt chain | **YES** | NO | NO | NO | NO | NO | NO |
| `"Why this answer?"` trust & DLP panel | **YES** | NO | NO | NO | NO | Partial | Partial |
| Client-side WASM OCR (no upload) | **YES** | NO | NO | NO | NO | NO | NO |
| EN / Indian English / Hindi voice | **YES** | YES | NO | Partial | NO | YES | Partial |
| AES-256-GCM encrypted browser vault | **YES** | NO | NO | NO | NO | NO | NO |
| Open Agentic Web (`agent.json`, `llms.txt`) | **YES** | NO | NO | NO | NO | NO | NO |
| BYOK multi-provider routing | **YES** | NO | NO | NO | NO | NO | NO |
| Custom agent creator + portable cards | **YES** | GPTs | NO | Projects | NO | Agents | Spaces |
| Sandboxed Web Worker plugins | **YES** | NO | NO | NO | NO | NO | NO |
| Optional private local Power Mode | **YES** | NO | NO | NO | NO | Partial | NO |

## Where AYUNEX Wins Clearly
1. **Trust & Auditability:** Only platform in this set combining `"Why this answer?"`, DLP secret redaction, SSRF guards, human approval gates, and a live verifiable SHA-256 receipt chain inside the browser.
2. **Zero-Friction Openness:** First-time visitors execute real live tools (Morning Briefing, Mission DAG, WASM OCR, Voice, Marketplace) in seconds with **zero login and zero API key**.
3. **True Hybrid Freedom:** Runs 100% in the cloud by default (zero localhost), supports BYOK across 8+ providers, and optionally links private local hardware through AYUNEX Power Mode.

## Honest Trade-Offs
- Frontier reasoning quality without BYOK/server keys relies on Fast-Native deterministic tools; adding a Groq/Gemini/OpenAI/Anthropic key unlocks full LLM synthesis.
- Cloud Browser Agent performs SSRF-guarded HTTP/HTML extraction rather than interactive authenticated cloud Chromium clicks (which remain available via optional Power Mode Playwright).
