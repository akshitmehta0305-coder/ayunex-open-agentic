import React, { useMemo, useState } from "react";
import { Plus, Search, Trash2 } from "lucide-react";
import { searchMemories } from "../core/memory";
import type { GraphEdge, MemoryRecord, MemoryTier } from "../types/agentic";

interface MemoryViewProps {
  memories: MemoryRecord[];
  edges: GraphEdge[];
  onAddMemory: (tier: MemoryTier, content: string, tags: string[]) => void;
  onDeleteMemory: (id: string) => void;
  onPrune: () => void;
}

export const MemoryView: React.FC<MemoryViewProps> = ({
  memories,
  edges,
  onAddMemory,
  onDeleteMemory,
  onPrune,
}) => {
  const [query, setQuery] = useState("");
  const [tierFilter, setTierFilter] = useState<"all" | MemoryTier>("all");
  const [newContent, setNewContent] = useState("");
  const [newTags, setNewTags] = useState("");
  const [newTier, setNewTier] = useState<MemoryTier>("knowledge");

  const results = useMemo(() => {
    const tier = tierFilter === "all" ? undefined : tierFilter;
    if (!query.trim()) {
      const filtered = tier ? memories.filter((m) => m.tier === tier) : memories;
      return filtered.map((record) => ({ record, score: record.importance, similarity: 1 }));
    }
    return searchMemories(memories, query, { limit: 30, tier });
  }, [memories, query, tierFilter]);

  const nodes = useMemo(() => {
    const names = new Set<string>();
    edges.forEach((e) => {
      names.add(e.source);
      names.add(e.target);
    });
    const list = Array.from(names).slice(0, 14);
    return list.map((name, idx) => {
      const angle = (idx / Math.max(1, list.length)) * Math.PI * 2;
      return { name, x: 260 + Math.cos(angle) * 165, y: 150 + Math.sin(angle) * 105 };
    });
  }, [edges]);

  const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.name, n])), [nodes]);

  return (
    <div className="view-scroll">
      <div className="view-header">
        <div>
          <h1 className="view-title">Semantic Memory & Knowledge Graph</h1>
          <p className="view-desc">
            IndexedDB-persisted multi-tier memory with compact sparse TF-IDF cosine vectors (low RAM) and automatic entity-relation extraction.
          </p>
        </div>
        <button type="button" className="btn" onClick={onPrune}>
          <Trash2 size={14} /> Prune Stale
        </button>
      </div>

      <div className="grid-2" style={{ gridTemplateColumns: "1.2fr 1fr" }}>
        <div className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <h2 style={{ margin: 0, fontSize: 15 }}>Add Grounded Memory</h2>
          <textarea
            className="textarea"
            value={newContent}
            onChange={(e) => setNewContent(e.target.value)}
            placeholder="e.g. AYUNEX uses Ollama for local inference and connects to Groq as fallback."
          />
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <select
              className="select"
              style={{ width: 150 }}
              value={newTier}
              onChange={(e) => setNewTier(e.target.value as MemoryTier)}
              aria-label="Memory tier"
            >
              <option value="conversation">conversation</option>
              <option value="task">task</option>
              <option value="knowledge">knowledge</option>
              <option value="long_term">long_term</option>
            </select>
            <input
              className="input"
              style={{ flex: 1, minWidth: 140 }}
              value={newTags}
              onChange={(e) => setNewTags(e.target.value)}
              placeholder="tags (comma separated)"
            />
            <button
              type="button"
              className="btn primary"
              onClick={() => {
                if (!newContent.trim()) return;
                onAddMemory(
                  newTier,
                  newContent.trim(),
                  newTags.split(",").map((t) => t.trim()).filter(Boolean),
                );
                setNewContent("");
                setNewTags("");
              }}
            >
              <Plus size={14} /> Store
            </button>
          </div>
        </div>

        <div className="card">
          <h2 style={{ margin: "0 0 8px", fontSize: 15 }}>Knowledge Graph ({edges.length} edges)</h2>
          <svg viewBox="0 0 520 300" style={{ width: "100%", height: "auto" }} role="img" aria-label="Knowledge graph visualization">
            {edges.slice(0, 20).map((e) => {
              const s = nodeMap.get(e.source);
              const t = nodeMap.get(e.target);
              if (!s || !t) return null;
              return (
                <g key={e.id}>
                  <line x1={s.x} y1={s.y} x2={t.x} y2={t.y} stroke="rgba(56,189,248,0.4)" strokeWidth={1.5} />
                  <text
                    x={(s.x + t.x) / 2}
                    y={(s.y + t.y) / 2 - 4}
                    textAnchor="middle"
                    fill="#94a3b8"
                    fontSize={9}
                  >
                    {e.relation}
                  </text>
                </g>
              );
            })}
            {nodes.map((n) => (
              <g key={n.name} transform={`translate(${n.x}, ${n.y})`}>
                <circle r={18} fill="#0d111a" stroke="#2dd4bf" strokeWidth={1.8} />
                <text y={3} textAnchor="middle" fill="#e2e8f0" fontSize={8.5}>
                  {n.name.slice(0, 12)}
                </text>
              </g>
            ))}
          </svg>
        </div>
      </div>

      <div className="card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          <div style={{ position: "relative", flex: 1, minWidth: 200 }}>
            <Search size={14} style={{ position: "absolute", left: 10, top: 12, color: "var(--fg-muted)" }} />
            <input
              className="input"
              style={{ paddingLeft: 32 }}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Semantic search across vector memories…"
            />
          </div>
          {(["all", "conversation", "task", "knowledge", "long_term"] as const).map((t) => (
            <button
              key={t}
              type="button"
              className="chip"
              style={{
                borderColor: tierFilter === t ? "var(--accent)" : undefined,
                color: tierFilter === t ? "var(--accent)" : undefined,
              }}
              onClick={() => setTierFilter(t)}
            >
              {t}
            </button>
          ))}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {results.map(({ record, score }) => (
            <div key={record.id} className="status-card">
              <div className="status-row">
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                  <span className="pill accent">{record.tier}</span>
                  <span className="pill ok">score {score.toFixed(2)}</span>
                  {record.tags.map((tag) => (
                    <span key={tag} className="pill">
                      #{tag}
                    </span>
                  ))}
                </div>
                <button
                  type="button"
                  className="btn sm danger"
                  onClick={() => onDeleteMemory(record.id)}
                  aria-label="Delete memory"
                >
                  <Trash2 size={12} />
                </button>
              </div>
              <div style={{ fontSize: 13 }}>{record.content}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
