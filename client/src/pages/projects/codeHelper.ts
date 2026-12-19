/**
 * Student Coding UX helpers for CodeClass Project Studio (`Thu Hoạch Nắng Mai`):
 * - Monaco IntelliSense completion provider for Python & C++ (all game, machine & module APIs)
 * - 5 one-click beginner-to-intermediate Code Blueprints (`ISLAND_BLUEPRINTS`)
 * - 8 compact Quick API Chips (`QUICK_API_CHIPS`)
 * - Cô Mây Vietnamese Error Doctor (`diagnoseStudentCodeError`)
 */

import type { Monaco } from "@monaco-editor/react";
import type { StudioLanguage, StudioRunResponse } from "./types";

export interface ApiCompletionDef {
  name: string;
  sigPy: string;
  sigCpp: string;
  snippetPy: string;
  snippetCpp: string;
  doc: string;
  group: "read" | "move" | "act" | "machine" | "module" | "visual" | "submit";
}

export interface CodeBlueprint {
  id: "row-1d" | "zigzag-2d" | "care-and-plant" | "machine-pipeline" | "mutation-hunter";
  name: string;
  shortDesc: string;
  badge: string;
  emoji: string;
  python: string;
  cpp: string;
}

export interface QuickApiChip {
  id: string;
  label: string;
  desc: string;
  insertPy: string;
  insertCpp: string;
  category: "act" | "machine" | "read" | "move";
}

export interface ErrorDiagnosis {
  title: string;
  tip: string;
  badge: string;
}

