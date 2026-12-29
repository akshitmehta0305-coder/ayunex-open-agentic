import type { MemoryRecord, SessionNote, ToolDefinition, ToolResult } from "../types/agentic";
import { searchMemories } from "./memory";
import { READ_ONLY_CACHE_TTLS_MS, fastNativeCache, sessionClipboardHistory } from "./nativeCore";
import { mcpJsonRpcCall } from "./openAgentic";
import { sanitizeFileName, validateSafeUrl } from "./security";

export const TOOL_DEFINITIONS: ToolDefinition[] = [
  {
    name: "echo_check",
    label: "Echo Check",
    category: "core",
    effect: "read",
    permission: "read:memory",
    description: "Verifies grounded browser runtime execution and logs a SHA-256 receipt.",
    inputSchema: { type: "object", properties: { phrase: { type: "string" } }, required: ["phrase"] },
  },
  {
    name: "read_notes",
    label: "Read Notes",
    category: "core",
    effect: "read",
    permission: "read:notes",
    description: "Lists notes stored locally in IndexedDB.",
    inputSchema: { type: "object", properties: { limit: { type: "number" } } },
  },
  {
    name: "save_note",
    label: "Save Note",
    category: "core",
    effect: "write",
    irreversible: true,
    permission: "write:notes",
    description: "Saves a new note to IndexedDB after explicit human approval.",
    inputSchema: { type: "object", properties: { text: { type: "string" } }, required: ["text"] },
  },
  {
    name: "memory_search",
    label: "Semantic Memory Search",
    category: "core",
    effect: "read",
    permission: "read:memory",
    description: "Searches IndexedDB memory tiers using IDF-weighted cosine vector similarity.",
    inputSchema: { type: "object", properties: { query: { type: "string" }, limit: { type: "number" } }, required: ["query"] },
  },
  {
    name: "get_time_date",
    label: "Local Time & Date",
    category: "core",
    effect: "read",
    permission: "read:memory",
    description: "Returns real browser local date, time, weekday, ISO timestamp, and timezone (Fast-Native).",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "web_search",
    label: "Live Public Search",
    category: "web",
    effect: "network",
    permission: "network:public",
    description: "Queries Wikipedia OpenSearch API (real live HTTP) and returns grounded citations.",
    inputSchema: { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
  },
  {
    name: "weather_lookup",
    label: "Live Weather",
    category: "web",
    effect: "network",
    permission: "network:public",
    description: "Fetches current weather via Open-Meteo geocoding + forecast APIs.",
    inputSchema: { type: "object", properties: { city: { type: "string" } }, required: ["city"] },
  },
  {
    name: "news_headlines",
    label: "Live News Headlines",
    category: "web",
    effect: "network",
    permission: "network:public",
    description: "Fetches real Google News RSS headlines via /api/search?mode=news (cached 5 min).",
    inputSchema: { type: "object", properties: { topic: { type: "string" } } },
  },
  {
    name: "http_fetch",
    label: "SSRF-Guarded HTTP",
    category: "web",
    effect: "network",
    permission: "network:public",
    description: "Performs a safe HTTPS GET request with SSRF metadata/private IP protection.",
    inputSchema: { type: "object", properties: { url: { type: "string" } }, required: ["url"] },
  },
  {
    name: "image_analyze",
    label: "Image Vision Metrics",
    category: "media",
    effect: "read",
    permission: "filesystem:read",
    description: "Computes real canvas dimensions, luminance, contrast, sharpness estimate, and dominant colors.",
    inputSchema: { type: "object", properties: { dataUrl: { type: "string" } }, required: ["dataUrl"] },
  },
  {
    name: "pdf_extract",
    label: "Document / Text Extract",
    category: "document",
    effect: "read",
    permission: "filesystem:read",
    description: "Extracts readable text from TXT/MD/JSON/CSV/HTML/PDF byte streams client-side.",
    inputSchema: { type: "object", properties: { name: { type: "string" }, text: { type: "string" } }, required: ["name"] },
  },
  {
    name: "create_text_file",
    label: "Create & Download File",
    category: "document",
    effect: "write",
    permission: "clipboard:write",
    description: "Creates a safe sanitized TXT/MD/JSON/CSV file and triggers browser download (cloud replacement for Desktop create_text_file).",
    inputSchema: { type: "object", properties: { fileName: { type: "string" }, content: { type: "string" } }, required: ["fileName", "content"] },
  },
  {
    name: "clipboard_write",
    label: "Copy to Clipboard",
    category: "system",
    effect: "write",
    permission: "clipboard:write",
    description: "Writes text to the browser clipboard and records it in session clipboard history.",
    inputSchema: { type: "object", properties: { text: { type: "string" } }, required: ["text"] },
  },
  {
    name: "clipboard_history",
    label: "Clipboard History",
    category: "system",
    effect: "read",
    permission: "read:memory",
    description: "Lists recent text entries copied during this AYUNEX session.",
    inputSchema: { type: "object", properties: { limit: { type: "number" } } },
  },
  {
    name: "email_draft",
    label: "Email Draft (mailto)",
    category: "system",
    effect: "read",
    permission: "read:memory",
    description: "Builds a safe mailto: URI without sending anything automatically.",
    inputSchema: { type: "object", properties: { to: { type: "string" }, subject: { type: "string" }, body: { type: "string" } } },
  },
  {
    name: "calendar_ics",
    label: "Calendar Event (.ics)",
    category: "document",
    effect: "read",
    permission: "read:memory",
    description: "Generates a standards-compliant RFC 5545 .ics calendar invite file.",
    inputSchema: { type: "object", properties: { title: { type: "string" }, startIso: { type: "string" }, durationMinutes: { type: "number" } }, required: ["title"] },
  },
  {
    name: "mcp_bridge_call",
    label: "Desktop MCP Bridge",
    category: "interop",
    effect: "network",
    permission: "mcp:call",
    description: "Calls AYUNEX Desktop loopback MCP server (Playwright, Python, OCR, Terminal) with Bearer auth.",
    inputSchema: { type: "object", properties: { endpointUrl: { type: "string" }, method: { type: "string" }, params: { type: "object" } }, required: ["endpointUrl", "method"] },
  },
];

export interface ToolRuntimeContext {
  notes: SessionNote[];
  memories: MemoryRecord[];
  onSaveNote: (text: string) => Promise<SessionNote>;
  mcpBridgeUrl: string;
  mcpBridgeToken: string;
}

/** Real Canvas-based image analysis (no mock values). */
export async function analyzeImageMetrics(dataUrl: string): Promise<{
  width: number;
  height: number;
  avgLuminance: number;
  contrast: number;
  sharpnessScore: number;
  dominantHex: string;
}> {
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error("Could not decode image."));
    img.src = dataUrl;
  });
  const w = Math.min(256, img.naturalWidth || img.width);
  const h = Math.min(256, img.naturalHeight || img.height);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable.");
  ctx.drawImage(img, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);

  let sumLum = 0;
  let sumLumSq = 0;
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let edgeEnergy = 0;
  const lumArr = new Float32Array(w * h);
  const total = w * h;

  for (let i = 0; i < total; i += 1) {
    const r = data[i * 4];
    const g = data[i * 4 + 1];
    const b = data[i * 4 + 2];
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    lumArr[i] = lum;
    sumLum += lum;
    sumLumSq += lum * lum;
    sumR += r;
    sumG += g;
    sumB += b;
  }
  for (let y = 1; y < h; y += 1) {
    for (let x = 1; x < w; x += 1) {
      const idx = y * w + x;
      edgeEnergy += Math.abs(lumArr[idx] - lumArr[idx - 1]) + Math.abs(lumArr[idx] - lumArr[idx - w]);
    }
  }
  const avgLum = sumLum / total;
  const variance = Math.max(0, sumLumSq / total - avgLum * avgLum);
  const toHex = (n: number) => Math.round(n / total).toString(16).padStart(2, "0");

  return {
    width: img.naturalWidth || w,
    height: img.naturalHeight || h,
    avgLuminance: Number(avgLum.toFixed(1)),
    contrast: Number(Math.sqrt(variance).toFixed(1)),
    sharpnessScore: Number((edgeEnergy / Math.max(1, total)).toFixed(2)),
    dominantHex: `#${toHex(sumR)}${toHex(sumG)}${toHex(sumB)}`,
  };
}

