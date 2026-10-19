import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  ChevronRight,
  CloudOff,
  Download,
  Hourglass,
  Package,
  Receipt,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import type { AppData } from '../../types';
import { addDays, dateKey, greetingFor } from '../../src/lib/overviewMetrics';
import { addDaysKey, monthPeriod } from '../../src/lib/periods';
import { buildBusinessSummary } from '../../src/lib/businessMetrics';
import { INVENTORY_RULES, buildInventorySnapshot, buildShelfMapTiles, leafOfPath } from '../../src/lib/inventoryMetrics';
import {
  buildOrderStats,
  buildPurchaseMonths,
  buildStaffMonths,
  buildSupplierDebts,
  defaultStaffMonth,
  monthLabel,
  monthsEndingAt,
  shiftMonth,
  sumOrderStats,
  type OrderStats,
  type SupplierMonthInput,
} from '../../src/lib/overviewScreens';
import {
  buildAreas,
  buildDecisions,
  buildRevenueBars,
  type AreaStatus,
  type Decision,
  type HomeInput,
  type RevenueBars,
} from '../../src/lib/homeOverview';
import { POS_ORDER_BOOTSTRAP_DAYS } from '../../services/apiService';
import { PURCHASE_PREFILL_KEY, type PurchasePrefillLine } from '../../constants/navigation';
import { C, SCREEN_BG, SHELF_STATUS_COLOR, dmy, pct, tr, trUnit } from '../dashboard-ui/theme';
import { Legend } from '../dashboard-ui/BarColumns';
import { BigNumber, Panel } from '../dashboard-ui/components';
import { PeriodBar, useSharedPeriod } from '../dashboard-ui/PeriodBar';
import { useAuthedJson, useOrdersRange, useSalesAnchor } from '../dashboard-ui/hooks';
import { CardSkeleton } from '../shared/ui/Skeleton';

/**
 * Trang Tổng quan = nơi gom SỐ QUAN TRỌNG + VIỆC CẦN LÀM của mọi trang con (user chốt danh sách 19/10/2026).
 * Hàng 1: 6 số chính (doanh thu + tiến độ, lãi gộp, lãi ròng / hòa vốn, tiền trong hàng, nợ NCC).
 * Hàng 2: việc cần anh quyết định (xếp gấp → số tiền) + sức khỏe 4 mảng.
 * Đổi chiều cao phần tiêu đề → đo lại phần căn thẳng menu trái (index.css, "Căn thẳng hàng trên máy tính").
 * Không tự tính lại: dùng đúng hàm của từng trang con (Kinh doanh, Tồn kho, Mua hàng, Nhân viên, Khách hàng)
 * để số ở đây khớp số ở trang con. Quy tắc việc / màu: src/lib/homeOverview.ts (có test), FORMULAS.md mục 20.
 * Doanh thu, lãi, khách hàng theo KỲ DÙNG CHUNG; tồn kho, nợ là số HIỆN TẠI.
 */

interface Props {
  data: AppData;
  isLoading?: boolean;
  offlinePendingCount?: number;
  onNavigate: (tabId: string) => void;
}

const ICONS: Record<Decision['icon'], React.ElementType> = {
  debt: Wallet,
  stock: Package,
  slow: Hourglass,
  buy: TrendingUp,
  sales: BarChart3,
  expense: Receipt,
  staff: Users,
  data: Download,
  sync: CloudOff,
};
const TONE_COLORS: Record<Decision['tone'], { bg: string; fg: string }> = {
  bad: { bg: C.redSoft, fg: C.redText },
  warn: { bg: C.amberSoft, fg: C.amberText },
  info: { bg: C.periSoft, fg: C.periText },
  neutral: { bg: C.track, fg: C.text2 },
};
const AREA_COLOR: Record<AreaStatus, string> = { ok: C.lime, watch: '#8E9CF2', act: C.red, unknown: '#D5D8E2' };
const AREA_LABEL: Record<AreaStatus, string> = { ok: 'Ổn', watch: 'Cần xem', act: 'Cần xử lý', unknown: 'Chưa đủ số' };

/** Số tiền → { value, unit } để vẽ số lớn ("3,18" "tỷ" / "549" "triệu"). */
const big = (v: number) =>
  Math.abs(v) >= 1e9
    ? { value: (v / 1e9).toLocaleString('vi-VN', { maximumFractionDigits: 2 }), unit: 'tỷ' }
    : { value: tr(v), unit: 'triệu' };

