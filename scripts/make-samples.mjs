// サンプルのレシート画像（public/samples/*.jpg）を作る。
// 架空の店・架空の内容を HTML で組み、ヘッドレスの Chrome で撮る（macOS 用。sips で JPEG にする）。
// 斜め・傾きのサンプルは CSS の 3D 変形で「机に置いて斜めから撮った写真」をまねる。
//
//   node scripts/make-samples.mjs
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const row = (l, r = "") => `<div class="row"><span>${l}</span><span>${r}</span></div>`;
const hr = `<div class="hr"></div>`;

const SAMPLES = [
  {
    name: "super-front",
    background: "#8d8f8c",
    transform: "none",
    body: `
      <div class="store">スーパーあおぞら</div>
      <div class="c">駅前店　TEL 03-5550-0142</div>
      <div class="c">登録番号 T1234567890123</div>
      ${hr}
      ${row("2026年11月28日(土) 18:42", "レジ0003")}
      ${hr}
      ${row("国産豚こま切れ", "¥498")}
      ${row("牛乳 1000ml", "¥238")}
      ${row("たまご 10個入", "¥268")}
      ${row("食パン 6枚切", "¥158")}
      ${row("バナナ", "¥198")}
      ${row("絹ごし豆腐", "¥88")}
      ${row("レジ袋", "¥5")}
      ${hr}
      ${row("小計", "¥1,453")}
      ${row("(内消費税等 8%", "¥107)")}
      <div class="row total"><span>合計</span><span>¥1,453</span></div>
      ${row("お預り", "¥2,000")}
      ${row("お釣り", "¥547")}
      ${hr}
      <div class="c">毎度ありがとうございます</div>`,
  },
  {
    name: "conveni-tilt",
    background: "linear-gradient(135deg,#3b2a20,#5a4132 60%,#2e2019)",
    transform: "perspective(1500px) rotateX(32deg) rotateZ(-7deg) translateY(-40px)",
    body: `
      <div class="store">ファミリーストア</div>
      <div class="c">みなと三丁目店</div>
      <div class="c">TEL 03-5550-0188</div>
      ${hr}
      ${row("2026/11/29 08:15", "レジ02")}
      ${hr}
      ${row("おにぎり 鮭", "¥160")}
      ${row("おにぎり ツナマヨ", "¥150")}
      ${row("ホットコーヒーM", "¥180")}
      ${row("野菜ジュース", "¥138")}
      ${row("のど飴", "¥213")}
      ${hr}
      <div class="row total"><span>合計</span><span>¥841</span></div>
      ${row("(内消費税等", "¥62)")}
      ${row("電子マネー支払", "¥841")}
      ${hr}
      <div class="c">またのご来店をお待ちしております</div>`,
  },
  {
    name: "cafe-rotated",
    background: "linear-gradient(200deg,#274052,#1b2c3a)",
    transform: "perspective(2200px) rotateX(12deg) rotateY(-10deg) rotateZ(11deg)",
    body: `
      <div class="store">珈琲館こもれび</div>
      <div class="c">東京都港区みなと1-2-3</div>
      <div class="c">TEL 03-5550-0121</div>
      ${hr}
      ${row("2026年11月30日(月) 13:05", "")}
      ${row("テーブル 7", "2名様")}
      ${hr}
      ${row("ブレンドコーヒー", "¥550")}
      ${row("カフェラテ", "¥620")}
      ${row("ナポリタン", "¥980")}
      ${row("チーズケーキ", "¥520")}
      ${hr}
      ${row("小計", "¥2,670")}
      ${row("消費税 10%", "¥267")}
      <div class="row total"><span>合計</span><span>¥2,937</span></div>
      ${row("現金", "¥3,000")}
      ${row("お釣り", "¥63")}
      ${hr}
      <div class="c">ありがとうございました</div>`,
  },
];

const page = (s) => `<!doctype html><html lang="ja"><meta charset="utf-8"><style>
  html,body{margin:0;width:1200px;height:1600px;overflow:hidden}
  body{background:${s.background};display:grid;place-items:center}
  .receipt{width:620px;padding:44px 36px 56px;background:#fbfaf6;color:#1b1b1b;
    font:500 27px/1.75 "Hiragino Kaku Gothic ProN","Hiragino Sans",sans-serif;
    box-shadow:0 18px 40px rgba(0,0,0,.45);transform:${s.transform}}
  .store{font-size:46px;font-weight:700;text-align:center;line-height:1.5}
  .c{text-align:center}
  .row{display:flex;justify-content:space-between;gap:16px}
  .total{font-size:36px;font-weight:700}
  .hr{border-top:2px dashed #555;margin:12px 0}
</style><body><div class="receipt">${s.body}</div></body></html>`;

const work = mkdtempSync(join(tmpdir(), "receipt-samples-"));
const out = join(root, "public/samples");
mkdirSync(out, { recursive: true });
try {
  for (const s of SAMPLES) {
    const html = join(work, `${s.name}.html`);
    const png = join(work, `${s.name}.png`);
    writeFileSync(html, page(s));
    execFileSync(
      CHROME,
      ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--window-size=1200,1600", `--screenshot=${png}`, pathToFileURL(html).href],
      { stdio: "ignore" },
    );
    execFileSync("sips", ["-s", "format", "jpeg", "-s", "formatOptions", "82", png, "--out", join(out, `${s.name}.jpg`)], { stdio: "ignore" });
    console.log(`[samples] ${s.name}.jpg`);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
