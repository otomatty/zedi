import type { JSX } from "hono/jsx/dom/jsx-runtime";
import { useEffect, useMemo, useRef, useState } from "hono/jsx/dom";
import type { PageListItem, PageListResponse } from "../../shared/types";
import { fetchPageList, fetchPinnedPages, fetchTags, type NoteDetail } from "../api";
import { parseExcerpt } from "../lib/excerpt";
import { useInfiniteQuery } from "../lib/infiniteQuery";
import { useQuery } from "../lib/query";
import { pendingPageDetail, usePendingPages } from "../offline";
import { router } from "../routing";
import { Button } from "../ui/Button";
import { CardGrid, CardGridItem } from "../ui/CardGrid";
import { Chip } from "../ui/Chip";
import { Icon } from "../ui/Icon";
import { PageCard } from "../ui/PageCard";
import { ToggleGroup } from "../ui/ToggleGroup";
import "./NotesPage.css";

const dateFormat = new Intl.DateTimeFormat("ja-JP", { dateStyle: "medium", timeStyle: "short" });
const visibilityLabels = { private: "非公開", unlisted: "限定公開", public: "公開" } as const;
type HomePage = PageListItem & { pending?: boolean };

function selectTag(tag?: string) {
  const url = new URL(location.href);
  if (tag) url.searchParams.set("tag", tag);
  else url.searchParams.delete("tag");
  router.navigate(url.pathname + url.search);
}

function PagesList({ items }: { items: HomePage[] }) {
  return (
    <ul class="notes-list" role="list" aria-label="ページ">
      {items.map((page) => (
        <li key={page.id}>
          <a href={`/notes/${encodeURIComponent(page.id)}`} class="notes-list-row">
            <span class="notes-list-content">
              <span class="notes-list-title">
                {page.title}
                {page.pending && <small class="notes-list-pending">未同期</small>}
                {page.pinned && (
                  <span role="img" aria-label="ピン留め">
                    <Icon name="pin" size={14} />
                  </span>
                )}
              </span>
              {page.preview && (
                <span class="notes-list-excerpt">
                  {parseExcerpt(page.preview)
                    .map((segment) => segment.text)
                    .join("")}
                </span>
              )}
            </span>
            <time dateTime={new Date(page.updatedAt).toISOString()}>
              {dateFormat.format(page.updatedAt)}
            </time>
          </a>
        </li>
      ))}
    </ul>
  );
}

interface NotesPageProps {
  noteId: string;
  note?: NoteDetail;
  tag?: string;
  onShare?: () => void;
  onCreate?: () => void;
}

