// @vitest-environment happy-dom
import { QueryClient } from "@tanstack/query-core";
import {
  findByRole,
  findByTestId,
  findByText,
  fireEvent,
  getAllByRole,
  getByRole,
  queryByRole,
  waitFor,
} from "@testing-library/dom";
import { render } from "hono/jsx/dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PageListResponse } from "../../shared/types";
import { fetchPageList, fetchPinnedPages, fetchTags } from "../api";
import { QueryClientContext } from "../lib/query";
import { pageOutbox } from "../offline";
import { router, useRoute } from "../routing";
import { NotesPage } from "./NotesPage";

vi.mock("../api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api")>()),
  fetchPageList: vi.fn(),
  fetchPinnedPages: vi.fn(),
  fetchTags: vi.fn(),
}));

const listPage = (titles: string[], nextCursor: string | null): PageListResponse => ({
  items: titles.map((title) => ({ id: title, title, preview: "", updatedAt: 0 })),
  nextCursor,
  total: 4,
  role: "owner",
});

const mounted: HTMLDivElement[] = [];

function mount({
  role = "owner",
  onShare = vi.fn(),
  onCreate = vi.fn(),
}: { role?: "owner" | "viewer"; onShare?: () => void; onCreate?: () => void } = {}) {
  const container = document.createElement("div");
  mounted.push(container);
  document.body.append(container);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  function RoutedNotes() {
    useRoute();
    const tag = new URLSearchParams(location.search).get("tag") ?? undefined;
    return (
      <NotesPage
        noteId="n1"
        note={{ id: "n1", title: "調査ノート", visibility: "unlisted", role }}
        tag={tag}
        onShare={onShare}
        onCreate={onCreate}
      />
    );
  }
  render(
    <QueryClientContext.Provider value={client}>
      <RoutedNotes />
    </QueryClientContext.Provider>,
    container,
  );
  return container;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("IntersectionObserver", undefined);
  vi.mocked(fetchPinnedPages).mockResolvedValue({ items: [] });
  vi.mocked(fetchTags).mockResolvedValue({ items: [] });
  router.navigate("/notes", { replace: true });
});

afterEach(() => {
  for (const container of mounted.splice(0)) {
    render(<></>, container);
    container.remove();
  }
  pageOutbox.clear();
  vi.unstubAllGlobals();
});

