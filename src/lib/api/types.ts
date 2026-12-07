export interface SyncPagesResponse {
  pages: SyncPageItem[];
  links: SyncLinkItem[];
  ghost_links: SyncGhostLinkItem[];
  /** 旧クライアントが残した `noteId: null` 行をローカルで付け替えるために使う（Issue #1020）。 */
  default_note_id: string;
  server_time: string;
}

/** `note_id` は常に非 null。全ページがいずれかのノートに所属する（Issue #823 / #825）。 */
export interface SyncPageItem {
  id: string;
  owner_id: string;
  note_id: string;
  source_page_id: string | null;
  title: string | null;
  content_preview: string | null;
  thumbnail_url: string | null;
  source_url: string | null;
  created_at: string;
  updated_at: string;
  is_deleted: boolean;
}

/** `link_type` は旧クライアント互換のため任意（issue #725）。 */
export interface SyncLinkItem {
  source_id: string;
  target_id: string;
  link_type?: "wiki" | "tag";
  created_at: string;
}

export interface SyncGhostLinkItem {
  link_text: string;
  source_page_id: string;
  link_type?: "wiki" | "tag";
  created_at: string;
  original_target_page_id?: string | null;
  original_note_id?: string | null;
}

export interface PostSyncPagesBody {
  pages: Array<{
    id: string;
    owner_id?: string;
    source_page_id?: string | null;
    title?: string | null;
    content_preview?: string | null;
    thumbnail_url?: string | null;
    source_url?: string | null;
    updated_at: string;
    is_deleted?: boolean;
  }>;
  links?: Array<{
    source_id: string;
    target_id: string;
    /** 未指定はサーバー側で `'wiki'` にフォールバックする。 */
    link_type?: "wiki" | "tag";
    created_at?: string;
  }>;
  ghost_links?: Array<{
    link_text: string;
    source_page_id: string;
    link_type?: "wiki" | "tag";
    created_at?: string;
    original_target_page_id?: string | null;
    original_note_id?: string | null;
  }>;
}

export interface PostSyncPagesResponse {
  server_time: string;
  conflicts: Array<{ id: string; server_updated_at: string }>;
}

/** Y.Doc バイト列は Hocuspocus 経由で扱うため含めない。 */
export interface UpdatePageMetadataBody {
  title?: string;
  content_preview?: string;
}

/** `updated_at` は DB で notNull のため必ず文字列。 */
export interface UpdatePageMetadataResponse {
  id: string;
  title: string | null;
  content_preview: string | null;
  updated_at: string;
}

export interface PagePublicContentResponse {
  id: string;
  title: string | null;
  content_text: string | null;
  content_preview: string | null;
  version: number;
  updated_at: string;
}

export interface PagePublicLinkCard {
  id: string;
  note_id: string;
  title: string | null;
  content_preview: string | null;
  updated_at: string;
  source_url: string | null;
}

/** 2-hop（`outgoingLinksWithChildren`）は意図的に含めない。 */
export interface PagePublicLinksResponse {
  outgoing_links: PagePublicLinkCard[];
  backlinks: PagePublicLinkCard[];
  ghost_links: string[];
}

export interface CreatePageBody {
  id?: string;
  title?: string;
  content_preview?: string;
  source_page_id?: string | null;
  thumbnail_url?: string | null;
  /** Web Clipper 用。ページ削除時にこれを辿って S3 オブジェクトと DB 行を GC する。 */
  thumbnail_object_id?: string | null;
  source_url?: string | null;
  /** 省略時はサーバが呼び出し元のデフォルトノートを使う（Issue #823 以降）。 */
  note_id?: string | null;
}

export type CreatePageResponse = SyncPageItem;

/** `note_id` は常に非 null（Issue #823 / #825）。行は `kind` で分岐する判別可能 union（Issue #864）。 */
export type SearchPageResultRow = {
  kind: "page";
  id: string;
  note_id: string;
  owner_id: string;
  title: string | null;
  content_preview: string | null;
  thumbnail_url: string | null;
  source_url: string | null;
  updated_at: string;
};

export type SearchResultRow = SearchPageResultRow;

export interface SearchSharedResponse {
  results: SearchResultRow[];
}

export interface MyNoteResponse {
  id: string;
  owner_id: string;
  title: string | null;
  visibility: string;
  edit_permission: string;
  is_official: boolean;
  is_default: boolean;
  view_count: number;
  created_at: string;
  updated_at: string;
  is_deleted: boolean;
}

export interface NoteListItem {
  id: string;
  owner_id: string;
  title: string | null;
  visibility: string;
  edit_permission?: string;
  is_official?: boolean;
  is_default?: boolean;
  view_count?: number;
  /** オーナーが宣言する既定値。ユーザー側は localStorage で個別に上書きできる。 */
  show_tag_filter_bar?: boolean;
  /** 小文字キー。`__none__` トークンを含み得る。 */
  default_filter_tags?: string[];
  created_at: string;
  updated_at: string;
  is_deleted: boolean;
  role?: "owner" | "editor" | "viewer";
  page_count?: number;
  member_count?: number;
}

export interface DiscoverResponse {
  official: DiscoverNoteItem[];
  notes: DiscoverNoteItem[];
}

export interface DiscoverNoteItem {
  id: string;
  owner_id: string;
  title: string | null;
  visibility: string;
  edit_permission: string;
  is_official: boolean;
  view_count: number;
  created_at: string;
  updated_at: string;
  owner_display_name?: string | null;
  page_count: number;
}

