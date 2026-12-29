import type {
  AgentDescriptor,
  AgentRunStep,
  AppSettings,
  ExecutionReceipt,
  MemoryRecord,
  PendingApproval,
  ProviderConfig,
  SessionNote,
} from "../types/agentic";
import { searchMemories } from "./memory";
import { routeWithFallback, selectRoute, type TaskKind } from "./modelRouter";
import { detectLanguageAndScript, expertEngine, localizedCopy } from "./nativeCore";
import { AgentMessageBus, computeTrustScore, signEnvelopePayload } from "./openAgentic";
import { createChainedReceipt, scanAndRedactInput } from "./security";
import { executeTool, type ToolRuntimeContext } from "./tools";

export const INITIAL_AGENTS: AgentDescriptor[] = [
  {
    id: "ayunex_coordinator",
    role: "coordinator",
    name: "Coordinator",
    description: "Front router & DAG orchestrator — selects specialists, runs parallel stages, enforces approvals, and synthesizes output.",
    instructions: "You are the AYUNEX Coordinator. Be concise, truthful, and grounded in tool/specialist outputs. Never invent receipts.",
    capabilities: ["orchestration", "routing", "synthesis", "delegation"],
    permissions: ["read:memory", "a2a:delegate", "network:local"],
    tools: ["echo_check"],
    trustScore: 0.96,
    baseTrust: 0.96,
    runsCompleted: 0,
    runsFailed: 0,
    color: "#38bdf8",
    position: { x: 400, y: 205 },
  },
  {
    id: "ayunex_planner",
    role: "planner",
    name: "Planner",
    description: "Breaks complex goals into ordered, verifiable steps with prerequisites and risk notes.",
    instructions: "Break the request into 3–6 crisp numbered steps with clear prerequisites. No side effects.",
    capabilities: ["planning", "decomposition", "workflow"],
    permissions: ["read:memory"],
    tools: [],
    trustScore: 0.94,
    baseTrust: 0.94,
    runsCompleted: 0,
    runsFailed: 0,
    color: "#818cf8",
    position: { x: 200, y: 78 },
  },
  {
    id: "ayunex_research",
    role: "research",
    name: "Research",
    description: "Runs grounded live searches via Wikipedia/Open-Meteo and cites real retrieved sources.",
    instructions: "Synthesize only the evidence returned by web_search. Explicitly state if facts are missing.",
    capabilities: ["research", "search", "citations", "weather"],
    permissions: ["network:public", "read:memory"],
    tools: ["web_search", "weather_lookup"],
    trustScore: 0.92,
    baseTrust: 0.92,
    runsCompleted: 0,
    runsFailed: 0,
    color: "#2dd4bf",
    position: { x: 400, y: 55 },
  },
  {
    id: "ayunex_browser",
    role: "browser",
    name: "Browser",
    description: "SSRF-guarded HTTP inspector and optional Playwright bridge via AYUNEX Desktop MCP.",
    instructions: "Inspect URLs safely and refuse metadata/private SSRF targets.",
    capabilities: ["browser", "http", "playwright", "mcp"],
    permissions: ["network:public", "network:local", "mcp:call"],
    tools: ["http_fetch", "mcp_bridge_call", "echo_check"],
    trustScore: 0.90,
    baseTrust: 0.90,
    runsCompleted: 0,
    runsFailed: 0,
    color: "#60a5fa",
    position: { x: 600, y: 78 },
  },
  {
    id: "ayunex_vision",
    role: "vision",
    name: "Vision",
    description: "Computes real Canvas luminance/contrast/sharpness/color metrics and routes to vision LLMs.",
    instructions: "Report measured visual metrics accurately without fabricating unseen details.",
    capabilities: ["vision", "image", "analysis"],
    permissions: ["filesystem:read"],
    tools: ["image_analyze"],
    trustScore: 0.91,
    baseTrust: 0.91,
    runsCompleted: 0,
    runsFailed: 0,
    color: "#c084fc",
    position: { x: 110, y: 195 },
  },
  {
    id: "ayunex_ocr",
    role: "ocr",
    name: "OCR",
    description: "Extracts text from documents/PDF byte streams and connects to Desktop Tesseract OCR.",
    instructions: "Extract text faithfully and note when compressed binary OCR requires Desktop MCP.",
    capabilities: ["ocr", "pdf", "documents"],
    permissions: ["filesystem:read", "mcp:call"],
    tools: ["pdf_extract"],
    trustScore: 0.91,
    baseTrust: 0.91,
    runsCompleted: 0,
    runsFailed: 0,
    color: "#a78bfa",
    position: { x: 110, y: 315 },
  },
  {
    id: "ayunex_speech",
    role: "speech",
    name: "Speech",
    description: "Web Speech API recognition & speechSynthesis voice output for accessible hands-free control.",
    instructions: "Prepare concise, natural spoken text free of raw markdown symbols.",
    capabilities: ["speech", "stt", "tts", "voice"],
    permissions: ["media:mic"],
    tools: [],
    trustScore: 0.90,
    baseTrust: 0.90,
    runsCompleted: 0,
    runsFailed: 0,
    color: "#f472b6",
    position: { x: 690, y: 195 },
  },
  {
    id: "ayunex_memory",
    role: "memory",
    name: "Memory",
    description: "Searches and manages IndexedDB multi-tier memory, TF-IDF vectors, and notes.",
    instructions: "Retrieve relevant grounded memories and save notes only after approval.",
    capabilities: ["memory", "notes", "rag", "knowledge-graph"],
    permissions: ["read:memory", "write:memory", "read:notes", "write:notes"],
    tools: ["memory_search", "read_notes", "save_note"],
    trustScore: 0.95,
    baseTrust: 0.95,
    runsCompleted: 0,
    runsFailed: 0,
    color: "#34d399",
    position: { x: 245, y: 365 },
  },
  {
    id: "ayunex_code",
    role: "code",
    name: "Code",
    description: "Code generation, refactoring, and review routed to qwen2.5-coder:1.5b or cloud coding models.",
    instructions: "Write strict, clean, production-ready code with concise explanation. No placeholders or TODOs.",
    capabilities: ["code", "debugging", "typescript", "python"],
    permissions: ["read:memory"],
    tools: [],
    trustScore: 0.93,
    baseTrust: 0.93,
    runsCompleted: 0,
    runsFailed: 0,
    color: "#fbbf24",
    position: { x: 400, y: 380 },
  },
  {
    id: "ayunex_reasoning",
    role: "reasoning",
    name: "Reasoning",
    description: "Analytical reasoning, security/DLP/OWASP LLM Top-10 audits, and verification checks.",
    instructions: "Analyze risks, edge cases, and assumptions carefully. Never output raw credentials.",
    capabilities: ["reasoning", "security", "audit", "analysis"],
    permissions: ["read:memory"],
    tools: [],
    trustScore: 0.94,
    baseTrust: 0.94,
    runsCompleted: 0,
    runsFailed: 0,
    color: "#fb7185",
    position: { x: 555, y: 365 },
  },
  {
    id: "ayunex_writer",
    role: "writer",
    name: "Writer",
    description: "Polishes docs, summaries, mailto drafts, and .ics calendar invitations.",
    instructions: "Deliver crisp, well-structured writing without fluff.",
    capabilities: ["writing", "email", "calendar", "documentation"],
    permissions: ["read:memory"],
    tools: ["email_draft", "calendar_ics"],
    trustScore: 0.93,
    baseTrust: 0.93,
    runsCompleted: 0,
    runsFailed: 0,
    color: "#fb923c",
    position: { x: 690, y: 315 },
  },
];

