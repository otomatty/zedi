export const SIDEBAR_COOKIE_NAME = "sidebar:state";

/**
 * 秒。
 */
export const SIDEBAR_COOKIE_MAX_AGE = 60 * 60 * 24 * 7;

export function readSidebarOpenFromCookie(): boolean | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie
    .split(";")
    .map((s) => s.trim())
    .find((s) => s.startsWith(`${SIDEBAR_COOKIE_NAME}=`));
  const value = match?.split("=")[1];
  if (value === "true") return true;
  if (value === "false") return false;
  return null;
}

export const SIDEBAR_WIDTH = "14rem";

export const SIDEBAR_WIDTH_MOBILE = "18rem";

export const SIDEBAR_WIDTH_ICON = "3rem";

export const SIDEBAR_KEYBOARD_SHORTCUT = "b";
