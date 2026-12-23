import { useLiveQuery } from 'dexie-react-hooks';
import { useParams } from 'react-router-dom';
import { PoleCluster } from '../components/PoleCluster';
import { StickyBar } from '../components/StickyBar';
import { db } from '../db/db';
import { useHeaderSubtitle } from '../lib/headerContext';
import { useGoParent } from '../lib/nav';

/** 측점 하나의 분석·해석 (사무실·휴식 시간용) */
export function AnalysisScreen() {
  const { fid = '', sid = '' } = useParams();
  const goParent = useGoParent(`/f/${fid}`);
  const station = useLiveQuery(() => db.stations.get(sid), [sid]);
  const facility = useLiveQuery(() => db.facilities.get(fid), [fid]);
  useHeaderSubtitle(facility?.name);

  if (station === undefined) return <p className="muted">불러오는 중…</p>;
  if (station === null) return <p className="muted">측점을 찾을 수 없습니다.</p>;
  return (
    <>
      <p className="crumb">
        {station.siteId}
        {station.location ? ` · ${station.location}` : ''}
      </p>
      <PoleCluster station={station} facility={facility} />
      <StickyBar>
        <button className="primary" onClick={goParent}>
          분석 목록으로
        </button>
      </StickyBar>
    </>
  );
}
