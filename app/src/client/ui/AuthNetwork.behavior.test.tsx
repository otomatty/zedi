// @vitest-environment happy-dom
import { flushSync, render, useState } from "hono/jsx/dom";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  nextScene: vi.fn(),
  createScene: vi.fn(),
  createPainter: vi.fn(),
  paint: vi.fn(),
  step: vi.fn(),
}));

vi.mock("../lib/authScene/scenes", () => ({
  createScene: mocks.createScene,
  nextScene: mocks.nextScene,
}));
vi.mock("../lib/authScene/painter", () => ({
  createPainter: mocks.createPainter,
  paint: mocks.paint,
  step: mocks.step,
}));

import { AuthNetwork } from "./AuthNetwork";

const IDS = ["sunrise", "tree", "galaxy"] as const;
let cleanup: (() => void) | undefined;

function setup({ reduced = false, width = 120, height = 80, pixelRatio = 1.5 } = {}) {
  let sceneCount = 0;
  let painterCount = 0;
  mocks.nextScene.mockImplementation(() => {
    const n = sceneCount++;
    return { id: IDS[n % 3], seed: 100 + n };
  });
  mocks.createScene.mockImplementation(() => ({ origin: { u: 0.5, v: 0.5 }, sample: vi.fn() }));
  mocks.createPainter.mockImplementation((lattice: unknown) => ({
    lattice,
    tag: painterCount++,
  }));
  mocks.step.mockImplementation((_p: unknown, time: number, dt: number, snap?: boolean) => ({
    time,
    dt,
    snap,
  }));

  const reducedTarget = Object.assign(new EventTarget(), { matches: reduced });
  const themeTarget = Object.assign(new EventTarget(), { matches: false });
  const queries: string[] = [];
  const resolutionTargets: { query: string; target: EventTarget }[] = [];
  vi.spyOn(window, "matchMedia").mockImplementation((query) => {
    queries.push(query);
    if (query === "(prefers-reduced-motion: reduce)")
      return reducedTarget as unknown as MediaQueryList;
    if (query === "(prefers-color-scheme: dark)") return themeTarget as unknown as MediaQueryList;
    const target = Object.assign(new EventTarget(), { matches: false });
    if (query.startsWith("(resolution:")) resolutionTargets.push({ query, target });
    return target as unknown as MediaQueryList;
  });
  const removeTheme = vi.spyOn(themeTarget, "removeEventListener");
  const removeMotion = vi.spyOn(reducedTarget, "removeEventListener");

  let vars: Record<string, string> = {
    "--paper": "  #paper  ",
    "--ink": " #ink",
    "--accent": "#accent ",
    "--missing-line": "\t#link\n",
    "--rule-strong": " #dot ",
  };
  const style = vi.spyOn(window, "getComputedStyle").mockImplementation(
    () =>
      ({
        getPropertyValue: (name: string) => vars[name] ?? "",
      }) as unknown as CSSStyleDeclaration,
  );
  vi.stubGlobal("devicePixelRatio", pixelRatio);

  const pending = new Map<number, FrameRequestCallback>();
  let id = 0;
  const request = vi.fn((callback: FrameRequestCallback) => {
    pending.set(++id, callback);
    return id;
  });
  const cancel = vi.fn((handle: number) => pending.delete(handle));
  vi.stubGlobal("requestAnimationFrame", request);
  vi.stubGlobal("cancelAnimationFrame", cancel);

  let resizeCallback: ResizeObserverCallback;
  const observe = vi.fn();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe = observe;
      disconnect = vi.fn();
      constructor(callback: ResizeObserverCallback) {
        resizeCallback = callback;
      }
    },
  );
  let w = width;
  let h = height;
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    () => new DOMRect(0, 0, w, h),
  );
  const ctx = { tag: "ctx" } as unknown as CanvasRenderingContext2D;
  const getContext = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx);

  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const container = document.createElement("div");
  document.body.append(container);
  let unmount: (() => void) | undefined;
  function Host() {
    const [visible, setVisible] = useState(true);
    unmount = () => flushSync(() => setVisible(false));
    return visible ? <AuthNetwork random={() => 0.5} /> : null;
  }
  render(<Host />, container);
  cleanup = () => {
    unmount?.();
    container.remove();
  };

  let now = 1000;
  return {
    container,
    ctx,
    queries,
    /** Fire a screen-density change on every live `(resolution: …)` query. */
    changePixelRatio(next: number) {
      vi.stubGlobal("devicePixelRatio", next);
      for (const { target } of [...resolutionTargets]) target.dispatchEvent(new Event("change"));
    },
    removeTheme,
    removeMotion,
    reducedTarget,
    themeTarget,
    style,
    observe,
    request,
    cancel,
    pending,
    getContext,
    setVars(next: Record<string, string>) {
      vars = next;
    },
    unmount: () => unmount?.(),
    /** Run the queued frame `delta` ms after the previous one. */
    frame(delta: number) {
      now += delta;
      const [entry] = pending;
      if (!entry) throw new Error("no animation frame queued");
      pending.delete(entry[0]);
      entry[1](now);
    },
    resize(nextWidth: number, nextHeight: number) {
      w = nextWidth;
      h = nextHeight;
      resizeCallback([], {} as ResizeObserver);
    },
  };
}

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  for (const fn of Object.values(mocks)) fn.mockReset();
});

