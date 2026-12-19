/**
 * Swappable visual ThemePack registry for the generic `GridWorldStage`.
 *
 * Adding a new genre/project art pack later (e.g. `lantern-maze`, `cloud-bakery`)
 * requires only registering a new `GridThemePack` here — zero changes to the renderer.
 */

import type { GridEntity, ResolvedPerf } from "./types";

export interface SpeciesMeta {
  id: number;
  name: string;
  sprite: string;
  chipColor: string;
  growthStages?: [string, string, string];
}

export interface GridThemePack {
  id: string;
  backdropDay: string;
  backdropNight: string;
  /** Default fallback CSS background behind the backdrop image. */
  bgDay: string;
  bgNight: string;
  /** Optional subtle decorative props pinned at outer corners of the stage. */
  cornerProps?: Array<{
    src: string;
    className: string;
  }>;
  terrainSprites: Record<string, string>;
  flagSprites: Record<string, string>;
  iconSprites: {
    basket?: string;
    water?: string;
    lantern?: string;
  };
  species: Record<number, SpeciesMeta>;
  resolveEntitySprite(entity: GridEntity): { src: string; scale?: number; offsetY?: number } | null;
}

const SUNLIT_BASE = "/projects/sunlit-harvest";
const SUNLIT_SPR = `${SUNLIT_BASE}/sprites`;

export const SUNLIT_HARVEST_THEME: GridThemePack = {
  id: "sunlit-harvest",
  backdropDay: `${SUNLIT_BASE}/backdrop-day.webp`,
  backdropNight: `${SUNLIT_BASE}/backdrop-night.webp`,
  bgDay: "#8fb359",
  bgNight: "#2b5b52",
  cornerProps: [
    { src: `${SUNLIT_SPR}/prop-basket.webp`, className: "bottom-3 left-3 w-12 md:w-16 opacity-95" },
    { src: `${SUNLIT_SPR}/prop-lantern.webp`, className: "bottom-3 right-3 w-9 md:w-11 opacity-95" },
  ],
  terrainSprites: {
    soil: `${SUNLIT_SPR}/tile-soil.webp`,
    wet: `${SUNLIT_SPR}/tile-wet.webp`,
    grass: `${SUNLIT_SPR}/tile-grass.webp`,
    path: `${SUNLIT_SPR}/tile-path.webp`,
  },
  flagSprites: {
    gold: `${SUNLIT_SPR}/flag-gold.webp`,
    sky: `${SUNLIT_SPR}/flag-sky.webp`,
  },
  iconSprites: {
    basket: `${SUNLIT_SPR}/prop-basket.webp`,
    water: `${SUNLIT_SPR}/icon-water.webp`,
    lantern: `${SUNLIT_SPR}/prop-lantern.webp`,
  },
  species: {
    1: {
      id: 1,
      name: "Lúa vàng",
      sprite: `${SUNLIT_SPR}/crop-wheat.webp`,
      chipColor: "#d97706",
      growthStages: [
        `${SUNLIT_SPR}/crop-wheat-1.webp`,
        `${SUNLIT_SPR}/crop-wheat-2.webp`,
        `${SUNLIT_SPR}/crop-wheat-3.webp`,
      ],
    },
    2: {
      id: 2,
      name: "Dâu đỏ",
      sprite: `${SUNLIT_SPR}/crop-strawberry.webp`,
      chipColor: "#dc2626",
      growthStages: [
        `${SUNLIT_SPR}/crop-strawberry-1.webp`,
        `${SUNLIT_SPR}/crop-strawberry-2.webp`,
        `${SUNLIT_SPR}/crop-strawberry-3.webp`,
      ],
    },
    3: {
      id: 3,
      name: "Bí ngô",
      sprite: `${SUNLIT_SPR}/crop-pumpkin.webp`,
      chipColor: "#ea580c",
      growthStages: [
        `${SUNLIT_SPR}/crop-pumpkin-1.webp`,
        `${SUNLIT_SPR}/crop-pumpkin-2.webp`,
        `${SUNLIT_SPR}/crop-pumpkin-3.webp`,
      ],
    },
    4: {
      id: 4,
      name: "Việt quất",
      sprite: `${SUNLIT_SPR}/crop-blueberry.webp`,
      chipColor: "#2563eb",
      growthStages: [
        `${SUNLIT_SPR}/crop-blueberry-1.webp`,
        `${SUNLIT_SPR}/crop-blueberry-2.webp`,
        `${SUNLIT_SPR}/crop-blueberry-3.webp`,
      ],
    },
    5: {
      id: 5,
      name: "Nấm sao",
      sprite: `${SUNLIT_SPR}/crop-starmushroom.webp`,
      chipColor: "#b45309",
      growthStages: [
        `${SUNLIT_SPR}/crop-starmushroom-1.webp`,
        `${SUNLIT_SPR}/crop-starmushroom-2.webp`,
        `${SUNLIT_SPR}/crop-starmushroom-3.webp`,
      ],
    },
  },
  resolveEntitySprite(entity) {
    if (entity.kind === "crop") {
      if (entity.state === "dry") {
        return { src: `${SUNLIT_SPR}/crop-dry.webp`, scale: 0.72, offsetY: -6 };
      }
      const sp = this.species[entity.variant] ?? this.species[1];
      if (entity.state === "growing") {
        return { src: sp.growthStages?.[1] ?? sp.sprite, scale: 0.72, offsetY: -8 };
      }
      return { src: sp.sprite, scale: 0.84, offsetY: -12 };
    }
    if (entity.kind === "weed") {
      return { src: `${SUNLIT_SPR}/prop-weed.webp`, scale: 0.78, offsetY: -6 };
    }
    if (entity.kind === "rock") {
      return { src: `${SUNLIT_SPR}/prop-rock.webp`, scale: 0.84, offsetY: -8 };
    }
    return null;
  },
};

