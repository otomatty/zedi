import { describe, expect, it, vi } from "vitest";
import { createSpacedRunner, watchSessionEnded } from "./watchSessionEnded";

type Close = (event: { code: number }) => void;

function fakeProvider() {
  const handlers = new Set<Close>();
  return {
    on: (_name: "connection-close", handler: Close) => void handlers.add(handler),
    off: (_name: "connection-close", handler: Close) => void handlers.delete(handler),
    close: (code: number) => handlers.forEach((handler) => handler({ code })),
    handlers,
  };
}

describe("watchSessionEnded", () => {
  it("reports a close with the session-ended code", () => {
    const provider = fakeProvider();
    const onEnded = vi.fn();
    watchSessionEnded(provider, onEnded);
    provider.close(4401);
    expect(onEnded).toHaveBeenCalledTimes(1);
  });

  it.each([1000, 1006, 4403])("ignores a close with code %i for onEnded", (code) => {
    const provider = fakeProvider();
    const onEnded = vi.fn();
    watchSessionEnded(provider, onEnded);
    provider.close(code);
    expect(onEnded).not.toHaveBeenCalled();
  });

  it.each([1000, 1006, 4403])("asks to confirm on a close with code %i", (code) => {
    const provider = fakeProvider();
    const onEnded = vi.fn();
    const onOtherClose = vi.fn();
    watchSessionEnded(provider, onEnded, onOtherClose);
    provider.close(code);
    expect(onOtherClose).toHaveBeenCalledTimes(1);
  });

  it("does not ask to confirm on the session-ended code", () => {
    const provider = fakeProvider();
    const onOtherClose = vi.fn();
    watchSessionEnded(provider, vi.fn(), onOtherClose);
    provider.close(4401);
    expect(onOtherClose).not.toHaveBeenCalled();
  });

  it("stops reporting once stopped", () => {
    const provider = fakeProvider();
    const onEnded = vi.fn();
    const stop = watchSessionEnded(provider, onEnded);
    stop();
    provider.close(4401);
    expect(onEnded).not.toHaveBeenCalled();
    expect(provider.handlers.size).toBe(0);
  });
});

describe("createSpacedRunner", () => {
  it("runs the first call and drops calls inside the interval", () => {
    let now = 1000;
    const run = vi.fn();
    const spaced = createSpacedRunner(run, 30_000, () => now);
    spaced();
    now += 29_999;
    spaced();
    expect(run).toHaveBeenCalledTimes(1);
    now += 1;
    spaced();
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("does not run when the gate says offline, and does not use up the interval", () => {
    let now = 0;
    let online = false;
    const run = vi.fn();
    const spaced = createSpacedRunner(
      run,
      30_000,
      () => now,
      () => online,
    );
    spaced();
    expect(run).not.toHaveBeenCalled();
    online = true;
    now += 1;
    spaced();
    expect(run).toHaveBeenCalledTimes(1);
  });
});
