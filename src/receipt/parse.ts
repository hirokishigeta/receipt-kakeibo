// OCR の行（文字と位置）から、店名・日付・合計・品目を取り出す。
// 画面に依らない純粋な関数だけを置く（parse.test.ts で確かめる）。
import { guessCategory } from "../categories";
import type { OcrLine, ParsedReceipt, Point, ReceiptItem } from "../types";

interface Cell {
  text: string;
  x: number;
  cy: number;
  h: number;
}

interface Row {
  cells: Cell[];
  text: string;
  cy: number;
  h: number;
}

const MAX_AMOUNT = 9_999_999;

// PP-OCR は中国語も読むモデルなので、日本語の字を簡体字で返すことがある。レシートに出る字だけ戻す。
const SIMPLIFIED: Record<string, string> = {
  费: "費", 课: "課", 对: "対", 计: "計", 额: "額", 现: "現", 钱: "銭", 电: "電", 话: "話", 领: "領",
  书: "書", 买: "買", 减: "減", 轻: "軽", 还: "還", 预: "預", 钓: "釣", 值: "値", 发: "発", 东: "東",
  样: "様", 个: "個", 总: "総", 号: "号", 证: "証", 录: "録", 责: "責", 当: "当", 店: "店", 饮: "飲",
  药: "薬", 团: "団", 鱼: "魚", 鸡: "鶏", 面: "麺", 饭: "飯", 丝: "糸", 绿: "緑", 红: "紅", 盐: "塩",
  酱: "醤", 糕: "糕", 乐: "楽", 气: "気", 国: "国", 产: "産", 无: "無", 净: "浄", 剂: "剤", 纸: "紙",
  袋: "袋", 济: "済", 税: "税", 込: "込", 円: "円", 圆: "円", 铁: "鉄", 车: "車", 驿: "駅", 时: "時",
  间: "間", 营: "営", 业: "業", 会: "会", 员: "員", 优: "優", 惠: "恵", 割: "割", 张: "張", 两: "両",
};
const SIMPLIFIED_RE = new RegExp(`[${Object.keys(SIMPLIFIED).join("")}]`, "g");

