/**
 * Modular Programmable Machine Workshop for Free Island (`Thu Hoạch Nắng Mai`).
 *
 * - 5 composable service machines (`scanner`, `sprinkler`, `planter`, `harvester`, `mill`).
 * - Students customize each machine as a clean Python/C++ module function (`using namespace std;`).
 * - Enabled modules are automatically stitched ahead of the student's main Bot code.
 * - Machine upgrades (Lv.1 -> Lv.2 -> Lv.3) are earned strictly by passing server-side
 *   sandboxed unit tests with nonce-tagged stdout (zero spoofability).
 */

import crypto from "crypto";
import { judgeCppCode, validateCppCode } from "../../utils/cppRunner";
import { judgePythonCode } from "../../utils/pythonRunner";
import { getCropDef } from "./islandFarm";
import { CPP_GRID_PREAMBLE } from "./preambles";
import type { StudioLanguage } from "./types";

export type MachineId = "scanner" | "sprinkler" | "planter" | "harvester" | "mill";

export const MACHINE_ORDER: MachineId[] = ["scanner", "sprinkler", "planter", "harvester", "mill"];

export const FRIEND_WATER_DAILY_LIMIT = 5;
export const FRIEND_WATER_REWARD_COINS = 6;
export const MARKET_BAND = 0.30;
export const MAX_OPEN_LISTINGS = 10;
export const MAX_OPEN_TRADES = 10;

export const MACHINE_UPGRADE_REWARDS: Record<2 | 3, { coins: number; xp: number }> = {
  2: { coins: 20, xp: 15 },
  3: { coins: 45, xp: 25 },
};

export interface MachineModuleState {
  id: MachineId;
  level: 1 | 2 | 3;
  enabled: boolean;
  codePython: string;
  codeCpp: string;
  updatedAt?: string;
}

export interface MachineCatalogItem {
  id: MachineId;
  name: string;
  shortName: string;
  emoji: string;
  role: string;
  accent: string;
  apiHint: string;
  mainSnippetPy: string;
  mainSnippetCpp: string;
  perks: [string, string, string];
  starterPython: string;
  starterCpp: string;
  lv2Prompt: string;
  lv2Hint: string;
  lv2SignaturePy: string;
  lv2SignatureCpp: string;
  lv2StubPy: string;
  lv2StubCpp: string;
  lv3Prompt: string;
  lv3Hint: string;
  lv3SignaturePy: string;
  lv3SignatureCpp: string;
  lv3StubPy: string;
  lv3StubCpp: string;
}

export interface MillRecipeItem {
  speciesId: number;
  name: string;
  inputQty: number;
  baseCoins: number;
  emoji: string;
}

export const MILL_RECIPES: MillRecipeItem[] = [
  { speciesId: 1, name: "Bánh mì nắng", inputQty: 3, baseCoins: 45, emoji: "🍞" },
  { speciesId: 2, name: "Mứt dâu đỏ", inputQty: 2, baseCoins: 68, emoji: "🍓" },
  { speciesId: 3, name: "Súp bí ngô", inputQty: 2, baseCoins: 210, emoji: "🍲" },
  { speciesId: 4, name: "Trà việt quất", inputQty: 2, baseCoins: 500, emoji: "🧋" },
  { speciesId: 5, name: "Tinh chất sao", inputQty: 1, baseCoins: 620, emoji: "✨" },
];

export function getMillMult(level: number): number {
  if (level >= 3) return 1.70;
  if (level === 2) return 1.45;
  return 1.25;
}

export function getMarketPriceBand(speciesId: number): { refPrice: number; minPrice: number; maxPrice: number } {
  const def = getCropDef(speciesId);
  const refPrice = def.defaultValue;
  return {
    refPrice,
    minPrice: Math.max(1, Math.floor(refPrice * (1 - MARKET_BAND))),
    maxPrice: Math.max(2, Math.ceil(refPrice * (1 + MARKET_BAND))),
  };
}

