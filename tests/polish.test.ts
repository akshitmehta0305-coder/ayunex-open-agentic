import { describe, expect, it } from "vitest";
import { INITIAL_AGENTS, computeConfidenceScore, selectAgentsForPrompt, withTimeout } from "../src/core/agents";
import { callDesktopBridgeTool } from "../src/core/desktopBridge";
import { buildPortableAgentCard, signEnvelopePayload } from "../src/core/openAgentic";
import { validatePluginManifest } from "../src/core/plugins";

describe("Final Polish Capabilities", () => {
  it("computes bounded grounded confidence scores transparently", () => {
    const high = computeConfidenceScore({ llmOk: true, completedSteps: 3, failedSteps: 0, citationsCount: 3, riskScore: 0 });
    const low = computeConfidenceScore({ llmOk: false, completedSteps: 0, failedSteps: 2, citationsCount: 0, riskScore: 80 });
    expect(high).toBeGreaterThanOrEqual(85);
    expect(high).toBeLessThanOrEqual(99);
    expect(low).toBeLessThan(30);
    expect(low).toBeGreaterThanOrEqual(5);
  });

  it("times out hung specialist promises reliably", async () => {
    const slow = new Promise<string>((resolve) => setTimeout(() => resolve("late"), 500));
    await expect(withTimeout(slow, 25, "SlowAgent")).rejects.toThrow(/timed out/i);
    await expect(withTimeout(Promise.resolve("fast"), 200, "FastAgent")).resolves.toBe("fast");
  });

  it("signs cross-agent payloads identically after stripping sly_data", async () => {
    const s1 = await signEnvelopePayload({ task: "search", sly_data: { secret: "a" } });
    const s2 = await signEnvelopePayload({ task: "search", sly_data: { secret: "b" } });
    expect(s1).toMatch(/^[a-f0-9]{24}$/);
    expect(s1).toBe(s2);
  });

  it("exports valid portable A2A agent card JSON", () => {
    const raw = buildPortableAgentCard(INITIAL_AGENTS[0]);
    const card = JSON.parse(raw) as { id: string; security: { slyDataStripped: boolean } };
    expect(card.id).toBe("ayunex_coordinator");
    expect(card.security.slyDataStripped).toBe(true);
  });

  it("blocks eval, Function constructor, and globalThis in custom plugins", () => {
    for (const snippet of [
      "function run(x){ return eval(x); }",
      "function run(x){ return new Function(x)(); }",
      "function run(x){ return globalThis.location; }",
    ]) {
      const res = validatePluginManifest({ id: "bad-test", name: "Bad", version: "1.0.0", entryCode: snippet });
      expect(res.valid).toBe(false);
    }
  });

  it("honors explicit [Focus agent: <role>] pinning in selectAgentsForPrompt", () => {
    const plan = selectAgentsForPrompt("[Focus agent: vision] Inspect screenshot");
    expect(plan.selectedAgentIds).toContain("ayunex_vision");
    expect(plan.taskKind).toBe("vision");
  });

  it("surfaces clean error when Desktop Bridge URL is empty or unreachable", async () => {
    const empty = await callDesktopBridgeTool("", "", "system_health");
    expect(empty.ok).toBe(false);
    expect(empty.error).toMatch(/not configured/i);
  });
});
