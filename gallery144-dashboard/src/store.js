// Loads goal config and persists the user's progress (streak check-ins,
// milestone completions, counters) to a local JSON file. No database needed.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const CONFIG_PATH = join(ROOT, "config", "goals.json");
const STATE_PATH = join(ROOT, "data", "state.json");

const EMPTY_STATE = {
  checkins: {}, // goalId -> ["2026-06-23", ...]  (daily/weekly logs)
  milestones: {}, // goalId -> true
  counters: {}, // goalId -> number
  overrides: {}, // goalId -> { target?, cost?, deadline? }  (user edits)
  northStar: null, // optional override of config.northStar
};

export function loadConfig() {
  return JSON.parse(readFileSync(CONFIG_PATH, "utf8"));
}

export function loadState() {
  if (!existsSync(STATE_PATH)) return structuredClone(EMPTY_STATE);
  try {
    return { ...structuredClone(EMPTY_STATE), ...JSON.parse(readFileSync(STATE_PATH, "utf8")) };
  } catch {
    return structuredClone(EMPTY_STATE);
  }
}

export function saveState(state) {
  mkdirSync(dirname(STATE_PATH), { recursive: true });
  writeFileSync(STATE_PATH, JSON.stringify(state, null, 2));
  return state;
}

// --- mutations used by the API ---------------------------------------------

export function logCheckin(goalId, dateKey) {
  const state = loadState();
  const list = state.checkins[goalId] || [];
  if (!list.includes(dateKey)) list.push(dateKey);
  state.checkins[goalId] = list.sort();
  return saveState(state);
}

export function removeCheckin(goalId, dateKey) {
  const state = loadState();
  state.checkins[goalId] = (state.checkins[goalId] || []).filter((d) => d !== dateKey);
  return saveState(state);
}

export function toggleMilestone(goalId, value) {
  const state = loadState();
  state.milestones[goalId] = value ?? !state.milestones[goalId];
  return saveState(state);
}

export function bumpCounter(goalId, delta) {
  const state = loadState();
  const next = Math.max(0, (state.counters[goalId] || 0) + delta);
  state.counters[goalId] = next;
  return saveState(state);
}

export function setOverride(goalId, patch) {
  const state = loadState();
  state.overrides[goalId] = { ...(state.overrides[goalId] || {}), ...patch };
  return saveState(state);
}
