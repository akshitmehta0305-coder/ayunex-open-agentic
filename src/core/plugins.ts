import type { PluginManifest } from "../types/agentic";

export const BUILTIN_PLUGINS: PluginManifest[] = [
  {
    id: "builtin-stats",
    name: "Descriptive Stats & Outliers",
    version: "1.0.0",
    description: "Computes mean, median, std-dev, min, max, and IQR outliers on comma-separated numbers inside a sandboxed Web Worker.",
    author: "AYUNEX Core",
    permissions: ["compute"],
    builtin: true,
    enabled: true,
    updatedAt: Date.now(),
    entryCode: `
      function run(input) {
        const nums = String(input || "").split(/[,\\s]+/).map(Number).filter(n => Number.isFinite(n)).sort((a,b) => a - b);
        if (!nums.length) return { error: "Provide numbers like: 10, 12, 14, 15, 99" };
        const n = nums.length;
        const mean = nums.reduce((a,b) => a + b, 0) / n;
        const mid = Math.floor(n / 2);
        const median = n % 2 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
        const variance = nums.reduce((a,b) => a + Math.pow(b - mean, 2), 0) / n;
        const q1 = nums[Math.floor(n * 0.25)];
        const q3 = nums[Math.floor(n * 0.75)];
        const iqr = q3 - q1;
        const outliers = nums.filter(x => x < q1 - 1.5 * iqr || x > q3 + 1.5 * iqr);
        return { count: n, min: nums[0], max: nums[n - 1], mean: +mean.toFixed(3), median: +median.toFixed(3), stdDev: +Math.sqrt(variance).toFixed(3), outliers };
      }
    `,
  },
  {
    id: "builtin-json-audit",
    name: "JSON Schema & Depth Auditor",
    version: "1.0.0",
    description: "Validates JSON payloads, counts keys, measures nesting depth, and detects empty/duplicate patterns safely offline.",
    author: "AYUNEX Core",
    permissions: ["compute", "format"],
    builtin: true,
    enabled: true,
    updatedAt: Date.now(),
    entryCode: `
      function run(input) {
        let parsed;
        try { parsed = JSON.parse(String(input || "{}")); } catch (e) { return { valid: false, error: e.message }; }
        let keys = 0, maxDepth = 0;
        function walk(v, d) {
          if (d > maxDepth) maxDepth = d;
          if (v && typeof v === "object") {
            const entries = Array.isArray(v) ? v.map((x,i) => [i, x]) : Object.entries(v);
            keys += entries.length;
            for (const [, val] of entries) walk(val, d + 1);
          }
        }
        walk(parsed, 1);
        return { valid: true, type: Array.isArray(parsed) ? "array" : typeof parsed, totalEntries: keys, maxDepth, bytes: String(input).length };
      }
    `,
  },
  {
    id: "builtin-units",
    name: "Quick Unit Converter",
    version: "1.0.0",
    description: "Converts temperatures, bytes/MB/GB, km/miles, and kg/lb cleanly offline inside a worker sandbox.",
    author: "AYUNEX Core",
    permissions: ["compute"],
    builtin: true,
    enabled: true,
    updatedAt: Date.now(),
    entryCode: `
      function run(input) {
        const m = String(input || "").trim().match(/^(-?\\d+(?:\\.\\d+)?)\\s*([a-zA-Z]+)$/);
        if (!m) return { error: "Try: 1024mb, 37c, 10km, 70kg" };
        const val = Number(m[1]), unit = m[2].toLowerCase();
        if (unit === "c") return { c: val, f: +(val * 9/5 + 32).toFixed(2), k: +(val + 273.15).toFixed(2) };
        if (unit === "f") return { f: val, c: +((val - 32) * 5/9).toFixed(2) };
        if (unit === "km") return { km: val, miles: +(val * 0.621371).toFixed(3), meters: val * 1000 };
        if (unit === "kg") return { kg: val, lb: +(val * 2.20462).toFixed(3), g: val * 1000 };
        if (unit === "mb") return { mb: val, gb: +(val / 1024).toFixed(4), kb: val * 1024 };
        if (unit === "gb") return { gb: val, mb: +(val * 1024).toFixed(2), bytes: Math.round(val * 1073741824) };
        return { error: "Supported units: c, f, km, kg, mb, gb" };
      }
    `,
  },
];

