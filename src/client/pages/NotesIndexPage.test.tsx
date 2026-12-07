// @vitest-environment happy-dom
import { QueryClient } from "@tanstack/query-core";
import {
  findByRole,
  findByText,
  fireEvent,
  getAllByRole,
  getByRole,
  getByText,
  queryByRole,
  waitFor,
  within,
} from "@testing-library/dom";
import { flushSync, render } from "hono/jsx/dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NoteSummary } from "../../shared/types";
import { deleteNote, fetchNotes, removeMember, updateNote } from "../api";
import { QueryClientContext } from "../lib/query";
import { NotesIndexPage } from "./NotesIndexPage";

vi.mock("../api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api")>()),
  fetchNotes: vi.fn(),
  deleteNote: vi.fn(),
  updateNote: vi.fn(),
  removeMember: vi.fn(),
}));

const note = (
  overrides: Partial<NoteSummary> & Pick<NoteSummary, "id" | "title">,
): NoteSummary => ({
  role: "owner",
  visibility: "private",
  pageCount: 0,
  isDefault: false,
  color: null,
  ownerName: "葵",
  ...overrides,
});
const items = [
  note({ id: "d", title: "マイノート", pageCount: 2, isDefault: true, color: 2 }),
  note({ id: "r", title: "研究ノート", pageCount: 12, visibility: "unlisted", color: 1 }),
  note({ id: "s", title: "チーム定例", role: "editor", ownerName: "山田", color: null }),
  note({ id: "v", title: "読書会", role: "viewer", ownerName: "佐藤", color: 4 }),
];

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(fetchNotes).mockResolvedValue({ items });
});
afterEach(() => document.body.replaceChildren());

async function mount(current = "d") {
  const root = document.createElement("div");
  document.body.append(root);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const handlers = { onCreate: vi.fn(), onShare: vi.fn(), onRemoved: vi.fn() };
  render(
    <QueryClientContext.Provider value={client}>
      <NotesIndexPage userId="u1" currentNoteId={current} {...handlers} />
    </QueryClientContext.Provider>,
    root,
  );
  await findByRole(root, "heading", { name: "ノート" });
  await findByText(root, "研究ノート");
  return { root, client, ...handlers };
}

async function openMenu(root: HTMLElement, title: string) {
  const card = getByText(root, title).closest("li") as HTMLElement;
  fireEvent.click(getByRole(card, "button", { name: `${title}の操作` }));
  return findByRole(card, "menu");
}

describe("NotesIndexPage", () => {
  it("counts own and shared notes and splits them into sections", async () => {
    const { root } = await mount();
    expect(root.textContent).toContain("自分のノート 2 ・ 共有されたノート 2");
    const own = getByRole(root, "list", { name: "自分のノート" });
    expect(
      within(own)
        .getAllByRole("link")
        .map((a) => a.getAttribute("href")),
    ).toEqual(["/notes", "/n/r"]);
    const shared = getByRole(root, "list", { name: "共有されたノート" });
    expect(
      within(shared)
        .getAllByRole("link")
        .map((a) => a.getAttribute("href")),
    ).toEqual(["/n/s", "/n/v"]);
  });

  it("links a shared default note to its own page, not to the user's default note", async () => {
    vi.mocked(fetchNotes).mockResolvedValue({
      items: [
        ...items,
        note({ id: "x", title: "他人の既定", role: "viewer", ownerName: "佐藤", isDefault: true }),
      ],
    });
    const { root } = await mount();
    expect(getByRole(root, "link", { name: /他人の既定/ }).getAttribute("href")).toBe("/n/x");
    expect(getByRole(root, "link", { name: /マイノート/ }).getAttribute("href")).toBe("/notes");
  });

  it("marks the note being viewed and shows pages and visibility", async () => {
    const { root } = await mount("r");
    const current = getByRole(root, "link", { name: /研究ノート/ });
    expect(current.getAttribute("aria-current")).toBe("page");
    expect(within(current).getByText("表示中")).toBeTruthy();
    expect(within(current).getByText("12 ページ")).toBeTruthy();
    expect(within(current).getByText("限定公開")).toBeTruthy();
    expect(getByRole(root, "link", { name: /マイノート/ }).getAttribute("aria-current")).toBeNull();
  });

  it("shows the chosen color, falling back to the derived one", async () => {
    const { root } = await mount();
    const swatch = (title: string) =>
      getByRole(root, "link", { name: new RegExp(title) }).querySelector(
        ".note-swatch",
      ) as HTMLElement;
    expect(swatch("研究ノート").style.backgroundColor).toBe("var(--person-1)");
    expect(swatch("読書会").style.backgroundColor).toBe("var(--person-4)");
    expect(swatch("チーム定例").style.backgroundColor).toMatch(/^var\(--person-[1-4]\)$/);
    expect(swatch("研究ノート").textContent).toBe("研");
  });

  it("shows the owner and the role of shared notes", async () => {
    const { root } = await mount();
    const editor = getByRole(root, "link", { name: /チーム定例/ });
    expect(within(editor).getByText("山田")).toBeTruthy();
    expect(within(editor).getByText("編集者")).toBeTruthy();
    expect(within(getByRole(root, "link", { name: /読書会/ })).getByText("閲覧者")).toBeTruthy();
  });

  it("creates a note from the header button and from the dashed card", async () => {
    const { root, onCreate } = await mount();
    const buttons = getAllByRole(root, "button", { name: /新しいノート/ });
    expect(buttons).toHaveLength(2);
    for (const button of buttons) fireEvent.click(button);
    expect(onCreate).toHaveBeenCalledTimes(2);
  });
});

