// @vitest-environment happy-dom
import { focusManager, QueryClient } from "@tanstack/query-core";
import { findByText, waitFor } from "@testing-library/dom";
import { flushSync, render, useLayoutEffect, useState } from "hono/jsx/dom";
import { afterEach, expect, it, vi } from "vitest";
import { QueryClientContext } from "./query";
import { useLowRecoveryCodes } from "./useLowRecoveryCodes";

const root = document.createElement("div");
const client = new QueryClient({ defaultOptions: { queries: { retry: 1, retryDelay: 0 } } });
type Mode = "enabled" | "disabled" | "unmounted";
let changeMode: (mode: Mode) => void;

function Probe({ enabled }: { enabled: boolean }) {
  return <output>{useLowRecoveryCodes("user", enabled) ?? "hidden"}</output>;
}

function mountProbe() {
  function Harness() {
    const [mode, setMode] = useState<Mode>("enabled");
    useLayoutEffect(() => {
      changeMode = (next) => flushSync(() => setMode(next));
    }, []);
    return mode === "unmounted" ? null : <Probe enabled={mode === "enabled"} />;
  }
  document.body.append(root);
  render(
    <QueryClientContext.Provider value={client}>
      <Harness />
    </QueryClientContext.Provider>,
    root,
  );
}

function status(remaining: number) {
  return Response.json({ recoveryCodesRemaining: remaining });
}

afterEach(() => {
  changeMode("unmounted");
  root.remove();
  client.clear();
  vi.unstubAllGlobals();
});

it("does not retry a failed request when focus returns", async () => {
  const fetch = vi.fn(async () => new Response(null, { status: 503 }));
  vi.stubGlobal("fetch", fetch);
  client.mount();
  try {
    mountProbe();
    await waitFor(() =>
      expect(client.getQueryState(["second-factor-status", "user"])?.status).toBe("error"),
    );
    focusManager.setFocused(false);
    focusManager.setFocused(true);
    await client.resumePausedMutations();

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(root.textContent).toBe("hidden");
  } finally {
    client.unmount();
    focusManager.setFocused(undefined);
  }
});

it("fetches on re-enable, hiding the previous count until the new result arrives", async () => {
  let finish: (response: Response) => void = () => {};
  const pending = new Promise<Response>((resolve) => {
    finish = resolve;
  });
  const fetch = vi.fn().mockResolvedValueOnce(status(3)).mockReturnValueOnce(pending);
  vi.stubGlobal("fetch", fetch);

  mountProbe();
  await findByText(root, "3");
  changeMode("disabled");
  await findByText(root, "hidden");
  await waitFor(() => expect(client.getQueryCache().findAll({ type: "active" })).toHaveLength(0));
  expect(fetch).toHaveBeenCalledTimes(1);

  changeMode("enabled");
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  expect(root.textContent).toBe("hidden");
  finish(status(0));
  await findByText(root, "0");
});

it("fetches a fresh count when mounted again with a cached result", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(status(2)).mockResolvedValueOnce(status(1));
  vi.stubGlobal("fetch", fetch);

  mountProbe();
  await findByText(root, "2");
  changeMode("unmounted");
  changeMode("enabled");
  expect(root.textContent).toBe("hidden");
  await findByText(root, "1");
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("hides the count when the API fails on re-enable", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(status(2))
    .mockResolvedValueOnce(new Response(null, { status: 503 }));
  vi.stubGlobal("fetch", fetch);

  mountProbe();
  await findByText(root, "2");
  changeMode("disabled");
  await findByText(root, "hidden");
  await waitFor(() => expect(client.getQueryCache().findAll({ type: "active" })).toHaveLength(0));
  changeMode("enabled");
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(client.isFetching()).toBe(0));
  expect(root.textContent).toBe("hidden");
});
