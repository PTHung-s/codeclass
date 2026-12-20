import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import {
  ArrowUpRight,
  Award,
  CheckCircle2,
  ChevronRight,
  Circle,
  ClipboardList,
  Cloud,
  Crown,
  Leaf,
  Lock,
  Medal,
  Shield,
  Sparkles,
  Sprout,
  Star,
  TreeDeciduous,
  Trophy,
  Users,
  X,
} from "lucide-react";
import StudentAvatar from "../../components/ui/StudentAvatar";
import { MochiMascot } from "../../components/mascot/MochiMascot";
import { useMascot } from "../../contexts/MascotContext";
import { useSeasonalTheme } from "../../contexts/SeasonalThemeContext";
import { normalizeMascotId, type MochiExpr } from "../../lib/mascot/catalog";
import { Button, buttonVariants } from "../../components/ui/button";
import { cn, getAnimalAvatarUrl, getAvatarBgColor } from "../../lib/utils";
import { BeanstalkSprite, SKY_BACKDROPS, SPRITE_CATALOG, type BeanstalkSpriteId } from "../../lib/beanstalk/assets";
import {
  ATMOSPHERE_MOTES,
  BG_CLOUDS,
  CLOUD_GATE_BANK,
  DECOR_PROPS,
  MAGIC_BEANS,
  TIER_SLOTS,
  VINE_STACK,
  type HangingPlaqueConfig,
  type PlacedSprite,
} from "../../lib/beanstalk/sceneConfig";
import {
  useBeanstalkSandbox,
  type ResolvedTreePerf,
  type SandboxActorState,
  type SandboxClimberInput,
} from "../../lib/beanstalk/sandbox";

export interface StudentAcMetrics {
  totalAc: number;
  foundationAc: number;
  tier1Ac: number;
  tier2Ac: number;
  tier3Ac: number;
  tier4Ac: number;
  hardAc: number;
  completedPacks: number;
}

export interface ClimberNode {
  userId: string;
  displayName: string;
  realName?: string;
  avatarUrl: string | null;
  selectedMascot: string;
  selectedFrame: string;
  selectedFrameRim: string;
  selectedFrameMood: string;
  online: boolean;
  isViewer: boolean;
  xp: number;
  xpLevel: number;
  currentTier: number;
  eligibleTier: number;
  verifiedTier: number;
  verifiedNote: string;
  verifiedAt: string | null;
  pendingPromotionTier: number | null;
  isCurrentVerified: boolean;
  progressToNext: number;
  treeAltitude: number;
  classRank: number;
  classPercentile: number;
  worldPercentile: number | null;
  rankTitle: string;
  pinnedTitle: string;
  pinnedBadges: Array<{ id: string; label: string; icon: string }>;
  badgeCount: number;
  metrics: StudentAcMetrics;
  gradedExams: number;
  bestExamPct: number | null;
  masteredSkills: number;
}

export interface TreeBranch {
  tier: number;
  id: string;
  title: string;
  shortLabel: string;
  subtitle: string;
  benchmark: string;
  worldPercentile: number | null;
  requiresVerification: boolean;
  rewardTokens: number;
  biome: string;
  accent: string;
  icon: "sprout" | "leaf" | "tree" | "shield" | "award" | "medal" | "crown" | "trophy";
  requirements: Array<{ key: string; label: string; target: number }>;
  climbers: ClimberNode[];
  exams: Array<{ id: string; title: string; promotionTier: number | null; durationMinutes: number; status: string }>;
}

const SPARKLE_VECTORS: Array<{ sx: string; sy: string }> = [
  { sx: "-22px", sy: "-20px" },
  { sx: "0px", sy: "-30px" },
  { sx: "22px", sy: "-20px" },
  { sx: "-28px", sy: "2px" },
  { sx: "28px", sy: "2px" },
  { sx: "0px", sy: "-14px" },
];

function renderPlacedList(list: PlacedSprite[]) {
  return list.map((p) => (
    <BeanstalkSprite
      key={p.key}
      id={p.id}
      x={p.x}
      y={p.y}
      widthPct={p.widthPct}
      rotate={p.rotate}
      flipX={p.flipX}
      opacity={p.opacity}
      zIndex={p.zIndex}
      anchor={p.anchor}
      motion={p.motion}
      motionDelay={p.motionDelay}
      motionDuration={p.motionDuration}
      mask={p.mask}
      glowColor={p.glowColor}
    />
  ));
}

/** Shared modular backdrop layers (sky crossfade, parallax clouds, vine stack, cloud gate, decor). */
function BeanstalkSceneBackdrop({
  cloudUnlocked,
  includeStaticLeaves = false,
  gateRattling = false,
  onCloudGateClick,
}: {
  cloudUnlocked: boolean;
  includeStaticLeaves?: boolean;
  gateRattling?: boolean;
  onCloudGateClick?: () => void;
}) {
  const { isWinter, showDecorations } = useSeasonalTheme();
  return (
    <>
      <img src={SKY_BACKDROPS.day} alt="" decoding="async" className="bean-art-layer bean-art-day" />
      <img src={SKY_BACKDROPS.night} alt="" decoding="async" className="bean-art-layer bean-art-night" />

      {renderPlacedList(BG_CLOUDS)}
      {renderPlacedList(VINE_STACK)}

      {/* Ornate silver-gold sky gate guarding the Tier 5–8 cloud sea (interactive on desktop) */}
      <BeanstalkSprite
        id="arch-cloud-gate"
        x={44.2}
        y={53.6}
        widthPct={12.8}
        anchor="bottom"
        zIndex={onCloudGateClick ? 12 : 9}
        opacity={cloudUnlocked ? 0.68 : 0.98}
        glowColor={cloudUnlocked ? "rgba(52, 211, 153, 0.55)" : "rgba(186, 230, 253, 0.42)"}
        interactive={Boolean(onCloudGateClick)}
        onClick={onCloudGateClick}
        ariaLabel={cloudUnlocked ? "Cổng mây đã mở — bấm để gõ chào" : "Cổng mây đang khóa — bấm để xem điều kiện"}
        title={cloudUnlocked ? "Cổng mây đã mở (Bậc 5–8)" : "Gõ cổng mây xác thực"}
        imgClassName={cn(
          "transition-transform duration-500",
          cloudUnlocked && "scale-x-110",
          gateRattling && "bean-gate-rattle",
        )}
      />

      {renderPlacedList(CLOUD_GATE_BANK)}
      {renderPlacedList(DECOR_PROPS)}

      {/* Festive Winter & Christmas Beanstalk Decorations (locked to stage coords, pointer-events-none) */}
      {isWinter && showDecorations && (
        <div className="pointer-events-none" aria-hidden="true">
          {/* Base meadow Christmas vignette flanking the gnarled roots */}
          <img
            src="/winter/sprites/christmas-tree.webp"
            alt=""
            decoding="async"
            className="pointer-events-none absolute select-none drop-shadow-[0_10px_18px_rgba(15,23,42,0.28)]"
            style={{ left: "15%", top: "79.5%", width: "16%", zIndex: 9 }}
          />
          <img
            src="/winter/sprites/gift-pile.webp"
            alt=""
            decoding="async"
            className="pointer-events-none absolute select-none drop-shadow-[0_6px_12px_rgba(15,23,42,0.24)]"
            style={{ left: "26.5%", top: "87.8%", width: "11%", zIndex: 10 }}
          />
          <img
            src="/winter/sprites/snowman-mochi.webp"
            alt=""
            decoding="async"
            className="pointer-events-none absolute select-none drop-shadow-[0_10px_18px_rgba(15,23,42,0.28)]"
            style={{ left: "83.5%", top: "84.2%", width: "11.5%", zIndex: 11 }}
          />
          <img
            src="/winter/sprites/cozy-cocoa-lantern.webp"
            alt=""
            decoding="async"
            className="pointer-events-none absolute select-none drop-shadow-[0_6px_12px_rgba(15,23,42,0.25)]"
            style={{ left: "77.5%", top: "87.8%", width: "9.2%", zIndex: 12 }}
          />
          {/* Holiday wreath framing the cloud gate arch */}
          <img
            src="/winter/sprites/wreath-holly.webp"
            alt=""
            decoding="async"
            className="pointer-events-none absolute select-none drop-shadow-md"
            style={{ left: "46.8%", top: "45.8%", width: "6.4%", zIndex: 10 }}
          />
          {/* Gently swaying painted baubles & twin golden bells tucked along the beanstalk */}
          <img
            src="/winter/sprites/bauble-red.webp"
            alt=""
            decoding="async"
            className="winter-sway pointer-events-none absolute select-none drop-shadow-md"
            style={{ left: "21%", top: "68.2%", width: "4.6%", zIndex: 11, animationDelay: "0s" }}
          />
          <img
            src="/winter/sprites/bauble-gold.webp"
            alt=""
            decoding="async"
            className="winter-sway pointer-events-none absolute select-none drop-shadow-md"
            style={{ left: "78%", top: "59.8%", width: "4.6%", zIndex: 11, animationDelay: "-1.6s" }}
          />
          <img
            src="/winter/sprites/bell-ribbon.webp"
            alt=""
            decoding="async"
            className="winter-sway pointer-events-none absolute select-none drop-shadow-md"
            style={{ left: "17.5%", top: "36.5%", width: "6.2%", zIndex: 11, animationDelay: "-2.8s" }}
          />
          <img
            src="/winter/sprites/bauble-red.webp"
            alt=""
            decoding="async"
            className="winter-sway pointer-events-none absolute select-none drop-shadow-md"
            style={{ left: "77.5%", top: "24.8%", width: "4.3%", zIndex: 11, animationDelay: "-0.9s" }}
          />
          <img
            src="/winter/sprites/holly-sprig.webp"
            alt=""
            decoding="async"
            className="pointer-events-none absolute select-none drop-shadow-sm"
            style={{ left: "41.8%", top: "17.5%", width: "5.8%", zIndex: 11 }}
          />
        </div>
      )}

      {includeStaticLeaves &&
        Object.values(TIER_SLOTS).map((slot) => {
          const leafMeta = SPRITE_CATALOG[slot.leafId];
          const isLeft = slot.side === "left";
          return (
            <div
              key={slot.tier}
              aria-hidden="true"
              className="pointer-events-none absolute"
              style={{
                left: `${slot.left}%`,
                top: `${slot.top}%`,
                width: `${slot.width}%`,
                aspectRatio: `${leafMeta.width} / ${leafMeta.height}`,
                zIndex: slot.tier === 8 ? 10 : 8,
              }}
            >
              <img
                src={leafMeta.src}
                alt=""
                decoding="async"
                className={cn("relative z-[3] block h-auto w-full select-none", `bean-tone-${leafMeta.nightTone}`, isLeft && "-scale-x-100")}
              />
              {slot.attachedProps.map((ap) => (
                <BeanstalkSprite
                  key={ap.key}
                  id={ap.id}
                  x={ap.x}
                  y={ap.y}
                  widthPct={ap.widthPct}
                  rotate={ap.rotate}
                  flipX={ap.flipX}
                  anchor={ap.anchor}
                  zIndex={ap.zIndex}
                  glowColor={ap.glowColor}
                />
              ))}
            </div>
          );
        })}

      {includeStaticLeaves &&
        MAGIC_BEANS.map((b) => (
          <BeanstalkSprite
            key={b.key}
            id={b.id}
            x={b.x}
            y={b.y}
            widthPct={b.widthPct}
            rotate={b.rotate}
            zIndex={7}
            glowColor={b.glowColor}
          />
        ))}
    </>
  );
}