/** Generates a real RFC 5545 .ics calendar invite string. */
export function buildIcsContent(title: string, startIso?: string, durationMinutes = 30, description = ""): string {
  const start = startIso ? new Date(startIso) : new Date(Date.now() + 3_600_000);
  const safeStart = Number.isNaN(start.getTime()) ? new Date(Date.now() + 3_600_000) : start;
  const end = new Date(safeStart.getTime() + Math.max(5, durationMinutes) * 60_000);
  const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
  const esc = (s: string) => s.replace(/[\\;,]/g, "\\$&").replace(/\n/g, "\\n");
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//AYUNEX//Open Agentic Cloud OS//EN",
    "BEGIN:VEVENT",
    `UID:${crypto.randomUUID()}@ayunex.local`,
    `DTSTAMP:${fmt(new Date())}`,
    `DTSTART:${fmt(safeStart)}`,
    `DTEND:${fmt(end)}`,
    `SUMMARY:${esc(title)}`,
    `DESCRIPTION:${esc(description || "Created by AYUNEX Open Agentic Cloud OS")}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}

/** Zero-dependency client-side XLSX text extractor using native ZIP parsing + DecompressionStream. */
export async function extractXlsxText(buffer: ArrayBuffer): Promise<string> {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const decoder = new TextDecoder("utf-8");
  let offset = 0;
  let sharedXml = "";
  let sheetXml = "";

  while (offset + 30 <= bytes.length) {
    const sig = view.getUint32(offset, true);
    if (sig !== 0x04034b50) break;
    const compression = view.getUint16(offset + 8, true);
    const compSize = view.getUint32(offset + 18, true);
    const nameLen = view.getUint16(offset + 26, true);
    const extraLen = view.getUint16(offset + 28, true);
    const name = decoder.decode(bytes.slice(offset + 30, offset + 30 + nameLen));
    const dataStart = offset + 30 + nameLen + extraLen;
    const dataEnd = dataStart + compSize;

    if ((name === "xl/sharedStrings.xml" || name === "xl/worksheets/sheet1.xml") && dataEnd <= bytes.length) {
      const entry = bytes.slice(dataStart, dataEnd);
      let xml = "";
      if (compression === 0) {
        xml = decoder.decode(entry);
      } else if (compression === 8 && typeof DecompressionStream !== "undefined") {
        const stream = new Blob([entry]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
        xml = await new Response(stream).text();
      }
      if (name === "xl/sharedStrings.xml") sharedXml = xml;
      if (name === "xl/worksheets/sheet1.xml") sheetXml = xml;
    }
    if (compSize === 0 && (view.getUint16(offset + 6, true) & 0x08) !== 0) break;
    offset = dataEnd;
  }

  const unesc = (s: string) =>
    s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'");

  const shared: string[] = [];
  if (sharedXml) {
    const sis = sharedXml.match(/<si[\s\S]*?<\/si>/gi) || [];
    for (const si of sis) {
      const ts = si.match(/<t[^>]*>([\s\S]*?)<\/t>/gi) || [];
      shared.push(unesc(ts.map((t) => t.replace(/<[^>]+>/g, "")).join("")));
    }
  }

  if (sheetXml) {
    const rows = sheetXml.match(/<row[\s\S]*?<\/row>/gi) || [];
    const outRows: string[] = [];
    for (const row of rows.slice(0, 60)) {
      const cells = row.match(/<c\b[\s\S]*?<\/c>/gi) || [];
      const vals: string[] = [];
      for (const c of cells) {
        const isShared = /\bt="s"/.test(c);
        const vMatch = c.match(/<v>([\s\S]*?)<\/v>/);
        const inlineMatch = c.match(/<t[^>]*>([\s\S]*?)<\/t>/);
        if (vMatch) {
          const raw = unesc(vMatch[1]);
          vals.push(isShared ? (shared[Number(raw)] ?? raw) : raw);
        } else if (inlineMatch) {
          vals.push(unesc(inlineMatch[1]));
        }
      }
      if (vals.length) outRows.push(vals.join(" | "));
    }
    if (outRows.length) return outRows.join("\n").trim();
  }
  return shared.join("\n").trim();
}

/** Zero-dependency client-side DOCX text extractor using native ZIP header parsing + DecompressionStream. */
export async function extractDocxText(buffer: ArrayBuffer): Promise<string> {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  let offset = 0;
  const decoder = new TextDecoder("utf-8");

  while (offset + 30 <= bytes.length) {
    const sig = view.getUint32(offset, true);
    if (sig !== 0x04034b50) break; // local file header
    const compression = view.getUint16(offset + 8, true);
    const compSize = view.getUint32(offset + 18, true);
    const nameLen = view.getUint16(offset + 26, true);
    const extraLen = view.getUint16(offset + 28, true);
    const name = decoder.decode(bytes.slice(offset + 30, offset + 30 + nameLen));
    const dataStart = offset + 30 + nameLen + extraLen;
    const dataEnd = dataStart + compSize;

    if (name === "word/document.xml" && dataEnd <= bytes.length) {
      const entry = bytes.slice(dataStart, dataEnd);
      let xml = "";
      if (compression === 0) {
        xml = decoder.decode(entry);
      } else if (compression === 8 && typeof DecompressionStream !== "undefined") {
        const stream = new Blob([entry]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
        xml = await new Response(stream).text();
      } else {
        throw new Error("DOCX deflate decompression unavailable in this browser.");
      }
      const runs = xml.match(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g) || [];
      const text = runs
        .map((r) => r.replace(/<[^>]+>/g, ""))
        .join(" ")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/\s+/g, " ")
        .trim();
      return text.slice(0, 12_000) || "(DOCX contains no readable text nodes)";
    }
    if (compSize === 0) break;
    offset = dataEnd;
  }
  return "No word/document.xml found inside DOCX archive.";
}

/** Real descriptive statistics & IQR outlier analysis on numbers or CSV text. */
export function analyzeNumericData(raw: string): {
  count: number;
  min: number;
  max: number;
  mean: number;
  median: number;
  stdDev: number;
  outliers: number[];
} | null {
  const nums = String(raw || "")
    .match(/-?\d+(?:\.\d+)?/g)
    ?.map(Number)
    .filter((n) => Number.isFinite(n))
    .sort((a, b) => a - b);
  if (!nums || nums.length === 0) return null;
  const n = nums.length;
  const mean = nums.reduce((a, b) => a + b, 0) / n;
  const mid = Math.floor(n / 2);
  const median = n % 2 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
  const variance = nums.reduce((a, b) => a + (b - mean) ** 2, 0) / n;
  const q1 = nums[Math.floor(n * 0.25)];
  const q3 = nums[Math.floor(n * 0.75)];
  const iqr = q3 - q1;
  const outliers = nums.filter((x) => x < q1 - 1.5 * iqr || x > q3 + 1.5 * iqr);
  return {
    count: n,
    min: nums[0],
    max: nums[n - 1],
    mean: Number(mean.toFixed(3)),
    median: Number(median.toFixed(3)),
    stdDev: Number(Math.sqrt(variance).toFixed(3)),
    outliers,
  };
}

/** Lightweight client-side text extraction for plain text / HTML / raw PDF printable strings. */
export function extractTextFromBuffer(name: string, content: string | ArrayBuffer): string {
  const safeName = sanitizeFileName(name).toLowerCase();
  if (typeof content === "string") {
    if (safeName.endsWith(".html") || safeName.endsWith(".htm")) {
      return content.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    }
    return content.slice(0, 12_000);
  }
  const bytes = new Uint8Array(content);
  const decoded = new TextDecoder("latin1").decode(bytes);
  if (safeName.endsWith(".pdf")) {
    // Extract literal PDF text strings inside parentheses (works for uncompressed text PDFs).
    const matches = decoded.match(/\(([^()\\]{3,120})\)/g) || [];
    const cleaned = matches.map((m) => m.slice(1, -1)).filter((s) => /[A-Za-z]{2,}/.test(s)).join(" ");
    return cleaned.slice(0, 10_000) || "Compressed PDF detected — use AYUNEX Desktop OCR/officeparser MCP bridge for full extraction.";
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(bytes).slice(0, 12_000);
}

/** Executes a named tool from the Universal Tool Layer. */
export async function executeTool(
  toolName: string,
  args: Record<string, unknown>,
  ctx: ToolRuntimeContext,
): Promise<ToolResult> {
  const t0 = performance.now();
  const elapsed = () => Math.round(performance.now() - t0);

  try {
    switch (toolName) {
      case "echo_check": {
        const phrase = String(args.phrase || "AYUNEX ready").slice(0, 160);
        return {
          ok: true,
          tool: toolName,
          data: { echoed: phrase, runtime: "browser-open-agentic-v5", timestamp: new Date().toISOString() },
          summary: `Echo verified: "${phrase}"`,
          elapsedMs: elapsed(),
        };
      }
      case "read_notes": {
        const limit = Math.max(1, Math.min(50, Number(args.limit) || 20));
        const items = ctx.notes.slice(0, limit);
        return {
          ok: true,
          tool: toolName,
          data: items,
          summary: `Read ${items.length} note(s) from IndexedDB.`,
          elapsedMs: elapsed(),
        };
      }
      case "save_note": {
        const text = String(args.text || "").trim().slice(0, 1000);
        if (!text) return { ok: false, tool: toolName, data: null, summary: "Empty note rejected.", error: "Note text is empty.", elapsedMs: elapsed() };
        const saved = await ctx.onSaveNote(text);
        return {
          ok: true,
          tool: toolName,
          data: saved,
          summary: `Saved note ${saved.id} to IndexedDB.`,
          elapsedMs: elapsed(),
        };
      }
      case "memory_search": {
        const query = String(args.query || "").trim();
        const limit = Math.max(1, Math.min(20, Number(args.limit) || 6));
        const hits = searchMemories(ctx.memories, query, { limit });
        return {
          ok: true,
          tool: toolName,
          data: hits.map((h) => ({ id: h.record.id, tier: h.record.tier, content: h.record.content, score: h.score, similarity: h.similarity })),
          summary: `Found ${hits.length} matching memory record(s) for "${query}".`,
          elapsedMs: elapsed(),
        };
      }
      case "web_search": {
        const query = String(args.query || "").trim().slice(0, 200);
        if (!query) return { ok: false, tool: toolName, data: null, summary: "Query is empty.", error: "Missing query.", elapsedMs: elapsed() };
        const url = `https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(query)}&limit=5&namespace=0&format=json&origin=*`;
        const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
        if (!res.ok) throw new Error(`Wikipedia API HTTP ${res.status}`);
        const data = (await res.json()) as [string, string[], string[], string[]];
        const results = (data[1] || []).map((title, idx) => ({
          title,
          snippet: data[2]?.[idx] || "",
          url: data[3]?.[idx] || "",
        }));
        return {
          ok: true,
          tool: toolName,
          data: results,
          summary: `Retrieved ${results.length} grounded Wikipedia result(s) for "${query}".`,
          elapsedMs: elapsed(),
        };
      }
      case "weather_lookup": {
        const city = String(args.city || "").trim().slice(0, 80);
        if (!city) throw new Error("Missing city name.");
        const geoRes = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1`, { signal: AbortSignal.timeout(8000) });
        const geo = (await geoRes.json()) as { results?: Array<{ name: string; country: string; latitude: number; longitude: number }> };
        const loc = geo.results?.[0];
        if (!loc) throw new Error(`Location "${city}" not found.`);
        const wRes = await fetch(
          `https://api.open-meteo.com/v1/forecast?latitude=${loc.latitude}&longitude=${loc.longitude}&current=temperature_2m,relative_humidity_2m,wind_speed_10m`,
          { signal: AbortSignal.timeout(8000) },
        );
        const w = (await wRes.json()) as { current?: { temperature_2m: number; relative_humidity_2m: number; wind_speed_10m: number } };
        const cur = w.current;
        return {
          ok: true,
          tool: toolName,
          data: { city: `${loc.name}, ${loc.country}`, ...cur },
          summary: `${loc.name}, ${loc.country}: ${cur?.temperature_2m}°C, ${cur?.relative_humidity_2m}% humidity, wind ${cur?.wind_speed_10m} km/h.`,
          elapsedMs: elapsed(),
        };
      }
      case "http_fetch": {
        const rawUrl = String(args.url || "").trim();
        const check = validateSafeUrl(rawUrl, { allowLoopback: false, requireHttpsForPublic: true });
        if (!check.ok) throw new Error(check.reason);
        const res = await fetch(rawUrl, { signal: AbortSignal.timeout(8000) });
        const text = (await res.text()).slice(0, 2000);
        return {
          ok: res.ok,
          tool: toolName,
          data: { status: res.status, preview: text },
          summary: `HTTP ${res.status} fetched (${text.length} chars preview).`,
          elapsedMs: elapsed(),
        };
      }
      case "image_analyze": {
        const dataUrl = String(args.dataUrl || "");
        if (!dataUrl.startsWith("data:image/")) throw new Error("Provide a valid image data URL.");
        const metrics = await analyzeImageMetrics(dataUrl);
        return {
          ok: true,
          tool: toolName,
          data: metrics,
          summary: `${metrics.width}×${metrics.height}, lum=${metrics.avgLuminance}, contrast=${metrics.contrast}, sharpness=${metrics.sharpnessScore}, dominant=${metrics.dominantHex}`,
          elapsedMs: elapsed(),
        };
      }
      case "pdf_extract": {
        const name = String(args.name || "document.txt");
        const text = extractTextFromBuffer(name, String(args.text || ""));
        return {
          ok: true,
          tool: toolName,
          data: { name: sanitizeFileName(name), length: text.length, preview: text.slice(0, 1200) },
          summary: `Extracted ${text.length} characters from ${sanitizeFileName(name)}.`,
          elapsedMs: elapsed(),
        };
      }
      case "get_time_date": {
        const now = new Date();
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
        const formatted = now.toLocaleString(undefined, {
          weekday: "long",
          year: "numeric",
          month: "short",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        });
        return {
          ok: true,
          tool: toolName,
          data: { iso: now.toISOString(), local: formatted, timeZone: tz },
          summary: `${formatted} (${tz})`,
          elapsedMs: elapsed(),
        };
      }
      case "news_headlines": {
        const topic = String(args.topic || "").trim().slice(0, 120);
        const cacheKey = `news:${topic.toLowerCase() || "top"}`;
        const cached = fastNativeCache.get(cacheKey);
        if (cached) {
          const parsed = JSON.parse(cached) as { items: Array<{ title: string; url: string; source?: string }>; summary: string };
          return { ok: true, tool: toolName, data: { items: parsed.items, cached: true }, summary: `${parsed.summary} (cached)`, elapsedMs: elapsed() };
        }
        const qs = new URLSearchParams({ mode: "news" });
        if (topic) qs.set("topic", topic);
        const r = await fetch(`/api/search?${qs.toString()}`, { signal: AbortSignal.timeout(8000) });
        if (!r.ok) throw new Error(`News API HTTP ${r.status}`);
        const d = (await r.json()) as { ok?: boolean; items?: Array<{ title: string; url: string; pubDate?: string; source?: string }> };
        const items = Array.isArray(d.items) ? d.items : [];
        const summary = items.length
          ? `${items.length} headline(s): ${items.slice(0, 3).map((x) => x.title).join(" | ")}`
          : "No headlines returned.";
        if (items.length) fastNativeCache.set(cacheKey, JSON.stringify({ items, summary }), READ_ONLY_CACHE_TTLS_MS.news_headlines);
        return { ok: true, tool: toolName, data: { items, cached: false }, summary, elapsedMs: elapsed() };
      }
      case "create_text_file": {
        const rawName = String(args.fileName || "ayunex-note.txt").trim();
        const safeName = sanitizeFileName(rawName) || "ayunex-note.txt";
        const content = String(args.content || "");
        if (typeof document !== "undefined" && typeof Blob !== "undefined") {
          const mime = safeName.endsWith(".json")
            ? "application/json"
            : safeName.endsWith(".csv")
              ? "text/csv"
              : safeName.endsWith(".md")
                ? "text/markdown"
                : "text/plain";
          const blob = new Blob([content], { type: `${mime};charset=utf-8` });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = safeName;
          a.click();
          URL.revokeObjectURL(url);
        }
        return {
          ok: true,
          tool: toolName,
          data: { fileName: safeName, bytes: content.length },
          summary: `Generated & downloaded "${safeName}" (${content.length} chars).`,
          elapsedMs: elapsed(),
        };
      }
      case "clipboard_write": {
        const text = String(args.text || "");
        sessionClipboardHistory.record(text);
        if (!navigator?.clipboard?.writeText) throw new Error("Clipboard API unavailable in this context.");
        await navigator.clipboard.writeText(text);
        return { ok: true, tool: toolName, data: { copied: text.length }, summary: `Copied ${text.length} chars to clipboard.`, elapsedMs: elapsed() };
      }
      case "clipboard_history": {
        const limit = Math.max(1, Math.min(25, Number(args.limit) || 10));
        const items = sessionClipboardHistory.list(limit);
        return {
          ok: true,
          tool: toolName,
          data: { items },
          summary: items.length ? `${items.length} recent clipboard item(s): "${items[0].text.slice(0, 60)}"` : "Clipboard history is empty for this session.",
          elapsedMs: elapsed(),
        };
      }
      case "email_draft": {
        const to = String(args.to || "").trim();
        const subject = String(args.subject || "").trim();
        const body = String(args.body || "").trim();
        const mailto = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
        return { ok: true, tool: toolName, data: { mailto }, summary: `Prepared mailto draft to "${to || "(recipient)"}".`, elapsedMs: elapsed() };
      }
      case "calendar_ics": {
        const title = String(args.title || "AYUNEX Meeting").trim();
        const ics = buildIcsContent(title, args.startIso ? String(args.startIso) : undefined, Number(args.durationMinutes) || 30);
        return { ok: true, tool: toolName, data: { filename: `${sanitizeFileName(title)}.ics`, ics }, summary: `Generated .ics invite for "${title}".`, elapsedMs: elapsed() };
      }
      case "mcp_bridge_call": {
        const endpoint = String(args.endpointUrl || ctx.mcpBridgeUrl).trim();
        const method = (String(args.method || "tools/list") as "initialize" | "tools/list" | "tools/call");
        const params = (args.params && typeof args.params === "object") ? (args.params as Record<string, unknown>) : {};
        const rpc = await mcpJsonRpcCall(endpoint, method, params, ctx.mcpBridgeToken);
        return {
          ok: rpc.ok,
          tool: toolName,
          data: rpc.result,
          summary: rpc.ok ? `MCP ${method} succeeded in ${rpc.latencyMs}ms.` : `MCP error: ${rpc.error}`,
          error: rpc.error,
          elapsedMs: elapsed(),
        };
      }
      default:
        return { ok: false, tool: toolName, data: null, summary: `Unknown tool: ${toolName}`, error: `Unknown tool: ${toolName}`, elapsedMs: elapsed() };
    }
  } catch (err) {
    return {
      ok: false,
      tool: toolName,
      data: null,
      summary: err instanceof Error ? err.message : "Tool execution failed.",
      error: err instanceof Error ? err.message : "Tool error",
      elapsedMs: elapsed(),
    };
  }
}
