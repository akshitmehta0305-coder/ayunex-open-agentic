import React from "react";
import { Download, KeyRound, Trash2 } from "lucide-react";
import { dbClearAll, dbExportAll } from "../core/storage";
import type { AppSettings, ProviderConfig } from "../types/agentic";

interface SettingsViewProps {
  settings: AppSettings;
  providers: ProviderConfig[];
  apiKeys: Record<string, string>;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onUpdateApiKey: (providerId: string, key: string) => void;
  onWipeComplete: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  providers,
  apiKeys,
  onUpdateSettings,
  onUpdateApiKey,
  onWipeComplete,
}) => {
  const exportData = async () => {
    const dump = await dbExportAll();
    const blob = new Blob([JSON.stringify(dump, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ayunex-5-backup-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const wipeData = async () => {
    await dbClearAll();
    onWipeComplete();
  };

  return (
    <div className="view-scroll">
      <div className="view-header">
        <div>
          <h1 className="view-title">Settings & Zero-Trust BYOK Vault</h1>
          <p className="view-desc">
            API keys stay in browser tab memory only — never transmitted to any AYUNEX server.
          </p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button type="button" className="btn" onClick={exportData}>
            <Download size={14} /> Export IndexedDB
          </button>
          <button type="button" className="btn danger" onClick={wipeData}>
            <Trash2 size={14} /> Wipe Local Data
          </button>
        </div>
      </div>

      <div className="card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <h2 style={{ margin: 0, fontSize: 15 }}>User Personalization Profile (Local & Exportable)</h2>
        <div className="grid-3">
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5 }}>
            <span style={{ color: "var(--fg-muted)" }}>Display Name</span>
            <input
              className="input"
              placeholder="e.g. Akshit"
              value={settings.profile?.displayName || ""}
              onChange={(e) => onUpdateSettings({ profile: { displayName: e.target.value, locale: settings.profile?.locale || "en-IN", defaultCity: settings.profile?.defaultCity || "", newsTopic: settings.profile?.newsTopic || "", responseStyle: settings.profile?.responseStyle || "concise", customInstructions: settings.profile?.customInstructions || "" } })}
            />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5 }}>
            <span style={{ color: "var(--fg-muted)" }}>Default City (Morning Briefing Weather)</span>
            <input
              className="input"
              placeholder="e.g. Delhi, Mumbai, London"
              value={settings.profile?.defaultCity || ""}
              onChange={(e) => onUpdateSettings({ profile: { displayName: settings.profile?.displayName || "", locale: settings.profile?.locale || "en-IN", defaultCity: e.target.value, newsTopic: settings.profile?.newsTopic || "", responseStyle: settings.profile?.responseStyle || "concise", customInstructions: settings.profile?.customInstructions || "" } })}
            />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5 }}>
            <span style={{ color: "var(--fg-muted)" }}>Language & Locale</span>
            <select
              className="select"
              value={settings.profile?.locale || "en-IN"}
              onChange={(e) => {
                const locale = e.target.value as "en-US" | "en-IN" | "hi-IN";
                onUpdateSettings({
                  speechLang: locale,
                  profile: { displayName: settings.profile?.displayName || "", locale, defaultCity: settings.profile?.defaultCity || "", newsTopic: settings.profile?.newsTopic || "", responseStyle: settings.profile?.responseStyle || "concise", customInstructions: settings.profile?.customInstructions || "" },
                });
              }}
            >
              <option value="en-IN">English (India)</option>
              <option value="hi-IN">Hindi / Hinglish (भारत)</option>
              <option value="en-US">English (US)</option>
            </select>
          </label>
        </div>
        <div className="grid-2">
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5 }}>
            <span style={{ color: "var(--fg-muted)" }}>Preferred News Topic</span>
            <input
              className="input"
              placeholder="e.g. AI agents, Technology, India"
              value={settings.profile?.newsTopic || ""}
              onChange={(e) => onUpdateSettings({ profile: { displayName: settings.profile?.displayName || "", locale: settings.profile?.locale || "en-IN", defaultCity: settings.profile?.defaultCity || "", newsTopic: e.target.value, responseStyle: settings.profile?.responseStyle || "concise", customInstructions: settings.profile?.customInstructions || "" } })}
            />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5 }}>
            <span style={{ color: "var(--fg-muted)" }}>Response Style</span>
            <select
              className="select"
              value={settings.profile?.responseStyle || "concise"}
              onChange={(e) => onUpdateSettings({ profile: { displayName: settings.profile?.displayName || "", locale: settings.profile?.locale || "en-IN", defaultCity: settings.profile?.defaultCity || "", newsTopic: settings.profile?.newsTopic || "", responseStyle: e.target.value as "concise" | "detailed" | "technical", customInstructions: settings.profile?.customInstructions || "" } })}
            >
              <option value="concise">Concise</option>
              <option value="detailed">Detailed</option>
              <option value="technical">Technical</option>
            </select>
          </label>
        </div>
        <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5 }}>
          <span style={{ color: "var(--fg-muted)" }}>Custom Assistant Instructions</span>
          <input
            className="input"
            placeholder="e.g. Prefer TypeScript examples and bullet summaries."
            value={settings.profile?.customInstructions || ""}
            onChange={(e) => onUpdateSettings({ profile: { displayName: settings.profile?.displayName || "", locale: settings.profile?.locale || "en-IN", defaultCity: settings.profile?.defaultCity || "", newsTopic: settings.profile?.newsTopic || "", responseStyle: settings.profile?.responseStyle || "concise", customInstructions: e.target.value } })}
          />
        </label>
      </div>

      <div className="card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <h2 style={{ margin: 0, fontSize: 15, display: "flex", alignItems: "center", gap: 7 }}>
          <KeyRound size={15} color="var(--accent)" /> Bring Your Own Key (BYOK) Providers
        </h2>
        <div className="grid-2">
          {providers
            .filter((p) => p.requiresKey)
            .map((p) => (
              <label key={p.id} style={{ display: "flex", flexDirection: "column", gap: 5, fontSize: 12.5 }}>
                <span style={{ color: "var(--fg-muted)" }}>{p.name} ({p.model})</span>
                <input
                  type="password"
                  className="input"
                  autoComplete="off"
                  placeholder="Stored in tab memory only"
                  value={apiKeys[p.id] || ""}
                  onChange={(e) => onUpdateApiKey(p.id, e.target.value)}
                />
              </label>
            ))}
        </div>
      </div>

      <div className="grid-2">
        <div className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <h2 style={{ margin: 0, fontSize: 15 }}>Performance (8 GB RAM / Dual-Core i3)</h2>
          <label className="status-row">
            <span>Prefer local Ollama (`127.0.0.1:11434`)</span>
            <input type="checkbox" checked={settings.preferLocalOllama} onChange={(e) => onUpdateSettings({ preferLocalOllama: e.target.checked })} />
          </label>
          <label className="status-row">
            <span>Automatic fallback across providers</span>
            <input type="checkbox" checked={settings.autoFallback} onChange={(e) => onUpdateSettings({ autoFallback: e.target.checked })} />
          </label>
          <label className="status-row">
            <span>Low-memory mode (512 max tokens)</span>
            <input type="checkbox" checked={settings.lowMemoryMode} onChange={(e) => onUpdateSettings({ lowMemoryMode: e.target.checked })} />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5 }}>
            <span style={{ color: "var(--fg-muted)" }}>Ollama Context Size (`num_ctx`)</span>
            <select
              className="select"
              value={settings.ollamaContextSize}
              onChange={(e) => onUpdateSettings({ ollamaContextSize: Number(e.target.value) })}
            >
              <option value={1024}>1024 (ultra-low RAM)</option>
              <option value={2048}>2048 (recommended for 8 GB RAM)</option>
              <option value={4096}>4096 (high RAM)</option>
            </select>
          </label>
        </div>

        <div className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <h2 style={{ margin: 0, fontSize: 15 }}>Security & Desktop MCP Bridge</h2>
          <label className="status-row">
            <span>Human approval for write / irreversible actions</span>
            <input type="checkbox" checked={settings.requireApprovalForWrites} onChange={(e) => onUpdateSettings({ requireApprovalForWrites: e.target.checked })} />
          </label>
          <label className="status-row">
            <span>Human approval for outbound URL fetches</span>
            <input type="checkbox" checked={settings.requireApprovalForNetwork} onChange={(e) => onUpdateSettings({ requireApprovalForNetwork: e.target.checked })} />
          </label>
          <label className="status-row">
            <span>DLP secret & PII redaction before outbound calls</span>
            <input type="checkbox" checked={settings.dlpRedactionEnabled} onChange={(e) => onUpdateSettings({ dlpRedactionEnabled: e.target.checked })} />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5 }}>
            <span style={{ color: "var(--fg-muted)" }}>AYUNEX Desktop MCP URL</span>
            <input
              className="input"
              value={settings.mcpBridgeUrl}
              onChange={(e) => onUpdateSettings({ mcpBridgeUrl: e.target.value })}
            />
            <div className="chip-row" style={{ marginTop: 4 }}>
              <button
                type="button"
                className="chip"
                onClick={() => onUpdateSettings({ mcpBridgeUrl: "http://127.0.0.1:47826/mcp" })}
              >
                AYUNEX Local Intelligence Bridge (47826)
              </button>
              <button
                type="button"
                className="chip"
                onClick={() => onUpdateSettings({ mcpBridgeUrl: "http://127.0.0.1:47825/mcp" })}
              >
                AYUNEX Desktop Extension MCP (47825)
              </button>
            </div>
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5 }}>
            <span style={{ color: "var(--fg-muted)" }}>MCP Bearer Token (memory only)</span>
            <input
              type="password"
              className="input"
              autoComplete="off"
              value={settings.mcpBridgeToken}
              onChange={(e) => onUpdateSettings({ mcpBridgeToken: e.target.value })}
            />
          </label>
        </div>
      </div>
    </div>
  );
};
