import { useCallback, useEffect, useState } from "react";
import { ThemePreference, VoxaSettings } from "../types/voxa";

const SETTINGS_KEY = "voxa_settings_v1";
const FAVORITES_KEY = "voxa_favorites_v1";

const DEFAULT_SETTINGS: VoxaSettings = {
  defaultVoiceId: "marcus",
  defaultSpeed: 1,
  defaultLanguage: "auto",
  theme: "dark",
};

function readSettings(): VoxaSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<VoxaSettings>;
    return {
      defaultVoiceId: parsed.defaultVoiceId || DEFAULT_SETTINGS.defaultVoiceId,
      defaultSpeed:
        typeof parsed.defaultSpeed === "number" && parsed.defaultSpeed >= 0.75 && parsed.defaultSpeed <= 1.5
          ? parsed.defaultSpeed
          : DEFAULT_SETTINGS.defaultSpeed,
      defaultLanguage: parsed.defaultLanguage || DEFAULT_SETTINGS.defaultLanguage,
      theme:
        parsed.theme === "light" || parsed.theme === "dark" || parsed.theme === "system"
          ? parsed.theme
          : DEFAULT_SETTINGS.theme,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function readFavorites(): string[] {
  try {
    const raw = localStorage.getItem(FAVORITES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v) => typeof v === "string") : [];
  } catch {
    return [];
  }
}

export function applyThemeToDocument(theme: ThemePreference) {
  const root = document.documentElement;
  const prefersLight =
    typeof window !== "undefined" &&
    window.matchMedia &&
    window.matchMedia("(prefers-color-scheme: light)").matches;

  const isLight = theme === "light" || (theme === "system" && prefersLight);
  root.classList.toggle("light", isLight);
  root.classList.toggle("dark", !isLight);
}

export function useSettings() {
  const [settings, setSettings] = useState<VoxaSettings>(() => readSettings());
  const [favorites, setFavorites] = useState<string[]>(() => readFavorites());

  useEffect(() => {
    applyThemeToDocument(settings.theme);
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage errors in private mode
    }
  }, [settings]);

  useEffect(() => {
    if (settings.theme !== "system") return;
    const mql = window.matchMedia("(prefers-color-scheme: light)");
    const listener = () => applyThemeToDocument("system");
    mql.addEventListener("change", listener);
    return () => mql.removeEventListener("change", listener);
  }, [settings.theme]);

  const updateSettings = useCallback((patch: Partial<VoxaSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const toggleThemeQuick = useCallback(() => {
    setSettings((prev) => {
      const rootIsLight = document.documentElement.classList.contains("light");
      const nextTheme: ThemePreference = rootIsLight ? "dark" : "light";
      return { ...prev, theme: nextTheme };
    });
  }, []);

  const toggleFavorite = useCallback((voiceId: string) => {
    setFavorites((prev) => {
      const exists = prev.includes(voiceId);
      const next = exists ? prev.filter((id) => id !== voiceId) : [...prev, voiceId];
      try {
        localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  return {
    settings,
    updateSettings,
    toggleThemeQuick,
    favorites,
    toggleFavorite,
  };
}
