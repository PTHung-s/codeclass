export type MascotRarity = "common" | "rare" | "epic" | "legendary" | "mythic";

export const DEFAULT_MASCOT_ID = "";
export const DEFAULT_FRAME_ID = "";
export const DEFAULT_FRAME_RIM = "slate";
export const DEFAULT_FRAME_MOOD = "theme";

export type FrameRim = "slate" | "white" | "blue" | "double";
export type FrameMood = "theme" | "warm" | "deep" | "monogram" | "avatar";
export type MascotMode = "active" | "calm" | "off";

export type MochiExpr =
  | "idle"
  | "sit"
  | "happy"
  | "wave"
  | "excited"
  | "love"
  | "surprised"
  | "dangling"
  | "dizzy"
  | "sleep"
  | "tired"
  | "thinking"
  | "peek"
  | "climb"
  | "hang"
  | "push"
  | "coding"
  | "fly"
  | "gift"
  | "eat"
  | "dance"
  | "talk"
  | "sprint"
  | "highfive";

export interface MascotSkinInfo {
  id: string;
  name: string;
  paw: string;
  ring: string;
  rarity: MascotRarity;
  free: boolean;
  icon: string;
  description: string;
}

export interface AvatarFrameInfo {
  id: string;
  short: string;
  name: string;
  cat: string;
  pairedSkin: string;
  rarity: MascotRarity;
  free: boolean;
  customRim: boolean;
  accent: string;
  accentSoft: string;
  icon: string;
  description: string;
}

export const MASCOT_SKINS: readonly MascotSkinInfo[] = [
  { id: "classic", name: "Mochi Gốc", paw: "#ffffff", ring: "#334155", rarity: "legendary", free: false, icon: "🤍", description: "Bé Mochi trắng tối giản nguyên bản của CodeClass." },
  { id: "coder", name: "Dev Mochi", paw: "#f8fafc", ring: "#1e3a8a", rarity: "legendary", free: false, icon: "🎧", description: "Đeo tai nghe xanh dương và kính tròn sẵn sàng debug." },
  { id: "matcha", name: "Trà Xanh", paw: "#bbf7d0", ring: "#166534", rarity: "legendary", free: false, icon: "🍵", description: "Bé Mochi matcha xanh dịu đội mầm lá non." },
  { id: "neko", name: "Mèo Con", paw: "#fef3c7", ring: "#92400e", rarity: "legendary", free: false, icon: "🐱", description: "Bé Mochi kem vàng có tai mèo, đuôi cong và miệng chữ w." },
  { id: "sakura", name: "Anh Đào", paw: "#ffe4e6", ring: "#9f1239", rarity: "legendary", free: false, icon: "🌸", description: "Hồng phấn dịu dàng cài bông hoa anh đào 5 cánh." },
  { id: "cyber", name: "Cyber Bot", paw: "#e2e8f0", ring: "#1e293b", rarity: "legendary", free: false, icon: "🤖", description: "Kính visor neon cyan và ăng-ten phát sáng công nghệ." },
  { id: "ghost", name: "Bóng Ma Nhí", paw: "#f0f9ff", ring: "#0369a1", rarity: "legendary", free: false, icon: "👻", description: "Bé ma trong trẻo dễ thương lơ lửng không đuôi thoi." },
  { id: "citrus", name: "Quả Cam", paw: "#fdba74", ring: "#9a3412", rarity: "legendary", free: false, icon: "🍊", description: "Bé Mochi cam tươi với cuống lá xanh mát." },
  { id: "astro", name: "Phi Hành Gia", paw: "#ffffff", ring: "#334155", rarity: "mythic", free: false, icon: "🧑‍🚀", description: "Đội mũ bảo hộ kính trong và cổ áo cam phi hành." },
  { id: "wizard", name: "Pháp Sư", paw: "#ede9fe", ring: "#5b21b6", rarity: "mythic", free: false, icon: "🧙", description: "Tím oải hương đội mũ chóp phù thủy đính sao vàng." },
  { id: "midnight", name: "Mèo Đêm", paw: "#312e81", ring: "#c7d2fe", rarity: "mythic", free: false, icon: "🌙", description: "Xanh chàm bầu trời đêm với đôi mắt vàng và trăng khuyết." },
  { id: "knight", name: "Hiệp Sĩ", paw: "#fef9c3", ring: "#854d0e", rarity: "mythic", free: false, icon: "👑", description: "Ánh vàng hoàng gia, áo choàng đỏ và vương miện ruby." },
];

