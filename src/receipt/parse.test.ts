import { describe, expect, it } from "vitest";
import type { OcrLine, Point } from "../types";
import { findDate, groupRows, parseAmount, parseReceipt } from "./parse";

/** 行ごとの [左の文字, 右の文字?] から、OCR の結果に似た箱を作る。 */
function layout(rows: Array<[string, string?] | { big: string }>, angleDeg = 0): OcrLine[] {
  const lines: OcrLine[] = [];
  const rad = (angleDeg * Math.PI) / 180;
  const rot = ([x, y]: Point): Point => [x * Math.cos(rad) - y * Math.sin(rad), x * Math.sin(rad) + y * Math.cos(rad)];
  const box = (text: string, x: number, y: number, h: number) => {
    const w = text.length * h * 0.9;
    // 高さを少しずらして、実際の OCR の揺れをまねる
    const dy = (text.length % 3) - 1;
    lines.push({
      text,
      score: 0.98,
      poly: ([[x, y + dy], [x + w, y + dy], [x + w, y + h + dy], [x, y + h + dy]] as Point[]).map(rot),
    });
  };
  let y = 20;
  for (const row of rows) {
    if ("big" in row) {
      box(row.big, 60, y, 44);
      y += 60;
      continue;
    }
    const [left, right] = row;
    if (left) box(left, 20, y, 24);
    if (right) box(right, 420 - right.length * 22, y, 24);
    y += 34;
  }
  // OCR は読んだ順が上から下とは限らない
  return lines.reverse();
}

const SUPER = layout([
  { big: "スーパーあおぞら" },
  ["駅前店 TEL 03-1234-5678"],
  ["2026年11月28日(土) 18:42"],
  ["レジ0003 担当:佐藤"],
  ["国産豚こま切れ", "¥498"],
  ["牛乳 1000ml", "¥238※"],
  ["おにぎり 鮭"],
  ["2個 ×140", "¥280"],
  ["レジ袋", "¥5"],
  ["割引 20%", "-99"],
  ["小計", "¥922"],
  ["(内消費税等", "¥68)"],
  ["合 計", "¥922"],
  ["お預り", "¥1,000"],
  ["お釣り", "¥78"],
]);

describe("parseAmount", () => {
  it("区切りや記号を外す", () => {
    expect(parseAmount("¥1,280")).toBe(1280);
    expect(parseAmount("1.280円")).toBe(1280);
    expect(parseAmount("-50")).toBe(-50);
    expect(parseAmount("▲120")).toBe(-120);
    expect(parseAmount("12a")).toBeNull();
  });
});

describe("findDate", () => {
  it("和暦・西暦・区切り違いを読む", () => {
    expect(findDate(["2026/11/30 12:01"])).toBe("2026-11-30");
    expect(findDate(["2026年 1月 5日(月)"])).toBe("2026-01-05");
    expect(findDate(["令和8年11月3日"])).toBe("2026-11-03");
    expect(findDate(["R8.4.1"])).toBe("2026-04-01");
    expect(findDate(["26/11/30"])).toBe("2026-11-30");
    expect(findDate(["TEL 03-1234-5678", "2026-13-40"])).toBeNull();
  });
});

describe("groupRows", () => {
  it("品名と金額を同じ行にまとめる", () => {
    const rows = groupRows(SUPER).map((r) => r.text);
    expect(rows).toContain("国産豚こま切れ ¥498");
    expect(rows[0]).toBe("スーパーあおぞら");
  });

  it("傾いていても行を保つ", () => {
    const rows = groupRows(layout([["りんご", "¥198"], ["バナナ", "¥128"], ["合計", "¥326"]], 6)).map((r) => r.text);
    expect(rows).toEqual(["りんご ¥198", "バナナ ¥128", "合計 ¥326"]);
  });
});

describe("parseReceipt", () => {
  it("スーパーのレシート", () => {
    const r = parseReceipt(SUPER);
    expect(r.store).toBe("スーパーあおぞら");
    expect(r.date).toBe("2026-11-28");
    expect(r.total).toBe(922);
    expect(r.totalSource).toBe("keyword");
    expect(r.category).toBe("食費");
    expect(r.items).toEqual([
      { name: "国産豚こま切れ", price: 498 },
      { name: "牛乳 1000ml", price: 238 },
      { name: "おにぎり 鮭", price: 280 },
      { name: "レジ袋", price: 5 },
      { name: "割引 20%", price: -99 },
    ]);
    expect(r.items.reduce((s, it) => s + it.price, 0)).toBe(922);
  });

  it("合計の行が読めなければ、預りと釣りから出す", () => {
    const r = parseReceipt(
      layout([{ big: "みどり薬局" }, ["2026/11/02"], ["かぜ薬", "1,480"], ["お預り", "¥2,000"], ["お釣り", "¥520"]]),
    );
    expect(r.total).toBe(1480);
    expect(r.totalSource).toBe("payment");
    expect(r.category).toBe("医療・健康");
  });

  it("金額が次の行にある合計", () => {
    const r = parseReceipt(layout([{ big: "喫茶こもれび" }, ["ブレンド", "¥550"], ["合計"], ["", "¥550"]]));
    expect(r.total).toBe(550);
    expect(r.category).toBe("外食");
  });

  it("何も読めなくても落ちない", () => {
    const r = parseReceipt([]);
    expect(r).toMatchObject({ store: "", date: null, total: null, items: [], totalSource: "none" });
  });
});
