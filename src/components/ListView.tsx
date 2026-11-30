import { useEffect, useState } from "react";
import { CATEGORIES } from "../categories";
import { deleteEntry, updateEntry } from "../db";
import type { Entry, EntryDraft } from "../types";
import { dayLabel, sum, yen } from "../util";
import { EntryForm } from "./EntryForm";

interface Props {
  entries: Entry[];
  onChanged: (message: string) => void;
}

function EditDialog({ entry, onClose, onChanged }: { entry: Entry; onClose: () => void; onChanged: Props["onChanged"] }) {
  const [draft, setDraft] = useState<EntryDraft>(entry);
  const [confirming, setConfirming] = useState(false);
  const [thumbUrl, setThumbUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!entry.thumb) return;
    const url = URL.createObjectURL(entry.thumb);
    setThumbUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [entry.thumb]);

  return (
    <div className="modal-back" role="dialog" aria-modal="true" aria-label="記録を直す" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <h3>記録を直す</h3>
        <div className={thumbUrl ? "review" : ""}>
          {thumbUrl && (
            <div className="review-image">
              <div className="flat">
                <img src={thumbUrl} alt="レシート" />
              </div>
            </div>
          )}
          <div className="review-form">
            <EntryForm draft={draft} onChange={setDraft} />
          </div>
        </div>
        <div className="actions">
          <button
            className="btn primary"
            onClick={async () => {
              await updateEntry({ ...entry, ...draft });
              onClose();
              onChanged("直しました");
            }}
          >
            保存
          </button>
          <button className="btn ghost" onClick={onClose}>
            閉じる
          </button>
          <span className="spacer" />
          {confirming ? (
            <button
              className="btn danger"
              onClick={async () => {
                await deleteEntry(entry.id);
                onClose();
                onChanged("削除しました");
              }}
            >
              本当に削除する
            </button>
          ) : (
            <button className="btn ghost danger-text" onClick={() => setConfirming(true)}>
              削除
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function ListView({ entries, onChanged }: Props) {
  const [category, setCategory] = useState("");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Entry | null>(null);

  const shown = entries.filter(
    (e) =>
      (!category || e.category === category) &&
      (!query || `${e.store} ${e.memo} ${e.items.map((it) => it.name).join(" ")}`.toLowerCase().includes(query.toLowerCase())),
  );
  const days = [...new Set(shown.map((e) => e.date))];

  return (
    <section className="view">
      <div className="filters">
        <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="カテゴリで絞る">
          <option value="">すべてのカテゴリ</option>
          {CATEGORIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <input type="search" value={query} placeholder="店名・品名・メモで探す" onChange={(e) => setQuery(e.target.value)} />
      </div>
      <p className="hint">
        {shown.length} 件・{yen(sum(shown.map((e) => e.total)))}
      </p>
      {shown.length === 0 && <p className="empty">この月の記録はまだありません。「取り込み」からレシートを追加してください。</p>}
      {days.map((day) => {
        const list = shown.filter((e) => e.date === day);
        return (
          <div className="day" key={day}>
            <div className="day-head">
              <span>{dayLabel(day)}</span>
              <span>{yen(sum(list.map((e) => e.total)))}</span>
            </div>
            {list.map((e) => (
              <button className="entry" key={e.id} onClick={() => setEditing(e)}>
                <span className="entry-main">
                  <span className="entry-store">{e.store || "（店名なし）"}</span>
                  <span className="entry-sub">
                    <span className="chip">{e.category}</span>
                    {e.items.length > 0 && <span>{e.items.length} 品</span>}
                    {e.memo && <span>{e.memo}</span>}
                  </span>
                </span>
                <span className="entry-total">{yen(e.total)}</span>
              </button>
            ))}
          </div>
        );
      })}
      {editing && <EditDialog entry={editing} onClose={() => setEditing(null)} onChanged={onChanged} />}
    </section>
  );
}
