/**
 * 로컬 저장소 (IndexedDB via Dexie) — 완전 오프라인, 자료 최우선 보존.
 *
 * 계층: Facility(시설물)
 *        ├─ Station(측점) → DiscontinuitySet(절리군) → Condition(절리상태)
 *        ├─ SoilPoint(토양경도)
 *        └─ ConcretePoint(콘크리트 반발경도)
 *       Photo 는 Station · SoilPoint · ConcretePoint 에 소속 (ownerType/ownerId).
 *
 * 사진은 base64 data URL 문자열로 저장 (Blob 직렬화/URL 생명주기 이슈 회피).
 * 설계 근거: docs/절리상태_평가_설계.md §4
 */

import Dexie, { type EntityTable, type Transaction } from 'dexie';
import type { Condition } from '../lib/scoring/condition';
import type { SeepageClass, SpacingClass } from '../lib/scoring/condition';
import { emptyCondition } from '../lib/scoring/condition';
import { blobToDataURL } from '../lib/image';
import {
  composeLocation,
  composeSoilLocation,
  nextSetName,
  nextSiteId,
  nextSoilId,
  type SlopePosition,
  type SoilSlopePosition,
} from '../lib/labels';
import type { MeasurementQuality, Orientation } from '../lib/sensors/orientation';

export type DiscontinuityType = '절리' | '층리' | '단층' | '편리·엽리' | '기타';

/** 측점 조사 사진 (7종) */
export const STATION_PHOTO_CATEGORIES = [
  '조사 전경사진 ①',
  '조사 전경사진 ②',
  '절리 측정 사진',
  '거칠기 조사 사진',
  '슈미트(반발경도) 측정 사진',
  '주향/경사 측정 사진',
  '점검망치 조사 사진',
] as const;

/** 토양경도 조사 사진 (2종) */
export const SOIL_PHOTO_CATEGORIES = ['토양경도 조사 사진 ①', '토양경도 조사 사진 ②'] as const;

/** 콘크리트 반발경도 시험 사진 — 두 장 이상 찍는다(①② 필수, ③④ 여유) */
export const CONCRETE_PHOTO_CATEGORIES = ['반발경도 시험 사진 ①', '반발경도 시험 사진 ②', '반발경도 시험 사진 ③', '반발경도 시험 사진 ④'] as const;
export const CONCRETE_PHOTO_MIN = 2;
export const CONCRETE_READINGS = 20;

export type OwnerType = 'station' | 'soil' | 'set' | 'concrete';

/** 절리군(Set) 대표면 조사 사진 (2종) */
export const SET_PHOTO_CATEGORIES = ['대표면 조사 사진 ①', '대표면 조사 사진 ②'] as const;

/** 측점에서 잰 불연속면 하나 (번호는 목록 순서 #1, #2 …) */
export interface PoleRecord {
  dip: number;
  dipDir: number;
  /** 불연속면 종류 (기본 절리) */
  type?: DiscontinuityType;
  note?: string;
  /** 센서 측정 편차(°) — 클수록 신뢰도 낮음 */
  spread?: number;
}

/** 프로젝트(용역) — 시설물을 묶는 단위 */
export interface Project {
  id: string;
  name: string;
  client?: string;
  note?: string;
  createdAt: number;
  updatedAt: number;
}

/** 금회 조사 항목(이 앱이 입력받는 시험·조사) */
export type TestKind = 'discontinuity' | 'rebound' | 'soil' | 'concrete';

/** 전차(사전조사)에서 가져온 시험 표 한 개 — 원문 표를 그대로 보관한다(읽기 전용) */
export interface PriorTest {
  id: string;
  /** 전차자료정리가 분류한 시험 종류 (예: 계획선형오차, 반발경도, 토양경도, 불연속면 …) */
  category: string;
  title: string;
  section?: string;
  before?: string[];
  after?: string[];
  grid: string[][];
  /** 출처 문서·표 번호 */
  source?: string;
}

