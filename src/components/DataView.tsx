import { useEffect, useState } from "react";
import { clearEntries, importEntries } from "../db";
import { getEngineStatus, loadEngine, subscribeEngine, threadCount, type EngineStatus } from "../ocr/engine";
import type { Entry } from "../types";
import { download, entriesToCsv, monthLabel, todayIso } from "../util";

interface Props {
  month: string;
  all: Entry[];
  onChanged: (message: string) => void;
}

function isEntry(value: unknown): value is Entry {
  const e = value as Entry;
  return (
    !!e &&
    typeof e.id === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(e.date) &&
    typeof e.store === "string" &&
    Number.isFinite(e.total) &&
    typeof e.category === "string" &&
    Array.isArray(e.items)
  );
}

export function DataView({ month, all, onChanged }: Props) {
  const [engine, setEngine] = useState<EngineStatus>(getEngineStatus);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => subscribeEngine(setEngine), []);

  const inMonth = all.filter((e) => e.date.startsWith(month));

  const restore = async (file: File | undefined) => {
    if (!file) return;
    setError("");
    try {
      const data: unknown = JSON.parse(await file.text());
      const list = (data as { entries?: unknown[] }).entries;
      if (!Array.isArray(list) || !list.every(isEntry)) throw new Error("家計簿のバックアップではないようです");
      const count = await importEntries(list.map((e) => ({ ...e, memo: e.memo ?? "", source: e.source ?? "manual" })));
      onChanged(`${count} 件を読み込みました`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <section className="view">
      <article className="card">
        <h3>書き出し</h3>
        <p className="hint">CSV は Excel やスプレッドシートで開けます。</p>
        <div className="actions">
          <button className="btn" disabled={inMonth.length === 0} onClick={() => download(`kakeibo-${month}.csv`, entriesToCsv(inMonth), "text/csv")}>
            {monthLabel(month)}の CSV（{inMonth.length} 件）
          </button>
          <button className="btn" disabled={all.length === 0} onClick={() => download("kakeibo-all.csv", entriesToCsv(all), "text/csv")}>
            すべての CSV（{all.length} 件）
          </button>
        </div>
      </article>

      <article className="card">
        <h3>バックアップ</h3>
        <p className="hint">
          記録はこのブラウザの中だけにあります。機種を替える前や、ブラウザのデータを消す前にバックアップしてください（レシート画像は含みません）。
        </p>
        <div className="actions">
          <button
            className="btn"
            disabled={all.length === 0}
            onClick={() =>
              download(
                `kakeibo-backup-${todayIso()}.json`,
                JSON.stringify({ app: "receipt-kakeibo", version: 1, entries: all.map(({ thumb: _thumb, ...rest }) => rest) }, null, 1),
                "application/json",
              )
            }
          >
            バックアップを保存
          </button>
          <label className="btn">
            バックアップから戻す
            <input type="file" accept="application/json,.json" hidden onChange={(e) => (restore(e.target.files?.[0]), (e.target.value = ""))} />
          </label>
        </div>
        {error && <p className="notice error">{error}</p>}
      </article>

      <article className="card">
        <h3>読み取り（OCR）</h3>
        <p className="hint">
          PP-OCR をこのブラウザの中で動かしています。レシートの画像も読み取った内容も、外へは送りません。
        </p>
        <dl className="facts">
          <dt>状態</dt>
          <dd>
            {engine.state === "idle" && "未読み込み（最初の読み取りで読み込みます）"}
            {engine.state === "loading" && "読み込み中…"}
            {engine.state === "ready" && `準備完了：${engine.info}`}
            {engine.state === "error" && `失敗：${engine.message}`}
          </dd>
          <dt>並列</dt>
          <dd>
            {threadCount()} スレッド
            {!globalThis.crossOriginIsolated && "（配信元に COOP / COEP ヘッダーを付けると、複数スレッドで速くなります）"}
          </dd>
        </dl>
        {engine.state !== "ready" && (
          <div className="actions">
            <button className="btn" disabled={engine.state === "loading"} onClick={() => void loadEngine().catch(() => {})}>
              今のうちに読み込む
            </button>
          </div>
        )}
      </article>

      <article className="card">
        <h3>すべて消す</h3>
        <div className="actions">
          {confirming ? (
            <>
              <button
                className="btn danger"
                onClick={async () => {
                  await clearEntries();
                  setConfirming(false);
                  onChanged("すべての記録を消しました");
                }}
              >
                {all.length} 件を本当に消す
              </button>
              <button className="btn ghost" onClick={() => setConfirming(false)}>
                やめる
              </button>
            </>
          ) : (
            <button className="btn ghost danger-text" disabled={all.length === 0} onClick={() => setConfirming(true)}>
              すべての記録を消す
            </button>
          )}
        </div>
      </article>
    </section>
  );
}
