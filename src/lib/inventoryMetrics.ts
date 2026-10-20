/**
 * Số liệu màn Tồn kho (BUSINESS-SCREEN-01, màn 2) + số chốt cho bảng tổng hợp.
 *
 * Hàm thuần (không React, không mạng) — dùng chung cho màn hình (tồn kho hiện tại) và máy chủ
 * (chốt cuối ngày / tổng hợp tháng ghi vào inventory_day_group, inventory_month_sku,
 * inventory_month_group). Công thức: docs/business-knowledge/FORMULAS.md mục 15.
 *
 * Quy ước:
 * - "Mã" = gộp biến thể size về mã cha (buildModels). Quy tắc size: 4–5 đôi đủ · 3 thiếu vài size · 1–2 gãy.
 * - Các cửa sổ 14 / 30 / 45 ngày tính lùi từ `anchorDay` (ngày cuối có số liệu bán hàng khi số liệu cũ).
 * - Nhóm hàng lưu theo ĐƯỜNG DẪN đầy đủ ("DÉP NỮ>>DÉP MỦ NỮ") để gán kệ theo nhóm cha được; hiển thị tên lá.
 */
import { SPECIAL_SHELF_NUMBERS, STORE_SHELVES } from '../../constants/shelfLayout';
import type { InventoryTransaction, POSOrder, POSProduct, ShelfAssignment, ShelfAssignments, ShelfFace } from '../../types';
import { addDaysKey, diffDays } from './periods';
import { buildModels, dateKey, shelfStatusOf, type ModelStock, type ShelfStatus, type StockStatus } from './overviewMetrics';

/* ============================================================
   Hằng số
   ============================================================ */

export const INVENTORY_RULES = {
  /** Mỗi mã (mỗi màu) nhập 5 đôi. */
  lotSize: 5,
  reorderDays: 14,
  /** Gãy size mà bán từ chừng này đôi trong 14 ngày → cần nhập lại. */
  reorderMinSold: 2,
  salesDays: 30,
  slowDays: 45,
  /** Lô nhập đủ 30 ngày mới tính "bán hết sau 30 ngày". */
  sellThroughDays: 30,
  /** Chỉ xét các lô nhập trong 90 ngày (trước mốc 30 ngày) để phản ánh hiện tại. */
  sellThroughLookbackDays: 90,
  /** Ít hơn chừng này phiếu nhập → "chưa đủ phiếu nhập", không hiện %. */
  sellThroughMinReceipts: 5,
} as const;

export const UNASSIGNED_SHELF = 'Chưa gán';
export const NO_GROUP = 'Chưa phân nhóm';

/* ============================================================
   Nhóm hàng & gán kệ
   ============================================================ */

/** "Giày dép >> Sandal> Sandal nữ" → ["Giày dép","Sandal","Sandal nữ"]. */
export const pathParts = (path?: string | null) =>
  (path || '')
    .split(/>>|>/)
    .map(part => part.trim())
    .filter(Boolean);

/** Đường dẫn chuẩn hóa: các tầng nối bằng ">>" (khóa lưu trong cấu hình & bảng tổng hợp). */
export const normalizeGroupPath = (path?: string | null) => pathParts(path).join('>>') || NO_GROUP;

export const leafOfPath = (path: string) => {
  const parts = pathParts(path);
  return parts[parts.length - 1] || NO_GROUP;
};

export type { ShelfAssignment, ShelfAssignments, ShelfFace };

export const EMPTY_SHELF_ASSIGNMENTS: ShelfAssignments = { shelfCount: 0, groups: {} };

export interface ResolvedShelf {
  shelf: number;
  face: ShelfFace;
  /** Đường dẫn nhóm đã gán (có thể là nhóm cha). */
  from: string;
  inherited: boolean;
}

/** Tìm kệ cho một nhóm: gán riêng trước, không có thì theo nhóm cha gần nhất. */
export const resolveShelf = (groupPath: string, assignments?: ShelfAssignments | null): ResolvedShelf | null => {
  const groups = assignments?.groups;
  if (!groups) return null;
  const parts = pathParts(groupPath);
  for (let len = parts.length; len > 0; len--) {
    const key = parts.slice(0, len).join('>>');
    const hit = groups[key];
    if (hit && Number.isFinite(hit.shelf) && hit.shelf > 0) {
      return { shelf: hit.shelf, face: hit.face ?? 'both', from: key, inherited: len !== parts.length };
    }
  }
  return null;
};