export interface PriorData {
  /** 가져온 파일 이름 */
  source: string;
  importedAt: number;
  facilityNo?: string;
  ledger?: Record<string, unknown>;
  tests: PriorTest[];
}

export interface Facility {
  id: string;
  /** 소속 프로젝트 (구버전 자료는 "기본 프로젝트"로 자동 배정) */
  projectId?: string;
  name: string;
  client?: string;
  note?: string;
  /** 전차(사전조사) 시험 자료 */
  prior?: PriorData;
  /** 금회 조사할 항목 (전차 자료를 보고 선택) */
  plan?: TestKind[];
  /** 안정해석에 쓸 값 (사면 방향·마찰각·점착력) — Set 평면파괴 가능성 참고 표시에 쓴다 */
  analysis?: { slopeDip?: number; slopeDipDir?: number; friction?: number; lateral?: number };
  createdAt: number;
  updatedAt: number;
}

export interface Gps {
  lat: number;
  lon: number;
  accuracy: number;
  timestamp: number;
}

export interface Station {
  id: string;
  facilityId: string;
  siteId: string; // "SITE-A"
  staValue?: number; // 측점 거리(m)
  slopePosition?: SlopePosition | null; // 상부/중부/하부
  location: string; // 자동 구성 "측점 58m 비탈면 하부"
  gps?: Gps;
  surveyor: string;
  surveyedAt: number;
  /** 반발경도 R 값 (최대 20개) */
  reboundValues?: number[];
  /** 반발경도 타격방향(°): 0 수평, -45·-90 아래쪽, 45·90 위쪽 (데스크 암반 강도 보정에 쓴다) */
  reboundAngle?: number;
  /** 암석의 단위중량(밀도, kN/㎥) — 비우면 데스크가 25 로 계산 */
  rockDensity?: number;
  /** 사이트에서 잰 불연속면 극점 전체 (경사/경사방향) — 평사투영에서 Set 으로 묶는다 */
  poles?: PoleRecord[];
  /** 이 측점(구간)의 사면 경사·경사방향 — 평사투영해석에 쓴다 (없으면 시설물 분석값) */
  slope?: { dip: number; dipDir: number };
  /** 극점별 소속 Set 번호(0부터, 예외는 -1) */
  poleLabels?: number[];
  /** 묶을 Set 개수 */
  poleK?: number;
  wallStrength_MPa?: number; // (현재 UI 미사용, 결과보고 빈칸)
  seepage: SeepageClass | null;
  blockSize?: { x: number; y: number; z: number };
  note?: string;
  createdAt: number;
  updatedAt: number;
}

export interface SoilPoint {
  id: string;
  facilityId: string;
  pointId: string; // "R-1"
  order: number;
  staValue?: number; // 거리(m)
  slopePosition?: SoilSlopePosition | null; // 상/중/하
  location: string; // "30m 상"
  gps?: Gps;
  surveyor: string;
  surveyedAt: number;
  /** 토양경도 값 (최대 10개) */
  hardnessValues?: number[];
  /** 지반종류 (토양경도 분류에 쓴다) */
  soilType?: string;
  /** 진행성 여부 */
  progress?: '비진행성' | '진행성';
  note?: string;
  createdAt: number;
  updatedAt: number;
}

export interface ConcretePoint {
  id: string;
  facilityId: string;
  pointId: string; // "C-1"
  order: number;
  staValue?: number; // 거리(m)
  member?: string; // 부위 (예: 전면부, L형 측구)
  location: string; // "30m 전면부"
  gps?: Gps;
  surveyor: string;
  surveyedAt: number;
  /** 반발경도 R 값 (20개) */
  reboundValues?: number[];
  /** 타격방향(°): 0 수평, -45·-90 아래쪽, 45·90 위쪽 */
  reboundAngle?: number;
  note?: string;
  createdAt: number;
  updatedAt: number;
}

export interface SetOrientation extends Orientation {
  method: 'sensor' | 'manual';
  declinationApplied: number;
  quality?: MeasurementQuality;
  measuredAt: number;
}

