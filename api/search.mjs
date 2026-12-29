import { checkRateLimit, getClientIp, setSecurityHeaders } from "./_security.mjs";

function decodeXmlEntities(text) {
  return String(text || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .trim();
}

function parseRssItems(xml, limit = 6) {
  const items = [];
  const matches = String(xml || "").match(/<item>[\s\S]*?<\/item>/gi) || [];
  for (const block of matches) {
    if (items.length >= limit) break;
    const title = decodeXmlEntities((block.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || "");
    const url = decodeXmlEntities((block.match(/<link>([\s\S]*?)<\/link>/i) || [])[1] || "");
    const pubDate = decodeXmlEntities((block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i) || [])[1] || "");
    const source = decodeXmlEntities((block.match(/<source[^>]*>([\s\S]*?)<\/source>/i) || [])[1] || "");
    if (!title || !/^https?:\/\//i.test(url)) continue;
    items.push({ title, url, pubDate, source });
  }
  return items;
}

export default async function handler(req, res) {
  setSecurityHeaders(res, true);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });

  const rl = checkRateLimit(`search:${getClientIp(req)}`, 30, 60_000);
  if (!rl.allowed) {
    res.setHeader("Retry-After", String(rl.retryAfterSeconds));
    return res.status(429).json({ error: "Rate limit exceeded. Try again shortly." });
  }

  const mode = String(req.query?.mode || "search").toLowerCase();
  const t0 = Date.now();

  if (mode === "news") {
    const topic = String(req.query?.topic || req.query?.q || "").trim().slice(0, 120);
    const hl = String(req.query?.hl || "en-IN").slice(0, 10);
    const gl = String(req.query?.gl || "IN").slice(0, 6);
    const rssUrl = topic
      ? `https://news.google.com/rss/search?q=${encodeURIComponent(topic)}&hl=${encodeURIComponent(hl)}&gl=${encodeURIComponent(gl)}&ceid=${encodeURIComponent(gl)}:en`
      : `https://news.google.com/rss?hl=${encodeURIComponent(hl)}&gl=${encodeURIComponent(gl)}&ceid=${encodeURIComponent(gl)}:en`;
    try {
      const r = await fetch(rssUrl, {
        headers: { "User-Agent": "AYUNEX-5.0-Open-Agentic/1.0" },
        signal: AbortSignal.timeout(7000),
      });
      if (!r.ok) return res.status(502).json({ error: `Upstream news HTTP ${r.status}` });
      const xml = await r.text();
      const items = parseRssItems(xml, 6);
      return res.status(200).json({ ok: true, mode: "news", topic: topic || "Top Headlines", items, elapsedMs: Date.now() - t0 });
    } catch (err) {
      return res.status(502).json({ error: err instanceof Error ? err.message : "News lookup failed." });
    }
  }

  const query = String(req.query?.q || "").trim().slice(0, 200);
  if (!query) return res.status(400).json({ error: "Missing query parameter ?q=" });

  try {
    const url = `https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(query)}&limit=5&namespace=0&format=json`;
    const r = await fetch(url, {
      headers: { "User-Agent": "AYUNEX-5.0-Open-Agentic/1.0" },
      signal: AbortSignal.timeout(7000),
    });
    if (!r.ok) return res.status(502).json({ error: `Upstream search HTTP ${r.status}` });
    const data = await r.json();
    const results = (data[1] || []).map((title, idx) => ({
      title,
      snippet: data[2]?.[idx] || "",
      url: data[3]?.[idx] || "",
    }));
    return res.status(200).json({ ok: true, query, results, elapsedMs: Date.now() - t0 });
  } catch (err) {
    return res.status(502).json({ error: err instanceof Error ? err.message : "Search failed." });
  }
}
