import { useMemo, useRef, useState } from "react";
import { fullQuad } from "../image/rectify";
import type { Point, Quad } from "../types";

interface Props {
  source: HTMLCanvasElement;
  initial: Quad | null;
  onApply: (quad: Quad | null) => void;
  onAuto: () => void;
  onCancel: () => void;
}

/** レシートの四隅を指（マウス）で合わせる。合わせた四角形が正面向きの長方形に直される。 */
export function CornerEditor({ source, initial, onApply, onAuto, onCancel }: Props) {
  const { width, height } = source;
  const url = useMemo(() => source.toDataURL("image/jpeg", 0.8), [source]);
  const [quad, setQuad] = useState<Quad>(() => initial ?? fullQuad(width, height, 0.08));
  const svgRef = useRef<SVGSVGElement>(null);
  const dragging = useRef<number | null>(null);
  const r = Math.max(width, height) / 38;

  const toImage = (e: React.PointerEvent): Point => {
    const rect = svgRef.current!.getBoundingClientRect();
    return [
      Math.min(width, Math.max(0, ((e.clientX - rect.left) / rect.width) * width)),
      Math.min(height, Math.max(0, ((e.clientY - rect.top) / rect.height) * height)),
    ];
  };

  return (
    <div className="modal-back" role="dialog" aria-modal="true" aria-label="四隅を合わせる">
      <div className="modal">
        <h3>レシートの四隅を合わせる</h3>
        <p className="hint">丸を動かしてレシートの角に合わせると、正面から見た形に直して読み直します。</p>
        <div className="corner-stage">
          <img src={url} alt="元の写真" />
          <svg
            ref={svgRef}
            viewBox={`0 0 ${width} ${height}`}
            onPointerMove={(e) => {
              if (dragging.current === null) return;
              const next = [...quad] as Quad;
              next[dragging.current] = toImage(e);
              setQuad(next);
            }}
            onPointerUp={() => (dragging.current = null)}
            onPointerLeave={() => (dragging.current = null)}
          >
            <polygon points={quad.map((p) => p.join(",")).join(" ")} className="corner-poly" strokeWidth={r / 5} />
            {quad.map((p, i) => (
              <circle
                key={i}
                cx={p[0]}
                cy={p[1]}
                r={r}
                strokeWidth={r / 4}
                className="corner-handle"
                onPointerDown={(e) => {
                  dragging.current = i;
                  (e.target as Element).setPointerCapture?.(e.pointerId);
                }}
              />
            ))}
          </svg>
        </div>
        <div className="actions">
          <button className="btn primary" onClick={() => onApply(quad)}>
            この範囲で補正して読み直す
          </button>
          <button className="btn" onClick={onAuto}>
            自動で探し直す
          </button>
          <button className="btn" onClick={() => onApply(null)}>
            補正しない（写真全体）
          </button>
          <button className="btn ghost" onClick={onCancel}>
            キャンセル
          </button>
        </div>
      </div>
    </div>
  );
}
