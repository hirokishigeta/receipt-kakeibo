// OCR をブラウザ内だけで動かすための静的ファイルを public/ に用意する。
//   public/ort/    … onnxruntime-web の wasm（node_modules から写す）
//   public/models/ … PP-OCR の ONNX モデル（PaddleOCR の公式配布元から取る。初回だけ通信する）
// 実行時（アプリを開いている間）は同じオリジンからしか読まない。
//
//   node scripts/setup-assets.mjs              wasm を写し、モデルが無ければ取る
//   node scripts/setup-assets.mjs --wasm-only  wasm だけ写す（postinstall 用）
//   node scripts/setup-assets.mjs --force      モデルを取り直す
import { createWriteStream } from "node:fs";
import { copyFile, mkdir, readdir, rename, stat, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = new Set(process.argv.slice(2));

const MODEL_BASE =
  "https://paddle-model-ecology.bj.bcebos.com/paddlex/official_inference_model/paddle3.0.0/";
// src/ocr/engine.ts の MODELS と揃える。
const MODELS = [
  { file: "PP-OCRv6_small_det_onnx_infer.tar", bytes: 9891840 },
  { file: "PP-OCRv6_small_rec_onnx_infer.tar", bytes: 21319680 },
];

async function exists(path) {
  try {
    return await stat(path);
  } catch {
    return null;
  }
}

async function copyWasm() {
  const src = join(root, "node_modules/onnxruntime-web/dist");
  if (!(await exists(src))) {
    console.warn("[setup] onnxruntime-web が見つかりません。npm install の後にもう一度実行してください。");
    return;
  }
  const dest = join(root, "public/ort");
  await mkdir(dest, { recursive: true });
  // SDK（wasm バックエンド）が実際に読むのは jsep 版だけ。ほかは写さない（計 50MB ほど減る）。
  await rm(dest, { recursive: true, force: true });
  await mkdir(dest, { recursive: true });
  const files = (await readdir(src)).filter((f) => /^ort-wasm-simd-threaded\.jsep\.(wasm|mjs)$/.test(f));
  for (const f of files) await copyFile(join(src, f), join(dest, f));
  console.log(`[setup] wasm ${files.length} 個を public/ort へ写しました`);
}

async function fetchModels() {
  const dest = join(root, "public/models");
  await mkdir(dest, { recursive: true });
  for (const { file, bytes } of MODELS) {
    const out = join(dest, file);
    const st = await exists(out);
    if (st && st.size === bytes && !args.has("--force")) {
      console.log(`[setup] ${file} は取得済み`);
      continue;
    }
    console.log(`[setup] ${file} を取得中 (${(bytes / 1e6).toFixed(1)} MB)…`);
    const res = await fetch(MODEL_BASE + file);
    if (!res.ok || !res.body) throw new Error(`${file}: HTTP ${res.status}`);
    const tmp = out + ".part";
    await pipeline(Readable.fromWeb(res.body), createWriteStream(tmp));
    const got = (await stat(tmp)).size;
    if (got !== bytes) {
      await rm(tmp, { force: true });
      throw new Error(`${file}: 大きさが違います（${got} バイト、期待は ${bytes}）`);
    }
    await rename(tmp, out);
  }
  console.log("[setup] モデルを public/models に用意しました");
}

await copyWasm();
if (!args.has("--wasm-only")) await fetchModels();
