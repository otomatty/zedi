export type NoteVisibility = "private" | "public" | "unlisted" | "restricted";

export type NoteEditPermission = "owner_only" | "members_editors" | "any_logged_in";

export type NoteMemberRole = "viewer" | "editor";

export type NoteMemberStatus = "pending" | "accepted" | "declined";

export type NoteAccessRole = "owner" | "editor" | "viewer" | "guest" | "none";

export interface Note {
  id: string;
  ownerUserId: string;
  title: string;
  visibility: NoteVisibility;
  editPermission: NoteEditPermission;
  isOfficial: boolean;
  isDefault: boolean;
  viewCount: number;
  /** オーナー宣言の既定値。ユーザーは localStorage で個別に上書きできる。 */
  showTagFilterBar: boolean;
  /** フィルタバーの既定選択タグ（小文字キー、`__none__` トークンを含み得る）。 */
  defaultFilterTags: string[];
  createdAt: number;
  updatedAt: number;
  isDeleted: boolean;
}

export interface NoteSummary extends Note {
  role: NoteAccessRole;
  pageCount: number;
  memberCount: number;
}

export interface NoteMemberInvitation {
  /** 有効期限（ミリ秒 epoch） */
  expiresAt: number;
  /** 直近の送信日時（ミリ秒 epoch）。未送信なら null。 */
  lastEmailSentAt: number | null;
  /** 送信回数 / Total number of sends */
  emailSendCount: number;
}

export interface NoteMember {
  noteId: string;
  memberEmail: string;
  role: NoteMemberRole;
  status: NoteMemberStatus;
  invitedByUserId: string;
  createdAt: number;
  updatedAt: number;
  isDeleted: boolean;
  /** accepted 後も招待情報は保持されうる。 */
  invitation: NoteMemberInvitation | null;
}

export interface NoteAccess {
  role: NoteAccessRole;
  visibility: NoteVisibility;
  editPermission: NoteEditPermission;
  canView: boolean;
  canEdit: boolean;
  canManageMembers: boolean;
  canDeletePage: (addedByUserId: string) => boolean;
}
