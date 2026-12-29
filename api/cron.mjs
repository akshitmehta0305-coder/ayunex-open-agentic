import { setSecurityHeaders } from "./_security.mjs";
import { runAutonomousCloudJob } from "./jobs.mjs";

/**
 * 24/7 Cloud Scheduler endpoint invoked by Vercel Cron (`vercel.json` -> crons).
 * When CRON_SECRET is configured, strictly requires `Authorization: Bearer <CRON_SECRET>`.
 */
export default async function handler(req, res) {
  setSecurityHeaders(res, true);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET" && req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed." });
  }

  const expectedSecret = process.env.CRON_SECRET || "";
  if (expectedSecret) {
    const auth = String(req.headers?.authorization || "");
    if (auth !== `Bearer ${expectedSecret}`) {
      return res.status(401).json({ ok: false, error: "Unauthorized cron invocation." });
    }
  }

  const isVercelCron = Boolean(req.headers?.["x-vercel-cron"]);
  const { job, notification } = await runAutonomousCloudJob({
    goal: "Daily autonomous AI & Open Agentic Web briefing + health verification",
    topic: "AI agents Open Agentic Web",
    targetUrl: "https://ayunex-open-agentic.vercel.app/api/health",
    source: isVercelCron ? "vercel-cron-24x7" : "manual-cron-trigger",
  });

  return res.status(200).json({
    ok: job.status === "completed",
    schedule: "0 3 * * * (UTC daily — Vercel Hobby compatible)",
    cronSecretProtected: Boolean(expectedSecret),
    triggeredBy: isVercelCron ? "vercel-cron" : "manual",
    job,
    notification,
  });
}
