import React, { useState } from "react";
import { CheckCircle2, Play, ShieldCheck, XCircle } from "lucide-react";
import { verifyReceiptChain } from "../core/security";
import type { AgentDescriptor, AgentMessageEnvelope, ExecutionReceipt, WorkflowRecord } from "../types/agentic";

interface TimelineViewProps {
  receipts: ExecutionReceipt[];
  messages: AgentMessageEnvelope[];
  agents: AgentDescriptor[];
  workflows: WorkflowRecord[];
  onReplayWorkflow: (prompt: string) => void;
}

export const TimelineView: React.FC<TimelineViewProps> = ({
  receipts,
  messages,
  agents,
  workflows,
  onReplayWorkflow,
}) => {
  const [chainStatus, setChainStatus] = useState<{ checked: boolean; valid: boolean; msg: string } | null>(null);

  const verify = async () => {
    const res = await verifyReceiptChain(receipts);
    setChainStatus({
      checked: true,
      valid: res.valid,
      msg: res.valid
        ? `Chain verified intact across ${res.checked} receipt(s).`
        : `Tamper detected at receipt ${res.brokenAt}!`,
    });
  };

  return (
    <div className="view-scroll">
      <div className="view-header">
        <div>
          <h1 className="view-title">Execution Timeline & Receipt Ledger</h1>
          <p className="view-desc">
            Every tool invocation, delegation, and LLM call emits a SHA-256 hash-chained receipt.
          </p>
        </div>
        <button type="button" className="btn primary" onClick={verify} disabled={!receipts.length}>
          <ShieldCheck size={15} /> Verify SHA-256 Chain
        </button>
      </div>

      {chainStatus && (
        <div className={`card`} style={{ borderColor: chainStatus.valid ? "var(--ok)" : "var(--err)" }}>
          <strong style={{ color: chainStatus.valid ? "var(--ok)" : "var(--err)" }}>
            {chainStatus.valid ? "Integrity Verified" : "Integrity Warning"}:
          </strong>{" "}
          {chainStatus.msg}
        </div>
      )}

      <div className="grid-4">
        <div className="card">
          <div className="kpi-value">{receipts.length}</div>
          <div className="kpi-label">Total Receipts</div>
        </div>
        <div className="card">
          <div className="kpi-value">{receipts.filter((r) => r.ok).length}</div>
          <div className="kpi-label">Succeeded</div>
        </div>
        <div className="card">
          <div className="kpi-value">{receipts.filter((r) => !r.authorized).length}</div>
          <div className="kpi-label">Blocked by Gate</div>
        </div>
        <div className="card">
          <div className="kpi-value">{messages.length}</div>
          <div className="kpi-label">Cross-Agent Messages</div>
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <h2 style={{ margin: "0 0 12px", fontSize: 15 }}>Recorded Workflows & Execution Replay</h2>
          {workflows.length === 0 ? (
            <p style={{ color: "var(--fg-muted)", fontSize: 13, margin: 0 }}>
              Every command automatically records a replayable workflow entry here.
            </p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {workflows.slice(0, 10).map((wf) => (
                <div key={wf.id} className="status-card">
                  <div className="status-row">
                    <strong style={{ fontSize: 12.5 }}>{wf.name}</strong>
                    <button
                      type="button"
                      className="btn sm primary"
                      onClick={() => onReplayWorkflow(wf.prompt)}
                    >
                      <Play size={11} /> Replay
                    </button>
                  </div>
                  <div style={{ fontSize: 11.5, color: "var(--fg-muted)" }}>
                    Runs: {wf.runCount} · Conf: {wf.lastConfidence}% · Agents: {wf.agentsUsed.join(", ")}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card">
          <h2 style={{ margin: "0 0 12px", fontSize: 15 }}>Agent Reputation Leaderboard</h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {[...agents]
              .sort((a, b) => b.trustScore - a.trustScore)
              .slice(0, 8)
              .map((a) => (
                <div key={a.id} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12 }}>
                  <span style={{ width: 88, color: a.color, fontWeight: 600 }}>{a.name}</span>
                  <div style={{ flex: 1, height: 7, background: "var(--bg-elevated)", borderRadius: 99, overflow: "hidden" }}>
                    <div style={{ width: `${Math.round(a.trustScore * 100)}%`, height: "100%", background: a.color }} />
                  </div>
                  <span style={{ width: 42, textAlign: "right", color: "var(--fg-muted)" }}>
                    {(a.trustScore * 100).toFixed(0)}%
                  </span>
                </div>
              ))}
          </div>
        </div>
      </div>

      <div className="card">
        <h2 style={{ margin: "0 0 12px", fontSize: 15 }}>Tamper-Evident Receipts</h2>
        {receipts.length === 0 ? (
          <p style={{ color: "var(--fg-muted)", fontSize: 13.5, margin: 0 }}>
            Run a prompt in Command Center or execute a tool to generate receipts.
          </p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {receipts.slice(0, 40).map((r) => (
              <div key={r.id} className="status-card" style={{ gap: 4 }}>
                <div className="status-row">
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    {r.ok ? <CheckCircle2 size={14} color="var(--ok)" /> : <XCircle size={14} color="var(--err)" />}
                    <strong>{r.tool}</strong>
                    <span className="pill">{r.agentId}</span>
                    <span className="pill accent">{r.effect}</span>
                    {!r.authorized && <span className="pill err">denied</span>}
                  </div>
                  <span style={{ color: "var(--fg-muted)", fontSize: 11.5 }}>
                    {r.elapsedMs}ms · {new Date(r.at).toLocaleTimeString()}
                  </span>
                </div>
                <div style={{ fontSize: 12.5 }}>{r.summary}</div>
                <div style={{ fontFamily: "var(--mono)", fontSize: 10.5, color: "var(--fg-subtle)" }}>
                  hash={r.chainHash} ← prev={r.prevHash}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card">
        <h2 style={{ margin: "0 0 12px", fontSize: 15 }}>Cross-Agent Message Bus (sly_data stripped)</h2>
        {messages.length === 0 ? (
          <p style={{ color: "var(--fg-muted)", fontSize: 13.5, margin: 0 }}>No inter-agent envelopes yet.</p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {messages.slice(0, 20).map((m) => (
              <div key={m.id} className="status-card">
                <div className="status-row">
                  <span>
                    <code>{m.from}</code> → <code>{m.to}</code> <span className="pill">{m.kind}</span>
                  </span>
                  <span style={{ fontSize: 11, color: "var(--fg-subtle)" }}>
                    {new Date(m.timestamp).toLocaleTimeString()}
                  </span>
                </div>
                <div style={{ fontSize: 12, color: "var(--fg-muted)" }}>{JSON.stringify(m.payload).slice(0, 180)}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
