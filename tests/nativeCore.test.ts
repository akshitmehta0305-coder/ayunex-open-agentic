import { describe, expect, it } from "vitest";
import { selectAgentsForPrompt } from "../src/core/agents";
import {
  BUILTIN_CLOUD_WORKFLOW_TEMPLATES,
  ClipboardHistoryStore,
  ExpertSystemEngine,
  LRUCache,
  detectLanguageAndScript,
  formatDateKey,
  formatHHMM,
  shouldWorkflowRunNow,
} from "../src/core/nativeCore";
import { TOOL_DEFINITIONS, executeTool } from "../src/core/tools";

describe("Migrated AYUNEX 4.1 Native Core (Cloud/Browser)", () => {
  it("supports TTL expiration and LRU eviction", () => {
    const cache = new LRUCache<string>(4);
    cache.set("a", "1", 500, 1000);
    cache.set("b", "2", 500, 1000);
    cache.set("c", "3", 500, 1000);
    cache.set("d", "4", 500, 1000);
    expect(cache.get("a", 1100)).toBe("1"); // promote "a"
    cache.set("e", "5", 500, 1100); // evicts "b"
    expect(cache.get("b", 1150)).toBeUndefined();
    expect(cache.get("a", 1150)).toBe("1");
    expect(cache.get("a", 2000)).toBeUndefined(); // expired
  });

  it("detects English, Devanagari Hindi, and Romanized Hinglish", () => {
    expect(detectLanguageAndScript("Write a TypeScript helper").language).toBe("en");
    expect(detectLanguageAndScript("आज का मौसम क्या है").language).toBe("hi");
    expect(detectLanguageAndScript("aaj mausam kaisa hai batao").language).toBe("hi-latn");
  });

  it("evaluates forward-chaining expert rules with critical sorting", () => {
    const engine = new ExpertSystemEngine();
    const out = engine.evaluate({
      secretHitsCount: 2,
      riskScore: 80,
      runtimeMode: "cloud",
      fastNativeEligible: true,
      detectedLanguage: "hi-latn",
    });
    expect(out.hasCritical).toBe(true);
    expect(out.firedRules[0].ruleId).toBe("SEC_SECRET_IN_INPUT");
    expect(out.firedRules.some((r) => r.ruleId === "ZERO_LOCALHOST_CLOUD_GUARD")).toBe(true);
    expect(out.firedRules.some((r) => r.ruleId === "LANG_CODE_MIXED_HINT")).toBe(true);
  });

  it("stores deduplicated session clipboard history", () => {
    const store = new ClipboardHistoryStore(5);
    store.record("hello world");
    store.record("hello world");
    store.record("second item");
    expect(store.list().map((e) => e.text)).toEqual(["second item", "hello world"]);
  });

  it("evaluates Cloud Workflow Scheduler triggers accurately", () => {
    const now = new Date(2026, 11, 26, 9, 0, 0).getTime();
    const daily = {
      ...BUILTIN_CLOUD_WORKFLOW_TEMPLATES[0],
      trigger: { type: "daily" as const, timeHHMM: formatHHMM(now) },
      lastRunAt: 0,
      runCount: 0,
    };
    expect(shouldWorkflowRunNow(daily, now)).toBe(true);
    expect(shouldWorkflowRunNow({ ...daily, lastDateKey: formatDateKey(now) }, now)).toBe(false);

    const interval = {
      ...BUILTIN_CLOUD_WORKFLOW_TEMPLATES[1],
      lastRunAt: now - 30 * 60_000,
      runCount: 1,
    };
    expect(shouldWorkflowRunNow(interval, now)).toBe(false);
    expect(shouldWorkflowRunNow({ ...interval, lastRunAt: now - 61 * 60_000 }, now)).toBe(true);
  });

  it("routes morning briefing, news, time, and clipboard history prompts", () => {
    expect(selectAgentsForPrompt("Morning briefing").isBriefing).toBe(true);
    expect(selectAgentsForPrompt("Latest news about AI agents").isNewsQuery).toBe(true);
    expect(selectAgentsForPrompt("What time is it right now?").isTimeQuery).toBe(true);
    expect(selectAgentsForPrompt("Show clipboard history").isClipboardHistory).toBe(true);
  });

  it("executes get_time_date and create_text_file tools cleanly without API keys", async () => {
    const names = TOOL_DEFINITIONS.map((t) => t.name);
    expect(names).toContain("get_time_date");
    expect(names).toContain("news_headlines");
    expect(names).toContain("create_text_file");
    expect(names).toContain("clipboard_history");

    const ctx = {
      notes: [],
      memories: [],
      onSaveNote: async (text: string) => ({ id: "n1", text, createdAt: Date.now() }),
      mcpBridgeUrl: "",
      mcpBridgeToken: "",
    };
    const t = await executeTool("get_time_date", {}, ctx);
    expect(t.ok).toBe(true);
    const f = await executeTool("create_text_file", { fileName: "demo.txt", content: "hi" }, ctx);
    expect(f.ok).toBe(true);
  });
});
