/**
 * AYUNEX 5.0 Native Core — Cloud & Browser port of AYUNEX Desktop 4.1.0-pilot.1
 * (`electron/native-core/`: cs-foundations.js, expert-systems.js, response.js,
 *  power-features.js, task-helper-model.js, workflow-scheduler.js).
 */

/* -------------------------------------------------------------------------- */
/* 1. LRU Cache with TTL (ported from cs-foundations.js + task-helper-model)  */
/* -------------------------------------------------------------------------- */
export const READ_ONLY_CACHE_TTLS_MS: Record<string, number> = {
  get_time_date: 10_000,
  weather_lookup: 300_000,
  news_headlines: 300_000,
  web_search: 120_000,
};

export class LRUCache<V> {
  private readonly maxSize: number;
  private readonly map = new Map<string, { value: V; expiresAt: number }>();

  constructor(maxSize = 64) {
    this.maxSize = Math.max(4, maxSize);
  }

  get(key: string, now = Date.now()): V | undefined {
    const entry = this.map.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= now) {
      this.map.delete(key);
      return undefined;
    }
    this.map.delete(key);
    this.map.set(key, entry);
    return entry.value;
  }

  set(key: string, value: V, ttlMs: number, now = Date.now()): void {
    if (this.map.has(key)) this.map.delete(key);
    this.map.set(key, { value, expiresAt: now + Math.max(100, ttlMs) });
    while (this.map.size > this.maxSize) {
      const oldest = this.map.keys().next().value;
      if (oldest === undefined) break;
      this.map.delete(oldest);
    }
  }

  clear(): void {
    this.map.clear();
  }

  get size(): number {
    return this.map.size;
  }
}

/* -------------------------------------------------------------------------- */
/* 2. Language & Script Detection (ported from cs-foundations.js)             */
/* -------------------------------------------------------------------------- */
export type DetectedLanguage = "en" | "hi" | "hi-latn";

const HINGLISH_TOKENS = new Set([
  "kya", "hai", "hain", "kaise", "kaisa", "kaisi", "karo", "kar", "karna",
  "mujhe", "mera", "meri", "mere", "tum", "aap", "batao", "dikhao", "kholo",
  "band", "chalu", "samay", "waqt", "tarikh", "mausam", "barish", "khabar",
  "samachar", "likho", "bhejo", "padho", "phir", "aur", "nahi", "haan", "theek",
  "accha", "kitne", "baje", "kal", "aaj", "abhi", "kaun", "kahan", "kyun",
]);

export function detectLanguageAndScript(text: string): { language: DetectedLanguage; script: "Latin" | "Devanagari" | "Mixed" } {
  const s = String(text || "");
  const devanagariMatches = s.match(/[\u0900-\u097F]/g) || [];
  const latinMatches = s.match(/[a-zA-Z]/g) || [];
  if (devanagariMatches.length >= 2) {
    return {
      language: "hi",
      script: latinMatches.length >= 3 ? "Mixed" : "Devanagari",
    };
  }
  const words = s.toLowerCase().match(/[a-z]+/g) || [];
  let hits = 0;
  for (const w of words) {
    if (HINGLISH_TOKENS.has(w)) hits += 1;
  }
  if (hits >= 2 || (hits >= 1 && words.length <= 5)) {
    return { language: "hi-latn", script: "Latin" };
  }
  return { language: "en", script: "Latin" };
}

/* -------------------------------------------------------------------------- */
/* 3. Bilingual Copy Helper (ported from response.js)                         */
/* -------------------------------------------------------------------------- */
export function resolveLocale(locale?: string): "en-IN" | "hi-IN" | "en-US" {
  if (locale === "hi" || locale === "hi-IN") return "hi-IN";
  if (locale === "en-IN") return "en-IN";
  return "en-US";
}

export function localizedCopy(locale?: string) {
  const lang = resolveLocale(locale);
  const isHi = lang === "hi-IN";
  return {
    locale: lang,
    ready: isHi
      ? "AYUNEX तैयार है — कोई भी सवाल पूछें, फ़ाइल अपलोड करें, मौसम/खबरें देखें, या workflow चलाएं।"
      : "AYUNEX is ready — ask anything, upload files, check live weather/news, or run workflows.",
    briefingTitle: isHi ? "दैनिक ब्रीफिंग (Morning Briefing)" : "Morning Briefing",
    noProviderNote: isHi
      ? "Deterministic टूल परिणाम बिना किसी API key के तुरंत दिखाए गए हैं।"
      : "Deterministic tool outputs executed live with zero API key required.",
  };
}

/* -------------------------------------------------------------------------- */
/* 4. Forward-Chaining Expert System (ported from expert-systems.js)          */
/* -------------------------------------------------------------------------- */
export interface ExpertFacts {
  secretHitsCount?: number;
  riskScore?: number;
  lowMemoryMode?: boolean;
  runtimeMode?: "cloud" | "private" | "desktop";
  fastNativeEligible?: boolean;
  detectedLanguage?: DetectedLanguage;
  openCircuitCount?: number;
  lastError?: string;
}

