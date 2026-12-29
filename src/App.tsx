import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Menu } from "lucide-react";
import { ApprovalModal } from "./components/ApprovalModal";
import { CommandPalette } from "./components/CommandPalette";
import { CommandView } from "./components/CommandView";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { LiveExecutionRail } from "./components/LiveExecutionRail";
import { Sidebar } from "./components/Sidebar";
import { INITIAL_AGENTS, applyAgentRunStat, runOrchestration } from "./core/agents";
import { sendBrowserNotification, type AppNotification } from "./core/autonomousEngine";
import type { VaultSession } from "./core/cloudVault";
import { callDesktopBridgeTool, pingDesktopBridge } from "./core/desktopBridge";
import { extractWakeCommand, parseWakeIntent } from "./core/wakeCommand";
import { createMemoryRecord, extractKnowledgeEdges, getSeedMemories, pruneMemories } from "./core/memory";
import { DEFAULT_PROVIDERS, probeOllama, updateTelemetry } from "./core/modelRouter";
import { AgentMessageBus, createAgentIdentity, registerWebMcpTools } from "./core/openAgentic";
import { BUILTIN_PLUGINS } from "./core/plugins";
import { createChainedReceipt } from "./core/security";
import { dbClear, dbDelete, dbGetAll, dbPut, dbPutMany } from "./core/storage";
import { executeTool } from "./core/tools";
import type {
  ActiveView,
  AgentDescriptor,
  AgentIdentity,
  AgentMessageEnvelope,
  AgentRunStep,
  AppSettings,
  AuditLogEntry,
  ChatMessage,
  ExecutionReceipt,
  GraphEdge,
  MemoryRecord,
  MemoryTier,
  PendingApproval,
  PluginManifest,
  ProviderConfig,
  ProviderTelemetry,
  SessionNote,
  WorkflowRecord,
} from "./types/agentic";

// Lazy-load secondary views for fast cold startup & smaller initial JS bundle.
const VisionStudioView = lazy(() => import("./components/VisionStudioView").then((m) => ({ default: m.VisionStudioView })));
const VoiceStudioView = lazy(() => import("./components/VoiceStudioView").then((m) => ({ default: m.VoiceStudioView })));
const BrowserAgentView = lazy(() => import("./components/BrowserAgentView").then((m) => ({ default: m.BrowserAgentView })));
const AgentGraphView = lazy(() => import("./components/AgentGraphView").then((m) => ({ default: m.AgentGraphView })));
const TimelineView = lazy(() => import("./components/TimelineView").then((m) => ({ default: m.TimelineView })));
const RouterView = lazy(() => import("./components/RouterView").then((m) => ({ default: m.RouterView })));
const MemoryView = lazy(() => import("./components/MemoryView").then((m) => ({ default: m.MemoryView })));
const ToolsPluginsView = lazy(() => import("./components/ToolsPluginsView").then((m) => ({ default: m.ToolsPluginsView })));
const DiscoveryView = lazy(() => import("./components/DiscoveryView").then((m) => ({ default: m.DiscoveryView })));
const PrivacyDashboardView = lazy(() => import("./components/PrivacyDashboardView").then((m) => ({ default: m.PrivacyDashboardView })));
const SettingsView = lazy(() => import("./components/SettingsView").then((m) => ({ default: m.SettingsView })));

