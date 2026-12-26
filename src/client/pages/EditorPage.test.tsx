// @vitest-environment happy-dom
import { QueryClient } from "@tanstack/query-core";
import { fireEvent, getByRole, queryByRole, waitFor, within } from "@testing-library/dom";
import type { Child } from "hono/jsx/dom";
import { createRoot } from "hono/jsx/dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Awareness } from "y-protocols/awareness";
import * as Y from "yjs";
import type { ConnectionsResponse, PageDetail, PageListItem } from "../../shared/types";
import { QueryClientContext } from "../lib/query";
import { pageOutbox } from "../offline";
import EditorPage from "./EditorPage";

const room = vi.hoisted(() => ({
  awareness: null as Awareness | null,
  destroyProvider: vi.fn(),
  destroyPersistence: vi.fn(),
}));

vi.mock("y-indexeddb", () => ({
  IndexeddbPersistence: class {
    destroy = room.destroyPersistence;
  },
}));

vi.mock("y-partyserver/provider", () => ({
  default: class {
    awareness: Awareness;
    shouldConnect = true;

    constructor(_host: string, _id: string, doc: Y.Doc) {
      this.awareness = new Awareness(doc);
      room.awareness = this.awareness;
    }

    on() {}
    off() {}
    destroy() {
      room.destroyProvider();
      this.awareness.destroy();
    }
  },
}));

const page: PageDetail = {
  id: "p1",
  noteId: "n1",
  title: "Shared page",
  preview: "",
  updatedAt: 1,
  role: "viewer",
};
const card = {
  id: "back",
  title: "Backlink",
  preview: "See [[Topic]]",
  updatedAt: 2,
  pinned: true,
  thumbnailUrl: null,
};
const connections: ConnectionsResponse = {
  backlinks: [card],
  groups: [
    { bridge: { title: "Existing bridge", pageId: "bridge" }, pages: [] },
    {
      bridge: { title: "Bridge & Notes", pageId: null },
      pages: [{ ...card, id: "related", title: "Related page", pinned: false }],
    },
  ],
  outgoing: [],
  missing: [{ title: "New page", usedBy: 1 }],
};

function mount({
  currentPage = page,
  currentConnections = connections,
  patchStatus = 204,
  searchItems = [],
  collab = false,
}: {
  currentPage?: PageDetail;
  currentConnections?: ConnectionsResponse;
  patchStatus?: number;
  searchItems?: PageListItem[];
  collab?: boolean;
} = {}) {
  history.replaceState(null, "", collab ? "/notes/p1?caret=0" : "/notes/p1?collab=0");
  let title = currentPage.title;
  const fetch = vi.fn(async (path: string, init?: RequestInit) => {
    if (init?.method === "PATCH") {
      const body = JSON.parse(String(init.body));
      if (patchStatus === 204 && typeof body.title === "string") title = body.title;
      return new Response(null, { status: patchStatus });
    }
    if (path.startsWith("/api/search?") || path.startsWith("/api/notes/n1/pages?")) {
      if (!navigator.onLine) throw new TypeError("offline");
      return Response.json({ items: searchItems });
    }
    if (path === "/api/ai/usage") return Response.json({ limit: 30, remaining: 12 });
    if (path.endsWith("/connections")) {
      return Response.json(
        path.includes("/p1/")
          ? currentConnections
          : { backlinks: [], groups: [], outgoing: [], missing: [] },
      );
    }
    return Response.json({ ...currentPage, title, id: path.split("/").at(-1) });
  });
  vi.stubGlobal("fetch", fetch);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const container = document.createElement("main");
  const header = document.createElement("header");
  document.body.append(header, container);
  const root = createRoot(container);
  const render = (node: Child) =>
    root.render(<QueryClientContext.Provider value={client}>{node}</QueryClientContext.Provider>);
  cleanups.push(() => {
    root.unmount();
    client.clear();
  });
  return { client, container, header, fetch, render };
}

const cleanups: (() => void)[] = [];

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  cleanups.splice(0).forEach((cleanup) => cleanup());
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  window.__zediApp?.editor?.destroy();
  window.__zediApp = undefined;
  room.awareness = null;
  room.destroyProvider.mockClear();
  room.destroyPersistence.mockClear();
  pageOutbox.clear();
  history.replaceState(null, "", "/");
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

async function mountForConnectionRefresh() {
  const editor = mount({ collab: true, currentPage: { ...page, role: "editor" } });
  editor.client.setQueryDefaults(["connections"], { staleTime: Infinity });
  editor.render(<EditorPage id="p1" defaultNoteId="n1" />);
  await within(editor.container).findByRole("region", { name: "つながり" });
  const doc = await waitFor(() => {
    const mountedDoc = window.__zediApp?.doc;
    if (!mountedDoc) throw new Error("Expected the editor to mount its Y.Doc");
    return mountedDoc;
  });
  const connectionRequests = () =>
    editor.fetch.mock.calls.filter(([path]) => path === "/api/pages/p1/connections");
  expect(connectionRequests()).toHaveLength(1);
  vi.useFakeTimers({
    toFake: ["Date", "setTimeout", "clearTimeout", "setInterval", "clearInterval"],
  });
  return { ...editor, doc, connectionRequests };
}

