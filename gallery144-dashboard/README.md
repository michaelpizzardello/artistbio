# Gallery144 — Daily Dashboard

A gamified, daily-glance dashboard for **Gallery144**. Turns your goals into
streaks, live numbers, and unlockable "dreams" — built in the spirit of Tim
Ferriss (price the dream, measure the inputs) and Naval (one North Star,
leverage, long-term games).

It runs **on mock data out of the box** (zero setup), and can pull **live data
from Xero for free** when you're ready.

## What's on it

- **⭐ North Star** — the one thing it's all for (editable).
- **🔥 Daily Engine** — streaks you control: *1 Post a Day*, *1 Sale a Week*.
- **💰 The Numbers** — live from your books: *$30k month*, *Rent funded*.
- **🔓 Dreams to Unlock** — *New York*, *Shyonnu Retreat 2027* unlock as the
  gallery earns enough to fund them.
- **🧱 Quest Log** — milestones (*Media feature*, *Hire an EA*, *Sold-out show*,
  *John Aslanidis*, *Sydney Contemporary 2027*) and the *10-Exhibition Streak*.
- **XP & Levels** — Solo Operator → Established Gallery.

## Quick start (no Xero needed)

```bash
cd gallery144-dashboard
npm install
cp .env.example .env      # defaults to DATA_SOURCE=mock
npm start
```

Open <http://localhost:4144>. Your progress (streaks, milestones, counters) is
saved to `data/state.json` locally.

## Hooking up live Xero data — the FREE path ($0)

Xero's standard "Auth Code" integration is free for up to 5 organisations — no
plan, no card. (The paid "Custom Connection" at ~US$5/mo is **not** needed.)

**1. Create a free Xero app** at <https://developer.xero.com/app/manage> →
**New app**:

- Integration type: **Web app** (standard auth code)
- "Use Xero data to train an AI model?": **No**
- Company URL: `http://localhost:4144`
- **Redirect URI: `http://localhost:4144/xero/callback`** ← must match exactly

Then open the app → **Configuration** → copy the **Client ID** and **Generate a
secret**.

> 💡 Don't want to touch your live books yet? Connect Xero's free **Demo
> Company** instead — same steps, zero risk.

**2. Put the credentials in `.env`** (this file is git-ignored — secrets never
get committed):

```env
DATA_SOURCE=xero
XERO_CLIENT_ID=your-client-id
XERO_CLIENT_SECRET=your-client-secret
XERO_REDIRECT_URI=http://localhost:4144/xero/callback
# Optional: pin to a specific org if your login sees several
XERO_TENANT_NAME=Gallery144
```

**3. Connect once.** Start the app (`npm start`) and visit
<http://localhost:4144/xero/connect>. Log in, approve, done. Tokens are stored
in `data/.xero-tokens.json` (git-ignored) and refresh automatically.

**4. Verify it worked:**

```bash
npm run xero:verify
```

This prints your real revenue/profit if the connection is live.

## Make it yours

Edit `config/goals.json` to change goals, targets, costs, XP, levels, the North
Star, and the daily prompts. Money targets (the $30k month, rent amount, dream
costs) are placeholders — set them to your real numbers. You can also adjust
targets live from the dashboard.

## Data the dashboard reads from Xero (read-only)

| Dashboard figure | Xero source |
| --- | --- |
| Revenue this/last month, FY-to-date | Profit & Loss report |
| Net profit (funds the dreams) | Profit & Loss report |
| Cash balance | Balance Sheet report |
| Sales this week/month, last sale | Invoices (ACCREC) |

Scopes requested are all read-only: `accounting.reports.read`,
`accounting.transactions.read`, `accounting.settings.read`, `offline_access`.

## Project structure

```
gallery144-dashboard/
├── config/goals.json        # your goals, levels, prompts (edit me)
├── src/
│   ├── server.js            # Express server + API + Xero connect flow
│   ├── store.js             # loads config, persists progress to data/state.json
│   ├── datasources/         # mock | xero | selector
│   ├── dashboard/model.js   # streaks, progress, XP/levels (pure logic)
│   └── xero/                # auth (OAuth2) + reports (API calls + parsers)
├── public/                  # the dashboard UI
├── scripts/verify-xero.js   # connectivity check
└── data/                    # runtime state + tokens (git-ignored)
```

## Notes

- **Secrets** live only in `.env` and `data/.xero-tokens.json`, both git-ignored.
  Never commit them or paste them into chat.
- This is a personal, local tool. If you ever host it, put it behind auth — it
  exposes your financials.
- It's a self-contained project; it can be lifted out into its own git repo at
  any time.