const API_COMPLETIONS: ApiCompletionDef[] = [
  // ── World & Actor Read APIs ──
  {
    name: "grid_w",
    sigPy: "grid_w() -> int",
    sigCpp: "int grid_w()",
    snippetPy: "grid_w()",
    snippetCpp: "grid_w()",
    doc: "Chiều rộng ruộng hiện tại (số cột x từ 0 đến grid_w() - 1).",
    group: "read",
  },
  {
    name: "grid_h",
    sigPy: "grid_h() -> int",
    sigCpp: "int grid_h()",
    snippetPy: "grid_h()",
    snippetCpp: "grid_h()",
    doc: "Chiều cao ruộng hiện tại (số hàng y từ 0 đến grid_h() - 1).",
    group: "read",
  },
  {
    name: "my_x",
    sigPy: "my_x() -> int",
    sigCpp: "int my_x()",
    snippetPy: "my_x()",
    snippetCpp: "my_x()",
    doc: "Tọa độ cột x hiện tại của Bot.",
    group: "read",
  },
  {
    name: "my_y",
    sigPy: "my_y() -> int",
    sigCpp: "int my_y()",
    snippetPy: "my_y()",
    snippetCpp: "my_y()",
    doc: "Tọa độ hàng y hiện tại của Bot.",
    group: "read",
  },
  {
    name: "get_energy",
    sigPy: "get_energy() -> int",
    sigCpp: "int get_energy()",
    snippetPy: "get_energy()",
    snippetCpp: "get_energy()",
    doc: "Năng lượng còn lại của Bot trong ca hiện tại.",
    group: "read",
  },
  {
    name: "get_max_energy",
    sigPy: "get_max_energy() -> int",
    sigCpp: "int get_max_energy()",
    snippetPy: "get_max_energy()",
    snippetCpp: "get_max_energy()",
    doc: "Năng lượng tối đa của Bot đầu ca (-1 nếu không giới hạn).",
    group: "read",
  },
  {
    name: "get_coins",
    sigPy: "get_coins() -> int",
    sigCpp: "int get_coins()",
    snippetPy: "get_coins()",
    snippetCpp: "get_coins()",
    doc: "Số Xu Mùa Màng hiện có (tự cập nhật ngay khi Bot hái hoặc gieo hạt).",
    group: "read",
  },
  {
    name: "get_score",
    sigPy: "get_score() -> int",
    sigCpp: "int get_score()",
    snippetPy: "get_score()",
    snippetCpp: "get_score()",
    doc: "Tổng điểm / Xu Bot đã ghi nhận được trong ca này.",
    group: "read",
  },
  {
    name: "get_k",
    sigPy: "get_k() -> int",
    sigCpp: "int get_k()",
    snippetPy: "get_k()",
    snippetCpp: "get_k()",
    doc: "Tham số K của màn Chiến dịch (ngưỡng giá trị hoặc độ dài cửa sổ).",
    group: "read",
  },
  {
    name: "in_bounds",
    sigPy: "in_bounds(x, y) -> bool",
    sigCpp: "bool in_bounds(int x, int y)",
    snippetPy: "in_bounds(${1:x}, ${2:y})",
    snippetCpp: "in_bounds(${1:x}, ${2:y})",
    doc: "Trả về True/true nếu tọa độ (x, y) nằm trong bản đồ.",
    group: "read",
  },
  {
    name: "cell_kind",
    sigPy: "cell_kind(x, y) -> str",
    sigCpp: "string cell_kind(int x, int y)",
    snippetPy: "cell_kind(${1:x}, ${2:y})",
    snippetCpp: "cell_kind(${1:x}, ${2:y})",
    doc: 'Loại thực thể tại ô (x, y): "crop", "weed", "rock" hoặc "" (đất trống).',
    group: "read",
  },
  {
    name: "cell_state",
    sigPy: "cell_state(x, y) -> str",
    sigCpp: "string cell_state(int x, int y)",
    snippetPy: "cell_state(${1:x}, ${2:y})",
    snippetCpp: "cell_state(${1:x}, ${2:y})",
    doc: 'Trạng thái cây tại (x, y): "ripe" (chín), "dry" (khô), "growing" (đã tưới ×2), "frozen" (đóng băng).',
    group: "read",
  },
  {
    name: "cell_type",
    sigPy: "cell_type(x, y) -> int",
    sigCpp: "int cell_type(int x, int y)",
    snippetPy: "cell_type(${1:x}, ${2:y})",
    snippetCpp: "cell_type(${1:x}, ${2:y})",
    doc: "Mã giống cây 1..5 (1=Lúa vàng, 2=Dâu đỏ, 3=Bí ngô, 4=Việt quất, 5=Nấm sao).",
    group: "read",
  },
  {
    name: "cell_value",
    sigPy: "cell_value(x, y) -> int",
    sigCpp: "int cell_value(int x, int y)",
    snippetPy: "cell_value(${1:x}, ${2:y})",
    snippetCpp: "cell_value(${1:x}, ${2:y})",
    doc: "Giá trị điểm / Xu nhận được khi thu hoạch ô (x, y).",
    group: "read",
  },
  {
    name: "cell_cost",
    sigPy: "cell_cost(x, y) -> int",
    sigCpp: "int cell_cost(int x, int y)",
    snippetPy: "cell_cost(${1:x}, ${2:y})",
    snippetCpp: "cell_cost(${1:x}, ${2:y})",
    doc: "Năng lượng tốn để bước vào ô (x, y) (đất thường = 1, ô bùn = 2).",
    group: "read",
  },
  {
    name: "cell_blocked",
    sigPy: "cell_blocked(x, y) -> bool",
    sigCpp: "bool cell_blocked(int x, int y)",
    snippetPy: "cell_blocked(${1:x}, ${2:y})",
    snippetCpp: "cell_blocked(${1:x}, ${2:y})",
    doc: "Trả về True/true nếu ô (x, y) có tảng đá chắn đường hoặc nằm ngoài biên.",
    group: "read",
  },
  {
    name: "cell_mutation",
    sigPy: "cell_mutation(x, y) -> str",
    sigCpp: "string cell_mutation(int x, int y)",
    snippetPy: "cell_mutation(${1:x}, ${2:y})",
    snippetCpp: "cell_mutation(${1:x}, ${2:y})",
    doc: 'Đột biến của cây tại (x, y): "", "wet", "shocked", "frozen", "starlight".',
    group: "read",
  },
  {
    name: "cell_remaining",
    sigPy: "cell_remaining(x, y) -> int",
    sigCpp: "int cell_remaining(int x, int y)",
    snippetPy: "cell_remaining(${1:x}, ${2:y})",
    snippetCpp: "cell_remaining(${1:x}, ${2:y})",
    doc: "Số giây còn lại cho tới khi cây ở (x, y) chín (0 nếu đã chín).",
    group: "read",
  },
  {
    name: "cell_watered",
    sigPy: "cell_watered(x, y) -> bool",
    sigCpp: "bool cell_watered(int x, int y)",
    snippetPy: "cell_watered(${1:x}, ${2:y})",
    snippetCpp: "cell_watered(${1:x}, ${2:y})",
    doc: "Trả về True/true nếu cây đang lớn tại (x, y) đã được tưới tăng tốc ×2.",
    group: "read",
  },
  {
    name: "cell_fertilized",
    sigPy: "cell_fertilized(x, y) -> bool",
    sigCpp: "bool cell_fertilized(int x, int y)",
    snippetPy: "cell_fertilized(${1:x}, ${2:y})",
    snippetCpp: "cell_fertilized(${1:x}, ${2:y})",
    doc: "Trả về True/true nếu cây đang lớn tại (x, y) đã được bón phân.",
    group: "read",
  },
  {
    name: "inv_count",
    sigPy: "inv_count(t) -> int",
    sigCpp: "int inv_count(int t)",
    snippetPy: "inv_count(${1:1})",
    snippetCpp: "inv_count(${1:1})",
    doc: "Số lượng nông sản loại t (1..5) hiện có trong kho (tự cập nhật ngay khi gặt hoặc xay).",
    group: "read",
  },
  {
    name: "hot_crop",
    sigPy: "hot_crop() -> int",
    sigCpp: "int hot_crop()",
    snippetPy: "hot_crop()",
    snippetCpp: "hot_crop()",
    doc: "Mã loại nông sản đang sốt giá hôm nay (1..5, +30% Xu khi thu hoạch; 0 nếu không áp dụng).",
    group: "read",
  },
  {
    name: "get_fertilizer",
    sigPy: "get_fertilizer() -> int",
    sigCpp: "int get_fertilizer()",
    snippetPy: "get_fertilizer()",
    snippetCpp: "get_fertilizer()",
    doc: "Số túi Phân Bón đang có trong kho để bón cho cây đang lớn bằng bon_phan().",
    group: "read",
  },
  {
    name: "cell_terrain",
    sigPy: "cell_terrain(x, y) -> str",
    sigCpp: "string cell_terrain(int x, int y)",
    snippetPy: "cell_terrain(${1:x}, ${2:y})",
    snippetCpp: "cell_terrain(${1:x}, ${2:y})",
    doc: 'Loại địa hình tại (x, y): "soil", "wet", "grass" hoặc "path".',
    group: "read",
  },
  {
    name: "get_weather",
    sigPy: "get_weather() -> str",
    sigCpp: "string get_weather()",
    snippetPy: "get_weather()",
    snippetCpp: "get_weather()",
    doc: 'Thời tiết hiện tại: "sunny", "rain", "storm", "frost" hoặc "starfall".',
    group: "read",
  },
  {
    name: "seed_cost",
    sigPy: "seed_cost(t) -> int",
    sigCpp: "int seed_cost(int t)",
    snippetPy: "seed_cost(${1:1})",
    snippetCpp: "seed_cost(${1:1})",
    doc: "Giá Xu cần để gieo hạt giống loại t (1..5).",
    group: "read",
  },
  {
    name: "has_seed",
    sigPy: "has_seed(t) -> bool",
    sigCpp: "bool has_seed(int t)",
    snippetPy: "has_seed(${1:1})",
    snippetCpp: "has_seed(${1:1})",
    doc: "Kiểm tra đã mở khóa hạt giống loại t (1..5) trên đảo chưa.",
    group: "read",
  },
  {
    name: "get_values",
    sigPy: "get_values(row=0) -> list[int]",
    sigCpp: "vector<int> get_values(int row = 0)",
    snippetPy: "get_values(${1:0})",
    snippetCpp: "get_values(${1:0})",
    doc: "Lấy mảng giá trị cây của cả hàng row (mặc định hàng 0).",
    group: "read",
  },
  {
    name: "get_types",
    sigPy: "get_types(row=0) -> list[int]",
    sigCpp: "vector<int> get_types(int row = 0)",
    snippetPy: "get_types(${1:0})",
    snippetCpp: "get_types(${1:0})",
    doc: "Lấy mảng mã loại cây 1..5 của cả hàng row.",
    group: "read",
  },
  {
    name: "query_count",
    sigPy: "query_count() -> int",
    sigCpp: "int query_count()",
    snippetPy: "query_count()",
    snippetCpp: "query_count()",
    doc: "Số lượng truy vấn [l, r] trong màn Chiến dịch.",
    group: "submit",
  },
  {
    name: "query_l",
    sigPy: "query_l(i) -> int",
    sigCpp: "int query_l(int i)",
    snippetPy: "query_l(${1:i})",
    snippetCpp: "query_l(${1:i})",
    doc: "Đầu trái l của truy vấn thứ i.",
    group: "submit",
  },
  {
    name: "query_r",
    sigPy: "query_r(i) -> int",
    sigCpp: "int query_r(int i)",
    snippetPy: "query_r(${1:i})",
    snippetCpp: "query_r(${1:i})",
    doc: "Đầu phải r của truy vấn thứ i.",
    group: "submit",
  },
  {
    name: "query_k",
    sigPy: "query_k(i) -> int",
    sigCpp: "int query_k(int i)",
    snippetPy: "query_k(${1:i})",
    snippetCpp: "query_k(${1:i})",
    doc: "Tham số k của truy vấn thứ i.",
    group: "submit",
  },

  // ── Movement APIs ──
  {
    name: "move_right",
    sigPy: "move_right() -> bool",
    sigCpp: "bool move_right()",
    snippetPy: "move_right()",
    snippetCpp: "move_right();",
    doc: "Di chuyển Bot sang phải 1 ô (x + 1, tốn 1 sức hoặc 2 sức nếu gặp bùn).",
    group: "move",
  },
  {
    name: "move_left",
    sigPy: "move_left() -> bool",
    sigCpp: "bool move_left()",
    snippetPy: "move_left()",
    snippetCpp: "move_left();",
    doc: "Di chuyển Bot sang trái 1 ô (x - 1).",
    group: "move",
  },
  {
    name: "move_up",
    sigPy: "move_up() -> bool",
    sigCpp: "bool move_up()",
    snippetPy: "move_up()",
    snippetCpp: "move_up();",
    doc: "Di chuyển Bot lên trên 1 ô (y - 1).",
    group: "move",
  },
  {
    name: "move_down",
    sigPy: "move_down() -> bool",
    sigCpp: "bool move_down()",
    snippetPy: "move_down()",
    snippetCpp: "move_down();",
    doc: "Di chuyển Bot xuống dưới 1 ô (y + 1).",
    group: "move",
  },

  // ── Action APIs ──
  {
    name: "harvest",
    sigPy: "harvest() -> bool",
    sigCpp: "bool harvest()",
    snippetPy: "harvest()",
    snippetCpp: "harvest();",
    doc: 'Thu hoạch cây đang chín ("ripe") tại ô Bot đang đứng (nhận 100% giá trị Xu!).',
    group: "act",
  },
  {
    name: "water",
    sigPy: "water() -> bool",
    sigCpp: "bool water()",
    snippetPy: "water()",
    snippetCpp: "water();",
    doc: 'Tưới cây "dry" (tăng tốc ×2) hoặc rã đông cây "frozen" thành "ripe".',
    group: "act",
  },
  {
    name: "plant",
    sigPy: "plant(t=1) -> bool",
    sigCpp: "bool plant(int t = 1)",
    snippetPy: "plant(${1:1})",
    snippetCpp: "plant(${1:1});",
    doc: "Gieo hạt giống loại t vào đất trống (1=Lúa miễn phí 30s, 2=Dâu, 3=Bí, 4=Việt quất, 5=Nấm sao).",
    group: "act",
  },
  {
    name: "clear",
    sigPy: "clear() -> bool",
    sigCpp: "bool clear()",
    snippetPy: "clear()",
    snippetCpp: "clear();",
    doc: 'Nhổ sạch cỏ dại ("weed") tại ô hiện tại (+5 điểm).',
    group: "act",
  },
  {
    name: "mark",
    sigPy: 'mark(x, y=0, tag="gold")',
    sigCpp: 'void mark(int x, int y = 0, string tag = "gold")',
    snippetPy: "mark(${1:x}, ${2:y})",
    snippetCpp: "mark(${1:x}, ${2:y});",
    doc: "Cắm cờ đánh dấu ô (x, y) trên bản đồ.",
    group: "act",
  },

  // ── Machine Action APIs ──
  {
    name: "may_tuoi",
    sigPy: "may_tuoi() -> bool",
    sigCpp: "bool may_tuoi()",
    snippetPy: "may_tuoi()",
    snippetCpp: "may_tuoi();",
    doc: "Máy Phun Sương: Lv.1 tưới 1 ô · Lv.2 chữ thập 5 ô · Lv.3 vùng 3×3 (9 ô) chỉ tốn 1 sức!",
    group: "machine",
  },
  {
    name: "may_gieo",
    sigPy: "may_gieo(t=1) -> bool",
    sigCpp: "bool may_gieo(int t = 1)",
    snippetPy: "may_gieo(${1:1})",
    snippetCpp: "may_gieo(${1:1});",
    doc: "Máy Gieo Hạt: Lv.2 giảm 15% giá hạt · Lv.3 giảm 25% + gieo liền 2 ô ngang (1 sức).",
    group: "machine",
  },
  {
    name: "may_gat",
    sigPy: "may_gat() -> bool",
    sigCpp: "bool may_gat()",
    snippetPy: "may_gat()",
    snippetCpp: "may_gat();",
    doc: "Máy Gặt: Lv.2 +20% Xu thu hoạch · Lv.3 +35% Xu + gặt liền 2 ô ngang chín (1 sức).",
    group: "machine",
  },
  {
    name: "may_xay",
    sigPy: "may_xay(t=1) -> bool",
    sigCpp: "bool may_xay(int t = 1)",
    snippetPy: "may_xay(${1:1})",
    snippetCpp: "may_xay(${1:1});",
    doc: "Máy Xay: chế biến 1 mẻ nông sản loại t (1..5) từ kho thành đặc sản bán Xu cao ngay trong code!",
    group: "machine",
  },
  {
    name: "bon_phan",
    sigPy: "bon_phan() -> bool",
    sigCpp: "bool bon_phan()",
    snippetPy: "bon_phan()",
    snippetCpp: "bon_phan();",
    doc: "Bón 1 túi Phân Bón cho cây đang lớn ở ô hiện tại (0 sức, tăng tỷ lệ đột biến hiếm!).",
    group: "act",
  },
  {
    name: "fertilize",
    sigPy: "fertilize() -> bool",
    sigCpp: "bool fertilize()",
    snippetPy: "fertilize()",
    snippetCpp: "fertilize();",
    doc: "Bí danh tiếng Anh của bon_phan(): bón 1 túi Phân Bón cho cây đang lớn tại ô hiện tại (0 sức).",
    group: "act",
  },
  {
    name: "machine_level",
    sigPy: 'machine_level(name) -> int',
    sigCpp: 'int machine_level(string name)',
    snippetPy: 'machine_level("${1|scanner,sprinkler,planter,harvester,mill|}")',
    snippetCpp: 'machine_level("${1|scanner,sprinkler,planter,harvester,mill|}")',
    doc: 'Đọc cấp hiện tại (1..3) của máy: "scanner", "sprinkler", "planter", "harvester" hoặc "mill".',
    group: "machine",
  },

  // ── Stitched Module Functions (Xưởng Máy) ──
  {
    name: "scan_cell",
    sigPy: "scan_cell(kind, state) -> str",
    sigCpp: "string scan_cell(string kind, string state)",
    snippetPy: "scan_cell(cell_kind(${1:x}, ${2:y}), cell_state(${1:x}, ${2:y}))",
    snippetCpp: "scan_cell(cell_kind(${1:x}, ${2:y}), cell_state(${1:x}, ${2:y}))",
    doc: 'Module Máy Quét: trả về "harvest", "water", "clear", "plant" hoặc "skip".',
    group: "module",
  },
  {
    name: "can_tuoi",
    sigPy: "can_tuoi(state, rem) -> bool",
    sigCpp: "bool can_tuoi(string state, int rem)",
    snippetPy: "can_tuoi(cell_state(${1:x}, ${2:y}), cell_remaining(${1:x}, ${2:y}))",
    snippetCpp: "can_tuoi(cell_state(${1:x}, ${2:y}), cell_remaining(${1:x}, ${2:y}))",
    doc: "Module Máy Phun Sương: kiểm tra ô có cần tưới tăng tốc hoặc rã đông không.",
    group: "module",
  },
  {
    name: "chon_hat",
    sigPy: "chon_hat(x, y, xu, weather) -> int",
    sigCpp: "int chon_hat(int x, int y, int xu, string weather)",
    snippetPy: "chon_hat(${1:x}, ${2:y}, get_coins(), get_weather())",
    snippetCpp: "chon_hat(${1:x}, ${2:y}, get_coins(), get_weather())",
    doc: "Module Máy Gieo Hạt: chọn mã giống cây 1..5 tối ưu theo tọa độ, vốn Xu & thời tiết.",
    group: "module",
  },
  {
    name: "nen_gat",
    sigPy: "nen_gat(loai, value, nguong) -> bool",
    sigCpp: "bool nen_gat(int loai, int value, int nguong)",
    snippetPy: "nen_gat(cell_type(${1:x}, ${2:y}), cell_value(${1:x}, ${2:y}), ${3:10})",
    snippetCpp: "nen_gat(cell_type(${1:x}, ${2:y}), cell_value(${1:x}, ${2:y}), ${3:10})",
    doc: "Module Máy Gặt: trả về True/true nếu cây đáng thu hoạch (đạt ngưỡng hoặc Nấm sao).",
    group: "module",
  },
  {
    name: "so_me_xay",
    sigPy: "so_me_xay(so_luong, moi_me) -> int",
    sigCpp: "int so_me_xay(int so_luong, int moi_me)",
    snippetPy: "so_me_xay(${1:so_luong}, ${2:moi_me})",
    snippetCpp: "so_me_xay(${1:so_luong}, ${2:moi_me})",
    doc: "Module Máy Xay: tính số mẻ chế biến nguyên tối đa từ số nông sản hiện có.",
    group: "module",
  },

  // ── Visual & Campaign Submit APIs ──
  {
    name: "say",
    sigPy: 'say(text, tone="info")',
    sigCpp: 'void say(string text, string tone = "info")',
    snippetPy: 'say("${1:Chăm vườn thôi!}")',
    snippetCpp: 'say("${1:Cham vuon thoi!}");',
    doc: "Hiện bóng thoại ngắn trên đầu Bot khi chạy mô phỏng.",
    group: "visual",
  },
  {
    name: "watch",
    sigPy: "watch(name, value)",
    sigCpp: "void watch(string name, auto value)",
    snippetPy: 'watch("${1:tong}", ${2:value})',
    snippetCpp: 'watch("${1:tong}", ${2:value});',
    doc: "Ghi lại giá trị biến hoặc mảng để xem trực tiếp trong bảng Watch.",
    group: "visual",
  },
  {
    name: "submit_num",
    sigPy: "submit_num(val)",
    sigCpp: "void submit_num(long long val)",
    snippetPy: "submit_num(${1:ans})",
    snippetCpp: "submit_num(${1:ans});",
    doc: "Nộp một số nguyên đáp án cho các màn Chiến dịch tính tổng / đếm.",
    group: "submit",
  },
  {
    name: "submit_range",
    sigPy: "submit_range(l, r)",
    sigCpp: "void submit_range(int l, int r)",
    snippetPy: "submit_range(${1:l}, ${2:r})",
    snippetCpp: "submit_range(${1:l}, ${2:r});",
    doc: "Nộp đoạn [l, r] tối ưu (ví dụ cửa sổ trượt độ dài K).",
    group: "submit",
  },
  {
    name: "submit_list",
    sigPy: "submit_list(vals)",
    sigCpp: "void submit_list(vector<int> vals)",
    snippetPy: "submit_list(${1:ans})",
    snippetCpp: "submit_list(${1:ans});",
    doc: "Nộp danh sách kết quả số nguyên (ví dụ tổng cộng dồn các truy vấn).",
    group: "submit",
  },
];

