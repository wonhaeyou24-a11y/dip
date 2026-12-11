import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { MultiValueInput } from '../components/MultiValueInput';
import { compareOrientation, matchPriorRebound, matchPriorReboundSummary, matchPriorSet, priorDiscontinuityRecords, priorSetText, seepageFromText } from '../lib/prior';
import { useGoParent } from '../lib/nav';
import { stationSteps } from '../lib/progress';
import { PoleCluster } from '../components/PoleCluster';
import { SlopeStep } from '../components/SlopeStep';
import { PhotoGrid } from '../components/PhotoGrid';
import { StickyBar } from '../components/StickyBar';
import { STATION_PHOTO_CATEGORIES } from '../db/db';
import {
  createSet,
  db,
  deleteSetCascade,
  setStationLocationPart,
  updateStation,
  type DiscontinuitySet,
  type Station,
} from '../db/db';
import { formatGps, getCurrentGps } from '../lib/geo';
import { useHeaderSubtitle } from '../lib/headerContext';
import { SITE_IDS, SLOPE_POSITIONS, type SlopePosition } from '../lib/labels';
import { formatDipDipDir } from '../lib/sensors/orientation';
import { SEEPAGE_CLASSES, SEEPAGE_LABELS, type SeepageClass } from '../lib/scoring/condition';