export const MACHINE_CATALOG: MachineCatalogItem[] = [
  {
    id: "scanner",
    name: "Máy Quét Ruộng",
    shortName: "Quét",
    emoji: "📡",
    role: "Phân loại ô & tính điểm ưu tiên cho toàn bộ dây chuyền",
    accent: "#38bdf8",
    apiHint: "Gọi scan_cell(cell_kind(x,y), cell_state(x,y)) trong main",
    mainSnippetPy: `act_name = scan_cell(cell_kind(x, y), cell_state(x, y))\nif act_name == "harvest": may_gat()\nelif act_name == "water": may_tuoi()\nelif act_name == "clear": clear()\nelif act_name == "plant": may_gieo(chon_hat(x, y, get_coins(), get_weather()))`,
    mainSnippetCpp: `string act_name = scan_cell(cell_kind(x, y), cell_state(x, y));\nif (act_name == "harvest") may_gat();\nelse if (act_name == "water") may_tuoi();\nelse if (act_name == "clear") clear();\nelse if (act_name == "plant") may_gieo(chon_hat(x, y, get_coins(), get_weather()));`,
    perks: [
      "Lv.1: Hàm scan_cell(kind, state) gắn tự động vào Bot",
      "Lv.2: +2 Xu thưởng thêm mỗi ô cây thu hoạch",
      "Lv.3: +4 Xu thưởng thêm mỗi ô cây thu hoạch",
    ],
    starterPython: `def scan_cell(kind, state):
    if kind == "crop" and (state == "ripe" or state == "frozen"):
        return "harvest"
    if kind == "crop" and state == "dry":
        return "water"
    if kind == "weed":
        return "clear"
    if kind == "":
        return "plant"
    return "skip"
`,
    starterCpp: `using namespace std;

string scan_cell(string kind, string state) {
    if (kind == "crop" && (state == "ripe" || state == "frozen")) return "harvest";
    if (kind == "crop" && state == "dry") return "water";
    if (kind == "weed") return "clear";
    if (kind == "") return "plant";
    return "skip";
}
`,
    lv2Prompt: 'Sửa hàm scan_cell(kind, state): "weed"→"clear", ""→"plant", "crop"+"ripe"→"harvest", "crop"+"dry"/"frozen"→"water", còn lại→"skip".',
    lv2Hint:
      'Kiểm tra từng loại ô bằng if: gặp "weed" trả "clear", gặp "" trả "plant"; nếu là "crop" thì "ripe" trả "harvest", còn "dry" hoặc "frozen" đều trả "water" để rã đông trước khi gặt!',
    lv2SignaturePy: "def scan_cell(kind, state):",
    lv2SignatureCpp: "string scan_cell(string kind, string state)",
    lv2StubPy: `def scan_cell(kind, state):
    # TODO: "weed" -> "clear", "" -> "plant"
    # TODO: "crop" + "ripe" -> "harvest", "crop" + ("dry" hoac "frozen") -> "water"
    if kind == "weed":
        return "clear"
    return "skip"
`,
    lv2StubCpp: `using namespace std;

string scan_cell(string kind, string state) {
    // TODO: "weed" -> "clear", "" -> "plant"
    // TODO: "crop" + "ripe" -> "harvest", "crop" + ("dry" hoac "frozen") -> "water"
    if (kind == "weed") return "clear";
    return "skip";
}
`,
    lv3Prompt: 'Giữ scan_cell và viết thêm uu_tien_o(state, value, rem): "ripe"→value*10, "frozen"→value*8, "dry"→(50 nếu rem>60, ngược lại 20), khác→0.',
    lv3Hint:
      'Trong uu_tien_o(state, value, rem), rẽ nhánh theo state: "ripe" trả value * 10, "frozen" trả value * 8; riêng "dry" kiểm tra thêm nếu rem > 60 trả 50, ngược lại trả 20.',
    lv3SignaturePy: "def uu_tien_o(state, value, rem):",
    lv3SignatureCpp: "int uu_tien_o(string state, int value, int rem)",
    lv3StubPy: `def scan_cell(kind, state):
    if kind == "weed":
        return "clear"
    if kind == "":
        return "plant"
    if kind == "crop":
        if state == "ripe":
            return "harvest"
        if state == "dry" or state == "frozen":
            return "water"
    return "skip"

def uu_tien_o(state, value, rem):
    # TODO: "ripe" -> value*10, "frozen" -> value*8, "dry" -> 50 neu rem>60 else 20, khac -> 0
    return 0
`,
    lv3StubCpp: `using namespace std;

string scan_cell(string kind, string state) {
    if (kind == "weed") return "clear";
    if (kind == "") return "plant";
    if (kind == "crop") {
        if (state == "ripe") return "harvest";
        if (state == "dry" || state == "frozen") return "water";
    }
    return "skip";
}

int uu_tien_o(string state, int value, int rem) {
    // TODO: "ripe" -> value*10, "frozen" -> value*8, "dry" -> 50 neu rem>60 else 20, khac -> 0
    return 0;
}
`,
  },
  {
    id: "sprinkler",
    name: "Máy Phun Sương",
    shortName: "Tưới",
    emoji: "💦",
    role: "Tưới tăng tốc ×2 diện rộng chỉ tốn 1 sức",
    accent: "#0ea5e9",
    apiHint: "Gọi may_tuoi() trong main (Lv.2: chữ thập 5 ô · Lv.3: 3×3 9 ô)",
    mainSnippetPy: `if can_tuoi(cell_state(x, y), cell_remaining(x, y)):\n    may_tuoi()`,
    mainSnippetCpp: `if (can_tuoi(cell_state(x, y), cell_remaining(x, y))) {\n    may_tuoi();\n}`,
    perks: [
      "Lv.1: may_tuoi() tưới 1 ô hiện tại (tốn 1 sức)",
      "Lv.2: may_tuoi() phun chữ thập 5 ô (chỉ 1 sức!)",
      "Lv.3: may_tuoi() phun 3×3 = 9 ô + 10% Xu offline",
    ],
    starterPython: `def can_tuoi(state, rem):
    return state == "frozen" or (state == "dry" and rem >= 30)
`,
    starterCpp: `using namespace std;

bool can_tuoi(string state, int rem) {
    return state == "frozen" || (state == "dry" && rem >= 30);
}
`,
    lv2Prompt: 'Viết hàm can_tuoi(state, rem) trả về True nếu state == "frozen" hoặc (state == "dry" và rem >= 30).',
    lv2Hint:
      'Dùng toán tử or / || nối 2 điều kiện: state == "frozen" hoặc (state == "dry" và rem >= 30). Nhớ bọc ngoặc tròn quanh nhánh và (and / &&) cho thật rõ nhé!',
    lv2SignaturePy: "def can_tuoi(state, rem):",
    lv2SignatureCpp: "bool can_tuoi(string state, int rem)",
    lv2StubPy: `def can_tuoi(state, rem):
    # TODO: tra ve True neu state == "frozen" hoac (state == "dry" va rem >= 30)
    return False
`,
    lv2StubCpp: `using namespace std;

bool can_tuoi(string state, int rem) {
    // TODO: tra ve true neu state == "frozen" hoac (state == "dry" va rem >= 30)
    return false;
}
`,
    lv3Prompt: "Giữ can_tuoi và viết thêm dem_can_tuoi(states, rems) đếm số ô trong mảng cần tưới.",
    lv3Hint:
      "Tạo biến dem = 0 rồi lặp i từ 0 đến độ dài mảng states; ở mỗi ô, gọi lại chính hàm can_tuoi(states[i], rems[i]) — nếu đúng thì tăng dem lên 1.",
    lv3SignaturePy: "def dem_can_tuoi(states, rems):",
    lv3SignatureCpp: "int dem_can_tuoi(vector<string> states, vector<int> rems)",
    lv3StubPy: `def can_tuoi(state, rem):
    return state == "frozen" or (state == "dry" and rem >= 30)

def dem_can_tuoi(states, rems):
    # TODO: duyet i, dem so cap (states[i], rems[i]) thoa can_tuoi
    return 0
`,
    lv3StubCpp: `using namespace std;

bool can_tuoi(string state, int rem) {
    return state == "frozen" || (state == "dry" && rem >= 30);
}

int dem_can_tuoi(vector<string> states, vector<int> rems) {
    // TODO: duyet i, dem so cap thoa can_tuoi
    return 0;
}
`,
  },
  {
    id: "planter",
    name: "Máy Gieo Hạt",
    shortName: "Gieo",
    emoji: "🌱",
    role: "Tự chọn giống thông minh theo vốn Xu & thời tiết",
    accent: "#22c55e",
    apiHint: "Gọi may_gieo(chon_hat(x, y, get_coins(), get_weather())) trong main",
    mainSnippetPy: `if cell_kind(x, y) == "":\n    may_gieo(chon_hat(x, y, get_coins(), get_weather()))`,
    mainSnippetCpp: `if (cell_kind(x, y) == "") {\n    may_gieo(chon_hat(x, y, get_coins(), get_weather()));\n}`,
    perks: [
      "Lv.1: may_gieo(t) gieo 1 ô (giá gốc)",
      "Lv.2: Giảm 15% giá hạt khi gieo bằng may_gieo()",
      "Lv.3: Giảm 25% giá hạt + gieo liền 2 ô ngang (1 sức)",
    ],
    starterPython: `def chon_hat(x, y, xu, weather):
    if xu >= 20 and (weather == "rain" or weather == "storm"):
        return 3
    if xu >= 6:
        return 2
    return 1
`,
    starterCpp: `using namespace std;

int chon_hat(int x, int y, int xu, string weather) {
    if (xu >= 20 && (weather == "rain" || weather == "storm")) return 3;
    if (xu >= 6) return 2;
    return 1;
}
`,
    lv2Prompt: 'Viết hàm chon_hat(x, y, xu, weather): xu>=20 và trời "rain"/"storm"→3; else xu>=6→2; else→1.',
    lv2Hint:
      'Kiểm tra trường hợp mạnh nhất trước: nếu xu >= 20 và trời là "rain" hoặc "storm" thì trả 3 (Bí ngô); nếu không mà xu >= 6 thì trả 2 (Dâu đỏ), cuối cùng trả 1 (Lúa vàng).',
    lv2SignaturePy: "def chon_hat(x, y, xu, weather):",
    lv2SignatureCpp: "int chon_hat(int x, int y, int xu, string weather)",
    lv2StubPy: `def chon_hat(x, y, xu, weather):
    # TODO: neu xu >= 20 va weather la "rain" hoac "storm" -> 3
    # TODO: nguoc lai neu xu >= 6 -> 2, con lai -> 1
    return 1
`,
    lv2StubCpp: `using namespace std;

int chon_hat(int x, int y, int xu, string weather) {
    // TODO: neu xu >= 20 va weather la "rain" hoac "storm" -> 3
    // TODO: nguoc lai neu xu >= 6 -> 2, con lai -> 1
    return 1;
}
`,
    lv3Prompt: "Giữ chon_hat và viết thêm chon_hat_ban_co(x, y, xu): nếu (x+y)%2==0 và xu>=6→2, ngược lại→1.",
    lv3Hint:
      "Ô bàn cờ chẵn lẻ dựa vào phần dư (x + y) % 2: nếu (x + y) % 2 == 0 và xu >= 6 thì trả 2, các ô còn lại trả 1.",
    lv3SignaturePy: "def chon_hat_ban_co(x, y, xu):",
    lv3SignatureCpp: "int chon_hat_ban_co(int x, int y, int xu)",
    lv3StubPy: `def chon_hat(x, y, xu, weather):
    if xu >= 20 and weather in ("rain", "storm"):
        return 3
    if xu >= 6:
        return 2
    return 1

def chon_hat_ban_co(x, y, xu):
    # TODO: (x+y) chan va xu>=6 -> 2, else 1
    return 1
`,
    lv3StubCpp: `using namespace std;

int chon_hat(int x, int y, int xu, string weather) {
    if (xu >= 20 && (weather == "rain" || weather == "storm")) return 3;
    if (xu >= 6) return 2;
    return 1;
}

int chon_hat_ban_co(int x, int y, int xu) {
    // TODO: (x+y) chan va xu>=6 -> 2, else 1
    return 1;
}
`,
  },
  {
    id: "harvester",
    name: "Máy Gặt",
    shortName: "Gặt",
    emoji: "🚜",
    role: "Lọc nông sản đáng gặt & tăng sản lượng thu hoạch",
    accent: "#f59e0b",
    apiHint: "Gọi may_gat() trong main (Lv.2: +20% Xu · Lv.3: +35% Xu, 2 ô ngang)",
    mainSnippetPy: `if cell_state(x, y) == "ripe" and nen_gat(cell_type(x, y), cell_value(x, y), 10):\n    may_gat()`,
    mainSnippetCpp: `if (cell_state(x, y) == "ripe" && nen_gat(cell_type(x, y), cell_value(x, y), 10)) {\n    may_gat();\n}`,
    perks: [
      "Lv.1: may_gat() gặt 1 ô chín (100% giá trị)",
      "Lv.2: +20% Xu thu hoạch qua may_gat()",
      "Lv.3: +35% Xu + gặt liền 2 ô ngang chín (1 sức)",
    ],
    starterPython: `def nen_gat(loai, value, nguong):
    return value >= nguong or loai == 5
`,
    starterCpp: `using namespace std;

bool nen_gat(int loai, int value, int nguong) {
    return value >= nguong || loai == 5;
}
`,
    lv2Prompt: "Viết hàm nen_gat(loai, value, nguong) trả về True nếu value >= nguong hoặc loai == 5 (Nấm sao).",
    lv2Hint:
      "Cây đáng gặt khi value >= nguong HOẶC loai == 5 (Nấm sao quý hiếm luôn hái!). Chỉ cần 1 dòng return ghép bằng or / || là xong.",
    lv2SignaturePy: "def nen_gat(loai, value, nguong):",
    lv2SignatureCpp: "bool nen_gat(int loai, int value, int nguong)",
    lv2StubPy: `def nen_gat(loai, value, nguong):
    # TODO: tra ve True neu value >= nguong hoac loai == 5 (Nam sao)
    return False
`,
    lv2StubCpp: `using namespace std;

bool nen_gat(int loai, int value, int nguong) {
    // TODO: tra ve true neu value >= nguong hoac loai == 5 (Nam sao)
    return false;
}
`,
    lv3Prompt: "Giữ nen_gat và viết dem_loai_khac_nhau(ds) dùng mảng đánh dấu đếm số mã loại 1..5 khác nhau trong ds.",
    lv3Hint:
      "Tạo mảng đánh dấu seen gồm 6 số 0 (chỉ số 1..5); duyệt từng mã t trong ds, nếu 1 <= t <= 5 thì bật seen[t] = 1, cuối cùng đếm xem có bao nhiêu ô bằng 1.",
    lv3SignaturePy: "def dem_loai_khac_nhau(ds):",
    lv3SignatureCpp: "int dem_loai_khac_nhau(vector<int> ds)",
    lv3StubPy: `def nen_gat(loai, value, nguong):
    return value >= nguong or loai == 5

def dem_loai_khac_nhau(ds):
    # TODO: dem so ma 1..5 khac nhau trong ds bang mang seen[]
    return 0
`,
    lv3StubCpp: `using namespace std;

bool nen_gat(int loai, int value, int nguong) {
    return value >= nguong || loai == 5;
}

int dem_loai_khac_nhau(vector<int> ds) {
    // TODO: dem so ma 1..5 khac nhau trong ds bang mang seen[]
    return 0;
}
`,
  },
  {
    id: "mill",
    name: "Máy Xay Chế Biến",
    shortName: "Xay",
    emoji: "⚙️",
    role: "Chế biến nông sản trong kho thành đặc sản bán giá cao (gọi được từ code Bot!)",
    accent: "#a855f7",
    apiHint: "Gọi may_xay(loai) trong code Bot khi inv_count(loai) đủ nguyên liệu (hoặc tab Chế biến)",
    mainSnippetPy: `# Tự động xay nông sản trong kho bằng may_xay(loai):\nif inv_count(1) >= 3:\n    may_xay(1)\nso_me = so_me_xay(inv_count(2), 2)`,
    mainSnippetCpp: `// Tu dong xay nong san trong kho bang may_xay(loai):\nif (inv_count(1) >= 3) {\n    may_xay(1);\n}\nint so_me = so_me_xay(inv_count(2), 2);`,
    perks: [
      "Lv.1: may_xay(t) chế biến ngay trong Bot (×1.25 giá gốc)",
      "Lv.2: Hệ số chế biến may_xay(t) tăng lên ×1.45",
      "Lv.3: Hệ số ×1.70 + 10% cơ hội rơi Phân Bón/mẻ",
    ],
    starterPython: `def so_me_xay(so_luong, moi_me):
    if moi_me <= 0:
        return 0
    return so_luong // moi_me
`,
    starterCpp: `using namespace std;

int so_me_xay(int so_luong, int moi_me) {
    if (moi_me <= 0) return 0;
    return so_luong / moi_me;
}
`,
    lv2Prompt: "Viết hàm so_me_xay(so_luong, moi_me) trả về số mẻ nguyên xay được (trả về 0 nếu moi_me <= 0).",
    lv2Hint:
      "Trước tiên kiểm tra if moi_me <= 0 thì trả 0 để tránh lỗi chia cho 0! Sau đó trả về phép chia lấy phần nguyên: so_luong // moi_me (Python) hoặc so_luong / moi_me (C++).",
    lv2SignaturePy: "def so_me_xay(so_luong, moi_me):",
    lv2SignatureCpp: "int so_me_xay(int so_luong, int moi_me)",
    lv2StubPy: `def so_me_xay(so_luong, moi_me):
    # TODO: neu moi_me <= 0 tra ve 0, nguoc lai tra ve so me nguyen (so_luong // moi_me)
    return 0
`,
    lv2StubCpp: `using namespace std;

int so_me_xay(int so_luong, int moi_me) {
    // TODO: neu moi_me <= 0 tra ve 0, nguoc lai tra ve so me nguyen (so_luong / moi_me)
    return 0;
}
`,
    lv3Prompt: "Giữ so_me_xay và viết lai_cao_nhat(sl, mm, gia): trả về chỉ số công thức có (sl[i]//mm[i])*gia[i] lớn nhất (hòa lấy nhỏ hơn, toàn 0 trả -1).",
    lv3Hint:
      "Đặt best_idx = -1 và best_lai = 0; duyệt từng chỉ số i, tính lai = so_me_xay(sl[i], mm[i]) * gia[i]. Chỉ cập nhật khi lai > best_lai để giữ chỉ số nhỏ hơn khi hòa!",
    lv3SignaturePy: "def lai_cao_nhat(sl, mm, gia):",
    lv3SignatureCpp: "int lai_cao_nhat(vector<int> sl, vector<int> mm, vector<int> gia)",
    lv3StubPy: `def so_me_xay(so_luong, moi_me):
    if moi_me <= 0:
        return 0
    return so_luong // moi_me

def lai_cao_nhat(sl, mm, gia):
    # TODO: tra ve index i co (sl[i]//mm[i])*gia[i] lon nhat, toan 0 tra -1
    return -1
`,
    lv3StubCpp: `using namespace std;

int so_me_xay(int so_luong, int moi_me) {
    if (moi_me <= 0) return 0;
    return so_luong / moi_me;
}

int lai_cao_nhat(vector<int> sl, vector<int> mm, vector<int> gia) {
    // TODO: tra ve index i co (sl[i]/mm[i])*gia[i] lon nhat, toan 0 tra -1
    return -1;
}
`,
  },
];

