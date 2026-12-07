import { routes } from "../routes";
import { matchRoute } from "./router";

const FALLBACK = "/notes";

// 制御文字とバックスラッシュは、ブラウザや URL の解釈の差でオープンリダイレクトになり得る。
// eslint-disable-next-line no-control-regex
const UNSAFE = /[\u0000-\u001f\u007f\\]/;

/** サインイン後に開く同一オリジンのパス。アプリのルート以外は `/notes`。 */
export function signInReturnPath(pathname: string, search: string): string {
  if (!pathname.startsWith("/") || pathname.startsWith("//")) return FALLBACK;
  if (UNSAFE.test(pathname) || UNSAFE.test(search)) return FALLBACK;
  if (pathname === "/" || !matchRoute(routes, pathname)) return FALLBACK;
  return `${pathname}${search}`;
}