describe("NotesIndexPage actions", () => {
  it("offers rename, share and delete for owned notes", async () => {
    const { root, onShare } = await mount();
    const menu = await openMenu(root, "研究ノート");
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((item) => item.textContent),
    ).toEqual(["名前と色を変更", "共有", "ノートを削除…"]);
    fireEvent.click(within(menu).getByRole("menuitem", { name: "共有" }));
    expect(onShare).toHaveBeenCalledWith("r");
    await waitFor(() => expect(queryByRole(root, "menu")).toBeNull());
  });

  it("renames and recolors through the dialog, then reloads the list", async () => {
    vi.mocked(updateNote).mockResolvedValue();
    const { root } = await mount();
    fireEvent.click(
      within(await openMenu(root, "研究ノート")).getByRole("menuitem", { name: "名前と色を変更" }),
    );
    const dialog = await findByRole(document.body, "dialog", { name: "ノートの名前と色" });
    const input = getByRole(dialog, "textbox", { name: "ノート名" }) as HTMLInputElement;
    expect(input.value).toBe("研究ノート");
    input.value = "研究所";
    flushSync(() => fireEvent.input(input));
    flushSync(() => fireEvent.click(getByRole(dialog, "radio", { name: "紫" })));
    fireEvent.click(getByRole(dialog, "button", { name: "保存" }));
    await waitFor(() =>
      expect(updateNote).toHaveBeenCalledWith("r", { title: "研究所", color: 4 }),
    );
    await waitFor(() => expect(fetchNotes).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(queryByRole(document.body, "dialog")).toBeNull());
  });

  it("does not allow deleting the default note and says why", async () => {
    const { root } = await mount();
    const menu = await openMenu(root, "マイノート");
    const remove = within(menu).getByRole("menuitem", { name: /ノートを削除/ });
    expect(remove.getAttribute("aria-disabled")).toBe("true");
    expect(within(menu).getByText("既定のノートは削除できません")).toBeTruthy();
    fireEvent.click(remove);
    expect(queryByRole(document.body, "alertdialog")).toBeNull();
    expect(queryByRole(document.body, "dialog")).toBeNull();
  });

  it("deletes after the name is typed, reloads the list and reports the removal", async () => {
    vi.mocked(deleteNote).mockResolvedValue();
    const { root, onRemoved } = await mount();
    fireEvent.click(
      within(await openMenu(root, "研究ノート")).getByRole("menuitem", { name: /ノートを削除/ }),
    );
    const dialog = await findByRole(document.body, "dialog", {
      name: "「研究ノート」を削除しますか？",
    });
    expect(getByText(dialog, "ノートの中の 12 ページも一緒に削除されます")).toBeTruthy();
    const input = getByRole(dialog, "textbox") as HTMLInputElement;
    input.value = "研究ノート";
    flushSync(() => fireEvent.input(input));
    fireEvent.click(getByRole(dialog, "button", { name: "削除する" }));
    await waitFor(() => expect(deleteNote).toHaveBeenCalledWith("r"));
    await waitFor(() => expect(onRemoved).toHaveBeenCalledWith("r"));
    await waitFor(() => expect(fetchNotes).toHaveBeenCalledTimes(2));
  });

  it("only lets you leave a shared note, after a confirmation", async () => {
    vi.mocked(removeMember).mockResolvedValue();
    const { root, onRemoved } = await mount();
    const menu = await openMenu(root, "チーム定例");
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((item) => item.textContent),
    ).toEqual(["ノートから抜ける"]);
    fireEvent.click(within(menu).getByRole("menuitem"));
    const dialog = await findByRole(document.body, "dialog", {
      name: "「チーム定例」から抜けますか？",
    });
    expect(removeMember).not.toHaveBeenCalled();
    fireEvent.click(getByRole(dialog, "button", { name: "抜ける" }));
    await waitFor(() => expect(removeMember).toHaveBeenCalledWith("s", "u1"));
    await waitFor(() => expect(onRemoved).toHaveBeenCalledWith("s"));
  });

  it("keeps the dialog open and shows an error when leaving fails", async () => {
    vi.mocked(removeMember).mockRejectedValue(new Error("x"));
    const { root, onRemoved } = await mount();
    fireEvent.click(within(await openMenu(root, "読書会")).getByRole("menuitem"));
    const dialog = await findByRole(document.body, "dialog");
    fireEvent.click(getByRole(dialog, "button", { name: "抜ける" }));
    await findByRole(dialog, "alert");
    expect(onRemoved).not.toHaveBeenCalled();
  });

  it("hides the shared section when nothing is shared", async () => {
    vi.mocked(fetchNotes).mockResolvedValue({ items: items.slice(0, 2) });
    const { root } = await mount();
    expect(root.textContent).toContain("自分のノート 2 ・ 共有されたノート 0");
    expect(queryByRole(root, "list", { name: "共有されたノート" })).toBeNull();
  });

  it("offers a retry when the list cannot be loaded", async () => {
    vi.mocked(fetchNotes).mockRejectedValueOnce(new Error("x")).mockResolvedValue({ items });
    const root = document.createElement("div");
    document.body.append(root);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientContext.Provider value={client}>
        <NotesIndexPage
          userId="u1"
          currentNoteId="d"
          onCreate={vi.fn()}
          onShare={vi.fn()}
          onRemoved={vi.fn()}
        />
      </QueryClientContext.Provider>,
      root,
    );
    fireEvent.click(await findByRole(root, "button", { name: "再読み込み" }));
    await findByText(root, "研究ノート");
  });
});