export const MACHINE_MAP: Record<MachineId, MachineCatalogItem> = MACHINE_CATALOG.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<MachineId, MachineCatalogItem>,
);

export function isValidMachineId(raw: string): raw is MachineId {
  return raw in MACHINE_MAP;
}

export function createDefaultModules(): Record<MachineId, MachineModuleState> {
  const out = {} as Record<MachineId, MachineModuleState>;
  for (const item of MACHINE_CATALOG) {
    out[item.id] = {
      id: item.id,
      level: 1,
      enabled: true,
      codePython: item.starterPython,
      codeCpp: item.starterCpp,
    };
  }
  return out;
}

export function parseModulesState(raw: string | null | undefined): Record<MachineId, MachineModuleState> {
  const defaults = createDefaultModules();
  if (!raw) return defaults;
  try {
    const parsed = JSON.parse(raw) as Record<string, Partial<MachineModuleState>>;
    if (!parsed || typeof parsed !== "object") return defaults;
    for (const id of MACHINE_ORDER) {
      const p = parsed[id];
      if (!p || typeof p !== "object") continue;
      const lv = p.level === 3 ? 3 : p.level === 2 ? 2 : 1;
      defaults[id] = {
        id,
        level: lv,
        enabled: typeof p.enabled === "boolean" ? p.enabled : true,
        codePython: typeof p.codePython === "string" && p.codePython.trim() ? p.codePython : defaults[id].codePython,
        codeCpp: typeof p.codeCpp === "string" && p.codeCpp.trim() ? p.codeCpp : defaults[id].codeCpp,
        ...(typeof p.updatedAt === "string" ? { updatedAt: p.updatedAt } : {}),
      };
    }
  } catch {
    return defaults;
  }
  return defaults;
}

