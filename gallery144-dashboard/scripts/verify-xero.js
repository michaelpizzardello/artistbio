// Standalone connectivity check — proves live data can be pulled, end to end.
// Run with: npm run xero:verify
import "dotenv/config";
import { isConfigured, isConnected, getTenantName } from "../src/xero/auth.js";
import { probe } from "../src/xero/reports.js";

async function main() {
  console.log("\nGallery144 — Xero connection check\n----------------------------------");

  if (!isConfigured()) {
    console.log("✗ Not configured. Add XERO_CLIENT_ID and XERO_CLIENT_SECRET to .env.");
    process.exit(1);
  }
  console.log("✓ Credentials found in .env");

  if (!isConnected()) {
    console.log("✗ Not connected yet. Start the app (npm start) and visit /xero/connect once.");
    process.exit(1);
  }
  console.log(`✓ Connected to: ${getTenantName()}`);

  try {
    const data = await probe(new Date());
    console.log("✓ Live data reachable:");
    console.log(`    Revenue this month: ${data.revenueThisMonth}`);
    console.log(`    Net profit (period): ${data.netProfit}`);
    console.log("\n🎉 Live Xero data is hooked up and working.\n");
  } catch (err) {
    console.log(`✗ API call failed: ${err.message}`);
    process.exit(1);
  }
}

main();
