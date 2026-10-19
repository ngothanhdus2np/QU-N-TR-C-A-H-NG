import { describe, expect, it } from 'vitest';
import type {
  AttendanceRecord,
  Employee,
  InventoryTransaction,
  PayrollRecord,
  POSOrder,
  POSProduct,
  SalesRecord,
  Supplier,
  SupplierDebtRecord,
} from '../../types';
import {
  aggregateSuppliers,
  buildCustomerBehavior,
  buildOrderMonthRow,
  buildOrderStats,
  buildPurchaseMonths,
  buildStaffMonths,
  buildStaffRows,
  buildAttendanceDays,
  sumStaffMonths,
  monthsBetween,
  buildSupplierDebts,
  buildSupplierMonthRows,
  defaultStaffMonth,
  rankSuppliers,
  sumPurchasesInRange,
  staffingHints,
  sumOrderStats,
} from '../../src/lib/overviewScreens';

/**
 * 3 màn Tổng quan (BUSINESS-SCREEN-01 màn 3–5). Khoá các quy tắc mà nếu sai chủ cửa hàng sẽ quyết định nhầm:
 * - nợ NCC đúng cách trang Nhà cung cấp tính; "lâu chưa trả" đếm từ lần trả gần nhất (chưa trả → phiếu nợ cũ nhất);
 * - lô bán hết theo NCC không vượt số nhập, NCC ít phiếu không bị xếp hạng;
 * - đơn trả không bị đếm là đơn bán; giờ / thứ đếm đúng;
 * - lương = thực nhận + tạm ứng; % lương / doanh thu không tính khi tháng chưa đủ số bán.
 */

let seq = 0;
const prod = (over: Partial<POSProduct> & { id: string }): POSProduct =>
  ({
    sku: over.id.toUpperCase(),
    name: `Hàng ${over.id}`,
    categoryId: 'c',
    categoryPath: 'DÉP NỮ>>DÉP MỦ NỮ',
    importPrice: 50_000,
    salePrice: 100_000,
    stock: 5,
    minStock: 0,
    unit: 'Đôi',
    status: 'Active',
    ...over,
  }) as POSProduct;

const order = (
  when: string,
  lines: [string, number][],
  over: Partial<POSOrder> = {}
): POSOrder =>
  ({
    id: `o${++seq}`,
    orderCode: `HD${seq}`,
    date: when,
    items: lines.map(([productId, quantity]) => ({
      productId,
      sku: productId.toUpperCase(),
      name: productId,
      quantity,
      price: 100_000,
      discount: 0,
      total: 100_000 * quantity,
    })),
    totalAmount: 0,
    discount: 0,
    finalAmount: 200_000,
    paymentMethod: 'Cash',
    staffId: '',
    pointsEarned: 0,
    status: 'completed',
    ...over,
  }) as POSOrder;

const receipt = (day: string, supplier: string, lines: [string, number][], type: InventoryTransaction['type'] = 'Import') =>
  ({
    id: `t${++seq}`,
    date: `${day}T09:00:00`,
    type,
    supplierId: supplier,
    supplierName: supplier.toUpperCase(),
    items: lines.map(([productId, quantity]) => ({ productId, quantity, price: 100_000 })),
    totalAmount: lines.reduce((s, [, q]) => s + q * 100_000, 0),
    status: 'completed',
  }) as InventoryTransaction;