export function normalizeText(text: string): string {
  return text
    .normalize("NFKC")
    .replace(SIMPLIFIED_RE, (c) => SIMPLIFIED[c])
    .replace(/[\\￥]/g, "¥")
    .replace(/\s+/g, " ")
    .trim();
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

const dist = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** レシート全体の傾き（ラジアン）。横に長い行の上辺の角度の中央値。 */
export function estimateSkew(lines: OcrLine[]): number {
  const angles: number[] = [];
  for (const { poly } of lines) {
    if (poly.length < 4) continue;
    const w = dist(poly[0], poly[1]);
    const h = dist(poly[0], poly[3]);
    if (w < h * 3) continue;
    angles.push(Math.atan2(poly[1][1] - poly[0][1], poly[1][0] - poly[0][0]));
  }
  const angle = median(angles);
  return Math.abs(angle) < 0.005 || Math.abs(angle) > 0.6 ? 0 : angle;
}

/** 位置の近い文字を同じ行にまとめる（品名と金額は別々の箱で返ってくる）。 */
export function groupRows(lines: OcrLine[]): Row[] {
  const skew = estimateSkew(lines);
  const cos = Math.cos(-skew);
  const sin = Math.sin(-skew);
  const cells: Cell[] = [];
  for (const line of lines) {
    const text = normalizeText(line.text);
    if (!text || line.poly.length < 4) continue;
    const pts = line.poly.map(([x, y]): Point => [x * cos - y * sin, x * sin + y * cos]);
    const ys = pts.map((p) => p[1]);
    const h = (dist(pts[0], pts[3]) + dist(pts[1], pts[2])) / 2;
    cells.push({
      text,
      x: Math.min(...pts.map((p) => p[0])),
      cy: (Math.min(...ys) + Math.max(...ys)) / 2,
      h: h || Math.max(...ys) - Math.min(...ys),
    });
  }
  cells.sort((a, b) => a.cy - b.cy);

  const rows: Row[] = [];
  for (const cell of cells) {
    const row = rows[rows.length - 1];
    if (row && Math.abs(cell.cy - row.cy) < 0.55 * Math.min(cell.h, row.h)) {
      row.cells.push(cell);
      row.cy = row.cells.reduce((s, c) => s + c.cy, 0) / row.cells.length;
      row.h = Math.max(row.h, cell.h);
    } else {
      rows.push({ cells: [cell], text: "", cy: cell.cy, h: cell.h });
    }
  }
  for (const row of rows) {
    row.cells.sort((a, b) => a.x - b.x);
    row.text = row.cells.map((c) => c.text).join(" ");
  }
  return rows;
}

/** "¥1,280" "1.280円" "-50" などを整数の円にする。金額に見えなければ null。 */
export function parseAmount(raw: string): number | null {
  let s = raw.replace(/[¥円\s]/g, "").replace(/[)）]$/, "").replace(/^[(（]/, "");
  let sign = 1;
  if (/^[-−ー▲△]/.test(s)) {
    sign = -1;
    s = s.slice(1);
  }
  if (/^\d{1,3}(?:[,.]\d{3})+$/.test(s)) s = s.replace(/[,.]/g, "");
  if (!/^\d+$/.test(s)) return null;
  const value = Number(s);
  return value <= MAX_AMOUNT ? sign * value : null;
}

// 金額の後ろに付く税の印など（外・内・軽・※・* …）。
const TAX_MARK = "[\\s外内軽非込税※*＊◎)）]*";
const AMOUNT_BODY = "[-−▲△]?\\s?¥?\\s?[-−]?\\d{1,3}(?:[,.]\\s?\\d{3})+|[-−▲△]?\\s?¥?\\s?[-−]?\\d+";
// 金額の前に付く印（セブン-イレブンなどの「*130」＝軽減税率）。
const LEAD_MARK = "[*※◎軽]?\\s?";
const ONLY_AMOUNT = new RegExp(`^[(（]?${LEAD_MARK}(${AMOUNT_BODY})\\s?円?${TAX_MARK}$`);
const TRAILING_AMOUNT = new RegExp(`^(.*?)(?:\\s+|(?=¥)|(?=[*※◎]\\s?[¥\\d]))${LEAD_MARK}(${AMOUNT_BODY})\\s?円?${TAX_MARK}$`);

/** 行を「名前」と「右端の金額」に分ける。 */
export function splitAmount(row: Pick<Row, "cells" | "text">): { label: string; amount: number | null } {
  const cells = row.cells;
  if (cells.length >= 2) {
    const last = cells[cells.length - 1].text.match(ONLY_AMOUNT);
    if (last) {
      const amount = parseAmount(last[1].replace(/\s/g, ""));
      if (amount !== null) {
        return { label: cells.slice(0, -1).map((c) => c.text).join(" "), amount };
      }
    }
  }
  const m = row.text.match(TRAILING_AMOUNT);
  if (m) {
    const amount = parseAmount(m[2].replace(/\s/g, ""));
    if (amount !== null) return { label: m[1].trim(), amount };
  }
  return { label: row.text, amount: null };
}

const pad = (n: number) => String(n).padStart(2, "0");

function toIsoDate(y: number, m: number, d: number): string | null {
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 2000 || y > 2099) return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCMonth() !== m - 1) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

