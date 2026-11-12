import { describe, expect, it } from 'vitest';
import {
  formatMoneyVi,
  planRevenueCompare,
  rangesParam,
  rangeLabel,
  summarizeRevenueCompare,
  vietnamTodayKey,
  type RevenueComparePlan,
} from '../../src/lib/revenueCompare';
import type { SalesFigures } from '../../src/lib/todayMetrics';
import { STAFF_TOOL_NAMES, isOwnerRole } from '../../src/lib/chatPermissions';
import { CFO_TOOLS, buildAgentSystem, toolsForRole } from '../../services/agents/cfoAgent';

// So sánh doanh thu cho khung chat (CHAT-COMPARE-01). Trọng tâm: (1) kỳ chưa hết phải so với CÙNG SỐ NGÀY,
// (2) chênh lệch và % do code tính — đúng dấu, đúng làm tròn, (3) kỳ không có số thì nói rõ, không bịa,
// (4) nhân viên không nhận công cụ về tiền.

const TODAY = '2026-11-12';
const fig = (net: number, extra: Partial<SalesFigures> = {}): SalesFigures => ({
  revenue: net,
  returns: 0,
  net,
  cogs: null,
  profit: null,
  orders: 10,
  ...extra,
});
const asPlan = (r: ReturnType<typeof planRevenueCompare>): RevenueComparePlan => {
  if ('error' in r) throw new Error(r.error);
  return r;
};

describe('planRevenueCompare — dựng kỳ', () => {
  it('tháng đã qua: so trọn tháng với tháng trước và cùng kỳ 3 năm', () => {
    const plan = asPlan(planRevenueCompare({ startDate: '2026-10-01', endDate: '2026-10-31' }, TODAY));
    expect(plan.current).toMatchObject({ start: '2026-10-01', end: '2026-10-31' });
    expect(plan.note).toBeNull();
    expect(plan.compares.map(c => [c.key, c.start, c.end])).toEqual([
      ['prev', '2026-09-01', '2026-09-30'],
      ['ly', '2025-10-01', '2025-10-31'],
      ['ly2', '2024-10-01', '2024-10-31'],
      ['ly3', '2023-10-01', '2023-10-31'],
    ]);
  });

  it('tháng chưa hết: chỉ tính đến hôm nay và cắt kỳ kia cho cùng số ngày', () => {
    const plan = asPlan(planRevenueCompare({ startDate: '2026-11-01', endDate: '2026-11-30' }, TODAY));
    expect(plan.current).toMatchObject({ start: '2026-11-01', end: '2026-11-12' });
    expect(plan.note).toContain('12/11/2026');
    const ly = plan.compares.find(c => c.key === 'ly');
    expect(ly).toMatchObject({ start: '2025-11-01', end: '2025-11-12' });
    const prev = plan.compares.find(c => c.key === 'prev');
    expect(prev).toMatchObject({ start: '2026-10-01', end: '2026-10-12' });
  });

  it('một ngày: so với hôm qua và cùng ngày các năm trước', () => {
    const plan = asPlan(planRevenueCompare({ startDate: TODAY, endDate: TODAY }, TODAY));
    expect(plan.compares[0]).toMatchObject({ key: 'prev', start: '2026-11-11', end: '2026-11-11' });
    expect(plan.compares[1]).toMatchObject({ key: 'ly', start: '2025-11-12', end: '2025-11-12' });
  });

  it('cả năm đang chạy: không có "kỳ liền trước", cùng kỳ cắt đến cùng ngày', () => {
    const plan = asPlan(planRevenueCompare({ startDate: '2026-01-01', endDate: '2026-12-31' }, TODAY));
    expect(plan.compares.map(c => c.key)).toEqual(['ly', 'ly2', 'ly3']);
    expect(plan.compares[0]).toMatchObject({ start: '2025-01-01', end: '2025-11-12' });
  });

  it('kỳ tự chọn để so: giữ nguyên khi kỳ đang hỏi đã trọn, cắt cùng số ngày khi chưa hết', () => {
    const full = asPlan(
      planRevenueCompare({ startDate: '2026-10-01', endDate: '2026-10-31', compareStartDate: '2026-08-01', compareEndDate: '2026-08-31' }, TODAY)
    );
    expect(full.compares).toHaveLength(1);
    expect(full.compares[0]).toMatchObject({ start: '2026-08-01', end: '2026-08-31' });

    const partial = asPlan(
      planRevenueCompare({ startDate: '2026-11-01', endDate: '2026-11-30', compareStartDate: '2026-10-01', compareEndDate: '2026-10-31' }, TODAY)
    );
    expect(partial.compares[0]).toMatchObject({ start: '2026-10-01', end: '2026-10-12' });
  });

  it('tự đảo khi ngày đầu/cuối bị ngược', () => {
    const plan = asPlan(planRevenueCompare({ startDate: '2026-10-31', endDate: '2026-10-01' }, TODAY));
    expect(plan.current).toMatchObject({ start: '2026-10-01', end: '2026-10-31' });
  });

  it('từ chối: thiếu ngày, sai định dạng, kỳ chưa bắt đầu, kỳ quá dài', () => {
    expect(planRevenueCompare({}, TODAY)).toHaveProperty('error');
    expect(planRevenueCompare({ startDate: '01/10/2026', endDate: '2026-10-31' }, TODAY)).toHaveProperty('error');
    expect(planRevenueCompare({ startDate: '2026-12-01', endDate: '2026-12-31' }, TODAY)).toHaveProperty('error');
    expect(planRevenueCompare({ startDate: '2024-01-01', endDate: '2026-10-31' }, TODAY)).toHaveProperty('error');
    expect(planRevenueCompare({ startDate: '2026-10-01', endDate: '2026-10-31', compareStartDate: '2025-10-01' }, TODAY)).toHaveProperty('error');
  });

  it('số kỳ gửi máy chủ không vượt giới hạn 6 của /api/overview/sales-figures', () => {
    const plan = asPlan(planRevenueCompare({ startDate: '2026-11-01', endDate: '2026-11-30' }, TODAY));
    expect(rangesParam(plan).split(',').length).toBeLessThanOrEqual(6);
    expect(rangesParam(plan).startsWith('2026-11-01_2026-11-12,')).toBe(true);
  });
});

