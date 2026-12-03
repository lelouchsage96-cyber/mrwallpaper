/**
 * Recent searches kept in this browser only. Shared with the top-bar search
 * (same key), so they follow the visitor between search boxes.
 */
const RECENT_SEARCH_KEY = "mrwallpaper.search.recent.v1";
const MAX_RECENT = 6;

export function readRecent(): string[] {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(RECENT_SEARCH_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string").slice(0, MAX_RECENT) : [];
  } catch {
    return [];
  }
}

function writeRecent(values: string[]) {
  try {
    window.localStorage.setItem(RECENT_SEARCH_KEY, JSON.stringify(values.slice(0, MAX_RECENT)));
  } catch {
    // Search works without storage.
  }
}

export function rememberSearch(value: string) {
  const clean = value.trim();
  if (!clean || typeof window === "undefined") return;
  writeRecent([clean, ...readRecent().filter((item) => item.toLowerCase() !== clean.toLowerCase())]);
}