describe('Nhà cung cấp — tổng hợp tháng', () => {
  const products = [prod({ id: 'a' }), prod({ id: 'b' })];

  it('cộng nhập, trả NCC và lô bán được trong 30 ngày (không vượt số nhập)', () => {
    const txns = [
      receipt('2026-03-05', 's1', [['a', 5]]),
      receipt('2026-03-20', 's1', [['b', 5]]),
      receipt('2026-03-25', 's1', [['b', 1]], 'PurchaseReturn'),
      receipt('2026-04-02', 's1', [['a', 5]]), // tháng sau — không tính
    ];
    const orders = [
      order('2026-03-10T10:00:00', [['a', 3]]),
      order('2026-03-30T10:00:00', [['b', 9]]), // bán vượt số nhập → chỉ tính 5
      order('2026-05-10T10:00:00', [['a', 2]]), // ngoài 30 ngày
    ];
    const [row] = buildSupplierMonthRows(products, orders, txns, '2026-03', '2026-10-01');
    expect(row.receipts).toBe(2);
    expect(row.received_qty).toBe(10);
    expect(row.received_value).toBe(1_000_000);
    expect(row.returned_value).toBe(100_000);
    expect(row.lot_qty).toBe(10);
    expect(row.lot_sold_30d).toBe(8);
    expect(row.lot_complete).toBe(true);
  });

  it('lô chưa đủ 30 ngày thì lot_complete = false', () => {
    const [row] = buildSupplierMonthRows(products, [], [receipt('2026-10-05', 's1', [['a', 5]])], '2026-10', '2026-10-19');
    expect(row.lot_complete).toBe(false);
  });

  it('xếp hạng chỉ NCC đủ phiếu; khớp phiếu theo tên khi thiếu id', () => {
    const suppliers = [{ id: 'S1', name: 'Hưng Bitis' }, { id: 'S2', name: 'Hà Lê' }] as Supplier[];
    const rows = [
      { month: '2026-03', supplier_key: 'name:hưng bitis', supplier_id: null, supplier_name: 'HƯNG BITIS', receipts: 3, received_value: 300, returned_value: 0, lot_qty: 10, lot_sold_30d: 8, lot_complete: true },
      { month: '2026-03', supplier_key: 'id:S2', supplier_id: 'S2', supplier_name: 'HÀ LÊ', receipts: 1, received_value: 100, returned_value: 20, lot_qty: 10, lot_sold_30d: 1, lot_complete: true },
    ];
    const stats = aggregateSuppliers(rows, suppliers, { fromMonth: '2026-01', toMonth: '2026-06', lotFromMonth: '2026-01' });
    const hung = stats.find(s => s.supplierId === 'S1')!;
    const ha = stats.find(s => s.supplierId === 'S2')!;
    expect(hung.name).toBe('Hưng Bitis');
    expect(hung.sellThroughPct).toBe(80);
    expect(ha.purchase).toBe(80);
    expect(ha.sellThroughPct).toBeNull(); // chỉ 1 phiếu
    expect(rankSuppliers(stats).fast.map(s => s.supplierId)).toEqual(['S1']);
  });

  it('tiền nhập trong kỳ từ phiếu: trừ trả NCC, bỏ phiếu nháp; báo chưa đủ phiếu khi kỳ cũ hơn dữ liệu đã tải', () => {
    const txns = [
      receipt('2026-06-02', 's1', [['a', 5]]),
      receipt('2026-06-03', 's1', [['a', 1]], 'PurchaseReturn'),
      { ...receipt('2026-06-04', 's1', [['a', 9]]), status: 'draft' } as InventoryTransaction,
      receipt('2026-05-30', 's1', [['a', 2]]),
    ];
    expect(sumPurchasesInRange(txns, '2026-06-01', '2026-06-30')).toEqual({ total: 400_000, receipts: 1, covered: true });
    expect(sumPurchasesInRange(txns, '2026-01-01', '2026-06-30').covered).toBe(false);
  });

  it('tiền nhập theo tháng trừ trả NCC; giá vốn null khi tháng chưa tính', () => {
    const months = buildPurchaseMonths(
      [{ month: '2026-03', received_value: 500, returned_value: 50 }],
      [{ month: '2026-03', cogs: 300, source: 'app' }, { month: '2026-03', cogs: 999, source: 'kiotviet_xnt' }],
      ['2026-03', '2026-04']
    );
    expect(months).toEqual([
      { month: '2026-03', purchase: 450, cogs: 300 },
      { month: '2026-04', purchase: 0, cogs: null },
    ]);
  });
});

describe('Nhà cung cấp — nợ', () => {
  const suppliers = [{ id: 'S1', name: 'Hưng Bitis' }, { id: 'S2', name: 'Tùng Hà' }, { id: 'S3', name: 'Sỹ Len' }] as Supplier[];
  const debt = (supplierId: string, date: string, type: SupplierDebtRecord['type'], amount: number, supplierName = '') =>
    ({ id: `d${++seq}`, supplierId, supplierName, date, type, amount, description: '' }) as SupplierDebtRecord;

  it('còn nợ = nhập + điều chỉnh − trả − chiết khấu; "lâu chưa trả" > 90 ngày từ lần trả gần nhất', () => {
    const result = buildSupplierDebts(
      suppliers,
      [
        debt('S1', '2026-01-01', 'purchase', 10_000_000),
        debt('S1', '2026-01-31', 'payment', 2_000_000),
        debt('S1', '2026-02-01', 'discount', 500_000),
        debt('S1', '2026-02-02', 'adjustment', 500_000),
        debt('S2', '2026-06-01', 'purchase', 5_000_000),
        debt('S2', '2026-07-09', 'payment', 1_000_000),
        debt('', '2026-03-01', 'purchase', 3_000_000, 'sỹ len'), // khớp theo tên
        debt('S3', '2026-03-02', 'payment', 3_000_000), // hết nợ → không hiện
      ],
      '2026-07-10'
    );
    expect(result.count).toBe(2);
    expect(result.lines[0]).toMatchObject({ supplierId: 'S1', debt: 8_000_000, lastPayment: '2026-01-31', overdue: true });
    expect(result.lines[1]).toMatchObject({ supplierId: 'S2', debt: 4_000_000, overdue: false });
    expect(result.overdueTotal).toBe(8_000_000);
    expect(result.oldestSince).toBe('2026-01-31');
  });

  it('chưa trả lần nào → đếm từ phiếu nợ cũ nhất', () => {
    const result = buildSupplierDebts(suppliers, [debt('S2', '2026-01-01', 'purchase', 1_000_000)], '2026-07-10');
    expect(result.lines[0]).toMatchObject({ lastPayment: null, since: '2026-01-01', overdue: true });
  });
});

