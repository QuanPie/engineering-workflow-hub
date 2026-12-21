import type { LocationItem } from "../types";

export const RECENT_LOC_STORAGE_KEY = "recent_location_ids";

export const PREFIX_LABELS: Record<string, string> = {
  A: "A 區（地面層）",
  C: "C 區（穿堂／設備）",
  M: "M 區（夾層）",
  P: "P 區（月台層）",
  OTHER: "其他",
};

export function getLocationPrefix(loc: LocationItem): string {
  const code = loc.drawing_code?.trim() ?? "";
  const m = code.match(/^([A-Za-z]+)/);
  return m ? m[1].toUpperCase() : "OTHER";
}

export function loadRecentLocationIds(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_LOC_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function saveRecentLocationId(id: string): string[] {
  const next = [id, ...loadRecentLocationIds().filter((x) => x !== id)].slice(0, 5);
  try {
    localStorage.setItem(RECENT_LOC_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}
