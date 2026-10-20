import { describe, expect, it } from 'vitest';
import { segmentsOf, tierSegments } from '../../components/shelf-map/ShelfPicture';

const data = (ok: number, warn: number, bad: number, out: number) =>
  ({ side: 'X', models: [], summary: { ma: ok + warn + bad + out, ok, warn, bad, out } }) as any;

describe('tierSegments', () => {
  it('chia màu theo chiều dọc: xanh trên, vàng, xám, đỏ dưới', () => {
    const segs = segmentsOf(data(40, 20, 30, 10), false); // 40% xanh, 20% vàng, 10% xám, 30% đỏ
    expect(segs.map(s => s.key)).toEqual(['ok', 'warn', 'out', 'bad']);
    expect(tierSegments(segs, 0).map(p => +p.frac.toFixed(2))).toEqual([1]); // 0–20% xanh
    expect(tierSegments(segs, 1).map(p => +p.frac.toFixed(2))).toEqual([1]); // 20–40% xanh
    const t2 = tierSegments(segs, 2); // 40–60% vàng
    expect(t2).toHaveLength(1);
    const t3 = tierSegments(segs, 3); // 60–80%: 10% vàng? không — 60–70% xám, 70–80% đỏ
    expect(t3.map(p => +p.frac.toFixed(2))).toEqual([0.5, 0.5]);
    expect(tierSegments(segs, 4)).toHaveLength(1); // 80–100% đỏ
  });

  it('tổng chiều rộng mỗi tầng = 1', () => {
    const segs = segmentsOf(data(33, 4, 49, 14), false);
    for (let t = 0; t < 5; t++) expect(tierSegments(segs, t).reduce((a, p) => a + p.frac, 0)).toBeCloseTo(1, 5);
  });
});
