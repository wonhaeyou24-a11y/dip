import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { MultiValueInput } from '../components/MultiValueInput';
import { PhotoGrid } from '../components/PhotoGrid';
import { SheetTile } from '../components/SheetTile';
import { StickyBar } from '../components/StickyBar';
import {
  CONCRETE_PHOTO_CATEGORIES,
  CONCRETE_PHOTO_MIN,
  CONCRETE_READINGS,
  db,
  setConcreteLocationPart,
  updateConcretePoint,
  type ConcretePoint,
} from '../db/db';
import { formatGps, getCurrentGps } from '../lib/geo';
import { useHeaderSubtitle } from '../lib/headerContext';
import { useGoParent } from '../lib/nav';

export function ConcreteScreen() {
  const { fid = '', cid = '' } = useParams();
  const goParent = useGoParent(`/f/${fid}`);

  const point = useLiveQuery(() => db.concretes.get(cid), [cid]);
  const facility = useLiveQuery(() => db.facilities.get(fid), [fid]);
  const photoCount = useLiveQuery(() => db.photos.where('ownerId').equals(cid).count(), [cid], 0);
  useHeaderSubtitle(facility?.name);
  const [gpsBusy, setGpsBusy] = useState(false);
  const [gpsErr, setGpsErr] = useState<string | null>(null);
  const gpsTried = useRef(false);

  const save = (patch: Partial<ConcretePoint>) => updateConcretePoint(cid, patch);

  const captureGps = async () => {
    setGpsBusy(true);
    setGpsErr(null);
    try {
      await save({ gps: await getCurrentGps() });
    } catch (e) {
      setGpsErr(e instanceof Error ? e.message : '위치 실패');
    } finally {
      setGpsBusy(false);
    }
  };

  useEffect(() => {
    if (!point || gpsTried.current) return;
    gpsTried.current = true;
    if (!point.gps) void captureGps();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [point]);

  if (point === undefined) return <p className="muted">불러오는 중…</p>;
  if (point === null) return <p className="muted">콘크리트 반발경도 조사점을 찾을 수 없습니다.</p>;
  const cp: ConcretePoint = point;

  return (
    <>
      <div className="card">
        <h2>반발경도 R ({CONCRETE_READINGS}개)</h2>
        <MultiValueInput
          title="반발경도 R"
          count={CONCRETE_READINGS}
          values={cp.reboundValues ?? []}
          onChange={(v) => save({ reboundValues: v })}
          top={
            <div className="pad-opts">
              <label>
                타격방향
                <select value={cp.reboundAngle ?? 0} onChange={(e) => save({ reboundAngle: Number(e.target.value) })}>
                  <option value={0}>수평 (0°)</option>
                  <option value={-45}>아래 45°</option>
                  <option value={-90}>아래 90°</option>
                  <option value={45}>위 45°</option>
                  <option value={90}>위 90°</option>
                </select>
              </label>
            </div>
          }
        />
        <p className="hint">추정강도는 사무실(데스크)에서 재령·설계강도를 넣어 계산합니다.</p>
      </div>

      <div className="card">
        <h2>시험 사진 ({photoCount}장)</h2>
        {photoCount < CONCRETE_PHOTO_MIN && <p className="warn">사진을 {CONCRETE_PHOTO_MIN}장 이상 찍어야 완료됩니다.</p>}
        <PhotoGrid facilityId={fid} ownerType="concrete" ownerId={cid} categories={CONCRETE_PHOTO_CATEGORIES} />
      </div>

      <SheetTile flag="point-info" title="위치·조사자" label={`${cp.pointId}${cp.location ? ` · ${cp.location}` : ''}`} value={<span className="tile-sub">위치·조사자 ›</span>}>
      <div className="card">
        <h2>조사 위치</h2>
        <div className="rows">
          <div className="row">
            <span className="row-label">거리</span>
            <span className="row-inline">
              <input
                className="w-sm"
                type="number"
                inputMode="decimal"
                placeholder="30"
                defaultValue={cp.staValue ?? ''}
                onBlur={(e) => {
                  const n = parseFloat(e.target.value);
                  void setConcreteLocationPart(cid, { staValue: Number.isFinite(n) ? n : undefined });
                }}
              />
              <span className="unit">m</span>
            </span>
          </div>
          <div className="row">
            <span className="row-label">부위</span>
            <input
              placeholder="예: 옹벽 전면부"
              defaultValue={cp.member ?? ''}
              onBlur={(e) => void setConcreteLocationPart(cid, { member: e.target.value.trim() })}
            />
          </div>
          <div className="row">
            <span className="row-label">조사자</span>
            <input defaultValue={cp.surveyor} onBlur={(e) => save({ surveyor: e.target.value })} />
          </div>
          <div className="row">
            <span className="row-label">조사일</span>
            <input
              type="date"
              defaultValue={toDateInput(cp.surveyedAt)}
              onBlur={(e) => {
                const t = Date.parse(e.target.value);
                if (Number.isFinite(t)) void save({ surveyedAt: t });
              }}
            />
          </div>
        </div>
      </div>
      <div className="card">
        <h2>위치 (GPS)</h2>
        <p className="muted">{gpsBusy ? '측정 중…' : formatGps(cp.gps)}</p>
        {gpsErr && <div className="warn">{gpsErr}</div>}
        <button className="ghost full" onClick={captureGps} disabled={gpsBusy} style={{ marginTop: 8 }}>
          {cp.gps ? 'GPS 다시 측정' : 'GPS 측정'}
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
