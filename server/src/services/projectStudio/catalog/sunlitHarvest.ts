/**
 * Project 1: "Thung Lũng Mùa Màng" (Sunlit Harvest Valley)
 *
 * 10 progressive, story-driven stages covering basic-to-intermediate algorithms:
 *   1. `for` loop (linear traversal & harvesting)
 *   2. `for` + `if / else` (branching on cell kind & state)
 *   3. 1D array + running sum + max + `mark()` flag
 *   4. Prefix sum (`pref[i+1] = pref[i] + a[i]`) — range queries `[L, R]` & best window length `K`
 *   5. Marking / frequency arrays (`seen[]` & `cnt[]`) — unique collection & mode
 *   6. 2D grid harvest (`7×5`) — combining loops, branching, 2D array, marking bonus & ranked Replay
 *   7. Cost-aware 2D pathing (`5×4`) — avoiding rocks (`cell_blocked`) & mud (`cell_cost == 2`)
 *   8. Weather & mutation priority (`5×4`) — thawing `frozen`, hunting `shocked` & `starlight`
 *   9. Machine AOE pipeline (`5×5`) — `+` cross detection for `may_tuoi()` & pairs for `may_gat()`
 *  10. Giant Pumpkin Arena (`6×6`, ranked Replay) — 2×2 cluster detection, thaw & 5-species collection
 *
 * Every stage is pure data consumed by `gridHarvestRuleSet` + the generic client `GridWorldStage`.
 */

import type { GridHarvestCaseConfig, GridHarvestCellSpec } from "../rules/gridHarvest";
import type { ApiDocItem, ProjectDef } from "../types";

const CROP_NAMES = ["", "Lúa vàng", "Dâu đỏ", "Bí ngô", "Việt quất", "Nấm sao"] as const;

function crop(
  variant: number,
  value: number,
  state: "ripe" | "dry" | "frozen" = "ripe",
  terrain = "soil",
  extra?: { mutation?: string; cost?: number },
): GridHarvestCellSpec {
  return { terrain, kind: "crop", variant, state, value, ...(extra ?? {}) };
}
function mud(): GridHarvestCellSpec {
  return { terrain: "wet", kind: "", variant: 0, state: "", value: 0, cost: 2 };
}
function weed(terrain = "soil"): GridHarvestCellSpec {
  return { terrain, kind: "weed", variant: 0, state: "", value: 0 };
}
function rock(terrain = "grass"): GridHarvestCellSpec {
  return { terrain, kind: "rock", variant: 0, state: "", value: 0, blocked: true };
}
function empty(terrain = "soil"): GridHarvestCellSpec {
  return { terrain, kind: "", variant: 0, state: "", value: 0 };
}

function rowFromVals(vals: number[], variants?: number[]): GridHarvestCellSpec[][] {
  return [
    vals.map((v, i) => {
      const vr = variants ? variants[i] : ((i % 5) + 1);
      return crop(vr, v, "ripe");
    }),
  ];
}

const API_BASIC_MOVE: ApiDocItem[] = [
  { sigPy: "grid_w()", sigCpp: "grid_w()", desc: "Số cột (chiều rộng) của mảnh vườn.", category: "read" },
  { sigPy: "my_x(), my_y()", sigCpp: "my_x(), my_y()", desc: "Tọa độ cột / hàng hiện tại của Mochi (bắt đầu từ 0).", category: "read" },
  { sigPy: "move_right()", sigCpp: "move_right()", desc: "Đi sang phải 1 ô (còn có move_left, move_up, move_down).", category: "move" },
  { sigPy: "harvest()", sigCpp: "harvest()", desc: "Thu hoạch cây đang chín ở ô hiện tại.", category: "act" },
  { sigPy: "say(text)", sigCpp: "say(text)", desc: "Hiện bong bóng thoại vui trên đầu Mochi.", category: "visual" },
];

const API_CARE: ApiDocItem[] = [
  ...API_BASIC_MOVE,
  { sigPy: "cell_kind(x, y)", sigCpp: "cell_kind(x, y)", desc: 'Loại vật thể ở ô: "crop", "weed", "rock", hoặc "".', category: "read" },
  { sigPy: "cell_state(x, y)", sigCpp: "cell_state(x, y)", desc: 'Trạng thái cây: "ripe" (chín), "dry" (khô), hoặc "".', category: "read" },
  { sigPy: "water()", sigCpp: "water()", desc: "Tưới nước cho mầm khô ở ô hiện tại (chín ngay +5 điểm).", category: "act" },
  { sigPy: "clear()", sigCpp: "clear()", desc: "Nhổ sạch cỏ dại ở ô hiện tại (+5 điểm).", category: "act" },
];

const API_ARRAY: ApiDocItem[] = [
  { sigPy: "grid_w()", sigCpp: "grid_w()", desc: "Số lượng ô N trên luống.", category: "read" },
  { sigPy: "get_k()", sigCpp: "get_k()", desc: "Ngưỡng / tham số K của màn chơi.", category: "read" },
  { sigPy: "get_values()", sigCpp: "get_values()", desc: "Lấy mảng 1D sản lượng từng ô (0..N-1).", category: "read" },
  { sigPy: "move_right(), harvest()", sigCpp: "move_right(), harvest()", desc: "Di chuyển sang phải và thu hoạch ô hiện tại.", category: "move" },
  { sigPy: "mark(x, 0, 'gold')", sigCpp: 'mark(x, 0, "gold")', desc: 'Cắm cờ vàng (hoặc "sky") đánh dấu ô (x, 0).', category: "visual" },
  { sigPy: "watch('tong', tong)", sigCpp: 'watch("tong", tong)', desc: "Hiện biến/mảng trực tiếp trên Sổ theo dõi.", category: "visual" },
  { sigPy: "submit_num(val)", sigCpp: "submit_num(val)", desc: "Gửi đáp án số nguyên để chấm điểm.", category: "submit" },
];

const API_PREFIX: ApiDocItem[] = [
  { sigPy: "grid_w(), get_k()", sigCpp: "grid_w(), get_k()", desc: "Độ dài mảng N và độ dài đoạn vàng K.", category: "read" },
  { sigPy: "get_values()", sigCpp: "get_values()", desc: "Mảng 1D sản lượng a[0..N-1].", category: "read" },
  { sigPy: "query_count()", sigCpp: "query_count()", desc: "Số đơn hàng truy vấn Q.", category: "read" },
  { sigPy: "query_l(i), query_r(i)", sigCpp: "query_l(i), query_r(i)", desc: "Chỉ số đầu L và cuối R (0-indexed, tính cả 2 đầu) của truy vấn thứ i.", category: "read" },
  { sigPy: "go_to(x, 0)", sigCpp: "go_to(x, 0)", desc: "Di chuyển Mochi nhanh tới ô x để trình diễn.", category: "move" },
  { sigPy: "highlight_range(l, r, 'gold', label)", sigCpp: 'highlight_range(l, r, "gold", label)', desc: "Khoanh sáng đoạn [l..r] trên mặt vườn.", category: "visual" },
  { sigPy: "watch('pref', pref)", sigCpp: 'watch("pref", pref)', desc: "Hiển thị mảng cộng dồn pref[] theo từng bước.", category: "visual" },
  { sigPy: "submit_list(ans)", sigCpp: "submit_list(ans)", desc: "Gửi danh sách đáp án của Q truy vấn.", category: "submit" },
  { sigPy: "submit_range(l, r)", sigCpp: "submit_range(l, r)", desc: "Gửi đoạn [l, r] dài K có tổng lớn nhất.", category: "submit" },
];

const API_MARK: ApiDocItem[] = [
  { sigPy: "grid_w()", sigCpp: "grid_w()", desc: "Số ô N trên luống.", category: "read" },
  { sigPy: "get_types()", sigCpp: "get_types()", desc: "Mảng mã loại cây t[0..N-1] (1..5).", category: "read" },
  { sigPy: "cell_type(x, 0)", sigCpp: "cell_type(x, 0)", desc: "Mã loại cây ở ô (x, 0): 1=Lúa, 2=Dâu, 3=Bí, 4=Việt quất, 5=Nấm sao.", category: "read" },
  { sigPy: "move_right(), harvest()", sigCpp: "move_right(), harvest()", desc: "Đi sang phải và thu hoạch (chỉ hái mỗi loại 1 lần!).", category: "move" },
  { sigPy: "mark(x, 0, 'sky')", sigCpp: 'mark(x, 0, "sky")', desc: "Cắm cờ đánh dấu ô trên vườn.", category: "visual" },
  { sigPy: "watch('cnt', cnt)", sigCpp: 'watch("cnt", cnt)', desc: "Hiển thị mảng tần suất cnt[] trên Sổ theo dõi.", category: "visual" },
  { sigPy: "submit_num(best_type)", sigCpp: "submit_num(best_type)", desc: "Gửi mã loại (1..5) xuất hiện nhiều nhất.", category: "submit" },
];

