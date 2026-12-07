import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Loader2, RefreshCw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { format } from "date-fns";
import { Button, useToast } from "@zedi/ui";
import Container from "@/components/layout/Container";
import { PageHeader } from "@/components/layout/PageHeader";
import { getActiveLocale } from "@/lib/dateUtils";

interface IndexFetchResponse {
  pageId: string | null;
  /**
   * `/notes/:noteId/:pageId` のリンクを組み立てるために必要(#889 Phase 3 で `/pages/:id` を撤去)。
   */
  noteId: string | null;
  lastBuiltAt: string | null;
  totalPages: number;
  categories: Array<{ label: string; count: number }>;
}

interface IndexRebuildResponse {
  pageId: string;
  noteId: string;
  created: boolean;
  totalPages: number;
  categories: Array<{ label: string; count: number }>;
  generatedAt: string;
}

interface IndexViewModel {
  pageId: string | null;
  noteId: string | null;
  totalPages: number;
  categories: Array<{ label: string; count: number }>;
  /**
   * ISO-8601。GET なら `lastBuiltAt`、POST なら `generatedAt`。
   */
  timestamp: string | null;
}

function getApiBaseUrl(): string {
  return (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "";
}

/**
 * 読み取り専用。DB 書き込みもアクティビティ記録もしない。
 */
async function fetchIndex(): Promise<IndexFetchResponse> {
  const res = await fetch(`${getApiBaseUrl()}/api/activity/index`, {
    credentials: "include",
  });
  if (!res.ok) {
    throw new Error(`Fetch failed: HTTP ${res.status}`);
  }
  return res.json() as Promise<IndexFetchResponse>;
}

/**
 * 再構築し、アクティビティを記録する。
 */
async function rebuildIndex(): Promise<IndexRebuildResponse> {
  const res = await fetch(`${getApiBaseUrl()}/api/activity/index/rebuild`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
  });
  if (!res.ok) {
    throw new Error(`Rebuild failed: HTTP ${res.status}`);
  }
  return res.json() as Promise<IndexRebuildResponse>;
}

const IndexPage: React.FC = (): React.JSX.Element => {
  const { toast } = useToast();
  const { t } = useTranslation();
  const [data, setData] = useState<IndexViewModel | null>(null);
  const [loading, setLoading] = useState(true);
  const [rebuilding, setRebuilding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const rebuild = useCallback(async () => {
    setRebuilding(true);
    setError(null);
    try {
      const result = await rebuildIndex();
      setData({
        pageId: result.pageId,
        noteId: result.noteId,
        totalPages: result.totalPages,
        categories: result.categories,
        timestamp: result.generatedAt,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      toast({ title: t("errors.indexRebuildFailed"), variant: "destructive" });
    } finally {
      setRebuilding(false);
    }
  }, [toast, t]);

  useEffect((): (() => void) => {
    let cancelled = false;
    void fetchIndex()
      .then((result): void => {
        if (cancelled) return;
        setData({
          pageId: result.pageId,
          noteId: result.noteId,
          totalPages: result.totalPages,
          categories: result.categories,
          timestamp: result.lastBuiltAt,
        });
      })
      .catch((e: unknown): void => {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : String(e));
      })
      .finally((): void => {
        if (cancelled) return;
        setLoading(false);
      });

    return (): void => {
      cancelled = true;
    };
  }, []);

  const busy = loading || rebuilding;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title={t("common.wikiIndex.pageTitle")}
        backTo="/home"
        backLabel={t("common.wikiIndex.backToHome")}
        actions={
          <Button onClick={() => void rebuild()} disabled={busy} size="sm">
            {rebuilding ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="mr-2 h-4 w-4" />
            )}
            {t("common.wikiIndex.rebuild")}
          </Button>
        }
      />

      <div className="min-h-0 flex-1 py-6">
        <Container>
          <div className="mx-auto max-w-2xl space-y-6">
            <p className="text-muted-foreground text-sm">{t("common.wikiIndex.description")}</p>

            {error && (
              <div className="rounded bg-red-900/30 px-3 py-2 text-sm text-red-200">{error}</div>
            )}

            {loading && !data && (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="text-muted-foreground h-6 w-6 animate-spin" />
              </div>
            )}

            {data && (
              <>
                <div className="bg-muted/40 rounded border px-4 py-3 text-sm">
                  <div>
                    <span className="text-muted-foreground">
                      {t("common.wikiIndex.totalPagesLabel")}
                    </span>{" "}
                    <span className="font-semibold">{data.totalPages}</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground">
                      {t("common.wikiIndex.categoryCountLabel")}
                    </span>{" "}
                    <span className="font-semibold">{data.categories.length}</span>
                  </div>
                  {data.timestamp ? (
                    <div className="text-muted-foreground mt-1 text-xs">
                      {t("common.wikiIndex.lastBuiltAt", {
                        date: format(
                          new Date(data.timestamp),
                          t("common.date.format.fullDateTime"),
                          { locale: getActiveLocale() },
                        ),
                      })}
                    </div>
                  ) : (
                    <div className="text-muted-foreground mt-1 text-xs">
                      {t("common.wikiIndex.notBuiltYet")}
                    </div>
                  )}
                  {data.pageId && data.noteId && (
                    <div className="mt-2">
                      <Link
                        // Issue #889 Phase 3: `/pages/:id` 撤去のためノート配下の URL に切り替え。
                        // Issue #889 Phase 3: route through `/notes/:noteId/:pageId` after
                        // the standalone `/pages/:id` route was retired.
                        to={`/notes/${data.noteId}/${data.pageId}`}
                        className="text-primary text-sm underline underline-offset-2"
                      >
                        {t("common.wikiIndex.openIndexPage")}
                      </Link>
                    </div>
                  )}
                </div>

                {data.categories.length === 0 ? (
                  <p className="text-muted-foreground">{t("common.wikiIndex.noPagesYet")}</p>
                ) : (
                  <ul className="divide-border divide-y rounded border">
                    {data.categories.map((cat) => (
                      <li
                        key={cat.label}
                        className="flex items-center justify-between px-4 py-2 text-sm"
                      >
                        <span className="font-medium">{cat.label}</span>
                        <span className="text-muted-foreground">
                          {t("common.wikiIndex.pageCount", { count: cat.count })}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </div>
        </Container>
      </div>
    </div>
  );
};

export default IndexPage;
