import type { Env } from "../env";

type GateConfig = { state: "off" } | { state: "misconfigured" } | { state: "on"; secret: string };

/**
 * Enable the gate only when explicitly required, and close it if the secret is missing or short.
 * 門番は明示的に要求された場合だけ有効にし、合言葉がないか短すぎる場合は閉じる。
 */
export function readGateConfig(env: Pick<Env, "STAGING_GATE" | "STAGING_GATE_SECRET">): GateConfig {
  if (env.STAGING_GATE !== "required") return { state: "off" };
  const secret = env.STAGING_GATE_SECRET;
  if (secret === undefined || secret.length < 32) return { state: "misconfigured" };
  return { state: "on", secret };
}
