const KEY = "zedi:account-deleted";

/** サインイン画面で一度だけ見せる。ストレージが使えなくても削除そのものは止めない。 */
export function markAccountDeleted(): void {
  try {
    sessionStorage.setItem(KEY, "1");
  } catch {
    // 通知が出ないだけ。
  }
}

export function takeAccountDeletedNotice(): boolean {
  try {
    const shown = sessionStorage.getItem(KEY) === "1";
    sessionStorage.removeItem(KEY);
    return shown;
  } catch {
    return false;
  }
}
