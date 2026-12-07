import { useEffect, useState, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useSession } from "@/lib/auth/authClient";

const SESSION_WAIT_TIMEOUT_MS = 15_000;
/**
 * オープンリダイレクト防止(CodeQL)の許可リスト。`/home` は #825 で廃止したが、旧ブックマーク救済のため残す(ルート側で `/notes/me` へ内部リダイレクト)。
 */
const ALLOWED_RETURN_PATHS = ["/notes/me", "/home", "/invite", "/mcp/authorize"] as const;

/**
 * `/invite-links/:token` のような動的セグメント 1 つのパスの許可プレフィックス。外すと共有リンクからの復帰が /home に落ちる (#672)。
 */
const ALLOWED_RETURN_PREFIXES = ["/invite-links/"] as const;

/**
 * pathname は許可リストの定数だけから作る(CodeQL のオープンリダイレクト対策)。
 */
function getSafeReturnTarget(returnTo: string | null): string {
  if (!returnTo?.startsWith("/") || returnTo.startsWith("//")) return "/notes/me";
  try {
    const parsed = new URL(returnTo, "http://dummy");
    const exact = ALLOWED_RETURN_PATHS.find((p) => p === parsed.pathname);
    if (exact) return exact + (parsed.search ?? "") + (parsed.hash ?? "");

    // 許可プレフィックス + 1 セグメント（スラッシュを含まない）のみを許可する。
    // 定数プレフィックスに `encodeURIComponent` 後の値を連結するため、CodeQL の
    // オープンリダイレクト検出も満たせる。
    // Match `<prefix>/<single-segment>` only, where the segment is rebuilt via
    // encodeURIComponent to keep CodeQL happy and avoid open-redirect payloads.
    for (const prefix of ALLOWED_RETURN_PREFIXES) {
      if (!parsed.pathname.startsWith(prefix)) continue;
      const rest = parsed.pathname.slice(prefix.length);
      if (!rest || rest.includes("/")) continue;
      const safeRest = encodeURIComponent(decodeURIComponent(rest));
      return prefix + safeRest + (parsed.search ?? "") + (parsed.hash ?? "");
    }
    return "/notes/me";
  } catch {
    return "/notes/me";
  }
}

export default function AuthCallback() {
  const { t } = useTranslation();
  const { data: session, isPending } = useSession();
  const [error, setError] = useState<string | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasTimedOutRef = useRef(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const errorParam = params.get("error");
    const errorDescription = params.get("error_description");

    if (errorParam) {
      const raw = errorDescription || errorParam;
      const safe = String(raw ?? "").replace(/[<>"'`]/g, "");
      queueMicrotask(() => setError(safe || t("common.error")));
      return;
    }

    if (!isPending && session) {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
      const target = getSafeReturnTarget(params.get("returnTo"));
      window.location.assign(target);
      return;
    }

    if (!isPending && !session && !timeoutRef.current && !hasTimedOutRef.current) {
      timeoutRef.current = setTimeout(() => {
        timeoutRef.current = null;
        hasTimedOutRef.current = true;
        setError(t("auth.callbackTimeout"));
      }, SESSION_WAIT_TIMEOUT_MS);
    }

    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
    };
  }, [session, isPending, t]);

  if (error) {
    return (
      <div className="bg-background flex min-h-screen flex-col items-center justify-center p-4">
        <p className="text-destructive mb-4">{error}</p>
        <a href="/sign-in" className="text-primary hover:underline">
          {t("auth.backToSignIn")}
        </a>
      </div>
    );
  }

  return (
    <div className="bg-background flex min-h-screen flex-col items-center justify-center p-4">
      <p className="text-muted-foreground">{t("auth.signingIn")}</p>
    </div>
  );
}
