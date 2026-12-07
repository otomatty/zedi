import { describe, expect, it } from "vitest";
import { blueNoiseRanks, buildLattice, choosePitch, neighborIndex, shouldLink } from "./lattice";

describe("blue-noise lattice", () => {
  it("assigns each rank once, deterministically", () => {
    const size = 16;
    const count = size * size;
    const ranks = blueNoiseRanks(size);
    expect(new Set(ranks).size).toBe(count);
    expect(Math.min(...ranks)).toBe(0);
    expect(Math.max(...ranks)).toBe(count - 1);
    expect(blueNoiseRanks(size)).toEqual(ranks);
  });

  it("spreads both sparse and half-lit sets over a wrapping triangular grid", () => {
    const size = 16;
    const count = size * size;
    const ranks = blueNoiseRanks(size);
    const sparse = [...ranks.keys()].filter((index) => (ranks[index] as number) < count / 16);
    let nearest = Infinity;
    for (const [offset, first] of sparse.entries()) {
      for (const second of sparse.slice(offset + 1)) {
        const row = Math.floor(first / size);
        const other = Math.floor(second / size);
        const dx = Math.abs((first % size) - (second % size) + ((row % 2) - (other % 2)) / 2);
        const dy = Math.abs(row - other);
        nearest = Math.min(
          nearest,
          Math.hypot(Math.min(dx, size - dx), (Math.min(dy, size - dy) * Math.sqrt(3)) / 2),
        );
      }
    }
    expect(nearest).toBeGreaterThanOrEqual(2 - 1e-6);
    for (let row = 0; row < size; row += 8) {
      for (let col = 0; col < size; col += 8) {
        let halfLit = 0;
        for (let y = row; y < row + 8; y++) {
          for (let x = col; x < col + 8; x++)
            halfLit += Number((ranks[y * size + x] as number) < count / 2);
        }
        expect(halfLit).toBeGreaterThanOrEqual(24);
        expect(halfLit).toBeLessThanOrEqual(40);
      }
    }
  });

  it("caps interior site density and leaves room around all edges", () => {
    expect(choosePitch(860, 800)).toBe(3.2);
    const pitch = choosePitch(1500, 1080);
    expect(pitch).toBeGreaterThan(3.2);
    const large = buildLattice(1500, 1080, pitch);
    expect(large.x.length).toBeLessThan(94_000);
    expect(large.x.length).toBeGreaterThan(90_000);
    expect(large.cols).toBeGreaterThan(33);
    expect(large.rows).toBeGreaterThan(34);
    const base = large.threshold[2 * large.cols + 1];
    expect(large.threshold[(2 + 32) * large.cols + 1 + 32]).toBe(base);
    expect(large.threshold[2 * large.cols + 1 + 31]).not.toBe(base);

    const grid = buildLattice(81, 53, 4);
    const center = grid.centerRow * grid.cols + grid.centerCol;
    expect([grid.x[center], grid.y[center]]).toEqual([0, 0]);
    expect(grid.y[center + grid.cols]).toBeCloseTo(2 * Math.sqrt(3));
    expect(grid.x[center + grid.cols]).toBe(2);
    expect(grid.y[0]).toBeLessThan(-53 / 2);
    expect(grid.y.at(-1)).toBeGreaterThan(53 / 2);
    for (let row = 0; row < grid.rows; row++) {
      expect(grid.x[row * grid.cols]).toBeLessThan(-81 / 2);
      expect(grid.x[(row + 1) * grid.cols - 1]).toBeGreaterThan(81 / 2);
    }
    expect(Math.min(...grid.threshold)).toBeGreaterThan(0);
    expect(Math.max(...grid.threshold)).toBeLessThan(1);
    expect(buildLattice(81, 53, 4)).toEqual(grid);
  });

  it("visits each forward neighbor once on both row parities", () => {
    const grid = buildLattice(40, 40, 5);
    for (const row of [2, 3]) {
      const site = row * grid.cols + 2;
      const neighbors = [0, 1, 2].map((direction) =>
        neighborIndex(site, grid.cols, row, direction),
      );
      expect(new Set(neighbors).size).toBe(3);
      expect(neighbors[0]).toBe(site + 1);
      expect(neighbors.slice(1).map((index) => Math.floor(index / grid.cols))).toEqual([
        row + 1,
        row + 1,
      ]);
      expect(grid.x[neighbors[1] as number]).toBeLessThan(grid.x[site] as number);
      expect(grid.x[neighbors[2] as number]).toBeGreaterThan(grid.x[site] as number);
      for (const index of neighbors) {
        expect(
          Math.hypot(
            (grid.x[index] as number) - (grid.x[site] as number),
            (grid.y[index] as number) - (grid.y[site] as number),
          ),
        ).toBeCloseTo(5);
      }
    }
    const subset = Array.from({ length: 1000 }, (_, site) => shouldLink(site, 1));
    expect(subset.filter(Boolean).length).toBeGreaterThan(520);
    expect(subset.filter(Boolean).length).toBeLessThan(600);
    expect(Array.from({ length: 1000 }, (_, site) => shouldLink(site, 1))).toEqual(subset);
  });
});
