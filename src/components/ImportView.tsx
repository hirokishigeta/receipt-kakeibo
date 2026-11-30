import { useEffect, useRef, useState } from "react";
import { DEFAULT_CATEGORY } from "../categories";
import { addEntry } from "../db";
import { canvasToBlob, fileToCanvas } from "../image/rectify";
import { getEngineStatus, subscribeEngine, type EngineStatus } from "../ocr/engine";
import { scanReceipt, type ScanResult } from "../pipeline";
import type { EntryDraft, Quad } from "../types";
import { todayIso } from "../util";
import { CornerEditor } from "./CornerEditor";
import { EntryForm } from "./EntryForm";

const SAMPLES = [
  { file: "samples/super-front.jpg", label: "スーパー（正面）" },
  { file: "samples/conveni-tilt.jpg", label: "コンビニ（斜めから撮影）" },
  { file: "samples/cafe-rotated.jpg", label: "カフェ（傾いて撮影）" },
];

interface Job {
  id: number;
  name: string;
  status: "queued" | "rectify" | "ocr" | "review" | "error";
  error?: string;
  source?: HTMLCanvasElement;
  turns: number;
  result?: ScanResult;
  flatUrl?: string;
  draft?: EntryDraft;
  showBoxes: boolean;
  editingCorners: boolean;
}

const STATUS_LABEL: Record<Job["status"], string> = {
  queued: "順番待ち",
  rectify: "レシートを正面に補正中…",
  ocr: "文字を読み取り中…",
  review: "確認",
  error: "失敗",
};

function emptyDraft(source: EntryDraft["source"]): EntryDraft {
  return { date: todayIso(), store: "", total: 0, category: DEFAULT_CATEGORY, memo: "", items: [], source };
}

let nextId = 1;