describe("EditorPage WikiLinks", () => {
  it.each([true, false])(
    "queues a WikiLink target in the open note (online: %s)",
    async (online) => {
      vi.spyOn(navigator, "onLine", "get").mockReturnValue(online);
      const { render, container } = mount({
        currentPage: { ...page, noteId: "current-note", role: "editor" },
      });
      const previousCallback = vi.fn();
      const onPageQueued = vi.fn();
      render(<EditorPage id="p1" defaultNoteId="default-note" onPageQueued={previousCallback} />);
      const editor = await waitFor(() => {
        const mounted = window.__zediApp?.editor;
        if (!mounted) throw new Error("Expected the editor to mount");
        return mounted;
      });
      render(<EditorPage id="p1" defaultNoteId="default-note" onPageQueued={onPageQueued} />);
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      expect(window.__zediApp?.editor).toBe(editor);

      const originalUrl = location.href;
      editor.commands.focus();
      editor.commands.insertContent("[[まだないページ");
      fireEvent.mouseDown(
        await within(document.body).findByRole("option", {
          name: "「まだないページ」というページを作る",
        }),
      );
      expect(pageOutbox.all()).toEqual([
        {
          id: expect.stringMatching(/^[0-9a-f-]{36}$/),
          noteId: "current-note",
          title: "まだないページ",
          createdAt: expect.any(Number),
        },
      ]);
      const [queued] = pageOutbox.all();
      if (!queued) throw new Error("Expected a queued page");
      expect(onPageQueued).toHaveBeenCalledExactlyOnceWith();
      expect(previousCallback).not.toHaveBeenCalled();
      expect(location.href).toBe(originalUrl);
      expect(
        (await within(container).findByRole("link", { name: "まだないページ" })).getAttribute(
          "href",
        ),
      ).toBe(`/notes/${queued.id}`);
    },
  );

  it("moves the exact WikiLink title to the front even when search ranks it ninth", async () => {
    const { render } = mount({
      currentPage: { ...page, role: "editor" },
      searchItems: [
        ...Array.from({ length: 8 }, (_, i) => ({
          ...card,
          id: `result-${i}`,
          title: `Topic ${i}`,
        })),
        { ...card, id: "exact", title: " Topic " },
      ],
    });
    render(<EditorPage id="p1" defaultNoteId="n1" />);
    await waitFor(() => expect(window.__zediApp?.editor).toBeDefined());
    const editor = window.__zediApp?.editor;
    editor?.commands.focus();
    editor?.commands.insertContent("[[topic");
    await within(document.body).findByRole("option", { name: "Topic" });
    const options = within(document.body).getAllByRole("option");
    expect(options.map((item) => item.textContent?.trim())).toEqual([
      "Topic",
      ...Array.from({ length: 7 }, (_, i) => `Topic ${i}`),
    ]);
  });
});

describe("EditorPage online WikiLink search", () => {
  it("links to a newly queued page instead of offering to create it again online", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
    const { render, container } = mount({ currentPage: { ...page, role: "editor" } });
    const onPageQueued = vi.fn();
    render(<EditorPage id="p1" defaultNoteId="n1" onPageQueued={onPageQueued} />);
    const editor = await waitFor(() => {
      const mounted = window.__zediApp?.editor;
      if (!mounted) throw new Error("Expected the editor to mount");
      return mounted;
    });
    const body = within(document.body);
    editor.commands.focus();
    editor.commands.insertContent("[[まだないページ");
    fireEvent.mouseDown(
      await body.findByRole("option", { name: "「まだないページ」というページを作る" }),
    );
    const [queued] = pageOutbox.all();
    if (!queued) throw new Error("Expected a queued page");

    editor.commands.insertContent("[[まだないページ");
    const existing = await body.findByRole("option", { name: queued.title });
    expect(body.queryByRole("option", { name: "「まだないページ」というページを作る" })).toBeNull();
    fireEvent.mouseDown(existing);

    expect(onPageQueued).toHaveBeenCalledExactlyOnceWith();
    expect(pageOutbox.all()).toEqual([queued]);
    await waitFor(() => {
      const links = within(container).getAllByRole("link", { name: queued.title });
      expect(links.map((link) => link.getAttribute("href"))).toEqual([
        `/notes/${queued.id}`,
        `/notes/${queued.id}`,
      ]);
    });
  });

  it.each(["", "topic"])(
    "puts matching queued pages first without duplicate IDs for %j",
    async (query) => {
      vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
      const { render } = mount({
        currentPage: { ...page, role: "editor" },
        searchItems: [
          { ...card, id: "server", title: "Topic from server" },
          { ...card, id: "queued", title: "Topic from queue" },
        ],
      });
      pageOutbox.add({ id: "queued", noteId: "n1", title: "Topic from queue", createdAt: 1 });
      pageOutbox.add({ id: "unrelated", noteId: "n1", title: "Unrelated", createdAt: 2 });
      pageOutbox.add({ id: "other", noteId: "n2", title: "Topic in another note", createdAt: 3 });
      render(<EditorPage id="p1" defaultNoteId="n1" />);
      const editor = await waitFor(() => {
        const mounted = window.__zediApp?.editor;
        if (!mounted) throw new Error("Expected the editor to mount");
        return mounted;
      });
      editor.commands.focus();
      editor.commands.insertContent(`[[${query}`);

      const body = within(document.body);
      await body.findByRole("option", { name: "Topic from server" });
      expect(body.getAllByRole("option").map((item) => item.textContent)).toEqual([
        "Topic from queue",
        ...(query ? [] : ["Unrelated"]),
        "Topic from server",
        ...(query ? ["「topic」というページを作る"] : []),
      ]);
    },
  );

  it("puts an exact title from the loaded note list ahead of server search results", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
    const { client, render } = mount({
      currentPage: { ...page, role: "editor" },
      searchItems: [{ ...card, id: "server", title: "Topic details" }],
    });
    client.setQueryData(["pages", "n1"], {
      pages: [
        {
          items: [
            { ...card, id: "local", title: " Topic " },
            { ...card, id: "local-partial", title: "More Topic details" },
          ],
          nextCursor: null,
        },
      ],
      pageParams: [null],
    });
    render(<EditorPage id="p1" defaultNoteId="n1" />);
    const editor = await waitFor(() => {
      const mounted = window.__zediApp?.editor;
      if (!mounted) throw new Error("Expected the editor to mount");
      return mounted;
    });
    editor.commands.focus();
    editor.commands.insertContent("[[topic");
    const body = within(document.body);
    await body.findByRole("option", { name: "Topic" });
    expect(body.getAllByRole("option").map((item) => item.textContent?.trim())).toEqual([
      "Topic",
      "Topic details",
    ]);
  });
});

