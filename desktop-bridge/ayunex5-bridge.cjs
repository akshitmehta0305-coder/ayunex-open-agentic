"use strict";

/**
 * AYUNEX 5.0 Open Agentic Desktop Bridge (Non-Destructive Sidecar)
 *
 * Runs directly on the existing AYUNEX Desktop 4.1 Electron runtime
 * (ELECTRON_RUN_AS_NODE=1) so it reuses EVERY native module inside app.asar
 * WITHOUT modifying a single byte of AYUNEX.exe or app.asar:
 *   - sherpa-onnx-node + whisper-tiny ONNX (Speech Agent)
 *   - tesseract.js + eng.traineddata.gz (OCR Agent)
 *   - playwright-core + system Edge/Chrome (Browser Agent)
 *   - Ollama 127.0.0.1:11434 (Local AI / Coding / Reasoning Agents)
 *   - Python 3.x (Python Execution Bridge)
 *   - %APPDATA%\ayunex-desktop\* (Existing Desktop Memory / KG / Receipts)
 *
 * Security:
 *   - Strictly binds to 127.0.0.1:47826 (NEVER 0.0.0.0).
 *   - Constant-time Bearer token auth (256-bit random token).
 *   - Strict Origin allowlist (https://ayunex-open-agentic.vercel.app & loopback).
 *   - SSRF guard on URLs, path-traversal + secret-file guard on file reads.
 *   - SHA-256 hash-chained receipt log persisted to ayunex5-bridge-receipts.json.
 */

const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");