export interface DiscontinuitySet {
  id: string;
  stationId: string;
  facilityId: string;
  name: string;
  order: number;
  dtype: DiscontinuityType;
  orientation: SetOrientation | null;
  spacing: SpacingClass | null;
  spacing_min_m?: number;
  spacing_max_m?: number;
  spacing_mode_m?: number;
  condition: Condition;
  note?: string;
  createdAt: number;
  updatedAt: number;
}

export interface OrientationMeasurement {
  id: string;
  setId: string;
  orientation: Orientation;
  method: 'sensor' | 'manual';
  declinationApplied: number;
  quality?: MeasurementQuality;
  adoptedAsCurrent: boolean;
  measuredAt: number;
}

export interface Photo {
  id: string;
  facilityId: string;
  ownerType: OwnerType;
  ownerId: string; // stationId · soilPointId · setId · concretePointId
  category: string;
  /** base64 data URL (표시·Excel 공용) */
  dataUrl: string;
  gps?: Gps;
  takenAt: number;
  note?: string;
  // 구버전 호환 (v1)
  blob?: Blob;
  thumbnail?: Blob;
  stationId?: string;
}

class AppDB extends Dexie {
  projects!: EntityTable<Project, 'id'>;
  facilities!: EntityTable<Facility, 'id'>;
  stations!: EntityTable<Station, 'id'>;
  soils!: EntityTable<SoilPoint, 'id'>;
  concretes!: EntityTable<ConcretePoint, 'id'>;
  sets!: EntityTable<DiscontinuitySet, 'id'>;
  measurements!: EntityTable<OrientationMeasurement, 'id'>;
  photos!: EntityTable<Photo, 'id'>;

  constructor() {
    super('dip');
    this.version(1).stores({
      facilities: 'id, updatedAt',
      stations: 'id, facilityId, updatedAt',
      sets: 'id, stationId, facilityId, order',
      measurements: 'id, setId, measuredAt',
      photos: 'id, stationId, facilityId, category',
    });
    const v2v3Stores = {
      facilities: 'id, updatedAt',
      stations: 'id, facilityId, updatedAt',
      soils: 'id, facilityId, order',
      sets: 'id, stationId, facilityId, order',
      measurements: 'id, setId, measuredAt',
      photos: 'id, facilityId, ownerType, ownerId, category',
    };
    // 사진 소유자 필드 (동기 modify — 트랜잭션 유지). blob→dataUrl 변환은
    // migrateLegacyPhotos() 에서 별도 처리 (upgrade 트랜잭션 내 비-Dexie await 금지)
    const ownerMigration = (tx: Transaction) =>
      tx
        .table('photos')
        .toCollection()
        .modify((p: Record<string, unknown>) => {
          if (p.stationId && !p.ownerId) {
            p.ownerType = 'station';
            p.ownerId = p.stationId;
          }
        });
    this.version(2).stores(v2v3Stores).upgrade(ownerMigration);
    this.version(3).stores(v2v3Stores).upgrade(ownerMigration);
    // v4: 프로젝트. 이미 있는 시설물은 "기본 프로젝트"로 묶는다(자료는 그대로).
    this.version(4)
      .stores({ ...v2v3Stores, projects: 'id, updatedAt', facilities: 'id, projectId, updatedAt' })
      .upgrade(async (tx) => {
        const facs = await tx.table('facilities').toArray();
        if (!facs.length) return;
        const now = Date.now();
        const id = uid();
        await tx.table('projects').add({ id, name: '기본 프로젝트', createdAt: now, updatedAt: now });
        await tx.table('facilities').toCollection().modify((f: { projectId?: string }) => {
          if (!f.projectId) f.projectId = id;
        });
      });
    // v5: 콘크리트 반발경도 조사점 (새 표만 추가, 기존 자료는 그대로)
    this.version(5).stores({ concretes: 'id, facilityId, order' });
  }
}

