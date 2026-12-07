/** 認証は Cookie ベース（Better Auth）。全リクエストで `credentials: "include"` を付ける。 */

import type {
  SyncPagesResponse,
  PostSyncPagesBody,
  PostSyncPagesResponse,
  PagePublicContentResponse,
  PagePublicLinksResponse,
  UpdatePageMetadataBody,
  UpdatePageMetadataResponse,
  CreatePageBody,
  CreatePageResponse,
  SearchSharedResponse,
  NoteListItem,
  MyNoteResponse,
  GetNoteResponse,
  NoteMemberItem,
  DiscoverResponse,
  SnapshotListResponse,
  SnapshotDetailResponse,
  RestoreSnapshotResponse,
  ResendInvitationResponse,
  InvitationInfoResponse,
  AcceptInvitationResponse,
  SendInvitationEmailLinkResponse,
  InviteLinkPreviewResponse,
  InviteLinkRedeemResponse,
  CreateInviteLinkBody,
  InviteLinkRow,
  DomainAccessRow,
  CreateDomainAccessBody,
  NotePageWindowInclude,
  NotePageWindowResponse,
  NotePageTitleIndexResponse,
  NoteTagAggregationResponse,
} from "./types";
import type { SelectedTags } from "@/types/tagFilter";
import { serializeTagsParam } from "@/lib/noteTagFilterBar/urlTagsCodec";

export type { NoteListItem };

export interface ApiClientOptions {
  /** 同一オリジンなら空文字。 */
  baseUrl?: string;
  /** @deprecated 認証は Cookie ベースのため未使用。後方互換のためだけに残している。 */
  getToken?: () => Promise<string | null>;
}

export class ApiError extends Error {
  /**
   * @param data - 構造化レスポンスボディ。`retry_after` などの付帯情報を呼び出し側が参照するために保持する。
   */
  constructor(
    message: string,
    public status: number,
    public code?: string,
    public data?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type ApiEnvelope<T> = {
  ok: boolean;
  data?: T;
  error?: { message?: string; code?: string };
};

function getDefaultBaseUrl(): string {
  return (import.meta.env.VITE_API_BASE_URL as string) ?? "";
}

const MAX_RETRIES = 3;
const DEFAULT_RETRY_AFTER_MS = 2_000;

function parseResponseText(text: string, status: number): unknown {
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    const snippet = text.length > 200 ? text.slice(0, 200) + "…" : text;
    throw new ApiError(
      `Invalid JSON response (HTTP ${status}): ${snippet}`,
      status,
      "INVALID_JSON",
    );
  }
}

function throwOnErrorResponse(data: unknown, res: Response): never {
  const envelope = data as ApiEnvelope<unknown> | null;
  const legacy = data as { message?: string; code?: string } | null;
  const msg = envelope?.error?.message ?? legacy?.message ?? res.statusText;
  const code = envelope?.error?.code ?? legacy?.code;
  throw new ApiError(msg, res.status, code, data);
}

function unwrapEnvelope<T>(data: unknown): T {
  const envelope = data as ApiEnvelope<T> | null;
  if (
    envelope &&
    typeof envelope === "object" &&
    "ok" in envelope &&
    envelope.ok === true &&
    "data" in envelope
  ) {
    return envelope.data as T;
  }
  return data as T;
}

/** `request` / `requestOptionalAuth` / `getNoteWithCache` で URL・ヘッダ・`credentials` の扱いを揃えるため集約している（PR #856）。 */
function buildRequestInit(
  method: string,
  path: string,
  baseUrl: string,
  options: {
    body?: unknown;
    query?: Record<string, string>;
    ifNoneMatch?: string;
  },
): { url: string; init: RequestInit } {
  const base = baseUrl.replace(/\/$/, "");
  const url = new URL(
    path.startsWith("/") ? path : `/${path}`,
    base || (typeof window !== "undefined" ? window.location.origin : "http://localhost"),
  );
  if (options.query) {
    Object.entries(options.query).forEach(([k, v]) => url.searchParams.set(k, v));
  }
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (options.ifNoneMatch) headers["If-None-Match"] = options.ifNoneMatch;
  const init: RequestInit = { method, headers, credentials: "include" };
  if (options.body !== undefined) {
    init.body = JSON.stringify(options.body);
  }
  return { url: url.toString(), init };
}

async function safeFetch(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (networkError) {
    throw new ApiError(
      `Network error: ${networkError instanceof Error ? networkError.message : "Failed to fetch"}`,
      0,
      "NETWORK_ERROR",
    );
  }
}

async function request<T>(
  method: string,
  path: string,
  baseUrl: string,
  options: { body?: unknown; query?: Record<string, string> } = {},
): Promise<T> {
  const { url, init } = buildRequestInit(method, path, baseUrl, options);

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const res = await safeFetch(url, init);

    if (res.status === 503 && attempt < MAX_RETRIES) {
      const retryAfterSec = parseInt(res.headers.get("Retry-After") ?? "", 10);
      const waitMs = retryAfterSec > 0 ? retryAfterSec * 1000 : DEFAULT_RETRY_AFTER_MS;
      await new Promise((resolve) => setTimeout(resolve, waitMs));
      continue;
    }

    const text = await res.text();
    const data = parseResponseText(text, res.status);
    if (!res.ok) {
      throwOnErrorResponse(data, res);
    }
    return unwrapEnvelope<T>(data);
  }

