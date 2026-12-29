import { describe, expect, it } from "vitest";
import {
  ALLOWED_DESKTOP_APPS,
  ALLOWED_OPEN_URL_DOMAINS,
  extractWakeCommand,
  isAllowedOpenUrl,
  parseWakeIntent,
} from "../src/core/wakeCommand";

describe("Safe Desktop Bridge Upgrade", () => {
  it("extracts English and Hindi wake commands cleanly", () => {
    expect(extractWakeCommand("Hey AYUNEX open YouTube")).toEqual({ detected: true, command: "open YouTube" });
    expect(extractWakeCommand("Hey Ayunex check system")).toEqual({ detected: true, command: "check system" });
    expect(extractWakeCommand("हे आयुनेक्स open Chrome")).toEqual({ detected: true, command: "open Chrome" });
    expect(extractWakeCommand("normal message without wake word")).toEqual({ detected: false, command: "" });
  });

  it("maps wake commands to safe allowlisted desktop intents", () => {
    const yt = parseWakeIntent("open YouTube");
    expect(yt.kind).toBe("open_url");
    if (yt.kind === "open_url") expect(yt.url).toBe("https://www.youtube.com");

    const code = parseWakeIntent("open VS Code");
    expect(code.kind).toBe("open_app");
    if (code.kind === "open_app") expect(code.app).toBe("vscode");

    const chrome = parseWakeIntent("open Chrome");
    expect(chrome.kind).toBe("open_app");
    if (chrome.kind === "open_app") expect(chrome.app).toBe("chrome");

    expect(parseWakeIntent("check system").kind).toBe("system_health");
    expect(parseWakeIntent("check disk space").kind).toBe("disk_storage_info");
    expect(parseWakeIntent("network status").kind).toBe("network_status");
    expect(parseWakeIntent("top processes").kind).toBe("top_processes");
  });

  it("enforces HTTPS domain allowlist and blocks unsafe schemes/hosts", () => {
    expect(isAllowedOpenUrl("https://www.youtube.com/watch?v=abc").ok).toBe(true);
    expect(isAllowedOpenUrl("http://www.youtube.com/").ok).toBe(false);
    expect(isAllowedOpenUrl("https://evil.example.org/").ok).toBe(false);
    expect(isAllowedOpenUrl("https://169.254.169.254/").ok).toBe(false);
    expect(ALLOWED_OPEN_URL_DOMAINS).toContain("www.youtube.com");
    expect(ALLOWED_DESKTOP_APPS).toEqual(["chrome", "edge", "vscode", "notepad", "calculator", "explorer"]);
  });

  it("falls back to safe prompt when wake command asks for non-allowlisted domain or app", () => {
    expect(parseWakeIntent("open https://evil.example.org").kind).toBe("prompt");
    expect(parseWakeIntent("open powershell").kind).toBe("prompt");
    expect(parseWakeIntent("open cmd").kind).toBe("prompt");
  });
});
