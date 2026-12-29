import React from "react";
import {
  Activity,
  Brain,
  Compass,
  Eye,
  Globe,
  MessageSquare,
  Mic,
  Moon,
  Network,
  Route,
  Settings,
  Shield,
  Sun,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import type { ActiveView, RuntimeMode } from "../types/agentic";

interface SidebarProps {
  activeView: ActiveView;
  onSelect: (view: ActiveView) => void;
  runtimeMode: RuntimeMode;
  ollamaOnline: boolean;
  ollamaModelsCount: number;
  bridgeOnline: boolean;
  darkMode: boolean;
  onToggleTheme: () => void;
  receiptCount: number;
  memoryCount: number;
  open?: boolean;
  onCloseMobile?: () => void;
}

const NAV_ITEMS: Array<{ id: ActiveView; label: string; icon: LucideIcon }> = [
  { id: "command", label: "AI Workspace", icon: MessageSquare },
  { id: "vision", label: "Vision & OCR", icon: Eye },
  { id: "voice", label: "Voice Studio", icon: Mic },
  { id: "browser", label: "Browser Agent", icon: Compass },
  { id: "graph", label: "Agent Graph", icon: Network },
  { id: "timeline", label: "Execution Timeline", icon: Activity },
  { id: "router", label: "Model Center", icon: Route },
  { id: "memory", label: "Memory Center", icon: Brain },
  { id: "tools", label: "Tools & Plugins", icon: Wrench },
  { id: "discovery", label: "Agent Marketplace", icon: Globe },
  { id: "privacy", label: "Privacy & Account", icon: Shield },
  { id: "settings", label: "Settings", icon: Settings },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeView,
  onSelect,
  runtimeMode,
  ollamaOnline,
  ollamaModelsCount,
  bridgeOnline,
  darkMode,
  onToggleTheme,
  receiptCount,
  memoryCount,
  open,
  onCloseMobile,
}) => {
  return (
    <aside className={`sidebar ${open ? "open" : ""}`} aria-label="Main navigation">
      <div className="brand">
        <div className="brand-mark" aria-hidden="true">
          <img src="/icon.svg" alt="" width={24} height={24} />
        </div>
        <div>
          <div className="brand-title">AYUNEX</div>
          <div className="brand-sub">Open Agentic OS</div>
        </div>
      </div>

      <nav className="nav-list">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            className={`nav-btn ${activeView === id ? "active" : ""}`}
            onClick={() => {
              onSelect(id);
              onCloseMobile?.();
            }}
            aria-current={activeView === id ? "page" : undefined}
          >
            <Icon size={16} />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      <div className="status-card">
        <div className="status-row">
          <span style={{ color: "var(--fg-muted)" }}>Mode</span>
          <span className={`pill ${runtimeMode === "private" ? "warn" : "ok"}`} style={{ fontSize: 10, padding: "1px 6px" }}>
            {runtimeMode === "cloud" ? "Cloud OS" : runtimeMode === "private" ? "Private RAM" : "Power Mode"}
          </span>
        </div>
        <div className="status-row">
          <span style={{ color: "var(--fg-muted)" }}>Desktop Bridge</span>
          <span style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 500 }}>
            <span className={`dot ${bridgeOnline ? "ok" : "warn"}`} />
            {bridgeOnline ? "47826 live" : runtimeMode === "desktop" ? "Offline" : "Optional"}
          </span>
        </div>
        <div className="status-row">
          <span style={{ color: "var(--fg-muted)" }}>Local Ollama</span>
          <span style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 500 }}>
            <span className={`dot ${ollamaOnline ? "ok" : "warn"}`} />
            {ollamaOnline ? `${ollamaModelsCount} models` : runtimeMode === "desktop" ? "Offline" : "Optional"}
          </span>
        </div>
        <div className="status-row">
          <span style={{ color: "var(--fg-muted)" }}>Memory / Receipts</span>
          <span>
            {memoryCount} / {receiptCount}
          </span>
        </div>
        <button type="button" className="btn sm" onClick={onToggleTheme} style={{ marginTop: 4 }}>
          {darkMode ? <Sun size={13} /> : <Moon size={13} />}
          <span>{darkMode ? "Light Mode" : "Dark Mode"}</span>
        </button>
      </div>
    </aside>
  );
};
