import React, { useState } from "react";
import { Activity, CheckCircle2, Cpu, Laptop, Loader2, RefreshCw, ShieldCheck, XCircle } from "lucide-react";
import { callDesktopBridgeTool, pingDesktopBridge, type DesktopStatusData, type SystemHealthData } from "../core/desktopBridge";
import type { AgentRunStep, AppSettings, ExecutionReceipt, PendingApproval } from "../types/agentic";

export type BridgeConnectionState = "not_connected" | "connecting" | "connected" | "permission_required";

interface RecentDesktopAction {
  id: string;
  tool: string;
  args: string;
  permission: string;
  ok: boolean;
  summary: string;
  receiptHash?: string;
  at: number;
}

interface LiveExecutionRailProps {
  settings: AppSettings;
  ollamaOnline: boolean;
  ollamaModels: string[];
  bridgeOnline: boolean;
  bridgeToolsCount: number;
  running: boolean;
  liveSteps: AgentRunStep[];
  receipts: ExecutionReceipt[];
  memoryCount?: number;
  onRefreshStatus: () => void;
  onOpenSettings: () => void;
  onRunSafeDesktopAction?: (tool: "open_url" | "open_app" | "disk_storage_info" | "network_status" | "top_processes", args: Record<string, unknown>, risk: "low" | "medium") => Promise<{ ok: boolean; summary: string; receiptHash?: string }>;
  requestApproval?: (req: Omit<PendingApproval, "id" | "createdAt" | "resolve">) => Promise<boolean>;
}

const STATE_META: Record<BridgeConnectionState, { label: string; pill: "ok" | "warn" | "accent" | "" }> = {
  not_connected: { label: "Not Connected", pill: "" },
  connecting: { label: "Connecting", pill: "accent" },
  connected: { label: "Connected", pill: "ok" },
  permission_required: { label: "Permission Required", pill: "warn" },
};

