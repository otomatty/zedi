import {
  latticePoints,
  NETWORK_DEFAULTS,
  type LatticeOptions,
  type LatticePoint,
  type NetworkFrame,
  type Rng,
} from "./knowledgeGraph";

type Vertex = readonly [x: number, y: number];
type Shape =
  | readonly [type: "poly", vertices: readonly Vertex[]]
  | readonly [type: "circle" | "cut-circle", cx: number, cy: number, radius: number]
  | readonly [type: "ellipse", cx: number, cy: number, rx: number, ry: number];

/** The shapes that define the silhouette of a landscape or animal. */
export interface Illustration {
  id: string;
  kind: "landscape" | "animal";
  shapes: readonly Shape[];
}

const DESIGN_WIDTH = 120;
const DESIGN_HEIGHT = 100;

/** Shapes in design coordinates, evaluated in drawing order. */
export const ILLUSTRATIONS = [
  // 山と太陽
  {
    id: "mountains",
    kind: "landscape",
    shapes: [
      [
        "poly",
        [
          [2, 92],
          [40, 26],
          [58, 58],
          [70, 44],
          [82, 62],
          [96, 50],
          [118, 92],
        ],
      ],
      ["circle", 98, 20, 10],
    ],
  },
  // 木
  {
    id: "tree",
    kind: "landscape",
    shapes: [
      ["circle", 60, 34, 22],
      ["circle", 40, 44, 15],
      ["circle", 80, 44, 15],
      ["circle", 60, 16, 12],
      ["circle", 47, 56, 11],
      ["circle", 73, 56, 11],
      [
        "poly",
        [
          [55, 60],
          [65, 60],
          [68, 94],
          [52, 94],
        ],
      ],
      [
        "poly",
        [
          [34, 94],
          [86, 94],
          [86, 98],
          [34, 98],
        ],
      ],
    ],
  },
  // もみの木
  {
    id: "pines",
    kind: "landscape",
    shapes: [
      [
        "poly",
        [
          [44, 8],
          [60, 34],
          [28, 34],
        ],
      ],
      [
        "poly",
        [
          [44, 24],
          [66, 56],
          [22, 56],
        ],
      ],
      [
        "poly",
        [
          [44, 44],
          [72, 80],
          [16, 80],
        ],
      ],
      [
        "poly",
        [
          [39, 80],
          [49, 80],
          [49, 94],
          [39, 94],
        ],
      ],
      [
        "poly",
        [
          [92, 36],
          [104, 58],
          [80, 58],
        ],
      ],
      [
        "poly",
        [
          [92, 50],
          [108, 80],
          [76, 80],
        ],
      ],
      [
        "poly",
        [
          [88, 80],
          [96, 80],
          [96, 94],
          [88, 94],
        ],
      ],
    ],
  },
  // 帆船と月
  {
    id: "boat",
    kind: "landscape",
    shapes: [
      ["circle", 98, 20, 14],
      ["cut-circle", 105, 15, 12.5],
      [
        "poly",
        [
          [52, 14],
          [52, 60],
          [18, 60],
        ],
      ],
      [
        "poly",
        [
          [58, 26],
          [58, 60],
          [86, 60],
        ],
      ],
      [
        "poly",
        [
          [12, 66],
          [94, 66],
          [82, 80],
          [24, 80],
        ],
      ],
      [
        "poly",
        [
          [2, 89.47],
          [4, 90.38],
          [6, 90.38],
          [8, 89.47],
          [10, 88.0],
          [12, 86.53],
          [14, 85.62],
          [16, 85.62],
          [18, 86.53],
          [20, 88.0],
          [22, 89.47],
          [24, 90.38],
          [26, 90.38],
          [28, 89.47],
          [30, 88.0],
          [32, 86.53],
          [34, 85.62],
          [36, 85.62],
          [38, 86.53],
          [40, 88.0],
          [42, 89.47],
          [44, 90.38],
          [46, 90.38],
          [48, 89.47],
          [50, 88.0],
          [52, 86.53],
          [54, 85.62],
          [56, 85.62],
          [58, 86.53],
          [60, 88.0],
          [62, 89.47],
          [64, 90.38],
          [66, 90.38],
          [68, 89.47],
          [70, 88.0],
          [72, 86.53],
          [74, 85.62],
          [76, 85.62],
          [78, 86.53],
          [80, 88.0],
          [82, 89.47],
          [84, 90.38],
          [86, 90.38],
          [88, 89.47],
          [90, 88.0],
          [92, 86.53],
          [94, 85.62],
          [96, 85.62],
          [98, 86.53],
          [100, 88.0],
          [102, 89.47],
          [104, 90.38],
          [106, 90.38],
          [108, 89.47],
          [110, 88.0],
          [112, 86.53],
          [114, 85.62],
          [116, 85.62],
          [118, 86.53],
          [118, 99],
          [2, 99],
        ],
      ],
    ],
  },
  // 猫
  {
    id: "cat",
    kind: "animal",
    shapes: [
      ["ellipse", 54, 68, 21, 25],
      ["circle", 54, 34, 15],
      [
        "poly",
        [
          [40, 30],
          [41, 10],
          [53, 22],
        ],
      ],
      [
        "poly",
        [
          [55, 22],
          [67, 10],
          [68, 30],
        ],
      ],
      [
        "poly",
        [
          [70, 84],
          [96, 86],
          [108, 72],
          [106, 52],
          [98, 50],
          [98, 68],
          [92, 76],
          [70, 76],
        ],
      ],
    ],
  },
  // 魚
  {
    id: "fish",
    kind: "animal",
    shapes: [
      ["ellipse", 52, 52, 34, 19],
      [
        "poly",
        [
          [82, 52],
          [112, 30],
          [106, 52],
          [112, 74],
        ],
      ],
      [
        "poly",
        [
          [40, 36],
          [62, 18],
          [68, 36],
        ],
      ],
      [
        "poly",
        [
          [46, 68],
          [58, 82],
          [62, 68],
        ],
      ],
      ["cut-circle", 32, 47, 4.2],
    ],
  },
  // クジラ
  {
    id: "whale",
    kind: "animal",
    shapes: [
      ["ellipse", 50, 64, 40, 21],
      [
        "poly",
        [
          [80, 60],
          [98, 54],
          [110, 30],
          [118, 34],
          [110, 54],
          [118, 76],
          [108, 78],
          [98, 68],
          [82, 74],
        ],
      ],
      ["circle", 36, 32, 5],
      ["circle", 26, 20, 5],
      ["circle", 46, 20, 5],
      ["cut-circle", 24, 60, 4.2],
    ],
  },
  // うさぎ
  {
    id: "rabbit",
    kind: "animal",
    shapes: [
      ["ellipse", 50, 70, 28, 21],
      ["circle", 80, 48, 15],
      ["ellipse", 73, 18, 7, 18],
      ["ellipse", 90, 18, 7, 18],
      ["circle", 21, 68, 7.5],
      [
        "poly",
        [
          [58, 86],
          [86, 86],
          [86, 93],
          [58, 93],
        ],
      ],
      ["cut-circle", 86, 45, 4],
    ],
  },
  // 鳥
  {
    id: "bird",
    kind: "animal",
    shapes: [
      ["ellipse", 54, 58, 28, 20],
      ["circle", 82, 34, 13],
      [
        "poly",
        [
          [93, 28],
          [110, 35],
          [93, 42],
        ],
      ],
      [
        "poly",
        [
          [32, 52],
          [4, 36],
          [8, 62],
          [30, 68],
        ],
      ],
      [
        "poly",
        [
          [50, 76],
          [56, 76],
          [56, 90],
          [50, 90],
        ],
      ],
      [
        "poly",
        [
          [62, 76],
          [68, 76],
          [68, 90],
          [62, 90],
        ],
      ],
      [
        "poly",
        [
          [42, 90],
          [76, 90],
          [76, 95],
          [42, 95],
        ],
      ],
      ["cut-circle", 85, 31, 4],
    ],
  },
  // フクロウ
  {
    id: "owl",
    kind: "animal",
    shapes: [
      ["ellipse", 60, 56, 26, 34],
      [
        "poly",
        [
          [36, 34],
          [38, 8],
          [54, 24],
        ],
      ],
      [
        "poly",
        [
          [66, 24],
          [82, 8],
          [84, 34],
        ],
      ],
      [
        "poly",
        [
          [30, 92],
          [90, 92],
          [90, 97],
          [30, 97],
        ],
      ],
      ["cut-circle", 49, 42, 6.5],
      ["cut-circle", 71, 42, 6.5],
      ["circle", 49, 42, 2.4],
      ["circle", 71, 42, 2.4],
    ],
  },
  // 鹿
  {
    id: "deer",
    kind: "animal",
    shapes: [
      ["ellipse", 50, 58, 28, 13],
      [
        "poly",
        [
          [70, 52],
          [80, 30],
          [90, 32],
          [84, 56],
        ],
      ],
      ["ellipse", 90, 28, 10, 7],
      [
        "poly",
        [
          [26, 66],
          [32, 66],
          [32, 94],
          [26, 94],
        ],
      ],
      [
        "poly",
        [
          [38, 66],
          [44, 66],
          [44, 94],
          [38, 94],
        ],
      ],
      [
        "poly",
        [
          [60, 66],
          [66, 66],
          [66, 94],
          [60, 94],
        ],
      ],
      [
        "poly",
        [
          [70, 66],
          [76, 66],
          [76, 94],
          [70, 94],
        ],
      ],
      [
        "poly",
        [
          [82, 22],
          [78, 4],
          [83, 4],
          [86, 22],
        ],
      ],
      [
        "poly",
        [
          [90, 22],
          [96, 4],
          [101, 4],
          [94, 22],
        ],
      ],
      [
        "poly",
        [
          [76, 10],
          [70, 6],
          [72, 2],
          [80, 7],
        ],
      ],
      [
        "poly",
        [
          [98, 10],
          [106, 6],
          [104, 2],
          [96, 7],
        ],
      ],
      [
        "poly",
        [
          [22, 52],
          [14, 46],
          [16, 56],
          [24, 60],
        ],
      ],
    ],
  },
] as const satisfies readonly Illustration[];

