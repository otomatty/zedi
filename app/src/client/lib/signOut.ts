export interface SignOutDeps {
  // Better Auth は throw せず `{ error }` で返す。
  endServerSession: () => Promise<{ error?: unknown } | null | undefined>;
  clearOfflineData: () => Promise<void>;
  clearQueries: () => void;
  endLocalSession: () => void;
}

export async function signOut(deps: SignOutDeps): Promise<boolean> {
  try {
    const result = await deps.endServerSession();
    if (result?.error) return false;
  } catch {
    return false;
  }
  await deps.clearOfflineData();
  deps.clearQueries();
  deps.endLocalSession();
  return true;
}