export function getMachineLevels(mods: Record<MachineId, MachineModuleState>): Record<MachineId, number> {
  return {
    scanner: mods.scanner.level,
    sprinkler: mods.sprinkler.level,
    planter: mods.planter.level,
    harvester: mods.harvester.level,
    mill: mods.mill.level,
  };
}

export function bundleModulesForRun(mods: Record<MachineId, MachineModuleState>, language: StudioLanguage): string {
  const chunks: string[] = [];
  for (const id of MACHINE_ORDER) {
    const m = mods[id];
    if (!m?.enabled) continue;
    const src = language === "cpp" ? m.codeCpp : m.codePython;
    if (!src.trim()) continue;
    if (language === "cpp") {
      chunks.push(`#line 1 "mod_${id}.cpp"\n${src}\n`);
    } else {
      chunks.push(`# [module: ${id}]\n${src}\n`);
    }
  }
  if (chunks.length === 0) return "";
  if (language === "cpp") {
    return `${chunks.join("\n")}#line 1 "main.cpp"\n`;
  }
  return `${chunks.join("\n")}\n`;
}

function buildTestDriver(machineId: MachineId, targetLevel: 1 | 2 | 3, language: StudioLanguage, nonce: string): { code: string; labels: string[] } {
  const tag = `__CCMOD_${nonce}__`;
  if (language === "python") {
    if (machineId === "scanner") {
      const checks: Array<[string, string]> =
        targetLevel === 1
          ? [['str(scan_cell("crop", "ripe")) is not None', "Cú pháp scan_cell hợp lệ"]]
          : [
              ['scan_cell("weed", "") == "clear"', 'scan_cell("weed", "") == "clear"'],
              ['scan_cell("", "") == "plant"', 'scan_cell("", "") == "plant"'],
              ['scan_cell("crop", "ripe") == "harvest"', 'scan_cell("crop", "ripe") == "harvest"'],
              ['scan_cell("crop", "dry") == "water"', 'scan_cell("crop", "dry") == "water"'],
              ['scan_cell("crop", "frozen") == "water"', 'scan_cell("crop", "frozen") == "water"'],
              ['scan_cell("crop", "growing") == "skip"', 'scan_cell("crop", "growing") == "skip"'],
            ];
      if (targetLevel === 3) {
        checks.push(
          ['uu_tien_o("ripe", 12, 0) == 120', 'uu_tien_o("ripe", 12, 0) == 120'],
          ['uu_tien_o("frozen", 20, 0) == 160', 'uu_tien_o("frozen", 20, 0) == 160'],
          ['uu_tien_o("dry", 12, 90) == 50', 'uu_tien_o("dry", 12, 90) == 50'],
          ['uu_tien_o("dry", 12, 30) == 20', 'uu_tien_o("dry", 12, 30) == 20'],
          ['uu_tien_o("growing", 12, 10) == 0', 'uu_tien_o("growing", 12, 10) == 0'],
        );
      }
      return makePyDriver(checks, tag);
    }
    if (machineId === "sprinkler") {
      const checks: Array<[string, string]> =
        targetLevel === 1
          ? [['isinstance(bool(can_tuoi("dry", 30)), bool)', "Cú pháp can_tuoi hợp lệ"]]
          : [
              ['can_tuoi("frozen", 0) == True', 'can_tuoi("frozen", 0) == True'],
              ['can_tuoi("dry", 30) == True', 'can_tuoi("dry", 30) == True'],
              ['can_tuoi("dry", 15) == False', 'can_tuoi("dry", 15) == False'],
              ['can_tuoi("ripe", 0) == False', 'can_tuoi("ripe", 0) == False'],
              ['can_tuoi("growing", 90) == False', 'can_tuoi("growing", 90) == False'],
            ];
      if (targetLevel === 3) {
        checks.push(
          ['dem_can_tuoi(["dry","dry","frozen","ripe"], [40,10,0,0]) == 2', "dem_can_tuoi mảng 4 ô == 2"],
          ['dem_can_tuoi(["ripe","growing"], [0,50]) == 0', "dem_can_tuoi không có ô cần == 0"],
        );
      }
      return makePyDriver(checks, tag);
    }
    if (machineId === "planter") {
      const checks: Array<[string, string]> =
        targetLevel === 1
          ? [['isinstance(chon_hat(0, 0, 10, "sunny"), int)', "Cú pháp chon_hat hợp lệ"]]
          : [
              ['chon_hat(0, 0, 30, "rain") == 3', 'Mưa + 30 Xu → Bí ngô (3)'],
              ['chon_hat(1, 0, 25, "storm") == 3', 'Bão + 25 Xu → Bí ngô (3)'],
              ['chon_hat(0, 0, 25, "sunny") == 2', 'Nắng + 25 Xu → Dâu (2)'],
              ['chon_hat(0, 0, 6, "sunny") == 2', '6 Xu → Dâu (2)'],
              ['chon_hat(0, 0, 5, "rain") == 1', '5 Xu → Lúa (1)'],
            ];
      if (targetLevel === 3) {
        checks.push(
          ['chon_hat_ban_co(0, 0, 10) == 2', "Ô (0,0) + 10 Xu → 2"],
          ['chon_hat_ban_co(0, 1, 10) == 1', "Ô (0,1) + 10 Xu → 1"],
          ['chon_hat_ban_co(2, 2, 4) == 1', "Ô (2,2) + 4 Xu → 1"],
        );
      }
      return makePyDriver(checks, tag);
    }
    if (machineId === "harvester") {
      const checks: Array<[string, string]> =
        targetLevel === 1
          ? [['isinstance(bool(nen_gat(1, 10, 10)), bool)', "Cú pháp nen_gat hợp lệ"]]
          : [
              ['nen_gat(1, 12, 10) == True', "12 >= 10 → True"],
              ['nen_gat(1, 8, 10) == False', "8 < 10 → False"],
              ['nen_gat(5, 5, 50) == True', "Nấm sao (5) luôn gặt → True"],
              ['nen_gat(2, 10, 10) == True', "10 >= 10 → True"],
            ];
      if (targetLevel === 3) {
        checks.push(
          ['dem_loai_khac_nhau([1, 2, 1, 3, 2, 5]) == 4', "dem_loai_khac_nhau([1,2,1,3,2,5]) == 4"],
          ['dem_loai_khac_nhau([2, 2, 2]) == 1', "dem_loai_khac_nhau([2,2,2]) == 1"],
          ['dem_loai_khac_nhau([]) == 0', "dem_loai_khac_nhau([]) == 0"],
        );
      }
      return makePyDriver(checks, tag);
    }
    // mill
    const checks: Array<[string, string]> =
      targetLevel === 1
        ? [['isinstance(so_me_xay(6, 3), int)', "Cú pháp so_me_xay hợp lệ"]]
        : [
            ['so_me_xay(9, 3) == 3', "so_me_xay(9, 3) == 3"],
            ['so_me_xay(5, 2) == 2', "so_me_xay(5, 2) == 2"],
            ['so_me_xay(1, 3) == 0', "so_me_xay(1, 3) == 0"],
            ['so_me_xay(5, 0) == 0', "so_me_xay(5, 0) == 0"],
          ];
    if (targetLevel === 3) {
      checks.push(
        ['lai_cao_nhat([6, 4, 0], [3, 2, 2], [45, 68, 210]) == 1', "lai_cao_nhat chọn Mứt dâu (1)"],
        ['lai_cao_nhat([1, 1], [3, 2], [45, 68]) == -1', "lai_cao_nhat toàn 0 → -1"],
        ['lai_cao_nhat([3, 3], [3, 3], [100, 100]) == 0', "lai_cao_nhat hòa chọn nhỏ nhất (0)"],
      );
    }
    return makePyDriver(checks, tag);
  }

  // C++ drivers (CPP_GRID_PREAMBLE already provides using namespace std;)
  if (machineId === "scanner") {
    const checks: Array<[string, string]> =
      targetLevel === 1
        ? [['(scan_cell("crop", "ripe").size() >= 0)', "Cú pháp scan_cell hợp lệ"]]
        : [
            ['(scan_cell("weed", "") == "clear")', 'scan_cell("weed", "") == "clear"'],
            ['(scan_cell("", "") == "plant")', 'scan_cell("", "") == "plant"'],
            ['(scan_cell("crop", "ripe") == "harvest")', 'scan_cell("crop", "ripe") == "harvest"'],
            ['(scan_cell("crop", "dry") == "water")', 'scan_cell("crop", "dry") == "water"'],
            ['(scan_cell("crop", "frozen") == "water")', 'scan_cell("crop", "frozen") == "water"'],
            ['(scan_cell("crop", "growing") == "skip")', 'scan_cell("crop", "growing") == "skip"'],
          ];
    if (targetLevel === 3) {
      checks.push(
        ['(uu_tien_o("ripe", 12, 0) == 120)', 'uu_tien_o("ripe", 12, 0) == 120'],
        ['(uu_tien_o("frozen", 20, 0) == 160)', 'uu_tien_o("frozen", 20, 0) == 160'],
        ['(uu_tien_o("dry", 12, 90) == 50)', 'uu_tien_o("dry", 12, 90) == 50'],
        ['(uu_tien_o("dry", 12, 30) == 20)', 'uu_tien_o("dry", 12, 30) == 20'],
        ['(uu_tien_o("growing", 12, 10) == 0)', 'uu_tien_o("growing", 12, 10) == 0'],
      );
    }
    return makeCppDriver(checks, tag);
  }
  if (machineId === "sprinkler") {
    const checks: Array<[string, string]> =
      targetLevel === 1
        ? [['((can_tuoi("dry", 30) || true))', "Cú pháp can_tuoi hợp lệ"]]
        : [
            ['(can_tuoi("frozen", 0) == true)', 'can_tuoi("frozen", 0) == true'],
            ['(can_tuoi("dry", 30) == true)', 'can_tuoi("dry", 30) == true'],
            ['(can_tuoi("dry", 15) == false)', 'can_tuoi("dry", 15) == false'],
            ['(can_tuoi("ripe", 0) == false)', 'can_tuoi("ripe", 0) == false'],
            ['(can_tuoi("growing", 90) == false)', 'can_tuoi("growing", 90) == false'],
          ];
    if (targetLevel === 3) {
      checks.push(
        ['(dem_can_tuoi(vector<string>{"dry","dry","frozen","ripe"}, vector<int>{40,10,0,0}) == 2)', "dem_can_tuoi mảng 4 ô == 2"],
        ['(dem_can_tuoi(vector<string>{"ripe","growing"}, vector<int>{0,50}) == 0)', "dem_can_tuoi không có ô cần == 0"],
      );
    }
    return makeCppDriver(checks, tag);
  }
  if (machineId === "planter") {
    const checks: Array<[string, string]> =
      targetLevel === 1
        ? [['((chon_hat(0, 0, 10, "sunny") >= -1000000))', "Cú pháp chon_hat hợp lệ"]]
        : [
            ['(chon_hat(0, 0, 30, "rain") == 3)', "Mưa + 30 Xu → Bí ngô (3)"],
            ['(chon_hat(1, 0, 25, "storm") == 3)', "Bão + 25 Xu → Bí ngô (3)"],
            ['(chon_hat(0, 0, 25, "sunny") == 2)', "Nắng + 25 Xu → Dâu (2)"],
            ['(chon_hat(0, 0, 6, "sunny") == 2)', "6 Xu → Dâu (2)"],
            ['(chon_hat(0, 0, 5, "rain") == 1)', "5 Xu → Lúa (1)"],
          ];
    if (targetLevel === 3) {
      checks.push(
        ['(chon_hat_ban_co(0, 0, 10) == 2)', "Ô (0,0) + 10 Xu → 2"],
        ['(chon_hat_ban_co(0, 1, 10) == 1)', "Ô (0,1) + 10 Xu → 1"],
        ['(chon_hat_ban_co(2, 2, 4) == 1)', "Ô (2,2) + 4 Xu → 1"],
      );
    }
    return makeCppDriver(checks, tag);
  }
  if (machineId === "harvester") {
    const checks: Array<[string, string]> =
      targetLevel === 1
        ? [['((nen_gat(1, 10, 10) || true))', "Cú pháp nen_gat hợp lệ"]]
        : [
            ['(nen_gat(1, 12, 10) == true)', "12 >= 10 → true"],
            ['(nen_gat(1, 8, 10) == false)', "8 < 10 → false"],
            ['(nen_gat(5, 5, 50) == true)', "Nấm sao (5) luôn gặt → true"],
            ['(nen_gat(2, 10, 10) == true)', "10 >= 10 → true"],
          ];
    if (targetLevel === 3) {
      checks.push(
        ['(dem_loai_khac_nhau(vector<int>{1,2,1,3,2,5}) == 4)', "dem_loai_khac_nhau({1,2,1,3,2,5}) == 4"],
        ['(dem_loai_khac_nhau(vector<int>{2,2,2}) == 1)', "dem_loai_khac_nhau({2,2,2}) == 1"],
        ['(dem_loai_khac_nhau(vector<int>{}) == 0)', "dem_loai_khac_nhau({}) == 0"],
      );
    }
    return makeCppDriver(checks, tag);
  }
  // mill
  const checks: Array<[string, string]> =
    targetLevel === 1
      ? [['((so_me_xay(6, 3) >= -1000000))', "Cú pháp so_me_xay hợp lệ"]]
      : [
          ['(so_me_xay(9, 3) == 3)', "so_me_xay(9, 3) == 3"],
          ['(so_me_xay(5, 2) == 2)', "so_me_xay(5, 2) == 2"],
          ['(so_me_xay(1, 3) == 0)', "so_me_xay(1, 3) == 0"],
          ['(so_me_xay(5, 0) == 0)', "so_me_xay(5, 0) == 0"],
        ];
  if (targetLevel === 3) {
    checks.push(
      ['(lai_cao_nhat(vector<int>{6,4,0}, vector<int>{3,2,2}, vector<int>{45,68,210}) == 1)', "lai_cao_nhat chọn Mứt dâu (1)"],
      ['(lai_cao_nhat(vector<int>{1,1}, vector<int>{3,2}, vector<int>{45,68}) == -1)', "lai_cao_nhat toàn 0 → -1"],
      ['(lai_cao_nhat(vector<int>{3,3}, vector<int>{3,3}, vector<int>{100,100}) == 0)', "lai_cao_nhat hòa chọn nhỏ nhất (0)"],
    );
  }
  return makeCppDriver(checks, tag);
}

