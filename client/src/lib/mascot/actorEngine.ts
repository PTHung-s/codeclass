import { normalizeMascotId, type MochiExpr } from "./catalog";
import { skinAccessories } from "./skinArt";

export type FrameMoveId =
  | "inside-sit"
  | "lurk-dark"
  | "sleep-inside"
  | "peek-bottom"
  | "peek-badge"
  | "sit-sill"
  | "step-out"
  | "climb-out"
  | "walk-in"
  | "dive-in";

export type WebMoveId =
  | "jump"
  | "walk"
  | "climb"
  | "hang"
  | "peek"
  | "code"
  | "bounce"
  | "push"
  | "fly"
  | "dance"
  | "sit-rest"
  | "nap-here";

export type MochiGait =
  | "walk"
  | "climb-up"
  | "climb-down"
  | "climb-slide"
  | "climb-hold"
  | "munch"
  | "sip"
  | "savor";

export type SocialSceneId =
  | "greet"
  | "highfive"
  | "hug"
  | "stack"
  | "chase"
  | "chat"
  | "dance"
  | "bump"
  | "gift"
  | "nap";

export interface AnchorRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
  cx: number;
  cy: number;
}

export interface FramePose {
  occupied: boolean;
  expr: MochiExpr;
  lurk?: boolean;
  showPaws?: boolean;
  showSillShadow?: boolean;
  shade?: number;
  yRatio?: number;
  scaleMul?: number;
  dir?: 1 | -1;
  lookX?: number;
  lookY?: number;
  lockLook?: boolean;
}

export interface BubbleOptions {
  place?: "auto" | "above" | "below";
  offsetX?: number;
  belowY?: number;
}

const HEART_SVG = `<svg class="mochi-eye-svg e-heart" viewBox="0 0 12 12"><path d="M6 10.6S1 7.4 1 3.9C1 2.2 2.3 1 3.8 1c1 0 1.8.5 2.2 1.3C6.4 1.5 7.2 1 8.2 1 9.7 1 11 2.2 11 3.9 11 7.4 6 10.6 6 10.6z" fill="#f43f5e"/></svg>`;
const STAR_SVG = `<svg class="mochi-eye-svg e-star" viewBox="0 0 12 12"><polygon points="6,0.5 7.6,4.2 11.5,4.6 8.5,7.2 9.4,11.1 6,9 2.6,11.1 3.5,7.2 0.5,4.6 4.4,4.2" fill="#f59e0b"/></svg>`;
const SPIRAL_SVG = `<svg class="mochi-eye-svg e-spiral" viewBox="0 0 12 12"><path d="M6 6c0-.8.8-1.2 1.4-.8.9.6.8 2-.1 2.7-1.3 1-3.1.5-3.8-.9-.9-1.7-.1-3.9 1.6-4.7 2.2-1 4.8.1 5.6 2.4" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"/></svg>`;

/**
 * Exact highest pixel above the mascot's bottom anchor (y=79 in the 80x88 local box),
 * including each skin's tallest hat/ear/antenna/crown + 3px idle bob allowance.
 * Guarantees the energy bar and speech bubble NEVER overlap any part of the mascot.
 */
const SKIN_TOP_PX: Record<string, number> = {
  classic: 58,
  ghost: 58,
  neko: 61,
  astro: 62,
  sakura: 62,
  citrus: 66,
  midnight: 66,
  coder: 70,
  knight: 70,
  cyber: 73,
  matcha: 73,
  wizard: 79,
};
const UMBRELLA_TOP_PX = 102;

export function easeOut(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

export function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

export function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

export function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    window.requestAnimationFrame(() => resolve());
  });
}

