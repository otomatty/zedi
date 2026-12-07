// @vitest-environment happy-dom
import { getByRole, queryByRole } from "@testing-library/dom";
import { flushSync, render, useState } from "hono/jsx/dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Toast } from "./Toast";
import { TOAST_DURATION_MS, useToast } from "./useToast";

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe("Toast", () => {
  it("renders nothing without messages", () => {
    const root = document.createElement("div");
    render(<Toast messages={[]} />, root);
    expect(queryByRole(root, "status")).toBeNull();
  });

  it("announces every message in one status region", () => {
    const root = document.createElement("div");
    render(<Toast messages={["一つめ", "二つめ"]} />, root);
    const status = getByRole(root, "status");
    expect(status.textContent).toBe("一つめ二つめ");
    expect(status.querySelectorAll(".z-toast-line")).toHaveLength(2);
  });
});

describe("useToast", () => {
  function Harness({ onShow }: { onShow: (show: (m: string[]) => void) => void }) {
    const { messages, show } = useToast();
    onShow(show);
    return <Toast messages={messages} />;
  }

  it("hides the message after its duration and restarts the timer when shown again", () => {
    vi.useFakeTimers();
    const root = document.createElement("div");
    let show: (m: string[]) => void = () => {};
    render(<Harness onShow={(s) => (show = s)} />, root);
    flushSync(() => show(["a"]));
    expect(queryByRole(root, "status")?.textContent).toBe("a");
    vi.advanceTimersByTime(TOAST_DURATION_MS - 1);
    flushSync(() => show(["b"]));
    vi.advanceTimersByTime(TOAST_DURATION_MS - 1);
    expect(queryByRole(root, "status")?.textContent).toBe("b");
    flushSync(() => vi.advanceTimersByTime(1));
    expect(queryByRole(root, "status")).toBeNull();
  });

  it("starts with nothing to show", () => {
    const root = document.createElement("div");
    render(<Harness onShow={() => {}} />, root);
    expect(queryByRole(root, "status")).toBeNull();
  });

  it("shows the newest message for its whole duration, not what the earlier timer left", () => {
    vi.useFakeTimers();
    const root = document.createElement("div");
    let show: (m: string[]) => void = () => {};
    render(<Harness onShow={(s) => (show = s)} />, root);
    flushSync(() => show(["a"]));
    flushSync(() => vi.advanceTimersByTime(TOAST_DURATION_MS - 1));
    flushSync(() => show(["b"]));
    flushSync(() => vi.advanceTimersByTime(TOAST_DURATION_MS - 1));
    expect(queryByRole(root, "status")?.textContent).toBe("b");
  });

  it("leaves no timer behind when it goes away", async () => {
    vi.useFakeTimers();
    const root = document.createElement("div");
    document.body.append(root);
    let show: (m: string[]) => void = () => {};
    let setOpen: (open: boolean) => void = () => {};
    const Host = () => {
      const [open, set] = useState(true);
      setOpen = set;
      return open ? <Harness onShow={(s) => (show = s)} /> : <p />;
    };
    render(<Host />, root);
    await vi.advanceTimersByTimeAsync(100);
    flushSync(() => show(["a"]));
    const cleared = vi.spyOn(globalThis, "clearTimeout");
    flushSync(() => setOpen(false));
    await vi.advanceTimersByTimeAsync(100);
    expect(cleared).toHaveBeenCalledTimes(1);
    expect(cleared.mock.calls[0]?.[0]).toBeDefined();
  });
});
