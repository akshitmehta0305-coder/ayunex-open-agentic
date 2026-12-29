import React, { useEffect, useState } from "react";
import { Download, Globe, Pencil, Plug, Plus, Share2, Trash2 } from "lucide-react";
import { buildPortableAgentCard, discoverPeerSite, mcpJsonRpcCall } from "../core/openAgentic";
import type { AgentDescriptor, AgentIdentity, AgentRole, AppSettings, PendingApproval } from "../types/agentic";

const CUSTOM_AGENTS_KEY = "ayunex5.customAgents";

function loadCustomAgents(): AgentDescriptor[] {
  try {
    const raw = localStorage.getItem(CUSTOM_AGENTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch { /* ignore */ }
  return [];
}

interface DiscoveryViewProps {
  settings: AppSettings;
  agents: AgentDescriptor[];
  identities: Record<string, AgentIdentity>;
  onUseAgent: (role: string) => void;
  requestApproval: (req: Omit<PendingApproval, "id" | "createdAt" | "resolve">) => Promise<boolean>;
}

export const DiscoveryView: React.FC<DiscoveryViewProps> = ({ settings, agents, identities, onUseAgent, requestApproval }) => {
  const [activeFile, setActiveFile] = useState("/agent-manifest.json");
  const [fileContent, setFileContent] = useState("Loading…");
  const [peerUrl, setPeerUrl] = useState(typeof window !== "undefined" ? window.location.origin : "http://127.0.0.1:5173");
  const [peerResult, setPeerResult] = useState<string>("");
  const [mcpResult, setMcpResult] = useState<string>("");
  const [customAgents, setCustomAgents] = useState<AgentDescriptor[]>(loadCustomAgents);
  const [shareMsg, setShareMsg] = useState("");
  const [newName, setNewName] = useState("");
  const [newRole, setNewRole] = useState<AgentRole>("research");
  const [newDesc, setNewDesc] = useState("");
  const [newCaps, setNewCaps] = useState("analysis, summary");
  const [editingId, setEditingId] = useState<string | null>(null);

  useEffect(() => {
    if (settings.runtimeMode === "private") return;
    try { localStorage.setItem(CUSTOM_AGENTS_KEY, JSON.stringify(customAgents)); } catch { /* ignore */ }
  }, [customAgents, settings.runtimeMode]);

  const allAgents = [...customAgents, ...agents];

  const handleCreateAgent = () => {
    const name = newName.trim();
    if (!name) return;
    const caps = newCaps.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 5);
    if (editingId) {
      setCustomAgents((prev) =>
        prev.map((a) =>
          a.id === editingId
            ? {
                ...a,
                name,
                role: newRole,
                description: newDesc.trim() || a.description,
                instructions: `Act as ${name} (${newRole}). ${newDesc.trim()}`,
                capabilities: caps.length ? caps : [newRole],
              }
            : a,
        ),
      );
      setEditingId(null);
      setNewName("");
      setNewDesc("");
      setShareMsg(`Updated custom agent "${name}".`);
      return;
    }
    const id = `custom_${name.toLowerCase().replace(/[^a-z0-9]+/g, "_").slice(0, 24)}_${Date.now().toString(36).slice(-3)}`;
    const created: AgentDescriptor = {
      id,
      role: newRole,
      name,
      description: newDesc.trim() || `Custom ${newRole} specialist created by user.`,
      instructions: `Act as ${name} (${newRole}). ${newDesc.trim()}`,
      capabilities: caps.length ? caps : [newRole],
      permissions: ["read:memory"],
      tools: ["web_search", "memory_search"],
      trustScore: 0.85,
      baseTrust: 0.85,
      runsCompleted: 0,
      runsFailed: 0,
      color: "#38bdf8",
      position: { x: 400, y: 205 },
    };
    setCustomAgents((prev) => [created, ...prev]);
    setNewName("");
    setNewDesc("");
    setShareMsg(`Created custom agent "${name}" — ready to run or share.`);
  };

  const webMcpSupported =
    typeof navigator !== "undefined" && Boolean((navigator as unknown as { modelContext?: unknown }).modelContext);

  useEffect(() => {
    fetch(activeFile)
      .then((r) => r.text())
      .then(setFileContent)
      .catch((e) => setFileContent(`Failed to load ${activeFile}: ${e.message}`));
  }, [activeFile]);

  const handleDiscoverPeer = async () => {
    const ok = await requestApproval({
      title: "Approve Peer A2A Discovery",
      action: "a2a:discover",
      effect: "a2a",
      agentId: "ayunex_coordinator",
      details: `Fetch /agent-manifest.json and /.well-known/agent.json from ${peerUrl}`,
      riskLevel: "low",
    });
    if (!ok) {
      setPeerResult("Cancelled by user consent gate.");
      return;
    }
    const res = await discoverPeerSite(peerUrl);
    setPeerResult(JSON.stringify(res, null, 2));
  };

  const handleMcpTest = async () => {
    const ok = await requestApproval({
      title: "Approve MCP tools/list Request",
      action: "mcp:call",
      effect: "mcp",
      agentId: "ayunex_browser",
      details: `Send JSON-RPC 2.0 tools/list to ${settings.mcpBridgeUrl}`,
      riskLevel: "medium",
    });
    if (!ok) {
      setMcpResult("Cancelled by user consent gate.");
      return;
    }
    const res = await mcpJsonRpcCall(settings.mcpBridgeUrl, "tools/list", {}, settings.mcpBridgeToken);
    setMcpResult(JSON.stringify(res, null, 2));
  };

  return (
    <div className="view-scroll">
      <div className="view-header">
        <div>
          <h1 className="view-title">Open Agentic Web Inspector</h1>
          <p className="view-desc">
            Inspect live published discovery specs, test consent-gated A2A peer discovery, and connect to AYUNEX Local Intelligence Bridge.
          </p>
        </div>
        <span className={`pill ${webMcpSupported ? "ok" : "warn"}`}>
          WebMCP: {webMcpSupported ? "supported" : "unavailable in this browser"}
        </span>
      </div>

      <div className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div className="chip-row">
          {[
            "/agent-manifest.json",
            "/.well-known/agent.json",
            "/agentic/ayunex_assistant.network.json",
            "/llms.txt",
            "/llms-full.txt",
          ].map((path) => (
            <button
              key={path}
              type="button"
              className="chip"
              style={{
                borderColor: activeFile === path ? "var(--accent)" : undefined,
                color: activeFile === path ? "var(--accent)" : undefined,
              }}
              onClick={() => setActiveFile(path)}
            >
              {path}
            </button>
          ))}
        </div>
        <div className="code-box">{fileContent}</div>
      </div>

      <div className="card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div className="status-row" style={{ flexWrap: "wrap" }}>
          <h2 style={{ margin: 0, fontSize: 15 }}>Agent Marketplace & Portable Cards ({allAgents.length} agents)</h2>
          {shareMsg && <span className="pill ok" style={{ fontSize: 11 }}>{shareMsg}</span>}
        </div>
        <div className="status-card" style={{ gap: 8 }}>
          <strong style={{ fontSize: 12.5 }}>Create Custom Agent</strong>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <input className="input" style={{ flex: 1, minWidth: 140 }} placeholder="Agent name (e.g. Deal Hunter)" value={newName} onChange={(e) => setNewName(e.target.value)} />
            <select className="select" style={{ width: 140 }} value={newRole} onChange={(e) => setNewRole(e.target.value as AgentRole)} aria-label="Custom agent role">
              <option value="research">research</option>
              <option value="code">code</option>
              <option value="writer">writer</option>
              <option value="reasoning">reasoning</option>
              <option value="browser">browser</option>
              <option value="memory">memory</option>
            </select>
            <input className="input" style={{ flex: 1, minWidth: 140 }} placeholder="Capabilities (comma-separated)" value={newCaps} onChange={(e) => setNewCaps(e.target.value)} />
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <input className="input" style={{ flex: 1, minWidth: 200 }} placeholder="Short description & instructions…" value={newDesc} onChange={(e) => setNewDesc(e.target.value)} />
            <button type="button" className="btn primary" disabled={!newName.trim()} onClick={handleCreateAgent}>
              <Plus size={14} /> {editingId ? "Save Changes" : "Create Agent"}
            </button>
          </div>
        </div>
        <div className="grid-3">
          {allAgents.map((a) => {
            const isCustom = a.id.startsWith("custom_");
            return (
              <div key={a.id} className="status-card" style={{ gap: 6 }}>
                <div className="status-row">
                  <strong style={{ color: a.color }}>{a.name}</strong>
                  <span className="pill ok" style={{ fontSize: 10.5 }}>{Math.round(a.trustScore * 100)}% trust</span>
                </div>
                <div style={{ fontSize: 11.5, color: "var(--fg-muted)", lineHeight: 1.45 }}>{a.description}</div>
                <div className="chip-row">
                  {isCustom && <span className="pill accent" style={{ fontSize: 10 }}>custom</span>}
                  {a.capabilities.slice(0, 3).map((c) => (
                    <span key={c} className="pill" style={{ fontSize: 10 }}>{c}</span>
                  ))}
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <button type="button" className="btn sm primary" onClick={() => onUseAgent(a.role)}>
                    Use Agent
                  </button>
                  <button
                    type="button"
                    className="btn sm"
                    onClick={async () => {
                      const json = buildPortableAgentCard(a, identities[a.id]);
                      try {
                        await navigator.clipboard.writeText(json);
                        setShareMsg(`Copied shareable card for "${a.name}" to clipboard.`);
                      } catch {
                        setShareMsg(`Card ready — use Export Card for "${a.name}".`);
                      }
                    }}
                  >
                    <Share2 size={11} /> Share
                  </button>
                  <button
                    type="button"
                    className="btn sm"
                    onClick={() => {
                      const json = buildPortableAgentCard(a, identities[a.id]);
                      const blob = new Blob([json], { type: "application/json" });
                      const url = URL.createObjectURL(blob);
                      const link = document.createElement("a");
                      link.href = url;
                      link.download = `${a.id}.agent.json`;
                      link.click();
                      URL.revokeObjectURL(url);
                    }}
                  >
                    <Download size={11} /> Export
                  </button>
                  {isCustom && (
                    <>
                      <button
                        type="button"
                        className="btn sm"
                        aria-label={`Edit ${a.name}`}
                        onClick={() => {
                          setEditingId(a.id);
                          setNewName(a.name);
                          setNewRole(a.role);
                          setNewDesc(a.description);
                          setNewCaps(a.capabilities.join(", "));
                        }}
                      >
                        <Pencil size={11} /> Edit
                      </button>
                      <button
                        type="button"
                        className="btn sm danger"
                        aria-label={`Delete ${a.name}`}
                        onClick={() => setCustomAgents((prev) => prev.filter((x) => x.id !== a.id))}
                      >
                        <Trash2 size={11} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid-2">
        <div className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <h2 style={{ margin: 0, fontSize: 15, display: "flex", alignItems: "center", gap: 7 }}>
            <Globe size={16} color="var(--accent)" /> A2A Peer Site Discovery
          </h2>
          <input className="input" value={peerUrl} onChange={(e) => setPeerUrl(e.target.value)} />
          <button type="button" className="btn primary" onClick={handleDiscoverPeer}>
            Discover Peer (Consent Required)
          </button>
          {peerResult && <div className="code-box">{peerResult}</div>}
        </div>

        <div className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <h2 style={{ margin: 0, fontSize: 15, display: "flex", alignItems: "center", gap: 7 }}>
            <Plug size={16} color="var(--accent-3)" /> Desktop MCP JSON-RPC 2.0 Client
          </h2>
          <div style={{ fontSize: 12.5, color: "var(--fg-muted)" }}>
            Endpoint: <code>{settings.mcpBridgeUrl}</code> (configure URL & Bearer token in Settings)
          </div>
          <button type="button" className="btn primary" onClick={handleMcpTest}>
            Call tools/list (Consent Required)
          </button>
          {mcpResult && <div className="code-box">{mcpResult}</div>}
        </div>
      </div>
    </div>
  );
};