export function TierIcon({ name, className }: { name: TreeBranch["icon"]; className?: string }) {
  switch (name) {
    case "sprout": return <Sprout className={className} aria-hidden="true" />;
    case "leaf": return <Leaf className={className} aria-hidden="true" />;
    case "tree": return <TreeDeciduous className={className} aria-hidden="true" />;
    case "shield": return <Shield className={className} aria-hidden="true" />;
    case "award": return <Award className={className} aria-hidden="true" />;
    case "medal": return <Medal className={className} aria-hidden="true" />;
    case "crown": return <Crown className={className} aria-hidden="true" />;
    case "trophy": return <Trophy className={className} aria-hidden="true" />;
  }
}

function formatWorldPct(pct: number | null): string {
  if (pct === null) return "Khởi đầu";
  return `~${pct % 1 === 0 ? pct : pct.toString().replace(".", ",")}%`;
}

function matchesFriend(c: ClimberNode, q: string): boolean {
  if (!q) return false;
  return `${c.displayName} ${c.realName ?? ""}`.toLowerCase().normalize("NFC").includes(q);
}

function metricValue(m: StudentAcMetrics | undefined, key: string): number {
  if (!m) return 0;
  switch (key) {
    case "totalAc": return m.totalAc;
    case "tier1PlusAc": return m.tier1Ac + m.tier2Ac + m.tier3Ac + m.tier4Ac;
    case "tier2PlusAc": return m.tier2Ac + m.tier3Ac + m.tier4Ac;
    case "tier3PlusAc": return m.tier3Ac + m.tier4Ac;
    case "tier4Ac": return m.tier4Ac;
    case "hardAc": return m.hardAc;
    default: return 0;
  }
}

/** Pick the matching hand-painted circular tier medallion sprite. */
function medallionForTier(tier: number): "medal-bronze" | "medal-emerald" | "medal-sapphire" | "medal-gold" {
  if (tier <= 2) return "medal-bronze";
  if (tier <= 4) return "medal-emerald";
  if (tier <= 6) return "medal-sapphire";
  return "medal-gold";
}

/**
 * Hand-painted hanging wooden plank (T1–T4) or ornate gold parchment plaque (T5–T8)
 * suspended directly beneath its OWN leaf so ropes emerge cleanly from behind the leaf rim
 * and swaying/bouncing moves the plaque together with its mascots.
 */
function HangingTierPlaque({
  branch,
  plaque,
  mainReqTarget,
  isCurrent,
  isReached,
  isPendingHere,
  hasSearchHit,
  viewerOnBranch,
  hasViewer,
  onOpen,
}: {
  branch: TreeBranch;
  plaque: HangingPlaqueConfig;
  mainReqTarget: number | null;
  isCurrent: boolean;
  isReached: boolean;
  isPendingHere: boolean;
  hasSearchHit: boolean;
  viewerOnBranch: ClimberNode | undefined;
  hasViewer: boolean;
  onOpen: () => void;
}) {
  const meta = SPRITE_CATALOG[plaque.spriteId];
  const isGold = plaque.spriteId === "plaque-gold-wide";
  const isAltWood = plaque.spriteId === "plaque-wood-wide-alt";
  const medalId = medallionForTier(branch.tier);
  const medalMeta = SPRITE_CATALOG[medalId];
  const isGoldMedal = medalId === "medal-gold";
  const examScroll = SPRITE_CATALOG["tag-exam-scroll"];

  // Calibrated face insets matching each hand-painted sprite's rope height & decorative border
  const faceInsetCls = isGold
    ? "top-[27%] bottom-[16%] left-[21%] right-[13%]"
    : isAltWood
      ? "top-[44%] bottom-[7%] left-[16%] right-[6%]"
      : "top-[29%] bottom-[7%] left-[16%] right-[6%]";
  const medalTopPct = isGold ? "55%" : isAltWood ? "71%" : "63%";

  return (
    <div
      className="absolute z-[2] flex flex-col items-center overflow-visible"
      style={{
        left: `${plaque.xPct}%`,
        top: `${plaque.topPct}%`,
        width: `${plaque.widthPct}%`,
        transform: `translateX(-50%) rotate(${plaque.tiltDeg}deg)`,
        transformOrigin: "50% 6%",
      }}
    >
      <button
        type="button"
        data-tier-plaque={branch.tier}
        data-current={isCurrent}
        data-highlighted={hasSearchHit}
        onClick={(e) => {
          e.stopPropagation();
          onOpen();
        }}
        aria-label={`Chi tiết Bậc ${branch.tier}: ${branch.title}`}
        title={`Bậc ${branch.tier} · ${branch.title} (${branch.climbers.length} bạn) — bấm để xem chi tiết`}
        className="bean-hanging-plaque group relative block w-full cursor-pointer border-0 bg-transparent p-0 text-left focus-visible:outline-none"
        style={{ "--tier-accent": branch.accent } as CSSProperties}
      >
        <img
          src={meta.src}
          alt=""
          width={meta.width}
          height={meta.height}
          decoding="async"
          draggable={false}
          className={cn("block h-auto w-full select-none", `bean-tone-${meta.nightTone}`)}
        />

        {/* Pinned hand-painted circular tier medallion overlapping the left rim */}
        <span
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute -translate-y-1/2 drop-shadow-[0_2px_4px_rgba(0,0,0,0.45)]",
            isGold ? "left-[1%] w-[20%]" : "-left-[5%] w-[21%]",
          )}
          style={{ top: medalTopPct }}
        >
          <span className="relative block w-full">
            <img
              src={medalMeta.src}
              alt=""
              width={medalMeta.width}
              height={medalMeta.height}
              decoding="async"
              draggable={false}
              className="block h-auto w-full select-none"
            />
            <span
              className={cn(
                "absolute inset-0 flex items-center justify-center text-[13px] font-black leading-none tabular-nums lg:text-[14px]",
                isGoldMedal ? "bean-medal-digit-gold pt-[10%]" : "bean-medal-digit",
              )}
            >
              {branch.tier}
            </span>
          </span>
        </span>

        {/* Crisp minimal storybook typography inside the blank wood/parchment face */}
        <span className={cn("absolute flex flex-col justify-center", faceInsetCls)}>
          <span className="flex items-center gap-1">
            <span
              className={cn(
                "truncate text-[11px] font-extrabold leading-tight tracking-tight lg:text-[12.5px]",
                isGold ? "bean-gold-title" : "bean-wood-title",
              )}
            >
              {branch.title}
            </span>
            {isPendingHere && (
              <Sparkles className="size-3 shrink-0 text-amber-500 drop-shadow" aria-label="Đủ điều kiện thi" />
            )}
            {branch.requiresVerification && !isPendingHere && (
              isReached && hasViewer ? (
                <CheckCircle2 className="size-3 shrink-0 text-emerald-700" aria-label="Đã xác thực" />
              ) : (
                <Lock className={cn("size-2.5 shrink-0", isGold ? "text-amber-900/75" : "text-amber-200/85")} aria-label="Cần thi hoặc duyệt" />
              )
            )}
          </span>
          <span
            className={cn(
              "mt-0.5 truncate text-[9.5px] font-bold leading-none tabular-nums lg:text-[10.5px]",
              isGold ? "bean-gold-sub" : "bean-wood-sub",
            )}
          >
            {mainReqTarget ? `${mainReqTarget} AC` : "Mặc định"}
            {branch.rewardTokens > 0 ? ` · +${branch.rewardTokens}t` : ""}
          </span>
          {viewerOnBranch && branch.tier < 8 && (
            <span
              className={cn(
                "mt-1 block h-1 w-full overflow-hidden rounded-full",
                isGold ? "bg-amber-950/20" : "bg-black/40",
              )}
            >
              <span
                className="block h-full rounded-full"
                style={{
                  width: `${Math.round(viewerOnBranch.progressToNext * 100)}%`,
                  backgroundColor: isGold ? branch.accent : "#a3e635",
                }}
              />
            </span>
          )}
        </span>

        {/* "Bạn" wax ribbon badge tucked neatly at top-right when viewer is on this tier */}
        {isCurrent && (
          <span
            className="pointer-events-none absolute right-[4%] rounded-full border border-amber-200/90 px-1.5 py-px text-[8.5px] font-extrabold uppercase tracking-wide text-white shadow"
            style={{
              top: isGold ? "16%" : isAltWood ? "31%" : "17%",
              backgroundColor: branch.accent,
            }}
          >
            Bạn
          </span>
        )}

        {/* Student count seal — shown ONLY when > 0 so empty upper tiers stay clean and inviting */}
        {branch.climbers.length > 0 && (
          <span
            className={cn(
              "pointer-events-none absolute -bottom-[7%] right-[3%] inline-flex items-center gap-0.5 rounded-full border px-1.5 py-px text-[9px] font-extrabold tabular-nums shadow-sm",
              isGold
                ? "border-amber-900/55 bg-[#fdf3d7] text-amber-950"
                : "border-[#2a1506] bg-[#f7e7c1] text-[#3a1f0a]",
            )}
          >
            <Users className="size-2.5" aria-hidden="true" />
            {branch.climbers.length}
          </span>
        )}
      </button>

      {/* Hand-painted amber wax-sealed scroll when a promotion exam is active for this tier */}
      {branch.exams.length > 0 && (
        <Link
          to={`/exams/${branch.exams[0].id}`}
          onClick={(e) => e.stopPropagation()}
          title={`Thi thăng hạng: ${branch.exams[0].title}`}
          className="relative z-[3] -mt-3 block w-[78%] drop-shadow-[0_3px_6px_rgba(0,0,0,0.45)] transition-transform hover:scale-105"
        >
          <img
            src={examScroll.src}
            alt=""
            width={examScroll.width}
            height={examScroll.height}
            decoding="async"
            draggable={false}
            className="bean-tone-parchment block h-auto w-full select-none"
          />
          <span className="bean-gold-title absolute inset-y-[22%] left-[25%] right-[16%] flex items-center gap-0.5 text-[9.5px] font-extrabold leading-none">
            <span className="truncate">Thi: {branch.exams[0].title}</span>
            <ArrowUpRight className="size-2.5 shrink-0" aria-hidden="true" />
          </span>
        </Link>
      )}
    </div>
  );
}

