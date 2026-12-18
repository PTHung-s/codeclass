import type { GachaRewardItem, Rarity } from "./gachaEngine";

export const MOCHI_BANNER = "mochi";
export const DEFAULT_MASCOT_ID = "";
export const DEFAULT_FRAME_ID = "";
export const DEFAULT_FRAME_RIM = "slate";
export const DEFAULT_FRAME_MOOD = "theme";

export const FRAME_RIMS = ["slate", "white", "blue", "double"] as const;
export type FrameRim = (typeof FRAME_RIMS)[number];

export const FRAME_MOODS = ["theme", "warm", "deep", "monogram", "avatar"] as const;
export type FrameMood = (typeof FRAME_MOODS)[number];

export interface MascotSkinMeta {
  id: string;
  name: string;
  rarity: Rarity;
  free: boolean;
  icon: string;
  description: string;
}

export interface AvatarFrameMeta {
  id: string;
  short: string;
  name: string;
  cat: string;
  pairedSkin: string;
  rarity: Rarity;
  free: boolean;
  customRim: boolean;
  icon: string;
  description: string;
}

// 12 minimalist 2D mascot skins (mirrors client/src/lib/mascot/catalog.ts) — all Legendary/Mythic, unlocked via Gacha/Gem Shop
export const MASCOT_SKINS: readonly MascotSkinMeta[] = [
  { id: "classic", name: "Mochi Gốc", rarity: "legendary", free: false, icon: "🤍", description: "Bé Mochi trắng tối giản nguyên bản của CodeClass." },
  { id: "citrus", name: "Quả Cam", rarity: "legendary", free: false, icon: "🍊", description: "Bé Mochi cam tươi với cuống lá xanh mát." },
  { id: "matcha", name: "Trà Xanh", rarity: "legendary", free: false, icon: "🍵", description: "Bé Mochi matcha xanh dịu đội mầm lá non." },
  { id: "coder", name: "Dev Mochi", rarity: "legendary", free: false, icon: "🎧", description: "Đeo tai nghe xanh dương và kính tròn sẵn sàng debug." },
  { id: "neko", name: "Mèo Con", rarity: "legendary", free: false, icon: "🐱", description: "Bé Mochi kem vàng có tai mèo, đuôi cong và miệng chữ w." },
  { id: "sakura", name: "Anh Đào", rarity: "legendary", free: false, icon: "🌸", description: "Hồng phấn dịu dàng cài bông hoa anh đào 5 cánh." },
  { id: "ghost", name: "Bóng Ma Nhí", rarity: "legendary", free: false, icon: "👻", description: "Bé ma trong trẻo dễ thương lơ lửng không đuôi thoi." },
  { id: "cyber", name: "Cyber Bot", rarity: "legendary", free: false, icon: "🤖", description: "Kính visor neon cyan và ăng-ten phát sáng công nghệ." },
  { id: "astro", name: "Phi Hành Gia", rarity: "mythic", free: false, icon: "🧑‍🚀", description: "Đội mũ bảo hộ kính trong và cổ áo cam phi hành." },
  { id: "wizard", name: "Pháp Sư", rarity: "mythic", free: false, icon: "🧙", description: "Tím oải hương đội mũ chóp phù thủy đính sao vàng." },
  { id: "midnight", name: "Mèo Đêm", rarity: "mythic", free: false, icon: "🌙", description: "Xanh chàm bầu trời đêm với đôi mắt vàng và trăng khuyết." },
  { id: "knight", name: "Hiệp Sĩ", rarity: "mythic", free: false, icon: "👑", description: "Ánh vàng hoàng gia, áo choàng đỏ và vương miện ruby." },
];

