import { useContext, useLayoutEffect } from "hono/jsx/dom";
import { secondFactorApi } from "../secondFactorApi";
import { hasLowRecoveryCodes } from "./lowRecoveryCodes";
import { QueryClientContext, useQuery } from "./query";

const statusKey = "second-factor-status";

export function useLowRecoveryCodes(userId: string, enabled: boolean): number | undefined {
  const client = useContext(QueryClientContext);
  const status = useQuery({
    queryKey: [statusKey, userId],
    queryFn: secondFactorApi.status,
    refetchOnWindowFocus: false,
    retry: false,
    enabled,
  });

  useLayoutEffect(() => {
    if (!client || !enabled) return;
    return () => {
      // 画面を離れたときの取得が、変更前に始まった取得を使い回さないようにする。
      void client.cancelQueries({ queryKey: [statusKey, userId] });
    };
  }, [client, enabled, userId]);

  if (
    !enabled ||
    !status.isEnabled ||
    !status.isFetchedAfterMount ||
    !status.isSuccess ||
    status.fetchStatus !== "idle"
  ) {
    return undefined;
  }
  const remaining = status.data.recoveryCodesRemaining;
  return hasLowRecoveryCodes(remaining) ? remaining : undefined;
}