/** Giá trị 1 hóa đơn: dưới 1 triệu ghi "164 nghìn", từ 1 triệu ghi "1,2 tr" (giống mảng Khách hàng). */
const avgText = (v: number) => (v >= 1e6 ? trUnit(v) : `${Math.round(v / 1000).toLocaleString('vi-VN')} nghìn`);

/** Ô số chính: cả ô bấm được, mở trang con. */
const KpiTile: React.FC<{ title: string; onOpen: () => void; children: React.ReactNode }> = ({ title, onOpen, children }) => (
  <button type="button" onClick={onOpen} className="group min-w-0 rounded-none p-0 text-left" style={{ all: 'unset', cursor: 'pointer', display: 'flex', minWidth: 0 }}>
    <Panel className="relative flex w-full min-w-0 flex-col gap-1.5 px-5 xl:px-4 py-[18px] transition group-hover:-translate-y-0.5">
      {/* Mũi tên nằm đè góc phải (không chiếm chỗ) để 6 ô hẹp vẫn đủ chỗ cho tên ô. */}
      <div className="text-sm" style={{ color: C.muted }}>
        <span className="block truncate" title={title}>
          {title}
        </span>
        <ChevronRight className="absolute right-3 top-[18px] h-4 w-4 opacity-0 transition group-hover:opacity-60" aria-hidden="true" />
      </div>
      {children}
    </Panel>
  </button>
);


/**
 * Cột doanh thu: cột đậm = kỳ đang xem, cột nhạt phía sau = cùng kỳ năm trước, vạch đỏ đứt = mức cần mỗi cột
 * để đạt mục tiêu. Đưa chuột vào cột → số của ngày / tháng đó.
 */
const RevenueChart: React.FC<{ bars: RevenueBars }> = ({ bars }) => {
  const max = Math.max(1, ...bars.bars.flatMap(b => [b.current ?? 0, b.lastYear ?? 0]), bars.targetPerBar ?? 0);
  const many = bars.bars.length > 16;
  const showLabel = (i: number, label: string) =>
    !many || i === 0 || (bars.unit === 'day' && Number(label) % 5 === 0);
  const unitText = bars.unit === 'day' ? 'Ngày' : '';
  const cols = { gridTemplateColumns: `repeat(${bars.bars.length}, minmax(0, 1fr))` };
  return (
    <div className="flex min-h-[220px] flex-1 flex-col">
      <div className="relative grid flex-1 items-end gap-[3px] border-b" style={{ ...cols, borderColor: '#E3E6EE' }}>
        {bars.targetPerBar !== null && (
          <div
            className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-dashed"
            style={{ bottom: `${(bars.targetPerBar / max) * 100}%`, borderColor: C.red, opacity: 0.55 }}
            aria-hidden="true"
          />
        )}
        {bars.bars.map(b => (
          <div
            key={b.key}
            role="img"
            aria-label={`${unitText} ${b.label}: ${b.current === null ? 'chưa có số' : `${tr(b.current)} triệu`}${
              b.lastYear !== null ? `, năm trước ${tr(b.lastYear)} triệu` : ''
            }`}
            title={`${unitText ? `${unitText} ` : ''}${b.label}: ${b.current === null ? 'chưa có số' : trUnit(b.current)}${
              b.lastYear !== null ? ` · năm trước ${trUnit(b.lastYear)}` : ''
            }`}
            className="relative flex h-full items-end justify-center"
          >
            {b.lastYear !== null && (
              <div
                className="absolute bottom-0 left-[8%] right-[8%] rounded-t"
                style={{ height: `${(b.lastYear / max) * 100}%`, background: C.periLight, opacity: 0.75 }}
              />
            )}
            {b.current !== null && (
              <div
                className="relative w-[52%] rounded-t"
                style={{ height: `${Math.max(b.current > 0 ? 1 : 0, (b.current / max) * 100)}%`, background: C.navy }}
              />
            )}
          </div>
        ))}
      </div>
      <div className="mt-1.5 grid gap-[3px] text-center text-[11px]" style={{ ...cols, color: C.muted }} aria-hidden="true">
        {bars.bars.map((b, i) => (
          <span key={b.key} className="overflow-visible whitespace-nowrap">
            {showLabel(i, b.label) ? b.label : ''}
          </span>
        ))}
      </div>
    </div>
  );
};

const Sub: React.FC<{ color?: string; children: React.ReactNode }> = ({ color, children }) => (
  <div className="mt-auto text-[12.5px] leading-snug" style={{ color: color ?? C.muted }}>
    {children}
  </div>
);