describe('Khách hàng — hành vi mua', () => {
  const products = [prod({ id: 'a' }), prod({ id: 'b', categoryPath: 'GIÀY>>SANDAL' })];

  it('đơn trả không tính là đơn bán; đếm giờ, thứ, đôi, khách, người bán', () => {
    const orders = [
      order('2026-06-07T18:30:00', [['a', 2]], { customerId: 'c1', staffId: 'nv1' }), // CN 18h
      order('2026-06-08T09:10:00', [['b', 1]], { finalAmount: 100_000 }), // T2 9h
      order('2026-06-08T18:05:00', [['a', 1]], { status: 'cancelled' }), // hủy → bỏ
      order('2026-06-09T10:00:00', [['a', 1]], { isReturn: true, finalAmount: 100_000 }),
      order('2026-07-01T10:00:00', [['a', 1]]), // ngoài tháng
    ];
    const row = buildOrderMonthRow(orders, products, '2026-06');
    expect(row.orders).toBe(2);
    expect(row.revenue).toBe(300_000);
    expect(row.pairs).toBe(3);
    expect(row.return_orders).toBe(1);
    expect(row.with_customer).toBe(1);
    expect(row.with_staff).toBe(1);
    expect(row.by_hour[18]).toBe(1);
    expect(row.by_hour[9]).toBe(1);
    expect(row.by_weekday[0]).toBe(1);
    expect(row.by_weekday[1]).toBe(1);
    expect(row.groups['DÉP NỮ>>DÉP MỦ NỮ']).toEqual({ sold: 2, returned: 1 });
  });

  it('cộng nhiều tháng; khung cao điểm 5 giờ liền; nhóm trả nhiều cần đủ số bán', () => {
    const hours = Array(24).fill(0);
    [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22].forEach(h => (hours[h] = 10));
    [17, 18, 19, 20, 21].forEach(h => (hours[h] = 100));
    hours[13] = 2;
    const stats = sumOrderStats([
      { orders: 300, revenue: 60_000_000, pairs: 540, return_orders: 6, by_hour: hours, by_weekday: [50, 40, 40, 40, 40, 40, 50], groups: { X: { sold: 100, returned: 10 }, Y: { sold: 10, returned: 5 } } },
      { orders: 362, revenue: 0, pairs: 0, by_hour: Array(24).fill(0), by_weekday: Array(7).fill(0) },
    ]);
    expect(stats.orders).toBe(662);
    const b = buildCustomerBehavior(stats);
    expect(b.peak).toMatchObject({ from: 17, to: 21 });
    expect(b.hours.find(h => h.hour === 13)!.quiet).toBe(true);
    expect(b.busiestWeekdays).toContain(0);
    expect(b.returnGroups.map(g => g.group)).toEqual(['X']); // Y bán < 30 đôi
    const hints = staffingHints(b);
    expect(hints.find(h => h.kind === 'peak')).toEqual({ from: 17, to: 21, kind: 'peak' });
  });

  it('kỳ không có đơn → các tỉ lệ là null', () => {
    const b = buildCustomerBehavior(buildOrderStats([], products, '2026-10-01', '2026-10-31'));
    expect(b.avgOrder).toBeNull();
    expect(b.peak).toBeNull();
  });
});

