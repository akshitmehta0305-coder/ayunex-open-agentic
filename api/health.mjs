import { listConfiguredServerProviders, setSecurityHeaders } from "./_security.mjs";

export default function handler(req, res) {
  setSecurityHeaders(res, true);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });

  // Never expose secret values — only provider names and booleans.
  const serverProviders = listConfiguredServerProviders();
  return res.status(200).json({
    ok: true,
    service: "ayunex-cloud-os",
    version: "5.0.0",
    mode: "cloud-serverless",
    cloudLlmReady: serverProviders.length > 0,
    configuredServerProviders: serverProviders,
    databaseConnected: Boolean(process.env.DATABASE_URL),
    cloudTools: ["search", "browse", "chat", "health"],
    zeroTrust: {
      ssrfGuard: true,
      dlpRedaction: true,
      rateLimiting: true,
      noModelTraining: true,
      noSecretLogging: true,
    },
    timestamp: new Date().toISOString(),
  });
}
