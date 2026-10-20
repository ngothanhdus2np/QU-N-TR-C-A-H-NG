import type { AppData } from '../../types';
import { SIDEBAR_SECTIONS, OVERVIEW_TABS } from '../../constants/navigation';
import type { SearchHandoffPage } from './globalSearchHandoff';

export type SearchGroup = 'page' | 'product' | 'customer' | 'supplier' | 'employee' | 'order' | 'import';

export interface SearchItem {
  id: string;
  group: SearchGroup;
  title: string;
  subtitle: string;
  /** Trang mở khi chọn (id như menu: 'goods', 'customers'…) */
  tab: string;
  /** Có từ khóa → trang đích tự lọc theo từ khóa này */
  handoff?: { page: SearchHandoffPage; term: string };
  /** Chuỗi đã bỏ dấu, viết hoa — dùng để so khớp */
  hay: string;
  /** Chuỗi ưu tiên (mã / tên chính) để xếp hạng */
  key: string;
}

export const GROUP_LABEL: Record<SearchGroup, string> = {
  page: 'Trang và chức năng',
  product: 'Hàng hóa',
  customer: 'Khách hàng',
  supplier: 'Nhà cung cấp',
  employee: 'Nhân viên',
  order: 'Đơn hàng',
  import: 'Phiếu nhập',
};
const GROUP_ORDER: SearchGroup[] = ['page', 'product', 'customer', 'supplier', 'employee', 'order', 'import'];
const GROUP_LIMIT: Record<SearchGroup, number> = { page: 5, product: 8, customer: 5, supplier: 5, employee: 5, order: 5, import: 4 };

/** Bỏ dấu tiếng Việt, viết hoa: "Giày bảo hộ" → "GIAY BAO HO". */
export const fold = (s: unknown): string =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();

const cleanSku = (sku?: string) => String(sku ?? '').replace(/^__PARENT__/, '');
const dmy = (iso?: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso ?? ''));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
};
const money = (v: number) => `${Math.round(Number(v) || 0).toLocaleString('vi-VN')}đ`;

const item = (o: Omit<SearchItem, 'hay' | 'key'> & { hay: string[]; key: string }): SearchItem => ({
  ...o,
  hay: fold(o.hay.filter(Boolean).join(' ')),
  key: fold(o.key),
});

