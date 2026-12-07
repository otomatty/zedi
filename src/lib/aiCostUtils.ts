import type { AIModel } from "@/types/ai";

/** リストに Sonnet が無いときの `input_cost_units` のフォールバック。 */
const SONNET_BASELINE_FALLBACK = 100;

/** id または displayName に "sonnet" を含むモデルの inputCostUnits を基準値とする。 */
export function getSonnetBaseline(models: AIModel[]): number {
  const sonnet = models.find(
    (m) =>
      m.id.toLowerCase().includes("sonnet") ||
      (m.displayName ?? "").toLowerCase().includes("sonnet"),
  );
  if (sonnet?.inputCostUnits && sonnet.inputCostUnits > 0) {
    return sonnet.inputCostUnits;
  }
  const positiveCosts = models.map((m) => m.inputCostUnits).filter((v) => v > 0);
  if (positiveCosts.length === 0) return SONNET_BASELINE_FALLBACK;
  return Math.min(...positiveCosts);
}

/** Sonnet を 1x とする。安いモデルは小数（0.5x, 0.02x）、高いモデルは整数（5x, 25x）で表す。 */
export function formatCostMultiplierLabel(inputCostUnits: number, baseline: number): string {
  if (inputCostUnits <= 0 || baseline <= 0) return "1x";
  const ratio = inputCostUnits / baseline;
  if (ratio >= 10) return `${Math.round(ratio)}x`;
  if (ratio >= 1) return `${ratio.toFixed(1)}x`;
  if (ratio >= 0.1) return `${ratio.toFixed(1)}x`;
  if (ratio >= 0.01) return `${ratio.toFixed(2)}x`;
  return ratio < 0.001 ? "<0.01x" : `${ratio.toFixed(2)}x`;
}
