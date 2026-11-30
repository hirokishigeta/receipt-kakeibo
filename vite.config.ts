import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// wasm のマルチスレッド（SharedArrayBuffer）にはこの 2 つのヘッダーが要る。
// 無くても 1 スレッドで動く（遅くなるだけ）。本番の配信元にも同じヘッダーを付けると速い。
const isolationHeaders = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "require-corp",
};

export default defineConfig({
  base: "./",
  plugins: [react()],
  server: { headers: isolationHeaders },
  preview: { headers: isolationHeaders },
  optimizeDeps: {
    // SDK は new URL("./assets/worker-entry-*.js", import.meta.url) でワーカーを起こす。
    // 事前バンドルするとこの相対パスが切れるので、SDK 本体は外し、CJS の依存だけ通す。
    exclude: ["@paddleocr/paddleocr-js"],
    include: [
      "@paddleocr/paddleocr-js > @techstark/opencv-js",
      "@paddleocr/paddleocr-js > clipper-lib",
      "@paddleocr/paddleocr-js > js-yaml",
      "@paddleocr/paddleocr-js > onnxruntime-web",
    ],
  },
  build: { target: "es2022", chunkSizeWarningLimit: 12000 },
  worker: { format: "es" },
  test: { environment: "node", include: ["src/**/*.test.ts"] },
});
