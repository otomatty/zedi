import { describe, expect, it, vi } from "vitest";
import { watchSessionEnded } from "./watchSessionEnded";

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

  it.each([1000, 1006, 4403])("ignores a close with code %i", (code) => {
    const provider = fakeProvider();
    const onEnded = vi.fn();
    watchSessionEnded(provider, onEnded);
    provider.close(code);
    expect(onEnded).not.toHaveBeenCalled();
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
