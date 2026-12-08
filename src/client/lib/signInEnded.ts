const KEY = "zedi:sign-in-ended";

/** 利用者自身のサインアウト以外でサインインが終わったとき、サインイン画面で一度だけ見せる。 */
export function markSignInEnded(): void {
  try {
    sessionStorage.setItem(KEY, "1");
  } catch {
    // 案内が出ないだけ。
  }
}

export function takeSignInEndedNotice(): boolean {
  try {
    const shown = sessionStorage.getItem(KEY) === "1";
    sessionStorage.removeItem(KEY);
    return shown;
  } catch {
    return false;
  }
}
