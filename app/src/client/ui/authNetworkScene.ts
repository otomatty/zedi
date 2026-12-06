/**
 * three.js drawing of the growing knowledge network behind the sign-in screens: lit polyhedra
 * joined by thin cylinders, sitting on the corners of nested golden-ratio solids and wrapped
 * in a wireframe frame. It is loaded on demand (see AuthNetwork.tsx) and needs WebGL, so unit
 * tests never import it; the smoke test covers it. Colours come from the design tokens.
 * サインイン画面の左側に描く、つながっていく知識のネットワーク。光の当たる多面体を細い円柱でつなぎ、
 * 黄金比の入れ子の多面体の頂点に置き、ワイヤーフレームの枠で包む。動的 import で読み込み、
 * WebGL が要るので単体テストでは読み込まない（スモークテストで確かめる）。色はデザイントークンから読む。
 */
import {
  Color,
  CylinderGeometry,
  DirectionalLight,
  DynamicDrawUsage,
  DodecahedronGeometry,
  EdgesGeometry,
  Fog,
  Group,
  HemisphereLight,
  IcosahedronGeometry,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PerspectiveCamera,
  Quaternion,
  Scene,
  SphereGeometry,
  Vector3,
  WebGLRenderer,
  type BufferGeometry,
  type Material,
} from "three";
import {
  GRAPH_DEFAULTS,
  SHELL_RADII,
  createGraph,
  degrees,
  growGraph,
  mulberry32,
  shellOf,
  type KnowledgeGraph,
  type Vec3,
} from "../lib/knowledgeGraph";

export interface NetworkSceneOptions {
  reducedMotion: boolean;
  seed?: number;
}

const FOV = 38;
/** A new node is added this often (ms). / ノードを足す間隔。 */
const GROW_INTERVAL = 1000;
/** A new edge reaches its node in this long (ms). / 辺が伸びる時間。 */
const EDGE_GROW = 600;
/** The node shows up this long after its edge starts growing (ms). / 辺が伸び始めてから現れるまで。 */
const NODE_DELAY = 150;
const NODE_POP = 700;
const FADE_OUT = 900;
/** New nodes and edges calm down from the accent colour in this long (ms). / 色が落ち着くまで。 */
const SETTLE = 4000;
const PULSE_TIME = 1100;
/** One turn of the whole network around the vertical axis (ms). / 1 周にかかる時間。 */
const TURN = 75_000;
const TILT_PERIOD = 110_000;
/** Largest parallax from the pointer (radians). / ポインターによる視差の最大。 */
const PARALLAX = 0.07;
/** Shells breathe by at most this share of their radius. / 殻の呼吸の振幅（半径に対する割合）。 */
const BREATH = 0.025;
const STILL_STEPS = 30;
const HUBS = 3;
const NODE_CAPACITY = GRAPH_DEFAULTS.maxNodes + 12;
const EDGE_CAPACITY = GRAPH_DEFAULTS.maxNodes * 4 + 24;
const PULSE_CAPACITY = 24;
const OUTER_RADIUS = (SHELL_RADII[3] ?? 2.4) * 1.03;

interface NodeVisual {
  site: number;
  appearAt: number;
  deadAt: number | null;
  degree: number;
  axis: Vector3;
  speed: number;
}
interface EdgeVisual {
  from: number;
  to: number;
  bornAt: number;
  deadAt: number | null;
}

