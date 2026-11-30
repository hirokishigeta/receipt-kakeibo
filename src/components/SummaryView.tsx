import type { Entry } from "../types";
import { monthLabel, shiftMonth, sum, yen } from "../util";

interface Props {
  month: string;
  /** すべての月の記録（月の推移に使う）。 */
  all: Entry[];
  onPickMonth: (month: string) => void;
}

const totalOf = (entries: Entry[]) => sum(entries.map((e) => e.total));

export function SummaryView({ month, all, onPickMonth }: Props) {
  const inMonth = (m: string) => all.filter((e) => e.date.startsWith(m));
  const current = inMonth(month);
  const total = totalOf(current);
  const previous = totalOf(inMonth(shiftMonth(month, -1)));
  const diff = total - previous;

  const byCategory = [...new Set(current.map((e) => e.category))]
    .map((category) => ({ category, amount: totalOf(current.filter((e) => e.category === category)) }))
    .sort((a, b) => b.amount - a.amount);
  const maxCategory = Math.max(1, ...byCategory.map((c) => c.amount));

  const months = [-5, -4, -3, -2, -1, 0].map((n) => shiftMonth(month, n));
  const trend = months.map((m) => ({ month: m, amount: totalOf(inMonth(m)) }));
  const maxTrend = Math.max(1, ...trend.map((t) => t.amount));

  return (
    <section className="view">
      <div className="tiles">
        <div className="tile">
          <span className="tile-label">{monthLabel(month)}の支出</span>
          <span className="tile-value">{yen(total)}</span>
          <span className="tile-sub">
            {previous > 0 || total > 0
              ? `前の月より ${diff >= 0 ? "+" : "−"}${yen(Math.abs(diff))}`
              : "記録なし"}
          </span>
        </div>
        <div className="tile">
          <span className="tile-label">記録の数</span>
          <span className="tile-value">{current.length} 件</span>
          <span className="tile-sub">{current.length > 0 ? `1 件あたり ${yen(Math.round(total / current.length))}` : "—"}</span>
        </div>
      </div>

      <article className="card">
        <h3>カテゴリ別</h3>
        {byCategory.length === 0 && <p className="empty">この月の記録はまだありません。</p>}
        <div className="bars" role="table" aria-label="カテゴリ別の支出">
          {byCategory.map((c) => (
            <div className="bar-row" role="row" key={c.category} title={`${c.category} ${yen(c.amount)}`}>
              <span className="bar-label" role="cell">
                {c.category}
              </span>
              <span className="bar-track" aria-hidden="true">
                <span className="bar-fill" style={{ width: `${(c.amount / maxCategory) * 100}%` }} />
              </span>
              <span className="bar-value" role="cell">
                {yen(c.amount)}
                <small>{total > 0 ? `${Math.round((c.amount / total) * 100)}%` : ""}</small>
              </span>
            </div>
          ))}
        </div>
      </article>

      <article className="card">
        <h3>月ごとの推移（6 か月）</h3>
        <div className="columns" role="table" aria-label="月ごとの支出">
          {trend.map((t) => (
            <button
              className={`column${t.month === month ? " current" : ""}`}
              role="row"
              key={t.month}
              title={`${monthLabel(t.month)} ${yen(t.amount)}`}
              onClick={() => onPickMonth(t.month)}
            >
              <span className="column-value" role="cell">
                {t.amount > 0 ? yen(t.amount) : "—"}
              </span>
              <span className="column-track" aria-hidden="true">
                <span className="column-fill" style={{ height: `${(t.amount / maxTrend) * 100}%` }} />
              </span>
              <span className="column-label" role="cell">
                {Number(t.month.split("-")[1])}月
              </span>
            </button>
          ))}
        </div>
      </article>
    </section>
  );
}
