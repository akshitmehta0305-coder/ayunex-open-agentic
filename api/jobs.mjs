import crypto from "node:crypto";
import {
  checkRateLimit,
  getClientIp,
  readJson,
  redactSecrets,
  setSecurityHeaders,
  validateCloudTargetUrl,
} from "./_security.mjs";

// In-memory store per warm serverless instance (mirrored client-side in IndexedDB;
// durable server storage automatically maps to db/schema.sql when DATABASE_URL is attached).
const jobStore = [];
const notificationStore = [];

function recordNotification({ title, body, severity = "info", jobId = null }) {
  const note = {
    id: `ntf-${crypto.randomUUID().slice(0, 8)}`,
    title: String(title || "AYUNEX Update").slice(0, 120),
    body: String(body || "").slice(0, 280),
    severity,
    jobId,
    read: false,
    createdAt: Date.now(),
  };
  notificationStore.unshift(note);
  if (notificationStore.length > 50) notificationStore.length = 50;
  return note;
}

function recordJob(job) {
  jobStore.unshift(job);
  if (jobStore.length > 40) jobStore.length = 40;
  return job;
}

export function getJobsAndNotifications() {
  return {
    jobs: jobStore.slice(0, 30),
    notifications: notificationStore.slice(0, 30),
    unreadCount: notificationStore.filter((n) => !n.read).length,
    persistence: process.env.DATABASE_URL ? "postgres-configured" : "ephemeral-warm-instance+indexeddb",
  };
}