export interface ExpertAdvisory {
  ruleId: string;
  domain: string;
  severity: "info" | "warn" | "critical";
  confidence: number;
  explanation: string;
  recommendedAction: string;
}

interface ExpertRule {
  id: string;
  domain: string;
  severity: "info" | "warn" | "critical";
  confidence: number;
  condition: (f: ExpertFacts) => boolean;
  explanation: (f: ExpertFacts) => string;
  recommendedAction: string;
}

const CLOUD_EXPERT_RULES: ExpertRule[] = [
  {
    id: "SEC_SECRET_IN_INPUT",
    domain: "security",
    severity: "critical",
    confidence: 0.99,
    condition: (f) => (f.secretHitsCount || 0) > 0,
    explanation: (f) => `Detected ${f.secretHitsCount} secret/risk finding(s) (risk=${f.riskScore || 0}/100).`,
    recommendedAction: "Redact secrets before outbound calls; keep keys strictly in BYOK tab memory or encrypted vault.",
  },
  {
    id: "PRIVACY_EPHEMERAL_MODE",
    domain: "privacy",
    severity: "info",
    confidence: 0.98,
    condition: (f) => f.runtimeMode === "private",
    explanation: () => "Private Ephemeral Mode is active — no chats or memories will be persisted.",
    recommendedAction: "Session data clears when you close or wipe the tab.",
  },
  {
    id: "ZERO_LOCALHOST_CLOUD_GUARD",
    domain: "network",
    severity: "info",
    confidence: 0.97,
    condition: (f) => f.runtimeMode === "cloud",
    explanation: () => "Running in zero-install Cloud Mode (localhost & desktop bridge isolated).",
    recommendedAction: "Use browser/cloud tools immediately; toggle Desktop Power Mode only for local Ollama/MCP.",
  },
  {
    id: "HW_LOW_MEMORY_PROFILE",
    domain: "performance",
    severity: "info",
    confidence: 0.94,
    condition: (f) => Boolean(f.lowMemoryMode),
    explanation: () => "Low-memory profile active (capped tokens & sparse TF-IDF vectors).",
    recommendedAction: "Safe for mobile browsers and 8 GB RAM laptops.",
  },
  {
    id: "AUTO_FAST_NATIVE_ACCEL",
    domain: "performance",
    severity: "info",
    confidence: 0.95,
    condition: (f) => Boolean(f.fastNativeEligible),
    explanation: () => "Single-step deterministic query matched with high confidence.",
    recommendedAction: "Executed directly via Fast-Native tool + LRU TTL cache with zero LLM latency.",
  },
  {
    id: "LANG_CODE_MIXED_HINT",
    domain: "nlp",
    severity: "info",
    confidence: 0.89,
    condition: (f) => f.detectedLanguage === "hi" || f.detectedLanguage === "hi-latn",
    explanation: (f) => `Detected ${f.detectedLanguage === "hi" ? "Devanagari Hindi" : "Romanized Hinglish"} input.`,
    recommendedAction: "Respond naturally in matching Hindi/Hinglish while keeping tool JSON keys in English.",
  },
  {
    id: "NET_ENDPOINT_OPEN_CIRCUIT",
    domain: "network",
    severity: "warn",
    confidence: 0.95,
    condition: (f) => (f.openCircuitCount || 0) > 0,
    explanation: (f) => `${f.openCircuitCount} provider endpoint(s) reported recent errors.`,
    recommendedAction: "Fail over cleanly to alternate cloud provider or Fast-Native deterministic tools.",
  },
];

export class ExpertSystemEngine {
  evaluate(facts: ExpertFacts): {
    rulesEvaluated: number;
    firedCount: number;
    hasCritical: boolean;
    firedRules: ExpertAdvisory[];
  } {
    const fired: ExpertAdvisory[] = [];
    for (const rule of CLOUD_EXPERT_RULES) {
      let ok = false;
      try {
        ok = Boolean(rule.condition(facts));
      } catch {
        ok = false;
      }
      if (ok) {
        fired.push({
          ruleId: rule.id,
          domain: rule.domain,
          severity: rule.severity,
          confidence: rule.confidence,
          explanation: rule.explanation(facts),
          recommendedAction: rule.recommendedAction,
        });
      }
    }
    const order = { critical: 0, warn: 1, info: 2 };
    fired.sort((a, b) => order[a.severity] - order[b.severity] || b.confidence - a.confidence);
    return {
      rulesEvaluated: CLOUD_EXPERT_RULES.length,
      firedCount: fired.length,
      hasCritical: fired.some((r) => r.severity === "critical"),
      firedRules: fired,
    };
  }
}

