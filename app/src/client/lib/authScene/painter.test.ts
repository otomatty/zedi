import { describe, expect, it, vi } from "vitest";
import { buildLattice, neighborIndex, shouldLink } from "./lattice";
import { growthFront, targetLevel } from "./timeline";
import { createPainter, paint, step, type PaintContext } from "./painter";

const colors = { paper: "paper", dot: "dot", link: "link", ink: "ink", accent: "accent" };

function recorder() {
  const calls: { style: string; alpha: number; paths: number }[] = [];
  let paths = 0;
  function record(style: string | CanvasGradient | CanvasPattern) {
    calls.push({ style: String(style), alpha: ctx.globalAlpha, paths });
  }
  const ctx = {
    fillStyle: "",
    strokeStyle: "",
    globalAlpha: 0,
    lineWidth: 0,
    setTransform: vi.fn(),
    fillRect: vi.fn(() => record(ctx.fillStyle)),
    beginPath: vi.fn(() => {
      paths = 0;
    }),
    moveTo: vi.fn(),
    arc: vi.fn((_x: number, _y: number, _r: number, _from: number, _to: number) => {
      paths++;
    }),
    lineTo: vi.fn((_x: number, _y: number) => {
      paths++;
    }),
    fill() {
      record(ctx.fillStyle);
    },
    stroke() {
      record(ctx.strokeStyle);
    },
  } satisfies PaintContext;
  return { ctx, calls };
}

function setup(tone: number, accent = 0, origin = { u: 0.5, v: 0.5 }, pitch = 3.2) {
  const lattice = buildLattice(210, 185, pitch);
  const sample = vi.fn((_u: number, _v: number, _t: number, out: Float32Array) => {
    out[0] = tone;
    out[1] = accent;
  });
  const state = createPainter(lattice, { origin, sample });
  return { lattice, state, sample, ...recorder() };
}

describe("scene painter", () => {
  it("paints paper, guide dots, edges and two node colors in order, with one path per color", () => {
    const { state, ctx, calls } = setup(1, 1);
    const frame = step(state, 4, 0, true);
    paint(ctx, state, frame, colors, 2);
    expect(ctx.setTransform).toHaveBeenCalledWith(2, 0, 0, 2, 0, 0);
    expect(ctx.fillRect).toHaveBeenCalledWith(0, 0, 210, 185);
    expect(calls.map(({ style }) => style)).toEqual(["paper", "dot", "link", "ink", "accent"]);
    for (const entry of calls.slice(1)) expect(entry.paths).toBeGreaterThan(0);
  });

  it("renders no guide dots at full view and lights almost all interior nodes at full density", () => {
    const blank = setup(0);
    paint(blank.ctx, blank.state, step(blank.state, 9.5, 0, true), colors, 1);
    expect(blank.ctx.arc).not.toHaveBeenCalled();
    expect(blank.ctx.lineTo).not.toHaveBeenCalled();
    expect(blank.calls.map(({ style }) => style)).toEqual(["paper", "link", "ink", "accent"]);

    const bright = setup(1, 0.8);
    paint(bright.ctx, bright.state, step(bright.state, 9.5, 0, true), colors, 1);
    let interior = 0;
    bright.lattice.x.forEach((x, site) => {
      if (Math.abs(x) <= 105 && Math.abs(bright.lattice.y[site] as number) <= 92.5) interior++;
    });
    const visible = bright.ctx.arc.mock.calls.filter(
      ([x, y]) => x >= 0 && x <= 210 && y >= 0 && y <= 185,
    );
    expect(visible.length / interior).toBeGreaterThan(0.94);
    expect(visible.length / interior).toBeLessThan(0.98);
    const count = bright.calls.slice(-2).reduce((total, call) => total + call.paths, 0);
    expect((bright.calls.at(-1)?.paths ?? 0) / count).toBeCloseTo(0.36, 1);
  });

  it("requires both connected endpoints to be at least half lit and fades the foreground", () => {
    const { ctx, state, lattice, calls } = setup(0);
    const frame = step(state, 11, 0, true);
    const site = lattice.centerRow * lattice.cols + lattice.centerCol;
    let left = site;
    while (!shouldLink(left, 0)) left++;
    state.level[left] = 1;
    state.level[left + 1] = 0.49;
    paint(ctx, state, frame, colors, 1);
    expect(ctx.lineTo).not.toHaveBeenCalled();
    expect(calls.map(({ alpha }) => alpha)).toEqual([1, 0.275, 0.5, 0.5]);
    expect(ctx.globalAlpha).toBe(1);

    state.level[left + 1] = 0.5;
    paint(ctx, state, frame, colors, 1);
    expect(ctx.lineTo).toHaveBeenCalledExactlyOnceWith(
      105 + (lattice.x[left + 1] as number),
      92.5 + (lattice.y[left + 1] as number),
    );
  });

  it("samples only visible rows and interleaves four row groups before reaching the target", () => {
    const { lattice, state, sample } = setup(1);
    for (let i = 0; i < 4; i++) step(state, 0, 0.05);
    expect(sample.mock.calls.length).toBeLessThan(lattice.x.length / 10);
    expect(new Set(sample.mock.calls.map(([u, v]) => `${u},${v}`)).size).toBe(
      sample.mock.calls.length,
    );
    sample.mockClear();
    for (let i = 0; i < 4; i++) step(state, 7, 0.05);
    expect(sample).toHaveBeenCalledTimes(lattice.x.length);
    const eased = Math.max(...state.level);
    expect(eased).toBeGreaterThan(0.8);
    expect(eased).toBeLessThan(1);
    sample.mockClear();
    step(state, 9.5, 0, true);
    expect(sample).toHaveBeenCalledTimes(lattice.x.length);
    expect(Math.max(...state.level)).toBe(1);
  });
});

