import { useCallback, useEffect, useRef, useState } from "react";
import { DataView } from "./components/DataView";
import { ImportView } from "./components/ImportView";
import { ListView } from "./components/ListView";
import { SummaryView } from "./components/SummaryView";
import { listEntries } from "./db";
import type { Entry } from "./types";
import { monthLabel, shiftMonth, sum, todayIso, yen } from "./util";

const TABS = [
  { id: "import", label: "取り込み" },
  { id: "list", label: "明細" },
  { id: "summary", label: "集計" },
  { id: "data", label: "データ" },
] as const;
type TabId = (typeof TABS)[number]["id"];

export function App() {
  const [tab, setTab] = useState<TabId>("import");
  const [month, setMonth] = useState(() => todayIso().slice(0, 7));
  const [entries, setEntries] = useState<Entry[]>([]);
  const [toast, setToast] = useState("");
  const [dbError, setDbError] = useState("");
  const toastTimer = useRef<number>();

  const reload = useCallback(
    () =>
      listEntries()
        .then(setEntries)
        .catch((e: unknown) => setDbError(e instanceof Error ? e.message : String(e))),
    [],
  );
  useEffect(() => void reload(), [reload]);

  const changed = useCallback(
    (message: string) => {
      void reload();
      setToast(message);
      window.clearTimeout(toastTimer.current);
      toastTimer.current = window.setTimeout(() => setToast(""), 2800);
    },
    [reload],
  );

  const inMonth = entries.filter((e) => e.date.startsWith(month));

  return (
    <div className="app">
      <header className="top">
        <h1>レシート家計簿</h1>
        <div className="month">
          <button className="btn icon" aria-label="前の月" onClick={() => setMonth(shiftMonth(month, -1))}>
            ‹
          </button>
          <span className="month-label">
            {monthLabel(month)}
            <small>{yen(sum(inMonth.map((e) => e.total)))}</small>
          </span>
          <button className="btn icon" aria-label="次の月" onClick={() => setMonth(shiftMonth(month, 1))}>
            ›
          </button>
        </div>
      </header>

      <nav className="tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? "on" : ""} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </nav>

      {dbError && <p className="notice error">記録を開けませんでした（プライベートブラウズでは保存できないことがあります）：{dbError}</p>}

      <main>
        {/* 取り込み中のレシートがタブ移動で消えないよう、取り込みだけは隠すだけにする */}
        <div hidden={tab !== "import"}>
          <ImportView
            onSaved={(message) => {
              changed(message);
            }}
          />
        </div>
        {tab === "list" && <ListView entries={inMonth} onChanged={changed} />}
        {tab === "summary" && <SummaryView month={month} all={entries} onPickMonth={setMonth} />}
        {tab === "data" && <DataView month={month} all={entries} onChanged={changed} />}
      </main>

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