export const db = new AppDB();

export const uid = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;

// ─────────────────────────────────────────────────────────────
// 영구 저장소 요청 (자료 유실 방지 — 브라우저 저장소 정리에서 제외)
// ─────────────────────────────────────────────────────────────
export interface StorageStatus {
  persisted: boolean;
  supported: boolean;
  usageMB?: number;
  quotaMB?: number;
}

/**
 * 구버전(Blob) 사진을 dataUrl 문자열로 변환 (백그라운드, 1회).
 * Dexie upgrade 트랜잭션 밖에서 실행 — FileReader await 안전.
 */
export async function migrateLegacyPhotos(): Promise<number> {
  let count = 0;
  const legacy = await db.photos
    .filter((p) => !p.dataUrl && (p.blob instanceof Blob || p.thumbnail instanceof Blob))
    .toArray();
  for (const p of legacy) {
    const src = p.thumbnail instanceof Blob ? p.thumbnail : p.blob;
    if (!(src instanceof Blob)) continue;
    try {
      const dataUrl = await blobToDataURL(src);
      await db.photos.update(p.id, {
        dataUrl,
        ownerType: p.ownerType ?? 'station',
        ownerId: p.ownerId ?? p.stationId ?? '',
      });
      count++;
    } catch {
      /* 변환 실패해도 원본 blob 은 유지 */
    }
  }
  return count;
}

export async function ensurePersistentStorage(): Promise<StorageStatus> {
  const s = navigator.storage;
  if (!s || !('persist' in s)) return { persisted: false, supported: false };
  let persisted = (await s.persisted?.()) ?? false;
  if (!persisted && s.persist) {
    try {
      persisted = await s.persist();
    } catch {
      /* ignore */
    }
  }
  let usageMB: number | undefined;
  let quotaMB: number | undefined;
  try {
    const est = await s.estimate?.();
    if (est) {
      usageMB = (est.usage ?? 0) / 1024 / 1024;
      quotaMB = (est.quota ?? 0) / 1024 / 1024;
    }
  } catch {
    /* ignore */
  }
  return { persisted, supported: true, usageMB, quotaMB };
}

// ─────────────────────────────────────────────────────────────
// 생성 헬퍼
// ─────────────────────────────────────────────────────────────

export async function createProject(name: string): Promise<string> {
  const now = Date.now();
  const id = uid();
  await db.projects.add({ id, name: name.trim() || '이름없는 프로젝트', createdAt: now, updatedAt: now });
  return id;
}

export async function updateProject(id: string, patch: Partial<Project>): Promise<void> {
  await db.projects.update(id, { ...patch, updatedAt: Date.now() });
}

/** 프로젝트 없이 만들어졌거나(백업 복원 등) 소속이 없는 시설물을 "기본 프로젝트"로 묶는다. 묶은 시설물 수를 돌려준다. */
export async function adoptOrphanFacilities(): Promise<number> {
  const orphans = await db.facilities.filter((f) => !f.projectId).toArray();
  if (!orphans.length) return 0;
  let proj = await db.projects.filter((p) => p.name === '기본 프로젝트').first();
  if (!proj) {
    const id = await createProject('기본 프로젝트');
    proj = (await db.projects.get(id))!;
  }
  for (const f of orphans) await db.facilities.update(f.id, { projectId: proj.id });
  return orphans.length;
}

export async function createFacility(name: string, projectId?: string): Promise<string> {
  const now = Date.now();
  const id = uid();
  await db.facilities.add({ id, projectId, name: name.trim() || '이름없는 시설물', createdAt: now, updatedAt: now });
  return id;
}

export async function createStation(facilityId: string): Promise<string> {
  const now = Date.now();
  const id = uid();
  const count = await db.stations.where('facilityId').equals(facilityId).count();
  await db.stations.add({
    id,
    facilityId,
    siteId: nextSiteId(count),
    location: '',
    surveyor: '',
    surveyedAt: now,
    seepage: null,
    createdAt: now,
    updatedAt: now,
  });
  return id;
}