// Module-level registry keyed by Monaco instance so remounts never register duplicate providers.
const registeredByMonaco = new WeakMap<Monaco, Partial<Record<StudioLanguage, { dispose: () => void }>>>();

function sortPrefix(group: ApiCompletionDef["group"], isIsland: boolean): string {
  if (isIsland) {
    switch (group) {
      case "act":
        return "0_";
      case "machine":
        return "1_";
      case "module":
        return "2_";
      case "read":
        return "3_";
      case "move":
        return "4_";
      case "visual":
        return "5_";
      case "submit":
        return "6_";
    }
  }
  switch (group) {
    case "read":
      return "0_";
    case "move":
      return "1_";
    case "act":
      return "2_";
    case "submit":
      return "3_";
    case "machine":
      return "4_";
    case "visual":
      return "5_";
    case "module":
      return "6_";
  }
}

export function registerProjectStudioCompletions(
  monaco: Monaco,
  _lang: StudioLanguage = "python",
  isIsland = true,
): void {
  if (!monaco?.languages) return;

  let slot = registeredByMonaco.get(monaco);
  if (!slot) {
    slot = {};
    registeredByMonaco.set(monaco, slot);
  }

  const langs: StudioLanguage[] = ["python", "cpp"];
  for (const targetLang of langs) {
    if (slot[targetLang]) {
      slot[targetLang]?.dispose();
      delete slot[targetLang];
    }

    slot[targetLang] = monaco.languages.registerCompletionItemProvider(targetLang, {
      provideCompletionItems(
        model: { getWordUntilPosition: (pos: { lineNumber: number; column: number }) => { startColumn: number; endColumn: number } },
        position: { lineNumber: number; column: number },
      ) {
        const word = model.getWordUntilPosition(position);
        const range = {
          startLineNumber: position.lineNumber,
          endLineNumber: position.lineNumber,
          startColumn: word.startColumn,
          endColumn: word.endColumn,
        };

        const isCpp = targetLang === "cpp";
        const suggestions = API_COMPLETIONS.map((item) => ({
          label: item.name,
          kind: monaco.languages.CompletionItemKind.Function,
          insertText: isCpp ? item.snippetCpp : item.snippetPy,
          insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
          detail: isCpp ? item.sigCpp : item.sigPy,
          documentation: item.doc,
          sortText: `${sortPrefix(item.group, isIsland)}${item.name}`,
          range,
        }));

        return { suggestions };
      },
    });
  }
}