/** Issue #860 Phase 6 で `pages[]` を撤去。ページ一覧は `/pages`、全タイトルは `/page-titles` を使う。 */
export interface GetNoteResponse {
  id: string;
  owner_id: string;
  title: string | null;
  visibility: string;
  edit_permission?: string;
  is_official?: boolean;
  is_default?: boolean;
  view_count?: number;
  show_tag_filter_bar?: boolean;
  default_filter_tags?: string[];
  created_at: string;
  updated_at: string;
  is_deleted: boolean;
  current_user_role: "owner" | "editor" | "viewer" | "guest";
}

export interface NoteTagAggregationItem {
  name: string;
  name_lower: string;
  page_count: number;
  resolved: boolean;
}

export interface NoteTagAggregationResponse {
  items: NoteTagAggregationItem[];
  none_count: number;
  total_pages: number;
}

/** ノート全ページのタイトルを完全集合として必要とする consumer（wiki link 解決など）向けの軽量ペイロード。 */
export interface NotePageTitleItem {
  id: string;
  title: string;
  is_deleted: boolean;
  updated_at: string;
}

/** サーバ順（`updated_at DESC, id DESC`）を維持する。 */
export interface NotePageTitleIndexResponse {
  items: NotePageTitleItem[];
}

/** `preview` は `content_preview`、`thumbnail` は `thumbnail_url` の同梱を要求する。 */
export type NotePageWindowInclude = "preview" | "thumbnail";

/** `content_preview` / `thumbnail_url` は `?include=` で要求された場合のみ非 null。 */
export interface NotePageWindowItem {
  id: string;
  owner_id: string;
  note_id: string;
  source_page_id: string | null;
  title: string | null;
  content_preview: string | null;
  thumbnail_url: string | null;
  source_url: string | null;
  created_at: string;
  updated_at: string;
  is_deleted: boolean;
}

/** `next_cursor` が `null` なら末尾まで到達済み。 */
export interface NotePageWindowResponse {
  items: NotePageWindowItem[];
  next_cursor: string | null;
}

export interface SnapshotListResponse {
  snapshots: SnapshotListItem[];
}

export interface SnapshotListItem {
  id: string;
  version: number;
  content_text: string | null;
  created_by: string | null;
  created_by_email: string | null;
  trigger: "auto" | "restore" | "pre-restore";
  created_at: string;
}

export interface SnapshotDetailResponse {
  id: string;
  version: number;
  ydoc_state: string; // base64
  content_text: string | null;
  created_by: string | null;
  created_by_email: string | null;
  trigger: "auto" | "restore" | "pre-restore";
  created_at: string;
}

export interface RestoreSnapshotResponse {
  version: number;
  snapshot_id: string;
}

export interface NoteInvitationInfo {
  /** ISO 8601 */
  expiresAt: string;
  /** ISO 8601。初回送信前は null */
  lastEmailSentAt: string | null;
  /** 初回 + 再送の合計 */
  emailSendCount: number;
}

export interface NoteMemberItem {
  note_id: string;
  member_email: string;
  role: string;
  status: "pending" | "accepted" | "declined";
  invited_by_user_id: string;
  created_at: string;
  updated_at: string;
  /** accepted 済みで招待行が無い場合などは null */
  invitation?: NoteInvitationInfo | null;
}

export interface ResendInvitationResponse {
  resent: boolean;
}

export interface InvitationInfoResponse {
  noteId: string;
  noteTitle: string;
  inviterName: string;
  role: "viewer" | "editor";
  memberEmail: string;
  isExpired: boolean;
  isUsed: boolean;
}

export interface AcceptInvitationResponse {
  noteId: string;
  role: string;
  status: "accepted";
}

export interface SendInvitationEmailLinkResponse {
  sent: true;
  memberEmail: string;
  /** UI カウントダウン用 */
  retryAfterSec: number;
}

// ── Invite Links (share links — epic #657 / issue #660) ────────────────────

/** `valid` 以外は UI でブロッキングメッセージを表示する。 */
export type InviteLinkStatus = "valid" | "revoked" | "expired" | "exhausted";

export interface InviteLinkPreviewResponse {
  status: InviteLinkStatus;
  noteId: string;
  noteTitle: string;
  inviterName: string;
  role: "viewer" | "editor";
  expiresAt: string;
  /** null = 無制限 */
  remainingUses: number | null;
  maxUses: number | null;
  usedCount: number;
  requireSignIn: boolean;
  label: string | null;
}

export interface InviteLinkRedeemResponse {
  noteId: string;
  role: "viewer" | "editor";
  isNewRedemption: boolean;
  alreadyMember: boolean;
  status: "accepted";
}

export interface CreateInviteLinkBody {
  role?: "viewer" | "editor";
  expiresInMs?: number;
  maxUses?: number | null;
  label?: string | null;
  /** サーバーは viewer の `false` を拒否し、editor では `true` に上書きする。型を `true` に絞ってクライアント側のバグをコンパイル時に検出する。 */
  requireSignIn?: true;
}

export interface InviteLinkRow {
  id: string;
  note_id: string;
  token: string;
  role: "viewer" | "editor";
  created_by_user_id: string;
  expires_at: string;
  max_uses: number | null;
  used_count: number;
  revoked_at: string | null;
  require_sign_in: boolean;
  label: string | null;
  created_at: string;
}

// ── Domain access (epic #657 / issue #663) ────────────────────────────────

export interface DomainAccessRow {
  id: string;
  note_id: string;
  domain: string;
  role: "viewer" | "editor";
  created_by_user_id: string;
  /** v1 では常に null（v2 で DNS-TXT 検証時に設定） */
  verified_at: string | null;
  created_at: string;
}

export interface CreateDomainAccessBody {
  /** 小文字、`@` なし。サーバーが正規化・フリーメール拒否を行う。 */
  domain: string;
  role?: "viewer" | "editor";
}
