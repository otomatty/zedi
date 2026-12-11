// @vitest-environment happy-dom
import {
  findByRole,
  findByTestId,
  fireEvent,
  getByRole,
  queryByRole,
  queryByTestId,
  waitFor,
} from "@testing-library/dom";
import { flushSync, render } from "hono/jsx/dom";
import { afterEach, describe, expect, it, vi } from "vitest";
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

function stubApi(notes: Record<string, unknown>[]) {
  const me = { user: { id: "u1", name: "葵", email: "a@example.test" }, defaultNoteId: "n1" };
  const requests = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === "/api/me") return Response.json(me);
    if (url === "/api/notes" && init?.method === "POST") {
      const { title, color } = JSON.parse(String(init.body));
      notes.push({
        id: "n9",
        title,
        color,
        role: "owner",
        visibility: "private",
        pageCount: 0,
        isDefault: false,
        ownerName: "葵",
      });
      return Response.json({ id: "n9" }, { status: 201 });
    }
    if (url === "/api/notes") return Response.json({ items: notes });
    if (init?.method === "DELETE") {
      notes.splice(
        notes.findIndex(({ id }) => url.endsWith(`/${id}`)),
        1,
      );
      return new Response(null, { status: 204 });
    }
    const note = notes.find(({ id }) => url === `/api/notes/${id}`);
    if (note) return Response.json(note);
    if (url.includes("/pages?")) {
      return Response.json({ items: [], total: 0, nextCursor: null, role: "owner" });
    }
    return Response.json({ items: [] });
  });
  vi.stubGlobal("fetch", requests);
  return requests;
}

const ownNote = (id: string, title: string, isDefault = false) => ({
  id,
  title,
  color: null,
  role: "owner",
  visibility: "private",
  pageCount: 0,
  isDefault,
  ownerName: "葵",
});

it("creates a note from the navigation menu and opens it", async () => {
  const requests = stubApi([ownNote("n1", "日記", true)]);
  router.navigate("/notes");
  const root = document.createElement("div");
  document.body.append(root);
  render(<App />, root);

  await findByRole(root, "heading", { name: "日記" });
  fireEvent.click(getByRole(root, "button", { name: "移動先のメニュー" }));
  fireEvent.click(await findByRole(root, "button", { name: "新しいノート" }));
  const dialog = await findByRole(document.body, "dialog", { name: "新しいノート" });
  const input = getByRole(dialog, "textbox", { name: "ノート名" }) as HTMLInputElement;
  input.value = "研究";
  flushSync(() => fireEvent.input(input));
  flushSync(() => fireEvent.click(getByRole(dialog, "radio", { name: "青" })));
  fireEvent.click(getByRole(dialog, "button", { name: "作成して開く" }));

  await waitFor(() => expect(location.pathname).toBe("/n/n9"));
  await findByRole(root, "heading", { name: "研究" });
  const post = requests.mock.calls.find(([, init]) => init?.method === "POST");
  expect(JSON.parse(String(post?.[1]?.body))).toEqual({ title: "研究", color: 3 });
  expect(root.querySelector(".header-note")?.textContent).toBe("研究");
});

it("lists all notes on /n and goes to the default note after deleting the one being viewed", async () => {
  stubApi([ownNote("n1", "日記", true), ownNote("n2", "旅行")]);
  router.navigate("/n/n2");
  const root = document.createElement("div");
  document.body.append(root);
  render(<App />, root);

  await findByRole(root, "heading", { name: "旅行" });
  fireEvent.click(getByRole(root, "button", { name: "移動先のメニュー" }));
  fireEvent.click(await findByRole(root, "link", { name: "すべてのノートを見る" }));
  await findByRole(root, "heading", { name: "ノート" });
  expect(location.pathname).toBe("/n");
  expect((await findByRole(root, "link", { name: /旅行/ })).getAttribute("aria-current")).toBe(
    "page",
  );

  fireEvent.click(await findByRole(root, "button", { name: "旅行の操作" }));
  fireEvent.click(await findByRole(root, "menuitem", { name: /ノートを削除/ }));
  const dialog = await findByRole(document.body, "dialog", { name: "「旅行」を削除しますか？" });
  const input = getByRole(dialog, "textbox") as HTMLInputElement;
  input.value = "旅行";
  flushSync(() => fireEvent.input(input));
  fireEvent.click(getByRole(dialog, "button", { name: "削除する" }));

  await waitFor(() => expect(location.pathname).toBe("/notes"));
  await findByRole(root, "heading", { name: "日記" });
});

