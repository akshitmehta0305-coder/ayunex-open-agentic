import type { GraphEdge, MemoryRecord, MemoryTier } from "../types/agentic";

const STOP_WORDS = new Set([
  "the", "and", "for", "that", "this", "with", "from", "your", "have", "will",
  "into", "about", "what", "when", "where", "which", "would", "could", "should",
  "there", "their", "then", "than", "also", "been", "being", "over", "just",
  "make", "like", "very", "more", "most", "some", "such", "only", "can", "are",
  "was", "were", "has", "had", "not", "but", "you", "its", "our", "all",
]);

/** Tokenizes text into normalized terms suitable for compact sparse TF vectors. */
export function tokenize(text: string): string[] {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9_+#.-]+/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

/** Builds a normalized sparse term-frequency vector (low RAM footprint on 8 GB PCs). */
export function buildSparseVector(text: string): Record<string, number> {
  const tokens = tokenize(text);
  const counts: Record<string, number> = {};
  for (const tok of tokens) {
    counts[tok] = (counts[tok] || 0) + 1;
  }
  const len = Math.sqrt(Object.values(counts).reduce((sum, v) => sum + v * v, 0)) || 1;
  const vec: Record<string, number> = {};
  for (const [k, v] of Object.entries(counts)) {
    vec[k] = Number((v / len).toFixed(4));
  }
  return vec;
}

/** Computes cosine similarity between two normalized sparse vectors. */
export function cosineSimilarity(a: Record<string, number>, b: Record<string, number>): number {
  const keysA = Object.keys(a);
  if (!keysA.length || !Object.keys(b).length) return 0;
  let dot = 0;
  for (const k of keysA) {
    if (b[k] !== undefined) dot += a[k] * b[k];
  }
  return Math.max(0, Math.min(1, dot));
}

/** Computes IDF boost across corpus so rare technical terms rank higher. */
export function computeIdfWeights(memories: MemoryRecord[]): Record<string, number> {
  const n = Math.max(1, memories.length);
  const df: Record<string, number> = {};
  for (const m of memories) {
    for (const term of Object.keys(m.vector)) {
      df[term] = (df[term] || 0) + 1;
    }
  }
  const idf: Record<string, number> = {};
  for (const [term, count] of Object.entries(df)) {
    idf[term] = Math.log(1 + n / count);
  }
  return idf;
}

export function createMemoryRecord(params: {
  tier: MemoryTier;
  content: string;
  tags?: string[];
  importance?: number;
  source?: string;
}): MemoryRecord {
  const now = Date.now();
  const content = params.content.trim().slice(0, 4000);
  const tags = [...new Set((params.tags || []).map((t) => t.trim().toLowerCase()).filter(Boolean))].slice(0, 12);
  const tagText = tags.length ? ` ${tags.join(" ")}` : "";
  return {
    id: `mem-${crypto.randomUUID().slice(0, 10)}`,
    tier: params.tier,
    content,
    tags,
    importance: Math.max(0.05, Math.min(1, params.importance ?? 0.6)),
    accessCount: 0,
    createdAt: now,
    lastAccessedAt: now,
    vector: buildSparseVector(content + tagText),
    source: params.source,
  };
}

/**
 * Semantic search combining IDF-weighted cosine similarity, recency decay,
 * importance score, and access reinforcement.
 */
export function searchMemories(
  memories: MemoryRecord[],
  query: string,
  options: { limit?: number; tier?: MemoryTier; now?: number } = {},
): Array<{ record: MemoryRecord; score: number; similarity: number }> {
  const { limit = 8, tier, now = Date.now() } = options;
  const pool = tier ? memories.filter((m) => m.tier === tier) : memories;
  if (!pool.length) return [];

  const qVec = buildSparseVector(query);
  const idf = computeIdfWeights(pool);

  const scored = pool.map((record) => {
    let weightedDot = 0;
    let maxPossible = 0;
    for (const [term, qWeight] of Object.entries(qVec)) {
      const w = idf[term] ?? 1;
      maxPossible += qWeight * w;
      if (record.vector[term] !== undefined) {
        weightedDot += qWeight * record.vector[term] * w;
      }
    }
    const similarity = maxPossible > 0 ? Math.min(1, weightedDot / maxPossible) : cosineSimilarity(qVec, record.vector);
    const ageHours = Math.max(0, (now - record.lastAccessedAt) / 3_600_000);
    const recency = 1 / (1 + ageHours / 168); // 1-week half-life
    const boost = Math.min(0.15, Math.log1p(record.accessCount) * 0.04);
    const score = similarity * 0.68 + record.importance * 0.16 + recency * 0.12 + boost;
    return { record, score: Number(score.toFixed(4)), similarity: Number(similarity.toFixed(4)) };
  });

  return scored
    .filter((item) => !query.trim() || item.similarity > 0 || item.score > 0.28)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

/** Extracts lightweight entity-relation-entity triples for the local Knowledge Graph. */
export function extractKnowledgeEdges(text: string): GraphEdge[] {
  const edges: GraphEdge[] = [];
  const now = Date.now();
  const patterns: Array<{ re: RegExp; relation: string }> = [
    { re: /\b([A-Z][A-Za-z0-9._-]{1,28})\s+(?:uses|runs|requires|supports|includes)\s+([A-Za-z0-9._:-]{2,32})/g, relation: "uses" },
    { re: /\b([A-Z][A-Za-z0-9._-]{1,28})\s+(?:is a|is an|is the)\s+([A-Za-z0-9._ -]{2,28})/g, relation: "is_a" },
    { re: /\b([A-Z][A-Za-z0-9._-]{1,28})\s+(?:connects to|routes to|delegates to)\s+([A-Za-z0-9._:-]{2,32})/g, relation: "connects_to" },
  ];

  const seen = new Set<string>();
  for (const { re, relation } of patterns) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      const source = m[1].trim();
      const target = m[2].trim().replace(/[.,;:]+$/, "");
      if (source.toLowerCase() === target.toLowerCase() || target.length < 2) continue;
      const key = `${source.toLowerCase()}|${relation}|${target.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push({
        id: `edge-${crypto.randomUUID().slice(0, 8)}`,
        source,
        relation,
        target,
        weight: 1,
        createdAt: now,
      });
      if (edges.length >= 10) return edges;
    }
  }
  return edges;
}

/** Removes low-importance, stale memories while preserving long-term knowledge. */
export function pruneMemories(
  memories: MemoryRecord[],
  options: { maxEntries?: number; maxConversationAgeDays?: number; now?: number } = {},
): { kept: MemoryRecord[]; removedIds: string[] } {
  const { maxEntries = 250, maxConversationAgeDays = 30, now = Date.now() } = options;
  const maxAgeMs = maxConversationAgeDays * 86_400_000;
  const kept: MemoryRecord[] = [];
  const removedIds: string[] = [];

  const sorted = [...memories].sort((a, b) => {
    const scoreA = a.importance * 0.7 + (a.tier === "long_term" ? 0.3 : 0) + Math.min(0.2, a.accessCount * 0.03);
    const scoreB = b.importance * 0.7 + (b.tier === "long_term" ? 0.3 : 0) + Math.min(0.2, b.accessCount * 0.03);
    return scoreB - scoreA || b.lastAccessedAt - a.lastAccessedAt;
  });

  for (const m of sorted) {
    const isStaleConv = m.tier === "conversation" && now - m.lastAccessedAt > maxAgeMs && m.importance < 0.75;
    if (isStaleConv || kept.length >= maxEntries) {
      removedIds.push(m.id);
    } else {
      kept.push(m);
    }
  }
  return { kept, removedIds };
}

/** Seeds initial AYUNEX 5.0 knowledge so semantic search & graph work out of the box. */
export function getSeedMemories(): MemoryRecord[] {
  return [
    createMemoryRecord({
      tier: "long_term",
      content: "AYUNEX supports Cloud OS routing and Optional Local Runtime with Ollama on 127.0.0.1:11434 using llama3.2:1b for general reasoning and qwen2.5-coder:1.5b for coding tasks.",
      tags: ["ayunex", "ollama", "models"],
      importance: 0.95,
      source: "system-seed",
    }),
    createMemoryRecord({
      tier: "knowledge",
      content: "AYUNEX exposes Open Agentic Web discovery endpoints at /agent-manifest.json, /.well-known/agent.json, /agentic/ayunex_assistant.network.json, and /llms.txt.",
      tags: ["open-agentic", "a2a", "discovery"],
      importance: 0.9,
      source: "system-seed",
    }),
    createMemoryRecord({
      tier: "knowledge",
      content: "AYUNEX Desktop connects optionally via loopback MCP JSON-RPC 2.0 at http://127.0.0.1:47825/mcp with Bearer authentication for Playwright, OCR, and Python execution.",
      tags: ["mcp", "desktop", "playwright"],
      importance: 0.85,
      source: "system-seed",
    }),
  ];
}