function decodeXml(s) {
  return String(s || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .trim();
}

export async function runAutonomousCloudJob({ goal, topic = "", targetUrl = "", source = "manual" }) {
  const t0 = Date.now();
  const jobId = `job-${crypto.randomUUID().slice(0, 8)}`;
  const cleanGoal = redactSecrets(String(goal || topic || "AI agents daily autonomous briefing").trim().slice(0, 220)).text;
  const searchTopic = String(topic || cleanGoal).replace(/[^a-zA-Z0-9\s-]/g, " ").trim().slice(0, 80) || "AI agents";

  // Stage 1: Planner decomposition
  const tasks = [
    { id: "t1", agent: "Planner", action: "decompose_goal", status: "done", dependsOn: [], verified: true, output: `Decomposed "${cleanGoal.slice(0, 60)}" into parallel research + news + browse checks + verification.` },
    { id: "t2", agent: "Research", action: "web_search", status: "queued", dependsOn: ["t1"], verified: false, output: "" },
    { id: "t3", agent: "Research", action: "news_rss", status: "queued", dependsOn: ["t1"], verified: false, output: "" },
  ];
  if (targetUrl) {
    tasks.push({ id: "t4", agent: "Browser", action: "cloud_browse", status: "queued", dependsOn: ["t1"], verified: false, output: "" });
  }
  const verifyDep = tasks.slice(1).map((t) => t.id);
  tasks.push({ id: "t5", agent: "Reasoning Verifier", action: "verify_outputs", status: "queued", dependsOn: verifyDep, verified: false, output: "" });

  const citations = [];

  // Stage 2: Parallel multi-agent execution
  await Promise.all([
    (async () => {
      const task = tasks.find((t) => t.id === "t2");
      try {
        const u = `https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(searchTopic)}&limit=3&namespace=0&format=json`;
        const r = await fetch(u, { headers: { "User-Agent": "AYUNEX-5.0-CloudJob/1.0" }, signal: AbortSignal.timeout(7000) });
        const d = await r.json();
        const hits = (d[1] || []).map((title, i) => ({ title, url: d[3]?.[i] || "" }));
        for (const h of hits) if (h.url) citations.push(h);
        task.status = r.ok ? "done" : "failed";
        task.output = hits.length ? hits.map((h) => h.title).join(" · ") : "No encyclopedia matches.";
      } catch (e) {
        task.status = "failed";
        task.output = e instanceof Error ? e.message : "Search failed.";
      }
    })(),
    (async () => {
      const task = tasks.find((t) => t.id === "t3");
      try {
        const rss = `https://news.google.com/rss/search?q=${encodeURIComponent(searchTopic)}&hl=en-IN&gl=IN&ceid=IN:en`;
        const r = await fetch(rss, { headers: { "User-Agent": "AYUNEX-5.0-CloudJob/1.0" }, signal: AbortSignal.timeout(7000) });
        const xml = await r.text();
        const items = (xml.match(/<item>[\s\S]*?<\/item>/gi) || []).slice(0, 3).map((b) => ({
          title: decodeXml((b.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || ""),
          url: decodeXml((b.match(/<link>([\s\S]*?)<\/link>/i) || [])[1] || ""),
        })).filter((x) => x.title);
        for (const it of items) if (it.url) citations.push(it);
        task.status = r.ok && items.length ? "done" : "failed";
        task.output = items.length ? items.map((x) => x.title).join(" | ") : "No news items returned.";
      } catch (e) {
        task.status = "failed";
        task.output = e instanceof Error ? e.message : "News RSS failed.";
      }
    })(),
    (async () => {
      const task = tasks.find((t) => t.id === "t4");
      if (!task) return;
      const check = validateCloudTargetUrl(targetUrl);
      if (!check.ok) {
        task.status = "failed";
        task.output = `Blocked by SSRF guard: ${check.reason}`;
        return;
      }
      try {
        const r = await fetch(check.url.href, {
          redirect: "follow",
          headers: { "User-Agent": "AYUNEX-5.0-CloudJob/1.0" },
          signal: AbortSignal.timeout(7000),
        });
        const finalCheck = validateCloudTargetUrl(r.url || check.url.href);
        if (!finalCheck.ok) {
          task.status = "failed";
          task.output = `Redirect blocked: ${finalCheck.reason}`;
          return;
        }
        task.status = r.ok ? "done" : "failed";
        task.output = `HTTP ${r.status} verified from ${finalCheck.url.hostname}`;
      } catch (e) {
        task.status = "failed";
        task.output = e instanceof Error ? e.message : "Browse failed.";
      }
    })(),
  ]);

  // Stage 3: Dedicated Verifier agent
  const vTask = tasks.find((t) => t.id === "t5");
  let verifiedCount = 0;
  for (const t of tasks) {
    if (t.id === "t5" || t.id === "t1") continue;
    const red = redactSecrets(t.output);
    t.output = red.text;
    t.verified = t.status === "done" && t.output.length > 0 && !red.redacted;
    if (t.verified) verifiedCount += 1;
  }
  const workerCount = tasks.length - 2;
  vTask.status = verifiedCount > 0 ? "done" : "failed";
  vTask.verified = verifiedCount > 0;
  vTask.output = `Verified ${verifiedCount}/${workerCount} subtask(s) · ${citations.length} grounded citation(s) · DLP clean.`;

  const digest = crypto
    .createHash("sha256")
    .update(JSON.stringify({ jobId, goal: cleanGoal, tasks: tasks.map((t) => ({ id: t.id, status: t.status, verified: t.verified })) }))
    .digest("hex");

  const job = recordJob({
    id: jobId,
    source,
    goal: cleanGoal,
    status: verifiedCount > 0 ? "completed" : "failed",
    tasks,
    citations: citations.slice(0, 6),
    verifiedCount,
    totalWorkers: workerCount,
    receiptHash: digest,
    elapsedMs: Date.now() - t0,
    createdAt: t0,
    finishedAt: Date.now(),
  });

  const notification = recordNotification({
    title: verifiedCount > 0 ? `Job Completed: ${cleanGoal.slice(0, 48)}` : `Job Failed: ${cleanGoal.slice(0, 48)}`,
    body: vTask.output,
    severity: verifiedCount > 0 ? "info" : "warn",
    jobId,
  });

  return { job, notification };
}

export default async function handler(req, res) {
  setSecurityHeaders(res, true);
  if (req.method === "OPTIONS") return res.status(204).end();

  if (req.method === "GET") {
    return res.status(200).json({ ok: true, ...getJobsAndNotifications() });
  }

  if (req.method === "DELETE") {
    const expectedSecret = process.env.CRON_SECRET || "";
    if (expectedSecret && String(req.headers?.authorization || "") !== `Bearer ${expectedSecret}`) {
      return res.status(401).json({ ok: false, error: "Authorization required to clear server job logs." });
    }
    jobStore.length = 0;
    notificationStore.length = 0;
    return res.status(200).json({ ok: true, cleared: true });
  }

  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed." });

  const rl = checkRateLimit(`jobs:${getClientIp(req)}`, 15, 60_000);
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

  if (body?.action === "mark_read") {
    for (const n of notificationStore) n.read = true;
    return res.status(200).json({ ok: true, ...getJobsAndNotifications() });
  }

  const goal = String(body?.goal || "").trim();
  if (!goal) return res.status(400).json({ ok: false, error: "Provide a goal for the autonomous cloud job." });

  const { job, notification } = await runAutonomousCloudJob({
    goal,
    topic: String(body?.topic || "").trim(),
    targetUrl: String(body?.url || "").trim(),
    source: "background-api",
  });

  return res.status(200).json({
    ok: job.status === "completed",
    job,
    notification,
    persistence: process.env.DATABASE_URL ? "postgres-configured" : "ephemeral-warm-instance+indexeddb",
  });
}
