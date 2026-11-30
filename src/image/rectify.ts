// レシートを「正面から見た形」に直す。
//   1. 写真からレシートの四隅を探す（OpenCV.js。端末の中で動く）
//   2. 四隅を長方形へ射影変換する（台形補正）
// 探せなかったとき・違っていたときは、画面で四隅を手で直せる（CornerEditor）。
import type { Point, Quad } from "../types";

import type { Cv } from "./cv";

/** OpenCV.js（10MB ほど）は、最初に補正するときに読み込む。 */
async function loadCv(): Promise<{ cv: Cv }> {
  const { getCv } = await import("./cv");
  return getCv();
}

const MAX_SIDE = 2200;

/** 画像ファイルを canvas にする。大きい写真は縮め、EXIF の向きも反映する。 */
export async function fileToCanvas(file: Blob): Promise<HTMLCanvasElement> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("画像を開けませんでした（JPEG / PNG / WebP を使ってください）");
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas;
}

const dist = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** 4 点を 左上・右上・右下・左下 の順に並べる。 */
export function orderQuad(points: Point[]): Quad {
  const cx = points.reduce((s, p) => s + p[0], 0) / 4;
  const cy = points.reduce((s, p) => s + p[1], 0) / 4;
  // 重心まわりの角度で時計回りに並べ、左上（x+y が最小）から始める
  const sorted = [...points].sort(
    (a, b) => Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx),
  );
  let start = 0;
  sorted.forEach((p, i) => {
    if (p[0] + p[1] < sorted[start][0] + sorted[start][1]) start = i;
  });
  const q = [0, 1, 2, 3].map((i) => sorted[(start + i) % 4]) as Quad;
  // 横倒しのレシート（左上から見て最初の辺が長い）でも、短い辺を上にはしない。向きは写真のまま。
  return q;
}

function polygonArea(q: Point[]): number {
  let area = 0;
  for (let i = 0; i < q.length; i++) {
    const [x1, y1] = q[i];
    const [x2, y2] = q[(i + 1) % q.length];
    area += x1 * y2 - x2 * y1;
  }
  return Math.abs(area) / 2;
}

export function fullQuad(width: number, height: number, inset = 0): Quad {
  const dx = width * inset;
  const dy = height * inset;
  return [
    [dx, dy],
    [width - dx, dy],
    [width - dx, height - dy],
    [dx, height - dy],
  ];
}

/**
 * レシートの四隅を探す。見つからない／画像いっぱいに写っている（補正の要らない）ときは null。
 * 明るい紙が暗めの背景に載っている写真を主に想定し、だめなら輪郭（エッジ）から探す。
 */
