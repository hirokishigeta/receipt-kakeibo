// PP-OCR（PaddleOCR 公式のブラウザ SDK + ONNX Runtime Web）をこの端末の中だけで動かす。
// モデルも wasm も同じオリジンの静的ファイルから読み、画像はどこにも送らない。
import type { OcrLine, Point } from "../types";

// scripts/setup-assets.mjs の MODELS と揃える。
const MODELS = {
  det: { name: "PP-OCRv6_small_det", file: "PP-OCRv6_small_det_onnx_infer.tar" },
  rec: { name: "PP-OCRv6_small_rec", file: "PP-OCRv6_small_rec_onnx_infer.tar" },
};

export type EngineStatus =
  | { state: "idle" }
  | { state: "loading" }
  | { state: "ready"; info: string }
  | { state: "error"; message: string };

type Listener = (status: EngineStatus) => void;

let status: EngineStatus = { state: "idle" };
const listeners = new Set<Listener>();

function setStatus(next: EngineStatus) {
  status = next;
  for (const fn of listeners) fn(status);
}

export function getEngineStatus(): EngineStatus {
  return status;
}

export function subscribeEngine(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

interface Predictor {
  predict(input: unknown, params?: Record<string, unknown>): Promise<
    Array<{ items: Array<{ poly: Point[]; text: string; score: number }>; metrics: { totalMs: number } }>
  >;
}

let ocrPromise: Promise<Predictor> | null = null;

/** スレッド数。ヘッダー（COOP/COEP）が無いと SharedArrayBuffer が使えないので 1。 */
export function threadCount(): number {
  if (!globalThis.crossOriginIsolated) return 1;
  return Math.max(1, Math.min(4, Math.floor((navigator.hardwareConcurrency || 2) / 2)));
}

export function loadEngine(): Promise<Predictor> {
  if (ocrPromise) return ocrPromise;
  setStatus({ state: "loading" });
  const asset = (path: string) => new URL(path, document.baseURI).href;
  ocrPromise = (async () => {
    const { PaddleOCR } = await import("@paddleocr/paddleocr-js");
    const numThreads = threadCount();
    const ocr = await PaddleOCR.create({
      textDetectionModelName: MODELS.det.name,
      textDetectionModelAsset: { url: asset(`models/${MODELS.det.file}`) },
      textRecognitionModelName: MODELS.rec.name,
      textRecognitionModelAsset: { url: asset(`models/${MODELS.rec.file}`) },
      worker: true,
      ortOptions: { backend: "wasm", wasmPaths: asset("ort/"), numThreads, simd: true },
    });
    const summary = await ocr.initialize();
    setStatus({
      state: "ready",
      info: `${MODELS.det.name} + ${MODELS.rec.name} / ${summary.recProvider} / ${numThreads} スレッド`,
    });
    return ocr as unknown as Predictor;
  })().catch((error: unknown) => {
    ocrPromise = null;
    const message = error instanceof Error ? error.message : String(error);
    setStatus({ state: "error", message });
    throw error;
  });
  return ocrPromise;
}

export async function recognize(image: HTMLCanvasElement): Promise<{ lines: OcrLine[]; ms: number }> {
  const ocr = await loadEngine();
  const bitmap = await createImageBitmap(image);
  const [result] = await ocr.predict(bitmap);
  const lines = result.items
    .filter((item) => item.text.trim() !== "")
    .map((item) => ({ text: item.text, score: item.score, poly: item.poly }));
  return { lines, ms: result.metrics.totalMs };
}