describe("NotesIndexPage details", () => {
  it("shows the hint only when deletion is unavailable", async () => {
    const { root } = await mount();
    const menu = await openMenu(root, "研究ノート");
    expect(within(menu).queryByText("既定のノートは削除できません")).toBeNull();
  });

  it("names the menu and reports whether it is expanded", async () => {
    const { root } = await mount();
    const trigger = getByRole(root, "button", { name: "研究ノートの操作" });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    const menu = await openMenu(root, "研究ノート");
    expect(menu.getAttribute("aria-label")).toBe("研究ノートの操作");
    await waitFor(() => expect(trigger.getAttribute("aria-expanded")).toBe("true"));
  });

  it.each([
    ["private", "非公開"],
    ["unlisted", "限定公開"],
    ["public", "公開"],
  ] as const)("labels a %s note as %s", async (visibility, label) => {
    vi.mocked(fetchNotes).mockResolvedValue({
      items: [note({ id: "x", title: "試験", visibility })],
    });
    const root = document.createElement("div");
    document.body.append(root);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientContext.Provider value={client}>
        <NotesIndexPage
          userId="u1"
          currentNoteId="d"
          onCreate={vi.fn()}
          onShare={vi.fn()}
          onRemoved={vi.fn()}
        />
      </QueryClientContext.Provider>,
      root,
    );
    const card = await findByRole(root, "link", { name: /試験/ });
    expect(within(card).getByText(label).textContent).toBe(label);
  });

  it("offers the dashed new-note card only among the own notes", async () => {
    const { root } = await mount();
    const shared = getByRole(root, "list", { name: "共有されたノート" });
    expect(within(shared).queryByRole("button", { name: /新しいノート/ })).toBeNull();
    const own = getByRole(root, "list", { name: "自分のノート" });
    expect(within(own).getByRole("button", { name: /新しいノート/ })).toBeTruthy();
  });

  it("shows a loading message until the list arrives, and no error then", async () => {
    vi.mocked(fetchNotes).mockReturnValue(new Promise(() => {}));
    const root = document.createElement("div");
    document.body.append(root);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientContext.Provider value={client}>
        <NotesIndexPage
          userId="u1"
          currentNoteId="d"
          onCreate={vi.fn()}
          onShare={vi.fn()}
          onRemoved={vi.fn()}
        />
      </QueryClientContext.Provider>,
      root,
    );
    await findByText(root, "読み込み中…");
    expect(queryByRole(root, "alert")).toBeNull();
    expect(queryByRole(root, "list", { name: "自分のノート" })).toBeNull();
  });

  it("does not show the loading message or the error once loaded", async () => {
    const { root } = await mount();
    expect(root.textContent).not.toContain("読み込み中…");
    expect(queryByRole(root, "alert")).toBeNull();
  });

  it("keeps showing the notes when a reload fails", async () => {
    const { root, client } = await mount();
    vi.mocked(fetchNotes).mockRejectedValue(new Error("x"));
    await client.invalidateQueries({ queryKey: ["notes"], exact: true });
    expect(root.textContent).toContain("研究ノート");
    expect(queryByRole(root, "alert")).toBeNull();
  });

  it("forgets the deleted note's detail and closes the dialog", async () => {
    vi.mocked(deleteNote).mockResolvedValue();
    const { root, client } = await mount();
    client.setQueryData(["note", "r"], { id: "r" });
    client.setQueryData(["note", "d"], { id: "d" });
    fireEvent.click(
      within(await openMenu(root, "研究ノート")).getByRole("menuitem", { name: /ノートを削除/ }),
    );
    const dialog = await findByRole(document.body, "dialog");
    const input = getByRole(dialog, "textbox") as HTMLInputElement;
    input.value = "研究ノート";
    flushSync(() => fireEvent.input(input));
    fireEvent.click(getByRole(dialog, "button", { name: "削除する" }));
    await waitFor(() => expect(queryByRole(document.body, "dialog")).toBeNull());
    expect(client.getQueryData(["note", "r"])).toBeUndefined();
    expect(client.getQueryData(["note", "d"])).toEqual({ id: "d" });
  });

  it("marks the renamed note's detail as stale so it is read again", async () => {
    vi.mocked(updateNote).mockResolvedValue();
    const { root, client } = await mount();
    client.setQueryData(["note", "r"], { id: "r" });
    client.setQueryData(["note", "d"], { id: "d" });
    fireEvent.click(
      within(await openMenu(root, "研究ノート")).getByRole("menuitem", { name: "名前と色を変更" }),
    );
    const dialog = await findByRole(document.body, "dialog", { name: "ノートの名前と色" });
    fireEvent.click(getByRole(dialog, "button", { name: "保存" }));
    await waitFor(() => expect(client.getQueryState(["note", "r"])?.isInvalidated).toBe(true));
    expect(client.getQueryState(["note", "d"])?.isInvalidated).toBe(false);
  });
});

