import { getClimbTopMargin, getWallContactOffset, planRoute, type NavSurfaceRect } from "../pathfinder";
import type { LayoutRails } from "../surfaces";

const RAILS: LayoutRails = {
  vw: 1280,
  vh: 800,
  headerBottom: 48,
  sidebarRight: 224,
  floorY: 776,
  floorMinX: 252,
  floorMaxX: 1130,
};

function card(left: number, top: number, width: number, height: number): NavSurfaceRect {
  return { left, top, width, height, right: left + width, bottom: top + height, kind: "card" };
}

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (err: any) {
    failed++;
    console.error(`  ✗ ${name}: ${err?.message || err}`);
  }
}

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

console.log("\n── Mascot surface-edge pathfinder ──");

test("walks straight along the same horizontal ledge", () => {
  const c = card(260, 120, 420, 180);
  const plan = planRoute({ x: 290, y: 120 }, { x: 630, y: 120 }, [c], RAILS);
  assert(plan.mode === "path", `expected path, got ${plan.mode}`);
  assert(plan.segments.length === 1, `expected 1 merged walk segment, got ${plan.segments.length}`);
  assert(plan.segments[0].kind === "walk", `expected walk, got ${plan.segments[0].kind}`);
});

test("steps across narrow gap-4 gutter between side-by-side cards", () => {
  const left = card(260, 120, 300, 160);
  const right = card(576, 120, 300, 160); // 16px gap
  const plan = planRoute({ x: 320, y: 120 }, { x: 760, y: 120 }, [left, right], RAILS);
  assert(plan.mode === "path", `expected path, got ${plan.mode}`);
  assert(plan.segments.some((s) => s.kind === "walk"), "expected walk segments");
  assert(!plan.segments.some((s) => s.kind === "umbrella"), "should not use umbrella across 16px gap");
});

test("climbs up card wall from bottom corner to top ledge", () => {
  const c = card(260, 120, 320, 260);
  const plan = planRoute({ x: 250, y: 370 }, { x: 420, y: 120 }, [c], RAILS);
  assert(plan.mode === "path", `expected path, got ${plan.mode}`);
  const climbs = plan.segments.filter((s) => s.kind === "climb");
  assert(climbs.length >= 1, "expected at least one climb segment");
  assert(climbs[0].wallSide === "right" || climbs[0].wallSide === "left", "climb must specify wallSide");
  assert(plan.segments.some((s) => s.kind === "walk"), "expected walk onto top ledge");
});

test("routes from topbar rail down sidebar wall to lower-left card", () => {
  const topCard = card(248, 68, 400, 120);
  const lowerCard = card(248, 420, 400, 180);
  const plan = planRoute({ x: 480, y: 48 }, { x: 380, y: 420 }, [topCard, lowerCard], RAILS);
  assert(plan.mode === "path", `expected walk+climb path, got ${plan.mode}`);
  assert(plan.segments.some((s) => s.kind === "climb"), "expected climb down sidebar/card wall");
});

test("routes from top-right avatar rail down right wall to lower-right card", () => {
  const lowerRight = card(900, 420, 340, 200);
  const plan = planRoute({ x: 1235, y: 48 }, { x: 1020, y: 420 }, [lowerRight], RAILS);
  assert(plan.mode === "path", `expected walk+climb path along right wall, got ${plan.mode}`);
  assert(plan.segments.some((s) => s.kind === "climb"), "expected climb down right edge");
});

test("climbs across stacked cards separated by narrow 16px vertical gap", () => {
  const c1 = card(260, 120, 300, 140);
  const c2 = card(260, 276, 300, 140); // 16px gap
  const c3 = card(260, 432, 300, 140); // 16px gap
  const plan = planRoute({ x: 350, y: 432 }, { x: 350, y: 120 }, [c1, c2, c3], RAILS);
  assert(plan.mode === "path", `expected path, got ${plan.mode}`);
  assert(plan.segments.some((s) => s.kind === "climb"), "expected climbing between stacked cards");
});