export const AVATAR_FRAMES: readonly AvatarFrameInfo[] = [
  { id: "classic", short: "Tối giản", name: "Tối giản CodeClass", cat: "Cơ bản", pairedSkin: "classic", rarity: "common", free: false, customRim: false, accent: "#334155", accentSoft: "rgba(255,255,255,0.22)", icon: "⬜", description: "Viền phẳng thanh lịch (4 màu chọn riêng), hốc tối ấm áp với đèn đọc sách dịu nhẹ." },
  { id: "study", short: "Phòng Code", name: "Phòng Code Đêm", cat: "Học tập", pairedSkin: "coder", rarity: "common", free: false, customRim: true, accent: "#3b82f6", accentSoft: "rgba(147,197,253,0.45)", icon: "💻", description: "Viền nhôm xước gắn đèn LED trạng thái; bên trong là góc học tối có màn hình code phát sáng." },
  { id: "sakura", short: "Anh Đào", name: "Cửa Sổ Anh Đào", cat: "Thiên nhiên", pairedSkin: "sakura", rarity: "rare", free: false, customRim: true, accent: "#f472b6", accentSoft: "rgba(251,207,232,0.55)", icon: "🌺", description: "Khung gỗ sơn mài điểm cành anh đào nở rộ 5 cánh nhiều lớp và bầu trời hoàng hôn tím." },
  { id: "neko", short: "Ổ Mèo", name: "Ổ Mèo Ấm Áp", cat: "Đáng yêu", pairedSkin: "neko", rarity: "rare", free: false, customRim: true, accent: "#d97706", accentSoft: "rgba(254,243,199,0.55)", icon: "🐾", description: "Viền gỗ óc chó có đôi tai mèo vểnh, chuông vàng nhỏ và hốc gỗ ấm với đệm len sọc." },
  { id: "cyber", short: "Terminal", name: "Cổng Terminal Neon", cat: "Học tập", pairedSkin: "cyber", rarity: "epic", free: false, customRim: true, accent: "#06b6d4", accentSoft: "rgba(103,232,249,0.55)", icon: "⚡", description: "Vòng HUD kim loại có ngàm định vị 4 góc và phòng máy tối với lưới phối cảnh cyan." },
  { id: "wizard", short: "Tháp Sao", name: "Tháp Sao Pháp Sư", cat: "Kỳ ảo", pairedSkin: "wizard", rarity: "legendary", free: false, customRim: true, accent: "#eab308", accentSoft: "rgba(221,214,254,0.55)", icon: "✨", description: "Vòng tinh bàn đồng vàng khắc vạch chia, trăng khuyết và vòm đài thiên văn lung linh." },
  { id: "matcha", short: "Vườn Trà", name: "Vườn Trà & Lá Non", cat: "Thiên nhiên", pairedSkin: "matcha", rarity: "rare", free: false, customRim: true, accent: "#22c55e", accentSoft: "rgba(187,247,208,0.55)", icon: "🎋", description: "Khung cửa tròn trúc đan kiểu Nhật buộc dây gai cùng lá trà non và ô cửa shoji mờ." },
  { id: "astro", short: "Vũ Trụ", name: "Ô Cửa Tàu Vũ Trụ", cat: "Kỳ ảo", pairedSkin: "astro", rarity: "legendary", free: false, customRim: true, accent: "#94a3b8", accentSoft: "rgba(251,146,60,0.45)", icon: "🪐", description: "Cửa sập tàu không gian titan có 8 đinh tán chìm mở ra sao Thổ có vành." },
  { id: "knight", short: "Vòm Thành", name: "Vòm Thành Cổ Điển", cat: "Kỳ ảo", pairedSkin: "knight", rarity: "mythic", free: false, customRim: true, accent: "#ca8a04", accentSoft: "rgba(254,240,138,0.55)", icon: "🏰", description: "Khung vương giả chạm vàng với vương miện đỉnh, ngọc ruby-sapphire và rèm nhung đỏ." },
  { id: "library", short: "Tủ Sách", name: "Tủ Sách Học Thuật", cat: "Học tập", pairedSkin: "classic", rarity: "common", free: false, customRim: true, accent: "#92400e", accentSoft: "rgba(253,230,138,0.48)", icon: "📚", description: "Khung gỗ gụ kết hợp viền đồng cổ, ruy-băng đánh dấu và kệ sách kín tường." },
  { id: "ocean", short: "Biển Sâu", name: "Hốc San Hô Biển Sâu", cat: "Thiên nhiên", pairedSkin: "ghost", rarity: "epic", free: false, customRim: true, accent: "#14b8a6", accentSoft: "rgba(153,246,228,0.55)", icon: "🐚", description: "Vòng ngọc trai xanh biển đính vỏ sò, san hô hồng-bạc hà và đáy biển đêm lung linh." },
  { id: "winter", short: "Tuyết Đêm", name: "Quả Cầu Tuyết Đêm", cat: "Đáng yêu", pairedSkin: "midnight", rarity: "epic", free: false, customRim: true, accent: "#60a5fa", accentSoft: "rgba(224,242,254,0.65)", icon: "❄️", description: "Viền bạc băng giá phủ bông tuyết, nhánh thông xanh và đêm cực quang ấm áp." },
];

