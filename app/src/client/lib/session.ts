export interface Me {
  user: { id: string; email: string; name: string };
  defaultNoteId: string;
}

export type SessionState =
  | { status: "loading" }
  | { status: "signedOut" }
  // Google 済みで、2 段階目が未登録または未入力。
  | { status: "secondFactor" }
  | { status: "signedIn"; me: Me }
  // `/api/me` に届かず、キャッシュもない(初回訪問前のオフライン)。
  | { status: "unavailable" };

export function createSessionStore(fetchMe: () => Promise<Me | null | "secondFactor">): {
  get: () => SessionState;
  subscribe(listener: () => void): () => boolean;
  refresh(): Promise<void>;
  signOut(): void;
} {
  let state: SessionState = { status: "loading" };
  const listeners = new Set<() => void>();
  const set = (next: SessionState) => {
    state = next;
    listeners.forEach((listener) => listener());
  };
  return {
    get: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async refresh() {
      try {
        const me = await fetchMe();
        if (me === "secondFactor") set({ status: "secondFactor" });
        else set(me ? { status: "signedIn", me } : { status: "signedOut" });
      } catch {
        set({ status: "unavailable" });
      }
    },
    signOut() {
      set({ status: "signedOut" });
    },
  };
}