/* -------------------------------------------------------------------------- */
/* 5. Session Clipboard History Store (ported from power-features.js)         */
/* -------------------------------------------------------------------------- */
export interface ClipboardEntry {
  text: string;
  at: number;
}

export class ClipboardHistoryStore {
  private readonly maxItems: number;
  private readonly entries: ClipboardEntry[] = [];

  constructor(maxItems = 25) {
    this.maxItems = Math.max(5, maxItems);
  }

  record(text: string, at = Date.now()): void {
    const clean = String(text || "").trim().slice(0, 2000);
    if (!clean) return;
    if (this.entries[0]?.text === clean) return;
    this.entries.unshift({ text: clean, at });
    if (this.entries.length > this.maxItems) this.entries.length = this.maxItems;
  }

  list(limit = 15): ClipboardEntry[] {
    return this.entries.slice(0, Math.max(1, limit)).map((e) => ({ ...e }));
  }

  clear(): void {
    this.entries.length = 0;
  }
}

export const sessionClipboardHistory = new ClipboardHistoryStore(25);
export const fastNativeCache = new LRUCache<string>(64);
export const expertEngine = new ExpertSystemEngine();

/* -------------------------------------------------------------------------- */
/* 6. Cloud Workflow Scheduler (ported from workflow-scheduler.js)            */
/* -------------------------------------------------------------------------- */
export const ALLOWED_CLOUD_WORKFLOW_TOOLS = [
  "get_time_date",
  "weather_lookup",
  "news_headlines",
  "web_search",
  "memory_search",
  "http_fetch",
] as const;

export type CloudWorkflowTool = (typeof ALLOWED_CLOUD_WORKFLOW_TOOLS)[number];

export interface CloudWorkflowTrigger {
  type: "daily" | "interval";
  timeHHMM?: string; // for daily
  everyMinutes?: number; // for interval
}

export interface CloudWorkflowStep {
  tool: CloudWorkflowTool;
  args: Record<string, string>;
}

export interface ScheduledWorkflow {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  trigger: CloudWorkflowTrigger;
  steps: CloudWorkflowStep[];
  lastRunAt: number;
  lastDateKey?: string;
  runCount: number;
}

export interface ScheduledWorkflowRun {
  id: string;
  workflowId: string;
  workflowName: string;
  at: number;
  ok: boolean;
  elapsedMs: number;
  summaries: Array<{ tool: string; ok: boolean; summary: string }>;
}

export const BUILTIN_CLOUD_WORKFLOW_TEMPLATES: Array<Omit<ScheduledWorkflow, "lastRunAt" | "runCount">> = [
  {
    id: "tpl-morning-briefing",
    name: "Morning Briefing",
    description: "Local time, weather for your saved city, and top news headlines in one sweep.",
    enabled: true,
    trigger: { type: "daily", timeHHMM: "09:00" },
    steps: [
      { tool: "get_time_date", args: {} },
      { tool: "weather_lookup", args: { city: "" } },
      { tool: "news_headlines", args: { topic: "" } },
    ],
  },
  {
    id: "tpl-ai-news-pulse",
    name: "AI & Tech News Pulse",
    description: "Pulls live Google News headlines for AI agents every 60 minutes.",
    enabled: true,
    trigger: { type: "interval", everyMinutes: 60 },
    steps: [
      { tool: "news_headlines", args: { topic: "AI agents" } },
    ],
  },
  {
    id: "tpl-research-digest",
    name: "Open Agentic Web Digest",
    description: "Runs live public search and checks local semantic memory for related context.",
    enabled: true,
    trigger: { type: "interval", everyMinutes: 180 },
    steps: [
      { tool: "web_search", args: { query: "Model Context Protocol" } },
      { tool: "memory_search", args: { query: "Open Agentic Web" } },
    ],
  },
  {
    id: "tpl-site-health",
    name: "Public Site Health Watch",
    description: "Checks your HTTPS production URL via SSRF-guarded fetch every 30 minutes.",
    enabled: true,
    trigger: { type: "interval", everyMinutes: 30 },
    steps: [
      { tool: "http_fetch", args: { url: "https://ayunex-open-agentic.vercel.app/api/health" } },
    ],
  },
];

export function formatHHMM(nowMs = Date.now()): string {
  const d = new Date(nowMs);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function formatDateKey(nowMs = Date.now()): string {
  const d = new Date(nowMs);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function shouldWorkflowRunNow(wf: ScheduledWorkflow, nowMs = Date.now()): boolean {
  if (!wf.enabled) return false;
  if (wf.trigger.type === "daily") {
    const target = wf.trigger.timeHHMM || "09:00";
    const key = formatDateKey(nowMs);
    return formatHHMM(nowMs) === target && wf.lastDateKey !== key;
  }
  const everyMs = Math.max(1, Math.min(1440, Number(wf.trigger.everyMinutes) || 60)) * 60_000;
  return nowMs - (wf.lastRunAt || 0) >= everyMs;
}