const API_2D: ApiDocItem[] = [
  { sigPy: "grid_w(), grid_h()", sigCpp: "grid_w(), grid_h()", desc: "Chiều rộng W và chiều cao H của khu vườn 2D.", category: "read" },
  { sigPy: "my_x(), my_y(), get_energy()", sigCpp: "my_x(), my_y(), get_energy()", desc: "Vị trí hiện tại và năng lượng còn lại.", category: "read" },
  { sigPy: "cell_kind/state/type/value(x, y)", sigCpp: "cell_kind/state/type/value(x, y)", desc: "Đọc thông tin bất kỳ ô (x, y) nào trên bản đồ.", category: "read" },
  { sigPy: "cell_blocked(x, y)", sigCpp: "cell_blocked(x, y)", desc: "Trả về True/true nếu ô (x, y) là tảng đá chắn đường.", category: "read" },
  { sigPy: "move_right/left/up/down()", sigCpp: "move_right/left/up/down()", desc: "Đi 1 ô theo 4 hướng (tốn 1 năng lượng).", category: "move" },
  { sigPy: "harvest(), water(), clear()", sigCpp: "harvest(), water(), clear()", desc: "Hái cây chín / tưới mầm khô (+5, thành chín) / nhổ cỏ (+5). Mỗi lệnh tốn 1 năng lượng.", category: "act" },
  { sigPy: "mark(x, y, 'gold')", sigCpp: 'mark(x, y, "gold")', desc: "Cắm cờ đánh dấu ô (tốn 0 năng lượng).", category: "visual" },
  { sigPy: "watch(name, val)", sigCpp: "watch(name, val)", desc: "Theo dõi biến hoặc mảng (tốn 0 năng lượng).", category: "visual" },
];

const API_MUD_DODGE: ApiDocItem[] = [
  { sigPy: "grid_w(), grid_h()", sigCpp: "grid_w(), grid_h()", desc: "Kích thước bản đồ 2D (5×4).", category: "read" },
  { sigPy: "my_x(), my_y(), get_energy()", sigCpp: "my_x(), my_y(), get_energy()", desc: "Vị trí hiện tại của Mochi và năng lượng còn lại.", category: "read" },
  { sigPy: "cell_kind(x, y), cell_state(x, y)", sigCpp: "cell_kind(x, y), cell_state(x, y)", desc: 'Kiểm tra ô có phải "crop" đang "ripe" hay không.', category: "read" },
  { sigPy: "cell_blocked(x, y)", sigCpp: "cell_blocked(x, y)", desc: "Trả về True/true nếu ô (x, y) là tảng đá chắn đường hoặc ngoài bản đồ.", category: "read" },
  { sigPy: "cell_cost(x, y)", sigCpp: "cell_cost(x, y)", desc: "Năng lượng tốn để bước vào ô (x, y): đất khô = 1, bùn lầy = 2!", category: "read" },
  { sigPy: "move_right/left/up/down()", sigCpp: "move_right/left/up/down()", desc: "Đi 1 ô theo 4 hướng (tốn cell_cost của ô đích).", category: "move" },
  { sigPy: "harvest()", sigCpp: "harvest()", desc: "Thu hoạch cây chín tại ô hiện tại (tốn 1 năng lượng).", category: "act" },
  { sigPy: "mark(x, y, 'sky')", sigCpp: 'mark(x, y, "sky")', desc: "Cắm cờ đánh dấu đường đi trên bản đồ (0 năng lượng).", category: "visual" },
];

const API_WEATHER_COMBO: ApiDocItem[] = [
  { sigPy: "grid_w(), grid_h()", sigCpp: "grid_w(), grid_h()", desc: "Kích thước bản đồ 2D (5×4).", category: "read" },
  { sigPy: "my_x(), my_y(), get_energy()", sigCpp: "my_x(), my_y(), get_energy()", desc: "Tọa độ hiện tại và năng lượng còn lại.", category: "read" },
  { sigPy: "get_weather()", sigCpp: "get_weather()", desc: 'Đọc thời tiết hiện tại: "storm", "frost", "starfall"...', category: "read" },
  { sigPy: "cell_state(x, y), cell_value(x, y)", sigCpp: "cell_state(x, y), cell_value(x, y)", desc: 'Trạng thái ("ripe", "frozen") và điểm giá trị của cây.', category: "read" },
  { sigPy: "cell_mutation(x, y)", sigCpp: "cell_mutation(x, y)", desc: 'Đột biến của cây: "starlight", "shocked", "frozen", hoặc "".', category: "read" },
  { sigPy: "cell_blocked(x, y)", sigCpp: "cell_blocked(x, y)", desc: "Kiểm tra ô có tảng đá chắn đường hay không.", category: "read" },
  { sigPy: "move_right/left/up/down()", sigCpp: "move_right/left/up/down()", desc: "Di chuyển 1 ô theo 4 hướng (tốn 1 năng lượng).", category: "move" },
  { sigPy: "water(), harvest()", sigCpp: "water(), harvest()", desc: 'Gặp cây "frozen" PHẢI gọi water() (+5, rã đông) trước rồi mới harvest()!', category: "act" },
  { sigPy: "mark(x, y, 'gold')", sigCpp: 'mark(x, y, "gold")', desc: "Cắm cờ vàng đánh dấu cây đột biến quý (0 năng lượng).", category: "visual" },
];

const API_MACHINES: ApiDocItem[] = [
  { sigPy: "grid_w(), grid_h()", sigCpp: "grid_w(), grid_h()", desc: "Kích thước khu vườn 2D (5×5).", category: "read" },
  { sigPy: "my_x(), my_y(), get_energy()", sigCpp: "my_x(), my_y(), get_energy()", desc: "Vị trí hiện tại và năng lượng còn lại.", category: "read" },
  { sigPy: "cell_kind(x, y), cell_state(x, y)", sigCpp: "cell_kind(x, y), cell_state(x, y)", desc: 'Đọc loại ô ("crop") và trạng thái ("dry" / "ripe").', category: "read" },
  { sigPy: "cell_value(x, y)", sigCpp: "cell_value(x, y)", desc: "Điểm giá trị của cây ở ô (x, y).", category: "read" },
  { sigPy: 'machine_level("sprinkler")', sigCpp: 'machine_level("sprinkler")', desc: 'Đọc cấp máy được trang bị ("sprinkler"=2, "harvester"=3, "planter"=2).', category: "read" },
  { sigPy: "move_right/left/up/down()", sigCpp: "move_right/left/up/down()", desc: "Đi 1 ô theo 4 hướng (tốn 1 năng lượng).", category: "move" },
  { sigPy: "may_tuoi()", sigCpp: "may_tuoi()", desc: "Máy Phun Sương Lv.2: tưới 5 ô hình dấu + quanh Mochi chỉ tốn 1 sức!", category: "act" },
  { sigPy: "may_gat()", sigCpp: "may_gat()", desc: "Máy Gặt Lv.3: gặt liền 2 ô ngang (x, y) và (x+1, y) chỉ tốn 1 sức!", category: "act" },
  { sigPy: "mark(x, y, 'sky')", sigCpp: 'mark(x, y, "sky")', desc: "Cắm cờ đánh dấu tâm dấu + hoặc cặp cây chín (0 sức).", category: "visual" },
];

const API_GIANT_CLUSTER: ApiDocItem[] = [
  ...API_2D,
  { sigPy: "cell_mutation(x, y)", sigCpp: "cell_mutation(x, y)", desc: 'Đọc đột biến của cây (ví dụ "frozen" trên Nấm sao băng).', category: "read" },
];

