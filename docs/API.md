# AYUNEX 5.0 API & Protocol Reference

## Discovery Endpoints (CORS `GET, OPTIONS`)
- `GET /agent-manifest.json` — Stage 1 Open Agentic Web manifest (`ayunex_open_agentic`).
- `GET /.well-known/agent.json` — A2A Agent Card (`protocolVersion: "1.0"`, 11 skills).
- `GET /agentic/ayunex_assistant.network.json` — Complete 11-agent graph definition & `sly_data` policy.
- `GET /llms.txt` & `GET /llms-full.txt` — LLM-friendly context indexes.

## Experimental WebMCP
When `navigator.modelContext.registerTool` is available, AYUNEX registers:
- `ayunex_echo_check({ phrase })`
- `ayunex_read_notes()`

## MCP JSON-RPC 2.0 Client
`mcpJsonRpcCall(endpointUrl, method, params, bearerToken)`:
- Methods: `initialize`, `tools/list`, `tools/call`
- Enforces `validateSafeUrl`, constant-time bearer header forwarding, and 10s timeout.

## Universal Tool Layer (`src/core/tools.ts`)
| Tool | Effect | Description |
|---|---|---|
| `echo_check` | read | Grounded runtime verification receipt |
| `read_notes` / `save_note` | read / write* | IndexedDB notes (*human approval gate) |
| `memory_search` | read | Sparse TF-IDF cosine search |
| `web_search` / `weather_lookup` | network | Live Wikipedia OpenSearch & Open-Meteo APIs |
| `http_fetch` | network | SSRF-guarded HTTPS GET |
| `image_analyze` | read | Real Canvas luminance, contrast, sharpness, palette |
| `pdf_extract` | read | Client-side text/HTML/PDF stream extraction |
| `clipboard_write` | write | Browser Clipboard API |
| `email_draft` / `calendar_ics` | read | Safe `mailto:` URI & RFC 5545 `.ics` generator |
| `mcp_bridge_call` | network | Optional AYUNEX Desktop loopback MCP bridge |