describe("EditorPage WikiLink search fallback", () => {
  it.each([
    ["", true, ["Topic"]],
    ["topic", true, ["Topic"]],
    ["topic", false, ["「topic」というページを作る"]],
  ] as const)(
    "uses local results on a network error for %j (cached: %s)",
    async (query, cached, labels) => {
      vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
      const { client, fetch, render } = mount({ currentPage: { ...page, role: "editor" } });
      if (cached) {
        client.setQueryData(["pages", "n1"], {
          pages: [{ items: [{ ...card, title: "Topic" }] }],
        });
      }
      render(<EditorPage id="p1" defaultNoteId="n1" />);
      const editor = await waitFor(() => {
        const mounted = window.__zediApp?.editor;
        if (!mounted) throw new Error("Expected the editor to mount");
        return mounted;
      });

      fetch.mockRejectedValueOnce(new TypeError("network unavailable"));
      editor.commands.insertContent(`[[${query}`);

      const body = within(document.body);
      await body.findByRole("option", { name: labels[0] });
      expect(body.getAllByRole("option").map((item) => item.textContent)).toEqual(labels);
    },
  );

  it.each(["", "topic"])("keeps suggestions empty on HTTP 500 for %j", async (query) => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
    const { client, fetch, render } = mount({ currentPage: { ...page, role: "editor" } });
    client.setQueryData(["pages", "n1"], {
      pages: [{ items: [{ ...card, title: "Related topic" }] }],
    });
    render(<EditorPage id="p1" defaultNoteId="n1" />);
    const editor = await waitFor(() => {
      const mounted = window.__zediApp?.editor;
      if (!mounted) throw new Error("Expected the editor to mount");
      return mounted;
    });

    fetch.mockResolvedValueOnce(new Response(null, { status: 500 }));
    editor.commands.insertContent(`[[${query}`);

    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        query ? "/api/search?q=topic" : "/api/notes/n1/pages?limit=100",
        undefined,
      ),
    );
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    expect(document.querySelector(".suggestion-popup")?.textContent).toBe(
      "一致するページがありません",
    );
    expect(within(document.body).queryAllByRole("option")).toEqual([]);
  });

  it.each([false, true])(
    "deduplicates cached pages before limiting a blank query (online: %s)",
    async (online) => {
      vi.spyOn(navigator, "onLine", "get").mockReturnValue(online);
      const { client, fetch, render } = mount({ currentPage: { ...page, role: "editor" } });
      const items = Array.from({ length: 8 }, (_, i) => ({
        ...card,
        id: `cached-${i}`,
        title: `Cached ${i}`,
      }));
      client.setQueryData(["pages", "n1"], { pages: [{ items: items.slice(0, 7) }] });
      client.setQueryData(["pages", "n1", "tag"], { pages: [{ items: items.slice(6) }] });
      render(<EditorPage id="p1" defaultNoteId="n1" />);
      const editor = await waitFor(() => {
        const mounted = window.__zediApp?.editor;
        if (!mounted) throw new Error("Expected the editor to mount");
        return mounted;
      });

      if (online) fetch.mockRejectedValueOnce(new TypeError("network unavailable"));
      editor.commands.insertContent("[[");

      const body = within(document.body);
      await body.findByRole("option", { name: "Cached 7" });
      expect(body.getAllByRole("option").map((item) => item.textContent)).toEqual(
        items.map((item) => item.title),
      );
    },
  );
});

