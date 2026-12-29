export type AgentRole =
  | "coordinator"
  | "planner"
  | "research"
  | "browser"
  | "vision"
  | "ocr"
  | "speech"
  | "memory"
  | "code"
  | "reasoning"
  | "writer";

export type ProviderType =
  | "ollama"
  | "gemini"
  | "groq"
  | "openai"
  | "anthropic"
  | "openrouter"
  | "deepseek"
  | "mistral"
  | "nvidia"
  | "qwen"
  | "glm"
  | "moonshot"
  | "minimax"
  | "custom";

export interface ProviderConfig {
  id: string;
  name: string;
  type: ProviderType;
  baseUrl: string;
  model: string;
  codingModel?: string;
  visionModel?: string;
  enabled: boolean;
  priority: number;
  isLocal: boolean;
  supportsVision: boolean;
  requiresKey: boolean;
}

export interface ProviderTelemetry {
  providerId: string;
  requests: number;
  successes: number;
  failures: number;
  avgLatencyMs: number;
  lastLatencyMs: number;
  lastError: string;
  lastStatus: "unknown" | "online" | "offline" | "error";
  lastCheckedAt: number;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  createdAt: number;
  agentTrace?: AgentRunStep[];
  routedProvider?: string;
  routedModel?: string;
  latencyMs?: number;
  citations?: Array<{ title: string; url: string }>;
  securityScan?: SecurityScanResult;
  confidenceScore?: number; // 0..100 grounded confidence
  rollbackNoteId?: string;
}

export interface SecurityScanResult {
  safe: boolean;
  riskScore: number; // 0..100
  redactedText: string;
  findings: Array<{
    kind: "secret" | "pii" | "prompt_injection" | "base64_evasion" | "ssrf";
    severity: "low" | "medium" | "high" | "critical";
    label: string;
  }>;
}

export interface ExecutionReceipt {
  id: string;
  prevHash: string;
  chainHash: string;
  runId: string;
  agentId: string;
  tool: string;
  effect: "read" | "write" | "network" | "delegate";
  authorized: boolean;
  ok: boolean;
  elapsedMs: number;
  summary: string;
  at: number;
}

export interface AgentIdentity {
  agentId: string;
  role: AgentRole;
  displayName: string;
  publicKeyFingerprint: string;
  algorithm: "ECDSA-P256" | "SHA256-DERIVED";
  createdAt: number;
}

export type PermissionScope =
  | "read:memory"
  | "write:memory"
  | "read:notes"
  | "write:notes"
  | "network:public"
  | "network:local"
  | "clipboard:read"
  | "clipboard:write"
  | "media:camera"
  | "media:mic"
  | "filesystem:read"
  | "mcp:call"
  | "a2a:delegate";

export interface AgentDescriptor {
  id: string;
  role: AgentRole;
  name: string;
  description: string;
  instructions: string;
  capabilities: string[];
  permissions: PermissionScope[];
  tools: string[];
  trustScore: number; // 0..1
  baseTrust: number;
  runsCompleted: number;
  runsFailed: number;
  color: string;
  position: { x: number; y: number };
}

export interface AgentMessageEnvelope {
  id: string;
  from: string;
  to: string;
  kind: "task" | "result" | "error" | "delegate" | "event";
  payload: Record<string, unknown>;
  correlationId: string;
  timestamp: number;
  signature?: string;
}

export interface AgentRunStep {
  id: string;
  runId: string;
  agentId: string;
  agentName: string;
  role: AgentRole;
  status: "queued" | "running" | "waiting_approval" | "done" | "failed" | "skipped" | "cancelled";
  stage: number; // parallel DAG stage index
  inputSummary: string;
  outputSummary: string;
  startedAt: number;
  endedAt: number;
  attempts: number;
  providerUsed?: string;
  modelUsed?: string;
  error?: string;
}

export interface WorkflowRecord {
  id: string;
  name: string;
  prompt: string;
  agentsUsed: string[];
  lastRunAt: number;
  lastConfidence: number;
  runCount: number;
}

export interface PluginRunStat {
  pluginId: string;
  runs: number;
  failures: number;
  timeouts: number;
  avgMs: number;
  lastStatus: "ok" | "error" | "timeout";
}

