# AYUNEX 5.0 Desktop Bridge (Non-Destructive Upgrade)

Upgrades the installed **AYUNEX Desktop `4.1.0-pilot.1`** (`C:\Users\HP\AppData\Local\Programs\AYUNEX`) into **AYUNEX 5.0 Open Agentic Edition** without modifying a single byte of `AYUNEX.exe` or `app.asar`.

## How It Works
- Runs directly on AYUNEX Desktop's own Electron runtime (`ELECTRON_RUN_AS_NODE=1`) — **0 MB duplicate dependencies**.
- Reuses Desktop 4.1's native binaries directly:
  - `sherpa-onnx-node` + `whisper-tiny` INT8 ONNX (`whisper_stt_status`)
  - `tesseract.js` + `eng.traineddata.gz` (`ocr_image`)
  - `playwright-core` + system Edge/Chrome (`playwright_browse`)
  - Local Ollama `127.0.0.1:11434` (`ollama_generate`)
  - System Python `3.x` (`python_check`)
  - `%APPDATA%\ayunex-desktop\` (`memory_read_desktop`)
  - Full local pipeline (`orchestrate_task`)
- Binds strictly to **`127.0.0.1:47826/mcp`** (never `0.0.0.0`), protected by a 256-bit Bearer token stored at `%APPDATA%\ayunex-desktop\ayunex5-bridge-token.txt` and strict Origin allowlist (`https://ayunex-open-agentic.vercel.app` & loopback).
- Every tool call emits a SHA-256 hash-chained receipt in `%APPDATA%\ayunex-desktop\ayunex5-bridge-receipts.json`.

## Launch
Double-click **`AYUNEX 5.0 Open Agentic.lnk`** on your Desktop (or run `AYUNEX-5.0-Launcher.cmd`).  
Your original **`AYUNEX.lnk`** continues launching Desktop 4.1 untouched.
