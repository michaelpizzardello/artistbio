// Xero OAuth2 — the FREE "Authorization Code" flow.
//
// One-time: the user visits /xero/connect, logs in, and approves. We exchange
// the returned code for an access token + refresh token and store them locally.
// After that the dashboard refreshes the access token automatically (refresh
// tokens are valid for 60 days of inactivity, so daily use never expires).
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const TOKENS_PATH = join(__dirname, "..", "..", "data", ".xero-tokens.json");

const AUTHORIZE_URL = "https://login.xero.com/identity/connect/authorize";
const TOKEN_URL = "https://identity.xero.com/connect/token";
const CONNECTIONS_URL = "https://api.xero.com/connections";

// Read-only scopes — everything the dashboard needs, nothing it doesn't.
const SCOPES = [
  "openid",
  "profile",
  "email",
  "offline_access",
  "accounting.reports.read",
  "accounting.transactions.read",
  "accounting.settings.read",
].join(" ");

function env() {
  const clientId = process.env.XERO_CLIENT_ID;
  const clientSecret = process.env.XERO_CLIENT_SECRET;
  const redirectUri = process.env.XERO_REDIRECT_URI || "http://localhost:4144/xero/callback";
  const tenantName = process.env.XERO_TENANT_NAME || "";
  if (!clientId || !clientSecret) {
    throw new Error(
      "Xero is not configured. Set XERO_CLIENT_ID and XERO_CLIENT_SECRET in .env (see README)."
    );
  }
  return { clientId, clientSecret, redirectUri, tenantName };
}

function basicAuthHeader() {
  const { clientId, clientSecret } = env();
  return "Basic " + Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
}

export function isConfigured() {
  return Boolean(process.env.XERO_CLIENT_ID && process.env.XERO_CLIENT_SECRET);
}

export function isConnected() {
  return existsSync(TOKENS_PATH);
}

function readTokens() {
  if (!existsSync(TOKENS_PATH)) return null;
  return JSON.parse(readFileSync(TOKENS_PATH, "utf8"));
}

function writeTokens(tokens) {
  mkdirSync(dirname(TOKENS_PATH), { recursive: true });
  writeFileSync(TOKENS_PATH, JSON.stringify(tokens, null, 2));
}

export function getAuthorizeUrl(state = "gallery144") {
  const { clientId, redirectUri } = env();
  const params = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: SCOPES,
    state,
  });
  return `${AUTHORIZE_URL}?${params.toString()}`;
}

async function postToken(body) {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: {
      Authorization: basicAuthHeader(),
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams(body).toString(),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Xero token request failed (${res.status}): ${text}`);
  }
  return res.json();
}

// Exchange the one-time authorization code for tokens, then resolve the tenant.
export async function exchangeCode(code) {
  const { redirectUri, tenantName } = env();
  const token = await postToken({
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
  });

  const connections = await fetchConnections(token.access_token);
  if (!connections.length) {
    throw new Error("No Xero organisations are connected to this login.");
  }
  const match = tenantName
    ? connections.find((c) => c.tenantName?.toLowerCase() === tenantName.toLowerCase())
    : null;
  const chosen = match || connections[0];

  persist(token, chosen);
  return { tenantName: chosen.tenantName, allTenants: connections.map((c) => c.tenantName) };
}

function persist(token, tenant) {
  writeTokens({
    access_token: token.access_token,
    refresh_token: token.refresh_token,
    expires_at: Date.now() + (token.expires_in - 60) * 1000, // refresh 60s early
    tenant_id: tenant.tenantId,
    tenant_name: tenant.tenantName,
  });
}

async function refresh() {
  const tokens = readTokens();
  if (!tokens?.refresh_token) {
    throw new Error("Not connected to Xero yet. Visit /xero/connect first.");
  }
  const token = await postToken({
    grant_type: "refresh_token",
    refresh_token: tokens.refresh_token,
  });
  writeTokens({
    ...tokens,
    access_token: token.access_token,
    refresh_token: token.refresh_token,
    expires_at: Date.now() + (token.expires_in - 60) * 1000,
  });
  return token.access_token;
}

// Returns a valid access token, refreshing if needed.
export async function getAccessToken() {
  const tokens = readTokens();
  if (!tokens) throw new Error("Not connected to Xero yet. Visit /xero/connect first.");
  if (tokens.access_token && tokens.expires_at && Date.now() < tokens.expires_at) {
    return tokens.access_token;
  }
  return refresh();
}

export function getTenantId() {
  const tokens = readTokens();
  if (!tokens?.tenant_id) throw new Error("No Xero tenant stored. Reconnect via /xero/connect.");
  return tokens.tenant_id;
}

export function getTenantName() {
  return readTokens()?.tenant_name || null;
}

async function fetchConnections(accessToken) {
  const res = await fetch(CONNECTIONS_URL, {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`Failed to list Xero connections (${res.status})`);
  return res.json();
}
