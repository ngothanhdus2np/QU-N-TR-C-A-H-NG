import { describe, expect, it, beforeEach } from 'vitest';
import express from 'express';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { POSOrder } from '../types';
import { figuresFromOrders } from '../src/lib/todayMetrics';
import type { OrderTotals, RecordTotals, SealRow } from '../src/lib/dataCheck';
import { buildYearCheck, createDataCheckRouter, createSupabaseDataCheckStore, type Caller, type DataCheckStore } from './dataCheck';
import type { SalesFiguresSource } from './salesFigures';

// Trang Kiểm tra số liệu (DATA-CHECK-01). Trọng tâm: (1) chỉ chủ gọi được, (2) số "từ hóa đơn" đúng bằng hàm của trang Tổng quan,
// (3) niêm phong do máy chủ tự tính — không tin số trình duyệt gửi, (4) tháng đã niêm phong mà số đổi thì bị bắt.

const NOW = Date.parse('2026-11-12T05:00:00Z'); // 12:00 ngày 12/11/2026 giờ Việt Nam
const TODAY = '2026-11-12';
const rec = (net: number): RecordTotals => ({ net, revenue: net, returns: 0, formulaGap: 0, days: 30 });
const ord = (net: number, count = 10): OrderTotals => ({ revenue: net, returns: 0, net, orders: count });

function fakeStore(init: { orders?: Record<string, OrderTotals>; records?: Record<string, RecordTotals>; summary?: Record<string, number>; seals?: SealRow[] | null } = {}) {
  const state = {
    orders: { ...(init.orders ?? {}) } as Record<string, OrderTotals>,
    records: { ...(init.records ?? {}) } as Record<string, RecordTotals>,
    summary: { ...(init.summary ?? {}) } as Record<string, number>,
    seals: init.seals === null ? null : [...(init.seals ?? [])],
    audits: [] as { action: string; month: string; caller: Caller }[],
    orderReads: 0,
  };
  const store: DataCheckStore = {
    ordersOfMonth: async month => {
      state.orderReads++;
      return state.orders[month] ?? null;
    },
    recordsOfYear: async year => new Map(Object.entries(state.records).filter(([m]) => m.startsWith(`${year}-`))),
    summaryNetOfMonth: async month => state.summary[month] ?? null,
    listSeals: async year => (state.seals === null ? null : state.seals.filter(s => s.month.startsWith(`${year}-`))),
    saveSeal: async seal => {
      if (state.seals === null) throw new Error('Chưa có bảng niêm phong trong kho dữ liệu (cần chạy migration 049).');
      state.seals = [...state.seals.filter(s => s.month !== seal.month), seal];
    },
    deleteSeal: async month => {
      state.seals = (state.seals ?? []).filter(s => s.month !== month);
    },
    audit: async (action, month, _detail, caller) => {
      state.audits.push({ action, month, caller });
    },
  };
  return { store, state };
}

const requireAuthStub: express.RequestHandler = (req, res, next) => {
  if (req.headers['x-test-auth'] === 'yes') return next();
  res.status(401).json({ error: 'Unauthorized' });
};