/** Automatically selects specialized agents and task kind from user intent. */
export function selectAgentsForPrompt(prompt: string): {
  selectedAgentIds: string[];
  taskKind: TaskKind;
  detectedNoteText?: string;
  detectedWeatherCity?: string;
  detectedNewsTopic?: string;
  detectedUrl?: string;
  isEchoCheck: boolean;
  isTimeQuery: boolean;
  isNewsQuery: boolean;
  isBriefing: boolean;
  isClipboardHistory: boolean;
} {
  const lower = prompt.toLowerCase();
  const ids = new Set<string>(["ayunex_coordinator"]);
  let taskKind: TaskKind = "general";

  // Respect explicit agent focus selector from AI Workspace
  const focusMatch = prompt.match(/\[Focus agent:\s*([a-z]+)\]/i);
  if (focusMatch) {
    const focused = focusMatch[1].toLowerCase();
    const mapped = `ayunex_${focused}`;
    if (INITIAL_AGENTS.some((a) => a.id === mapped)) {
      ids.add(mapped);
      if (focused === "code") taskKind = "code";
      else if (focused === "vision") taskKind = "vision";
      else if (focused === "reasoning") taskKind = "reasoning";
    }
  }

  const isEchoCheck = /\b(echo[_\s]?check|verify capability|runtime check|test tool)\b/.test(lower);
  const isTimeQuery = /\b(time|date|clock|weekday|day today|samay|waqt|tarikh|kitne baje)\b/.test(lower);
  const isNewsQuery = /\b(news|headlines|khabar|samachar|breaking)\b/.test(lower);
  const isBriefing = /\b(morning briefing|daily briefing|briefing)\b/.test(lower);
  const isClipboardHistory = /\b(clipboard history|recent copies|copied history)\b/.test(lower);
  if (isEchoCheck || isBriefing) ids.add("ayunex_browser");

  if (/\b(plan|roadmap|steps|architecture|strategy|design|build|phase)\b/.test(lower)) {
    ids.add("ayunex_planner");
  }
  if (isTimeQuery || isNewsQuery || isBriefing || /\b(search|research|latest|who is|what is|wikipedia|look up|find info|weather|temperature|mausam|forecast)\b/.test(lower)) {
    ids.add("ayunex_research");
  }
  if (/\b(code|function|typescript|javascript|python|react|bug|fix|refactor|sql|api|regex|script)\b/.test(lower)) {
    ids.add("ayunex_code");
    taskKind = "code";
  }
  if (/\b(security|audit|vulnerability|owasp|secret|injection|ssrf|risk|verify|analyze|compare|math)\b/.test(lower)) {
    ids.add("ayunex_reasoning");
    if (taskKind === "general") taskKind = "reasoning";
  }
  if (/\b(remember|recall|memory|note|notes|saved|knowledge)\b/.test(lower)) {
    ids.add("ayunex_memory");
  }
  if (/\b(email|draft|write|summarize|report|doc|readme|calendar|meeting|invite)\b/.test(lower)) {
    ids.add("ayunex_writer");
  }
  if (/\b(image|photo|picture|vision|contrast|luminance|pixel|color)\b/.test(lower)) {
    ids.add("ayunex_vision");
    taskKind = "vision";
  }
  if (/\b(ocr|pdf|extract text|scan document)\b/.test(lower)) {
    ids.add("ayunex_ocr");
  }
  if (/\b(speak|voice|read aloud|say|speech|mic)\b/.test(lower)) {
    ids.add("ayunex_speech");
  }
  if (/https?:\/\/\S+/.test(prompt) || /\b(browse|fetch url|playwright|mcp)\b/.test(lower)) {
    ids.add("ayunex_browser");
  }

  // Always check local memory for relevant context if user didn't pick a narrow trivial echo check
  if (ids.size === 1) {
    ids.add("ayunex_memory");
    ids.add("ayunex_reasoning");
  }

  const noteMatch = prompt.match(/(?:save|remember|add)\s+(?:a\s+)?note(?:\s+saying|\s+that)?\s*:?\s*(.+)$/i);
  const weatherMatch = prompt.match(/(?:weather|mausam|temperature)\s+(?:in|for|at|of)\s+([A-Za-z\s]{2,40})/i);
  const newsMatch = prompt.match(/(?:news|headlines)\s+(?:about|on|for)\s+([A-Za-z0-9\s]{2,40})/i);
  const urlMatch = prompt.match(/https?:\/\/[^\s)]+/i);

  return {
    selectedAgentIds: Array.from(ids),
    taskKind,
    detectedNoteText: noteMatch?.[1]?.trim(),
    detectedWeatherCity: weatherMatch?.[1]?.trim().replace(/[?.!]+$/, ""),
    detectedNewsTopic: newsMatch?.[1]?.trim().replace(/[?.!]+$/, ""),
    detectedUrl: urlMatch?.[0],
    isEchoCheck,
    isTimeQuery,
    isNewsQuery,
    isBriefing,
    isClipboardHistory,
  };
}