describe('summarizeRevenueCompare — chênh lệch và %', () => {
  const plan = asPlan(planRevenueCompare({ startDate: '2026-10-01', endDate: '2026-10-31' }, TODAY));

  it('giảm: đúng dấu, % làm tròn 1 chữ số, câu trả lời viết sẵn', () => {
    const r = summarizeRevenueCompare(plan, [fig(410_000_000), fig(400_000_000), fig(441_000_000), null, null]);
    expect(r.ok).toBe(true);
    const ly = r.comparisons![1];
    expect(ly.net).toMatchObject({ current: 410_000_000, previous: 441_000_000, delta: -31_000_000, pct: -7, direction: 'giảm' });
    expect(ly.net!.sentence).toBe(
      'Doanh thu thuần 01/10 – 31/10/2026: 410,0 triệu, giảm 7% (−31,0 triệu) so với cùng kỳ 2025 (01/10 – 31/10/2025): 441,0 triệu.'
    );
  });

  it('tăng: có dấu + ở số tiền chênh', () => {
    const r = summarizeRevenueCompare(plan, [fig(410_000_000), fig(400_000_000), null, null, null]);
    const prev = r.comparisons![0];
    expect(prev.net).toMatchObject({ delta: 10_000_000, pct: 2.5, direction: 'tăng' });
    expect(prev.net!.sentence).toContain('tăng 2,5% (+10,0 triệu)');
  });

  it('kỳ kia không có số → nói rõ, không có con số nào', () => {
    const r = summarizeRevenueCompare(plan, [fig(410_000_000), fig(400_000_000), null, null, null]);
    const ly = r.comparisons![1];
    expect(ly.hasData).toBe(false);
    expect(ly.net).toBeUndefined();
    expect(ly.sentence).toContain('chưa có số liệu');
  });

  it('kỳ đang hỏi không có số → ok=false kèm lý do', () => {
    const r = summarizeRevenueCompare(plan, [null, fig(400_000_000), fig(441_000_000), null, null]);
    expect(r.ok).toBe(false);
    expect(r.message).toContain('chưa có số liệu');
    expect(r.comparisons).toBeUndefined();
  });

  it('kỳ kia bằng 0 → không chia, vẫn báo số tiền chênh', () => {
    const r = summarizeRevenueCompare(plan, [fig(5_000_000), fig(0, { returns: 1 }), null, null, null]);
    const prev = r.comparisons![0];
    expect(prev.net!.pct).toBeNull();
    expect(prev.net!.sentence).toContain('không tính được %');
  });

  it('bằng nhau → "không đổi"', () => {
    const r = summarizeRevenueCompare(plan, [fig(5_000_000), fig(5_000_000), null, null, null]);
    expect(r.comparisons![0].net).toMatchObject({ delta: 0, direction: 'không đổi' });
  });

  it('lợi nhuận chỉ so khi cả hai kỳ có giá vốn', () => {
    const withProfit = summarizeRevenueCompare(plan, [fig(100, { profit: 40, cogs: 60 }), fig(80, { profit: 20, cogs: 60 }), fig(90), null, null]);
    expect(withProfit.comparisons![0].profit).toMatchObject({ delta: 20, pct: 100, direction: 'tăng' });
    expect(withProfit.comparisons![1].profit).toBeUndefined();
  });

  it('doanh thu chưa trừ trả hàng tách riêng với doanh thu thuần', () => {
    const r = summarizeRevenueCompare(plan, [
      fig(90, { revenue: 100, returns: 10 }),
      fig(80, { revenue: 80 }),
      null,
      null,
      null,
    ]);
    expect(r.comparisons![0].net!.delta).toBe(10);
    expect(r.comparisons![0].revenue!.delta).toBe(20);
    expect(r.current).toMatchObject({ net: 90, revenue: 100, returns: 10 });
  });
});

