import { CATEGORIES } from "../categories";
import type { EntryDraft, ReceiptItem } from "../types";
import { sum, yen } from "../util";

interface Props {
  draft: EntryDraft;
  onChange: (draft: EntryDraft) => void;
  /** 読み取りに自信のない項目（確認を促す印を出す）。 */
  doubts?: { date?: boolean; total?: boolean; store?: boolean };
}

const toInt = (value: string) => {
  const n = Number(value.replace(/[^\d-]/g, ""));
  return Number.isFinite(n) ? Math.trunc(n) : 0;
};

export function EntryForm({ draft, onChange, doubts = {} }: Props) {
  const set = (patch: Partial<EntryDraft>) => onChange({ ...draft, ...patch });
  const setItem = (index: number, patch: Partial<ReceiptItem>) =>
    set({ items: draft.items.map((it, i) => (i === index ? { ...it, ...patch } : it)) });
  const itemsTotal = sum(draft.items.map((it) => it.price));
  const mismatch = draft.items.length > 0 && itemsTotal !== draft.total;

  return (
    <div className="form">
      <div className="form-grid">
        <label className="field">
          <span>日付{doubts.date && <em className="doubt">要確認</em>}</span>
          <input type="date" value={draft.date} onChange={(e) => set({ date: e.target.value })} required />
        </label>
        <label className="field">
          <span>合計（円）{doubts.total && <em className="doubt">要確認</em>}</span>
          <input
            type="text"
            inputMode="numeric"
            value={draft.total === 0 ? "" : String(draft.total)}
            placeholder="0"
            onChange={(e) => set({ total: toInt(e.target.value) })}
          />
        </label>
        <label className="field wide">
          <span>店名{doubts.store && <em className="doubt">要確認</em>}</span>
          <input type="text" value={draft.store} placeholder="店名" onChange={(e) => set({ store: e.target.value })} />
        </label>
        <label className="field">
          <span>カテゴリ</span>
          <select value={draft.category} onChange={(e) => set({ category: e.target.value })}>
            {CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>メモ</span>
          <input type="text" value={draft.memo} onChange={(e) => set({ memo: e.target.value })} />
        </label>
      </div>

      <div className="items">
        <div className="items-head">
          <span>品目（{draft.items.length}）</span>
          <button type="button" className="btn small" onClick={() => set({ items: [...draft.items, { name: "", price: 0 }] })}>
            ＋ 追加
          </button>
        </div>
        {draft.items.map((item, i) => (
          <div className="item-row" key={i}>
            <input
              type="text"
              aria-label="品名"
              value={item.name}
              placeholder="品名"
              onChange={(e) => setItem(i, { name: e.target.value })}
            />
            <input
              type="text"
              inputMode="numeric"
              aria-label="金額"
              className="num"
              value={item.price === 0 ? "" : String(item.price)}
              placeholder="0"
              onChange={(e) => setItem(i, { price: toInt(e.target.value) })}
            />
            <button
              type="button"
              className="btn icon"
              aria-label="この品目を消す"
              onClick={() => set({ items: draft.items.filter((_, j) => j !== i) })}
            >
              ×
            </button>
          </div>
        ))}
        {draft.items.length > 0 && (
          <div className={`items-foot${mismatch ? " warn" : ""}`}>
            <span>
              品目の合計 {yen(itemsTotal)}
              {mismatch && `（合計との差 ${yen(draft.total - itemsTotal)}。税や読み落としの分かもしれません）`}
            </span>
            {mismatch && (
              <button type="button" className="btn small" onClick={() => set({ total: itemsTotal })}>
                品目の合計を使う
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