/** Home views and pagination. / ノートの表示とページ送り。 */
describe("NotesPage", () => {
  it("keeps the loaded rows when a later page fails, and retries that page", async () => {
    vi.mocked(fetchPageList)
      .mockResolvedValueOnce(listPage(["first", "second"], "c1"))
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(listPage(["third", "fourth"], null));
    const container = mount();

    fireEvent.click(await findByRole(container, "button", { name: "続きを読み込む" }));

    const retry = await findByRole(container, "button", { name: "続きを再読み込み" });
    expect(container.textContent).toContain("first");
    expect(container.textContent).toContain("second");
    expect(getByRole(container, "alert").textContent).toContain("続きを読み込めませんでした");

    fireEvent.click(retry);

    expect(await findByText(container, "third")).toBeTruthy();
    await waitFor(() => expect(fetchPageList).toHaveBeenLastCalledWith("n1", "c1"));
  });

  it("offers a retry when the first page fails", async () => {
    vi.mocked(fetchPageList)
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(listPage(["first"], null));
    const container = mount();

    fireEvent.click(await findByRole(container, "button", { name: "再読み込み" }));

    expect(await findByText(container, "first")).toBeTruthy();
  });

  it("uses a visible sentinel to load the next page when supported", async () => {
    const callbacks: IntersectionObserverCallback[] = [];
    const observe = vi.fn();
    const disconnect = vi.fn();
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(callback: IntersectionObserverCallback) {
          callbacks.push(callback);
        }
        observe = observe;
        disconnect = disconnect;
      },
    );
    vi.mocked(fetchPageList)
      .mockResolvedValueOnce(listPage(["first"], "c1"))
      .mockResolvedValueOnce(listPage(["second"], null));
    const container = mount();
    const sentinel = await findByTestId(container, "pages-sentinel");
    await waitFor(() => expect(observe).toHaveBeenCalledWith(sentinel));
    expect(queryByRole(container, "button", { name: "続きを読み込む" })).toBeNull();

    const intersect = callbacks.at(-1);
    if (!intersect) throw new Error("Expected the page list to register an intersection observer");
    intersect([{ isIntersecting: false } as IntersectionObserverEntry], {} as IntersectionObserver);
    expect(fetchPageList).toHaveBeenCalledTimes(1);
    intersect([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);
    expect(await findByText(container, "second")).toBeTruthy();
    await waitFor(() => expect(disconnect).toHaveBeenCalled());
  });

  it("renders note metadata and preserves pending, pinned, and regular order in both views", async () => {
    const onShare = vi.fn();
    const pinned = {
      id: "pinned",
      title: "Pinned",
      preview: "",
      updatedAt: 0,
      pinned: true,
      thumbnailUrl: "/example.png",
    };
    vi.mocked(fetchPinnedPages).mockResolvedValue({ items: [pinned] });
    vi.mocked(fetchPageList).mockResolvedValue({
      ...listPage(["Regular"], null),
      items: [
        { id: "regular", title: "Regular", preview: "[[about]] #docs", updatedAt: 0 },
        pinned,
      ],
      total: 1234,
    });
    pageOutbox.add({ id: "pending", title: "Pending", noteId: "n1", createdAt: 0 });
    pageOutbox.add({ id: "other", title: "Other", noteId: "n2", createdAt: 0 });
    const container = mount({ onShare });
    expect(await findByRole(container, "heading", { name: "調査ノート" })).toBeTruthy();
    expect(await findByText(container, "限定公開")).toBeTruthy();
    fireEvent.click(getByRole(container, "button", { name: "共有" }));
    expect(onShare).toHaveBeenCalledOnce();

    const hrefs = () => getAllByRole(container, "link").map((link) => link.getAttribute("href"));
    await waitFor(() =>
      expect(hrefs()).toEqual(["/notes/pending", "/notes/pinned", "/notes/regular"]),
    );
    expect((await findByTestId(container, "page-count")).textContent).toBe(
      `${(1235).toLocaleString()} ページ`,
    );
    expect(getByRole(container, "img", { name: "この端末だけに保存" })).toBeTruthy();
    expect(getByRole(container, "img", { name: "ピン留め" })).toBeTruthy();
    expect(container.querySelector('img[src="/example.png"]')).toBeTruthy();
    expect(await findByText(container, "about")).toBeTruthy();

    fireEvent.click(getByRole(container, "button", { name: "リスト" }));
    await waitFor(() => expect(container.querySelector(".z-card-grid")).toBeNull());
    expect(hrefs()).toEqual(["/notes/pending", "/notes/pinned", "/notes/regular"]);
    expect(container.querySelectorAll("time")).toHaveLength(3);
  });

  it("counts a page once while it is in both the outbox and the server list", async () => {
    pageOutbox.add({ id: "Overlapping", title: "Overlapping", noteId: "n1", createdAt: 0 });
    vi.mocked(fetchPageList).mockResolvedValue({
      ...listPage(["Overlapping"], null),
      total: 1,
    });
    const container = mount();

    await waitFor(() => expect(fetchPageList).toHaveBeenCalled());
    await waitFor(() => {
      expect(getAllByRole(container, "link")).toHaveLength(1);
      expect(getByRole(container, "img", { name: "この端末だけに保存" })).toBeTruthy();
      expect(container.querySelector('[data-testid="page-count"]')?.textContent).toBe("1 ページ");
      expect(queryByRole(container, "status")).toBeNull();
      expect(container.textContent).not.toContain("読み込み中");
    });
  });

  it("uses the query tag on entry, sends the selected key, and omits the pinned row when filtering", async () => {
    router.navigate("/notes?tag=docs", { replace: true });
    vi.mocked(fetchTags).mockResolvedValue({ items: [{ key: "docs", tag: "Docs", count: 7 }] });
    vi.mocked(fetchPageList).mockResolvedValue(listPage(["Result"], null));
    pageOutbox.add({ id: "pending", title: "Pending", noteId: "n1", createdAt: 0 });
    const container = mount();

    expect(
      (await findByRole(container, "button", { name: /Docs.*7/ })).getAttribute("aria-pressed"),
    ).toBe("true");
    await findByText(container, "Result");
    expect(fetchPageList).toHaveBeenLastCalledWith("n1", null, "docs");
    expect(fetchPinnedPages).not.toHaveBeenCalled();
    expect(getAllByRole(container, "link").map((link) => link.getAttribute("href"))).toEqual([
      "/notes/Result",
    ]);
    expect((await findByTestId(container, "page-count")).textContent).toBe("4 ページ");

    fireEvent.click(getByRole(container, "button", { name: "すべて" }));
    expect(location.search).toBe("");
    await waitFor(() => expect(fetchPinnedPages).toHaveBeenCalledWith("n1"));
    fireEvent.click(getByRole(container, "button", { name: /Docs.*7/ }));
    expect(location.search).toBe("?tag=docs");
  });

  it("shows the empty-state creation action only to editors and owners", async () => {
    const onCreate = vi.fn();
    vi.mocked(fetchPageList).mockResolvedValue({ ...listPage([], null), total: 0 });
    const owner = mount({ onCreate });
    fireEvent.click(await findByRole(owner, "button", { name: "新規ページ" }));
    expect(onCreate).toHaveBeenCalledOnce();

    vi.mocked(fetchPageList).mockResolvedValue({ ...listPage([], null), total: 0, role: "viewer" });
    const viewer = mount({ role: "viewer" });
    await findByText(viewer, "ページはまだありません。");
    expect(queryByRole(viewer, "button", { name: "新規ページ" })).toBeNull();
    expect(queryByRole(viewer, "button", { name: "共有" })).toBeNull();
  });
});

it("shows the tag empty state when only an unsynced page exists", async () => {
  router.navigate("/notes?tag=docs", { replace: true });
  vi.mocked(fetchPageList).mockResolvedValue({ ...listPage([], null), total: 0 });
  pageOutbox.add({ id: "pending", title: "Pending", noteId: "n1", createdAt: 0 });
  const container = mount();

  expect((await findByTestId(container, "page-count")).textContent).toBe("0 ページ");
  await findByText(container, "このタグのページはまだありません。");
  expect(queryByRole(container, "link")).toBeNull();
});
