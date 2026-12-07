import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type {
  ApiErrorRow,
  ApiErrorSeverity,
  ApiErrorStatus,
  GetApiErrorsResponse,
} from "@/api/admin";
import { getApiErrors } from "@/api/admin";
import { getApiUrl } from "@/api/client";

/** SSE が使えない環境でのフォールバックのポーリング間隔 (ms)。SSE 接続中は抑制される。 */
export const API_ERRORS_POLL_INTERVAL_MS = 30_000;

/** SSE 切断時の再接続バックオフの初期値と上限 (ms)。指数的に伸ばして再接続の連打を防ぐ。 */
const SSE_RECONNECT_INITIAL_MS = 1_000;
const SSE_RECONNECT_MAX_MS = 30_000;

export interface UseApiErrorsParams {
  status?: ApiErrorStatus;
  severity?: ApiErrorSeverity;
  limit?: number;
  offset?: number;
  /** ポーリング間隔 (ms)。0 でポーリングを無効化する。 */
  intervalMs?: number;
  enableStream?: boolean;
}

export interface UseApiErrorsResult {
  errors: ApiErrorRow[];
  total: number;
  loading: boolean;
  error: string | null;
  streamConnected: boolean;
  refetch: () => Promise<void>;
}

/** 既存 ID は先頭へ移す（サーバーの `last_seen_at DESC` 順に合わせる）。未知の ID は先頭に追加し `total` を増やす。`offset > 0` では完全には整合しないが、現状の UI は単一ページのみ。 */
function mergeRow(prev: GetApiErrorsResponse | null, row: ApiErrorRow): GetApiErrorsResponse {
  if (!prev) {
    return { errors: [row], total: 1, limit: 1, offset: 0 };
  }
  const filtered = prev.errors.filter((r) => r.id !== row.id);
  const isUpdate = filtered.length < prev.errors.length;
  return {
    ...prev,
    errors: [row, ...filtered],
    total: isUpdate ? prev.total : prev.total + 1,
  };
}

function dropRowById(
  prev: GetApiErrorsResponse | null,
  rowId: string,
): GetApiErrorsResponse | null {
  if (!prev) return prev;
  const idx = prev.errors.findIndex((r) => r.id === rowId);
  if (idx === -1) return prev;
  return {
    ...prev,
    errors: prev.errors.filter((r) => r.id !== rowId),
    total: Math.max(0, prev.total - 1),
  };
}

/** フィルターに合わない行は出さない（新規に REST 取得したときに出ない行を表示しないため）。 */
function matchesFilter(
  row: ApiErrorRow,
  status: ApiErrorStatus | undefined,
  severity: ApiErrorSeverity | undefined,
): boolean {
  if (status && row.status !== status) return false;
  if (severity && row.severity !== severity) return false;
  return true;
}

