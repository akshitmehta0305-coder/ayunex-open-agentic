import React, { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import type { ActiveView } from "../types/agentic";

interface CommandAction {
  id: string;
  label: string;
  group: "Navigate" | "Action";
  run: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (view: ActiveView) => void;
  onToggleTheme: () => void;
  onProbeOllama: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  onNavigate,
  onToggleTheme,
  onProbeOllama,
}) => {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActiveIndex(0);
    }
  }, [open]);

  const actions: CommandAction[] = useMemo(
    () => [
      { id: "nav-cmd", label: "AI Workspace", group: "Navigate", run: () => onNavigate("command") },
      { id: "nav-vis", label: "Vision & OCR Studio", group: "Navigate", run: () => onNavigate("vision") },
      { id: "nav-voi", label: "Voice & Whisper Studio", group: "Navigate", run: () => onNavigate("voice") },
      { id: "nav-brw", label: "Browser Agent (Playwright)", group: "Navigate", run: () => onNavigate("browser") },
      { id: "nav-graph", label: "Agent Graph (11 Agents)", group: "Navigate", run: () => onNavigate("graph") },
      { id: "nav-time", label: "Execution Timeline & Workflows", group: "Navigate", run: () => onNavigate("timeline") },
      { id: "nav-router", label: "Model Center", group: "Navigate", run: () => onNavigate("router") },
      { id: "nav-mem", label: "Memory Center", group: "Navigate", run: () => onNavigate("memory") },
      { id: "nav-tools", label: "Tools & Sandboxed Plugins", group: "Navigate", run: () => onNavigate("tools") },
      { id: "nav-disc", label: "Agent Marketplace & Open Agentic Web", group: "Navigate", run: () => onNavigate("discovery") },
      { id: "nav-priv", label: "Privacy, Account & Security Center", group: "Navigate", run: () => onNavigate("privacy") },
      { id: "nav-set", label: "Settings & BYOK Vault", group: "Navigate", run: () => onNavigate("settings") },
      { id: "act-theme", label: "Toggle Dark / Light Theme", group: "Action", run: onToggleTheme },
      { id: "act-ollama", label: "Connect Optional Local Runtime (Ollama)", group: "Action", run: onProbeOllama },
    ],
    [onNavigate, onProbeOllama, onToggleTheme],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter((a) => a.label.toLowerCase().includes(q) || a.group.toLowerCase().includes(q));
  }, [actions, query]);

  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      onClick={onClose}
    >
      <div className="modal-card" style={{ padding: 12 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ position: "relative", marginBottom: 10 }}>
          <Search size={15} style={{ position: "absolute", left: 11, top: 12, color: "var(--fg-muted)" }} />
          <input
            autoFocus
            className="input"
            style={{ paddingLeft: 34 }}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            placeholder="Jump to view or run action… (↑/↓ · Enter · Esc)"
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActiveIndex((i) => Math.min(Math.max(0, filtered.length - 1), i + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActiveIndex((i) => Math.max(0, i - 1));
              } else if (e.key === "Enter" && filtered[activeIndex]) {
                filtered[activeIndex].run();
                onClose();
              }
            }}
          />
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 4, maxHeight: 300, overflowY: "auto" }}>
          {filtered.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              className={`nav-btn ${idx === activeIndex ? "active" : ""}`}
              onClick={() => {
                item.run();
                onClose();
              }}
            >
              <span className="pill" style={{ fontSize: 10 }}>{item.group}</span>
              <span style={{ color: "var(--fg)" }}>{item.label}</span>
            </button>
          ))}
          {filtered.length === 0 && (
            <div style={{ padding: 12, fontSize: 13, color: "var(--fg-muted)", textAlign: "center" }}>
              No matching commands
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
