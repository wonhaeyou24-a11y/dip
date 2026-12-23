import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { useOverlay } from '../lib/nav';
import { db, updateStation, type PoleRecord, type Station } from '../db/db';
import { clusterPoles, recomputeSets } from '../lib/setCluster';
import { MeasureSession } from './MeasureSession';
import { MeasureSettingsButton } from './MeasureSettingsButton';
import { Sheet } from './Sheet';

const pad = (n: number, w: number) => String(Math.round(n)).padStart(w, '0');

/** 현장용 불연속면 측정 — 재고, 잰 값을 크게 확인하는 것까지만. 분류·해석은 분석 화면에서 한다. */
export function MeasurePanel({ station, children }: { station: Station; children?: ReactNode }) {
  const poles: PoleRecord[] = useMemo(() => station.poles ?? [], [station.poles]);
  const k = station.poleK ?? 3;
  const sets = useMemo(() => recomputeSets(poles, poles.map((_, i) => station.poleLabels?.[i] ?? -1), k), [poles, station.poleLabels, k]);
  const ov = useOverlay('measure');
  const session = ov.isOpen;
  const countAtOpen = useRef<number | null>(null);
  const list = useOverlay('poles');

  const appendPole = async (rec: PoleRecord) => {
    const cur = await db.stations.get(station.id);
    const ps = cur?.poles ?? [];
    await updateStation(station.id, { poles: [...ps, rec], poleLabels: [...ps.map((_, i) => cur?.poleLabels?.[i] ?? -1), -1] });
  };
  const undoPole = async () => {
    const cur = await db.stations.get(station.id);
    const ps = (cur?.poles ?? []).slice(0, -1);
    await updateStation(station.id, { poles: ps, poleLabels: (cur?.poleLabels ?? []).slice(0, ps.length) });
  };
  // 측정 창을 닫았을 때 새로 잰 면이 있으면 자동 분류해 둔다
  useEffect(() => {
    if (session) {
      countAtOpen.current ??= poles.length;
      return;
    }
    if (countAtOpen.current !== null && poles.length > countAtOpen.current && poles.length >= 2) {
      void updateStation(station.id, { poleK: k, poleLabels: clusterPoles(poles, k).labels });
    }
    countAtOpen.current = null;
  }, [session, poles, k, station.id]);

  return (
    <div className="card">
      <div className="card-head">
        <h2>불연속면 측정</h2>
        <MeasureSettingsButton />
      </div>
      <button className="primary big-action" onClick={ov.open}>
        ◎ 측정 시작
      </button>
      {children}
      {session && (
        <MeasureSession
          title={`${station.siteId} 불연속면 측정`}
          mode="measure"
          poles={poles}
          sets={sets}
          onAdd={(d, dd, spread) => void appendPole({ dip: d, dipDir: dd, type: '절리', spread })}
          onUndo={() => void undoPole()}
          onClose={ov.close}
        />
      )}
      {poles.length > 0 && (
        <button className="tile nav-tile poles-tile" onClick={list.open}>
          <span>
            잰 면 <b>{poles.length}</b>개
            <small>
              최근{' '}
              {poles
                .slice(-3)
                .reverse()
                .map((p) => `${pad(p.dip, 2)}/${pad(p.dipDir, 3)}`)
                .join(' · ')}
            </small>
          </span>
          <strong>모두 보기 ›</strong>
        </button>
      )}
      {list.isOpen && (
        <Sheet
          title={`잰 면 ${poles.length}개`}
          footer={
            <>
              <button
                className="link-danger"
                disabled={!poles.length}
                onClick={() => {
                  if (confirm(`마지막 측정 #${poles.length} 을 지울까요?`)) void undoPole();
                }}
              >
                마지막 값 지우기
              </button>
              <button className="primary big-action" onClick={list.close}>
                완료
              </button>
            </>
          }
        >
          <p className="muted">경사 / 경사방향</p>
          <div className="value-list">
            {poles.map((p, i) => (
              <div className="value-chip" key={i}>
                <small>#{i + 1}</small>
                {pad(p.dip, 2)}/{pad(p.dipDir, 3)}
              </div>
            ))}
          </div>
        </Sheet>
      )}
    </div>
  );
}
