import { setSecurityHeaders } from "./_security.mjs";

export const PLANS = [
  {
    id: "free",
    name: "Free",
    priceMonthlyUsd: 0,
    monthlyAgentRuns: 100,
    maxEncryptedFiles: 10,
    maxFileSizeMb: 5,
    maxParallelAgents: 4,
    cloudWorkflows: true,
    streamingChat: true,
    desktopPowerMode: true,
    features: [
      "11 specialized agents (Open Agentic Web)",
      "AES-256-GCM encrypted browser vault",
      "Cloud Search, Browse & Research Workflows",
      "BYOK API keys + optional Desktop Power Mode",
    ],
  },
  {
    id: "pro",
    name: "Pro",
    priceMonthlyUsd: 19,
    monthlyAgentRuns: 2500,
    maxEncryptedFiles: 250,
    maxFileSizeMb: 25,
    maxParallelAgents: 8,
    cloudWorkflows: true,
    streamingChat: true,
    desktopPowerMode: true,
    features: [
      "Everything in Free",
      "Managed server AI routing (Fast → Powerful)",
      "Multi-device encrypted Postgres sync",
      "Priority Vision, OCR & scheduled workflows",
    ],
  },
  {
    id: "enterprise",
    name: "Enterprise",
    priceMonthlyUsd: null,
    monthlyAgentRuns: 100000,
    maxEncryptedFiles: 5000,
    maxFileSizeMb: 100,
    maxParallelAgents: 11,
    cloudWorkflows: true,
    streamingChat: true,
    desktopPowerMode: true,
    features: [
      "Everything in Pro",
      "SSO / SAML, custom retention & audit export",
      "Dedicated zero-trust deployment & VPC routing",
      "Custom agent marketplace & SLA support",
    ],
  },
];

export default function handler(req, res) {
  setSecurityHeaders(res, true);
  if (req.method === "OPTIONS") return res.status(204).end();

  const stripeReady = Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_PRO_PRICE_ID);
  if (req.method === "GET") {
    return res.status(200).json({
      ok: true,
      stripeConfigured: stripeReady,
      currentPlan: "free",
      plans: PLANS,
    });
  }
  if (req.method === "POST") {
    if (!stripeReady) {
      return res.status(503).json({
        ok: false,
        error: "Stripe checkout is not configured on this deployment yet. Set STRIPE_SECRET_KEY and STRIPE_PRO_PRICE_ID in Vercel Project Settings.",
      });
    }
    return res.status(501).json({
      ok: false,
      error: "Connect authenticated user session (AYUNEX_SESSION_SECRET + DATABASE_URL) before creating live Stripe checkout sessions.",
    });
  }
  return res.status(405).json({ error: "Method not allowed" });
}
