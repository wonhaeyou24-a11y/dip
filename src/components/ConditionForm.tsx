import {
  apertureStageFromMm,
  ITEM_LABELS,
  ITEM_NAMES,
  makeRatedItem,
  persistenceStageFromM,
  STAGE_SCORES,
  withScores,
  type Bound,
  type Condition,
  type ConditionItemKey,
  type RatedItem,
  type Stage,
} from '../lib/scoring/condition';

export type PriorItems = Partial<Record<ConditionItemKey, { label: string; score?: number }>>;

interface Props {
  value: Condition;
  onChange: (c: Condition) => void;
  /** 전차 항목별 상태값·점수: 선택 버튼에 연하게 표시되고, [전차와 같음]으로 한 번에 채울 수 있다 */
  prior?: PriorItems;
}

/** 점수 → 단계·점수구간 (0:1단계, 1~2:2단계, 3~4:3단계, 5~6:4단계, 7~8:5단계) */
export function fromScore(score: number): { stage: Stage; bound: Bound } {
  if (score <= 0) return { stage: 1, bound: 'lower' };
  const stage = (Math.ceil(score / 2) + 1) as Stage;
  return { stage: Math.min(5, stage) as Stage, bound: score % 2 === 1 ? 'lower' : 'upper' };
}

const STAGES: Stage[] = [1, 2, 3, 4, 5];

interface ItemProps extends Props {
  item: ConditionItemKey;
  /** 점수까지 정해지면 부른다 (다음 항목으로 넘어가기) */
  onDone: () => void;
}

/** 절리상태 한 항목 — 한 화면에 하나씩, 큰 단추로 고른다. */
export function ConditionItem({ item: key, value, onChange, prior, onDone }: ItemProps) {
  const patch = (p: Partial<Condition>) => onChange(withScores({ ...value, ...p }));
  const setItem = (item: RatedItem) => patch({ [key]: item });
  const item = value[key];
  const p = prior?.[key];
  const pr = p && p.score !== undefined && Number.isFinite(p.score) ? { ...p, score: p.score, ...fromScore(p.score) } : null;
  const labels = ITEM_LABELS[key];

  return (
    <div className="card">
      <h2>{ITEM_NAMES[key]}</h2>
      {pr && <p className="ori-prior">전차 {pr.label} · {pr.score}점</p>}
      {STAGES.map((st) => (
        <div className="choice-row" key={st}>
          <button
            className={`choice${item?.stage === st ? ' on' : ''}`}
            onClick={() => {
              setItem(makeRatedItem(st, st === 1 ? 'lower' : (item?.bound ?? 'lower')));
              if (st === 1) onDone();
            }}
          >
            {labels[st - 1]}
            {pr?.stage === st ? <small> 전차</small> : null}
          </button>
          {/* 고른 단계 옆에 점수 단추: 누르면 다음 항목으로 */}
          {item?.stage === st &&
            st !== 1 &&
            (STAGE_SCORES[st] as readonly number[]).map((sc, i) => {
              const b: Bound = i === 0 ? 'lower' : 'upper';
              return (
                <button
                  key={sc}
                  className={`choice score${item.bound === b ? ' on' : ''}`}
                  aria-label={`${sc}점`}
                  onClick={() => {
                    setItem(makeRatedItem(st, b));
                    onDone();
                  }}
                >
                  {sc}점
                </button>
              );
            })}
        </div>
      ))}
      {key === 'persistence' && <MeasureInput label="실측 길이" unit="m" onValue={(v) => setItem(makeRatedItem(persistenceStageFromM(v), item?.bound ?? 'lower'))} />}
      {key === 'aperture' && <MeasureInput label="실측 틈새" unit="mm" onValue={(v) => setItem(makeRatedItem(apertureStageFromMm(v), item?.bound ?? 'lower'))} />}
      {key === 'infilling' && (
        <div className="field" style={{ marginTop: 8 }}>
          <label>충전물 재료명</label>
          <input type="text" className="mat-input" placeholder="예: 점토, 방해석" value={value.infillingMaterial ?? ''} onChange={(e) => patch({ infillingMaterial: e.target.value })} />
        </div>
      )}
    </div>
  );
}

/** 특이사항과 점수 요약 */
export function ConditionSummary({ value, onChange }: Props) {
  return (
    <div className="card">
      <div className="cond-note">
        <label>특이사항</label>
        <textarea rows={2} placeholder="특이사항 입력" value={value.freeText} onChange={(e) => onChange(withScores({ ...value, freeText: e.target.value }))} />
      </div>
      <div className="cond-score">
        <div>
          Σ <strong>{value.sum}</strong>
        </div>
        <div>
          산술평균 <strong>{value.mean.toFixed(1)}</strong>
        </div>
        <div>
          절리상태 점수 <strong className="big">{value.complete ? value.score : '–'}</strong>
        </div>
      </div>
      {!value.complete && <p className="muted">5개 항목을 모두 선택하면 절리상태 점수가 산출됩니다.</p>}
    </div>
  );
}

function MeasureInput({
  label,
  unit,
  onValue,
}: {
  label: string;
  unit: string;
  onValue: (v: number) => void;
}) {
  return (
    <div className="field" style={{ marginTop: 8 }}>
      <label>
        {label} ({unit})
      </label>
      <input
        type="number"
        inputMode="decimal"
        step="0.01"
        onChange={(e) => {
          const v = parseFloat(e.target.value);
          if (Number.isFinite(v)) onValue(v);
        }}
      />
    </div>
  );
}
