import { useState, type ReactNode } from 'react';
import { RangeFill } from './RangeFill';
import { Sheet } from './Sheet';

interface Props {
  title: string;
  count: number;
  values: number[];
  priorValues?: number[];
  /** 정수만 넣는 값(반발경도): 두 자리가 차면 다음 칸으로, 소수점 대신 [이전] */
  integer?: boolean;
  unit?: string;
  onChange: (values: number[]) => void;
  onClose: () => void;
  /** 범위 랜덤 아래에 붙는 입력 (타격방향 등) */
  top?: ReactNode;
}

const fmt = (v: number | undefined) => (v !== undefined && Number.isFinite(v) ? String(v) : '');

/** 범위 랜덤 · 값 칸 · 평균 · 화면 안 숫자판이 한 화면에 들어간다. 칸을 누르고 숫자를 치면 그 값이 바뀐다. */
export function NumberPad({ title, count, values: saved, priorValues, integer, unit = '', onChange, onClose, top }: Props) {
  // 저장이 화면에 돌아오기 전에 다음 숫자를 눌러도 앞 값이 사라지지 않도록, 창이 열려 있는 동안은 여기 값이 기준이다
  const [values, setValues] = useState<number[]>(() => saved.slice());
  const [idx, setIdx] = useState(() => {
    const empty = Array.from({ length: count }, (_, i) => saved[i]).findIndex((v) => !Number.isFinite(v));
    return empty < 0 ? 0 : empty;
  });
  /** 지금 칸에 치는 중인 글자. null 이면 다음 숫자가 새 값으로 덮어쓴다 */
  const [buf, setBuf] = useState<string | null>(null);

  const commit = (next: number[]) => {
    setValues(next);
    onChange(next);
  };
  const go = (i: number) => {
    setIdx(Math.max(0, Math.min(count - 1, i)));
    setBuf(null);
  };
  const setAll = (next: number[]) => {
    commit(next);
    go(0);
  };
  const put = (text: string) => {
    const next = Array.from({ length: count }, (_, i) => values[i] ?? NaN);
    next[idx] = parseFloat(text);
    commit(next);
  };
  const type = (ch: string) => {
    let s = buf ?? '';
    if (ch === '.') {
      if (s.includes('.')) return;
      s = (s || '0') + '.';
    } else s = s === '0' ? ch : s + ch;
    if (s.length > 5) return;
    put(s);
    if (integer && s.length >= 2 && idx < count - 1) go(idx + 1);
    else setBuf(s);
  };
  const erase = () => {
    const s = (buf ?? fmt(values[idx])).slice(0, -1);
    setBuf(s);
    put(s);
  };

  const filled = Array.from({ length: count }, (_, i) => values[i]).filter((v) => Number.isFinite(v)) as number[];
  const mean = filled.length ? Math.round((filled.reduce((a, b) => a + b, 0) / filled.length) * 10) / 10 : null;
  const prior = (priorValues ?? []).filter((v) => Number.isFinite(v));
  const priorMean = prior.length ? Math.round((prior.reduce((a, b) => a + b, 0) / prior.length) * 10) / 10 : null;

  return (
    <Sheet
      title={`${title} ${filled.length}/${count}`}
      footer={
        <>
          <div className="pad-keys">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
              <button key={d} className="pad-key" onClick={() => type(d)}>
                {d}
              </button>
            ))}
            {integer ? (
              <button className="pad-key small" onClick={() => go(idx - 1)}>
                이전 칸
              </button>
            ) : (
              <button className="pad-key" onClick={() => type('.')}>
                .
              </button>
            )}
            <button className="pad-key" onClick={() => type('0')}>
              0
            </button>
            <button className="pad-key small" onClick={erase}>
              지우기
            </button>
          </div>
          <div className="pad-actions">
            <button className="ghost" onClick={() => go(idx + 1)} disabled={idx >= count - 1}>
              다음 칸
            </button>
            <button className="primary" onClick={onClose}>
              완료
            </button>
          </div>
        </>
      }
    >
      <RangeFill count={count} onFill={setAll} />
      {top}
      <div className="pad-slots" style={{ gridTemplateColumns: 'repeat(5, 1fr)' }}>
        {Array.from({ length: count }, (_, i) => {
          const shown = i === idx && buf !== null ? buf : fmt(values[i]);
          const p = fmt(priorValues?.[i]);
          const changed = shown && p && Number(shown) !== Number(p);
          return (
            <button key={i} className={`pad-slot${i === idx ? ' cur' : ''}${changed ? ' chg' : ''}`} onClick={() => go(i)} aria-label={`${i + 1}번 값`}>
              {shown || <span className="pad-ghost">{p}</span>}
            </button>
          );
        })}
      </div>
      <p className="pad-stat">
        {mean === null ? '평균 –' : `평균 ${mean}${unit} · 최소 ${Math.min(...filled)} · 최대 ${Math.max(...filled)}`}
      </p>
      {(priorMean !== null || filled.length > 0) && (
        <p className="pad-links">
          {priorMean !== null && (
            <button className="link-btn" onClick={() => setAll(Array.from({ length: count }, (_, i) => priorValues?.[i] ?? NaN))}>
              전차 값 넣기 (평균 {priorMean})
            </button>
          )}
          {filled.length > 0 && (
            <button className="link-danger" onClick={() => confirm('값을 모두 지울까요?') && setAll([])}>
              모두 지우기
            </button>
          )}
        </p>
      )}
    </Sheet>
  );
}