export async function createSoilPoint(facilityId: string): Promise<string> {
  const now = Date.now();
  const id = uid();
  const count = await db.soils.where('facilityId').equals(facilityId).count();
  await db.soils.add({
    id,
    facilityId,
    pointId: nextSoilId(count),
    order: count,
    location: '',
    surveyor: '',
    surveyedAt: now,
    createdAt: now,
    updatedAt: now,
  });
  return id;
}

export async function createConcretePoint(facilityId: string): Promise<string> {
  const now = Date.now();
  const id = uid();
  const rows = await db.concretes.where('facilityId').equals(facilityId).toArray();
  const order = rows.reduce((m, c) => Math.max(m, c.order + 1), 0);
  await db.concretes.add({
    id,
    facilityId,
    pointId: `C-${order + 1}`,
    order,
    location: '',
    surveyor: '',
    surveyedAt: now,
    createdAt: now,
    updatedAt: now,
  });
  return id;
}

export async function createSet(stationId: string): Promise<string> {
  const station = await db.stations.get(stationId);
  if (!station) throw new Error('station not found');
  const now = Date.now();
  const id = uid();
  const count = await db.sets.where('stationId').equals(stationId).count();
  await db.sets.add({
    id,
    stationId,
    facilityId: station.facilityId,
    name: nextSetName(count),
    order: count,
    dtype: '절리',
    orientation: null,
    spacing: null,
    condition: emptyCondition(),
    createdAt: now,
    updatedAt: now,
  });
  return id;
}

// ─────────────────────────────────────────────────────────────
// 갱신 헬퍼
// ─────────────────────────────────────────────────────────────

export async function updateFacility(id: string, patch: Partial<Facility>): Promise<void> {
  await db.facilities.update(id, { ...patch, updatedAt: Date.now() });
}
export async function updateStation(id: string, patch: Partial<Station>): Promise<void> {
  await db.stations.update(id, { ...patch, updatedAt: Date.now() });
}
export async function updateSoilPoint(id: string, patch: Partial<SoilPoint>): Promise<void> {
  await db.soils.update(id, { ...patch, updatedAt: Date.now() });
}
export async function updateConcretePoint(id: string, patch: Partial<ConcretePoint>): Promise<void> {
  await db.concretes.update(id, { ...patch, updatedAt: Date.now() });
}
export async function updateSet(id: string, patch: Partial<DiscontinuitySet>): Promise<void> {
  await db.sets.update(id, { ...patch, updatedAt: Date.now() });
}

/** 측점거리·위치 중 하나를 바꾸고, 두 값으로 location 재구성 (현재 저장값 기준). */
export async function setStationLocationPart(
  id: string,
  part: { staValue?: number; slopePosition?: SlopePosition | null },
): Promise<void> {
  await db.transaction('rw', db.stations, async () => {
    const row = await db.stations.get(id);
    if (!row) return;
    const staValue = 'staValue' in part ? part.staValue : row.staValue;
    const slopePosition = 'slopePosition' in part ? (part.slopePosition ?? null) : row.slopePosition;
    await db.stations.update(id, {
      staValue,
      slopePosition,
      location: composeLocation(staValue, slopePosition),
      updatedAt: Date.now(),
    });
  });
}

export async function setSoilLocationPart(
  id: string,
  part: { staValue?: number; slopePosition?: SoilSlopePosition | null },
): Promise<void> {
  await db.transaction('rw', db.soils, async () => {
    const row = await db.soils.get(id);
    if (!row) return;
    const staValue = 'staValue' in part ? part.staValue : row.staValue;
    const slopePosition = 'slopePosition' in part ? (part.slopePosition ?? null) : row.slopePosition;
    await db.soils.update(id, {
      staValue,
      slopePosition,
      location: composeSoilLocation(staValue, slopePosition),
      updatedAt: Date.now(),
    });
  });
}

