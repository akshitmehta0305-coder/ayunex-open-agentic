import {
  checkRateLimit,
  getClientIp,
  readJson,
  setSecurityHeaders,
  validateCloudTargetUrl,
} from "./_security.mjs";

function stripHtml(html) {
  return String(html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#(?:39|x27);|&apos;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export default async function handler(req, res) {
  setSecurityHeaders(res, true);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed. Use POST." });

  const rl = checkRateLimit(`workflow:${getClientIp(req)}`, 15, 60_000);
  if (!rl.allowed) {
    res.setHeader("Retry-After", String(rl.retryAfterSeconds));
    return res.status(429).json({ error: "Rate limit exceeded." });
  }

  let body;
  try {
    body = await readJson(req, 32 * 1024);
  } catch (e) {
    return res.status(400).json({ error: e.message });
  }

  const query = String(body?.query || "").trim().slice(0, 180);
  const targetUrl = String(body?.url || "").trim();
  const name = String(body?.name || "Cloud Research Chain").trim().slice(0, 80);
  if (!query && !targetUrl) {
    return res.status(400).json({ ok: false, error: "Provide a research query or HTTPS URL." });
  }

  const t0 = Date.now();
  const steps = [];
  let citations = [];
  let browseResult = null;

  // Step 1: Grounded Search
  if (query) {
    const ts = Date.now();
    try {
      const apiUrl = `https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(query)}&limit=4&namespace=0&format=json`;
      const sr = await fetch(apiUrl, {
        headers: { "User-Agent": "AYUNEX-5.0-Workflow/1.0" },
        signal: AbortSignal.timeout(7000),
      });
      const sd = await sr.json();
      citations = (sd[1] || []).map((title, idx) => ({
        title,
        snippet: sd[2]?.[idx] || "",
        url: sd[3]?.[idx] || "",
      }));
      steps.push({
        agent: "Research Agent",
        action: "web_search",
        ok: sr.ok,
        elapsedMs: Date.now() - ts,
        summary: `Found ${citations.length} source(s) for "${query}".`,
      });
    } catch (e) {
      steps.push({
        agent: "Research Agent",
        action: "web_search",
        ok: false,
        elapsedMs: Date.now() - ts,
        summary: e instanceof Error ? e.message : "Search step failed.",
      });
    }
  }

  // Step 2: SSRF-guarded Browse (explicit URL or top HTTPS search result)
  const browseTarget = targetUrl || citations.find((c) => c.url?.startsWith("https://"))?.url || "";
  if (browseTarget) {
    const tb = Date.now();
    const check = validateCloudTargetUrl(browseTarget);
    if (!check.ok) {
      steps.push({
        agent: "Browser Agent",
        action: "cloud_browse",
        ok: false,
        elapsedMs: Date.now() - tb,
        summary: `Blocked: ${check.reason}`,
      });
    } else {
      try {
        const br = await fetch(check.url.href, {
          redirect: "follow",
          headers: { "User-Agent": "AYUNEX-5.0-Workflow/1.0", Accept: "text/html,text/plain" },
          signal: AbortSignal.timeout(8000),
        });
        const finalCheck = validateCloudTargetUrl(br.url || check.url.href);
        if (!finalCheck.ok) {
          steps.push({
            agent: "Browser Agent",
            action: "cloud_browse",
            ok: false,
            elapsedMs: Date.now() - tb,
            summary: `Redirect blocked: ${finalCheck.reason}`,
          });
        } else {
          const raw = (await br.text()).slice(0, 100_000);
          const title = (raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || check.url.hostname).trim();
          const excerpt = stripHtml(raw).slice(0, 1200);
          browseResult = { url: br.url || check.url.href, status: br.status, title: stripHtml(title).slice(0, 140), excerpt };
          steps.push({
            agent: "Browser Agent",
            action: "cloud_browse",
            ok: br.ok,
            elapsedMs: Date.now() - tb,
            summary: `Extracted ${excerpt.length} chars from "${browseResult.title}" (HTTP ${br.status}).`,
          });
        }
      } catch (e) {
        steps.push({
          agent: "Browser Agent",
          action: "cloud_browse",
          ok: false,
          elapsedMs: Date.now() - tb,
          summary: e instanceof Error ? e.message : "Browse failed.",
        });
      }
    }
  }

  // Step 3: Verification Summary
  const okSteps = steps.filter((s) => s.ok).length;
  steps.push({
    agent: "Security & Coordinator",
    action: "verify_outputs",
    ok: okSteps > 0,
    elapsedMs: 1,
    summary: `Verified ${okSteps}/${steps.length} workflow step(s) with SSRF guard active.`,
  });

  return res.status(200).json({
    ok: okSteps > 0,
    name,
    steps,
    citations,
    browseResult,
    totalElapsedMs: Date.now() - t0,
  });
}
