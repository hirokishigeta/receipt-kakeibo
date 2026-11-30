// OpenCV.js の読み込み。このファイルごと動的 import して、使うときまで読み込みを遅らせる。
//
// 注意：OpenCV.js（emscripten）のモジュールは then を持つ。Promise の解決値や async 関数の戻り値に
// そのまま渡すと「thenable の解決」が終わらず、画面が固まる。
//   - ここでは静的 import にする（動的 import だと、バンドラの CJS 変換が Promise に載せてしまう）
//   - 外へは必ず { cv } に包んで渡す
import cvModule from "@techstark/opencv-js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Cv = any;

let ready: Promise<{ cv: Cv }> | null = null;

export function getCv(): Promise<{ cv: Cv }> {
  ready ??= new Promise((resolve) => {
    const cv = cvModule as Cv;
    if (cv.Mat) resolve({ cv });
    else cv.onRuntimeInitialized = () => resolve({ cv });
  });
  return ready;
}