  throw new ApiError("Service unavailable after retries", 503, "SERVICE_UNAVAILABLE");
}

async function requestOptionalAuth<T>(
  method: string,
  path: string,
  baseUrl: string,
  options: { body?: unknown; query?: Record<string, string> } = {},
): Promise<T> {
  const { url, init } = buildRequestInit(method, path, baseUrl, options);
  const res = await safeFetch(url, init);
  const text = await res.text();
  const data = parseResponseText(text, res.status);
  if (!res.ok) {
    throwOnErrorResponse(data, res);
  }
  return unwrapEnvelope<T>(data);
}

/** `304 Not Modified` では body を読まずに `{ notModified: true }` を返す（空 body を `JSON.parse` に渡さない）。組み立ては `buildRequestInit` / `safeFetch` を共有する（PR #856）。 */
async function requestOptionalAuthConditional<T>(
  method: string,
  path: string,
  baseUrl: string,
  options: { body?: unknown; query?: Record<string, string>; ifNoneMatch?: string } = {},
): Promise<{ notModified: boolean; data: T | null; etag: string | null }> {
  const { url, init } = buildRequestInit(method, path, baseUrl, options);
  const res = await safeFetch(url, init);
  const etag = res.headers.get("ETag");
  if (res.status === 304) {
    return { notModified: true, data: null, etag };
  }
  const text = await res.text();
  const data = parseResponseText(text, res.status);
  if (!res.ok) {
    throwOnErrorResponse(data, res);
  }
  return {
    notModified: false,
    data: unwrapEnvelope<T>(data),
    etag,
  };
}

