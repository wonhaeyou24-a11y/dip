import { useEffect, useRef, useState } from 'react';
import { Sheet } from './Sheet';

const ITEM_H = 48;

/** 다이얼에 올릴 길이(m): 작은 값은 촘촘하게, 큰 값은 성기게. 0 은 "–"(비움) */
const BASE: number[] = [
  0,
  0.05,
  ...Array.from({ length: 19 }, (_, i) => (i + 2) / 20),
  ...Array.from({ length: 20 }, (_, i) => (i + 11) / 10),
  ...Array.from({ length: 14 }, (_, i) => (i + 7) / 2),
];

const label = (v: number) => (v ? String(v) : '–');

/** 위아래로 돌려 고르는 다이얼 한 줄 */
function Wheel({ name, value, onChange }: { name: string; value: number; onChange: (v: number) => void }) {
  const [items] = useState(() => (BASE.includes(value) ? BASE : [...BASE, value].sort((a, b) => a - b)));
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (ref.current) ref.current.scrollTop = items.indexOf(value) * ITEM_H;
    // 처음 열 때 한 번만 맞춘다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const move = (i: number) => {
    const k = Math.max(0, Math.min(items.length - 1, i));
    ref.current?.scrollTo({ top: k * ITEM_H, behavior: 'smooth' });
    onChange(items[k]);
  };

  return (
    <div className="wheel-col">
      <div className="wheel-name">{name}</div>
      <button className="wheel-step" aria-label={`${name} 줄이기`} onClick={() => move(items.indexOf(value) - 1)}>
        ▲
      </button>
      <div
        className="wheel"
        ref={ref}
        role="listbox"
        aria-label={name}
        onScroll={(e) => {
          const i = Math.round(e.currentTarget.scrollTop / ITEM_H);
          const v = items[Math.max(0, Math.min(items.length - 1, i))];
          if (v !== value) onChange(v);
        }}
      >
        {items.map((v, i) => (
          <div key={v} role="option" aria-selected={v === value} className={`wheel-item${v === value ? ' on' : ''}`} onClick={() => move(i)}>
            {label(v)}
          </div>
        ))}
      </div>
      <button className="wheel-step" aria-label={`${name} 늘리기`} onClick={() => move(items.indexOf(value) + 1)}>
        ▼
      </button>
    </div>
  );
}

export function WheelSheet({ title, names, values, prior, onSave }: { title: string; names: string[]; values: number[]; prior?: number[]; onSave: (values: number[]) => void }) {
  const [cur, setCur] = useState<number[]>(() => names.map((_, i) => values[i] || prior?.[i] || 0));
  return (
    <Sheet
      title={title}
      footer={
        <button className="primary big-action" onClick={() => onSave(cur)}>
          저장
        </button>
      }
    >
      <p className="pad-stat">
        {cur.map(label).join(' × ')} m
        {prior ? <span className="muted"> · 전차 {prior.map(label).join('×')}</span> : null}
      </p>
      <div className="wheels">
        {names.map((n, i) => (
          <Wheel key={n} name={n} value={cur[i]} onChange={(v) => setCur((c) => c.map((x, k) => (k === i ? v : x)))} />
        ))}
      </div>
    </Sheet>
  );
}