const THEME_PACKS: Record<string, GridThemePack> = {
  [SUNLIT_HARVEST_THEME.id]: SUNLIT_HARVEST_THEME,
};

export const CROP_STAGE_LABELS = ["Hạt mầm", "Cây non", "Sắp chín", "Chín mọng"] as const;

export function resolveCropGrowthSprite(
  theme: GridThemePack,
  variant: number,
  progress: number,
): { src: string; stageIdx: 0 | 1 | 2 | 3; stageLabel: string; scale: number; offsetY: number } {
  const sp = theme.species[variant] ?? theme.species[1];
  const p = Math.max(0, Math.min(1, progress));
  if (p >= 1) {
    return { src: sp.sprite, stageIdx: 3, stageLabel: CROP_STAGE_LABELS[3], scale: 0.86, offsetY: -12 };
  }
  if (p < 0.25) {
    const t = p / 0.25;
    return {
      src: sp.growthStages?.[0] ?? `${SUNLIT_SPR}/crop-dry.webp`,
      stageIdx: 0,
      stageLabel: CROP_STAGE_LABELS[0],
      scale: 0.56 + t * 0.08,
      offsetY: -2,
    };
  }
  if (p < 0.58) {
    const t = (p - 0.25) / 0.33;
    return {
      src: sp.growthStages?.[1] ?? sp.sprite,
      stageIdx: 1,
      stageLabel: CROP_STAGE_LABELS[1],
      scale: 0.68 + t * 0.08,
      offsetY: -6,
    };
  }
  const t = (p - 0.58) / 0.42;
  return {
    src: sp.growthStages?.[2] ?? sp.sprite,
    stageIdx: 2,
    stageLabel: CROP_STAGE_LABELS[2],
    scale: 0.78 + t * 0.07,
    offsetY: -9,
  };
}

export function getThemePack(themePackId: string): GridThemePack {
  return THEME_PACKS[themePackId] ?? SUNLIT_HARVEST_THEME;
}

