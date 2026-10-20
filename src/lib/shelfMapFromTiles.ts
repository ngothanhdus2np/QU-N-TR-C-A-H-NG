import type { ShelfDef } from '../../constants/shelfLayout';
import type { ShelfTile } from './inventoryMetrics';
import type { ShelfSideSummary, SideLevel, StoreShelfInventory } from './shelfMap';

/**
 * Tô màu sơ đồ cửa hàng theo CÁCH GÁN NHÓM HÀNG VÀO KỆ (Cài đặt › Kệ hàng), không cần ghi "Vị trí" từng hàng.
 * Kệ số n trong bảng gán → kệ `K{n}` trên bản vẽ (gồm K1–K30). Khu khác (kệ tường, kệ treo, đổ đống, tủ)
 * chưa có số kệ trong bảng gán nên để màu xám. Xem FORMULAS.md mục 22.
 */
export const levelOfTile = (t: Pick<ShelfTile, 'displayed' | 'status'>): SideLevel => {
  if (t.displayed <= 0) return 'empty';
  return t.status === 'full' ? 'ok' : t.status === 'partial' ? 'warn' : 'bad';
};

export const buildInventoryFromTiles = (tiles: ShelfTile[], shelves: ShelfDef[]): StoreShelfInventory => {
  const byShelf = new Map<number, ShelfTile>();
  for (const t of tiles) if (t.shelf > 0) byShelf.set(t.shelf, t);
  const out: StoreShelfInventory = { shelves: {}, unassigned: 0, unrecognized: {}, placed: 0 };
  for (const def of shelves) {
    const m = /^K(\d+)$/.exec(def.id);
    const tile = m ? byShelf.get(Number(m[1])) : undefined;
    if (!tile || tile.displayed <= 0) {
      out.shelves[def.id] = { shelf: def, sides: {} };
      continue;
    }
    const summary: ShelfSideSummary = {
      models: tile.models.length,
      ma: tile.displayed,
      pairs: 0,
      ok: tile.full,
      warn: tile.partial,
      bad: tile.broken,
      out: 0,
      need: tile.broken + tile.partial,
      ratio: tile.displayed ? tile.full / tile.displayed : 0,
      level: levelOfTile(tile),
      soldOutModels: 0,
    };
    out.shelves[def.id] = { shelf: def, sides: { X: { side: 'X', models: [], summary } } };
    out.placed += tile.displayed;
  }
  return out;
};