function insidePolygon(vertices: readonly Vertex[], x: number, y: number): boolean {
  let inside = false;
  let previous = vertices.at(-1);
  if (!previous) return false;
  for (const vertex of vertices) {
    const [x1, y1] = previous;
    const [x2, y2] = vertex;
    if (y1 > y !== y2 > y && x < x1 + ((y - y1) * (x2 - x1)) / (y2 - y1)) {
      inside = !inside;
    }
    previous = vertex;
  }
  return inside;
}

/** Tests whether a design point is filled after applying the shapes in order. */
export function insideIllustration(illustration: Illustration, x: number, y: number): boolean {
  let inside = false;
  for (const shape of illustration.shapes) {
    if (shape[0] === "poly") {
      if (insidePolygon(shape[1], x, y)) inside = true;
    } else {
      const [type, cx, cy, rx] = shape;
      const dx = x - cx;
      const dy = y - cy;
      if (type === "ellipse") {
        const ry = shape[4];
        // Compare without division so an exact boundary point stays included.
        if ((dx * ry) ** 2 + (dy * rx) ** 2 <= (rx * ry) ** 2) inside = true;
      } else if (dx ** 2 + dy ** 2 <= rx ** 2) {
        inside = type === "circle";
      }
    }
  }
  return inside;
}