export function detectAutoPerf(): ResolvedPerf {
  if (typeof window === "undefined") return "rich";
  try {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return "eco";
    const cores = navigator.hardwareConcurrency ?? 8;
    const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory ?? 8;
    if (cores <= 4 || mem <= 4) return "eco";
  } catch {
    /* ignore */
  }
  return "rich";
}

// ── Tiny zero-asset Web Audio synthesizer with joyful pentatonic combo pitch ──
export type StudioSfxKind =
  | "step"
  | "harvest"
  | "water"
  | "clear"
  | "mark"
  | "warn"
  | "win"
  | "bonus"
  | "select"
  | "sprinkler"
  | "planter"
  | "harvester"
  | "mill"
  | "fertilize";
const PENTATONIC = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];

let audioCtx: AudioContext | null = null;
function getAudio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) audioCtx = new Ctx();
  if (audioCtx.state === "suspended") void audioCtx.resume().catch(() => {});
  return audioCtx;
}

function tone(ctx: AudioContext, freq: number, endFreq: number, dur: number, type: OscillatorType, gainPeak: number, delay = 0) {
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq !== freq) osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + dur);
  g.gain.setValueAtTime(0.0001, now);
  g.gain.linearRampToValueAtTime(gainPeak, now + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  osc.connect(g);
  g.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + dur + 0.02);
}

export function playStudioSfx(kind: StudioSfxKind, enabled: boolean, combo = 0) {
  if (!enabled) return;
  try {
    const ctx = getAudio();
    if (!ctx) return;
    if (kind === "step") tone(ctx, 250, 185, 0.042, "triangle", 0.032);
    else if (kind === "select") tone(ctx, 440, 580, 0.05, "sine", 0.03);
    else if (kind === "harvest") {
      const base = PENTATONIC[Math.max(0, Math.min(PENTATONIC.length - 1, combo))];
      tone(ctx, base, base * 1.18, 0.09, "sine", 0.075);
      tone(ctx, base * 1.5, base * 1.5, 0.12, "triangle", 0.05, 0.04);
    } else if (kind === "water") {
      tone(ctx, 420, 760, 0.12, "sine", 0.06);
      tone(ctx, 680, 540, 0.09, "sine", 0.038, 0.06);
    } else if (kind === "clear") tone(ctx, 320, 500, 0.085, "triangle", 0.06);
    else if (kind === "mark") tone(ctx, 660, 880, 0.095, "sine", 0.06);
    else if (kind === "warn") tone(ctx, 210, 130, 0.16, "sawtooth", 0.042);
    else if (kind === "sprinkler") {
      tone(ctx, 520, 820, 0.085, "sine", 0.055, 0);
      tone(ctx, 660, 980, 0.09, "sine", 0.052, 0.045);
      tone(ctx, 780, 1120, 0.095, "sine", 0.048, 0.09);
    } else if (kind === "planter") {
      tone(ctx, 280, 420, 0.068, "triangle", 0.06, 0);
      tone(ctx, 340, 500, 0.075, "triangle", 0.055, 0.055);
    } else if (kind === "harvester") {
      tone(ctx, 440, 660, 0.11, "triangle", 0.06, 0);
      tone(ctx, 660, 990, 0.125, "sine", 0.055, 0.035);
    } else if (kind === "mill") {
      [330, 495, 660, 880].forEach((f, i) => tone(ctx, f, f, 0.14, "sine", 0.052, i * 0.05));
    } else if (kind === "fertilize") {
      [587, 740, 880, 1175].forEach((f, i) => tone(ctx, f, f * 1.03, 0.135, "sine", 0.05, i * 0.045));
    } else if (kind === "bonus") {
      [523, 659, 784, 1046, 1318].forEach((f, i) => tone(ctx, f, f, 0.15, "triangle", 0.065, i * 0.055));
    } else if (kind === "win") {
      [523, 659, 784, 1046, 1318, 1568].forEach((f, i) => tone(ctx, f, f, 0.19, "sine", 0.06, i * 0.065));
    }
  } catch {
    /* ignore audio errors */
  }
}
