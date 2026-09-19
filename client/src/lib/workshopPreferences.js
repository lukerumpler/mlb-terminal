import { useSyncExternalStore } from "react";

export const WORKSHOP_STORAGE_KEY = "skip-workshop-preferences";
const WORKSHOP_EVENT = "skip-workshop-preferences-change";
export const WORKSHOP_OPTIONS = [
  {
    key: "showPlayoffOdds",
    label: "Playoff odds",
    description: "Playoff Odds in the headline metrics row",
  },
  {
    key: "showMinorLeagueControls",
    label: "Minor league data",
    description: "Affiliate selector in the team header",
  },
  {
    key: "showContractData",
    label: "Contract data",
    description: "Franchise CBT Trend panel (Operations)",
  },
  {
    key: "showCacheDiagnostics",
    label: "Cache diagnostics",
    description: "Provider cache health readout (Operations)",
  },
];
export const WORKSHOP_DEFAULTS = WORKSHOP_OPTIONS.reduce(
  (acc, option) => ({ ...acc, [option.key]: true }),
  {}
);

let cachedRaw;
let cachedValue = WORKSHOP_DEFAULTS;
function readRaw() {
  if (typeof window === "undefined") return WORKSHOP_DEFAULTS;
  let raw = null;
  try {
    raw = window.localStorage.getItem(WORKSHOP_STORAGE_KEY);
  } catch {
    /* storage is optional */
  }
  if (raw === cachedRaw) return cachedValue;
  cachedRaw = raw;
  if (!raw) {
    cachedValue = WORKSHOP_DEFAULTS;
    return cachedValue;
  }
  try {
    const parsed = JSON.parse(raw);
    cachedValue =
      parsed && typeof parsed === "object"
        ? { ...WORKSHOP_DEFAULTS, ...parsed }
        : WORKSHOP_DEFAULTS;
  } catch {
    cachedValue = WORKSHOP_DEFAULTS;
  }
  return cachedValue;
}
export function readWorkshopPreferences() {
  return readRaw();
}
export function saveWorkshopPreferences(next) {
  const current = readRaw();
  const merged = {
    ...current,
    ...(typeof next === "function" ? next(current) : next),
  };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(WORKSHOP_STORAGE_KEY, JSON.stringify(merged));
    } catch {
      /* storage is optional */
    }
    cachedRaw = null;
    window.dispatchEvent(new Event(WORKSHOP_EVENT));
  }
  return merged;
}
export function resetWorkshopPreferences() {
  return saveWorkshopPreferences(WORKSHOP_DEFAULTS);
}
function subscribe(callback) {
  if (typeof window === "undefined") return () => {};
  const onChange = () => callback();
  window.addEventListener(WORKSHOP_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(WORKSHOP_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}
export function useWorkshopPreferences() {
  return useSyncExternalStore(subscribe, readRaw, () => WORKSHOP_DEFAULTS);
}