export const shelfLabel = (shelf: number) => {
  const id = SPECIAL_SHELF_NUMBERS.find(x => x.number === shelf)?.id;
  const def = id ? STORE_SHELVES.find(d => d.id === id) : undefined;
  if (def) return `${shelf} · ${def.name}`;
  return `Kệ ${shelf < 10 ? `0${shelf}` : shelf}`;
};

/* ============================================================
   Mã hàng (gộp biến thể)
   ============================================================ */

export interface InventoryModel extends ModelStock {
  groupPath: string;
  salePrice: number;
}

/** Dòng cha của mẫu chia size mang mã "__PARENT__SP009084" → hiện "SP009084". */
export const displaySku = (sku: string) => sku.replace(/^__PARENT__/, '');

export const buildInventoryModels = (products: POSProduct[]): InventoryModel[] => {
  const byId = new Map(products.map(p => [p.id, p]));
  return buildModels(products).map(model => {
    const source = byId.get(model.key);
    return {
      ...model,
      sku: displaySku(model.sku),
      groupPath: normalizeGroupPath(source?.categoryPath),
      salePrice: Number(source?.salePrice) || 0,
    };
  });
};

/** productId / sku → key của mã. */
export const buildModelIndex = (products: POSProduct[]) => {
  const byId = new Map(products.map(p => [p.id, p]));
  const index = new Map<string, string>();
  for (const product of products) {
    const parent = product.parentId ? byId.get(product.parentId) : undefined;
    const key = parent ? parent.id : product.id;
    index.set(product.id, key);
    if (product.sku) index.set(product.sku, key);
  }
  return index;
};

/* ============================================================
   Bán hàng & nhập hàng theo mã, theo ngày
   ============================================================ */

const isCompleted = (order: POSOrder) => (order.status || 'completed') === 'completed';

/** Ngày (YYYY-MM-DD, giờ máy) của một đơn / phiếu. */
export const dayOf = (iso: string) => (iso.length === 10 ? iso : dateKey(new Date(iso)));

export interface DailyMovements {
  /** key mã → (ngày → số đôi bán, đã trừ phiếu trả). */
  sold: Map<string, Map<string, number>>;
  /** key mã → (ngày → số đôi nhập). */
  received: Map<string, Map<string, number>>;
  /** key mã → ngày bán gần nhất (chỉ đơn bán). */
  lastSale: Map<string, string>;
  /** key mã → ngày nhập gần nhất. */
  lastReceipt: Map<string, string>;
  /** Phiếu nhập: id → ngày. */
  receipts: Map<string, string>;
}

const bump = (map: Map<string, Map<string, number>>, key: string, day: string, qty: number) => {
  let byDay = map.get(key);
  if (!byDay) {
    byDay = new Map();
    map.set(key, byDay);
  }
  byDay.set(day, (byDay.get(day) ?? 0) + qty);
};

export const buildDailyMovements = (
  orders: POSOrder[],
  transactions: InventoryTransaction[],
  modelIndex: Map<string, string>
): DailyMovements => {
  const sold = new Map<string, Map<string, number>>();
  const received = new Map<string, Map<string, number>>();
  const lastSale = new Map<string, string>();
  const lastReceipt = new Map<string, string>();
  const receipts = new Map<string, string>();

  for (const order of orders) {
    if (!isCompleted(order) || !order.date) continue;
    const day = dayOf(order.date);
    for (const item of order.items || []) {
      if (item.lineType === 'return' && !order.isReturn) continue;
      const key = modelIndex.get(item.productId) ?? modelIndex.get(item.sku);
      if (!key) continue;
      const qty = Number(item.quantity) || 0;
      if (order.isReturn) {
        bump(sold, key, day, -Math.abs(qty));
      } else {
        bump(sold, key, day, qty);
        const prev = lastSale.get(key);
        if (!prev || day > prev) lastSale.set(key, day);
      }
    }
  }

  for (const txn of transactions) {
    if (txn.type !== 'Import' || !txn.date) continue;
    const day = dayOf(txn.date);
    receipts.set(txn.id, day);
    for (const item of txn.items || []) {
      const key = modelIndex.get(item.productId) ?? (item.sku ? modelIndex.get(item.sku) : undefined);
      if (!key) continue;
      bump(received, key, day, Number(item.quantity) || 0);
      const prev = lastReceipt.get(key);
      if (!prev || day > prev) lastReceipt.set(key, day);
    }
  }

  return { sold, received, lastSale, lastReceipt, receipts };
};