export function findDate(texts: string[]): string | null {
  const patterns: Array<[RegExp, (m: RegExpMatchArray) => string | null]> = [
    [/(20\d{2})\s?[年/\-.]\s?(\d{1,2})\s?[月/\-.]\s?(\d{1,2})/, (m) => toIsoDate(+m[1], +m[2], +m[3])],
    [/(?:令和|R)\s?(\d{1,2})\s?[年/.]\s?(\d{1,2})\s?[月/.]\s?(\d{1,2})/, (m) => toIsoDate(2018 + +m[1], +m[2], +m[3])],
    [/(?<!\d)(\d{2})\s?[年/]\s?(\d{1,2})\s?[月/]\s?(\d{1,2})(?!\d)/, (m) => toIsoDate(2000 + +m[1], +m[2], +m[3])],
  ];
  for (const [re, build] of patterns) {
    for (const text of texts) {
      const m = text.match(re);
      const date = m && build(m);
      if (date) return date;
    }
  }
  return null;
}

const squash = (s: string) => s.replace(/\s/g, "");

const TOTAL_KEY = /合計|お買上げ?計|お会計|ご請求|お支払(?:い)?(?:金額|合計)|領収金額|税込計/;
const NOT_TOTAL = /小計|点数|対象|内税|外税|消費税|ポイント|値引|割引/;
// 税抜きの値段に後から足される税（「消費税等(8%) ¥21」）。内税・対象額の行は足さない。
const OUTER_TAX = /消費税|外税/;
const INNER_TAX = /内|対象|小計|合計|込/;
const SUBTOTAL_KEY = /小計/;
const TENDER_KEY = /お?預か?り|お預|現金|クレジット|電子マネー|支払/;
const CHANGE_KEY = /お?釣り?銭?|おつり/;
// 品目にしない行。
const NOT_ITEM =
  /小計|合計|税|お?預か?り|お?釣|おつり|現金|クレジット|電子マネー|PayPay|交通系|ポイント|点数|対象|登録番号|TEL|電話|レジ(?!袋)|担当|取引|承認|カード|会員|残高|領収|No\.|#\d|〒|ありがとう|またのご来店|お買上/i;
const DISCOUNT = /値引|割引|クーポン/;
const QUANTITY_ONLY = /^[\d\s@x×X✕*個点本枚袋単価(),.¥円コ]+$/;
const NOT_STORE =
  /TEL|電話|〒|\d{2,4}-\d{2,4}-\d{3,4}|領収|レシート|毎度|ありがとう|いらっしゃい|登録番号|T\d{13}|^\d|20\d{2}\s?[年/]|https?:|www\./i;

function cleanItemName(label: string): string {
  return label
    .replace(/^[\s※*＊◎軽外内・]+/, "")
    .replace(/[\s※*＊◎]+$/, "")
    .replace(/^\d{4,}\s*/, "")
    // カタカナに挟まれた「-」は長音（コカコ-ラ → コカコーラ）
    .replace(/(?<=[\u30a0-\u30ff])[-−‐–—](?=[\u30a0-\u30ff])/g, "ー")
    .replace(/\s+/g, " ")
    .trim();
}

const hasWord = (s: string) => /[A-Za-z぀-ヿ㐀-鿿]{1}/.test(s) && squash(s).length >= 2;

/** キーワードのある行の金額。その行に無ければ直後の「金額だけの行」を見る。 */
function amountNear(rows: Row[], index: number): number | null {
  const own = splitAmount(rows[index]).amount;
  if (own !== null) return own;
  const m = rows[index + 1]?.text.match(ONLY_AMOUNT);
  return m ? parseAmount(m[1].replace(/\s/g, "")) : null;
}

