import i18n from "@/i18n";

export class AuthRedirectError extends Error {
  readonly redirectToSignIn = true;
  constructor(message?: string) {
    super(message);
    this.name = "AuthRedirectError";
  }
}

export class QuotaExceededError extends Error {
  readonly quotaExceeded = true;
  constructor(message?: string) {
    super(message);
    this.name = "QuotaExceededError";
  }
}

export interface CommitThumbnailResult {
  imageUrl: string;
  /** ページ作成 API に渡し、ページ削除時の GC に使う。旧サーバでは undefined。 */
  objectId?: string;
  provider: string;
}

export interface CommitThumbnailOptions {
  baseUrl: string;
  fallbackUrl?: string;
  title?: string;
}

const THUMBNAIL_COMMIT_TIMEOUT_MS = 15_000;

async function buildErrorFromFailedResponse(response: Response): Promise<Error> {
  let message = i18n.t("errors.imageSaveFailed", { status: response.status });
  let code: string | undefined;
  try {
    const data = (await response.json()) as { error?: string; message?: string; code?: string };
    if (data?.message) message = data.message;
    else if (data?.error) message = data.error;
    if (data?.code) code = data.code;
  } catch {
    // ignore parse errors
  }
  if (response.status === 413 || code === "STORAGE_QUOTA_EXCEEDED") {
    return new QuotaExceededError(message);
  }
  return new Error(message);
}

export async function commitThumbnailFromUrl(
  sourceUrl: string,
  options: CommitThumbnailOptions,
): Promise<CommitThumbnailResult> {
  const { baseUrl } = options;
  if (!baseUrl) {
    throw new Error(i18n.t("errors.apiUrlNotConfigured"));
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), THUMBNAIL_COMMIT_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(`${baseUrl}/api/thumbnail/commit`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      credentials: "include",
      signal: controller.signal,
      body: JSON.stringify({
        sourceUrl,
        fallbackUrl: options.fallbackUrl,
        title: options.title ?? "thumbnail",
      }),
    });
  } catch (error) {
    if (error && typeof error === "object" && "name" in error && error.name === "AbortError") {
      throw new Error(i18n.t("errors.imageSaveTimeout"));
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }

  if (response.status === 401) {
    throw new AuthRedirectError(i18n.t("errors.loginRequired"));
  }

  if (!response.ok) {
    throw await buildErrorFromFailedResponse(response);
  }

  const data = (await response.json()) as {
    imageUrl?: string;
    objectId?: string;
    provider?: string;
  };
  if (!data.imageUrl) throw new Error(i18n.t("errors.imageUrlNotReturned"));
  return {
    imageUrl: data.imageUrl,
    objectId: data.objectId,
    provider: data.provider ?? "s3",
  };
}

const THUMBNAIL_DELETE_TIMEOUT_MS = 10_000;

/**
 * best-effort で throw しない。401（サインアウト中）・404（削除済みまたは並行 GC）・409（issue #820 の参照ガードがライブページの参照を理由に削除を拒否）は想定内の no-op として警告しない。
 * それ以外はログだけ残し、孤立 blob の回収はサーバ側スイーパーに任せる。
 */
export async function deleteCommittedThumbnail(
  objectId: string,
  options: { baseUrl: string },
): Promise<void> {
  const { baseUrl } = options;
  if (!baseUrl || !objectId) return;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), THUMBNAIL_DELETE_TIMEOUT_MS);
  try {
    const response = await fetch(`${baseUrl}/api/thumbnail/serve/${encodeURIComponent(objectId)}`, {
      method: "DELETE",
      credentials: "include",
      signal: controller.signal,
    });
    // 401 はサインアウト中の rollback、404 は既に削除済み（DELETE 自体や
    // サーバー側 GC 経由）の正常系。409 はサーバー側参照ガード (issue #820)
    // が「ライブページがまだ参照しているので消さない」と判定した結果で、
    // ロールバックが phantom 発火だった場合のあるべき挙動。それ以外の
    // 非 OK（500/429/403 など）はロールバック失敗としてログだけ残し、
    // サーバー側スイーパーに回収を委ねる。
    //
    // 401 means the user is signed out mid-rollback and 404 means the row is
    // already gone (e.g. concurrent delete or server-side GC) — both are
    // expected no-ops. 409 is the response from the server-side referential
    // guard (issue #820) when a live page still points at the thumbnail,
    // i.e. our rollback was a phantom and the server correctly preserved
    // the blob. Anything else (500/429/403/...) is an unexpected rollback
    // failure: log so it's visible, then fall through and let the server-side
    // sweeper reclaim the orphan.
    if (
      !response.ok &&
      response.status !== 401 &&
      response.status !== 404 &&
      response.status !== 409
    ) {
      console.warn(
        "[thumbnail/rollback] DELETE returned unexpected status:",
        response.status,
        response.statusText,
        objectId,
      );
    }
  } catch (err) {
    // ロールバックの失敗はサーバ側スイーパで回収可能なので、UX を壊さず警告だけ残す。
    // Rollback failures are reclaimable by the server-side sweeper, so log and move on.
    console.warn("Failed to roll back committed thumbnail:", err);
  } finally {
    clearTimeout(timeoutId);
  }
}
