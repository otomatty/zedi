/** APNG は MIME type が `image/png` で静止画と区別できないため、acTL チャンクが最初の IDAT より前にあるかで判定する(Issue #264)。 */

// PNG シグネチャ（先頭 8 バイト）
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** PNG 以外・破損・判定不能なら false(変換は通常どおり行われる)。 */
export async function isAnimatedPng(file: File | Blob): Promise<boolean> {
  try {
    // acTL は仕様上 IDAT より前（＝ファイル先頭付近）に現れるため、
    // 巨大な PNG でも先頭の一部だけ読めば判定できる。モバイル等での OOM を避けるため
    // ファイル全体ではなく先頭 1MB のみをメモリに読み込む。
    const slice = file.slice(0, 1024 * 1024);
    const buffer = await slice.arrayBuffer();
    const bytes = new Uint8Array(buffer);

    // PNG シグネチャを満たさなければ PNG ではない
    if (bytes.length < PNG_SIGNATURE.length) {
      return false;
    }
    for (let i = 0; i < PNG_SIGNATURE.length; i++) {
      if (bytes[i] !== PNG_SIGNATURE[i]) {
        return false;
      }
    }

    const view = new DataView(buffer);
    // シグネチャの後ろからチャンク（length: 4B, type: 4B, data, CRC: 4B）を走査する
    let offset = PNG_SIGNATURE.length;
    while (offset + 8 <= bytes.length) {
      const length = view.getUint32(offset);
      const type = String.fromCharCode(
        bytes[offset + 4],
        bytes[offset + 5],
        bytes[offset + 6],
        bytes[offset + 7],
      );

      if (type === "acTL") {
        return true;
      }
      // acTL は IDAT より前に現れる。IDAT に達したら APNG ではない
      if (type === "IDAT") {
        return false;
      }

      // 次のチャンクへ: length(4) + type(4) + data(length) + CRC(4)
      offset += 12 + length;
    }

    return false;
  } catch {
    return false;
  }
}
