/**
 * Language-agnostic plain-token input serializer + Python & C++ helper preambles
 * for the universal `grid` Project Studio world protocol.
 *
 * Design notes:
 * - Zero external dependencies (Python uses only `sys`, C++ uses standard headers).
 * - Helper names (`my_x`, `my_y`, `grid_w`, `grid_h`, `get_values`, ...) intentionally
 *   avoid shadowing common beginner variable names (`n, m, i, j, k, x, y, a, s, l, r, sum, max`).
 * - Local mirror inside the helper lets students query state right after acting with
 *   zero IPC round-trips, while the server's authoritative engine re-validates every
 *   emitted `__CCCMD__` line from scratch.
 */

import type { StudioCommand, WorldState } from "./types";

export const CMD_PREFIX = "__CCCMD__ ";

function cleanToken(value: string): string {
  const s = (value || "").trim().replace(/\s+/g, "_");
  return s.length > 0 ? s : ".";
}

export function serializeGridInput(state: WorldState): string {
  const lines: string[] = [];
  lines.push(
    `${state.width} ${state.height} ${state.actor.x} ${state.actor.y} ${state.energy} ${state.maxEnergy} ${state.paramK}`,
  );
  for (let y = 0; y < state.height; y++) {
    for (let x = 0; x < state.width; x++) {
      const c = state.cells[y][x];
      const e = c.entity;
      lines.push(
        [
          cleanToken(c.terrain),
          e ? cleanToken(e.kind) : ".",
          e ? String(Math.trunc(e.variant)) : "0",
          e ? cleanToken(e.state) : ".",
          e ? String(Math.trunc(e.value)) : "0",
          String(c.blocked ? 1 : 0),
          String(Math.max(1, Math.trunc(c.cost))),
          e && e.mutation ? cleanToken(e.mutation) : ".",
          e && typeof e.remainingSec === "number" ? String(Math.max(0, Math.trunc(e.remainingSec))) : "0",
          e && e.watered ? "1" : "0",
          e && e.fertilized ? "1" : "0",
        ].join(" "),
      );
    }
  }
  lines.push(String(state.queries.length));
  for (const q of state.queries) {
    lines.push(`${Math.trunc(q.l)} ${Math.trunc(q.r)} ${Math.trunc(q.k)}`);
  }
  lines.push(cleanToken(state.weather || "sunny"));
  const fm = state.farmMeta;
  if (fm) {
    const unlocked = [1, 2, 3, 4, 5].map((v) => (fm.unlockedVariants.includes(v) ? "1" : "0"));
    const sc = [0, 1, 2, 3, 4].map((i) => String(Math.max(0, Math.trunc(fm.seedCosts[i] ?? 0))));
    const cv = [0, 1, 2, 3, 4].map((i) => String(Math.max(1, Math.trunc(fm.cropValues[i] ?? 10))));
    const cg = [0, 1, 2, 3, 4].map((i) => String(Math.max(0, Math.trunc(fm.cropGrowthSec[i] ?? 0))));
    const ml = fm.machineLevels ?? {};
    const mArr = ["scanner", "sprinkler", "planter", "harvester", "mill"].map((k) =>
      String(Math.max(1, Math.min(3, Math.trunc(ml[k] ?? 1)))),
    );
    const invArr = [0, 1, 2, 3, 4].map((i) => String(Math.max(0, Math.trunc(fm.inventory?.[i] ?? 0))));
    const fertTok = String(Math.max(0, Math.trunc(fm.fertilizer ?? 0)));
    const hotTok = String(Math.max(0, Math.min(5, Math.trunc(fm.hotCrop ?? 0))));
    lines.push(
      [
        fm.realTimeGrowth ? "1" : "0",
        String(Math.max(0, Math.trunc(fm.coins))),
        fm.autoWaterDry ? "1" : "0",
        ...unlocked,
        ...sc,
        ...cv,
        ...cg,
        ...mArr,
        ...invArr,
        fertTok,
        hotTok,
      ].join(" "),
    );
  } else {
    lines.push("0 0 0 1 1 1 1 1 0 0 0 0 0 10 10 10 10 10 0 0 0 0 0 1 1 1 1 1 0 0 0 0 0 0 0");
  }
  return lines.join("\n") + "\n";
}