/** Cute 2-leaf sprout-capped avatar for students who haven't equipped a gacha mascot yet. */
function SproutAvatar({ climber, size }: { climber: ClimberNode; size: number }) {
  const [imgErr, setImgErr] = useState(false);
  const src = climber.avatarUrl || getAnimalAvatarUrl(climber.displayName);
  const bg = getAvatarBgColor(climber.displayName);
  const initial = (climber.displayName.trim().charAt(0) || "?").toUpperCase();

  return (
    <span className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <svg
        viewBox="0 0 28 16"
        aria-hidden="true"
        className="bean-tone-foliage pointer-events-none absolute -top-2.5 left-1/2 h-3.5 w-6 -translate-x-1/2"
      >
        <path d="M 14 14 Q 14 8 10 5 C 4 2 2 8 6 11 C 9 13 12 12 14 14 Z" fill="#4ade80" stroke="#1e2d18" strokeWidth="1.8" />
        <path d="M 14 14 Q 14 8 18 4 C 24 1 26 7 22 10 C 19 12 16 12 14 14 Z" fill="#86efac" stroke="#1e2d18" strokeWidth="1.8" />
      </svg>
      <span
        className="bean-sprout-ring relative inline-flex size-full items-center justify-center overflow-hidden rounded-full font-bold text-white"
        style={{ backgroundColor: bg, fontSize: Math.max(10, Math.round(size * 0.36)) }}
      >
        {!imgErr && (
          <img
            src={src}
            alt=""
            className="relative z-10 size-full object-cover"
            onError={() => setImgErr(true)}
          />
        )}
        <span className="absolute inset-0 flex items-center justify-center">{initial}</span>
      </span>
    </span>
  );
}

/** A student perched directly on a painted leaf terrace (real Mochi if equipped, else SproutAvatar). */
const LeafClimber = memo(function LeafClimber({
  climber,
  accent,
  viewerTier,
  isSearchHit,
  showLabel,
  side,
  actor,
  away,
  perfMode,
  stageActive,
  onSelect,
}: {
  climber: ClimberNode;
  accent: string;
  viewerTier: number | null;
  isSearchHit: boolean;
  showLabel: boolean;
  side: "left" | "right" | "center";
  actor?: SandboxActorState;
  away?: boolean;
  perfMode: ResolvedTreePerf;
  stageActive: boolean;
  onSelect: (c: ClimberNode) => void;
}) {
  const safeMascot = normalizeMascotId(climber.selectedMascot);
  const isViewer = climber.isViewer;
  const baseDir: 1 | -1 = side === "left" ? 1 : side === "right" ? -1 : climber.classRank % 2 === 0 ? 1 : -1;
  const dir: 1 | -1 = actor?.dir ?? baseDir;

  let baseExpr: MochiExpr = "idle";
  let baseLookY = 0;
  if (isViewer) {
    baseExpr = climber.pendingPromotionTier !== null ? "excited" : "happy";
    baseLookY = -1.2;
  } else if (!climber.online) {
    baseExpr = "sleep";
  } else if (viewerTier !== null && climber.currentTier > viewerTier) {
    baseExpr = "idle";
    baseLookY = 2.0;
  } else if (viewerTier !== null && climber.currentTier < viewerTier) {
    baseExpr = "thinking";
    baseLookY = -2.0;
  }

  const expr: MochiExpr = actor?.expr ?? baseExpr;
  const lookX = actor?.lookX ?? dir * 0.6;
  const lookY = actor?.lookY ?? baseLookY;
  const dx = actor?.dx ?? 0;
  const walkMs = actor?.walkMs ?? 1200;
  const motionCls =
    actor?.motion === "hop"
      ? "bean-mochi-hop"
      : actor?.motion === "walk"
        ? "bean-mochi-walk"
        : actor?.motion === "wiggle"
          ? "bean-mochi-wiggle"
          : "";
  // Strictly budget animated Mochi instances: viewer in Rich mode, or 1 transient burst actor.
  const shouldAnimate =
    stageActive &&
    Boolean(safeMascot) &&
    ((isViewer && perfMode === "rich") || Boolean(actor?.burstAnimated));

  return (
    <span
      className={cn("bean-mochi-stroll relative inline-flex shrink-0", away && "pointer-events-none opacity-0")}
      style={{
        transform: dx !== 0 ? `translate3d(${dx}px, 0, 0)` : undefined,
        transitionDuration: `${walkMs}ms`,
      }}
    >
      <button
        type="button"
        data-climber-id={climber.userId}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(climber);
        }}
        aria-label={`${climber.displayName}, hạng ${climber.classRank}, ${climber.metrics.totalAc} bài AC`}
        title={`${climber.displayName} · #${climber.classRank} · ${climber.metrics.totalAc} AC`}
        className={cn(
          "group relative flex shrink-0 flex-col items-center justify-end transition-transform duration-150 hover:z-30 hover:-translate-y-1.5 hover:scale-105 focus-visible:z-30 focus-visible:-translate-y-1 focus-visible:outline-none",
          showLabel && !isViewer && "min-w-[54px]",
          isViewer && "z-20",
          (isSearchHit || actor?.bubble) && "z-30",
          isSearchHit && "scale-110",
        )}
      >
        {actor?.bubble && !away && (
          <span key={`${actor.until}-${actor.bubble}`} data-sandbox-bubble className="bean-sandbox-bubble">
            {actor.bubble}
          </span>
        )}

        {actor?.emote && !away && (
          <span key={actor.emoteSeq} aria-hidden="true" className="bean-sandbox-emote">
            {actor.emote}
          </span>
        )}

        {isViewer && (
          <span
            className="mb-0.5 whitespace-nowrap rounded-full px-2 py-px text-[10px] font-bold text-white shadow-md"
            style={{ backgroundColor: accent }}
          >
            Bạn
          </span>
        )}

        <span
          className={cn("relative inline-flex items-end justify-center", isViewer && "bean-viewer-glow")}
          style={isViewer ? ({ "--tier-accent": accent } as CSSProperties) : undefined}
        >
          <span aria-hidden="true" className="bean-leaf-shadow pointer-events-none absolute -bottom-1 left-1/2 h-2.5 w-9 -translate-x-1/2 rounded-full" />
          <span key={actor?.motionSeq ?? 0} className={cn("inline-flex items-end justify-center", motionCls)}>
            {safeMascot ? (
              <MochiMascot
                inline
                skin={safeMascot}
                size={isViewer ? 54 : 44}
                expr={expr}
                dir={dir}
                lookX={lookX}
                lookY={lookY}
                blinking={Boolean(actor?.blinking)}
                animated={shouldAnimate}
              />
            ) : (
              <SproutAvatar climber={climber} size={isViewer ? 40 : 32} />
            )}
          </span>

          {climber.online && !isViewer && (
            <span
              aria-hidden="true"
              className="absolute bottom-0 right-0 size-2.5 rounded-full border-2 border-card bg-emerald-500"
            />
          )}
          {climber.pendingPromotionTier !== null && (
            <span
              aria-hidden="true"
              title="Đủ điều kiện thi thăng hạng"
              className={cn(
                "absolute size-2.5 rounded-full border-2 border-card bg-amber-400",
                safeMascot ? "right-0 top-2" : "-right-0.5 -top-0.5",
              )}
            />
          )}
        </span>

        <span
          className={cn(
            "pointer-events-none absolute top-full mt-0.5 max-w-[68px] truncate rounded-full px-1.5 py-px text-[9px] font-semibold transition-opacity",
            isSearchHit
              ? "border border-primary bg-primary text-primary-foreground opacity-100 shadow"
              : isViewer
                ? "sr-only"
                : showLabel
                  ? "bean-name-pill opacity-95"
                  : "bean-name-pill opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100",
          )}
        >
          {climber.displayName}
        </span>
      </button>
    </span>
  );
});

