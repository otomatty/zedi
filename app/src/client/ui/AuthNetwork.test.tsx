// @vitest-environment happy-dom
import { waitFor } from "@testing-library/dom";
import { render, useState } from "hono/jsx/dom";
import { flushSync } from "hono/jsx/dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthNetwork, type NetworkSceneModule } from "./AuthNetwork";

/** A controllable `matchMedia`: each query can be switched and its listeners are notified. */
function stubMedia(initial: Record<string, boolean>) {
  const state = { ...initial };
  const listeners = new Map<string, Set<() => void>>();
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() {
      return state[query] ?? false;
    },
    media: query,
    addEventListener: (_: string, fn: () => void) => {
      if (!listeners.has(query)) listeners.set(query, new Set());
      listeners.get(query)?.add(fn);
    },
    removeEventListener: (_: string, fn: () => void) => listeners.get(query)?.delete(fn),
  }));
  return {
    set(query: string, value: boolean) {
      state[query] = value;
      for (const fn of listeners.get(query) ?? []) fn();
    },
    listenerCount: (query: string) => listeners.get(query)?.size ?? 0,
  };
}

const WIDE = "(width >= 900px)";
const REDUCED = "(prefers-reduced-motion: reduce)";

/** Lets hono run its effects. / hono の effect が走るのを待つ。 */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

let unmount: (() => void) | undefined;

function mount(loadScene: () => Promise<NetworkSceneModule>) {
  const container = document.createElement("div");
  document.body.append(container);
  function Fixture() {
    const [mounted, setMounted] = useState(true);
    unmount = () => flushSync(() => setMounted(false));
    return mounted ? <AuthNetwork loadScene={loadScene} /> : null;
  }
  render(<Fixture />, container);
  const root = () => container.querySelector<HTMLElement>(".auth-network");
  return { container, root };
}

afterEach(() => {
  unmount?.();
  unmount = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

/** Decorative three.js network, loaded only where it is shown. / 幅があるときだけ読み込む装飾。 */
describe("AuthNetwork", () => {
  it("is hidden from assistive technology and holds a canvas", async () => {
    stubMedia({ [WIDE]: false });
    const { root } = mount(vi.fn());
    await settle();
    expect(root()?.getAttribute("aria-hidden")).toBe("true");
    expect(root()?.querySelector("canvas")).not.toBeNull();
  });

  it("does not load the scene when the width is too small", async () => {
    stubMedia({ [WIDE]: false });
    const loadScene = vi.fn();
    const { root } = mount(loadScene);
    await settle();
    expect(loadScene).not.toHaveBeenCalled();
    expect(root()?.getAttribute("data-state")).toBe("idle");
  });

  it("loads and mounts the scene on the canvas when the width is enough", async () => {
    stubMedia({ [WIDE]: true });
    const dispose = vi.fn();
    const mountNetworkScene = vi.fn(() => dispose);
    const loadScene = vi.fn(async () => ({ mountNetworkScene }));
    const { root } = mount(loadScene);

    await waitFor(() => expect(root()?.getAttribute("data-state")).toBe("running"));
    expect(loadScene).toHaveBeenCalledTimes(1);
    expect(mountNetworkScene).toHaveBeenCalledTimes(1);
    expect(mountNetworkScene).toHaveBeenCalledWith(root()?.querySelector("canvas"), {
      reducedMotion: false,
    });
    expect(dispose).not.toHaveBeenCalled();
  });

  it("asks for a still picture when the user prefers reduced motion", async () => {
    stubMedia({ [WIDE]: true, [REDUCED]: true });
    const mountNetworkScene = vi.fn(() => () => {});
    const { root } = mount(async () => ({ mountNetworkScene }));
    await waitFor(() => expect(root()?.getAttribute("data-state")).toBe("running"));
    expect(mountNetworkScene).toHaveBeenCalledWith(expect.anything(), { reducedMotion: true });
  });

  it("falls back to the illustration when the scene fails to load", async () => {
    stubMedia({ [WIDE]: true });
    const { root } = mount(async () => {
      throw new Error("chunk failed");
    });
    await waitFor(() => expect(root()?.getAttribute("data-state")).toBe("fallback"));
    const art = root()?.querySelector(".auth-illustration");
    expect(art?.getAttribute("aria-hidden")).toBe("true");
  });

  it("falls back when mounting throws (no WebGL)", async () => {
    stubMedia({ [WIDE]: true });
    const { root } = mount(async () => ({
      mountNetworkScene: () => {
        throw new Error("no webgl");
      },
    }));
    await waitFor(() => expect(root()?.getAttribute("data-state")).toBe("fallback"));
    expect(root()?.querySelector(".auth-illustration")).not.toBeNull();
  });

  it("shows no illustration while running", async () => {
    stubMedia({ [WIDE]: true });
    const { root } = mount(async () => ({ mountNetworkScene: () => () => {} }));
    await waitFor(() => expect(root()?.getAttribute("data-state")).toBe("running"));
    expect(root()?.querySelector(".auth-illustration")).toBeNull();
  });

  it("cleans up exactly once on unmount", async () => {
    const media = stubMedia({ [WIDE]: true });
    const dispose = vi.fn();
    const { root } = mount(async () => ({ mountNetworkScene: () => dispose }));
    await waitFor(() => expect(root()?.getAttribute("data-state")).toBe("running"));
    unmount?.();
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(media.listenerCount(WIDE)).toBe(0);
  });

  it("does not mount a scene that finishes loading after unmount", async () => {
    stubMedia({ [WIDE]: true });
    let finish!: (m: NetworkSceneModule) => void;
    const pending = new Promise<NetworkSceneModule>((resolve) => (finish = resolve));
    const mountNetworkScene = vi.fn(() => () => {});
    mount(() => pending);
    await settle();
    unmount?.();
    finish({ mountNetworkScene });
    await pending;
    await Promise.resolve();
    expect(mountNetworkScene).not.toHaveBeenCalled();
  });

  it("loads once the width grows to the threshold and cleans up when it shrinks", async () => {
    const media = stubMedia({ [WIDE]: false });
    const dispose = vi.fn();
    const mountNetworkScene = vi.fn(() => dispose);
    const loadScene = vi.fn(async () => ({ mountNetworkScene }));
    const { root } = mount(loadScene);
    await settle();
    expect(loadScene).not.toHaveBeenCalled();

    media.set(WIDE, true);
    await waitFor(() => expect(root()?.getAttribute("data-state")).toBe("running"));
    expect(mountNetworkScene).toHaveBeenCalledTimes(1);

    media.set(WIDE, false);
    expect(dispose).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(root()?.getAttribute("data-state")).toBe("idle"));
  });
});
