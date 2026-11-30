// 1 枚のレシートを「正面に直す → 読む → 項目を取り出す」まで通す。
import { detectQuad, rotateCanvas, warpToFront } from "./image/rectify";
import { recognize } from "./ocr/engine";
import { estimateSkew, parseReceipt } from "./receipt/parse";
import type { OcrLine, ParsedReceipt, Quad } from "./types";

export interface ScanResult {
  /** 四隅（元の画像の座標）。null は「切り出さず全体を使った」。 */
  quad: Quad | null;
  /** 自動で四隅が見つかったか。 */
  detected: boolean;
  /** 正面に直した画像。 */
  flat: HTMLCanvasElement;
  lines: OcrLine[];
  parsed: ParsedReceipt;
  ms: number;
}

export type Stage = "rectify" | "ocr";

const LEVEL_THRESHOLD = (1.2 * Math.PI) / 180;

/**
 * @param quad "auto" なら四隅を自動で探す。Quad / null は手で決めた値をそのまま使う。
 * @param turns 90° 単位の回転（時計回り）。横倒しの写真用。
 */
export async function scanReceipt(
  source: HTMLCanvasElement,
  quad: Quad | null | "auto",
  turns: number,
  onStage: (stage: Stage) => void,
): Promise<ScanResult> {
  onStage("rectify");
  let detected = false;
  let used: Quad | null;
  if (quad === "auto") {
    used = await detectQuad(source).catch(() => null);
    detected = used !== null;
  } else {
    used = quad;
  }
  let flat = await warpToFront(source, used);
  if (turns % 4 !== 0) flat = rotateCanvas(flat, (-turns * Math.PI) / 2);

  onStage("ocr");
  let { lines, ms } = await recognize(flat);
  // 文字の行がまだ傾いていたら、水平に回して読み直す（読み取りと行のまとめが安定する）
  const skew = estimateSkew(lines);
  if (Math.abs(skew) > LEVEL_THRESHOLD) {
    flat = rotateCanvas(flat, skew);
    const again = await recognize(flat);
    lines = again.lines;
    ms += again.ms;
  }
  return { quad: used, detected, flat, lines, parsed: parseReceipt(lines), ms };
}