function makePyDriver(checks: Array<[string, string]>, tag: string) {
  const headerLines = [
    `_cc_real_print = print`,
    `_cc_real_bool = bool`,
    `_cc_real_str = str`,
    `_cc_real_type = type`,
  ];
  const strictChecks = checks.map(([expr], i) => {
    return (
      `try:\n` +
      `    _cc_val = (${expr})\n` +
      `    _cc_ok = (_cc_real_type(_cc_val) is _cc_real_bool) and _cc_real_bool(_cc_val)\n` +
      `except Exception:\n` +
      `    _cc_ok = False\n` +
      `_cc_real_print(${JSON.stringify(tag + " ")} + _cc_real_str(${i}) + " " + ("1" if _cc_ok else "0"), flush=True)`
    );
  });
  return {
    header: headerLines.join("\n") + "\n",
    code: strictChecks.join("\n") + "\n",
    labels: checks.map((c) => c[1]),
  };
}

function makeCppDriver(checks: Array<[string, string]>, tag: string) {
  const lines = checks.map(([expr], i) => `  cout << "${tag} ${i} " << ((${expr}) ? 1 : 0) << "\\n";`);
  return { header: "", code: `int main() {\n${lines.join("\n")}\n  return 0;\n}\n`, labels: checks.map((c) => c[1]) };
}