// ── 5 Crisp Beginner-to-Intermediate Code Blueprints (Python & C++, ZERO std-prefix) ──
export const ISLAND_BLUEPRINTS: CodeBlueprint[] = [
  {
    id: "row-1d",
    name: "Đi 1 hàng",
    shortDesc: "Duyệt hàng y = 0: gặt cây chín, tưới cây khô, nhổ cỏ dại.",
    badge: "Cơ bản",
    emoji: "➡️",
    python: `# Mẫu 1: Đi 1 hàng (hàng y = 0)
say("Quét hàng 0 nào!")
w = grid_w()
for x in range(w):
    k = cell_kind(x, 0)
    s = cell_state(x, 0)
    if k == "crop" and s == "ripe":
        harvest()
    elif k == "crop" and s == "dry":
        water()
    elif k == "weed":
        clear()
    if x + 1 < w:
        move_right()
`,
    cpp: `// Mau 1: Di 1 hang (hang y = 0)
using namespace std;

int main() {
    say("Quet hang 0 nao!");
    int w = grid_w();
    for (int x = 0; x < w; x++) {
        string k = cell_kind(x, 0);
        string s = cell_state(x, 0);
        if (k == "crop" && s == "ripe") {
            harvest();
        } else if (k == "crop" && s == "dry") {
            water();
        } else if (k == "weed") {
            clear();
        }
        if (x + 1 < w) move_right();
    }
    return 0;
}
`,
  },
  {
    id: "zigzag-2d",
    name: "Quét 2D zích-zắc",
    shortDesc: "Phủ sạch cả vườn W×H bằng 2 vòng for lồng nhau đổi chiều từng hàng.",
    badge: "Vòng lặp 2D",
    emoji: "🐍",
    python: `# Mẫu 2: Quét 2D zích-zắc toàn vườn W×H
say("Quét zích-zắc cả vườn!")
w = grid_w()
h = grid_h()

for y in range(h):
    cols = range(w) if y % 2 == 0 else range(w - 1, -1, -1)
    for x in cols:
        if get_energy() <= 0:
            break
        k = cell_kind(x, y)
        s = cell_state(x, y)
        if k == "crop" and s == "ripe":
            harvest()
        elif k == "crop" and s == "dry":
            water()
        elif k == "weed":
            clear()
        if y % 2 == 0 and x + 1 < w:
            move_right()
        elif y % 2 == 1 and x > 0:
            move_left()
    if y + 1 < h and get_energy() > 0:
        move_down()
`,
    cpp: `// Mau 2: Quet 2D zich-zac toan vuon WxH
using namespace std;

int main() {
    say("Quet zich-zac ca vuon!");
    int w = grid_w();
    int h = grid_h();

    for (int y = 0; y < h; y++) {
        if (y % 2 == 0) {
            for (int x = 0; x < w; x++) {
                if (get_energy() <= 0) break;
                string k = cell_kind(x, y);
                string s = cell_state(x, y);
                if (k == "crop" && s == "ripe") harvest();
                else if (k == "crop" && s == "dry") water();
                else if (k == "weed") clear();
                if (x + 1 < w) move_right();
            }
        } else {
            for (int x = w - 1; x >= 0; x--) {
                if (get_energy() <= 0) break;
                string k = cell_kind(x, y);
                string s = cell_state(x, y);
                if (k == "crop" && s == "ripe") harvest();
                else if (k == "crop" && s == "dry") water();
                else if (k == "weed") clear();
                if (x > 0) move_left();
            }
        }
        if (y + 1 < h && get_energy() > 0) move_down();
    }
    return 0;
}
`,
  },
  {
    id: "care-and-plant",
    name: "Chăm + Gieo",
    shortDesc: "Gặt chín, tưới khô/rã đông, nhổ cỏ và tự gieo #2 khi đủ ≥ 20 Xu.",
    badge: "Tự động",
    emoji: "🌱",
    python: `# Mẫu 3: Chăm sóc + Tự động gieo hạt thông minh
say("Chăm vườn & gieo hạt!")
w = grid_w()
h = grid_h()

for y in range(h):
    cols = range(w) if y % 2 == 0 else range(w - 1, -1, -1)
    for x in cols:
        if get_energy() <= 0:
            break
        k = cell_kind(x, y)
        s = cell_state(x, y)
        if k == "crop" and s == "frozen":
            water()
            if get_energy() > 0:
                harvest()
        elif k == "crop" and s == "ripe":
            harvest()
        elif k == "crop" and s == "dry":
            water()
        elif k == "weed":
            clear()
        elif k == "":
            if get_coins() >= 20 and has_seed(2):
                plant(2)
            else:
                plant(1)
        if y % 2 == 0 and x + 1 < w:
            move_right()
        elif y % 2 == 1 and x > 0:
            move_left()
    if y + 1 < h and get_energy() > 0:
        move_down()
`,
    cpp: `// Mau 3: Cham soc + Tu dong gieo hat thong minh
using namespace std;

int main() {
    say("Cham vuon & gieo hat!");
    int w = grid_w();
    int h = grid_h();

    for (int y = 0; y < h; y++) {
        int step = (y % 2 == 0) ? 1 : -1;
        int startX = (y % 2 == 0) ? 0 : w - 1;
        for (int i = 0; i < w; i++) {
            if (get_energy() <= 0) break;
            int x = startX + i * step;
            string k = cell_kind(x, y);
            string s = cell_state(x, y);
            if (k == "crop" && s == "frozen") {
                water();
                if (get_energy() > 0) harvest();
            } else if (k == "crop" && s == "ripe") {
                harvest();
            } else if (k == "crop" && s == "dry") {
                water();
            } else if (k == "weed") {
                clear();
            } else if (k == "") {
                if (get_coins() >= 20 && has_seed(2)) plant(2);
                else plant(1);
            }
            if (i + 1 < w) {
                if (step == 1) move_right();
                else move_left();
            }
        }
        if (y + 1 < h && get_energy() > 0) move_down();
    }
    return 0;
}
`,
  },
  {
    id: "machine-pipeline",
    name: "Dây chuyền 5 Máy + Sốt Giá",
    shortDesc: "Ghép cả 5 máy (Quét/Gặt/Tưới/Gieo/Xay), ưu tiên hạt hot_crop() và bón phân tự động.",
    badge: "5 Máy",
    emoji: "⚙️",
    python: `# Mẫu 4: Dây chuyền 5 Máy + Nông sản Sốt Giá + Bón phân
say("Bật dây chuyền 5 máy!")
w = grid_w()
h = grid_h()
hot = hot_crop()

for y in range(h):
    cols = range(w) if y % 2 == 0 else range(w - 1, -1, -1)
    for x in cols:
        if get_energy() <= 0:
            break
        k = cell_kind(x, y)
        s = cell_state(x, y)
        act_name = scan_cell(k, s)
        if k == "crop" and s == "frozen":
            may_tuoi()
            if get_energy() > 0:
                may_gat()
        elif act_name == "harvest":
            may_gat()
        elif act_name == "water":
            may_tuoi()
        elif act_name == "clear":
            clear()
        elif act_name == "plant":
            if hot > 0 and has_seed(hot) and get_coins() >= seed_cost(hot):
                may_gieo(hot)
            else:
                may_gieo(chon_hat(x, y, get_coins(), get_weather()))
        # Bón phân miễn phí năng lượng nếu còn phân bón
        if cell_kind(x, y) == "crop" and cell_state(x, y) in ("dry", "growing"):
            if get_fertilizer() > 0 and not cell_fertilized(x, y):
                bon_phan()
        if y % 2 == 0 and x + 1 < w:
            move_right()
        elif y % 2 == 1 and x > 0:
            move_left()
    if y + 1 < h and get_energy() > 0:
        move_down()

# Xay luôn 1 mẻ đặc sản nếu kho đủ nguyên liệu và còn sức
if get_energy() > 0 and inv_count(1) >= 3:
    may_xay(1)
`,
    cpp: `// Mau 4: Day chuyen 5 May + Nong san Sot Gia + Bon phan
using namespace std;

int main() {
    say("Bat day chuyen 5 may!");
    int w = grid_w();
    int h = grid_h();
    int hot = hot_crop();

    for (int y = 0; y < h; y++) {
        int step = (y % 2 == 0) ? 1 : -1;
        int startX = (y % 2 == 0) ? 0 : w - 1;
        for (int i = 0; i < w; i++) {
            if (get_energy() <= 0) break;
            int x = startX + i * step;
            string k = cell_kind(x, y);
            string s = cell_state(x, y);
            string act_name = scan_cell(k, s);
            if (k == "crop" && s == "frozen") {
                may_tuoi();
                if (get_energy() > 0) may_gat();
            } else if (act_name == "harvest") {
                may_gat();
            } else if (act_name == "water") {
                may_tuoi();
            } else if (act_name == "clear") {
                clear();
            } else if (act_name == "plant") {
                if (hot > 0 && has_seed(hot) && get_coins() >= seed_cost(hot)) may_gieo(hot);
                else may_gieo(chon_hat(x, y, get_coins(), get_weather()));
            }
            string curS = cell_state(x, y);
            if (cell_kind(x, y) == "crop" && (curS == "dry" || curS == "growing")) {
                if (get_fertilizer() > 0 && !cell_fertilized(x, y)) bon_phan();
            }
            if (i + 1 < w) {
                if (step == 1) move_right();
                else move_left();
            }
        }
        if (y + 1 < h && get_energy() > 0) move_down();
    }
    if (get_energy() > 0 && inv_count(1) >= 3) may_xay(1);
    return 0;
}
`,
  },
  {
    id: "mutation-hunter",
    name: "Săn Đột Biến",
    shortDesc: "Ưu tiên săn ô starlight/shocked và tự rã đông ô frozen trước khi gặt.",
    badge: "Săn hiếm",
    emoji: "✨",
    python: `# Mẫu 5: Săn cây Đột Biến (ưu tiên starlight > shocked > frozen)
say("Săn cây đột biến hiếm!")
w = grid_w()
h = grid_h()
tried = [[False] * w for _ in range(h)]

def di_toi(tx, ty):
    while my_x() != tx and get_energy() > 0:
        ok = move_right() if my_x() < tx else move_left()
        if not ok:
            break
    while my_y() != ty and get_energy() > 0:
        ok = move_down() if my_y() < ty else move_up()
        if not ok:
            break

while get_energy() > 0:
    bx, by, best_p = -1, -1, -1
    for y in range(h):
        for x in range(w):
            if tried[y][x] or cell_kind(x, y) != "crop":
                continue
            s = cell_state(x, y)
            if s != "ripe" and s != "frozen":
                continue
            dist = abs(x - my_x()) + abs(y - my_y())
            need = dist + (2 if s == "frozen" else 1)
            if need > get_energy():
                continue
            m = cell_mutation(x, y)
            p = cell_value(x, y) - dist * 2
            if m == "starlight":
                p += 500
            elif m == "shocked":
                p += 300
            elif s == "frozen":
                p += 200
            if p > best_p:
                best_p, bx, by = p, x, y
    if bx == -1:
        break
    tried[by][bx] = True
    di_toi(bx, by)
    if my_x() == bx and my_y() == by:
        if cell_state(bx, by) == "frozen":
            water()
        if cell_state(bx, by) == "ripe" and get_energy() > 0:
            harvest()
`,
    cpp: `// Mau 5: San cay Dot Bien (uu tien starlight > shocked > frozen)
using namespace std;

void di_toi(int tx, int ty) {
    while (my_x() != tx && get_energy() > 0) {
        bool ok = (my_x() < tx) ? move_right() : move_left();
        if (!ok) break;
    }
    while (my_y() != ty && get_energy() > 0) {
        bool ok = (my_y() < ty) ? move_down() : move_up();
        if (!ok) break;
    }
}

int main() {
    say("San cay dot bien hiem!");
    int w = grid_w();
    int h = grid_h();
    vector<vector<int>> tried(h, vector<int>(w, 0));

    while (get_energy() > 0) {
        int bx = -1, by = -1, best_p = -1;
        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                if (tried[y][x] || cell_kind(x, y) != "crop") continue;
                string s = cell_state(x, y);
                if (s != "ripe" && s != "frozen") continue;
                int dist = abs(x - my_x()) + abs(y - my_y());
                int need = dist + (s == "frozen" ? 2 : 1);
                if (need > get_energy()) continue;
                string m = cell_mutation(x, y);
                int p = cell_value(x, y) - dist * 2;
                if (m == "starlight") p += 500;
                else if (m == "shocked") p += 300;
                else if (s == "frozen") p += 200;
                if (p > best_p) {
                    best_p = p;
                    bx = x;
                    by = y;
                }
            }
        }
        if (bx == -1) break;
        tried[by][bx] = 1;
        di_toi(bx, by);
        if (my_x() == bx && my_y() == by) {
            if (cell_state(bx, by) == "frozen") water();
            if (cell_state(bx, by) == "ripe" && get_energy() > 0) harvest();
        }
    }
    return 0;
}
`,
  },
];