export const PYTHON_GRID_PREAMBLE = [
  "import sys as _cc_sys",
  "try:",
  "    _cc_sys.stdout.reconfigure(encoding='utf-8', errors='replace')",
  "    _cc_sys.stderr.reconfigure(encoding='utf-8', errors='replace')",
  "    _cc_sys.stdin.reconfigure(encoding='utf-8', errors='replace')",
  "except Exception:",
  "    pass",
  "_cc_w = 0; _cc_h = 0; _cc_x = 0; _cc_y = 0; _cc_energy = 0; _cc_max_energy = 0; _cc_k = 0; _cc_score = 0; _cc_weather = 'sunny'",
  "_cc_rt = 0; _cc_coins = 0; _cc_autowater = 0",
  "_cc_unlocked = [0, 1, 1, 1, 1, 1]; _cc_scost = [0, 0, 0, 0, 0, 0]; _cc_cval = [0, 10, 10, 10, 10, 10]; _cc_cgrow = [0, 0, 0, 0, 0, 0]",
  "_cc_mlev = {'scanner': 1, 'sprinkler': 1, 'planter': 1, 'harvester': 1, 'mill': 1}",
  "_cc_inv = [0, 0, 0, 0, 0, 0]; _cc_fert = 0; _cc_hot = 0",
  "_cc_grid = []; _cc_queries = []; _cc_inited = False",
  "def _cc_emit(_s):",
  "    _cc_sys.stdout.write('__CCCMD__ ' + _s + '\\n')",
  "def _cc_safe(_s):",
  "    return str(_s).replace('\\r', ' ').replace('\\n', ' ').replace('|', '/').strip()",
  "def _cc_init():",
  "    global _cc_w, _cc_h, _cc_x, _cc_y, _cc_energy, _cc_max_energy, _cc_k, _cc_weather, _cc_grid, _cc_queries, _cc_inited, _cc_rt, _cc_coins, _cc_autowater, _cc_unlocked, _cc_scost, _cc_cval, _cc_cgrow, _cc_mlev, _cc_inv, _cc_fert, _cc_hot",
  "    if _cc_inited: return",
  "    _cc_inited = True",
  "    _tok = _cc_sys.stdin.read().split()",
  "    if len(_tok) < 7: return",
  "    _cc_w = int(_tok[0]); _cc_h = int(_tok[1])",
  "    _cc_x = int(_tok[2]); _cc_y = int(_tok[3])",
  "    _cc_energy = int(_tok[4]); _cc_max_energy = int(_tok[5]); _cc_k = int(_tok[6])",
  "    _p = 7",
  "    _cc_grid = []",
  "    for _yy in range(_cc_h):",
  "        _row = []",
  "        for _xx in range(_cc_w):",
  "            if _p + 10 >= len(_tok):",
  "                _row.append(['soil','',0,'',0,0,1,'',0,0,0]); continue",
  "            _tr = '' if _tok[_p] == '.' else _tok[_p]",
  "            _kd = '' if _tok[_p+1] == '.' else _tok[_p+1]",
  "            _vr = int(_tok[_p+2])",
  "            _st = '' if _tok[_p+3] == '.' else _tok[_p+3]",
  "            _vl = int(_tok[_p+4])",
  "            _bl = int(_tok[_p+5])",
  "            _cs = int(_tok[_p+6])",
  "            _mt = '' if _tok[_p+7] == '.' else _tok[_p+7]",
  "            _rm = int(_tok[_p+8])",
  "            _wt = int(_tok[_p+9])",
  "            _fz = int(_tok[_p+10])",
  "            _row.append([_tr, _kd, _vr, _st, _vl, _bl, _cs, _mt, _rm, _wt, _fz])",
  "            _p += 11",
  "        _cc_grid.append(_row)",
  "    _cc_queries = []",
  "    if _p < len(_tok):",
  "        _qn = int(_tok[_p]); _p += 1",
  "        for _ in range(_qn):",
  "            if _p + 2 < len(_tok):",
  "                _cc_queries.append((int(_tok[_p]), int(_tok[_p+1]), int(_tok[_p+2])))",
  "                _p += 3",
  "    if _p < len(_tok):",
  "        _cc_weather = 'sunny' if _tok[_p] == '.' else _tok[_p]; _p += 1",
  "    if _p + 22 < len(_tok):",
  "        _cc_rt = int(_tok[_p]); _cc_coins = int(_tok[_p+1]); _cc_autowater = int(_tok[_p+2]); _p += 3",
  "        _cc_unlocked = [0] + [int(_tok[_p+i]) for i in range(5)]; _p += 5",
  "        _cc_scost = [0] + [int(_tok[_p+i]) for i in range(5)]; _p += 5",
  "        _cc_cval = [0] + [int(_tok[_p+i]) for i in range(5)]; _p += 5",
  "        _cc_cgrow = [0] + [int(_tok[_p+i]) for i in range(5)]; _p += 5",
  "    if _p + 4 < len(_tok):",
  "        _cc_mlev = {'scanner': int(_tok[_p]), 'sprinkler': int(_tok[_p+1]), 'planter': int(_tok[_p+2]), 'harvester': int(_tok[_p+3]), 'mill': int(_tok[_p+4])}; _p += 5",
  "    if _p + 6 < len(_tok):",
  "        _cc_inv = [0] + [int(_tok[_p+i]) for i in range(5)]; _cc_fert = int(_tok[_p+5]); _cc_hot = int(_tok[_p+6]); _p += 7",
  "def grid_w(): _cc_init(); return _cc_w",
  "def grid_h(): _cc_init(); return _cc_h",
  "def my_x(): _cc_init(); return _cc_x",
  "def my_y(): _cc_init(); return _cc_y",
  "def get_energy(): _cc_init(); return _cc_energy",
  "def get_max_energy(): _cc_init(); return _cc_max_energy",
  "def get_score(): _cc_init(); return _cc_score",
  "def get_k(): _cc_init(); return _cc_k",
  "def in_bounds(cx, cy): _cc_init(); return 0 <= int(cx) < _cc_w and 0 <= int(cy) < _cc_h",
  "def cell_terrain(cx, cy=0):",
  "    _cc_init(); cx = int(cx); cy = int(cy)",
  "    return _cc_grid[cy][cx][0] if in_bounds(cx, cy) else ''",
  "def cell_kind(cx, cy=0):",
  "    _cc_init(); cx = int(cx); cy = int(cy)",
  "    return _cc_grid[cy][cx][1] if in_bounds(cx, cy) else ''",
  "def cell_type(cx, cy=0):",
  "    _cc_init(); cx = int(cx); cy = int(cy)",
  "    return _cc_grid[cy][cx][2] if in_bounds(cx, cy) else 0",
  "def cell_state(cx, cy=0):",
  "    _cc_init(); cx = int(cx); cy = int(cy)",
  "    return _cc_grid[cy][cx][3] if in_bounds(cx, cy) else ''",
  "def cell_value(cx, cy=0):",
  "    _cc_init(); cx = int(cx); cy = int(cy)",
  "    return _cc_grid[cy][cx][4] if in_bounds(cx, cy) else 0",
  "def cell_blocked(cx, cy=0):",
  "    _cc_init(); cx = int(cx); cy = int(cy)",
  "    return bool(_cc_grid[cy][cx][5]) if in_bounds(cx, cy) else True",
  "def cell_cost(cx, cy=0):",
  "    _cc_init(); cx = int(cx); cy = int(cy)",
  "    return _cc_grid[cy][cx][6] if in_bounds(cx, cy) else 999",
  "def cell_mutation(cx, cy=0):",
  "    _cc_init(); cx = int(cx); cy = int(cy)",
  "    return _cc_grid[cy][cx][7] if in_bounds(cx, cy) else ''",
  "def cell_remaining(cx, cy=0):",
  "    _cc_init(); cx = int(cx); cy = int(cy)",
  "    return _cc_grid[cy][cx][8] if in_bounds(cx, cy) else 0",
  "def cell_watered(cx, cy=0):",
  "    _cc_init(); cx = int(cx); cy = int(cy)",
  "    return bool(_cc_grid[cy][cx][9]) if in_bounds(cx, cy) else False",
  "def cell_fertilized(cx, cy=0):",
  "    _cc_init(); cx = int(cx); cy = int(cy)",
  "    return bool(_cc_grid[cy][cx][10]) if in_bounds(cx, cy) else False",
  "def get_coins(): _cc_init(); return _cc_coins",
  "def inv_count(crop_type):",
  "    _cc_init(); v = int(crop_type); return _cc_inv[v] if 1 <= v <= 5 else 0",
  "def get_fertilizer(): _cc_init(); return _cc_fert",
  "def hot_crop(): _cc_init(); return _cc_hot",
  "def seed_cost(crop_type):",
  "    _cc_init(); v = max(1, min(5, int(crop_type))); return _cc_scost[v]",
  "def has_seed(crop_type):",
  "    _cc_init(); v = int(crop_type); return 1 <= v <= 5 and bool(_cc_unlocked[v])",
  "def machine_level(name):",
  "    _cc_init(); return int(_cc_mlev.get(str(name).lower(), 1))",
  "def get_weather(): _cc_init(); return _cc_weather",
  "def get_values(row=0):",
  "    _cc_init(); row = int(row)",
  "    return [_cc_grid[row][i][4] for i in range(_cc_w)] if 0 <= row < _cc_h else []",
  "def get_types(row=0):",
  "    _cc_init(); row = int(row)",
  "    return [_cc_grid[row][i][2] for i in range(_cc_w)] if 0 <= row < _cc_h else []",
  "def query_count(): _cc_init(); return len(_cc_queries)",
  "def query_l(idx): _cc_init(); return _cc_queries[int(idx)][0]",
  "def query_r(idx): _cc_init(); return _cc_queries[int(idx)][1]",
  "def query_k(idx): _cc_init(); return _cc_queries[int(idx)][2]",
  "def move(direction):",
  "    global _cc_x, _cc_y, _cc_energy",
  "    _cc_init(); d = str(direction).upper()",
  "    _cc_emit('move ' + d)",
  "    dx, dy = {'E':(1,0),'W':(-1,0),'N':(0,-1),'S':(0,1)}.get(d, (0,0))",
  "    nx, ny = _cc_x + dx, _cc_y + dy",
  "    if in_bounds(nx, ny) and not _cc_grid[ny][nx][5]:",
  "        cost = _cc_grid[ny][nx][6]",
  "        if _cc_energy < 0 or _cc_energy >= cost:",
  "            _cc_x, _cc_y = nx, ny",
  "            if _cc_energy >= 0: _cc_energy -= cost",
  "            return True",
  "    return False",
  "def move_right(): return move('E')",
  "def move_left(): return move('W')",
  "def move_up(): return move('N')",
  "def move_down(): return move('S')",
  "def go_to(cx, cy=0):",
  "    global _cc_x, _cc_y",
  "    _cc_init(); cx = int(cx); cy = int(cy)",
  "    _cc_emit(f'goto {cx} {cy}')",
  "    if in_bounds(cx, cy) and not _cc_grid[cy][cx][5]:",
  "        _cc_x, _cc_y = cx, cy; return True",
  "    return False",
  "def act(kind, arg=0):",
  "    global _cc_energy, _cc_score, _cc_coins, _cc_fert",
  "    _cc_init(); k = str(kind).lower(); a = int(arg)",
  "    _cc_emit(f'act {k} {a}')",
  "    if (k != 'fertilize' and _cc_energy == 0) or not in_bounds(_cc_x, _cc_y): return False",
  "    c = _cc_grid[_cc_y][_cc_x]",
  "    if k == 'harvest' and c[1] == 'crop' and c[3] == 'ripe':",
  "        if _cc_energy > 0: _cc_energy -= 1",
  "        _v = c[2]",
  "        _base = int(c[4] * 1.3 + 0.5) if (_cc_rt == 1 and _cc_hot > 0 and _v == _cc_hot) else c[4]",
  "        _slv = _cc_mlev.get('scanner', 1)",
  "        _sb = 4 if _slv >= 3 else (2 if _slv == 2 else 0)",
  "        _gain = _base + _sb",
  "        _cc_score += _gain",
  "        if 1 <= _v <= 5: _cc_inv[_v] += 1",
  "        if _cc_rt == 1: _cc_coins += _gain; c[0] = 'wet' if _cc_autowater else 'soil'; c[8] = 0; c[9] = 0",
  "        c[1] = ''; c[2] = 0; c[3] = ''; c[4] = 0; c[10] = 0; return True",
  "    if k == 'water' and c[1] == 'crop' and c[3] in ('dry', 'frozen'):",
  "        if _cc_energy > 0: _cc_energy -= 1",
  "        c[0] = 'wet'",
  "        if _cc_rt == 1 and c[3] == 'dry':",
  "            c[3] = 'growing'; c[9] = 1; c[8] = max(1, (c[8] + 1) // 2); return True",
  "        c[3] = 'ripe'; return True",
  "    if k == 'clear' and c[1] == 'weed':",
  "        if _cc_energy > 0: _cc_energy -= 1",
  "        c[1] = ''; c[2] = 0; c[3] = ''; c[4] = 0; c[10] = 0; return True",
  "    if k == 'plant' and c[1] == '' and c[0] in ('soil','wet'):",
  "        v = max(1, min(5, a))",
  "        if _cc_rt == 1:",
  "            if not _cc_unlocked[v] or _cc_coins < _cc_scost[v]: return False",
  "            _cc_coins -= _cc_scost[v]",
  "            if _cc_energy > 0: _cc_energy -= 1",
  "            c[0] = 'wet' if _cc_autowater else 'soil'",
  "            c[1] = 'crop'; c[2] = v; c[3] = 'growing' if _cc_autowater else 'dry'; c[4] = _cc_cval[v]",
  "            c[9] = 1 if _cc_autowater else 0; c[8] = max(1, (_cc_cgrow[v] + 1) // 2) if _cc_autowater else _cc_cgrow[v]; c[10] = 0",
  "            return True",
  "        if _cc_energy > 0: _cc_energy -= 1",
  "        c[1] = 'crop'; c[2] = v; c[3] = 'dry'; c[4] = 10; c[10] = 0; return True",
  "    if k == 'sprinkler':",
  "        _lv = _cc_mlev.get('sprinkler', 1)",
  "        _ds = [(-1,-1),(0,-1),(1,-1),(-1,0),(0,0),(1,0),(-1,1),(0,1),(1,1)] if _lv >= 3 else ([(0,0),(1,0),(-1,0),(0,1),(0,-1)] if _lv == 2 else [(0,0)])",
  "        _hit = 0",
  "        for _dx, _dy in _ds:",
  "            _tx, _ty = _cc_x + _dx, _cc_y + _dy",
  "            if in_bounds(_tx, _ty):",
  "                _tc = _cc_grid[_ty][_tx]",
  "                if _tc[1] == 'crop' and _tc[3] in ('dry', 'frozen'):",
  "                    _tc[0] = 'wet'",
  "                    if _cc_rt == 1 and _tc[3] == 'dry': _tc[3] = 'growing'; _tc[9] = 1; _tc[8] = max(1, (_tc[8] + 1) // 2)",
  "                    else: _tc[3] = 'ripe'",
  "                    _hit += 1",
  "        if _hit > 0 and _cc_energy > 0: _cc_energy -= 1",
  "        return _hit > 0",
  "    if k == 'planter':",
  "        _lv = _cc_mlev.get('planter', 1); _v = max(1, min(5, a))",
  "        _ts = [(_cc_x, _cc_y), (_cc_x + 1, _cc_y)] if _lv >= 3 else [(_cc_x, _cc_y)]",
  "        _disc = 0.75 if _lv >= 3 else (0.85 if _lv == 2 else 1.0)",
  "        _cost = int(_cc_scost[_v] * _disc) if _cc_rt == 1 else 0",
  "        _hit = 0",
  "        for _tx, _ty in _ts:",
  "            if in_bounds(_tx, _ty):",
  "                _tc = _cc_grid[_ty][_tx]",
  "                if _tc[1] == '' and _tc[0] in ('soil','wet'):",
  "                    if _cc_rt == 1:",
  "                        if not _cc_unlocked[_v] or _cc_coins < _cost: continue",
  "                        _cc_coins -= _cost",
  "                        _tc[0] = 'wet' if _cc_autowater else 'soil'; _tc[1] = 'crop'; _tc[2] = _v; _tc[3] = 'growing' if _cc_autowater else 'dry'; _tc[4] = _cc_cval[_v]",
  "                        _tc[9] = 1 if _cc_autowater else 0; _tc[8] = max(1, (_cc_cgrow[_v] + 1) // 2) if _cc_autowater else _cc_cgrow[_v]; _tc[10] = 0",
  "                    else: _tc[1] = 'crop'; _tc[2] = _v; _tc[3] = 'dry'; _tc[4] = 10; _tc[10] = 0",
  "                    _hit += 1",
  "        if _hit > 0 and _cc_energy > 0: _cc_energy -= 1",
  "        return _hit > 0",
  "    if k == 'harvester':",
  "        _lv = _cc_mlev.get('harvester', 1); _slv = _cc_mlev.get('scanner', 1)",
  "        _sb = 4 if _slv >= 3 else (2 if _slv == 2 else 0)",
  "        _mult = 1.35 if _lv >= 3 else (1.2 if _lv == 2 else 1.0)",
  "        _ts = [(_cc_x, _cc_y), (_cc_x + 1, _cc_y)] if _lv >= 3 else [(_cc_x, _cc_y)]",
  "        _hit = 0",
  "        for _tx, _ty in _ts:",
  "            if in_bounds(_tx, _ty):",
  "                _tc = _cc_grid[_ty][_tx]",
  "                if _tc[1] == 'crop' and _tc[3] == 'ripe':",
  "                    _v = _tc[2]",
  "                    _base = int(_tc[4] * 1.3 + 0.5) if (_cc_rt == 1 and _cc_hot > 0 and _v == _cc_hot) else _tc[4]",
  "                    _val = int(_base * _mult + 0.5) + _sb",
  "                    _cc_score += _val",
  "                    if 1 <= _v <= 5: _cc_inv[_v] += 1",
  "                    if _cc_rt == 1: _cc_coins += _val; _tc[0] = 'wet' if _cc_autowater else 'soil'; _tc[8] = 0; _tc[9] = 0",
  "                    _tc[1] = ''; _tc[2] = 0; _tc[3] = ''; _tc[4] = 0; _tc[10] = 0; _hit += 1",
  "        if _hit > 0 and _cc_energy > 0: _cc_energy -= 1",
  "        return _hit > 0",
  "    if k == 'mill':",
  "        _need = [0, 3, 2, 2, 2, 1]; _bc = [0, 45, 68, 210, 500, 620]",
  "        if 1 <= a <= 5 and _cc_inv[a] >= _need[a]:",
  "            _mlv = _cc_mlev.get('mill', 1)",
  "            _mm = 1.70 if _mlv >= 3 else (1.45 if _mlv == 2 else 1.25)",
  "            _gain = int(_bc[a] * _mm + 0.5)",
  "            _cc_inv[a] -= _need[a]; _cc_score += _gain",
  "            if _cc_rt == 1: _cc_coins += _gain",
  "            if _cc_energy > 0: _cc_energy -= 1",
  "            return True",
  "        return False",
  "    if k == 'fertilize':",
  "        if c[1] == 'crop' and c[3] in ('dry', 'growing') and c[10] == 0 and _cc_fert > 0:",
  "            _cc_fert -= 1; c[10] = 1; return True",
  "        return False",
  "    return False",
  "def harvest(): return act('harvest', 0)",
  "def water(): return act('water', 0)",
  "def clear(): return act('clear', 0)",
  "def clear_weed(): return act('clear', 0)",
  "def plant(crop_type=1): return act('plant', crop_type)",
  "def may_tuoi(): return act('sprinkler', 0)",
  "def may_gieo(crop_type=1): return act('planter', crop_type)",
  "def may_gat(): return act('harvester', 0)",
  "def may_xay(crop_type=1): return act('mill', crop_type)",
  "def bon_phan(): return act('fertilize', 0)",
  "def fertilize(): return act('fertilize', 0)",
  "def mark(cx, cy=0, tag='gold'):",
  "    _cc_init(); _cc_emit(f'mark {int(cx)} {int(cy)} {_cc_safe(tag) or \"gold\"}')",
  "def highlight_range(l, r, color='gold', label='', row=0):",
  "    _cc_init(); _cc_emit(f'hl_range {int(l)} {int(r)} {int(row)} {_cc_safe(color) or \"gold\"}|{_cc_safe(label)}')",
  "def highlight_cell(cx, cy=0, color='sky', label=''):",
  "    _cc_init(); _cc_emit(f'hl_cell {int(cx)} {int(cy)} {_cc_safe(color) or \"sky\"}|{_cc_safe(label)}')",
  "def clear_highlight(): _cc_init(); _cc_emit('hl_clear')",
  "def watch(name, value):",
  "    _cc_init()",
  "    if isinstance(value, (list, tuple)):",
  "        raw = '[' + ','.join(str(int(v)) if isinstance(v, (int, float, bool)) else _cc_safe(v) for v in value[:32]) + ']'",
  "    else:",
  "        raw = _cc_safe(value)",
  "    _cc_emit(f'watch {_cc_safe(name)[:24]}|{raw[:240]}')",
  "def say(text, tone='info'):",
  "    _cc_init(); _cc_emit(f'say {_cc_safe(tone) or \"info\"}|{_cc_safe(text)[:120]}')",
  "def submit_num(val): _cc_init(); _cc_emit(f'ans_num {int(val)}')",
  "def submit_range(l, r): _cc_init(); _cc_emit(f'ans_range {int(l)} {int(r)}')",
  "def submit_cell(cx, cy): _cc_init(); _cc_emit(f'ans_cell {int(cx)} {int(cy)}')",
  "def submit_list(vals):",
  "    _cc_init()",
  "    _cc_emit('ans_list ' + ','.join(str(int(v)) for v in vals))",
  "_cc_init()",
].join("\n") + "\n";

