import React, { useState } from "react";
import { RefreshCw } from "lucide-react";
import { selectRoute, type TaskKind } from "../core/modelRouter";
import type { AppSettings, ProviderConfig, ProviderTelemetry, RoutingTier } from "../types/agentic";

interface RouterViewProps {
  providers: ProviderConfig[];
  apiKeys: Record<string, string>;
  telemetry: Record<string, ProviderTelemetry>;
  ollamaStatus: { online: boolean; version: string; models: string[]; latencyMs: number; error?: string };
  cloudHealth: { ok: boolean; cloudLlmReady: boolean; configuredServerProviders: string[]; databaseConnected: boolean } | null;
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onRefreshOllama: () => void;
  onToggleProvider: (id: string) => void;
}

export const RouterView: React.FC<RouterViewProps> = ({
  providers,
  apiKeys,
  telemetry,
  ollamaStatus,
  cloudHealth,
  settings,
  onUpdateSettings,
  onRefreshOllama,
  onToggleProvider,
}) => {
  const [simTask, setSimTask] = useState<TaskKind>("code");
  const sim = selectRoute(providers, apiKeys, {
    taskKind: simTask,
    defaultProviderId: settings.defaultProviderId,
    preferLocalOllama: settings.preferLocalOllama,
    availableOllamaModels: ollamaStatus.models,
  });

  return (
    <div className="view-scroll">
      <div className="view-header">
        <div>
          <h1 className="view-title">Intelligent Model Router</h1>
          <p className="view-desc">
            Automatically picks the optimal local or cloud BYOK model per task type with live failover and latency telemetry.
          </p>
        </div>
        <button type="button" className="btn primary" onClick={onRefreshOllama}>
          <RefreshCw size={14} /> Probe Local Ollama
        </button>
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="status-row" style={{ flexWrap: "wrap" }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 15 }}>AYUNEX Cloud Serverless API (/api/health)</h2>
              <div style={{ fontSize: 12.5, color: "var(--fg-muted)", marginTop: 4 }}>
                {cloudHealth?.ok
                  ? `Online · Server LLMs: ${cloudHealth.configuredServerProviders.length ? cloudHealth.configuredServerProviders.join(", ") : "none set (BYOK ready)"} · DB: ${cloudHealth.databaseConnected ? "connected" : "local vault"}`
                  : "Cloud API probe unavailable in local preview mode."}
              </div>
            </div>
            <span className={`pill ${cloudHealth?.ok ? "ok" : "warn"}`}>
              {cloudHealth?.ok ? "CLOUD LIVE" : "PREVIEW"}
            </span>
          </div>
        </div>

        <div className="card">
          <div className="status-row" style={{ flexWrap: "wrap" }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 15 }}>Local Ollama (Optional Private Runtime)</h2>
              <div style={{ fontSize: 12.5, color: "var(--fg-muted)", marginTop: 4 }}>
                {ollamaStatus.online
                  ? `Online v${ollamaStatus.version} · ${ollamaStatus.latencyMs}ms · Models: ${ollamaStatus.models.join(", ") || "none"}`
                  : "Offline (optional — only needed for zero-egress Private Desktop Mode)."}
              </div>
            </div>
            <span className={`pill ${ollamaStatus.online ? "ok" : "warn"}`}>
              {ollamaStatus.online ? "CONNECTED" : "OPTIONAL"}
            </span>
          </div>
        </div>
      </div>

      <div className="card" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
        <div>
          <strong style={{ fontSize: 14 }}>Automatic Routing Tier</strong>
          <div style={{ fontSize: 12, color: "var(--fg-muted)" }}>Choose cost/capability/privacy priority for every agent request.</div>
        </div>
        <div className="chip-row">
          {(["cheap", "balanced", "powerful", "private"] as RoutingTier[]).map((t) => (
            <button
              key={t}
              type="button"
              className="chip"
              style={{
                borderColor: settings.routingTier === t ? "var(--accent)" : undefined,
                color: settings.routingTier === t ? "var(--accent)" : undefined,
              }}
              onClick={() =>
                onUpdateSettings({
                  routingTier: t,
                  preferLocalOllama: t === "private",
                })
              }
            >
              {t === "cheap" ? "Cheap / Fast" : t === "powerful" ? "Powerful" : t === "private" ? "Private (Local)" : "Balanced"}
            </button>
          ))}
        </div>
      </div>

      <div className="card">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
          <h2 style={{ margin: 0, fontSize: 15 }}>Live Route Simulator</h2>
          <div className="chip-row">
            {(["general", "code", "vision", "reasoning", "fast"] as TaskKind[]).map((kind) => (
              <button
                key={kind}
                type="button"
                className="chip"
                style={{
                  borderColor: simTask === kind ? "var(--accent)" : undefined,
                  color: simTask === kind ? "var(--accent)" : undefined,
                }}
                onClick={() => setSimTask(kind)}
              >
                {kind}
              </button>
            ))}
          </div>
        </div>
        <div style={{ fontSize: 13.5, marginBottom: 10 }}>{sim.reason}</div>
        <div className="chip-row">
          {sim.candidates.map((c, idx) => (
            <span key={c.id} className={`pill ${idx === 0 ? "ok" : ""}`}>
              #{idx + 1} {c.name} → {sim.selectedModelByProvider[c.id]}
            </span>
          ))}
        </div>
      </div>

      <div className="grid-3">
        {providers.map((p) => {
          const tel = telemetry[p.id];
          const hasKey = !p.requiresKey || Boolean(apiKeys[p.id]?.trim());
          return (
            <div key={p.id} className="card" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div className="status-row">
                <strong style={{ fontSize: 14 }}>{p.name}</strong>
                <span className={`pill ${p.enabled && hasKey ? "ok" : "warn"}`}>
                  {p.isLocal ? "LOCAL" : hasKey ? "KEY SET" : "NO KEY"}
                </span>
              </div>
              <div style={{ fontSize: 12, color: "var(--fg-muted)", fontFamily: "var(--mono)" }}>
                {p.model}
                {p.codingModel && p.codingModel !== p.model ? ` · code: ${p.codingModel}` : ""}
              </div>
              <div style={{ fontSize: 12, color: "var(--fg-muted)" }}>
                {tel
                  ? `Req: ${tel.requests} · OK: ${tel.successes} · Avg: ${tel.avgLatencyMs}ms`
                  : "No calls yet in this session"}
              </div>
              {tel?.lastError && (
                <div style={{ fontSize: 11.5, color: "var(--err)" }}>{tel.lastError.slice(0, 90)}</div>
              )}
              <button type="button" className="btn sm" onClick={() => onToggleProvider(p.id)}>
                {p.enabled ? "Disable" : "Enable"}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
