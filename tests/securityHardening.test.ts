import { describe, expect, it, vi } from "vitest";
import { stripDangerousKeys, validateCloudTargetUrl } from "../api/_security.mjs";
import { decomposeGoalIntoDag, exportMissionTimelineJson, runAutonomousMission } from "../src/core/autonomousEngine";
import { validateFileUpload, validateSafeUrl, verifyGroundedResponse } from "../src/core/security";

describe("AYUNEX 8.0 Enterprise Security Hardening", () => {
  it("blocks advanced SSRF bypass vectors on both server and client", () => {
    const blockedUrls = [
      "https://169.254.169.254/latest/meta-data",
      "https://[::ffff:169.254.169.254]/",
      "https://[fe80::1]/",
      "https://[fc00::1]/",
      "https://[fd12:3456::1]/",
      "https://100.64.0.1/",
      "https://2130706433/",
      "https://0x7f000001/",
      "https://127.0.0.2/",
      "https://user:pass@example.com/",
      "http://example.com/",
    ];
    for (const u of blockedUrls) {
      expect(validateCloudTargetUrl(u).ok).toBe(false);
      expect(validateSafeUrl(u, { allowLoopback: false, requireHttpsForPublic: true }).ok).toBe(false);
    }
    expect(validateCloudTargetUrl("https://example.com/").ok).toBe(true);
    expect(validateSafeUrl("https://example.com/", { allowLoopback: false, requireHttpsForPublic: true }).ok).toBe(true);
  });

  it("strips prototype pollution keys recursively", () => {
    const raw = JSON.parse('{"ok":true,"__proto__":{"polluted":true},"nested":{"constructor":{"x":1},"prototype":{"y":2},"safe":"yes"}}');
    const clean = stripDangerousKeys(raw) as Record<string, unknown>;
    expect(Object.prototype.hasOwnProperty.call(clean, "__proto__")).toBe(false);
    expect((clean.nested as Record<string, unknown>).safe).toBe("yes");
    expect(Object.prototype.hasOwnProperty.call(clean.nested, "constructor")).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(clean.nested, "prototype")).toBe(false);
  });

  it("rejects executable, traversal, null-byte, and oversized uploads", () => {
    expect(validateFileUpload({ name: "payload.exe", size: 512 }).ok).toBe(false);
    expect(validateFileUpload({ name: "script.ps1", size: 512 }).ok).toBe(false);
    expect(validateFileUpload({ name: "run.bat", size: 512 }).ok).toBe(false);
    expect(validateFileUpload({ name: "bad\0.pdf", size: 512 }).ok).toBe(false);
    expect(validateFileUpload({ name: "huge.pdf", size: 20 * 1024 * 1024 }).ok).toBe(false);
    expect(validateFileUpload({ name: "report.xlsx", size: 1024 }).ok).toBe(true);
    expect(validateFileUpload({ name: "../../secret.pdf", size: 1024 }).safeName).toBe("secret.pdf");
  });

  it("flags fabricated action claims and scores grounded answers accurately", () => {
    const fake = verifyGroundedResponse({
      content: "I have sent the email to your boss.",
      citationsCount: 0,
      completedSteps: 0,
      failedSteps: 0,
      riskScore: 0,
    });
    expect(fake.grounded).toBe(false);
    expect(fake.badge).toBe("caution");

    const real = verifyGroundedResponse({
      content: "Found 2 verified references.",
      citationsCount: 2,
      completedSteps: 2,
      failedSteps: 0,
      riskScore: 0,
    });
    expect(real.grounded).toBe(true);
    expect(real.badge).toBe("verified");
  });

  it("enforces human approval checkpoint on external URL steps and exports auditable timeline JSON", async () => {
    const m = decomposeGoalIntoDag("Check https://example.com and summarize");
    const origFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async () => ({
      ok: true,
      json: async () => ["Test", ["Test"], ["Summary"], ["https://example.com"]],
    })) as unknown as typeof fetch;
    try {
      const done = await runAutonomousMission(m, {
        memories: [],
        notes: [],
        runtimeMode: "cloud",
        allowMemory: false,
        requireApprovalForNetwork: true,
        mcpBridgeUrl: "",
        mcpBridgeToken: "",
        onUpdate: () => {},
        onApprove: async () => false,
      });
      const browseTask = done.tasks.find((t) => t.toolHint === "http_fetch");
      expect(browseTask?.status).toBe("skipped");
      expect(done.confidenceScore).toBeGreaterThanOrEqual(10);
      const exported = JSON.parse(exportMissionTimelineJson(done));
      expect(exported.schema).toBe("ayunex-mission-timeline/v1");
      expect(exported.tasks.length).toBeGreaterThanOrEqual(4);
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});