describe("AuthNetwork colors, theme and timing", () => {
  it("watches the panel and asks for the reduced-motion and dark-theme preferences", () => {
    const { queries, observe, container } = setup();
    expect(queries).toContain("(prefers-reduced-motion: reduce)");
    expect(queries).toContain("(prefers-color-scheme: dark)");
    expect(observe).toHaveBeenCalledExactlyOnceWith(
      container.querySelector("canvas")?.parentElement,
    );
  });

  it("paints with the trimmed values of the five CSS variables", () => {
    const { frame } = setup();
    expect(mocks.paint).not.toHaveBeenCalled();
    frame(0);
    expect(mocks.paint).toHaveBeenCalledTimes(1);
    const [, , , colors, dpr] = mocks.paint.mock.calls[0] ?? [];
    expect(colors).toEqual({
      paper: "#paper",
      ink: "#ink",
      accent: "#accent",
      link: "#link",
      dot: "#dot",
    });
    expect(dpr).toBe(1.5);
  });

  it("re-reads colors on a theme change: from the next frame while playing, at once when still", () => {
    const playing = setup();
    playing.frame(0);
    playing.setVars({
      "--paper": " #p2 ",
      "--ink": "#i2",
      "--accent": "#a2",
      "--missing-line": "#l2",
      "--rule-strong": "#d2",
    });
    playing.themeTarget.dispatchEvent(new Event("change"));
    expect(mocks.paint).toHaveBeenCalledTimes(1);
    playing.frame(16);
    expect(mocks.paint.mock.calls[1]?.[3]).toEqual({
      paper: "#p2",
      ink: "#i2",
      accent: "#a2",
      link: "#l2",
      dot: "#d2",
    });
  });

  it("repaints a still frame at 9.5 seconds immediately on a theme change", () => {
    const still = setup({ reduced: true });
    expect(mocks.step).toHaveBeenCalledExactlyOnceWith(expect.anything(), 9.5, 0, true);
    expect(mocks.paint).toHaveBeenCalledTimes(1);
    still.setVars({ "--paper": "#new" });
    still.themeTarget.dispatchEvent(new Event("change"));
    expect(mocks.paint).toHaveBeenCalledTimes(2);
    expect(mocks.paint.mock.calls[1]?.[3]).toMatchObject({ paper: "#new" });
    expect(still.request).not.toHaveBeenCalled();
  });

  it("removes its change listeners on unmount", () => {
    const { removeTheme, removeMotion, themeTarget, style, unmount } = setup();
    unmount();
    expect(removeTheme).toHaveBeenCalledExactlyOnceWith("change", expect.any(Function));
    expect(removeMotion).toHaveBeenCalledExactlyOnceWith("change", expect.any(Function));
    const reads = style.mock.calls.length;
    themeTarget.dispatchEvent(new Event("change"));
    expect(style.mock.calls.length).toBe(reads);
  });

  it("accumulates frame deltas (zero on the first frame, capped at 100 ms) into the scene time", () => {
    const { frame } = setup();
    frame(0);
    expect(mocks.step.mock.calls.at(-1)).toEqual([expect.anything(), 0, 0]);
    frame(50);
    expect(mocks.step.mock.calls.at(-1)?.slice(1)).toEqual([0.05, 0.05]);
    frame(5000);
    const [, time, dt] = mocks.step.mock.calls.at(-1) ?? [];
    expect(time).toBeCloseTo(0.15, 10);
    expect(dt).toBeCloseTo(0.1, 10);
  });

  it("switches scenes at exactly 12,000 ms with the panel's aspect ratio, and not at 11,999 ms", () => {
    const { frame } = setup({ width: 120, height: 80 });
    frame(0);
    for (let i = 0; i < 119; i++) frame(100);
    expect(mocks.nextScene).toHaveBeenCalledTimes(1);
    frame(99);
    expect(mocks.nextScene).toHaveBeenCalledTimes(1);
    expect(mocks.step.mock.calls.at(-1)?.[1]).toBeCloseTo(11.999, 6);
    frame(1);
    expect(mocks.nextScene).toHaveBeenCalledTimes(2);
    expect(mocks.nextScene.mock.calls[1]?.[0]).toEqual({ id: "sunrise", seed: 100 });
    expect(mocks.createScene).toHaveBeenLastCalledWith("tree", 101, 1.5);
    const [, time, dt] = mocks.step.mock.calls.at(-1) ?? [];
    expect(time).toBe(0);
    expect(dt).toBeCloseTo(0.001, 6);
  });

  it("builds the first scene for the panel's aspect ratio and does not paint before the first frame", () => {
    setup({ width: 120, height: 80 });
    expect(mocks.createScene).toHaveBeenCalledExactlyOnceWith("sunrise", 100, 1.5);
    expect(mocks.paint).not.toHaveBeenCalled();
  });
});

