# Deployment & Developer Guide

## Static Deployment (Vercel / Cloudflare Pages / Netlify / GitHub Pages)
AYUNEX 5.0 is a 100% static browser-native bundle (`dist/`). No backend server is required.
1. Run `npm run build` to generate `dist/`.
2. Serve `dist/` with SPA fallback to `index.html`.
3. Ensure CORS header `Access-Control-Allow-Origin: *` (`GET, OPTIONS`) is enabled on:
   - `/agent-manifest.json`
   - `/.well-known/agent.json`
   - `/agentic/*.json`
   - `/llms.txt` & `/llms-full.txt`

## Local Ollama Browser CORS
```powershell
$env:OLLAMA_MODELS = "D:\AYUNEX-Downloads\ollama-models"
$env:OLLAMA_HOST = "127.0.0.1:11434"
$env:OLLAMA_ORIGINS = "http://127.0.0.1:5173,http://127.0.0.1:4173"
ollama serve
```

## Connecting Optional AYUNEX Desktop 4.1 MCP Bridge
Open AYUNEX Desktop → Settings → Local MCP Server → copy the endpoint (`http://127.0.0.1:47825/mcp`) and Bearer token into AYUNEX 5.0 → Settings.

## Running Tests & Adding an Agent
- Run `npm test` (Vitest unit, security, memory, router, and plugin tests).
- To add an agent, append an `AgentDescriptor` to `INITIAL_AGENTS` in `src/core/agents.ts`, mirror it in `public/agentic/ayunex_assistant.network.json` and `public/.well-known/agent.json`, and update `selectAgentsForPrompt`.
