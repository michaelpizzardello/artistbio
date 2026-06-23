// Front-end: fetch the dashboard model and render it. All progress actions
// POST back to the server, then re-render.

const $ = (sel) => document.querySelector(sel);

async function api(path, method = "GET", body) {
  const res = await fetch(path, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || res.statusText);
  return res.json();
}

function pct(p) {
  return Math.round((p || 0) * 100) + "%";
}

function bar(progress) {
  return `<div class="bar"><span style="width:${pct(progress)}"></span></div>`;
}

// --- renderers --------------------------------------------------------------

function renderHeader(d) {
  $("#northStar").textContent = d.northStar || "Set your North Star";
  $("#asof").textContent = d.asOf ? "as of " + new Date(d.asOf).toLocaleString() : "";
  const src = $("#source");
  src.textContent = d.source === "xero" ? "● live · Xero" : "● sample data";
  src.classList.toggle("live", d.source === "xero");

  const notice = $("#notice");
  if (d.notice) {
    notice.textContent = d.notice;
    notice.classList.remove("hidden");
  } else {
    notice.classList.add("hidden");
  }

  const lvl = d.level;
  $("#levelNum").textContent = lvl.level;
  $("#levelName").textContent = lvl.name;
  $("#xpFill").style.width = pct(lvl.progress);
  $("#xpText").textContent = lvl.nextName
    ? `${d.totalXp} XP · ${lvl.xpToNext} XP to ${lvl.nextName}`
    : `${d.totalXp} XP · max level`;

  $("#prompt").textContent = d.prompt || "";
}

function streakCard(g) {
  if (g.cadence === "weekly") {
    const btn = g.doneThisWeek
      ? `<button class="btn done" data-action="checkin" data-id="${g.id}">✓ This week logged</button>`
      : `<button class="btn" data-action="checkin" data-id="${g.id}">Log a sale this week</button>`;
    return card(g, `
      <div class="streak-row"><span class="flame">🔥</span>
        <span><span class="streak-num">${g.streak}</span> <span class="streak-unit">week streak</span></span>
      </div>
      <div class="cstatus">${g.status}</div>
      ${g.autoDone ? "" : btn}
    `);
  }
  const btn = g.doneToday
    ? `<button class="btn done" data-action="checkin" data-id="${g.id}">✓ Done today</button>`
    : `<button class="btn" data-action="checkin" data-id="${g.id}">Log today</button>`;
  return card(g, `
    <div class="streak-row"><span class="flame">🔥</span>
      <span><span class="streak-num">${g.streak}</span> <span class="streak-unit">day streak</span></span>
    </div>
    <div class="cstatus">${g.status}${g.longest ? ` · best ${g.longest}` : ""}</div>
    ${btn}
  `);
}

function moneyCard(g) {
  const deadline = g.deadline
    ? `<div class="cd">${g.daysLeft >= 0 ? g.daysLeft + " days left" : "past due"} · ${g.deadline}</div>`
    : "";
  return card(g, `
    <div class="cd">${g.description}</div>
    ${deadline}
    ${bar(g.progress)}
    <div class="figs"><span>${g.valueLabel}</span><span>${g.targetLabel}</span></div>
    <div class="cstatus">${g.status}</div>
  `);
}

function dreamCard(g) {
  return card(g, `
    <div class="lock-icon">${g.unlocked ? "🔓" : "🔒"}</div>
    <div class="cd">${g.description}</div>
    ${bar(g.progress)}
    <div class="figs"><span>${g.fundingLabel}</span><span>${g.costLabel}</span></div>
    <div class="cstatus">${g.status}</div>
  `, g.unlocked ? "" : "locked");
}

function questCard(g) {
  if (g.kind === "counter") {
    return card(g, `
      <div class="cd">${g.description}</div>
      ${bar(g.progress)}
      <div class="counter-ctl">
        <button data-action="counter-minus" data-id="${g.id}">−</button>
        <span class="count">${g.count} / ${g.target}</span>
        <button data-action="counter-plus" data-id="${g.id}">+</button>
      </div>
    `);
  }
  const btn = g.done
    ? `<button class="btn done" data-action="milestone" data-id="${g.id}">✓ Done (+${g.xp} XP)</button>`
    : `<button class="btn ghost" data-action="milestone" data-id="${g.id}">Mark done (+${g.xp} XP)</button>`;
  return card(g, `<div class="cd">${g.description}</div><div class="cstatus">${g.status}</div>${btn}`);
}

function card(g, inner, extraClass = "") {
  return `<div class="card ${g.color || "yellow"} ${extraClass}">
    <div class="ct">${g.title}</div>${inner}
  </div>`;
}

function renderGroup(sel, items, fn) {
  $(sel).innerHTML = items.map(fn).join("");
}

// --- load + events ----------------------------------------------------------

async function load() {
  const d = await api("/api/dashboard");
  renderHeader(d);
  renderGroup("#daily", d.groups.daily, streakCard);
  renderGroup("#money", d.groups.money, moneyCard);
  renderGroup("#dreams", d.groups.dreams, dreamCard);
  renderGroup("#quest", d.groups.quest, questCard);
}

document.addEventListener("click", async (e) => {
  const btn = e.target.closest("[data-action]");
  if (!btn) return;
  const id = btn.dataset.id;
  const action = btn.dataset.action;
  try {
    if (action === "checkin") await api(`/api/checkin/${id}`, "POST");
    else if (action === "milestone") await api(`/api/milestone/${id}`, "POST");
    else if (action === "counter-plus") await api(`/api/counter/${id}`, "POST", { delta: 1 });
    else if (action === "counter-minus") await api(`/api/counter/${id}`, "POST", { delta: -1 });
    await load();
  } catch (err) {
    alert("Couldn't save: " + err.message);
  }
});

$("#northStar").addEventListener("click", async () => {
  const text = prompt("Your North Star — the one thing this is all for:", $("#northStar").textContent);
  if (text == null) return;
  await api("/api/north-star", "POST", { text });
  await load();
});

load().catch((err) => {
  document.getElementById("notice").textContent = "Failed to load: " + err.message;
  document.getElementById("notice").classList.remove("hidden");
});