interface IllustrationOptions extends LatticeOptions {
  frame: NetworkFrame;
  mirror: boolean;
}

/** Samples only the lattice sites inside the scaled and centred illustration. */
export function illustrationSites(
  illustration: Illustration,
  {
    width = NETWORK_DEFAULTS.width,
    height = NETWORK_DEFAULTS.height,
    spacing,
    frame = NETWORK_DEFAULTS.frame,
    mirror = false,
  }: Partial<IllustrationOptions> = {},
): LatticePoint[] {
  const scale = Math.min(frame.width / DESIGN_WIDTH, frame.height / DESIGN_HEIGHT);
  const centerX = frame.x + frame.width / 2;
  const centerY = frame.y + frame.height / 2;
  const direction = mirror ? -1 : 1;
  return latticePoints({ width, height, spacing }).filter(
    ({ x, y }) =>
      x >= 0 &&
      x <= width &&
      y <= height &&
      insideIllustration(
        illustration,
        DESIGN_WIDTH / 2 + (direction * (x - centerX)) / scale,
        DESIGN_HEIGHT / 2 + (y - centerY) / scale,
      ),
  );
}

/** The illustration and its randomised rendering parameters for one cycle. */
export interface NetworkScene {
  illustrationId: (typeof ILLUSTRATIONS)[number]["id"];
  seed: number;
  mirror: boolean;
}

/** Draws a new illustration, growth seed, and orientation from independent samples. */
export function nextScene(previous: NetworkScene | undefined, rng: Rng): NetworkScene {
  const choices = ILLUSTRATIONS.filter(({ id }) => id !== previous?.illustrationId);
  const illustration = choices[Math.floor(rng() * choices.length)] ?? ILLUSTRATIONS[0];
  return {
    illustrationId: illustration.id,
    seed: Math.floor(rng() * 2 ** 32),
    mirror: rng() < 0.5,
  };
}
