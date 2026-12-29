@echo off
title AYUNEX 5.0 Open Agentic Edition
echo ======================================================
echo   AYUNEX 5.0 Open Agentic Edition Launcher
echo   Preserves AYUNEX Desktop 4.1 + Adds 5.0 MCP Bridge
echo ======================================================

REM 1. Ensure Ollama environment (D: drive models, low-RAM 8GB config, dashboard CORS)
set "OLLAMA_MODELS=D:\AYUNEX-Downloads\ollama-models"
set "OLLAMA_NUM_PARALLEL=1"
set "OLLAMA_MAX_LOADED_MODELS=1"
set "OLLAMA_KEEP_ALIVE=2m"
set "OLLAMA_HOST=127.0.0.1:11434"
set "OLLAMA_LLM_LIBRARY=cpu"
set "OLLAMA_ORIGINS=https://ayunex-open-agentic.vercel.app,http://127.0.0.1:5173,http://localhost:5173"

REM Start Ollama only if not already running
powershell -NoProfile -Command "try { Invoke-RestMethod -Uri 'http://127.0.0.1:11434/api/version' -TimeoutSec 2 | Out-Null; exit 0 } catch { exit 1 }"
if %errorlevel% neq 0 (
    echo [1/3] Starting Local Ollama on 127.0.0.1:11434...
    start "" /B "D:\Programs\Ollama\ollama.exe" serve >nul 2>&1
    timeout /t 3 /nobreak >nul
) else (
    echo [1/3] Local Ollama already running.
)

REM 2. Start AYUNEX 5.0 Desktop MCP Bridge on 127.0.0.1:47826 (reuses Desktop 4.1 native modules!)
powershell -NoProfile -Command "try { Invoke-RestMethod -Uri 'http://127.0.0.1:47826/healthz' -TimeoutSec 2 | Out-Null; exit 0 } catch { exit 1 }"
if %errorlevel% neq 0 (
    echo [2/3] Starting AYUNEX 5.0 MCP Bridge on 127.0.0.1:47826...
    set "ELECTRON_RUN_AS_NODE=1"
    start "" /B "C:\Users\HP\AppData\Local\Programs\AYUNEX\AYUNEX.exe" "C:\Users\HP\.gemini\antigravity\scratch\ayunex-5-open-agentic\desktop-bridge\ayunex5-bridge.cjs" >nul 2>&1
    set "ELECTRON_RUN_AS_NODE="
    timeout /t 2 /nobreak >nul
) else (
    echo [2/3] AYUNEX 5.0 MCP Bridge already running.
)

REM 3. Launch existing AYUNEX Desktop 4.1 app (100% preserved!)
echo [3/3] Launching AYUNEX Desktop...
start "" "C:\Users\HP\AppData\Local\Programs\AYUNEX\AYUNEX.exe"

echo.
echo Remote Agent Dashboard: https://ayunex-open-agentic.vercel.app
echo Local MCP Bridge:       http://127.0.0.1:47826/mcp
echo Bridge Bearer Token:    %APPDATA%\ayunex-desktop\ayunex5-bridge-token.txt
echo.
timeout /t 3 /nobreak >nul