export async function detectQuad(source: HTMLCanvasElement): Promise<Quad | null> {
  const { cv } = await loadCv();
  const scale = Math.min(1, 640 / Math.max(source.width, source.height));
  const small = document.createElement("canvas");
  small.width = Math.round(source.width * scale);
  small.height = Math.round(source.height * scale);
  small.getContext("2d")!.drawImage(source, 0, 0, small.width, small.height);
  const imageArea = small.width * small.height;

  const mats: Cv[] = [];
  const track = <T,>(m: T): T => (mats.push(m), m);
  try {
    const src = track(cv.imread(small));
    const gray = track(new cv.Mat());
    cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);
    cv.GaussianBlur(gray, gray, new cv.Size(5, 5), 0);

    const masks: Cv[] = [];
    // (a) 明るさで二値化（白い紙）。印字で紙が切れないよう、閉じる処理を掛ける
    const bright = track(new cv.Mat());
    cv.threshold(gray, bright, 0, 255, cv.THRESH_BINARY + cv.THRESH_OTSU);
    const k1 = track(cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(9, 9)));
    cv.morphologyEx(bright, bright, cv.MORPH_CLOSE, k1);
    cv.morphologyEx(bright, bright, cv.MORPH_OPEN, k1);
    masks.push(bright);
    // (b) 輪郭線
    const edges = track(new cv.Mat());
    cv.Canny(gray, edges, 50, 150);
    const k2 = track(cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(5, 5)));
    cv.dilate(edges, edges, k2);
    masks.push(edges);

    for (const mask of masks) {
      const contours = track(new cv.MatVector());
      const hierarchy = track(new cv.Mat());
      cv.findContours(mask, contours, hierarchy, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);
      let best: Cv = null;
      let bestArea = 0;
      for (let i = 0; i < contours.size(); i++) {
        const c = contours.get(i);
        const area = cv.contourArea(c);
        if (area > bestArea) {
          best?.delete();
          best = c;
          bestArea = area;
        } else {
          c.delete();
        }
      }
      if (!best) continue;
      track(best);
      if (bestArea < imageArea * 0.12) continue;

      const hull = track(new cv.Mat());
      cv.convexHull(best, hull);
      const peri = cv.arcLength(hull, true);
      let points: Point[] | null = null;
      for (const eps of [0.02, 0.03, 0.05, 0.08]) {
        const approx = track(new cv.Mat());
        cv.approxPolyDP(hull, approx, eps * peri, true);
        if (approx.rows === 4) {
          points = [0, 1, 2, 3].map((i): Point => [approx.data32S[i * 2], approx.data32S[i * 2 + 1]]);
          break;
        }
      }
      if (!points) {
        // 角が丸い・折れているとき：外接する（傾いた）長方形で代える
        const rect = cv.minAreaRect(hull);
        const verts = cv.RotatedRect.points(rect) as Array<{ x: number; y: number }>;
        points = verts.map((v): Point => [v.x, v.y]);
      }
      const area = polygonArea(points);
      if (area < imageArea * 0.12) continue;
      if (area > imageArea * 0.97) return null; // 画面いっぱい＝すでに正面
      const quad = orderQuad(points).map(([x, y]): Point => [
        Math.min(source.width, Math.max(0, x / scale)),
        Math.min(source.height, Math.max(0, y / scale)),
      ]) as Quad;
      return quad;
    }
    return null;
  } finally {
    for (const m of mats) m.delete();
  }
}

/** 四隅を長方形へ射影変換する。quad が null なら元の画像をそのまま返す。 */
export async function warpToFront(source: HTMLCanvasElement, quad: Quad | null): Promise<HTMLCanvasElement> {
  if (!quad) return source;
  const { cv } = await loadCv();
  const [tl, tr, br, bl] = quad;
  const width = Math.round(Math.max(dist(tl, tr), dist(bl, br)));
  const height = Math.round(Math.max(dist(tl, bl), dist(tr, br)));
  if (width < 20 || height < 20) return source;

  const src = cv.imread(source);
  const dst = new cv.Mat();
  const from = cv.matFromArray(4, 1, cv.CV_32FC2, quad.flat());
  const to = cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, width, 0, width, height, 0, height]);
  const matrix = cv.getPerspectiveTransform(from, to);
  try {
    cv.warpPerspective(src, dst, matrix, new cv.Size(width, height), cv.INTER_LINEAR, cv.BORDER_REPLICATE);
    const out = document.createElement("canvas");
    cv.imshow(out, dst);
    return out;
  } finally {
    for (const m of [src, dst, from, to, matrix]) m.delete();
  }
}

/** 文字の傾き（ラジアン）ぶん画像を回して、行を水平にする。 */
export function rotateCanvas(source: HTMLCanvasElement, angle: number): HTMLCanvasElement {
  const cos = Math.abs(Math.cos(angle));
  const sin = Math.abs(Math.sin(angle));
  const out = document.createElement("canvas");
  out.width = Math.round(source.width * cos + source.height * sin);
  out.height = Math.round(source.width * sin + source.height * cos);
  const ctx = out.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.translate(out.width / 2, out.height / 2);
  ctx.rotate(-angle);
  ctx.drawImage(source, -source.width / 2, -source.height / 2);
  return out;
}

export function canvasToBlob(canvas: HTMLCanvasElement, maxSide: number, quality = 0.72): Promise<Blob> {
  const scale = Math.min(1, maxSide / Math.max(canvas.width, canvas.height));
  const out = document.createElement("canvas");
  out.width = Math.round(canvas.width * scale);
  out.height = Math.round(canvas.height * scale);
  out.getContext("2d")!.drawImage(canvas, 0, 0, out.width, out.height);
  return new Promise((resolve, reject) =>
    out.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("画像を書き出せませんでした"))), "image/jpeg", quality),
  );
}