it("shares a note chosen from the list of all notes", async () => {
  stubApi([ownNote("n1", "日記", true), ownNote("n2", "旅行")]);
  router.navigate("/n");
  const root = document.createElement("div");
  document.body.append(root);
  render(<App />, root);

  await findByRole(root, "heading", { name: "ノート" });
  fireEvent.click(await findByRole(root, "button", { name: "旅行の操作" }));
  fireEvent.click(await findByRole(root, "menuitem", { name: "共有" }));
  await findByRole(document.body, "dialog", { name: "「旅行」を共有" });
});

// notes のキャッシュはモジュールに 1 つなので、一覧を足す・消すテストは読み込み直して他と分ける
async function freshApp() {
  vi.resetModules();
  const [{ App: Fresh }, { router: freshRouter }] = await Promise.all([
    import("./App"),
    import("./routing"),
  ]);
  return { Fresh, freshRouter };
}

async function deleteFromIndex(deleted: Promise<Response>, defaultNoteId = "n1") {
  const notes = [ownNote("n1", "日記", true), ownNote("n2", "旅行")];
  const requests = stubApi(notes);
  const base = requests.getMockImplementation();
  requests.mockImplementation(async (url: string, init?: RequestInit) => {
    if (url === "/api/me") {
      return Response.json({
        user: { id: "u1", name: "葵", email: "a@example.test" },
        defaultNoteId,
      });
    }
    return init?.method === "DELETE" ? deleted : (base?.(url, init) as Promise<Response>);
  });
  const { Fresh, freshRouter } = await freshApp();
  freshRouter.navigate("/n/n2");
  const root = document.createElement("div");
  document.body.append(root);
  render(<Fresh />, root);
  await findByRole(root, "heading", { name: "旅行" });
  freshRouter.navigate("/n");
  await findByRole(root, "heading", { name: "ノート" });
  await findByRole(root, "link", { name: /旅行/ });
  fireEvent.click(await findByRole(root, "button", { name: "旅行の操作" }));
  fireEvent.click(await findByRole(root, "menuitem", { name: /ノートを削除/ }));
  const dialog = await findByRole(document.body, "dialog", { name: "「旅行」を削除しますか？" });
  const input = getByRole(dialog, "textbox") as HTMLInputElement;
  input.value = "旅行";
  flushSync(() => fireEvent.input(input));
  fireEvent.click(getByRole(dialog, "button", { name: "削除する" }));
  return { root, requests, freshRouter };
}

it("does not pull the user back to the notes home when they navigated elsewhere while deleting", async () => {
  let finish: () => void = () => {};
  const deleted = new Promise<Response>((resolve) => {
    finish = () => resolve(new Response(null, { status: 204 }));
  });
  const { root, requests, freshRouter } = await deleteFromIndex(deleted);
  const listReads = () => requests.mock.calls.filter(([url]) => url === "/api/notes").length;
  freshRouter.navigate("/n/n1");
  await waitFor(() => expect(location.pathname).toBe("/n/n1"));
  const before = listReads();
  finish();
  await waitFor(() => expect(listReads()).toBeGreaterThan(before));
  await findByRole(root, "heading", { name: "日記" });
  expect(location.pathname).toBe("/n/n1");
  render(null, root);
});