describe('Nhân viên', () => {
  const payroll = (employeeId: string, month: string, netPay: number, advance: number) =>
    ({ id: `p${++seq}`, employeeId, employeeName: 'NV', month, netPay, advance }) as PayrollRecord;
  const sale = (employeeId: string, date: string, salesAmount: number) =>
    ({ id: `s${++seq}`, employeeId, date, salesAmount }) as SalesRecord;

  it('lương = thực nhận + tạm ứng; % doanh thu chỉ khi tháng đủ số bán', () => {
    const daily = new Map([
      ['2026-06-15', 200_000_000],
      ['2026-07-05', 80_000_000],
    ]);
    const [june, july] = buildStaffMonths({
      months: ['2026-06', '2026-07'],
      payroll: [payroll('a', '2026-06', 6_000_000, 2_000_000), payroll('a', '2026-07', 7_000_000, 0)],
      sales: [sale('a', '2026-06-10', 80_000_000), sale('a', '2026-07-02', 30_000_000)],
      dailyRevenue: daily,
      latestDay: '2026-07-10',
    });
    expect(june.payroll).toBe(8_000_000);
    expect(june.payrollPct).toBe(4);
    expect(june.staffSalesPct).toBe(40);
    expect(june.salesPerSalary).toBe(10);
    expect(july.revenueComplete).toBe(false);
    expect(july.payrollPct).toBeNull();
  });

  it('tháng mặc định = tháng có lương và đủ số bán gần nhất', () => {
    const rows = [payroll('a', '2026-06', 1, 0), payroll('a', '2026-07', 1, 0)];
    expect(defaultStaffMonth(rows, '2026-07-10', '2026-10')).toBe('2026-06');
    expect(defaultStaffMonth([], '', '2026-10')).toBe('2026-10');
  });

  it('từng nhân viên trong kỳ: ngày công, doanh số, tạm ứng theo ngày; lương cộng các tháng; lịch chấm công', () => {
    const employees = [
      { id: 'a', name: 'An', joinDate: '2025-01-01' },
      { id: 'b', name: 'Bình', joinDate: '2025-01-01', resignedDate: '2026-01-31' },
    ] as Employee[];
    const att = (date: string, status: AttendanceRecord['status']) =>
      ({ id: `a${++seq}`, employeeId: 'a', date, status, hours: 8 }) as AttendanceRecord;
    const attendance = [att('2026-06-01', 'Present'), att('2026-06-02', 'AuthorizedLeave'), att('2026-06-03', 'Holiday'), att('2026-06-20', 'Present')];
    const base = {
      employees,
      payroll: [payroll('a', '2026-06', 6_000_000, 1_000_000), payroll('a', '2026-05', 5_000_000, 0)],
      attendance,
      sales: [sale('a', '2026-06-01', 5_000_000), sale('a', '2026-06-20', 1_000_000)],
      advances: [{ id: 'x', employeeId: 'a', date: '2026-06-05', amount: 1_000_000 }],
      shortages: [{ id: 'y', employeeId: 'a', date: '2026-06-06', amount: 50_000 }],
    };
    const [row, ...rest] = buildStaffRows({ ...base, fromKey: '2026-06-01', toKey: '2026-06-30', payrollMonths: ['2026-06'] });
    expect(rest).toHaveLength(0); // Bình nghỉ từ tháng 1
    expect(row).toMatchObject({ name: 'An', workDays: 3, sales: 6_000_000, salaryCost: 7_000_000, netPay: 6_000_000, advance: 1_000_000, shortage: 50_000 });
    // Tuần 01–07/06: chỉ tính ngày trong tuần; lương vẫn là cả tháng 6.
    const [week] = buildStaffRows({ ...base, fromKey: '2026-06-01', toKey: '2026-06-07', payrollMonths: ['2026-06'] });
    expect(week).toMatchObject({ workDays: 2, sales: 5_000_000, salaryCost: 7_000_000 });
    // 2 tháng: lương cộng 2 tháng.
    const [two] = buildStaffRows({ ...base, fromKey: '2026-05-01', toKey: '2026-06-30', payrollMonths: ['2026-05', '2026-06'] });
    expect(two.salaryCost).toBe(12_000_000);
    const days = buildAttendanceDays(attendance, 'a', '2026-06');
    expect(days).toHaveLength(30);
    expect(days.slice(0, 4).map(d => d.mark)).toEqual(['work', 'leave', 'work', 'none']);
  });

  it('cộng nhiều tháng lương; % doanh thu chỉ khi mọi tháng đủ số bán', () => {
    const months = buildStaffMonths({
      months: ['2026-05', '2026-06', '2026-07'],
      payroll: [payroll('a', '2026-05', 5_000_000, 0), payroll('a', '2026-06', 5_000_000, 0)],
      sales: [sale('a', '2026-05-10', 50_000_000), sale('a', '2026-06-10', 50_000_000)],
      dailyRevenue: new Map([['2026-05-10', 100_000_000], ['2026-06-10', 150_000_000]]),
      latestDay: '2026-07-10',
    });
    const sum = sumStaffMonths(months);
    expect(sum.months).toEqual(['2026-05', '2026-06']);
    expect(sum.payroll).toBe(10_000_000);
    expect(sum.payrollPct).toBe(4);
    expect(sum.salesPerSalary).toBe(10);
    expect(monthsBetween('2025-12-15', '2026-02-01')).toEqual(['2025-12', '2026-01', '2026-02']);
  });
});
