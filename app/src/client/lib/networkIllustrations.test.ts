import assert from "node:assert/strict";
import { describe, expect, it } from "vitest";
import { latticePoints, NETWORK_DEFAULTS } from "./knowledgeGraph";
import {
  ILLUSTRATIONS,
  illustrationSites,
  insideIllustration,
  nextScene,
  type Illustration,
} from "./networkIllustrations";

const withShapes = (...shapes: Illustration["shapes"]): Illustration => ({
  id: "test",
  kind: "landscape",
  shapes,
});

describe("insideIllustration", () => {
  it("uses the even-odd rule for a concave polygon", () => {
    const shape = withShapes([
      "poly",
      [
        [0, 0],
        [8, 0],
        [8, 2],
        [2, 2],
        [2, 8],
        [0, 8],
      ],
    ]);
    expect(insideIllustration(shape, 1, 6)).toBe(true);
    expect(insideIllustration(shape, 6, 1)).toBe(true);
    expect(insideIllustration(shape, 6, 6)).toBe(false);
    expect(insideIllustration(shape, -1, 1)).toBe(false);
    expect(insideIllustration(shape, 1, 9)).toBe(false);
  });

  it("includes the boundaries of circles and ellipses", () => {
    const circle = withShapes(["circle", 10, 10, 5]);
    const ellipse = withShapes(["ellipse", 10, 10, 8, 3]);
    expect(insideIllustration(circle, 13, 14)).toBe(true);
    expect(insideIllustration(circle, 13, 14.01)).toBe(false);
    expect(insideIllustration(ellipse, 18, 10)).toBe(true);
    expect(insideIllustration(ellipse, 10, 7)).toBe(true);
    expect(insideIllustration(ellipse, 15, 12.5)).toBe(false);
  });

  it("includes non-axis boundary points without division rounding them outside", () => {
    const circle = withShapes(["circle", 10, 10, 13]);
    const ellipse = withShapes(["ellipse", 10, 10, 26, 13]);
    expect(insideIllustration(circle, 15, 22)).toBe(true);
    expect(insideIllustration(ellipse, 20, 22)).toBe(true);
  });

  it("cuts a hole including its boundary, and can fill it again with a later shape", () => {
    const shapes = withShapes(["circle", 10, 10, 8], ["cut-circle", 10, 10, 4]);
    expect(insideIllustration(shapes, 10, 10)).toBe(false);
    expect(insideIllustration(shapes, 14, 10)).toBe(false);
    expect(insideIllustration(shapes, 15, 10)).toBe(true);
    expect(insideIllustration(withShapes(...shapes.shapes, ["circle", 10, 10, 2]), 11, 10)).toBe(
      true,
    );
    expect(insideIllustration(withShapes(["cut-circle", 10, 10, 4]), 10, 10)).toBe(false);
  });
});

const landmarks = [
  [
    "mountains",
    [
      [40, 60],
      [98, 20],
    ],
    [
      [98, 36],
      [10, 30],
    ],
  ],
  [
    "tree",
    [
      [60, 34],
      [60, 80],
    ],
    [
      [40, 80],
      [100, 20],
    ],
  ],
  [
    "pines",
    [
      [44, 60],
      [92, 70],
    ],
    [[68, 30]],
  ],
  [
    "boat",
    [
      [40, 50],
      [50, 72],
      [60, 95],
    ],
    [
      [56.5, 40],
      [50, 84],
    ],
  ],
  [
    "cat",
    [
      [54, 34],
      [54, 70],
      [102, 60],
    ],
    [
      [54, 12],
      [85, 60],
    ],
  ],
  [
    "fish",
    [
      [52, 52],
      [104, 52],
    ],
    [
      [32, 47],
      [52, 90],
    ],
  ],
  [
    "whale",
    [
      [50, 64],
      [36, 32],
    ],
    [
      [24, 60],
      [36, 42],
    ],
  ],
  [
    "rabbit",
    [
      [50, 70],
      [73, 18],
      [21, 68],
    ],
    [
      [86, 45],
      [81.5, 10],
    ],
  ],
  [
    "bird",
    [
      [54, 58],
      [104, 35],
    ],
    [
      [85, 31],
      [59, 84],
    ],
  ],
  [
    "owl",
    [
      [60, 70],
      [49, 42],
    ],
    [
      [53, 42],
      [60, 12],
    ],
  ],
  [
    "deer",
    [
      [50, 58],
      [29, 85],
      [80, 12],
    ],
    [
      [51, 85],
      [90, 50],
    ],
  ],
] as const;