export function waitMs(ms: number, isAlive: () => boolean): Promise<boolean> {
  return new Promise((resolve) => {
    const start = performance.now();
    const check = () => {
      if (!isAlive()) return resolve(false);
      const elapsed = performance.now() - start;
      if (elapsed >= ms) return resolve(true);
      window.setTimeout(check, Math.min(80, Math.max(16, ms - elapsed)));
    };
    window.setTimeout(check, Math.min(80, Math.max(0, ms)));
  });
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/**
 * Lightweight imperative 2D Mochi actor rendered inside the viewport-level stage overlay.
 * Mutates transforms & CSS custom properties directly inside rAF for 0 React re-renders/sec.
 * Only 1-2 instances exist at any moment (primary companion + optional visiting peer).
 */
export class MochiActor {
  skin: string;
  scale: number;
  x: number;
  y: number;
  dir: 1 | -1 = 1;
  sx = 1;
  sy = 1;
  rot = 0;
  shade = 1;
  expr: MochiExpr = "idle";
  tail: boolean;
  inFrame: boolean;
  lurk = false;
  draggable: boolean;
  dragging = false;
  visible = true;
  token = 0;
  nametag: string;
  showEnergyBar: boolean;
  energy = 100;
  anchoredEl: HTMLElement | null = null;
  anchoredOffsetX = 0;

  readonly el: HTMLDivElement;
  mochiEl!: HTMLDivElement;
  snackPropEl: HTMLDivElement | null = null;
  groundEl!: HTMLDivElement;
  hitbox: HTMLDivElement | null = null;
  bubbleSlot!: HTMLDivElement;
  nametagEl: HTMLDivElement | null = null;
  energyBarEl: HTMLDivElement | null = null;
  energyFillEl: HTMLDivElement | null = null;

  private bubbleTimer: number | null = null;
  private blinkTimer: number | null = null;
  private activeBubbleEl: HTMLDivElement | null = null;
  private activeBubbleWidth = 0;
  private activeBubbleOffsetX = 0;
  private activeBubbleBelow = false;
  private lastEnergyBottom = -1;
  private isClipped = false;
  private energyRevealActive = false;
  private energyRevealTimer: number | null = null;
  private isShadedFlag = false;
  private destroyed = false;

  constructor(
    layer: HTMLElement,
    opts: {
      skin?: string | null;
      scale?: number;
      x?: number;
      y?: number;
      tail?: boolean;
      draggable?: boolean;
      inFrame?: boolean;
      ground?: boolean;
      nametag?: string;
      showEnergyBar?: boolean;
      energy?: number;
    } = {},
  ) {
    this.skin = normalizeMascotId(opts.skin) || "classic";
    this.scale = opts.scale ?? 0.78;
    this.x = opts.x ?? 0;
    this.y = opts.y ?? 0;
    this.tail = opts.tail ?? true;
    this.draggable = opts.draggable ?? false;
    this.inFrame = opts.inFrame ?? false;
    this.nametag = opts.nametag ?? "";
    this.showEnergyBar = opts.showEnergyBar ?? false;
    this.energy = Math.max(0, Math.min(100, opts.energy ?? 100));

    this.el = document.createElement("div");
    this.el.className = `mw-actor mochi-live-actor${this.draggable ? "" : " no-drag"}${opts.ground ? " has-ground" : ""}`;
    this.build();
    layer.appendChild(this.el);
    this.sync();
  }

  private build() {
    const acc = skinAccessories(this.skin);
    const showTail = this.tail && this.skin !== "ghost";
    this.el.innerHTML = `
      ${this.draggable ? `<div class="mw-hitbox"></div>` : ""}
      <div class="mochi-ground"></div>
      ${this.showEnergyBar ? `<div class="mochi-energy-bar"><div class="mochi-energy-fill"></div></div>` : ""}
      <div class="mw-bubble-slot"></div>
      ${this.nametag ? `<div class="mochi-nametag">${escapeHtml(this.nametag)}</div>` : ""}
      <div class="mochi" data-skin="${this.skin}" data-expr="${this.expr}" data-tail="${showTail}" data-in-frame="${this.inFrame}" data-animated="true">
        <div class="mochi-shade-wrap">
          <div class="mochi-prop mochi-prop-umbrella">
            <svg viewBox="0 0 52 52" style="width:52px;height:52px;overflow:visible">
              <path d="M 6 24 A 20 18 0 0 1 46 24 Q 39 20 33 24 Q 26 20 19 24 Q 13 20 6 24 Z" fill="#38bdf8" stroke="#0369a1" stroke-width="1.6"/>
              <path d="M 16 23 Q 26 8 36 23" fill="#bae6fd" opacity="0.55"/>
              <line x1="26" y1="22" x2="26" y2="48" stroke="#475569" stroke-width="2" stroke-linecap="round"/>
            </svg>
          </div>
          <div class="mochi-tail"><div></div></div>
          <div class="mochi-body-wrap">
            <div class="mochi-acc-back">${acc.back || ""}</div>
            <div class="mochi-body"></div>
            ${acc.extra || ""}
            <div class="mochi-face">
              <div class="mochi-eye left">${HEART_SVG}${STAR_SVG}${SPIRAL_SVG}</div>
              <div class="mochi-eye right">${HEART_SVG}${STAR_SVG}${SPIRAL_SVG}</div>
              <div class="mochi-blush left"></div>
              <div class="mochi-blush right"></div>
              <div class="mochi-mouth"></div>
              <svg class="mochi-mouth-svg m-cat" viewBox="0 0 16 9"><path d="M3 4 Q5.5 7.5 8 4 Q10.5 7.5 13 4" fill="none" stroke="var(--mouth-color)" stroke-width="1.8" stroke-linecap="round"/></svg>
              <svg class="mochi-mouth-svg m-wavy" viewBox="0 0 16 9"><path d="M3 5 Q5.5 2.5 8 5 T13 5" fill="none" stroke="var(--mouth-color)" stroke-width="1.8" stroke-linecap="round"/></svg>
              <div class="mochi-snot"></div>
            </div>
            <div class="mochi-acc-front">${acc.front || ""}</div>
          </div>
          <div class="mochi-hand left"></div>
          <div class="mochi-hand right"></div>
          <div class="mochi-prop mochi-prop-laptop">
            <svg viewBox="0 0 36 15" style="width:36px;height:15px">
              <rect x="4" y="0" width="28" height="11" rx="2" fill="#334155" stroke="#0f172a" stroke-width="1"/>
              <rect x="6" y="2" width="24" height="7" rx="1" fill="#0f172a"/>
              <line x1="8" y1="4.5" x2="16" y2="4.5" stroke="#38bdf8" stroke-width="1"/>
              <line x1="8" y1="7" x2="22" y2="7" stroke="#4ade80" stroke-width="1"/>
              <polygon points="0,11 36,11 33,14.5 3,14.5" fill="#94a3b8"/>
            </svg>
          </div>
          <div class="mochi-prop mochi-prop-star">
            <svg viewBox="0 0 18 18" style="width:18px;height:18px">
              <polygon points="9,1 11.4,6.4 17.2,7 12.8,10.9 14.1,16.6 9,13.6 3.9,16.6 5.2,10.9 0.8,7 6.6,6.4" fill="#facc15" stroke="#ca8a04" stroke-width="1.2"/>
            </svg>
          </div>
          <div class="mochi-prop mochi-prop-snack" aria-hidden="true"><span></span></div>
        </div>
        <div class="mochi-lurk-eyes">
          <div class="mochi-lurk-eye left"></div>
          <div class="mochi-lurk-eye right"></div>
        </div>
      </div>
    `;
    this.mochiEl = this.el.querySelector(".mochi") as HTMLDivElement;
    this.snackPropEl = this.el.querySelector(".mochi-prop-snack") as HTMLDivElement | null;
    this.groundEl = this.el.querySelector(".mochi-ground") as HTMLDivElement;
    this.hitbox = this.el.querySelector(".mw-hitbox");
    this.bubbleSlot = this.el.querySelector(".mw-bubble-slot") as HTMLDivElement;
    this.nametagEl = this.el.querySelector(".mochi-nametag");
    this.energyBarEl = this.el.querySelector(".mochi-energy-bar");
    this.energyFillEl = this.el.querySelector(".mochi-energy-fill");
    if (this.lurk) this.mochiEl.dataset.lurk = "true";
    this.isShadedFlag = false;
    this.lastEnergyBottom = -1;
    this.setEnergy(this.energy);
    this.updateTopOverlays();
  }

  setSkin(skin: string | null | undefined) {
    const next = normalizeMascotId(skin) || "classic";
    if (next === this.skin) return;
    this.skin = next;
    // Update only accessory slots + data-skin so event listeners attached to `this.hitbox` stay intact!
    const acc = skinAccessories(this.skin);
    this.mochiEl.dataset.skin = this.skin;
    this.mochiEl.dataset.tail = String(this.tail && this.skin !== "ghost");
    const backEl = this.mochiEl.querySelector(".mochi-acc-back");
    const frontEl = this.mochiEl.querySelector(".mochi-acc-front");
    const bodyWrap = this.mochiEl.querySelector(".mochi-body-wrap");
    if (backEl) backEl.innerHTML = acc.back || "";
    if (frontEl) frontEl.innerHTML = acc.front || "";
    if (bodyWrap) {
      const existingVisor = bodyWrap.querySelector(".mochi-visor");
      if (acc.extra && !existingVisor) {
        const visor = document.createElement("div");
        visor.className = "mochi-visor";
        const body = bodyWrap.querySelector(".mochi-body");
        body?.insertAdjacentElement("afterend", visor);
      } else if (!acc.extra && existingVisor) {
        existingVisor.remove();
      }
    }
    this.sync();
  }

  setNametag(label: string) {
    this.nametag = label;
    if (this.nametagEl) {
      this.nametagEl.textContent = label;
      this.nametagEl.style.display = label ? "" : "none";
    } else if (label) {
      const tag = document.createElement("div");
      tag.className = "mochi-nametag";
      tag.textContent = label;
      this.el.insertBefore(tag, this.mochiEl);
      this.nametagEl = tag;
    }
  }

  setExpr(expr: MochiExpr) {
    if (this.expr === expr) return;
    this.expr = expr;
    this.mochiEl.dataset.expr = expr;
    this.updateTopOverlays();
  }

  /** Displays or clears a tiny snack emoji cradled between Mochi's paws (scales down bite-by-bite). */
  setHeldSnack(emoji: string | null, scale = 1) {
    const host = this.snackPropEl;
    if (!host) return;
    const span = host.firstElementChild as HTMLElement | null;
    if (!emoji) {
      delete this.mochiEl.dataset.holdingSnack;
      host.style.removeProperty("--snack-s");
      if (span) span.textContent = "";
      return;
    }
    this.mochiEl.dataset.holdingSnack = "true";
    host.style.setProperty("--snack-s", Math.max(0.2, Math.min(1.3, scale)).toFixed(2));
    if (span) span.textContent = emoji;
  }

  /** Optional visual locomotion modifier (e.g. swinging paws during walking or synced climb cycles) without altering MochiExpr. */
  setGait(gait: MochiGait | null, climbDurMs?: number) {
    if (gait) this.mochiEl.dataset.gait = gait;
    else delete this.mochiEl.dataset.gait;
    if (gait && climbDurMs && climbDurMs > 0) {
      this.mochiEl.style.setProperty("--climb-dur", `${Math.round(climbDurMs)}ms`);
    } else if (!gait) {
      this.mochiEl.style.removeProperty("--climb-dur");
    }
  }

  setTail(show: boolean) {
    this.tail = show;
    this.mochiEl.dataset.tail = String(show && this.skin !== "ghost");
  }

  setLurk(lurk: boolean) {
    this.lurk = lurk;
    if (lurk) this.mochiEl.dataset.lurk = "true";
    else delete this.mochiEl.dataset.lurk;
  }

  setGround(show: boolean) {
    this.el.classList.toggle("has-ground", show);
    if (!show) this.setJumpShadow(0, 1, 1);
  }

  hasGround(): boolean {
    return this.el.classList.contains("has-ground");
  }

  setJumpShadow(liftPx = 0, scaleMul = 1, opacity = 1) {
    this.groundEl.style.setProperty("--g-y", `${liftPx.toFixed(1)}px`);
    this.groundEl.style.setProperty("--g-s", scaleMul.toFixed(3));
    this.groundEl.style.setProperty("--g-o", opacity.toFixed(3));
  }

  /**
   * Clips everything below viewport `clipViewportY` so the mascot convincingly
   * peeks behind any real page card's top edge regardless of stacking context.
   */
  setClipBelowViewportY(clipViewportY: number | null) {
    if (clipViewportY === null) {
      this.isClipped = false;
      this.el.style.clipPath = "";
      this.syncEnergyBarVisibility();
      return;
    }
    this.isClipped = true;
    this.syncEnergyBarVisibility();
    const insetBottom = this.y - clipViewportY;
    this.el.style.clipPath = `inset(-220px -180px ${insetBottom.toFixed(1)}px -180px)`;
  }

  /** Updates the mini energy/HP bar above the mascot's head with zero React re-renders. */
  setEnergy(value: number) {
    const clamped = Math.max(0, Math.min(100, value));
    const prev = this.energy;
    this.energy = clamped;
    const fill = this.energyFillEl;
    if (!fill) return;
    fill.style.transform = `scaleX(${(clamped / 100).toFixed(3)})`;
    fill.style.backgroundColor = clamped >= 60 ? "#22c55e" : clamped >= 30 ? "#f59e0b" : "#ef4444";
    this.energyBarEl?.classList.toggle("is-low", clamped <= 20);
    if (clamped >= 100 && prev < 99.5) {
      this.energyRevealActive = true;
      if (this.energyRevealTimer !== null) window.clearTimeout(this.energyRevealTimer);
      this.energyRevealTimer = window.setTimeout(() => {
        this.energyRevealActive = false;
        this.energyRevealTimer = null;
        this.syncEnergyBarVisibility();
      }, 2200);
    } else if (clamped < 100 && this.energyRevealTimer !== null) {
      window.clearTimeout(this.energyRevealTimer);
      this.energyRevealTimer = null;
      this.energyRevealActive = false;
    }
    this.syncEnergyBarVisibility();
  }

  private syncEnergyBarVisibility(barBottom?: number) {
    if (!this.energyBarEl) return;
    const bb = barBottom ?? Math.ceil(this.getSpriteTopPx() * this.scale) + 7;
    const nearTopbar = this.y - bb < 58;
    const hideFull = this.energy >= 100 && !this.energyRevealActive;
    this.energyBarEl.classList.toggle("is-hidden", this.isClipped || nearTopbar || hideFull);
  }

  /** Local unscaled px above the feet anchor where the tallest accessory/umbrella ends. */
  private getSpriteTopPx(): number {
    const base = SKIN_TOP_PX[this.skin] ?? 60;
    return this.expr === "fly" ? Math.max(base, UMBRELLA_TOP_PX) : base;
  }

  /** Unscaled viewport px from anchor y=0 to the bottom edge of a bubble placed ABOVE the mascot. */
  private getBubbleAboveBottomPx(): number {
    const spritePx = Math.ceil(this.getSpriteTopPx() * this.scale);
    const barGap = this.showEnergyBar && !this.energyBarEl?.classList.contains("is-hidden") ? 14 : 4;
    return spritePx + barGap + 12;
  }

  /** Unscaled viewport px from anchor y=0 to the top edge of a bubble placed BELOW the mascot. */
  private getBubbleBelowTopPx(): number {
    return this.nametag ? 32 : 18;
  }

  private updateTopOverlays() {
    if (this.energyBarEl) {
      const barBottom = Math.ceil(this.getSpriteTopPx() * this.scale) + 7;
      if (barBottom !== this.lastEnergyBottom) {
        this.lastEnergyBottom = barBottom;
        this.energyBarEl.style.bottom = `${barBottom}px`;
      }
      this.syncEnergyBarVisibility(barBottom);
    }
    if (this.activeBubbleEl && !this.activeBubbleBelow) {
      this.activeBubbleEl.style.bottom = `${this.getBubbleAboveBottomPx()}px`;
    }
  }

  setZ(z: number | null) {
    this.el.style.zIndex = z === null ? "" : String(z);
  }

  setVisible(visible: boolean) {
    this.visible = visible;
    this.el.classList.toggle("is-hidden", !visible);
    if (!visible) {
      this.anchoredEl = null;
      this.setGait(null);
      this.setHeldSnack(null);
      this.setClipBelowViewportY(null);
    }
  }

  setLook(lx: number | null, ly: number | null) {
    if (lx === null) this.mochiEl.style.removeProperty("--look-x");
    else this.mochiEl.style.setProperty("--look-x", `${lx.toFixed(2)}px`);
    if (ly === null) this.mochiEl.style.removeProperty("--look-y");
    else this.mochiEl.style.setProperty("--look-y", `${ly.toFixed(2)}px`);
  }

  blinkOnce() {
    if (!this.visible || this.destroyed) return;
    if (!["idle", "sit", "wave", "peek", "thinking", "fly", "talk"].includes(this.expr)) return;
    this.mochiEl.classList.add("is-blinking");
    if (this.blinkTimer !== null) window.clearTimeout(this.blinkTimer);
    this.blinkTimer = window.setTimeout(() => {
      this.mochiEl.classList.remove("is-blinking");
    }, 125);
  }

  private reclampBubble() {
    const b = this.activeBubbleEl;
    if (!b) return;
    const vw = window.innerWidth || 800;
    const bw = this.activeBubbleWidth;
    const wanted = this.x + this.activeBubbleOffsetX;
    const clamped = Math.max(bw / 2 + 12, Math.min(vw - bw / 2 - 12, wanted));
    const shift = clamped - this.x;
    b.style.left = `${shift.toFixed(1)}px`;
    const arrow = Math.max(12, Math.min(bw - 12, bw / 2 - shift));
    b.style.setProperty("--arrow-x", `${arrow.toFixed(1)}px`);
  }

  say(text: string, ms = 2000, opts: BubbleOptions = {}) {
    if (this.bubbleTimer !== null) {
      window.clearTimeout(this.bubbleTimer);
      this.bubbleTimer = null;
    }
    this.activeBubbleEl = null;
    if (!text || this.destroyed) {
      this.bubbleSlot.innerHTML = "";
      return;
    }
    // Mount first to measure exact bubble height, then place strictly outside mascot/hat/energy-bar bounds
    const b = document.createElement("div");
    b.className = "mw-bubble";
    b.style.maxWidth = "250px";
    b.style.whiteSpace = "normal";
    b.style.width = "max-content";
    b.style.textAlign = "center";
    b.style.lineHeight = "1.35";
    b.textContent = text;
    this.bubbleSlot.innerHTML = "";
    this.bubbleSlot.appendChild(b);

    const bw = b.offsetWidth;
    const bh = b.offsetHeight;
    const aboveBottom = this.getBubbleAboveBottomPx();
    // Flip strictly below feet if placing above would collide with the 54px Topbar
    const autoBelow = this.y - aboveBottom - bh < 60;
    const below = opts.place === "below" || (opts.place !== "above" && autoBelow);
    this.activeBubbleBelow = below;
    if (below) {
      b.classList.add("is-below");
      b.style.top = `${this.getBubbleBelowTopPx()}px`;
      b.style.bottom = "auto";
    } else {
      b.style.bottom = `${aboveBottom}px`;
      b.style.top = "auto";
    }

    this.activeBubbleEl = b;
    this.activeBubbleWidth = bw;
    this.activeBubbleOffsetX = opts.offsetX ?? 0;
    this.reclampBubble();

    this.bubbleTimer = window.setTimeout(() => {
      this.bubbleSlot.innerHTML = "";
      this.activeBubbleEl = null;
      this.bubbleTimer = null;
    }, ms);
  }

  sync() {
    if (this.destroyed) return;
    this.el.style.transform = `translate3d(${this.x.toFixed(1)}px, ${this.y.toFixed(1)}px, 0)`;
    this.el.style.setProperty("--s", this.scale.toFixed(3));
    this.mochiEl.style.setProperty("--s", this.scale.toFixed(3));
    this.mochiEl.style.setProperty("--dir", String(this.dir));
    this.mochiEl.style.setProperty("--sx", this.sx.toFixed(3));
    this.mochiEl.style.setProperty("--sy", this.sy.toFixed(3));
    this.mochiEl.style.setProperty("--rot", `${this.rot.toFixed(1)}deg`);
    this.updateTopOverlays();
    if (this.activeBubbleEl) this.reclampBubble();
    const needsShade = Math.abs(this.shade - 1) > 0.005;
    if (needsShade) {
      this.mochiEl.style.setProperty("--shade", this.shade.toFixed(3));
      if (!this.isShadedFlag) {
        this.mochiEl.dataset.shaded = "true";
        this.isShadedFlag = true;
      }
    } else if (this.isShadedFlag) {
      delete this.mochiEl.dataset.shaded;
      this.mochiEl.style.removeProperty("--shade");
      this.isShadedFlag = false;
    }
  }

  cancel() {
    this.token++;
    this.setGait(null);
    this.setHeldSnack(null);
    this.setLook(null, null);
    this.setClipBelowViewportY(null);
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.token++;
    this.activeBubbleEl = null;
    if (this.bubbleTimer !== null) window.clearTimeout(this.bubbleTimer);
    if (this.blinkTimer !== null) window.clearTimeout(this.blinkTimer);
    if (this.energyRevealTimer !== null) window.clearTimeout(this.energyRevealTimer);
    this.el.remove();
  }
}

export function tweenActor(
  actor: MochiActor,
  ms: number,
  fn: (t: number) => void,
  tok = actor.token,
): Promise<boolean> {
  return new Promise((resolve) => {
    const start = performance.now();
    const step = (now: number) => {
      if (actor.token !== tok) return resolve(false);
      const t = Math.min(1, (now - start) / Math.max(1, ms));
      fn(t);
      actor.sync();
      if (t < 1) window.requestAnimationFrame(step);
      else resolve(true);
    };
    window.requestAnimationFrame(step);
  });
}

/**
 * Tweens arbitrary DOM properties (e.g. the Topbar inside-frame actor during 300ms handoff)
 * directly in rAF without React re-renders.
 */
export function tweenDom(ms: number, isAlive: () => boolean, fn: (t: number) => void): Promise<boolean> {
  return new Promise((resolve) => {
    const start = performance.now();
    const step = (now: number) => {
      if (!isAlive()) return resolve(false);
      const t = Math.min(1, (now - start) / Math.max(1, ms));
      fn(t);
      if (t < 1) window.requestAnimationFrame(step);
      else resolve(true);
    };
    window.requestAnimationFrame(step);
  });
}

export async function squashActor(actor: MochiActor, amt = 0.2, tok = actor.token): Promise<void> {
  if (
    !(await tweenActor(
      actor,
      105,
      (t) => {
        actor.sx = 1 + amt * t;
        actor.sy = 1 - amt * t;
      },
      tok,
    ))
  ) {
    return;
  }
  await tweenActor(
    actor,
    185,
    (t) => {
      const e = easeOutBack(t);
      actor.sx = 1 + amt * (1 - e);
      actor.sy = 1 - amt * (1 - e);
    },
    tok,
  );
  if (actor.token === tok) {
    actor.sx = 1;
    actor.sy = 1;
    actor.sync();
  }
}

export async function jumpArc(
  actor: MochiActor,
  toX: number,
  toY: number,
  opts: { h?: number; ms?: number; fx?: HTMLElement | null; squashOnLand?: boolean } = {},
): Promise<boolean> {
  const { h = 54, ms = 440, fx = null, squashOnLand = true } = opts;
  const tok = actor.token;
  const fx0 = actor.x;
  const fy0 = actor.y;
  actor.anchoredEl = null;
  if (Math.abs(toX - fx0) > 4) actor.dir = toX >= fx0 ? 1 : -1;

  if (
    !(await tweenActor(
      actor,
      85,
      (t) => {
        actor.sx = 1 + 0.16 * t;
        actor.sy = 1 - 0.16 * t;
      },
      tok,
    ))
  ) {
    return false;
  }

  if (fx) spawnDust(fx, fx0, fy0);
  const hadGround = actor.hasGround();
  const flatHop = Math.abs(toY - fy0) < 28;
  if (h > 0 && flatHop) actor.setGround(true);

  const ok = await tweenActor(
    actor,
    ms,
    (t) => {
      const lift = 4 * h * t * (1 - t);
      actor.x = fx0 + (toX - fx0) * t;
      actor.y = fy0 + (toY - fy0) * t - lift;
      const st = 1 + 0.14 * (1 - Math.abs(2 * t - 1));
      actor.sx = 1 / Math.sqrt(st);
      actor.sy = st;
      actor.rot = actor.dir * (1 - 2 * t) * Math.min(12, h * 0.22);
      if (flatHop && h > 0) {
        const frac = lift / Math.max(1, h);
        actor.setJumpShadow(lift, Math.max(0.45, 1 - frac * 0.45), Math.max(0.35, 1 - frac * 0.55));
      }
    },
    tok,
  );

  actor.setJumpShadow(0, 1, 1);
  if (!hadGround && flatHop) actor.setGround(false);
  if (!ok) return false;
  actor.rot = 0;
  actor.x = toX;
  actor.y = toY;
  actor.sync();
  if (fx) spawnDust(fx, toX, toY);
  if (squashOnLand) await squashActor(actor, 0.2, tok);
  return actor.token === tok;
}

/**
 * Direct DOM manipulation helper for the paired inside-frame Mochi rendered by AvatarHomeFrame.
 */
export function applyInsideDomPose(
  anchorEl: HTMLElement | null,
  pose: {
    x?: number;
    y?: number;
    scale?: number;
    sx?: number;
    sy?: number;
    rot?: number;
    dir?: 1 | -1;
    shade?: number;
    lookX?: number | null;
    lookY?: number | null;
  },
) {
  if (!anchorEl) return;
  const actorEl = anchorEl.querySelector(".av-inside-actors .mw-actor") as HTMLElement | null;
  const mochiEl = anchorEl.querySelector(".av-inside-actors .mochi") as HTMLElement | null;
  if (actorEl && pose.x !== undefined && pose.y !== undefined) {
    actorEl.style.transform = `translate3d(${pose.x.toFixed(1)}px, ${pose.y.toFixed(1)}px, 0)`;
  }
  if (!mochiEl) return;
  if (pose.scale !== undefined) mochiEl.style.setProperty("--s", pose.scale.toFixed(3));
  if (pose.sx !== undefined) mochiEl.style.setProperty("--sx", pose.sx.toFixed(3));
  if (pose.sy !== undefined) mochiEl.style.setProperty("--sy", pose.sy.toFixed(3));
  if (pose.rot !== undefined) mochiEl.style.setProperty("--rot", `${pose.rot.toFixed(1)}deg`);
  if (pose.dir !== undefined) mochiEl.style.setProperty("--dir", String(pose.dir));
  if (pose.shade !== undefined) {
    if (Math.abs(pose.shade - 1) > 0.005) {
      mochiEl.dataset.shaded = "true";
      mochiEl.style.setProperty("--shade", pose.shade.toFixed(3));
    } else {
      delete mochiEl.dataset.shaded;
      mochiEl.style.removeProperty("--shade");
    }
  }
  if (pose.lookX !== undefined) {
    if (pose.lookX === null) mochiEl.style.removeProperty("--look-x");
    else mochiEl.style.setProperty("--look-x", `${pose.lookX.toFixed(2)}px`);
  }
  if (pose.lookY !== undefined) {
    if (pose.lookY === null) mochiEl.style.removeProperty("--look-y");
    else mochiEl.style.setProperty("--look-y", `${pose.lookY.toFixed(2)}px`);
  }
}

export function clearInsideDomOverrides(anchorEl: HTMLElement | null) {
  if (!anchorEl) return;
  const mochiEl = anchorEl.querySelector(".av-inside-actors .mochi") as HTMLElement | null;
  if (!mochiEl) return;
  mochiEl.style.removeProperty("--sx");
  mochiEl.style.removeProperty("--sy");
  mochiEl.style.removeProperty("--rot");
  mochiEl.style.removeProperty("--dir");
  mochiEl.style.removeProperty("--shade");
  delete mochiEl.dataset.shaded;
}

/* ============================================================
   PARTICLE FX & HARMLESS PAGE ELEMENT FEEDBACK
   ============================================================ */

export function spawnDust(layer: HTMLElement, x: number, y: number) {
  for (let i = 0; i < 4; i++) {
    const d = document.createElement("div");
    d.className = "fx-p";
    const s = i % 2 === 0 ? -1 : 1;
    d.style.cssText = `left:${x}px;top:${y - 2}px;width:5px;height:5px;border-radius:999px;background:rgba(148,163,184,0.58);--dx:${s * (8 + Math.random() * 11)}px;--dy:${-3 - Math.random() * 7}px;--es:0.3;--dur:380ms;`;
    layer.appendChild(d);
    window.setTimeout(() => d.remove(), 420);
  }
}

/** Subtle 2-puff friction/chalk dust kicking away from a vertical wall during climbing or wall-sliding. */
export function spawnWallPuff(layer: HTMLElement, x: number, y: number, awayDir: 1 | -1) {
  for (let i = 0; i < 2; i++) {
    const d = document.createElement("div");
    d.className = "fx-p";
    const sz = 3.5 + i * 1;
    d.style.cssText = `left:${x}px;top:${y + (i * 5 - 2)}px;width:${sz}px;height:${sz}px;border-radius:999px;background:rgba(148,163,184,0.52);--dx:${awayDir * (5 + Math.random() * 8)}px;--dy:${-2 - Math.random() * 5}px;--es:0.25;--dur:340ms;`;
    layer.appendChild(d);
    window.setTimeout(() => d.remove(), 380);
  }
}

/** Tiny falling crumbs spraying outward on each cookie bite. */
export function spawnCrumbs(
  layer: HTMLElement,
  x: number,
  y: number,
  colors: readonly string[] = ["#d97706", "#f59e0b", "#92400e", "#fcd34d"],
  n = 5,
) {
  for (let i = 0; i < n; i++) {
    const d = document.createElement("div");
    d.className = "fx-p";
    const sz = 2.6 + Math.random() * 2.2;
    const dx = (Math.random() - 0.5) * 32;
    const dy = 7 + Math.random() * 14;
    const col = colors[i % colors.length];
    d.style.cssText = `left:${x}px;top:${y}px;width:${sz.toFixed(1)}px;height:${sz.toFixed(1)}px;border-radius:1.5px;background:${col};--dx:${dx.toFixed(1)}px;--dy:${dy.toFixed(1)}px;--es:0.35;--dur:440ms;`;
    layer.appendChild(d);
    window.setTimeout(() => d.remove(), 480);
  }
}

/** Soft rising warm steam wisp for matcha/coffee sipping. */
export function spawnSteamWisp(layer: HTMLElement, x: number, y: number, color = "rgba(148,163,184,0.78)") {
  const d = document.createElement("div");
  d.className = "fx-p";
  d.textContent = "~";
  const dx = (Math.random() - 0.5) * 10;
  d.style.cssText = `left:${x}px;top:${y}px;font-size:11px;font-weight:700;line-height:1;color:${color};--dx:${dx.toFixed(1)}px;--dy:-18px;--es:1.1;--dur:680ms;`;
  layer.appendChild(d);
  window.setTimeout(() => d.remove(), 720);
}

/** Tiny golden lightning bolt for the coffee energy kick. */
export function spawnBolt(layer: HTMLElement, x: number, y: number) {
  const d = document.createElement("div");
  d.className = "fx-p";
  d.textContent = "⚡";
  const dx = (Math.random() - 0.5) * 16;
  d.style.cssText = `left:${x}px;top:${y}px;font-size:12px;line-height:1;filter:drop-shadow(0 1px 2px rgba(245,158,11,0.45));--dx:${dx.toFixed(1)}px;--dy:-20px;--es:1.15;--dur:580ms;`;
  layer.appendChild(d);
  window.setTimeout(() => d.remove(), 620);
}

export function spawnHearts(layer: HTMLElement, x: number, y: number, n = 4) {
  for (let i = 0; i < n; i++) {
    const d = document.createElement("div");
    d.className = "fx-p";
    d.innerHTML = `<svg width="13" height="13" viewBox="0 0 12 12"><path d="M6 10.6S1 7.4 1 3.9C1 2.2 2.3 1 3.8 1c1 0 1.8.5 2.2 1.3C6.4 1.5 7.2 1 8.2 1 9.7 1 11 2.2 11 3.9 11 7.4 6 10.6 6 10.6z" fill="${i % 2 ? "#fb7185" : "#f43f5e"}"/></svg>`;
    d.style.cssText = `left:${x + (Math.random() - 0.5) * 24}px;top:${y}px;--dx:${(Math.random() - 0.5) * 28}px;--dy:${-30 - Math.random() * 22}px;--dur:${700 + i * 95}ms;`;
    layer.appendChild(d);
    window.setTimeout(() => d.remove(), 1200);
  }
}

export function spawnSparkles(layer: HTMLElement, x: number, y: number, n = 6, color = "#facc15") {
  const cols = [color, "#38bdf8", "#f472b6", "#4ade80"];
  for (let i = 0; i < n; i++) {
    const a = (Math.PI * 2 * i) / n + Math.random() * 0.3;
    const r = 16 + Math.random() * 18;
    const d = document.createElement("div");
    d.className = "fx-p";
    d.innerHTML = `<svg width="11" height="11" viewBox="0 0 12 12"><path d="M6 0L7.5 4.5L12 6L7.5 7.5L6 12L4.5 7.5L0 6L4.5 4.5Z" fill="${cols[i % cols.length]}"/></svg>`;
    d.style.cssText = `left:${x}px;top:${y}px;--dx:${Math.cos(a) * r}px;--dy:${Math.sin(a) * r}px;--er:150deg;--dur:560ms;`;
    layer.appendChild(d);
    window.setTimeout(() => d.remove(), 600);
  }
}

export function spawnRing(layer: HTMLElement, x: number, y: number, color = "#facc15") {
  const d = document.createElement("div");
  d.className = "fx-ring";
  d.style.cssText = `left:${x}px;top:${y}px;--rc:${color};`;
  layer.appendChild(d);
  window.setTimeout(() => d.remove(), 480);
}

export function spawnZzz(layer: HTMLElement, x: number, y: number) {
  const d = document.createElement("div");
  d.className = "fx-p";
  d.textContent = "z";
  d.style.cssText = `left:${x}px;top:${y}px;font-weight:800;font-size:12px;color:#60a5fa;--dx:12px;--dy:-24px;--er:12deg;--dur:1200ms;`;
  layer.appendChild(d);
  window.setTimeout(() => d.remove(), 1260);
}

/** Spawns a tiny teardrop sweat puff drifting gently downward beside a tired mascot. */
export function spawnSweat(layer: HTMLElement, x: number, y: number) {
  const d = document.createElement("div");
  d.className = "fx-p";
  d.style.cssText = `left:${x}px;top:${y}px;width:6px;height:8px;border-radius:50% 50% 50% 50%/60% 60% 40% 40%;background:linear-gradient(180deg,#bae6fd,#38bdf8);border:0.8px solid #0284c7;--dx:4px;--dy:16px;--er:8deg;--es:0.85;--dur:900ms;`;
  layer.appendChild(d);
  window.setTimeout(() => d.remove(), 960);
}

export function spawnMusicNote(layer: HTMLElement, x: number, y: number) {
  const d = document.createElement("div");
  d.className = "fx-p";
  d.textContent = Math.random() > 0.5 ? "♪" : "♫";
  d.style.cssText = `left:${x}px;top:${y}px;font-size:15px;font-weight:800;color:${Math.random() > 0.5 ? "#f472b6" : "#38bdf8"};--dx:${(Math.random() - 0.5) * 18}px;--dy:-34px;--dur:880ms;`;
  layer.appendChild(d);
  window.setTimeout(() => d.remove(), 930);
}

export async function spawnFlyingStar(
  layer: HTMLElement,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  isAlive: () => boolean,
): Promise<boolean> {
  const star = document.createElement("div");
  star.style.cssText = "position:absolute;z-index:84;pointer-events:none;";
  star.innerHTML = `<svg width="20" height="20" viewBox="0 0 18 18"><polygon points="9,1 11.4,6.4 17.2,7 12.8,10.9 14.1,16.6 9,13.6 3.9,16.6 5.2,10.9 0.8,7 6.6,6.4" fill="#facc15" stroke="#ca8a04" stroke-width="1.2"/></svg>`;
  layer.appendChild(star);
  const ok = await tweenDom(500, isAlive, (t) => {
    star.style.left = `${fromX + (toX - fromX) * t}px`;
    star.style.top = `${fromY + (toY - fromY) * t - 4 * 58 * t * (1 - t)}px`;
    star.style.transform = `translate(-50%,-50%) rotate(${t * 360}deg)`;
  });
  star.remove();
  return ok;
}

export async function spawnFlyingEmoji(
  layer: HTMLElement,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  emoji: string,
  isAlive: () => boolean,
): Promise<boolean> {
  const el = document.createElement("span");
  el.style.cssText = "position:absolute;z-index:84;pointer-events:none;font-size:18px;line-height:1;user-select:none;";
  el.textContent = emoji;
  layer.appendChild(el);
  const ok = await tweenDom(520, isAlive, (t) => {
    const sc = 0.8 + 0.35 * Math.sin(Math.PI * t);
    el.style.left = `${fromX + (toX - fromX) * t}px`;
    el.style.top = `${fromY + (toY - fromY) * t - 4 * 64 * t * (1 - t)}px`;
    el.style.transform = `translate(-50%,-50%) scale(${sc.toFixed(3)}) rotate(${((t - 0.5) * 44).toFixed(1)}deg)`;
  });
  el.remove();
  return ok;
}

export function spawnFloatingBubble(
  layer: HTMLElement,
  x: number,
  y: number,
  text: string,
  ms = 2000,
  opts: BubbleOptions = {},
) {
  layer.querySelectorAll(".stage-floating-bubble").forEach((b) => b.remove());
  if (!text) return;
  const b = document.createElement("div");
  b.className = "mw-bubble stage-floating-bubble";
  b.style.cssText = `left:${x}px;top:${y}px;bottom:auto;transform:translate(-50%,-100%);max-width:250px;width:max-content;white-space:normal;text-align:center;line-height:1.35;`;
  b.textContent = text;
  layer.appendChild(b);

  const bw = b.offsetWidth;
  const bh = b.offsetHeight;
  const vw = window.innerWidth || 800;
  const useBelow = opts.place === "below" || (opts.place !== "above" && y - bh < 10);
  if (useBelow) {
    b.classList.add("is-below");
    b.style.top = `${opts.belowY ?? y + 18}px`;
    b.style.transform = "translate(-50%,0)";
  }
  const cx = Math.max(bw / 2 + 12, Math.min(vw - bw / 2 - 12, x + (opts.offsetX ?? 0)));
  b.style.left = `${cx.toFixed(1)}px`;
  const arrow = Math.max(12, Math.min(bw - 12, x - (cx - bw / 2)));
  b.style.setProperty("--arrow-x", `${arrow.toFixed(1)}px`);
  window.setTimeout(() => b.remove(), ms);
}

export function clearFloatingBubbles(layer: HTMLElement | null) {
  layer?.querySelectorAll(".stage-floating-bubble").forEach((b) => b.remove());
}

/** Triggers a brief harmless elastic press squish on a real page button without invoking its click. */
export function pressElement(el: HTMLElement | null | undefined) {
  if (!el || !el.isConnected) return;
  el.classList.remove("el-btn-press");
  void el.offsetWidth;
  el.classList.add("el-btn-press");
  window.setTimeout(() => el.classList.remove("el-btn-press"), 360);
}

/** Playfully pulses a real progress bar fill without altering the underlying width/data. */
export function nudgeProgressBar(fillEl: HTMLElement | null | undefined) {
  if (!fillEl || !fillEl.isConnected) return;
  fillEl.classList.remove("mochi-progress-nudge");
  void fillEl.offsetWidth;
  fillEl.classList.add("mochi-progress-nudge");
  window.setTimeout(() => fillEl.classList.remove("mochi-progress-nudge"), 750);
}

/** Highlights a viewport code line rectangle briefly on the FX overlay (never edits the editor DOM). */
export function spawnLinePing(layer: HTMLElement, left: number, top: number, width: number, height: number) {
  layer.querySelectorAll(".mochi-line-ping").forEach((el) => el.remove());
  const d = document.createElement("div");
  d.className = "mochi-line-ping";
  d.style.cssText = `left:${left.toFixed(1)}px;top:${top.toFixed(1)}px;width:${Math.max(40, width).toFixed(1)}px;height:${Math.max(14, height).toFixed(1)}px;`;
  layer.appendChild(d);
  window.setTimeout(() => d.remove(), 3300);
}