/** Tổng đôi bán của một mã trong [fromKey, toKey]. */
export const soldBetween = (movements: DailyMovements, key: string, fromKey: string, toKey: string) => {
  const byDay = movements.sold.get(key);
  if (!byDay) return 0;
  let total = 0;
  byDay.forEach((qty, day) => {
    if (day >= fromKey && day <= toKey) total += qty;
  });
  return total;
};

/* ============================================================
   Doanh thu / giá vốn theo nhóm
   ============================================================ */

export interface GroupSales {
  soldQty: number;
  revenue: number;
  cogs: number;
}

/** Doanh thu, giá vốn, số đôi theo nhóm (đường dẫn) trong [fromKey, toKey]; phiếu trả trừ ra. */
export const buildGroupSales = (
  orders: POSOrder[],
  products: POSProduct[],
  fromKey: string,
  toKey: string
): Map<string, GroupSales> => {
  const byId = new Map(products.map(p => [p.id, p]));
  const bySku = new Map(products.filter(p => p.sku).map(p => [p.sku, p]));
  const result = new Map<string, GroupSales>();
  for (const order of orders) {
    if (!isCompleted(order) || !order.date) continue;
    const day = dayOf(order.date);
    if (day < fromKey || day > toKey) continue;
    const sign = order.isReturn ? -1 : 1;
    for (const item of order.items || []) {
      if (item.lineType === 'return' && !order.isReturn) continue;
      const product = byId.get(item.productId) ?? bySku.get(item.sku);
      const parent = product?.parentId ? byId.get(product.parentId) : undefined;
      const group = normalizeGroupPath((parent ?? product)?.categoryPath || product?.categoryPath);
      const qty = Math.abs(Number(item.quantity) || 0);
      const revenue = Math.abs(Number(item.total) || (Number(item.price) || 0) * qty - (Number(item.discount) || 0));
      const unitCost = Number(item.importPrice) || Number(product?.importPrice) || 0;
      const entry = result.get(group) ?? { soldQty: 0, revenue: 0, cogs: 0 };
      entry.soldQty += sign * qty;
      entry.revenue += sign * revenue;
      entry.cogs += sign * unitCost * qty;
      result.set(group, entry);
    }
  }
  return result;
};

/* ============================================================
   Lô nhập bán hết sau 30 ngày
   ============================================================ */

export interface SellThrough {
  /** % số đôi của các lô đã đủ 30 ngày bán được trong 30 ngày đầu. */
  pct: number;
  receivedQty: number;
  soldQty: number;
  receipts: number;
}

/**
 * Với mỗi (mã, ngày nhập) trong khoảng [fromKey, toKey] (đã đủ 30 ngày tính tới anchorDay):
 * bán được = min(số bán trong 30 ngày kể từ ngày nhập, số nhập). Trả theo nhóm và tổng.
 * `groupOfKey` = nhóm của mã (để cộng theo nhóm).
 */
export const buildSellThrough = (
  movements: DailyMovements,
  fromKey: string,
  toKey: string,
  groupOfKey: (key: string) => string | undefined
): { total: SellThrough | null; byGroup: Map<string, SellThrough> } => {
  const days = INVENTORY_RULES.sellThroughDays;
  const byGroup = new Map<string, SellThrough & { receiptIds: Set<string> }>();
  let receivedQty = 0;
  let soldQty = 0;
  movements.received.forEach((byDay, key) => {
    const group = groupOfKey(key);
    byDay.forEach((qty, day) => {
      if (qty <= 0 || day < fromKey || day > toKey) return;
      const sold = Math.max(0, Math.min(qty, soldBetween(movements, key, day, addDaysKey(day, days - 1))));
      receivedQty += qty;
      soldQty += sold;
      if (group) {
        const entry = byGroup.get(group) ?? { pct: 0, receivedQty: 0, soldQty: 0, receipts: 0, receiptIds: new Set<string>() };
        entry.receivedQty += qty;
        entry.soldQty += sold;
        entry.receiptIds.add(day);
        byGroup.set(group, entry);
      }
    });
  });
  let receipts = 0;
  movements.receipts.forEach(day => {
    if (day >= fromKey && day <= toKey) receipts += 1;
  });
  const finalize = (e: { receivedQty: number; soldQty: number }, count: number): SellThrough => ({
    pct: e.receivedQty > 0 ? (e.soldQty / e.receivedQty) * 100 : 0,
    receivedQty: e.receivedQty,
    soldQty: e.soldQty,
    receipts: count,
  });
  const groups = new Map<string, SellThrough>();
  byGroup.forEach((e, g) => groups.set(g, finalize(e, e.receiptIds.size)));
  const total =
    receipts >= INVENTORY_RULES.sellThroughMinReceipts && receivedQty > 0 ? finalize({ receivedQty, soldQty }, receipts) : null;
  return { total, byGroup: groups };
};