const TAU = Math.PI * 2;

/** A hand-made frame over an interior block of a coarse lattice (no clamping by the lattice edge). */
function manual(zoom: number, fade = 1, accent = 0) {
  const made = setup(0, accent, { u: 0.5, v: 0.5 }, 20);
  const range = { c0: 3, c1: 8, r0: 4, r1: 9 };
  const frame = { zoom, focusX: 10, focusY: -7, fade, ...range };
  const sites: number[] = [];
  for (let row = range.r0; row <= range.r1; row++)
    for (let col = range.c0; col <= range.c1; col++) sites.push(row * made.lattice.cols + col);
  for (const i of sites) made.state.level[i] = 1;
  return { ...made, frame, range, sites };
}

describe("scene painter state and sampling", () => {
  it("places the origin from its fractional position and measures distances from it", () => {
    const { lattice, state } = setup(1, 0, { u: 0.25, v: 0.75 });
    expect(state.originX).toBeCloseTo(-52.5, 5);
    expect(state.originY).toBeCloseTo(46.25, 5);
    expect(state.maxDistance).toBeCloseTo(Math.hypot(105 + 52.5, 92.5 + 46.25), 4);
    for (const i of [0, 77, lattice.x.length - 1]) {
      const expected = Math.hypot(
        (lattice.x[i] as number) + 52.5,
        (lattice.y[i] as number) - 46.25,
      );
      expect(state.distance[i]).toBeCloseTo(expected, 3);
    }
  });

  it("samples every visible site, first to last row and column, at its panel fraction", () => {
    const { lattice, state, sample } = setup(1, 0, { u: 0.25, v: 0.75 });
    const frame = step(state, 4, 0, true);
    const keys = new Set<string>();
    let sites = 0;
    for (let row = frame.r0; row <= frame.r1; row++) {
      for (let col = frame.c0; col <= frame.c1; col++) {
        const i = row * lattice.cols + col;
        const u = (lattice.x[i] as number) / 210 + 0.5;
        const v = (lattice.y[i] as number) / 185 + 0.5;
        keys.add(`${u.toFixed(5)},${v.toFixed(5)}`);
        sites++;
      }
    }
    expect(sample).toHaveBeenCalledTimes(sites);
    for (const [u, v, time] of sample.mock.calls) {
      expect(keys.has(`${u.toFixed(5)},${v.toFixed(5)}`)).toBe(true);
      expect(time).toBe(4);
    }
    expect(new Set(sample.mock.calls.map(([u, v]) => `${u},${v}`)).size).toBe(sites);
  });

  it("centers the origin site on the panel at the start and grows outward from it", () => {
    const { lattice, state, ctx } = setup(1, 0, { u: 0.25, v: 0.75 });
    const frame = step(state, 0, 0, true);
    expect(frame.focusX).toBeCloseTo(-52.5, 4);
    expect(frame.focusY).toBeCloseTo(46.25, 4);
    paint(ctx, state, frame, colors, 1);
    const near = ctx.arc.mock.calls.filter(
      ([x, y]) => Math.hypot(x - 105, y - 92.5) < 2 * lattice.pitch * frame.zoom,
    );
    expect(near.length).toBeGreaterThan(0);

    const front = growthFront(state.maxDistance, 0);
    let lit = 0;
    for (let row = frame.r0; row <= frame.r1; row++) {
      for (let col = frame.c0; col <= frame.c1; col++) {
        const i = row * lattice.cols + col;
        const expected = targetLevel(
          1,
          lattice.threshold[i] as number,
          front,
          state.distance[i] as number,
          frame.zoom,
          lattice.jitter[i] as number,
        );
        expect(state.level[i]).toBeCloseTo(expected, 5);
        if (expected > 0) lit++;
      }
    }
    expect(lit).toBeGreaterThan(0);
    const out = state.level.filter((value) => value > 0).length;
    expect(out).toBe(lit);

    const later = step(state, 3.5, 0, true);
    let near2 = 0;
    let far2 = 0;
    for (let row = later.r0; row <= later.r1; row++) {
      for (let col = later.c0; col <= later.c1; col++) {
        const i = row * lattice.cols + col;
        if ((state.level[i] as number) < 0.5) continue;
        if ((state.distance[i] as number) < state.maxDistance / 2) near2++;
        else far2++;
      }
    }
    expect(near2).toBeGreaterThan(far2);
  });

  it("updates levels for the last visible row and column too", () => {
    const { lattice, state } = setup(1);
    const frame = step(state, 9.5, 0, true);
    const lastRow = frame.r1 * lattice.cols + Math.floor((frame.c0 + frame.c1) / 2);
    const lastCol = Math.floor((frame.r0 + frame.r1) / 2) * lattice.cols + frame.c1;
    for (const i of [lastRow, lastCol]) {
      const expected = targetLevel(
        1,
        lattice.threshold[i] as number,
        growthFront(state.maxDistance, 1),
        state.distance[i] as number,
        frame.zoom,
        lattice.jitter[i] as number,
      );
      expect(state.level[i]).toBeCloseTo(expected, 5);
    }
  });
});

