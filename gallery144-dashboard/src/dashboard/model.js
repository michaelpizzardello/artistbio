// Pure logic: turn (config + saved progress + live metrics) into the view model
// the front-end renders. Computes streaks, progress bars, unlocks, XP and level.

const DAY = 86400000;

function dateKey(d) {
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}
function parseKey(key) {
  return new Date(key + "T00:00:00");
}
function addDaysKey(key, days) {
  return dateKey(new Date(parseKey(key).getTime() + days * DAY));
}
function mondayOf(d) {
  const day = (d.getDay() + 6) % 7; // 0 = Monday
  return dateKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() - day));
}

function clamp01(n) {
  return Math.max(0, Math.min(1, n));
}

function fmtMoney(n, currency = "AUD") {
  try {
    return new Intl.NumberFormat("en-AU", {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
    }).format(n || 0);
  } catch {
    return `$${Math.round(n || 0).toLocaleString()}`;
  }
}

// Longest run of consecutive day-keys present in a set.
function longestDailyStreak(keys) {
  const set = new Set(keys);
  let longest = 0;
  for (const k of set) {
    if (set.has(addDaysKey(k, -1))) continue; // not a run start
    let len = 1;
    let cur = k;
    while (set.has(addDaysKey(cur, 1))) {
      len++;
      cur = addDaysKey(cur, 1);
    }
    longest = Math.max(longest, len);
  }
  return longest;
}

// Consecutive run ending at `currentKey` (or the period just before it).
function currentStreak(doneSet, currentKey, prevFn) {
  let cursor = doneSet.has(currentKey) ? currentKey : prevFn(currentKey);
  if (!doneSet.has(cursor)) return 0;
  let n = 0;
  while (doneSet.has(cursor)) {
    n++;
    cursor = prevFn(cursor);
  }
  return n;
}

function ov(state, id, key, fallback) {
  const o = state.overrides?.[id];
  return o && o[key] != null ? o[key] : fallback;
}