export const MASCOT_SKIN_MAP = Object.fromEntries(MASCOT_SKINS.map((s) => [s.id, s])) as Record<string, MascotSkinInfo>;
export const AVATAR_FRAME_MAP = Object.fromEntries(AVATAR_FRAMES.map((f) => [f.id, f])) as Record<string, AvatarFrameInfo>;

export const FRAME_RIM_OPTIONS: ReadonlyArray<{ id: FrameRim; label: string; swatch: string; ring?: string }> = [
  { id: "slate", label: "Xám than", swatch: "#334155" },
  { id: "white", label: "Trắng tinh", swatch: "#ffffff", ring: "#cbd5e1" },
  { id: "blue", label: "Xanh dương", swatch: "#2563eb" },
  { id: "double", label: "Viền đôi", swatch: "#ffffff", ring: "#3b82f6" },
];

export const FRAME_MOOD_OPTIONS: ReadonlyArray<{ id: FrameMood; label: string }> = [
  { id: "theme", label: "Theo khung" },
  { id: "warm", label: "Ấm áp" },
  { id: "deep", label: "Tối sâu" },
  { id: "monogram", label: "Chữ mờ" },
  { id: "avatar", label: "Avatar mờ" },
];

export const RARITY_BADGE: Record<MascotRarity, { label: string; cls: string }> = {
  common: { label: "Thường", cls: "bg-slate-500/15 text-slate-600 dark:text-slate-300" },
  rare: { label: "Hiếm", cls: "bg-sky-500/15 text-sky-600 dark:text-sky-400" },
  epic: { label: "Sử thi", cls: "bg-indigo-500/15 text-indigo-600 dark:text-indigo-400" },
  legendary: { label: "Huyền thoại", cls: "bg-amber-500/15 text-amber-700 dark:text-amber-400" },
  mythic: { label: "Thần thoại", cls: "bg-rose-500/15 text-rose-600 dark:text-rose-400" },
};

/** Returns a valid mascot id, or `""` when unequipped / unknown. */
export function normalizeMascotId(id?: string | null): string {
  return id && MASCOT_SKIN_MAP[id] ? id : "";
}

/** Returns a valid avatar frame id, or `""` when unequipped / unknown. */
export function normalizeFrameId(id?: string | null): string {
  return id && AVATAR_FRAME_MAP[id] ? id : "";
}

export function normalizeFrameRim(rim?: string | null): FrameRim {
  if (rim === "slate" || rim === "white" || rim === "blue" || rim === "double") return rim;
  return DEFAULT_FRAME_RIM;
}

export function normalizeFrameMood(mood?: string | null): FrameMood {
  if (mood === "theme" || mood === "warm" || mood === "deep" || mood === "monogram" || mood === "avatar") return mood;
  return DEFAULT_FRAME_MOOD;
}

export function parseUnlockedIds(raw: string | readonly string[] | null | undefined): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.filter((v): v is string => typeof v === "string" && v.length > 0);
  try {
    const parsed = JSON.parse(raw as string);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((v): v is string => typeof v === "string" && v.length > 0);
  } catch {
    return [];
  }
}

export function getUserInitials(name?: string | null): string {
  const clean = (name || "").trim();
  if (!clean) return "CC";
  const parts = clean.split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ""}${parts[parts.length - 1][0] || ""}`.toUpperCase();
}
