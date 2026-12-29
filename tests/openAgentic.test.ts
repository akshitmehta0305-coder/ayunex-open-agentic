import { describe, expect, it } from "vitest";
import { INITIAL_AGENTS, selectAgentsForPrompt } from "../src/core/agents";
import {
  AgentMessageBus,
  computeTrustScore,
  createAgentIdentity,
  negotiateCapabilities,
  validateAgentCard,
  validateAgentManifest,
} from "../src/core/openAgentic";
import manifestJson from "../public/agent-manifest.json";
import agentCardJson from "../public/.well-known/agent.json";

describe("Open Agentic Web Runtime", () => {
  it("validates shipped agent-manifest.json and .well-known/agent.json", () => {
    const m = validateAgentManifest(manifestJson);
    const c = validateAgentCard(agentCardJson);
    expect(m.valid).toBe(true);
    expect(c.valid).toBe(true);
    expect(c.card?.skills.length).toBe(11);
  });

  it("generates cryptographic agent identities", async () => {
    const id = await createAgentIdentity(INITIAL_AGENTS[0]);
    expect(id.publicKeyFingerprint).toMatch(/^did:ayunex:[a-f0-9]{16}$/);
  });

  it("adjusts trust scores monotonically with run outcomes", () => {
    const base = 0.9;
    expect(computeTrustScore(base, 10, 0)).toBeGreaterThan(base);
    expect(computeTrustScore(base, 0, 10)).toBeLessThan(base);
  });

  it("negotiates capabilities and enforces least-privilege permissions", () => {
    const found = negotiateCapabilities(INITIAL_AGENTS, ["memory"], ["write:notes"]);
    expect(found.length).toBeGreaterThanOrEqual(1);
    expect(found[0].id).toBe("ayunex_memory");
  });

  it("strips sly_data across cross-agent bus messages", () => {
    const bus = new AgentMessageBus(10);
    let received: Record<string, unknown> = {};
    bus.subscribe("ayunex_research", (env) => {
      received = env.payload;
    });
    bus.publish({
      from: "ayunex_coordinator",
      to: "ayunex_research",
      kind: "delegate",
      correlationId: "c1",
      payload: { topic: "Open Agentic", sly_data: { token: "hidden" }, apiKey: "secret" },
    });
    expect(received).toEqual({ topic: "Open Agentic" });
  });

  it("routes prompts to the right specialized agents automatically", () => {
    const codePlan = selectAgentsForPrompt("Write a strict TypeScript function and audit it for security");
    expect(codePlan.selectedAgentIds).toContain("ayunex_code");
    expect(codePlan.selectedAgentIds).toContain("ayunex_reasoning");
    expect(codePlan.taskKind).toBe("code");

    const researchPlan = selectAgentsForPrompt("Search Wikipedia for Open Agentic Web and save a note saying: demo");
    expect(researchPlan.selectedAgentIds).toContain("ayunex_research");
    expect(researchPlan.selectedAgentIds).toContain("ayunex_memory");
    expect(researchPlan.detectedNoteText).toBe("demo");
  });
});