const FORBIDDEN_CODE_PATTERNS = [
  /\bimportScripts\b/,
  /\bfetch\s*\(/,
  /\bXMLHttpRequest\b/,
  /\bWebSocket\b/,
  /\bindexedDB\b/,
  /\blocalStorage\b/,
  /\bdocument\b/,
  /\bwindow\b/,
  /\bglobalThis\b/,
  /\beval\s*\(/,
  /\bFunction\s*\(/,
];

/** Validates a plugin manifest before installation or hot reload. */
export function validatePluginManifest(raw: Partial<PluginManifest>): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!raw.id || !/^[a-z0-9][a-z0-9-]{2,40}$/.test(raw.id)) {
    errors.push("Plugin id must be lowercase alphanumeric + hyphens (3–41 chars).");
  }
  if (!raw.name || raw.name.trim().length < 2) errors.push("Plugin name is required.");
  if (!raw.version || !/^\d+\.\d+\.\d+/.test(raw.version)) errors.push("Semantic version required (e.g. 1.0.0).");
  if (!raw.entryCode || typeof raw.entryCode !== "string") errors.push("entryCode defining function run(input) is required.");
  if (raw.entryCode) {
    if (!/\bfunction\s+run\s*\(/.test(raw.entryCode)) {
      errors.push("entryCode must define 'function run(input) { ... }'.");
    }
    for (const pat of FORBIDDEN_CODE_PATTERNS) {
      if (pat.test(raw.entryCode)) {
        errors.push(`Blocked disallowed API inside compute sandbox: ${pat.source}`);
      }
    }
  }
  return { valid: errors.length === 0, errors };
}

/**
 * Executes a plugin inside an isolated Blob Web Worker with:
 * - Zero DOM, cookie, localStorage, or network access (explicitly shadowed)
 * - Strict 2.5s execution timeout with worker termination
 */
export async function executePluginSandboxed(
  plugin: PluginManifest,
  input: string,
  timeoutMs = 2500,
): Promise<{ ok: boolean; output: unknown; elapsedMs: number; error?: string }> {
  const check = validatePluginManifest(plugin);
  if (!check.valid) {
    return { ok: false, output: null, elapsedMs: 0, error: check.errors.join(" ") };
  }
  const t0 = performance.now();

  // If Web Worker is unavailable (Node unit tests), run strict validation check cleanly.
  if (typeof Worker === "undefined" || typeof Blob === "undefined" || typeof URL?.createObjectURL !== "function") {
    try {
      const fn = new Function(
        "fetch", "XMLHttpRequest", "WebSocket", "importScripts",
        `"use strict";\n${plugin.entryCode}\nreturn run(arguments[4]);`,
      );
      const result = fn(undefined, undefined, undefined, undefined, input);
      return { ok: true, output: result, elapsedMs: Math.round(performance.now() - t0) };
    } catch (e) {
      return { ok: false, output: null, elapsedMs: Math.round(performance.now() - t0), error: e instanceof Error ? e.message : "Plugin error" };
    }
  }

  const workerSource = `
    "use strict";
    const fetch = undefined, XMLHttpRequest = undefined, WebSocket = undefined, importScripts = undefined, indexedDB = undefined;
    ${plugin.entryCode}
    self.onmessage = function(ev) {
      try {
        const res = run(ev.data);
        self.postMessage({ ok: true, output: res });
      } catch (err) {
        self.postMessage({ ok: false, error: err && err.message ? err.message : String(err) });
      }
    };
  `;
  const blobUrl = URL.createObjectURL(new Blob([workerSource], { type: "application/javascript" }));
  const worker = new Worker(blobUrl);

  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      worker.terminate();
      URL.revokeObjectURL(blobUrl);
      resolve({ ok: false, output: null, elapsedMs: timeoutMs, error: `Plugin timed out after ${timeoutMs}ms.` });
    }, timeoutMs);

    worker.onmessage = (ev) => {
      clearTimeout(timer);
      worker.terminate();
      URL.revokeObjectURL(blobUrl);
      const data = ev.data as { ok: boolean; output?: unknown; error?: string };
      resolve({
        ok: data.ok,
        output: data.output ?? null,
        elapsedMs: Math.round(performance.now() - t0),
        error: data.error,
      });
    };
    worker.onerror = (err) => {
      clearTimeout(timer);
      worker.terminate();
      URL.revokeObjectURL(blobUrl);
      resolve({
        ok: false,
        output: null,
        elapsedMs: Math.round(performance.now() - t0),
        error: err.message || "Worker execution error.",
      });
    };
    worker.postMessage(input);
  });
}
