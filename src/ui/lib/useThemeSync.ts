import { useEffect, useState } from "react";
import { getSettings } from "../../platform/storage";

/**
 * Syncs Tailwind's `.dark` root class with user theme preference and OS dark mode.
 */
export function useThemeSync(theme: string): void {
  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      const prefersDark = window.matchMedia(
        "(prefers-color-scheme: dark)",
      ).matches;
      const isDark =
        theme === "dark" ||
        ((theme === "system" || theme === "compact") && prefersDark);
      root.classList.toggle("dark", isDark);
    };
    apply();
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [theme]);
}

/**
 * Loads persisted theme preference and syncs `.dark` class on standalone extension pages.
 */
export function useStoredThemeSync(): void {
  const [theme, setTheme] = useState("system");
  useEffect(() => {
    void getSettings().then((settings) => setTheme(settings.theme));
  }, []);
  useThemeSync(theme);
}