/** 接続中は `intervalMs` のポーリングを抑制し、切断時は指数バックオフで再接続する（可視タブのみ）。アンマウント時は EventSource を必ず close する（fd リーク防止）。 */
export function useApiErrors(params: UseApiErrorsParams = {}): UseApiErrorsResult {
  const {
    status,
    severity,
    limit,
    offset,
    intervalMs = API_ERRORS_POLL_INTERVAL_MS,
    enableStream = true,
  } = params;

  const [data, setData] = useState<GetApiErrorsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [streamConnected, setStreamConnected] = useState(false);
  const [previousParams, setPreviousParams] = useState({ status, severity, limit, offset });

  if (
    previousParams.status !== status ||
    previousParams.severity !== severity ||
    previousParams.limit !== limit ||
    previousParams.offset !== offset
  ) {
    setPreviousParams({ status, severity, limit, offset });
    setLoading(true);
  }

  const isMountedRef = useRef(true);
  const latestRequestRef = useRef(0);
  // 最新フィルタを ref に保持して EventSource の onmessage クロージャから参照する。
  // useEffect 依存に含めると接続を貼り直してしまうのを避ける。
  // Keep the latest filter in a ref so the EventSource handler can read the
  // current value without forcing the SSE effect to tear down + reconnect on
  // every filter change.
  const filterRef = useRef({ status, severity });
  useLayoutEffect((): void => {
    filterRef.current = { status, severity };
  }, [status, severity]);

  const load = useCallback((): Promise<void> => {
    const requestId = ++latestRequestRef.current;
    return getApiErrors({ status, severity, limit, offset })
      .then((result): void => {
        if (!isMountedRef.current || requestId !== latestRequestRef.current) return;
        setData(result);
        setError(null);
      })
      .catch((e): void => {
        if (!isMountedRef.current || requestId !== latestRequestRef.current) return;
        setError(e instanceof Error ? e.message : String(e));
      })
      .finally((): void => {
        if (isMountedRef.current && requestId === latestRequestRef.current) setLoading(false);
      });
  }, [status, severity, limit, offset]);

  useEffect((): (() => void) => {
    isMountedRef.current = true;
    void load();
    return () => {
      isMountedRef.current = false;
    };
  }, [load]);

  // SSE 購読。`enableStream` と `EventSource` 利用可否で短絡する。
  // SSE subscription. Short-circuits when EventSource is unavailable (jsdom,
  // very old browsers) or when the caller opts out (`enableStream: false`).
  useEffect(() => {
    if (!enableStream) return;
    if (typeof EventSource === "undefined") return;

    let es: EventSource | null = null;
    let reconnectTimer: number | null = null;
    let cancelled = false;
    let backoff = SSE_RECONNECT_INITIAL_MS;

    const open = () => {
      if (cancelled) return;
      // 本番では admin と API のオリジンが分かれているため、相対パスではなく
      // `VITE_API_BASE_URL` を解決した絶対 URL を使う必要がある (PR #816 review)。
      // Production splits the admin origin (Cloudflare Pages) from the API
      // origin, so the EventSource URL must go through `getApiUrl` to hit
      // the correct host instead of falling back to admin's origin.
      es = new EventSource(getApiUrl("/api/admin/errors/stream"), { withCredentials: true });

      es.addEventListener("ready", () => {
        backoff = SSE_RECONNECT_INITIAL_MS;
        if (isMountedRef.current) setStreamConnected(true);
      });

      es.addEventListener("update", (rawEvent) => {
        const ev = rawEvent as MessageEvent<string>;
        let row: ApiErrorRow;
        try {
          row = JSON.parse(ev.data) as ApiErrorRow;
        } catch {
          return;
        }
        const { status: curStatus, severity: curSeverity } = filterRef.current;
        if (!matchesFilter(row, curStatus, curSeverity)) {
          if (isMountedRef.current) {
            setData((prev) => dropRowById(prev, row.id));
          }
          return;
        }
        if (isMountedRef.current) {
          setData((prev) => mergeRow(prev, row));
        }
      });

      // EventSource は接続が切れると自動で再接続する。意図しない無限ループを
      // 避けるため、`onerror` で一度 close して我々の backoff スケジューラに
      // 任せる。
      // EventSource auto-reconnects with a tiny delay, which fights with our
      // backoff. Close the socket on error and reschedule ourselves so a
      // failing endpoint doesn't hammer the server.
      es.onerror = () => {
        if (isMountedRef.current) setStreamConnected(false);
        es?.close();
        es = null;
        if (cancelled) return;
        if (typeof document !== "undefined" && document.hidden) {
          // 隠しタブでは再接続せず、可視化を待つ。
          // Hidden tabs: defer reconnect until the tab is visible again.
          return;
        }
        reconnectTimer = window.setTimeout(() => {
          backoff = Math.min(backoff * 2, SSE_RECONNECT_MAX_MS);
          open();
        }, backoff);
      };
    };

    const onVisible = () => {
      if (typeof document !== "undefined" && document.hidden) return;
      // 可視化されたタイミングで未接続なら即時再接続を試みる。
      // 既存の `reconnectTimer` を必ずクリアしてから接続を張ることで、
      // タイマー fire と immediate-reopen が競合して EventSource が二重に
      // 生成されるのを防ぐ。
      // When the tab becomes visible again, eagerly reconnect if we lost the
      // stream while hidden. Cancel any pending backoff timer first so a
      // racing `setTimeout` callback can't open a second EventSource on top
      // of this one (which would leak the older connection).
      if (!es) {
        if (reconnectTimer != null) {
          window.clearTimeout(reconnectTimer);
          reconnectTimer = null;
        }
        backoff = SSE_RECONNECT_INITIAL_MS;
        open();
      }
    };

    open();
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      cancelled = true;
      if (reconnectTimer != null) window.clearTimeout(reconnectTimer);
      es?.close();
      es = null;
      document.removeEventListener("visibilitychange", onVisible);
      if (isMountedRef.current) setStreamConnected(false);
    };
  }, [enableStream]);

  // フォールバックポーリング: SSE が確立していれば抑制する。
  // Fallback polling: suppressed while SSE is healthy so we don't double-load.
  useEffect((): (() => void) | undefined => {
    if (intervalMs <= 0) return;
    if (streamConnected) return;
    const tick = (): void => {
      if (typeof document !== "undefined" && document.hidden) return;
      void load();
    };
    const id = window.setInterval(tick, intervalMs);
    const onVisible = (): void => {
      if (typeof document !== "undefined" && !document.hidden) {
        void load();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [intervalMs, load, streamConnected]);

  const refetch = useCallback((): Promise<void> => load(), [load]);

  return {
    errors: data?.errors ?? [],
    total: data?.total ?? 0,
    loading,
    error,
    streamConnected,
    refetch,
  };
}
