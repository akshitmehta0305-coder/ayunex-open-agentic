export type PlanId = "free" | "pro" | "enterprise";

export interface PlanSpec {
  id: PlanId;
  name: string;
  priceMonthlyUsd: number | null;
  monthlyAgentRuns: number;
  maxEncryptedFiles: number;
  maxFileSizeMb: number;
  maxParallelAgents: number;
  features: string[];
}

export const SAAS_PLANS: PlanSpec[] = [
  {
    id: "free",
    name: "Free",
    priceMonthlyUsd: 0,
    monthlyAgentRuns: 100,
    maxEncryptedFiles: 10,
    maxFileSizeMb: 5,
    maxParallelAgents: 4,
    features: [
      "11 specialized agents (Open Agentic Web)",
      "AES-256-GCM encrypted browser vault",
      "Cloud Search, Browse & Research Workflows",
      "BYOK keys + optional Desktop Power Mode",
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
    features: [
      "Everything in Free",
      "Managed Fast → Powerful cloud AI routing",
      "Multi-device encrypted Postgres sync",
      "Priority Vision, OCR & scheduled workflows",
    ],
  },
  {
    id: "enterprise",
    name: "Enterprise",
    priceMonthlyUsd: null,
    monthlyAgentRuns: 100_000,
    maxEncryptedFiles: 5000,
    maxFileSizeMb: 100,
    maxParallelAgents: 11,
    features: [
      "Everything in Pro",
      "SSO / SAML, retention & audit export",
      "Dedicated zero-trust deployment & SLA",
      "Custom agent marketplace governance",
    ],
  },
];

export function checkQuota(planId: PlanId, runsUsed: number): { allowed: boolean; remaining: number; limit: number } {
  const plan = SAAS_PLANS.find((p) => p.id === planId) || SAAS_PLANS[0];
  const remaining = Math.max(0, plan.monthlyAgentRuns - runsUsed);
  return {
    allowed: runsUsed < plan.monthlyAgentRuns,
    remaining,
    limit: plan.monthlyAgentRuns,
  };
}
