import { updateStation, type SetOrientation, type Station } from '../db/db';
import { OrientationField } from './OrientationField';

/** 이 측점의 사면 경사·경사방향 — 평사투영해석과 보고서 표의 "비탈면경사방향"에 쓴다. */
export function SlopeStep({ station }: { station: Station }) {
  const value: SetOrientation | null = station.slope
    ? { dip: station.slope.dip, dipDirection: station.slope.dipDir, strike: (station.slope.dipDir + 270) % 360, method: 'manual', declinationApplied: 0, measuredAt: 0 }
    : null;
  return (
    <div className="slope-box">
      <h3>사면 방향</h3>
      <OrientationField
        title="사면 방향"
        compact
        value={value}
        onChange={(o) => void updateStation(station.id, { slope: { dip: Math.round(o.dip), dipDir: Math.round(o.dipDirection) % 360 } })}
      />
    </div>
  );
}