/* ============================================================
   Ảnh chụp tồn kho hiện tại (màn Tồn kho)
   ============================================================ */

export interface ShelfModelRow {
  key: string;
  sku: string;
  name: string;
  stock: number;
  status: StockStatus;
  sold14: number;
}

export interface ShelfTile {
  key: string;
  /** Số kệ (0 = chưa gán / theo nhóm). */
  shelf: number;
  label: string;
  short: string;
  displayed: number;
  full: number;
  partial: number;
  broken: number;
  status: ShelfStatus;
  mainGroup: string;
  sold14: number;
  models: ShelfModelRow[];
}

export interface ReorderRow {
  key: string;
  sku: string;
  name: string;
  group: string;
  shelfLabel: string;
  left: number;
  sold14: number;
  daysLeft: number;
  suggest: number;
  unitCost: number;
}

export interface SlowRow {
  key: string;
  sku: string;
  name: string;
  group: string;
  stock: number;
  capital: number;
  /** Số ngày chưa bán (tính tới anchorDay); null = chưa từng bán trong dữ liệu. */
  idleDays: number | null;
}

export interface GroupRow {
  path: string;
  name: string;
  models: number;
  stockQty: number;
  stockCost: number;
  sold30: number;
  revenue30: number;
  cogs30: number;
  /** Lãi gộp 30 ngày × 12 ÷ tiền tồn — ước tính "1 đồng vốn sinh bao nhiêu lãi/năm". */
  gmroi: number | null;
  daysToSell: number | null;
  sellThroughPct: number | null;
}

export interface InventorySnapshot {
  anchorDay: string;
  displayedModels: number;
  stockQty: number;
  stockCost: number;
  stockSale: number;
  /** Mã đang bày nhưng giá vốn = 0. */
  missingCostModels: number;
  size: { full: number; partial: number; broken: number; out: number; fullPct: number | null };
  cogs30: number;
  daysToSell: number | null;
  sellThrough: SellThrough | null;
  slow: { count: number; capital: number; sharePct: number | null; top: SlowRow[] };
  reorder: ReorderRow[];
  shelfMode: 'shelf' | 'group';
  shelves: ShelfTile[];
  /** Tên lá của các nhóm đang bày nhưng chưa gán kệ (chỉ khi shelfMode = 'shelf'). */
  unassignedGroups: string[];
  shelfCount: number;
  groups: GroupRow[];
}

export interface InventorySnapshotInput {
  products: POSProduct[];
  orders: POSOrder[];
  inventoryTransactions?: InventoryTransaction[];
  assignments?: ShelfAssignments | null;
  /** Ngày mốc cho các cửa sổ bán hàng (YYYY-MM-DD). */
  anchorDay: string;
}

const round = (value: number) => Math.round(value);

