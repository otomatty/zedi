import { encode } from "uqr";

// 静かな領域(モジュール数)。QR 規格は 4 を求める。
const QUIET_ZONE = 4;

export function qrCode(text: string): { size: number; path: string } {
  const { size, data } = encode(text, { border: QUIET_ZONE, ecc: "M" });
  let path = "";
  data.forEach((row, y) =>
    row.forEach((dark, x) => {
      if (dark) path += `M${x} ${y}h1v1h-1z`;
    }),
  );
  return { size, path };
}
