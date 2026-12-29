import { dbDelete, dbGetAll, dbPut } from "./storage";

export interface VaultAccount {
  id: string;
  email: string;
  displayName: string;
  saltB64: string;
  verifierB64: string;
  createdAt: number;
}

export interface VaultSession {
  account: Pick<VaultAccount, "id" | "email" | "displayName" | "createdAt">;
  key: CryptoKey;
}

const VERIFIER_PLAINTEXT = "AYUNEX-5-VAULT-VERIFIED-V1";
const PBKDF2_ITERATIONS = 120_000;

function bytesToB64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

async function deriveAesKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const baseKey = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: salt as BufferSource, iterations: PBKDF2_ITERATIONS, hash: "SHA-256" },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function encryptWithKey(plaintext: string, key: CryptoKey): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv as BufferSource },
    key,
    new TextEncoder().encode(plaintext),
  );
  const combined = new Uint8Array(iv.length + cipher.byteLength);
  combined.set(iv, 0);
  combined.set(new Uint8Array(cipher), iv.length);
  return bytesToB64(combined);
}

export async function decryptWithKey(encodedB64: string, key: CryptoKey): Promise<string> {
  const raw = b64ToBytes(encodedB64);
  const iv = raw.slice(0, 12);
  const cipher = raw.slice(12);
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: iv as BufferSource },
    key,
    cipher as BufferSource,
  );
  return new TextDecoder().decode(plain);
}

export async function listVaultAccounts(): Promise<Array<Pick<VaultAccount, "id" | "email" | "displayName" | "createdAt">>> {
  const rows = await dbGetAll<{ id: string; value?: VaultAccount }>("kv");
  return rows
    .filter((r) => r.id.startsWith("account:") && r.value)
    .map((r) => ({
      id: r.value!.id,
      email: r.value!.email,
      displayName: r.value!.displayName,
      createdAt: r.value!.createdAt,
    }))
    .sort((a, b) => b.createdAt - a.createdAt);
}

export async function createVaultAccount(params: {
  email: string;
  displayName: string;
  password: string;
}): Promise<VaultSession> {
  const email = params.email.trim().toLowerCase();
  const displayName = params.displayName.trim() || email.split("@")[0] || "User";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Enter a valid email address.");
  }
  if (params.password.length < 8) {
    throw new Error("Password must be at least 8 characters.");
  }

  const existing = await listVaultAccounts();
  if (existing.some((a) => a.email === email)) {
    throw new Error("An account with this email already exists on this browser.");
  }

  const id = `usr-${crypto.randomUUID().slice(0, 10)}`;
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await deriveAesKey(params.password, salt);
  const verifierB64 = await encryptWithKey(VERIFIER_PLAINTEXT, key);

  const account: VaultAccount = {
    id,
    email,
    displayName,
    saltB64: bytesToB64(salt),
    verifierB64,
    createdAt: Date.now(),
  };
  await dbPut("kv", { id: `account:${id}`, value: account });
  return {
    account: { id, email, displayName, createdAt: account.createdAt },
    key,
  };
}

export async function signInVaultAccount(email: string, password: string): Promise<VaultSession> {
  const cleanEmail = email.trim().toLowerCase();
  const rows = await dbGetAll<{ id: string; value?: VaultAccount }>("kv");
  const match = rows.find((r) => r.id.startsWith("account:") && r.value?.email === cleanEmail)?.value;
  if (!match) throw new Error("Account not found on this device.");

  const key = await deriveAesKey(password, b64ToBytes(match.saltB64));
  let decrypted = "";
  try {
    decrypted = await decryptWithKey(match.verifierB64, key);
  } catch {
    throw new Error("Incorrect password — decryption failed.");
  }
  if (decrypted !== VERIFIER_PLAINTEXT) {
    throw new Error("Incorrect password — verifier mismatch.");
  }
  return {
    account: { id: match.id, email: match.email, displayName: match.displayName, createdAt: match.createdAt },
    key,
  };
}

export async function saveEncryptedUserSnapshot(session: VaultSession, payload: unknown): Promise<void> {
  const cipherB64 = await encryptWithKey(JSON.stringify(payload), session.key);
  await dbPut("kv", { id: `vault:${session.account.id}`, value: cipherB64, updatedAt: Date.now() });
}

