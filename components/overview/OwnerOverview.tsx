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
import { INVENTORY_RULES, buildInventorySnapshot, leafOfPath } from '../../src/lib/inventoryMetrics';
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
import { buildAreas, buildDecisions, type AreaStatus, type Decision, type HomeInput } from '../../src/lib/homeOverview';
import { POS_ORDER_BOOTSTRAP_DAYS } from '../../services/apiService';
import { PURCHASE_PREFILL_KEY, type PurchasePrefillLine } from '../../constants/navigation';
import { C, SCREEN_BG, dmy, pct, tr, trUnit } from '../dashboard-ui/theme';
import { BigNumber, Panel } from '../dashboard-ui/components';
import { PeriodBar, useSharedPeriod } from '../dashboard-ui/PeriodBar';
import { useAuthedJson, useOrdersRange, useSalesAnchor } from '../dashboard-ui/hooks';
import { CardSkeleton } from '../shared/ui/Skeleton';

/**
 * Trang Tổng quan = nơi gom SỐ QUAN TRỌNG + VIỆC CẦN LÀM của mọi trang con (user chốt danh sách 19/10/2026).
 * Hàng 1: 5 số chính (doanh thu + tiến độ, lãi gộp, lãi ròng / hòa vốn, tiền trong hàng, nợ NCC).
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

/** Ô số chính: cả ô bấm được, mở trang con. */
const KpiTile: React.FC<{ title: string; onOpen: () => void; children: React.ReactNode }> = ({ title, onOpen, children }) => (
  <button type="button" onClick={onOpen} className="group min-w-0 rounded-none p-0 text-left" style={{ all: 'unset', cursor: 'pointer', display: 'flex', minWidth: 0 }}>
    <Panel className="flex w-full min-w-0 flex-col gap-1.5 px-5 py-[18px] transition group-hover:-translate-y-0.5">
      <div className="flex items-center justify-between gap-2 text-sm" style={{ color: C.muted }}>
        <span className="truncate" title={title}>
          {title}
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 opacity-0 transition group-hover:opacity-60" aria-hidden="true" />
      </div>
      {children}
    </Panel>
  </button>
);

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
    const stats: OrderStats = periodOrders.complete
      ? buildOrderStats(periodOrders.orders, products, period.start, periodTo)
      : sumOrderStats((ordersRes.data?.rows ?? []).filter(r => r.month >= period.start.slice(0, 7) && r.month <= periodTo.slice(0, 7)));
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
    ordersRes.data,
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
  const areas = useMemo(() => buildAreas(input).filter(a => a.id !== 'business'), [input]);
  const [showAll, setShowAll] = useState(false);

  if (isLoading) {
    return (
      <div className="grid gap-4 p-4 md:grid-cols-2 xl:grid-cols-5">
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
  const shown = showAll ? decisions : decisions.slice(0, 5);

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

        {/* ---------- Hàng 1: 5 số chính ---------- */}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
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

          {/* 4. Tiền nằm trong hàng */}
          <KpiTile title="Tiền trong hàng" onOpen={() => onNavigate('stock-overview')}>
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

          {/* 5. Nợ nhà cung cấp */}
          <KpiTile title="Nợ nhà cung cấp" onOpen={() => onNavigate('purchase-overview')}>
            <BigNumber {...big(input.debts.total)} />
            <Sub color={input.debts.overdueCount > 0 ? C.redText : undefined}>
              {input.debts.overdueCount > 0
                ? `${input.debts.overdueCount} nhà lâu chưa trả · ${trUnit(input.debts.overdueTotal)}`
                : `${input.debts.count} nhà · không có nợ quá 90 ngày`}
            </Sub>
          </KpiTile>
        </div>

        {/* ---------- Hàng 2: việc cần quyết định + từng mảng ---------- */}
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
          <Panel as="section" labelledBy="tq-viec" className="flex min-w-0 flex-col px-5 py-5">
            <div className="mb-2 flex items-baseline justify-between gap-3">
              <h2 id="tq-viec" className="m-0 text-base font-semibold">
                Cần anh quyết định{decisions.length ? ` · ${decisions.length}` : ''}
              </h2>
              <span className="text-xs" style={{ color: C.muted }}>
                Gấp trước · cùng mức thì số tiền lớn trước
              </span>
            </div>
            {decisions.length === 0 ? (
              <p className="m-0 py-6 text-sm" style={{ color: C.muted }}>
                Không có việc gấp. Các mảng đang ổn.
              </p>
            ) : (
              <ul className="m-0 list-none p-0">
                {shown.map((d, i) => {
                  const Icon = ICONS[d.icon];
                  const tone = TONE_COLORS[d.tone];
                  return (
                    <li
                      key={d.id}
                      className="flex gap-3 py-3.5"
                      style={{ borderTop: i === 0 ? 'none' : `1px solid ${C.line}` }}
                    >
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
                        style={{ background: tone.bg, color: tone.fg }}
                      >
                        <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-[14.5px] font-medium leading-snug">{d.title}</div>
                        <div className="mt-0.5 text-[13px] leading-snug" style={{ color: C.muted }}>
                          {d.detail}
                        </div>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1.5 sm:flex-row sm:items-center">
                        <span
                          className="hidden whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold md:inline-flex"
                          style={{ background: tone.bg, color: tone.fg }}
                        >
                          {d.chip}
                        </span>
                        <button
                          type="button"
                          onClick={() => act(d)}
                          className="whitespace-nowrap rounded-full px-3.5 py-1.5 text-[13px] font-semibold"
                          style={{ background: C.track, color: C.navy }}
                        >
                          {d.action}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            {decisions.length > 5 && (
              <button
                type="button"
                onClick={() => setShowAll(v => !v)}
                className="mt-1 self-start text-[13px] font-semibold underline underline-offset-2"
                style={{ color: C.periText }}
              >
                {showAll ? 'Thu gọn' : `Xem thêm ${decisions.length - 5} việc`}
              </button>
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
