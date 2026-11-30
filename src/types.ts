export type Point = [number, number];

/** 四隅。左上・右上・右下・左下の順。 */
export type Quad = [Point, Point, Point, Point];

/** OCR が返す 1 行分。poly は左上から時計回りの 4 点。 */
export interface OcrLine {
  text: string;
  score: number;
  poly: Point[];
}

export interface ReceiptItem {
  name: string;
  price: number;
}

export interface ParsedReceipt {
  store: string;
  /** YYYY-MM-DD。読めなければ null。 */
  date: string | null;
  total: number | null;
  /** 合計をどこから取ったか（画面で「要確認」を出すのに使う）。 */
  totalSource: "keyword" | "payment" | "subtotal" | "max" | "items" | "none";
  items: ReceiptItem[];
  category: string;
  /** 行にまとめた後の文字（確認用）。 */
  rows: string[];
}

export interface Entry {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  store: string;
  total: number;
  category: string;
  memo: string;
  items: ReceiptItem[];
  source: "ocr" | "manual";
  createdAt: number;
  updatedAt: number;
  /** 補正後のレシート画像（縮小した JPEG）。 */
  thumb?: Blob;
  rawText?: string;
}

export type EntryDraft = Omit<Entry, "id" | "createdAt" | "updatedAt">;
