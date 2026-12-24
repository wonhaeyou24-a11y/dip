import { scrollTop } from '../lib/scroll';
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { NumberPad } from '../components/NumberPad';
import { WheelSheet } from '../components/WheelSheet';
import { SheetTile } from '../components/SheetTile';
import { useGoParent, useOverlay } from '../lib/nav';
import { compareOrientation, matchPriorRebound, matchPriorReboundSummaries, matchPriorSet, priorDiscontinuityRecords, seepageFromText } from '../lib/prior';
import { stationSteps } from '../lib/progress';
import { MeasurePanel } from '../components/MeasurePanel';
import { saveStationSets } from '../lib/stationSets';
import { SlopeStep } from '../components/SlopeStep';
import { PhotoGrid } from '../components/PhotoGrid';
import { StickyBar } from '../components/StickyBar';
import { STATION_PHOTO_CATEGORIES } from '../db/db';
import {
  db,
  setStationLocationPart,
  updateStation,
  type DiscontinuitySet,
  type Station,
} from '../db/db';
import { formatGps, getCurrentGps } from '../lib/geo';
import { useHeaderSubtitle } from '../lib/headerContext';
import { SITE_IDS, SLOPE_POSITIONS, valueStats, type SlopePosition } from '../lib/labels';
import { formatDipDipDir } from '../lib/sensors/orientation';
import { SEEPAGE_CLASSES, SEEPAGE_LABELS, type SeepageClass } from '../lib/scoring/condition';

type Tab = 'measure' | 'survey' | 'photo';
const TABS: { id: Tab; label: string }[] = [
  { id: 'measure', label: '측정' },
  { id: 'survey', label: '조사' },
  { id: 'photo', label: '사진' },
];

