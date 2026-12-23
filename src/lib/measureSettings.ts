import { clampDeclination, DEFAULT_DECLINATION_KR } from './sensors/declination';

/** 측정 기본 설정 (이 기기에 저장) — 방위 기준과 자기편각 */
export interface MeasureSettings {
  /** 진북: 자기편각을 더해 보정 · 자북: 보정하지 않음 */
  north: 'true' | 'magnetic';
  declination: number;
}

const KEY = 'dip.measureSettings';

export function loadMeasureSettings(): MeasureSettings {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<MeasureSettings> | null;
    return {
      north: s?.north === 'magnetic' ? 'magnetic' : 'true',
      declination: typeof s?.declination === 'number' ? clampDeclination(s.declination) : DEFAULT_DECLINATION_KR,
    };
  } catch {
    return { north: 'true', declination: DEFAULT_DECLINATION_KR };
  }
}

export function saveMeasureSettings(s: MeasureSettings): void {
  localStorage.setItem(KEY, JSON.stringify(s));
}

/** 센서 방위에 더할 편각(°) */
export function activeDeclination(): number {
  const s = loadMeasureSettings();
  return s.north === 'true' ? clampDeclination(s.declination) : 0;
}
