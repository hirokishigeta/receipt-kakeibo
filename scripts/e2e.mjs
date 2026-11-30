// 実ブラウザ（手元の Chrome）で、サンプルのレシートを「補正 → 読み取り → 記録」まで通して確かめる。
//   先に npm run dev（または npm run preview）で立ち上げておく。
//   node scripts/e2e.mjs [URL] [スクリーンショットの出力先]
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";

const url = process.argv[2] ?? "http://localhost:5173/";
const shots = process.argv[3] ?? null;
if (shots) mkdirSync(shots, { recursive: true });

const EXPECT = [
  { button: "スーパー（正面）", store: "スーパーあおぞら", date: "2026-11-28", total: "1453", category: "食費", items: 7 },
  { button: "コンビニ（斜めから撮影）", store: "ファミリーストア", date: "2026-11-29", total: "841", category: "食費", items: 5 },
  { button: "カフェ（傾いて撮影）", store: "珈琲館こもれび", date: "2026-11-30", total: "2937", category: "外食", items: 4 },
];

const browser = await chromium.launch({ channel: "chrome", headless: true });
let failed = 0;
const check = (name, actual, expected) => {
  const ok = actual === expected;
  if (!ok) failed++;
  console.log(`${ok ? "  ok " : "  NG "} ${name}: ${JSON.stringify(actual)}${ok ? "" : ` （期待 ${JSON.stringify(expected)}）`}`);
};

for (const view of [
  { name: "pc", width: 1280, height: 900 },
  { name: "sp", width: 390, height: 844, isMobile: true, hasTouch: true },
]) {
  const context = await browser.newContext({
    viewport: { width: view.width, height: view.height },
    isMobile: view.isMobile,
    hasTouch: view.hasTouch,
    deviceScaleFactor: view.isMobile ? 2 : 1,
  });
  const page = await context.newPage();
  const external = [];
  page.on("request", (req) => {
    const u = new URL(req.url());
    if (u.origin !== new URL(url).origin && u.protocol !== "data:" && u.protocol !== "blob:") external.push(req.url());
  });
  page.on("pageerror", (e) => console.log("  pageerror:", e.message));
  page.on("console", (m) => m.type() === "error" && console.log("  console.error:", m.text()));

  console.log(`\n== ${view.name} (${view.width}px)`);
  await page.goto(url);
  const shot = async (name) => shots && page.screenshot({ path: join(shots, `${view.name}-${name}.png`), fullPage: true });
  await shot("0-import");

  for (const [i, sample] of EXPECT.entries()) {
    const started = Date.now();
    await page.getByRole("button", { name: sample.button }).click();
    const card = page.locator("article.card").filter({ hasText: sample.button });
    await card.getByRole("button", { name: "家計簿に記録" }).waitFor({ timeout: 180_000 });
    console.log(` ${sample.button}  ${((Date.now() - started) / 1000).toFixed(1)} 秒  ${await card.locator(".status").innerText()}`);
    check("店名", await card.getByPlaceholder("店名").inputValue(), sample.store);
    check("日付", await card.locator('input[type="date"]').inputValue(), sample.date);
    check("合計", await card.locator(".form-grid input[inputmode=numeric]").inputValue(), sample.total);
    check("カテゴリ", await card.locator("select").inputValue(), sample.category);
    check("品目の数", await card.locator(".item-row").count(), sample.items);
    check("補正", /正面に補正しました/.test(await card.locator(".review-image > .hint").innerText()), true);
    await card.getByRole("button", { name: "読み取り枠を表示" }).click();
    await shot(`1-review-${i}`);
    if (i === 1) {
      await card.getByRole("button", { name: "四隅を直す" }).click();
      await shot("2-corners");
      await page.getByRole("button", { name: "キャンセル" }).click();
    }
    await card.getByRole("button", { name: "家計簿に記録" }).click();
    await card.waitFor({ state: "detached" });
  }

  await page.getByRole("tab", { name: "明細" }).click();
  check("明細の件数", await page.locator(".entry").count(), 3);
  await shot("3-list");
  await page.locator(".entry").first().click();
  await shot("4-edit");
  await page.getByRole("button", { name: "閉じる" }).click();
  await page.getByRole("tab", { name: "集計" }).click();
  check("月の支出", await page.locator(".tile-value").first().innerText(), "¥5,231");
  await shot("5-summary");
  await page.getByRole("tab", { name: "データ" }).click();
  await shot("6-data");
  check("横スクロールなし", await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  check("外部への通信", external.length, 0);
  if (external.length) console.log(external.slice(0, 5).join("\n"));
  await context.close();
}

await browser.close();
console.log(failed ? `\n${failed} 件の不一致` : "\nすべて一致");
process.exit(failed ? 1 : 0);
