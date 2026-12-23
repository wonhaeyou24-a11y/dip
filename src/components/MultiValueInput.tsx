import type { ReactNode } from 'react';
import { valueStats } from '../lib/labels';
import { useOverlay } from '../lib/nav';
import { NumberPad } from './NumberPad';

interface Props {
  title: string;
  /** 목표 개수 (반발경도 20, 토양경도 10) */
  count: number;
  values: number[];
  onChange: (values: number[]) => void;
  unit?: string;
  /** 전차 값: 칸에 연한 글씨로 보이고, 금회 값이 다르면 칸이 강조된다 */
  priorValues?: number[];
  /** 입력창 위쪽에 붙는 입력 (타격방향 등) */
  top?: ReactNode;
}

/** 값 여러 개 — 화면에는 한 줄 요약만 두고, 누르면 한 화면 입력창이 열린다. */
export function MultiValueInput({ title, count, values, onChange, unit = '', priorValues, top }: Props) {
  const stats = valueStats(values);
  const pad = useOverlay('pad');
  return (
    <>
      <button className="tile" onClick={pad.open}>
        <span>{title}</span>
        <strong>{stats.n ? `${stats.n}/${count} · 평균 ${stats.mean}${unit}` : '입력 ›'}</strong>
      </button>
      {pad.isOpen && <NumberPad title={title} count={count} values={values} priorValues={priorValues} integer={count === 20} unit={unit} top={top} onChange={onChange} onClose={pad.close} />}
    </>
  );
}
