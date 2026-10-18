// Màu tình trạng dùng chung cho sơ đồ 2D, 3D và bảng thông tin.
// Tách riêng khỏi ShelfMapScene.ts để bản 2D không phải tải three.js.

import { shelfFaces, type ShelfDef } from '../../constants/shelfLayout';
import type { ShelfInventory, SideLevel } from '../../src/lib/shelfMap';

export const LEVEL_HEX: Record<SideLevel, string> = {
  ok: '#2faa63',
  warn: '#efb12a',
  bad: '#e3484b',
  qty: '#7f9cc4',
  empty: '#c9ced5',
};

/** Màu tình trạng theo từng mặt của khu (khu một mặt: 1 phần tử). */
export function capLevels(inv: ShelfInventory | undefined, def: ShelfDef): SideLevel[] {
  const faces = shelfFaces(def);
  if (!faces.length) return [inv?.sides.X?.summary.level || 'empty'];
  const levels = faces.map(f => inv?.sides[f.key]?.summary.level || 'empty');
  const x = inv?.sides.X?.summary.level;
  if (x && levels.every(l => l === 'empty')) return levels.map(() => x);
  return levels;
}
