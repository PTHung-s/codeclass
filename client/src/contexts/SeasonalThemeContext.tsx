import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export type SeasonalThemeId = "none" | "winter_christmas";
export type SeasonalIntensity = "full" | "cozy";
export type SeasonalUserPref = "auto" | "minimal" | "off";

export interface SeasonalThemeSettings {
  activeTheme: SeasonalThemeId;
  intensity: SeasonalIntensity;
  snowEnabled: boolean;
  decorationsEnabled: boolean;
  headerDecorEnabled: boolean;
  cornerDecorEnabled: boolean;
  santaSleighEnabled: boolean;
  mochiSantaHat: boolean;
  bannerGreeting: string;
}

export interface SavedSeasonalPreset {
  id: string;
  name: string;
  description?: string;
  builtIn?: boolean;
  savedAt: string;
  config: SeasonalThemeSettings;
}

export interface SeasonalThemeConfig extends SeasonalThemeSettings {
  savedPresets: SavedSeasonalPreset[];
}

export const BUILTIN_WINTER_PRESET_ID = "winter_christmas_2026";

export const BUILTIN_WINTER_PRESET: SavedSeasonalPreset = {
  id: BUILTIN_WINTER_PRESET_ID,
  name: "Mùa đông & Giáng sinh 2026 (Tràn ngập lễ hội)",
  description: "Full header dây đèn, băng tuyết, 4 góc thông, xe tuần lộc bay, Mochi đội nón Noel & 21 vật phẩm vẽ tay.",
  builtIn: true,
  savedAt: "2026-12-20T00:00:00.000Z",
  config: {
    activeTheme: "winter_christmas",
    intensity: "full",
    snowEnabled: true,
    decorationsEnabled: true,
    headerDecorEnabled: true,
    cornerDecorEnabled: true,
    santaSleighEnabled: true,
    mochiSantaHat: true,
    bannerGreeting: "Giáng sinh ấm áp cùng CodeClass!",
  },
};

const DEFAULT_CONFIG: SeasonalThemeConfig = {
  ...BUILTIN_WINTER_PRESET.config,
  savedPresets: [BUILTIN_WINTER_PRESET],
};

const USER_PREF_KEY = "codeclass.seasonalPref";
const PREF_ORDER: readonly SeasonalUserPref[] = ["auto", "minimal", "off"];

interface SeasonalThemeContextValue {
  serverConfig: SeasonalThemeConfig;
  activeTheme: SeasonalThemeId;
  intensity: SeasonalIntensity;
  isWinter: boolean;
  showSnow: boolean;
  showDecorations: boolean;
  showHeaderDecor: boolean;
  showCornerDecor: boolean;
  showSantaSleigh: boolean;
  showMochiHat: boolean;
  bannerGreeting: string;
  savedPresets: SavedSeasonalPreset[];
  userPref: SeasonalUserPref;
  setUserPref: (pref: SeasonalUserPref) => void;
  cycleUserPref: () => void;
  applyServerConfig: (cfg: SeasonalThemeConfig) => void;
  refreshServerConfig: () => Promise<void>;
}

const SeasonalThemeContext = createContext<SeasonalThemeContextValue>({
  serverConfig: DEFAULT_CONFIG,
  activeTheme: "winter_christmas",
  intensity: "full",
  isWinter: true,
  showSnow: true,
  showDecorations: true,
  showHeaderDecor: true,
  showCornerDecor: true,
  showSantaSleigh: true,
  showMochiHat: true,
  bannerGreeting: DEFAULT_CONFIG.bannerGreeting,
  savedPresets: [BUILTIN_WINTER_PRESET],
  userPref: "auto",
  setUserPref: () => {},
  cycleUserPref: () => {},
  applyServerConfig: () => {},
  refreshServerConfig: async () => {},
});

function readStoredPref(): SeasonalUserPref {
  if (typeof window === "undefined") return "auto";
  try {
    const raw = localStorage.getItem(USER_PREF_KEY);
    if (raw === "auto" || raw === "minimal" || raw === "off") return raw;
  } catch {
    // ignore storage errors
  }
  return "auto";
}

