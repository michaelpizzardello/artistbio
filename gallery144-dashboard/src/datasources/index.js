// Chooses the data source based on DATA_SOURCE, and degrades gracefully to
// sample data (with a visible notice) if Xero isn't configured/connected/up.
import * as mock from "./mock.js";
import * as xero from "./xero.js";
import { isConfigured, isConnected } from "../xero/auth.js";

export async function getMetrics(now = new Date()) {
  const mode = (process.env.DATA_SOURCE || "mock").toLowerCase();
  if (mode !== "xero") return mock.getMetrics(now);

  if (!isConfigured()) {
    return withNotice(await mock.getMetrics(now), "Xero not configured — showing sample data.");
  }
  if (!isConnected()) {
    return withNotice(await mock.getMetrics(now), "Not connected to Xero yet — open /xero/connect.");
  }
  try {
    return await xero.getMetrics(now);
  } catch (err) {
    return withNotice(await mock.getMetrics(now), `Xero error (showing sample data): ${err.message}`);
  }
}

function withNotice(metrics, notice) {
  return { ...metrics, notice };
}