export const PYTHON_PREAMBLE_LINES = PYTHON_GRID_PREAMBLE.split("\n").length - 1;

export const CPP_GRID_PREAMBLE = String.raw`#include <algorithm>
#include <array>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <iostream>
#include <map>
#include <numeric>
#include <queue>
#include <set>
#include <sstream>
#include <string>
#include <unordered_map>
#include <unordered_set>
#include <utility>
#include <vector>

namespace __cc {
struct Cell {
  std::string terrain;
  std::string kind;
  int variant = 0;
  std::string state;
  int value = 0;
  int blocked = 0;
  int cost = 1;
  std::string mutation;
  int rem = 0;
  int watered = 0;
  int fertilized = 0;
};
struct Query { int l = 0, r = 0, k = 0; };
static int w = 0, h = 0, ax = 0, ay = 0, en = 0, max_en = 0, kv = 0, sc = 0;
static std::string weather_id = "sunny";
static int rt = 0, coins = 0, autowater = 0;
static int unlocked[6] = {0, 1, 1, 1, 1, 1};
static int scost[6] = {0, 0, 0, 0, 0, 0};
static int cval[6] = {0, 10, 10, 10, 10, 10};
static int cgrow[6] = {0, 0, 0, 0, 0, 0};
static int mlev[5] = {1, 1, 1, 1, 1};
static int inv[6] = {0, 0, 0, 0, 0, 0};
static int fert = 0, hot_crop_id = 0;
static bool inited = false;
static std::vector<std::vector<Cell>> grid;
static std::vector<Query> queries;

inline std::string safe(const std::string& s, size_t limit = 160) {
  std::string out;
  out.reserve(std::min(s.size(), limit));
  for (char ch : s) {
    if (out.size() >= limit) break;
    if (ch == '\n' || ch == '\r') out.push_back(' ');
    else if (ch == '|') out.push_back('/');
    else out.push_back(ch);
  }
  return out;
}

inline void emit(const std::string& line) {
  std::cout << "__CCCMD__ " << line << '\n';
}

inline void init() {
  if (inited) return;
  inited = true;
  if (!(std::cin >> w >> h >> ax >> ay >> en >> max_en >> kv)) { w = h = 0; return; }
  grid.assign(h, std::vector<Cell>(w));
  for (int y = 0; y < h; ++y) {
    for (int x = 0; x < w; ++x) {
      Cell c;
      if (std::cin >> c.terrain >> c.kind >> c.variant >> c.state >> c.value >> c.blocked >> c.cost >> c.mutation >> c.rem >> c.watered >> c.fertilized) {
        if (c.terrain == ".") c.terrain.clear();
        if (c.kind == ".") c.kind.clear();
        if (c.state == ".") c.state.clear();
        if (c.mutation == ".") c.mutation.clear();
      }
      grid[y][x] = c;
    }
  }
  int qn = 0;
  if (std::cin >> qn) {
    queries.resize(std::max(0, qn));
    for (int i = 0; i < qn; ++i) {
      std::cin >> queries[i].l >> queries[i].r >> queries[i].k;
    }
  }
  std::string wt;
  if (std::cin >> wt && wt != ".") weather_id = wt;
  if (std::cin >> rt >> coins >> autowater) {
    for (int i = 1; i <= 5; ++i) std::cin >> unlocked[i];
    for (int i = 1; i <= 5; ++i) std::cin >> scost[i];
    for (int i = 1; i <= 5; ++i) std::cin >> cval[i];
    for (int i = 1; i <= 5; ++i) std::cin >> cgrow[i];
  }
  for (int i = 0; i < 5; ++i) {
    int lv = 1;
    if (std::cin >> lv) mlev[i] = std::max(1, std::min(3, lv));
  }
  for (int i = 1; i <= 5; ++i) {
    int q = 0;
    if (std::cin >> q) inv[i] = std::max(0, q);
  }
  if (std::cin >> fert) fert = std::max(0, fert);
  if (std::cin >> hot_crop_id) hot_crop_id = std::max(0, std::min(5, hot_crop_id));
}
struct AutoInit { AutoInit() { init(); } };
static AutoInit _auto_init;
} // namespace __cc

inline int grid_w() { __cc::init(); return __cc::w; }
inline int grid_h() { __cc::init(); return __cc::h; }
inline int my_x() { __cc::init(); return __cc::ax; }
inline int my_y() { __cc::init(); return __cc::ay; }
inline int get_energy() { __cc::init(); return __cc::en; }
inline int get_max_energy() { __cc::init(); return __cc::max_en; }
inline int get_score() { __cc::init(); return __cc::sc; }
inline int get_k() { __cc::init(); return __cc::kv; }
inline bool in_bounds(int cx, int cy) { __cc::init(); return cx >= 0 && cx < __cc::w && cy >= 0 && cy < __cc::h; }
inline std::string cell_terrain(int cx, int cy = 0) { return in_bounds(cx, cy) ? __cc::grid[cy][cx].terrain : ""; }
inline std::string cell_kind(int cx, int cy = 0) { return in_bounds(cx, cy) ? __cc::grid[cy][cx].kind : ""; }
inline int cell_type(int cx, int cy = 0) { return in_bounds(cx, cy) ? __cc::grid[cy][cx].variant : 0; }
inline std::string cell_state(int cx, int cy = 0) { return in_bounds(cx, cy) ? __cc::grid[cy][cx].state : ""; }
inline int cell_value(int cx, int cy = 0) { return in_bounds(cx, cy) ? __cc::grid[cy][cx].value : 0; }
inline bool cell_blocked(int cx, int cy = 0) { return in_bounds(cx, cy) ? (__cc::grid[cy][cx].blocked != 0) : true; }
inline int cell_cost(int cx, int cy = 0) { return in_bounds(cx, cy) ? __cc::grid[cy][cx].cost : 999; }
inline std::string cell_mutation(int cx, int cy = 0) { return in_bounds(cx, cy) ? __cc::grid[cy][cx].mutation : ""; }
inline int cell_remaining(int cx, int cy = 0) { return in_bounds(cx, cy) ? __cc::grid[cy][cx].rem : 0; }
inline bool cell_watered(int cx, int cy = 0) { return in_bounds(cx, cy) ? (__cc::grid[cy][cx].watered != 0) : false; }
inline bool cell_fertilized(int cx, int cy = 0) { return in_bounds(cx, cy) ? (__cc::grid[cy][cx].fertilized != 0) : false; }
inline int get_coins() { __cc::init(); return __cc::coins; }
inline int inv_count(int crop_type) { __cc::init(); return (crop_type >= 1 && crop_type <= 5) ? __cc::inv[crop_type] : 0; }
inline int get_fertilizer() { __cc::init(); return __cc::fert; }
inline int hot_crop() { __cc::init(); return __cc::hot_crop_id; }
inline int seed_cost(int crop_type) { __cc::init(); int v = std::max(1, std::min(5, crop_type)); return __cc::scost[v]; }
inline bool has_seed(int crop_type) { __cc::init(); return crop_type >= 1 && crop_type <= 5 && (__cc::unlocked[crop_type] != 0); }
inline int machine_level(const std::string& name) {
  __cc::init();
  if (name == "scanner") return __cc::mlev[0];
  if (name == "sprinkler") return __cc::mlev[1];
  if (name == "planter") return __cc::mlev[2];
  if (name == "harvester") return __cc::mlev[3];
  if (name == "mill") return __cc::mlev[4];
  return 1;
}
inline std::string get_weather() { __cc::init(); return __cc::weather_id; }
inline std::vector<int> get_values(int row = 0) {
  __cc::init();
  std::vector<int> v;
  if (row < 0 || row >= __cc::h) return v;
  v.reserve(__cc::w);
  for (int i = 0; i < __cc::w; ++i) v.push_back(__cc::grid[row][i].value);
  return v;
}
inline std::vector<int> get_types(int row = 0) {
  __cc::init();
  std::vector<int> v;
  if (row < 0 || row >= __cc::h) return v;
  v.reserve(__cc::w);
  for (int i = 0; i < __cc::w; ++i) v.push_back(__cc::grid[row][i].variant);
  return v;
}
inline int query_count() { __cc::init(); return static_cast<int>(__cc::queries.size()); }
inline int query_l(int idx) { __cc::init(); return __cc::queries.at(idx).l; }
inline int query_r(int idx) { __cc::init(); return __cc::queries.at(idx).r; }
inline int query_k(int idx) { __cc::init(); return __cc::queries.at(idx).k; }

inline bool move_dir(const std::string& d) {
  __cc::init();
  std::string u = d;
  for (char& ch : u) if (ch >= 'a' && ch <= 'z') ch = char(ch - 'a' + 'A');
  __cc::emit("move " + u);
  int dx = 0, dy = 0;
  if (u == "E") dx = 1; else if (u == "W") dx = -1; else if (u == "N") dy = -1; else if (u == "S") dy = 1;
  int nx = __cc::ax + dx, ny = __cc::ay + dy;
  if (in_bounds(nx, ny) && !__cc::grid[ny][nx].blocked) {
    int cost = __cc::grid[ny][nx].cost;
    if (__cc::en < 0 || __cc::en >= cost) {
      __cc::ax = nx; __cc::ay = ny;
      if (__cc::en >= 0) __cc::en -= cost;
      return true;
    }
  }
  return false;
}
inline bool move_right() { return move_dir("E"); }
inline bool move_left() { return move_dir("W"); }
inline bool move_up() { return move_dir("N"); }
inline bool move_down() { return move_dir("S"); }
inline bool go_to(int cx, int cy = 0) {
  __cc::init();
  __cc::emit("goto " + std::to_string(cx) + " " + std::to_string(cy));
  if (in_bounds(cx, cy) && !__cc::grid[cy][cx].blocked) { __cc::ax = cx; __cc::ay = cy; return true; }
  return false;
}
inline bool act(const std::string& kind, int arg = 0) {
  __cc::init();
  std::string k = kind;
  for (char& ch : k) if (ch >= 'A' && ch <= 'Z') ch = char(ch - 'A' + 'a');
  __cc::emit("act " + k + " " + std::to_string(arg));
  if ((k != "fertilize" && __cc::en == 0) || !in_bounds(__cc::ax, __cc::ay)) return false;
  auto& c = __cc::grid[__cc::ay][__cc::ax];
  if (k == "harvest" && c.kind == "crop" && c.state == "ripe") {
    if (__cc::en > 0) --__cc::en;
    int v = c.variant;
    int base = (__cc::rt == 1 && __cc::hot_crop_id > 0 && v == __cc::hot_crop_id) ? int(std::llround(c.value * 1.3)) : c.value;
    int sb = __cc::mlev[0] >= 3 ? 4 : (__cc::mlev[0] == 2 ? 2 : 0);
    int gain = base + sb;
    __cc::sc += gain;
    if (v >= 1 && v <= 5) ++__cc::inv[v];
    if (__cc::rt == 1) { __cc::coins += gain; c.terrain = __cc::autowater ? "wet" : "soil"; c.rem = 0; c.watered = 0; }
    c.kind.clear(); c.variant = 0; c.state.clear(); c.value = 0; c.fertilized = 0; return true;
  }
  if (k == "water" && c.kind == "crop" && (c.state == "dry" || c.state == "frozen")) {
    if (__cc::en > 0) --__cc::en;
    c.terrain = "wet";
    if (__cc::rt == 1 && c.state == "dry") {
      c.state = "growing"; c.watered = 1; c.rem = std::max(1, (c.rem + 1) / 2); return true;
    }
    c.state = "ripe"; return true;
  }
  if (k == "clear" && c.kind == "weed") {
    if (__cc::en > 0) --__cc::en;
    c.kind.clear(); c.variant = 0; c.state.clear(); c.value = 0; c.fertilized = 0; return true;
  }
  if (k == "plant" && c.kind.empty() && (c.terrain == "soil" || c.terrain == "wet")) {
    int v = std::max(1, std::min(5, arg));
    if (__cc::rt == 1) {
      if (!__cc::unlocked[v] || __cc::coins < __cc::scost[v]) return false;
      __cc::coins -= __cc::scost[v];
      if (__cc::en > 0) --__cc::en;
      c.terrain = __cc::autowater ? "wet" : "soil";
      c.kind = "crop"; c.variant = v; c.state = __cc::autowater ? "growing" : "dry"; c.value = __cc::cval[v];
      c.watered = __cc::autowater ? 1 : 0; c.rem = __cc::autowater ? std::max(1, (__cc::cgrow[v] + 1) / 2) : __cc::cgrow[v]; c.fertilized = 0;
      return true;
    }
    if (__cc::en > 0) --__cc::en;
    c.kind = "crop"; c.variant = v; c.state = "dry"; c.value = 10; c.fertilized = 0; return true;
  }
  if (k == "sprinkler") {
    int lv = __cc::mlev[1];
    int hit = 0;
    for (int dy = -1; dy <= 1; ++dy) {
      for (int dx = -1; dx <= 1; ++dx) {
        if (lv == 1 && (dx != 0 || dy != 0)) continue;
        if (lv == 2 && (std::abs(dx) + std::abs(dy) > 1)) continue;
        int tx = __cc::ax + dx, ty = __cc::ay + dy;
        if (!in_bounds(tx, ty)) continue;
        auto& tc = __cc::grid[ty][tx];
        if (tc.kind == "crop" && (tc.state == "dry" || tc.state == "frozen")) {
          tc.terrain = "wet";
          if (__cc::rt == 1 && tc.state == "dry") { tc.state = "growing"; tc.watered = 1; tc.rem = std::max(1, (tc.rem + 1) / 2); }
          else tc.state = "ripe";
          ++hit;
        }
      }
    }
    if (hit > 0 && __cc::en > 0) --__cc::en;
    return hit > 0;
  }
  if (k == "planter") {
    int lv = __cc::mlev[2];
    int v = std::max(1, std::min(5, arg));
    double disc = lv >= 3 ? 0.75 : (lv == 2 ? 0.85 : 1.0);
    int cost = __cc::rt == 1 ? int(__cc::scost[v] * disc) : 0;
    int maxD = lv >= 3 ? 1 : 0;
    int hit = 0;
    for (int dx = 0; dx <= maxD; ++dx) {
      int tx = __cc::ax + dx, ty = __cc::ay;
      if (!in_bounds(tx, ty)) continue;
      auto& tc = __cc::grid[ty][tx];
      if (!tc.kind.empty() || (tc.terrain != "soil" && tc.terrain != "wet")) continue;
      if (__cc::rt == 1) {
        if (!__cc::unlocked[v] || __cc::coins < cost) continue;
        __cc::coins -= cost;
        tc.terrain = __cc::autowater ? "wet" : "soil";
        tc.kind = "crop"; tc.variant = v; tc.state = __cc::autowater ? "growing" : "dry"; tc.value = __cc::cval[v];
        tc.watered = __cc::autowater ? 1 : 0; tc.rem = __cc::autowater ? std::max(1, (__cc::cgrow[v] + 1) / 2) : __cc::cgrow[v]; tc.fertilized = 0;
      } else {
        tc.kind = "crop"; tc.variant = v; tc.state = "dry"; tc.value = 10; tc.fertilized = 0;
      }
      ++hit;
    }
    if (hit > 0 && __cc::en > 0) --__cc::en;
    return hit > 0;
  }
  if (k == "harvester") {
    int lv = __cc::mlev[3];
    int sb = __cc::mlev[0] >= 3 ? 4 : (__cc::mlev[0] == 2 ? 2 : 0);
    double mult = lv >= 3 ? 1.35 : (lv == 2 ? 1.2 : 1.0);
    int maxD = lv >= 3 ? 1 : 0;
    int hit = 0;
    for (int dx = 0; dx <= maxD; ++dx) {
      int tx = __cc::ax + dx, ty = __cc::ay;
      if (!in_bounds(tx, ty)) continue;
      auto& tc = __cc::grid[ty][tx];
      if (tc.kind != "crop" || tc.state != "ripe") continue;
      int v = tc.variant;
      int base = (__cc::rt == 1 && __cc::hot_crop_id > 0 && v == __cc::hot_crop_id) ? int(std::llround(tc.value * 1.3)) : tc.value;
      int val = int(std::llround(base * mult)) + sb;
      __cc::sc += val;
      if (v >= 1 && v <= 5) ++__cc::inv[v];
      if (__cc::rt == 1) { __cc::coins += val; tc.terrain = __cc::autowater ? "wet" : "soil"; tc.rem = 0; tc.watered = 0; }
      tc.kind.clear(); tc.variant = 0; tc.state.clear(); tc.value = 0; tc.fertilized = 0;
      ++hit;
    }
    if (hit > 0 && __cc::en > 0) --__cc::en;
    return hit > 0;
  }
  if (k == "mill") {
    static const int need[6] = {0, 3, 2, 2, 2, 1};
    static const int bc[6] = {0, 45, 68, 210, 500, 620};
    if (arg >= 1 && arg <= 5 && __cc::inv[arg] >= need[arg]) {
      int mlv = __cc::mlev[4];
      double mm = mlv >= 3 ? 1.70 : (mlv == 2 ? 1.45 : 1.25);
      int gain = int(std::llround(bc[arg] * mm));
      __cc::inv[arg] -= need[arg];
      __cc::sc += gain;
      if (__cc::rt == 1) __cc::coins += gain;
      if (__cc::en > 0) --__cc::en;
      return true;
    }
    return false;
  }
  if (k == "fertilize") {
    if (c.kind == "crop" && (c.state == "dry" || c.state == "growing") && c.fertilized == 0 && __cc::fert > 0) {
      --__cc::fert;
      c.fertilized = 1;
      return true;
    }
    return false;
  }
  return false;
}
inline bool harvest() { return act("harvest", 0); }
inline bool water() { return act("water", 0); }
inline bool clear_weed() { return act("clear", 0); }
inline bool clear() { return act("clear", 0); }
inline bool plant(int crop_type = 1) { return act("plant", crop_type); }
inline bool may_tuoi() { return act("sprinkler", 0); }
inline bool may_gieo(int crop_type = 1) { return act("planter", crop_type); }
inline bool may_gat() { return act("harvester", 0); }
inline bool may_xay(int crop_type = 1) { return act("mill", crop_type); }
inline bool bon_phan() { return act("fertilize", 0); }
inline bool fertilize() { return act("fertilize", 0); }
inline void mark(int cx, int cy = 0, const std::string& tag = "gold") {
  __cc::init();
  std::string t = __cc::safe(tag, 16);
  if (t.empty()) t = "gold";
  __cc::emit("mark " + std::to_string(cx) + " " + std::to_string(cy) + " " + t);
}
inline void highlight_range(int l, int r, const std::string& color = "gold", const std::string& label = "", int row = 0) {
  __cc::init();
  std::string col = __cc::safe(color, 16); if (col.empty()) col = "gold";
  __cc::emit("hl_range " + std::to_string(l) + " " + std::to_string(r) + " " + std::to_string(row) + " " + col + "|" + __cc::safe(label, 60));
}
inline void highlight_cell(int cx, int cy = 0, const std::string& color = "sky", const std::string& label = "") {
  __cc::init();
  std::string col = __cc::safe(color, 16); if (col.empty()) col = "sky";
  __cc::emit("hl_cell " + std::to_string(cx) + " " + std::to_string(cy) + " " + col + "|" + __cc::safe(label, 60));
}
inline void clear_highlight() { __cc::init(); __cc::emit("hl_clear"); }
inline void watch(const std::string& name, long long value) {
  __cc::init(); __cc::emit("watch " + __cc::safe(name, 24) + "|" + std::to_string(value));
}
inline void watch(const std::string& name, int value) { watch(name, static_cast<long long>(value)); }
inline void watch(const std::string& name, const std::string& value) {
  __cc::init(); __cc::emit("watch " + __cc::safe(name, 24) + "|" + __cc::safe(value, 200));
}
inline void watch(const std::string& name, const std::vector<int>& vals) {
  __cc::init();
  std::ostringstream os; os << '[';
  size_t lim = std::min<size_t>(vals.size(), 32);
  for (size_t i = 0; i < lim; ++i) { if (i) os << ','; os << vals[i]; }
  os << ']';
  __cc::emit("watch " + __cc::safe(name, 24) + "|" + os.str());
}
inline void watch(const std::string& name, const std::vector<long long>& vals) {
  __cc::init();
  std::ostringstream os; os << '[';
  size_t lim = std::min<size_t>(vals.size(), 32);
  for (size_t i = 0; i < lim; ++i) { if (i) os << ','; os << vals[i]; }
  os << ']';
  __cc::emit("watch " + __cc::safe(name, 24) + "|" + os.str());
}
inline void say(const std::string& text, const std::string& tone = "info") {
  __cc::init();
  std::string tn = __cc::safe(tone, 12); if (tn.empty()) tn = "info";
  __cc::emit("say " + tn + "|" + __cc::safe(text, 120));
}
inline void submit_num(long long val) { __cc::init(); __cc::emit("ans_num " + std::to_string(val)); }
inline void submit_range(int l, int r) { __cc::init(); __cc::emit("ans_range " + std::to_string(l) + " " + std::to_string(r)); }
inline void submit_cell(int cx, int cy) { __cc::init(); __cc::emit("ans_cell " + std::to_string(cx) + " " + std::to_string(cy)); }
inline void submit_list(const std::vector<int>& vals) {
  __cc::init();
  std::ostringstream os;
  for (size_t i = 0; i < vals.size(); ++i) { if (i) os << ','; os << vals[i]; }
  __cc::emit("ans_list " + os.str());
}
inline void submit_list(const std::vector<long long>& vals) {
  __cc::init();
  std::ostringstream os;
  for (size_t i = 0; i < vals.size(); ++i) { if (i) os << ','; os << vals[i]; }
  __cc::emit("ans_list " + os.str());
}
using namespace std;
#line 1 "main.cpp"
`;

