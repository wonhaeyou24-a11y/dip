import { useState } from 'react';
import { loadMeasureSettings, saveMeasureSettings, type MeasureSettings } from '../lib/measureSettings';
import { useOverlay } from '../lib/nav';
import { DEFAULT_DECLINATION_KR } from '../lib/sensors/declination';
import { Sheet } from './Sheet';

/** 측정 기본 설정: 한 번 정해 두면 모든 측정에 적용된다. */
export function MeasureSettingsButton() {
  const ov = useOverlay('msettings');
  return (
    <>
      <button className="link-btn" onClick={ov.open}>
        ⚙ 측정 설정
      </button>
      {ov.isOpen && <SettingsSheet onClose={ov.close} />}
    </>
  );
}

function SettingsSheet({ onClose }: { onClose: () => void }) {
  const [s, setS] = useState<MeasureSettings>(loadMeasureSettings);
  const [deg, setDeg] = useState(() => String(loadMeasureSettings().declination));
  return (
    <Sheet
      title="측정 설정"
      footer={
        <button
          className="primary big-action"
          onClick={() => {
            const n = parseFloat(deg);
            saveMeasureSettings({ north: s.north, declination: Number.isFinite(n) ? n : DEFAULT_DECLINATION_KR });
            onClose();
          }}
        >
          저장
        </button>
      }
    >
      <p className="set-label">방위 기준</p>
      <button className={`choice${s.north === 'true' ? ' on' : ''}`} onClick={() => setS({ ...s, north: 'true' })}>
        진북 (편각 보정)
      </button>
      <button className={`choice${s.north === 'magnetic' ? ' on' : ''}`} onClick={() => setS({ ...s, north: 'magnetic' })}>
        자북 (보정 안 함)
      </button>
      {s.north === 'true' && (
        <>
          <p className="set-label">자기편각 (°, 서편각 −)</p>
          <input type="number" inputMode="decimal" step="0.1" value={deg} onChange={(e) => setDeg(e.target.value)} />
          <p className="muted">대한민국은 약 −7° ~ −9° 입니다. 기본값 {DEFAULT_DECLINATION_KR}°.</p>
        </>
      )}
    </Sheet>
  );
}