const PY_SPOOF_RE =
  /(\b_cc_|sys\._getframe|_getframe|__eq__|__ne__|__bool__|__builtins__|builtins\b|\bglobals\s*\(|\blocals\s*\(|\bvars\s*\(|\bopen\s*\(|\b__import__|\bexec\s*\(|\beval\s*\(|\bdef\s+(bool|str|int|type|print)\b|\b(bool|str|int|type|print)\s*=)/;
const CPP_SPOOF_RE = /(#\s*define\b|operator\s*==|operator\s*!=|\bcout\b|\bprintf\b|\bfprintf\b|\bfreopen\b|\bexit\s*\(|std::exit|\bsystem\s*\()/;

export async function testMachineModule(
  machineId: MachineId,
  targetLevel: 1 | 2 | 3,
  language: StudioLanguage,
  codeRaw: string,
): Promise<{ ok: boolean; passed: number; total: number; error: string | null; details: Array<{ label: string; ok: boolean }> }> {
  const code = String(codeRaw ?? "");
  if (!code.trim()) {
    return { ok: false, passed: 0, total: 1, error: "Code module đang trống.", details: [] };
  }
  if (code.length > 16_000) {
    return { ok: false, passed: 0, total: 1, error: "Code module vượt quá 16 KB.", details: [] };
  }
  if (language === "python" && PY_SPOOF_RE.test(code)) {
    return {
      ok: false,
      passed: 0,
      total: 1,
      error: "Mã module máy chỉ được chứa hàm tính toán thuần (không ghi đè builtins, __eq__, open, sys._getframe, exec/eval).",
      details: [],
    };
  }
  if (language === "cpp") {
    const blocked = validateCppCode(code);
    if (blocked) {
      return { ok: false, passed: 0, total: 1, error: blocked, details: [] };
    }
    if (CPP_SPOOF_RE.test(code)) {
      return {
        ok: false,
        passed: 0,
        total: 1,
        error: "Mã module máy chỉ được chứa hàm tính toán thuần (không dùng #define, operator==, cout/printf hoặc freopen/exit).",
        details: [],
      };
    }
  }

  const nonce = crypto.randomBytes(6).toString("hex");
  const tag = `__CCMOD_${nonce}__ `;
  const driver = buildTestDriver(machineId, targetLevel, language, nonce) as {
    header?: string;
    code: string;
    labels: string[];
  };

  const fullCode =
    language === "python"
      ? `${driver.header ?? ""}${code}\n\n${driver.code}`
      : `${CPP_GRID_PREAMBLE}\n#line 1 "mod_${machineId}.cpp"\n${code}\n${driver.code}`;

  const judgeRes =
    language === "python"
      ? await judgePythonCode(fullCode, [{ input: "", output: "", hidden: false }], undefined, {
          timeLimitMs: 2000,
          memoryLimitMb: 256,
        })
      : await judgeCppCode(fullCode, [{ input: "", output: "", hidden: false }], undefined, {
          timeLimitMs: 2000,
          memoryLimitMb: 256,
        });

  const jr = judgeRes.results[0];
  if (!jr || jr.status !== "success") {
    return {
      ok: false,
      passed: 0,
      total: driver.labels.length,
      error: (jr?.stderr || "Lỗi biên dịch / thực thi module.").trim().slice(0, 2000),
      details: driver.labels.map((label) => ({ label, ok: false })),
    };
  }

  const results = new Map<number, boolean>();
  for (const line of (jr.stdout || "").replace(/\r\n/g, "\n").split("\n")) {
    if (!line.startsWith(tag)) continue;
    const parts = line.slice(tag.length).trim().split(/\s+/);
    const idx = Number.parseInt(parts[0] || "", 10);
    if (Number.isFinite(idx)) results.set(idx, parts[1] === "1");
  }

  const details = driver.labels.map((label, i) => ({ label, ok: Boolean(results.get(i)) }));
  const passed = details.filter((d) => d.ok).length;
  const total = details.length;
  return {
    ok: total > 0 && passed === total,
    passed,
    total,
    error: passed < total ? `Đạt ${passed}/${total} test — kiểm tra lại hàm module.` : null,
    details,
  };
}
