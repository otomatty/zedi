import { describe, expect, it } from "vitest";
import { buildLattice } from "./lattice";
import {
  cameraFor,
  cycleFrame,
  growthFront,
  levelEase,
  nodeRadius,
  radiusScale,
  targetLevel,
  visibleRange,
} from "./timeline";

describe("scene timeline", () => {
  it("grows for seven seconds, holds until ten, and eases out by twelve", () => {
    expect(cycleFrame(-1)).toEqual({ p: 0, e: 0, fade: 1 });
    expect(cycleFrame(1.75)).toEqual({ p: 0.25, e: 0.15625, fade: 1 });
    expect(cycleFrame(7)).toEqual({ p: 1, e: 1, fade: 1 });
    expect(cycleFrame(10).fade).toBe(1);
    expect(cycleFrame(10.5).fade).toBeCloseTo(0.84375);
    expect(cycleFrame(11.5).fade).toBeCloseTo(0.15625);
    expect(cycleFrame(12).fade).toBe(0);
    expect(cycleFrame(13).fade).toBe(0);
  });

  it("moves focus to the panel center while revealing more of the lattice", () => {
    const grid = buildLattice(500, 400, 3.2);
    const start = cameraFor(grid.pitch, 100, -80, 0);
    const middle = cameraFor(grid.pitch, 100, -80, 0.5);
    const end = cameraFor(grid.pitch, 100, -80, 1);
    expect(start.zoom * grid.pitch).toBeCloseTo(110);
    expect(start.focusX).toBeCloseTo(100);
    expect(start.focusY).toBeCloseTo(-80);
    expect(middle.zoom).toBeCloseTo(Math.sqrt(start.zoom));
    expect(middle.focusX).toBeGreaterThan(0);
    expect(middle.focusX).toBeLessThan(100);
    expect(end).toEqual({ zoom: 1, focusX: 0, focusY: 0 });
    const early = visibleRange(grid, start);
    const full = visibleRange(grid, end);
    expect(early.c0).toBeGreaterThan(grid.centerCol);
    expect(early.r1).toBeLessThan(grid.centerRow);
    expect(full).toEqual({ c0: 0, c1: grid.cols - 1, r0: 0, r1: grid.rows - 1 });
  });

  it("applies density thresholds, jitter, and the expanding front independently", () => {
    expect(growthFront(500, 0)).toBe(70);
    expect(growthFront(500, 0.5)).toBeCloseTo(241.54, 1);
    expect(growthFront(500, 1)).toBe(590);
    expect(targetLevel(0, 0.01, 100, 0, 1, 0)).toBe(0);
    expect(targetLevel(0.5, 0.5, 100, 0, 1, 0)).toBe(0);
    expect(targetLevel(0.535, 0.5, 100, 0, 1, 0)).toBeCloseTo(0.5);
    expect(targetLevel(0.8, 0.7, 100, 0, 1, 0)).toBe(1);
    expect(targetLevel(1, 0.98, 100, 0, 1, 0)).toBe(0);
    expect(targetLevel(1, 0.1, 100, 35, 2, 0.25)).toBeCloseTo(0.5);
    expect(targetLevel(1, 0.1, 100, 42.5, 2, 0.25)).toBe(0);
    expect(targetLevel(1, 0.1, growthFront(500, 1), 500, 1, 1)).toBe(1);
    for (const tone of [0.25, 0.5, 0.75]) {
      const lit = Array.from({ length: 1000 }, (_, i) =>
        targetLevel(tone, (i + 0.5) / 1000, 100, 0, 1, 0),
      ).filter((level) => level > 0).length;
      expect(lit / 1000).toBeCloseTo(tone, 2);
    }
  });

  it("eases over time and keeps fully lit dots small at full view", () => {
    expect(levelEase(0)).toBe(0);
    expect(levelEase(0.1)).toBeCloseTo(0.63212);
    expect(levelEase(0.2)).toBeCloseTo(0.86466);
    const max = nodeRadius(radiusScale(4, 1), 0, 1);
    const min = nodeRadius(radiusScale(4, 1), 1, 1);
    expect(max).toBeCloseTo(1.8096);
    expect(max).toBeLessThan(2);
    expect(max / min).toBeCloseTo(1.35);
    expect(nodeRadius(radiusScale(4, 1), 0, 0.25)).toBeCloseTo(max / 2);
    expect(nodeRadius(radiusScale(4, 2), 0, 1)).toBeGreaterThan(max);
  });

  it("pans the focus along the zoom curve so the origin drifts to the center", () => {
    const half = cameraFor(3.2, 100, -80, 0.5);
    expect(half.zoom).toBeCloseTo(5.8630197, 6);
    expect(half.focusX).toBeCloseTo(85.4291545, 5);
    expect(half.focusY).toBeCloseTo(-68.3433236, 5);
    const quarter = cameraFor(3.2, 100, -80, 0.25);
    expect(quarter.zoom).toBeCloseTo(14.1965243, 5);
    expect(quarter.focusX).toBeCloseTo(95.7412215, 5);
    expect(quarter.focusY).toBeCloseTo(-76.5929772, 5);
    // A pitch of 110 gives no zoom, so the focus moves linearly with the progress.
    expect(cameraFor(110, 100, -80, 0.25)).toEqual({ zoom: 1, focusX: 75, focusY: -60 });
  });

  it("bounds the visible sites by the half extent plus a two-site margin", () => {
    const grid = buildLattice(500, 400, 3.2);
    expect(visibleRange(grid, { zoom: 10, focusX: 30, focusY: -20 })).toEqual({
      c0: 78,
      c1: 101,
      r0: 57,
      r1: 76,
    });
  });
});