export function ImportView({ onSaved }: { onSaved: (message: string) => void }) {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [manual, setManual] = useState<EntryDraft | null>(null);
  const [engine, setEngine] = useState<EngineStatus>(getEngineStatus);
  const [dragOver, setDragOver] = useState(false);
  const queue = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => subscribeEngine(setEngine), []);

  const patch = (id: number, change: Partial<Job>) =>
    setJobs((list) => list.map((job) => (job.id === id ? { ...job, ...change } : job)));
  const remove = (id: number) => setJobs((list) => list.filter((job) => job.id !== id));

  /** 読み取りを順番に 1 枚ずつ流す（同時に走らせると端末が重くなる）。 */
  const enqueue = (id: number, load: () => Promise<HTMLCanvasElement>, quad: Quad | null | "auto", turns: number) => {
    patch(id, { status: "queued", error: undefined });
    queue.current = queue.current.then(async () => {
      try {
        const source = await load();
        patch(id, { source });
        const result = await scanReceipt(source, quad, turns, (stage) => patch(id, { status: stage }));
        const p = result.parsed;
        patch(id, {
          status: "review",
          result,
          turns,
          flatUrl: result.flat.toDataURL("image/jpeg", 0.85),
          editingCorners: false,
          draft: {
            date: p.date ?? todayIso(),
            store: p.store,
            total: p.total ?? 0,
            category: p.category,
            memo: "",
            items: p.items,
            source: "ocr",
            rawText: p.rows.join("\n"),
          },
        });
      } catch (error) {
        patch(id, { status: "error", error: error instanceof Error ? error.message : String(error) });
      }
    });
  };

  const addFiles = (files: Array<{ name: string; blob: () => Promise<Blob> }>) => {
    const added: Job[] = files.map((f) => ({
      id: nextId++,
      name: f.name,
      status: "queued",
      turns: 0,
      showBoxes: false,
      editingCorners: false,
    }));
    setJobs((list) => [...list, ...added]);
    added.forEach((job, i) => enqueue(job.id, async () => fileToCanvas(await files[i].blob()), "auto", 0));
  };

  const onPick = (list: FileList | null) => {
    if (!list) return;
    const images = [...list].filter((f) => f.type.startsWith("image/") || /\.(jpe?g|png|webp|heic)$/i.test(f.name));
    addFiles(images.map((f) => ({ name: f.name, blob: async () => f })));
  };

  const addSample = (sample: (typeof SAMPLES)[number]) =>
    addFiles([
      {
        name: `サンプル：${sample.label}`,
        blob: async () => {
          const res = await fetch(new URL(sample.file, document.baseURI));
          if (!res.ok) throw new Error("サンプル画像が見つかりません");
          return res.blob();
        },
      },
    ]);

  const rescan = (job: Job, quad: Quad | null | "auto", turns = job.turns) => {
    if (job.source) enqueue(job.id, async () => job.source!, quad, turns);
  };

  const save = async (job: Job) => {
    if (!job.draft || !job.result) return;
    const thumb = await canvasToBlob(job.result.flat, 1000).catch(() => undefined);
    await addEntry({ ...job.draft, items: job.draft.items.filter((it) => it.name || it.price), thumb });
    remove(job.id);
    onSaved(`${job.draft.store || "レシート"} を記録しました`);
  };

  return (
    <section className="view">
      <div
        className={`drop${dragOver ? " over" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          onPick(e.dataTransfer.files);
        }}
      >
        <p className="drop-title">レシートの写真を追加</p>
        <p className="hint">
          画像はこの端末の中だけで読み取ります（サーバーへ送りません）。斜めに撮れていても、四隅を探して正面に補正します。
        </p>
        <div className="actions center">
          <label className="btn primary">
            写真を選ぶ
            <input type="file" accept="image/*" multiple hidden onChange={(e) => (onPick(e.target.files), (e.target.value = ""))} />
          </label>
          <label className="btn">
            カメラで撮る
            <input type="file" accept="image/*" capture="environment" hidden onChange={(e) => (onPick(e.target.files), (e.target.value = ""))} />
          </label>
          <button className="btn" onClick={() => setManual(emptyDraft("manual"))}>
            手で入力
          </button>
        </div>
        <div className="samples">
          <span>サンプルで試す：</span>
          {SAMPLES.map((s) => (
            <button key={s.file} className="btn small" onClick={() => addSample(s)}>
              {s.label}
            </button>
          ))}
        </div>
        <p className="hint tips">
          きれいに読むコツ：暗めの机など、レシートと色の違う所に置く／紙全体を入れる／真上から、影が掛からないように。
        </p>
      </div>

      {engine.state === "loading" && <p className="notice">OCR モデルを読み込み中…（初回は 30MB ほど。次からは速くなります）</p>}
      {engine.state === "error" && (
        <p className="notice error">
          OCR を準備できませんでした：{engine.message}
          <br />
          <code>npm run setup</code> でモデルを取得済みか確かめてください。
        </p>
      )}

      {manual && (
        <article className="card">
          <h3>手で入力</h3>
          <EntryForm draft={manual} onChange={setManual} />
          <div className="actions">
            <button
              className="btn primary"
              onClick={async () => {
                await addEntry(manual);
                setManual(null);
                onSaved("記録しました");
              }}
            >
              記録する
            </button>
            <button className="btn ghost" onClick={() => setManual(null)}>
              やめる
            </button>
          </div>
        </article>
      )}

      {jobs.map((job) => {
        const { result, draft } = job;
        return (
          <article className="card" key={job.id}>
            <header className="card-head">
              <h3>{job.name}</h3>
              <span className={`status ${job.status}`}>
                {STATUS_LABEL[job.status]}
                {job.status === "review" && result && `（${(result.ms / 1000).toFixed(1)} 秒・${result.lines.length} 行）`}
              </span>
            </header>

            {job.status === "error" && (
              <>
                <p className="notice error">{job.error}</p>
                <div className="actions">
                  {job.source && (
                    <button className="btn" onClick={() => rescan(job, "auto")}>
                      もう一度読む
                    </button>
                  )}
                  <button className="btn ghost" onClick={() => remove(job.id)}>
                    閉じる
                  </button>
                </div>
              </>
            )}

            {(job.status === "queued" || job.status === "rectify" || job.status === "ocr") && <div className="progress" />}

            {job.status === "review" && result && draft && (
              <div className="review">
                <div className="review-image">
                  <div className="flat">
                    <img src={job.flatUrl} alt="正面に補正したレシート" />
                    {job.showBoxes && (
                      <svg viewBox={`0 0 ${result.flat.width} ${result.flat.height}`}>
                        {result.lines.map((line, i) => (
                          <polygon key={i} points={line.poly.map((p) => p.join(",")).join(" ")}>
                            <title>{`${line.text}（確からしさ ${(line.score * 100).toFixed(0)}%）`}</title>
                          </polygon>
                        ))}
                      </svg>
                    )}
                  </div>
                  <p className="hint">
                    {result.quad
                      ? result.detected
                        ? "四隅を自動で見つけて、正面に補正しました。"
                        : "指定した四隅で正面に補正しました。"
                      : "四隅は切り出していません（写真全体を使用）。斜めに写っているときは「四隅を直す」で合わせてください。"}
                  </p>
                  <div className="actions">
                    <button className="btn small" onClick={() => patch(job.id, { editingCorners: true })}>
                      四隅を直す
                    </button>
                    <button className="btn small" onClick={() => rescan(job, result.quad, job.turns + 1)}>
                      90° 回す
                    </button>
                    <button className="btn small" onClick={() => patch(job.id, { showBoxes: !job.showBoxes })}>
                      {job.showBoxes ? "読み取り枠を隠す" : "読み取り枠を表示"}
                    </button>
                  </div>
                  <details>
                    <summary>読み取った文字（{result.parsed.rows.length} 行）</summary>
                    <pre>{result.parsed.rows.join("\n")}</pre>
                  </details>
                </div>
                <div className="review-form">
                  <EntryForm
                    draft={draft}
                    onChange={(next) => patch(job.id, { draft: next })}
                    doubts={{
                      date: result.parsed.date === null,
                      total: result.parsed.totalSource !== "keyword",
                      store: result.parsed.store === "",
                    }}
                  />
                  <div className="actions">
                    <button className="btn primary" onClick={() => save(job)} disabled={!draft.date}>
                      家計簿に記録
                    </button>
                    <button className="btn ghost" onClick={() => remove(job.id)}>
                      破棄
                    </button>
                  </div>
                </div>
              </div>
            )}

            {job.editingCorners && job.source && (
              <CornerEditor
                source={job.source}
                initial={result?.quad ?? null}
                onApply={(quad) => rescan(job, quad)}
                onAuto={() => rescan(job, "auto")}
                onCancel={() => patch(job.id, { editingCorners: false })}
              />
            )}
          </article>
        );
      })}
    </section>
  );
}
