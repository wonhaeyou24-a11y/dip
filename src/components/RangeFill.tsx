import { useState } from 'react';
import { randomValues } from '../lib/labels';

/** 최소~최대를 넣어 칸을 한 번에 채운다 */
export function RangeFill({ count, onFill }: { count: number; onFill: (values: number[]) => void }) {
  const [min, setMin] = useState('');
  const [max, setMax] = useState('');
  return (
    <div className="mvi-range">
      <input type="number" inputMode="decimal" placeholder="최소" value={min} onChange={(e) => setMin(e.target.value)} />
      <span className="unit">~</span>
      <input type="number" inputMode="decimal" placeholder="최대" value={max} onChange={(e) => setMax(e.target.value)} />
      <button
        className="ghost"
        onClick={() => {
          const lo = parseFloat(min);
          const hi = parseFloat(max);
          if (Number.isFinite(lo) && Number.isFinite(hi)) onFill(randomValues(lo, hi, count));
        }}
      >
        랜덤 입력
      </button>
    </div>
  );
}
