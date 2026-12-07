/** `plan` は契約上のプラン（解約予約中の Pro でも "pro"）。実際に使える機能のティアは使用量 API で別途判定する。 */
export interface SubscriptionState {
  plan: "free" | "pro";
  status: string;
  billingInterval: "monthly" | "yearly" | null;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  externalId: string | null;
  usage: {
    consumedUnits: number;
    budgetUnits: number;
    remainingUnits: number;
    usagePercent: number;
  };
}

const getAIAPIBaseUrl = () => (import.meta.env.VITE_API_BASE_URL as string) ?? "";

const FREE_FALLBACK_STATE: SubscriptionState = {
  plan: "free",
  status: "active",
  billingInterval: null,
  currentPeriodStart: null,
  currentPeriodEnd: null,
  externalId: null,
  usage: { consumedUnits: 0, budgetUnits: 1500, remainingUnits: 1500, usagePercent: 0 },
};

/** 共有シングルトンを変異させて後続に漏らさないよう、毎回新しいコピーを返す。 */
export function createFreeSubscriptionState(): SubscriptionState {
  return {
    ...FREE_FALLBACK_STATE,
    usage: { ...FREE_FALLBACK_STATE.usage },
  };
}

function parseBillingInterval(raw: unknown): SubscriptionState["billingInterval"] {
  return raw === "monthly" || raw === "yearly" ? raw : null;
}

/** `plan` は契約上のプランで、実効ティアではない。401 のとき `AUTH_REQUIRED` を throw する。 */
export async function fetchSubscription(): Promise<SubscriptionState> {
  const apiBaseUrl = getAIAPIBaseUrl();
  if (!apiBaseUrl) {
    return createFreeSubscriptionState();
  }

  const response = await fetch(`${apiBaseUrl}/api/ai/subscription`, {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
    },
    credentials: "include",
  });

  if (response.status === 401) {
    throw new Error("AUTH_REQUIRED");
  }

  if (!response.ok) {
    throw new Error("Failed to fetch subscription");
  }

  const raw = (await response.json()) as {
    plan: "free" | "pro";
    subscription?: {
      plan?: "free" | "pro";
      status?: string;
      billingInterval?: string | null;
      currentPeriodStart?: string | null;
      currentPeriodEnd?: string | null;
      externalId?: string | null;
      // Legacy snake_case fields kept for compatibility with older API responses.
      // 古い API レスポンスとの互換用に残しているスネークケースフィールド。
      billing_interval?: string | null;
      current_period_start?: string | null;
      current_period_end?: string | null;
      external_id?: string | null;
    } | null;
    usage?: Partial<SubscriptionState["usage"]>;
  };

  const sub = raw.subscription;
  // Prefer the subscription's own plan so canceled / past_due Pro subscriptions
  // surface as `"pro"` — `raw.plan` reflects the effective access tier, which
  // downgrades to `"free"` for non-active subscriptions.
  // サブスクリプション自身のプランを優先することで、解約予約中や past_due の Pro でも
  // `"pro"` として扱える。`raw.plan` は実効ティアなので非アクティブ時は `"free"` に落ちる。
  const plan = sub?.plan ?? raw.plan;
  const currentPeriodStart = sub?.currentPeriodStart ?? sub?.current_period_start ?? null;
  const currentPeriodEnd = sub?.currentPeriodEnd ?? sub?.current_period_end ?? null;
  const externalId = sub?.externalId ?? sub?.external_id ?? null;
  const billingInterval = parseBillingInterval(sub?.billingInterval ?? sub?.billing_interval);

  const budgetUnits = raw.usage?.budgetUnits ?? 0;
  const consumedUnits = raw.usage?.consumedUnits ?? 0;
  const remainingUnits = raw.usage?.remainingUnits ?? Math.max(0, budgetUnits - consumedUnits);
  const usagePercent = raw.usage?.usagePercent ?? 0;

  return {
    plan,
    status: sub?.status ?? "active",
    billingInterval,
    currentPeriodStart: currentPeriodStart != null ? String(currentPeriodStart) : null,
    currentPeriodEnd: currentPeriodEnd != null ? String(currentPeriodEnd) : null,
    externalId: externalId != null ? String(externalId) : null,
    usage: { consumedUnits, budgetUnits, remainingUnits, usagePercent },
  };
}

export type BillingInterval = "monthly" | "yearly";

/** `customerExternalId` は JWT からバックエンドが取り出すため、クライアントは userId を渡さない。 */
export async function openProCheckout(billingInterval: BillingInterval): Promise<void> {
  const apiBaseUrl = getAIAPIBaseUrl();
  if (!apiBaseUrl) {
    console.error("API base URL not configured");
    return;
  }

  const productId =
    billingInterval === "yearly"
      ? import.meta.env.VITE_POLAR_PRO_YEARLY_PRODUCT_ID
      : import.meta.env.VITE_POLAR_PRO_MONTHLY_PRODUCT_ID;

  if (!productId) {
    console.error("Polar product ID not configured");
    return;
  }

  const response = await fetch(`${apiBaseUrl}/api/checkout`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    credentials: "include",
    body: JSON.stringify({ productId }),
  });

  if (response.status === 401) {
    console.error("Auth token not available");
    return;
  }

  if (!response.ok) {
    console.error("Failed to create checkout session");
    return;
  }

  const { url } = (await response.json()) as { url: string };
  window.open(url, "_blank", "noopener,noreferrer");
}

export async function openCustomerPortal(): Promise<void> {
  const apiBaseUrl = getAIAPIBaseUrl();
  if (!apiBaseUrl) {
    throw new Error("API base URL not configured");
  }

  const response = await fetch(`${apiBaseUrl}/api/customer-portal`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    credentials: "include",
  });

  if (response.status === 401) {
    throw new Error("Auth token not available");
  }

  if (!response.ok) {
    const data = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(data?.error ?? "Failed to get customer portal URL");
  }

  const { url } = (await response.json()) as { url: string };
  window.open(url, "_blank", "noopener,noreferrer");
}

// ---------------------------------------------------------------------------
// Subscription management API (in-app management)
// サブスクリプション管理 API（アプリ内での管理操作）
// ---------------------------------------------------------------------------

async function subscriptionApiCall<T>(
  path: string,
  method: "GET" | "POST" = "GET",
  body?: Record<string, unknown>,
): Promise<T> {
  const apiBaseUrl = getAIAPIBaseUrl();
  if (!apiBaseUrl) throw new Error("API base URL not configured");

  const response = await fetch(`${apiBaseUrl}/api/subscription${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

  if (response.status === 401) throw new Error("AUTH_REQUIRED");
  if (!response.ok) {
    const data = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(data?.error ?? "Request failed");
  }
  return (await response.json()) as T;
}

export async function cancelSubscription(): Promise<{ success: boolean; message: string }> {
  return subscriptionApiCall("/cancel", "POST");
}

export async function reactivateSubscription(): Promise<{ success: boolean; message: string }> {
  return subscriptionApiCall("/reactivate", "POST");
}

export async function changeBillingInterval(
  billingInterval: BillingInterval,
): Promise<{ success: boolean; message: string }> {
  return subscriptionApiCall("/change-plan", "POST", { billingInterval });
}
