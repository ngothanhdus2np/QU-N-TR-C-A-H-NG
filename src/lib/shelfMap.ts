// Logic thuần cho trang "Sơ đồ kệ": đọc vị trí kệ của hàng hoá, gom mã theo mẫu/màu,
// tính tình trạng đủ size. Không phụ thuộc React/three.js để test được.
// Công thức được ghi lại ở docs/business-knowledge/FORMULAS.md (mục "Sơ đồ kệ").

import type { POSProduct } from '../../types';
import { shelfFaces, shelfIdOfNumber, type ShelfDef } from '../../constants/shelfLayout';
import { resolveShelf, type ShelfAssignments } from './inventoryMetrics';

/* ───────────── Quy tắc tình trạng ───────────── */

/**
 * Mỗi mã (một màu) nhập về 5 đôi = đủ một dãy size.
 * 4–5 đôi: đủ size · 3 đôi: cảnh báo · 1–2 đôi: lẻ size · 0: hết.
 */
export const SHELF_STOCK_RULES = {
  fullMin: 4,
  warnAt: 3,
  brokenMin: 1,
  /** Mặt kệ xanh khi tỷ lệ mã đủ size ≥ 60% */
  sideOkRatio: 0.6,
  /** Mặt kệ vàng khi tỷ lệ mã đủ size ≥ 35% (dưới mức này là đỏ) */
  sideWarnRatio: 0.35,
} as const;

export type StockStatus = 'ok' | 'warn' | 'bad' | 'out';
export type SideLevel = 'ok' | 'warn' | 'bad' | 'qty' | 'empty';

export function stockStatus(qty: number): StockStatus {
  if (qty >= SHELF_STOCK_RULES.fullMin) return 'ok';
  if (qty === SHELF_STOCK_RULES.warnAt) return 'warn';
  if (qty >= SHELF_STOCK_RULES.brokenMin) return 'bad';
  return 'out';
}

/* ───────────── Chuẩn hoá chữ ───────────── */

