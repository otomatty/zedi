// @vitest-environment happy-dom
import { findByRole, fireEvent, getByRole, queryByTestId, waitFor } from "@testing-library/dom";
import { render } from "hono/jsx/dom";
import { afterEach, expect, it, vi } from "vitest";
import { App } from "./App";
import { pageOutbox } from "./offline";
import { router } from "./routing";

vi.mock("./pages/EditorPage", () => ({ default: () => <p>エディタ</p> }));

afterEach(() => {
  document.body.replaceChildren();
  pageOutbox.clear();
  vi.unstubAllGlobals();
});

it("switches readable notes, hides viewer creation, and replaces the titled creation route", async () => {
  const mine = {
    id: "n1",
    title: "日記",
    role: "owner",
    visibility: "private",
    ownerName: "葵",
  };
  const shared = {
    id: "n2",
    title: "旅行",
    role: "viewer",
    visibility: "unlisted",
    ownerName: "蓮",
  };
  const payloads: Record<string, unknown> = {
    "/api/me": { user: { id: "u1", name: "葵", email: "a@example.test" }, defaultNoteId: "n1" },
    "/api/notes": { items: [mine, shared] },
    "/api/notes/n1": mine,
    "/api/notes/n2": shared,
  };
  const requests = vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "POST") return new Response(null, { status: 503 });
    if (url.includes("/pages?")) {
      return Response.json({
        items: [],
        total: 0,
        nextCursor: null,
        role: url.includes("/n2/") ? "viewer" : "owner",
      });
    }
    return Response.json(payloads[url] ?? { items: [] });
  });
  vi.stubGlobal("fetch", requests);
  router.navigate("/notes");
  const root = document.createElement("div");
  document.body.append(root);
  render(<App />, root);

  await findByRole(root, "heading", { name: "日記" });
  fireEvent.click(getByRole(root, "button", { name: "移動先のメニュー" }));
  fireEvent.click(await findByRole(root, "link", { name: /旅行/ }));
  await findByRole(root, "heading", { name: "旅行" });
  expect(queryByTestId(root, "new-page")).toBeNull();
  expect(getByRole(root, "link", { name: "Zedi" }).getAttribute("href")).toBe("/n/n2");

  router.navigate("/new?title=viewer");
  await findByRole(root, "alert", { name: "" });
  expect(root.textContent).toContain("このノートにページを作成できません。");
  expect(pageOutbox.all()).toHaveLength(0);

  const previousLength = history.length;
  router.navigate("/new?title=%E4%BA%88%E5%AE%9A&note=n1");
  await waitFor(() => expect(location.pathname).toMatch(/^\/notes\/[0-9a-f-]{36}$/));
  expect(history.length).toBe(previousLength + 1);
  const id = location.pathname.split("/").at(-1);
  if (!id) throw new Error("Expected the editor URL to contain a page ID");
  expect(pageOutbox.all()).toMatchObject([{ id, noteId: "n1", title: "予定" }]);
  await waitFor(() =>
    expect(getByRole(root, "navigation", { name: "現在地" }).textContent).toBe("日記 / 予定"),
  );
});
