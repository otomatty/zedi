export type AdminEnvironmentLabel = "production" | "development";

export function getAdminEnvironmentLabel(): AdminEnvironmentLabel | null {
  const raw = import.meta.env?.VITE_ENV_LABEL?.trim().toLowerCase();
  if (raw === "production" || raw === "development") {
    return raw;
  }
  return null;
}

export function isNonProductionAdminBuild(): boolean {
  return getAdminEnvironmentLabel() === "development";
}