/** Viết hoa, bỏ dấu tiếng Việt (kể cả Đ → D). */
export function normalizeVi(text: string): string {
  return String(text || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toUpperCase()
    .trim();
}

/* ───────────── Vị trí kệ ───────────── */

export type SideKey = 'A' | 'B' | 'X';

export interface ParsedLocation {
  shelfId: string;
  /** A/B cho kệ đôi; X = kệ một mặt hoặc không ghi mặt */
  side: SideKey;
}

/**
 * Đọc chuỗi "Vị trí" của hàng hoá thành mã kệ trong STORE_SHELVES.
 * Chấp nhận: "K5-A", "K05A", "Kệ 5 mặt B", "5B", "KT5", "Kệ tường 5", "T1", "Kệ treo 1",
 * "DD1-A", "Đổ đống 1 B", "DD2", "TU3", "Tủ 3". Có nhiều vị trí (cách nhau bằng , ; /) → lấy vị trí đầu.
 * Trả null nếu không nhận ra.
 */
export function parseShelfLocation(raw: string | null | undefined): ParsedLocation | null {
  if (!raw) return null;
  const first = String(raw).split(/[,;/|]/)[0];
  const s = normalizeVi(first)
    .replace(/[^A-Z0-9]/g, '')
    .replace(/MAT(?=[AB]$)/, '');
  if (!s) return null;

  let m = s.match(/^(?:KETUONG|KT)0*(\d+)$/);
  if (m) return { shelfId: `KT${Number(m[1])}`, side: 'X' };
  m = s.match(/^(?:KETREO|TREO|T)0*(\d+)$/);
  if (m) return { shelfId: `T${Number(m[1])}`, side: 'X' };
  m = s.match(/^(?:KHUDODONG|DODONG|DD)0*(\d+)([AB])?$/);
  if (m) {
    // Cách ghi cũ: DD1-A = đổ đống nam (DD1), DD1-B = dép nữ (nay là khu Đổ đống nữ = DD2)
    if (Number(m[1]) === 1 && m[2] === 'B') return { shelfId: 'DD2', side: 'X' };
    return { shelfId: `DD${Number(m[1])}`, side: m[2] && Number(m[1]) !== 1 ? (m[2] as SideKey) : 'X' };
  }
  m = s.match(/^TU0*(\d+)$/);
  if (m) return { shelfId: `TU${Number(m[1])}`, side: 'X' };
  m = s.match(/^(?:KE|K)?0*(\d+)([AB])?$/);
  if (m) return { shelfId: `K${Number(m[1])}`, side: (m[2] as SideKey | undefined) || 'X' };
  return null;
}

/* ───────────── Tách mã mẫu / màu / size ───────────── */

export interface SkuParts {
  modelCode: string;
  colorCode: string | null;
  sizeCode: string | null;
}

/**
 * "PS123-DEN" → mẫu PS123, màu DEN. "PS123-DEN-38" → thêm size 38.
 * Mã không có dấu gạch (ví dụ SP012439) → mỗi mã là một mẫu riêng.
 */
export function splitSku(sku: string): SkuParts {
  const parts = String(sku || '')
    .trim()
    .split(/[-_]+/)
    .filter(Boolean);
  if (parts.length < 2) return { modelCode: parts[0] || String(sku || ''), colorCode: null, sizeCode: null };
  const last = parts[parts.length - 1];
  if (parts.length >= 3 && /^\d{1,2}(\.5)?$/.test(last)) {
    return { modelCode: parts.slice(0, -2).join('-'), colorCode: parts[parts.length - 2], sizeCode: last };
  }
  if (/^\d{1,2}(\.5)?$/.test(last)) {
    // "PS123-38": chỉ có size, không có màu
    return { modelCode: parts.slice(0, -1).join('-'), colorCode: null, sizeCode: last };
  }
  return { modelCode: parts.slice(0, -1).join('-'), colorCode: last, sizeCode: null };
}

function findAttr(attrs: Record<string, string> | undefined, test: (key: string) => boolean): string | null {
  if (!attrs) return null;
  for (const [k, v] of Object.entries(attrs)) {
    if (v && test(normalizeVi(k))) return String(v).trim();
  }
  return null;
}
const isColorKey = (k: string) => k.includes('MAU') || k.includes('COLOR');
const isSizeKey = (k: string) => k.includes('SIZE') || k === 'SO' || k === 'CO' || k.includes('KICH');

/* ───────────── Màu hiển thị ───────────── */

const COLOR_HEX: [RegExp, string][] = [
  [/^(DEN|BLACK)/, '#25262a'],
  [/^(TRANG|WHITE)/, '#f1f1ee'],
  [/^(KEM|CREAM)/, '#e6d9bd'],
  [/^(NAU|BROWN|CAFE|CA PHE|BO)/, '#7b4d2c'],
  [/^(BE|BEIGE|NUDE)/, '#cbb08a'],
  [/^(XAM|GHI|GREY|GRAY)/, '#8e939a'],
  [/^(XANH LA|XANH LUC|XANH REU|REU|GREEN)/, '#5f7d4a'],
  [/^(XANH NGOC|NGOC)/, '#3fa7a0'],
  [/^(XANH|BLUE|NAVY|DUONG)/, '#3c6db4'],
  [/^(DO|RED|DO DO|DO BORDEAUX)/, '#c7322f'],
  [/^(HONG|PINK)/, '#e9a1b6'],
  [/^(TIM|PURPLE)/, '#8a6bb8'],
  [/^(VANG DONG|GOLD)/, '#c9a43c'],
  [/^(VANG|YELLOW)/, '#e8c14a'],
  [/^(CAM|ORANGE)/, '#e57a2e'],
  [/^(BAC|SILVER)/, '#c4c8cd'],
];

/** Màu gần đúng cho tên màu tiếng Việt ("Đen", "XANH DƯƠNG", "DEN"...). Không nhận ra → màu trung tính theo băm tên. */
export function colorHexForName(name: string | null | undefined): string {
  const n = normalizeVi(name || '').replace(/[-_]+/g, ' ');
  for (const [re, hex] of COLOR_HEX) if (re.test(n)) return hex;
  let h = 0;
  for (let i = 0; i < n.length; i++) h = (h * 31 + n.charCodeAt(i)) >>> 0;
  const palette = ['#9a8f84', '#7f8c99', '#a08a7a', '#8a9580', '#998a99', '#8d8f7a'];
  return palette[h % palette.length];
}

/* ───────────── Gom tồn kho theo kệ ───────────── */

export interface ShelfSizeEntry {
  label: string;
  qty: number;
}

export interface ShelfColorEntry {
  key: string;
  label: string;
  hex: string;
  qty: number;
  status: StockStatus;
  skus: string[];
  sizes: ShelfSizeEntry[];
}

export interface ShelfModelEntry {
  key: string;
  code: string;
  name: string;
  group: string;
  colors: ShelfColorEntry[];
  total: number;
  /** Ảnh đại diện (ảnh đầu của mã con, không có thì lấy ảnh mã cha) — giống cột ảnh ở danh sách Hàng hóa */
  image?: string;
  /** Số màu lẻ size hoặc hết (dùng để sắp xếp) */
  needCount: number;
}

export interface ShelfSideSummary {
  models: number;
  ma: number;
  pairs: number;
  ok: number;
  warn: number;
  bad: number;
  out: number;
  need: number;
  ratio: number;
  level: SideLevel;
  soldOutModels: number;
}

export interface ShelfSideInventory {
  side: SideKey;
  models: ShelfModelEntry[];
  summary: ShelfSideSummary;
}

export interface ShelfInventory {
  shelf: ShelfDef;
  /** Kệ đôi: A, B và X (hàng ghi kệ nhưng chưa ghi mặt). Kệ một mặt: chỉ X. */
  sides: Partial<Record<SideKey, ShelfSideInventory>>;
}

export interface StoreShelfInventory {
  shelves: Record<string, ShelfInventory>;
  /** Số mã đang bán chưa ghi vị trí */
  unassigned: number;
  /** Vị trí ghi nhưng không khớp kệ nào: chuỗi gốc → số mã */
  unrecognized: Record<string, number>;
  /** Số mã đã đặt lên sơ đồ */
  placed: number;
}

function isSellable(p: POSProduct): boolean {
  if (p.isParent) return false;
  if (String(p.sku || '').startsWith('__PARENT__')) return false;
  if (p.status && p.status !== 'Active') return false;
  if (p.productType === 'Dịch vụ') return false;
  return true;
}

function lastSegment(path?: string): string {
  if (!path) return '';
  const parts = path.split('>>');
  return parts[parts.length - 1].trim();
}

export function summarizeSide(models: ShelfModelEntry[], qtyOnly: boolean): ShelfSideSummary {
  const s: ShelfSideSummary = {
    models: models.length,
    ma: 0,
    pairs: 0,
    ok: 0,
    warn: 0,
    bad: 0,
    out: 0,
    need: 0,
    ratio: 0,
    level: 'empty',
    soldOutModels: 0,
  };
  for (const m of models) {
    if (m.total <= 0) s.soldOutModels++;
    for (const c of m.colors) {
      s.ma++;
      s.pairs += c.qty;
      if (!qtyOnly) s[c.status]++;
    }
  }
  s.need = s.bad + s.out;
  s.ratio = s.ma ? s.ok / s.ma : 0;
  if (!models.length) s.level = 'empty';
  else if (qtyOnly) s.level = 'qty';
  else if (s.ratio >= SHELF_STOCK_RULES.sideOkRatio) s.level = 'ok';
  else if (s.ratio >= SHELF_STOCK_RULES.sideWarnRatio) s.level = 'warn';
  else s.level = 'bad';
  return s;
}

/**
 * Gom hàng hoá theo kệ → mặt → mẫu → màu.
 * - Chỉ tính hàng đang bán (Active, không phải hàng cha/dịch vụ).
 * - Vị trí lấy từ `location` của mã; mã biến thể trống vị trí thì lấy vị trí của hàng cha.
 * - Mẫu: hàng cùng loại KiotViet (parentId) → một mẫu; còn lại tách theo mã ("PS123-DEN" → PS123).
 * - Màu: thuộc tính "Màu" của biến thể, hoặc phần màu trong mã; size cộng dồn vào màu.
 */
export function buildShelfInventory(
  products: POSProduct[],
  shelves: ShelfDef[],
  /** Cách xác định kệ của một mã; mặc định đọc cột "Vị trí". Trả null = chưa có kệ, string = vị trí không nhận ra. */
  locate?: (p: POSProduct, parent?: POSProduct) => ParsedLocation | string | null
): StoreShelfInventory {
  const shelfById = new Map(shelves.map(s => [s.id, s]));
  const parentById = new Map<string, POSProduct>();
  for (const p of products) if (p.isParent || String(p.sku || '').startsWith('__PARENT__')) parentById.set(p.id, p);

  const result: StoreShelfInventory = { shelves: {}, unassigned: 0, unrecognized: {}, placed: 0 };
  // shelfId → side → modelKey → model
  const buckets = new Map<string, Map<SideKey, Map<string, ShelfModelEntry>>>();

  for (const p of products) {
    if (!isSellable(p)) continue;
    const parent = p.parentId ? parentById.get(p.parentId) : undefined;
    let rawLoc = '';
    let loc: ParsedLocation | null = null;
    if (locate) {
      const r = locate(p, parent);
      if (typeof r === 'string') rawLoc = r;
      else if (r) {
        loc = r;
        rawLoc = r.shelfId;
      }
    } else {
      rawLoc = (p.location || '').trim() || (parent?.location || '').trim();
      loc = rawLoc ? parseShelfLocation(rawLoc) : null;
    }
    if (!rawLoc) {
      result.unassigned++;
      continue;
    }
    const shelf = loc ? shelfById.get(loc.shelfId) : undefined;
    if (!loc || !shelf) {
      result.unrecognized[rawLoc] = (result.unrecognized[rawLoc] || 0) + 1;
      continue;
    }
    const faceKeys = shelfFaces(shelf).map(f => f.key as SideKey);
    const side: SideKey = faceKeys.includes(loc.side) ? loc.side : 'X';
    result.placed++;

    const parts = splitSku(p.sku);
    const attrColor = findAttr(p.variantAttributes, isColorKey);
    const attrSize = findAttr(p.variantAttributes, isSizeKey);
    const modelKey = p.parentId ? `P:${p.parentId}` : `S:${parts.modelCode}`;
    const modelCode = p.parentId
      ? String(parent?.sku || '').replace(/^__PARENT__/, '') || parts.modelCode
      : parts.modelCode;
    const modelName = (parent?.name || p.name || '').trim();
    const colorLabel = attrColor || parts.colorCode || (p.parentId ? p.sku : '');
    const colorKey = normalizeVi(colorLabel) || p.sku;
    const sizeLabel = attrSize || parts.sizeCode;
    const qty = Math.max(0, Number(p.stock) || 0);

    if (!buckets.has(shelf.id)) buckets.set(shelf.id, new Map());
    const sides = buckets.get(shelf.id)!;
    if (!sides.has(side)) sides.set(side, new Map());
    const models = sides.get(side)!;
    let model = models.get(modelKey);
    if (!model) {
      model = { key: modelKey, code: modelCode, name: modelName, group: lastSegment(p.categoryPath) || p.categoryId || '', colors: [], total: 0, needCount: 0 };
      models.set(modelKey, model);
    }
    if (!model.image) model.image = p.images?.[0] || parent?.images?.[0] || undefined;
    let color = model.colors.find(c => c.key === colorKey);
    if (!color) {
      color = { key: colorKey, label: colorLabel || '—', hex: colorHexForName(colorLabel), qty: 0, status: 'out', skus: [], sizes: [] };
      model.colors.push(color);
    }
    color.qty += qty;
    color.skus.push(p.sku);
    if (sizeLabel) color.sizes.push({ label: sizeLabel, qty });
  }

  for (const shelf of shelves) {
    const sides = buckets.get(shelf.id);
    const inv: ShelfInventory = { shelf, sides: {} };
    const faceKeys = shelfFaces(shelf).map(f => f.key as SideKey);
    const keys: SideKey[] = [...faceKeys, 'X'];
    for (const key of keys) {
      const models = [...(sides?.get(key)?.values() || [])];
      for (const m of models) {
        m.colors.forEach(c => {
          c.status = stockStatus(c.qty);
          c.sizes.sort((a, b) => a.label.localeCompare(b.label, 'vi', { numeric: true }));
        });
        m.colors.sort((a, b) => a.label.localeCompare(b.label, 'vi'));
        m.total = m.colors.reduce((a, c) => a + c.qty, 0);
        m.needCount = m.colors.filter(c => c.status === 'bad' || c.status === 'out').length;
      }
      models.sort((a, b) => b.needCount - a.needCount || a.code.localeCompare(b.code, 'vi', { numeric: true }));
      // Khu nhiều mặt luôn có đủ các mặt (kể cả trống); X chỉ khi có hàng chưa ghi mặt
      if (key === 'X' && faceKeys.length && !models.length) continue;
      inv.sides[key] = { side: key, models, summary: summarizeSide(models, !!shelf.qtyOnly) };
    }
    result.shelves[shelf.id] = inv;
  }
  return result;
}

/** Gộp tình trạng các mặt kệ (bỏ mặt X trống) — dùng cho danh sách tổng quan. */
export function storeTotals(inv: StoreShelfInventory) {
  let models = 0,
    pairs = 0,
    ma = 0,
    ok = 0,
    need = 0,
    soldOutModels = 0;
  for (const s of Object.values(inv.shelves)) {
    if (s.shelf.qtyOnly) continue;
    for (const side of Object.values(s.sides)) {
      if (!side) continue;
      models += side.summary.models;
      pairs += side.summary.pairs;
      ma += side.summary.ma;
      ok += side.summary.ok;
      need += side.summary.need;
      soldOutModels += side.summary.soldOutModels;
    }
  }
  return { models, pairs, ma, ok, need, soldOutModels, ratio: ma ? ok / ma : 0 };
}


/**
 * Gom hàng theo CÁCH GÁN NHÓM HÀNG VÀO KỆ (Cài đặt › Kệ hàng) thay vì cột "Vị trí".
 * Kệ số n → kệ `K{n}` trên bản vẽ; gán "mặt trước" → mặt A, "mặt sau" → mặt B, "cả hai" → không chia mặt.
 */
export function buildShelfInventoryByAssignments(
  products: POSProduct[],
  shelves: ShelfDef[],
  assignments: ShelfAssignments | null | undefined
): StoreShelfInventory {
  return buildShelfInventory(products, shelves, (p, parent) => {
    const path = p.categoryPath || parent?.categoryPath || '';
    const hit = resolveShelf(path, assignments);
    if (!hit) return null;
    const side: SideKey = hit.face === 'front' ? 'A' : hit.face === 'back' ? 'B' : 'X';
    return { shelfId: shelfIdOfNumber(hit.shelf), side };
  });
}
