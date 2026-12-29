import React, { useState } from "react";
import { Download, ShieldCheck } from "lucide-react";
import { buildPortableAgentCard } from "../core/openAgentic";
import type { AgentDescriptor, AgentIdentity } from "../types/agentic";

interface AgentGraphViewProps {
  agents: AgentDescriptor[];
  identities: Record<string, AgentIdentity>;
  activeAgentIds: string[];
}

export const AgentGraphView: React.FC<AgentGraphViewProps> = ({
  agents,
  identities,
  activeAgentIds,
}) => {
  const [selectedId, setSelectedId] = useState<string>("ayunex_coordinator");
  const coordinator = agents.find((a) => a.role === "coordinator");
  const selected = agents.find((a) => a.id === selectedId) || agents[0];
  const identity = identities[selected.id];

  return (
    <div className="view-scroll">
      <div className="view-header">
        <div>
          <h1 className="view-title">11-Agent Network Graph</h1>
          <p className="view-desc">
            Live Open Agentic Web topology with ECDSA P-256 identities, least-privilege permissions, and dynamic Laplace-smoothed trust scores.
          </p>
        </div>
        <span className="pill ok">
          <ShieldCheck size={13} /> sly_data stripping active
        </span>
      </div>

      <div className="grid-2" style={{ gridTemplateColumns: "1.6fr 1fr" }}>
        <div className="card" style={{ padding: 10 }}>
          <svg
            viewBox="0 0 800 440"
            style={{ width: "100%", height: "auto", display: "block" }}
            role="img"
            aria-label="Interactive 11-agent network topology"
          >
            <defs>
              <radialGradient id="nodeGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.25" />
                <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
              </radialGradient>
            </defs>

            {/* Edges from Coordinator to all specialists */}
            {coordinator &&
              agents
                .filter((a) => a.id !== coordinator.id)
                .map((agent) => {
                  const isActive = activeAgentIds.includes(agent.id);
                  return (
                    <line
                      key={agent.id}
                      x1={coordinator.position.x}
                      y1={coordinator.position.y}
                      x2={agent.position.x}
                      y2={agent.position.y}
                      stroke={isActive ? agent.color : "rgba(148,163,184,0.28)"}
                      strokeWidth={isActive ? 2.6 : 1.3}
                      strokeDasharray={isActive ? "6 4" : undefined}
                    />
                  );
                })}

            {/* Nodes */}
            {agents.map((agent) => {
              const isSelected = agent.id === selected.id;
              const isActive = activeAgentIds.includes(agent.id);
              const r = agent.role === "coordinator" ? 36 : 26;
              return (
                <g
                  key={agent.id}
                  transform={`translate(${agent.position.x}, ${agent.position.y})`}
                  style={{ cursor: "pointer" }}
                  onClick={() => setSelectedId(agent.id)}
                  tabIndex={0}
                  role="button"
                  aria-label={`Inspect ${agent.name} agent`}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") setSelectedId(agent.id);
                  }}
                >
                  {(isSelected || isActive) && (
                    <circle
                      r={r + 12}
                      fill="none"
                      stroke={agent.color}
                      strokeWidth="2"
                      className={isActive ? "pulse-active" : undefined}
                      opacity={0.75}
                    />
                  )}
                  <circle
                    r={r}
                    fill="#0d111a"
                    stroke={agent.color}
                    strokeWidth={isSelected ? 3 : 2}
                  />
                  <text
                    y={-2}
                    textAnchor="middle"
                    fill="#f8fafc"
                    fontSize={agent.role === "coordinator" ? 11.5 : 10}
                    fontWeight={700}
                  >
                    {agent.name}
                  </text>
                  <text y={12} textAnchor="middle" fill="#94a3b8" fontSize={9}>
                    {(agent.trustScore * 100).toFixed(0)}% trust
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        <div className="card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 18, color: selected.color }}>{selected.name}</h2>
              <div style={{ fontSize: 12, color: "var(--fg-muted)", fontFamily: "var(--mono)" }}>
                {selected.id}
              </div>
            </div>
            <span className="pill ok">{(selected.trustScore * 100).toFixed(1)}% Trust</span>
          </div>

          <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.55 }}>{selected.description}</p>

          <div className="grid-2">
            <div className="status-card">
              <span style={{ color: "var(--fg-muted)" }}>Completed / Failed</span>
              <strong>
                {selected.runsCompleted} / {selected.runsFailed}
              </strong>
            </div>
            <div className="status-card">
              <span style={{ color: "var(--fg-muted)" }}>Role</span>
              <strong style={{ textTransform: "capitalize" }}>{selected.role}</strong>
            </div>
          </div>

          {identity && (
            <div className="status-card">
              <span style={{ color: "var(--fg-muted)" }}>Cryptographic Identity ({identity.algorithm})</span>
              <code style={{ fontSize: 11.5, wordBreak: "break-all" }}>{identity.publicKeyFingerprint}</code>
            </div>
          )}

          <div>
            <div style={{ fontSize: 12, color: "var(--fg-muted)", marginBottom: 6 }}>Capabilities</div>
            <div className="chip-row">
              {selected.capabilities.map((c) => (
                <span key={c} className="pill accent">
                  {c}
                </span>
              ))}
            </div>
          </div>

          <div>
            <div style={{ fontSize: 12, color: "var(--fg-muted)", marginBottom: 6 }}>Permissions (Least-Privilege)</div>
            <div className="chip-row">
              {selected.permissions.map((p) => (
                <span key={p} className="pill">
                  {p}
                </span>
              ))}
            </div>
          </div>

          <div>
            <div style={{ fontSize: 12, color: "var(--fg-muted)", marginBottom: 6 }}>Bound Tools</div>
            <div className="chip-row">
              {selected.tools.length > 0 ? (
                selected.tools.map((t) => (
                  <span key={t} className="pill ok">
                    {t}
                  </span>
                ))
              ) : (
                <span style={{ fontSize: 12, color: "var(--fg-subtle)" }}>Pure reasoning / no side-effect tools</span>
              )}
            </div>
          </div>

          <button
            type="button"
            className="btn sm"
            onClick={() => {
              const json = buildPortableAgentCard(selected, identity);
              const blob = new Blob([json], { type: "application/json" });
              const url = URL.createObjectURL(blob);
              const a = document.createElement("a");
              a.href = url;
              a.download = `${selected.id}.agent.json`;
              a.click();
              URL.revokeObjectURL(url);
            }}
          >
            <Download size={13} /> Export Portable Agent Card (.json)
          </button>
        </div>
      </div>
    </div>
  );
};
