import React, { useEffect, useRef, useState } from "react";
import { Bell, CalendarClock, CheckCircle2, Cloud, Download, Globe, Laptop, Pause, Play, Plus, ShieldCheck, Square, Trash2, XCircle } from "lucide-react";
import {
  decomposeGoalIntoDag,
  exportMissionTimelineJson,
  requestBrowserNotificationPermission,
  runAutonomousMission,
  type AppNotification,
  type AutonomousMission,
} from "../core/autonomousEngine";
import { callDesktopBridgeTool, type PlaywrightBrowseData } from "../core/desktopBridge";
import {
  BUILTIN_CLOUD_WORKFLOW_TEMPLATES,
  formatDateKey,
  shouldWorkflowRunNow,
  type ScheduledWorkflow,
  type ScheduledWorkflowRun,
} from "../core/nativeCore";
import { executeTool, type ToolRuntimeContext } from "../core/tools";
import type { AppSettings, MemoryRecord, PendingApproval, SessionNote } from "../types/agentic";

interface BrowserRun {
  id: string;
  url: string;
  ok: boolean;
  mode: "cloud-api" | "playwright-mcp";
  status: number;
  title: string;
  excerpt: string;
  browser?: string;
  elapsedMs: number;
  error?: string;
  at: number;
}

interface BrowserAgentViewProps {
  settings: AppSettings;
  bridgeOnline: boolean;
  memories?: MemoryRecord[];
  notes?: SessionNote[];
  notifications?: AppNotification[];
  onSaveNote?: (text: string) => Promise<SessionNote>;
  onAddMemoryFact?: (text: string) => Promise<void> | void;
  onNotify?: (n: Omit<AppNotification, "id" | "read" | "createdAt">) => void;
  onMarkNotificationsRead?: () => void;
  onClearNotifications?: () => void;
  requestApproval?: (req: Omit<PendingApproval, "id" | "createdAt" | "resolve">) => Promise<boolean>;
}

const WF_STORAGE_KEY = "ayunex5.cloudWorkflows";
const MSN_STORAGE_KEY = "ayunex5.autonomousMissions";

