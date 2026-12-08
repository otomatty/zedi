export interface SharedNoteSummary {
  id: string;
  title: string;
  color: number | null;
  members: number;
  link: boolean;
}

export interface DeletionSummary {
  email: string;
  owned: { notes: number; pages: number };
  shared: SharedNoteSummary[];
  memberOf: number;
}

export type AccountDeletionRefusal = "reverification_required" | "email_mismatch" | "unexpected";

export class AccountDeletionError extends Error {
  constructor(readonly reason: AccountDeletionRefusal) {
    super(reason);
  }
}

export interface AccountApi {
  deletionSummary: () => Promise<DeletionSummary>;
  deleteAccount: (email: string) => Promise<void>;
}

export const accountApi: AccountApi = {
  async deletionSummary() {
    const res = await fetch("/api/account/deletion-summary");
    if (!res.ok) throw new AccountDeletionError("unexpected");
    return (await res.json()) as DeletionSummary;
  },
  async deleteAccount(email) {
    const res = await fetch("/api/account", {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email }),
    });
    if (res.ok) return;
    const error = ((await res.json().catch(() => null)) as { error?: unknown } | null)?.error;
    throw new AccountDeletionError(
      error === "reverification_required" || error === "email_mismatch" ? error : "unexpected",
    );
  },
};
