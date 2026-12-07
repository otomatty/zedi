import type { RouteDef } from "./lib/router";

export type PageId = "notes" | "noteIndex" | "editor" | "new" | "ai" | "security";

// window に触れない定義。サインイン後の戻り先の判定も同じ一覧を使う。
export const routes: readonly RouteDef<PageId>[] = [
  // Online, the Worker redirects `/` to `/notes`; offline, the cached app shell lands here.
  { path: "/", value: "notes" },
  { path: "/notes", value: "notes" },
  { path: "/notes/:id", value: "editor" },
  { path: "/n", value: "noteIndex" },
  { path: "/n/:noteId", value: "notes" },
  { path: "/new", value: "new" },
  { path: "/ai", value: "ai" },
  { path: "/settings/security", value: "security" },
];