export function StationScreen() {
  const { fid = '', sid = '' } = useParams();
  const navigate = useNavigate();
  const goParent = useGoParent(`/f/${fid}`);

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
  const [step, setStep] = useState<number | null>(null);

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

  // 처음 열 때: 마지막에 보던 단계, 없으면 첫 미완료 단계. 조사자는 직전에 쓴 이름을 이어 쓴다.
  useEffect(() => {
    if (!station || step !== null) return;
    const saved = Number(sessionStorage.getItem(`dip.step.${sid}`));
    setStep(saved >= 1 && saved <= 6 ? saved : (stationSteps(station, sets, photoCount).find((x) => !x.done)?.n ?? 1));
    if (!station.surveyor) {
      const last = localStorage.getItem('dip.surveyor');
      if (last) void updateStation(sid, { surveyor: last });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [station]);
  const go = (n: number) => {
    setStep(n);
    sessionStorage.setItem(`dip.step.${sid}`, String(n));
    window.scrollTo({ top: 0 });
  };

  if (station === undefined) return <p className="muted">불러오는 중…</p>;
  if (station === null) return <p className="muted">측점을 찾을 수 없습니다.</p>;
  const st: Station = station;
  const prRebound = matchPriorRebound(facility?.prior, st);
  const siteLetter = (st.siteId.match(/SITE[-\s]*([A-Z0-9]+)/i)?.[1] ?? '').toUpperCase();
  const prSite = priorDiscontinuityRecords(facility?.prior).find((r) => r.site.toUpperCase() === siteLetter);
  const prSeep = seepageFromText(prSite?.seepage);
  const prSum = matchPriorReboundSummary(facility?.prior, st);
  const rbOut = prSum && prSum.min !== undefined && prSum.max !== undefined ? (st.reboundValues ?? []).filter((v) => Number.isFinite(v) && (v < prSum.min! || v > prSum.max!)).length : 0;

  const num = (v: string): number | undefined => {
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : undefined;
  };

  // ── 진행 상황: 현장에서 하는 순서대로 6단계, 첫 미완료 단계가 "다음에 할 일" ──
  const steps = stationSteps(st, sets, photoCount);
  const cur = step ?? 1;

  return (
    <>
      <p className="crumb">{st.siteId}</p>

      <div className="step-tabs" role="tablist">
        {steps.map((x) => (
          <button key={x.n} role="tab" aria-selected={cur === x.n} className={`step-tab${cur === x.n ? ' cur' : ''}${x.done ? ' done' : ''}`} onClick={() => go(x.n)}>
            <span className="step-no">{x.done ? '✓' : x.n}</span>
            <span className="step-lab">{x.label}</span>
          </button>
        ))}
      </div>
      <p className="step-hint">
        {steps[cur - 1].done ? '✓ ' : ''}
        {steps[cur - 1].hint}
      </p>

      {cur === 1 && (
      <div className="card" id="step-1">
        <h2>측점 정보·위치</h2>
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
                placeholder="58"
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

      )}

      {cur === 2 && <SlopeStep station={st} />}

      {cur === 3 && <PoleCluster station={st} facility={facility} />}

      {cur === 4 && (
      <div className="card" id="step-4">
        <h2>절리군별 절리상태 ({sets.length})</h2>
        {sets.length === 0 && <p className="muted">3단계에서 [절리군으로 저장]을 누르면 생깁니다.</p>}
        <div className="list">
          {sets.map((s) => (
            <div className="list-item" key={s.id}>
              <Link to={`/f/${fid}/s/${sid}/set/${s.id}`} className="list-main">
                <strong>
                  {s.name} · {s.dtype}
                </strong>
                <span className="muted">
                  {s.orientation ? formatDipDipDir(s.orientation) : '방향성 미측정'} ·{' '}
                  {s.condition.complete ? `절리상태 ${s.condition.score}` : '절리상태 미완'}
                  {facility?.prior && (() => {
                    const pr = matchPriorSet(facility.prior, st.siteId, s.name);
                    if (!pr) return <span className="tag-prior added">추가 조사</span>;
                    const c = compareOrientation(pr, s.orientation);
                    return (
                      <span className={`tag-prior ${c === 'changed' ? 'changed' : c === 'same' ? 'same' : ''}`}>
                        전차 {priorSetText(pr)}
                        {c === 'same' ? ' · 같음' : c === 'changed' ? ' · 변경' : ''}
                      </span>
                    );
                  })()}
                </span>
              </Link>
              <button
                className="link-danger"
                onClick={() => {
                  if (confirm(`절리군 "${s.name}"을(를) 삭제합니다.\n입력한 절리상태와 사진도 함께 지워지며 되돌릴 수 없습니다.`)) void deleteSetCascade(s.id);
                }}
              >
                삭제
              </button>
            </div>
          ))}
        </div>
        <details style={{ marginTop: 8 }}>
          <summary className="muted">고급: 절리군 직접 추가</summary>
          <button
            className="ghost full"
            style={{ marginTop: 6 }}
            onClick={async () => {
              const id = await createSet(sid);
              navigate(`/f/${fid}/s/${sid}/set/${id}`);
            }}
          >
            ＋ 절리군(Set) 직접 추가
          </button>
        </details>
      </div>

      )}

      {cur === 5 && (
      <div className="card" id="step-5">
        <h2>누수 · 암괴 · 반발경도</h2>
        <div className="rows">
          <div className="row">
            <span className="row-label">누수 상태</span>
            <select
              value={st.seepage ?? ''}
              onChange={(e) => save({ seepage: (e.target.value || null) as SeepageClass | null })}
            >
              <option value="">{prSeep ? `선택 (전차 ${SEEPAGE_LABELS[prSeep]})` : '선택'}</option>
              {SEEPAGE_CLASSES.map((c) => (
                <option key={c} value={c}>
                  {SEEPAGE_LABELS[c]}
                </option>
              ))}
            </select>
          </div>
          <div className="row">
            <span className="row-label">암괴크기 (m)</span>
            <span className="row-inline">
              {(['x', 'y', 'z'] as const).map((k) => (
                <input
                  key={`${k}-${st.blockSize?.[k] || ''}`}
                  className="w-xs"
                  type="number"
                  inputMode="decimal"
                  placeholder={prSite?.blockSize ? String(prSite.blockSize[k]) : k}
                  defaultValue={st.blockSize?.[k] || ''}
                  onBlur={(e) => {
                    // 입력한 칸만 바꾼다 — 안 쓴 칸은 0 이 아니라 빈칸으로 남는다 (빈칸=미입력, 0 은 저장하지 않음)
                    const cur = st.blockSize ?? { x: 0, y: 0, z: 0 };
                    const v = num(e.target.value);
                    const next = { ...cur, [k]: v && v > 0 ? v : 0 };
                    save({ blockSize: next.x || next.y || next.z ? next : undefined });
                  }}
                />
              ))}
            </span>
          </div>
        </div>

        {prSite && (prSeep || prSite.blockSize) && (
          <p className="ori-prior">
            전차{prSeep ? ` 누수 ${SEEPAGE_LABELS[prSeep]}` : ''}
            {prSite.blockSize ? ` · 암괴크기 ${prSite.blockSize.x}×${prSite.blockSize.y}×${prSite.blockSize.z}m` : ''}
            <button
              className="ghost"
              style={{ marginLeft: 8, width: 'auto', padding: '6px 10px' }}
              onClick={() =>
                save({
                  ...(prSeep && !st.seepage ? { seepage: prSeep } : {}),
                  ...(prSite.blockSize && !(st.blockSize && (st.blockSize.x || st.blockSize.y || st.blockSize.z)) ? { blockSize: prSite.blockSize } : {}),
                })
              }
            >
              전차와 같음
            </button>
          </p>
        )}
        {prSite?.strength && <p className="ori-prior">전차 강도 {prSite.strength}</p>}
        <h3 className="subhead">반발경도 R (20개)</h3>
        {prSum && (
          <p className="muted" style={{ marginBottom: 6 }}>
            전차 {prSum.section} {prSum.label} · 반발경도 {prSum.min ?? '-'}~{prSum.max ?? '-'} (평균 {prSum.avg ?? '-'}){prSum.strength ? ` · 추정강도 ${prSum.strength}MPa` : ''}{prSum.cls ? ` · ${prSum.cls}` : ''}
            {rbOut ? ` — 전차 범위 밖 ${rbOut}개 확인` : ''}
          </p>
        )}
        {prRebound && (
          <p className="muted" style={{ marginBottom: 6 }}>
            전차 {prRebound.label} 반발경도 {prRebound.values.length}개 — 같은 값이면 그대로 두고, 달라진 칸만 고쳐 쓰세요.
          </p>
        )}
        <div className="rows" style={{ marginBottom: 8 }}>
          <div className="row">
            <span className="row-label">타격방향</span>
            <select
              value={st.reboundAngle ?? 0}
              onChange={(e) => save({ reboundAngle: Number(e.target.value) })}
            >
              <option value={0}>수평 (0°)</option>
              <option value={-45}>아래쪽 45° (-45°)</option>
              <option value={-90}>아래쪽 수직 (-90°)</option>
              <option value={45}>위쪽 45° (+45°)</option>
              <option value={90}>위쪽 수직 (+90°)</option>
            </select>
          </div>
          <div className="row">
            <span className="row-label">암석 단위중량</span>
            <input
              type="number"
              inputMode="decimal"
              placeholder="25 (kN/㎥)"
              value={st.rockDensity ?? ''}
              onChange={(e) => save({ rockDensity: e.target.value === '' ? undefined : Number(e.target.value) })}
            />
          </div>
        </div>
        <MultiValueInput
          priorValues={prRebound?.values}
          count={20}
          values={st.reboundValues ?? []}
          onChange={(v) => save({ reboundValues: v })}
        />
        <p className="hint">강도(MPa)는 결과보고에 빈칸으로 출력됩니다 (사무실 기입).</p>
      </div>

      )}

      {cur === 6 && (
      <div className="card" id="step-6">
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
        <div className="btn-row">
          {cur > 1 && <button onClick={() => go(cur - 1)}>‹ 이전</button>}
          {cur < 6 ? (
            <button className="primary" onClick={() => go(cur + 1)}>
              다음 ›
            </button>
          ) : (
            <button className="primary" onClick={goParent}>
              측점 목록으로
            </button>
          )}
        </div>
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
