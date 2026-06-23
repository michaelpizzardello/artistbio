import "dotenv/config";
import express from "express";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  loadConfig,
  loadState,
  logCheckin,
  removeCheckin,
  toggleMilestone,
  bumpCounter,
  setOverride,
  saveState,
} from "./store.js";
import { getMetrics } from "./datasources/index.js";
import { buildDashboard } from "./dashboard/model.js";
import {
  isConfigured,
  isConnected,
  getAuthorizeUrl,
  exchangeCode,
  getTenantName,
} from "./xero/auth.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 4144);

const app = express();
app.use(express.json());
app.use(express.static(join(__dirname, "..", "public")));

function todayKey() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

// --- dashboard data ---------------------------------------------------------

app.get("/api/dashboard", async (_req, res) => {
  try {
    const config = loadConfig();
    const state = loadState();
    const metrics = await getMetrics(new Date());
    res.json(buildDashboard(config, state, metrics, new Date()));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/status", (_req, res) => {
  res.json({
    dataSource: (process.env.DATA_SOURCE || "mock").toLowerCase(),
    xeroConfigured: isConfigured(),
    xeroConnected: isConnected(),
    tenant: isConnected() ? getTenantName() : null,
  });
});

// --- progress mutations -----------------------------------------------------

// Toggle today's check-in for a daily/weekly streak goal.
app.post("/api/checkin/:goalId", (req, res) => {
  const { goalId } = req.params;
  const key = todayKey();
  const state = loadState();
  const already = (state.checkins[goalId] || []).includes(key);
  if (already) removeCheckin(goalId, key);
  else logCheckin(goalId, key);
  res.json({ ok: true, doneToday: !already });
});

app.post("/api/milestone/:goalId", (req, res) => {
  const { goalId } = req.params;
  const updated = toggleMilestone(goalId, req.body?.done);
  res.json({ ok: true, done: !!updated.milestones[goalId] });
});

app.post("/api/counter/:goalId", (req, res) => {
  const { goalId } = req.params;
  const delta = Number(req.body?.delta ?? 1);
  const updated = bumpCounter(goalId, delta);
  res.json({ ok: true, count: updated.counters[goalId] || 0 });
});

app.post("/api/override/:goalId", (req, res) => {
  const { goalId } = req.params;
  setOverride(goalId, req.body || {});
  res.json({ ok: true });
});

app.post("/api/north-star", (req, res) => {
  const state = loadState();
  state.northStar = String(req.body?.text || "").trim() || null;
  saveState(state);
  res.json({ ok: true, northStar: state.northStar });
});

// --- Xero one-time connect flow (free auth code) ----------------------------

app.get("/xero/connect", (_req, res) => {
  if (!isConfigured()) {
    return res
      .status(400)
      .send("Xero isn't configured. Add XERO_CLIENT_ID and XERO_CLIENT_SECRET to .env, then restart.");
  }
  res.redirect(getAuthorizeUrl());
});

app.get("/xero/callback", async (req, res) => {
  const { code, error } = req.query;
  if (error) return res.status(400).send(`Xero returned an error: ${error}`);
  if (!code) return res.status(400).send("Missing authorization code.");
  try {
    const { tenantName, allTenants } = await exchangeCode(String(code));
    res.send(
      `<html><body style="font-family:system-ui;max-width:640px;margin:60px auto;line-height:1.6">
        <h2>✅ Connected to Xero</h2>
        <p>Organisation: <b>${tenantName}</b></p>
        <p>${allTenants.length > 1 ? `Other orgs available: ${allTenants.join(", ")}. Set XERO_TENANT_NAME in .env to switch.` : ""}</p>
        <p>Set <code>DATA_SOURCE=xero</code> in your .env (if not already) and restart, then
        <a href="/">open your dashboard</a>.</p>
      </body></html>`
    );
  } catch (err) {
    res.status(500).send(`Connect failed: ${err.message}`);
  }
});

app.listen(PORT, () => {
  console.log(`\n  Gallery144 dashboard → http://localhost:${PORT}`);
  console.log(`  Data source: ${(process.env.DATA_SOURCE || "mock").toLowerCase()}`);
  if ((process.env.DATA_SOURCE || "mock").toLowerCase() === "xero" && !isConnected()) {
    console.log(`  Connect Xero once → http://localhost:${PORT}/xero/connect\n`);
  } else {
    console.log("");
  }
});