const OwnerOverview: React.FC<Props> = ({ data, isLoading = false, offlinePendingCount = 0, onNavigate }) => {
  const products = useMemo(() => data.posProducts || [], [data.posProducts]);
  const loadedOrders = useMemo(() => data.posOrders || [], [data.posOrders]);
  const revenueRecords = useMemo(() => data.revenue || [], [data.revenue]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const now = useMemo(() => new Date(), [loadedOrders, revenueRecords]);
  const todayKey = dateKey(now);
  const bootstrapStart = dateKey(addDays(now, -(POS_ORDER_BOOTSTRAP_DAYS - 1)));
  const { dailyRevenue, latestDay, stale, anchorDay } = useSalesAnchor(revenueRecords, loadedOrders, todayKey);
  const { period, pick } = useSharedPeriod(todayKey);

  /* ---- Kinh doanh: đúng hàm của màn Kinh doanh ---- */
  const periodTo = period.end < todayKey ? period.end : todayKey;
  const periodOrders = useOrdersRange(period.start, periodTo, loadedOrders, bootstrapStart);
  const summary = useMemo(
    () =>
      buildBusinessSummary({
        period,
        now,
        revenueRecords,
        orders: periodOrders.orders,
        ordersCoverPeriod: periodOrders.complete,
        products,
        inventoryTransactions: data.inventoryTransactions,
        expenses: data.expenses,
        targets: data.monthlyTargets || {},
      }),
    [period, now, revenueRecords, periodOrders.orders, periodOrders.complete, products, data.inventoryTransactions, data.expenses, data.monthlyTargets]
  );

  /* ---- Tồn kho: đúng ảnh chụp của màn Tồn kho (đơn 120 ngày trước mốc) ---- */
  const invFrom = addDaysKey(anchorDay, -(INVENTORY_RULES.sellThroughDays + INVENTORY_RULES.sellThroughLookbackDays - 1));
  const invOrders = useOrdersRange(invFrom, anchorDay, loadedOrders, bootstrapStart);
  const snap = useMemo(
    () =>
      products.length && invOrders.complete
        ? buildInventorySnapshot({
            products,
            orders: invOrders.orders,
            inventoryTransactions: data.inventoryTransactions,
            assignments: data.shelfAssignments,
            anchorDay,
          })
        : null,
    [products, invOrders.orders, invOrders.complete, data.inventoryTransactions, data.shelfAssignments, anchorDay]
  );

  /* ---- Bảng tính sẵn máy chủ ---- */
  const supplierRes = useAuthedJson<{ rows: SupplierMonthInput[] }>('/api/overview/suppliers?months=13');
  const invRes = useAuthedJson<{ monthGroups?: { month: string; cogs: number; source?: string }[] }>('/api/inventory/summary?months=13');
  const ordersRes = useAuthedJson<{ rows: (Partial<OrderStats> & { month: string })[] }>('/api/overview/orders?months=36');

  // Số hóa đơn / đơn trả của kỳ — dùng chung cho ô "Số hóa đơn" và mảng Khách hàng (giống trang Khách hàng).
  const orderStats: OrderStats = useMemo(
    () =>
      periodOrders.complete
        ? buildOrderStats(periodOrders.orders, products, period.start, periodTo)
        : sumOrderStats((ordersRes.data?.rows ?? []).filter(r => r.month >= period.start.slice(0, 7) && r.month <= periodTo.slice(0, 7))),
    [periodOrders.complete, periodOrders.orders, products, period.start, periodTo, ordersRes.data]
  );

  const input: HomeInput = useMemo(() => {
    const debts = buildSupplierDebts(data.suppliers || [], data.supplierDebts || [], anchorDay);

    // Nhập so với bán ra: 3 tháng trọn gần nhất trước tháng mốc (giống trang Mua hàng & NCC).
    const cmpMonths = monthsEndingAt(shiftMonth(anchorDay.slice(0, 7), -1), 3);
    const cmp = buildPurchaseMonths(supplierRes.data?.rows ?? [], invRes.data?.monthGroups ?? [], cmpMonths);
    const overBuy =
      (supplierRes.data?.rows?.length ?? 0) > 0 && cmp.every(x => x.cogs !== null)
        ? {
            purchase: cmp.reduce((s, x) => s + x.purchase, 0),
            cogs: cmp.reduce((s, x) => s + (x.cogs ?? 0), 0),
            label: `T${Number(cmpMonths[0].slice(5, 7))}–T${Number(cmpMonths[2].slice(5, 7))}`,
          }
        : null;

    // Nhân viên: tháng gần nhất có bảng lương và đủ số bán (giống trang Nhân viên khi kỳ chưa có lương).
    const staffMonth = defaultStaffMonth(data.payroll || [], latestDay, '');
    const staffRow = staffMonth
      ? buildStaffMonths({ months: [staffMonth], payroll: data.payroll || [], sales: data.sales || [], dailyRevenue, latestDay })[0]
      : null;
    const shortages = (data.shortages || []).filter(x => String(x.date || '').startsWith(staffMonth));
    const shortageBy = new Map<string, number>();
    shortages.forEach(x => shortageBy.set(x.employeeName || x.employeeId, (shortageBy.get(x.employeeName || x.employeeId) ?? 0) + 1));
    const topShortage = [...shortageBy.entries()].sort((a, b) => b[1] - a[1])[0];

    // Khách hàng: theo kỳ đang xem — đơn trực tiếp khi đủ, không thì cộng bảng tháng (giống trang Khách hàng).
    const stats = orderStats;
    const customers =
      stats.orders > 0
        ? {
            label: period.label.toLowerCase(),
            returnPct: (stats.return_orders / stats.orders) * 100,
            phonePct: (stats.with_customer / stats.orders) * 100,
            avgOrder: stats.revenue / stats.orders,
            staffPct: (stats.with_staff / stats.orders) * 100,
          }
        : null;

    const groupCount = new Map<string, number>();
    snap?.reorder.forEach(r => groupCount.set(r.group, (groupCount.get(r.group) ?? 0) + 1));
    const topGroup = [...groupCount.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];

    return {
      todayKey,
      latestDay,
      debts,
      inventory: snap
        ? {
            reorder: snap.reorder,
            slowCount: snap.slow.count,
            slowCapital: snap.slow.capital,
            slowSharePct: snap.slow.sharePct,
            fullPct: snap.size.fullPct,
            broken: snap.size.broken,
            stockCost: snap.stockCost,
            topBrokenGroup: topGroup ? leafOfPath(topGroup) : null,
          }
        : null,
      overBuy,
      // Việc "doanh thu chậm" chỉ khi kỳ đang chạy và có mục tiêu (đúng trạng thái của màn Kinh doanh).
      sales:
        summary.isCurrent && !stale && summary.target && summary.cutoff
          ? {
              label: period.label.toLowerCase(),
              revenue: summary.revenue,
              target: summary.target.revenue,
              elapsedRatio: summary.timeProgressPct / 100,
            }
          : null,
      expensesThisMonth: (data.expenses || []).filter(e => String(e.date || '').startsWith(todayKey.slice(0, 7))).length,
      staff: staffRow
        ? { label: monthLabel(staffMonth), payrollPct: staffRow.payrollPct, shortages: shortages.length, topShortageName: topShortage?.[0] }
        : null,
      customers,
      offlinePendingCount,
    };
  }, [
    data.suppliers,
    data.supplierDebts,
    data.payroll,
    data.sales,
    data.shortages,
    data.expenses,
    anchorDay,
    supplierRes.data,
    invRes.data,
    orderStats,
    latestDay,
    dailyRevenue,
    periodOrders.complete,
    periodOrders.orders,
    products,
    period,
    periodTo,
    snap,
    summary,
    todayKey,
    stale,
    offlinePendingCount,
  ]);

  const decisions = useMemo(() => buildDecisions(input), [input]);
  const bars = useMemo(
    () =>
      buildRevenueBars({
        period,
        dailyRevenue,
        // Ngày cuối có số: không quá hôm nay, không quá ngày cuối có số liệu bán hàng.
        cutoff: [todayKey, latestDay || todayKey].sort()[0],
        targetRevenue: summary.target?.revenue ?? null,
      }),
    [period, dailyRevenue, todayKey, latestDay, summary.target]
  );
  const shelfTiles = useMemo(() => (snap ? buildShelfMapTiles(snap) : []), [snap]);
  const areas = useMemo(() => buildAreas(input).filter(a => a.id !== 'business'), [input]);

  if (isLoading) {
    return (
      <div className="grid gap-4 p-4 md:grid-cols-2 xl:grid-cols-6">
        {Array.from({ length: 10 }).map((_, i) => (
          <CardSkeleton key={i} />
        ))}
      </div>
    );
  }

  const act = (d: Decision) => {
    if (d.id === 'reorder' && snap && snap.reorder.length) {
      const lines: PurchasePrefillLine[] = snap.reorder.map(r => ({ productId: r.key, quantity: r.suggest }));
      try {
        sessionStorage.setItem(PURCHASE_PREFILL_KEY, JSON.stringify(lines));
        onNavigate('goods-purchase');
        return;
      } catch {
        /* chặn lưu tạm → mở màn Tồn kho */
      }
    }
    onNavigate(d.target);
  };

  /* ---- Dòng phụ dưới tiêu đề ---- */
  const periodHasNoData = Boolean(latestDay && latestDay < period.start);
  const latestMonth = latestDay ? monthPeriod(Number(latestDay.slice(0, 4)), Number(latestDay.slice(5, 7))) : null;
  const statusText = periodHasNoData
    ? 'chưa có số liệu bán hàng'
    : summary.isCurrent && summary.cutoff === todayKey
      ? `đã qua ${summary.elapsedDays}/${summary.totalDays} ngày`
      : summary.cutoff && summary.cutoff < period.end
        ? `số liệu đến ${dmy(summary.cutoff)}`
        : '';

  const revenue = big(summary.revenue);
  const okCount = areas.filter(a => a.status === 'ok').length;

  return (
    <div className="min-h-full px-4 py-5 md:px-6 lg:px-8" style={{ background: SCREEN_BG, color: C.navy }}>
      <div className="mx-auto flex max-w-[1400px] flex-col gap-4">
        {/* ---------- Tiêu đề ---------- */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className="m-0 text-[30px] font-light leading-tight tracking-tight md:text-[38px]">{greetingFor(now)}</h1>
            <p className="m-0 mt-1 text-sm" style={{ color: C.muted }}>
              <strong className="font-semibold" style={{ color: C.navy }}>
                {period.label}
              </strong>
              {statusText && ` · ${statusText}`}
              {stale && periodHasNoData && latestMonth && (
                <>
                  {' · '}
                  <button
                    type="button"
                    onClick={() => pick(latestMonth.start, latestMonth.end)}
                    className="font-semibold underline underline-offset-2"
                    style={{ color: C.periText }}
                  >
                    Xem {latestMonth.label.toLowerCase()}
                  </button>
                </>
              )}
            </p>
          </div>
          <PeriodBar todayKey={todayKey} />
        </div>

        {/* ---------- Hàng 1: 6 số chính ---------- */}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          {/* 1. Doanh thu + tiến độ */}
          <KpiTile title="Doanh thu" onOpen={() => onNavigate('business')}>
            <BigNumber value={revenue.value} unit={revenue.unit} />
            {periodHasNoData ? (
              <Sub>Số liệu bán hàng đang dừng ở {dmy(latestDay).slice(0, 5)}</Sub>
            ) : summary.target && summary.targetProgressPct !== null ? (
              <>
                <div className="relative mt-1 h-2 rounded-full" style={{ background: C.track }}>
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.min(100, summary.targetProgressPct)}%`,
                      background: summary.pace === 'behind' ? C.red : C.lime,
                    }}
                  />
                  {summary.isCurrent && (
                    <div
                      className="absolute -top-[3px] h-[14px] w-0.5"
                      style={{ left: `${Math.min(100, summary.timeProgressPct)}%`, background: C.navy }}
                      title={`Thời gian đã qua ${pct(summary.timeProgressPct, 0)}`}
                    />
                  )}
                </div>
                <Sub color={summary.pace === 'behind' ? C.redText : undefined}>
                  Đạt {pct(summary.targetProgressPct, 0)} mục tiêu
                  {summary.neededPerDay !== null && summary.neededPerDay > 0 ? ` · cần ${trUnit(summary.neededPerDay)}/ngày` : ''}
                </Sub>
              </>
            ) : (
              <Sub>Chưa có mục tiêu cho kỳ này</Sub>
            )}
          </KpiTile>

          {/* 2. Lãi gộp */}
          <KpiTile title="Lãi gộp" onOpen={() => onNavigate('business')}>
            {summary.profit.available ? (
              <>
                <BigNumber {...big(summary.profit.grossProfit)} />
                <Sub>Biên lãi gộp {pct(summary.profit.marginPct, 1)}</Sub>
              </>
            ) : (
              <Sub>{periodOrders.loading ? 'Đang tải đơn của kỳ…' : periodHasNoData ? 'Chưa có đơn bán của kỳ này' : 'Chưa đủ đơn để tính'}</Sub>
            )}
          </KpiTile>

          {/* 3. Lãi ròng / hòa vốn */}
          <KpiTile title="Lãi ròng" onOpen={() => onNavigate(summary.netProfit === null ? 'expenses' : 'business')}>
            {!summary.expensesApplicable ? (
              <Sub>Chỉ tính cho kỳ tròn tháng / quý / năm</Sub>
            ) : summary.netProfit === null ? (
              <>
                <Sub>Chưa ghi chi phí kỳ này nên chưa tính được.</Sub>
                <span className="self-start rounded-full px-3 py-1 text-xs font-semibold" style={{ background: C.amberSoft, color: C.amberText }}>
                  Ghi chi phí
                </span>
              </>
            ) : (
              <>
                <BigNumber {...big(summary.netProfit)} color={summary.netProfit < 0 ? C.redText : undefined} />
                <Sub>
                  {summary.breakEven.passedDate
                    ? `Qua hòa vốn ngày ${dmy(summary.breakEven.passedDate).slice(0, 5)}`
                    : summary.breakEven.revenueNeeded !== null
                      ? `Hòa vốn khi doanh thu đạt ${trUnit(summary.breakEven.revenueNeeded)}`
                      : `Chi phí ${trUnit(summary.expenses.total)}`}
                </Sub>
              </>
            )}
          </KpiTile>

          {/* 4. Số hóa đơn */}
          <KpiTile title="Số hóa đơn" onOpen={() => onNavigate('order-invoices')}>
            {orderStats.orders > 0 ? (
              <>
                <BigNumber value={orderStats.orders.toLocaleString('vi-VN')} unit="đơn" />
                <Sub>
                  Trung bình {avgText(orderStats.revenue / orderStats.orders)}/hóa đơn
                  {orderStats.return_orders > 0 ? ` · ${orderStats.return_orders.toLocaleString('vi-VN')} đơn trả` : ''}
                </Sub>
              </>
            ) : (
              <Sub>{periodOrders.loading ? 'Đang tải đơn của kỳ…' : periodHasNoData ? 'Chưa có đơn bán của kỳ này' : 'Chưa đủ đơn để tính'}</Sub>
            )}
          </KpiTile>

          {/* 5. Giá trị tồn kho */}
          <KpiTile title="Giá trị tồn kho" onOpen={() => onNavigate('stock-overview')}>
            {snap ? (
              <>
                <BigNumber {...big(snap.stockCost)} />
                <Sub>
                  {snap.daysToSell !== null ? `Bán hết trong ~${Math.round(snap.daysToSell).toLocaleString('vi-VN')} ngày` : 'Chưa đủ số bán để ước tính'}
                  {' · số hiện tại'}
                </Sub>
              </>
            ) : (
              <Sub>{invOrders.loading ? 'Đang tải số bán hàng…' : 'Chưa có hàng hóa'}</Sub>
            )}
          </KpiTile>

          {/* 6. Nợ nhà cung cấp */}
          <KpiTile title="Nợ nhà cung cấp" onOpen={() => onNavigate('purchase-overview')}>
            <BigNumber {...big(input.debts.total)} />
            <Sub color={input.debts.overdueCount > 0 ? C.redText : undefined}>
              {input.debts.overdueCount > 0
                ? `${input.debts.overdueCount} nhà lâu chưa trả · ${trUnit(input.debts.overdueTotal)}`
                : `${input.debts.count} nhà · không có nợ quá 90 ngày`}
            </Sub>
          </KpiTile>
        </div>

        {/* ---------- Hàng 2: biểu đồ doanh thu (2/3) + việc cần quyết định (1/3) ---------- */}
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
          <Panel as="section" labelledBy="tq-dt" className="flex min-w-0 flex-col gap-3 px-5 py-5">
            <button
              type="button"
              onClick={() => onNavigate('business')}
              className="flex flex-wrap items-start justify-between gap-3 text-left"
              style={{ all: 'unset', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12, cursor: 'pointer' }}
            >
              <span>
                <h2 id="tq-dt" className="m-0 text-base font-semibold">
                  Doanh thu {bars.unit === 'day' ? 'từng ngày' : 'từng tháng'} · {period.kind === 'day' ? `7 ngày tới ${dmy(period.start).slice(0, 5)}` : period.label}
                </h2>
                <span className="mt-1.5 block">
                  <Legend
                    items={[
                      { name: 'Kỳ đang xem', color: C.navy },
                      ...(bars.lastYearTotal !== null ? [{ name: 'Cùng kỳ năm trước', color: C.periLight }] : []),
                    ]}
                  />
                </span>
              </span>
              <span className="text-right">
                <span className="block text-[26px] font-light leading-none tracking-tight">
                  {trUnit(bars.total)}
                </span>
                <span className="mt-1 block text-[12.5px]" style={{ color: C.muted }}>
                  {bars.bars.every(b => b.current === null) ? (
                    'kỳ này chưa có số liệu bán hàng'
                  ) : bars.changePct !== null ? (
                    <>
                      <span style={{ color: bars.changePct >= 0 ? C.limeText : C.redText, fontWeight: 600 }}>
                        {pct(bars.changePct, 1, true)}
                      </span>{' '}
                      so cùng kỳ năm trước
                    </>
                  ) : (
                    'năm trước chưa có số liệu'
                  )}
                </span>
              </span>
            </button>
            <RevenueChart bars={bars} />
            {bars.targetPerBar !== null && (
              <p className="m-0 flex items-center gap-2 text-[12.5px]" style={{ color: C.muted }}>
                <span className="inline-block w-5 border-t-2 border-dashed" style={{ borderColor: C.red }} aria-hidden="true" />
                Mức cần bán mỗi {bars.unit === 'day' ? 'ngày' : 'tháng'} để đạt mục tiêu: {trUnit(bars.targetPerBar)}
              </p>
            )}
          </Panel>

          <Panel as="section" labelledBy="tq-viec" className="relative min-w-0">
            {/* Khung giữ chiều cao cố định: máy tính = đúng bằng biểu đồ doanh thu bên cạnh (không góp vào chiều cao hàng),
                nhỏ hơn = tối đa 480px. Danh sách bên trong cuộn dọc, không bao giờ làm khung dài ra. */}
            <div className="flex max-h-[480px] min-h-0 flex-col px-5 py-5 xl:absolute xl:inset-0 xl:max-h-none">
            <div className="mb-1 flex shrink-0 items-baseline justify-between gap-3">
              <h2 id="tq-viec" className="m-0 text-base font-semibold">
                Cần anh quyết định{decisions.length ? ` · ${decisions.length}` : ''}
              </h2>
              <span className="text-xs" style={{ color: C.muted }}>
                Gấp trước
              </span>
            </div>
            {decisions.length === 0 ? (
              <p className="m-0 py-6 text-sm" style={{ color: C.muted }}>
                Không có việc gấp. Các mảng đang ổn.
              </p>
            ) : (
              <ul className="soft-scroll m-0 -mr-2 min-h-0 flex-1 list-none overflow-y-auto p-0 pr-2">
                {decisions.map((d, i) => {
                  const Icon = ICONS[d.icon];
                  const tone = TONE_COLORS[d.tone];
                  return (
                    <li key={d.id} className="flex gap-3 py-3" style={{ borderTop: i === 0 ? 'none' : `1px solid ${C.line}` }}>
                      <span
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
                        style={{ background: tone.bg, color: tone.fg }}
                      >
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-[14px] font-medium leading-snug">{d.title}</div>
                        <div className="mt-0.5 text-[12.5px] leading-snug" style={{ color: C.muted }}>
                          {d.detail}
                        </div>
                        <div className="mt-2 flex items-center justify-between gap-2">
                          <span
                            className="truncate rounded-full px-2.5 py-1 text-xs font-semibold"
                            style={{ background: tone.bg, color: tone.fg }}
                          >
                            {d.chip}
                          </span>
                          <button
                            type="button"
                            onClick={() => act(d)}
                            className="shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[13px] font-semibold"
                            style={{ background: C.track, color: C.navy }}
                          >
                            {d.action}
                          </button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            </div>
          </Panel>
        </div>

        {/* ---------- Hàng 3: sơ đồ kệ (2/3) + từng mảng (1/3) ---------- */}
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
          <Panel as="section" labelledBy="tq-ke" className="flex min-w-0 flex-col gap-3 px-5 py-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 id="tq-ke" className="m-0 text-base font-semibold">
                  Sơ đồ kệ{snap?.size.fullPct !== null && snap?.size.fullPct !== undefined ? ` · ${pct(snap.size.fullPct, 0)} mã đủ size` : ''}
                </h2>
                <p className="m-0 mt-0.5 text-[12.5px]" style={{ color: C.muted }}>
                  {snap?.shelfMode === 'group' ? 'Chưa gán kệ — tạm chia theo nhóm hàng' : 'Theo cách gán nhóm hàng vào kệ'} · số hiện tại · số trong ô = mã gãy / mã đang bày
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('stock-overview')}
                className="text-[13px] font-semibold underline underline-offset-2"
                style={{ color: C.periText }}
              >
                Mở Tồn kho
              </button>
            </div>
            {!snap ? (
              <p className="m-0 py-6 text-sm" style={{ color: C.muted }}>
                {invOrders.loading ? 'Đang tải số bán hàng…' : 'Chưa có hàng hóa.'}
              </p>
            ) : (
              <>
                <div>
                  <div className="flex h-2.5 overflow-hidden rounded-full" aria-hidden="true">
                    <div style={{ flex: snap.size.full || 0.0001, background: SHELF_STATUS_COLOR.full.dot }} />
                    <div style={{ flex: snap.size.partial || 0.0001, background: SHELF_STATUS_COLOR.partial.dot }} />
                    <div style={{ flex: snap.size.broken || 0.0001, background: SHELF_STATUS_COLOR.broken.dot }} />
                  </div>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px]" style={{ color: C.text2 }}>
                    {(
                      [
                        ['full', 'Đủ size', snap.size.full],
                        ['partial', 'Thiếu vài size', snap.size.partial],
                        ['broken', 'Gãy size', snap.size.broken],
                      ] as const
                    ).map(([k, label, count]) => (
                      <span key={k} className="flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: SHELF_STATUS_COLOR[k].dot }} aria-hidden="true" />
                        {label} <strong style={{ color: C.navy }}>{count.toLocaleString('vi-VN')}</strong> mã
                      </span>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
                  {shelfTiles.map(t => {
                    const unassigned = snap.shelfMode === 'shelf' && t.shelf === 0;
                    const empty = t.displayed === 0;
                    const color = empty ? { bg: '#F3F5F9', fg: '#8A8FA3' } : unassigned ? { bg: '#EEF0F5', fg: C.text2 } : SHELF_STATUS_COLOR[t.status];
                    return (
                      <button
                        key={t.key}
                        type="button"
                        onClick={() => onNavigate('stock-overview')}
                        title={`${t.label}${t.mainGroup ? ` · ${leafOfPath(t.mainGroup)}` : ''}: ${t.broken}/${t.displayed} mã gãy size, ${t.full} mã đủ size`}
                        aria-label={`${t.label}: ${t.broken} trên ${t.displayed} mã gãy size`}
                        className="flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-[10px] px-1 text-center"
                        style={{ background: color.bg, color: color.fg, border: unassigned ? '2px dashed #B9BFCF' : '2px solid transparent' }}
                      >
                        <span
                          className={`font-semibold tabular-nums ${snap.shelfMode === 'shelf' && !unassigned ? 'text-[14px]' : 'line-clamp-2 text-[11px] leading-tight'}`}
                        >
                          {snap.shelfMode === 'shelf' ? (unassigned ? 'Chưa gán' : t.short) : t.label}
                        </span>
                        <span className="text-[10.5px] opacity-90">{empty ? 'trống' : `${t.broken}/${t.displayed}`}</span>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </Panel>

          <Panel as="section" labelledBy="tq-mang" className="flex min-w-0 flex-col px-5 py-5">
            <div className="mb-3 flex items-baseline justify-between gap-3">
              <h2 id="tq-mang" className="m-0 text-base font-semibold">
                Từng mảng
              </h2>
              <span className="text-xs" style={{ color: C.muted }}>
                {okCount}/{areas.length} mảng ổn
              </span>
            </div>
            <div className="mb-3 flex gap-1">
              {areas.map(a => (
                <div key={a.id} className="h-1.5 flex-1 rounded-full" style={{ background: AREA_COLOR[a.status] }} />
              ))}
            </div>
            <ul className="m-0 list-none p-0">
              {areas.map((a, i) => (
                <li key={a.id} style={{ borderTop: i === 0 ? 'none' : `1px solid ${C.line}` }}>
                  <button
                    type="button"
                    onClick={() => onNavigate(a.target)}
                    className="flex w-full items-center gap-3 py-3 text-left"
                    style={{ all: 'unset', display: 'flex', width: '100%', alignItems: 'center', gap: 12, padding: '12px 0', cursor: 'pointer' }}
                  >
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: AREA_COLOR[a.status] }} aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className="text-[14.5px] font-medium">{a.label}</span>
                        <span className="text-xs font-semibold" style={{ color: a.status === 'act' ? C.redText : C.muted }}>
                          {AREA_LABEL[a.status]}
                        </span>
                      </span>
                      <span className="mt-0.5 block text-[13px] leading-snug" style={{ color: C.muted }}>
                        {a.line}
                      </span>
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0" style={{ color: C.muted }} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
            <p className="m-0 mt-auto pt-3 text-xs leading-relaxed" style={{ color: C.muted }}>
              Tồn kho và nợ là số hiện tại · nhân viên theo tháng có bảng lương gần nhất · khách hàng theo kỳ đang xem.
            </p>
          </Panel>
        </div>
      </div>
    </div>
  );
};

export default OwnerOverview;
