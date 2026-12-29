import React, { useEffect, useState } from "react";
import { Cloud, CreditCard, Download, EyeOff, FileLock2, Laptop, Lock, ShieldCheck, Trash2, Upload, UserCheck, UserPlus } from "lucide-react";
import {
  createVaultAccount,
  decryptEncryptedFile,
  deleteEncryptedFile,
  deleteVaultAccount,
  listEncryptedFiles,
  listVaultAccounts,
  saveEncryptedFile,
  signInVaultAccount,
  type EncryptedFileRecord,
  type VaultSession,
} from "../core/cloudVault";
import { SAAS_PLANS, checkQuota } from "../core/plans";
import { dbExportAll } from "../core/storage";
import type { AppSettings, AuditLogEntry, PermissionFlags, RuntimeMode } from "../types/agentic";

interface PrivacyDashboardViewProps {
  settings: AppSettings;
  session: VaultSession | null;
  auditLog: AuditLogEntry[];
  cloudHealth: { ok: boolean; cloudLlmReady: boolean; configuredServerProviders: string[]; databaseConnected: boolean } | null;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onSessionChange: (session: VaultSession | null) => void;
  onDeleteMemoriesOnly: () => void;
  onWipeAll: () => void;
  onAudit: (event: string, category: AuditLogEntry["category"], severity?: AuditLogEntry["severity"]) => void;
}

