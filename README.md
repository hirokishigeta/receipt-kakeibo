# レシート家計簿

レシートの写真を **ブラウザの中だけ** で読み取って付ける家計簿です。
OCR は PP-OCR（PaddleOCR）を ONNX Runtime Web（wasm）で端末上で動かします。画像も記録も、サーバーへは送りません。

- 写真を選ぶ／カメラで撮る／ドラッグ＆ドロップ（複数枚も可）
- **正面補正**：写真からレシートの四隅を探し、正面から見た長方形に直してから読む。外れたら四隅を手で直せる
- 店名・日付・合計・品目・カテゴリを取り出し、確認して記録
- 月ごとの明細、カテゴリ別と月ごとの集計、CSV 書き出し、バックアップ（JSON）
- 記録はブラウザの IndexedDB に保存

## 動かす

Node.js 20 以上。

```bash
npm install        # wasm を public/ort へ写す
npm run setup      # PP-OCR のモデル（約 31MB）を public/models へ取得（初回だけ）
npm run dev        # http://localhost:5173/
```

「サンプルで試す」から、同梱の架空レシート 3 枚（正面／斜め／傾き）を読めます。

| コマンド | 内容 |
| --- | --- |
| `npm run build` | 型の検査と本番ビルド（`dist/`。静的ファイルだけ） |
| `npm run preview` | ビルドした物を手元で配信 |
| `npm test` | レシート解析の単体テスト |
| `npm run e2e` | 実ブラウザ（手元の Chrome）で、サンプル 3 枚を補正→読み取り→記録まで通す（`npm run dev` を立ち上げてから） |
| `npm run samples` | サンプル画像を作り直す（macOS + Chrome） |

## しくみ

```
写真 ─▶ 四隅の検出・台形補正 ─▶ PP-OCR（検出＋認識）─▶ 傾きが残れば水平に直して読み直し
     ─▶ 行にまとめる ─▶ 店名・日付・合計・品目を取り出す ─▶ 確認画面 ─▶ IndexedDB
```

| 場所 | 役割 |
| --- | --- |
| `src/image/rectify.ts` | OpenCV.js で四隅を探し（明るさの二値化 → だめなら輪郭）、射影変換で正面に直す |
| `src/ocr/engine.ts` | PaddleOCR 公式のブラウザ SDK（`@paddleocr/paddleocr-js`）を Web Worker で動かす。モデルは PP-OCRv6 small（日本語対応） |
| `src/receipt/parse.ts` | OCR の箱を位置で行にまとめ、合計・日付・店名・品目を取り出す（純粋な関数。`parse.test.ts`） |
| `src/pipeline.ts` | 上の 3 つをつなぐ |
| `src/components/` | 取り込み・四隅の調整・明細・集計・データ |
| `scripts/setup-assets.mjs` | wasm とモデルを `public/` に用意する |

合計は「合計・お会計・ご請求…」の行から取り、無ければ「お預り − お釣り」→ 小計 → 品目の合計の順に代えます。
キーワードの行から取れなかったとき・日付や店名が読めなかったときは、確認画面に「要確認」と出ます。

## きれいに読むコツ

- 暗めの机など、レシートと色の違う所に置く（白い机だと四隅を探せないことがあります。その時は「四隅を直す」）
- 紙全体を入れ、できれば真上から。影や折れを避ける
- 横倒しで読まれたら「90° 回す」

## 公開するとき

`dist/` をそのまま静的ホスティングに置けます（`public/models` と `public/ort` も一緒にビルドへ入ります）。

- 配信元に次のヘッダーを付けると、wasm が複数スレッドで動いて速くなります（無くても 1 スレッドで動きます）
  - `Cross-Origin-Opener-Policy: same-origin`
  - `Cross-Origin-Embedder-Policy: require-corp`
- いちばん大きいファイルは約 25MB（`ort-wasm-simd-threaded.jsep.wasm`）。1 ファイルの上限がこれより小さいホスティングでは置けません
- カメラ撮影（`capture`）は HTTPS か localhost で使えます

## 制限

- 手書き・かすれた感熱紙・長いレシートの折れは読み落とすことがあります。記録の前に確認画面で直してください
- 品目の値引きや「2個 ×120」のような行は代表的な書き方だけ扱います
- HEIC は Safari でだけ開けます（Chrome では JPEG / PNG / WebP）
- 記録はブラウザごと・端末ごとです。同期はしません（「データ」からバックアップ）

## ライセンスなど

- PP-OCR のモデルと SDK：PaddleOCR（Apache-2.0）。モデルは `npm run setup` が公式の配布元から取ります（リポジトリには入れていません）
- サンプルのレシートは架空の店・内容です