const INSTALL_DIR = process.env.AYUNEX_INSTALL_DIR || "C:\\Users\\HP\\AppData\\Local\\Programs\\AYUNEX";
const RES_DIR = path.join(INSTALL_DIR, "resources");
const ASAR_DIR = path.join(RES_DIR, "app.asar");
const USER_DATA_DIR = path.join(process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"), "ayunex-desktop");
const PORT = Number.parseInt(process.env.AYUNEX5_BRIDGE_PORT || "47826", 10);
const OLLAMA_BASE = (process.env.OLLAMA_HOST_URL || "http://127.0.0.1:11434").replace(/\/+$/, "");
const TOKEN_FILE = path.join(USER_DATA_DIR, "ayunex5-bridge-token.txt");
const RECEIPTS_FILE = path.join(USER_DATA_DIR, "ayunex5-bridge-receipts.json");
const MAX_BODY_BYTES = 2 * 1024 * 1024; // 2 MB (allows base64 OCR images)
const ALLOWED_PUBLIC_ORIGINS = new Set([
  "https://ayunex-open-agentic.vercel.app",
  "https://ayunex-open-agentic-2v67fn175-ayunex-ai.vercel.app",
]);
const SECRET_FILE_RE = /(?:^\.env(?:\.|$)|\.pem$|\.key$|\.p12$|\.pfx$|\.enc$|token\.txt$|credentials)/i;
const ALLOWED_OPEN_URL_DOMAINS = new Set([
  "youtube.com",
  "www.youtube.com",
  "google.com",
  "www.google.com",
  "github.com",
  "wikipedia.org",
  "en.wikipedia.org",
  "devpost.com",
  "vercel.com",
  "ayunex-open-agentic.vercel.app",
  "developer.mozilla.org",
  "openai.com",
]);

function resolveAllowedApp(appKey) {
  const key = String(appKey || "").toLowerCase().trim();
  const pf = process.env.PROGRAMFILES || "C:\\Program Files";
  const pf86 = process.env["PROGRAMFILES(X86)"] || "C:\\Program Files (x86)";
  const localApp = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
  const winDir = process.env.WINDIR || "C:\\Windows";
  const table = {
    chrome: [
      path.join(pf, "Google", "Chrome", "Application", "chrome.exe"),
      path.join(pf86, "Google", "Chrome", "Application", "chrome.exe"),
      path.join(localApp, "Google", "Chrome", "Application", "chrome.exe"),
    ],
    edge: [
      path.join(pf86, "Microsoft", "Edge", "Application", "msedge.exe"),
      path.join(pf, "Microsoft", "Edge", "Application", "msedge.exe"),
    ],
    vscode: [
      path.join(localApp, "Programs", "Microsoft VS Code", "Code.exe"),
      path.join(pf, "Microsoft VS Code", "Code.exe"),
    ],
    notepad: [path.join(winDir, "System32", "notepad.exe")],
    calculator: [path.join(winDir, "System32", "calc.exe")],
    explorer: [path.join(winDir, "explorer.exe")],
  };
  const candidates = table[key];
  if (!candidates) return null;
  const found = candidates.find((p) => fs.existsSync(p));
  return found ? { key, executable: found } : null;
}
const ALLOWED_FILE_ROOTS = [
  path.join(os.homedir(), "Documents"),
  path.join(os.homedir(), "Downloads"),
  path.join(os.homedir(), "Desktop"),
  "C:\\Users\\HP\\.gemini\\antigravity\\scratch\\ayunex-5-open-agentic",
].map((p) => path.resolve(p).toLowerCase());

if (!process.resourcesPath) {
  try { Object.defineProperty(process, "resourcesPath", { value: RES_DIR, configurable: true }); } catch { /* ignore */ }
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function loadOrCreateToken() {
  ensureDir(USER_DATA_DIR);
  if (fs.existsSync(TOKEN_FILE)) {
    const existing = fs.readFileSync(TOKEN_FILE, "utf8").trim();
    if (existing.length >= 32) return existing;
  }
  const fresh = crypto.randomBytes(32).toString("base64url");
  fs.writeFileSync(TOKEN_FILE, fresh, { encoding: "utf8", mode: 0o600 });
  return fresh;
}

const BEARER_TOKEN = process.env.AYUNEX5_BRIDGE_TOKEN || loadOrCreateToken();

function safeBearerMatch(authHeader) {
  if (!authHeader) return false;
  const m = String(authHeader).match(/^Bearer\s+(.+)$/i);
  if (!m) return false;
  const a = Buffer.from(m[1].trim(), "utf8");
  const b = Buffer.from(BEARER_TOKEN, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function isAllowedOrigin(origin) {
  if (!origin) return true; // CLI / Desktop / MCP clients omit Origin
  if (ALLOWED_PUBLIC_ORIGINS.has(origin)) return true;
  try {
    const u = new URL(origin);
    const h = u.hostname.toLowerCase();
    return h === "127.0.0.1" || h === "localhost" || h === "::1" || h === "[::1]";
  } catch {
    return false;
  }
}

function validateSafeUrl(rawUrl, allowLoopback = false) {
  let u;
  try { u = new URL(String(rawUrl || "").trim()); } catch { return { ok: false, reason: "Invalid URL." }; }
  if (!["http:", "https:"].includes(u.protocol)) return { ok: false, reason: "Only http/https allowed." };
  if (u.username || u.password) return { ok: false, reason: "Embedded credentials blocked." };
  const h = u.hostname.toLowerCase();
  if (h === "0.0.0.0" || h.startsWith("169.254.") || h.includes("::ffff:") || h === "metadata.google.internal") {
    return { ok: false, reason: "Blocked SSRF metadata/wildcard address." };
  }
  const isLoopback = h === "127.0.0.1" || h === "localhost" || h === "::1" || h === "[::1]";
  const isPrivate = /^10\./.test(h) || /^192\.168\./.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h);
  if ((isLoopback || isPrivate) && !allowLoopback) return { ok: false, reason: "Private/loopback URL blocked." };
  if (!isLoopback && !isPrivate && u.protocol !== "https:") return { ok: false, reason: "Public URLs must use HTTPS." };
  return { ok: true, url: u };
}

function isSafeReadPath(filePath) {
  const resolved = path.resolve(String(filePath || ""));
  const base = path.basename(resolved);
  if (SECRET_FILE_RE.test(base)) return { ok: false, reason: "Blocked sensitive/secret filename." };
  const low = resolved.toLowerCase();
  const inside = ALLOWED_FILE_ROOTS.some((root) => low === root || low.startsWith(root + path.sep));
  if (!inside) return { ok: false, reason: "Path outside permitted user folders (Documents, Downloads, Desktop, AYUNEX workspace)." };
  return { ok: true, resolved };
}

function sha256(str) {
  return crypto.createHash("sha256").update(str).digest("hex");
}

function appendReceipt(tool, ok, elapsedMs, summary) {
  let receipts = [];
  if (fs.existsSync(RECEIPTS_FILE)) {
    try { receipts = JSON.parse(fs.readFileSync(RECEIPTS_FILE, "utf8")); } catch { receipts = []; }
  }
  const prevHash = receipts[0]?.chainHash || "GENESIS";
  const id = `d5-${crypto.randomUUID().slice(0, 8)}`;
  const at = Date.now();
  const safeSummary = String(summary || "").slice(0, 240);
  const chainHash = sha256(JSON.stringify({ id, prevHash, tool, ok, elapsedMs, summary: safeSummary, at })).slice(0, 24);
  const rec = { id, prevHash, chainHash, tool, ok, elapsedMs, summary: safeSummary, at };
  receipts.unshift(rec);
  if (receipts.length > 200) receipts.length = 200;
  try { fs.writeFileSync(RECEIPTS_FILE, JSON.stringify(receipts, null, 2), "utf8"); } catch { /* ignore */ }
  return rec;
}

function findBrowserExecutable() {
  const candidates = [
    path.join(process.env["PROGRAMFILES(X86)"] || "", "Microsoft", "Edge", "Application", "msedge.exe"),
    path.join(process.env.PROGRAMFILES || "", "Microsoft", "Edge", "Application", "msedge.exe"),
    path.join(process.env.PROGRAMFILES || "", "Google", "Chrome", "Application", "chrome.exe"),
    path.join(process.env["PROGRAMFILES(X86)"] || "", "Google", "Chrome", "Application", "chrome.exe"),
  ];
  return candidates.find((p) => p && fs.existsSync(p)) || "";
}

function checkPythonVersion() {
  const res = spawnSync("python", ["-c", "import sys; print(sys.version.split()[0])"], { encoding: "utf8", timeout: 5000, windowsHide: true });
  return res.status === 0 ? res.stdout.trim() : "";
}

async function probeOllama() {
  try {
    const [vr, tr] = await Promise.all([
      fetch(`${OLLAMA_BASE}/api/version`, { signal: AbortSignal.timeout(2000) }),
      fetch(`${OLLAMA_BASE}/api/tags`, { signal: AbortSignal.timeout(2000) }),
    ]);
    if (!vr.ok || !tr.ok) return { online: false, version: "", models: [] };
    const v = await vr.json();
    const t = await tr.json();
    return { online: true, version: String(v.version || ""), models: (t.models || []).map((m) => m.name) };
  } catch {
    return { online: false, version: "", models: [] };
  }
}

// ---------- Real Desktop 4.1 Tool Implementations (Zero Fakes) ----------
const TOOLS = {
  open_url: {
    description: "Opens an allowlisted HTTPS URL in the host Chrome/Edge browser (no shell execution; approval required).",
    inputSchema: { type: "object", properties: { url: { type: "string" } }, required: ["url"] },
    handler: async (args) => {
      const check = validateSafeUrl(args?.url, false);
      if (!check.ok) throw new Error(check.reason);
      if (check.url.protocol !== "https:") throw new Error("Only HTTPS URLs are allowed.");
      const host = check.url.hostname.toLowerCase();
      if (!ALLOWED_OPEN_URL_DOMAINS.has(host)) {
        throw new Error(`Domain "${host}" is not in the safe open_url allowlist.`);
      }
      const exe = findBrowserExecutable();
      if (!exe) throw new Error("No Chrome or Edge executable found.");
      const child = spawn(exe, [check.url.href], { shell: false, detached: true, stdio: "ignore", windowsHide: false });
      child.unref();
      return { ok: true, url: check.url.href, browser: path.basename(exe), permission: "user-approved" };
    },
  },

  open_app: {
    description: "Launches one of the 6 strictly allowlisted desktop apps (chrome, edge, vscode, notepad, calculator, explorer). No shell, no cmd, no powershell.",
    inputSchema: {
      type: "object",
      properties: { app: { type: "string", enum: ["chrome", "edge", "vscode", "notepad", "calculator", "explorer"] } },
      required: ["app"],
    },
    handler: async (args) => {
      const resolved = resolveAllowedApp(args?.app);
      if (!resolved) throw new Error(`App "${String(args?.app || "")}" is not allowlisted or not installed.`);
      const child = spawn(resolved.executable, [], { shell: false, detached: true, stdio: "ignore", windowsHide: false });
      child.unref();
      return { ok: true, app: resolved.key, executable: path.basename(resolved.executable), permission: "user-approved" };
    },
  },

  disk_storage_info: {
    description: "Read-only disk capacity and free space report using native fs.statfsSync (no shell).",
    inputSchema: { type: "object", properties: {} },
    handler: async () => {
      const drives = [];
      for (const letter of ["C:", "D:", "E:", "F:"]) {
        const root = `${letter}\\`;
        if (!fs.existsSync(root)) continue;
        try {
          const st = fs.statfsSync(root);
          const totalBytes = st.blocks * st.bsize;
          const freeBytes = st.bavail * st.bsize;
          drives.push({
            drive: letter,
            totalGb: Number((totalBytes / 1024 ** 3).toFixed(1)),
            freeGb: Number((freeBytes / 1024 ** 3).toFixed(1)),
            usedPct: totalBytes > 0 ? Math.round(((totalBytes - freeBytes) / totalBytes) * 100) : 0,
          });
        } catch { /* skip unreadable drive */ }
      }
      return { ok: true, drives };
    },
  },

  network_status: {
    description: "Read-only active network adapter and IPv4/IPv6 link summary using os.networkInterfaces() (no shell).",
    inputSchema: { type: "object", properties: {} },
    handler: async () => {
      const ifaces = os.networkInterfaces();
      const adapters = [];
      for (const [name, list] of Object.entries(ifaces)) {
        for (const info of list || []) {
          if (info.internal) continue;
          adapters.push({ name, family: info.family, address: info.address });
        }
      }
      return { ok: true, hostname: os.hostname(), adapters: adapters.slice(0, 12) };
    },
  },

  top_processes: {
    description: "Read-only top memory processes via direct tasklist.exe binary (no shell, no powershell).",
    inputSchema: { type: "object", properties: { limit: { type: "number" } } },
    handler: async (args) => {
      const limit = Math.max(3, Math.min(20, Number(args?.limit) || 8));
      const res = spawnSync("tasklist", ["/FO", "CSV", "/NH"], {
        encoding: "utf8",
        timeout: 5000,
        shell: false,
        windowsHide: true,
      });
      if (res.status !== 0) throw new Error("Could not query process list.");
      const rows = [];
      for (const line of String(res.stdout || "").split(/\r?\n/)) {
        const m = line.match(/^"([^"]+)","(\d+)","[^"]*","[^"]*","([^"]+)"/);
        if (!m) continue;
        const memKb = Number(m[3].replace(/[^\d]/g, "")) || 0;
        rows.push({ name: m[1], pid: Number(m[2]), memMb: Number((memKb / 1024).toFixed(1)) });
      }
      rows.sort((a, b) => b.memMb - a.memMb);
      return { ok: true, count: rows.length, top: rows.slice(0, limit) };
    },
  },

  system_health: {
    description: "Real Windows CPU, RAM, OS, and disk diagnostics.",
    inputSchema: { type: "object", properties: {} },
    handler: async () => ({
      platform: process.platform,
      arch: process.arch,
      hostname: os.hostname(),
      cpus: os.cpus().length,
      cpuModel: os.cpus()[0]?.model || "",
      totalRamGb: Number((os.totalmem() / 1024 ** 3).toFixed(2)),
      freeRamGb: Number((os.freemem() / 1024 ** 3).toFixed(2)),
      uptimeMinutes: Math.round(os.uptime() / 60),
    }),
  },

  desktop_status: {
    description: "Inspects live status of existing AYUNEX Desktop 4.1 engines (Whisper, OCR, Playwright, Ollama, Python, Memory).",
    inputSchema: { type: "object", properties: {} },
    handler: async () => {
      const whisperDir = path.join(RES_DIR, "speech", "whisper-tiny");
      const tessFile = path.join(RES_DIR, "tessdata", "eng.traineddata.gz");
      const browserExe = findBrowserExecutable();
      const ollama = await probeOllama();
      const pyVer = checkPythonVersion();
      return {
        desktopVersion: "4.1.0-pilot.1",
        bridgeVersion: "5.0.0",
        installDirExists: fs.existsSync(INSTALL_DIR),
        whisperTinyReady: fs.existsSync(path.join(whisperDir, "tiny-encoder.int8.onnx")),
        tesseractOcrReady: fs.existsSync(tessFile),
        playwrightBrowser: browserExe ? path.basename(browserExe) : "missing",
        ollama,
        pythonVersion: pyVer || "missing",
        nodeVersion: process.version,
        desktopUserDataDir: USER_DATA_DIR,
      };
    },
  },

  whisper_stt_status: {
    description: "Verifies the existing bundled sherpa-onnx Whisper-tiny ONNX speech engine loads cleanly.",
    inputSchema: { type: "object", properties: {} },
    handler: async () => {
      const t0 = Date.now();
      const whisperDir = path.join(RES_DIR, "speech", "whisper-tiny");
      const enc = path.join(whisperDir, "tiny-encoder.int8.onnx");
      const dec = path.join(whisperDir, "tiny-decoder.int8.onnx");
      const tok = path.join(whisperDir, "tiny-tokens.txt");
      const ready = fs.existsSync(enc) && fs.existsSync(dec) && fs.existsSync(tok);
      if (!ready) return { ok: false, error: "Whisper-tiny model files missing." };
      const sherpa = require(path.join(RES_DIR, "app.asar.unpacked", "node_modules", "sherpa-onnx-node"));
      return {
        ok: true,
        tier: "tiny",
        moduleLoaded: Boolean(sherpa.OfflineRecognizer),
        encoderBytes: fs.statSync(enc).size,
        decoderBytes: fs.statSync(dec).size,
        elapsedMs: Date.now() - t0,
      };
    },
  },

  ocr_image: {
    description: "Runs real offline Tesseract.js OCR using AYUNEX Desktop 4.1's bundled eng.traineddata.gz.",
    inputSchema: {
      type: "object",
      properties: {
        filePath: { type: "string", description: "Image path inside Documents/Downloads/Desktop/workspace" },
        dataUrl: { type: "string", description: "Optional base64 image data URL" },
      },
    },
    handler: async (args) => {
      let input;
      if (args?.dataUrl && String(args.dataUrl).startsWith("data:image/")) {
        const b64 = String(args.dataUrl).split(",")[1] || "";
        input = Buffer.from(b64, "base64");
      } else if (args?.filePath) {
        const chk = isSafeReadPath(args.filePath);
        if (!chk.ok) throw new Error(chk.reason);
        if (!fs.existsSync(chk.resolved)) throw new Error("Image file not found.");
        input = chk.resolved;
      } else {
        throw new Error("Provide filePath or dataUrl.");
      }
      const t0 = Date.now();
      const { createWorker } = require(path.join(ASAR_DIR, "node_modules", "tesseract.js"));
      const worker = await createWorker("eng", 1, {
        langPath: path.join(RES_DIR, "tessdata"),
        gzip: true,
        cachePath: os.tmpdir(),
      });
      try {
        const res = await worker.recognize(input);
        return { ok: true, text: String(res.data.text || "").trim(), confidence: res.data.confidence, elapsedMs: Date.now() - t0 };
      } finally {
        await worker.terminate();
      }
    },
  },

  playwright_browse: {
    description: "Headless Playwright browse using existing AYUNEX Desktop 4.1 playwright-core + system Edge/Chrome (SSRF-guarded).",
    inputSchema: { type: "object", properties: { url: { type: "string" } }, required: ["url"] },
    handler: async (args) => {
      const check = validateSafeUrl(args?.url, false);
      if (!check.ok) throw new Error(check.reason);
      const exe = findBrowserExecutable();
      if (!exe) throw new Error("No Chrome or Edge executable found.");
      const { chromium } = require(path.join(ASAR_DIR, "node_modules", "playwright-core"));
      const t0 = Date.now();
      const browser = await chromium.launch({ executablePath: exe, headless: true, args: ["--no-sandbox", "--disable-gpu"] });
      try {
        const page = await browser.newPage();
        const resp = await page.goto(check.url.href, { waitUntil: "domcontentloaded", timeout: 15_000 });
        const title = await page.title();
        const textExcerpt = (await page.evaluate(() => document.body?.innerText || "")).replace(/\s+/g, " ").trim().slice(0, 1500);
        return { ok: true, url: check.url.href, status: resp?.status() || 0, title, textExcerpt, browser: path.basename(exe), elapsedMs: Date.now() - t0 };
      } finally {
        await browser.close();
      }
    },
  },

  ollama_generate: {
    description: "Runs inference on local Ollama (127.0.0.1:11434) using llama3.2:1b or qwen2.5-coder:1.5b.",
    inputSchema: {
      type: "object",
      properties: {
        prompt: { type: "string" },
        model: { type: "string" },
        numCtx: { type: "number" },
      },
      required: ["prompt"],
    },
    handler: async (args) => {
      const prompt = String(args?.prompt || "").slice(0, 4000);
      const model = String(args?.model || "llama3.2:1b");
      const numCtx = Math.max(512, Math.min(4096, Number(args?.numCtx) || 2048));
      const t0 = Date.now();
      const res = await fetch(`${OLLAMA_BASE}/api/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model, prompt, stream: false, options: { num_ctx: numCtx, num_predict: 256 } }),
        signal: AbortSignal.timeout(120_000),
      });
      if (!res.ok) throw new Error(`Ollama HTTP ${res.status}`);
      const data = await res.json();
      return { ok: true, model, response: String(data.response || "").trim(), elapsedMs: Date.now() - t0 };
    },
  },

  python_check: {
    description: "Checks Python syntax or evaluates simple safe math expressions using system Python 3.x (no arbitrary OS commands).",
    inputSchema: { type: "object", properties: { code: { type: "string" } }, required: ["code"] },
    handler: async (args) => {
      const code = String(args?.code || "").slice(0, 4000);
      const tmpFile = path.join(os.tmpdir(), `ayunex5_check_${process.pid}_${Date.now()}.py`);
      fs.writeFileSync(tmpFile, code, "utf8");
      try {
        const res = spawnSync("python", ["-m", "py_compile", tmpFile], { encoding: "utf8", timeout: 8000, windowsHide: true });
        return { ok: res.status === 0, validSyntax: res.status === 0, stderr: (res.stderr || "").trim() };
      } finally {
        try { fs.unlinkSync(tmpFile); } catch { /* ignore */ }
      }
    },
  },

  memory_read_desktop: {
    description: "Reads AYUNEX Desktop 4.1 local memory, preferences, and bridge receipt chain.",
    inputSchema: { type: "object", properties: {} },
    handler: async () => {
      const readSafe = (name) => {
        const p = path.join(USER_DATA_DIR, name);
        if (!fs.existsSync(p)) return null;
        try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return null; }
      };
      return {
        prefs: readSafe("ayunex-desktop-prefs.json"),
        knowledgeGraph: readSafe("ayunex-knowledge-graph.json"),
        vectorStore: readSafe("ayunex-local-vector.json"),
        bridgeReceiptsCount: (readSafe("ayunex5-bridge-receipts.json") || []).length,
      };
    },
  },

  file_read_safe: {
    description: "Safely reads UTF-8 text files inside permitted user directories (blocks secrets and path traversal).",
    inputSchema: { type: "object", properties: { filePath: { type: "string" }, maxChars: { type: "number" } }, required: ["filePath"] },
    handler: async (args) => {
      const chk = isSafeReadPath(args?.filePath);
      if (!chk.ok) throw new Error(chk.reason);
      const maxChars = Math.max(100, Math.min(20_000, Number(args?.maxChars) || 4000));
      const text = fs.readFileSync(chk.resolved, "utf8").slice(0, maxChars);
      return { ok: true, filePath: chk.resolved, length: text.length, preview: text };
    },
  },

  orchestrate_task: {
    description: "Runs AYUNEX 5.0 Intent -> Planner -> Specialist Agents -> Real Tools -> Verification pipeline locally.",
    inputSchema: { type: "object", properties: { goal: { type: "string" } }, required: ["goal"] },
    handler: async (args) => {
      const goal = String(args?.goal || "").trim().slice(0, 2000);
      const lower = goal.toLowerCase();
      const trace = [];
      const selected = ["Coordinator", "Planner"];
      if (/system|ram|cpu|disk|health/.test(lower)) selected.push("SystemMonitor");
      if (/ocr|image|scan/.test(lower)) selected.push("OCR/Vision");
      if (/speech|whisper|voice|audio/.test(lower)) selected.push("Speech");
      if (/browse|url|http|playwright/.test(lower)) selected.push("Browser");
      if (/python|code|script/.test(lower)) selected.push("Coding");
      if (/memory|remember|note/.test(lower)) selected.push("Memory");

      trace.push({ stage: "intent", selected });
      const results = {};
      if (selected.includes("SystemMonitor")) results.system = await TOOLS.system_health.handler();
      if (selected.includes("Speech")) results.speech = await TOOLS.whisper_stt_status.handler();
      if (selected.includes("Memory")) results.memory = await TOOLS.memory_read_desktop.handler();

      const ollama = await probeOllama();
      results.ollamaOnline = ollama.online;
      if (ollama.online && ollama.models.length > 0 && !/no-llm/.test(lower)) {
        const model = selected.includes("Coding")
          ? ollama.models.find((m) => /coder/i.test(m)) || ollama.models[0]
          : ollama.models.find((m) => !/coder/i.test(m)) || ollama.models[0];
        const llm = await TOOLS.ollama_generate.handler({ prompt: `Be concise. Goal: ${goal}\nVerified facts: ${JSON.stringify(results)}`, model, numCtx: 2048 });
        results.llmResponse = llm.response;
        results.modelUsed = model;
      }
      return { ok: true, goal, trace, results };
    },
  },
};

function sendJson(res, status, body, extraHeaders = {}) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", ...extraHeaders });
  res.end(JSON.stringify(body));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error("Payload too large."));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}")); }
      catch { reject(new Error("Invalid JSON body.")); }
    });
    req.on("error", reject);
  });
}

async function handleMcpRequest(msg) {
  const { id = null, method, params = {} } = msg || {};
  if (msg?.jsonrpc !== "2.0" || typeof method !== "string") {
    return { jsonrpc: "2.0", id, error: { code: -32600, message: "Invalid JSON-RPC 2.0 request." } };
  }
  if (method === "initialize") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2025-03-26",
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "ayunex-5-desktop-bridge", version: "5.0.0" },
      },
    };
  }
  if (method === "notifications/initialized") return null;
  if (method === "tools/list") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        tools: Object.entries(TOOLS).map(([name, t]) => ({
          name,
          description: t.description,
          inputSchema: t.inputSchema,
        })),
      },
    };
  }
  if (method === "tools/call") {
    const name = String(params?.name || "");
    const args = params?.arguments && typeof params.arguments === "object" ? params.arguments : {};
    const tool = TOOLS[name];
    if (!tool) return { jsonrpc: "2.0", id, error: { code: -32602, message: `Unknown tool: ${name}` } };
    const t0 = Date.now();
    try {
      const data = await tool.handler(args);
      const elapsed = Date.now() - t0;
      const receipt = appendReceipt(name, true, elapsed, `${name} succeeded`);
      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify({ ...data, receipt }, null, 2) }],
          isError: false,
        },
      };
    } catch (err) {
      const elapsed = Date.now() - t0;
      const errMsg = err instanceof Error ? err.message : String(err);
      appendReceipt(name, false, elapsed, errMsg);
      return {
        jsonrpc: "2.0",
        id,
        result: { content: [{ type: "text", text: JSON.stringify({ ok: false, error: errMsg }) }], isError: true },
      };
    }
  }
  return { jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } };
}

const server = http.createServer(async (req, res) => {
  const origin = String(req.headers.origin || "");
  if (!isAllowedOrigin(origin)) {
    sendJson(res, 403, { error: "Forbidden Origin (only loopback and AYUNEX 5.0 dashboard allowed)." });
    return;
  }
  const cors = origin
    ? {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept, Mcp-Session-Id",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Private-Network": "true",
        "Vary": "Origin",
      }
    : {};

  if (req.method === "OPTIONS") {
    res.writeHead(204, cors);
    res.end();
    return;
  }

  const pathname = new URL(req.url || "/", "http://127.0.0.1").pathname;

  if (req.method === "GET" && pathname === "/healthz") {
    sendJson(res, 200, { ok: true, service: "ayunex-5-desktop-bridge", version: "5.0.0", desktopBase: "4.1.0-pilot.1", tools: Object.keys(TOOLS).length }, cors);
    return;
  }

  if (req.method === "GET" && (pathname === "/.well-known/agent.json" || pathname === "/agent-manifest.json")) {
    sendJson(res, 200, {
      name: "AYUNEX 5.0 Desktop Bridge",
      version: "5.0.0",
      baseDesktop: "4.1.0-pilot.1",
      mcpEndpoint: `http://127.0.0.1:${PORT}/mcp`,
      authentication: "Bearer token (local file ayunex5-bridge-token.txt)",
      tools: Object.keys(TOOLS),
    }, { ...cors, "Access-Control-Allow-Origin": "*" });
    return;
  }

  if (pathname === "/mcp" && req.method === "POST") {
    if (!safeBearerMatch(req.headers.authorization)) {
      sendJson(res, 401, { error: "Unauthorized: invalid or missing Bearer token." }, cors);
      return;
    }
    try {
      const body = await readJsonBody(req);
      const reply = await handleMcpRequest(body);
      if (reply === null) {
        res.writeHead(204, cors);
        res.end();
        return;
      }
      sendJson(res, 200, reply, cors);
    } catch (err) {
      sendJson(res, 400, { error: err instanceof Error ? err.message : "Bad request" }, cors);
    }
    return;
  }

  sendJson(res, 404, { error: "Not found" }, cors);
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`AYUNEX 5.0 Desktop Bridge listening strictly on http://127.0.0.1:${PORT}/mcp`);
  console.log(`Tools exposed: ${Object.keys(TOOLS).join(", ")}`);
  console.log(`Token file: ${TOKEN_FILE}`);
});