export const PrivacyDashboardView: React.FC<PrivacyDashboardViewProps> = ({
  settings,
  session,
  auditLog,
  cloudHealth,
  onUpdateSettings,
  onSessionChange,
  onDeleteMemoriesOnly,
  onWipeAll,
  onAudit,
}) => {
  const [accounts, setAccounts] = useState<Array<{ id: string; email: string; displayName: string; createdAt: number }>>([]);
  const [authMode, setAuthMode] = useState<"signup" | "signin">("signup");
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [authMsg, setAuthMsg] = useState("");
  const [authErr, setAuthErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [authStatus, setAuthStatus] = useState<{
    methods?: { googleOAuth: boolean; emailOtp: boolean; jwtSessions: boolean };
    missingEnvHints?: string[];
  } | null>(null);
  const [stripeConfigured, setStripeConfigured] = useState(false);
  const [files, setFiles] = useState<Array<Omit<EncryptedFileRecord, "cipherB64">>>([]);
  const [filePerm, setFilePerm] = useState<"private" | "workspace">("private");
  const [fileTtlHours, setFileTtlHours] = useState<number>(24);
  const [fileMsg, setFileMsg] = useState("");
  const [decryptedPreview, setDecryptedPreview] = useState("");

  const refreshAccounts = async () => {
    setAccounts(await listVaultAccounts());
  };

  useEffect(() => {
    fetch("/api/auth?action=status", { signal: AbortSignal.timeout(3000) })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d?.ok) setAuthStatus(d); })
      .catch(() => {});
    fetch("/api/billing", { signal: AbortSignal.timeout(3000) })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d?.ok) setStripeConfigured(Boolean(d.stripeConfigured)); })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (session) {
      void listEncryptedFiles(session.account.id).then(setFiles);
    } else {
      setFiles([]);
      setDecryptedPreview("");
    }
  }, [session]);

  const handleEncryptedUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !session) return;
    e.target.value = "";
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const meta = await saveEncryptedFile(session, {
          name: file.name,
          mimeType: file.type || "text/plain",
          contentText: String(reader.result || ""),
          permission: filePerm,
          ttlHours: fileTtlHours > 0 ? fileTtlHours : null,
        });
        setFiles((prev) => [meta, ...prev]);
        setFileMsg(`Encrypted & stored "${meta.name}" (AES-256-GCM, scope=${meta.permission}).`);
        onAudit(`Uploaded encrypted file "${meta.name}"`, "privacy");
      } catch (err) {
        setFileMsg(err instanceof Error ? err.message : "Upload failed.");
      }
    };
    reader.readAsText(file);
  };

  const quota = checkQuota("free", auditLog.length);

  useEffect(() => {
    void refreshAccounts();
  }, [session]);

  const setMode = (mode: RuntimeMode) => {
    onUpdateSettings({
      runtimeMode: mode,
      preferLocalOllama: mode === "desktop",
      routingTier: mode === "private" || mode === "desktop" ? "private" : settings.routingTier,
    });
    onAudit(`Switched runtime mode to ${mode}`, "privacy");
  };

  const togglePerm = (key: keyof PermissionFlags) => {
    const next = !settings.permissions[key];
    onUpdateSettings({ permissions: { ...settings.permissions, [key]: next } });
    onAudit(`Permission "${key}" set to ${next ? "allowed" : "blocked"}`, "permission");
  };

  const submitAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setAuthErr("");
    setAuthMsg("");
    try {
      const s = authMode === "signup"
        ? await createVaultAccount({ email, displayName, password })
        : await signInVaultAccount(email, password);
      onSessionChange(s);
      setPassword("");
      setAuthMsg(`${authMode === "signup" ? "Created" : "Unlocked"} AES-256-GCM vault for ${s.account.email}.`);
      onAudit(`${authMode === "signup" ? "Account created" : "Account unlocked"} (${s.account.id})`, "auth");
      await refreshAccounts();
    } catch (err) {
      setAuthErr(err instanceof Error ? err.message : "Authentication error.");
      onAudit(`Auth ${authMode} failed`, "auth", "warn");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteCurrentAccount = async () => {
    if (!session) return;
    const id = session.account.id;
    await deleteVaultAccount(id);
    onSessionChange(null);
    setAuthMsg("Account and encrypted vault deleted permanently from this device.");
    onAudit(`Account deleted (${id})`, "privacy", "warn");
    await refreshAccounts();
  };

  const handleExport = async () => {
    const dump = await dbExportAll();
    const blob = new Blob([JSON.stringify(dump, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ayunex-privacy-export-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onAudit("Exported user data bundle", "privacy");
  };

  return (
    <div className="view-scroll">
      <div className="view-header">
        <div>
          <h1 className="view-title">Privacy, Account & Security Center</h1>
          <p className="view-desc">
            Zero-trust controls, AES-256-GCM encrypted user isolation, runtime mode switching, explicit permissions, and live audit logging.
          </p>
        </div>
        <span className={`pill ${settings.runtimeMode === "private" ? "warn" : "ok"}`}>
          <ShieldCheck size={12} /> {settings.runtimeMode.toUpperCase()} MODE
        </span>
      </div>

      {/* Security Center Trust Dashboard */}
      <div className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div className="status-row" style={{ flexWrap: "wrap" }}>
          <h2 style={{ margin: 0, fontSize: 15, display: "flex", alignItems: "center", gap: 7 }}>
            <ShieldCheck size={15} color="var(--ok)" /> Security Center — Live Trust Posture
          </h2>
          <span className="pill ok">Zero-Trust Active</span>
        </div>
        <div className="grid-3">
          {[
            { name: "SSRF Defense", status: "ACTIVE", ok: true, detail: "Blocks private LAN, CGNAT, IPv6 ULA, hex IPs & redirects" },
            { name: "DLP & Injection Guard", status: settings.dlpRedactionEnabled ? "ACTIVE" : "PAUSED", ok: settings.dlpRedactionEnabled, detail: "Redacts API keys/PII & flags Base64 evasion" },
            { name: "Strict CSP", status: "ACTIVE", ok: true, detail: "Zero unsafe-eval; isolated WASM OCR only" },
            { name: "Vault Encryption", status: "AES-256-GCM", ok: true, detail: "PBKDF2 120,000 rounds via Web Crypto API" },
            { name: "Plugin Sandbox", status: "ISOLATED", ok: true, detail: "Blob Web Workers with zero DOM/cookie access" },
            { name: "Approval Gates", status: settings.requireApprovalForWrites ? "ENFORCED" : "OPTIONAL", ok: settings.requireApprovalForWrites, detail: "Human consent required before writes & host actions" },
          ].map((ctl) => (
            <div key={ctl.name} className="status-card" style={{ gap: 4 }}>
              <div className="status-row">
                <strong style={{ fontSize: 12.5 }}>{ctl.name}</strong>
                <span className={`pill ${ctl.ok ? "ok" : "warn"}`} style={{ fontSize: 9.5, padding: "1px 6px" }}>{ctl.status}</span>
              </div>
              <span style={{ fontSize: 11.5, color: "var(--fg-muted)", lineHeight: 1.45 }}>{ctl.detail}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Runtime Mode Selector */}
      <div className="grid-3">
        {[
          {
            id: "cloud" as const,
            title: "Cloud Mode (Default)",
            icon: Cloud,
            desc: "Zero software install required. Uses AYUNEX Cloud APIs (/api/search, /api/browse, /api/chat) + encrypted browser vault.",
          },
          {
            id: "private" as const,
            title: "Private Ephemeral Mode",
            icon: EyeOff,
            desc: "Zero persistence: chats, memories, workflows, and receipts remain in tab RAM only and vanish when you close the tab.",
          },
          {
            id: "desktop" as const,
            title: "Advanced Desktop Mode",
            icon: Laptop,
            desc: "Optional Local Runtime connecting AYUNEX Desktop Extension (Whisper, Tesseract, Playwright) and local Ollama.",
          },
        ].map(({ id, title, icon: Icon, desc }) => (
          <button
            key={id}
            type="button"
            className="card"
            onClick={() => setMode(id)}
            style={{
              textAlign: "left",
              cursor: "pointer",
              borderColor: settings.runtimeMode === id ? "var(--accent)" : undefined,
              background: settings.runtimeMode === id ? "linear-gradient(135deg, rgba(56,189,248,0.14), rgba(129,140,248,0.08))" : undefined,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
              <Icon size={17} color={settings.runtimeMode === id ? "var(--accent)" : "var(--fg-muted)"} />
              <strong style={{ fontSize: 14, color: "var(--fg)" }}>{title}</strong>
            </div>
            <div style={{ fontSize: 12.5, color: "var(--fg-muted)", lineHeight: 1.5 }}>{desc}</div>
          </button>
        ))}
      </div>

      <div className="grid-2">
        {/* AES-256-GCM Encrypted Account Vault */}
        <div className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div className="status-row">
            <h2 style={{ margin: 0, fontSize: 15, display: "flex", alignItems: "center", gap: 7 }}>
              <Lock size={15} color="var(--ok)" /> Zero-Trust Account Vault (AES-256-GCM)
            </h2>
            <span className="pill ok">PBKDF2 120k</span>
          </div>

          {session ? (
            <div className="status-card" style={{ gap: 8 }}>
              <div className="status-row">
                <div>
                  <strong style={{ fontSize: 14 }}>{session.account.displayName}</strong>
                  <div style={{ fontSize: 12, color: "var(--fg-muted)" }}>{session.account.email}</div>
                </div>
                <span className="pill ok"><UserCheck size={11} /> Unlocked</span>
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button type="button" className="btn sm" onClick={() => { onSessionChange(null); onAudit("Signed out of encrypted vault", "auth"); }}>
                  Sign Out
                </button>
                <button type="button" className="btn sm danger" onClick={handleDeleteCurrentAccount}>
                  <Trash2 size={12} /> Delete Account
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={submitAuth} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div className="chip-row">
                <button type="button" className="chip" style={{ borderColor: authMode === "signup" ? "var(--accent)" : undefined }} onClick={() => setAuthMode("signup")}>
                  Create Account
                </button>
                <button type="button" className="chip" style={{ borderColor: authMode === "signin" ? "var(--accent)" : undefined }} onClick={() => setAuthMode("signin")}>
                  Sign In ({accounts.length})
                </button>
              </div>
              {authMode === "signup" && (
                <input className="input" placeholder="Display name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
              )}
              <input className="input" type="email" required placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
              <input className="input" type="password" required minLength={8} placeholder="Password (min 8 chars — derives AES-256 key)" value={password} onChange={(e) => setPassword(e.target.value)} />
              <button type="submit" className="btn primary" disabled={busy}>
                <UserPlus size={14} /> {busy ? "Deriving AES-256 key…" : authMode === "signup" ? "Create Encrypted Account" : "Unlock Vault"}
              </button>
            </form>
          )}
          {authMsg && <div style={{ fontSize: 12, color: "var(--ok)" }}>{authMsg}</div>}
          {authErr && <div style={{ fontSize: 12, color: "var(--err)" }}>{authErr}</div>}
          <div style={{ fontSize: 11.5, color: "var(--fg-subtle)" }}>
            <strong>Guest Mode active</strong> — no account needed to use AYUNEX. Create a Free encrypted account for isolated vault & encrypted files.
            Encryption happens locally via Web Crypto API. Server DB sync: {cloudHealth?.databaseConnected ? "Connected" : "Local encrypted vault active (set DATABASE_URL to enable cloud Postgres sync)"}.
          </div>
          {authStatus?.methods && (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", paddingTop: 6, borderTop: "1px solid var(--border)" }}>
              <span className={`pill ${authStatus.methods.googleOAuth ? "ok" : "warn"}`} style={{ fontSize: 10.5 }}>
                Google OAuth: {authStatus.methods.googleOAuth ? "Live" : "Env Needed"}
              </span>
              <span className={`pill ${authStatus.methods.emailOtp ? "ok" : "warn"}`} style={{ fontSize: 10.5 }}>
                Email OTP: {authStatus.methods.emailOtp ? "Live" : "Env Needed"}
              </span>
              <span className={`pill ${authStatus.methods.jwtSessions ? "ok" : "warn"}`} style={{ fontSize: 10.5 }}>
                JWT Sessions: {authStatus.methods.jwtSessions ? "Live" : "Env Needed"}
              </span>
            </div>
          )}
        </div>

        {/* Permission Matrix & Data Controls */}
        <div className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <h2 style={{ margin: 0, fontSize: 15 }}>Explicit Permissions & Data Rights</h2>
          {(
            [
              ["files", "Read uploaded files & PDFs"],
              ["camera", "Camera / Vision input access"],
              ["microphone", "Microphone / Voice STT access"],
              ["automation", "Browser & task automation"],
              ["network", "Outbound web & API lookups"],
              ["memory", "Personal long-term memory"],
            ] as Array<[keyof PermissionFlags, string]>
          ).map(([key, label]) => (
            <label key={key} className="status-row" style={{ fontSize: 13 }}>
              <span>{label}</span>
              <input type="checkbox" checked={settings.permissions[key] ?? true} onChange={() => togglePerm(key)} />
            </label>
          ))}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", paddingTop: 8, borderTop: "1px solid var(--border)" }}>
            <button type="button" className="btn sm" onClick={handleExport}>
              <Download size={12} /> Export Data
            </button>
            <button type="button" className="btn sm danger" onClick={() => { onDeleteMemoriesOnly(); onAudit("Deleted all memories", "privacy", "warn"); }}>
              Delete Memory
            </button>
            <button type="button" className="btn sm danger" onClick={() => { onWipeAll(); onAudit("Wiped all local workspace data", "privacy", "critical"); }}>
              Wipe Everything
            </button>
          </div>
        </div>
      </div>

      {/* Encrypted Cloud File System (Permissions + Auto-Deletion TTL) */}
      <div className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div className="status-row" style={{ flexWrap: "wrap" }}>
          <h2 style={{ margin: 0, fontSize: 15, display: "flex", alignItems: "center", gap: 7 }}>
            <FileLock2 size={15} color="var(--accent-3)" /> Encrypted File Vault ({files.length} files)
          </h2>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            <select className="select" style={{ width: 115, padding: "4px 8px", fontSize: 12 }} value={filePerm} onChange={(e) => setFilePerm(e.target.value as "private" | "workspace")} aria-label="File permission">
              <option value="private">Private</option>
              <option value="workspace">Workspace</option>
            </select>
            <select className="select" style={{ width: 125, padding: "4px 8px", fontSize: 12 }} value={fileTtlHours} onChange={(e) => setFileTtlHours(Number(e.target.value))} aria-label="Auto-delete timer">
              <option value={1}>Auto-del: 1h</option>
              <option value={24}>Auto-del: 24h</option>
              <option value={168}>Auto-del: 7d</option>
              <option value={720}>Auto-del: 30d</option>
              <option value={0}>Keep forever</option>
            </select>
            <label className="btn sm primary" style={{ cursor: session ? "pointer" : "not-allowed", opacity: session ? 1 : 0.55 }}>
              <Upload size={12} /> Encrypt & Upload
              <input type="file" hidden disabled={!session} accept=".txt,.md,.json,.csv,.js,.ts,.py,.html" onChange={handleEncryptedUpload} />
            </label>
          </div>
        </div>
        {!session ? (
          <div style={{ fontSize: 12.5, color: "var(--fg-muted)" }}>Create or unlock your AES-256-GCM account above to store encrypted files with auto-deletion timers.</div>
        ) : files.length === 0 ? (
          <div style={{ fontSize: 12.5, color: "var(--fg-muted)" }}>No encrypted files stored yet.</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {files.map((f) => (
              <div key={f.id} className="status-card" style={{ padding: "7px 10px" }}>
                <div className="status-row" style={{ flexWrap: "wrap" }}>
                  <span style={{ fontSize: 12.5 }}>
                    <strong>{f.name}</strong> · {f.byteSize}B · <span className="pill accent" style={{ fontSize: 10 }}>{f.permission}</span>
                    {f.autoDeleteAt && <span className="pill warn" style={{ fontSize: 10, marginLeft: 5 }}>exp {new Date(f.autoDeleteAt).toLocaleString()}</span>}
                  </span>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button type="button" className="btn sm" onClick={async () => setDecryptedPreview(await decryptEncryptedFile(session, f.id))}>Decrypt</button>
                    <button type="button" className="btn sm danger" onClick={async () => { await deleteEncryptedFile(session.account.id, f.id); setFiles((prev) => prev.filter((x) => x.id !== f.id)); onAudit(`Deleted encrypted file "${f.name}"`, "privacy"); }}>
                      <Trash2 size={11} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
        {fileMsg && <div style={{ fontSize: 12, color: "var(--ok)" }}>{fileMsg}</div>}
        {decryptedPreview && <div className="code-box" style={{ maxHeight: 150 }}>{decryptedPreview.slice(0, 2000)}</div>}
      </div>

      {/* Billing-Ready Plans & Usage */}
      <div className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div className="status-row" style={{ flexWrap: "wrap" }}>
          <h2 style={{ margin: 0, fontSize: 15, display: "flex", alignItems: "center", gap: 7 }}>
            <CreditCard size={15} color="var(--accent)" /> Plans & Usage Limits
          </h2>
          <span className={`pill ${stripeConfigured ? "ok" : "warn"}`}>
            Current: FREE ({quota.remaining}/{quota.limit} left) · Stripe: {stripeConfigured ? "Ready" : "Env Needed"}
          </span>
        </div>
        <div className="grid-2">
          <div className="status-card" style={{ gap: 6, borderColor: !session ? "var(--accent)" : undefined }}>
            <div className="status-row">
              <strong>Guest</strong>
              <span style={{ fontWeight: 700 }}>$0/mo</span>
            </div>
            <div style={{ fontSize: 11.5, color: "var(--fg-muted)" }}>
              No sign-up · Browser runtime · Live tools
            </div>
            <ul style={{ margin: 0, paddingLeft: 16, fontSize: 11.5, color: "var(--fg-muted)", lineHeight: 1.5 }}>
              <li>Zero-install Cloud Mode immediately</li>
              <li>Browser WASM OCR & Voice STT/TTS</li>
              <li>Fast-Native Briefing, Search & Browse</li>
            </ul>
          </div>
          {SAAS_PLANS.map((p) => (
            <div key={p.id} className="status-card" style={{ gap: 6, borderColor: session && p.id === "free" ? "var(--accent)" : undefined }}>
              <div className="status-row">
                <strong>{p.name}</strong>
                <span style={{ fontWeight: 700 }}>{p.priceMonthlyUsd === null ? "Custom" : `$${p.priceMonthlyUsd}/mo`}</span>
              </div>
              <div style={{ fontSize: 11.5, color: "var(--fg-muted)" }}>
                {p.monthlyAgentRuns.toLocaleString()} runs/mo · {p.maxEncryptedFiles} files ({p.maxFileSizeMb} MB max)
              </div>
              <ul style={{ margin: 0, paddingLeft: 16, fontSize: 11.5, color: "var(--fg-muted)", lineHeight: 1.5 }}>
                {p.features.slice(0, 3).map((feat) => <li key={feat}>{feat}</li>)}
              </ul>
            </div>
          ))}
        </div>
      </div>

      {/* Data Transparency Matrix */}
      <div className="card">
        <h2 style={{ margin: "0 0 10px", fontSize: 15 }}>Data Transparency: What, Where & Who Can Access</h2>
        <div className="grid-3">
          <div className="status-card" style={{ gap: 4 }}>
            <strong style={{ fontSize: 12.5 }}>What is stored</strong>
            <span style={{ fontSize: 12, color: "var(--fg-muted)" }}>
              Chats, memories, workflows, notes, receipts, and encrypted files (nothing in Private Ephemeral Mode).
            </span>
          </div>
          <div className="status-card" style={{ gap: 4 }}>
            <strong style={{ fontSize: 12.5 }}>Where it is stored</strong>
            <span style={{ fontSize: 12, color: "var(--fg-muted)" }}>
              Encrypted in your browser IndexedDB (AES-256-GCM). BYOK keys remain in tab RAM only — never sent to AYUNEX servers.
            </span>
          </div>
          <div className="status-card" style={{ gap: 4 }}>
            <strong style={{ fontSize: 12.5 }}>Who can access</strong>
            <span style={{ fontSize: 12, color: "var(--fg-muted)" }}>
              Only you. Zero hidden tracking, zero model training on user data, and instant Delete Account / Export Data controls.
            </span>
          </div>
        </div>
      </div>

      {/* Security Audit Log */}
      <div className="card">
        <h2 style={{ margin: "0 0 10px", fontSize: 15 }}>Security & Privacy Audit Log ({auditLog.length})</h2>
        {auditLog.length === 0 ? (
          <div style={{ fontSize: 12.5, color: "var(--fg-muted)" }}>No security events recorded yet in this session.</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 240, overflowY: "auto" }}>
            {auditLog.slice(0, 30).map((entry) => (
              <div key={entry.id} className="status-card" style={{ padding: "6px 10px" }}>
                <div className="status-row">
                  <span style={{ fontSize: 12.5 }}>
                    <span className={`pill ${entry.severity === "critical" ? "err" : entry.severity === "warn" ? "warn" : "accent"}`} style={{ marginRight: 7, fontSize: 10 }}>
                      {entry.category}
                    </span>
                    {entry.event}
                  </span>
                  <span style={{ fontSize: 11, color: "var(--fg-subtle)" }}>{new Date(entry.at).toLocaleTimeString()}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
