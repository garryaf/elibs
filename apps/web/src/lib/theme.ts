/**
 * eLIS — Theme preference (light / dark / system)
 * No "use client": the server root layout imports THEME_INIT_SCRIPT from here.
 */

export type ThemePreference = "light" | "dark" | "system";

export const THEME_STORAGE_KEY = "elis_theme";

export function isThemePreference(value: unknown): value is ThemePreference {
  return value === "light" || value === "dark" || value === "system";
}

// Unset or unknown stays light, so users who never chose a theme keep today's look.
export function resolveTheme(pref: unknown, systemPrefersDark: boolean): "light" | "dark" {
  if (pref === "dark") return "dark";
  if (pref === "system") return systemPrefersDark ? "dark" : "light";
  return "light";
}

export function readStoredTheme(): ThemePreference | null {
  try {
    const value = localStorage.getItem(THEME_STORAGE_KEY);
    return isThemePreference(value) ? value : null;
  } catch {
    return null;
  }
}

export function applyTheme(pref: ThemePreference | null, persist = true): void {
  if (persist && pref) {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, pref);
    } catch {
      // Storage blocked (e.g. private mode): still apply the theme to this page.
    }
  }
  const systemPrefersDark = window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
  document.documentElement.classList.toggle("dark", resolveTheme(pref, systemPrefersDark) === "dark");
}

// Runs in <head> before the first paint; must follow the same rules as resolveTheme.
export const THEME_INIT_SCRIPT = `(function(){try{var p=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});if(p==="dark"||(p==="system"&&window.matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark")}catch(e){}})()`;
