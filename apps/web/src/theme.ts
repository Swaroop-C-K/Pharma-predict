// Runtime theme choice. "system" follows the OS (no attribute); "light" and "dark" set data-theme, which styles.css honours in both directions.
export type ThemeChoice = "system" | "light" | "dark";
export const THEME_KEY = "pgx-theme";

export function readTheme(): ThemeChoice {
  try { const v = localStorage.getItem(THEME_KEY); return v === "light" || v === "dark" ? v : "system"; } catch { return "system"; }
}

export function isDark(t: ThemeChoice): boolean {
  return t === "dark" || (t === "system" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-color-scheme: dark)").matches);
}

export function applyTheme(t: ThemeChoice): void {
  const root = document.documentElement;
  if (t === "system") root.removeAttribute("data-theme"); else root.setAttribute("data-theme", t);
  try { if (t === "system") localStorage.removeItem(THEME_KEY); else localStorage.setItem(THEME_KEY, t); } catch { /* private mode: the choice just lasts for this visit */ }
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", isDark(t) ? "#0f1620" : "#eef3fb");
}