describe("EditorPage", () => {
  it("keeps a viewer read-only when the page is opened without collaboration (?collab=0)", async () => {
    const { render, header } = mount();
    render(<EditorPage id="p1" defaultNoteId="n1" headerActions={header} />);

    await waitFor(() => expect(window.__zediApp?.editor).toBeDefined());
    expect(window.__zediApp?.editor?.isEditable).toBe(false);
    const status = within(header).getByTestId("sync-status");
    expect(status.textContent).toBe("同期済み ・ 閲覧のみ");
    expect(status.getAttribute("data-status")).toBe("synced");
    expect(status.hasAttribute("data-quiet")).toBe(false);
    expect(queryByRole(header, "button", { name: "ピン留め" })).toBeNull();
    expect(queryByRole(header, "button", { name: "共有" })).toBeNull();
  });

  it("publishes the signed-in identity and renders room awareness with carets turned off", async () => {
    const { render, header } = mount({ collab: true });
    const user = { id: "u1", name: "葵", email: "aoi@example.com" };
    render(<EditorPage id="p1" defaultNoteId="n1" headerActions={header} user={user} />);

    await waitFor(() => expect(room.awareness).not.toBeNull());
    const awareness = room.awareness;
    if (!awareness) throw new Error("Expected the editor to initialize room awareness");
    expect(awareness.getLocalState()?.user).toEqual({
      name: "葵",
      color: expect.stringMatching(/^#[0-9a-f]{6}$/i),
    });
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    expect(queryByRole(header, "group", { name: /^いまいる人/ })).toBeNull();

    const peer = { name: "直樹", color: "#0f7c8c" };
    awareness.getStates().set(2, { user: peer });
    awareness.emit("change", [{ added: [2], updated: [], removed: [] }, "remote"]);
    const group = await within(header).findByRole("group", { name: "いまいる人: 葵、直樹" });
    expect(
      within(group)
        .getAllByRole("img")
        .map((avatar) => avatar.getAttribute("aria-label")),
    ).toEqual(["葵", "直樹"]);

    awareness.getStates().delete(2);
    awareness.emit("change", [{ added: [], updated: [], removed: [2] }, "remote"]);
    await waitFor(() => expect(queryByRole(header, "group", { name: /^いまいる人/ })).toBeNull());
  });

  it("shows each distinct name and color pair once in awareness order", async () => {
    const { render, header } = mount({ collab: true });
    const user = { id: "u1", name: "葵", email: "aoi@example.com" };
    render(<EditorPage id="p1" defaultNoteId="n1" headerActions={header} user={user} />);

    await waitFor(() => expect(room.awareness).not.toBeNull());
    const awareness = room.awareness;
    if (!awareness) throw new Error("Expected the editor to initialize room awareness");
    const self = awareness.getLocalState()?.user as { name: string; color: string };
    const peer = { name: "葵", color: "#123abc" };
    const otherPeer = { name: "蓮", color: "#123abc" };
    awareness.getStates().set(2, { user: peer });
    awareness.getStates().set(3, { user: { ...peer } });
    awareness.getStates().set(4, { user: otherPeer });
    awareness.getStates().set(5, { user: { ...self } });
    awareness.emit("change", [{ added: [2, 3, 4, 5], updated: [], removed: [] }, "remote"]);

    const group = await within(header).findByRole("group", { name: "いまいる人: 葵、葵、蓮" });
    const avatars = within(group).getAllByRole("img");
    expect(
      avatars.map((avatar) => [avatar.getAttribute("aria-label"), avatar.style.backgroundColor]),
    ).toEqual([
      ["葵", self.color],
      ["葵", "#123abc"],
      ["蓮", "#123abc"],
    ]);
    expect(within(group).queryByText(/^\+/)).toBeNull();
  });

  it.each([true, false])(
    "keeps one editor through role and identity updates (collab: %s)",
    async (collab) => {
      const { client, container, render } = mount({
        collab,
        currentPage: { ...page, role: "editor" },
      });
      const user = { id: "u1", name: "葵", email: "aoi@example.com" };
      render(<EditorPage id="p1" defaultNoteId="n1" user={user} />);

      const host = within(container).getByTestId("editor");
      await waitFor(() => expect(window.__zediApp?.editor?.isEditable).toBe(true));
      const editor = window.__zediApp?.editor;
      const editorElement = host.querySelector(".ProseMirror");
      const awareness = room.awareness;
      const doc = window.__zediApp?.doc;
      expect(editorElement?.getAttribute("contenteditable")).toBe("true");

      client.setQueryData(["page", "p1"], page);
      render(<EditorPage id="p1" defaultNoteId="n1" user={{ ...user, name: "蓮" }} />);

      await waitFor(() => expect(window.__zediApp?.editor?.isEditable).toBe(false));
      if (collab)
        await waitFor(() => expect(room.awareness?.getLocalState()?.user.name).toBe("蓮"));
      expect(host.querySelectorAll(".ProseMirror")).toHaveLength(1);
      expect(host.querySelector(".ProseMirror")).toBe(editorElement);
      expect(editorElement?.getAttribute("contenteditable")).toBe("false");
      expect(window.__zediApp?.editor).toBe(editor);
      expect(room.awareness).toBe(awareness);
      expect(room.destroyProvider).not.toHaveBeenCalled();
      expect(room.destroyPersistence).not.toHaveBeenCalled();

      render(null);
      await waitFor(() => expect(host.querySelectorAll(".ProseMirror")).toHaveLength(0));
      expect(editor?.isDestroyed).toBe(true);
      expect(room.destroyProvider).toHaveBeenCalledTimes(collab ? 1 : 0);
      expect(room.destroyPersistence).toHaveBeenCalledTimes(collab ? 1 : 0);
      if (collab) expect(doc?.isDestroyed).toBe(true);
    },
  );

  it("clears the editor controls when navigating away from a page", async () => {
    const { render, header } = mount();
    render(<EditorPage id="p1" defaultNoteId="n1" headerActions={header} />);

    await within(header).findByTestId("sync-status");
    await within(document.body).findByRole("region", { name: "つながり" });
    render(null);
    await waitFor(() => expect(within(header).queryByTestId("sync-status")).toBeNull());
  });

  it("pins an editable page and opens sharing for its note owner from the header", async () => {
    const { render, header, fetch } = mount({ currentPage: { ...page, role: "owner" } });
    const onShare = vi.fn();
    render(<EditorPage id="p1" defaultNoteId="n1" headerActions={header} onShare={onShare} />);

    const pin = await within(header).findByRole("button", { name: "ピン留め", pressed: false });
    const status = within(header).getByTestId("sync-status");
    expect(status.getAttribute("data-status")).toBe("synced");
    expect(status.hasAttribute("data-quiet")).toBe(true);
    expect(status.textContent).toBe("同期済み");
    fireEvent.click(pin);
    await within(header).findByRole("button", { name: "ピン留め", pressed: true });
    expect(fetch).toHaveBeenCalledWith(
      "/api/pages/p1",
      expect.objectContaining({ method: "PATCH", body: JSON.stringify({ pinned: true }) }),
    );
    fireEvent.click(getByRole(header, "button", { name: "共有" }));
    expect(onShare).toHaveBeenCalledWith("n1");
  });

  it("retains the pin state and shows an error when the update fails", async () => {
    const { render, header, container } = mount({
      currentPage: { ...page, role: "editor", pinned: true },
      patchStatus: 500,
    });
    render(<EditorPage id="p1" defaultNoteId="n1" headerActions={header} />);

    const pin = await within(header).findByRole("button", { name: "ピン留め", pressed: true });
    fireEvent.click(pin);
    await within(container).findByRole("alert");
    expect(pin.getAttribute("aria-pressed")).toBe("true");
  });
});

describe("EditorPage title", () => {
  async function mountTitle(patchStatus = 204, title = page.title) {
    const editor = mount({ currentPage: { ...page, title, role: "editor" }, patchStatus });
    editor.render(<EditorPage id="p1" defaultNoteId="n1" />);
    const heading = within(editor.container).getByRole("heading", { level: 1 });
    const input = (await within(heading).findByRole("textbox", {
      name: "ページのタイトル",
    })) as HTMLInputElement;
    const patches = () => editor.fetch.mock.calls.filter(([, init]) => init?.method === "PATCH");
    return { ...editor, input, patches };
  }

  it.each(["Enter", "blur"])("saves the trimmed title once on %s", async (event) => {
    const { client, input, patches } = await mountTitle();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    expect(input.value).toBe("Shared page");
    expect(input.maxLength).toBe(200);
    input.focus();
    fireEvent.input(input, { target: { value: "  Renamed page  " } });

    if (event === "Enter") fireEvent.keyDown(input, { key: "Enter" });
    input.blur();

    await waitFor(() => expect(input.value).toBe("Renamed page"));
    expect(patches()).toEqual([
      [
        "/api/pages/p1",
        expect.objectContaining({ body: JSON.stringify({ title: "Renamed page" }) }),
      ],
    ]);
    expect(client.getQueryData(["page", "p1"])).toMatchObject({ title: "Renamed page" });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["pages", "n1"] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["pinned", "n1"] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["connections"] });
  });

  it("does not save an untouched title that contains a line break when the field blurs", async () => {
    const { client, input, patches } = await mountTitle(204, "First\nSecond");
    expect(input.value).toBe("FirstSecond");

    input.focus();
    input.blur();

    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    expect(patches()).toHaveLength(0);
    expect(client.getQueryData(["page", "p1"])).toMatchObject({ title: "First\nSecond" });
  });

  it("cancels the page query before saving and refreshes the page and search caches afterwards", async () => {
    const { client, fetch, input } = await mountTitle();
    const cancel = vi.spyOn(client, "cancelQueries");
    const invalidate = vi.spyOn(client, "invalidateQueries");
    input.focus();
    fireEvent.input(input, { target: { value: "Renamed page" } });

    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() =>
      expect(client.getQueryData(["page", "p1"])).toMatchObject({
        title: "Renamed page",
      }),
    );
    expect(cancel).toHaveBeenCalledWith({ queryKey: ["page", "p1"] });
    const patchIndex = fetch.mock.calls.findIndex(([, init]) => init?.method === "PATCH");
    const patchOrder = fetch.mock.invocationCallOrder[patchIndex];
    if (patchOrder === undefined) throw new Error("Expected a title PATCH request");
    expect(cancel.mock.invocationCallOrder[0]).toBeLessThan(patchOrder);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["page", "p1"] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["search"] });
    expect(fetch.mock.calls.slice(patchIndex + 1)).toContainEqual(["/api/pages/p1", undefined]);
  });

  it("restores the previous title on Escape without saving on blur", async () => {
    const { input, patches } = await mountTitle();
    input.focus();
    fireEvent.input(input, { target: { value: "Discard this title" } });

    fireEvent.keyDown(input, { key: "Escape" });
    input.blur();

    await waitFor(() => expect(input.value).toBe("Shared page"));
    expect(patches()).toHaveLength(0);
  });

  it.each(["   ", "  Shared page  "])("restores %j without saving", async (value) => {
    const { input, patches } = await mountTitle();
    input.focus();
    fireEvent.input(input, { target: { value } });

    input.blur();

    await waitFor(() => expect(input.value).toBe("Shared page"));
    expect(patches()).toHaveLength(0);
  });

  it("restores the previous title and shows an alert when saving fails", async () => {
    const { container, input, patches } = await mountTitle(500);
    input.focus();
    fireEvent.input(input, { target: { value: "Rejected title" } });

    fireEvent.keyDown(input, { key: "Enter" });

    const alert = await within(container).findByRole("alert");
    expect(alert.textContent).toBe("タイトルを変更できませんでした。");
    expect(input.value).toBe("Shared page");
    expect(patches()).toHaveLength(1);
  });

  it("shows a plain heading to a viewer", async () => {
    const { container, render } = mount();
    render(<EditorPage id="p1" defaultNoteId="n1" />);

    await within(container).findByRole("heading", { name: "Shared page", level: 1 });
    expect(queryByRole(container, "textbox", { name: "ページのタイトル" })).toBeNull();
  });

  it("follows server titles outside editing and discards a draft when switching pages", async () => {
    const { client, container, input, patches, render } = await mountTitle();
    client.setQueryData(["page", "p1"], { ...page, role: "editor", title: "Server title" });
    await waitFor(() => expect(input.value).toBe("Server title"));
    input.focus();
    fireEvent.input(input, { target: { value: "Local draft" } });

    render(<EditorPage id="p2" defaultNoteId="n1" />);

    await waitFor(() => {
      const next = getByRole(container, "textbox", {
        name: "ページのタイトル",
      }) as HTMLInputElement;
      expect(next.value).toBe("Shared page");
    });
    expect(patches()).toHaveLength(0);
  });
});