describe("scene painter geometry and opacity", () => {
  it("draws every node at panel center plus offset from the focus times the zoom", () => {
    const { ctx, state, frame, sites, lattice } = manual(4);
    paint(ctx, state, frame, colors, 1);
    const scale = 0.39 * 20 * 4 ** 0.62;
    const arcs = ctx.arc.mock.calls;
    for (const i of sites) {
      const sx = 105 + ((lattice.x[i] as number) - 10) * 4;
      const sy = 92.5 + ((lattice.y[i] as number) + 7) * 4;
      const radius = scale * (1.16 - 0.3 * (lattice.threshold[i] as number));
      const found = arcs.find(
        ([x, y, r]) => Math.abs(x - sx) < 1e-3 && Math.abs(y - sy) < 1e-3 && r > 3,
      );
      expect(found).toBeDefined();
      expect(found?.[2]).toBeCloseTo(radius, 3);
      expect(found?.[3]).toBe(0);
      expect(found?.[4]).toBeCloseTo(TAU, 10);
      expect(
        ctx.moveTo.mock.calls.some(
          ([x, y]) => Math.abs(x - (sx + radius)) < 1e-3 && Math.abs(y - sy) < 1e-3,
        ),
      ).toBe(true);
    }
  });

  it("draws guide dots with opacity clamp((zoom-2.2)/4)*fade and radius max(0.9, scale*0.14)", () => {
    const { ctx, state, frame, sites, lattice, calls } = manual(4, 0.5);
    paint(ctx, state, frame, colors, 1);
    expect(calls[1]).toMatchObject({ style: "dot" });
    expect(calls[1]?.alpha).toBeCloseTo(0.225, 10);
    const scale = 0.39 * 20 * 4 ** 0.62;
    const radius = scale * 0.14;
    expect(radius).toBeGreaterThan(0.9);
    const dots = ctx.arc.mock.calls.slice(0, sites.length);
    expect(dots).toHaveLength(sites.length);
    for (const [index, i] of sites.entries()) {
      const sx = 105 + ((lattice.x[i] as number) - 10) * 4;
      const sy = 92.5 + ((lattice.y[i] as number) + 7) * 4;
      expect(dots[index]?.[0]).toBeCloseTo(sx, 3);
      expect(dots[index]?.[1]).toBeCloseTo(sy, 3);
      expect(dots[index]?.[2]).toBeCloseTo(radius, 5);
      expect(ctx.moveTo.mock.calls[index]?.[0]).toBeCloseTo(sx + radius, 3);
    }
    expect(calls[1]?.paths).toBe(sites.length);
  });

  it("uses the 0.9 minimum for small guide dots and skips guides at zoom 2.2 or below", () => {
    const small = setup(0, 0, { u: 0.5, v: 0.5 }, 3.2);
    const frame = { zoom: 4, focusX: 0, focusY: 0, fade: 1, c0: 40, c1: 42, r0: 40, r1: 42 };
    paint(small.ctx, small.state, frame, colors, 1);
    expect(small.ctx.arc.mock.calls[0]?.[2]).toBe(0.9);

    const off = manual(2.2);
    paint(off.ctx, off.state, off.frame, colors, 1);
    expect(off.calls.map(({ style }) => style)).not.toContain("dot");
  });

  it("begins one fresh path per layer", () => {
    const { ctx, state, frame } = manual(4, 1, 1);
    paint(ctx, state, frame, colors, 1);
    expect(ctx.beginPath).toHaveBeenCalledTimes(4);
  });

  it("sizes edges and sets their opacity from the zoom", () => {
    const widths: number[] = [];
    for (const [zoom, alpha] of [
      [5, 0.8],
      [4, 0.8],
      [3, 0.8 * 0.85],
      [2, 0.8 * 0.7],
    ] as const) {
      const { ctx, state, frame, calls } = manual(zoom, 0.8);
      const lineStyleAt = vi.fn();
      Object.defineProperty(ctx, "lineWidth", {
        set: (value: number) => lineStyleAt(value),
        get: () => 0,
      });
      paint(ctx, state, frame, colors, 1);
      const link = calls.find(({ style }) => style === "link");
      expect(link?.alpha).toBeCloseTo(alpha, 10);
      widths.push(lineStyleAt.mock.calls[0]?.[0] as number);
    }
    expect(widths[1]).toBeCloseTo(0.39 * 20 * 4 ** 0.62 * 0.2, 5);
    expect(widths[2]).toBeCloseTo(0.39 * 20 * 3 ** 0.62 * 0.2, 5);
    expect(widths[3]).toBeCloseTo(0.39 * 20 * 2 ** 0.62 * 0.2, 5);

    const { ctx, state } = setup(0);
    const seen = vi.fn();
    Object.defineProperty(ctx, "lineWidth", { set: seen, get: () => 0 });
    paint(
      ctx,
      state,
      { zoom: 1, focusX: 0, focusY: 0, fade: 1, c0: 5, c1: 9, r0: 5, r1: 9 },
      colors,
      1,
    );
    expect(seen).toHaveBeenCalledWith(0.6);
  });

  it("links lit neighbors in all three directions, starting from rows r0..r1-1 and columns c0..c1-1", () => {
    const { ctx, state, frame, range, lattice, calls, sites } = manual(4);
    paint(ctx, state, frame, colors, 1);
    const lit = new Set(sites);
    let expected = 0;
    for (let row = range.r0; row < range.r1; row++) {
      for (let col = range.c0; col < range.c1; col++) {
        const i = row * lattice.cols + col;
        for (let direction = 0; direction < 3; direction++) {
          if (lit.has(neighborIndex(i, lattice.cols, row, direction)) && shouldLink(i, direction))
            expected++;
        }
      }
    }
    expect(expected).toBeGreaterThan(10);
    expect(ctx.lineTo).toHaveBeenCalledTimes(expected);
    expect(calls.find(({ style }) => style === "link")?.paths).toBe(expected);

    const starts = ctx.moveTo.mock.calls.slice(sites.length, sites.length + expected);
    const kinds = new Set<string>();
    const near = (a: number, b: number) => Math.abs(a - b) < 1e-3;
    ctx.lineTo.mock.calls.forEach(([x, y], k) => {
      const dx = x - (starts[k]?.[0] as number);
      const dy = y - (starts[k]?.[1] as number);
      if (near(dy, 0) && near(dx, lattice.pitch * 4)) kinds.add("right");
      else if (near(dy, lattice.rowHeight * 4) && near(dx, -lattice.pitch * 2))
        kinds.add("down-left");
      else if (near(dy, lattice.rowHeight * 4) && near(dx, lattice.pitch * 2))
        kinds.add("down-right");
      else kinds.add("bad");
    });
    expect([...kinds].sort()).toEqual(["down-left", "down-right", "right"]);
  });

  it("connects two nodes at exactly half lit, from either end", () => {
    const { ctx, state, lattice } = setup(0);
    const range = { c0: 20, c1: 30, r0: 20, r1: 30 };
    const frame = { zoom: 1, focusX: 0, focusY: 0, fade: 1, ...range };
    const row = 24;
    let i = row * lattice.cols + 24;
    while (!shouldLink(i, 0)) i++;
    state.level[i] = 0.5;
    state.level[i + 1] = 1;
    paint(ctx, state, frame, colors, 1);
    expect(ctx.lineTo).toHaveBeenCalledTimes(1);
  });
});

describe("scene painter nodes", () => {
  function nodes(level: number, accent: number, roll: number) {
    const { ctx, state, lattice, calls } = setup(0);
    const i = 25 * lattice.cols + 25;
    state.level[i] = level;
    state.accent[i] = accent;
    lattice.accentRoll[i] = roll;
    const frame = { zoom: 1, focusX: 0, focusY: 0, fade: 1, c0: 25, c1: 25, r0: 25, r1: 25 };
    paint(ctx, state, frame, colors, 1);
    return { ctx, calls: calls.slice(-2) };
  }

  it("skips nodes below 0.04 and draws them from there up", () => {
    expect(nodes(0.0399, 0, 1).calls.map((c) => c.paths)).toEqual([0, 0]);
    expect(nodes(0.0401, 0, 1).calls.map((c) => c.paths)).toEqual([1, 0]);
  });

  it("colors a node with the accent only when accent*0.45 beats its roll", () => {
    expect(nodes(1, 1, 0.4).calls.map((c) => c.paths)).toEqual([0, 1]);
    expect(nodes(1, 1, 0.5).calls.map((c) => c.paths)).toEqual([1, 0]);
    expect(nodes(1, 0, 0).calls.map((c) => c.paths)).toEqual([1, 0]);
  });
});