export function createApiClient(options?: Partial<ApiClientOptions>) {
  const baseUrl = options?.baseUrl ?? getDefaultBaseUrl();

  const req = <T>(
    method: string,
    path: string,
    opts: { body?: unknown; query?: Record<string, string> } = {},
  ) => request<T>(method, path, baseUrl, opts);

  const reqOptionalAuth = <T>(
    method: string,
    path: string,
    opts: { body?: unknown; query?: Record<string, string> } = {},
  ) => requestOptionalAuth<T>(method, path, baseUrl, opts);

  return {
    /** `since` は ISO8601。省略すると全件取得。 */
    async getSyncPages(since?: string): Promise<SyncPagesResponse> {
      const query: Record<string, string> = {};
      if (since) query.since = since;
      return req<SyncPagesResponse>("GET", "/api/sync/pages", { query });
    },

    /** 競合は LWW（last-write-wins）。 */
    async postSyncPages(body: PostSyncPagesBody): Promise<PostSyncPagesResponse> {
      return req<PostSyncPagesResponse>("POST", "/api/sync/pages", { body });
    },

    /** `authOptional`。公開 / unlisted ノート配下のページは未ログインの guest も取得できる。 */
    async getPage(pageId: string): Promise<unknown> {
      try {
        return await reqOptionalAuth<unknown>("GET", `/api/pages/${encodeURIComponent(pageId)}`);
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) return null;
        throw err;
      }
    },

    /** タイトル等のメタデータだけを更新する。Y.Doc は Hocuspocus が扱う（Issue #889）。編集権限が前提。 */
    async updatePageMetadata(
      pageId: string,
      body: UpdatePageMetadataBody,
    ): Promise<UpdatePageMetadataResponse> {
      return req<UpdatePageMetadataResponse>("PUT", `/api/pages/${encodeURIComponent(pageId)}`, {
        body,
      });
    },

    /** Y.Doc バイト列は返さない。ゲストや viewer ロールの読み取り専用 UI 向け。 */
    async getPagePublicContent(pageId: string): Promise<PagePublicContentResponse> {
      return reqOptionalAuth<PagePublicContentResponse>(
        "GET",
        `/api/pages/${encodeURIComponent(pageId)}/public-content`,
      );
    },

    /** IndexedDB を持たないゲストのためにサーバがリンクグラフを計算して返す。2-hop は含まない。 */
    async getPagePublicLinks(pageId: string): Promise<PagePublicLinksResponse> {
      return reqOptionalAuth<PagePublicLinksResponse>(
        "GET",
        `/api/pages/${encodeURIComponent(pageId)}/public-links`,
      );
    },

    /** 返り値は snake_case。 */
    async createPage(body: CreatePageBody = {}): Promise<CreatePageResponse> {
      return req<CreatePageResponse>("POST", "/api/pages", { body });
    },

    /** 論理削除。 */
    async deletePage(pageId: string): Promise<{ id: string; deleted: boolean }> {
      return req<{ id: string; deleted: boolean }>(
        "DELETE",
        `/api/pages/${encodeURIComponent(pageId)}`,
      );
    },

    // ── Page Snapshots (Version History) ──────────────────────────────────

    async getPageSnapshots(pageId: string): Promise<SnapshotListResponse> {
      return req<SnapshotListResponse>("GET", `/api/pages/${encodeURIComponent(pageId)}/snapshots`);
    },

    async getPageSnapshot(pageId: string, snapshotId: string): Promise<SnapshotDetailResponse> {
      return req<SnapshotDetailResponse>(
        "GET",
        `/api/pages/${encodeURIComponent(pageId)}/snapshots/${encodeURIComponent(snapshotId)}`,
      );
    },

    async restorePageSnapshot(
      pageId: string,
      snapshotId: string,
    ): Promise<RestoreSnapshotResponse> {
      return req<RestoreSnapshotResponse>(
        "POST",
        `/api/pages/${encodeURIComponent(pageId)}/snapshots/${encodeURIComponent(snapshotId)}/restore`,
      );
    },

    async getNotes(): Promise<NoteListItem[]> {
      return req<NoteListItem[]>("GET", "/api/notes");
    },

    /** 未作成ならサーバが idempotent に作成する。 */
    async getMyNote(): Promise<MyNoteResponse> {
      return req<MyNoteResponse>("GET", "/api/notes/me");
    },

    /** `authOptional`。公開 / unlisted は guest も閲覧できる。 */
    async getNote(noteId: string): Promise<GetNoteResponse> {
      return reqOptionalAuth<GetNoteResponse>("GET", `/api/notes/${encodeURIComponent(noteId)}`);
    },

    /** `ifNoneMatch` を渡すと未変更時は 304（body 無し）が返る。その場合、呼び出し側は自前のキャッシュを使い回す（Issue #853）。 */
    async getNoteWithCache(
      noteId: string,
      options: { ifNoneMatch?: string } = {},
    ): Promise<{
      notModified: boolean;
      data: GetNoteResponse | null;
      etag: string | null;
    }> {
      return requestOptionalAuthConditional<GetNoteResponse>(
        "GET",
        `/api/notes/${encodeURIComponent(noteId)}`,
        baseUrl,
        { ifNoneMatch: options.ifNoneMatch },
      );
    },

    async getPublicNotes(opts?: {
      sort?: string;
      limit?: number;
      offset?: number;
    }): Promise<DiscoverResponse> {
      return reqOptionalAuth<DiscoverResponse>("GET", "/api/notes/discover", {
        query: {
          sort: opts?.sort ?? "updated",
          limit: String(opts?.limit ?? 20),
          offset: String(opts?.offset ?? 0),
        },
      });
    },

    /** keyset cursor pagination。`next_cursor` をそのまま次回の `cursor` に渡し、`null` なら末尾。`authOptional`。 */
    async getNotePages(
      noteId: string,
      params: {
        cursor?: string | null;
        limit?: number;
        include?: ReadonlyArray<NotePageWindowInclude>;
        tags?: SelectedTags;
      } = {},
    ): Promise<NotePageWindowResponse> {
      const query: Record<string, string> = {};
      if (params.cursor) query.cursor = params.cursor;
      if (params.limit !== undefined) query.limit = String(params.limit);
      if (params.include && params.include.length > 0) {
        // 重複トークンは集合化して落とす。サーバ側は未知トークンを無視するが、
        // URL を簡潔に保つためクライアントでも先に正規化する。
        // De-duplicate include tokens; the server tolerates unknown values but
        // keeping the query string tidy avoids confusing log entries.
        const tokens = Array.from(new Set(params.include));
        query.include = tokens.join(",");
      }
      if (params.tags) {
        // `serializeTagsParam` は none-selected で null を返すので param 自体を
        // 省略する。`__none__` や `tags=a,b` の URL 形は codec が決める。
        // Skip the param when the filter is `none-selected`; the codec
        // encodes `__none__` / `tags=a,b` consistently with the front-end URL.
        const serialized = serializeTagsParam(params.tags);
        if (serialized) query.tags = serialized;
      }
      return reqOptionalAuth<NotePageWindowResponse>(
        "GET",
        `/api/notes/${encodeURIComponent(noteId)}/pages`,
        { query },
      );
    },

    /** `authOptional`。 */
    async getNoteTags(noteId: string): Promise<NoteTagAggregationResponse> {
      return reqOptionalAuth<NoteTagAggregationResponse>(
        "GET",
        `/api/notes/${encodeURIComponent(noteId)}/tags`,
      );
    },

    /** 全ページのタイトルが必要な consumer 専用（issue #860 Phase 6）。payload を抑えるため preview / thumbnail / source_url は含めない。`authOptional`。 */
    async getNotePageTitles(noteId: string): Promise<NotePageTitleIndexResponse> {
      return reqOptionalAuth<NotePageTitleIndexResponse>(
        "GET",
        `/api/notes/${encodeURIComponent(noteId)}/page-titles`,
      );
    },

    async getNoteMembers(noteId: string): Promise<NoteMemberItem[]> {
      return req<NoteMemberItem[]>("GET", `/api/notes/${encodeURIComponent(noteId)}/members`);
    },

    async createNote(
      body: {
        title?: string;
        visibility?: string;
        edit_permission?: string;
      } = {},
    ): Promise<NoteListItem> {
      return req<NoteListItem>("POST", "/api/notes", { body });
    },

    async updateNote(
      noteId: string,
      body: {
        title?: string;
        visibility?: string;
        edit_permission?: string;
        /** ユーザー側は localStorage で個別に上書きできる。 */
        show_tag_filter_bar?: boolean;
        /** 小文字キー。`__none__` を含み得る。 */
        default_filter_tags?: string[];
      },
    ): Promise<NoteListItem> {
      return req<NoteListItem>("PUT", `/api/notes/${encodeURIComponent(noteId)}`, { body });
    },

    /** 論理削除（オーナーのみ）。 */
    async deleteNote(noteId: string): Promise<{ id: string; deleted: boolean }> {
      return req<{ id: string; deleted: boolean }>(
        "DELETE",
        `/api/notes/${encodeURIComponent(noteId)}`,
      );
    },

    async addNotePage(
      noteId: string,
      body: { pageId?: string; page_id?: string; title?: string },
    ): Promise<unknown> {
      return req("POST", `/api/notes/${encodeURIComponent(noteId)}/pages`, { body });
    },

    async removeNotePage(
      noteId: string,
      pageId: string,
    ): Promise<{ note_id: string; page_id: string; removed: boolean }> {
      return req(
        "DELETE",
        `/api/notes/${encodeURIComponent(noteId)}/pages/${encodeURIComponent(pageId)}`,
      );
    },

    async addNoteMember(
      noteId: string,
      body: { member_email: string; role?: string },
    ): Promise<NoteMemberItem> {
      return req<NoteMemberItem>("POST", `/api/notes/${encodeURIComponent(noteId)}/members`, {
        body,
      });
    },

    async removeNoteMember(
      noteId: string,
      memberEmail: string,
    ): Promise<{ note_id: string; member_email: string; removed: boolean }> {
      return req(
        "DELETE",
        `/api/notes/${encodeURIComponent(noteId)}/members/${encodeURIComponent(memberEmail)}`,
      );
    },

    async updateNoteMember(
      noteId: string,
      memberEmail: string,
      body: { role: "editor" | "viewer" },
    ): Promise<NoteMemberItem> {
      return req<NoteMemberItem>(
        "PUT",
        `/api/notes/${encodeURIComponent(noteId)}/members/${encodeURIComponent(memberEmail)}`,
        { body },
      );
    },

    async resendInvitation(noteId: string, memberEmail: string): Promise<ResendInvitationResponse> {
      return req<ResendInvitationResponse>(
        "POST",
        `/api/notes/${encodeURIComponent(noteId)}/members/${encodeURIComponent(memberEmail)}/resend`,
      );
    },

    async searchSharedNotes(q: string): Promise<SearchSharedResponse> {
      if (!q.trim()) return { results: [] };
      return req<SearchSharedResponse>("GET", "/api/search", {
        query: { q: q.trim(), scope: "shared" },
      });
    },

    async clipFetchHtml(url: string): Promise<string> {
      const { html } = await req<{ html: string }>("POST", "/api/clip/fetch", {
        body: { url },
      });
      return html;
    },

    async clipYoutube(
      url: string,
      options?: { provider?: string; model?: string },
    ): Promise<{
      title: string;
      thumbnailUrl: string | null;
      tiptapJson: Record<string, unknown>;
      contentText: string;
      contentHash: string;
      sourceUrl: string;
    }> {
      return req("POST", "/api/clip/youtube", {
        body: { url, ...options },
      });
    },

    // ── Invitation ───────────────────────────────────────────────────────

    async getInvitation(token: string): Promise<InvitationInfoResponse> {
      return reqOptionalAuth<InvitationInfoResponse>(
        "GET",
        `/api/invite/${encodeURIComponent(token)}`,
      );
    },

    async acceptInvitation(token: string): Promise<AcceptInvitationResponse> {
      return req<AcceptInvitationResponse>(
        "POST",
        `/api/invite/${encodeURIComponent(token)}/accept`,
      );
    },

    /** レート制限に触れた場合は `ApiError`（status 429）を投げる。 */
    async sendInvitationEmailLink(token: string): Promise<SendInvitationEmailLinkResponse> {
      return reqOptionalAuth<SendInvitationEmailLinkResponse>(
        "POST",
        `/api/invite/${encodeURIComponent(token)}/email-link`,
      );
    },

    // ── Invite Links (share links — epic #657 / issue #660) ───────────────

    async getInviteLinkPreview(token: string): Promise<InviteLinkPreviewResponse> {
      return reqOptionalAuth<InviteLinkPreviewResponse>(
        "GET",
        `/api/invite-links/${encodeURIComponent(token)}`,
      );
    },

    async redeemInviteLink(token: string): Promise<InviteLinkRedeemResponse> {
      return req<InviteLinkRedeemResponse>(
        "POST",
        `/api/invite-links/${encodeURIComponent(token)}/redeem`,
      );
    },

    async createInviteLink(noteId: string, body: CreateInviteLinkBody): Promise<InviteLinkRow> {
      return req<InviteLinkRow>("POST", `/api/notes/${encodeURIComponent(noteId)}/invite-links`, {
        body,
      });
    },

    async listInviteLinks(noteId: string): Promise<InviteLinkRow[]> {
      return req<InviteLinkRow[]>("GET", `/api/notes/${encodeURIComponent(noteId)}/invite-links`);
    },

    async revokeInviteLink(
      noteId: string,
      linkId: string,
    ): Promise<{ revoked: true; revokedAt: string }> {
      return req<{ revoked: true; revokedAt: string }>(
        "DELETE",
        `/api/notes/${encodeURIComponent(noteId)}/invite-links/${encodeURIComponent(linkId)}`,
      );
    },

    // ── Domain access (epic #657 / issue #663) ─────────────────────────────

    async listDomainAccess(noteId: string): Promise<DomainAccessRow[]> {
      return req<DomainAccessRow[]>(
        "GET",
        `/api/notes/${encodeURIComponent(noteId)}/domain-access`,
      );
    },

    /** サーバーはフリーメール（gmail.com 等）を HTTP 400 で拒否する。 */
    async createDomainAccess(
      noteId: string,
      body: CreateDomainAccessBody,
    ): Promise<DomainAccessRow> {
      return req<DomainAccessRow>(
        "POST",
        `/api/notes/${encodeURIComponent(noteId)}/domain-access`,
        { body },
      );
    },

    /** 効果は即時。削除直後からそのドメインのアクセスは失効する（キャッシュなし）。 */
    async deleteDomainAccess(
      noteId: string,
      accessId: string,
    ): Promise<{ removed: true; id: string }> {
      return req<{ removed: true; id: string }>(
        "DELETE",
        `/api/notes/${encodeURIComponent(noteId)}/domain-access/${encodeURIComponent(accessId)}`,
      );
    },

    // ── Onboarding ───────────────────────────────────────────────────────

    /** プロフィール更新・セットアップ完了フラグ・ウェルカムページ生成を 1 回で行う。 */
    async completeOnboarding(body: {
      display_name: string;
      avatar_url?: string | null;
      locale: "ja" | "en";
    }): Promise<{
      setup_completed_at: string | null;
      welcome_page_id: string | null;
      /** `/notes/:noteId/:pageId` を組み立てるためのノート ID（Issue #889 Phase 3 で `/pages/:id` を撤去）。 */
      welcome_page_note_id: string | null;
      welcome_page_created_at: string | null;
      welcome_page_locale: "ja" | "en" | null;
    }> {
      return req("POST", "/api/onboarding/complete", { body });
    },

    /** セットアップ完了済みでウェルカムページ未生成なら、ログイン時に再生成を試みる。 */
    async getOnboardingStatus(): Promise<{
      setup_completed_at: string | null;
      welcome_page_id: string | null;
      welcome_page_note_id: string | null;
      welcome_page_created_at: string | null;
      home_slides_shown_at: string | null;
      auto_create_update_notice: boolean;
    }> {
      return req("GET", "/api/onboarding/status");
    },
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