test("uses umbrella when target is isolated in open space far from any wall or ledge", () => {
  const island = card(620, 380, 180, 80); // far from topbar, floor, sidebar, right wall
  const plan = planRoute({ x: 300, y: 48 }, { x: 710, y: 380 }, [island], RAILS);
  assert(plan.mode === "umbrella", `expected umbrella for isolated island, got ${plan.mode}`);
  assert(plan.segments.length === 1 && plan.segments[0].kind === "umbrella", "expected single umbrella segment");
});

test("uses umbrella for very far cross-screen diagonal trip when detour is excessive", () => {
  const plan = planRoute({ x: 250, y: 776 }, { x: 1240, y: 48 }, [], RAILS);
  // 990 + 728 = 1718px > 1220px maxDist -> umbrella
  assert(plan.mode === "umbrella", `expected umbrella for 1718px cross-screen trip, got ${plan.mode} (${Math.round(plan.totalDist)}px)`);
});

test("tired mascot switches to umbrella sooner on long detours", () => {
  const planNormal = planRoute({ x: 250, y: 48 }, { x: 1120, y: 48 }, [], RAILS, { tired: false });
  const planTired = planRoute({ x: 250, y: 48 }, { x: 1120, y: 48 }, [], RAILS, { tired: true });
  assert(planNormal.mode === "path", "normal mascot should stroll 870px along topbar");
  assert(planTired.mode === "umbrella", "tired mascot should use umbrella for 870px trip");
});

test("prefer='umbrella' always yields umbrella glide", () => {
  const c = card(260, 120, 420, 180);
  const plan = planRoute({ x: 290, y: 120 }, { x: 600, y: 120 }, [c], RAILS, { prefer: "umbrella" });
  assert(plan.mode === "umbrella", `expected umbrella, got ${plan.mode}`);
});

test("never emits jump or hop segments on any route", () => {
  const surfaces = [
    card(248, 68, 300, 120),
    card(564, 68, 300, 120),
    card(880, 68, 360, 200),
    card(248, 204, 616, 280),
    card(248, 500, 992, 240),
  ];
  const pairs = [
    [{ x: 1230, y: 48 }, { x: 400, y: 204 }],
    [{ x: 400, y: 204 }, { x: 980, y: 68 }],
    [{ x: 980, y: 68 }, { x: 700, y: 500 }],
    [{ x: 700, y: 500 }, { x: 1230, y: 48 }],
  ] as const;
  const allowed = new Set(["walk", "climb", "step", "umbrella"]);
  for (const [a, b] of pairs) {
    const plan = planRoute(a, b, surfaces, RAILS);
    for (const seg of plan.segments) {
      assert(allowed.has(seg.kind), `unexpected segment kind: ${seg.kind}`);
    }
  }
});

test("runs fast (< 15ms) on a dense 30-card page", () => {
  const surfaces: NavSurfaceRect[] = [];
  for (let row = 0; row < 6; row++) {
    for (let col = 0; col < 5; col++) {
      surfaces.push(card(248 + col * 200, 68 + row * 116, 184, 100));
    }
  }
  const t0 = performance.now();
  const plan = planRoute({ x: 260, y: 68 }, { x: 1180, y: 648 }, surfaces, RAILS);
  const elapsed = performance.now() - t0;
  assert(elapsed < 15, `expected < 15ms, took ${elapsed.toFixed(2)}ms`);
  assert(plan.segments.length >= 1, "expected valid non-empty route");
});

test("thin vertical split-pane ledge allows climbing down the middle of the page", () => {
  const divider: NavSurfaceRect = { left: 600, right: 604, top: 84, bottom: 580, width: 4, height: 496, kind: "ledge" };
  const lower = card(604, 580, 320, 140);
  const plan = planRoute({ x: 602, y: 48 }, { x: 740, y: 580 }, [divider, lower], RAILS);
  assert(plan.mode === "path", `expected climb path along divider, got ${plan.mode}`);
  assert(plan.segments.some((s) => s.kind === "climb"), "expected climb segment on thin vertical divider");
});