export const buildInventorySnapshot = (input: InventorySnapshotInput): InventorySnapshot => {
  const { products, orders, inventoryTransactions = [], assignments, anchorDay } = input;
  const R = INVENTORY_RULES;
  const models = buildInventoryModels(products);
  const modelIndex = buildModelIndex(products);
  const movements = buildDailyMovements(orders, inventoryTransactions, modelIndex);
  const byKey = new Map(models.map(m => [m.key, m]));

  const from14 = addDaysKey(anchorDay, -(R.reorderDays - 1));
  const from30 = addDaysKey(anchorDay, -(R.salesDays - 1));
  const slowFrom = addDaysKey(anchorDay, -(R.slowDays - 1));

  const displayed = models.filter(m => m.stock > 0);
  const stockQty = displayed.reduce((s, m) => s + m.stock, 0);
  const stockCost = displayed.reduce((s, m) => s + m.stock * m.importPrice, 0);
  const stockSale = displayed.reduce((s, m) => s + m.stock * m.salePrice, 0);
  const size = {
    full: displayed.filter(m => m.status === 'full').length,
    partial: displayed.filter(m => m.status === 'partial').length,
    broken: displayed.filter(m => m.status === 'broken').length,
    out: models.filter(m => m.status === 'out').length,
    fullPct: displayed.length > 0 ? (displayed.filter(m => m.status === 'full').length / displayed.length) * 100 : null,
  };

  /* ---- bán 30 ngày theo nhóm ---- */
  const groupSales30 = buildGroupSales(orders, products, from30, anchorDay);
  let cogs30 = 0;
  groupSales30.forEach(g => (cogs30 += g.cogs));
  const daysToSell = cogs30 > 0 ? stockCost / (cogs30 / R.salesDays) : null;

  /* ---- lô nhập bán hết ---- */
  const stTo = addDaysKey(anchorDay, -R.sellThroughDays);
  const stFrom = addDaysKey(stTo, -(R.sellThroughLookbackDays - 1));
  const sellThrough = buildSellThrough(movements, stFrom, stTo, key => byKey.get(key)?.groupPath);

  /* ---- kệ ---- */
  const hasAssignments = Boolean(assignments && Object.keys(assignments.groups || {}).length > 0);
  const shelfMode: 'shelf' | 'group' = hasAssignments ? 'shelf' : 'group';
  const shelfOf = (m: InventoryModel) => {
    if (shelfMode === 'group') return { key: m.groupPath, shelf: 0, label: leafOfPath(m.groupPath) };
    const hit = resolveShelf(m.groupPath, assignments);
    return hit
      ? { key: `shelf:${hit.shelf}`, shelf: hit.shelf, label: shelfLabel(hit.shelf) }
      : { key: 'shelf:0', shelf: 0, label: UNASSIGNED_SHELF };
  };
  const sold14Of = (key: string) => soldBetween(movements, key, from14, anchorDay);
  const buckets = new Map<string, { shelf: number; label: string; list: InventoryModel[] }>();
  const unassigned = new Set<string>();
  for (const m of displayed) {
    const s = shelfOf(m);
    if (shelfMode === 'shelf' && s.shelf === 0) unassigned.add(leafOfPath(m.groupPath));
    const b = buckets.get(s.key) ?? { shelf: s.shelf, label: s.label, list: [] };
    b.list.push(m);
    buckets.set(s.key, b);
  }
  const shelves: ShelfTile[] = Array.from(buckets.entries()).map(([key, b]) => {
    const rows: ShelfModelRow[] = b.list
      .map(m => ({ key: m.key, sku: m.sku, name: m.name, stock: m.stock, status: m.status, sold14: Math.max(0, sold14Of(m.key)) }))
      .sort((x, y) => x.stock - y.stock || y.sold14 - x.sold14);
    const full = rows.filter(r => r.status === 'full').length;
    const partial = rows.filter(r => r.status === 'partial').length;
    const broken = rows.filter(r => r.status === 'broken').length;
    const groupCount = new Map<string, number>();
    b.list.forEach(m => groupCount.set(leafOfPath(m.groupPath), (groupCount.get(leafOfPath(m.groupPath)) ?? 0) + 1));
    const mainGroup = Array.from(groupCount.entries()).sort((a, c) => c[1] - a[1])[0]?.[0] ?? '';
    return {
      key,
      shelf: b.shelf,
      label: b.label,
      short: b.shelf > 0 ? (b.shelf < 10 ? `0${b.shelf}` : String(b.shelf)) : shelfMode === 'shelf' ? '?' : b.label.slice(0, 3).toUpperCase(),
      displayed: rows.length,
      full,
      partial,
      broken,
      status: shelfStatusOf(rows.length, partial, broken),
      mainGroup,
      sold14: rows.reduce((s, r) => s + r.sold14, 0),
      models: rows,
    };
  });
  shelves.sort((a, b) => {
    if (shelfMode === 'shelf') {
      if (a.shelf === 0) return 1;
      if (b.shelf === 0) return -1;
      return a.shelf - b.shelf;
    }
    return b.displayed - a.displayed;
  });

  /* ---- cần nhập lại ---- */
  const reorder: ReorderRow[] = displayed
    .filter(m => m.status === 'broken')
    .map(m => {
      const sold14 = Math.max(0, sold14Of(m.key));
      const rate = sold14 / R.reorderDays;
      return {
        key: m.key,
        sku: m.sku,
        name: m.name,
        group: leafOfPath(m.groupPath),
        shelfLabel: shelfOf(m).label,
        left: m.stock,
        sold14,
        daysLeft: rate > 0 ? Math.max(1, round(m.stock / rate)) : 0,
        suggest: Math.max(0, R.lotSize - m.stock),
        unitCost: m.importPrice,
      };
    })
    .filter(r => r.sold14 >= R.reorderMinSold)
    .sort((a, b) => a.daysLeft - b.daysLeft || b.sold14 - a.sold14);

  /* ---- hàng chậm ---- */
  const slowAll: SlowRow[] = displayed
    .filter(m => {
      const last = movements.lastSale.get(m.key);
      if (last && last >= slowFrom) return false;
      const lastIn = movements.lastReceipt.get(m.key);
      if (lastIn && lastIn >= slowFrom) return false; // hàng mới về
      const created = m.createdAt ? dayOf(m.createdAt) : '';
      if (created && created >= slowFrom) return false;
      return true;
    })
    .map(m => {
      const last = movements.lastSale.get(m.key);
      return {
        key: m.key,
        sku: m.sku,
        name: m.name,
        group: leafOfPath(m.groupPath),
        stock: m.stock,
        capital: m.stock * m.importPrice,
        idleDays: last ? diffDays(last, anchorDay) : null,
      };
    })
    .sort((a, b) => b.capital - a.capital);
  const slowCapital = slowAll.reduce((s, r) => s + r.capital, 0);

  /* ---- theo nhóm ---- */
  const groupAcc = new Map<string, { models: number; qty: number; cost: number }>();
  for (const m of displayed) {
    const e = groupAcc.get(m.groupPath) ?? { models: 0, qty: 0, cost: 0 };
    e.models += 1;
    e.qty += m.stock;
    e.cost += m.stock * m.importPrice;
    groupAcc.set(m.groupPath, e);
  }
  const groups: GroupRow[] = Array.from(groupAcc.entries())
    .map(([path, e]) => {
      const s = groupSales30.get(path) ?? { soldQty: 0, revenue: 0, cogs: 0 };
      const st = sellThrough.byGroup.get(path);
      return {
        path,
        name: leafOfPath(path),
        models: e.models,
        stockQty: e.qty,
        stockCost: e.cost,
        sold30: s.soldQty,
        revenue30: s.revenue,
        cogs30: s.cogs,
        gmroi: e.cost > 0 && s.revenue > 0 ? ((s.revenue - s.cogs) * 12) / e.cost : null,
        daysToSell: s.cogs > 0 ? e.cost / (s.cogs / R.salesDays) : null,
        sellThroughPct: st && st.receivedQty > 0 ? st.pct : null,
      };
    })
    .sort((a, b) => b.stockCost - a.stockCost);

  return {
    anchorDay,
    displayedModels: displayed.length,
    stockQty,
    stockCost,
    stockSale,
    missingCostModels: displayed.filter(m => !(m.importPrice > 0)).length,
    size,
    cogs30,
    daysToSell,
    sellThrough: sellThrough.total,
    slow: { count: slowAll.length, capital: slowCapital, sharePct: stockCost > 0 ? (slowCapital / stockCost) * 100 : null, top: slowAll.slice(0, 5) },
    reorder,
    shelfMode,
    shelves,
    unassignedGroups: Array.from(unassigned).sort((a, b) => a.localeCompare(b, 'vi')),
    shelfCount: assignments?.shelfCount ?? 0,
    groups,
  };
};