describe("NotesIndexPage after a removal", () => {
  it.each([
    ["deleted", "研究ノート", "delete"],
    ["left", "チーム定例", "leave"],
  ])("drops the %s card even when the reload afterwards fails", async (_label, title, kind) => {
    vi.mocked(deleteNote).mockResolvedValue();
    vi.mocked(removeMember).mockResolvedValue();
    const { root } = await mount();
    fireEvent.click(
      within(await openMenu(root, title)).getByRole("menuitem", {
        name: kind === "delete" ? /ノートを削除/ : /ノートから抜ける/,
      }),
    );
    const dialog = await findByRole(document.body, "dialog");
    if (kind === "delete") {
      const input = getByRole(dialog, "textbox") as HTMLInputElement;
      input.value = title;
      flushSync(() => fireEvent.input(input));
    }
    vi.mocked(fetchNotes).mockRejectedValue(new Error("x"));
    fireEvent.click(
      getByRole(dialog, "button", { name: kind === "delete" ? "削除する" : "抜ける" }),
    );
    await waitFor(() => expect(queryByRole(document.body, "dialog")).toBeNull());
    await waitFor(() => expect(fetchNotes).toHaveBeenCalledTimes(2));
    expect(root.textContent).not.toContain(title);
    expect(root.textContent).toContain("マイノート");
  });

  it("keeps the card when the deletion itself fails", async () => {
    vi.mocked(deleteNote).mockRejectedValue(new Error("x"));
    const { root, client } = await mount();
    fireEvent.click(
      within(await openMenu(root, "研究ノート")).getByRole("menuitem", { name: /ノートを削除/ }),
    );
    const dialog = await findByRole(document.body, "dialog");
    const input = getByRole(dialog, "textbox") as HTMLInputElement;
    input.value = "研究ノート";
    flushSync(() => fireEvent.input(input));
    fireEvent.click(getByRole(dialog, "button", { name: "削除する" }));
    await findByRole(dialog, "alert");
    expect(
      (client.getQueryData(["notes"]) as { items: { id: string }[] }).items.map(({ id }) => id),
    ).toContain("r");
  });
});
