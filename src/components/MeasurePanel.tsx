import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useOverlay } from '../lib/nav';
import { db, updateStation, type PoleRecord, type Station } from '../db/db';
import { clusterPoles, recomputeSets } from '../lib/setCluster';
import { MeasureSession } from './MeasureSession';

const pad = (n: number, w: number) => String(Math.round(n)).padStart(w, '0');

/** 현장용 불연속면 측정 — 재고, 잰 값을 크게 확인하는 것까지만. 분류·해석은 분석 화면에서 한다. */
export function MeasurePanel({ station, children }: { station: Station; children?: ReactNode }) {
  const poles: PoleRecord[] = useMemo(() => station.poles ?? [], [station.poles]);
  const k = station.poleK ?? 3;
  const sets = useMemo(() => recomputeSets(poles, poles.map((_, i) => station.poleLabels?.[i] ?? -1), k), [poles, station.poleLabels, k]);
  const ov = useOverlay('measure');
  const session = ov.isOpen;
  const countAtOpen = useRef<number | null>(null);
  const [dip, setDip] = useState('');
  const [dir, setDir] = useState('');
  const [msg, setMsg] = useState('');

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
  const addManual = () => {
    const d = parseFloat(dip);
    const dd = parseFloat(dir);
    if (!Number.isFinite(d) || !Number.isFinite(dd) || d < 0 || d > 90 || dd < 0 || dd > 360) {
      setMsg('경사 0~90, 경사방향 0~360 으로 입력하세요.');
      return;
    }
    setMsg('');
    void appendPole({ dip: d, dipDir: dd % 360, type: '절리' });
    setDip('');
    setDir('');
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
      <h2>불연속면 측정</h2>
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
        <>
          <p className="value-title">
            잰 면 <strong>{poles.length}</strong>개 <span className="muted">(경사 / 경사방향)</span>
          </p>
          <div className="value-list">
            {poles.map((p, i) => (
              <div className="value-chip" key={i}>
                <small>#{i + 1}</small>
                {pad(p.dip, 2)}/{pad(p.dipDir, 3)}
              </div>
            ))}
          </div>
          <button
            className="link-danger"
            style={{ marginTop: 8 }}
            onClick={() => {
              if (confirm(`마지막 측정 #${poles.length} 을 지울까요?`)) void undoPole();
            }}
          >
            마지막 값 지우기
          </button>
        </>
      )}
      <details style={{ marginTop: 10 }}>
        <summary>숫자로 직접 입력</summary>
        <div className="manual-row">
          <input inputMode="decimal" placeholder="경사" value={dip} onChange={(e) => setDip(e.target.value)} />
          <input inputMode="decimal" placeholder="경사방향" value={dir} onChange={(e) => setDir(e.target.value)} />
          <button onClick={addManual}>추가</button>
        </div>
        {msg && <p className="warn">{msg}</p>}
      </details>
    </div>
  );
}