export function computeConfidenceScore(params: {
  llmOk: boolean;
  completedSteps: number;
  failedSteps: number;
  citationsCount: number;
  riskScore: number;
}): number {
  const totalSteps = params.completedSteps + params.failedSteps;
  const stepRatio = totalSteps > 0 ? params.completedSteps / totalSteps : 1;
  let score = params.llmOk ? 58 : 34;
  score += Math.round(stepRatio * 24);
  score += Math.min(12, params.citationsCount * 4);
  score -= Math.round(params.riskScore * 0.25);
  return Math.max(5, Math.min(99, score));
}

export function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${timeoutMs}ms`)), timeoutMs);
    promise.then(
      (val) => { clearTimeout(timer); resolve(val); },
      (err) => { clearTimeout(timer); reject(err); },
    );
  });
}

export interface OrchestrationParams {
  prompt: string;
  history?: Array<{ role: "user" | "assistant"; content: string }>;
  agents: AgentDescriptor[];
  providers: ProviderConfig[];
  apiKeys: Record<string, string>;
  availableOllamaModels: string[];
  settings: AppSettings;
  memories: MemoryRecord[];
  notes: SessionNote[];
  lastReceiptHash: string;
  bus: AgentMessageBus;
  signal?: AbortSignal;
  specialistTimeoutMs?: number;
  cloudLlmReady?: boolean;
  onSaveNote: (text: string) => Promise<SessionNote>;
  onStepUpdate: (steps: AgentRunStep[]) => void;
  onActiveAgentChange: (agentIds: string[]) => void;
  onReceipt: (receipt: ExecutionReceipt) => void;
  onAgentStats: (agentId: string, ok: boolean) => void;
  onTelemetry: (evt: { providerId: string; ok: boolean; latencyMs: number; error?: string }) => void;
  requestApproval: (req: Omit<PendingApproval, "id" | "createdAt" | "resolve">) => Promise<boolean>;
}

export interface OrchestrationResult {
  runId: string;
  content: string;
  steps: AgentRunStep[];
  citations: Array<{ title: string; url: string }>;
  routedProvider?: string;
  routedModel?: string;
  latencyMs: number;
  confidenceScore: number;
  rollbackNoteId?: string;
  securityScan: ReturnType<typeof scanAndRedactInput>;
}

/**
 * Full multi-agent orchestration engine:
 * 1. DLP & prompt-injection scan
 * 2. Intent-based automatic agent selection
 * 3. Parallel Stage-1 execution (tools, retrieval, specialist checks) with retries
 * 4. Human approval gates for write/irreversible actions
 * 5. Stage-2 Coordinator synthesis via Model Router with automatic fallback
 * 6. SHA-256 hash-chained receipt recording & trust score updates
 */
export async function runOrchestration(params: OrchestrationParams): Promise<OrchestrationResult> {
  const t0 = performance.now();
  const runId = `run-${crypto.randomUUID().slice(0, 8)}`;
  const scan = scanAndRedactInput(params.prompt, params.settings.dlpRedactionEnabled);
  const safePrompt = params.settings.dlpRedactionEnabled ? scan.redactedText : params.prompt;
  const langInfo = detectLanguageAndScript(safePrompt);
  const profile = params.settings.profile;
  const plan = selectAgentsForPrompt(safePrompt);
  const fastNativeMatched = Boolean(
    plan.isTimeQuery || plan.isNewsQuery || plan.isBriefing || plan.detectedWeatherCity || plan.isClipboardHistory || plan.isEchoCheck,
  );
  const expertEval = expertEngine.evaluate({
    secretHitsCount: scan.findings.length,
    riskScore: scan.riskScore,
    lowMemoryMode: params.settings.lowMemoryMode,
    runtimeMode: params.settings.runtimeMode,
    fastNativeEligible: fastNativeMatched,
    detectedLanguage: langInfo.language,
  });
  const agentMap = new Map(params.agents.map((a) => [a.id, a]));
  const specialistIds = plan.selectedAgentIds.filter((id) => id !== "ayunex_coordinator");
  const citations: Array<{ title: string; url: string }> = [];

  const steps: AgentRunStep[] = [];
  const pushStep = (step: AgentRunStep) => {
    steps.push(step);
    params.onStepUpdate([...steps]);
  };
  const updateStep = (id: string, patch: Partial<AgentRunStep>) => {
    const idx = steps.findIndex((s) => s.id === id);
    if (idx >= 0) steps[idx] = { ...steps[idx], ...patch };
    params.onStepUpdate([...steps]);
  };

  let prevHash = params.lastReceiptHash || "GENESIS";
  const recordReceipt = async (r: Omit<ExecutionReceipt, "id" | "prevHash" | "chainHash" | "at">) => {
    const receipt = await createChainedReceipt(prevHash, r);
    prevHash = receipt.chainHash;
    params.onReceipt(receipt);
  };

  const toolCtx: ToolRuntimeContext = {
    notes: params.notes,
    memories: params.memories,
    onSaveNote: params.onSaveNote,
    mcpBridgeUrl: params.settings.mcpBridgeUrl,
    mcpBridgeToken: params.settings.mcpBridgeToken,
  };

  // Pre-seed steps ranked by agent trustScore for optimal delegation ordering
  let rollbackNoteId: string | undefined;
  const stage1Steps: Array<{ stepId: string; agent: AgentDescriptor }> = [];
  const rankedSpecialists = specialistIds
    .map((id) => agentMap.get(id))
    .filter((a): a is AgentDescriptor => Boolean(a))
    .sort((a, b) => b.trustScore - a.trustScore)
    .slice(0, params.settings.maxParallelAgents || 4);

  for (const agent of rankedSpecialists) {
    const stepId = `stp-${crypto.randomUUID().slice(0, 6)}`;
    stage1Steps.push({ stepId, agent });
    pushStep({
      id: stepId,
      runId,
      agentId: agent.id,
      agentName: agent.name,
      role: agent.role,
      status: "queued",
      stage: 1,
      inputSummary: safePrompt.slice(0, 90),
      outputSummary: "",
      startedAt: Date.now(),
      endedAt: 0,
      attempts: 0,
    });
  }

  const evidenceParts: string[] = [];
  params.onActiveAgentChange(stage1Steps.map((s) => s.agent.id));
  const timeoutMs = params.specialistTimeoutMs ?? 12_000;

  // Execute Stage 1 specialists IN PARALLEL with retry/backoff, timeout, cancellation & signed envelopes
  await Promise.all(
    stage1Steps.map(async ({ stepId, agent }) => {
      if (params.signal?.aborted) {
        updateStep(stepId, { status: "cancelled", endedAt: Date.now(), outputSummary: "Cancelled by user." });
        return;
      }
      updateStep(stepId, { status: "running", startedAt: Date.now(), attempts: 1 });
      const delegatePayload = { prompt: safePrompt };
      const delegateSig = await signEnvelopePayload(delegatePayload);
      params.bus.publish({
        from: "ayunex_coordinator",
        to: agent.id,
        kind: "delegate",
        correlationId: runId,
        payload: delegatePayload,
        signature: delegateSig,
      });

      const runSpecialist = async (): Promise<string> => {
        if (agent.role === "memory") {
          if (plan.detectedNoteText) {
            let allowed = true;
            if (params.settings.requireApprovalForWrites) {
              updateStep(stepId, { status: "waiting_approval" });
              allowed = await params.requestApproval({
                title: "Save Note to IndexedDB",
                action: "save_note",
                effect: "irreversible",
                agentId: agent.id,
                details: `Save note: "${plan.detectedNoteText}"`,
                riskLevel: "medium",
              });
            }
            if (!allowed) {
              await recordReceipt({ runId, agentId: agent.id, tool: "save_note", effect: "write", authorized: false, ok: false, elapsedMs: 1, summary: "User denied save_note." });
              return "Note save cancelled by user approval gate.";
            }
            const res = await executeTool("save_note", { text: plan.detectedNoteText }, toolCtx);
            if (res.ok && res.data && typeof res.data === "object" && "id" in res.data) {
              rollbackNoteId = String((res.data as { id: string }).id);
            }
            await recordReceipt({ runId, agentId: agent.id, tool: "save_note", effect: "write", authorized: true, ok: res.ok, elapsedMs: res.elapsedMs, summary: res.summary });
            return res.summary;
          }
          const hits = searchMemories(params.memories, safePrompt, { limit: 4 });
          await recordReceipt({ runId, agentId: agent.id, tool: "memory_search", effect: "read", authorized: true, ok: true, elapsedMs: 2, summary: `Found ${hits.length} memory match(es).` });
          return hits.length
            ? `Relevant memories:\n${hits.map((h) => `- [${h.record.tier}] ${h.record.content} (score ${h.score})`).join("\n")}`
            : "No close local memory matches found.";
        }

        if (agent.role === "research") {
          const outputs: string[] = [];
          if (plan.isTimeQuery || plan.isBriefing) {
            const tRes = await executeTool("get_time_date", {}, toolCtx);
            await recordReceipt({ runId, agentId: agent.id, tool: "get_time_date", effect: "read", authorized: true, ok: tRes.ok, elapsedMs: tRes.elapsedMs, summary: tRes.summary });
            outputs.push(`Local time: ${tRes.summary}`);
          }
          const city = plan.detectedWeatherCity || (plan.isBriefing ? profile?.defaultCity || "" : "");
          if (city) {
            const wRes = await executeTool("weather_lookup", { city }, toolCtx);
            await recordReceipt({ runId, agentId: agent.id, tool: "weather_lookup", effect: "network", authorized: true, ok: wRes.ok, elapsedMs: wRes.elapsedMs, summary: wRes.summary });
            if (wRes.ok) outputs.push(`Live weather: ${wRes.summary}`);
          }
          if (plan.isNewsQuery || plan.isBriefing) {
            const topic = plan.detectedNewsTopic || profile?.newsTopic || "";
            const nRes = await executeTool("news_headlines", { topic }, toolCtx);
            await recordReceipt({ runId, agentId: agent.id, tool: "news_headlines", effect: "network", authorized: true, ok: nRes.ok, elapsedMs: nRes.elapsedMs, summary: nRes.summary });
            if (nRes.ok && nRes.data && typeof nRes.data === "object" && "items" in nRes.data) {
              const newsItems = ((nRes.data as { items: Array<{ title: string; url: string }> }).items || []).slice(0, 5);
              for (const ni of newsItems) if (ni.url) citations.push({ title: ni.title, url: ni.url });
              outputs.push(newsItems.length ? `Top headlines:\n${newsItems.map((i) => `- ${i.title}`).join("\n")}` : nRes.summary);
            } else {
              outputs.push(nRes.summary);
            }
          }
          if (outputs.length) return outputs.join("\n");
          const res = await executeTool("web_search", { query: safePrompt.replace(/^(search|research|look up|what is|who is)\s+/i, "") }, toolCtx);
          await recordReceipt({ runId, agentId: agent.id, tool: "web_search", effect: "network", authorized: true, ok: res.ok, elapsedMs: res.elapsedMs, summary: res.summary });
          if (res.ok && Array.isArray(res.data)) {
            const items = res.data as Array<{ title: string; snippet: string; url: string }>;
            for (const it of items) {
              if (it.url) citations.push({ title: it.title, url: it.url });
            }
            return items.length
              ? `Wikipedia results:\n${items.map((i) => `- ${i.title}: ${i.snippet || "No summary"} (${i.url})`).join("\n")}`
              : "No Wikipedia hits returned.";
          }
          return res.summary;
        }

        if (agent.role === "browser") {
          if (plan.isClipboardHistory) {
            const res = await executeTool("clipboard_history", { limit: 10 }, toolCtx);
            await recordReceipt({ runId, agentId: agent.id, tool: "clipboard_history", effect: "read", authorized: true, ok: res.ok, elapsedMs: res.elapsedMs, summary: res.summary });
            return res.summary;
          }
          if (plan.isEchoCheck) {
            const res = await executeTool("echo_check", { phrase: safePrompt.slice(0, 80) }, toolCtx);
            await recordReceipt({ runId, agentId: agent.id, tool: "echo_check", effect: "read", authorized: true, ok: res.ok, elapsedMs: res.elapsedMs, summary: res.summary });
            return res.summary;
          }
          if (plan.detectedUrl) {
            let allowed = true;
            if (params.settings.requireApprovalForNetwork) {
              updateStep(stepId, { status: "waiting_approval" });
              allowed = await params.requestApproval({
                title: "Approve Outbound HTTP Fetch",
                action: "http_fetch",
                effect: "network",
                agentId: agent.id,
                details: `Fetch URL: ${plan.detectedUrl}`,
                riskLevel: "low",
              });
            }
            if (!allowed) return "Outbound HTTP fetch declined by user.";
            const res = await executeTool("http_fetch", { url: plan.detectedUrl }, toolCtx);
            await recordReceipt({ runId, agentId: agent.id, tool: "http_fetch", effect: "network", authorized: true, ok: res.ok, elapsedMs: res.elapsedMs, summary: res.summary });
            return res.summary;
          }
          return "Browser agent ready (SSRF guard active; attach Desktop MCP for Playwright automation).";
        }

        if (agent.role === "reasoning" && scan.findings.length > 0) {
          return `Security scan detected ${scan.findings.length} finding(s), risk=${scan.riskScore}/100: ${scan.findings.map((f) => `${f.label} (${f.severity})`).join(", ")}.`;
        }

        if (agent.role === "writer" && /\b(calendar|meeting|invite)\b/i.test(safePrompt)) {
          const res = await executeTool("calendar_ics", { title: safePrompt.slice(0, 60) }, toolCtx);
          await recordReceipt({ runId, agentId: agent.id, tool: "calendar_ics", effect: "read", authorized: true, ok: res.ok, elapsedMs: res.elapsedMs, summary: res.summary });
          return res.summary;
        }

        return `${agent.name} standing by to contribute ${agent.capabilities.slice(0, 3).join(", ")}.`;
      };

      // Retry once with short backoff & strict per-specialist timeout
      let lastErr: unknown;
      for (let attempt = 1; attempt <= 2; attempt += 1) {
        if (params.signal?.aborted) {
          updateStep(stepId, { status: "cancelled", endedAt: Date.now(), outputSummary: "Cancelled by user." });
          return;
        }
        try {
          const output = await withTimeout(runSpecialist(), timeoutMs, agent.name);
          evidenceParts.push(`[${agent.name}] ${output}`);
          updateStep(stepId, {
            status: "done",
            endedAt: Date.now(),
            attempts: attempt,
            outputSummary: output.slice(0, 220),
          });
          params.onAgentStats(agent.id, true);
          const resultPayload = { output: output.slice(0, 300) };
          params.bus.publish({
            from: agent.id,
            to: "ayunex_coordinator",
            kind: "result",
            correlationId: runId,
            payload: resultPayload,
            signature: await signEnvelopePayload(resultPayload),
          });
          return;
        } catch (err) {
          lastErr = err;
          if (attempt < 2) await new Promise((r) => setTimeout(r, 200));
        }
      }
      const errMsg = lastErr instanceof Error ? lastErr.message : "Specialist error";
      updateStep(stepId, { status: "failed", endedAt: Date.now(), attempts: 2, error: errMsg, outputSummary: errMsg });
      params.onAgentStats(agent.id, false);
    }),
  );

  // Stage 2: Coordinator synthesis via Model Router
  const coordAgent = agentMap.get("ayunex_coordinator")!;
  const coordStepId = `stp-${crypto.randomUUID().slice(0, 6)}`;
  params.onActiveAgentChange(["ayunex_coordinator"]);
  pushStep({
    id: coordStepId,
    runId,
    agentId: coordAgent.id,
    agentName: coordAgent.name,
    role: coordAgent.role,
    status: "running",
    stage: 2,
    inputSummary: `Synthesizing ${stage1Steps.length} specialist output(s)`,
    outputSummary: "",
    startedAt: Date.now(),
    endedAt: 0,
    attempts: 1,
  });

  // In Cloud Mode (unless user explicitly opts into local Ollama), NEVER probe/call 127.0.0.1.
  const allowLocalProvider =
    params.settings.runtimeMode === "desktop" || params.settings.preferLocalOllama;
  const candidateProviders = allowLocalProvider
    ? params.providers
    : params.providers.filter((p) => !p.isLocal);

  const route = selectRoute(candidateProviders, params.apiKeys, {
    taskKind: plan.taskKind,
    defaultProviderId: params.settings.defaultProviderId,
    preferLocalOllama: allowLocalProvider && params.settings.preferLocalOllama,
    availableOllamaModels: params.availableOllamaModels,
  });

  const profileLines = [
    profile?.displayName ? `User name: ${profile.displayName}` : "",
    profile?.locale ? `Preferred locale: ${profile.locale}` : "",
    profile?.responseStyle ? `Response style: ${profile.responseStyle}` : "",
    profile?.defaultCity ? `Default city: ${profile.defaultCity}` : "",
    profile?.customInstructions ? `User instructions: ${profile.customInstructions.slice(0, 400)}` : "",
  ].filter(Boolean).join(" | ");

  const systemPrompt = [
    "You are AYUNEX — a concise, truthful, cloud-native multi-agent coordinator.",
    "Use ONLY verified evidence from the specialist outputs below. Never claim a side effect happened unless listed as saved/verified.",
    langInfo.language !== "en" ? `Language hint: respond naturally in ${langInfo.language === "hi" ? "Hindi" : "Hinglish/English"} matching the user.` : "",
    profileLines ? `Personalization: ${profileLines}` : "",
    scan.findings.length ? `Security Alert: input had DLP/risk findings (risk=${scan.riskScore}/100); never output raw secrets.` : "",
    evidenceParts.length ? `\nSpecialist Evidence:\n${evidenceParts.join("\n")}` : "",
  ].filter(Boolean).join("\n");

  const historyMsgs = (params.history || [])
    .slice(-6)
    .filter((m) => m.content.trim().length > 0)
    .map((m) => ({
      role: m.role,
      content: m.content.slice(0, 800),
    }));

  const llmMessages = [
    { role: "system" as const, content: systemPrompt },
    ...historyMsgs,
    { role: "user" as const, content: safePrompt },
  ];

  let completion = await routeWithFallback(
    route,
    params.apiKeys,
    llmMessages,
    {
      autoFallback: params.settings.autoFallback,
      maxTokens: params.settings.lowMemoryMode ? 512 : 1024,
      numCtx: params.settings.ollamaContextSize,
      dlpRedact: params.settings.dlpRedactionEnabled,
      onTelemetry: params.onTelemetry,
    },
  );

  // If no BYOK/local LLM answered and we're in Cloud Mode with server AI keys ready, use /api/chat.
  const shouldTryCloudApi =
    !completion.ok &&
    params.settings.runtimeMode === "cloud" &&
    params.cloudLlmReady !== false &&
    typeof fetch === "function";

  if (shouldTryCloudApi) {
    try {
      const tCloud = performance.now();
      const tier = params.settings.routingTier === "powerful" ? "powerful" : "cheap";
      const cr = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tier,
          messages: llmMessages,
        }),
        signal: AbortSignal.timeout(25_000),
      });
      if (cr.ok) {
        const cd = (await cr.json()) as { ok?: boolean; text?: string; provider?: string; model?: string; elapsedMs?: number };
        if (cd.ok && cd.text) {
          completion = {
            ok: true,
            text: cd.text,
            providerId: `cloud-${cd.provider || "api"}`,
            providerName: `AYUNEX Cloud (${cd.provider})`,
            model: cd.model || tier,
            latencyMs: cd.elapsedMs ?? Math.round(performance.now() - tCloud),
          };
        }
      }
    } catch {
      /* keep original error for transparent grounded fallback */
    }
  }

  let finalContent = completion.text;
  const expertSummary = expertEval.firedRules.slice(0, 2).map((r) => `\`${r.ruleId}\`: ${r.explanation}`).join(" · ");
  if (!completion.ok) {
    if (fastNativeMatched && evidenceParts.length) {
      // Real Fast-Native deterministic completion (works with ZERO API key!)
      const loc = localizedCopy(profile?.locale);
      finalContent = [
        `**${plan.isBriefing ? loc.briefingTitle : "Live Tool Execution Result"}**`,
        "",
        ...evidenceParts.map((p) => `- ${p}`),
        "",
        `_${loc.noProviderNote}${expertSummary ? ` | Expert rules: ${expertSummary}` : ""}_`,
      ].join("\n");
    } else {
      // Grounded fallback synthesis (never fabricates LLM output; reports exact tool evidence + provider status).
      const tip = params.settings.runtimeMode === "desktop"
        ? "_Tip: Start local Ollama (`http://127.0.0.1:11434`) with CORS enabled (`OLLAMA_ORIGINS=*`) or add a free Groq/Gemini BYOK key in Settings._"
        : "_Tip: Add a free Groq, Gemini, OpenAI, or Anthropic BYOK key in Settings (stored in tab RAM only) — or switch to Desktop Power Mode for local Ollama._";
      finalContent = [
        `**Grounded Agent Run (no LLM responded):** ${completion.error}`,
        "",
        evidenceParts.length ? "**Verified Specialist Outputs:**\n" + evidenceParts.map((p) => `- ${p}`).join("\n") : "",
        expertSummary ? `\n**Expert System Advisory:** ${expertSummary}` : "",
        "",
        tip,
      ].filter(Boolean).join("\n");
    }
  }

  const fastNativeOk = !completion.ok && fastNativeMatched && evidenceParts.length > 0;
  updateStep(coordStepId, {
    status: completion.ok || fastNativeOk ? "done" : "failed",
    endedAt: Date.now(),
    providerUsed: fastNativeOk ? "Fast-Native Engine" : completion.providerName,
    modelUsed: fastNativeOk ? "deterministic-tools" : completion.model,
    outputSummary: completion.ok || fastNativeOk ? finalContent.slice(0, 200) : completion.error || "No provider available",
    error: completion.ok || fastNativeOk ? undefined : completion.error,
  });
  params.onAgentStats(coordAgent.id, completion.ok || fastNativeOk);
  await recordReceipt({
    runId,
    agentId: coordAgent.id,
    tool: completion.ok ? `llm:${completion.providerId}` : fastNativeOk ? "fast-native:deterministic" : "llm:offline-synthesis",
    effect: "delegate",
    authorized: true,
    ok: completion.ok || fastNativeOk,
    elapsedMs: completion.latencyMs,
    summary: completion.ok ? `${completion.providerName} (${completion.model}) responded.` : fastNativeOk ? "Completed via Fast-Native deterministic tools (zero API key)." : (completion.error || "Fallback synthesis"),
  });

  params.onActiveAgentChange([]);
  const completedSteps = steps.filter((s) => s.status === "done").length;
  const failedSteps = steps.filter((s) => s.status === "failed").length;
  const confidenceScore = computeConfidenceScore({
    llmOk: completion.ok,
    completedSteps,
    failedSteps,
    citationsCount: citations.length,
    riskScore: scan.riskScore,
  });

  return {
    runId,
    content: finalContent,
    steps,
    citations,
    routedProvider: completion.ok ? completion.providerName : undefined,
    routedModel: completion.ok ? completion.model : undefined,
    latencyMs: Math.round(performance.now() - t0),
    confidenceScore,
    rollbackNoteId,
    securityScan: scan,
  };
}

export function applyAgentRunStat(agents: AgentDescriptor[], agentId: string, ok: boolean): AgentDescriptor[] {
  return agents.map((a) => {
    if (a.id !== agentId) return a;
    const runsCompleted = a.runsCompleted + (ok ? 1 : 0);
    const runsFailed = a.runsFailed + (ok ? 0 : 1);
    return {
      ...a,
      runsCompleted,
      runsFailed,
      trustScore: computeTrustScore(a.baseTrust, runsCompleted, runsFailed),
    };
  });
}