// ── 8 Compact Quick API Chips ──
export const QUICK_API_CHIPS: QuickApiChip[] = [
  {
    id: "harvest",
    label: "harvest()",
    desc: "Thu hoạch cây chín (100% Xu)",
    insertPy: "harvest()",
    insertCpp: "harvest();",
    category: "act",
  },
  {
    id: "water",
    label: "water()",
    desc: "Tưới cây khô ×2 hoặc rã đông",
    insertPy: "water()",
    insertCpp: "water();",
    category: "act",
  },
  {
    id: "plant",
    label: "plant(1)",
    desc: "Gieo hạt Lúa vàng (#1 miễn phí)",
    insertPy: "plant(1)",
    insertCpp: "plant(1);",
    category: "act",
  },
  {
    id: "clear",
    label: "clear()",
    desc: "Nhổ cỏ dại tại ô hiện tại",
    insertPy: "clear()",
    insertCpp: "clear();",
    category: "act",
  },
  {
    id: "may_tuoi",
    label: "may_tuoi()",
    desc: "Máy Phun Sương tưới diện rộng",
    insertPy: "may_tuoi()",
    insertCpp: "may_tuoi();",
    category: "machine",
  },
  {
    id: "may_gat",
    label: "may_gat()",
    desc: "Máy Gặt tăng thưởng Xu & gặt rộng",
    insertPy: "may_gat()",
    insertCpp: "may_gat();",
    category: "machine",
  },
  {
    id: "may_xay",
    label: "may_xay(1)",
    desc: "Máy Xay chế biến 1 mẻ nông sản từ kho thành Xu",
    insertPy: "may_xay(1)",
    insertCpp: "may_xay(1);",
    category: "machine",
  },
  {
    id: "bon_phan",
    label: "bon_phan()",
    desc: "Bón phân cho cây đang lớn (0 sức, tăng đột biến)",
    insertPy: "bon_phan()",
    insertCpp: "bon_phan();",
    category: "act",
  },
  {
    id: "hot_crop",
    label: "hot_crop()",
    desc: "Đọc mã loại nông sản sốt giá hôm nay (+30% Xu)",
    insertPy: "hot_crop()",
    insertCpp: "hot_crop()",
    category: "read",
  },
  {
    id: "cell_state",
    label: "cell_state(x,y)",
    desc: 'Đọc trạng thái: "ripe", "dry", "frozen"',
    insertPy: "cell_state(x, y)",
    insertCpp: "cell_state(x, y)",
    category: "read",
  },
  {
    id: "move_right",
    label: "move_right()",
    desc: "Bước sang phải 1 ô",
    insertPy: "move_right()",
    insertCpp: "move_right();",
    category: "move",
  },
];