async function withApp<T>(store: DataCheckStore, role: string | null, run: (baseUrl: string) => Promise<T>): Promise<T> {
  const app = express();
  app.use(express.json());
  app.use(
    createDataCheckRouter(null as unknown as SupabaseClient, requireAuthStub, store, async () => (role === null ? null : { role, name: 'Du' }), () => NOW)
  );
  const server: Server = await new Promise(resolve => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  try {
    const { port } = server.address() as AddressInfo;
    return await run(`http://127.0.0.1:${port}`);
  } finally {
    server.close();
  }
}
const authed = { 'Content-Type': 'application/json', 'x-test-auth': 'yes' };
const post = (baseUrl: string, path: string, body: unknown) => fetch(`${baseUrl}${path}`, { method: 'POST', headers: authed, body: JSON.stringify(body) });

describe('buildYearCheck', () => {
  it('ghép hóa đơn, bảng theo ngày, bảng tổng và niêm phong cho từng tháng', async () => {
    const { store } = fakeStore({
      orders: { '2026-05': ord(100), '2026-06': ord(200), '2026-11': ord(50) },
      records: { '2026-05': rec(100), '2026-06': rec(190) },
      summary: { '2026-05': 100, '2026-06': 150, '2026-11': 1 },
      seals: [{ month: '2026-05', ordersNet: 100, ordersCount: 10, recordsNet: 100, kiotvietNet: 100, sealedBy: 'Du', sealedAt: '2026-10-01T00:00:00Z' }],
    });
    const y = await buildYearCheck(store, 2026, TODAY);
    expect(y.months).toHaveLength(11);
    expect(y.sealsAvailable).toBe(true);
    const by = new Map(y.months.map(m => [m.month, m]));
    expect(by.get('2026-05')).toMatchObject({ sourcesState: 'match', sealState: 'sealed', summaryDiff: 0 });
    expect(by.get('2026-06')).toMatchObject({ sourcesState: 'mismatch', sourcesDiff: 10, summaryDiff: -50, sealState: 'none' });
    expect(by.get('2026-01')).toMatchObject({ sourcesState: 'none' });
    // Tháng đang chạy: không so với bảng tổng (bảng chưa có hôm qua/hôm nay).
    expect(by.get('2026-11')).toMatchObject({ partial: true, sourcesState: 'only-orders', summaryDiff: null });
    expect(y.summary).toMatchObject({ match: 1, mismatch: 1, oneSource: 1, none: 8, sealed: 1, changed: 0, summaryMismatch: 1 });
  });

  it('chưa có bảng niêm phong → vẫn so sánh được, báo sealsAvailable=false', async () => {
    const { store } = fakeStore({ orders: { '2025-03': ord(1) }, records: { '2025-03': rec(1) }, seals: null });
    const y = await buildYearCheck(store, 2025, TODAY);
    expect(y.sealsAvailable).toBe(false);
    expect(y.months).toHaveLength(12);
    expect(y.months[2].sourcesState).toBe('match');
  });

  it('bảng tổng đọc lỗi không làm hỏng cả trang', async () => {
    const { store } = fakeStore({ orders: { '2025-03': ord(1) } });
    store.summaryNetOfMonth = async () => {
      throw new Error('boom');
    };
    const y = await buildYearCheck(store, 2025, TODAY);
    expect(y.months[2]).toMatchObject({ sourcesState: 'only-orders', summaryDiff: null });
  });
});

describe('số "từ hóa đơn" = đúng hàm của trang Tổng quan', () => {
  const sale = (id: string, date: string, qty: number, price: number, isReturn = false) =>
    ({
      id,
      date,
      status: 'completed',
      isReturn,
      totalAmount: qty * price,
      finalAmount: qty * price,
      discount: 0,
      items: [{ productId: 'a', sku: 'A', quantity: qty, price, total: qty * price, importPrice: 0 }],
    }) as unknown as POSOrder;
  const orders = [
    sale('o1', '2026-06-01T08:00:00+07:00', 2, 100_000),
    sale('o2', '2026-06-30T23:30:00+07:00', 1, 300_000), // phút chót của tháng 6 giờ VN
    sale('r1', '2026-06-15T10:00:00+07:00', 1, 100_000, true),
    sale('o3', '2026-07-01T00:10:00+07:00', 5, 100_000), // đã sang tháng 7
  ];
  const source: SalesFiguresSource = {
    loadProducts: async () => [],
    loadTransactions: async () => [],
    loadOrders: async ({ start, end }) => orders.filter(o => String(o.date).slice(0, 10) >= start && String(o.date).slice(0, 10) <= end),
  };
  const store = createSupabaseDataCheckStore(null as unknown as SupabaseClient, source, null);

  it('tháng 6: khớp figuresFromOrders, không lấy đơn của tháng 7', async () => {
    const got = await store.ordersOfMonth('2026-06');
    const expected = figuresFromOrders(orders, [], undefined, '2026-06-01', '2026-06-30');
    expect(got).toEqual({ revenue: expected.revenue, returns: expected.returns, net: expected.net, orders: expected.orders });
    expect(got).toEqual({ revenue: 500_000, returns: 100_000, net: 400_000, orders: 2 });
  });

  it('tháng không có đơn → null (không phải số 0)', async () => {
    expect(await store.ordersOfMonth('2026-05')).toBeNull();
  });

  it('không có bảng tổng → summary null', async () => {
    expect(await store.summaryNetOfMonth('2026-06')).toBeNull();
  });
});

describe('HTTP — quyền và kiểm tra đầu vào', () => {
  let fx: ReturnType<typeof fakeStore>;
  beforeEach(() => {
    fx = fakeStore({ orders: { '2026-06': ord(410_000_000, 120) }, records: { '2026-06': rec(410_000_000) } });
  });

  it('chưa đăng nhập → 401; thu ngân / quản lý → 403; phiên hỏng → 401', async () => {
    await withApp(fx.store, 'owner', async base => {
      expect((await fetch(`${base}/api/data-check/months`)).status).toBe(401);
    });
    for (const role of ['cashier', 'manager']) {
      await withApp(fx.store, role, async base => {
        expect((await fetch(`${base}/api/data-check/months`, { headers: authed })).status).toBe(403);
        expect((await post(base, '/api/data-check/seal', { month: '2026-06' })).status).toBe(403);
        expect((await post(base, '/api/data-check/unseal', { month: '2026-06' })).status).toBe(403);
      });
    }
    await withApp(fx.store, null, async base => {
      expect((await fetch(`${base}/api/data-check/months`, { headers: authed })).status).toBe(401);
    });
    expect(fx.state.seals).toEqual([]);
  });

  it('chủ: đọc được năm hiện tại (mặc định) và năm cũ; năm sai → 400', async () => {
    await withApp(fx.store, 'owner', async base => {
      const res = await fetch(`${base}/api/data-check/months`, { headers: authed });
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.year).toBe(2026);
      expect(json.months[5]).toMatchObject({ month: '2026-06', sourcesState: 'match' });
      expect((await fetch(`${base}/api/data-check/months?year=2025`, { headers: authed })).status).toBe(200);
      for (const bad of ['2027', '1999', 'abc', '2026.5']) {
        expect((await fetch(`${base}/api/data-check/months?year=${bad}`, { headers: authed })).status).toBe(400);
      }
    });
  });

  it('nhớ kết quả 60 giây; refresh=1 thì tính lại', async () => {
    await withApp(fx.store, 'owner', async base => {
      await fetch(`${base}/api/data-check/months`, { headers: authed });
      const reads = fx.state.orderReads;
      expect((await (await fetch(`${base}/api/data-check/months`, { headers: authed })).json()).cached).toBe(true);
      expect(fx.state.orderReads).toBe(reads);
      expect((await (await fetch(`${base}/api/data-check/months?refresh=1`, { headers: authed })).json()).cached).toBe(false);
      expect(fx.state.orderReads).toBeGreaterThan(reads);
    });
  });

  it('niêm phong: máy chủ tự tính số, bỏ qua số trình duyệt cố gửi kèm; ghi nhật ký', async () => {
    await withApp(fx.store, 'owner', async base => {
      const res = await post(base, '/api/data-check/seal', { month: '2026-06', kiotvietNet: 410_000_000, ordersNet: 1, recordsNet: 2 });
      expect(res.status).toBe(200);
      expect(fx.state.seals).toEqual([
        { month: '2026-06', ordersNet: 410_000_000, ordersCount: 120, recordsNet: 410_000_000, kiotvietNet: 410_000_000, sealedBy: 'Du', sealedAt: new Date(NOW).toISOString() },
      ]);
      expect(fx.state.audits).toEqual([{ action: 'seal', month: '2026-06', caller: { role: 'owner', name: 'Du' } }]);
    });
  });

  it('niêm phong xong, số đổi → lần đọc sau báo "changed" với đúng số trước/sau', async () => {
    await withApp(fx.store, 'owner', async base => {
      await post(base, '/api/data-check/seal', { month: '2026-06' });
      fx.state.orders['2026-06'] = ord(409_000_000, 119); // ai đó xóa 1 đơn 1 triệu
      const json = await (await fetch(`${base}/api/data-check/months`, { headers: authed })).json(); // niêm phong đã xóa bộ nhớ tạm
      const june = json.months[5];
      expect(june.sealState).toBe('changed');
      expect(june.sealChanges).toEqual([
        { field: 'ordersNet', label: 'Doanh thu thuần tính từ hóa đơn', before: 410_000_000, after: 409_000_000, diff: -1_000_000 },
        { field: 'ordersCount', label: 'Số hóa đơn', before: 120, after: 119, diff: -1 },
      ]);
      expect(json.summary.changed).toBe(1);
    });
  });

  it('từ chối niêm phong: tháng đang chạy, tháng tương lai, tháng sai, tháng không có số, số KiotViet vô lý', async () => {
    await withApp(fx.store, 'owner', async base => {
      expect((await post(base, '/api/data-check/seal', { month: '2026-11' })).status).toBe(400);
      expect((await post(base, '/api/data-check/seal', { month: '2026-12' })).status).toBe(400);
      expect((await post(base, '/api/data-check/seal', { month: '2026-13' })).status).toBe(400);
      expect((await post(base, '/api/data-check/seal', { month: '06/2026' })).status).toBe(400);
      expect((await post(base, '/api/data-check/seal', {})).status).toBe(400);
      expect((await post(base, '/api/data-check/seal', { month: '2026-05' })).status).toBe(400); // không có số liệu
      expect((await post(base, '/api/data-check/seal', { month: '2026-06', kiotvietNet: -5 })).status).toBe(400);
      expect((await post(base, '/api/data-check/seal', { month: '2026-06', kiotvietNet: 'abc' })).status).toBe(400);
      expect((await post(base, '/api/data-check/seal', { month: '2026-06', kiotvietNet: 1e12 })).status).toBe(400);
    });
    expect(fx.state.seals).toEqual([]);
  });

  it('không nhập số KiotViet vẫn niêm phong được (kiotvietNet = null)', async () => {
    await withApp(fx.store, 'owner', async base => {
      expect((await post(base, '/api/data-check/seal', { month: '2026-06', kiotvietNet: '' })).status).toBe(200);
      expect(fx.state.seals?.[0].kiotvietNet).toBeNull();
    });
  });

  it('bỏ niêm phong: xóa mốc và ghi nhật ký', async () => {
    await withApp(fx.store, 'owner', async base => {
      await post(base, '/api/data-check/seal', { month: '2026-06' });
      expect((await post(base, '/api/data-check/unseal', { month: '2026-06' })).status).toBe(200);
      expect(fx.state.seals).toEqual([]);
      expect(fx.state.audits.map(a => a.action)).toEqual(['seal', 'unseal']);
      expect((await post(base, '/api/data-check/unseal', { month: 'x' })).status).toBe(400);
    });
  });

  it('chưa chạy migration 049 → niêm phong báo lỗi rõ ràng, không báo thành công giả', async () => {
    const noTable = fakeStore({ orders: { '2026-06': ord(1) }, seals: null });
    await withApp(noTable.store, 'owner', async base => {
      const res = await post(base, '/api/data-check/seal', { month: '2026-06' });
      expect(res.status).toBe(500);
      expect((await res.json()).error).toContain('migration 049');
      const json = await (await fetch(`${base}/api/data-check/months`, { headers: authed })).json();
      expect(json.sealsAvailable).toBe(false);
    });
  });
});
