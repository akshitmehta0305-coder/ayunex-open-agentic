import express from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.join(__dirname, "dist");
const port = Number.parseInt(process.env.PORT || "3000", 10);
const isProd = process.env.NODE_ENV === "production";

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);

// Security headers on all responses
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  if (isProd) {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  next();
});

// Explicit CORS GET/OPTIONS headers for Open Agentic Web discovery endpoints
const DISCOVERY_PATHS = [
  "/agent-manifest.json",
  "/.well-known/agent.json",
  "/llms.txt",
  "/llms-full.txt",
  "/manifest.webmanifest",
];

function applyDiscoveryCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
}

app.use((req, res, next) => {
  const isDiscovery =
    DISCOVERY_PATHS.includes(req.path) || req.path.startsWith("/agentic/");
  if (isDiscovery) {
    applyDiscoveryCors(res);
    if (req.method === "OPTIONS") {
      res.sendStatus(204);
      return;
    }
    if (req.path.endsWith(".json")) {
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Cache-Control", "public, max-age=300");
    } else if (req.path.endsWith(".txt")) {
      res.setHeader("Content-Type", "text/plain; charset=utf-8");
    }
  }
  next();
});

// Health endpoint for Railway deployment readiness
app.get("/healthz", (_req, res) => {
  res.status(200).json({ ok: true, service: "ayunex-open-agentic", version: "5.0.0" });
});

// Serve service worker without aggressive caching so updates propagate quickly
app.get("/sw.js", (_req, res) => {
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Content-Type", "application/javascript; charset=utf-8");
  res.sendFile(path.join(distDir, "sw.js"), { dotfiles: "allow" });
});

// Static assets from Vite dist/
app.use(
  express.static(distDir, {
    index: false,
    dotfiles: "allow", // required so /.well-known/agent.json is served!
    setHeaders: (res, filePath) => {
      if (filePath.includes(`${path.sep}assets${path.sep}`)) {
        res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      }
    },
  }),
);

// SPA fallback for client routes (never mask missing .json/.txt/.js/.css files)
app.use((req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.sendStatus(405);
    return;
  }
  if (req.path.startsWith("/.well-known/") || req.path.startsWith("/agentic/")) {
    res.status(404).json({ error: "Discovery resource not found" });
    return;
  }
  const indexFile = path.join(distDir, "index.html");
  if (!fs.existsSync(indexFile)) {
    res.status(503).send("Build missing. Run npm run build first.");
    return;
  }
  res.setHeader("Cache-Control", "no-cache");
  res.sendFile(indexFile, { dotfiles: "allow" });
});

app.listen(port, "0.0.0.0", () => {
  console.log(`AYUNEX 5.0 listening on http://0.0.0.0:${port} (NODE_ENV=${process.env.NODE_ENV || "development"})`);
});
