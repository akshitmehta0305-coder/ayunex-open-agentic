import {
  checkRateLimit,
  getClientIp,
  readJson,
  setSecurityHeaders,
  validateCloudTargetUrl,
} from "./_security.mjs";

function decodeHtmlEntities(text) {
  return String(text || "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#(?:39|x27);|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, n) => {
      const code = Number(n);
      return code >= 32 && code <= 126 ? String.fromCharCode(code) : " ";
    });
}

function stripHtml(html) {
  return decodeHtmlEntities(
    String(html || "")
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/\s+/g, " ")
    .trim();
}

export default async function handler(req, res) {
  setSecurityHeaders(res, true);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed. Use POST." });

  const rl = checkRateLimit(`browse:${getClientIp(req)}`, 20, 60_000);
  if (!rl.allowed) {
    res.setHeader("Retry-After", String(rl.retryAfterSeconds));
    return res.status(429).json({ error: "Rate limit exceeded." });
  }

  let body;
  try {
    body = await readJson(req, 16 * 1024);
  } catch (e) {
    return res.status(400).json({ error: e.message });
  }

  const check = validateCloudTargetUrl(body?.url);
  if (!check.ok) return res.status(400).json({ ok: false, error: check.reason });

  const t0 = Date.now();
  try {
    const response = await fetch(check.url.href, {
      method: "GET",
      redirect: "follow",
      headers: {
        "User-Agent": "AYUNEX-Cloud-Browser-Agent/1.0",
        Accept: "text/html,application/xhtml+xml,text/plain,application/json",
      },
      signal: AbortSignal.timeout(9000),
    });

    // Re-validate final URL after redirects to defeat redirect-based SSRF.
    const finalCheck = validateCloudTargetUrl(response.url || check.url.href);
    if (!finalCheck.ok) {
      return res.status(403).json({ ok: false, error: `Redirect blocked: ${finalCheck.reason}` });
    }

    const contentType = String(response.headers.get("content-type") || "");
    const raw = (await response.text()).slice(0, 120_000);
    const titleMatch = raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const descMatch = raw.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i);
    const excerpt = contentType.includes("html") ? stripHtml(raw).slice(0, 1800) : raw.slice(0, 1800);

    return res.status(200).json({
      ok: response.ok,
      url: response.url || check.url.href,
      status: response.status,
      contentType,
      title: titleMatch ? stripHtml(titleMatch[1]).slice(0, 160) : check.url.hostname,
      description: descMatch ? descMatch[1].slice(0, 260) : "",
      textExcerpt: excerpt,
      engine: "ayunex-cloud-fetch",
      elapsedMs: Date.now() - t0,
    });
  } catch (err) {
    return res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : "Failed to fetch target URL.",
      elapsedMs: Date.now() - t0,
    });
  }
}
