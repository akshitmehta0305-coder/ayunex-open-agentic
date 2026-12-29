/**
 * Pure-JS browser wake command parser ported from AYUNEX Desktop 4.1 `orb/wake-command.js`.
 * Zero dependencies, zero shell execution, zero localhost calls.
 */

export const ALLOWED_OPEN_URL_DOMAINS = [
  "youtube.com",
  "www.youtube.com",
  "google.com",
  "www.google.com",
  "github.com",
  "wikipedia.org",
  "en.wikipedia.org",
  "devpost.com",
  "vercel.com",
  "ayunex-open-agentic.vercel.app",
  "developer.mozilla.org",
  "openai.com",
] as const;

export const ALLOWED_DESKTOP_APPS = [
  "chrome",
  "edge",
  "vscode",
  "notepad",
  "calculator",
  "explorer",
] as const;

export type AllowedDesktopApp = (typeof ALLOWED_DESKTOP_APPS)[number];

export interface WakeExtractResult {
  detected: boolean;
  command: string;
}

export type WakeAction =
  | { kind: "open_url"; url: string; label: string; riskLevel: "low" | "medium" }
  | { kind: "open_app"; app: AllowedDesktopApp; label: string; riskLevel: "medium" }
  | { kind: "system_health"; label: string; riskLevel: "low" }
  | { kind: "disk_storage_info"; label: string; riskLevel: "low" }
  | { kind: "network_status"; label: string; riskLevel: "low" }
  | { kind: "top_processes"; label: string; riskLevel: "low" }
  | { kind: "prompt"; text: string; label: string; riskLevel: "low" };

const ALIAS_GROUP =
  "(?:ayunex|ayunix|aayunex|aunex|ayonex|iunex|yunex|eunix|unix|ionex|unex|you\\s+nexus|you\\s+next|u\\s+next|आयुनेक्स|अयुनेक्स|एयूनेक्स)";
const PREFIXED_ALIAS_GROUP = `(?:${ALIAS_GROUP}|annex|i\\s+next|a\\s+next)`;
const PREFIXED_RE = new RegExp(
  `(?:^|[\\s,.:;!?।—-])(?:hey|ok|okay|hi|hello|हे|हेलो|हैलो)\\s+${PREFIXED_ALIAS_GROUP}(?:\\b|(?=$|[\\s,.:;!?।—-]))`,
  "iu",
);
const BARE_RE = new RegExp(`(?:^|[.!?।\\n]\\s*)${ALIAS_GROUP}(?:\\b|(?=$|[\\s,.:;!?।—-]))`, "iu");

const SITE_SHORTCUTS: Record<string, string> = {
  youtube: "https://www.youtube.com",
  google: "https://www.google.com",
  github: "https://github.com",
  wikipedia: "https://en.wikipedia.org",
  devpost: "https://devpost.com",
  vercel: "https://vercel.com",
  ayunex: "https://ayunex-open-agentic.vercel.app",
};

const APP_SHORTCUTS: Array<{ re: RegExp; app: AllowedDesktopApp; label: string }> = [
  { re: /\b(?:vs\s*code|visual\s+studio\s+code|code)\b/i, app: "vscode", label: "VS Code" },
  { re: /\b(?:google\s+)?chrome\b/i, app: "chrome", label: "Chrome" },
  { re: /\b(?:microsoft\s+)?edge\b/i, app: "edge", label: "Edge" },
  { re: /\bnotepad\b/i, app: "notepad", label: "Notepad" },
  { re: /\bcalc(?:ulator)?\b/i, app: "calculator", label: "Calculator" },
  { re: /\b(?:file\s+)?explorer|files\b/i, app: "explorer", label: "File Explorer" },
];

export function isAllowedOpenUrl(rawUrl: string): { ok: boolean; url?: string; reason?: string } {
  let u: URL;
  try {
    u = new URL(String(rawUrl || "").trim());
  } catch {
    return { ok: false, reason: "Invalid URL." };
  }
  if (u.protocol !== "https:") return { ok: false, reason: "Only HTTPS URLs are allowed." };
  if (u.username || u.password) return { ok: false, reason: "Embedded credentials blocked." };
  const host = u.hostname.toLowerCase();
  const allowed = ALLOWED_OPEN_URL_DOMAINS.some((d) => host === d);
  if (!allowed) return { ok: false, reason: `Domain "${host}" is not in the safe allowlist.` };
  return { ok: true, url: u.href };
}

export function extractWakeCommand(transcript: string, allowBareAlias = true): WakeExtractResult {
  if (typeof transcript !== "string" || transcript.length > 4000) {
    return { detected: false, command: "" };
  }
  const patterns = allowBareAlias ? [PREFIXED_RE, BARE_RE] : [PREFIXED_RE];
  for (const re of patterns) {
    const m = re.exec(transcript);
    if (m) {
      return {
        detected: true,
        command: transcript
          .slice(m.index + m[0].length)
          .replace(/^[\s,.:;!?।—-]+/u, "")
          .trim()
          .slice(0, 500),
      };
    }
  }
  return { detected: false, command: "" };
}

/** Maps a wake command string into a safe structured Desktop or Cloud action. */
export function parseWakeIntent(rawCommand: string): WakeAction {
  const cmd = String(rawCommand || "").trim();
  const lower = cmd.toLowerCase();

  if (!cmd) {
    return { kind: "prompt", text: "Morning briefing", label: "Wake ready — Morning briefing", riskLevel: "low" };
  }

  // Open website shortcuts / allowlisted HTTPS URL
  const urlMatch = cmd.match(/https:\/\/[^\s]+/i);
  if (urlMatch && /\b(open|launch|visit|go to|kholo)\b/i.test(lower)) {
    const check = isAllowedOpenUrl(urlMatch[0]);
    if (check.ok && check.url) {
      return { kind: "open_url", url: check.url, label: `Open ${new URL(check.url).hostname}`, riskLevel: "medium" };
    }
  }
  if (/\b(open|launch|visit|go to|kholo)\b/i.test(lower)) {
    for (const [site, target] of Object.entries(SITE_SHORTCUTS)) {
      if (new RegExp(`\\b${site}\\b`, "i").test(lower)) {
        return { kind: "open_url", url: target, label: `Open ${site}`, riskLevel: "medium" };
      }
    }
    for (const item of APP_SHORTCUTS) {
      if (item.re.test(lower)) {
        return { kind: "open_app", app: item.app, label: `Open ${item.label}`, riskLevel: "medium" };
      }
    }
  }

  if (/\b(disk|storage|drive space|free space)\b/i.test(lower)) {
    return { kind: "disk_storage_info", label: "Check Disk Storage", riskLevel: "low" };
  }
  if (/\b(network|wifi|wi-fi|ip address|internet)\b/i.test(lower)) {
    return { kind: "network_status", label: "Check Network Status", riskLevel: "low" };
  }
  if (/\b(top process|processes|high cpu|high ram|task manager)\b/i.test(lower)) {
    return { kind: "top_processes", label: "Inspect Top Processes", riskLevel: "low" };
  }
  if (/\b(check system|system health|system status|cpu|ram|diagnostics)\b/i.test(lower)) {
    return { kind: "system_health", label: "Check System Health", riskLevel: "low" };
  }

  return { kind: "prompt", text: cmd, label: `Run: ${cmd.slice(0, 40)}`, riskLevel: "low" };
}
