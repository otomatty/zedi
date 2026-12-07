import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createScene, nextScene, type Scene, type SceneId } from "./scenes";

function sample(scene: Scene, u: number, v: number, time: number) {
  const out = new Float32Array(2);
  scene.sample(u, v, time, out);
  return [out[0] as number, out[1] as number] as const;
}

describe("auth scenes", () => {
  it.each(["sunrise", "tree", "galaxy"] satisfies SceneId[])(
    "%s stays in range and is reproducible by seed",
    (id) => {
      function samples(seed: number) {
        const scene = createScene(id, seed, 1.075);
        return [0, 4, 7, 11].flatMap((time) =>
          Array.from({ length: 21 }, (_, row) =>
            Array.from({ length: 21 }, (_, col) => sample(scene, col / 20, row / 20, time)).flat(),
          ).flat(),
        );
      }
      const values = samples(7);
      expect(Math.min(...values)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...values)).toBeLessThanOrEqual(1);
      expect(samples(7)).toEqual(values);
      expect(samples(80)).not.toEqual(values);
    },
  );

  it("raises the sun until the full view and layers darker mountains in front", () => {
    const scene = createScene("sunrise", 12, 1.075);
    const u = scene.origin.u;
    const sunTop = (time: number) =>
      Array.from({ length: 1001 }, (_, y) => y / 1000).findIndex(
        (v) => sample(scene, u, v, time)[1] === 1,
      ) / 1000;
    expect(sunTop(0)).toBeGreaterThan(0.3);
    expect(sunTop(0) - sunTop(7)).toBeCloseTo(0.1, 2);
    expect(sunTop(7)).toBe(sunTop(10));
    for (const [v, time] of [
      [0.47, 0],
      [0.37, 7],
    ] as const) {
      const [tone, accent] = sample(scene, u, v, time);
      expect(tone).toBeGreaterThanOrEqual(0.9);
      expect(accent).toBe(1);
      expect(Math.abs(v - scene.origin.v)).toBeLessThan(0.08);
    }
    const stripe = [0, 0.58, 0.68, 0.8, 1].map((v) => sample(scene, 0, v, 7)[0]);
    for (const [index, value] of stripe.slice(1).entries())
      expect(value).toBeGreaterThan(stripe[index] as number);
  });

  it("keeps the trunk fixed above the root while the canopy sways", () => {
    const tree = createScene("tree", 7, 1.075);
    expect(tree.origin.v).toBe(0.9);
    const trunk = sample(tree, tree.origin.u, 0.86, 0);
    expect(trunk[0]).toBeGreaterThanOrEqual(0.9);
    expect(sample(tree, tree.origin.u, 0.86, 4)).toEqual(trunk);
    expect(sample(tree, 0.02, 0.2, 0)[0]).toBeLessThanOrEqual(0.1);
    expect(sample(tree, 0.08, 0.91, 0)[0]).toBeGreaterThanOrEqual(0.2 - 1e-6);
    const changes = Array.from({ length: 41 }, (_, x) =>
      Array.from({ length: 25 }, (_, y) => {
        const u = x / 40;
        const v = y / 40;
        return Math.abs(sample(tree, u, v, 0)[0] - sample(tree, u, v, 2.4)[0]);
      }),
    ).flat();
    expect(Math.max(...changes)).toBeGreaterThan(0.1);
  });

  it("keeps points away from the tree still as time passes", () => {
    const tree = createScene("tree", 7, 1.075);
    for (const [u, v] of [
      [0.02, 0.2],
      [0.98, 0.2],
      [0.5, 0.02],
    ] as const) {
      const still = sample(tree, u, v, 0);
      expect(sample(tree, u, v, 2.4)).toEqual(still);
      expect(sample(tree, u, v, 5)).toEqual(still);
    }
  });

  it("samples the same seeded tree regardless of nearby samples taken earlier", () => {
    const direct = createScene("tree", 7, 1.075);
    const warmed = createScene("tree", 7, 1.075);
    for (let row = 16; row < 35; row++) {
      for (let col = 15; col <= 25; col++) {
        const u = col / 40;
        const v = row / 40;
        sample(warmed, u + 0.00001, v, 3);
        expect(sample(warmed, u, v, 5)).toEqual(sample(direct, u, v, 5));
      }
    }
  });

  it("has a bright nucleus, dark corners, and rotating arms", () => {
    const galaxy = createScene("galaxy", 7, 1.075);
    expect(galaxy.origin).toEqual({ u: 0.5, v: 0.5 });
    const [center, accent] = sample(galaxy, 0.5, 0.5, 0);
    expect(center).toBeGreaterThanOrEqual(0.9);
    for (const [u, v] of [
      [0, 0],
      [0, 1],
      [1, 0],
      [1, 1],
    ] as const) {
      expect(sample(galaxy, u, v, 0)[0]).toBeLessThanOrEqual(0.1);
    }
    const ring = (t: number) =>
      Array.from({ length: 48 }, (_, index) => {
        const angle = (index * Math.PI) / 24;
        const [tone, color] = sample(
          galaxy,
          0.5 + (0.23 * Math.cos(angle)) / 1.075,
          0.5 + 0.23 * Math.sin(angle),
          t,
        );
        expect(color).toBeLessThan(accent);
        return tone;
      });
    const before = ring(0);
    const after = ring(3);
    expect(Math.max(...before) - Math.min(...before)).toBeGreaterThan(0.2);
    expect(
      Math.max(...before.map((value, index) => Math.abs(value - (after[index] as number)))),
    ).toBeGreaterThan(0.2);
  });

  it("selects all three scenes initially and excludes the last one on each restart", () => {
    const ids = [0, 0.5, 0.99].map((value) => nextScene(undefined, () => value).id);
    expect(new Set(ids)).toEqual(new Set(["sunrise", "tree", "galaxy"]));
    for (const id of ids) {
      const low = nextScene({ id, seed: 1 }, () => 0);
      const high = nextScene({ id, seed: 0 }, () => 0.99);
      expect(new Set([low.id, high.id])).toEqual(new Set(ids.filter((other) => other !== id)));
      expect(low.seed).toBe(0);
      expect(high.seed).toBeGreaterThan(0);
      expect(Number.isInteger(high.seed)).toBe(true);
      expect(nextScene({ id, seed: 0 }, () => 0).seed).not.toBe(0);
    }
  });
});