describe('định dạng', () => {
  it('tiền: tỷ / triệu / đồng, số âm dùng dấu trừ dài', () => {
    expect(formatMoneyVi(1_250_000_000)).toBe('1,25 tỷ');
    expect(formatMoneyVi(410_200_000)).toBe('410,2 triệu');
    expect(formatMoneyVi(-31_000_000)).toBe('−31,0 triệu');
    expect(formatMoneyVi(850_000).replace(/ /g, ' ')).toMatch(/^850[.,]000 đ$/);
  });

  it('nhãn kỳ', () => {
    expect(rangeLabel('2026-11-12', '2026-11-12')).toBe('12/11/2026');
    expect(rangeLabel('2026-11-01', '2026-11-12')).toBe('01/11 – 12/11/2026');
    expect(rangeLabel('2025-12-28', '2026-01-03')).toBe('28/12/2025 – 03/01/2026');
  });

  it('ngày hôm nay theo giờ Việt Nam (23h UTC đã là ngày mới ở VN)', () => {
    expect(vietnamTodayKey(Date.parse('2026-11-12T23:30:00Z'))).toBe('2026-11-13');
    expect(vietnamTodayKey(Date.parse('2026-11-12T10:00:00Z'))).toBe('2026-11-12');
  });
});

describe('phân quyền khung chat', () => {
  it('chỉ "owner" là chủ; thiếu vai trò = không phải chủ', () => {
    expect(isOwnerRole('owner')).toBe(true);
    expect(isOwnerRole('Owner')).toBe(true);
    expect(isOwnerRole('manager')).toBe(false);
    expect(isOwnerRole('cashier')).toBe(false);
    expect(isOwnerRole(undefined)).toBe(false);
  });

  it('chủ nhận đủ công cụ, có compare_revenue', () => {
    expect(toolsForRole('owner')).toHaveLength(CFO_TOOLS.length);
    expect(toolsForRole('owner').map(t => t.name)).toContain('compare_revenue');
  });

  it('nhân viên/quản lý chỉ nhận công cụ tra hàng hóa — không có công cụ nào về tiền', () => {
    for (const role of ['cashier', 'manager', '', undefined]) {
      const names = toolsForRole(role).map(t => t.name).sort();
      expect(names).toEqual([...STAFF_TOOL_NAMES].sort());
    }
  });

  it('lời dặn AI: chủ có quy tắc so sánh; nhân viên có quy tắc từ chối và không có vai CFO', () => {
    const owner = buildAgentSystem('sales', TODAY, 'owner');
    expect(owner).toContain('compare_revenue');
    expect(owner).toContain(`NGÀY HIỆN TẠI: ${TODAY}`);
    const staff = buildAgentSystem('sales', TODAY, 'cashier');
    expect(staff).toContain('chỉ tài khoản chủ cửa hàng xem được');
    expect(staff).not.toContain('compare_revenue');
    expect(staff).not.toContain('Sales Agent');
  });
});

