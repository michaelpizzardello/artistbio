// Thin wrappers over the Xero Accounting API endpoints we need, plus parsers
// that turn Xero's nested report JSON into plain numbers.
import { getAccessToken, getTenantId } from "./auth.js";

const API_BASE = "https://api.xero.com/api.xro/2.0";

async function xeroGet(path) {
  const accessToken = await getAccessToken();
  const tenantId = getTenantId();
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Xero-tenant-id": tenantId,
      Accept: "application/json",
    },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Xero API ${path} failed (${res.status}): ${text}`);
  }
  return res.json();
}

// --- number / date helpers --------------------------------------------------

// "1,234.50" -> 1234.5 ; "(500.00)" -> -500
function num(value) {
  if (value == null || value === "") return 0;
  const negative = /^\(.*\)$/.test(String(value).trim());
  const cleaned = String(value).replace(/[(),$]/g, "").trim();
  const n = parseFloat(cleaned);
  if (Number.isNaN(n)) return 0;
  return negative ? -n : n;
}

function ymd(date) {
  return date.toISOString().slice(0, 10);
}

function xeroDateLiteral(date) {
  return `DateTime(${date.getFullYear()},${date.getMonth() + 1},${date.getDate()})`;
}

// Flatten a Xero report into a Map of lowercased-label -> last numeric value.
function flattenReport(report) {
  const out = new Map();
  const rows = report?.Reports?.[0]?.Rows || [];
  const walk = (rowList) => {
    for (const row of rowList) {
      if (row.Rows) walk(row.Rows);
      const cells = row.Cells;
      if (Array.isArray(cells) && cells.length >= 2) {
        const label = String(cells[0]?.Value ?? "").trim().toLowerCase();
        if (!label) continue;
        // last cell with a numeric-looking value
        for (let i = cells.length - 1; i >= 1; i--) {
          const raw = cells[i]?.Value;
          if (raw != null && raw !== "" && /\d/.test(String(raw))) {
            out.set(label, num(raw));
            break;
          }
        }
      }
    }
  };
  walk(rows);
  return out;
}

function pick(map, candidates) {
  for (const c of candidates) {
    const key = c.toLowerCase();
    if (map.has(key)) return map.get(key);
  }
  return 0;
}

// --- report fetchers --------------------------------------------------------

async function profitAndLoss(fromDate, toDate) {
  const report = await xeroGet(
    `/Reports/ProfitAndLoss?fromDate=${ymd(fromDate)}&toDate=${ymd(toDate)}`
  );
  const map = flattenReport(report);
  return {
    income: pick(map, [
      "Total Income",
      "Total Trading Income",
      "Total Operating Income",
      "Total Revenue",
    ]),
    netProfit: pick(map, [
      "Net Profit",
      "Net Profit / (Loss)",
      "Net Profit/(Loss)",
      "Profit (Loss) for the period",
      "Profit",
    ]),
  };
}

async function bankBalance(date) {
  const report = await xeroGet(`/Reports/BalanceSheet?date=${ymd(date)}`);
  const map = flattenReport(report);
  return pick(map, ["Total Bank", "Total Cash", "Cash and cash equivalents"]);
}

async function salesInvoices(sinceDate) {
  const where = encodeURIComponent(`Type=="ACCREC" AND Date>=${xeroDateLiteral(sinceDate)}`);
  const data = await xeroGet(
    `/Invoices?where=${where}&Statuses=AUTHORISED,PAID&order=Date%20DESC&page=1`
  );
  return (data.Invoices || []).map((inv) => ({
    date: inv.DateString || inv.Date,
    total: num(inv.Total),
  }));
}

// --- public: one call that assembles all dashboard metrics ------------------

export async function getXeroMetrics(now = new Date()) {
  const fyStartMonth = Number(process.env.FY_START_MONTH || 7); // July default (AU)
  const year = now.getFullYear();
  const fyStart =
    now.getMonth() + 1 >= fyStartMonth
      ? new Date(year, fyStartMonth - 1, 1)
      : new Date(year - 1, fyStartMonth - 1, 1);

  const startOfMonth = new Date(year, now.getMonth(), 1);
  const startOfLastMonth = new Date(year, now.getMonth() - 1, 1);
  const endOfLastMonth = new Date(year, now.getMonth(), 0);

  // Week starts Monday
  const day = (now.getDay() + 6) % 7;
  const startOfWeek = new Date(year, now.getMonth(), now.getDate() - day);

  const [thisMonth, lastMonth, fytd, cash, invoicesSinceMonth] = await Promise.all([
    profitAndLoss(startOfMonth, now),
    profitAndLoss(startOfLastMonth, endOfLastMonth),
    profitAndLoss(fyStart, now),
    bankBalance(now),
    salesInvoices(startOfMonth),
  ]);

  const startOfWeekKey = ymd(startOfWeek);
  const salesThisWeekCount = invoicesSinceMonth.filter((i) => (i.date || "") >= startOfWeekKey).length;
  const lastSaleDate = invoicesSinceMonth[0]?.date || null;

  return {
    source: "xero",
    currency: process.env.XERO_CURRENCY || "AUD",
    asOf: now.toISOString(),
    revenueThisMonth: thisMonth.income,
    revenueLastMonth: lastMonth.income,
    revenueFYTD: fytd.income,
    netProfitFYTD: fytd.netProfit,
    cashBalance: cash,
    salesThisMonthCount: invoicesSinceMonth.length,
    salesThisWeekCount,
    lastSaleDate,
  };
}

// Lightweight connectivity probe used by `npm run xero:verify`.
export async function probe(now = new Date()) {
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const pnl = await profitAndLoss(startOfMonth, now);
  return { revenueThisMonth: pnl.income, netProfit: pnl.netProfit };
}