interface ReferenceCase {
  scene: SceneId;
  seed: number;
  aspect: number;
  time: number;
  origin: [number, number];
  values: number[];
}

const reference = JSON.parse(
  readFileSync(new URL("./scenes.reference.json", import.meta.url), "utf8"),
) as { grid: number; cases: ReferenceCase[] };

describe("auth scenes against the approved mock", () => {
  it.each(reference.cases.map((c) => [`${c.scene} seed ${c.seed} t=${c.time}`, c] as const))(
    "%s matches the reference samples",
    (_name, c) => {
      const scene = createScene(c.scene, c.seed, c.aspect);
      expect(scene.origin.u).toBeCloseTo(c.origin[0] / 10000, 4);
      expect(scene.origin.v).toBeCloseTo(c.origin[1] / 10000, 4);
      const n = reference.grid;
      expect(c.values).toHaveLength(n * n * 2);
      let worst = 0;
      for (let row = 0; row < n; row++) {
        for (let col = 0; col < n; col++) {
          const k = (row * n + col) * 2;
          const [tone, accent] = sample(scene, (col + 0.5) / n, (row + 0.5) / n, c.time);
          worst = Math.max(
            worst,
            Math.abs(tone - (c.values[k] as number) / 10000),
            Math.abs(accent - (c.values[k + 1] as number) / 10000),
          );
        }
      }
      expect(worst).toBeLessThan(1e-4);
    },
  );
});