// Nối cả đường đi: khung chat dựng kỳ → máy chủ đọc `ranges=` và tính bằng hàm của trang Tổng quan → ghép thành câu trả lời.
// Khóa lại hai điều: chuỗi `ranges=` do khung chat tạo ra được máy chủ chấp nhận, và số trong câu trả lời đúng bằng số Tổng quan.
describe('khung chat ↔ máy chủ sales-figures', async () => {
  const { computeRangeFigures, parseRanges } = await import('../../routes/salesFigures');
  type Source = Parameters<typeof computeRangeFigures>[0];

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
    }) as unknown as Awaited<ReturnType<Source['loadOrders']>>[number];

  const orders = [
    sale('n1', '2026-11-03T10:00:00+07:00', 4, 500_000), // 2,0 triệu — trong 01–12/11/2026
    sale('n2', '2026-11-10T10:00:00+07:00', 2, 500_000), // 1,0 triệu
    sale('p1', '2025-11-05T10:00:00+07:00', 8, 500_000), // 4,0 triệu — trong 01–12/11/2025
    sale('p2', '2025-11-20T10:00:00+07:00', 20, 500_000), // 10 triệu — SAU ngày 12, không được tính
  ];
  const source: Source = {
    loadProducts: async () => [{ id: 'a', sku: 'A', importPrice: 0 }] as unknown as Awaited<ReturnType<Source['loadProducts']>>,
    loadTransactions: async () => [],
    loadOrders: async ({ start, end }) => orders.filter(o => String(o.date).slice(0, 10) >= start && String(o.date).slice(0, 10) <= end),
  };

  it('tháng chưa hết: so đúng 01–12/11 hai năm, không lấy doanh thu sau ngày 12 của năm trước', async () => {
    const plan = asPlan(planRevenueCompare({ startDate: '2026-11-01', endDate: '2026-11-30' }, TODAY));
    const ranges = parseRanges(rangesParam(plan));
    expect(ranges).not.toBeNull();
    const out = await computeRangeFigures(source, ranges!);
    const result = summarizeRevenueCompare(plan, out.map(r => r.figures));
    expect(result.ok).toBe(true);
    expect(result.current!.net).toBe(3_000_000);
    const ly = result.comparisons!.find(c => c.label.startsWith('Cùng kỳ 2025'))!;
    expect(ly.net).toMatchObject({ previous: 4_000_000, delta: -1_000_000, pct: -25, direction: 'giảm' });
    expect(ly.net!.sentence).toBe(
      'Doanh thu thuần 01/11 – 12/11/2026: 3,0 triệu, giảm 25% (−1,0 triệu) so với cùng kỳ 2025 (01/11 – 12/11/2025): 4,0 triệu.'
    );
    // Tháng 10/2026 và các năm 2024, 2023 không có đơn → nói rõ là chưa có số.
    expect(result.comparisons!.filter(c => !c.hasData).length).toBe(3);
  });
});
