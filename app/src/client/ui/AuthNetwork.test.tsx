// @vitest-environment happy-dom
import { flushSync, render, useState } from "hono/jsx/dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthNetwork } from "./AuthNetwork";

let cleanup: (() => void) | undefined;

function setup(reducedMotion = false, hasContext = true) {
  const reduced = new EventTarget();
  const theme = new EventTarget();
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query) =>
      Object.assign(query.includes("reduced-motion") ? reduced : theme, {
        matches: query.includes("reduced-motion") && reducedMotion,
      }) as MediaQueryList,
  );
  const style = vi.spyOn(window, "getComputedStyle");
  vi.stubGlobal("devicePixelRatio", 3);
  const pending = new Map<number, FrameRequestCallback>();
  let id = 0;
  const request = vi.fn((callback: FrameRequestCallback) => {
    pending.set(++id, callback);
    return id;
  });
  const cancel = vi.fn((handle: number) => pending.delete(handle));
  vi.stubGlobal("requestAnimationFrame", request);
  vi.stubGlobal("cancelAnimationFrame", cancel);

  let resize: ResizeObserverCallback;
  const observe = vi.fn();
  const disconnect = vi.fn();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe = observe;
      disconnect = disconnect;
      constructor(callback: ResizeObserverCallback) {
        resize = callback;
      }
    },
  );
  let width = 100;
  let height = 80;
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    () => new DOMRect(0, 0, width, height),
  );
  const ctx = {
    setTransform: vi.fn(),
    fillRect: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
  };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
    hasContext ? (ctx as unknown as CanvasRenderingContext2D) : null,
  );
  const random = vi
    .fn()
    .mockReturnValueOnce(0)
    .mockReturnValueOnce(0.1)
    .mockReturnValueOnce(0)
    .mockReturnValue(0.7);
  const container = document.createElement("div");
  document.body.append(container);
  let unmount: (() => void) | undefined;
  function Host() {
    const [visible, setVisible] = useState(true);
    unmount = () => flushSync(() => setVisible(false));
    return visible ? <AuthNetwork random={random} /> : null;
  }
  render(<Host />, container);
  cleanup = () => {
    unmount?.();
    container.remove();
  };
  return {
    container,
    request,
    random,
    pending,
    cancel,
    ctx,
    style,
    theme,
    motion: reduced as MediaQueryList,
    observe,
    disconnect,
    unmount,
    tick(now: number) {
      const [entry] = pending;
      if (!entry) throw new Error("no animation frame queued");
      pending.delete(entry[0]);
      entry[1](now);
    },
    resize(w: number, h: number) {
      width = w;
      height = h;
      resize([], {} as ResizeObserver);
    },
  };
}

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("AuthNetwork", () => {
  it("renders one decorative canvas and safely skips playback without a 2D context", async () => {
    const { container, request, observe } = setup(false, false);
    const root = container.querySelector(".auth-network");
    expect(root?.getAttribute("aria-hidden")).toBe("true");
    expect(root?.querySelectorAll("canvas")).toHaveLength(1);
    expect(root?.querySelectorAll("svg")).toHaveLength(0);
    expect(root?.textContent).toBe("");
    await vi.waitFor(() =>
      expect(HTMLCanvasElement.prototype.getContext).toHaveBeenCalledWith("2d"),
    );
    expect(request).not.toHaveBeenCalled();
    expect(observe).not.toHaveBeenCalled();
  });

  it("paints once at full view in reduced motion, and redraws when dimensions or theme change", async () => {
    const { container, ctx, request, resize, theme } = setup(true);
    await vi.waitFor(() => expect(ctx.fillRect).toHaveBeenCalledOnce());
    const canvas = container.querySelector("canvas");
    expect([canvas?.width, canvas?.height]).toEqual([200, 160]);
    expect(ctx.setTransform).toHaveBeenCalledWith(2, 0, 0, 2, 0, 0);
    expect(ctx.arc.mock.calls.length).toBeGreaterThan(100);
    expect(request).not.toHaveBeenCalled();
    resize(100, 80);
    resize(100.4, 80.4);
    expect([canvas?.width, canvas?.height]).toEqual([200, 160]);
    expect(ctx.fillRect).toHaveBeenCalledOnce();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    resize(125, 90);
    expect([canvas?.width, canvas?.height]).toEqual([200, 160]);
    expect(ctx.fillRect).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(150);
    expect([canvas?.width, canvas?.height]).toEqual([250, 180]);
    expect(ctx.fillRect).toHaveBeenLastCalledWith(0, 0, 125, 90);
    theme.dispatchEvent(new Event("change"));
    expect(ctx.fillRect).toHaveBeenCalledTimes(3);
    expect(request).not.toHaveBeenCalled();
  });

  it("rebuilds once after resizes settle and paints before the next frame", async () => {
    const { container, ctx, request, resize } = setup();
    await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
    const canvas = container.querySelector("canvas");
    expect([canvas?.width, canvas?.height]).toEqual([200, 160]);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const paints = ctx.fillRect.mock.calls.length;
    resize(110, 80);
    resize(120, 90);
    resize(130, 100);
    expect([canvas?.width, canvas?.height]).toEqual([200, 160]);
    await vi.advanceTimersByTimeAsync(149);
    expect([canvas?.width, canvas?.height]).toEqual([200, 160]);
    await vi.advanceTimersByTimeAsync(1);
    expect([canvas?.width, canvas?.height]).toEqual([260, 200]);
    expect(ctx.fillRect.mock.calls.length).toBe(paints + 1);
    expect(request).toHaveBeenCalledOnce();
  });

  it("stops when the width collapses and resumes drawing when the size returns", async () => {
    const { container, request, pending, cancel, resize, ctx } = setup();
    await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
    const canvas = container.querySelector("canvas");
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    resize(130, 90);
    const [handle] = pending.keys();
    resize(0, 80);
    expect(cancel).toHaveBeenCalledExactlyOnceWith(handle);
    expect(pending.size).toBe(0);
    await vi.advanceTimersByTimeAsync(150);
    expect([canvas?.width, canvas?.height]).toEqual([200, 160]);
    const paints = ctx.fillRect.mock.calls.length;
    const frames = request.mock.calls.length;
    resize(100, 80);
    expect(ctx.fillRect.mock.calls.length).toBe(paints + 1);
    expect(request.mock.calls.length).toBe(frames + 1);
    expect(pending.size).toBe(1);
  });

  it("draws one still frame when motion is reduced and resumes playback when it is restored", async () => {
    const { request, pending, cancel, ctx, motion } = setup();
    await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
    const paints = ctx.fillRect.mock.calls.length;
    (motion as { matches: boolean }).matches = true;
    motion.dispatchEvent(new Event("change"));
    expect(cancel).toHaveBeenCalledOnce();
    expect(pending.size).toBe(0);
    expect(ctx.fillRect.mock.calls.length).toBe(paints + 1);
    const frames = request.mock.calls.length;
    (motion as { matches: boolean }).matches = false;
    motion.dispatchEvent(new Event("change"));
    expect(request.mock.calls.length).toBe(frames + 1);
    expect(pending.size).toBe(1);
  });

  it("ignores resize, theme, motion, and a pending rebuild after unmount", async () => {
    const { unmount, resize, theme, motion, ctx, request } = setup();
    await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    resize(140, 90);
    resize(150, 100);
    resize(160, 110);
    const paints = ctx.fillRect.mock.calls.length;
    const frames = request.mock.calls.length;
    unmount?.();
    resize(180, 120);
    theme.dispatchEvent(new Event("change"));
    (motion as { matches: boolean }).matches = true;
    motion.dispatchEvent(new Event("change"));
    await vi.advanceTimersByTimeAsync(150);
    expect(ctx.fillRect.mock.calls.length).toBe(paints);
    expect(request.mock.calls.length).toBe(frames);
  });

  it("caps time after a pause, switches scenes after a cycle and cancels playback on unmount", async () => {
    const { unmount, ctx, request, tick, pending, cancel, disconnect, style, random } = setup();
    await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
    tick(0);
    tick(30_000);
    expect(random).toHaveBeenCalledTimes(2);
    const fullViewCount = () => ctx.arc.mock.calls.length;
    for (let i = 1; i <= 85; i++) {
      ctx.arc.mockClear();
      tick(30_000 + i * 100);
    }
    expect(fullViewCount()).toBeGreaterThan(100);
    expect(random).toHaveBeenCalledTimes(2);
    const reads = style.mock.calls.length;
    for (let i = 86; i <= 121; i++) {
      ctx.arc.mockClear();
      tick(30_000 + i * 100);
    }
    expect(fullViewCount()).toBeLessThan(100);
    expect(random).toHaveBeenCalledTimes(4);
    expect(style.mock.calls.length).toBe(reads + 1);
    const [handle] = pending.keys();
    unmount?.();
    expect(cancel).toHaveBeenCalledExactlyOnceWith(handle);
    expect(pending.size).toBe(0);
    expect(disconnect).toHaveBeenCalledOnce();
  });
});
