import React from "react";
import { ShieldAlert } from "lucide-react";
import type { PendingApproval } from "../types/agentic";

interface ApprovalModalProps {
  approval: PendingApproval | null;
  onDecision: (approved: boolean) => void;
}

export const ApprovalModal: React.FC<ApprovalModalProps> = ({ approval, onDecision }) => {
  if (!approval) return null;
  const riskClass = approval.riskLevel === "high" ? "err" : approval.riskLevel === "medium" ? "warn" : "ok";
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="approval-title" aria-describedby="approval-desc">
      <div className="modal-card">
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
          <ShieldAlert size={22} color="var(--warn)" />
          <div style={{ flex: 1 }}>
            <h2 id="approval-title" style={{ margin: 0, fontSize: 16 }}>
              {approval.title}
            </h2>
            <div style={{ fontSize: 12, color: "var(--fg-muted)", display: "flex", gap: 6, alignItems: "center", marginTop: 2, flexWrap: "wrap" }}>
              <span>Human Approval Gate · {approval.effect}</span>
              <span className={`pill ${riskClass}`} style={{ fontSize: 10, padding: "0 6px" }}>
                risk: {approval.riskLevel.toUpperCase()}
              </span>
            </div>
          </div>
        </div>
        <div className="code-box" style={{ maxHeight: 160, marginBottom: 14 }}>
          {approval.details}
        </div>
        <div id="approval-desc" style={{ fontSize: 12, color: "var(--fg-muted)", marginBottom: 14 }}>
          Requested by agent <code>{approval.agentId}</code> for action <code>{approval.action}</code>.
          Denying cancels the side effect and logs an unauthorized receipt.
        </div>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
          <button type="button" className="btn danger" autoFocus onClick={() => onDecision(false)}>
            Deny Action
          </button>
          <button type="button" className="btn primary" onClick={() => onDecision(true)}>
            Approve & Execute
          </button>
        </div>
      </div>
    </div>
  );
};