export function StationScreen() {
  const { fid = '', sid = '' } = useParams();
  const goParent = useGoParent(`/f/${fid}`);
  const blockSheet = useOverlay('block');
  const reboundSheet = useOverlay('rebound');

  const station = useLiveQuery(() => db.stations.get(sid), [sid]);
  const facility = useLiveQuery(() => db.facilities.get(fid), [fid]);
  useHeaderSubtitle(facility?.name);
  const sets = useLiveQuery(
    () => db.sets.where('stationId').equals(sid).sortBy('order'),
    [sid],
    [] as DiscontinuitySet[],
  );
  const photoCount = useLiveQuery(() => db.photos.where('ownerId').equals(sid).count(), [sid], 0);
  const [gpsBusy, setGpsBusy] = useState(false);
  const [gpsErr, setGpsErr] = useState<string | null>(null);
  const gpsTried = useRef(false);
  const [tab, setTab] = useState<Tab | null>(null);

  const save = (patch: Partial<Station>) => updateStation(sid, patch);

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
    if (!station || gpsTried.current) return;
    gpsTried.current = true;
    if (!station.gps) void captureGps();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [station]);

  // 처음 열 때: 마지막에 보던 탭. 조사자는 직전에 쓴 이름을 이어 쓴다.
  useEffect(() => {
    if (!station || tab !== null) return;
    const saved = sessionStorage.getItem(`dip.tab.${sid}`);
    setTab(TABS.some((t) => t.id === saved) ? (saved as Tab) : 'measure');
    if (!station.surveyor) {
      const last = localStorage.getItem('dip.surveyor');
      if (last) void updateStation(sid, { surveyor: last });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [station]);
  const go = (t: Tab) => {
    setTab(t);
    sessionStorage.setItem(`dip.tab.${sid}`, t);
    scrollTop();
  };

  if (station === undefined) return <p className="muted">불러오는 중…</p>;
  if (station === null) return <p className="muted">측점을 찾을 수 없습니다.</p>;
  const st: Station = station;
  const prRebound = matchPriorRebound(facility?.prior, st);
  const siteLetter = (st.siteId.match(/SITE[-\s]*([A-Z0-9]+)/i)?.[1] ?? '').toUpperCase();
  const prSite = priorDiscontinuityRecords(facility?.prior).find((r) => r.site.toUpperCase() === siteLetter);
  const prSeep = seepageFromText(prSite?.seepage);
  const prSums = matchPriorReboundSummaries(facility?.prior, st);
  const prLo = Math.min(...prSums.map((r) => r.min ?? Infinity));
  const prHi = Math.max(...prSums.map((r) => r.max ?? -Infinity));
  const rbOut = prLo <= prHi ? (st.reboundValues ?? []).filter((v) => Number.isFinite(v) && (v < prLo || v > prHi)).length : 0;

  const num = (v: string): number | undefined => {
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : undefined;
  };

  const steps = stationSteps(st, sets, photoCount);
  const cur = tab ?? 'measure';
  const rb = valueStats(st.reboundValues ?? []);
  const block = st.blockSize;
  const hasBlock = !!(block && (block.x || block.y || block.z));
  const saveBlock = (v: number[]) => {
    const [x, y, z] = [0, 1, 2].map((i) => (Number.isFinite(v[i]) && v[i] > 0 ? v[i] : 0));
    void save({ blockSize: x || y || z ? { x, y, z } : undefined });
  };
  const tabDone = (t: Tab) => steps.filter((x) => x.tab === t).every((x) => x.done);
  const gpsText = gpsBusy ? '위치 측정 중…' : gpsErr ? '위치 실패' : st.gps ? `위치 ±${Math.round(st.gps.accuracy)}m` : '위치 없음';

  return (
    <>
      <SheetTile flag="station-info" title="측점 정보·위치" label={`${st.siteId}${st.location ? ` · ${st.location}` : ''}`} value={<span className="tile-sub">{gpsText} ›</span>}>
      <div className="card">
        <div className="rows">
          <div className="row">
            <span className="row-label">Site ID</span>
            <select value={st.siteId} onChange={(e) => save({ siteId: e.target.value })}>
              {SITE_IDS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
              {!SITE_IDS.includes(st.siteId) && <option value={st.siteId}>{st.siteId}</option>}
            </select>
          </div>
          <div className="row">
            <span className="row-label">측점 거리</span>
            <span className="row-inline">
              <input
                className="w-sm"
                type="number"
                inputMode="decimal"
                placeholder="비우면 좌표로"
                defaultValue={st.staValue ?? ''}
                onBlur={(e) => setStationLocationPart(sid, { staValue: num(e.target.value) })}
              />
              <span className="unit">m 비탈면</span>
            </span>
          </div>
          <div className="row">
            <span className="row-label">위치</span>
            <select
              value={st.slopePosition ?? ''}
              onChange={(e) =>
                setStationLocationPart(sid, {
                  slopePosition: (e.target.value || null) as SlopePosition | null,
                })
              }
            >
              <option value="">선택</option>
              {SLOPE_POSITIONS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
          {st.location && (
            <div className="row">
              <span className="row-label">위치설명</span>
              <span className="row-value muted">{st.location}</span>
            </div>
          )}
          <div className="row">
            <span className="row-label">조사자</span>
            <input
              defaultValue={st.surveyor}
              onBlur={(e) => {
                localStorage.setItem('dip.surveyor', e.target.value);
                void save({ surveyor: e.target.value });
              }}
            />
          </div>
          <div className="row">
            <span className="row-label">조사일</span>
            <input
              type="date"
              defaultValue={toDateInput(st.surveyedAt)}
              onBlur={(e) => save({ surveyedAt: fromDateInput(e.target.value, st.surveyedAt) })}
            />
          </div>
        </div>
        <div className={`gps-box${gpsBusy ? ' busy' : gpsErr ? ' bad' : st.gps ? (st.gps.accuracy > 20 ? ' weak' : ' ok') : ''}`}>
          <strong>
            {gpsBusy
              ? '위치 측정 중…'
              : gpsErr
                ? '위치를 잡지 못했습니다'
                : st.gps
                  ? `${st.gps.accuracy > 20 ? '△ 오차가 큽니다' : '✓ 위치 잡힘'} · ±${Math.round(st.gps.accuracy)}m`
                  : '아직 위치가 없습니다'}
          </strong>
          <span className="muted">{gpsErr ?? (st.gps ? (st.gps.accuracy > 20 ? '하늘이 트인 곳에서 다시 측정하세요. ' : '') + formatGps(st.gps) : '아래 단추로 측정하세요.')}</span>
        </div>
        <button className={st.gps && !gpsErr ? 'ghost full' : 'primary'} onClick={captureGps} disabled={gpsBusy} style={{ marginTop: 8 }}>
          {st.gps ? '다시 측정' : 'GPS 측정'}
        </button>
      </div>
      </SheetTile>

      <div className="main-tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={cur === t.id} className={`main-tab${cur === t.id ? ' cur' : ''}`} onClick={() => go(t.id)}>
            {tabDone(t.id) ? '✓ ' : ''}
            {t.label}
          </button>
        ))}
      </div>

      {cur === 'measure' && (
        <>
          <MeasurePanel station={st}>
            <SlopeStep station={st} />
          </MeasurePanel>
        </>
      )}

      {cur === 'survey' && (
      <>
      <div className="card">
        <h2>절리상태 ({sets.filter((x) => x.condition.complete).length}/{sets.length} 완료)</h2>
        {sets.length === 0 && (st.poles?.length ?? 0) === 0 && <p className="muted">[측정] 탭에서 면을 재면 절리군을 만들 수 있습니다.</p>}
        {sets.length === 0 && (st.poles?.length ?? 0) > 0 && (
          <button className="primary big-action" onClick={() => void saveStationSets(sid)}>
            측정값으로 절리군 만들기
          </button>
        )}
        <div className="grid3">
        {sets.map((s) => {
          const pr = facility?.prior ? matchPriorSet(facility.prior, st.siteId, s.name) : null;
          const cmp = pr ? compareOrientation(pr, s.orientation) : null;
          return (
            <Link className="cell" key={s.id} to={`/f/${fid}/s/${sid}/set/${s.id}`}>
              <small>
                {s.name}
                {facility?.prior && (pr ? (cmp === 'changed' ? ' 변경' : '') : ' 추가')}
              </small>
              <b>{s.orientation ? formatDipDipDir(s.orientation) : '미측정'}</b>
              <em className={s.condition.complete ? 'done' : ''}>{s.condition.complete ? `완료 ${s.condition.score}점` : '입력 ›'}</em>
            </Link>
          );
        })}
        </div>
      </div>

      <div className="card">
        <h2>측점 공통</h2>
        <div className="grid3">
        <label className="cell select-tile">
          <small>누수</small>
          <b>{st.seepage ? SEEPAGE_LABELS[st.seepage] : '–'}</b>
          <em>고르기 ▾</em>
          <select aria-label="누수 상태" value={st.seepage ?? ''} onChange={(e) => void save({ seepage: (e.target.value || undefined) as SeepageClass | undefined })}>
            <option value="">선택 안 함</option>
            {SEEPAGE_CLASSES.map((c) => (
              <option key={c} value={c}>
                {SEEPAGE_LABELS[c]}
                {prSeep === c ? ' (전차)' : ''}
              </option>
            ))}
          </select>
        </label>
        <button className="cell" onClick={blockSheet.open}>
          <small>암괴크기(m)</small>
          <b className="long">{hasBlock ? `${block!.x || '-'}×${block!.y || '-'}×${block!.z || '-'}` : '–'}</b>
          <em>돌리기 ›</em>
        </button>
        <button className="cell" onClick={reboundSheet.open}>
          <small>반발경도</small>
          <b>{rb.n ? rb.mean : '–'}</b>
          <em>{rb.n ? `${rb.n}/20 ›` : '입력 ›'}</em>
        </button>
        </div>
        {prSite && (prSeep || prSite.blockSize) && (
          <p className="ori-prior">
            전차{prSeep ? ` 누수 ${SEEPAGE_LABELS[prSeep]}` : ''}
            {prSite.blockSize ? ` · 암괴크기 ${prSite.blockSize.x}×${prSite.blockSize.y}×${prSite.blockSize.z}m` : ''}
            {prSite.strength ? ` · 강도 ${prSite.strength}` : ''}
            <button
              className="ghost"
              style={{ marginLeft: 8, width: 'auto', padding: '6px 10px' }}
              onClick={() =>
                save({
                  ...(prSeep && !st.seepage ? { seepage: prSeep } : {}),
                  ...(prSite.blockSize && !hasBlock ? { blockSize: prSite.blockSize } : {}),
                })
              }
            >
              전차와 같음
            </button>
          </p>
        )}
        {rbOut > 0 && <p className="warn">반발경도: 전차 범위 밖 {rbOut}개 확인</p>}
      </div>

      {blockSheet.isOpen && (
        <WheelSheet
          title="암괴크기"
          names={['x', 'y', 'z']}
          values={[block?.x ?? 0, block?.y ?? 0, block?.z ?? 0]}
          prior={prSite?.blockSize ? [prSite.blockSize.x, prSite.blockSize.y, prSite.blockSize.z] : undefined}
          onSave={(v) => {
            saveBlock(v);
            blockSheet.close();
          }}
        />
      )}
      {reboundSheet.isOpen && (
        <NumberPad
          title="반발경도 R"
          count={20}
          integer
          values={st.reboundValues ?? []}
          priorValues={prRebound?.values}
          onChange={(v) => void save({ reboundValues: v })}
          onClose={reboundSheet.close}
          top={
            <>
              <div className="pad-opts">
                <label>
                  타격방향
                  <select value={st.reboundAngle ?? 0} onChange={(e) => save({ reboundAngle: Number(e.target.value) })}>
                    <option value={0}>수평 (0°)</option>
                    <option value={-45}>아래 45°</option>
                    <option value={-90}>아래 90°</option>
                    <option value={45}>위 45°</option>
                    <option value={90}>위 90°</option>
                  </select>
                </label>
                <label>
                  단위중량
                  <input type="number" inputMode="decimal" placeholder="25 kN/㎥" defaultValue={st.rockDensity ?? ''} onChange={(e) => save({ rockDensity: e.target.value === '' ? undefined : Number(e.target.value) })} />
                </label>
              </div>
              {prSums.map((p, i) => (
                <p className="pad-prior" key={i}>
                  전차 {p.section} {p.label} · {p.min ?? '-'}~{p.max ?? '-'} (평균 {p.avg ?? '-'}){p.cls ? ` · ${p.cls}` : ''}
                </p>
              ))}
            </>
          }
        />
      )}
      </>
      )}

      {cur === 'photo' && (
      <div className="card">
        <h2>조사 사진</h2>
        <PhotoGrid
          facilityId={fid}
          ownerType="station"
          ownerId={sid}
          categories={STATION_PHOTO_CATEGORIES}
        />
      </div>

      )}

      <StickyBar>
        <button className="primary" onClick={goParent}>
          측점 목록으로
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