export function buildDashboard(config, state, metrics, now = new Date()) {
  const currency = metrics.currency || config.currency || "AUD";
  const todayKey = dateKey(now);
  const thisWeekKey = mondayOf(now);
  const prevWeek = (wk) => addDaysKey(wk, -7);

  let totalXp = 0;
  const groups = { daily: [], money: [], dreams: [], quest: [] };

  for (const goal of config.goals) {
    const base = {
      id: goal.id,
      title: goal.title,
      type: goal.type,
      category: goal.category,
      color: goal.color,
      description: goal.description || "",
    };

    if (goal.type === "streak_daily") {
      const checkins = state.checkins?.[goal.id] || [];
      const set = new Set(checkins);
      const doneToday = set.has(todayKey);
      const streak = currentStreak(set, todayKey, (k) => addDaysKey(k, -1));
      const xp = checkins.length * (goal.xpPerCheckin || 0);
      totalXp += xp;
      groups.daily.push({
        ...base,
        cadence: "daily",
        doneToday,
        streak,
        longest: longestDailyStreak(checkins),
        total: checkins.length,
        progress: doneToday ? 1 : 0,
        status: doneToday ? `🔥 ${streak}-day streak` : streak ? `Keep the ${streak}-day streak alive` : "Start a streak today",
        xp,
      });
    } else if (goal.type === "streak_weekly") {
      const checkins = state.checkins?.[goal.id] || [];
      const doneWeeks = new Set(checkins.map((k) => mondayOf(parseKey(k))));
      const threshold = goal.threshold ?? 1;
      const metricThisWeek = metrics[goal.metricKey] || 0;
      const autoDone = metricThisWeek >= threshold;
      if (autoDone) doneWeeks.add(thisWeekKey);
      const doneThisWeek = doneWeeks.has(thisWeekKey);
      const streak = currentStreak(doneWeeks, thisWeekKey, prevWeek);
      const weeksCompleted = doneWeeks.size;
      const xp = weeksCompleted * (goal.xpPerWeek || 0);
      totalXp += xp;
      groups.daily.push({
        ...base,
        cadence: "weekly",
        doneThisWeek,
        autoDone,
        salesThisWeek: metricThisWeek,
        streak,
        weeksCompleted,
        progress: doneThisWeek ? 1 : 0,
        status: doneThisWeek
          ? autoDone
            ? `✅ ${metricThisWeek} sale(s) this week`
            : `🔥 ${streak}-week streak`
          : "No sale logged this week yet",
        xp,
      });
    } else if (goal.type === "metric_target") {
      const target = ov(state, goal.id, "target", goal.target);
      const value = metrics[goal.metricKey] || 0;
      const progress = clamp01(value / target);
      const hit = value >= target;
      const deadline = ov(state, goal.id, "deadline", goal.deadline) || null;
      const daysLeft = deadline ? Math.ceil((parseKey(deadline) - now) / DAY) : null;
      const xp = hit ? goal.xp || 0 : 0;
      totalXp += xp;
      groups.money.push({
        ...base,
        money: !!goal.money,
        value,
        target,
        progress,
        hit,
        deadline,
        daysLeft,
        valueLabel: goal.money ? fmtMoney(value, currency) : String(value),
        targetLabel: goal.money ? fmtMoney(target, currency) : String(target),
        status: hit ? "🎯 Hit!" : `${Math.round(progress * 100)}% there`,
        xp,
      });
    } else if (goal.type === "unlock") {
      const cost = ov(state, goal.id, "cost", goal.cost);
      const funding = metrics[goal.fundingMetricKey] || 0;
      const progress = clamp01(funding / cost);
      const unlocked = funding >= cost;
      groups.dreams.push({
        ...base,
        cost,
        funding,
        progress,
        unlocked,
        costLabel: fmtMoney(cost, currency),
        fundingLabel: fmtMoney(funding, currency),
        status: unlocked ? "🔓 Unlocked!" : `🔒 ${Math.round(progress * 100)}% funded`,
        xp: 0,
      });
    } else if (goal.type === "counter") {
      const target = ov(state, goal.id, "target", goal.target);
      const count = state.counters?.[goal.id] || 0;
      const progress = clamp01(count / target);
      const done = count >= target;
      const xp = Math.min(goal.xp || 0, Math.round(progress * (goal.xp || 0)));
      totalXp += xp;
      groups.quest.push({
        ...base,
        kind: "counter",
        count,
        target,
        progress,
        done,
        status: `${count} / ${target}`,
        xp,
      });
    } else {
      // milestone
      const done = !!state.milestones?.[goal.id];
      const xp = done ? goal.xp || 0 : 0;
      totalXp += xp;
      groups.quest.push({
        ...base,
        kind: "milestone",
        done,
        progress: done ? 1 : 0,
        status: done ? "✅ Done" : "Not yet",
        xp: goal.xp || 0,
        earnedXp: xp,
      });
    }
  }

  return {
    northStar: state.northStar || config.northStar,
    currency,
    source: metrics.source,
    asOf: metrics.asOf,
    notice: metrics.notice || null,
    prompt: dailyPrompt(config, now),
    level: computeLevel(config.levels, totalXp),
    totalXp,
    metrics,
    groups,
  };
}

function dailyPrompt(config, now) {
  const prompts = config.dailyPrompts || ["One day at a time."];
  const dayOfYear = Math.floor((now - new Date(now.getFullYear(), 0, 0)) / DAY);
  return prompts[dayOfYear % prompts.length];
}

function computeLevel(levels = [], xp = 0) {
  const sorted = [...levels].sort((a, b) => a.xp - b.xp);
  let current = sorted[0] || { level: 1, name: "Level 1", xp: 0 };
  let next = null;
  for (let i = 0; i < sorted.length; i++) {
    if (xp >= sorted[i].xp) {
      current = sorted[i];
      next = sorted[i + 1] || null;
    }
  }
  const floor = current.xp;
  const ceil = next ? next.xp : floor;
  const progress = next ? clamp01((xp - floor) / (ceil - floor)) : 1;
  return {
    level: current.level,
    name: current.name,
    nextName: next ? next.name : null,
    xpIntoLevel: xp - floor,
    xpForLevel: next ? ceil - floor : 0,
    xpToNext: next ? ceil - xp : 0,
    progress,
  };
}