function normalizeClientConfig(data: Partial<SeasonalThemeConfig>): SeasonalThemeConfig {
  const activeTheme: SeasonalThemeId =
    data.activeTheme === "none" || data.activeTheme === "winter_christmas"
      ? data.activeTheme
      : DEFAULT_CONFIG.activeTheme;
  const intensity: SeasonalIntensity =
    data.intensity === "cozy" || data.intensity === "full"
      ? data.intensity
      : DEFAULT_CONFIG.intensity;
  const savedPresets = Array.isArray(data.savedPresets) && data.savedPresets.length > 0
    ? data.savedPresets
    : [BUILTIN_WINTER_PRESET];

  return {
    activeTheme,
    intensity,
    snowEnabled: typeof data.snowEnabled === "boolean" ? data.snowEnabled : true,
    decorationsEnabled: typeof data.decorationsEnabled === "boolean" ? data.decorationsEnabled : true,
    headerDecorEnabled: typeof data.headerDecorEnabled === "boolean" ? data.headerDecorEnabled : true,
    cornerDecorEnabled: typeof data.cornerDecorEnabled === "boolean" ? data.cornerDecorEnabled : true,
    santaSleighEnabled: typeof data.santaSleighEnabled === "boolean" ? data.santaSleighEnabled : true,
    mochiSantaHat: typeof data.mochiSantaHat === "boolean" ? data.mochiSantaHat : true,
    bannerGreeting:
      typeof data.bannerGreeting === "string" && data.bannerGreeting.trim()
        ? data.bannerGreeting.trim()
        : DEFAULT_CONFIG.bannerGreeting,
    savedPresets,
  };
}

export function SeasonalThemeProvider({ children }: { children: ReactNode }) {
  const [serverConfig, setServerConfig] = useState<SeasonalThemeConfig>(DEFAULT_CONFIG);
  const [userPref, setUserPrefState] = useState<SeasonalUserPref>(readStoredPref);

  const refreshServerConfig = useCallback(async () => {
    try {
      const res = await fetch("/api/seasonal-theme", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as Partial<SeasonalThemeConfig>;
      if (data && (data.activeTheme === "none" || data.activeTheme === "winter_christmas")) {
        setServerConfig(normalizeClientConfig(data));
      }
    } catch {
      // Keep default on offline/network hiccup
    }
  }, []);

  useEffect(() => {
    void refreshServerConfig();
  }, [refreshServerConfig]);

  const setUserPref = useCallback((pref: SeasonalUserPref) => {
    setUserPrefState(pref);
    try {
      localStorage.setItem(USER_PREF_KEY, pref);
    } catch {
      // ignore
    }
  }, []);

  const cycleUserPref = useCallback(() => {
    setUserPrefState((prev) => {
      const idx = PREF_ORDER.indexOf(prev);
      const next = PREF_ORDER[(idx + 1) % PREF_ORDER.length];
      try {
        localStorage.setItem(USER_PREF_KEY, next);
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const applyServerConfig = useCallback((cfg: SeasonalThemeConfig) => {
    setServerConfig(normalizeClientConfig(cfg));
  }, []);

  const isWinter = serverConfig.activeTheme === "winter_christmas" && userPref !== "off";
  const intensity: SeasonalIntensity = serverConfig.intensity === "cozy" ? "cozy" : "full";
  const showDecorations = isWinter && serverConfig.decorationsEnabled;
  const showHeaderDecor = showDecorations && serverConfig.headerDecorEnabled;
  const showCornerDecor = showDecorations && serverConfig.cornerDecorEnabled;
  const showSantaSleigh =
    showDecorations &&
    serverConfig.santaSleighEnabled &&
    intensity === "full" &&
    userPref === "auto";
  const showSnow = isWinter && serverConfig.snowEnabled && userPref === "auto";
  const showMochiHat = isWinter && serverConfig.mochiSantaHat;

  useEffect(() => {
    const root = document.documentElement;
    if (isWinter) {
      root.setAttribute("data-seasonal", "winter_christmas");
      root.setAttribute("data-seasonal-intensity", intensity);
    } else {
      root.removeAttribute("data-seasonal");
      root.removeAttribute("data-seasonal-intensity");
    }
    if (showMochiHat) {
      root.setAttribute("data-seasonal-mochi", "true");
    } else {
      root.removeAttribute("data-seasonal-mochi");
    }
  }, [isWinter, intensity, showMochiHat]);

  const value = useMemo<SeasonalThemeContextValue>(
    () => ({
      serverConfig,
      activeTheme: isWinter ? "winter_christmas" : "none",
      intensity,
      isWinter,
      showSnow,
      showDecorations,
      showHeaderDecor,
      showCornerDecor,
      showSantaSleigh,
      showMochiHat,
      bannerGreeting: serverConfig.bannerGreeting,
      savedPresets: serverConfig.savedPresets,
      userPref,
      setUserPref,
      cycleUserPref,
      applyServerConfig,
      refreshServerConfig,
    }),
    [
      serverConfig,
      intensity,
      isWinter,
      showSnow,
      showDecorations,
      showHeaderDecor,
      showCornerDecor,
      showSantaSleigh,
      showMochiHat,
      userPref,
      setUserPref,
      cycleUserPref,
      applyServerConfig,
      refreshServerConfig,
    ],
  );

  return <SeasonalThemeContext.Provider value={value}>{children}</SeasonalThemeContext.Provider>;
}

export function useSeasonalTheme() {
  return useContext(SeasonalThemeContext);
}