/** 거리·부위 중 하나를 바꾸고, 두 값으로 location 재구성. */
export async function setConcreteLocationPart(id: string, part: { staValue?: number; member?: string }): Promise<void> {
  await db.transaction('rw', db.concretes, async () => {
    const row = await db.concretes.get(id);
    if (!row) return;
    const staValue = 'staValue' in part ? part.staValue : row.staValue;
    const member = 'member' in part ? part.member : row.member;
    const location = [staValue != null ? `${staValue}m` : '', member ?? ''].filter(Boolean).join(' ');
    await db.concretes.update(id, { staValue, member, location, updatedAt: Date.now() });
  });
}

/** 같은 측점의 직전 절리군에서 종류·간격·절리상태 복사 (방향성 제외). */
export async function copyPreviousSet(setId: string): Promise<boolean> {
  const cur = await db.sets.get(setId);
  if (!cur) return false;
  const siblings = await db.sets.where('stationId').equals(cur.stationId).sortBy('order');
  const idx = siblings.findIndex((s) => s.id === setId);
  const prev = idx > 0 ? siblings[idx - 1] : undefined;
  if (!prev) return false;
  await updateSet(setId, {
    dtype: prev.dtype,
    spacing: prev.spacing,
    spacing_min_m: prev.spacing_min_m,
    spacing_max_m: prev.spacing_max_m,
    spacing_mode_m: prev.spacing_mode_m,
    condition: { ...prev.condition },
    note: prev.note,
  });
  return true;
}

// ─────────────────────────────────────────────────────────────
// 삭제 (cascade)
// ─────────────────────────────────────────────────────────────

export async function deleteFacilityCascade(facilityId: string): Promise<void> {
  await db.transaction(
    'rw',
    [db.facilities, db.stations, db.soils, db.concretes, db.sets, db.measurements, db.photos],
    async () => {
      const setIds = await db.sets.where('facilityId').equals(facilityId).primaryKeys();
      await db.measurements.where('setId').anyOf(setIds).delete();
      await db.sets.where('facilityId').equals(facilityId).delete();
      await db.photos.where('facilityId').equals(facilityId).delete();
      await db.stations.where('facilityId').equals(facilityId).delete();
      await db.soils.where('facilityId').equals(facilityId).delete();
      await db.concretes.where('facilityId').equals(facilityId).delete();
      await db.facilities.delete(facilityId);
    },
  );
}

export async function deleteProjectCascade(projectId: string): Promise<void> {
  const facs = await db.facilities.where('projectId').equals(projectId).primaryKeys();
  for (const fid of facs) await deleteFacilityCascade(fid);
  await db.projects.delete(projectId);
}

export async function deleteStationCascade(stationId: string): Promise<void> {
  await db.transaction('rw', [db.stations, db.sets, db.measurements, db.photos], async () => {
    const setIds = await db.sets.where('stationId').equals(stationId).primaryKeys();
    await db.measurements.where('setId').anyOf(setIds).delete();
    await db.sets.where('stationId').equals(stationId).delete();
    await db.photos.where('ownerId').equals(stationId).delete();
    await db.stations.delete(stationId);
  });
}

export async function deleteSoilCascade(soilId: string): Promise<void> {
  await db.transaction('rw', [db.soils, db.photos], async () => {
    await db.photos.where('ownerId').equals(soilId).delete();
    await db.soils.delete(soilId);
  });
}

export async function deleteConcreteCascade(concreteId: string): Promise<void> {
  await db.transaction('rw', [db.concretes, db.photos], async () => {
    await db.photos.where('ownerId').equals(concreteId).delete();
    await db.concretes.delete(concreteId);
  });
}

export async function deleteSetCascade(setId: string): Promise<void> {
  await db.transaction('rw', [db.sets, db.measurements, db.photos], async () => {
    await db.measurements.where('setId').equals(setId).delete();
    await db.photos.where('ownerId').equals(setId).delete();
    await db.sets.delete(setId);
  });
}