// 12 intricately decorated stationary 2D Avatar Home frames — all unlocked via Gacha/Gem Shop
export const AVATAR_FRAMES: readonly AvatarFrameMeta[] = [
  { id: "classic", short: "Tối giản", name: "Tối giản CodeClass", cat: "Cơ bản", pairedSkin: "classic", rarity: "common", free: false, customRim: false, icon: "⬜", description: "Viền phẳng thanh lịch (4 màu chọn riêng), hốc tối ấm áp với đèn đọc sách dịu nhẹ." },
  { id: "study", short: "Phòng Code", name: "Phòng Code Đêm", cat: "Học tập", pairedSkin: "coder", rarity: "common", free: false, customRim: true, icon: "💻", description: "Viền nhôm xước gắn đèn LED trạng thái; bên trong là góc học tối có màn hình code phát sáng." },
  { id: "library", short: "Tủ Sách", name: "Tủ Sách Học Thuật", cat: "Học tập", pairedSkin: "classic", rarity: "common", free: false, customRim: true, icon: "📚", description: "Khung gỗ gụ kết hợp viền đồng cổ, ruy-băng đánh dấu và kệ sách kín tường." },
  { id: "matcha", short: "Vườn Trà", name: "Vườn Trà & Lá Non", cat: "Thiên nhiên", pairedSkin: "matcha", rarity: "rare", free: false, customRim: true, icon: "🎋", description: "Khung cửa tròn trúc đan kiểu Nhật buộc dây gai cùng lá trà non và ô cửa shoji mờ." },
  { id: "sakura", short: "Anh Đào", name: "Cửa Sổ Anh Đào", cat: "Thiên nhiên", pairedSkin: "sakura", rarity: "rare", free: false, customRim: true, icon: "🌺", description: "Khung gỗ sơn mài điểm cành anh đào nở rộ 5 cánh nhiều lớp và bầu trời hoàng hôn tím." },
  { id: "neko", short: "Ổ Mèo", name: "Ổ Mèo Ấm Áp", cat: "Đáng yêu", pairedSkin: "neko", rarity: "rare", free: false, customRim: true, icon: "🐾", description: "Viền gỗ óc chó có đôi tai mèo vểnh, chuông vàng nhỏ và hốc gỗ ấm với đệm len sọc." },
  { id: "ocean", short: "Biển Sâu", name: "Hốc San Hô Biển Sâu", cat: "Thiên nhiên", pairedSkin: "ghost", rarity: "epic", free: false, customRim: true, icon: "🐚", description: "Vòng ngọc trai xanh biển đính vỏ sò, san hô hồng-bạc hà và đáy biển đêm lung linh." },
  { id: "winter", short: "Tuyết Đêm", name: "Quả Cầu Tuyết Đêm", cat: "Đáng yêu", pairedSkin: "midnight", rarity: "epic", free: false, customRim: true, icon: "❄️", description: "Viền bạc băng giá phủ bông tuyết, nhánh thông xanh và đêm cực quang ấm áp." },
  { id: "cyber", short: "Terminal", name: "Cổng Terminal Neon", cat: "Học tập", pairedSkin: "cyber", rarity: "epic", free: false, customRim: true, icon: "⚡", description: "Vòng HUD kim loại có ngàm định vị 4 góc và phòng máy tối với lưới phối cảnh cyan." },
  { id: "astro", short: "Vũ Trụ", name: "Ô Cửa Tàu Vũ Trụ", cat: "Kỳ ảo", pairedSkin: "astro", rarity: "legendary", free: false, customRim: true, icon: "🪐", description: "Cửa sập tàu không gian titan có 8 đinh tán chìm mở ra sao Thổ có vành." },
  { id: "wizard", short: "Tháp Sao", name: "Tháp Sao Pháp Sư", cat: "Kỳ ảo", pairedSkin: "wizard", rarity: "legendary", free: false, customRim: true, icon: "✨", description: "Vòng tinh bàn đồng vàng khắc vạch chia, trăng khuyết và vòm đài thiên văn lung linh." },
  { id: "knight", short: "Vòm Thành", name: "Vòm Thành Cổ Điển", cat: "Kỳ ảo", pairedSkin: "knight", rarity: "mythic", free: false, customRim: true, icon: "🏰", description: "Khung vương giả chạm vàng với vương miện đỉnh, ngọc ruby-sapphire và rèm nhung đỏ." },
];

export const MASCOT_BY_ID = new Map(MASCOT_SKINS.map((s) => [s.id, s]));
export const FRAME_BY_ID = new Map(AVATAR_FRAMES.map((f) => [f.id, f]));

