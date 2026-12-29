import { describe, expect, it } from "vitest";
import { createVaultAccount, deleteVaultAccount, loadEncryptedUserSnapshot, saveEncryptedUserSnapshot, signInVaultAccount } from "../src/core/cloudVault";
import { analyzeNumericData } from "../src/core/tools";
import { checkRateLimit, redactSecrets, validateCloudTargetUrl } from "../api/_security.mjs";

describe("AYUNEX Cloud OS Security & AES-256-GCM Vault", () => {
  it("blocks SSRF bypasses in cloud browse API while permitting HTTPS public URLs", () => {
    expect(validateCloudTargetUrl("http://example.com").ok).toBe(false);
    expect(validateCloudTargetUrl("https://127.0.0.1:11434/api/tags").ok).toBe(false);
    expect(validateCloudTargetUrl("https://localhost:47826/mcp").ok).toBe(false);
    expect(validateCloudTargetUrl("https://169.254.169.254/latest/meta-data").ok).toBe(false);
    expect(validateCloudTargetUrl("https://[::ffff:169.254.169.254]/").ok).toBe(false);
    expect(validateCloudTargetUrl("https://192.168.1.1/").ok).toBe(false);
    expect(validateCloudTargetUrl("https://10.0.0.5/").ok).toBe(false);
    expect(validateCloudTargetUrl("https://user:pass@example.com").ok).toBe(false);
    expect(validateCloudTargetUrl("https://example.com").ok).toBe(true);
  });

  it("enforces per-key sliding-window rate limits", () => {
    const key = `test-${Date.now()}`;
    expect(checkRateLimit(key, 2, 10_000).allowed).toBe(true);
    expect(checkRateLimit(key, 2, 10_000).allowed).toBe(true);
    const blocked = checkRateLimit(key, 2, 10_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
  });

  it("redacts API keys before outbound cloud LLM requests", () => {
    const res = redactSecrets("here is my key gsk_1234567890abcdefghijklmnop");
    expect(res.redacted).toBe(true);
    expect(res.text).toContain("[REDACTED_SECRET]");
    expect(res.text).not.toContain("gsk_1234567890");
  });

  it("creates AES-256-GCM isolated user vaults, rejects wrong passwords, and deletes cleanly", async () => {
    const alice = await createVaultAccount({
      email: "alice-cloud@example.com",
      displayName: "Alice",
      password: "StrongPassword!123",
    });
    const bob = await createVaultAccount({
      email: "bob-cloud@example.com",
      displayName: "Bob",
      password: "OtherPassword!456",
    });

    await saveEncryptedUserSnapshot(alice, { secretNote: "Alice private data" });
    await saveEncryptedUserSnapshot(bob, { secretNote: "Bob private data" });

    // Wrong password rejected
    await expect(signInVaultAccount("alice-cloud@example.com", "WrongPass!")).rejects.toThrow(/Incorrect password/i);

    // Correct password decrypts strictly that user's data
    const aliceUnlocked = await signInVaultAccount("alice-cloud@example.com", "StrongPassword!123");
    const aliceData = await loadEncryptedUserSnapshot<{ secretNote: string }>(aliceUnlocked);
    const bobData = await loadEncryptedUserSnapshot<{ secretNote: string }>(bob);
    expect(aliceData?.secretNote).toBe("Alice private data");
    expect(bobData?.secretNote).toBe("Bob private data");

    // Delete removes both account and encrypted snapshot
    await deleteVaultAccount(alice.account.id);
    await deleteVaultAccount(bob.account.id);
    await expect(signInVaultAccount("alice-cloud@example.com", "StrongPassword!123")).rejects.toThrow(/not found/i);
  });

  it("computes real CSV / numeric statistics and detects IQR outliers", () => {
    const stats = analyzeNumericData("10, 12, 13, 14, 15, 16, 120");
    expect(stats).not.toBeNull();
    expect(stats?.count).toBe(7);
    expect(stats?.outliers).toContain(120);
    expect(analyzeNumericData("no numbers here")).toBeNull();
  });

  it("never calls localhost Ollama or /api/chat (when unconfigured) during Cloud Mode orchestration", async () => {
    const { INITIAL_AGENTS, runOrchestration } = await import("../src/core/agents");
    const { AgentMessageBus } = await import("../src/core/openAgentic");
    const { DEFAULT_PROVIDERS } = await import("../src/core/modelRouter");

    const origFetch = globalThis.fetch;
    const seenUrls: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      seenUrls.push(String(input));
      throw new Error("Should not call fetch for LLM in unconfigured Cloud Mode");
    }) as typeof fetch;

    try {
      const res = await runOrchestration({
        prompt: "Run echo_check to verify cloud runtime",
        agents: INITIAL_AGENTS,
        providers: DEFAULT_PROVIDERS,
        apiKeys: {},
        availableOllamaModels: [],
        settings: {
          darkMode: true,
          runtimeMode: "cloud",
          routingTier: "balanced",
          permissions: { files: true, camera: false, microphone: true, automation: true, network: true },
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
          speechLang: "en-US",
          ttsEnabled: true,
        },
        memories: [],
        notes: [],
        lastReceiptHash: "GENESIS",
        bus: new AgentMessageBus(20),
        cloudLlmReady: false,
        onSaveNote: async (text) => ({ id: "n1", text, createdAt: Date.now() }),
        onStepUpdate: () => {},
        onActiveAgentChange: () => {},
        onReceipt: () => {},
        onAgentStats: () => {},
        onTelemetry: () => {},
        requestApproval: async () => false,
      });

      expect(seenUrls.some((u) => /127\.0\.0\.1|localhost/.test(u))).toBe(false);
      expect(seenUrls.some((u) => u.includes("/api/chat"))).toBe(false);
      expect(res.content).toContain("Live Tool Execution Result");
      expect(res.content).toContain("ZERO_LOCALHOST_CLOUD_GUARD");
      expect(res.content).not.toContain("Start local Ollama");
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});