/* ============================================================
   Số chốt cho bảng tổng hợp (máy chủ ghi)
   ============================================================ */

export interface DayGroupRow {
  day: string;
  group_path: string;
  models_displayed: number;
  models_full: number;
  models_partial: number;
  models_broken: number;
  models_out: number;
  stock_qty: number;
  stock_cost: number;
  stock_sale: number;
}

/** Chụp tồn kho hiện tại theo nhóm → dòng cho inventory_day_group. */
export const buildDayGroupRows = (products: POSProduct[], day: string): DayGroupRow[] => {
  const acc = new Map<string, DayGroupRow>();
  for (const m of buildInventoryModels(products)) {
    const row =
      acc.get(m.groupPath) ??
      ({
        day,
        group_path: m.groupPath,
        models_displayed: 0,
        models_full: 0,
        models_partial: 0,
        models_broken: 0,
        models_out: 0,
        stock_qty: 0,
        stock_cost: 0,
        stock_sale: 0,
      } as DayGroupRow);
    if (m.status === 'out') {
      row.models_out += 1;
    } else {
      row.models_displayed += 1;
      if (m.status === 'full') row.models_full += 1;
      else if (m.status === 'partial') row.models_partial += 1;
      else row.models_broken += 1;
      row.stock_qty += m.stock;
      row.stock_cost += m.stock * m.importPrice;
      row.stock_sale += m.stock * m.salePrice;
    }
    acc.set(m.groupPath, row);
  }
  return Array.from(acc.values()).map(r => ({ ...r, stock_cost: round(r.stock_cost), stock_sale: round(r.stock_sale) }));
};

