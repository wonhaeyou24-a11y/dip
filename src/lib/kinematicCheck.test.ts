/** 판정을 다른 방법(벡터)으로 다시 계산해 대조한다: 아래로 향하는 선 v 가 사면 밖으로 빠져나오려면 사면 바깥 법선 n 에 대해 v·n > 0 */
import { describe, expect, it } from 'vitest';
import { kinematic } from './kinematic';

const RAD = Math.PI / 180;
const out = (dip: number, dir: number) => [Math.sin(dip * RAD) * Math.sin(dir * RAD), Math.sin(dip * RAD) * Math.cos(dir * RAD), Math.cos(dip * RAD)];
const line = (plunge: number, trend: number) => [Math.cos(plunge * RAD) * Math.sin(trend * RAD), Math.cos(plunge * RAD) * Math.cos(trend * RAD), -Math.sin(plunge * RAD)];
const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

let s = 7;
const rand = () => (s = (s * 48271) % 2147483647) / 2147483647;

describe('운동학 판정 — 벡터 계산과 대조', () => {
  it('쐐기: 노출 + 마찰각 초과가 무작위 20000건에서 일치', () => {
    let diff = 0;
    for (let i = 0; i < 20000; i++) {
      const slope = { dip: 30 + rand() * 55, dipDir: rand() * 360, friction: 20 + rand() * 20 };
      const r = kinematic([{ dip: 5 + rand() * 84, dipDir: rand() * 360 }, { dip: 5 + rand() * 84, dipDir: rand() * 360 }], slope);
      for (const w of r.wedge) {
        const want = dot(line(w.plunge, w.trend), out(slope.dip, slope.dipDir)) > 0 && w.plunge > slope.friction;
        if (want !== w.ok) diff++;
      }
    }
    expect(diff).toBe(0);
  });
  it('평면: 측방한계 안 + 노출 + 마찰각 초과가 일치', () => {
    let diff = 0;
    for (let i = 0; i < 20000; i++) {
      const slope = { dip: 30 + rand() * 55, dipDir: rand() * 360, friction: 20 + rand() * 20, lateral: 10 + rand() * 60 };
      const p = { dip: 5 + rand() * 84, dipDir: rand() * 360 };
      const d = Math.abs(((p.dipDir - slope.dipDir + 540) % 360) - 180);
      const want = d <= slope.lateral && dot(line(p.dip, p.dipDir), out(slope.dip, slope.dipDir)) > 0 && p.dip > slope.friction;
      if (want !== kinematic([p], slope).planar[0].ok) diff++;
    }
    expect(diff).toBe(0);
  });
});

describe('측방한계각', () => {
  const slope = { dip: 70, dipDir: 180, friction: 30 };
  it('넓히면 평면·전도 판정에 반영되고, 쐐기에는 영향이 없다', () => {
    const sets = [{ dip: 45, dipDir: 210 }, { dip: 80, dipDir: 30 }];
    const a = kinematic(sets, slope);
    const b = kinematic(sets, { ...slope, lateral: 35 });
    expect([a.planar[0].ok, a.toppling[1].ok]).toEqual([false, false]);
    expect([b.planar[0].ok, b.toppling[1].ok]).toEqual([true, true]);
    expect(b.wedge).toEqual(a.wedge);
  });
});