describe("EditorPage AI panel", () => {
  it("ヘッダーの「AI と書く」で右のパネルを開閉し、閲覧者でも使える", async () => {
    const { render, header, container } = mount();
    render(<EditorPage id="p1" defaultNoteId="n1" headerActions={header} />);

    const trigger = await within(header).findByRole("button", {
      name: "AI と書く",
      pressed: false,
    });
    expect(queryByRole(container, "complementary", { name: "AI と書く" })).toBeNull();
    fireEvent.click(trigger);
    const panel = await within(container).findByRole("complementary", { name: "AI と書く" });
    expect(trigger.getAttribute("aria-pressed")).toBe("true");
    expect(await within(panel).findByText(/つながっている 2 ページ/)).toBeTruthy();
    expect(await within(panel).findByText(/今日あと 12 回/)).toBeTruthy();
    fireEvent.click(within(panel).getByRole("button", { name: "AI を閉じる" }));
    await waitFor(() =>
      expect(queryByRole(container, "complementary", { name: "AI と書く" })).toBeNull(),
    );
    expect(trigger.getAttribute("aria-pressed")).toBe("false");
  });

  it("共有の前に置く", async () => {
    const { render, header } = mount({ currentPage: { ...page, role: "owner" } });
    render(<EditorPage id="p1" defaultNoteId="n1" headerActions={header} onShare={vi.fn()} />);

    const ai = await within(header).findByRole("button", { name: "AI と書く" });
    const share = getByRole(header, "button", { name: "共有" });
    expect(ai.compareDocumentPosition(share) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("スマホ用の浮いたボタンからも開ける", async () => {
    const { render, header, container } = mount({ currentPage: { ...page, role: "editor" } });
    render(<EditorPage id="p1" defaultNoteId="n1" headerActions={header} />);

    await within(header).findByRole("button", { name: "AI と書く" });
    const fab = container.querySelector<HTMLButtonElement>(".ai-fab");
    expect(fab?.textContent).toContain("AI と書く");
    fireEvent.click(fab as HTMLButtonElement);
    await within(container).findByRole("complementary", { name: "AI と書く" });
    expect(container.querySelector(".ai-fab")).toBeNull();
  });

  it("サーバーがまだ知らないページ(オフラインで作成)には出さない", async () => {
    const { render, header, container } = mount();
    pageOutbox.add({ id: "local", noteId: "n1", title: "Local draft", createdAt: 1 });
    render(<EditorPage id="local" defaultNoteId="n1" headerActions={header} />);

    await within(container).findByRole("heading", { name: "Local draft" });
    expect(queryByRole(header, "button", { name: "AI と書く" })).toBeNull();
    expect(container.querySelector(".ai-fab")).toBeNull();
  });
});

describe("EditorPage connections refresh", () => {
  it("renders connections in ordered grids and refreshes when the page id changes", async () => {
    const { render, container, fetch } = mount({
      currentPage: { ...page, noteId: "shared/a&b" },
    });
    render(<EditorPage id="p1" defaultNoteId="n1" />);

    const section = await within(container).findByRole("region", { name: "つながり" });
    const rows = within(section).getAllByRole("list");
    expect(
      rows.map((row) =>
        within(row)
          .getAllByRole("link")
          .map((link) => link.getAttribute("href")),
      ),
    ).toEqual([
      ["/notes/back"],
      ["/notes/bridge"],
      ["/new?title=Bridge%20%26%20Notes&note=shared%2Fa%26b", "/notes/related"],
      ["/new?title=New%20page&note=shared%2Fa%26b"],
    ]);
    expect(section.querySelector('[data-variant="bridge"]')?.textContent).toBe("Existing bridge");
    expect(section.querySelector('[data-variant="missing"]')?.textContent).toBe("New page");
    expect(within(section).queryByRole("heading")).toBeNull();

    render(<EditorPage id="p2" defaultNoteId="n1" />);
    await waitFor(() => expect(fetch).toHaveBeenCalledWith("/api/pages/p2/connections", undefined));
    await waitFor(() =>
      expect(within(container).queryByRole("region", { name: "つながり" })).toBeNull(),
    );
  });

  it("does not fetch connections for a pending page", async () => {
    const { render, container, fetch, client } = mount({ collab: true });
    pageOutbox.add({ id: "local", noteId: "n1", title: "Local draft", createdAt: 1 });
    render(<EditorPage id="local" defaultNoteId="n1" />);

    await within(container).findByRole("heading", { name: "Local draft" });
    const doc = await waitFor(() => {
      const mountedDoc = window.__zediApp?.doc;
      if (!mountedDoc) throw new Error("Expected the draft to mount its Y.Doc");
      return mountedDoc;
    });
    const invalidate = vi.spyOn(client, "invalidateQueries");
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    doc.getText("draft").insert(0, "[[Local topic]]");
    await vi.advanceTimersByTimeAsync(10_000);

    expect(invalidate).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
    expect(within(container).queryByRole("region", { name: "つながり" })).toBeNull();
  });

  it("refreshes once 3 seconds after a document update", async () => {
    const { doc, connectionRequests } = await mountForConnectionRefresh();
    doc.getText("links").insert(0, "[[Local page]]");

    await vi.advanceTimersByTimeAsync(2_999);
    expect(connectionRequests()).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(connectionRequests()).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(connectionRequests()).toHaveLength(2);
  });

  it("coalesces local and remote updates into one refresh 3 seconds after the last edit", async () => {
    const { doc, connectionRequests } = await mountForConnectionRefresh();
    const peer = new Y.Doc();
    peer.getText("links").insert(0, "[[Remote page]]");
    const links = doc.getText("links");
    links.insert(0, "[[First]]");
    await vi.advanceTimersByTimeAsync(1_000);
    links.insert(0, "[[Second]]");
    await vi.advanceTimersByTimeAsync(1_000);
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(peer), "remote");
    peer.destroy();

    await vi.advanceTimersByTimeAsync(2_999);
    expect(connectionRequests()).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(connectionRequests()).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(connectionRequests()).toHaveLength(2);
  });

  it("refreshes after 10 seconds of continuous edits and again after edits stop", async () => {
    const { doc, connectionRequests } = await mountForConnectionRefresh();
    const links = doc.getText("links");
    links.insert(0, "[[Topic]]");
    await vi.advanceTimersByTimeAsync(500);
    const edits = setInterval(() => links.insert(0, "A"), 1_000);

    await vi.advanceTimersByTimeAsync(9_499);
    expect(connectionRequests()).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(connectionRequests()).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(10_499);
    expect(connectionRequests()).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(connectionRequests()).toHaveLength(3);
    clearInterval(edits);
    await vi.advanceTimersByTimeAsync(2_999);
    expect(connectionRequests()).toHaveLength(3);
    await vi.advanceTimersByTimeAsync(1);
    expect(connectionRequests()).toHaveLength(4);
  });

  it.each(["unmount", "page change"])("cancels queued refreshes on %s", async (departure) => {
    const { client, doc, render, connectionRequests } = await mountForConnectionRefresh();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    doc.getText("links").insert(0, "[[Topic]]");

    render(departure === "unmount" ? null : <EditorPage id="p2" defaultNoteId="n1" />);
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    expect(doc.isDestroyed).toBe(true);
    await vi.advanceTimersByTimeAsync(10_000);

    expect(invalidate).not.toHaveBeenCalled();
    expect(connectionRequests()).toHaveLength(1);
  });

  it.each([
    { when: "during the edit", onlineDuringEdit: false, onlineAtRefresh: true },
    { when: "when the refresh is due", onlineDuringEdit: true, onlineAtRefresh: false },
  ])(
    "skips the refresh if the browser is offline $when",
    async ({ onlineDuringEdit, onlineAtRefresh }) => {
      const { client, doc, connectionRequests } = await mountForConnectionRefresh();
      const invalidate = vi.spyOn(client, "invalidateQueries");
      const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(onlineDuringEdit);
      doc.getText("links").insert(0, "[[Topic]]");
      online.mockReturnValue(onlineAtRefresh);

      await vi.advanceTimersByTimeAsync(10_000);

      expect(invalidate).not.toHaveBeenCalled();
      expect(connectionRequests()).toHaveLength(1);
    },
  );
});

describe("EditorPage images", () => {
  const withImage = async () => {
    const editor = mount({ currentPage: { ...page, role: "editor" } });
    editor.render(<EditorPage id="p1" defaultNoteId="n1" />);
    const instance = await waitFor(() => {
      const mounted = window.__zediApp?.editor;
      if (!mounted) throw new Error("Expected the editor to mount");
      return mounted;
    });
    instance.commands.setContent(
      '<p>a</p><img src="https://images.example.com/old.jpg" alt="残す"><p>b</p>',
    );
    return { ...editor, instance };
  };
  const select = (instance: NonNullable<typeof window.__zediApp>["editor"]) => {
    let pos = -1;
    instance?.state.doc.descendants((node, at) => {
      if (node.type.name === "image") pos = at;
    });
    instance?.commands.setNodeSelection(pos);
  };
  const toolbarButton = (name: string) =>
    waitFor(() => {
      const button = document.querySelector<HTMLElement>(`.image-toolbar [aria-label="${name}"]`);
      if (!button) throw new Error(`no ${name} button`);
      return button;
    });

  it("replaces the source of the selected image from the dialog and keeps its alt text", async () => {
    const { instance } = await withImage();
    select(instance);
    fireEvent.click(await toolbarButton("置き換え"));
    const dialog = await screen().findByRole("dialog");
    expect(within(dialog).getByText("画像を置き換え")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "URL" }));
    const field = await within(dialog).findByLabelText("画像の URL");
    (field as HTMLInputElement).value = "https://images.example.com/new.jpg";
    fireEvent.input(field);
    const submit = await within(dialog).findByRole("button", { name: "置き換え" });
    await waitFor(() => expect((submit as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(submit);
    await waitFor(() => expect(instance.getHTML()).toContain("https://images.example.com/new.jpg"));
    expect(instance.getHTML()).toContain('alt="残す"');
    expect(instance.getHTML()).not.toContain("old.jpg");
    expect(instance.getHTML().match(/<img/g)).toHaveLength(1);
  });

  it("only says it is offline instead of opening the dialog", async () => {
    const { instance } = await withImage();
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    select(instance);
    fireEvent.click(await toolbarButton("置き換え"));
    const status = await screen().findByText(
      "オフラインのため、画像を入れられません。オンラインに戻ってからもう一度お試しください",
    );
    expect(status.closest('[role="status"]')).not.toBeNull();
    expect(queryByRole(document.body, "dialog", { hidden: true })).toBeNull();
  });

  it("shows a drop overlay while image files are dragged over, and hides it after the drop", async () => {
    const { instance } = await withImage();
    const data = { types: ["Files"], items: [{ kind: "file", type: "image/png" }], files: [] };
    instance.view.dom.dispatchEvent(
      Object.assign(new Event("dragenter", { bubbles: true, cancelable: true }), {
        dataTransfer: data,
      }),
    );
    await screen().findByText("ドロップして画像を挿入");
    document.body.dispatchEvent(new Event("drop", { bubbles: true }));
    await waitFor(() => expect(screen().queryByText("ドロップして画像を挿入")).toBeNull());
  });
});

const start = async () => {
  const editor = mount({ currentPage: { ...page, role: "editor" } });
  editor.render(<EditorPage id="p1" defaultNoteId="n1" />);
  const instance = await waitFor(() => {
    const mounted = window.__zediApp?.editor;
    if (!mounted) throw new Error("Expected the editor to mount");
    return mounted;
  });
  instance.commands.setContent(
    '<p>a</p><img src="https://images.example.com/old.jpg" alt="残す"><p>b</p>',
  );
  return { ...editor, instance };
};

describe("EditorPage images, in detail", () => {
  const dragEnter = (instance: NonNullable<typeof window.__zediApp>["editor"]) =>
    instance?.view.dom.dispatchEvent(
      Object.assign(new Event("dragenter", { bubbles: true, cancelable: true }), {
        dataTransfer: { types: ["Files"], items: [{ kind: "file", type: "image/png" }], files: [] },
      }),
    );
  const sheet = () => document.querySelector(".editor-sheet");
  const openInsertDialog = async (instance: NonNullable<typeof window.__zediApp>["editor"]) => {
    instance?.commands.setTextSelection(1);
    instance?.commands.insertContent("/img");
    const option = await waitFor(() => {
      const found = document.querySelector<HTMLElement>(".suggestion-popup li");
      if (!found) throw new Error("no suggestion");
      return found;
    });
    fireEvent.mouseDown(option);
    return screen().findByRole("dialog");
  };

  it("shows no drop overlay until image files are dragged over", async () => {
    const { instance } = await start();
    expect(sheet()?.className).toBe("editor-sheet");
    expect(screen().queryByText("ドロップして画像を挿入")).toBeNull();
    dragEnter(instance);
    await screen().findByText("ドロップして画像を挿入");
    expect(sheet()?.className).toBe("editor-sheet dragging");
    expect(document.querySelector(".drop-overlay")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("hides the overlay when a drag ends anywhere, and also when a drop happens", async () => {
    const { instance } = await start();
    dragEnter(instance);
    await screen().findByText("ドロップして画像を挿入");
    document.body.dispatchEvent(new Event("dragend", { bubbles: true }));
    await waitFor(() => expect(screen().queryByText("ドロップして画像を挿入")).toBeNull());
    dragEnter(instance);
    await screen().findByText("ドロップして画像を挿入");
    document.body.dispatchEvent(new Event("drop", { bubbles: true }));
    await waitFor(() => expect(screen().queryByText("ドロップして画像を挿入")).toBeNull());
  });

  it("opens the insert dialog from the slash command and closes it with cancel", async () => {
    const { instance } = await start();
    const dialog = await openInsertDialog(instance);
    expect(within(dialog).getByText("画像を挿入")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "キャンセル" }));
    await waitFor(() => expect(queryByRole(document.body, "dialog", { hidden: true })).toBeNull());
  });

  it("adds a new image at the cursor, leaving the existing one alone, and closes the dialog", async () => {
    const { instance } = await start();
    const dialog = await openInsertDialog(instance);
    fireEvent.click(within(dialog).getByRole("button", { name: "URL" }));
    const field = await within(dialog).findByLabelText("画像の URL");
    (field as HTMLInputElement).value = "https://images.example.com/new.jpg";
    fireEvent.input(field);
    const submit = within(dialog).getByRole("button", { name: "挿入" }) as HTMLButtonElement;
    await waitFor(() => expect(submit.disabled).toBe(false));
    fireEvent.click(submit);
    await waitFor(() => expect(instance.getHTML()).toContain("https://images.example.com/new.jpg"));
    expect(instance.getHTML()).toContain("https://images.example.com/old.jpg");
    expect(instance.getHTML()).toContain('alt="残す"');
    await waitFor(() => expect(queryByRole(document.body, "dialog", { hidden: true })).toBeNull());
  });

  it("uploads a chosen file to the note that is open", async () => {
    const { instance } = await start();
    const opened: string[] = [];
    class FakeXhr {
      status = 201;
      responseText = JSON.stringify({ src: "/api/images/up1" });
      upload = {} as { onprogress?: unknown };
      onload: (() => void) | null = null;
      onerror = null;
      onabort = null;
      open(_method: string, url: string) {
        opened.push(url);
      }
      setRequestHeader() {}
      abort() {}
      send() {
        queueMicrotask(() => this.onload?.());
      }
    }
    vi.stubGlobal("XMLHttpRequest", FakeXhr);
    URL.createObjectURL = vi.fn(() => "blob:chosen");
    URL.revokeObjectURL = vi.fn();
    const dialog = await openInsertDialog(instance);
    const input = within(dialog).getByLabelText("画像ファイル") as HTMLInputElement;
    Object.defineProperty(input, "files", {
      value: [new File([new Uint8Array(4)], "a.png", { type: "image/png" })],
      configurable: true,
    });
    fireEvent.input(input);
    const submit = within(dialog).getByRole("button", { name: "挿入" }) as HTMLButtonElement;
    await waitFor(() => expect(submit.disabled).toBe(false));
    fireEvent.click(submit);
    await waitFor(() => expect(instance.getHTML()).toContain("/api/images/up1"));
    expect(opened).toEqual(["/api/notes/n1/images"]);
  });
});

describe("EditorPage image replacing", () => {
  const openReplaceDialog = async (instance: NonNullable<typeof window.__zediApp>["editor"]) => {
    instance?.commands.setNodeSelection(3);
    const button = await waitFor(() => {
      const found = instance?.view.dom.querySelector<HTMLElement>('button[aria-label="置き換え"]');
      if (!found) throw new Error("no replace button");
      return found;
    });
    fireEvent.click(button);
    return screen().findByRole("dialog");
  };
  const submitUrl = async (dialog: HTMLElement, url: string) => {
    fireEvent.click(within(dialog).getByRole("button", { name: "URL" }));
    const field = await within(dialog).findByLabelText("画像の URL");
    (field as HTMLInputElement).value = url;
    fireEvent.input(field);
    const submit = within(dialog).getByRole("button", { name: "置き換え" }) as HTMLButtonElement;
    await waitFor(() => expect(submit.disabled).toBe(false));
    fireEvent.click(submit);
  };
  const srcs = (instance: NonNullable<typeof window.__zediApp>["editor"]) => {
    const found: unknown[] = [];
    instance?.state.doc.descendants((node) => {
      if (node.type.name === "image") found.push(node.attrs.src);
    });
    return found;
  };

  it("replaces the right image when text was added before it while the dialog was open", async () => {
    const { instance } = await start();
    instance.commands.insertContentAt(4, {
      type: "image",
      attrs: { src: "https://images.example.com/z.jpg" },
    });
    const dialog = await openReplaceDialog(instance);
    instance.commands.insertContentAt(1, "共同編集");
    await submitUrl(dialog, "https://images.example.com/new.jpg");
    await waitFor(() =>
      expect(srcs(instance)).toEqual([
        "https://images.example.com/new.jpg",
        "https://images.example.com/z.jpg",
      ]),
    );
  });

  it("changes nothing and says so when the image was deleted while the dialog was open", async () => {
    const { instance } = await start();
    const dialog = await openReplaceDialog(instance);
    instance.commands.deleteRange({ from: 3, to: 4 });
    await submitUrl(dialog, "https://images.example.com/new.jpg");
    await screen().findByText("置き換える画像が見つかりませんでした");
    expect(srcs(instance)).toEqual([]);
    await waitFor(() => expect(queryByRole(document.body, "dialog", { hidden: true })).toBeNull());
  });
});

const screen = () => within(document.body);
