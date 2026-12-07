export interface PageSnapshot {
  id: string;
  version: number;
  contentText: string | null;
  createdBy: string | null;
  createdByEmail: string | null;
  trigger: "auto" | "restore" | "pre-restore";
  createdAt: string;
}

export interface PageSnapshotDetail extends PageSnapshot {
  ydocState: string; // base64
}