export function parseStdoutCommands(
  stdout: string,
  maxCommands: number,
): { commands: StudioCommand[]; truncated: boolean; consoleLines: string[] } {
  const commands: StudioCommand[] = [];
  const consoleLines: string[] = [];
  let truncated = false;
  let consoleBytes = 0;

  const lines = stdout.replace(/\r\n/g, "\n").split("\n");
  for (const rawLine of lines) {
    if (!rawLine.startsWith(CMD_PREFIX)) {
      if (rawLine.length > 0 && consoleBytes < 6000) {
        consoleLines.push(rawLine.slice(0, 400));
        consoleBytes += rawLine.length + 1;
      }
      continue;
    }
    if (commands.length >= maxCommands) {
      truncated = true;
      continue;
    }
    const body = rawLine.slice(CMD_PREFIX.length).trim();
    const sp = body.indexOf(" ");
    const op = (sp === -1 ? body : body.slice(0, sp)).toLowerCase();
    const rest = sp === -1 ? "" : body.slice(sp + 1);

    if (op === "move") {
      const d = rest.trim().toUpperCase();
      if (d === "N" || d === "S" || d === "E" || d === "W") {
        commands.push({ cmd: "move", dir: d });
      }
    } else if (op === "goto") {
      const [xs, ys] = rest.trim().split(/\s+/);
      const x = Number.parseInt(xs, 10);
      const y = Number.parseInt(ys, 10);
      if (Number.isFinite(x) && Number.isFinite(y)) commands.push({ cmd: "goto", x, y });
    } else if (op === "act") {
      const [kind, argS] = rest.trim().split(/\s+/);
      if (kind) commands.push({ cmd: "act", kind: kind.toLowerCase().slice(0, 20), arg: Number.parseInt(argS || "0", 10) || 0 });
    } else if (op === "mark") {
      const [xs, ys, tag] = rest.trim().split(/\s+/);
      const x = Number.parseInt(xs, 10);
      const y = Number.parseInt(ys, 10);
      if (Number.isFinite(x) && Number.isFinite(y)) {
        commands.push({ cmd: "mark", x, y, tag: (tag || "gold").slice(0, 16) });
      }
    } else if (op === "hl_range") {
      const bar = rest.indexOf("|");
      const head = (bar === -1 ? rest : rest.slice(0, bar)).trim().split(/\s+/);
      const label = bar === -1 ? "" : rest.slice(bar + 1).trim().slice(0, 60);
      const l = Number.parseInt(head[0], 10);
      const r = Number.parseInt(head[1], 10);
      const row = Number.parseInt(head[2] || "0", 10);
      const color = (head[3] || "gold").slice(0, 16);
      if (Number.isFinite(l) && Number.isFinite(r) && Number.isFinite(row)) {
        commands.push({ cmd: "hl_range", l, r, row, color, label });
      }
    } else if (op === "hl_cell") {
      const bar = rest.indexOf("|");
      const head = (bar === -1 ? rest : rest.slice(0, bar)).trim().split(/\s+/);
      const label = bar === -1 ? "" : rest.slice(bar + 1).trim().slice(0, 60);
      const x = Number.parseInt(head[0], 10);
      const y = Number.parseInt(head[1], 10);
      const color = (head[2] || "sky").slice(0, 16);
      if (Number.isFinite(x) && Number.isFinite(y)) {
        commands.push({ cmd: "hl_cell", x, y, color, label });
      }
    } else if (op === "hl_clear") {
      commands.push({ cmd: "hl_clear" });
    } else if (op === "watch") {
      const bar = rest.indexOf("|");
      if (bar > 0) {
        commands.push({ cmd: "watch", name: rest.slice(0, bar).trim().slice(0, 24), raw: rest.slice(bar + 1).trim().slice(0, 240) });
      }
    } else if (op === "say") {
      const bar = rest.indexOf("|");
      const toneRaw = (bar === -1 ? "info" : rest.slice(0, bar)).trim().toLowerCase();
      const tone = toneRaw === "happy" || toneRaw === "warn" ? toneRaw : "info";
      const text = (bar === -1 ? rest : rest.slice(bar + 1)).trim().slice(0, 120);
      if (text) commands.push({ cmd: "say", tone, text });
    } else if (op === "ans_num") {
      const v = Number(rest.trim());
      if (Number.isFinite(v)) commands.push({ cmd: "ans_num", value: Math.trunc(v) });
    } else if (op === "ans_range") {
      const [ls, rs] = rest.trim().split(/\s+/);
      const l = Number.parseInt(ls, 10);
      const r = Number.parseInt(rs, 10);
      if (Number.isFinite(l) && Number.isFinite(r)) commands.push({ cmd: "ans_range", l, r });
    } else if (op === "ans_cell") {
      const [xs, ys] = rest.trim().split(/\s+/);
      const x = Number.parseInt(xs, 10);
      const y = Number.parseInt(ys, 10);
      if (Number.isFinite(x) && Number.isFinite(y)) commands.push({ cmd: "ans_cell", x, y });
    } else if (op === "ans_list") {
      const trimmed = rest.trim();
      const values = trimmed
        ? trimmed
            .split(",")
            .slice(0, 256)
            .map((s) => Number(s.trim()))
            .filter((n) => Number.isFinite(n))
            .map((n) => Math.trunc(n))
        : [];
      commands.push({ cmd: "ans_list", values });
    }
  }

  return { commands, truncated, consoleLines };
}

/** Shifts Python traceback line numbers back to match the student's editor lines. */
export function adjustPythonStderr(stderr: string, extraOffset = 0): string {
  if (!stderr) return "";
  const off = PYTHON_PREAMBLE_LINES + Math.max(0, Math.trunc(extraOffset));
  return stderr
    .replace(/File "[^"]*main\.py", line (\d+)/g, (_m, nStr) => {
      const n = Number.parseInt(nStr, 10) - off;
      return `File "main.py", line ${Math.max(1, n)}`;
    })
    .replace(/line (\d+)/g, (_m, nStr) => {
      const raw = Number.parseInt(nStr, 10);
      if (raw > off) return `line ${raw - off}`;
      return `line ${raw}`;
    });
}
