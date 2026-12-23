/** 측정값 → 절리군 분류·저장. 현장 화면([절리군 만들기])과 분석 화면이 같이 쓴다. */
import { createSet, db, updateSet, updateStation } from '../db/db';
import { clusterPoles, recomputeSets } from './setCluster';

/** 저장된 분류(없으면 새로 분류)로 절리군을 만들거나 방향을 갱신한다. 저장한 절리군 수를 돌려준다(취소하면 null). */
export async function saveStationSets(stationId: string): Promise<number | null> {
  const st = await db.stations.get(stationId);
  const poles = st?.poles ?? [];
  if (!st || !poles.length) return 0;
  const k = st.poleK ?? 3;
  let labels = poles.map((_, i) => st.poleLabels?.[i] ?? -1);
  if (!labels.some((l) => l >= 0)) {
    labels = clusterPoles(poles, k).labels;
    await updateStation(stationId, { poleK: k, poleLabels: labels });
  }
  const used = recomputeSets(poles, labels, k).filter((s) => s.count > 0);
  if (!used.length) return 0;
  const existing = await db.sets.where('stationId').equals(stationId).sortBy('order');
  if (existing.length && !confirm(`이 측점의 절리군 ${existing.length}개 중 앞의 ${Math.min(existing.length, used.length)}개의 방향을 덮어씁니다. 계속할까요?`)) return null;
  for (let n = 0; n < used.length; n++) {
    const id = existing[n]?.id ?? (await createSet(stationId));
    const d = Math.round(used[n].dip);
    const dd = Math.round(used[n].dipDir) % 360;
    await updateSet(id, {
      orientation: { dip: d, dipDirection: dd, strike: (dd + 270) % 360, method: 'manual', declinationApplied: 0, measuredAt: Date.now() },
    });
  }
  return used.length;
}