interface ClimbingTreeProps {
  branches: TreeBranch[];
  viewerTier: number | null;
  viewerAltitude: number;
  viewerPendingTier: number | null;
  viewerMetrics?: StudentAcMetrics;
  viewerVerifiedTier?: number;
  totalStudents: number;
  isStaff: boolean;
  searchQuery: string;
  scrollTrigger: number;
  perfMode?: ResolvedTreePerf;
  onOpenVerifyStudent?: (student: ClimberNode) => void;
}

export function ClimbingTree({
  branches,
  viewerTier,
  viewerPendingTier,
  viewerMetrics,
  viewerVerifiedTier = 0,
  totalStudents,
  isStaff,
  searchQuery,
  scrollTrigger,
  perfMode = "rich",
  onOpenVerifyStudent,
}: ClimbingTreeProps) {
  const [selectedClimber, setSelectedClimber] = useState<ClimberNode | null>(null);
  const [selectedTier, setSelectedTier] = useState<number | null>(null);
  const [bouncingTier, setBouncingTier] = useState<number | null>(null);
  const [lanternMode, setLanternMode] = useState<"auto" | "on" | "off">("auto");
  const [chestOpen, setChestOpen] = useState<boolean>(() => (viewerTier ?? 0) >= 7);
  const [chestBurstSeq, setChestBurstSeq] = useState(0);
  const [beanBurst, setBeanBurst] = useState<{ id: BeanstalkSpriteId; seq: number; color: string; message: string } | null>(null);
  const [stageWhisper, setStageWhisper] = useState<string | null>(null);
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia("(min-width: 768px)").matches : true,
  );
  const [stageInView, setStageInView] = useState(true);
  const [tabVisible, setTabVisible] = useState(() =>
    typeof document !== "undefined" ? document.visibilityState === "visible" : true,
  );
  const bounceTimerRef = useRef<number | null>(null);
  const burstTimerRef = useRef<number | null>(null);
  const whisperTimerRef = useRef<number | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const tierElsRef = useRef<Record<number, HTMLDivElement | null>>({});
  const visibleTiersRef = useRef<Set<number>>(new Set([1, 2, 3, 4, 5, 6, 7, 8]));
  const desktopCurrentRef = useRef<HTMLDivElement>(null);
  const mobileCurrentRef = useRef<HTMLButtonElement>(null);
  const didInitialScroll = useRef(false);
  const q = searchQuery.trim().toLowerCase().normalize("NFC");
  const cloudUnlocked = viewerVerifiedTier >= 5 || (viewerTier ?? 0) >= 5;
  const stageActive = isDesktop && stageInView && tabVisible;
  const { setAwayScene } = useMascot();
  const viewerHasMascotOnTree = useMemo(
    () => isDesktop && branches.some((b) => b.climbers.some((c) => c.isViewer && Boolean(normalizeMascotId(c.selectedMascot)))),
    [isDesktop, branches],
  );
  useLayoutEffect(() => {
    setAwayScene("achievements", viewerHasMascotOnTree ? "Đang leo cây đậu thần" : null);
    return () => setAwayScene("achievements", null);
  }, [viewerHasMascotOnTree, setAwayScene]);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const onMq = () => setIsDesktop(mq.matches);
    onMq();
    mq.addEventListener("change", onMq);
    const onVis = () => setTabVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onVis);
    return () => {
      mq.removeEventListener("change", onMq);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  // Freeze all animations & director ticks whenever the sandbox stage leaves the viewport
  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) setStageInView(entry.isIntersecting);
      },
      { threshold: 0.01 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Track which tier leaves are currently visible (stored in a ref — zero scroll re-renders!)
  useEffect(() => {
    if (!isDesktop || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        const set = visibleTiersRef.current;
        for (const entry of entries) {
          const tierAttr = Number((entry.target as HTMLElement).dataset.obsTier);
          if (!tierAttr) continue;
          if (entry.isIntersecting) set.add(tierAttr);
          else set.delete(tierAttr);
        }
      },
      { rootMargin: "140px 0px", threshold: 0.01 },
    );
    for (let t = 1; t <= 8; t++) {
      const node = tierElsRef.current[t];
      if (node) io.observe(node);
    }
    return () => io.disconnect();
  }, [isDesktop, branches.length]);

  useEffect(() => {
    return () => {
      if (bounceTimerRef.current) window.clearTimeout(bounceTimerRef.current);
      if (burstTimerRef.current) window.clearTimeout(burstTimerRef.current);
      if (whisperTimerRef.current) window.clearTimeout(whisperTimerRef.current);
    };
  }, []);

  const showWhisper = useCallback((msg: string) => {
    setStageWhisper(msg);
    if (whisperTimerRef.current) window.clearTimeout(whisperTimerRef.current);
    whisperTimerRef.current = window.setTimeout(() => setStageWhisper(null), 3400);
  }, []);

  const sortClimbers = useCallback(
    (list: ClimberNode[]): ClimberNode[] =>
      [...list].sort((a, b) => {
        if (a.isViewer !== b.isViewer) return a.isViewer ? -1 : 1;
        if (q) {
          const am = matchesFriend(a, q);
          const bm = matchesFriend(b, q);
          if (am !== bm) return am ? -1 : 1;
        }
        const aHas = Boolean(normalizeMascotId(a.selectedMascot));
        const bHas = Boolean(normalizeMascotId(b.selectedMascot));
        if (aHas !== bHas) return aHas ? -1 : 1;
        return a.classRank - b.classRank;
      }),
    [q],
  );

  // Flat list of inline climbers rendered on desktop leaves for the isolated sandbox director
  const sandboxClimbers = useMemo<SandboxClimberInput[]>(() => {
    const out: SandboxClimberInput[] = [];
    for (const branch of branches) {
      const slot = TIER_SLOTS[branch.tier];
      if (!slot) continue;
      for (const c of sortClimbers(branch.climbers).slice(0, slot.maxInline)) {
        out.push({
          userId: c.userId,
          tier: branch.tier,
          displayName: c.displayName,
          selectedMascot: c.selectedMascot,
          online: c.online,
          isViewer: c.isViewer,
          pendingPromotionTier: c.pendingPromotionTier,
        });
      }
    }
    return out;
  }, [branches, sortClimbers]);

  const sandbox = useBeanstalkSandbox({
    climbers: sandboxClimbers,
    perfMode,
    enabled: isDesktop,
    cloudUnlocked,
    chestOpen,
    visibleTiersRef,
    stageActive,
  });

  function triggerLeafBounce(tier: number) {
    setBouncingTier(null);
    if (bounceTimerRef.current) window.clearTimeout(bounceTimerRef.current);
    sandbox.reactLeafBounce(tier);
    window.requestAnimationFrame(() => {
      setBouncingTier(tier);
      bounceTimerRef.current = window.setTimeout(() => setBouncingTier((cur) => (cur === tier ? null : cur)), 560);
    });
  }

  function toggleLantern() {
    const next: "on" | "off" =
      lanternMode === "auto"
        ? document.documentElement.classList.contains("dark")
          ? "off"
          : "on"
        : lanternMode === "on"
          ? "off"
          : "on";
    setLanternMode(next);
    sandbox.reactLanternToggle(next === "on");
  }

  function toggleChest() {
    const nextOpen = !chestOpen;
    setChestOpen(nextOpen);
    if (nextOpen && perfMode === "rich") setChestBurstSeq((s) => s + 1);
    sandbox.reactChestToggle(nextOpen);
  }

  function popMagicBean(id: BeanstalkSpriteId, color: string, message: string) {
    setBeanBurst({ id, seq: Date.now(), color, message });
    showWhisper(message);
    sandbox.reactMagicBean();
    if (burstTimerRef.current) window.clearTimeout(burstTimerRef.current);
    burstTimerRef.current = window.setTimeout(() => setBeanBurst(null), 900);
  }

  const handleCloudGateClick = useCallback(() => {
    const msg = sandbox.reactCloudGateClick();
    showWhisper(msg);
  }, [sandbox, showWhisper]);

  useEffect(() => {
    if (!selectedClimber && selectedTier === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (selectedClimber) setSelectedClimber(null);
        else setSelectedTier(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedClimber, selectedTier]);

  useEffect(() => {
    if (viewerTier === null) return;
    if (didInitialScroll.current && scrollTrigger === 0) return;
    didInitialScroll.current = true;
    const id = window.requestAnimationFrame(() => {
      const isDesktop = window.matchMedia("(min-width: 768px)").matches;
      const el = isDesktop ? desktopCurrentRef.current : mobileCurrentRef.current;
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    return () => window.cancelAnimationFrame(id);
  }, [viewerTier, scrollTrigger]);

  const ordered = [...branches].sort((a, b) => b.tier - a.tier);
  const activeTierBranch = selectedTier !== null ? branches.find((b) => b.tier === selectedTier) ?? null : null;

  return (
    <div>
      {/* ── DESKTOP: Full-bleed edge-to-edge world shell + isolated centered sandbox (md+) ── */}
      <div
        data-perf={perfMode}
        data-paused={!stageActive}
        className="bean-world-shell relative hidden w-full md:block"
      >
        {/* Top zenith cap sitting directly beneath the translucent 44px sticky HUD bar */}
        <div aria-hidden="true" className="relative h-11 w-full">
          <div className="bean-world-cap bean-world-cap-day" />
          <div className="bean-world-cap bean-world-cap-night" />
        </div>

        {/* 1:1 horizon-aligned full-bleed sky wings + centered 980px beanstalk stage */}
        <div className="relative w-full">
          <div aria-hidden="true" className="bean-world-bg bean-world-day" />
          <div aria-hidden="true" className="bean-world-bg bean-world-night" />

          {/* Extended outer-wing clouds for wide screens so the Cloud Sea flows wall-to-wall */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 hidden xl:block">
            <BeanstalkSprite id="cloud-bank-wide" x={6} y={54.2} widthPct={26} opacity={0.9} zIndex={2} motion="drift-slow" />
            <BeanstalkSprite id="cloud-bank-wide" x={94} y={54.4} widthPct={26} flipX opacity={0.9} zIndex={2} motion="drift-slow" motionDelay="-4s" />
            <BeanstalkSprite id="cloud-wisp-a" x={5} y={26} widthPct={18} opacity={0.5} zIndex={1} motion="drift" />
            <BeanstalkSprite id="cloud-wisp-a" x={95} y={20} widthPct={18} flipX opacity={0.5} zIndex={1} motion="drift-slow" motionDelay="-3s" />
            <BeanstalkSprite id="cloud-puff-small" x={5} y={68} widthPct={12} opacity={0.45} zIndex={1} motion="drift-slow" motionDelay="-7s" />
            <BeanstalkSprite id="cloud-puff-small" x={95} y={64} widthPct={12} flipX opacity={0.45} zIndex={1} motion="drift" motionDelay="-2s" />
          </div>

          <div
            ref={stageRef}
            data-sandbox="isolated"
            data-perf={perfMode}
            data-paused={!stageActive}
            aria-label="Cây đậu thần 8 bậc năng lực"
            className="bean-art-stage bean-art-stage-desktop relative mx-auto w-full max-w-[980px]"
            style={{ aspectRatio: SKY_BACKDROPS.aspectRatio }}
          >
            <BeanstalkSceneBackdrop
              cloudUnlocked={cloudUnlocked}
              gateRattling={sandbox.gateRattling}
              onCloudGateClick={handleCloudGateClick}
            />

        {/* Subtle drifting golden pollen (day) / fireflies (night) */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[12] overflow-hidden">
          {ATMOSPHERE_MOTES.map((m, i) => (
            <span
              key={i}
              className="bean-mote"
              style={{
                left: `${m.x}%`,
                top: `${m.y}%`,
                width: m.size,
                height: m.size,
                animationDelay: m.delay,
                animationDuration: m.dur,
              }}
            />
          ))}
        </div>

        {/* Hand-painted sky-scroll ribbon separating Tier 4 (self-practice ceiling) and Tier 5 (verified sky) */}
        <div
          className="pointer-events-none absolute left-1/2 z-[15] w-[60%] max-w-[540px] -translate-x-1/2 -translate-y-1/2"
          style={{ top: "55.6%" }}
        >
          <div className="relative w-full">
            <img
              src={SPRITE_CATALOG["ribbon-cloud-divider"].src}
              alt=""
              width={SPRITE_CATALOG["ribbon-cloud-divider"].width}
              height={SPRITE_CATALOG["ribbon-cloud-divider"].height}
              decoding="async"
              draggable={false}
              className="bean-tone-parchment block h-auto w-full select-none drop-shadow-[0_4px_10px_rgba(15,23,42,0.32)]"
            />
            <span
              className="bean-gold-title absolute inset-x-[17%] top-[14%] flex h-[56%] items-center justify-center gap-1.5 whitespace-nowrap text-center text-[11px] font-extrabold tracking-tight"
            >
              {cloudUnlocked ? (
                <CheckCircle2 className="size-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
              ) : (
                <Cloud className="size-3.5 shrink-0 text-sky-800" aria-hidden="true" />
              )}
              <span className="truncate">
                {cloudUnlocked
                  ? "Tầng mây xác thực · Đã mở cổng Bậc 5–8"
                  : "Tầng mây xác thực · Bậc 5–8 cần thi hoặc GV duyệt"}
              </span>
            </span>
          </div>
        </div>

        {/* 3 Clickable glowing magic beans nestled at the roots */}
        {MAGIC_BEANS.map((bean) => {
          const isBursting = beanBurst?.id === bean.id;
          return (
            <div
              key={bean.key}
              className="absolute z-[13]"
              style={{
                left: `${bean.x}%`,
                top: `${bean.y}%`,
                width: `${bean.widthPct}%`,
                transform: `translate(-50%, -50%) rotate(${bean.rotate}deg)`,
              }}
            >
              <button
                type="button"
                data-magic-bean={bean.id}
                onClick={() => popMagicBean(bean.id, bean.sparkleColor, bean.message)}
                aria-label={`${bean.label} — bấm để xem lời nhắn`}
                title={bean.label}
                className="bean-motion-pulse bean-sprite-glow block w-full cursor-pointer border-0 bg-transparent p-0 transition-transform hover:scale-110 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
                style={
                  {
                    animationDelay: bean.delay,
                    "--sprite-glow": bean.glowColor,
                  } as CSSProperties
                }
              >
                <img
                  src={SPRITE_CATALOG[bean.id].src}
                  alt=""
                  width={SPRITE_CATALOG[bean.id].width}
                  height={SPRITE_CATALOG[bean.id].height}
                  decoding="async"
                  draggable={false}
                  className="bean-tone-glow block h-auto w-full select-none"
                />
              </button>
              {isBursting && (
                <span key={beanBurst.seq} aria-hidden="true" className="pointer-events-none absolute inset-0">
                  {SPARKLE_VECTORS.map((v, idx) => (
                    <span
                      key={idx}
                      className="bean-sparkle-dot"
                      style={{ backgroundColor: beanBurst.color, "--sx": v.sx, "--sy": v.sy } as CSSProperties}
                    />
                  ))}
                </span>
              )}
            </div>
          );
        })}

        {/* Floating whisper banner when clicking a magic bean or the cloud gate */}
        {stageWhisper && (
          <div
            role="status"
            className="pointer-events-none absolute bottom-7 left-1/2 z-[25] max-w-[84%] -translate-x-1/2 truncate rounded-full border border-amber-300/60 bg-slate-950/90 px-3.5 py-1 text-[11px] font-medium text-amber-100 shadow-lg"
          >
            ✨ {stageWhisper}
          </div>
        )}

        {/* Stage-local vine-climbing / umbrella-gliding excursion actor (Rich mode, max 1, zero scroll drift) */}
        {sandbox.excursion && (
          <div
            data-sandbox-excursion={sandbox.excursion.userId}
            aria-hidden="true"
            className="bean-excursion-actor"
            style={{
              transform: `translate3d(${sandbox.excursion.xPct}%, ${sandbox.excursion.yPct}%, 0)`,
              transitionDuration: `${sandbox.excursion.moveMs}ms`,
            }}
          >
            <div className="absolute left-0 top-0 inline-flex -translate-x-1/2 -translate-y-full flex-col items-center">
              {sandbox.excursion.bubble && (
                <span key={`${sandbox.excursion.seq}-${sandbox.excursion.phase}`} className="bean-sandbox-bubble">
                  {sandbox.excursion.bubble}
                </span>
              )}
              <MochiMascot
                inline
                skin={sandbox.excursion.skin}
                size={44}
                expr={sandbox.excursion.expr}
                dir={sandbox.excursion.dir}
                animated={stageActive}
              />
            </div>
          </div>
        )}

        {/* Stage-local arcing golden cheer star (pure GPU translate3d in stage %, zero scroll drift) */}
        {sandbox.cheerStar && (
          <div
            key={sandbox.cheerStar.seq}
            data-sandbox-cheer-star
            aria-hidden="true"
            className="bean-cheer-star"
            style={
              {
                "--cf-x": `${sandbox.cheerStar.fromX}%`,
                "--cf-y": `${sandbox.cheerStar.fromY}%`,
                "--cm-x": `${(sandbox.cheerStar.fromX + sandbox.cheerStar.toX) / 2}%`,
                "--cm-y": `${Math.min(sandbox.cheerStar.fromY, sandbox.cheerStar.toY) - 10}%`,
                "--ct-x": `${sandbox.cheerStar.toX}%`,
                "--ct-y": `${sandbox.cheerStar.toY}%`,
              } as CSSProperties
            }
          >
            <span className="absolute left-0 top-0 -translate-x-1/2 -translate-y-1/2 text-xl leading-none drop-shadow-[0_0_8px_rgba(250,204,21,0.95)]">
              ⭐
            </span>
          </div>
        )}

        {/* 8 Modular Tier Slots — parent-child leaf wrappers so swaying/bouncing moves mascots & props together */}
        {ordered.map((branch) => {
          const slot = TIER_SLOTS[branch.tier];
          if (!slot) return null;
          const leafMeta = SPRITE_CATALOG[slot.leafId];
          const isLeft = slot.side === "left";
          const isCurrent = viewerTier === branch.tier;
          const isReached = viewerTier !== null ? viewerTier >= branch.tier : branch.climbers.length > 0;
          const isPendingHere = viewerPendingTier !== null && branch.tier > (viewerTier ?? 0) && branch.tier <= viewerPendingTier;
          const hasSearchHit = q.length > 0 && branch.climbers.some((c) => matchesFriend(c, q));
          const sorted = sortClimbers(branch.climbers);
          const visible = sorted.slice(0, slot.maxInline);
          const hiddenCount = Math.max(0, sorted.length - visible.length);
          const viewerOnBranch = isCurrent ? sorted.find((c) => c.isViewer) : undefined;
          const mainReq = branch.requirements[0];
          const isBouncing = bouncingTier === branch.tier;
          const ambientCls =
            slot.side === "center"
              ? "bean-motion-float"
              : isLeft
                ? "bean-leaf-sway-left"
                : "bean-leaf-sway-right";

          return (
            <div key={branch.tier} data-tier={branch.tier} data-current={isCurrent} data-highlighted={hasSearchHit}>
              {isCurrent && (
                <div
                  ref={desktopCurrentRef}
                  className="pointer-events-none absolute left-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2"
                  style={{ top: `${slot.pinY}%` }}
                />
              )}

              {/* Outer positional leaf wrapper */}
              <div
                ref={(el) => {
                  tierElsRef.current[branch.tier] = el;
                }}
                data-obs-tier={branch.tier}
                className="absolute overflow-visible hover:z-[20]"
                style={{
                  left: `${slot.left}%`,
                  top: `${slot.top}%`,
                  width: `${slot.width}%`,
                  aspectRatio: `${leafMeta.width} / ${leafMeta.height}`,
                  zIndex: hasSearchHit ? 19 : branch.exams.length > 0 ? 16 : isCurrent ? 14 : 11,
                }}
              >
                {/* Inner pivot-animated wrapper (sways or spring-bounces with all children & hanging plaque attached!) */}
                <div
                  data-leaf-pivot={branch.tier}
                  className={cn("relative size-full overflow-visible", isBouncing ? "bean-leaf-bouncing" : ambientCls)}
                  style={{
                    transformOrigin: slot.pivotOrigin,
                    animationDelay: isBouncing ? "0s" : slot.swayDelay,
                  }}
                >
                  {/* Hand-painted hanging wooden/gold plaque mounted directly beneath THIS leaf (ropes tuck behind leaf at z-[2]!) */}
                  <HangingTierPlaque
                    branch={branch}
                    plaque={slot.plaque}
                    mainReqTarget={mainReq?.target ?? null}
                    isCurrent={isCurrent}
                    isReached={isReached}
                    isPendingHere={isPendingHere}
                    hasSearchHit={hasSearchHit}
                    viewerOnBranch={viewerOnBranch}
                    hasViewer={viewerTier !== null}
                    onOpen={() => setSelectedTier(branch.tier)}
                  />

                  {/* Attached decorative child props (behind or beside mascots) */}
                  {slot.attachedProps.map((ap) => (
                    <BeanstalkSprite
                      key={ap.key}
                      id={ap.id}
                      x={ap.x}
                      y={ap.y}
                      widthPct={ap.widthPct}
                      rotate={ap.rotate}
                      flipX={ap.flipX}
                      anchor={ap.anchor}
                      zIndex={ap.zIndex ?? 2}
                      motion={ap.motion}
                      motionDelay={ap.motionDelay}
                      glowColor={ap.glowColor}
                    />
                  ))}

                  {/* Interactive treasure chest on T7 golden leaf */}
                  {branch.tier === 7 && (
                    <button
                      type="button"
                      data-treasure-chest
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleChest();
                      }}
                      aria-label={chestOpen ? "Đóng rương kho báu" : "Mở rương kho báu"}
                      title={chestOpen ? "Rương đã mở — bấm để đóng" : "Bấm để mở rương kho báu"}
                      className="absolute z-[6] -translate-x-1/2 -translate-y-full cursor-pointer border-0 bg-transparent p-0 transition-transform hover:scale-105 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
                      style={{ left: "86%", top: "38%", width: "18%" }}
                    >
                      <img
                        src={SPRITE_CATALOG[chestOpen ? "treasure-chest-open" : "treasure-chest-closed"].src}
                        alt=""
                        decoding="async"
                        draggable={false}
                        className={cn(
                          "block h-auto w-full select-none",
                          chestOpen ? "bean-tone-glow bean-sprite-glow" : "bean-tone-wood",
                        )}
                      />
                      {chestBurstSeq > 0 && chestOpen && (
                        <span key={chestBurstSeq} aria-hidden="true" className="pointer-events-none absolute inset-0">
                          {SPARKLE_VECTORS.map((v, idx) => (
                            <span
                              key={idx}
                              className="bean-sparkle-dot"
                              style={{ backgroundColor: "#facc15", "--sx": v.sx, "--sy": v.sy } as CSSProperties}
                            />
                          ))}
                        </span>
                      )}
                    </button>
                  )}

                  {/* Clickable swinging brass lantern hanging beside T3's wooden plaque */}
                  {branch.tier === 3 && (
                    <div
                      className="bean-motion-swing absolute z-[12]"
                      style={{ left: "19%", top: "55%", width: "13.5%", transformOrigin: "50% 4%" }}
                    >
                      <button
                        type="button"
                        data-lantern
                        data-lit={lanternMode}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleLantern();
                        }}
                        aria-label="Bật hoặc tắt đèn lồng đồng"
                        title="Bấm để bật / tắt đèn lồng"
                        className="bean-lantern-btn relative block w-full -translate-x-1/2 cursor-pointer border-0 bg-transparent p-0 transition-transform hover:scale-105 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
                      >
                        <span
                          aria-hidden="true"
                          className="bean-lantern-halo pointer-events-none absolute -inset-4 rounded-full"
                        />
                        <img
                          src={SPRITE_CATALOG["lantern-brass-off"].src}
                          alt=""
                          decoding="async"
                          draggable={false}
                          className="bean-lantern-off bean-tone-wood block h-auto w-full select-none"
                        />
                        <img
                          src={SPRITE_CATALOG["lantern-brass-lit"].src}
                          alt=""
                          decoding="async"
                          draggable={false}
                          className="bean-lantern-lit bean-tone-glow absolute inset-0 block h-auto w-full select-none"
                        />
                      </button>
                    </div>
                  )}

                  {/* Painted leaf / island artwork (z-[3] so hanging ropes at z-[2] emerge cleanly from behind!) */}
                  <img
                    src={leafMeta.src}
                    alt=""
                    width={leafMeta.width}
                    height={leafMeta.height}
                    decoding="async"
                    draggable={false}
                    className={cn(
                      "pointer-events-none relative z-[3] block h-auto w-full select-none",
                      `bean-tone-${leafMeta.nightTone}`,
                      isLeft && "-scale-x-100",
                    )}
                  />
                  {/* Click hit area over the leaf blade only (leaves hanging plaque below 100% clickable!) */}
                  <button
                    type="button"
                    data-leaf-surface={branch.tier}
                    onClick={() => triggerLeafBounce(branch.tier)}
                    aria-label={`Nhún nhẹ bậc lá ${branch.tier}`}
                    className={cn(
                      "absolute inset-x-0 top-0 z-[4] cursor-pointer border-0 bg-transparent p-0 focus-visible:outline-none",
                      branch.tier === 8 ? "h-[82%]" : "h-[64%]",
                    )}
                  />

                  {/* Mascots & sprout-avatars standing directly on this leaf terrace (move with leaf!) */}
                  <div
                    className={cn(
                      "pointer-events-none absolute z-[8] flex items-end justify-center [&>*]:pointer-events-auto",
                      sorted.length <= 3 ? "gap-3 lg:gap-4" : "gap-1 lg:gap-1.5",
                    )}
                    style={{
                      left: `${slot.ledgeLeftPct}%`,
                      width: `${slot.ledgeWidthPct}%`,
                      top: `${slot.footOffsetPct}%`,
                      transform: "translateY(-94%)",
                    }}
                  >
                    {visible.map((c) => (
                      <LeafClimber
                        key={c.userId}
                        climber={c}
                        accent={branch.accent}
                        viewerTier={viewerTier}
                        isSearchHit={matchesFriend(c, q)}
                        showLabel={sorted.length <= 3}
                        side={slot.side}
                        actor={sandbox.actors[c.userId]}
                        away={sandbox.excursion?.userId === c.userId}
                        perfMode={perfMode}
                        stageActive={stageActive}
                        onSelect={setSelectedClimber}
                      />
                    ))}
                    {hiddenCount > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedTier(branch.tier)}
                        aria-label={`Xem thêm ${hiddenCount} bạn ở Bậc ${branch.tier}`}
                        className="bean-sprout-ring mb-0.5 inline-flex h-8 shrink-0 items-center rounded-full bg-amber-100/95 px-2 text-xs font-extrabold tabular-nums text-amber-950 transition-transform hover:scale-105"
                      >
                        +{hiddenCount}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })}

          </div>
        </div>

        {/* Subtle bottom credit/disclaimer spanning the full viewport width */}
        <div
          data-bean-credit
          className="pointer-events-none absolute inset-x-0 bottom-0 z-[20] bg-gradient-to-t from-black/45 via-black/10 to-transparent pb-1.5 pt-4 text-center text-[10px] font-medium text-amber-50/95 drop-shadow"
        >
          {totalStudents} học viên · Bấm lá, đèn lồng, rương, hạt đậu, cổng mây hoặc biển bậc để tương tác · *% thế giới là ước lượng (USACO/Codeforces).
        </div>
      </div>

      {/* ── MOBILE: Full-bleed modular beanstalk poster map + compact tappable tier list (< md) ── */}
      <div className="space-y-2.5 md:hidden">
        <div
          aria-label="Bản đồ cây đậu thần 8 bậc"
          className="bean-art-stage relative w-full overflow-clip"
          style={{ aspectRatio: SKY_BACKDROPS.aspectRatio }}
        >
          <BeanstalkSceneBackdrop cloudUnlocked={cloudUnlocked} includeStaticLeaves />

          <div className="pointer-events-none absolute left-1/2 z-[15] w-[86%] -translate-x-1/2 -translate-y-1/2" style={{ top: "55.6%" }}>
            <div className="relative w-full">
              <img
                src={SPRITE_CATALOG["ribbon-cloud-divider"].src}
                alt=""
                decoding="async"
                draggable={false}
                className="bean-tone-parchment block h-auto w-full select-none drop-shadow"
              />
              <span className="bean-gold-title absolute inset-x-[17%] top-[14%] flex h-[56%] items-center justify-center whitespace-nowrap text-[9px] font-extrabold">
                Tầng mây xác thực (B5–B8)
              </span>
            </div>
          </div>

          {ordered.map((branch) => {
            const slot = TIER_SLOTS[branch.tier];
            if (!slot) return null;
            const isCurrent = viewerTier === branch.tier;
            const hasSearchHit = q.length > 0 && branch.climbers.some((c) => matchesFriend(c, q));
            const sorted = sortClimbers(branch.climbers);

            return (
              <button
                key={branch.tier}
                ref={isCurrent ? mobileCurrentRef : undefined}
                type="button"
                data-tier-mobile={branch.tier}
                onClick={() => setSelectedTier(branch.tier)}
                aria-label={`Bậc ${branch.tier} ${branch.title}, ${branch.climbers.length} bạn`}
                className={cn(
                  "absolute z-[16] flex -translate-x-1/2 -translate-y-[82%] items-center gap-1 rounded-full border-2 border-[#2a1708] bg-[#fdf5e0]/95 px-1.5 py-0.5 shadow-md transition-transform active:scale-95 dark:border-[#180d04] dark:bg-[#3a2818]/95",
                  isCurrent && "bean-viewer-glow scale-110 ring-2 ring-amber-300",
                  hasSearchHit && "scale-110 ring-2 ring-primary",
                )}
                style={{
                  left: `${slot.pinX}%`,
                  top: `${slot.pinY}%`,
                  "--tier-accent": branch.accent,
                } as CSSProperties}
              >
                <span
                  className="grid size-5 shrink-0 place-items-center rounded-full text-[10px] font-extrabold text-white"
                  style={{ backgroundColor: branch.accent }}
                >
                  {branch.tier}
                </span>
                {sorted.length > 0 && (
                  <span className="flex -space-x-1.5">
                    {sorted.slice(0, 2).map((c) => (
                      <StudentAvatar
                        key={c.userId}
                        fullName={c.displayName}
                        avatarUrl={c.avatarUrl}
                        size="sm"
                        showName={false}
                        clickable={false}
                        className="scale-[0.78]"
                      />
                    ))}
                  </span>
                )}
                <span className="pr-0.5 text-[10px] font-bold tabular-nums text-amber-950 dark:text-amber-100">
                  {isCurrent ? "Bạn" : branch.climbers.length}
                </span>
              </button>
            );
          })}
        </div>

        {/* Compact tappable 8-tier stage list below the poster map */}
        <ol className="mx-3 mb-12 divide-y divide-border overflow-hidden rounded-xl border border-border bg-card" aria-label="Cây đậu thần 8 bậc năng lực">
          {ordered.map((branch) => {
            const isCurrent = viewerTier === branch.tier;
            const hasSearchHit = q.length > 0 && branch.climbers.some((c) => matchesFriend(c, q));
            const mainReq = branch.requirements[0];
            return (
              <li key={branch.tier}>
                <button
                  type="button"
                  onClick={() => setSelectedTier(branch.tier)}
                  className={cn(
                    "flex w-full items-center gap-2.5 px-3 py-2.5 text-left transition-colors hover:bg-muted/60",
                    isCurrent && "bg-primary/5",
                    hasSearchHit && "bg-primary/10",
                  )}
                >
                  <span
                    className="grid size-7 shrink-0 place-items-center rounded-lg text-xs font-extrabold text-white"
                    style={{ backgroundColor: branch.accent }}
                  >
                    {branch.tier}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-semibold text-foreground">{branch.title}</span>
                      {isCurrent && (
                        <span className="rounded-full px-1.5 py-px text-[9px] font-bold text-white" style={{ backgroundColor: branch.accent }}>
                          Bạn ở đây
                        </span>
                      )}
                      {branch.requiresVerification && <Lock className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />}
                    </span>
                    <span className="block truncate text-[11px] tabular-nums text-muted-foreground">
                      {mainReq ? `${mainReq.target} AC` : "Mặc định"}
                      {branch.rewardTokens > 0 ? ` · +${branch.rewardTokens} token` : ""}
                      {branch.worldPercentile !== null ? ` · Hơn ${formatWorldPct(branch.worldPercentile)}*` : ""}
                    </span>
                  </span>
                  <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold tabular-nums text-muted-foreground">
                    {branch.climbers.length}
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground/60" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      {/* ── Tier Details & Roster Modal (when clicking any signpost, mobile pin, or +N) ── */}
      {activeTierBranch && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center p-3">
          <div className="absolute inset-0 bg-black/55 backdrop-blur-sm" onClick={() => setSelectedTier(null)} aria-hidden="true" />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Danh sách học viên Bậc ${activeTierBranch.tier}`}
            className="relative flex max-h-[85vh] w-full max-w-md flex-col rounded-2xl border border-border bg-card text-foreground shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-border px-4 py-3.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className="grid size-9 shrink-0 place-items-center rounded-xl text-white shadow-sm"
                  style={{ backgroundColor: activeTierBranch.accent }}
                >
                  <TierIcon name={activeTierBranch.icon} className="size-4" />
                </span>
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Bậc {activeTierBranch.tier} · {activeTierBranch.biome}
                  </div>
                  <h3 className="truncate text-base font-bold text-foreground">{activeTierBranch.title}</h3>
                  <p className="truncate text-xs text-muted-foreground">{activeTierBranch.benchmark}</p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Đóng"
                onClick={() => setSelectedTier(null)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
              {/* Requirements checklist */}
              <div className="rounded-xl border border-border bg-muted/30 p-3">
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="font-semibold text-foreground">Điều kiện đạt bậc</span>
                  {activeTierBranch.rewardTokens > 0 && (
                    <span className="rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                      +{activeTierBranch.rewardTokens} token
                    </span>
                  )}
                </div>
                {activeTierBranch.requirements.length === 0 ? (
                  <p className="text-xs text-muted-foreground">Mở khóa mặc định cho mọi học viên mới.</p>
                ) : (
                  <ul className="space-y-1.5 text-xs">
                    {activeTierBranch.requirements.map((req) => {
                      const cur = metricValue(viewerMetrics, req.key);
                      const met = viewerTier !== null ? cur >= req.target : false;
                      return (
                        <li key={req.key} className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 text-foreground/90">
                            {met ? (
                              <CheckCircle2 className="size-3.5 shrink-0 text-emerald-500" aria-hidden="true" />
                            ) : (
                              <Circle className="size-3.5 shrink-0 text-muted-foreground/50" aria-hidden="true" />
                            )}
                            {req.label}
                          </span>
                          <span className="tabular-nums text-muted-foreground">
                            {viewerTier !== null ? `${cur}/${req.target}` : `≥ ${req.target}`}
                          </span>
                        </li>
                      );
                    })}
                    {activeTierBranch.requiresVerification && (
                      <li className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-foreground/90">
                          {viewerVerifiedTier >= activeTierBranch.tier ? (
                            <CheckCircle2 className="size-3.5 shrink-0 text-emerald-500" aria-hidden="true" />
                          ) : (
                            <Lock className="size-3.5 shrink-0 text-amber-500" aria-hidden="true" />
                          )}
                          Thi thăng hạng (≥ 60%) hoặc GV duyệt
                        </span>
                        <span className="text-muted-foreground">
                          {viewerTier !== null ? (viewerVerifiedTier >= activeTierBranch.tier ? "Đã xong" : "Chưa") : "Bắt buộc"}
                        </span>
                      </li>
                    )}
                  </ul>
                )}
              </div>

              {activeTierBranch.exams.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {activeTierBranch.exams.map((ex) => (
                    <Link
                      key={ex.id}
                      to={`/exams/${ex.id}`}
                      onClick={() => setSelectedTier(null)}
                      className={cn(buttonVariants({ size: "sm" }), "h-8 text-xs")}
                    >
                      <ClipboardList className="size-3.5" />
                      Thi: {ex.title}
                      <ArrowUpRight className="size-3.5" />
                    </Link>
                  ))}
                </div>
              )}

              {/* Full roster on this tier */}
              <div>
                <h4 className="mb-1.5 text-xs font-semibold text-muted-foreground">
                  {activeTierBranch.title} ({activeTierBranch.climbers.length} bạn)
                </h4>
                {activeTierBranch.climbers.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-border py-5 text-center text-xs italic text-muted-foreground">
                    {activeTierBranch.tier >= 7 ? "Chưa có ai chạm đỉnh này — hãy là người đầu tiên!" : "Chưa có học viên ở bậc này."}
                  </p>
                ) : (
                  <div className="divide-y divide-border/70 rounded-xl border border-border">
                    {sortClimbers(activeTierBranch.climbers).map((c) => (
                      <button
                        key={c.userId}
                        type="button"
                        onClick={() => {
                          setSelectedTier(null);
                          setSelectedClimber(c);
                        }}
                        className="flex w-full items-center gap-2.5 px-3 py-2 text-left hover:bg-muted/60"
                      >
                        <span className="w-6 shrink-0 text-center text-xs font-bold tabular-nums text-muted-foreground">
                          #{c.classRank}
                        </span>
                        <StudentAvatar
                          fullName={c.displayName}
                          avatarUrl={c.avatarUrl}
                          mascotId={c.selectedMascot}
                          frameId={c.selectedFrame}
                          frameRim={c.selectedFrameRim}
                          frameMood={c.selectedFrameMood}
                          size="sm"
                          showName={false}
                          clickable={false}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-semibold text-foreground">
                            {c.displayName}
                            {c.isViewer && <span className="ml-1 text-primary">(Bạn)</span>}
                          </div>
                          {isStaff && c.realName && c.realName !== c.displayName && (
                            <div className="truncate text-[10px] text-muted-foreground">{c.realName}</div>
                          )}
                        </div>
                        <span className="shrink-0 text-xs font-semibold tabular-nums text-muted-foreground">
                          {c.metrics.totalAc} AC
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Climber Inspector Modal ── */}
      {selectedClimber && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-3">
          <div className="absolute inset-0 bg-black/55 backdrop-blur-sm" onClick={() => setSelectedClimber(null)} aria-hidden="true" />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Thông tin ${selectedClimber.displayName}`}
            className="relative w-full max-w-md rounded-2xl border border-border bg-card p-4 text-foreground shadow-2xl sm:p-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                {normalizeMascotId(selectedClimber.selectedMascot) ? (
                  <MochiMascot inline skin={selectedClimber.selectedMascot} size={56} expr="wave" animated ground />
                ) : (
                  <StudentAvatar fullName={selectedClimber.displayName} avatarUrl={selectedClimber.avatarUrl} size="lg" showName={false} clickable={false} />
                )}
                <div className="min-w-0">
                  <h3 className="truncate text-base font-bold text-foreground">
                    {selectedClimber.displayName}
                    {selectedClimber.isViewer && <span className="ml-1.5 text-xs font-semibold text-primary">(Bạn)</span>}
                  </h3>
                  {isStaff && selectedClimber.realName && selectedClimber.realName !== selectedClimber.displayName && (
                    <p className="truncate text-xs text-muted-foreground">{selectedClimber.realName}</p>
                  )}
                  <p className="mt-0.5 text-xs font-medium text-muted-foreground">
                    Bậc {selectedClimber.currentTier} · {selectedClimber.rankTitle} · Hạng #{selectedClimber.classRank}/{totalStudents}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Đóng"
                onClick={() => setSelectedClimber(null)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-3 flex flex-wrap gap-1.5 text-[11px]">
              <span className="rounded-full bg-primary/10 px-2 py-0.5 font-semibold tabular-nums text-primary">
                Hơn {selectedClimber.classPercentile}% CodeClass
              </span>
              {selectedClimber.worldPercentile !== null && (
                <span className="rounded-full bg-muted px-2 py-0.5 font-medium tabular-nums text-foreground/85">
                  Hơn {formatWorldPct(selectedClimber.worldPercentile)} thế giới*
                </span>
              )}
              <span className="rounded-full border border-border px-2 py-0.5 text-muted-foreground">
                Chăm chỉ: Lv {selectedClimber.xpLevel} ({selectedClimber.xp.toLocaleString("vi-VN")} XP)
              </span>
              {selectedClimber.isCurrentVerified && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 font-semibold text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="size-3" aria-hidden="true" /> Đã xác thực
                </span>
              )}
              {selectedClimber.pendingPromotionTier !== null && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 font-semibold text-amber-700 dark:text-amber-300">
                  Đủ điều kiện thi Bậc {selectedClimber.pendingPromotionTier}
                </span>
              )}
            </div>

            {selectedClimber.verifiedNote && (
              <p className="mt-2 rounded-lg bg-emerald-500/10 px-2.5 py-1.5 text-xs text-emerald-800 dark:text-emerald-200">
                Xác thực: {selectedClimber.verifiedNote}
              </p>
            )}

            <div className="mt-3 grid grid-cols-4 gap-1.5 text-center">
              {[
                { label: "Tổng AC", value: selectedClimber.metrics.totalAc },
                { label: "Tầng 1", value: selectedClimber.metrics.tier1Ac },
                { label: "Tầng 2", value: selectedClimber.metrics.tier2Ac },
                { label: "Tầng 3–4", value: selectedClimber.metrics.tier3Ac + selectedClimber.metrics.tier4Ac },
              ].map((stat) => (
                <div key={stat.label} className="rounded-lg border border-border bg-muted/35 py-1.5">
                  <div className="text-sm font-bold tabular-nums text-foreground">{stat.value}</div>
                  <div className="text-[10px] text-muted-foreground">{stat.label}</div>
                </div>
              ))}
            </div>

            {selectedClimber.pinnedBadges.length > 0 && (
              <div className="mt-3">
                <div className="mb-1 text-[11px] font-medium text-muted-foreground">Huy hiệu ghim</div>
                <div className="flex flex-wrap gap-1.5">
                  {selectedClimber.pinnedBadges.map((b) => (
                    <span key={b.id} className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/40 px-2 py-0.5 text-xs">
                      <span aria-hidden="true">{b.icon}</span>
                      <span>{b.label}</span>
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-4 flex flex-wrap justify-end gap-2">
              {isDesktop && !selectedClimber.isViewer && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const target = selectedClimber;
                    setSelectedClimber(null);
                    sandbox.sendCheerStar(target.userId, target.displayName, target.currentTier, viewerTier);
                    showWhisper(`Đã gửi sao cổ vũ tới ${target.displayName}!`);
                  }}
                  className="mr-auto gap-1.5 border-amber-500/40 text-amber-700 hover:bg-amber-500/10 dark:text-amber-300"
                >
                  <Star className="size-3.5 fill-amber-400 text-amber-500" aria-hidden="true" />
                  Thả sao cổ vũ
                </Button>
              )}
              {isStaff && onOpenVerifyStudent && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const target = selectedClimber;
                    setSelectedClimber(null);
                    onOpenVerifyStudent(target);
                  }}
                >
                  Duyệt / chỉnh bậc
                </Button>
              )}
              {(isStaff || selectedClimber.isViewer) && (
                <Link to={`/students/${selectedClimber.userId}`} onClick={() => setSelectedClimber(null)} className={buttonVariants({ size: "sm" })}>
                  Xem hồ sơ <ArrowUpRight className="size-3.5" />
                </Link>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
