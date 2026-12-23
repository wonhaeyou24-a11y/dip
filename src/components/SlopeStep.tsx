import { useState } from 'react';
import { updateStation, type SetOrientation, type Station } from '../db/db';
import { useOverlay } from '../lib/nav';
import { OrientationField } from './OrientationField';
import { Sheet } from './Sheet';

/** 이 측점의 사면 경사·경사방향 — 평사투영해석과 보고서 표의 "비탈면경사방향"에 쓴다. 누르면 바로 측정창, [직접 입력]은 입력창. */
export function SlopeStep({ station }: { station: Station }) {
  const manual = useOverlay('slopein');
  const value: SetOrientation | null = station.slope
    ? { dip: station.slope.dip, dipDirection: station.slope.dipDir, strike: (station.slope.dipDir + 270) % 360, method: 'manual', declinationApplied: 0, measuredAt: 0 }
    : null;
  const save = (dip: number, dipDir: number) => void updateStation(station.id, { slope: { dip: Math.round(dip), dipDir: Math.round(dipDir) % 360 } });
  return (
    <div className="slope-row">
      <OrientationField title="사면 방향" tile value={value} onChange={(o) => save(o.dip, o.dipDirection)} />
      <button className="ghost slope-manual" onClick={manual.open}>
        직접
        <br />
        입력
      </button>
      {manual.isOpen && <SlopeSheet value={station.slope} onSave={save} onClose={manual.close} />}
    </div>
  );
}

function SlopeSheet({ value, onSave, onClose }: { value?: { dip: number; dipDir: number }; onSave: (dip: number, dipDir: number) => void; onClose: () => void }) {
  const [dip, setDip] = useState(value ? String(value.dip) : '');
  const [dir, setDir] = useState(value ? String(value.dipDir) : '');
  const d = parseFloat(dip);
  const dd = parseFloat(dir);
  const empty = !dip.trim() && !dir.trim();
  const ok = d >= 0 && d <= 90 && dd >= 0 && dd <= 360;
  return (
    <Sheet
      title="사면 방향 직접 입력"
      footer={
        <button
          className="primary big-action"
          onClick={() => {
            if (ok) onSave(d, dd);
            onClose();
          }}
        >
          {ok ? '저장' : '닫기 (저장 안 함)'}
        </button>
      }
    >
      <p className="set-label">경사 (0~90°)</p>
      <input type="number" inputMode="decimal" value={dip} onChange={(e) => setDip(e.target.value)} />
      <p className="set-label">경사방향 (0~360°)</p>
      <input type="number" inputMode="decimal" value={dir} onChange={(e) => setDir(e.target.value)} />
      {!ok && !empty && <p className="warn">경사 0~90, 경사방향 0~360 으로 입력하세요.</p>}
    </Sheet>
  );
}