describe("AuthNetwork resizing, stopping and cleanup", () => {
  it("shows the carried-over time right after a rebuild", async () => {
    const { frame, resize } = setup();
    frame(0);
    for (let i = 0; i < 10; i++) frame(100);
    resize(150, 90);
    await vi.advanceTimersByTimeAsync(150);
    expect(mocks.createPainter).toHaveBeenCalledTimes(2);
    expect(mocks.step).toHaveBeenLastCalledWith(expect.anything(), 1, 0, true);
    expect(mocks.createScene).toHaveBeenLastCalledWith("sunrise", 100, 150 / 90);
  });

  it("does not rebuild for an unchanged size and cancels a waiting rebuild", async () => {
    const { resize } = setup();
    resize(120, 80);
    expect(mocks.createPainter).toHaveBeenCalledTimes(1);
    resize(150, 90);
    expect(vi.getTimerCount()).toBe(1);
    resize(120, 80);
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(500);
    expect(mocks.createPainter).toHaveBeenCalledTimes(1);
  });

  it("rebuilds when only the height or only the pixel ratio changes", async () => {
    const { resize } = setup();
    resize(120, 90);
    await vi.advanceTimersByTimeAsync(150);
    expect(mocks.createPainter).toHaveBeenCalledTimes(2);
    vi.stubGlobal("devicePixelRatio", 1);
    resize(120, 90);
    await vi.advanceTimersByTimeAsync(150);
    expect(mocks.createPainter).toHaveBeenCalledTimes(3);
    expect(mocks.createScene).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.anything(),
      120 / 90,
    );
  });

  it("recreates the canvas when only the screen density changes, every time, until unmount", async () => {
    const { container, changePixelRatio, unmount } = setup({ width: 120, height: 80 });
    const canvas = container.querySelector("canvas") as HTMLCanvasElement;
    expect(canvas.width).toBe(180);
    changePixelRatio(2);
    expect(canvas.width).toBe(180);
    await vi.advanceTimersByTimeAsync(150);
    expect(canvas.width).toBe(240);
    expect(canvas.height).toBe(160);
    changePixelRatio(1);
    await vi.advanceTimersByTimeAsync(150);
    expect(canvas.width).toBe(120);
    expect(canvas.height).toBe(80);
    unmount();
    changePixelRatio(2);
    await vi.advanceTimersByTimeAsync(300);
    expect(canvas.width).toBe(120);
  });

  it("stops playback when either dimension is zero and cancels a waiting rebuild on unmount", async () => {
    const { resize, cancel, pending, unmount } = setup();
    resize(120, 0);
    expect(pending.size).toBe(0);
    expect(cancel).toHaveBeenCalledTimes(1);
    resize(120, 0);
    expect(cancel).toHaveBeenCalledTimes(1);
    resize(120, 80);
    resize(130, 80);
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(300);
    expect(mocks.createPainter).toHaveBeenCalledTimes(2);
  });

  it("does nothing on a frame that fires after reduced motion was requested", () => {
    const { frame, reducedTarget, request } = setup();
    reducedTarget.matches = true;
    const frames = request.mock.calls.length;
    frame(16);
    expect(mocks.step).not.toHaveBeenCalled();
    expect(mocks.paint).not.toHaveBeenCalled();
    expect(request.mock.calls.length).toBe(frames);
  });

  it("restarts the same scene from time zero for the current aspect when motion is allowed again", () => {
    const { frame, reducedTarget } = setup({ width: 120, height: 80 });
    frame(0);
    frame(100);
    reducedTarget.matches = true;
    reducedTarget.dispatchEvent(new Event("change"));
    expect(mocks.step).toHaveBeenLastCalledWith(expect.anything(), 9.5, 0, true);
    const painters = mocks.createPainter.mock.calls.length;
    reducedTarget.matches = false;
    reducedTarget.dispatchEvent(new Event("change"));
    expect(mocks.createPainter.mock.calls.length).toBe(painters + 1);
    expect(mocks.createScene).toHaveBeenLastCalledWith("sunrise", 100, 1.5);
    frame(16);
    expect(mocks.step.mock.calls.at(-1)?.[1]).toBe(0);
  });

  it("draws a still frame immediately if motion is reduced right after a rebuild", async () => {
    const { resize, reducedTarget } = setup({ reduced: true });
    const paints = mocks.paint.mock.calls.length;
    reducedTarget.matches = true;
    resize(150, 90);
    await vi.advanceTimersByTimeAsync(150);
    expect(mocks.paint.mock.calls.length).toBe(paints + 1);
    expect(mocks.step).toHaveBeenLastCalledWith(expect.anything(), 9.5, 0, true);
  });
});
