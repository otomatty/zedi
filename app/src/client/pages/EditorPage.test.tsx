// @vitest-environment happy-dom
import { QueryClient } from "@tanstack/query-core";
import { fireEvent, getByRole, queryByRole, waitFor, within } from "@testing-library/dom";
import type { Child } from "hono/jsx/dom";
import { createRoot } from "hono/jsx/dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Awareness } from "y-protocols/awareness";
import * as Y from "yjs";
import type { ConnectionsResponse, PageDetail } from "../../shared/types";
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
  missing: [{ title: "New page", usedBy: 1 }],
};

function mount({
  currentPage = page,
  currentConnections = connections,
  patchStatus = 204,
  collab = false,
}: {
  currentPage?: PageDetail;
  currentConnections?: ConnectionsResponse;
  patchStatus?: number;
  collab?: boolean;
} = {}) {
  history.replaceState(null, "", collab ? "/notes/p1?caret=0" : "/notes/p1?collab=0");
  const fetch = vi.fn(async (path: string, init?: RequestInit) => {
    if (init?.method === "PATCH") return new Response(null, { status: patchStatus });
    if (path.endsWith("/connections")) {
      return Response.json(
        path.includes("/p1/") ? currentConnections : { backlinks: [], groups: [], missing: [] },
      );
    }
    return Response.json({ ...currentPage, id: path.split("/").at(-1) });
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

/** Page editor and collaboration controls. / ページ編集と共同編集の操作。 */
describe("EditorPage", () => {
  it("keeps a viewer read-only when the page is opened without collaboration (?collab=0)", async () => {
    const { render, header } = mount();
    render(<EditorPage id="p1" defaultNoteId="n1" headerActions={header} />);

    await waitFor(() => expect(window.__zediApp?.editor).toBeDefined());
    expect(window.__zediApp?.editor?.isEditable).toBe(false);
    const status = within(header).getByTestId("sync-status");
    expect(status.textContent).toContain("閲覧のみ");
    expect(status.getAttribute("data-status")).toBe("synced");
    expect(queryByRole(header, "button", { name: "ピン留め" })).toBeNull();
    expect(queryByRole(header, "button", { name: "共有" })).toBeNull();
  });

  it("publishes the signed-in identity and renders room awareness with carets turned off", async () => {
    const { render, header } = mount({ collab: true });
    const user = { id: "u1", name: "葵", email: "aoi@example.com" };
    render(<EditorPage id="p1" defaultNoteId="n1" headerActions={header} user={user} />);

    await within(header).findByRole("img", { name: "葵" });
    const awareness = room.awareness;
    if (!awareness) throw new Error("Expected the editor to initialize room awareness");
    expect(awareness.getLocalState()?.user).toEqual({
      name: "葵",
      color: expect.stringMatching(/^#[0-9a-f]{6}$/i),
    });
    const peer = { name: "直樹", color: "#0f7c8c" };
    awareness.getStates().set(2, { user: peer });
    awareness.emit("change", [{ added: [2], updated: [], removed: [] }, "remote"]);
    await within(header).findByRole("img", { name: "直樹" });

    awareness.getStates().delete(2);
    awareness.emit("change", [{ added: [], updated: [], removed: [2] }, "remote"]);
    await waitFor(() => expect(queryByRole(header, "img", { name: "直樹" })).toBeNull());
  });

  it("shows each distinct name and color pair once in awareness order", async () => {
    const { render, header } = mount({ collab: true });
    const user = { id: "u1", name: "葵", email: "aoi@example.com" };
    render(<EditorPage id="p1" defaultNoteId="n1" headerActions={header} user={user} />);

    await within(header).findByRole("img", { name: "葵" });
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

/** Connections refresh while editing. / 編集時のつながりの再取得。 */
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
