// Live data source — pulls real numbers from Xero via the read-only reports.
import { getXeroMetrics } from "../xero/reports.js";

export async function getMetrics(now = new Date()) {
  return getXeroMetrics(now);
}
