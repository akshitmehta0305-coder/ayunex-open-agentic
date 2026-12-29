# AYUNEX 5.0 Architecture (Desktop 4.1 → Open Agentic Web 5.0)

## Phase 1 Baseline — AYUNEX Desktop 4.1.0-pilot.1
Audited directly from the installed application (`C:\Users\HP\AppData\Local\Programs\AYUNEX`):
- **Shell:** Electron `33.4.11` (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`), floating orb window.
- **Embedded Local AI:** `whisper-tiny` INT8 ONNX (`sherpa-onnx-node`), `tesseract.js` + `eng.traineddata.gz`, MediaPipe Face/Hand `.task` models, `TaskHelperModel` (`545 KB` weights).
- **Automation & Interop:** `playwright-core` (system Chrome/Edge), `officeparser`, loopback MCP server (`127.0.0.1:47825/mcp`), remote companion (`0.0.0.0:47821`), `intelligence/` modules (39 JS files).
- **Storage:** JSON flat files in `%APPDATA%\ayunex-desktop\` (`ayunex-knowledge-graph.json`, `ayunex-local-vector.json`, `ayunex-receipts.json`).
- **Key Gaps Fixed in 5.0:** Added strict CSP, stopped auto-exposing `0.0.0.0` HTTP server, moved to browser-first TypeScript PWA with IndexedDB + Service Worker, isolated plugins inside Blob Web Workers, and unified 11 agents under a single Open Agentic Web runtime.

## AYUNEX 5.0 System Diagram
```mermaid
flowchart TB
  User["User / External Peer Agent"] --> UI["React 18 + TS PWA (Lazy-Loaded Views)"]
  UI --> SW["Service Worker (Offline Shell)"]
  UI --> Coord["Coordinator Agent (DAG + Parallel Stage 1)"]
  Coord --> Sec["Security Layer (DLP, Injection, Base64, SSRF, sly_data)"]
  Coord --> Bus["Cross-Agent Message Bus (11 Agents + Trust Scores)"]
  Bus --> Spec["Planner | Research | Browser | Vision | OCR | Speech | Memory | Code | Reasoning | Writer"]
  Spec --> Tools["Universal Tool Layer (13 Real Tools)"]
  Spec --> Plugins["Sandboxed Web Worker Plugins"]
  Spec --> Mem["IndexedDB + Sparse TF-IDF Vectors + Knowledge Graph"]
  Coord --> Router["Model Router (Auto-Fallback + Telemetry)"]
  Router --> Ollama["Local Ollama (127.0.0.1:11434)"]
  Router --> Cloud["Cloud BYOK (Groq, Gemini, OpenAI, Anthropic, etc.)"]
  Tools --> MCP["Optional AYUNEX Desktop MCP (127.0.0.1:47825/mcp)"]
  Coord --> Ledger["SHA-256 Hash-Chained Receipt Ledger"]
```

## Security Posture
| Control | Implementation |
|---|---|
| CSP | Strict `<meta http-equiv="Content-Security-Policy">` blocking external scripts/objects |
| DLP / Secret Guard | Regex redaction for OpenAI, Groq, Gemini, Anthropic, NVIDIA, GitHub, AWS, Slack keys & PII |
| Prompt Injection | Heuristic + Base64 evasion scanner returning risk score `0–100` |
| SSRF Guard | Blocks `169.254.*`, `0.0.0.0`, embedded credentials, plaintext public HTTP |
| Data Isolation | Recursive `sly_data` stripping on every bus envelope & outbound call |
| Plugin Isolation | Blob Web Worker with shadowed `fetch`/`XHR`/`WebSocket`/`indexedDB` & 2.5s kill timer |
| Auditability | SHA-256 hash-chained receipt ledger with one-click integrity verification |
