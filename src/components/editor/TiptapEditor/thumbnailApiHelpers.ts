/** REST API と同じ VITE_API_BASE_URL を使う。末尾スラッシュは除き、未設定なら window.location.origin。 */
export const getThumbnailApiBaseUrl = (): string => {
  const env = import.meta.env.VITE_API_BASE_URL;
  if (typeof env === "string" && env.trim() !== "") return env.trim().replace(/\/$/, "");
  return typeof window !== "undefined" ? window.location.origin : "";
};
