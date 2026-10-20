import { describe, expect, it } from 'vitest';
import { STORE_SHELVES } from '../../constants/shelfLayout';
import { buildInventoryFromTiles } from '../../src/lib/shelfMapFromTiles';
import type { ShelfTile } from '../../src/lib/inventoryMetrics';

const tile = (shelf: number, displayed: number, status: ShelfTile['status']): ShelfTile => ({
  key: `shelf:${shelf}`, shelf, label: `Kệ ${shelf}`, short: String(shelf), displayed, full: displayed, partial: 0, broken: 0,
  status, mainGroup: '', sold14: 0, models: [],
});

describe('buildInventoryFromTiles', () => {
  it('tô kệ K{n} theo tình trạng của kệ số n', () => {
    const inv = buildInventoryFromTiles([tile(5, 10, 'broken'), tile(6, 8, 'full'), tile(7, 0, 'full')], STORE_SHELVES);
    expect(inv.shelves.K5.sides.X?.summary.level).toBe('bad');
    expect(inv.shelves.K6.sides.X?.summary.level).toBe('ok');
    expect(inv.shelves.K7.sides.X).toBeUndefined();
    expect(inv.shelves.KT1.sides.X).toBeUndefined();
  });
});