it("does not leave a page that is still loading when the deletion of the viewed note finishes", async () => {
  let finish: () => void = () => {};
  const deleted = new Promise<Response>((resolve) => {
    finish = () => resolve(new Response(null, { status: 204 }));
  });
  // 読み込み中のページは既定のノートで表示されるので、既定が消すノートだと表示中の記録が古いまま残る
  const { root, requests, freshRouter } = await deleteFromIndex(deleted, "n2");
  const base = requests.getMockImplementation();
  requests.mockImplementation(async (url: string, init?: RequestInit) =>
    url.startsWith("/api/pages/")
      ? new Promise<Response>(() => {})
      : (base?.(url, init) as Promise<Response>),
  );
  freshRouter.navigate("/notes/p1");
  await waitFor(() => expect(location.pathname).toBe("/notes/p1"));
  const listReads = () => requests.mock.calls.filter(([url]) => url === "/api/notes").length;
  const before = listReads();
  finish();
  await waitFor(() => expect(listReads()).toBeGreaterThan(before));
  expect(location.pathname).toBe("/notes/p1");
  render(null, root);
});

it("closes the creation dialog and opens the new note without waiting for the list to reload", async () => {
  const notes = [ownNote("n1", "日記", true)];
  const requests = stubApi(notes);
  const base = requests.getMockImplementation();
  let created = false;
  let reloaded: () => void = () => {};
  const stalled = new Promise<void>((resolve) => (reloaded = resolve));
  requests.mockImplementation(async (url: string, init?: RequestInit) => {
    if (url === "/api/notes" && init?.method === "POST") created = true;
    if (created && url === "/api/notes" && !init?.method) {
      await stalled;
      created = false;
    }
    return base?.(url, init) as Promise<Response>;
  });
  const { Fresh, freshRouter } = await freshApp();
  freshRouter.navigate("/notes");
  const root = document.createElement("div");
  document.body.append(root);
  render(<Fresh />, root);

  await findByRole(root, "heading", { name: "日記" });
  fireEvent.click(getByRole(root, "button", { name: "移動先のメニュー" }));
  fireEvent.click(await findByRole(root, "button", { name: "新しいノート" }));
  const dialog = await findByRole(document.body, "dialog", { name: "新しいノート" });
  const input = getByRole(dialog, "textbox", { name: "ノート名" }) as HTMLInputElement;
  input.value = "研究";
  flushSync(() => fireEvent.input(input));
  fireEvent.click(getByRole(dialog, "button", { name: "作成して開く" }));

  await waitFor(() => expect(location.pathname).toBe("/n/n9"));
  await waitFor(() => expect(queryByRole(document.body, "dialog")).toBeNull());
  reloaded();
  render(null, root);
});

describe("staging gate", () => {
  const me = { user: { id: "u1", name: "葵", email: "a@example.test" }, defaultNoteId: "n1" };

  function stubGate(afterPass: () => Response) {
    let passed = false;
    const requests = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/__staging-gate") {
        passed = true;
        return new Response(null, { status: 204 });
      }
      if (url === "/api/me") {
        return passed ? afterPass() : Response.json({ error: "staging_gate" }, { status: 401 });
      }
      if (url === "/api/sign-in-options") return Response.json({ google: true, testIdp: false });
      if (url === "/api/notes/n1") {
        return Response.json({ id: "n1", title: "日記", role: "owner", visibility: "private" });
      }
      if (url.includes("/pages?")) {
        return Response.json({ items: [], total: 0, nextCursor: null, role: "owner" });
      }
      void init;
      return Response.json({ items: [] });
    });
    vi.stubGlobal("fetch", requests);
    router.navigate("/notes");
    const root = document.createElement("div");
    document.body.append(root);
    render(<App />, root);
    return root;
  }

  async function enter(root: HTMLElement) {
    const field = (await findByTestId(root, "staging-passphrase")) as HTMLInputElement;
    field.value = "secret";
    // hono の form は、信頼できない submit に detail を要る。
    field.form?.dispatchEvent(
      new CustomEvent("submit", { bubbles: true, cancelable: true, detail: {} }),
    );
  }

  it("asks for the passphrase, then offers sign-in when there is no session", async () => {
    const root = stubGate(() => Response.json({ error: "unauthorized" }, { status: 401 }));
    await enter(root);
    await findByRole(root, "button", { name: "Google で続ける" });
    expect(root.querySelector("[data-testid=staging-passphrase]")).toBeNull();
  });

  it("opens the app after the passphrase when the session is alive", async () => {
    const root = stubGate(() => Response.json(me));
    await enter(root);
    await findByRole(root, "heading", { name: "日記" });
  });
});