function loadSavedMissions(): AutonomousMission[] {
  try {
    const raw = localStorage.getItem(MSN_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch { /* ignore */ }
  return [];
}

function loadSavedWorkflows(): ScheduledWorkflow[] {
  try {
    const raw = localStorage.getItem(WF_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch { /* ignore */ }
  return BUILTIN_CLOUD_WORKFLOW_TEMPLATES.map((t) => ({ ...t, lastRunAt: 0, runCount: 0 }));
}

export const BrowserAgentView: React.FC<BrowserAgentViewProps> = ({
  settings,
  bridgeOnline,
  memories = [],
  notes = [],
  notifications = [],
  onSaveNote,
  onAddMemoryFact,
  onNotify,
  onMarkNotificationsRead,
  onClearNotifications,
  requestApproval,
}) => {
  const [url, setUrl] = useState("https://example.com");
  const [wfQuery, setWfQuery] = useState("Model Context Protocol");
  const [wfRunning, setWfRunning] = useState(false);
  const [wfOutput, setWfOutput] = useState<{
    ok: boolean;
    totalElapsedMs: number;
    steps: Array<{ agent: string; action: string; ok: boolean; elapsedMs: number; summary: string }>;
    browseResult?: { title: string; url: string; excerpt: string } | null;
  } | null>(null);
  const [engine, setEngine] = useState<"cloud" | "desktop">("cloud");
  const [running, setRunning] = useState(false);
  const [history, setHistory] = useState<BrowserRun[]>([]);
  const [scheduled, setScheduled] = useState<ScheduledWorkflow[]>(loadSavedWorkflows);
  const [schedRuns, setSchedRuns] = useState<ScheduledWorkflowRun[]>([]);
  const [schedBusyId, setSchedBusyId] = useState<string>("");
  const [newWfName, setNewWfName] = useState("");
  const [newWfTopic, setNewWfTopic] = useState("AI agents");
  const [newWfInterval, setNewWfInterval] = useState(60);

  // Autonomous Multi-Agent Mission Engine + Cloud Background Jobs + 24/7 Cron
  const [missionGoal, setMissionGoal] = useState("Research Open Agentic Web, pull latest news, check weather in Delhi, and verify https://ayunex-open-agentic.vercel.app/api/health");
  const [missions, setMissions] = useState<AutonomousMission[]>(loadSavedMissions);
  const [activeMission, setActiveMission] = useState<AutonomousMission | null>(() => loadSavedMissions()[0] || null);
  const [missionBusy, setMissionBusy] = useState(false);
  const [cloudJobBusy, setCloudJobBusy] = useState(false);
  const [cloudJobs, setCloudJobs] = useState<Array<{ id: string; source: string; goal: string; status: string; verifiedCount: number; totalWorkers: number; receiptHash: string; elapsedMs: number }>>([]);
  const [cronStatus, setCronStatus] = useState("");
  const [notifPerm, setNotifPerm] = useState<string>(() => (typeof Notification !== "undefined" ? Notification.permission : "unsupported"));
  const pauseRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (settings.runtimeMode === "private") return;
    try {
      localStorage.setItem(MSN_STORAGE_KEY, JSON.stringify(missions.slice(0, 10)));
    } catch { /* ignore */ }
  }, [missions, settings.runtimeMode]);

  const startOrResumeMission = async (existing?: AutonomousMission) => {
    if (missionBusy) return;
    const msn = existing || decomposeGoalIntoDag(missionGoal, {
      defaultCity: settings.profile?.defaultCity,
      newsTopic: settings.profile?.newsTopic,
    });
    if (!msn.goal.trim()) return;
    pauseRef.current = false;
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setMissionBusy(true);
    setActiveMission(msn);

    const finalMsn = await runAutonomousMission(msn, {
      memories,
      notes,
      runtimeMode: settings.runtimeMode,
      allowMemory: settings.permissions.memory !== false,
      requireApprovalForNetwork: settings.requireApprovalForNetwork,
      mcpBridgeUrl: settings.mcpBridgeUrl,
      mcpBridgeToken: settings.mcpBridgeToken,
      signal: ctrl.signal,
      shouldPause: () => pauseRef.current,
      onUpdate: (snap) => {
        setActiveMission(snap);
        setMissions((prev) => [snap, ...prev.filter((x) => x.id !== snap.id)].slice(0, 10));
      },
      onMemoryFact: onAddMemoryFact,
      onNotify,
      onSaveNote,
      onApprove: requestApproval
        ? (task) =>
            requestApproval({
              title: "Approve External Mission Step",
              action: task.toolHint,
              effect: "network",
              agentId: `ayunex_${task.assignedRole}`,
              details: `${task.title} (${JSON.stringify(task.args).slice(0, 140)})`,
              riskLevel: "medium",
            })
        : undefined,
    });
    setActiveMission(finalMsn);
    setMissionBusy(false);
  };

  const enqueueCloudJob = async () => {
    if (cloudJobBusy || !missionGoal.trim()) return;
    setCloudJobBusy(true);
    try {
      const r = await fetch("/api/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          goal: missionGoal.trim(),
          topic: settings.profile?.newsTopic || "AI agents",
          url: "https://ayunex-open-agentic.vercel.app/api/health",
        }),
      });
      const d = await r.json();
      if (d.job) {
        setCloudJobs((prev) => [d.job, ...prev].slice(0, 8));
        onNotify?.({
          title: `Cloud Job ${d.job.status}: ${d.job.goal.slice(0, 42)}`,
          body: `${d.job.verifiedCount}/${d.job.totalWorkers} verified · hash ${String(d.job.receiptHash || "").slice(0, 10)}`,
          severity: d.ok ? "info" : "warn",
          source: "cloud-job",
        });
      }
    } catch {
      onNotify?.({ title: "Cloud Job Error", body: "Could not reach /api/jobs endpoint.", severity: "warn", source: "cloud-job" });
    } finally {
      setCloudJobBusy(false);
    }
  };

  const triggerCronPreview = async () => {
    setCronStatus("Running 24/7 cron job handler…");
    try {
      const r = await fetch("/api/cron", { method: "POST" });
      const d = await r.json();
      if (d.job) {
        setCloudJobs((prev) => [d.job, ...prev].slice(0, 8));
        setCronStatus(`Cron verified (${d.schedule}) · ${d.job.verifiedCount}/${d.job.totalWorkers} subtasks verified in ${d.job.elapsedMs}ms`);
        onNotify?.({
          title: "24/7 Cloud Cron Executed",
          body: `${d.schedule} · ${d.job.verifiedCount}/${d.job.totalWorkers} verified`,
          severity: d.ok ? "info" : "warn",
          source: "cron",
        });
      } else {
        setCronStatus(d.error || "Cron returned an unexpected response.");
      }
    } catch {
      setCronStatus("Could not reach /api/cron.");
    }
  };

  useEffect(() => {
    if (settings.runtimeMode === "private") return;
    try {
      localStorage.setItem(WF_STORAGE_KEY, JSON.stringify(scheduled));
    } catch { /* ignore */ }
  }, [scheduled, settings.runtimeMode]);

  const executeScheduledWorkflow = async (wf: ScheduledWorkflow) => {
    setSchedBusyId(wf.id);
    const t0 = performance.now();
    const ctx: ToolRuntimeContext = {
      notes,
      memories,
      onSaveNote: onSaveNote || (async (text) => ({ id: `n-${Date.now()}`, text, createdAt: Date.now() })),
      mcpBridgeUrl: settings.mcpBridgeUrl,
      mcpBridgeToken: settings.mcpBridgeToken,
    };
    const summaries: Array<{ tool: string; ok: boolean; summary: string }> = [];
    let allOk = true;
    for (const step of wf.steps) {
      const args: Record<string, unknown> = { ...step.args };
      if (step.tool === "weather_lookup" && !args.city) args.city = settings.profile?.defaultCity || "Delhi";
      if (step.tool === "news_headlines" && !args.topic && settings.profile?.newsTopic) args.topic = settings.profile.newsTopic;
      const res = await executeTool(step.tool, args, ctx);
      if (!res.ok) allOk = false;
      summaries.push({ tool: step.tool, ok: res.ok, summary: res.summary });
    }
    const now = Date.now();
    setScheduled((prev) =>
      prev.map((item) =>
        item.id === wf.id
          ? { ...item, lastRunAt: now, lastDateKey: formatDateKey(now), runCount: item.runCount + 1 }
          : item,
      ),
    );
    setSchedRuns((prev) => [
      {
        id: `srun-${now}`,
        workflowId: wf.id,
        workflowName: wf.name,
        at: now,
        ok: allOk,
        elapsedMs: Math.round(performance.now() - t0),
        summaries,
      },
      ...prev,
    ].slice(0, 12));
    setSchedBusyId("");
  };

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (schedBusyId) return;
      const due = scheduled.find((wf) => shouldWorkflowRunNow(wf));
      if (due && due.lastRunAt > 0) void executeScheduledWorkflow(due);
    }, 30_000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scheduled, schedBusyId]);

  const addCustomWorkflow = () => {
    const name = newWfName.trim();
    if (!name) return;
    const wf: ScheduledWorkflow = {
      id: `wf-${Date.now()}`,
      name,
      description: `Custom scheduled news + time check for "${newWfTopic.trim() || "Top Headlines"}"`,
      enabled: true,
      trigger: { type: "interval", everyMinutes: Math.max(5, Math.min(1440, newWfInterval || 60)) },
      steps: [
        { tool: "get_time_date", args: {} },
        { tool: "news_headlines", args: { topic: newWfTopic.trim() } },
      ],
      lastRunAt: 0,
      runCount: 0,
    };
    setScheduled((prev) => [wf, ...prev]);
    setNewWfName("");
  };

  const runCloudWorkflow = async () => {
    if (!wfQuery.trim() || wfRunning) return;
    setWfRunning(true);
    try {
      const r = await fetch("/api/workflow", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: `Research: ${wfQuery.slice(0, 40)}`, query: wfQuery.trim() }),
      });
      const data = await r.json();
      setWfOutput(data);
    } catch {
      setWfOutput({
        ok: false,
        totalElapsedMs: 0,
        steps: [{ agent: "Coordinator", action: "workflow", ok: false, elapsedMs: 0, summary: "Workflow API unreachable." }],
      });
    } finally {
      setWfRunning(false);
    }
  };

  const runBrowse = async () => {
    const target = url.trim();
    if (!target || running) return;
    setRunning(true);

    if (engine === "cloud") {
      const t0 = performance.now();
      try {
        const res = await fetch("/api/browse", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: target }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          url?: string;
          status?: number;
          title?: string;
          textExcerpt?: string;
          engine?: string;
          elapsedMs?: number;
          error?: string;
        };
        setHistory((prev) => [
          {
            id: `br-${Date.now()}`,
            url: data.url || target,
            ok: Boolean(res.ok && data.ok),
            mode: "cloud-api",
            status: data.status || res.status,
            title: data.title || target,
            excerpt: data.textExcerpt || "",
            browser: data.engine || "ayunex-cloud-fetch",
            elapsedMs: data.elapsedMs ?? Math.round(performance.now() - t0),
            error: data.error,
            at: Date.now(),
          },
          ...prev,
        ]);
      } catch (e) {
        setHistory((prev) => [
          {
            id: `br-${Date.now()}`,
            url: target,
            ok: false,
            mode: "cloud-api",
            status: 0,
            title: "",
            excerpt: "",
            elapsedMs: Math.round(performance.now() - t0),
            error: e instanceof Error ? e.message : "Cloud browse failed.",
            at: Date.now(),
          },
          ...prev,
        ]);
      } finally {
        setRunning(false);
      }
      return;
    }

    const res = await callDesktopBridgeTool<PlaywrightBrowseData>(
      settings.mcpBridgeUrl,
      settings.mcpBridgeToken,
      "playwright_browse",
      { url: target },
    );
    setRunning(false);
    setHistory((prev) => [
      {
        id: `br-${Date.now()}`,
        url: res.data?.url || target,
        ok: Boolean(res.ok && res.data),
        mode: "playwright-mcp",
        status: res.data?.status || 0,
        title: res.data?.title || target,
        excerpt: res.data?.textExcerpt || "",
        browser: res.data?.browser,
        elapsedMs: res.data?.elapsedMs ?? res.latencyMs,
        error: res.error,
        at: Date.now(),
      },
      ...prev,
    ]);
  };

  return (
    <div className="view-scroll">
      <div className="view-header">
        <div>
          <h1 className="view-title">Browser Agent (Cloud + Playwright)</h1>
          <p className="view-desc">
            Inspect any public HTTPS page immediately via <strong>Cloud Browser API</strong> (zero install), or switch to your optional local <strong>Playwright MCP Bridge</strong>.
          </p>
        </div>
        <span className={`pill ${engine === "cloud" ? "ok" : bridgeOnline ? "ok" : "warn"}`}>
          {engine === "cloud" ? "Cloud API Ready" : bridgeOnline ? "Playwright Live" : "Bridge Offline"}
        </span>
      </div>

      <div className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div className="status-row" style={{ flexWrap: "wrap" }}>
          <h2 style={{ margin: 0, fontSize: 15, display: "flex", alignItems: "center", gap: 7 }}>
            <ShieldCheck size={15} color="var(--accent-3)" /> Autonomous Agent Mission Engine (Planner → DAG → Verifier)
          </h2>
          <span className={`pill ${activeMission?.status === "completed" ? "ok" : missionBusy ? "accent" : "warn"}`}>
            {missionBusy ? "RUNNING WAVES" : activeMission ? activeMission.status.toUpperCase() : "READY"}
          </span>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <input
            className="input"
            style={{ flex: 1, minWidth: 220 }}
            value={missionGoal}
            onChange={(e) => setMissionGoal(e.target.value)}
            placeholder="Describe a multi-step autonomous goal…"
            aria-label="Autonomous mission goal"
          />
          <button type="button" className="btn primary" disabled={missionBusy || !missionGoal.trim()} onClick={() => void startOrResumeMission()}>
            <Play size={14} /> Run Mission
          </button>
          {missionBusy && (
            <>
              <button type="button" className="btn" onClick={() => { pauseRef.current = true; }}>
                <Pause size={14} /> Pause
              </button>
              <button type="button" className="btn danger" onClick={() => abortRef.current?.abort()}>
                <Square size={13} /> Cancel
              </button>
            </>
          )}
          {!missionBusy && activeMission?.status === "paused" && (
            <button type="button" className="btn primary" onClick={() => void startOrResumeMission(activeMission)}>
              <Play size={14} /> Resume
            </button>
          )}
        </div>
        <div className="chip-row">
          <button type="button" className="chip" disabled={cloudJobBusy} onClick={() => void enqueueCloudJob()}>
            {cloudJobBusy ? "Running Cloud Job…" : "Run as Cloud Background Job (/api/jobs)"}
          </button>
          <button type="button" className="chip" onClick={() => void triggerCronPreview()}>
            Trigger 24/7 Cloud Cron (/api/cron · 0 3 * * * UTC)
          </button>
          {activeMission && (
            <button
              type="button"
              className="chip"
              onClick={() => {
                const json = exportMissionTimelineJson(activeMission);
                const blob = new Blob([json], { type: "application/json" });
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = `${activeMission.id}-timeline.json`;
                a.click();
                URL.revokeObjectURL(url);
              }}
            >
              <Download size={11} style={{ verticalAlign: "middle", marginRight: 4 }} /> Export Timeline JSON
            </button>
          )}
          {missions.length > 0 && (
            <select
              className="select"
              style={{ width: "auto", padding: "3px 8px", fontSize: 11 }}
              value={activeMission?.id || ""}
              onChange={(e) => setActiveMission(missions.find((m) => m.id === e.target.value) || null)}
              aria-label="Replay mission history"
            >
              {missions.map((m) => (
                <option key={m.id} value={m.id}>
                  Replay: {m.goal.slice(0, 32)} ({m.status})
                </option>
              ))}
            </select>
          )}
        </div>
        {cronStatus && <div className="pill ok" style={{ fontSize: 11.5 }}>{cronStatus}</div>}

        {activeMission && (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div className="status-card" style={{ gap: 6, borderColor: activeMission.status === "completed" ? "rgba(52,211,153,0.35)" : undefined }}>
              <div className="status-row" style={{ flexWrap: "wrap", gap: 8 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                  <strong style={{ fontSize: 12.5 }}>Mission Plan & Replay</strong>
                  {typeof activeMission.confidenceScore === "number" && (
                    <span className="pill ok" style={{ fontSize: 10.5 }}>
                      Confidence {activeMission.confidenceScore}%
                    </span>
                  )}
                  <span className="pill accent" style={{ fontSize: 10.5 }}>
                    {activeMission.citations.length} grounded source(s)
                  </span>
                </div>
                {!missionBusy && (
                  <button
                    type="button"
                    className="btn sm"
                    onClick={() => {
                      setMissionGoal(activeMission.goal);
                      void startOrResumeMission(
                        decomposeGoalIntoDag(activeMission.goal, {
                          defaultCity: settings.profile?.defaultCity,
                          newsTopic: settings.profile?.newsTopic,
                        }),
                      );
                    }}
                  >
                    <Play size={11} /> Replay Live
                  </button>
                )}
              </div>
              <div className="dag-grid" role="list" aria-label="Mission execution waves">
                {[
                  { label: "Wave 1 · Context", items: activeMission.tasks.filter((t) => t.dependsOn.length === 0) },
                  { label: "Wave 2 · Parallel Agents", items: activeMission.tasks.filter((t) => t.dependsOn.length > 0 && t.toolHint !== "verify" && t.toolHint !== "synthesize") },
                  { label: "Wave 3 · Verification", items: activeMission.tasks.filter((t) => t.toolHint === "verify") },
                  { label: "Wave 4 · Synthesis", items: activeMission.tasks.filter((t) => t.toolHint === "synthesize") },
                ]
                  .filter((w) => w.items.length > 0)
                  .map((wave) => (
                    <div key={wave.label} className="dag-col" role="listitem">
                      <div className="dag-col-title">{wave.label}</div>
                      {wave.items.map((node) => (
                        <div
                          key={node.id}
                          className={`dag-node ${node.verified ? "done" : node.status === "failed" ? "failed" : node.status === "running" ? "running" : ""}`}
                        >
                          <span style={{ fontWeight: 600, fontSize: 11 }}>{node.assignedRole}</span>
                          <span style={{ fontSize: 10, color: "var(--fg-muted)" }}>
                            {node.status}{node.verified ? " ✓" : ""}{node.elapsedMs > 0 ? ` · ${node.elapsedMs}ms` : ""}
                          </span>
                        </div>
                      ))}
                    </div>
                  ))}
              </div>
            </div>
            {activeMission.tasks.map((t) => (
              <div key={t.id} className="status-card" style={{ padding: "8px 10px", gap: 3 }}>
                <div className="status-row" style={{ flexWrap: "wrap" }}>
                  <span style={{ fontSize: 12.5 }}>
                    <span className="pill accent" style={{ fontSize: 10, marginRight: 6 }}>{t.assignedRole}</span>
                    <strong>{t.title}</strong>
                    {t.dependsOn.length > 0 && <span style={{ fontSize: 11, color: "var(--fg-subtle)", marginLeft: 6 }}>deps: {t.dependsOn.join(",")}</span>}
                  </span>
                  <span className={`pill ${t.verified ? "ok" : t.status === "failed" ? "err" : "warn"}`} style={{ fontSize: 10 }}>
                    {t.status}{t.verified ? " ✓" : ""}{typeof t.confidence === "number" ? ` · ${t.confidence}%` : ""} · {t.elapsedMs}ms
                  </span>
                </div>
                {t.output && <div style={{ fontSize: 11.5, color: "var(--fg-muted)" }}>{t.output.slice(0, 220)}</div>}
                {t.reasoning && <div style={{ fontSize: 10.5, color: "var(--fg-subtle)" }}>Why: {t.reasoning}</div>}
                {t.verificationNote && <div style={{ fontSize: 10.5, color: "var(--fg-subtle)" }}>Verifier: {t.verificationNote}</div>}
              </div>
            ))}
          </div>
        )}

        {cloudJobs.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
            <strong style={{ fontSize: 12.5 }}>Recent Cloud Background Jobs & Cron Runs</strong>
            {cloudJobs.slice(0, 4).map((j) => (
              <div key={j.id} className="status-card" style={{ padding: "7px 10px" }}>
                <div className="status-row" style={{ flexWrap: "wrap" }}>
                  <span style={{ fontSize: 12 }}><strong>{j.source}</strong> · {j.goal.slice(0, 48)}</span>
                  <span className={`pill ${j.status === "completed" ? "ok" : "warn"}`} style={{ fontSize: 10 }}>
                    {j.verifiedCount}/{j.totalWorkers} verified · #{String(j.receiptHash || "").slice(0, 8)} · {j.elapsedMs}ms
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div className="status-row" style={{ flexWrap: "wrap" }}>
          <h2 style={{ margin: 0, fontSize: 15, display: "flex", alignItems: "center", gap: 7 }}>
            <Bell size={15} color="var(--accent)" /> Notifications ({notifications.filter((n) => !n.read).length} unread)
          </h2>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn sm"
              onClick={async () => setNotifPerm(await requestBrowserNotificationPermission())}
            >
              Browser Alerts: {notifPerm}
            </button>
            {onMarkNotificationsRead && (
              <button type="button" className="btn sm" onClick={onMarkNotificationsRead}>Mark Read</button>
            )}
            {onClearNotifications && (
              <button type="button" className="btn sm danger" onClick={onClearNotifications}>Clear</button>
            )}
          </div>
        </div>
        {notifications.length === 0 ? (
          <div style={{ fontSize: 12.5, color: "var(--fg-muted)" }}>Run a mission, cloud background job, or cron trigger to receive live notifications here.</div>
        ) : (
          notifications.slice(0, 6).map((n) => (
            <div key={n.id} className="status-card" style={{ padding: "7px 10px", opacity: n.read ? 0.65 : 1 }}>
              <div className="status-row">
                <strong style={{ fontSize: 12 }}>{n.title}</strong>
                <span className={`pill ${n.severity === "critical" ? "err" : n.severity === "warn" ? "warn" : "ok"}`} style={{ fontSize: 10 }}>{n.source}</span>
              </div>
              <div style={{ fontSize: 11.5, color: "var(--fg-muted)" }}>{n.body}</div>
            </div>
          ))
        )}
      </div>

      <div className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div className="chip-row">
          <button
            type="button"
            className="chip"
            style={{ borderColor: engine === "cloud" ? "var(--accent)" : undefined, color: engine === "cloud" ? "var(--accent)" : undefined }}
            onClick={() => setEngine("cloud")}
          >
            <Cloud size={12} style={{ verticalAlign: "middle", marginRight: 5 }} /> Cloud Mode (Zero Install)
          </button>
          <button
            type="button"
            className="chip"
            style={{ borderColor: engine === "desktop" ? "var(--accent)" : undefined, color: engine === "desktop" ? "var(--accent)" : undefined }}
            onClick={() => setEngine("desktop")}
          >
            <Laptop size={12} style={{ verticalAlign: "middle", marginRight: 5 }} /> Desktop Playwright (47826)
          </button>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <input
            className="input"
            style={{ flex: 1, minWidth: 220 }}
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://example.com"
            aria-label="Target URL for Browser Agent"
          />
          <button type="button" className="btn primary" disabled={running || !url.trim()} onClick={runBrowse}>
            <Play size={14} /> {running ? "Browsing…" : engine === "cloud" ? "Run Cloud Browse" : "Run Playwright"}
          </button>
        </div>
        <div className="chip-row">
          {["https://example.com", "https://ayunex-open-agentic.vercel.app", "https://169.254.169.254/latest/meta-data"].map((sample) => (
            <button key={sample} type="button" className="chip" onClick={() => setUrl(sample)}>
              {sample.includes("169.254") ? "Test SSRF Block (169.254)" : sample}
            </button>
          ))}
        </div>
      </div>

      <div className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <h2 style={{ margin: 0, fontSize: 15 }}>Cloud Multi-Agent Research Workflow (Search → Browse → Verify)</h2>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <input
            className="input"
            style={{ flex: 1, minWidth: 220 }}
            value={wfQuery}
            onChange={(e) => setWfQuery(e.target.value)}
            placeholder="Enter research topic for automated cloud workflow…"
            aria-label="Cloud workflow research topic"
          />
          <button type="button" className="btn primary" disabled={wfRunning || !wfQuery.trim()} onClick={runCloudWorkflow}>
            <Play size={14} /> {wfRunning ? "Running Chain…" : "Run Cloud Workflow"}
          </button>
        </div>
        {wfOutput && (
          <div className="status-card" style={{ gap: 6 }}>
            <div className="status-row">
              <strong>{wfOutput.ok ? "Workflow Completed" : "Workflow Failed"}</strong>
              <span className="pill ok">{wfOutput.totalElapsedMs}ms total</span>
            </div>
            {wfOutput.steps.map((s, i) => (
              <div key={i} style={{ fontSize: 12, display: "flex", justifyContent: "space-between", gap: 8 }}>
                <span>
                  <span className={`pill ${s.ok ? "ok" : "err"}`} style={{ fontSize: 10, marginRight: 6 }}>{s.agent}</span>
                  {s.summary}
                </span>
                <span style={{ color: "var(--fg-subtle)" }}>{s.elapsedMs}ms</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div className="status-row" style={{ flexWrap: "wrap" }}>
          <h2 style={{ margin: 0, fontSize: 15, display: "flex", alignItems: "center", gap: 7 }}>
            <CalendarClock size={15} color="var(--accent)" /> Cloud Workflow Scheduler
          </h2>
          <span className="pill ok">{scheduled.filter((w) => w.enabled).length} Active</span>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <input
            className="input"
            style={{ flex: 1, minWidth: 160 }}
            value={newWfName}
            onChange={(e) => setNewWfName(e.target.value)}
            placeholder="New workflow name (e.g. Tech Watch)"
            aria-label="New workflow name"
          />
          <input
            className="input"
            style={{ width: 150 }}
            value={newWfTopic}
            onChange={(e) => setNewWfTopic(e.target.value)}
            placeholder="News topic"
            aria-label="Workflow news topic"
          />
          <input
            className="input"
            type="number"
            min={5}
            max={1440}
            style={{ width: 88 }}
            value={newWfInterval}
            onChange={(e) => setNewWfInterval(Number(e.target.value))}
            aria-label="Interval minutes"
          />
          <button type="button" className="btn" disabled={!newWfName.trim()} onClick={addCustomWorkflow}>
            <Plus size={14} /> Add
          </button>
        </div>
        <div className="grid-2">
          {scheduled.map((wf) => (
            <div key={wf.id} className="status-card" style={{ gap: 6 }}>
              <div className="status-row" style={{ flexWrap: "wrap" }}>
                <strong>{wf.name}</strong>
                <span className="pill accent" style={{ fontSize: 10 }}>
                  {wf.trigger.type === "daily" ? `daily ${wf.trigger.timeHHMM}` : `every ${wf.trigger.everyMinutes}m`}
                </span>
              </div>
              <div style={{ fontSize: 12, color: "var(--fg-muted)" }}>{wf.description}</div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                <button
                  type="button"
                  className="btn sm primary"
                  disabled={schedBusyId === wf.id}
                  onClick={() => void executeScheduledWorkflow(wf)}
                >
                  <Play size={11} /> {schedBusyId === wf.id ? "Running…" : "Run Now"}
                </button>
                <button
                  type="button"
                  className="btn sm"
                  onClick={() => setScheduled((prev) => prev.map((x) => (x.id === wf.id ? { ...x, enabled: !x.enabled } : x)))}
                >
                  {wf.enabled ? "Enabled" : "Paused"}
                </button>
                <button
                  type="button"
                  className="btn sm danger"
                  aria-label={`Delete ${wf.name}`}
                  onClick={() => setScheduled((prev) => prev.filter((x) => x.id !== wf.id))}
                >
                  <Trash2 size={11} />
                </button>
                <span style={{ fontSize: 11, color: "var(--fg-subtle)", marginLeft: "auto" }}>
                  runs: {wf.runCount}
                </span>
              </div>
            </div>
          ))}
        </div>
        {schedRuns.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <strong style={{ fontSize: 12.5 }}>Recent Scheduled Runs</strong>
            {schedRuns.slice(0, 4).map((sr) => (
              <div key={sr.id} className="status-card" style={{ padding: "8px 10px", gap: 4 }}>
                <div className="status-row">
                  <span style={{ fontSize: 12 }}><strong>{sr.workflowName}</strong> · {sr.elapsedMs}ms</span>
                  <span className={`pill ${sr.ok ? "ok" : "warn"}`} style={{ fontSize: 10 }}>{sr.ok ? "OK" : "PARTIAL"}</span>
                </div>
                {sr.summaries.map((s, idx) => (
                  <div key={idx} style={{ fontSize: 11.5, color: "var(--fg-muted)" }}>
                    <code>{s.tool}</code>: {s.summary}
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card">
        <h2 style={{ margin: "0 0 12px", fontSize: 15 }}>Automation Timeline ({history.length})</h2>
        {history.length === 0 ? (
          <div style={{ fontSize: 13, color: "var(--fg-muted)" }}>
            <Globe size={16} style={{ verticalAlign: "middle", marginRight: 6 }} />
            Enter any HTTPS URL above — works immediately in Cloud Mode with zero desktop software required.
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {history.map((run) => (
              <div key={run.id} className="status-card" style={{ gap: 6 }}>
                <div className="status-row" style={{ flexWrap: "wrap" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                    {run.ok ? <CheckCircle2 size={14} color="var(--ok)" /> : <XCircle size={14} color="var(--err)" />}
                    <strong>{run.title || run.url}</strong>
                    <span className="pill accent">{run.mode}</span>
                    {run.status > 0 && <span className={`pill ${run.ok ? "ok" : "err"}`}>HTTP {run.status}</span>}
                  </div>
                  <span style={{ fontSize: 11.5, color: "var(--fg-muted)" }}>
                    {run.elapsedMs}ms · {new Date(run.at).toLocaleTimeString()}
                  </span>
                </div>
                {run.ok ? (
                  <div className="code-box" style={{ maxHeight: 160 }}>{run.excerpt || "(empty body text)"}</div>
                ) : (
                  <div style={{ fontSize: 12.5, color: "var(--err)" }}>{run.error}</div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
