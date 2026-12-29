import { describe, expect, it } from "vitest";
import {
  buildSparseVector,
  cosineSimilarity,
  createMemoryRecord,
  extractKnowledgeEdges,
  getSeedMemories,
  pruneMemories,
  searchMemories,
} from "../src/core/memory";

describe("Semantic Memory & Knowledge Graph", () => {
  it("computes high cosine similarity for related queries and zero for disjoint ones", () => {
    const a = buildSparseVector("Ollama local inference llama3.2");
    const b = buildSparseVector("local inference with Ollama");
    const c = buildSparseVector("bananas oranges tropical fruit");
    expect(cosineSimilarity(a, b)).toBeGreaterThan(0.7);
    expect(cosineSimilarity(a, c)).toBe(0);
  });

  it("ranks relevant seed memories first using TF-IDF search", () => {
    const seeds = getSeedMemories();
    const hits = searchMemories(seeds, "Ollama llama3.2 coding", { limit: 2 });
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0].record.content).toContain("Ollama");
  });

  it("extracts entity-relation triples for the knowledge graph", () => {
    const edges = extractKnowledgeEdges("AYUNEX uses Ollama for local inference and Playwright connects to Chrome.");
    expect(edges.some((e) => e.source === "AYUNEX" && e.relation === "uses" && e.target === "Ollama")).toBe(true);
    expect(edges.some((e) => e.source === "Playwright" && e.relation === "connects_to" && e.target === "Chrome")).toBe(true);
  });

  it("prunes stale conversation memories while keeping long-term knowledge", () => {
    const now = Date.now();
    const oldConv = { ...createMemoryRecord({ tier: "conversation", content: "old chat", importance: 0.3 }), lastAccessedAt: now - 45 * 86_400_000 };
    const longTerm = { ...createMemoryRecord({ tier: "long_term", content: "critical fact", importance: 0.95 }), lastAccessedAt: now - 90 * 86_400_000 };
    const res = pruneMemories([oldConv, longTerm], { maxConversationAgeDays: 30, now });
    expect(res.removedIds).toContain(oldConv.id);
    expect(res.kept.some((m) => m.id === longTerm.id)).toBe(true);
  });
});