export const LiveExecutionRail: React.FC<LiveExecutionRailProps> = ({
  settings,
  ollamaOnline,
  ollamaModels,
  bridgeOnline,
  bridgeToolsCount,
  running,
  liveSteps,
  receipts,
  memoryCount = 0,
  onRefreshStatus,
  onOpenSettings,
  onRunSafeDesktopAction,
}) => {
  const [sysHealth, setSysHealth] = useState<SystemHealthData | null>(null);
  const [desktopInfo, setDesktopInfo] = useState<DesktopStatusData | null>(null);
  const [probeErr, setProbeErr] = useState("");
  const [connState, setConnState] = useState<BridgeConnectionState>("not_connected");
  const [recentActions, setRecentActions] = useState<RecentDesktopAction[]>([]);

  // Explicit user-triggered connection ONLY (never auto-probes 127.0.0.1 in Cloud Mode).
  const connectDesktopMode = async () => {
    setConnState("connecting");
    setProbeErr("");
    const ping = await pingDesktopBridge(settings.mcpBridgeUrl);
    if (!ping.online) {
      setConnState("not_connected");
      setProbeErr("Bridge not running on 127.0.0.1:47826. Launch AYUNEX Desktop Bridge first.");
      return;
    }
    if (!settings.mcpBridgeToken.trim()) {
      setConnState("permission_required");
      setProbeErr("Bridge detected. Paste your Bearer token in Settings to authorize.");
      return;
    }
    const [h, d] = await Promise.all([
      callDesktopBridgeTool<SystemHealthData>(settings.mcpBridgeUrl, settings.mcpBridgeToken, "system_health"),
      callDesktopBridgeTool<DesktopStatusData>(settings.mcpBridgeUrl, settings.mcpBridgeToken, "desktop_status"),
    ]);
    if (h.ok && h.data) {
      setSysHealth(h.data);
      if (d.ok && d.data) setDesktopInfo(d.data);
      setConnState("connected");
      onRefreshStatus();
    } else {
      setConnState("permission_required");
      setProbeErr(h.error || "Invalid token or permission denied.");
    }
  };

  const effectiveState: BridgeConnectionState =
    connState === "connecting" ? "connecting" : connState === "connected" || (bridgeOnline && sysHealth) ? "connected" : connState;
  const meta = STATE_META[effectiveState];

  const triggerQuick = async (
    tool: "open_url" | "open_app" | "disk_storage_info" | "network_status" | "top_processes",
    args: Record<string, unknown>,
    risk: "low" | "medium",
  ) => {
    if (!onRunSafeDesktopAction) return;
    const res = await onRunSafeDesktopAction(tool, args, risk);
    setRecentActions((prev) => [
      {
        id: `da-${Date.now()}`,
        tool,
        args: JSON.stringify(args),
        permission: risk === "medium" ? "Approval required" : "Read-only",
        ok: res.ok,
        summary: res.summary,
        receiptHash: res.receiptHash,
        at: Date.now(),
      },
      ...prev,
    ].slice(0, 4));
  };

  return (
    <aside className="exec-rail" aria-label="Live Agent Brain">
      <div className="status-row" style={{ paddingBottom: 10, borderBottom: "1px solid var(--border)" }}>
        <strong style={{ fontSize: 13, display: "flex", alignItems: "center", gap: 6 }}>
          <Activity size={14} color="var(--accent)" /> Live Agent Brain
        </strong>
        <button
          type="button"
          className="btn sm"
          onClick={connectDesktopMode}
          disabled={connState === "connecting"}
          title="Connect Desktop Power Mode (127.0.0.1:47826)"
        >
          <RefreshCw size={11} className={connState === "connecting" ? "pulse-active" : undefined} />
        </button>
      </div>
      <div className="chip-row" style={{ gap: 4 }}>
        <span className="pill accent" style={{ fontSize: 10 }}>Steps: {liveSteps.length}</span>
        <span className="pill ok" style={{ fontSize: 10 }}>Verified: {receipts.filter((r) => r.ok).length}</span>
        <span className="pill" style={{ fontSize: 10 }}>Memory: {memoryCount}</span>
      </div>

      {/* Connect Desktop Power Mode Card (Zero auto-probing) */}
      <div className="status-card" style={{ gap: 7 }}>
        <div className="status-row" style={{ flexWrap: "wrap", gap: 4 }}>
          <span style={{ fontSize: 11.5, fontWeight: 600, display: "flex", alignItems: "center", gap: 5 }}>
            <Laptop size={12} color="var(--accent-3)" /> Desktop Power Mode
          </span>
          <span className={`pill ${meta.pill}`} style={{ fontSize: 9.5, padding: "1px 6px" }}>
            {meta.label}
          </span>
        </div>
        <div className="status-row">
          <span style={{ color: "var(--fg-muted)" }}>Desktop Bridge</span>
          <span className={`pill ${bridgeOnline || effectiveState === "connected" ? "ok" : "warn"}`} style={{ fontSize: 10.5, padding: "2px 7px" }}>
            {bridgeOnline || effectiveState === "connected" ? `47826 · ${bridgeToolsCount || 15} tools` : settings.runtimeMode === "desktop" ? "Offline" : "Optional"}
          </span>
        </div>
        <div className="status-row">
          <span style={{ color: "var(--fg-muted)" }}>Local Ollama</span>
          <span className={`pill ${ollamaOnline ? "ok" : "warn"}`} style={{ fontSize: 10.5, padding: "2px 7px" }}>
            {ollamaOnline ? `${ollamaModels.length} models` : settings.runtimeMode === "desktop" ? "Offline" : "Optional"}
          </span>
        </div>
        {effectiveState !== "connected" ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <div className="chip-row" style={{ gap: 4 }} aria-label="Power Mode capabilities">
              {["Apps", "Sites", "Disk", "Net", "Procs", "Ollama", "Whisper", "OCR"].map((cap) => (
                <span key={cap} className="pill" style={{ fontSize: 9.5, padding: "1px 6px" }}>{cap}</span>
              ))}
            </div>
            <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
              <button type="button" className="btn sm primary" disabled={connState === "connecting"} onClick={connectDesktopMode}>
                {connState === "connecting" ? "Connecting…" : "Connect Desktop Power Mode"}
              </button>
              <button type="button" className="btn sm" onClick={onOpenSettings}>
                Token
              </button>
            </div>
          </div>
        ) : (
          <>
            <div style={{ fontSize: 10, color: "var(--fg-subtle)", lineHeight: 1.4 }}>
              Planner → Cloud Research → <strong>Desktop Bridge</strong> → Verification → Receipt
            </div>
            {onRunSafeDesktopAction && (
              <div className="chip-row" style={{ gap: 4 }}>
                <button type="button" className="chip" style={{ fontSize: 10, padding: "2px 7px" }} onClick={() => void triggerQuick("open_url", { url: "https://www.youtube.com" }, "medium")}>YouTube</button>
                <button type="button" className="chip" style={{ fontSize: 10, padding: "2px 7px" }} onClick={() => void triggerQuick("open_app", { app: "vscode" }, "medium")}>VS Code</button>
                <button type="button" className="chip" style={{ fontSize: 10, padding: "2px 7px" }} onClick={() => void triggerQuick("disk_storage_info", {}, "low")}>Disk</button>
                <button type="button" className="chip" style={{ fontSize: 10, padding: "2px 7px" }} onClick={() => void triggerQuick("network_status", {}, "low")}>Net</button>
                <button type="button" className="chip" style={{ fontSize: 10, padding: "2px 7px" }} onClick={() => void triggerQuick("top_processes", { limit: 6 }, "low")}>Procs</button>
              </div>
            )}
          </>
        )}
        {probeErr && <div style={{ fontSize: 10.5, color: "var(--warn)" }}>{probeErr.slice(0, 120)}</div>}
      </div>

      {/* Live Desktop Hardware & Engine Snapshot */}
      {(sysHealth || desktopInfo) && (
        <div className="status-card" style={{ gap: 5 }}>
          <div style={{ fontSize: 11.5, fontWeight: 600, display: "flex", alignItems: "center", gap: 5 }}>
            <Cpu size={12} color="var(--accent-3)" /> Host PC (Live)
          </div>
          {sysHealth && (
            <div style={{ fontSize: 11, color: "var(--fg-muted)" }}>
              RAM: <strong style={{ color: "var(--fg)" }}>{sysHealth.freeRamGb}/{sysHealth.totalRamGb} GB</strong> free · {sysHealth.cpus}T
            </div>
          )}
          {desktopInfo && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 2 }}>
              <span className={`pill ${desktopInfo.whisperTinyReady ? "ok" : "warn"}`} style={{ fontSize: 10, padding: "1px 6px" }}>Whisper</span>
              <span className={`pill ${desktopInfo.tesseractOcrReady ? "ok" : "warn"}`} style={{ fontSize: 10, padding: "1px 6px" }}>OCR</span>
              <span className={`pill ${desktopInfo.playwrightBrowser !== "missing" ? "ok" : "warn"}`} style={{ fontSize: 10, padding: "1px 6px" }}>{desktopInfo.playwrightBrowser}</span>
              <span className={`pill ${desktopInfo.pythonVersion !== "missing" ? "ok" : "warn"}`} style={{ fontSize: 10, padding: "1px 6px" }}>Py {desktopInfo.pythonVersion}</span>
            </div>
          )}
        </div>
      )}

      {recentActions.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
          <div style={{ fontSize: 11.5, color: "var(--fg-muted)", fontWeight: 600 }}>Recent Desktop Actions</div>
          {recentActions.map((a) => (
            <div key={a.id} className="status-card" style={{ padding: "6px 8px", gap: 2 }}>
              <div className="status-row">
                <strong style={{ fontSize: 10.5 }}>{a.tool}</strong>
                <span className={`pill ${a.ok ? "ok" : "err"}`} style={{ fontSize: 9.5, padding: "0 5px" }}>{a.ok ? "OK" : "ERR"}</span>
              </div>
              <div style={{ fontSize: 10, color: "var(--fg-muted)" }}>{a.summary.slice(0, 72)}</div>
              {a.receiptHash && (
                <div style={{ fontFamily: "var(--mono)", fontSize: 9, color: "var(--fg-subtle)" }}>
                  {a.permission} · #{a.receiptHash.slice(0, 10)}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Active Execution Steps */}
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={{ fontSize: 11.5, color: "var(--fg-muted)", fontWeight: 600 }}>
          {running ? "Running Pipeline…" : "Last Pipeline Trace"}
        </div>
        {liveSteps.length === 0 ? (
          <div style={{ fontSize: 11.5, color: "var(--fg-subtle)" }}>
            Run a prompt to watch Cloud & Desktop agent stages execute here.
          </div>
        ) : (
          liveSteps.map((s) => (
            <div key={s.id} className="status-card" style={{ padding: "7px 9px", gap: 3 }}>
              <div className="status-row">
                <span style={{ fontSize: 12, fontWeight: 600, display: "flex", alignItems: "center", gap: 5 }}>
                  {s.status === "done" ? (
                    <CheckCircle2 size={12} color="var(--ok)" />
                  ) : s.status === "failed" ? (
                    <XCircle size={12} color="var(--err)" />
                  ) : (
                    <Loader2 size={12} className="pulse-active" color="var(--accent)" />
                  )}
                  S{s.stage} · {s.agentName}
                </span>
                <span style={{ fontSize: 10.5, color: "var(--fg-subtle)" }}>{s.status}</span>
              </div>
              {s.outputSummary && (
                <div style={{ fontSize: 10.5, color: "var(--fg-muted)" }}>{s.outputSummary.slice(0, 88)}</div>
              )}
            </div>
          ))
        )}
      </div>

      {/* Latest SHA-256 Receipts */}
      <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: "auto" }}>
        <div style={{ fontSize: 11.5, color: "var(--fg-muted)", fontWeight: 600, display: "flex", alignItems: "center", gap: 5 }}>
          <ShieldCheck size={12} color="var(--ok)" /> Recent Receipts ({receipts.length})
        </div>
        {receipts.slice(0, 5).map((r) => (
          <div key={r.id} className="status-card" style={{ padding: "6px 9px", gap: 2 }}>
            <div className="status-row">
              <strong style={{ fontSize: 11 }}>{r.tool}</strong>
              <span style={{ fontSize: 10, color: r.ok ? "var(--ok)" : "var(--err)" }}>{r.ok ? "OK" : "ERR"}</span>
            </div>
            <div style={{ fontFamily: "var(--mono)", fontSize: 9.5, color: "var(--fg-subtle)" }}>
              #{r.chainHash.slice(0, 10)} · {r.elapsedMs}ms
            </div>
          </div>
        ))}
      </div>
    </aside>
  );
};