interface Palette {
  ink: Color;
  accent: Color;
  accentLine: Color;
  missingLine: Color;
  paper: Color;
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const easeOut = (x: number) => 1 - (1 - x) ** 3;
/** Overshoots a little before settling, so a node "pops". / 少し行き過ぎてから落ち着く。 */
const easeOutBack = (x: number) => 1 + 2.2 * (x - 1) ** 3 + 1.2 * (x - 1) ** 2;
/** 1 while alive, falling to 0 over FADE_OUT after death. / 生きていれば 1、消えるときは 0 へ。 */
const aliveness = (deadAt: number | null, clock: number) =>
  deadAt === null ? 1 : 1 - clamp01((clock - deadAt) / FADE_OUT);

function readPalette(): Palette {
  const style = getComputedStyle(document.documentElement);
  const token = (name: string) => new Color(style.getPropertyValue(name).trim() || "#808080");
  return {
    ink: token("--ink"),
    accent: token("--accent"),
    accentLine: token("--accent-line"),
    missingLine: token("--missing-line"),
    paper: token("--paper"),
  };
}

function hasWebGL(): boolean {
  const probe = document.createElement("canvas");
  return Boolean(probe.getContext("webgl2") ?? probe.getContext("webgl"));
}

/** A wireframe of a solid's edges. / 立体の稜線。 */
function wireframe(geometry: BufferGeometry, color: Color, opacity: number) {
  const edges = new EdgesGeometry(geometry);
  geometry.dispose();
  const material = new LineBasicMaterial({ color, transparent: true, opacity });
  return new LineSegments(edges, material);
}

/** The instanced meshes that draw nodes, edges and pulses. / ノード・辺・光の球を描くメッシュ。 */
function createMeshes(root: Group) {
  const nodeMaterial = new MeshStandardMaterial({
    flatShading: true,
    roughness: 0.45,
    metalness: 0.15,
  });
  const nodes = new InstancedMesh(new IcosahedronGeometry(1, 0), nodeMaterial, NODE_CAPACITY);
  const edgeMaterial = new MeshStandardMaterial({ roughness: 0.6, metalness: 0.05 });
  const edges = new InstancedMesh(new CylinderGeometry(1, 1, 1, 6, 1), edgeMaterial, EDGE_CAPACITY);
  const pulseMaterial = new MeshBasicMaterial();
  const pulses = new InstancedMesh(new SphereGeometry(1, 10, 8), pulseMaterial, PULSE_CAPACITY);
  for (const mesh of [nodes, edges, pulses]) {
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.count = 0;
    root.add(mesh);
  }
  // Allocate the colour buffers once.
  const probe = new Color();
  nodes.setColorAt(0, probe);
  edges.setColorAt(0, probe);
  return { nodes, edges, pulses };
}

/** Wireframe shells around hubs, and the big frame around everything. / ハブの殻と外側の枠。 */
function createDecor(root: Group, palette: Palette) {
  const hubShells = Array.from({ length: HUBS }, () => {
    const shell = wireframe(new IcosahedronGeometry(1, 0), palette.accentLine, 0.9);
    shell.visible = false;
    root.add(shell);
    return shell;
  });
  const frameLines = [
    wireframe(new IcosahedronGeometry(OUTER_RADIUS * 1.2, 0), palette.missingLine, 0.5),
    wireframe(new DodecahedronGeometry(OUTER_RADIUS * 1.55, 0), palette.missingLine, 0.28),
  ];
  const frame = new Group();
  frame.add(...frameLines);
  return { hubShells, frame, frameLines };
}

/** Releases the GPU resources of everything under `object`. / GPU のリソースを解放する。 */
function disposeTree(object: Object3D) {
  object.traverse((child) => {
    const drawable = child as Object3D & {
      geometry?: BufferGeometry;
      material?: Material | Material[];
    };
    drawable.geometry?.dispose();
    const material = drawable.material;
    if (Array.isArray(material)) material.forEach((m) => m.dispose());
    else material?.dispose();
  });
}

/**
 * Draws the network on `canvas` and returns a function that stops and frees everything.
 * Throws when WebGL is unavailable.
 * canvas にネットワークを描き、後片付けの関数を返す。WebGL が使えないときは例外を投げる。
 */
export function mountNetworkScene(
  canvas: HTMLCanvasElement,
  { reducedMotion, seed = 20240607 }: NetworkSceneOptions,
): () => void {
  if (!hasWebGL()) throw new Error("WebGL is not available");
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setClearColor(0x000000, 0);

  let palette = readPalette();
  const scene = new Scene();
  const fog = new Fog(palette.paper, 1, 100);
  scene.fog = fog;
  const camera = new PerspectiveCamera(FOV, 1, 0.1, 200);
  const hemisphere = new HemisphereLight(0xffffff, palette.paper, 1.3);
  const sun = new DirectionalLight(0xffffff, 2.2);
  sun.position.set(3, 5, 4);
  scene.add(hemisphere, sun);

  const root = new Group();
  scene.add(root);
  const meshes = createMeshes(root);
  const decor = createDecor(root, palette);
  scene.add(decor.frame);

  const model = createModel(seed, reducedMotion);
  const writer = createWriter(meshes, decor, model);

  const resize = createResize(canvas, renderer, camera, fog, root, decor.frame);
  let pointer = { x: 0, y: 0, px: 0, py: 0 };
  const render = (clock: number) => {
    const turn = reducedMotion ? 0.6 : (clock / TURN) * Math.PI * 2;
    const tilt = reducedMotion ? 0.35 : 0.35 + 0.22 * Math.sin((clock / TILT_PERIOD) * Math.PI * 2);
    root.rotation.set(tilt + pointer.py, turn + pointer.px, 0);
    decor.frame.rotation.set(-tilt * 0.6, -turn * 0.55, 0);
    writer.write(clock, palette);
    renderer.render(scene, camera);
  };

  const loop = createLoop(model, (dt, clock) => {
    pointer = {
      ...pointer,
      px: pointer.px + (pointer.x * PARALLAX - pointer.px) * 0.04,
      py: pointer.py + (pointer.y * PARALLAX - pointer.py) * 0.04,
    };
    render(clock);
    return dt;
  });
  const onPointer = (event: PointerEvent) => {
    pointer.x = (event.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    pointer.y = (event.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
  };

  const dark = window.matchMedia("(prefers-color-scheme: dark)");
  const onScheme = () => {
    palette = readPalette();
    fog.color.copy(palette.paper);
    hemisphere.groundColor.copy(palette.paper);
    for (const shell of decor.hubShells)
      (shell.material as LineBasicMaterial).color.copy(palette.accentLine);
    for (const line of decor.frameLines)
      (line.material as LineBasicMaterial).color.copy(palette.missingLine);
    if (reducedMotion) render(loop.clock());
  };
  const observer = new ResizeObserver(() => {
    resize();
    if (reducedMotion) render(loop.clock());
  });

  resize();
  observer.observe(canvas.parentElement ?? canvas);
  dark.addEventListener("change", onScheme);
  const onVisibility = () => (document.hidden ? loop.stop() : loop.start());
  if (reducedMotion) {
    render(loop.clock());
  } else {
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pointermove", onPointer, { passive: true });
    loop.start();
  }

  return () => {
    loop.stop();
    observer.disconnect();
    dark.removeEventListener("change", onScheme);
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("pointermove", onPointer);
    disposeTree(scene);
    renderer.dispose();
  };
}

/** Fits the renderer, camera and fog to the parent's size. / 親の大きさに合わせる。 */
function createResize(
  canvas: HTMLCanvasElement,
  renderer: WebGLRenderer,
  camera: PerspectiveCamera,
  fog: Fog,
  root: Group,
  frame: Group,
) {
  return () => {
    const parent = canvas.parentElement ?? canvas;
    const width = Math.max(1, parent.clientWidth);
    const height = Math.max(1, parent.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // The network takes about three quarters of the narrower side.
    const tanHalf = Math.tan((FOV * Math.PI) / 360);
    const byHeight = (OUTER_RADIUS * 2) / 0.8 / (2 * tanHalf);
    const byWidth = (OUTER_RADIUS * 2) / 0.76 / (2 * tanHalf * camera.aspect);
    const distance = Math.max(byHeight, byWidth);
    camera.position.set(0, 0, distance);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    root.position.y = -OUTER_RADIUS * 0.12;
    frame.position.y = root.position.y;
    fog.near = distance - OUTER_RADIUS;
    fog.far = distance + OUTER_RADIUS * 2.6;
  };
}

/** The animation loop: it pauses while the tab is hidden and grows the graph on a timer. */
function createLoop(
  model: Model,
  step: (dt: number, clock: number) => number,
): { start: () => void; stop: () => void; clock: () => number } {
  let frame = 0;
  let last = 0;
  let sinceGrow = 0;
  const tick = (now: number) => {
    frame = requestAnimationFrame(tick);
    const dt = Math.min(now - last, 100);
    last = now;
    model.clock += dt;
    sinceGrow += dt;
    if (sinceGrow >= GROW_INTERVAL) {
      sinceGrow -= GROW_INTERVAL;
      model.grow();
    }
    step(dt, model.clock);
  };
  return {
    start: () => {
      if (frame !== 0 || document.hidden) return;
      last = performance.now();
      frame = requestAnimationFrame(tick);
    },
    stop: () => {
      cancelAnimationFrame(frame);
      frame = 0;
    },
    clock: () => model.clock,
  };
}

interface Model {
  clock: number;
  nodes: Map<number, NodeVisual>;
  edges: Map<number, EdgeVisual>;
  grow: () => void;
}

/** What is on screen, kept in step with the graph model. / 画面にあるものをグラフに合わせて持つ。 */
function createModel(seed: number, reducedMotion: boolean): Model {
  const rng = mulberry32(seed);
  const spin = mulberry32(seed + 1);
  let graph: KnowledgeGraph = createGraph(rng);
  const model: Model = { clock: 0, nodes: new Map(), edges: new Map(), grow: () => {} };

  const syncDegrees = () => {
    const deg = degrees(graph);
    for (const [id, visual] of model.nodes) visual.degree = deg.get(id) ?? visual.degree;
  };
  const adopt = (appearAt: (index: number) => number) => {
    graph.nodes.forEach((n, index) => {
      if (model.nodes.has(n.id)) return;
      const axis = new Vector3(spin() - 0.5, spin() - 0.5, spin() - 0.5).normalize();
      model.nodes.set(n.id, {
        site: n.site,
        appearAt: appearAt(index),
        deadAt: null,
        degree: 0,
        axis,
        speed: 0.0003 + spin() * 0.0006,
      });
    });
    graph.edges.forEach((e, index) => {
      if (model.edges.has(e.id)) return;
      // An edge never starts after the node it leads to has appeared.
      const arrival = model.nodes.get(e.to)?.appearAt ?? appearAt(index);
      model.edges.set(e.id, {
        from: e.from,
        to: e.to,
        bornAt: Math.min(appearAt(index), arrival - NODE_DELAY),
        deadAt: null,
      });
    });
    syncDegrees();
  };

  if (reducedMotion) {
    for (let i = 0; i < STILL_STEPS; i++) graph = growGraph(graph, rng, 0).graph;
    adopt(() => -SETTLE * 10);
  } else {
    adopt((index) => index * 160);
  }
  model.grow = () => {
    const step = growGraph(graph, rng, model.clock);
    graph = step.graph;
    for (const id of step.removed.nodes) {
      const visual = model.nodes.get(id);
      if (visual) visual.deadAt = model.clock;
    }
    for (const id of step.removed.edges) {
      const visual = model.edges.get(id);
      if (visual) visual.deadAt = model.clock;
    }
    adopt(() => model.clock + NODE_DELAY);
    // New edges start growing now, a little before their node appears.
    for (const id of step.added?.edges ?? []) {
      const visual = model.edges.get(id);
      if (visual) visual.bornAt = model.clock;
    }
  };
  return model;
}

type Meshes = ReturnType<typeof createMeshes>;
type Decor = ReturnType<typeof createDecor>;

/** Writes the model into the instance buffers each frame. / 毎フレーム、モデルをインスタンスへ書く。 */
function createWriter(meshes: Meshes, decor: Decor, model: Model) {
  const sites = GRAPH_DEFAULTS.lattice.sites;
  const dummy = new Object3D();
  const color = new Color();
  const up = new Vector3(0, 1, 0);
  const a = new Vector3();
  const b = new Vector3();
  const dir = new Vector3();
  const quat = new Quaternion();

  /** Current position of a site: shells breathe, out of step with each other. */
  const sitePosition = (site: number, clock: number, out: Vector3) => {
    const shell = shellOf(site);
    const p: Vec3 = sites[site] ?? [0, 0, 0];
    const k = 1 + BREATH * Math.sin(clock * 0.0009 + shell * 1.3);
    return out.set(p[0] * k, p[1] * k, p[2] * k);
  };

  const writeNodes = (clock: number, palette: Palette) => {
    const live = [...model.nodes.values()].filter((v) => v.deadAt === null).map((v) => v.degree);
    const hubFloor = Math.max([...live].sort((x, y) => y - x)[HUBS - 1] ?? 0, 3);
    let n = 0;
    let hub = 0;
    for (const [id, v] of model.nodes) {
      const age = clock - v.appearAt;
      if (age < 0 || n >= NODE_CAPACITY) continue;
      const fade = aliveness(v.deadAt, clock);
      const isHub = v.deadAt === null && v.degree >= hubFloor;
      const size =
        (0.085 + 0.024 * Math.min(v.degree, 8)) *
        Math.max(easeOutBack(clamp01(age / NODE_POP)), 0) *
        fade;
      sitePosition(v.site, clock, a);
      dummy.position.copy(a);
      dummy.quaternion.setFromAxisAngle(v.axis, clock * v.speed + id);
      dummy.scale.setScalar(size);
      dummy.updateMatrix();
      meshes.nodes.setMatrixAt(n, dummy.matrix);
      color.copy(palette.accent).lerp(palette.ink, isHub ? 0 : easeOut(clamp01(age / SETTLE)));
      meshes.nodes.setColorAt(n, color);
      n++;
      if (isHub && hub < HUBS) {
        const shell = decor.hubShells[hub++];
        if (shell) {
          shell.visible = true;
          shell.position.copy(a);
          shell.scale.setScalar(size * 2.1);
          shell.quaternion.setFromAxisAngle(v.axis, -clock * v.speed * 0.8);
        }
      }
    }
    for (let i = hub; i < HUBS; i++) {
      const shell = decor.hubShells[i];
      if (shell) shell.visible = false;
    }
    meshes.nodes.count = n;
    meshes.nodes.instanceMatrix.needsUpdate = true;
    if (meshes.nodes.instanceColor) meshes.nodes.instanceColor.needsUpdate = true;
  };

  const writeEdges = (clock: number, palette: Palette) => {
    let m = 0;
    let p = 0;
    for (const e of model.edges.values()) {
      const from = model.nodes.get(e.from);
      const to = model.nodes.get(e.to);
      if (!from || !to || clock < e.bornAt || m >= EDGE_CAPACITY) continue;
      const age = clock - e.bornAt;
      const grown = easeOut(clamp01(age / EDGE_GROW));
      sitePosition(from.site, clock, a);
      sitePosition(to.site, clock, b);
      dir.copy(b).sub(a);
      const length = dir.length() * grown;
      dummy.position.copy(a).addScaledVector(dir.normalize(), length / 2);
      dummy.quaternion.copy(quat.setFromUnitVectors(up, dir));
      const fade = aliveness(e.deadAt, clock);
      dummy.scale.set(0.02 * fade, length, 0.02 * fade);
      dummy.updateMatrix();
      meshes.edges.setMatrixAt(m, dummy.matrix);
      color
        .copy(palette.accent)
        .lerp(palette.missingLine, easeOut(clamp01((age - EDGE_GROW) / SETTLE)));
      meshes.edges.setColorAt(m, color);
      m++;
      const run = (age - EDGE_GROW) / PULSE_TIME;
      if (run >= 0 && run <= 1 && e.deadAt === null && p < PULSE_CAPACITY) {
        dummy.position.copy(a).addScaledVector(dir, length * run);
        dummy.quaternion.identity();
        dummy.scale.setScalar(0.05 * Math.sin(run * Math.PI));
        dummy.updateMatrix();
        meshes.pulses.setMatrixAt(p, dummy.matrix);
        p++;
      }
    }
    meshes.edges.count = m;
    meshes.edges.instanceMatrix.needsUpdate = true;
    if (meshes.edges.instanceColor) meshes.edges.instanceColor.needsUpdate = true;
    meshes.pulses.count = p;
    meshes.pulses.instanceMatrix.needsUpdate = true;
  };

  return {
    write(clock: number, palette: Palette) {
      for (const [id, v] of model.nodes)
        if (v.deadAt !== null && clock - v.deadAt > FADE_OUT) model.nodes.delete(id);
      for (const [id, v] of model.edges)
        if (v.deadAt !== null && clock - v.deadAt > FADE_OUT) model.edges.delete(id);
      (meshes.pulses.material as MeshBasicMaterial).color.copy(palette.accent);
      writeNodes(clock, palette);
      writeEdges(clock, palette);
    },
  };
}