export interface PendingApproval {
  id: string;
  title: string;
  action: string;
  effect: "write" | "irreversible" | "network" | "mcp" | "a2a";
  agentId: string;
  details: string;
  riskLevel: "low" | "medium" | "high";
  createdAt: number;
  resolve: (approved: boolean) => void;
}

export type MemoryTier = "conversation" | "task" | "knowledge" | "long_term";

export interface MemoryRecord {
  id: string;
  tier: MemoryTier;
  content: string;
  tags: string[];
  importance: number; // 0..1
  accessCount: number;
  createdAt: number;
  lastAccessedAt: number;
  vector: Record<string, number>; // sparse TF vector (low RAM!)
  source?: string;
}

export interface GraphEdge {
  id: string;
  source: string;
  relation: string;
  target: string;
  weight: number;
  createdAt: number;
}

export interface SessionNote {
  id: string;
  text: string;
  createdAt: number;
}

export interface ToolDefinition {
  name: string;
  label: string;
  category: "core" | "web" | "media" | "document" | "system" | "interop";
  effect: "read" | "write" | "network";
  irreversible?: boolean;
  permission: PermissionScope;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface ToolResult {
  ok: boolean;
  tool: string;
  data: unknown;
  summary: string;
  elapsedMs: number;
  error?: string;
}

export interface PluginManifest {
  id: string;
  name: string;
  version: string;
  description: string;
  author: string;
  permissions: Array<"compute" | "format">;
  entryCode: string; // JavaScript executed inside isolated Blob Web Worker
  enabled: boolean;
  builtin?: boolean;
  updatedAt: number;
}

export type RuntimeMode = "cloud" | "private" | "desktop";
export type RoutingTier = "cheap" | "balanced" | "powerful" | "private";

export interface PermissionFlags {
  files: boolean;
  camera: boolean;
  microphone: boolean;
  automation: boolean;
  network: boolean;
  memory?: boolean;
}

export interface AuditLogEntry {
  id: string;
  event: string;
  category: "auth" | "privacy" | "permission" | "tool" | "network";
  severity: "info" | "warn" | "critical";
  at: number;
}

export interface UserProfile {
  displayName: string;
  locale: "en-US" | "en-IN" | "hi-IN";
  defaultCity: string;
  newsTopic: string;
  responseStyle: "concise" | "detailed" | "technical";
  customInstructions: string;
}

export interface AppSettings {
  darkMode: boolean;
  runtimeMode: RuntimeMode;
  routingTier: RoutingTier;
  permissions: PermissionFlags;
  defaultProviderId: string;
  preferLocalOllama: boolean;
  autoFallback: boolean;
  lowMemoryMode: boolean;
  requireApprovalForWrites: boolean;
  requireApprovalForNetwork: boolean;
  dlpRedactionEnabled: boolean;
  mcpBridgeUrl: string;
  mcpBridgeToken: string; // session memory only
  ollamaContextSize: number;
  maxParallelAgents: number;
  speechLang: string;
  ttsEnabled: boolean;
  profile?: UserProfile;
}

export interface AgentManifest {
  version: number;
  spec?: string;
  networks: Array<{
    name: string;
    front_man: string;
    hocon: string;
    agent_card?: string;
    description?: string;
  }>;
  llm_router?: {
    base_url: string;
    model: string;
    publisher_funded: boolean;
    mock: boolean;
    supported_providers?: string[];
  };
  peer_policy?: {
    mode: string;
    require_https?: boolean;
    allow_loopback?: boolean;
    allowed_peers: string[];
  };
  actions?: {
    agentTools: string[];
    definitions?: Array<{
      name: string;
      effect: string;
      irreversible?: boolean;
      description: string;
      input_schema?: Record<string, unknown>;
    }>;
  };
}

export interface A2AAgentCard {
  name: string;
  description: string;
  url: string;
  version: string;
  protocolVersion: string;
  capabilities: Record<string, boolean>;
  skills: Array<{ id: string; name: string; description: string; tags?: string[] }>;
}

export type ActiveView =
  | "command"
  | "vision"
  | "voice"
  | "browser"
  | "graph"
  | "timeline"
  | "router"
  | "memory"
  | "tools"
  | "discovery"
  | "privacy"
  | "settings";
