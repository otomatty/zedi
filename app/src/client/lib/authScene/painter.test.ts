import { describe, expect, it, vi } from "vitest";
import { buildLattice, shouldLink } from "./lattice";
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
    beginPath() {
      paths = 0;
    },
    moveTo: vi.fn(),
    arc: vi.fn((_x: number, _y: number) => {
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

function setup(tone: number, accent = 0) {
  const lattice = buildLattice(210, 185, 3.2);
  const sample = vi.fn((_u: number, _v: number, _t: number, out: Float32Array) => {
    out[0] = tone;
    out[1] = accent;
  });
  const state = createPainter(lattice, { origin: { u: 0.5, v: 0.5 }, sample });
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