test("console surface provides walkable top and climbable sides", () => {
  const consolePane: NavSurfaceRect = { left: 500, right: 1200, top: 540, bottom: 740, width: 700, height: 200, kind: "console" };
  const walkPlan = planRoute({ x: 540, y: 540 }, { x: 1120, y: 540 }, [consolePane], RAILS);
  assert(walkPlan.mode === "path" && walkPlan.segments[0].kind === "walk", "expected walk across console top");
  const climbPlan = planRoute({ x: 490, y: 720 }, { x: 760, y: 540 }, [consolePane], RAILS);
  assert(climbPlan.mode === "path", `expected climb onto console, got ${climbPlan.mode}`);
  assert(climbPlan.segments.some((s) => s.kind === "climb"), "expected climb up console side");
});

test("routes across full-bleed CodeLab layout from avatar to console via walk and climb", () => {
  const toolbar: NavSurfaceRect = { left: 224, right: 1280, top: 84, bottom: 86, width: 1056, height: 2, kind: "ledge" };
  const fileIo: NavSurfaceRect = { left: 224, right: 484, top: 84, bottom: 776, width: 260, height: 692, kind: "card" };
  const colDivider: NavSurfaceRect = { left: 484, right: 488, top: 84, bottom: 776, width: 4, height: 692, kind: "ledge" };
  const consolePane: NavSurfaceRect = { left: 488, right: 1280, top: 580, bottom: 776, width: 792, height: 196, kind: "console" };
  const footer: NavSurfaceRect = { left: 224, right: 1280, top: 776, bottom: 778, width: 1056, height: 2, kind: "ledge" };
  const plan = planRoute(
    { x: 1235, y: 48 },
    { x: 700, y: 580 },
    [toolbar, fileIo, colDivider, consolePane, footer],
    RAILS,
  );
  assert(plan.mode === "path", `expected walk+climb route in CodeLab, got ${plan.mode} (${Math.round(plan.totalDist)}px)`);
  assert(!plan.segments.some((s) => s.kind === "umbrella"), "should not use umbrella in connected CodeLab layout");
  assert(plan.segments.some((s) => s.kind === "climb"), "expected climb segment down to console");
  assert(plan.segments.some((s) => s.kind === "walk"), "expected walk segment along topbar/console");
});

test("climb stays outside card border, stops below corner, and emits mantle-up / drop-in", () => {
  const c = card(340, 140, 320, 260);
  const scale = 0.78;
  const off = getWallContactOffset(scale);
  const margin = getClimbTopMargin(scale);

  const up = planRoute({ x: c.left - off, y: 380 }, { x: 480, y: c.top }, [c], RAILS, { scale });
  assert(up.mode === "path", `expected path up, got ${up.mode}`);
  const upClimb = up.segments.find((s) => s.kind === "climb");
  assert(Boolean(upClimb), "expected climb up segment");
  assert(Math.abs(upClimb!.from.x - (c.left - off)) <= 1, `climb X should sit flush at wallOffset (${c.left - off}), got ${upClimb!.from.x}`);
  assert(upClimb!.to.y >= c.top + margin - 1, `climb must stop >= ${c.top + margin} so paws never grab thin air, got ${upClimb!.to.y}`);
  assert(up.segments.some((s) => s.kind === "step" && s.transition === "mantle-up" && s.wallSide === "right"), "expected mantle-up transition");

  const down = planRoute({ x: 480, y: c.top }, { x: c.left - off, y: 380 }, [c], RAILS, { scale });
  assert(down.mode === "path", `expected path down, got ${down.mode}`);
  assert(down.segments.some((s) => s.kind === "step" && s.transition === "drop-in" && s.wallSide === "right"), "expected drop-in transition");
  assert(down.segments.some((s) => s.kind === "climb"), "expected climb down segment");
});

test("skips occluded interior wall of a nested card so mascot never climbs inside a parent card", () => {
  const outer = card(300, 120, 620, 360);
  const inner = card(420, 150, 360, 260);
  const plan = planRoute({ x: 400, y: 400 }, { x: 520, y: 150 }, [outer, inner], RAILS);
  const innerWallClimbs = plan.segments.filter((s) => s.kind === "climb" && s.from.x > outer.left + 4 && s.from.x < outer.right - 4);
  assert(innerWallClimbs.length === 0, `expected 0 climbs inside parent card interior, got ${JSON.stringify(innerWallClimbs)}`);
});

console.log(`\npathfinder tests: ${passed} passed, ${failed} failed.`);
if (failed > 0) {
  throw new Error(`${failed} test(s) failed`);
}
