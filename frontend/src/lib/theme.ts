export type ThemeMode = "light" | "dark";
export type ThemePreference = ThemeMode | "system";

export const THEME_STORAGE_KEY = "needlecast-theme";
export const THEME_EVENT = "needlecast-theme-change";

/**
 * Inline script executed before React hydration to set `data-theme` immediately
 * and prevent a flash of the wrong theme. Defaults to light (matching the
 * crisp architectural grid surfaces of quantum.rodyherrera.com).
 */
export const themeInitScript = `
(function() {
  try {
    var key = ${JSON.stringify(THEME_STORAGE_KEY)};
    var stored = localStorage.getItem(key);
    var resolved = "light";
    if (stored === "light" || stored === "dark") {
      resolved = stored;
    } else if (stored === "system") {
      resolved = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    }
    document.documentElement.dataset.theme = resolved;
    document.documentElement.dataset.themePreference = stored || "light";
  } catch (e) {
    document.documentElement.dataset.theme = "light";
  }
})();
`;

export function readDomTheme(): ThemeMode {
  if (typeof document === "undefined") return "light";
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

export function applyTheme(preference: ThemePreference): ThemeMode {
  const resolved: ThemeMode =
    preference === "system"
      ? typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light"
      : preference;

  if (typeof document !== "undefined") {
    document.documentElement.dataset.theme = resolved;
    document.documentElement.dataset.themePreference = preference;
  }
  try {
    localStorage.setItem(THEME_STORAGE_KEY, preference);
  } catch {
    // Ignore storage quota / privacy mode errors
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(THEME_EVENT, { detail: { theme: resolved, preference } }));
  }
  return resolved;
}