describe("illustration sites", () => {
  it("contains distinct illustrations with at least four landscapes and four animals", () => {
    expect(ILLUSTRATIONS.map(({ id }) => id).sort()).toEqual(landmarks.map(([id]) => id).sort());
    for (const kind of ["landscape", "animal"]) {
      expect(
        ILLUSTRATIONS.filter((illustration) => illustration.kind === kind).length,
      ).toBeGreaterThanOrEqual(4);
    }
    expect(NETWORK_DEFAULTS.frame.y).toBeGreaterThan(100);
  });

  it.each(landmarks)("recognizes the landmarks of %s", (id, inside, outside) => {
    const illustration = ILLUSTRATIONS.find((figure) => figure.id === id);
    assert(illustration);
    for (const [x, y] of inside)
      expect(insideIllustration(illustration, x, y), `(${x}, ${y})`).toBe(true);
    for (const [x, y] of outside)
      expect(insideIllustration(illustration, x, y), `(${x}, ${y})`).toBe(false);
  });

  it.each([...ILLUSTRATIONS])("samples $id on both sides of the frame centre", (illustration) => {
    const frame = { x: 60, y: 112, width: 740, height: 630 };
    const normal = illustrationSites(illustration);
    const mirrored = illustrationSites(illustration, { mirror: true });
    expect(["landscape", "animal"]).toContain(illustration.kind);
    expect(Math.abs(normal.length - mirrored.length)).toBeLessThanOrEqual(normal.length * 0.1);
    const grid = latticePoints({ width: 860, height: 800, spacing: 24 });
    for (const [sites, mirror] of [
      [normal, false],
      [mirrored, true],
    ] as const) {
      expect(sites.length).toBeGreaterThanOrEqual(150);
      expect(sites.length).toBeLessThanOrEqual(420);
      for (const { x, y } of sites) {
        expect(x).toBeGreaterThanOrEqual(frame.x);
        expect(x).toBeLessThanOrEqual(frame.x + frame.width);
        expect(y).toBeGreaterThanOrEqual(frame.y);
        expect(y).toBeLessThanOrEqual(frame.y + frame.height);
        expect(x < 200 && y < 100).toBe(false);
      }
      const scale = 740 / 120;
      const centerY = 427;
      expect(sites).toEqual(
        grid.filter(({ x, y }) =>
          insideIllustration(
            illustration,
            60 + (mirror ? 430 - x : x - 430) / scale,
            50 + (y - centerY) / scale,
          ),
        ),
      );
    }
  });

  it("centres a height-constrained frame and reflects exactly on a symmetric lattice", () => {
    const illustration = withShapes(["circle", 20, 50, 2]);
    const options = {
      width: 240,
      height: 170,
      spacing: 20,
      frame: { x: 20, y: 2 * Math.sqrt(3) * 20 - 50, width: 200, height: 100 },
    };
    const normal = illustrationSites(illustration, options);
    const mirrored = illustrationSites(illustration, { ...options, mirror: true });
    expect(normal.map(({ x, y }) => [x, y])).toEqual([[80, 2 * Math.sqrt(3) * 20]]);
    expect(mirrored.map(({ x, y }) => [x, y])).toEqual([[160, 2 * Math.sqrt(3) * 20]]);
    expect(illustrationSites(illustration, { ...options, width: 60 })).toEqual([]);
    expect(illustrationSites(illustration, { ...options, height: 60 })).toEqual([]);
  });
});

describe("nextScene", () => {
  it("makes all illustrations available in equally sized intervals", () => {
    const scenes = ILLUSTRATIONS.map((_, index) =>
      nextScene(undefined, () => (index + 0.5) / ILLUSTRATIONS.length),
    );
    expect(new Set(scenes.map(({ illustrationId }) => illustrationId))).toEqual(
      new Set(ILLUSTRATIONS.map(({ id }) => id)),
    );
    expect(scenes.map(({ mirror }) => mirror)).toContain(true);
    expect(scenes.map(({ mirror }) => mirror)).toContain(false);
    expect(scenes.every(({ seed }) => Number.isInteger(seed) && seed >= 0 && seed < 2 ** 32)).toBe(
      true,
    );
  });

  it("selects each of the other illustrations even if the draw is repeated", () => {
    const previous = nextScene(undefined, () => 0);
    expect(nextScene(previous, () => 0).illustrationId).not.toBe(previous.illustrationId);
    const draws = ILLUSTRATIONS.slice(1).map(
      (_, index) => (index + 0.5) / (ILLUSTRATIONS.length - 1),
    );
    expect(new Set(draws.map((draw) => nextScene(previous, () => draw).illustrationId))).toEqual(
      new Set(ILLUSTRATIONS.map(({ id }) => id).filter((id) => id !== previous.illustrationId)),
    );
  });

  it("uses the full unsigned seed range and splits the mirror draw at one half", () => {
    const sceneAt = (seed: number, mirror: number) => {
      const draws = [0, seed, mirror];
      return nextScene(undefined, () => {
        const draw = draws.shift();
        assert(draw !== undefined);
        return draw;
      });
    };
    expect(sceneAt(0, 0.499)).toMatchObject({ seed: 0, mirror: true });
    expect(sceneAt(1 - 2 ** -32, 0.5)).toMatchObject({ seed: 2 ** 32 - 1, mirror: false });
  });
});