export async function loadEncryptedUserSnapshot<T>(session: VaultSession): Promise<T | null> {
  const rows = await dbGetAll<{ id: string; value?: string }>("kv");
  const row = rows.find((r) => r.id === `vault:${session.account.id}`);
  if (!row?.value) return null;
  const plain = await decryptWithKey(row.value, session.key);
  return JSON.parse(plain) as T;
}

export async function deleteVaultAccount(accountId: string): Promise<void> {
  const rows = await dbGetAll<{ id: string }>("kv");
  const fileKeys = rows.filter((r) => r.id.startsWith(`file:${accountId}:`)).map((r) => r.id);
  await Promise.all([
    dbDelete("kv", `account:${accountId}`),
    dbDelete("kv", `vault:${accountId}`),
    ...fileKeys.map((k) => dbDelete("kv", k)),
  ]);
}

export interface EncryptedFileRecord {
  id: string;
  ownerId: string;
  name: string;
  mimeType: string;
  byteSize: number;
  permission: "private" | "workspace";
  autoDeleteAt: number | null;
  cipherB64: string;
  createdAt: number;
}

export async function saveEncryptedFile(
  session: VaultSession,
  params: {
    name: string;
    mimeType: string;
    contentText: string;
    permission: "private" | "workspace";
    ttlHours: number | null;
  },
): Promise<Omit<EncryptedFileRecord, "cipherB64">> {
  const safeName = params.name.split(/[\\/]/).pop()?.replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 80) || "file.txt";
  const byteSize = new TextEncoder().encode(params.contentText).byteLength;
  if (byteSize > 5 * 1024 * 1024) {
    throw new Error("Encrypted browser vault file limit is 5 MB per file on the Free plan.");
  }
  const id = `fil-${crypto.randomUUID().slice(0, 10)}`;
  const now = Date.now();
  const autoDeleteAt = params.ttlHours && params.ttlHours > 0 ? now + params.ttlHours * 3_600_000 : null;
  const cipherB64 = await encryptWithKey(params.contentText, session.key);
  const record: EncryptedFileRecord = {
    id,
    ownerId: session.account.id,
    name: safeName,
    mimeType: params.mimeType || "text/plain",
    byteSize,
    permission: params.permission,
    autoDeleteAt,
    cipherB64,
    createdAt: now,
  };
  await dbPut("kv", { id: `file:${session.account.id}:${id}`, value: record });
  const { cipherB64: _omit, ...meta } = record;
  void _omit;
  return meta;
}

export async function listEncryptedFiles(
  ownerId: string,
  now = Date.now(),
): Promise<Array<Omit<EncryptedFileRecord, "cipherB64">>> {
  const rows = await dbGetAll<{ id: string; value?: EncryptedFileRecord }>("kv");
  const out: Array<Omit<EncryptedFileRecord, "cipherB64">> = [];
  for (const row of rows) {
    if (!row.id.startsWith(`file:${ownerId}:`) || !row.value) continue;
    // Enforce auto-deletion TTL transparently on read
    if (row.value.autoDeleteAt && row.value.autoDeleteAt <= now) {
      await dbDelete("kv", row.id);
      continue;
    }
    const { cipherB64: _omit, ...meta } = row.value;
    void _omit;
    out.push(meta);
  }
  return out.sort((a, b) => b.createdAt - a.createdAt);
}

export async function decryptEncryptedFile(session: VaultSession, fileId: string): Promise<string> {
  const rows = await dbGetAll<{ id: string; value?: EncryptedFileRecord }>("kv");
  const row = rows.find((r) => r.id === `file:${session.account.id}:${fileId}`);
  if (!row?.value) throw new Error("Encrypted file not found or expired.");
  if (row.value.autoDeleteAt && row.value.autoDeleteAt <= Date.now()) {
    await dbDelete("kv", row.id);
    throw new Error("File expired and was automatically deleted.");
  }
  return decryptWithKey(row.value.cipherB64, session.key);
}

export async function deleteEncryptedFile(ownerId: string, fileId: string): Promise<void> {
  await dbDelete("kv", `file:${ownerId}:${fileId}`);
}
