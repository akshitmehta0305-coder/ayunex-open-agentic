import { describe, expect, it, vi } from "vitest";
import {
  decomposeGoalIntoDag,
  extractUserMemoryFromGoal,
  runAutonomousMission,
  verifySubtaskOutput,
} from "../src/core/autonomousEngine";
import { extractXlsxText } from "../src/core/tools";

describe("Autonomous Agent Engine", () => {
  it("decomposes a complex goal into a parallel DAG with verify and synthesize stages", () => {
    const m = decomposeGoalIntoDag(
      "Give me latest news, weather in Mumbai, and verify https://example.com",
      { defaultCity: "Delhi", newsTopic: "AI agents" },
    );
    expect(m.tasks.some((t) => t.toolHint === "get_time_date")).toBe(true);
    expect(m.tasks.some((t) => t.toolHint === "memory_search")).toBe(true);
    expect(m.tasks.some((t) => t.toolHint === "web_search")).toBe(true);
    expect(m.tasks.some((t) => t.toolHint === "news_headlines")).toBe(true);
    expect(m.tasks.some((t) => t.toolHint === "weather_lookup" && t.args.city === "Mumbai")).toBe(true);
    expect(m.tasks.some((t) => t.toolHint === "http_fetch")).toBe(true);
    const verify = m.tasks.find((t) => t.toolHint === "verify");
    const synth = m.tasks.find((t) => t.toolHint === "synthesize");
    expect(verify?.dependsOn.length).toBeGreaterThanOrEqual(4);
    expect(synth?.dependsOn).toEqual(["t_verify"]);
  });

  it("verifies grounded outputs and redacts leaked secrets", () => {
    const baseTask = {
      id: "t",
      title: "test",
      assignedRole: "research" as const,
      toolHint: "web_search" as const,
      args: {},
      dependsOn: [],
      status: "done" as const,
      attempts: 1,
      output: "",
      verified: false,
      verificationNote: "",
      elapsedMs: 1,
    };
    expect(verifySubtaskOutput(baseTask, "").verified).toBe(false);
    expect(verifySubtaskOutput(baseTask, "Verified 3 citations from Wikipedia").verified).toBe(true);
    const leak = verifySubtaskOutput(baseTask, "leaked key sk-1234567890abcdefghijklmnop");
    expect(leak.verified).toBe(false);
    expect(leak.cleanOutput).not.toContain("sk-1234567890");
  });

  it("extracts user memory preferences and mission facts", () => {
    expect(extractUserMemoryFromGoal("Remember that I prefer concise TypeScript examples")).toContain("User preference:");
    expect(extractUserMemoryFromGoal("Analyze Open Agentic Web protocols")).toContain("Mission goal executed:");
  });

  it("executes wave-parallel collaboration, saves memory in Cloud Mode, skips memory in Private Mode, and notifies", async () => {
    const origFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async () => ({
      ok: true,
      json: async () => ["Open Agentic Web", ["Open Agentic Web"], ["Standard"], ["https://example.com"]],
    })) as unknown as typeof fetch;

    try {
      const cloudMem: string[] = [];
      const cloudNotes: string[] = [];
      const m1 = decomposeGoalIntoDag("Research Open Agentic Web");
      const res1 = await runAutonomousMission(m1, {
        memories: [],
        notes: [],
        runtimeMode: "cloud",
        mcpBridgeUrl: "",
        mcpBridgeToken: "",
        onUpdate: () => {},
        onMemoryFact: (fact) => { cloudMem.push(fact); },
        onNotify: (n) => { cloudNotes.push(n.title); },
      });
      expect(res1.status).toBe("completed");
      expect(res1.tasks.find((t) => t.toolHint === "verify")?.verified).toBe(true);
      expect(res1.sharedBoard["t_synth"]).toContain("research");
      expect(cloudMem.length).toBe(1);
      expect(cloudNotes.length).toBe(1);

      const privMem: string[] = [];
      const m2 = decomposeGoalIntoDag("Research Open Agentic Web");
      await runAutonomousMission(m2, {
        memories: [],
        notes: [],
        runtimeMode: "private",
        mcpBridgeUrl: "",
        mcpBridgeToken: "",
        onUpdate: () => {},
        onMemoryFact: (fact) => { privMem.push(fact); },
      });
      expect(privMem.length).toBe(0);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it("builds a writer comparison DAG for 'best ... under ... compare' prompts and honors allowMemory=false", async () => {
    const m = decomposeGoalIntoDag("Find best laptops under 70000 and compare");
    expect(m.tasks.some((t) => t.toolHint === "news_headlines")).toBe(true);
    expect(m.tasks.find((t) => t.toolHint === "synthesize")?.assignedRole).toBe("writer");

    const mem: string[] = [];
    const origFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async () => ({
      ok: true,
      json: async () => ["Laptops", ["Laptop"], ["Specs"], ["https://example.com"]],
    })) as unknown as typeof fetch;
    try {
      await runAutonomousMission(m, {
        memories: [],
        notes: [],
        runtimeMode: "cloud",
        allowMemory: false,
        mcpBridgeUrl: "",
        mcpBridgeToken: "",
        onUpdate: () => {},
        onMemoryFact: (f) => { mem.push(f); },
      });
      expect(mem.length).toBe(0);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it("extracts text from an uncompressed XLSX ZIP buffer with sharedStrings", async () => {
    const makeEntry = (name: string, content: string) => {
      const nb = new TextEncoder().encode(name);
      const db = new TextEncoder().encode(content);
      const buf = new Uint8Array(30 + nb.length + db.length);
      const dv = new DataView(buf.buffer);
      dv.setUint32(0, 0x04034b50, true);
      dv.setUint16(8, 0, true); // stored (uncompressed)
      dv.setUint32(18, db.length, true);
      dv.setUint16(26, nb.length, true);
      dv.setUint16(28, 0, true);
      buf.set(nb, 30);
      buf.set(db, 30 + nb.length);
      return buf;
    };
    const e1 = makeEntry("xl/sharedStrings.xml", "<sst><si><t>Laptop</t></si><si><t>Price</t></si></sst>");
    const e2 = makeEntry(
      "xl/worksheets/sheet1.xml",
      '<worksheet><sheetData><row><c t="s"><v>0</v></c><c t="s"><v>1</v></c></row><row><c><v>65000</v></c></row></sheetData></worksheet>',
    );
    const joined = new Uint8Array(e1.length + e2.length);
    joined.set(e1, 0);
    joined.set(e2, e1.length);
    const text = await extractXlsxText(joined.buffer);
    expect(text).toContain("Laptop | Price");
    expect(text).toContain("65000");
  });
});
