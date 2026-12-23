import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { MultiValueInput } from '../components/MultiValueInput';
import { PhotoGrid } from '../components/PhotoGrid';
import { SheetTile } from '../components/SheetTile';
import { StickyBar } from '../components/StickyBar';
import { useGoParent } from '../lib/nav';
import {
  SOIL_PHOTO_CATEGORIES,
  db,
  setSoilLocationPart,
  updateSoilPoint,
  type SoilPoint,
} from '../db/db';
import { formatGps, getCurrentGps } from '../lib/geo';
import { useHeaderSubtitle } from '../lib/headerContext';
import { compareWithPrior, matchPriorSoil, matchPriorSoilGroup } from '../lib/prior';
import { SOIL_IDS, SOIL_SLOPE_POSITIONS, type SoilSlopePosition } from '../lib/labels';

export function SoilScreen() {
  const { fid = '', soilId = '' } = useParams();
  const goParent = useGoParent(`/f/${fid}`);

  const soil = useLiveQuery(() => db.soils.get(soilId), [soilId]);
  const facility = useLiveQuery(() => db.facilities.get(fid), [fid]);
  useHeaderSubtitle(facility?.name);
  const [gpsBusy, setGpsBusy] = useState(false);
  const [gpsErr, setGpsErr] = useState<string | null>(null);
  const gpsTried = useRef(false);

  const save = (patch: Partial<SoilPoint>) => updateSoilPoint(soilId, patch);

  const captureGps = async () => {
    setGpsBusy(true);
    setGpsErr(null);
    try {
      const gps = await getCurrentGps();
      await save({ gps });
    } catch (e) {
      setGpsErr(e instanceof Error ? e.message : '위치 실패');
    } finally {
      setGpsBusy(false);
    }
  };

  useEffect(() => {
    if (!soil || gpsTried.current) return;
    gpsTried.current = true;
    if (!soil.gps) void captureGps();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [soil]);

  if (soil === undefined) return <p className="muted">불러오는 중…</p>;
  if (soil === null) return <p className="muted">토양경도 조사점을 찾을 수 없습니다.</p>;
  const sp: SoilPoint = soil;
  const pr = matchPriorSoil(facility?.prior, sp);
  const cmp = pr ? compareWithPrior(pr.values, sp.hardnessValues) : null;
  const grp = !pr ? matchPriorSoilGroup(facility?.prior, sp) : undefined;
  const outOfRange = grp && grp.min !== undefined && grp.max !== undefined ? (sp.hardnessValues ?? []).filter((v) => Number.isFinite(v) && (v < grp.min! || v > grp.max!)).length : 0;

  const num = (v: string): number | undefined => {
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : undefined;
  };

  return (
    <>
      <div className="card">
        <h2>토양경도 (10개)</h2>
        {facility?.prior && (
          <p className="muted" style={{ marginBottom: 6 }}>
            {grp
              ? `전차 ${grp.section}${grp.from !== undefined ? ` ${grp.from}~${grp.to}m` : ''} ${grp.count}개소 · 최소 ${grp.min ?? '-'} 최대 ${grp.max ?? '-'} 평균 ${grp.avg ?? '-'}mm${grp.soil ? ` · ${grp.soil}` : ''}${grp.cls ? ` · ${grp.cls}` : ''}${outOfRange ? ` — 전차 범위 밖 ${outOfRange}개 확인` : ''}`
              : pr
              ? `전차 ${pr.id} · ${pr.pos}m${pr.soil ? ` · ${pr.soil}` : ''}${pr.avg ? ` · 평균 ${pr.avg}mm` : ''}${pr.cls ? ` · ${pr.cls}` : ''}`
              : '전차에 없는 위치입니다 (추가 조사)'}
            {cmp && cmp.state === 'same' && ' — 전차와 같음'}
            {cmp && cmp.state === 'changed' && ` — 전차와 다른 값 ${cmp.changed}개 (노란 칸)`}
          </p>
        )}
        <div className="rows" style={{ marginBottom: 8 }}>
          <div className="row">
            <span className="row-label">지반종류</span>
            <select value={sp.soilType ?? '실트질모래'} onChange={(e) => save({ soilType: e.target.value })}>
              {['실트질모래', '모래질실트', '모래', '기타(실트·점토 등)'].map((t) => (<option key={t} value={t}>{t}</option>))}
            </select>
          </div>
          <div className="row">
            <span className="row-label">진행성</span>
            <select value={sp.progress ?? '비진행성'} onChange={(e) => save({ progress: e.target.value as '비진행성' | '진행성' })}>
              <option value="비진행성">비진행성</option>
              <option value="진행성">진행성</option>
            </select>
          </div>
        </div>
        <MultiValueInput
          title="토양경도"
          priorValues={pr?.values}
          count={10}
          values={sp.hardnessValues ?? []}
          onChange={(v) => save({ hardnessValues: v })}
        />
      </div>

      <div className="card">
        <h2>조사 사진</h2>
        <PhotoGrid
          facilityId={fid}
          ownerType="soil"
          ownerId={soilId}
          categories={SOIL_PHOTO_CATEGORIES}
        />
      </div>

      <SheetTile flag="point-info" title="위치·조사자" label={`${sp.pointId}${sp.location ? ` · ${sp.location}` : ''}`} value={<span className="tile-sub">위치·조사자 ›</span>}>
      <div className="card">
        <h2>토양경도 정보</h2>
        <div className="rows">
          <div className="row">
            <span className="row-label">ID</span>
            <select value={sp.pointId} onChange={(e) => save({ pointId: e.target.value })}>
              {SOIL_IDS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
              {!SOIL_IDS.includes(sp.pointId) && <option value={sp.pointId}>{sp.pointId}</option>}
            </select>
          </div>
          <div className="row">
            <span className="row-label">거리</span>
            <span className="row-inline">
              <input
                className="w-sm"
                type="number"
                inputMode="decimal"
                placeholder="30"
                defaultValue={sp.staValue ?? ''}
                onBlur={(e) => setSoilLocationPart(soilId, { staValue: num(e.target.value) })}
              />
              <span className="unit">m</span>
            </span>
          </div>
          <div className="row">
            <span className="row-label">위치</span>
            <select
              value={sp.slopePosition ?? ''}
              onChange={(e) =>
                setSoilLocationPart(soilId, {
                  slopePosition: (e.target.value || null) as SoilSlopePosition | null,
                })
              }
            >
              <option value="">선택</option>
              {SOIL_SLOPE_POSITIONS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
          {sp.location && (
            <div className="row">
              <span className="row-label">위치설명</span>
              <span className="row-value muted">{sp.location}</span>
            </div>
          )}
          <div className="row">
            <span className="row-label">조사자</span>
            <input defaultValue={sp.surveyor} onBlur={(e) => save({ surveyor: e.target.value })} />
          </div>
          <div className="row">
            <span className="row-label">조사일</span>
            <input
              type="date"
              defaultValue={toDateInput(sp.surveyedAt)}
              onBlur={(e) => save({ surveyedAt: fromDateInput(e.target.value, sp.surveyedAt) })}
            />
          </div>
        </div>
      </div>
      <div className="card">
        <h2>위치 (GPS)</h2>
        <p className="muted">{gpsBusy ? '측정 중…' : formatGps(sp.gps)}</p>
        {gpsErr && <div className="warn">{gpsErr}</div>}
        <button className="ghost full" onClick={captureGps} disabled={gpsBusy} style={{ marginTop: 8 }}>
          {sp.gps ? 'GPS 다시 측정' : 'GPS 측정'}
        </button>
      </div>
      </SheetTile>

      <StickyBar>
        <button className="primary" onClick={goParent}>
          시설물로 돌아가기
        </button>
      </StickyBar>
    </>
  );
}

function toDateInput(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function fromDateInput(v: string, fallback: number): number {
  const t = Date.parse(v);
  return Number.isFinite(t) ? t : fallback;
}