export const sunlitHarvestProject: ProjectDef<GridHarvestCaseConfig> = {
  id: "sunlit-harvest",
  slug: "sunlit-harvest",
  title: "Thung Lũng Mùa Màng",
  tagline: "Lập trình Mochi chăm vườn, cộng dồn đoạn luống vàng, né bùn đá, săn đột biến, vận hành siêu máy và tranh tài BXH Replay.",
  description:
    "Mười màn chơi nối tiếp từ cơ bản đến trung cấp giúp bạn làm chủ `for`, `if/else`, mảng 1D/2D, mảng cộng dồn (Prefix Sum), mảng đánh dấu, tìm đường tránh bùn đá, ưu tiên đột biến, tối ưu siêu máy và săn cụm Bí Khổng Lồ 2×2. Viết bằng Python hoặc C++, hệ thống chấm tự động cả bản đồ ẩn.",
  worldKind: "grid",
  ruleSetId: "grid-harvest",
  themePackId: "sunlit-harvest",
  difficulty: "beginner",
  concepts: ["for", "if / else", "Mảng", "Cộng dồn", "Đánh dấu", "Tối ưu 2D", "Siêu Máy"],
  estimatedMinutes: 60,
  badgeText: "10 màn · Cơ bản → Trung cấp",
  coverImage: "/projects/sunlit-harvest/cover.webp",
  order: 1,
  stages: [
    // ── STAGE 1: FOR LOOP ──
    {
      id: "stage-1-for-row",
      index: 1,
      title: "Luống Lúa Đầu Tiên",
      subtitle: "Dùng vòng lặp for gặt trọn hàng lúa chín",
      concepts: ["for", "grid_w()"],
      difficultyTier: "basic",
      goalText:
        "Bình minh đã lên! Mochi đang đứng ở ô đầu tiên `(0, 0)` của một luống lúa vàng chín rộ. Hãy dùng vòng lặp `for` đi hết `grid_w()` ô và thu hoạch sạch mọi bó lúa.",
      rules: [
        "Ở mỗi ô, gọi `harvest()` rồi mới `move_right()` (nhớ đừng đi quá ô cuối kẻo đụng mép vườn!).",
        "Đừng viết cứng số 6 — bản đồ ẩn có số ô khác nhau, hãy dùng `grid_w()`.",
        "Đạt 3 sao khi không có bước đi nhầm / chạm mép.",
      ],
      hints: [
        "Lưu `n = grid_w()` vào một biến rồi lặp `i` từ `0` đến `n - 1`.",
        "Trong vòng lặp: gọi `harvest()`, sau đó kiểm tra `if i < n - 1:` mới gọi `move_right()`.",
        "Hoặc trong C++: `for (int i = 0; i < n; i++) { harvest(); if (i + 1 < n) move_right(); }`.",
      ],
      apiDocs: API_BASIC_MOVE,
      maxCommands: 120,
      rewardXp: 15,
      rewardTokens: 4,
      starterPython: `# Màn 1: Dùng vòng lặp for thu hoạch hết luống lúa!
n = grid_w()
say("Bắt đầu gặt thôi!")

for i in range(n):
    # Viết lệnh thu hoạch và sang phải (chú ý ô cuối cùng)
    pass
`,
      starterCpp: `// Màn 1: Dùng vòng lặp for thu hoạch hết luống lúa!
using namespace std;

int main() {
    int n = grid_w();
    say("Bat dau gat thoi!");

    for (int i = 0; i < n; i++) {
        // Viết lệnh harvest() và move_right() (chú ý ô cuối cùng)
    }
    return 0;
}
`,
      cases: [
        {
          id: "vis",
          label: "Vườn mẫu (6 ô)",
          hidden: false,
          config: {
            width: 6,
            height: 1,
            startX: 0,
            startY: 0,
            energy: -1,
            cells: [[crop(1, 10), crop(1, 10), crop(1, 10), crop(1, 10), crop(1, 10), crop(1, 10)]],
            display: { showCoords: true, showValues: false, showSpecies: false, showEnergy: false },
            objectives: { harvestAllRipe: true, threeStarMaxSteps: 11 },
          },
        },
        {
          id: "hid-1",
          label: "Test ẩn #1 (4 ô)",
          hidden: true,
          config: {
            width: 4,
            height: 1,
            startX: 0,
            startY: 0,
            energy: -1,
            cells: [[crop(1, 10), crop(1, 10), crop(1, 10), crop(1, 10)]],
            objectives: { harvestAllRipe: true, threeStarMaxSteps: 7 },
          },
        },
        {
          id: "hid-2",
          label: "Test ẩn #2 (9 ô)",
          hidden: true,
          config: {
            width: 9,
            height: 1,
            startX: 0,
            startY: 0,
            energy: -1,
            cells: [Array.from({ length: 9 }, () => crop(1, 10))],
            objectives: { harvestAllRipe: true, threeStarMaxSteps: 17 },
          },
        },
      ],
    },

    // ── STAGE 2: FOR + IF / ELSE ──
    {
      id: "stage-2-if-care",
      index: 2,
      title: "Chăm Vườn Thông Minh",
      subtitle: "Rẽ nhánh if / else theo trạng thái từng ô",
      concepts: ["for", "if / else", "cell_kind()", "cell_state()"],
      difficultyTier: "basic",
      goalText:
        "Sau cơn gió đêm, các ô trên luống có trạng thái khác nhau. Hãy đi dọc luống và ra quyết định đúng ở từng ô: **cây chín** thì gặt, **mầm khô** thì tưới, **cỏ dại** thì nhổ, **đất trống** thì bỏ qua.",
      rules: [
        '`cell_kind(i, 0) == "weed"` → gọi `clear()`.',
        '`cell_kind(i, 0) == "crop"` và `cell_state(i, 0) == "ripe"` → gọi `harvest()`.',
        '`cell_kind(i, 0) == "crop"` và `cell_state(i, 0) == "dry"` → gọi `water()` (không cần hái sau khi tưới).',
        "Không gọi sai thao tác để đạt trọn 3 sao!",
      ],
      hints: [
        "Đọc `kind = cell_kind(i, 0)` và `state = cell_state(i, 0)` ngay đầu mỗi lượt lặp.",
        "Kiểm tra `weed` trước, hoặc kiểm tra `crop` rồi lồng `if state == 'ripe'` / `elif state == 'dry'`.",
        "Đất trống có `kind == ''` nên không cần nhánh hành động — cứ chuyển sang ô tiếp theo.",
      ],
      apiDocs: API_CARE,
      maxCommands: 160,
      rewardXp: 20,
      rewardTokens: 5,
      starterPython: `# Màn 2: Kiểm tra từng ô và xử lý đúng bằng if / elif
n = grid_w()

for i in range(n):
    kind = cell_kind(i, 0)
    state = cell_state(i, 0)
    # TODO: Nếu weed -> clear(), nếu crop ripe -> harvest(), nếu crop dry -> water()

    if i + 1 < n:
        move_right()
`,
      starterCpp: `// Màn 2: Kiểm tra từng ô và xử lý đúng bằng if / else if
using namespace std;

int main() {
    int n = grid_w();

    for (int i = 0; i < n; i++) {
        string kind = cell_kind(i, 0);
        string state = cell_state(i, 0);
        // TODO: Nếu "weed" -> clear(), "crop" + "ripe" -> harvest(), "crop" + "dry" -> water()

        if (i + 1 < n) move_right();
    }
    return 0;
}
`,
      cases: [
        {
          id: "vis",
          label: "Vườn mẫu (8 ô)",
          hidden: false,
          config: {
            width: 8,
            height: 1,
            startX: 0,
            startY: 0,
            energy: -1,
            cells: [[crop(2, 12, "ripe"), crop(2, 12, "dry"), weed(), empty(), crop(3, 15, "ripe"), crop(1, 10, "dry"), weed(), crop(4, 14, "ripe")]],
            display: { showCoords: true, showValues: false, showSpecies: false, showEnergy: false },
            objectives: { harvestAllRipe: true, waterAllDry: true, clearAllWeeds: true },
          },
        },
        {
          id: "hid-1",
          label: "Test ẩn #1 (6 ô)",
          hidden: true,
          config: {
            width: 6,
            height: 1,
            startX: 0,
            startY: 0,
            energy: -1,
            cells: [[weed(), empty(), crop(1, 10, "dry"), crop(2, 12, "ripe"), empty(), weed()]],
            objectives: { harvestAllRipe: true, waterAllDry: true, clearAllWeeds: true },
          },
        },
        {
          id: "hid-2",
          label: "Test ẩn #2 (10 ô)",
          hidden: true,
          config: {
            width: 10,
            height: 1,
            startX: 0,
            startY: 0,
            energy: -1,
            cells: [[crop(3, 15, "dry"), crop(3, 15, "ripe"), weed(), crop(4, 14, "dry"), crop(1, 10, "ripe"), empty(), weed(), crop(5, 20, "ripe"), crop(2, 12, "dry"), empty()]],
            objectives: { harvestAllRipe: true, waterAllDry: true, clearAllWeeds: true },
          },
        },
      ],
    },

    // ── STAGE 3: 1D ARRAY + RUNNING SUM + MAX + MARK ──
    {
      id: "stage-3-array-sum",
      index: 3,
      title: "Đếm Mùa & Tìm Quả Vàng",
      subtitle: "Đọc mảng 1D, lọc >= K, cộng dồn tổng & tìm max",
      concepts: ["Mảng 1D", "Cộng dồn biến", "Tìm max", "mark()"],
      difficultyTier: "basic",
      goalText:
        "Thương lái chỉ thu mua các ô có sản lượng **từ `K = get_k()` trở lên**. Hãy lưu sản lượng cả luống vào mảng `a = get_values()`, vừa đi vừa **chỉ thu hoạch các ô `a[i] >= K`**, cộng dồn tổng sản lượng đã gặt vào biến `tong`, **cắm cờ vàng** vào ô lớn nhất, và gửi `tong`.",
      rules: [
        "CHỈ gọi `harvest()` tại các ô có `a[i] >= K` (hái ô nhỏ hơn `K` sẽ bị tính sai!).",
        "Gọi `mark(best_x, 0, 'gold')` ở ô có `a[i]` lớn nhất (nếu bằng nhau lấy ô bên trái đầu tiên).",
        "Gọi `submit_num(tong)` để báo tổng sản lượng đã thu hoạch.",
        "Mẹo: gọi `watch('tong', tong)` sau mỗi lần gặt để thấy tổng tăng trực tiếp!",
      ],
      hints: [
        "Khởi tạo `tong = 0` và `best_x = 0` trước vòng lặp `for`.",
        "Trong vòng lặp `i` từ `0` đến `n - 1`: nếu `a[i] > a[best_x]` thì cập nhật `best_x = i`.",
        "Nếu `a[i] >= k`: gọi `harvest()` và `tong += a[i]`. Hết vòng lặp nhớ gọi `mark(best_x, 0, 'gold')` và `submit_num(tong)`.",
      ],
      apiDocs: API_ARRAY,
      maxCommands: 180,
      rewardXp: 25,
      rewardTokens: 6,
      starterPython: `# Màn 3: Mảng 1D + lọc >= K + cộng dồn tổng + tìm vị trí max
n = grid_w()
k = get_k()
a = get_values()
watch("a", a)

tong = 0
best_x = 0

for i in range(n):
    # TODO: cập nhật best_x nếu a[i] lớn hơn a[best_x]
    # TODO: nếu a[i] >= k thì harvest(), cộng vào tong, watch("tong", tong)
    if i + 1 < n:
        move_right()

# TODO: mark(best_x, 0, "gold") và submit_num(tong)
`,
      starterCpp: `// Màn 3: Mảng 1D + lọc >= K + cộng dồn tổng + tìm vị trí max
using namespace std;

int main() {
    int n = grid_w();
    int k = get_k();
    vector<int> a = get_values();
    watch("a", a);

    int tong = 0;
    int best_x = 0;

    for (int i = 0; i < n; i++) {
        // TODO: cập nhật best_x, lọc a[i] >= k -> harvest(), tong += a[i]
        if (i + 1 < n) move_right();
    }

    // TODO: mark(best_x, 0, "gold") và submit_num(tong)
    return 0;
}
`,
      cases: [
        {
          id: "vis",
          label: "Vườn mẫu (8 ô, K=12)",
          hidden: false,
          config: {
            width: 8,
            height: 1,
            startX: 0,
            startY: 0,
            energy: -1,
            paramK: 12,
            cells: rowFromVals([7, 15, 9, 24, 12, 5, 19, 11], [1, 2, 1, 5, 3, 1, 4, 2]),
            display: { showCoords: true, showValues: true, showSpecies: false, showEnergy: false },
            objectives: { harvestOnlyAtLeastK: true, submitHarvestedSum: true, markMaxValueCell: true },
          },
        },
        {
          id: "hid-1",
          label: "Test ẩn #1 (K=15)",
          hidden: true,
          config: {
            width: 7,
            height: 1,
            startX: 0,
            startY: 0,
            energy: -1,
            paramK: 15,
            cells: rowFromVals([20, 14, 15, 3, 20, 16, 8]),
            objectives: { harvestOnlyAtLeastK: true, submitHarvestedSum: true, markMaxValueCell: true },
          },
        },
        {
          id: "hid-2",
          label: "Test ẩn #2 (K=10)",
          hidden: true,
          config: {
            width: 9,
            height: 1,
            startX: 0,
            startY: 0,
            energy: -1,
            paramK: 10,
            cells: rowFromVals([4, 9, 10, 10, 28, 7, 13, 11, 2]),
            objectives: { harvestOnlyAtLeastK: true, submitHarvestedSum: true, markMaxValueCell: true },
          },
        },
      ],
    },

    // ── STAGE 4: PREFIX SUM (MẢNG CỘNG DỒN) ──
    {
      id: "stage-4-prefix-sum",
      index: 4,
      title: "Đoạn Luống Vàng",
      subtitle: "Mảng cộng dồn (Prefix Sum) — truy vấn [L, R] & đoạn dài K",
      concepts: ["Mảng cộng dồn", "Prefix Sum", "Cửa sổ dài K", "Truy vấn [L, R]"],
      difficultyTier: "intermediate",
      goalText:
        "Tiệm bánh gửi `Q` đơn hàng hỏi **tổng sản lượng trên đoạn `[L, R]`**, đồng thời muốn thuê **đúng `K` ô liên tiếp** có tổng sản lượng lớn nhất. Hãy dựng mảng cộng dồn `pref` kích thước `N + 1` để trả lời nhanh mọi truy vấn trong `O(1)`!",
      rules: [
        "Công thức chuẩn: `pref[0] = 0`, `pref[i + 1] = pref[i] + a[i]` với `i = 0..N-1`.",
        "Tổng đoạn `[L, R]` (0-indexed, tính cả 2 đầu) = `pref[R + 1] - pref[L]`.",
        "Gọi `submit_list(ans)` chứa đúng `Q` tổng theo thứ tự từ `0` đến `Q - 1`.",
        "Gọi `submit_range(best_l, best_r)` với `best_r = best_l + K - 1` có tổng lớn nhất (hòa thì chọn `best_l` nhỏ hơn).",
        "Gọi `watch('pref', pref)` và `highlight_range(best_l, best_r, 'gold', 'Đoạn vàng')` để xem mảng cộng dồn và khung vàng tỏa sáng trên vườn!",
      ],
      hints: [
        "Mảng `pref` có `N + 1` phần tử (`pref = [0] * (n + 1)` hoặc `vector<int> pref(n + 1, 0)`).",
        "Với mỗi truy vấn `i`: `l = query_l(i)`, `r = query_r(i)`, tổng là `pref[r + 1] - pref[l]`.",
        "Để tìm đoạn dài `K` tốt nhất: duyệt `l` từ `0` đến `n - k`, tính `s = pref[l + k] - pref[l]` và giữ `best_l` lớn nhất.",
      ],
      apiDocs: API_PREFIX,
      allowTeleport: true,
      maxCommands: 220,
      rewardXp: 35,
      rewardTokens: 8,
      starterPython: `# Màn 4: Mảng cộng dồn (Prefix Sum)
n = grid_w()
k = get_k()
a = get_values()
watch("a", a)

# 1) Dựng mảng cộng dồn pref dài n + 1
pref = [0] * (n + 1)
for i in range(n):
    pref[i + 1] = pref[i] + a[i]
watch("pref", pref)

# 2) Trả lời Q truy vấn tổng đoạn [L, R]
q = query_count()
ans = []
for i in range(q):
    l = query_l(i)
    r = query_r(i)
    # TODO: tính tổng đoạn [l, r] bằng pref và thêm vào ans
    highlight_range(l, r, "sky", f"Đơn #{i+1}")

# submit_list(ans)

# 3) Tìm đoạn liên tiếp dài K có tổng lớn nhất
best_l = 0
best_sum = -1
# TODO: duyệt l từ 0 đến n - k, dùng pref[l + k] - pref[l]

# highlight_range(best_l, best_l + k - 1, "gold", "Đoạn vàng")
# submit_range(best_l, best_l + k - 1)
`,
      starterCpp: `// Màn 4: Mảng cộng dồn (Prefix Sum)
using namespace std;

int main() {
    int n = grid_w();
    int k = get_k();
    vector<int> a = get_values();
    watch("a", a);

    // 1) Dựng mảng cộng dồn pref dài n + 1
    vector<int> pref(n + 1, 0);
    for (int i = 0; i < n; i++) {
        pref[i + 1] = pref[i] + a[i];
    }
    watch("pref", pref);

    // 2) Trả lời Q truy vấn tổng đoạn [L, R]
    int q = query_count();
    vector<int> ans;
    for (int i = 0; i < q; i++) {
        int l = query_l(i);
        int r = query_r(i);
        // TODO: ans.push_back(pref[r + 1] - pref[l]);
        highlight_range(l, r, "sky", "Don #" + to_string(i + 1));
    }
    // submit_list(ans);

    // 3) Tìm đoạn liên tiếp dài K có tổng lớn nhất
    int best_l = 0;
    int best_sum = -1;
    // TODO: duyệt l từ 0 đến n - k

    // highlight_range(best_l, best_l + k - 1, "gold", "Doan vang");
    // submit_range(best_l, best_l + k - 1);
    return 0;
}
`,
      cases: [
        {
          id: "vis",
          label: "Vườn mẫu (10 ô, K=3, 3 đơn)",
          hidden: false,
          config: {
            width: 10,
            height: 1,
            startX: 0,
            startY: 0,
            energy: -1,
            paramK: 3,
            cells: rowFromVals([6, 4, 15, 8, 19, 22, 7, 11, 14, 5], [1, 1, 2, 3, 4, 5, 1, 2, 3, 1]),
            queries: [
              [0, 2],
              [2, 5],
              [4, 8],
            ],
            display: { showCoords: true, showValues: true, showSpecies: false, showEnergy: false, showQueries: true },
            objectives: { submitQuerySums: true, submitBestWindowK: true },
          },
        },
        {
          id: "hid-1",
          label: "Test ẩn #1 (8 ô, K=2, 4 đơn)",
          hidden: true,
          config: {
            width: 8,
            height: 1,
            startX: 0,
            startY: 0,
            energy: -1,
            paramK: 2,
            cells: rowFromVals([10, 2, 18, 12, 15, 15, 9, 1]),
            queries: [
              [0, 0],
              [1, 3],
              [3, 7],
              [0, 7],
            ],
            objectives: { submitQuerySums: true, submitBestWindowK: true },
          },
        },
        {
          id: "hid-2",
          label: "Test ẩn #2 (12 ô, K=4, 4 đơn)",
          hidden: true,
          config: {
            width: 12,
            height: 1,
            startX: 0,
            startY: 0,
            energy: -1,
            paramK: 4,
            cells: rowFromVals([3, 9, 12, 6, 4, 20, 17, 19, 18, 5, 11, 10]),
            queries: [
              [0, 4],
              [5, 8],
              [8, 11],
              [2, 9],
            ],
            objectives: { submitQuerySums: true, submitBestWindowK: true },
          },
        },
      ],
    },

    // ── STAGE 5: MARKING / FREQUENCY ARRAY ──
    {
      id: "stage-5-frequency-mark",
      index: 5,
      title: "Sổ Kiểm Kho",
      subtitle: "Mảng đánh dấu seen[] & mảng tần suất cnt[]",
      concepts: ["Mảng đánh dấu", "seen[]", "cnt[]", "Tần suất"],
      difficultyTier: "intermediate",
      goalText:
        "Vườn có 5 loại nông sản (mã `#1` đến `#5`: Lúa vàng, Dâu đỏ, Bí ngô, Việt quất, Nấm sao). Hãy dùng **mảng đánh dấu `seen[6]`** để **chỉ hái mỗi loại đúng 1 mẫu** cho giỏ trưng bày (không hái trùng!), đồng thời dùng **mảng đếm `cnt[6]`** tìm loại xuất hiện **nhiều nhất**.",
      rules: [
        `Mã loại: 1 = ${CROP_NAMES[1]}, 2 = ${CROP_NAMES[2]}, 3 = ${CROP_NAMES[3]}, 4 = ${CROP_NAMES[4]}, 5 = ${CROP_NAMES[5]}.`,
        "Hái **đúng 1 ô** cho mỗi loại có mặt trên luống (nếu hái trùng loại đã có sẽ không đạt!).",
        "Đếm đủ số lần xuất hiện `cnt[t]` của từng loại (kể cả những ô không hái!).",
        "Gọi `submit_num(best_type)` là mã loại có `cnt[t]` lớn nhất (hòa thì chọn mã nhỏ hơn).",
      ],
      hints: [
        "Tạo `seen = [0] * 6` và `cnt = [0] * 6` (chỉ số 1..5 tương ứng 5 loại cây).",
        "Tại ô `i`: đọc `t = types[i]`, luôn tăng `cnt[t] += 1`. Sau đó `if seen[t] == 0: seen[t] = 1; harvest()`.",
        "Hết luống, duyệt `t` từ `1` đến `5` để tìm `best_type` có `cnt[t]` lớn nhất rồi gọi `submit_num(best_type)`.",
      ],
      apiDocs: API_MARK,
      maxCommands: 220,
      rewardXp: 35,
      rewardTokens: 8,
      starterPython: `# Màn 5: Mảng đánh dấu seen[] & mảng đếm tần suất cnt[]
n = grid_w()
types = get_types()

seen = [0] * 6
cnt = [0] * 6

for i in range(n):
    t = types[i]
    # TODO: tăng cnt[t] và chỉ harvest() nếu seen[t] == 0
    if i + 1 < n:
        move_right()

watch("cnt_1_5", cnt[1:])

# TODO: tìm mã loại (1..5) xuất hiện nhiều nhất rồi gọi submit_num(best_type)
`,
      starterCpp: `// Màn 5: Mảng đánh dấu seen[] & mảng đếm tần suất cnt[]
using namespace std;

int main() {
    int n = grid_w();
    vector<int> types = get_types();

    vector<int> seen(6, 0);
    vector<int> cnt(6, 0);

    for (int i = 0; i < n; i++) {
        int t = types[i];
        // TODO: tăng cnt[t], chỉ harvest() khi seen[t] == 0
        if (i + 1 < n) move_right();
    }

    watch("cnt", cnt);

    // TODO: tìm mã loại (1..5) có cnt[t] lớn nhất rồi submit_num(best_type)
    return 0;
}
`,
      cases: [
        {
          id: "vis",
          label: "Vườn mẫu (10 ô)",
          hidden: false,
          config: {
            width: 10,
            height: 1,
            startX: 0,
            startY: 0,
            energy: -1,
            cells: rowFromVals([10, 10, 10, 10, 10, 10, 10, 10, 10, 10], [2, 1, 2, 4, 3, 2, 5, 1, 2, 4]),
            display: {
              showCoords: true,
              showValues: false,
              showSpecies: true,
              showEnergy: false,
              showCollection: true,
              collectionTargetTypes: [1, 2, 3, 4, 5],
            },
            objectives: { harvestOneOfEachDistinct: true, noDuplicateHarvest: true, submitMostFrequentType: true },
          },
        },
        {
          id: "hid-1",
          label: "Test ẩn #1 (8 ô, hòa mã nhỏ hơn)",
          hidden: true,
          config: {
            width: 8,
            height: 1,
            startX: 0,
            startY: 0,
            energy: -1,
            cells: rowFromVals([10, 10, 10, 10, 10, 10, 10, 10], [4, 3, 1, 4, 3, 2, 5, 2]),
            objectives: { harvestOneOfEachDistinct: true, noDuplicateHarvest: true, submitMostFrequentType: true },
          },
        },
        {
          id: "hid-2",
          label: "Test ẩn #2 (11 ô, 4 loại)",
          hidden: true,
          config: {
            width: 11,
            height: 1,
            startX: 0,
            startY: 0,
            energy: -1,
            cells: rowFromVals(Array(11).fill(10), [5, 1, 5, 3, 5, 2, 1, 5, 3, 2, 1]),
            objectives: { harvestOneOfEachDistinct: true, noDuplicateHarvest: true, submitMostFrequentType: true },
          },
        },
      ],
    },

    // ── STAGE 6: 2D FESTIVAL (RANKED REPLAY!) ──
    {
      id: "stage-6-festival-2d",
      index: 6,
      title: "Ngày Hội Thu Hoạch 2D",
      subtitle: "Tổng hợp mảng 2D, đánh dấu đủ bộ & tranh tài BXH Replay!",
      concepts: ["Mảng 2D", "for lồng", "Đánh dấu", "Tối ưu năng lượng", "BXH Replay"],
      difficultyTier: "intermediate",
      goalText:
        "Chào mừng đến lễ hội! Trên khu vườn `7×5`, Mochi chỉ có **30 năng lượng**. Mỗi bước đi, hái, tưới hoặc nhổ cỏ đều tốn `1` năng lượng (tảng đá chặn đường). Hãy lập chiến thuật ghi **thật nhiều điểm** để lên **BXH Replay** cho cả lớp xem Mochi của bạn chạy!",
      rules: [
        "Cần đạt tối thiểu **100 điểm** để qua màn (1 sao), **170 điểm** (2 sao), **230 điểm** (3 sao).",
        "**Thưởng Bộ Sưu Tập (+60 điểm)**: thu hoạch đủ **cả 5 loại cây** (`#1..#5`) ít nhất 1 lần (dùng mảng đánh dấu để theo dõi!).",
        "Mầm khô khi gọi `water()` sẽ được `+5` và chín ngay (sau đó gọi `harvest()` để ăn thêm sản lượng!).",
        "Bấm **Nộp bài** để lưu kỷ lục & bản phát lại lên tab **BXH & Replay**.",
      ],
      hints: [
        "Dùng `my_x(), my_y()` và viết hàm nhỏ chọn bước đi tới ô cây chín có điểm cao hoặc loại chưa có (`seen[t] == 0`).",
        "Nhớ né tảng đá bằng `not cell_blocked(nx, ny)` và luôn kiểm tra `get_energy() > 0`.",
        "Thưởng +60 điểm khi gom đủ 5 loại rất lời! Ưu tiên gom sớm 1 quả mỗi loại (`seen[1..5]`) rồi mới hái các ô `25–30` điểm gần đó.",
      ],
      apiDocs: API_2D,
      maxCommands: 300,
      rewardXp: 50,
      rewardTokens: 12,
      ranked: true,
      starterPython: `# Màn 6 (BXH Replay): 30 năng lượng — gom đủ 5 loại thưởng +60 điểm!
# Code mẫu chỉ gặt 2 ô đầu (32 điểm). Hãy cải tiến để phá kỷ lục!
say("Vào hội thôi!")
move_right()
harvest()
move_right()
harvest()
`,
      starterCpp: `// Màn 6 (BXH Replay): 30 năng lượng — gom đủ 5 loại thưởng +60 điểm!
// Code mẫu chỉ gặt 2 ô đầu (32 điểm). Hãy cải tiến để phá kỷ lục!
using namespace std;

int main() {
    say("Vao hoi thoi!");
    move_right();
    harvest();
    move_right();
    harvest();
    return 0;
}
`,
      cases: [
        {
          id: "vis",
          label: "Thung lũng Lễ Hội (7×5)",
          hidden: false,
          config: {
            width: 7,
            height: 5,
            startX: 0,
            startY: 0,
            energy: 30,
            cells: [
              [empty("path"), crop(1, 14), crop(2, 18), rock(), crop(5, 30), crop(3, 20), crop(4, 16)],
              [crop(2, 12), weed(), crop(3, 22), crop(1, 15), crop(4, 24), rock(), crop(5, 28, "dry")],
              [crop(1, 10), crop(4, 20), empty("path"), crop(5, 26), empty("path"), crop(2, 22), crop(3, 18)],
              [rock(), crop(3, 16), crop(2, 24, "dry"), rock(), crop(1, 18), crop(5, 30), crop(1, 12)],
              [crop(5, 28), crop(1, 15), crop(4, 22), crop(3, 20), weed(), crop(4, 25), crop(2, 26)],
            ],
            display: {
              showCoords: true,
              showValues: true,
              showSpecies: true,
              showEnergy: true,
              showCollection: true,
              collectionTargetTypes: [1, 2, 3, 4, 5],
            },
            objectives: {
              minScore: 100,
              collectionBonus: { types: [1, 2, 3, 4, 5], bonus: 60 },
              starThresholds: { two: 170, three: 230 },
            },
          },
        },
        {
          id: "hid-1",
          label: "Bản đồ Lễ Hội Ẩn (7×5)",
          hidden: true,
          config: {
            width: 7,
            height: 5,
            startX: 0,
            startY: 0,
            energy: 30,
            cells: [
              [empty("path"), rock(), empty("path"), crop(1, 15), crop(5, 30), crop(2, 24, "dry"), crop(3, 18)],
              [empty("path"), rock(), crop(5, 28), weed(), crop(3, 20), rock(), crop(4, 20)],
              [crop(3, 22), weed(), empty("path"), crop(2, 20), empty("path"), crop(5, 26), crop(1, 12)],
              [crop(5, 28, "dry"), crop(4, 24), crop(1, 18), crop(3, 16), crop(4, 25), crop(1, 15), rock()],
              [crop(2, 26), crop(3, 20), crop(5, 30), crop(1, 14), crop(2, 22), crop(4, 16), crop(5, 28)],
            ],
            display: {
              showCoords: true,
              showValues: true,
              showSpecies: true,
              showEnergy: true,
              showCollection: true,
              collectionTargetTypes: [1, 2, 3, 4, 5],
            },
            objectives: {
              minScore: 100,
              collectionBonus: { types: [1, 2, 3, 4, 5], bonus: 60 },
              starThresholds: { two: 170, three: 230 },
            },
          },
        },
      ],
    },

    // ── STAGE 7: COST-AWARE 2D PATHING (MUD & ROCKS) ──
    {
      id: "stage-7-zigzag-dodge",
      index: 7,
      title: "Đường Tránh Bùn & Đá",
      subtitle: "Tìm đường ngắn nhất theo chi phí năng lượng trên lưới 5×4",
      concepts: ["Mảng 2D", "cell_cost()", "cell_blocked()", "Tìm đường tốn ít sức"],
      difficultyTier: "intermediate",
      goalText:
        "Cơn mưa đêm biến nhiều ô trên vườn `5×4` thành **bùn lầy** (`cell_cost(x, y) == 2`) xen lẫn các tảng đá chắn đường (`cell_blocked(x, y)`). Năng lượng rất sít sao! Hãy tìm đường khô ráo (`cost == 1`) vòng qua đá và bùn để **thu hoạch sạch mọi cây chín**.",
      rules: [
        "Mỗi bước lên đất khô tốn `1` sức, bước lên ô bùn ướt tốn **`2` sức**, gọi `harvest()` tốn `1` sức.",
        "Đọc `cell_blocked(x, y)` để né đá (đụng đá sẽ bị tính lỗi và mất 3 sao).",
        "Đọc `cell_cost(x, y)` để chọn lộ trình tốn ít năng lượng nhất tới từng ô cây chín.",
        "Bản đồ ẩn thay đổi vị trí bùn, đá và cây — không đi cứng theo tọa độ cố định!",
      ],
      hints: [
        "Từ vị trí `(my_x(), my_y())`, dùng mảng 2D `dist[y][x]` tìm đường tốn ít năng lượng nhất (Dijkstra đơn giản trên lưới 5×4) tới mọi ô chưa bị đá chặn.",
        "Mỗi lượt, chọn ô cây chín (`cell_kind == 'crop' and cell_state == 'ripe'`) có `dist[y][x]` nhỏ nhất, lần ngược mảng `parent` rồi đi từng bước tới đó và gọi `harvest()`.",
        "Mẹo: nếu không bước vào bùn (`cost == 2`), bạn sẽ tiết kiệm được 3–4 năng lượng so với đi thẳng qua hàng bùn!",
      ],
      apiDocs: API_MUD_DODGE,
      maxCommands: 240,
      rewardXp: 40,
      rewardTokens: 10,
      starterPython: `# Màn 7: Tìm đường tránh đá & bùn lầy (cell_cost == 2)!
w, h = grid_w(), grid_h()
say("Xem bản đồ bùn trước đã!")

# Đánh dấu các ô bùn để dễ nhìn
for y in range(h):
    for x in range(w):
        if not cell_blocked(x, y) and cell_cost(x, y) > 1:
            mark(x, y, "sky")

# TODO: Viết thuật toán tìm đường tốn ít năng lượng nhất tới từng cây chín
# (gợi ý: Dijkstra trên lưới 2D dựa vào cell_cost(nx, ny) và cell_blocked(nx, ny))
if not cell_blocked(0, 1):
    move_down()
    if cell_state(my_x(), my_y()) == "ripe":
        harvest()
`,
      starterCpp: `// Màn 7: Tìm đường tránh đá & bùn lầy (cell_cost == 2)!
using namespace std;

int main() {
    int w = grid_w(), h = grid_h();
    say("Xem ban do bun truoc da!");

    // Đánh dấu các ô bùn để dễ nhìn
    for (int y = 0; y < h; y++) {
        for (int x = 0; x < w; x++) {
            if (!cell_blocked(x, y) && cell_cost(x, y) > 1) {
                mark(x, y, "sky");
            }
        }
    }

    // TODO: Viết thuật toán tìm đường tốn ít năng lượng nhất tới từng cây chín
    // (gợi ý: Dijkstra trên lưới 2D dùng cell_cost(nx, ny) và cell_blocked(nx, ny))
    if (!cell_blocked(0, 1)) {
        move_down();
        if (cell_state(my_x(), my_y()) == "ripe") harvest();
    }
    return 0;
}
`,
      cases: [
        {
          id: "vis",
          label: "Đồng Mưa Bùn (5×4)",
          hidden: false,
          config: {
            width: 5,
            height: 4,
            startX: 0,
            startY: 0,
            energy: 18,
            weather: "rain",
            cells: [
              [empty("path"), mud(), mud(), crop(4, 18), empty()],
              [crop(1, 14), empty(), rock(), mud(), crop(3, 18)],
              [mud(), crop(2, 16), empty(), rock(), empty()],
              [rock(), mud(), crop(3, 16), empty(), crop(2, 16)],
            ],
            display: { showCoords: true, showValues: false, showSpecies: false, showEnergy: true },
            objectives: { harvestAllRipe: true, threeStarMaxSteps: 18 },
          },
        },
        {
          id: "hid-1",
          label: "Test ẩn #1 — Lối Hẹp Đầm Lầy (5×4)",
          hidden: true,
          config: {
            width: 5,
            height: 4,
            startX: 0,
            startY: 0,
            energy: 19,
            weather: "rain",
            cells: [
              [empty("path"), crop(1, 14), empty(), mud(), rock()],
              [mud(), mud(), crop(2, 16), empty(), empty()],
              [crop(4, 18), empty(), rock(), mud(), crop(3, 18)],
              [empty(), crop(2, 16), empty(), crop(1, 14), empty()],
            ],
            objectives: { harvestAllRipe: true, threeStarMaxSteps: 19 },
          },
        },
        {
          id: "hid-2",
          label: "Test ẩn #2 — Vòng Cung Đá (5×4)",
          hidden: true,
          config: {
            width: 5,
            height: 4,
            startX: 0,
            startY: 0,
            energy: 18,
            weather: "rain",
            cells: [
              [empty("path"), empty(), crop(2, 16), empty(), mud()],
              [rock(), mud(), empty(), crop(3, 18), empty()],
              [crop(4, 18), empty(), rock(), mud(), crop(1, 14)],
              [empty(), empty(), crop(2, 16), empty(), empty()],
            ],
            objectives: { harvestAllRipe: true, threeStarMaxSteps: 18 },
          },
        },
      ],
    },

    // ── STAGE 8: WEATHER & MUTATION PRIORITY ──
    {
      id: "stage-8-weather-combo",
      index: 8,
      title: "Sương Giá & Bão Sấm",
      subtitle: "Ưu tiên cây đột biến Ánh Sao / Tích Điện & rã đông cây Băng",
      concepts: ["cell_mutation()", "get_weather()", "Rã đông", "Tham lam theo giá trị"],
      difficultyTier: "intermediate",
      goalText:
        "Bão sấm và sương giá vừa quét qua mảnh vườn `5×4`! Giữa những luống cây thường (`10–14` điểm) xuất hiện các cây đột biến siêu giá trị: **Ánh Sao (`starlight`)**, **Tích Điện (`shocked`)** và **Đóng Băng (`frozen`)**. Với chỉ **20 năng lượng**, hãy quét bản đồ chọn săn các cây đột biến trước thay vì hái bừa!",
      rules: [
        "Cần đạt tối thiểu **180 điểm** (1 sao), **255 điểm** (2 sao), **300 điểm** (3 sao) trên cả 3 bản đồ (gồm 2 test ẩn).",
        'Cây có `cell_state(x, y) == "frozen"` PHẢI gọi `water()` (+5 điểm, rã đông) rồi mới gọi `harvest()`.',
        "Tốn `1` năng lượng cho mỗi bước đi, tưới hoặc hái — đừng tốn sức hái cây thường giá thấp nếu còn cây đột biến gần đó!",
        "Đọc `cell_mutation(x, y)` và `cell_value(x, y)` để xếp hạng mục tiêu thông minh.",
      ],
      hints: [
        "Với mỗi ô cây còn lại, tính chi phí ước lượng: `cost = khoang_cach_BFS + (2 nếu frozen else 1)` và hiệu suất `diem / cost` (cây `frozen` cho `value + 5`).",
        "Mỗi lượt chọn ô có `diem / cost` cao nhất (và đủ năng lượng để tới + xử lý!), đi theo đường ngắn nhất né đá bằng BFS, rồi xử lý ô đó.",
        "Nhớ kiểm tra `if cell_state(tx, ty) == 'frozen': water()` trước khi gọi `harvest()`!",
      ],
      apiDocs: API_WEATHER_COMBO,
      maxCommands: 260,
      rewardXp: 45,
      rewardTokens: 10,
      starterPython: `# Màn 8: Săn cây đột biến (starlight / shocked / frozen) với 20 năng lượng!
w, h = grid_w(), grid_h()
say("Thời tiết: " + get_weather())

# Quét và cắm cờ vàng lên mọi ô cây đột biến
for y in range(h):
    for x in range(w):
        mut = cell_mutation(x, y)
        if mut != "":
            mark(x, y, "gold")

# TODO: Tính đường ngắn nhất né đá (BFS), ưu tiên săn các cây giá trị cao / đột biến!
# Lưu ý: nếu cell_state(x, y) == "frozen" thì phải water() rồi mới harvest()
`,
      starterCpp: `// Màn 8: Săn cây đột biến (starlight / shocked / frozen) với 20 năng lượng!
using namespace std;

int main() {
    int w = grid_w(), h = grid_h();
    say("Thoi tiet: " + get_weather());

    // Quét và cắm cờ vàng lên mọi ô cây đột biến
    for (int y = 0; y < h; y++) {
        for (int x = 0; x < w; x++) {
            string mut = cell_mutation(x, y);
            if (!mut.empty()) {
                mark(x, y, "gold");
            }
        }
    }

    // TODO: Tìm đường ngắn nhất né đá (BFS), ưu tiên săn cây đột biến giá trị cao!
    // Lưu ý: nếu cell_state(x, y) == "frozen" thì gọi water() trước rồi mới harvest()
    return 0;
}
`,
      cases: [
        {
          id: "vis",
          label: "Đêm Sương Bão (5×4)",
          hidden: false,
          config: {
            width: 5,
            height: 4,
            startX: 0,
            startY: 0,
            energy: 20,
            weather: "storm",
            cells: [
              [empty("path"), crop(1, 10), crop(2, 12), crop(3, 64, "ripe", "soil", { mutation: "shocked" }), crop(1, 12)],
              [crop(2, 11), rock(), crop(2, 48, "frozen", "soil", { mutation: "frozen" }), crop(1, 10), crop(3, 54, "frozen", "soil", { mutation: "frozen" })],
              [crop(1, 10), crop(2, 12), crop(1, 12), rock(), crop(2, 14)],
              [crop(1, 10), crop(4, 72, "ripe", "soil", { mutation: "shocked" }), crop(2, 14), crop(1, 12), crop(5, 110, "ripe", "soil", { mutation: "starlight" })],
            ],
            display: { showCoords: true, showValues: true, showSpecies: false, showEnergy: true },
            objectives: {
              minScore: 180,
              starThresholds: { two: 255, three: 300 },
            },
          },
        },
        {
          id: "hid-1",
          label: "Test ẩn #1 — Băng Giá Sườn Đông (5×4)",
          hidden: true,
          config: {
            width: 5,
            height: 4,
            startX: 0,
            startY: 0,
            energy: 20,
            weather: "frost",
            cells: [
              [empty("path"), crop(1, 10), crop(3, 56, "frozen", "soil", { mutation: "frozen" }), crop(2, 12), crop(1, 10)],
              [crop(2, 12), crop(1, 10), rock(), crop(4, 74, "ripe", "soil", { mutation: "shocked" }), crop(2, 12)],
              [crop(3, 66, "ripe", "soil", { mutation: "shocked" }), rock(), crop(1, 12), crop(2, 14), crop(4, 60, "frozen", "soil", { mutation: "frozen" })],
              [crop(1, 10), crop(2, 12), crop(5, 115, "ripe", "soil", { mutation: "starlight" }), crop(1, 10), crop(2, 12)],
            ],
            objectives: {
              minScore: 180,
              starThresholds: { two: 255, three: 300 },
            },
          },
        },
        {
          id: "hid-2",
          label: "Test ẩn #2 — Mưa Sao Băng (5×4)",
          hidden: true,
          config: {
            width: 5,
            height: 4,
            startX: 0,
            startY: 0,
            energy: 20,
            weather: "starfall",
            cells: [
              [empty("path"), crop(2, 12), crop(1, 10), crop(2, 12), crop(5, 112, "ripe", "soil", { mutation: "starlight" })],
              [crop(3, 54, "frozen", "soil", { mutation: "frozen" }), crop(1, 10), rock(), crop(3, 64, "ripe", "soil", { mutation: "shocked" }), crop(1, 10)],
              [crop(1, 10), crop(5, 108, "ripe", "soil", { mutation: "starlight" }), crop(2, 12), rock(), crop(2, 14)],
              [crop(2, 12), crop(1, 10), crop(4, 58, "frozen", "soil", { mutation: "frozen" }), crop(1, 12), crop(4, 70, "ripe", "soil", { mutation: "shocked" })],
            ],
            objectives: {
              minScore: 180,
              starThresholds: { two: 255, three: 300 },
            },
          },
        },
      ],
    },

    // ── STAGE 9: MACHINE AOE PIPELINE ──
    {
      id: "stage-9-machine-pipeline",
      index: 9,
      title: "Dây Chuyền Siêu Máy",
      subtitle: "Tìm tâm dấu + cho may_tuoi() Lv.2 & cặp đôi cho may_gat() Lv.3",
      concepts: ["may_tuoi()", "may_gat()", "machine_level()", "Nhận diện mẫu 2D"],
      difficultyTier: "intermediate",
      goalText:
        "Xưởng Máy cho Mochi mượn bộ siêu máy: **Máy Phun Sương Lv.2** (`may_tuoi()` tưới trọn **5 ô hình dấu `+`** chỉ tốn 1 sức) và **Máy Gặt Lv.3** (`may_gat()` gặt liền **2 ô ngang** `(x, y)` và `(x+1, y)` chỉ tốn 1 sức)! Chỉ với **19 năng lượng** trên vườn `5×5`, tưới/gặt từng ô sẽ cạn sức ngay — hãy lập trình tìm đúng tâm cụm `+` và đầu cặp chín để quét sạch khu vườn!",
      rules: [
        "Tưới hết toàn bộ các mầm khô (xếp thành 2 cụm hình dấu `+` gồm 5 ô) bằng `may_tuoi()` tại ô tâm.",
        "Thu hoạch hết toàn bộ các cặp cây chín ngang (giá `20` điểm/ô) bằng `may_gat()` khi đứng ở ô bên trái của cặp — đạt tối thiểu **160 điểm**.",
        "Không phạm lỗi và hoàn thành trong tối đa **18 bước** để đạt trọn 3 sao!",
        "Đọc `machine_level('sprinkler')` và `machine_level('harvester')` để kiểm tra cấp máy hiện có.",
      ],
      hints: [
        "Một ô `(x, y)` là tâm cụm `+` khô khi cả 5 ô `(x, y), (x-1, y), (x+1, y), (x, y-1), (x, y+1)` đều có `cell_state == 'dry'`.",
        "Một cặp cây chín ngang bắt đầu tại `(x, y)` khi cả `(x, y)` và `(x+1, y)` đều là `'ripe'` (nhớ bỏ qua `x+1` sau khi đã gom vào danh sách!).",
        "Lưu tất cả các điểm cần đến (2 tâm `+` và 3 ô trái của cặp chín) vào một danh sách, sau đó mỗi lượt chọn điểm gần `(my_x(), my_y())` nhất (theo khoảng cách Manhattan) để đi tới và kích hoạt `may_tuoi()` hoặc `may_gat()`!",
      ],
      apiDocs: API_MACHINES,
      maxCommands: 240,
      rewardXp: 50,
      rewardTokens: 12,
      starterPython: `# Màn 9: Dây chuyền Siêu Máy — may_tuoi() Lv.2 (dấu + 5 ô) & may_gat() Lv.3 (2 ô ngang)!
w, h = grid_w(), grid_h()
watch("sprinkler_lv", machine_level("sprinkler"))
watch("harvester_lv", machine_level("harvester"))
say("Khởi động dây chuyền siêu máy!")

# Gợi ý bước 1: tìm các ô tâm dấu '+' có đủ 5 mầm khô xung quanh
for y in range(1, h - 1):
    for x in range(1, w - 1):
        if (cell_state(x, y) == "dry" and cell_state(x - 1, y) == "dry"
                and cell_state(x + 1, y) == "dry" and cell_state(x, y - 1) == "dry"
                and cell_state(x, y + 1) == "dry"):
            mark(x, y, "sky")

# TODO: Tìm thêm các cặp cây chín ngang (x, y) & (x+1, y),
# rồi đi lần lượt tới điểm gần nhất để gọi may_tuoi() / may_gat()!
`,
      starterCpp: `// Màn 9: Dây chuyền Siêu Máy — may_tuoi() Lv.2 (dấu + 5 ô) & may_gat() Lv.3 (2 ô ngang)!
using namespace std;

int main() {
    int w = grid_w(), h = grid_h();
    watch("sprinkler_lv", machine_level("sprinkler"));
    watch("harvester_lv", machine_level("harvester"));
    say("Khoi dong day chuyen sieu may!");

    // Gợi ý bước 1: tìm các ô tâm dấu '+' có đủ 5 mầm khô xung quanh
    for (int y = 1; y < h - 1; y++) {
        for (int x = 1; x < w - 1; x++) {
            if (cell_state(x, y) == "dry" && cell_state(x - 1, y) == "dry" &&
                cell_state(x + 1, y) == "dry" && cell_state(x, y - 1) == "dry" &&
                cell_state(x, y + 1) == "dry") {
                mark(x, y, "sky");
            }
        }
    }

    // TODO: Tìm thêm các cặp cây chín ngang (x, y) & (x+1, y),
    // rồi đi lần lượt tới điểm gần nhất để gọi may_tuoi() / may_gat()!
    return 0;
}
`,
      cases: [
        {
          id: "vis",
          label: "Xưởng Siêu Máy (5×5)",
          hidden: false,
          config: {
            width: 5,
            height: 5,
            startX: 0,
            startY: 0,
            energy: 19,
            machineLevels: { sprinkler: 2, harvester: 3, planter: 2 },
            cells: [
              [empty("path"), crop(2, 20), crop(2, 20), crop(1, 12, "dry"), empty()],
              [empty(), empty(), crop(1, 12, "dry"), crop(1, 12, "dry"), crop(1, 12, "dry")],
              [empty(), crop(1, 12, "dry"), empty(), crop(1, 12, "dry"), empty()],
              [crop(1, 12, "dry"), crop(1, 12, "dry"), crop(1, 12, "dry"), crop(3, 20), crop(3, 20)],
              [empty(), crop(1, 12, "dry"), empty(), crop(4, 20), crop(4, 20)],
            ],
            display: { showCoords: true, showValues: true, showSpecies: false, showEnergy: true },
            objectives: {
              waterAllDry: true,
              harvestAllRipe: true,
              minScore: 160,
              threeStarMaxSteps: 18,
            },
          },
        },
        {
          id: "hid-1",
          label: "Test ẩn #1 — Dây Chuyền Chéo (5×5)",
          hidden: true,
          config: {
            width: 5,
            height: 5,
            startX: 0,
            startY: 0,
            energy: 19,
            machineLevels: { sprinkler: 2, harvester: 3, planter: 2 },
            cells: [
              [empty("path"), crop(1, 12, "dry"), empty(), crop(3, 20), crop(3, 20)],
              [crop(1, 12, "dry"), crop(1, 12, "dry"), crop(1, 12, "dry"), crop(4, 20), crop(4, 20)],
              [empty(), crop(1, 12, "dry"), empty(), crop(1, 12, "dry"), empty()],
              [crop(2, 20), crop(2, 20), crop(1, 12, "dry"), crop(1, 12, "dry"), crop(1, 12, "dry")],
              [empty(), empty(), empty(), crop(1, 12, "dry"), empty()],
            ],
            objectives: {
              waterAllDry: true,
              harvestAllRipe: true,
              minScore: 160,
              threeStarMaxSteps: 18,
            },
          },
        },
        {
          id: "hid-2",
          label: "Test ẩn #2 — Hai Chữ Thập & Ba Cặp Chín (5×5)",
          hidden: true,
          config: {
            width: 5,
            height: 5,
            startX: 0,
            startY: 0,
            energy: 19,
            machineLevels: { sprinkler: 2, harvester: 3, planter: 2 },
            cells: [
              [empty("path"), crop(2, 20), crop(2, 20), empty(), empty()],
              [empty(), crop(1, 12, "dry"), empty(), crop(3, 20), crop(3, 20)],
              [crop(1, 12, "dry"), crop(1, 12, "dry"), crop(1, 12, "dry"), crop(1, 12, "dry"), empty()],
              [empty(), crop(1, 12, "dry"), crop(1, 12, "dry"), crop(1, 12, "dry"), crop(1, 12, "dry")],
              [empty(), crop(4, 20), crop(4, 20), crop(1, 12, "dry"), empty()],
            ],
            objectives: {
              waterAllDry: true,
              harvestAllRipe: true,
              minScore: 160,
              threeStarMaxSteps: 18,
            },
          },
        },
      ],
    },

    // ── STAGE 10: GIANT PUMPKIN ARENA (RANKED REPLAY!) ──
    {
      id: "stage-10-giant-cluster",
      index: 10,
      title: "Đấu Trường Bí Khổng Lồ",
      subtitle: "Nhận diện cụm Bí Ngô 2×2 (×3 điểm!), rã đông Nấm Sao & tranh BXH Replay!",
      concepts: ["Cụm 2×2", "Rã đông", "Đánh dấu đủ 5 loại", "Tối ưu 2D", "BXH Replay"],
      difficultyTier: "intermediate",
      goalText:
        "Đấu trường lớn `6×6` mở cửa! Khi Mochi gọi `harvest()` tại **bất kỳ 1 ô nào** trong khối vuông **`2×2` gồm 4 quả Bí Ngô chín (`#3`)**, cả 4 ô sẽ hợp nhất thành **Bí Khổng Lồ ×3 điểm** chỉ tốn đúng **1 năng lượng**! Hãy kết hợp săn cụm `2×2`, rã đông **Nấm Sao Băng (`#5`)** và gom đủ **5 loại nông sản (+60 điểm)** trong **32 năng lượng** để lập kỷ lục BXH Replay!",
      rules: [
        "Cần tối thiểu **220 điểm** (1 sao), **340 điểm** (2 sao), **460 điểm** (3 sao).",
        "**Bí Khổng Lồ ×3!**: khối `2×2` gồm 4 ô Bí Ngô (`#3`) đang `ripe` sẽ gặt gọn 4 ô cùng lúc với `×3` tổng điểm chỉ bằng 1 lần `harvest()`!",
        "**Bí mật lập kỷ lục**: có một khối `2×2` Bí Ngô ở góc Đông Nam còn thiếu 1 góc đang `dry` — hãy `water()` ô khô đó trước rồi mới `harvest()` để kích nổ thêm combo ×3!",
        "**Thưởng Bộ Sưu Tập (+60 điểm)**: thu hoạch đủ cả 5 loại (`#1..#5`); nhớ `water()` trước khi `harvest()` Nấm Sao `#5` đang `frozen`!",
      ],
      hints: [
        "Duyệt `y` từ `0..h-2` và `x` từ `0..w-2` để kiểm tra 4 ô `(x,y), (x+1,y), (x,y+1), (x+1,y+1)` có đều là Bí Ngô (`cell_type == 3`) không.",
        "Đứng ở 1 góc bất kỳ của khối `2×2` đã chín rồi gọi `harvest()` là ăn trọn 4 ô (~200 điểm) — đừng đi qua 3 ô còn lại nữa!",
        "Sau khi ăn 2 khối `2×2` sẵn có, hãy gom nốt các loại còn thiếu (`#1, #2, #4` và rã đông Nấm Sao `#5`) để lĩnh thưởng `+60`, hoặc xuống góc `(4, 5)` tưới ô Bí khô để mở khóa khối `2×2` thứ 3 phá đảo BXH!",
      ],
      apiDocs: API_GIANT_CLUSTER,
      maxCommands: 340,
      rewardXp: 65,
      rewardTokens: 15,
      ranked: true,
      starterPython: `# Màn 10 (BXH Replay): Đấu trường 6×6 — Bí Khổng Lồ 2×2 (×3 điểm!) + Đủ 5 loại (+60)!
w, h = grid_w(), grid_h()
say("Đi săn Bí Khổng Lồ thôi!")

# Quét và cắm cờ vàng góc trên-trái các khối 2×2 Bí Ngô (#3) đã chín
for y in range(h - 1):
    for x in range(w - 1):
        ok = True
        for dy in range(2):
            for dx in range(2):
                if cell_type(x + dx, y + dy) != 3 or cell_state(x + dx, y + dy) != "ripe":
                    ok = False
        if ok:
            mark(x, y, "gold")

# Code mẫu chỉ hái ô đầu tiên — hãy viết chiến thuật phá kỷ lục BXH!
move_right()
harvest()
`,
      starterCpp: `// Màn 10 (BXH Replay): Đấu trường 6×6 — Bí Khổng Lồ 2×2 (×3 điểm!) + Đủ 5 loại (+60)!
using namespace std;

int main() {
    int w = grid_w(), h = grid_h();
    say("Di san Bi Khong Lo thoi!");

    // Quét và cắm cờ vàng góc trên-trái các khối 2×2 Bí Ngô (#3) đã chín
    for (int y = 0; y < h - 1; y++) {
        for (int x = 0; x < w - 1; x++) {
            bool ok = true;
            for (int dy = 0; dy < 2; dy++) {
                for (int dx = 0; dx < 2; dx++) {
                    if (cell_type(x + dx, y + dy) != 3 || cell_state(x + dx, y + dy) != "ripe") {
                        ok = false;
                    }
                }
            }
            if (ok) mark(x, y, "gold");
        }
    }

    // Code mẫu chỉ hái ô đầu tiên — hãy viết chiến thuật phá kỷ lục BXH!
    move_right();
    harvest();
    return 0;
}
`,
      cases: [
        {
          id: "vis",
          label: "Đấu Trường Bí Khổng Lồ (6×6)",
          hidden: false,
          config: {
            width: 6,
            height: 6,
            startX: 0,
            startY: 0,
            energy: 32,
            weather: "frost",
            cells: [
              [empty("path"), crop(1, 14), crop(2, 18), rock(), crop(3, 16), crop(3, 18)],
              [crop(2, 15), crop(3, 16), crop(3, 17), crop(4, 22), crop(3, 17), crop(3, 19)],
              [crop(4, 20), crop(3, 18), crop(3, 16), rock(), crop(1, 14), crop(2, 18)],
              [rock(), crop(1, 15), crop(2, 16), crop(5, 44, "frozen", "soil", { mutation: "frozen" }), rock(), crop(4, 24)],
              [crop(5, 48, "frozen", "soil", { mutation: "frozen" }), crop(4, 22), rock(), crop(1, 16), crop(3, 18), crop(3, 17)],
              [crop(1, 14), crop(2, 20), crop(4, 24), crop(2, 18), crop(3, 16, "dry"), crop(3, 19)],
            ],
            display: {
              showCoords: true,
              showValues: true,
              showSpecies: true,
              showEnergy: true,
              showCollection: true,
              collectionTargetTypes: [1, 2, 3, 4, 5],
            },
            objectives: {
              minScore: 220,
              clusterBonus: { size: 2, variant: 3, mult: 3, label: "Bí Khổng Lồ ×3!" },
              collectionBonus: { types: [1, 2, 3, 4, 5], bonus: 60 },
              starThresholds: { two: 340, three: 460 },
            },
          },
        },
        {
          id: "hid-1",
          label: "Đấu Trường Bí Ẩn (6×6)",
          hidden: true,
          config: {
            width: 6,
            height: 6,
            startX: 0,
            startY: 0,
            energy: 32,
            weather: "frost",
            cells: [
              [empty("path"), crop(2, 15), crop(4, 20), rock(), crop(3, 16), crop(3, 18)],
              [crop(1, 14), rock(), crop(2, 18), crop(4, 22), crop(3, 17), crop(3, 19)],
              [crop(2, 18), crop(4, 24), empty("path"), crop(5, 44, "frozen", "soil", { mutation: "frozen" }), rock(), crop(1, 14)],
              [rock(), crop(1, 15), crop(2, 16), crop(4, 20), crop(2, 18), crop(1, 16)],
              [crop(3, 16), crop(3, 17), rock(), crop(5, 48, "frozen", "soil", { mutation: "frozen" }), crop(3, 18), crop(3, 17)],
              [crop(3, 18), crop(3, 19), crop(2, 20), crop(1, 14), crop(3, 16, "dry"), crop(3, 19)],
            ],
            display: {
              showCoords: true,
              showValues: true,
              showSpecies: true,
              showEnergy: true,
              showCollection: true,
              collectionTargetTypes: [1, 2, 3, 4, 5],
            },
            objectives: {
              minScore: 220,
              clusterBonus: { size: 2, variant: 3, mult: 3, label: "Bí Khổng Lồ ×3!" },
              collectionBonus: { types: [1, 2, 3, 4, 5], bonus: 60 },
              starThresholds: { two: 340, three: 460 },
            },
          },
        },
      ],
    },
  ],
};