export const USER_MASCOT_SELECT = {
  selectedMascot: true,
  selectedFrame: true,
  selectedFrameRim: true,
  selectedFrameMood: true,
} as const;

export function parseUnlockedIds(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of parsed) {
      if (typeof item === "string" && item.trim() && !seen.has(item)) {
        seen.add(item);
        out.push(item);
      }
    }
    return out;
  } catch {
    return [];
  }
}

export function resolveEquippedId(
  selected: string | null | undefined,
  unlockedRaw: string | readonly string[] | null | undefined,
  validMap: ReadonlyMap<string, { free: boolean }>,
): string {
  if (!selected) return "";
  const meta = validMap.get(selected);
  if (!meta) return "";
  if (meta.free) return selected;
  const unlocked = Array.isArray(unlockedRaw) ? unlockedRaw : parseUnlockedIds(unlockedRaw as string | null | undefined);
  return unlocked.includes(selected) ? selected : "";
}

export function isValidFrameRim(v: unknown): v is FrameRim {
  return typeof v === "string" && (FRAME_RIMS as readonly string[]).includes(v);
}

export function isValidFrameMood(v: unknown): v is FrameMood {
  return typeof v === "string" && (FRAME_MOODS as readonly string[]).includes(v);
}

export function getMochiGachaPool(): GachaRewardItem[] {
  const skins: GachaRewardItem[] = MASCOT_SKINS.filter((s) => !s.free).map((s) => ({
    id: `mascot-${s.id}`,
    name: `Bé Mochi: ${s.name}`,
    description: s.description,
    rarity: s.rarity,
    rewardType: "mascot_skin",
    amount: 1,
    icon: s.icon,
    mascotId: s.id,
  }));
  const frames: GachaRewardItem[] = AVATAR_FRAMES.filter((f) => !f.free).map((f) => ({
    id: `frame-${f.id}`,
    name: `Khung: ${f.name}`,
    description: f.description,
    rarity: f.rarity,
    rewardType: "avatar_frame",
    amount: 1,
    icon: f.icon,
    frameId: f.id,
  }));
  return [...skins, ...frames];
}

export interface DuplicateResolution {
  perCardGems: number[];
  gemsEarned: number;
  nextMascots: string[];
  nextFrames: string[];
  mascotsChanged: boolean;
  framesChanged: boolean;
}

/**
 * Resolves unlocks and duplicate-to-gem conversions for a rolled pack of
 * mascot_skin and avatar_frame cards. Duplicates within the same pack are
 * tracked per-index so the first copy unlocks and subsequent copies convert to gems.
 */
export function resolveMochiCardDuplicates(
  cards: readonly GachaRewardItem[],
  initialMascots: readonly string[],
  initialFrames: readonly string[],
  gemRates: Readonly<Record<Rarity, number>>,
): DuplicateResolution {
  const ownedMascots = new Set<string>(initialMascots);
  const ownedFrames = new Set<string>(initialFrames);
  const startMascotCount = ownedMascots.size;
  const startFrameCount = ownedFrames.size;

  const perCardGems: number[] = [];
  let gemsEarned = 0;

  for (const card of cards) {
    if (card.rewardType === "mascot_skin" && card.mascotId) {
      if (ownedMascots.has(card.mascotId) || MASCOT_BY_ID.get(card.mascotId)?.free) {
        const g = gemRates[card.rarity] || 1;
        gemsEarned += g;
        perCardGems.push(g);
      } else {
        ownedMascots.add(card.mascotId);
        perCardGems.push(0);
      }
    } else if (card.rewardType === "avatar_frame" && card.frameId) {
      if (ownedFrames.has(card.frameId) || FRAME_BY_ID.get(card.frameId)?.free) {
        const g = gemRates[card.rarity] || 1;
        gemsEarned += g;
        perCardGems.push(g);
      } else {
        ownedFrames.add(card.frameId);
        perCardGems.push(0);
      }
    } else {
      perCardGems.push(0);
    }
  }

  return {
    perCardGems,
    gemsEarned,
    nextMascots: [...ownedMascots],
    nextFrames: [...ownedFrames],
    mascotsChanged: ownedMascots.size > startMascotCount,
    framesChanged: ownedFrames.size > startFrameCount,
  };
}