/** Shows the pages of a note in cards or rows. / ノート内のページをカードまたはリストで表示する。 */
export function NotesPage({ noteId, note, tag, onShare, onCreate }: NotesPageProps): JSX.Element {
  const [view, setView] = useState<"grid" | "list">("grid");
  const sentinel = useRef<HTMLDivElement>(null);
  const allPending = usePendingPages();
  const list = useInfiniteQuery<PageListResponse, string | null>({
    queryKey: tag ? ["pages", noteId, tag] : ["pages", noteId],
    initialPageParam: null,
    queryFn: ({ pageParam }) =>
      tag ? fetchPageList(noteId, pageParam, tag) : fetchPageList(noteId, pageParam),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const tags = useQuery({ queryKey: ["tags", noteId], queryFn: () => fetchTags(noteId) });
  const pinned = useQuery({
    queryKey: ["pinned", noteId],
    queryFn: () => fetchPinnedPages(noteId),
    enabled: !tag,
  });
  const { items, pendingCount } = useMemo(() => {
    const pending = (tag ? [] : allPending)
      .filter((page) => page.noteId === noteId)
      .map((page) => ({ ...pendingPageDetail(page), pending: true }));
    const serverItems = [
      ...(tag ? [] : (pinned.data?.items ?? [])),
      ...(list.data?.pages.flatMap((page) => page.items) ?? []),
    ];
    const serverIds = new Set(serverItems.map((page) => page.id));
    const seen = new Set<string>();
    const ordered: HomePage[] = [...pending, ...serverItems];
    const items = ordered.filter((page) => {
      if (seen.has(page.id)) return false;
      seen.add(page.id);
      return true;
    });
    return { items, pendingCount: pending.filter((page) => !serverIds.has(page.id)).length };
  }, [allPending, noteId, tag, pinned.data, list.data]);

  const firstPage = list.data?.pages[0];
  const role = firstPage?.role ?? note?.role;
  const pageCount = firstPage ? firstPage.total + pendingCount : items.length;
  const firstPageError = list.isError && !list.data;
  const { hasNextPage, isFetching, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = list;
  const automaticPagination = typeof IntersectionObserver !== "undefined";
  const loadNext = () => void fetchNextPage({ cancelRefetch: false });

  useEffect(() => {
    const element = sentinel.current;
    if (!automaticPagination || !element || !hasNextPage || isFetching || isFetchNextPageError) {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          void fetchNextPage({ cancelRefetch: false });
        }
      },
      { rootMargin: "0px 0px 320px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [
    automaticPagination,
    hasNextPage,
    isFetching,
    isFetchNextPageError,
    fetchNextPage,
    noteId,
    tag,
  ]);

  useEffect(() => {
    if (list.isSuccess && performance.getEntriesByName("notes:first-render").length === 0) {
      const frame = requestAnimationFrame(() => performance.mark("notes:first-render"));
      return () => cancelAnimationFrame(frame);
    }
  }, [list.isSuccess]);

  return (
    <section class="notes-home">
      <header class="notes-home-header">
        <div>
          <h1>{note?.title ?? "ノート"}</h1>
          <div class="notes-home-meta">
            {(firstPage || items.length > 0) && (
              <span data-testid="page-count">{pageCount.toLocaleString()} ページ</span>
            )}
            {note && <span>{visibilityLabels[note.visibility]}</span>}
            {role === "owner" && onShare && (
              <Button size="sm" icon="share" onClick={onShare}>
                共有
              </Button>
            )}
          </div>
        </div>
        <ToggleGroup
          label="ページの表示方法"
          value={view}
          options={[
            { value: "grid", label: "カード", icon: "grid", iconOnly: true },
            { value: "list", label: "リスト", icon: "list", iconOnly: true },
          ]}
          onChange={setView}
        />
      </header>
      <div class="notes-home-tags" role="group" aria-label="タグで絞り込む">
        <Chip label="すべて" pressed={!tag} onClick={() => selectTag()} />
        {tags.data?.items.map((item) => (
          <Chip
            key={item.key}
            label={`#${item.tag}`}
            count={item.count}
            pressed={tag === item.key}
            onClick={() => selectTag(item.key)}
          />
        ))}
      </div>
      {list.isPending && <p class="muted">読み込み中…</p>}
      {firstPageError && (
        <div class="notes-home-feedback" role="alert">
          <p>読み込みに失敗しました。</p>
          <Button onClick={() => void list.refetch()}>再読み込み</Button>
        </div>
      )}
      {items.length > 0 &&
        (view === "grid" ? (
          <CardGrid label="ページ">
            {items.map((page) => (
              <CardGridItem key={page.id}>
                <PageCard
                  href={`/notes/${encodeURIComponent(page.id)}`}
                  title={page.title}
                  excerpt={page.preview ? parseExcerpt(page.preview) : undefined}
                  thumbnailUrl={page.thumbnailUrl}
                  pending={page.pending}
                  pinned={page.pinned}
                />
              </CardGridItem>
            ))}
          </CardGrid>
        ) : (
          <PagesList items={items} />
        ))}
      {list.isSuccess && !items.length && (
        <div class="notes-home-feedback">
          <p class="muted">
            {tag ? "このタグのページはまだありません。" : "ページはまだありません。"}
          </p>
          {role && role !== "viewer" && onCreate && (
            <Button variant="primary" icon="plus" onClick={onCreate}>
              新規ページ
            </Button>
          )}
        </div>
      )}
      {hasNextPage && (
        <div ref={sentinel} class="notes-home-sentinel" data-testid="pages-sentinel">
          {isFetchNextPageError ? (
            <div class="notes-home-feedback" role="alert">
              <p>続きを読み込めませんでした。</p>
              <Button onClick={loadNext}>続きを再読み込み</Button>
            </div>
          ) : isFetchingNextPage ? (
            <p class="muted" role="status">
              読み込み中…
            </p>
          ) : (
            !automaticPagination && (
              <Button onClick={loadNext} disabled={isFetching}>
                続きを読み込む
              </Button>
            )
          )}
        </div>
      )}
    </section>
  );
}
