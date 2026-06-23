// Sample numbers so the dashboard is fully usable with zero setup.
// Swap to live Xero data by setting DATA_SOURCE=xero in .env.
export async function getMetrics(now = new Date()) {
  return {
    source: "mock",
    currency: "AUD",
    asOf: now.toISOString(),
    revenueThisMonth: 18400,
    revenueLastMonth: 22150,
    revenueFYTD: 96250,
    netProfitFYTD: 11200,
    cashBalance: 14750,
    salesThisMonthCount: 9,
    salesThisWeekCount: 2,
    lastSaleDate: new Date(now.getTime() - 2 * 86400000).toISOString().slice(0, 10),
  };
}