const DEFAULT_SETTINGS: AppSettings = {
  darkMode: true,
  runtimeMode: "cloud",
  routingTier: "balanced",
  permissions: {
    files: true,
    camera: false,
    microphone: true,
    automation: true,
    network: true,
    memory: true,
  },
  defaultProviderId: "groq-cloud",
  preferLocalOllama: false,
  autoFallback: true,
  lowMemoryMode: true,
  requireApprovalForWrites: true,
  requireApprovalForNetwork: false,
  dlpRedactionEnabled: true,
  mcpBridgeUrl: "http://127.0.0.1:47826/mcp",
  mcpBridgeToken: "",
  ollamaContextSize: 2048,
  maxParallelAgents: 4,
  speechLang: "en-IN",
  ttsEnabled: true,
  profile: {
    displayName: "",
    locale: "en-IN",
    defaultCity: "Delhi",
    newsTopic: "AI agents",
    responseStyle: "concise",
    customInstructions: "",
  },
};

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>("command");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [settings, setSettings] = useState<AppSettings>(() => {
    try {
      const saved = localStorage.getItem("ayunex5.settings");
      if (saved) return { ...DEFAULT_SETTINGS, ...JSON.parse(saved), mcpBridgeToken: "" };
    } catch { /* ignore */ }
    return DEFAULT_SETTINGS;
  });

  const [providers, setProviders] = useState<ProviderConfig[]>(DEFAULT_PROVIDERS);
  const [apiKeys, setApiKeys] = useState<Record<string, string>>({});
  const [telemetry, setTelemetry] = useState<Record<string, ProviderTelemetry>>({});
  const [ollamaStatus, setOllamaStatus] = useState<{ online: boolean; version: string; models: string[]; latencyMs: number; error?: string }>({
    online: false,
    version: "",
    models: [],
    latencyMs: 0,
  });
  const [bridgeStatus, setBridgeStatus] = useState<{ online: boolean; version?: string; tools?: number }>({
    online: false,
    tools: 0,
  });
  const [cloudHealth, setCloudHealth] = useState<{
    ok: boolean;
    cloudLlmReady: boolean;
    configuredServerProviders: string[];
    databaseConnected: boolean;
  } | null>(null);
  const [vaultSession, setVaultSession] = useState<VaultSession | null>(null);
  const [auditLog, setAuditLog] = useState<AuditLogEntry[]>([]);

  const addAudit = useCallback(
    (event: string, category: AuditLogEntry["category"], severity: AuditLogEntry["severity"] = "info") => {
      setAuditLog((prev) => [{ id: `aud-${crypto.randomUUID().slice(0, 6)}`, event, category, severity, at: Date.now() }, ...prev].slice(0, 100));
    },
    [],
  );

  const [agents, setAgents] = useState<AgentDescriptor[]>(INITIAL_AGENTS);
  const [identities, setIdentities] = useState<Record<string, AgentIdentity>>({});
  const [activeAgentIds, setActiveAgentIds] = useState<string[]>([]);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [liveSteps, setLiveSteps] = useState<AgentRunStep[]>([]);
  const [running, setRunning] = useState(false);

  const [memories, setMemories] = useState<MemoryRecord[]>([]);
  const [edges, setEdges] = useState<GraphEdge[]>([]);
  const [notes, setNotes] = useState<SessionNote[]>([]);
  const [receipts, setReceipts] = useState<ExecutionReceipt[]>([]);
  const [plugins, setPlugins] = useState<PluginManifest[]>(BUILTIN_PLUGINS);
  const [busMessages, setBusMessages] = useState<AgentMessageEnvelope[]>([]);
  const [workflows, setWorkflows] = useState<WorkflowRecord[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [paletteOpen, setPaletteOpen] = useState(false);

  const addNotification = useCallback(
    (n: Omit<AppNotification, "id" | "read" | "createdAt">) => {
      const entry: AppNotification = {
        ...n,
        id: `ntf-${crypto.randomUUID().slice(0, 8)}`,
        read: false,
        createdAt: Date.now(),
      };
      setNotifications((prev) => {
        const next = [entry, ...prev].slice(0, 40);
        if (latestRef.current.settings.runtimeMode !== "private") {
          void dbPut("kv", { id: "notifications", value: next });
        }
        return next;
      });
      sendBrowserNotification(entry.title, entry.body);
    },
    [],
  );
  const [approval, setApproval] = useState<PendingApproval | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const bus = useMemo(() => new AgentMessageBus(150), []);
  const latestRef = useRef({ notes, memories, receipts, settings, cloudHealth, messages });
  latestRef.current = { notes, memories, receipts, settings, cloudHealth, messages };

  // Apply theme class
  useEffect(() => {
    document.documentElement.classList.toggle("dark", settings.darkMode);
    document.documentElement.classList.toggle("light", !settings.darkMode);
    try {
      const toStore = { ...settings, mcpBridgeToken: "" };
      localStorage.setItem("ayunex5.settings", JSON.stringify(toStore));
    } catch { /* ignore */ }
  }, [settings]);

  // Global keyboard shortcuts: Ctrl+K / Cmd+K palette & Esc to dismiss modals
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if (e.key === "Escape") {
        if (paletteOpen) setPaletteOpen(false);
        else if (approval) {
          const cur = approval;
          setApproval(null);
          cur.resolve(false);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [approval, paletteOpen]);

  // Refresh Cloud API health always; probe 127.0.0.1 ONLY in Desktop Mode (zero LNA prompts or console errors in Cloud Mode!)
  const refreshOllama = useCallback(async (forceLocalProbe = false) => {
    const isDesktop = latestRef.current.settings.runtimeMode === "desktop" || forceLocalProbe;
    const [ch, ol, br] = await Promise.all([
      fetch("/api/health", { signal: AbortSignal.timeout(3000) })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      isDesktop
        ? probeOllama("http://127.0.0.1:11434")
        : Promise.resolve({ online: false, version: "", models: [] as string[], latencyMs: 0 }),
      isDesktop
        ? pingDesktopBridge(latestRef.current.settings.mcpBridgeUrl)
        : Promise.resolve({ online: false, tools: 0 }),
    ]);
    if (ch && ch.ok) setCloudHealth(ch);
    setOllamaStatus(ol);
    setBridgeStatus(br);
  }, []);

  // Hydrate IndexedDB, generate ECDSA P-256 agent identities, register WebMCP, probe Ollama
  useEffect(() => {
    let mounted = true;
    (async () => {
      const [mems, savedEdges, savedNotes, savedMsgs, savedReceipts, savedPlugins, savedKv] = await Promise.all([
        dbGetAll<MemoryRecord>("memories"),
        dbGetAll<GraphEdge>("graph_edges"),
        dbGetAll<SessionNote>("notes"),
        dbGetAll<ChatMessage>("messages"),
        dbGetAll<ExecutionReceipt>("receipts"),
        dbGetAll<PluginManifest>("plugins"),
        dbGetAll<{ id: string; value: WorkflowRecord[] }>("kv"),
      ]);
      if (!mounted) return;
      const wfEntry = savedKv.find((k) => k.id === "workflows");
      if (wfEntry && Array.isArray(wfEntry.value)) setWorkflows(wfEntry.value);
      const ntfEntry = savedKv.find((k) => k.id === "notifications") as { id: string; value: AppNotification[] } | undefined;
      if (ntfEntry && Array.isArray(ntfEntry.value)) setNotifications(ntfEntry.value);

      if (mems.length === 0) {
        const seeds = getSeedMemories();
        const seedEdges = seeds.flatMap((s) => extractKnowledgeEdges(s.content));
        setMemories(seeds);
        setEdges(seedEdges);
        await Promise.all([dbPutMany("memories", seeds), dbPutMany("graph_edges", seedEdges)]);
      } else {
        setMemories(mems.sort((a, b) => b.createdAt - a.createdAt));
        setEdges(savedEdges);
      }
      setNotes(savedNotes.sort((a, b) => b.createdAt - a.createdAt));
      setMessages(savedMsgs.sort((a, b) => a.createdAt - b.createdAt));
      setReceipts(savedReceipts.sort((a, b) => b.at - a.at));
      if (savedPlugins.length > 0) {
        const merged = [...BUILTIN_PLUGINS];
        for (const p of savedPlugins) {
          if (!merged.some((b) => b.id === p.id)) merged.push(p);
        }
        setPlugins(merged);
      }

      const idEntries = await Promise.all(
        INITIAL_AGENTS.map(async (a) => [a.id, await createAgentIdentity(a)] as const),
      );
      if (mounted) setIdentities(Object.fromEntries(idEntries));
    })();

    const unsub = bus.subscribe("*", () => {
      setBusMessages([...bus.history]);
    });

    registerWebMcpTools([
      {
        name: "ayunex_echo_check",
        description: "Verify AYUNEX browser runtime tool execution.",
        inputSchema: { type: "object", properties: { phrase: { type: "string" } }, required: ["phrase"] },
        execute: async (input) => ({ echoed: String(input.phrase || ""), at: new Date().toISOString() }),
      },
      {
        name: "ayunex_read_notes",
        description: "List visitor notes saved locally in IndexedDB.",
        inputSchema: { type: "object", properties: {} },
        execute: async () => latestRef.current.notes,
      },
    ]);

    refreshOllama();
    return () => {
      mounted = false;
      unsub();
    };
  }, [bus, refreshOllama]);

  const requestApproval = useCallback(
    (req: Omit<PendingApproval, "id" | "createdAt" | "resolve">) =>
      new Promise<boolean>((resolve) => {
        setApproval({ ...req, id: `apr-${crypto.randomUUID().slice(0, 6)}`, createdAt: Date.now(), resolve });
      }),
    [],
  );

  const handleSaveNote = useCallback(async (text: string): Promise<SessionNote> => {
    const note: SessionNote = { id: `note-${crypto.randomUUID().slice(0, 8)}`, text, createdAt: Date.now() };
    const ephemeral = latestRef.current.settings.runtimeMode === "private";
    setNotes((prev) => [note, ...prev]);
    if (!ephemeral) await dbPut("notes", note);
    const mem = createMemoryRecord({ tier: "long_term", content: `Note: ${text}`, tags: ["note"], importance: 0.85, source: "note" });
    setMemories((prev) => [mem, ...prev]);
    if (!ephemeral) await dbPut("memories", mem);
    return note;
  }, []);

  const runSafeDesktopAction = useCallback(
    async (
      tool: "open_url" | "open_app" | "disk_storage_info" | "network_status" | "top_processes" | "system_health",
      args: Record<string, unknown>,
      riskLevel: "low" | "medium",
    ): Promise<{ ok: boolean; summary: string; receiptHash?: string }> => {
      const s = latestRef.current.settings;
      if (riskLevel === "medium") {
        const approved = await requestApproval({
          title: `Approve Desktop Action: ${tool}`,
          action: tool,
          effect: "mcp",
          agentId: "ayunex_browser",
          details: `Action: ${tool}\nArguments: ${JSON.stringify(args)}\nRisk Level: ${riskLevel.toUpperCase()}`,
          riskLevel,
        });
        if (!approved) {
          addAudit(`Denied desktop action ${tool}`, "permission", "warn");
          return { ok: false, summary: `Action "${tool}" declined by user.` };
        }
      }
      const res = await callDesktopBridgeTool<Record<string, unknown>>(s.mcpBridgeUrl, s.mcpBridgeToken, tool, args);
      const receipt = await createChainedReceipt(latestRef.current.receipts[0]?.chainHash || "GENESIS", {
        runId: `desk-${crypto.randomUUID().slice(0, 6)}`,
        agentId: "ayunex_desktop_bridge",
        tool: `desktop:${tool}`,
        effect: riskLevel === "medium" ? "write" : "read",
        authorized: true,
        ok: res.ok,
        elapsedMs: res.latencyMs,
        summary: res.ok ? `Executed ${tool} (${JSON.stringify(args)})` : (res.error || "Bridge error"),
      });
      setReceipts((prev) => [receipt, ...prev]);
      if (s.runtimeMode !== "private") void dbPut("receipts", receipt);
      addAudit(`Desktop tool ${tool}: ${res.ok ? "ok" : "error"}`, "tool", res.ok ? "info" : "warn");
      const summary = res.ok
        ? `Executed **${tool}** (${JSON.stringify(args)}) · Permission: ${riskLevel === "medium" ? "Approved by user" : "Read-only"} · Receipt: \`${receipt.chainHash}\``
        : (res.error || "Desktop bridge returned an error.");
      return { ok: res.ok, summary, receiptHash: receipt.chainHash };
    },
    [addAudit, requestApproval],
  );

  const handleSend = useCallback(
    async (prompt: string) => {
      const ephemeral = latestRef.current.settings.runtimeMode === "private";
      const userMsg: ChatMessage = { id: `msg-${crypto.randomUUID().slice(0, 8)}`, role: "user", content: prompt, createdAt: Date.now() };
      setMessages((prev) => [...prev, userMsg]);
      if (!ephemeral) await dbPut("messages", userMsg);

      // Pure-JS Wake Command interception ("Hey AYUNEX open YouTube" / "Hey Ayunex check system")
      const wake = extractWakeCommand(prompt, false);
      if (wake.detected) {
        const intent = parseWakeIntent(wake.command);
        if (intent.kind !== "prompt") {
          const t0 = performance.now();
          const toolArgs =
            intent.kind === "open_url"
              ? { url: intent.url }
              : intent.kind === "open_app"
                ? { app: intent.app }
                : intent.kind === "top_processes"
                  ? { limit: 6 }
                  : {};
          const stepId = `stp-${crypto.randomUUID().slice(0, 6)}`;
          const wakeSteps: AgentRunStep[] = [
            {
              id: stepId,
              runId: `wake-${Date.now()}`,
              agentId: "ayunex_desktop_bridge",
              agentName: "Desktop Bridge Agent",
              role: "browser",
              status: "running",
              stage: 1,
              inputSummary: wake.command,
              outputSummary: "",
              startedAt: Date.now(),
              endedAt: 0,
              attempts: 1,
            },
          ];
          setLiveSteps(wakeSteps);
          const result = await runSafeDesktopAction(intent.kind, toolArgs, intent.riskLevel);
          const finishedSteps: AgentRunStep[] = [
            {
              ...wakeSteps[0],
              status: result.ok ? "done" : "failed",
              endedAt: Date.now(),
              outputSummary: result.summary.slice(0, 180),
            },
          ];
          setLiveSteps(finishedSteps);
          const reply: ChatMessage = {
            id: `msg-${crypto.randomUUID().slice(0, 8)}`,
            role: "assistant",
            content: result.ok
              ? `**Desktop Power Action Completed**\n\n- **Wake Command:** "${wake.command}"\n- **Tool Used:** \`${intent.kind}\`\n- **Permission Granted:** ${intent.riskLevel === "medium" ? "Explicit user approval" : "Read-only"}\n- **SHA-256 Receipt:** \`${result.receiptHash || "n/a"}\``
              : `**Desktop Power Mode Required**\n\n${result.summary}\n\n_Click **Connect Desktop Power Mode** in the right rail and enter your Bearer token to run local actions._`,
            createdAt: Date.now(),
            routedProvider: "Desktop Bridge Agent",
            routedModel: "127.0.0.1:47826/mcp",
            latencyMs: Math.round(performance.now() - t0),
            confidenceScore: result.ok ? 96 : 40,
            agentTrace: finishedSteps,
          };
          setMessages((prev) => [...prev, reply]);
          if (!ephemeral) await dbPut("messages", reply);
          return;
        }
      }

      setRunning(true);
      setLiveSteps([]);
      const ctrl = new AbortController();
      abortRef.current = ctrl;

      try {
        const recentHistory = latestRef.current.messages
          .filter((m): m is ChatMessage & { role: "user" | "assistant" } => m.role === "user" || m.role === "assistant")
          .slice(-6)
          .map((m) => ({ role: m.role, content: m.content }));

        const result = await runOrchestration({
          prompt,
          history: recentHistory,
          agents,
          providers,
          apiKeys,
          availableOllamaModels: ollamaStatus.models,
          settings: latestRef.current.settings,
          memories: latestRef.current.memories,
          notes: latestRef.current.notes,
          lastReceiptHash: latestRef.current.receipts[0]?.chainHash || "GENESIS",
          bus,
          signal: ctrl.signal,
          cloudLlmReady: Boolean(latestRef.current.cloudHealth?.cloudLlmReady),
          onSaveNote: handleSaveNote,
          onStepUpdate: setLiveSteps,
          onActiveAgentChange: setActiveAgentIds,
          onReceipt: (r) => {
            setReceipts((prev) => [r, ...prev]);
            if (!ephemeral) void dbPut("receipts", r);
          },
          onAgentStats: (agentId, ok) => setAgents((prev) => applyAgentRunStat(prev, agentId, ok)),
          onTelemetry: (evt) => setTelemetry((prev) => updateTelemetry(prev, evt.providerId, evt)),
          requestApproval,
        });

        const assistantMsg: ChatMessage = {
          id: `msg-${crypto.randomUUID().slice(0, 8)}`,
          role: "assistant",
          content: result.content,
          createdAt: Date.now(),
          agentTrace: result.steps,
          routedProvider: result.routedProvider,
          routedModel: result.routedModel,
          latencyMs: result.latencyMs,
          confidenceScore: result.confidenceScore,
          rollbackNoteId: result.rollbackNoteId,
          citations: result.citations,
          securityScan: result.securityScan,
        };
        setMessages((prev) => [...prev, assistantMsg]);
        if (!ephemeral) await dbPut("messages", assistantMsg);

        // Record replayable workflow entry & persist in IndexedDB kv store (skipped in Private Mode)
        if (!ephemeral) {
          setWorkflows((prev) => {
            const existing = prev.find((w) => w.prompt === prompt);
            const agentsUsed = [...new Set(result.steps.map((s) => s.agentName))];
            const next = existing
              ? prev.map((w) =>
                  w.id === existing.id
                    ? { ...w, runCount: w.runCount + 1, lastRunAt: Date.now(), lastConfidence: result.confidenceScore, agentsUsed }
                    : w,
                )
              : [
                  {
                    id: `wf-${crypto.randomUUID().slice(0, 6)}`,
                    name: prompt.slice(0, 48),
                    prompt,
                    agentsUsed,
                    lastRunAt: Date.now(),
                    lastConfidence: result.confidenceScore,
                    runCount: 1,
                  },
                  ...prev,
                ].slice(0, 20);
            void dbPut("kv", { id: "workflows", value: next });
            return next;
          });
        }

        // Store compact conversation memory + extract knowledge graph triples (skipped in Private Mode)
        if (result.securityScan.safe && !ephemeral) {
          const mem = createMemoryRecord({
            tier: "conversation",
            content: `User asked: ${prompt.slice(0, 180)}`,
            tags: ["chat"],
            importance: 0.45,
            source: result.runId,
          });
          setMemories((prev) => [mem, ...prev]);
          await dbPut("memories", mem);
          const newEdges = extractKnowledgeEdges(`${prompt}\n${result.content}`);
          if (newEdges.length > 0) {
            setEdges((prev) => [...newEdges, ...prev].slice(0, 80));
            await dbPutMany("graph_edges", newEdges);
          }
        }
      } finally {
        abortRef.current = null;
        setRunning(false);
        setActiveAgentIds([]);
      }
    },
    [agents, apiKeys, bus, handleSaveNote, ollamaStatus.models, providers, requestApproval, runSafeDesktopAction],
  );

  const handleRollbackNote = useCallback(async (noteId: string) => {
    setNotes((prev) => prev.filter((n) => n.id !== noteId));
    await dbDelete("notes", noteId);
    setMessages((prev) => prev.map((m) => (m.rollbackNoteId === noteId ? { ...m, rollbackNoteId: undefined } : m)));
    const prevHash = latestRef.current.receipts[0]?.chainHash || "GENESIS";
    const receipt = await createChainedReceipt(prevHash, {
      runId: `rollback-${noteId.slice(0, 8)}`,
      agentId: "ayunex_memory",
      tool: "rollback:save_note",
      effect: "write",
      authorized: true,
      ok: true,
      elapsedMs: 1,
      summary: `Rolled back note ${noteId} from IndexedDB.`,
    });
    setReceipts((prev) => [receipt, ...prev]);
    await dbPut("receipts", receipt);
  }, []);

  const handleRunTool = useCallback(
    async (name: string, args: Record<string, unknown>) => {
      if (name === "save_note" && settings.requireApprovalForWrites) {
        const ok = await requestApproval({
          title: "Save Note to IndexedDB",
          action: "save_note",
          effect: "irreversible",
          agentId: "ayunex_memory",
          details: JSON.stringify(args),
          riskLevel: "medium",
        });
        if (!ok) {
          return { ok: false, tool: name, data: null, summary: "Denied by user approval gate.", elapsedMs: 0 };
        }
      }
      return executeTool(name, args, {
        notes,
        memories,
        onSaveNote: handleSaveNote,
        mcpBridgeUrl: settings.mcpBridgeUrl,
        mcpBridgeToken: settings.mcpBridgeToken,
      });
    },
    [handleSaveNote, memories, notes, requestApproval, settings],
  );

  const handleAddMemory = useCallback(async (tier: MemoryTier, content: string, tags: string[]) => {
    const rec = createMemoryRecord({ tier, content, tags, importance: tier === "long_term" ? 0.9 : 0.7, source: "manual" });
    setMemories((prev) => [rec, ...prev]);
    await dbPut("memories", rec);
    const newEdges = extractKnowledgeEdges(content);
    if (newEdges.length) {
      setEdges((prev) => [...newEdges, ...prev]);
      await dbPutMany("graph_edges", newEdges);
    }
  }, []);

  const handleDeleteMemory = useCallback(async (id: string) => {
    setMemories((prev) => prev.filter((m) => m.id !== id));
    await dbDelete("memories", id);
  }, []);

  const handlePrune = useCallback(async () => {
    const { kept, removedIds } = pruneMemories(memories);
    setMemories(kept);
    await Promise.all(removedIds.map((id) => dbDelete("memories", id)));
  }, [memories]);

  const handleInstallPlugin = useCallback(async (plugin: PluginManifest) => {
    setPlugins((prev) => [plugin, ...prev.filter((p) => p.id !== plugin.id)]);
    await dbPut("plugins", plugin);
  }, []);

  return (
    <div className="app-shell">
      <Sidebar
        activeView={activeView}
        onSelect={setActiveView}
        runtimeMode={settings.runtimeMode}
        ollamaOnline={ollamaStatus.online}
        ollamaModelsCount={ollamaStatus.models.length}
        bridgeOnline={bridgeStatus.online}
        darkMode={settings.darkMode}
        onToggleTheme={() => setSettings((s) => ({ ...s, darkMode: !s.darkMode }))}
        receiptCount={receipts.length}
        memoryCount={memories.length}
        open={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <main className="main-area">
        <div className="mobile-topbar">
          <button type="button" className="btn sm" onClick={() => setMobileMenuOpen((v) => !v)} aria-label="Toggle menu">
            <Menu size={16} />
          </button>
          <strong>AYUNEX</strong>
          <span className={`dot ${ollamaStatus.online ? "ok" : "warn"}`} />
        </div>

        <ErrorBoundary>
          <Suspense fallback={<div className="view-scroll" style={{ color: "var(--fg-muted)" }}>Loading module…</div>}>
            {activeView === "command" && (
              <CommandView
                messages={messages}
                running={running}
                liveSteps={liveSteps}
                speechLang={settings.speechLang}
                ttsEnabled={settings.ttsEnabled}
                agents={agents}
                providers={providers}
                selectedProviderId={settings.defaultProviderId}
                onSelectProvider={(id) =>
                  setSettings((s) => ({
                    ...s,
                    defaultProviderId: id,
                    preferLocalOllama: id === "ollama-local",
                  }))
                }
                onSend={handleSend}
                onStop={() => abortRef.current?.abort()}
                onRollbackNote={handleRollbackNote}
              />
            )}
            {activeView === "vision" && (
              <VisionStudioView
                settings={settings}
                bridgeOnline={bridgeStatus.online}
                onSendToWorkspace={(p) => {
                  setActiveView("command");
                  void handleSend(p);
                }}
              />
            )}
            {activeView === "voice" && (
              <VoiceStudioView
                settings={settings}
                bridgeOnline={bridgeStatus.online}
                onUpdateSettings={(patch) => setSettings((s) => ({ ...s, ...patch }))}
                onSendToWorkspace={(p) => {
                  setActiveView("command");
                  void handleSend(p);
                }}
              />
            )}
            {activeView === "browser" && (
              <BrowserAgentView
                settings={settings}
                bridgeOnline={bridgeStatus.online}
                memories={memories}
                notes={notes}
                notifications={notifications}
                onSaveNote={handleSaveNote}
                onAddMemoryFact={(text) => handleAddMemory("long_term", text, ["autonomous", "mission"])}
                onNotify={addNotification}
                onMarkNotificationsRead={() => {
                  setNotifications((prev) => {
                    const next = prev.map((n) => ({ ...n, read: true }));
                    void dbPut("kv", { id: "notifications", value: next });
                    return next;
                  });
                }}
                onClearNotifications={() => {
                  setNotifications([]);
                  void dbPut("kv", { id: "notifications", value: [] });
                }}
                requestApproval={requestApproval}
              />
            )}
            {activeView === "graph" && (
              <AgentGraphView agents={agents} identities={identities} activeAgentIds={activeAgentIds} />
            )}
            {activeView === "timeline" && (
              <TimelineView
                receipts={receipts}
                messages={busMessages}
                agents={agents}
                workflows={workflows}
                onReplayWorkflow={(wfPrompt) => {
                  setActiveView("command");
                  void handleSend(wfPrompt);
                }}
              />
            )}
          {activeView === "router" && (
            <RouterView
              providers={providers}
              apiKeys={apiKeys}
              telemetry={telemetry}
              ollamaStatus={ollamaStatus}
              cloudHealth={cloudHealth}
              settings={settings}
              onUpdateSettings={(patch) => setSettings((s) => ({ ...s, ...patch }))}
              onRefreshOllama={() => void refreshOllama(true)}
              onToggleProvider={(id) =>
                setProviders((prev) => prev.map((p) => (p.id === id ? { ...p, enabled: !p.enabled } : p)))
              }
            />
          )}
          {activeView === "memory" && (
            <MemoryView
              memories={memories}
              edges={edges}
              onAddMemory={handleAddMemory}
              onDeleteMemory={handleDeleteMemory}
              onPrune={handlePrune}
            />
          )}
          {activeView === "tools" && (
            <ToolsPluginsView
              plugins={plugins}
              onRunTool={handleRunTool}
              onInstallPlugin={handleInstallPlugin}
              onTogglePlugin={(id) =>
                setPlugins((prev) => prev.map((p) => (p.id === id ? { ...p, enabled: !p.enabled } : p)))
              }
            />
          )}
          {activeView === "discovery" && (
            <DiscoveryView
              settings={settings}
              agents={agents}
              identities={identities}
              onUseAgent={(role) => {
                setActiveView("command");
                void handleSend(`[Focus agent: ${role}] Ready — how can I help as the ${role} specialist?`);
              }}
              requestApproval={requestApproval}
            />
          )}
          {activeView === "privacy" && (
            <PrivacyDashboardView
              settings={settings}
              session={vaultSession}
              auditLog={auditLog}
              cloudHealth={cloudHealth}
              onUpdateSettings={(patch) => setSettings((s) => ({ ...s, ...patch }))}
              onSessionChange={setVaultSession}
              onDeleteMemoriesOnly={() => {
                setMemories([]);
                setEdges([]);
                void dbClear("memories");
                void dbClear("graph_edges");
              }}
              onWipeAll={() => {
                setMessages([]);
                setReceipts([]);
                setNotes([]);
                setMemories([]);
                setEdges([]);
                setWorkflows([]);
                setVaultSession(null);
                bus.clear();
                setBusMessages([]);
                void dbClear("memories");
                void dbClear("graph_edges");
                void dbClear("notes");
                void dbClear("messages");
                void dbClear("receipts");
                void dbClear("kv");
              }}
              onAudit={addAudit}
            />
          )}
          {activeView === "settings" && (
            <SettingsView
              settings={settings}
              providers={providers}
              apiKeys={apiKeys}
              onUpdateSettings={(patch) => setSettings((s) => ({ ...s, ...patch }))}
              onUpdateApiKey={(id, key) => setApiKeys((prev) => ({ ...prev, [id]: key }))}
              onWipeComplete={() => {
                setMessages([]);
                setReceipts([]);
                setNotes([]);
                setMemories([]);
                setEdges([]);
                setWorkflows([]);
                bus.clear();
                setBusMessages([]);
              }}
            />
          )}
          </Suspense>
        </ErrorBoundary>
      </main>

      <LiveExecutionRail
        settings={settings}
        ollamaOnline={ollamaStatus.online}
        ollamaModels={ollamaStatus.models}
        bridgeOnline={bridgeStatus.online}
        bridgeToolsCount={bridgeStatus.tools || 0}
        running={running}
        liveSteps={liveSteps}
        receipts={receipts}
        memoryCount={memories.length}
        onRefreshStatus={() => void refreshOllama(true)}
        onOpenSettings={() => setActiveView("settings")}
        onRunSafeDesktopAction={runSafeDesktopAction}
        requestApproval={requestApproval}
      />

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onNavigate={setActiveView}
        onToggleTheme={() => setSettings((s) => ({ ...s, darkMode: !s.darkMode }))}
        onProbeOllama={() => void refreshOllama()}
      />

      <ApprovalModal
        approval={approval}
        onDecision={(approved) => {
          const cur = approval;
          setApproval(null);
          cur?.resolve(approved);
        }}
      />
    </div>
  );
}
