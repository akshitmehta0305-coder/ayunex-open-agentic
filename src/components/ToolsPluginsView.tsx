import React, { useState } from "react";
import { Play, Plus } from "lucide-react";
import { executePluginSandboxed, validatePluginManifest } from "../core/plugins";
import { validateFileUpload } from "../core/security";
import { TOOL_DEFINITIONS } from "../core/tools";
import type { PluginManifest, PluginRunStat, ToolResult } from "../types/agentic";

interface ToolsPluginsViewProps {
  plugins: PluginManifest[];
  onRunTool: (name: string, args: Record<string, unknown>) => Promise<ToolResult>;
  onInstallPlugin: (plugin: PluginManifest) => void;
  onTogglePlugin: (id: string) => void;
}

export const ToolsPluginsView: React.FC<ToolsPluginsViewProps> = ({
  plugins,
  onRunTool,
  onInstallPlugin,
  onTogglePlugin,
}) => {
  const [selectedTool, setSelectedTool] = useState("echo_check");
  const [toolArgsJson, setToolArgsJson] = useState('{"phrase":"AYUNEX tools online"}');
  const [toolOut, setToolOut] = useState<ToolResult | null>(null);
  const [toolBusy, setToolBusy] = useState(false);

  const [pluginInput, setPluginInput] = useState("10, 12, 14, 15, 16, 98");
  const [pluginOut, setPluginOut] = useState<string>("");
  const [pluginStats, setPluginStats] = useState<Record<string, PluginRunStat>>({});

  const [newPluginName, setNewPluginName] = useState("");
  const [newPluginCode, setNewPluginCode] = useState(
    'function run(input) {\n  const s = String(input || "");\n  return { chars: s.length, words: s.trim() ? s.trim().split(/\\s+/).length : 0, upper: s.toUpperCase() };\n}',
  );
  const [installMsg, setInstallMsg] = useState("");

  const runSelectedTool = async () => {
    if (toolBusy) return;
    setToolBusy(true);
    try {
      const args = JSON.parse(toolArgsJson || "{}");
      setToolOut(await onRunTool(selectedTool, args));
    } catch (e) {
      setToolOut({
        ok: false,
        tool: selectedTool,
        data: null,
        summary: e instanceof Error ? e.message : "Invalid JSON args",
        error: "Invalid JSON",
        elapsedMs: 0,
      });
    } finally {
      setToolBusy(false);
    }
  };

  const handleImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    const chk = validateFileUpload(file);
    if (!chk.ok) {
      setToolOut({ ok: false, tool: "image_analyze", data: null, summary: chk.reason || "Blocked file", error: chk.reason, elapsedMs: 0 });
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      setToolOut(await onRunTool("image_analyze", { dataUrl: String(reader.result) }));
    };
    reader.readAsDataURL(file);
  };

  const runPlugin = async (plugin: PluginManifest) => {
    const res = await executePluginSandboxed(plugin, pluginInput);
    setPluginOut(JSON.stringify(res, null, 2));
    setPluginStats((prev) => {
      const cur = prev[plugin.id] || { pluginId: plugin.id, runs: 0, failures: 0, timeouts: 0, avgMs: 0, lastStatus: "ok" as const };
      const runs = cur.runs + 1;
      const isTimeout = Boolean(res.error && /timed out/i.test(res.error));
      return {
        ...prev,
        [plugin.id]: {
          pluginId: plugin.id,
          runs,
          failures: cur.failures + (res.ok ? 0 : 1),
          timeouts: cur.timeouts + (isTimeout ? 1 : 0),
          avgMs: Math.round(((cur.avgMs * cur.runs) + res.elapsedMs) / runs),
          lastStatus: res.ok ? "ok" : isTimeout ? "timeout" : "error",
        },
      };
    });
  };

  const installCustom = () => {
    const id = `custom-${newPluginName.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 24) || "plugin"}`;
    const manifest: PluginManifest = {
      id,
      name: newPluginName.trim() || "Custom Plugin",
      version: "1.0.0",
      description: "User-installed isolated Web Worker plugin.",
      author: "Local User",
      permissions: ["compute"],
      entryCode: newPluginCode,
      enabled: true,
      updatedAt: Date.now(),
    };
    const v = validatePluginManifest(manifest);
    if (!v.valid) {
      setInstallMsg(`Rejected: ${v.errors.join(" ")}`);
      return;
    }
    onInstallPlugin(manifest);
    setInstallMsg(`Installed & hot-reloaded "${manifest.name}" (${manifest.id}).`);
    setNewPluginName("");
  };

  return (
    <div className="view-scroll">
      <div className="view-header">
        <div>
          <h1 className="view-title">Universal Tools & Sandboxed Plugins</h1>
          <p className="view-desc">
            Every tool exposes schema + permission metadata to agents. Plugins run inside isolated Blob Web Workers (zero DOM/network/cookie access).
          </p>
        </div>
      </div>

      <div className="card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <h2 style={{ margin: 0, fontSize: 15 }}>Interactive Tool Workbench ({TOOL_DEFINITIONS.length} tools)</h2>
        <div className="chip-row">
          {TOOL_DEFINITIONS.map((t) => (
            <button
              key={t.name}
              type="button"
              className="chip"
              style={{
                borderColor: selectedTool === t.name ? "var(--accent)" : undefined,
                color: selectedTool === t.name ? "var(--accent)" : undefined,
              }}
              onClick={() => {
                setSelectedTool(t.name);
                if (t.name === "echo_check") setToolArgsJson('{"phrase":"AYUNEX tools online"}');
                else if (t.name === "web_search") setToolArgsJson('{"query":"Model Context Protocol"}');
                else if (t.name === "weather_lookup") setToolArgsJson('{"city":"Delhi"}');
                else if (t.name === "calendar_ics") setToolArgsJson('{"title":"AYUNEX Demo","durationMinutes":30}');
                else if (t.name === "memory_search") setToolArgsJson('{"query":"Ollama"}');
                else if (t.name === "save_note") setToolArgsJson('{"text":"Verified from Tools workbench"}');
                else setToolArgsJson("{}");
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

        <textarea
          className="textarea"
          style={{ fontFamily: "var(--mono)", fontSize: 12.5 }}
          value={toolArgsJson}
          onChange={(e) => setToolArgsJson(e.target.value)}
        />
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          <button type="button" className="btn primary" disabled={toolBusy} onClick={runSelectedTool}>
            <Play size={14} /> {toolBusy ? "Running…" : `Run ${selectedTool}`}
          </button>
          <label className="btn" style={{ cursor: "pointer" }}>
            Analyze Image File
            <input type="file" accept="image/*" hidden onChange={handleImageFile} />
          </label>
        </div>

        {toolOut && (
          <div className="code-box">{JSON.stringify(toolOut, null, 2)}</div>
        )}
      </div>

      <div className="grid-2">
        <div className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <h2 style={{ margin: 0, fontSize: 15 }}>Installed Plugins (Worker Sandbox)</h2>
          <input
            className="input"
            value={pluginInput}
            onChange={(e) => setPluginInput(e.target.value)}
            placeholder="Plugin input payload…"
          />
          {plugins.map((p) => (
            <div key={p.id} className="status-card">
              <div className="status-row">
                <strong>
                  {p.name} <span style={{ color: "var(--fg-muted)", fontWeight: 400 }}>v{p.version}</span>
                </strong>
                <div style={{ display: "flex", gap: 6 }}>
                  <button type="button" className="btn sm" onClick={() => onTogglePlugin(p.id)}>
                    {p.enabled ? "Disable" : "Enable"}
                  </button>
                  <button type="button" className="btn sm primary" disabled={!p.enabled} onClick={() => runPlugin(p)}>
                    <Play size={12} /> Run
                  </button>
                </div>
              </div>
              <div style={{ fontSize: 12, color: "var(--fg-muted)" }}>{p.description}</div>
              {pluginStats[p.id] && (
                <div style={{ fontSize: 11, color: "var(--fg-subtle)", display: "flex", gap: 8 }}>
                  <span>Runs: {pluginStats[p.id].runs}</span>
                  <span>Avg: {pluginStats[p.id].avgMs}ms</span>
                  <span>Fail: {pluginStats[p.id].failures}</span>
                  <span>Timeouts: {pluginStats[p.id].timeouts}</span>
                </div>
              )}
            </div>
          ))}
          {pluginOut && <div className="code-box">{pluginOut}</div>}
        </div>

        <div className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <h2 style={{ margin: 0, fontSize: 15 }}>Install Custom Plugin (Hot Reload)</h2>
          <input
            className="input"
            value={newPluginName}
            onChange={(e) => setNewPluginName(e.target.value)}
            placeholder="Plugin name (e.g. Word Counter)"
          />
          <textarea
            className="textarea"
            rows={7}
            style={{ fontFamily: "var(--mono)", fontSize: 12 }}
            value={newPluginCode}
            onChange={(e) => setNewPluginCode(e.target.value)}
          />
          <button type="button" className="btn primary" onClick={installCustom}>
            <Plus size={14} /> Validate & Install Plugin
          </button>
          {installMsg && <div style={{ fontSize: 12.5, color: installMsg.startsWith("Rejected") ? "var(--err)" : "var(--ok)" }}>{installMsg}</div>}
        </div>
      </div>
    </div>
  );
};