/** Danh sách tìm kiếm dựng 1 lần từ dữ liệu app (dựng lại khi dữ liệu đổi). */
export function buildSearchIndex(data: Pick<AppData, 'posProducts' | 'posCustomers' | 'suppliers' | 'employees' | 'posOrders' | 'inventoryTransactions'>): SearchItem[] {
  const out: SearchItem[] = [];

  // Trang & chức năng (menu trái + các trang con của Tổng quan)
  const seen = new Set<string>();
  for (const t of OVERVIEW_TABS) {
    seen.add(t.id);
    out.push(item({ id: `page:${t.id}`, group: 'page', title: t.label, subtitle: 'Tổng quan', tab: t.id, hay: [t.label, 'tong quan'], key: t.label }));
  }
  for (const sec of SIDEBAR_SECTIONS) {
    if ('hidden' in sec && sec.hidden) continue;
    for (const it of sec.items) {
      if (seen.has(it.id)) continue;
      seen.add(it.id);
      out.push(item({ id: `page:${it.id}`, group: 'page', title: it.label, subtitle: sec.title, tab: it.id, hay: [it.label, sec.title], key: it.label }));
    }
  }
  out.push(item({ id: 'page:settings', group: 'page', title: 'Cài đặt', subtitle: 'Hệ thống', tab: 'settings', hay: ['cai dat', 'setting', 'ke hang'], key: 'Cài đặt' }));

  // Hàng hóa: 1 dòng cho mỗi mã cha / mã lẻ; mã con (màu, size) gộp vào để tìm theo SKU, mã vạch.
  const kids = new Map<string, string[]>();
  for (const p of data.posProducts || []) {
    if (p.parentId) {
      const arr = kids.get(p.parentId) ?? [];
      arr.push(p.sku, p.barcode ?? '');
      kids.set(p.parentId, arr);
    }
  }
  for (const p of data.posProducts || []) {
    if (p.parentId || p.status === 'Inactive') continue;
    const code = cleanSku(p.sku);
    const extra = kids.get(p.id) ?? [];
    out.push(
      item({
        id: `product:${p.id}`,
        group: 'product',
        title: p.name || code,
        subtitle: [code, p.salePrice ? money(p.salePrice) : ''].filter(Boolean).join(' · '),
        tab: 'goods',
        handoff: { page: 'goods', term: code || p.name },
        hay: [p.name, code, p.barcode ?? '', ...extra],
        key: code,
      })
    );
  }

  for (const c of data.posCustomers || []) {
    out.push(
      item({ id: `customer:${c.id}`, group: 'customer', title: c.name, subtitle: c.phone || '', tab: 'customers', handoff: { page: 'customers', term: c.phone || c.name }, hay: [c.name, c.phone], key: c.name })
    );
  }
  for (const s of data.suppliers || []) {
    out.push(
      item({ id: `supplier:${s.id}`, group: 'supplier', title: s.name, subtitle: [s.code, s.phone].filter(Boolean).join(' · '), tab: 'suppliers', handoff: { page: 'suppliers', term: s.name }, hay: [s.name, s.code ?? '', s.phone ?? ''], key: s.name })
    );
  }
  for (const e of data.employees || []) {
    out.push(
      item({ id: `employee:${e.id}`, group: 'employee', title: e.name, subtitle: [e.employeeCode, e.position].filter(Boolean).join(' · '), tab: 'staff', hay: [e.name, e.employeeCode ?? '', e.position], key: e.name })
    );
  }
  for (const o of data.posOrders || []) {
    out.push(
      item({ id: `order:${o.id}`, group: 'order', title: o.orderCode || o.id, subtitle: [dmy(o.date), o.customerName, money(o.finalAmount)].filter(Boolean).join(' · '), tab: 'order-invoices', hay: [o.orderCode, o.customerName ?? ''], key: o.orderCode || o.id })
    );
  }
  for (const t of data.inventoryTransactions || []) {
    if (t.type !== 'Import') continue;
    const code = String(t.referenceId || t.id);
    out.push(
      item({ id: `import:${t.id}`, group: 'import', title: code, subtitle: [dmy(t.date), t.supplierName].filter(Boolean).join(' · '), tab: 'goods-purchase', hay: [code, t.supplierName ?? ''], key: code })
    );
  }
  return out;
}

/** Tìm: mọi từ gõ vào đều phải có trong dòng (không phân biệt dấu/hoa thường). Mã/tên bắt đầu bằng từ khóa xếp trước. */
export function searchIndex(index: SearchItem[], query: string): SearchItem[] {
  const q = fold(query);
  if (!q) return [];
  const words = q.split(' ');
  const scored: { it: SearchItem; score: number; order: number }[] = [];
  const counts: Partial<Record<SearchGroup, number>> = {};
  const CAP = 400; // đủ để xếp hạng mà không quét hết khi từ khóa quá ngắn
  for (let i = 0; i < index.length; i++) {
    const it = index[i];
    let ok = true;
    for (const w of words) if (!it.hay.includes(w)) { ok = false; break; }
    if (!ok) continue;
    const n = (counts[it.group] = (counts[it.group] ?? 0) + 1);
    if (n > CAP) continue;
    const score = it.key === q ? 0 : it.key.startsWith(q) ? 1 : it.key.includes(q) ? 2 : 3;
    scored.push({ it, score, order: i });
  }
  scored.sort((a, b) => a.score - b.score || a.order - b.order);
  const taken: Partial<Record<SearchGroup, number>> = {};
  const result: SearchItem[] = [];
  for (const g of GROUP_ORDER) {
    for (const s of scored) {
      if (s.it.group !== g) continue;
      const t = (taken[g] = (taken[g] ?? 0) + 1);
      if (t > GROUP_LIMIT[g]) break;
      result.push(s.it);
    }
  }
  return result;
}
