import type {
  ConnectionsResponse,
  MemberListResponse,
  NoteListResponse,
  NoteSummary,
  NoteVisibility,
  PageCard,
  PageDetail,
  PageListResponse,
  SearchResponse,
  TagListResponse,
} from "../shared/types";
import { STAGING_GATE_ERROR } from "../shared/stagingGate";
import type { Me } from "./lib/session";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    url: string,
  ) {
    super(`${status} ${url}`);
  }
}

async function checkedFetch(url: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(url, init);
  if (!res.ok) throw new ApiError(res.status, url);
  return res;
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  return (await checkedFetch(url, init)).json() as Promise<T>;
}

async function write(
  url: string,
  method: "POST" | "PATCH" | "DELETE",
  body?: object,
): Promise<void> {
  await checkedFetch(url, {
    method,
    ...(body && {
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  });
}

export async function fetchMe(): Promise<Me | null | "secondFactor" | "stagingGate"> {
  const res = await fetch("/api/me");
  if (res.status === 401) {
    const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
    return body?.error === STAGING_GATE_ERROR ? "stagingGate" : null;
  }
  if (res.status === 403) {
    const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
    if (body?.error === "second_factor_required") return "secondFactor";
  }
  if (!res.ok) throw new ApiError(res.status, "/api/me");
  return (await res.json()) as Me;
}

export type NoteDetail = Pick<NoteSummary, "id" | "title" | "role" | "visibility" | "color">;

type MemberRole = "editor" | "viewer";

const noteUrl = (id: string) => `/api/notes/${encodeURIComponent(id)}`;
const memberUrl = (noteId: string, userId: string) =>
  `${noteUrl(noteId)}/members/${encodeURIComponent(userId)}`;
const pageUrl = (id: string) => `/api/pages/${encodeURIComponent(id)}`;

export const fetchNotes = (): Promise<NoteListResponse> => request<NoteListResponse>("/api/notes");

export const fetchNote = (id: string): Promise<NoteDetail> => request<NoteDetail>(noteUrl(id));

export const createNote = (title: string, color: number | null): Promise<{ id: string }> =>
  request<{ id: string }>("/api/notes", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ title, color }),
  });

export const updateNote = (
  id: string,
  changes: { title?: string; color?: number | null },
): Promise<void> => write(noteUrl(id), "PATCH", changes);

export const deleteNote = (id: string): Promise<void> => write(noteUrl(id), "DELETE");

export const setNoteVisibility = (id: string, visibility: NoteVisibility): Promise<void> =>
  write(noteUrl(id), "PATCH", { visibility });

export const fetchMembers = (id: string): Promise<MemberListResponse> =>
  request<MemberListResponse>(`${noteUrl(id)}/members`);

export const inviteMember = (id: string, email: string, role: MemberRole): Promise<void> =>
  write(`${noteUrl(id)}/members`, "POST", { email, role });

export const updateMember = (id: string, userId: string, role: MemberRole): Promise<void> =>
  write(memberUrl(id, userId), "PATCH", { role });

export const removeMember = (id: string, userId: string): Promise<void> =>
  write(memberUrl(id, userId), "DELETE");

export const fetchTags = (id: string): Promise<TagListResponse> =>
  request<TagListResponse>(`${noteUrl(id)}/tags`);

export const fetchPinnedPages = (id: string): Promise<{ items: PageCard[] }> =>
  request<{ items: PageCard[] }>(`${noteUrl(id)}/pinned`);

// 100 件ずつ読む。
export const fetchPageList = (
  noteId: string,
  cursor: string | null,
  tag?: string,
): Promise<PageListResponse> => {
  const params = new URLSearchParams({ limit: "100" });
  if (cursor) params.set("cursor", cursor);
  if (tag) params.set("tag", tag);
  return request<PageListResponse>(`${noteUrl(noteId)}/pages?${params}`);
};

export const setPagePinned = (id: string, pinned: boolean): Promise<void> =>
  write(pageUrl(id), "PATCH", { pinned });

export const setPageTitle = (id: string, title: string): Promise<void> =>
  write(pageUrl(id), "PATCH", { title });

export const fetchConnections = (id: string): Promise<ConnectionsResponse> =>
  request<ConnectionsResponse>(`${pageUrl(id)}/connections`);

export const fetchAiUsage = (): Promise<{ limit: number; remaining: number }> =>
  request<{ limit: number; remaining: number }>("/api/ai/usage");

export const fetchPage = (id: string): Promise<PageDetail> => request<PageDetail>(pageUrl(id));

export const searchPages = (q: string): Promise<SearchResponse> =>
  request<SearchResponse>(`/api/search?q=${encodeURIComponent(q)}`);

// クライアント生成 id で作るので、再送しても 1 件だけ作られる。
export const createPage = (noteId: string, title: string, id: string): Promise<{ id: string }> =>
  request<{ id: string }>(`${noteUrl(noteId)}/pages`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ id, title }),
  });

const abortError = () => new DOMException("aborted", "AbortError");

// fetch はアップロードの進み具合が取れないので XMLHttpRequest を使う。
export function uploadImage(
  noteId: string,
  file: File,
  { signal, onProgress }: { signal: AbortSignal; onProgress: (ratio: number | null) => void },
): Promise<{ src: string }> {
  const url = `/api/notes/${encodeURIComponent(noteId)}/images`;
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(abortError());
    const xhr = new XMLHttpRequest();
    const onAbort = () => xhr.abort();
    signal.addEventListener("abort", onAbort, { once: true });
    const settle = (fn: () => void) => {
      signal.removeEventListener("abort", onAbort);
      fn();
    };
    xhr.upload.onprogress = (event) =>
      onProgress(event.lengthComputable && event.total > 0 ? event.loaded / event.total : null);
    xhr.onload = () =>
      settle(() => {
        if (xhr.status !== 201) return reject(new ApiError(xhr.status, url));
        try {
          const body = JSON.parse(xhr.responseText) as { src?: unknown };
          if (typeof body.src === "string") return resolve({ src: body.src });
        } catch {
          // 下の不正な応答として扱う。
        }
        reject(new Error(`unexpected response from ${url}`));
      });
    xhr.onerror = () => settle(() => reject(new Error(`network error: ${url}`)));
    xhr.onabort = () => settle(() => reject(abortError()));
    xhr.open("POST", url);
    xhr.setRequestHeader("content-type", file.type);
    xhr.send(file);
  });
}
