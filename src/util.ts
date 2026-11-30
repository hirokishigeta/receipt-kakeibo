import type { Entry } from "./types";

const yenFormat = new Intl.NumberFormat("ja-JP");
export const yen = (n: number) => `¥${yenFormat.format(n)}`;

const pad = (n: number) => String(n).padStart(2, "0");

export function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** "2026-11" を n か月ずらす。 */
export function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return `${y}年${m}月`;
}

const WEEK = ["日", "月", "火", "水", "木", "金", "土"];
export function dayLabel(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return `${m}月${d}日（${WEEK[new Date(y, m - 1, d).getDay()]}）`;
}

export const sum = (values: number[]) => values.reduce((s, v) => s + v, 0);

export function download(name: string, content: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const csvCell = (v: string | number) => {
  // 表計算ソフトが式として実行しないよう、先頭の = + - @ を無害にする
  const s = typeof v === "string" && /^[=+\-@\t\r]/.test(v) ? `'${v}` : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function entriesToCsv(entries: Entry[]): string {
  const rows = [["日付", "店名", "カテゴリ", "合計", "メモ", "品目"].join(",")];
  for (const e of [...entries].sort((a, b) => a.date.localeCompare(b.date))) {
    const items = e.items.map((it) => `${it.name}:${it.price}`).join(" / ");
    rows.push([e.date, e.store, e.category, e.total, e.memo, items].map(csvCell).join(","));
  }
  // Excel が文字化けしないよう BOM を付ける
  return "﻿" + rows.join("\r\n") + "\r\n";
}