export function parseReceipt(lines: OcrLine[]): ParsedReceipt {
  const rows = groupRows(lines);
  const texts = rows.map((r) => r.text);
  const keys = texts.map(squash);

  // 合計
  let total: number | null = null;
  let totalSource: ParsedReceipt["totalSource"] = "none";
  let totalRow = -1;
  let subtotal: number | null = null;
  let tender: number | null = null;
  let change: number | null = null;
  let outerTax = 0;
  keys.forEach((key, i) => {
    if (OUTER_TAX.test(key) && !INNER_TAX.test(key)) {
      const amount = amountNear(rows, i);
      if (amount !== null && amount > 0) outerTax += amount;
    } else if (TOTAL_KEY.test(key) && !NOT_TOTAL.test(key)) {
      const amount = amountNear(rows, i);
      if (amount !== null && amount > 0 && (total === null || amount > total)) {
        total = amount;
        totalRow = i;
        totalSource = "keyword";
      }
    } else if (SUBTOTAL_KEY.test(key)) {
      subtotal = amountNear(rows, i) ?? subtotal;
    } else if (CHANGE_KEY.test(key)) {
      change = amountNear(rows, i) ?? change;
    } else if (TENDER_KEY.test(key) && tender === null) {
      tender = amountNear(rows, i);
    }
  });

  // 品目：合計より上で、右端が金額の行。
  const endRow = totalRow >= 0 ? totalRow : rows.length;
  const items: ReceiptItem[] = [];
  let firstItemRow = -1;
  let pendingName = "";
  for (let i = 0; i < endRow; i++) {
    const key = keys[i];
    if (findDate([texts[i]]) || (NOT_ITEM.test(key) && !DISCOUNT.test(key))) {
      pendingName = "";
      continue;
    }
    const { label, amount } = splitAmount(rows[i]);
    const name = cleanItemName(label);
    if (amount === null) {
      // 「品名」だけの行。次の行が「2個 ×120  ¥240」なら合わせて 1 品にする。
      pendingName = hasWord(name) ? name : "";
      continue;
    }
    if (amount === 0 || Math.abs(amount) >= 1_000_000) continue;
    if (DISCOUNT.test(key)) {
      items.push({ name: name || "値引", price: -Math.abs(amount) });
    } else if (QUANTITY_ONLY.test(name) || !hasWord(name)) {
      if (pendingName) items.push({ name: pendingName, price: amount });
      else continue;
    } else {
      items.push({ name, price: amount });
    }
    if (firstItemRow < 0) firstItemRow = pendingName ? i - 1 : i;
    pendingName = "";
  }

  // 税抜きの品目＋外税が合計にちょうど合うなら、税を 1 行足して品目の合計を合わせる
  const itemsSum = items.reduce((s, it) => s + it.price, 0);
  if (total !== null && outerTax > 0 && items.length > 0 && itemsSum + outerTax === total) {
    items.push({ name: "消費税", price: outerTax });
  }

  // 合計の代わり：預り−釣り → 小計 → 品目の合計 → いちばん大きい ¥ の金額
  if (total === null) {
    if (tender !== null && change !== null && tender - change > 0) {
      total = tender - change;
      totalSource = "payment";
    } else if (subtotal !== null && subtotal > 0) {
      total = subtotal;
      totalSource = "subtotal";
    } else if (items.length > 0) {
      total = items.reduce((s, it) => s + it.price, 0);
      totalSource = "items";
    } else {
      let max = 0;
      for (const text of texts) {
        for (const m of text.matchAll(/¥\s?(\d{1,3}(?:[,.]\d{3})+|\d+)/g)) {
          const v = parseAmount(m[1]);
          if (v !== null && v > max) max = v;
        }
      }
      if (max > 0) {
        total = max;
        totalSource = "max";
      }
    }
  }

  // 店名：品目より上の数行のうち、文字のいちばん大きい行。
  const headEnd = Math.min(firstItemRow >= 0 ? firstItemRow : 6, 6, rows.length);
  let store = "";
  let storeHeight = 0;
  for (let i = 0; i < headEnd; i++) {
    const text = texts[i];
    if (NOT_STORE.test(squash(text)) || !hasWord(text)) continue;
    if (rows[i].h > storeHeight * 1.15) {
      store = text;
      storeHeight = rows[i].h;
    }
  }

  return {
    store,
    date: findDate(texts),
    total,
    totalSource,
    items,
    category: guessCategory(store, [texts.slice(0, 4).join(" "), items.map((it) => it.name).join(" ")].join(" ")),
    rows: texts,
  };
}