// ── Cô Mây Vietnamese Error Doctor ──
const KNOWN_API_NAMES = API_COMPLETIONS.map((c) => c.name);
const STD_PREFIX_RE = /\bstd\x3a\x3a/;
const STD_PREFIX_DISPLAY = "std" + "::";

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const tmp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = tmp;
    }
  }
  return dp[n];
}

function suggestApiName(unknownName: string): string | null {
  const clean = unknownName.toLowerCase();
  let best: string | null = null;
  let bestDist = 3;
  for (const apiName of KNOWN_API_NAMES) {
    const low = apiName.toLowerCase();
    if (low === clean) return apiName;
    const d = levenshtein(clean, low);
    if (d < bestDist && d <= Math.max(2, Math.floor(apiName.length / 3))) {
      bestDist = d;
      best = apiName;
    }
  }
  return best;
}

export function diagnoseStudentCodeError(
  error: string | null | undefined,
  lang: StudioLanguage,
  runResult?: Partial<StudioRunResponse> | null,
): ErrorDiagnosis | null {
  const raw = (error ?? "").trim();

  if (raw) {
    // Detect errors originating inside stitched Xưởng Máy module files (`mod_*.cpp` or `[module: ...]`)
    const modMatch = raw.match(/mod_(scanner|sprinkler|planter|harvester|mill)\.cpp|\[module:\s*(scanner|sprinkler|planter|harvester|mill)\]/i);
    if (modMatch) {
      const modKey = (modMatch[1] || modMatch[2] || "").toLowerCase();
      const modLabels: Record<string, string> = {
        scanner: "Máy Quét (scanner)",
        sprinkler: "Máy Phun Sương (sprinkler)",
        planter: "Máy Gieo Hạt (planter)",
        harvester: "Máy Gặt (harvester)",
        mill: "Máy Xay (mill)",
      };
      const modLabel = modLabels[modKey] ?? `Module ${modKey}`;
      return {
        badge: `Lỗi ${modLabel.split(" (")[0]}`,
        title: `Lỗi xuất phát từ module ${modLabel} trong Xưởng Máy!`,
        tip: `Hệ thống tự động ghép code ${modLabel} vào trước code Bot chính. Hãy mở Xưởng Máy để kiểm tra cú pháp (hoặc tắt tạm công tắc nguồn của máy đó) rồi chạy lại nhé!`,
      };
    }

    // Shared timeout / infinite loop detection
    if (/time\s*limit|timed?\s*out|quá thời gian|\bTLE\b/i.test(raw)) {
      return {
        badge: "Vòng lặp vô hạn",
        title: "Code chạy quá lâu (có thể bị lặp vô tận)!",
        tip: "Kiểm tra lại điều kiện dừng của vòng while/for (ví dụ kiểm tra get_energy() > 0 hoặc cập nhật biến đếm sau mỗi bước) để Bot không chạy mãi nhé.",
      };
    }

    if (lang === "python") {
      if (/IndentationError|TabError/i.test(raw)) {
        return {
          badge: "Thụt lề PY",
          title: "Sai khoảng trắng thụt lề trong Python!",
          tip: "Mọi dòng bên trong if, elif, else, for, while hoặc def cần thụt vào đều đúng 4 dấu cách (nhấn Tab trong khung code). Không trộn lẫn dấu cách và Tab nhé!",
        };
      }

      if (/SyntaxError/i.test(raw)) {
        if (/expected\s*['"]?:['"]?/i.test(raw) || /\b(if|elif|else|for|while|def)\b/.test(raw)) {
          return {
            badge: "Thiếu dấu :",
            title: "Quên dấu hai chấm (:) ở cuối dòng lệnh!",
            tip: "Trong Python, cuối câu lệnh if, elif, else, for, while và def luôn cần dấu ':' (ví dụ: if cell_state(x, y) == \"ripe\":). Nhớ dùng '==' để so sánh thay vì '='!",
          };
        }
        if (/never closed|unterminated|EOF while scanning|EOL while scanning|unexpected EOF|closing parenthesis/i.test(raw)) {
          return {
            badge: "Thiếu ngoặc/nháy",
            title: "Chưa đóng đủ dấu ngoặc () hoặc dấu nháy \"\"!",
            tip: "Kiểm tra lại từng cặp ngoặc tròn ( ), ngoặc vuông [ ] và cặp nháy \"...\" trên dòng báo lỗi — chỉ cần thiếu 1 dấu đóng là Python sẽ dừng ngay.",
          };
        }
        return {
          badge: "Cú pháp PY",
          title: "Lỗi cú pháp Python!",
          tip: "Kiểm tra kỹ dấu hai chấm ':' sau if/for, phép so sánh '==' (không phải '='), và đóng đủ dấu ngoặc ( ) hoặc nháy \"\" quanh chữ như \"ripe\", \"dry\".",
        };
      }

      const nameMatch = raw.match(/NameError:\s*name\s*['"]([A-Za-z_]\w*)['"]\s*is not defined/i);
      if (nameMatch) {
        const missing = nameMatch[1];
        const guess = suggestApiName(missing);
        if (guess) {
          return {
            badge: "Sai tên hàm",
            title: `Không tìm thấy '${missing}' — ý bạn là ${guess}()?`,
            tip: `Tên hàm game phân biệt chữ hoa/thường và dấu gạch dưới. Hãy sửa '${missing}' thành '${guess}' rồi bấm Chạy lại nhé!`,
          };
        }
        return {
          badge: "Chưa khai báo",
          title: `Biến hoặc hàm '${missing}' chưa được định nghĩa!`,
          tip: `Kiểm tra chính tả của '${missing}' (viết thường/HOA) hoặc gán giá trị ban đầu trước khi dùng (ví dụ: ${missing} = 0). Gõ Ctrl+Space để xem gợi ý hàm game.`,
        };
      }

      if (/IndexError|list index out of range/i.test(raw)) {
        return {
          badge: "Vượt mảng",
          title: "Truy cập vượt quá kích thước mảng / bản đồ!",
          tip: "Chỉ số hợp lệ của cột là 0 .. grid_w() - 1 và hàng là 0 .. grid_h() - 1. Hãy kiểm tra điều kiện 0 <= i < len(arr) trước khi truy cập arr[i].",
        };
      }

      if (/TypeError/i.test(raw)) {
        return {
          badge: "Kiểu dữ liệu",
          title: "Sai kiểu dữ liệu hoặc số lượng tham số hàm!",
          tip: "Ví dụ: cell_state(x, y) cần đủ 2 số nguyên (x, y), còn plant(1) cần mã số 1..5. Nếu ghép chữ với số hãy bọc str(so).",
        };
      }

      if (/ZeroDivisionError/i.test(raw)) {
        return {
          badge: "Chia cho 0",
          title: "Phép chia cho 0 không hợp lệ!",
          tip: "Kiểm tra mẫu số khác 0 (if m > 0:) trước khi thực hiện phép chia / hoặc // nhé.",
        };
      }
    }

    if (lang === "cpp") {
      if (/undefined reference to [`'"]?(?:WinMain|main)[`'"]?|entry point/i.test(raw)) {
        return {
          badge: "Thiếu main()",
          title: "Chương trình C++ chưa có hàm int main()!",
          tip: "Code Bot C++ cần nằm trong khối `int main() { ... return 0; }`. Bạn có thể bấm chọn 1 Mẫu Code nhanh để xem khung chuẩn ngay!",
        };
      }

      if (STD_PREFIX_RE.test(raw)) {
        return {
          badge: "Mẹo C++",
          title: `Không cần gõ ${STD_PREFIX_DISPLAY} trong CodeClass!`,
          tip: `Hệ thống đã gắn sẵn \`using namespace std;\` rồi nên bạn chỉ cần viết gọn \`string\`, \`vector<int>\`, \`abs\`, \`max\` thay vì thêm ${STD_PREFIX_DISPLAY} phía trước nhé.`,
        };
      }

      if (/expected\s*['"];['"]|expected\s*['"],['"]\s*or\s*['"];['"]/i.test(raw)) {
        return {
          badge: "Thiếu dấu ;",
          title: "Quên dấu chấm phẩy (;) ở cuối câu lệnh C++!",
          tip: "Trong C++, mỗi lệnh như `harvest();`, `move_right();` hay khai báo biến đều phải kết thúc bằng `;`. Nhớ kiểm tra cả dòng ngay phía trên dòng trình biên dịch báo lỗi!",
        };
      }

      const undeclaredMatch = raw.match(/[`'"]([A-Za-z_]\w*)[`'"]\s*was not declared in this scope/i);
      if (undeclaredMatch) {
        const missing = undeclaredMatch[1];
        const guess = suggestApiName(missing);
        if (guess) {
          return {
            badge: "Sai tên hàm",
            title: `Không tìm thấy '${missing}' — ý bạn là ${guess}()?`,
            tip: `Hàm game C++ viết chữ thường có gạch dưới. Đổi '${missing}' thành '${guess}' (ví dụ \`${guess}()\`) rồi biên dịch lại nhé!`,
          };
        }
        return {
          badge: "Chưa khai báo",
          title: `Chưa khai báo biến/hàm '${missing}'!`,
          tip: `Trong C++ cần khai báo kiểu trước khi dùng (ví dụ \`int ${missing} = 0;\` hoặc \`string ${missing} = cell_state(x, y);\`). Kiểm tra cả phạm vi ngoặc { } nữa nhé!`,
        };
      }

      if (/expected\s*['"][})]['"]|expected primary-expression|unterminated/i.test(raw)) {
        return {
          badge: "Ngoặc C++",
          title: "Thiếu hoặc dư dấu ngoặc { }, ( ) hoặc dấu nháy \"\"!",
          tip: "Đếm lại từng cặp ngoặc nhọn `{ ... }` của `int main()`, `for`, `if` và cặp ngoặc tròn `( )` quanh điều kiện `if (...)`.",
        };
      }

      if (/no matching function|cannot convert|invalid conversion/i.test(raw)) {
        return {
          badge: "Kiểu tham số",
          title: "Sai kiểu dữ liệu truyền vào hàm!",
          tip: "Kiểm tra lại tham số: `plant(1)` nhận số nguyên `int`, `say(\"...\")` nhận chuỗi `\"...\"` (nháy kép, không dùng nháy đơn `'...'` cho chuỗi dài!).",
        };
      }
    }

    return {
      badge: "Cô Mây nhắc",
      title: "Code gặp lỗi khi biên dịch hoặc chạy thử!",
      tip: raw.length > 180 ? `${raw.slice(0, 177)}...` : raw,
    };
  }

  // ── Runtime Gameplay Diagnosis (even when error === null) ──
  if (!runResult) return null;
  const events = Array.isArray(runResult.events) ? runResult.events : [];
  const passed = runResult.passed === true;
  const score = typeof runResult.score === "number" ? runResult.score : 0;

  // 1. Tried to harvest a frozen crop before calling water()
  const hitFrozen = events.some(
    (ev) => ev.type === "fx" && ev.kind === "warn" && typeof ev.text === "string" && /đóng băng|frozen/i.test(ev.text),
  );
  if (hitFrozen && (!passed || score === 0)) {
    return {
      badge: "Cây đóng băng",
      title: "Cây đang bị đóng băng — cần rã đông trước!",
      tip: 'Khi gặp ô có `cell_state(x, y) == "frozen"`, hãy gọi `water()` (hoặc `may_tuoi()`) để rã đông thành `"ripe"` trước, rồi mới gọi `harvest()` nhé!',
    };
  }

  // 2. Bumped into rock obstacle
  const hitRock = events.some(
    (ev) => ev.type === "bump" && /đá|chặn|rock|block/i.test(ev.reason),
  );
  if (hitRock && !passed) {
    return {
      badge: "Đụng tảng đá",
      title: "Bot va vào tảng đá chắn đường!",
      tip: "Hãy kiểm tra `cell_blocked(nx, ny)` trước khi bước sang ô mới để Bot biết đường rẽ vòng qua tảng đá nhé!",
    };
  }

  // 3. Bumped into map border
  const hitEdge = events.some(
    (ev) => ev.type === "bump" && /mép vườn|hết đường/i.test(ev.reason),
  );
  if (hitEdge && !passed) {
    return {
      badge: "Chạm mép vườn",
      title: "Bot đi chạm mép bản đồ!",
      tip: "Chỉ gọi `move_right()` khi `x + 1 < grid_w()`, `move_left()` khi `x > 0`, `move_down()` khi `y + 1 < grid_h()` để tránh mất nhịp.",
    };
  }

  // 4. Ran out of energy mid-run
  let lastEnergy: number | null = typeof runResult.initialState?.energy === "number" ? runResult.initialState.energy : null;
  let sawEnergyWarn = false;
  for (const ev of events) {
    if (ev.type === "move" || ev.type === "act" || ev.type === "stat") {
      lastEnergy = ev.energy;
    } else if (ev.type === "bump" && /năng lượng|hết sức/i.test(ev.reason)) {
      sawEnergyWarn = true;
    } else if (ev.type === "fx" && ev.kind === "warn" && /hết sức/i.test(ev.text ?? "")) {
      sawEnergyWarn = true;
    }
  }
  if ((sawEnergyWarn || lastEnergy === 0) && !passed) {
    return {
      badge: "Hết năng lượng",
      title: "Bot cạn năng lượng trước khi xong mục tiêu!",
      tip: "Tránh bước thừa vào ô bùn (`cell_cost(x, y) == 2`), đi theo đường zích-zắc ngắn nhất, hoặc dùng `may_tuoi()` / `may_gat()` để xử lý nhiều ô chỉ tốn 1 sức!",
    };
  }

  // 5. Called water() on already ripe/growing/empty tile
  const wastedWater = events.some(
    (ev) => ev.type === "fx" && ev.kind === "warn" && typeof ev.text === "string" && /không cần tưới|đã tưới/i.test(ev.text),
  );
  if (wastedWater && !passed) {
    return {
      badge: "Tưới nhầm ô",
      title: "Bot gọi water() lên ô đã chín hoặc chưa cần tưới!",
      tip: 'Chỉ gọi `water()` khi `cell_kind(x, y) == "crop"` và `cell_state(x, y)` là `"dry"` hoặc `"frozen"`. Nếu cây đã `"ripe"` thì gọi `harvest()` ngay!',
    };
  }

  // 6. Called harvest() on unripe/empty tile
  const earlyHarvest = events.some(
    (ev) => ev.type === "fx" && ev.kind === "warn" && typeof ev.text === "string" && /chưa chín|đang lớn/i.test(ev.text),
  );
  if (earlyHarvest && (!passed || score === 0)) {
    return {
      badge: "Hái quá sớm",
      title: "Bot gọi harvest() khi cây chưa chín!",
      tip: 'Kiểm tra kỹ `cell_state(x, y) == "ripe"` trước khi gọi `harvest()`. Với cây `"dry"`, hãy gọi `water()` để tưới tăng tốc ×2 nhé!',
    };
  }

  // 7. Zero score & zero actions
  const hasAnyAction = events.some((ev) => ev.type === "act" || ev.type === "move" || ev.type === "answer");
  if (!passed && score === 0 && !hasAnyAction) {
    return {
      badge: "Bot đứng yên",
      title: "Bot chưa di chuyển hay thực hiện thao tác nào!",
      tip: "Thử chọn nhanh 1 Mẫu Code (như Đi 1 hàng hoặc Quét 2D zích-zắc) hoặc bấm các chip hàm nhanh để Bot bắt đầu gặt lúa nhé!",
    };
  }

  return null;
}
