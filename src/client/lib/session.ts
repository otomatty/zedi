export interface Me {
  user: { id: string; email: string; name: string };
  defaultNoteId: string;
}

export type SessionState =
  | { status: "loading" }
  | { status: "signedOut" }
  // Google 済みで、2 段階目が未登録または未入力。
  | { status: "secondFactor" }
  // staging の合言葉をまだ通っていない。サインインの成否とは無関係。
  | { status: "stagingGate" }
  | { status: "signedIn"; me: Me }
  // `/api/me` に届かず、キャッシュもない(初回訪問前のオフライン)。
  | { status: "unavailable" };

export function createSessionStore(
  fetchMe: () => Promise<Me | null | "secondFactor" | "stagingGate">,
  { onSignInEnded }: { onSignInEnded?: () => void } = {},
): {
  get: () => SessionState;
  subscribe(listener: () => void): () => boolean;
  refresh(): Promise<void>;
  confirmSignedIn(): Promise<void>;
  signOut(): void;
} {
  let state: SessionState = { status: "loading" };
  // 状態とは別に持つ。通信エラー(unavailable)を挟んでも、後から来る 401 を「終えられた」と判断できるように。
  let wasSignedIn = false;
  const listeners = new Set<() => void>();
  const set = (next: SessionState) => {
    state = next;
    listeners.forEach((listener) => listener());
  };
  const endSignIn = () => {
    wasSignedIn = false;
    onSignInEnded?.();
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
        // 利用者自身のサインアウトは `signOut()` を通る。画面が切り替わる前に案内の印を付ける。
        if (me === null && wasSignedIn) endSignIn();
        // 門番の通行証が切れただけなので wasSignedIn は変えない(端末のデータを捨てない)。
        if (me === "stagingGate") set({ status: "stagingGate" });
        else if (me === "secondFactor") set({ status: "secondFactor" });
        else if (me) {
          wasSignedIn = true;
          set({ status: "signedIn", me });
        } else set({ status: "signedOut" });
      } catch {
        set({ status: "unavailable" });
      }
    },
    // 再接続の拒否など、4401 を経ない終了を拾う。通信エラーや 2 段階目では状態を変えない。
    async confirmSignedIn() {
      if (!wasSignedIn) return;
      try {
        const me = await fetchMe();
        if (me === "stagingGate") {
          set({ status: "stagingGate" });
        } else if (me === null) {
          endSignIn();
          set({ status: "signedOut" });
        } else if (me !== "secondFactor" && state.status === "signedIn") {
          set({ status: "signedIn", me });
        }
      } catch {
        // 通信エラーでは何も消さない。
      }
    },
    signOut() {
      wasSignedIn = false;
      set({ status: "signedOut" });
    },
  };
}