export interface MonthSkuRow {
  month: string;
  model_key: string;
  sku: string;
  group_path: string;
  stock_qty: number;
  unit_cost: number;
  stock_cost: number;
}

/** Tồn từng mã (chỉ mã còn hàng) → dòng cho inventory_month_sku. */
export const buildMonthSkuRows = (products: POSProduct[], month: string): MonthSkuRow[] =>
  buildInventoryModels(products)
    .filter(m => m.stock > 0)
    .map(m => ({
      month,
      model_key: m.key,
      sku: m.sku,
      group_path: m.groupPath,
      stock_qty: m.stock,
      unit_cost: m.importPrice,
      stock_cost: round(m.stock * m.importPrice),
    }));

export interface MonthGroupRow {
  month: string;
  group_path: string;
  sold_qty: number;
  revenue: number;
  cogs: number;
  received_qty: number;
  received_value: number;
  /** Lô nhập trong tháng: tổng đôi nhập và số bán được trong 30 ngày kể từ ngày nhập. */
  lot_qty: number;
  lot_sold_30d: number;
  /** Lô nhập của tháng đã đủ 30 ngày (tính tới hôm chạy) chưa. */
  lot_complete: boolean;
}

const monthEnd = (month: string) => {
  const [y, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${month}-${String(last).padStart(2, '0')}`;
};

/** Bán / nhập / lô nhập của một tháng theo nhóm → dòng cho inventory_month_group (phần dòng tiền). */
export const buildMonthGroupRows = (
  products: POSProduct[],
  orders: POSOrder[],
  transactions: InventoryTransaction[],
  month: string,
  todayKey: string
): MonthGroupRow[] => {
  const start = `${month}-01`;
  const end = monthEnd(month);
  const sales = buildGroupSales(orders, products, start, end);
  const modelIndex = buildModelIndex(products);
  const byId = new Map(products.map(p => [p.id, p]));
  const groupOfKey = (key: string) => normalizeGroupPath(byId.get(key)?.categoryPath);
  const movements = buildDailyMovements(orders, transactions, modelIndex);

  const received = new Map<string, { qty: number; value: number }>();
  for (const txn of transactions) {
    if (txn.type !== 'Import' || !txn.date) continue;
    const day = dayOf(txn.date);
    if (day < start || day > end) continue;
    for (const item of txn.items || []) {
      const key = modelIndex.get(item.productId) ?? (item.sku ? modelIndex.get(item.sku) : undefined);
      const group = key ? groupOfKey(key) : NO_GROUP;
      const qty = Number(item.quantity) || 0;
      const e = received.get(group) ?? { qty: 0, value: 0 };
      e.qty += qty;
      e.value += qty * (Number(item.price) || 0) - (Number(item.discount) || 0);
      received.set(group, e);
    }
  }
  const lots = buildSellThrough(movements, start, end, groupOfKey).byGroup;
  const lotComplete = addDaysKey(end, INVENTORY_RULES.sellThroughDays) <= todayKey;

  const keys = new Set<string>([...sales.keys(), ...received.keys(), ...lots.keys()]);
  return Array.from(keys).map(group => {
    const s = sales.get(group) ?? { soldQty: 0, revenue: 0, cogs: 0 };
    const r = received.get(group) ?? { qty: 0, value: 0 };
    const l = lots.get(group);
    return {
      month,
      group_path: group,
      sold_qty: s.soldQty,
      revenue: round(s.revenue),
      cogs: round(s.cogs),
      received_qty: r.qty,
      received_value: round(r.value),
      lot_qty: l?.receivedQty ?? 0,
      lot_sold_30d: l?.soldQty ?? 0,
      lot_complete: lotComplete,
    };
  });
};

/** Các tháng (YYYY-MM) có đơn / phiếu trong danh sách — để biết tháng nào cần tính lại sau khi nhập file. */
export const monthsTouched = (dates: (string | null | undefined)[]) => {
  const set = new Set<string>();
  for (const d of dates) if (d) set.add(dayOf(d).slice(0, 7));
  return Array.from(set).sort();
};

/**
 * Ô của sơ đồ kệ (dùng chung màn Tồn kho và trang Tổng quan): gán kệ → đủ số kệ của cửa hàng
 * (kệ chưa có nhóm = ô trống, ô "Chưa gán" ở cuối); chưa gán → 32 nhóm hàng lớn nhất.
 */
export const buildShelfMapTiles = (snap: Pick<InventorySnapshot, 'shelfMode' | 'shelves' | 'shelfCount'>): ShelfTile[] => {
  if (snap.shelfMode === 'group') return snap.shelves.slice(0, 32);
  const byShelf = new Map(snap.shelves.map(s => [s.shelf, s]));
  // Kệ 1…shelfCount (kể cả kệ trống), rồi các kệ riêng (kệ tường, kệ treo…) chỉ khi đã có nhóm hàng
  const numbers = [
    ...Array.from({ length: snap.shelfCount }, (_, i) => i + 1),
    ...snap.shelves.map(s => s.shelf).filter(n => n > snap.shelfCount).sort((a, b) => a - b),
  ];
  const tiles: ShelfTile[] = [];
  for (const n of numbers) {
    tiles.push(
      byShelf.get(n) ?? {
        key: `shelf:${n}`,
        shelf: n,
        label: `Kệ ${n < 10 ? `0${n}` : n}`,
        short: n < 10 ? `0${n}` : String(n),
        displayed: 0,
        full: 0,
        partial: 0,
        broken: 0,
        status: 'full',
        mainGroup: '',
        sold14: 0,
        models: [],
      }
    );
  }
  const unassigned = byShelf.get(0);
  if (unassigned) tiles.push(unassigned);
  return tiles;
};

/* ============================================================
   Giá trị kho từng tháng (biểu đồ ở trang Tồn kho) — FORMULAS.md mục 21
   ============================================================ */

export interface StockValuePoint {
  /** 'YYYY-MM' */
  month: string;
  /** Giá trị kho (theo giá vốn) cuối tháng, đồng. */
  value: number;
  /** imported = số chốt nhập từ báo cáo KiotViet · app = số app tự chốt cuối tháng · live = tồn kho hiện tại (tháng đang chạy). */
  kind: 'imported' | 'app' | 'live';
  /** Ghi chú điều chỉnh (vd đã loại 1 dòng nghi nhập nhầm) — null = không có. */
  note: string | null;
}

export interface StockValueImportedRow {
  month: string;
  stock_value: number;
  note?: string | null;
}

/**
 * Ghép chuỗi giá trị kho theo tháng, ưu tiên số đáng tin hơn:
 *  1. số nhập từ báo cáo KiotViet (bảng inventory_value_month);
 *  2. tháng chưa có số nhập → số app tự chốt (tổng stock_close_cost theo nhóm, chỉ khi có ít nhất 1 nhóm đã chốt);
 *  3. tháng đang chạy (liveMonth) → luôn là tồn kho hiện tại (liveValue).
 * Tháng không có số nào thì bỏ trống (không vẽ 0). Tháng sau tháng đang chạy bị bỏ.
 */
export const buildStockValueSeries = (input: {
  imported: StockValueImportedRow[];
  monthGroups: { month: string; stock_close_cost?: number | null }[];
  liveMonth: string;
  liveValue: number | null;
}): StockValuePoint[] => {
  const byMonth = new Map<string, StockValuePoint>();
  for (const row of input.imported) {
    const value = Number(row.stock_value);
    if (!Number.isFinite(value)) continue;
    byMonth.set(row.month, { month: row.month, value, kind: 'imported', note: row.note ?? null });
  }
  const appSums = new Map<string, number>();
  for (const row of input.monthGroups) {
    if (row.stock_close_cost === null || row.stock_close_cost === undefined) continue;
    appSums.set(row.month, (appSums.get(row.month) ?? 0) + (Number(row.stock_close_cost) || 0));
  }
  for (const [month, value] of appSums) {
    if (!byMonth.has(month)) byMonth.set(month, { month, value, kind: 'app', note: null });
  }
  if (input.liveValue !== null && Number.isFinite(input.liveValue)) {
    byMonth.set(input.liveMonth, { month: input.liveMonth, value: input.liveValue, kind: 'live', note: null });
  }
  return [...byMonth.values()].filter(p => p.month <= input.liveMonth).sort((a, b) => (a.month < b.month ? -1 : 1));
};
