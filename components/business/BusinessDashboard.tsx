import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronRight,
  Clock,
  CloudUpload,
  Info,
  LayoutGrid,
  Sparkles,
} from 'lucide-react';
import type { AppAlert, AppData, DiagnosisRange, MonthlyTargets, POSOrder } from '../../types';
import {
  addDays,
  buildActionItems,
  buildModels,
  buildShelfHealth,
  dateKey,
} from '../../src/lib/overviewMetrics';
import {
  averageDailyCogs,
  buildBusinessSummary,
  buildDailyRevenueIndex,
  buildGroupMargins,
  buildMoneyPosition,
  analyzeMarginDrags,
  listUnmatchedLines,
  latestRevenueDayKey,
  parseMonthKey,
} from '../../src/lib/businessMetrics';
import { addDaysKey, classifyPeriod, dayPeriod, monthPeriod, weekPeriod, yearPeriod } from '../../src/lib/periods';
import TimeFilter from '../TimeFilter';
import { POS_ORDER_BOOTSTRAP_DAYS, apiService, getAuthHeaders } from '../../services/apiService';
import { Modal } from '../shared/ui/Modal';
import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { getCachedAiResult, hashData, setCachedAiResult } from '../../services/aiCache';
import { CardSkeleton } from '../shared/ui/Skeleton';

/**
 * Màn Kinh doanh (BUSINESS-SCREEN-01) — dựng theo bản thiết kế đã chốt 2026-10-18
 * ("Màu mới · nút Bán hàng màu thương hiệu").
 *
 * Mọi con số tính trong src/lib/businessMetrics.ts (có test) — file này chỉ vẽ.
 * Màu cố định theo bản thiết kế (không theo theme) để nghĩa màu không đổi:
 * xanh chanh = đạt/tốt, xanh tím = so sánh/AI, đỏ = cần xử lý gấp.
 */

const C = {
  navy: '#141B34',
  text2: '#3D4156',
  muted: '#5E6378',
  line: '#EEF0F5',
  track: '#EEF0F5',
  lime: '#B5DC55',
  limeSoft: '#EEF7D2',
  limeText: '#3E6B12',
  peri: '#7C8CF0',
  periLight: '#C9D0F8',
  periSoft: '#F1F2FE',
  periText: '#3A47B5',
  red: '#D23A3A',
  redSoft: '#FDECEC',
  redText: '#B42323',
  amber: '#F2C56B',
  amberSoft: '#FCF0DC',
  amberText: '#8A5A0B',
  pale2026: '#A6ABC2',
};

const SERIES_COLORS = ['#141B34', '#7C8CF0', '#C9D0F8'];

const SCREEN_BG =
  'radial-gradient(1100px 760px at 0% 100%, #DCE1FB 0%, rgba(220,225,251,0) 62%), ' +
  'radial-gradient(1000px 760px at 100% 100%, #D9EAF8 0%, rgba(217,234,248,0) 60%), #EEF1F6';

/* ---------- định dạng ---------- */

/** 186_400_000 → "186,4" (triệu). */
const tr = (amount: number, digits = 1) =>
  (amount / 1_000_000).toLocaleString('vi-VN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: Math.abs(amount) >= 1_000_000_000 ? 0 : digits,
  });
/** Số tiền → triệu, 1 chữ số lẻ (gửi AI cho gọn). */
const m = (amount: number) => Math.round(amount / 100_000) / 10;
const round1 = (v: number | null) => (v === null || !Number.isFinite(v) ? null : Math.round(v * 10) / 10);
const trUnit = (amount: number) =>
  Math.abs(amount) >= 1_000_000_000
    ? `${(amount / 1_000_000_000).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} tỷ`
    : `${tr(amount)} tr`;
/** Sổ chi phí tháng có ít hơn chừng này khoản → nhắc lãi ròng có thể cao hơn thực tế. */
const FEW_EXPENSES = 3;
const pct = (value: number | null, digits = 1, signed = false) =>
  value === null
    ? '—'
    : `${signed && value > 0 ? '+' : ''}${value.toLocaleString('vi-VN', { maximumFractionDigits: digits })}%`;
const dmy = (key: string) => (key ? `${key.slice(8, 10)}/${key.slice(5, 7)}/${key.slice(0, 4)}` : '');

/* ---------- khung ---------- */

const Panel: React.FC<{
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
  as?: 'section' | 'div';
  labelledBy?: string;
}> = ({ className = '', style, children, as = 'div', labelledBy }) => {
  const Tag = as;
  return (
    <Tag
      aria-labelledby={labelledBy}
      className={className}
      style={{
        background: '#FFFFFF',
        backgroundClip: 'padding-box',
        border: '6px solid rgba(255,255,255,.62)',
        borderRadius: 24,
        boxShadow: '0 1px 2px rgba(20,27,52,.05)',
        ...style,
      }}
    >
      {children}
    </Tag>
  );
};

const Pill: React.FC<{ tone: 'good' | 'bad' | 'warn' | 'info' | 'neutral'; children: React.ReactNode }> = ({
  tone,
  children,
}) => {
  const map = {
    good: [C.limeSoft, C.limeText],
    bad: [C.redSoft, C.redText],
    warn: [C.amberSoft, C.amberText],
    info: [C.periSoft, C.periText],
    neutral: [C.track, C.text2],
  } as const;
  const [bg, fg] = map[tone];
  return (
    <span
      className="inline-flex items-center self-start whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold"
      style={{ background: bg, color: fg }}
    >
      {children}
    </span>
  );
};

const ChangeText: React.FC<{ value: number | null }> = ({ value }) =>
  value === null ? (
    <span style={{ color: C.muted }}>chưa có dữ liệu</span>
  ) : (
    <span style={{ color: value >= 0 ? C.limeText : C.redText }}>{pct(value, 1, true)}</span>
  );

/* ============================================================ */

interface Props {
  data: AppData;
  isLoading?: boolean;
  alerts?: AppAlert[];
  offlinePendingCount?: number;
  onNavigate: (tabId: string) => void;
  onUpdateTargets: (next: MonthlyTargets) => void;
}

const BusinessDashboard: React.FC<Props> = ({
  data,
  isLoading = false,
  alerts = [],
  offlinePendingCount = 0,
  onNavigate,
  onUpdateTargets,
}) => {
  const products = useMemo(() => data.posProducts || [], [data.posProducts]);
  const loadedOrders = useMemo(() => data.posOrders || [], [data.posOrders]);
  const revenueRecords = useMemo(() => data.revenue || [], [data.revenue]);
  const targets = useMemo(() => data.monthlyTargets || {}, [data.monthlyTargets]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const now = useMemo(() => new Date(), [loadedOrders, revenueRecords]);

  const todayKey = dateKey(now);

  /* ---- Kỳ mặc định: luôn là tháng này (chưa có số thì banner mời xem tháng gần nhất có số liệu) ---- */
  const latestDay = useMemo(
    () => latestRevenueDayKey(buildDailyRevenueIndex(revenueRecords), loadedOrders),
    [revenueRecords, loadedOrders]
  );
  const quick = useMemo(() => {
    const y = Number(todayKey.slice(0, 4));
    return {
      today: dayPeriod(todayKey, todayKey),
      week: weekPeriod(todayKey),
      month: monthPeriod(y, Number(todayKey.slice(5, 7))),
      year: yearPeriod(y),
    };
  }, [todayKey]);

  /* ---- Kỳ đang xem: dải nút Hôm nay / Tuần này / Tháng này / Năm nay + Tùy chỉnh (popup chọn ngày cũ) ---- */
  const [range, setRange] = useState<DiagnosisRange>('custom');
  const [rangeStart, setRangeStart] = useState('');
  const [rangeEnd, setRangeEnd] = useState('');
  const pickRange = (start: string, end: string) => {
    setRange('custom');
    setRangeStart(start);
    setRangeEnd(end);
  };
  const period = useMemo(
    () => (rangeStart && rangeEnd ? classifyPeriod(rangeStart, rangeEnd, todayKey) : quick.month),
    [rangeStart, rangeEnd, todayKey, quick]
  );

  /* ---- Đơn của kỳ: có sẵn (60 ngày gần nhất) hoặc tải riêng. Kỳ 1 ngày lấy thêm 7 ngày trước để so theo giờ. ---- */
  const ordersFrom = period.kind === 'day' ? addDaysKey(period.start, -7) : period.start;
  const ordersTo = period.end < todayKey ? period.end : todayKey;
  const bootstrapStart = dateKey(addDays(now, -(POS_ORDER_BOOTSTRAP_DAYS - 1)));
  const covered = ordersFrom >= bootstrapStart;
  const fetchKey = `${ordersFrom}_${ordersTo}`;
  const [fetched, setFetched] = useState<{ key: string; orders: POSOrder[]; status: 'loading' | 'done' | 'error' } | null>(
    null
  );
  useEffect(() => {
    if (covered || ordersFrom > ordersTo) return undefined;
    let alive = true;
    setFetched({ key: fetchKey, orders: [], status: 'loading' });
    apiService
      .fetchPosOrdersByDateRange(ordersFrom, ordersTo)
      .then(({ data: rows, error }) => {
        if (!alive) return;
        setFetched({ key: fetchKey, orders: error ? [] : rows, status: error ? 'error' : 'done' });
      })
      .catch(() => alive && setFetched({ key: fetchKey, orders: [], status: 'error' }));
    return () => {
      alive = false;
    };
  }, [covered, fetchKey, ordersFrom, ordersTo]);

  const periodOrders = useMemo<POSOrder[]>(
    () => (covered ? loadedOrders : fetched?.key === fetchKey ? fetched.orders : []),
    [covered, loadedOrders, fetched, fetchKey]
  );
  const ordersCoverPeriod = covered || (fetched?.key === fetchKey && fetched.status === 'done');
  const ordersLoading = !covered && (fetched?.key !== fetchKey || fetched.status === 'loading');

  const summary = useMemo(
    () =>
      buildBusinessSummary({
        period,
        now,
        revenueRecords,
        orders: periodOrders,
        ordersCoverPeriod,
        products,
        inventoryTransactions: data.inventoryTransactions,
        expenses: data.expenses,
        targets,
      }),
    [period, now, revenueRecords, periodOrders, ordersCoverPeriod, products, data.inventoryTransactions, data.expenses, targets]
  );
  const money = useMemo(
    () => buildMoneyPosition(products, data.supplierDebts, averageDailyCogs(summary)),
    [products, data.supplierDebts, summary]
  );
  // Nhóm hàng kéo biên lãi xuống (xếp theo tiền lãi mất) + dòng hóa đơn không khớp mã hàng.
  const margins = useMemo(
    () =>
      summary.profit.available && summary.cutoff
        ? analyzeMarginDrags(buildGroupMargins(periodOrders, products, summary.period.start, summary.cutoff))
        : null,
    [summary, periodOrders, products]
  );
  const drag = margins?.drags[0] ?? null;
  const [unmatchedOpen, setUnmatchedOpen] = useState(false);
  const unmatchedLines = useMemo(
    () => (unmatchedOpen && summary.cutoff ? listUnmatchedLines(periodOrders, products, summary.period.start, summary.cutoff) : []),
    [unmatchedOpen, periodOrders, products, summary]
  );

  /* ---- Việc cần xử lý: việc của màn Kinh doanh + việc tồn kho/cảnh báo ---- */
  const actions = useMemo(() => {
    const list: { id: string; badge: string; tone: 'bad' | 'warn' | 'info' | 'neutral'; title: string; sub: string; tag: string; target?: string }[] = [];
    if (summary.pace === 'behind' && summary.isCurrent && summary.neededPerDay !== null) {
      list.push({
        id: 'pace',
        badge: 'DT',
        tone: 'bad',
        title:
          summary.targetSource === 'last-year' ? 'Doanh thu chậm hơn cùng kỳ năm ngoái' : 'Doanh thu chậm hơn mục tiêu',
        sub: `Đạt ${pct(summary.targetProgressPct, 0)} mục tiêu khi đã qua ${pct(summary.timeProgressPct, 0)} thời gian của kỳ`,
        tag: `Cần ${trUnit(summary.neededPerDay)}/ngày`,
      });
    }
    if (summary.profit.marginPct !== null && summary.profit.targetMarginPct !== null && summary.profit.marginPct < summary.profit.targetMarginPct) {
      list.push({
        id: 'margin',
        badge: '%',
        tone: 'info',
        title: 'Biên lãi gộp thấp hơn mục tiêu',
        sub: drag
          ? `Nhóm ${drag.group} chỉ lãi ${pct(drag.marginPct, 0)}, làm mất khoảng ${trUnit(drag.lostProfit)} tiền lãi`
          : `Đang ${pct(summary.profit.marginPct, 1)}, mục tiêu ${pct(summary.profit.targetMarginPct, 0)}`,
        tag: 'Kinh doanh · Xem nguyên nhân',
      });
    }
    if (summary.expensesApplicable && summary.expenses.count === 0 && summary.elapsedDays > 0) {
      list.push({
        id: 'expenses',
        badge: 'CP',
        tone: 'warn',
        title: 'Chưa ghi chi phí kỳ này',
        sub: 'Thiếu chi phí thì không tính được lãi ròng và ngày hòa vốn',
        tag: 'Sổ quỹ · Ghi chi phí',
        target: 'expenses',
      });
    }
    const models = buildModels(products);
    const overviewItems = buildActionItems({
      models,
      shelves: buildShelfHealth(models),
      orders: loadedOrders,
      products,
      inventoryTransactions: data.inventoryTransactions,
      alerts,
      offlinePendingCount,
      now,
    });
    const iconBadge: Record<string, string> = { shelf: 'KỆ', alert: '!', slow: 'HC', sync: 'ĐB' };
    overviewItems.slice(0, Math.max(0, 4 - list.length)).forEach(item => {
      list.push({
        id: item.id,
        badge: iconBadge[item.kind] ?? '•',
        tone: item.impact === 'high' ? 'bad' : item.tag.tone === 'amber' ? 'warn' : 'neutral',
        title: item.title,
        sub: item.subtitle,
        tag: item.tag.label,
        target: item.target,
      });
    });
    return list.slice(0, 4);
  }, [summary, drag, products, loadedOrders, data.inventoryTransactions, alerts, offlinePendingCount, now]);

  const [targetOpen, setTargetOpen] = useState(false);

  if (isLoading) {
    return (
      <div className="grid gap-4 p-4 md:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <CardSkeleton key={i} />
        ))}
      </div>
    );
  }

  const stale = latestDay && latestDay < dateKey(addDays(now, -2));
  const isMonth = period.kind === 'month';
  const lyMonthLabel = `tháng ${Number(period.start.slice(5, 7))}/${Number(period.start.slice(0, 4)) - 1}`;
  const lyFull = (() => {
    const ly = summary.compares.find(c => c.key === 'ly');
    return isMonth && ly?.hasData && ly.full > 0 ? ly.full : null;
  })();
  const savedGrowthPct =
    summary.targetSource === 'saved' && summary.target && lyFull ? (summary.target.revenue / lyFull - 1) * 100 : null;
  const rangeText = ['day', 'week', 'custom'].includes(period.kind)
    ? ''
    : `${dmy(period.start).slice(0, 5)} – ${dmy(period.end)}`;
  const periodHasNoData = Boolean(latestDay && latestDay < period.start);
  const statusText = !summary.cutoff || periodHasNoData
    ? 'chưa có số liệu bán hàng'
    : summary.isCurrent && summary.cutoff === todayKey
      ? `đã qua ${summary.elapsedDays}/${summary.totalDays} ngày`
      : summary.cutoff < period.end
        ? `số liệu đến ${dmy(summary.cutoff)}`
        : '';
  const quickKey = (Object.keys(quick) as (keyof typeof quick)[]).find(
    k => quick[k].start === period.start && quick[k].end === period.end
  );
  const QUICK_BUTTONS: { key: keyof typeof quick; label: string }[] = [
    { key: 'today', label: 'Hôm nay' },
    { key: 'week', label: 'Tuần này' },
    { key: 'month', label: 'Tháng này' },
    { key: 'year', label: 'Năm nay' },
  ];
  const segBtn =
    'flex h-10 min-w-0 items-center justify-center gap-1 whitespace-nowrap rounded-full px-0.5 text-[11px] font-semibold tracking-tight transition min-[380px]:text-[12px] min-[400px]:text-[13px] sm:px-4 sm:text-sm sm:tracking-normal';
  const latestMonth = latestDay ? monthPeriod(Number(latestDay.slice(0, 4)), Number(latestDay.slice(5, 7))) : null;

  return (
    <div className="min-h-full px-4 py-5 md:px-6 lg:px-8" style={{ background: SCREEN_BG, color: C.navy }}>
      <div className="mx-auto flex max-w-[1400px] flex-col gap-4">
        {/* ---------- Tiêu đề ---------- */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className="m-0 text-[30px] font-light leading-tight tracking-tight md:text-[38px]">Kinh doanh</h1>
            <p className="m-0 mt-1 text-sm" style={{ color: C.muted }}>
              <strong className="font-semibold" style={{ color: C.navy }}>
                {period.label}
              </strong>
              {[rangeText, statusText].filter(Boolean).map(t => ` · ${t}`).join('')}
            </p>
          </div>
          <div
            role="group"
            aria-label="Chọn kỳ xem"
            className="grid w-full grid-cols-5 gap-0.5 rounded-full bg-white p-1 sm:w-auto sm:gap-1"
            style={{ boxShadow: '0 1px 2px rgba(20,27,52,.05)' }}
          >
            {QUICK_BUTTONS.map(b => {
              const active = quickKey === b.key;
              return (
                <button
                  key={b.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => pickRange(quick[b.key].start, quick[b.key].end)}
                  className={`${segBtn} ${active ? '' : 'hover:bg-slate-100'}`}
                  style={active ? { background: C.navy, color: '#FFFFFF' } : { color: C.text2 }}
                >
                  <span className="truncate">{b.label}</span>
                </button>
              );
            })}
            <TimeFilter
              variant="range"
              diagnosisRange={range}
              setDiagnosisRange={setRange}
              diagStartDate={rangeStart || period.start}
              setDiagStartDate={setRangeStart}
              diagEndDate={rangeEnd || period.end}
              setDiagEndDate={setRangeEnd}
              confirmLabel="Xem"
              customTrigger={{
                label: 'Tùy chỉnh',
                active: !quickKey,
                className: `${segBtn} w-full ${quickKey ? 'hover:bg-slate-100' : ''}`,
                style: quickKey ? { color: C.text2 } : { background: C.navy, color: '#FFFFFF' },
              }}
            />
          </div>
        </div>

        {/* ---------- Dữ liệu cũ ---------- */}
        {stale && (
          <div
            className="flex flex-wrap items-center gap-3 rounded-[20px] px-4 py-3 text-sm"
            style={{ background: C.amberSoft, color: C.amberText }}
            role="status"
          >
            <Info className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
            <span className="min-w-[200px] flex-1">
              Dữ liệu bán hàng mới nhất đến ngày <strong>{dmy(latestDay)}</strong>. Nhập file từ KiotViet để có số mới.
            </span>
            {periodHasNoData && latestMonth && (
              <button
                type="button"
                onClick={() => pickRange(latestMonth.start, latestMonth.end)}
                className="rounded-full px-3.5 py-1.5 text-sm font-semibold text-white"
                style={{ background: C.amberText }}
              >
                Xem {latestMonth.label.toLowerCase()}
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('store-revenue')}
              className="rounded-full bg-white px-3.5 py-1.5 text-sm font-semibold"
              style={{ color: C.amberText }}
            >
              Mở Doanh thu cửa hàng
            </button>
          </div>
        )}

        {/* ---------- Hàng 1 ---------- */}
        <div className="flex flex-col gap-3">
          <Panel as="section" labelledBy="kd-dt" className="flex min-w-0 flex-col gap-3.5 px-5 py-5">
            <div className="flex flex-wrap justify-between gap-3">
              <div>
                <h2 id="kd-dt" className="m-0 text-sm font-medium" style={{ color: C.muted }}>
                  Doanh thu · {period.label}
                </h2>
                <p className="m-0 mt-1.5 flex flex-wrap items-baseline gap-2">
                  <span className="text-[38px] font-light leading-none tracking-tight">{tr(summary.revenue)}</span>
                  <span className="text-base" style={{ color: C.muted }}>
                    {summary.target ? `/ ${tr(summary.target.revenue)} triệu mục tiêu` : 'triệu'}
                  </span>
                </p>
                {summary.targetSource === 'last-year' && (
                  <p className="m-0 mt-1.5 text-[12.5px]" style={{ color: C.muted }}>
                    Mục tiêu = cả {isMonth ? lyMonthLabel : summary.compares.find(c => c.key === 'ly')?.label.replace('Cùng kỳ ', 'kỳ năm ') ?? 'kỳ năm trước'}.{' '}
                    {isMonth && (
                      <button
                        type="button"
                        onClick={() => setTargetOpen(true)}
                        className="font-semibold underline underline-offset-2"
                        style={{ color: C.periText }}
                      >
                        Đặt mục tiêu riêng
                      </button>
                    )}
                  </p>
                )}
                {summary.targetSource === 'saved' && isMonth && (
                  <p className="m-0 mt-1.5 text-[12.5px]" style={{ color: C.muted }}>
                    {savedGrowthPct !== null
                      ? `Mục tiêu riêng: ${fmtGrowth(savedGrowthPct)} so với ${lyMonthLabel}. `
                      : 'Mục tiêu riêng đã đặt. '}
                    <button
                      type="button"
                      onClick={() => setTargetOpen(true)}
                      className="font-semibold underline underline-offset-2"
                      style={{ color: C.periText }}
                    >
                      Sửa mục tiêu
                    </button>
                  </p>
                )}
                {summary.targetSource === 'mixed' && (
                  <p className="m-0 mt-1.5 text-[12.5px]" style={{ color: C.muted }}>
                    Mục tiêu = cộng mục tiêu các tháng (tháng chưa đặt lấy bằng cùng tháng năm trước).
                  </p>
                )}
              </div>
              {summary.pace === 'ahead' && <Pill tone="good">Vượt tiến độ</Pill>}
              {summary.pace === 'on-track' && <Pill tone="good">Đúng tiến độ</Pill>}
              {summary.pace === 'behind' && <Pill tone="bad">Chậm tiến độ</Pill>}
              {summary.pace === 'no-target' && isMonth && (
                <button type="button" onClick={() => setTargetOpen(true)} className="self-start">
                  <Pill tone="info">Đặt mục tiêu</Pill>
                </button>
              )}
            </div>
            {summary.target && (
              <div>
                <div className="relative h-3 rounded-full" style={{ background: C.track }}>
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${Math.min(100, summary.targetProgressPct ?? 0)}%`, background: C.lime }}
                  />
                  <div
                    title={`Mốc thời gian: ${summary.elapsedDays}/${summary.totalDays} ngày`}
                    className="absolute -top-[5px] h-[22px] w-0.5"
                    style={{ left: `${Math.min(100, summary.timeProgressPct)}%`, background: C.navy }}
                  />
                </div>
                <div className="mt-2 flex flex-wrap justify-between gap-2 text-[13px]" style={{ color: C.muted }}>
                  <span>
                    Đạt <strong style={{ color: C.navy }}>{pct(summary.targetProgressPct, 0)}</strong> · thời gian đã qua{' '}
                    {pct(summary.timeProgressPct, 0)}
                  </span>
                  {summary.neededPerDay !== null && (
                    <span>
                      Cần <strong style={{ color: C.navy }}>{trUnit(summary.neededPerDay)}/ngày</strong> trong {summary.daysLeft} ngày
                      còn lại
                    </span>
                  )}
                </div>
              </div>
            )}
            <div className="pt-3.5" style={{ borderTop: `1px solid ${C.line}` }}>
              {summary.cutoff && summary.cutoff < period.end && summary.elapsedDays > 1 && (
                <div className="mb-2 text-xs" style={{ color: C.muted }}>
                  So sánh cùng khoảng ngày {dmy(period.start).slice(0, 5)} – {dmy(summary.cutoff).slice(0, 5)} của từng kỳ
                </div>
              )}
              <div
                className="grid grid-cols-2 gap-x-4 gap-y-3 sm:[grid-template-columns:repeat(var(--kd-cols),minmax(0,1fr))]"
                style={{ '--kd-cols': summary.compares.length + 1 } as React.CSSProperties}
              >
                {[
                  ...summary.compares.map((c, i) => ({
                    key: c.key,
                    color: i === 0 ? C.peri : C.periLight,
                    label: c.label,
                    title: c.label,
                    value: c.hasData ? trUnit(c.sameDays) : '—',
                    change: c.changePct,
                  })),
                  {
                    key: 'ytd',
                    color: '#DADDE7',
                    label: 'Từ đầu năm',
                    title: `Lũy kế từ 01/01 đến ${summary.cutoff ? dmy(summary.cutoff).slice(0, 5) : '—'}`,
                    value: trUnit(summary.ytd.current),
                    change: summary.ytd.changePct,
                  },
                ].map(cell => (
                  <div key={cell.key} className="min-w-0">
                    <div className="flex items-center gap-1.5 text-[12.5px]" style={{ color: C.muted }} title={cell.title}>
                      <span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: cell.color }} />
                      <span className="truncate">{cell.label}</span>
                    </div>
                    <div className="mt-0.5 whitespace-nowrap font-semibold tabular-nums">
                      {cell.value} <ChangeText value={cell.change} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </Panel>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Tile title="Lãi gộp">
            {summary.profit.available ? (
              <>
                <BigNumber value={tr(summary.profit.grossProfit)} unit="triệu" />
                <div className="text-[13px]" style={{ color: C.muted }}>
                  Biên {pct(summary.profit.marginPct, 0)}
                  {summary.profit.targetMarginPct !== null && ` · mục tiêu ${pct(summary.profit.targetMarginPct, 0)}`}
                </div>
                {summary.profit.targetMarginPct !== null && summary.profit.marginPct !== null && (
                  <div className="mt-auto flex flex-col gap-1 pt-1">
                    <div className="h-1.5 overflow-hidden rounded-full" style={{ background: C.track }}>
                      <div
                        className="h-full"
                        style={{
                          width: `${Math.min(100, (summary.profit.marginPct / summary.profit.targetMarginPct) * 100)}%`,
                          background: C.lime,
                        }}
                      />
                    </div>
                    <div
                      className="mt-0.5 text-[12.5px] font-medium"
                      style={{ color: summary.profit.marginPct >= summary.profit.targetMarginPct ? C.limeText : C.redText }}
                    >
                      {summary.profit.marginPct >= summary.profit.targetMarginPct
                        ? 'Đạt mục tiêu biên lãi'
                        : `Thấp hơn mục tiêu ${(summary.profit.targetMarginPct - summary.profit.marginPct).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} điểm`}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <NotEnough loading={ordersLoading} text="Chưa có đơn bán của kỳ này để tính lãi gộp." />
            )}
          </Tile>

          <Tile title="Lãi ròng tạm tính">
            {summary.netProfit !== null ? (
              <>
                <BigNumber value={tr(summary.netProfit)} unit="triệu" color={summary.netProfit < 0 ? C.redText : undefined} />
                <div className="text-[13px]" style={{ color: C.muted }}>
                  = Lãi gộp {tr(summary.profit.grossProfit)} − Chi phí {tr(summary.expenses.total)}
                </div>
                <div
                  className="mt-auto text-[12.5px]"
                  style={{ color: summary.expenses.count < FEW_EXPENSES ? C.amberText : C.muted }}
                >
                  {summary.expenses.count < FEW_EXPENSES
                    ? `Mới ghi ${summary.expenses.count} khoản chi phí — lãi ròng có thể cao hơn thực tế`
                    : `Chi phí lấy từ ${summary.expenses.count} khoản trong sổ chi phí`}
                </div>
              </>
            ) : (
              <NotEnough
                loading={ordersLoading && summary.expensesApplicable}
                text={
                  !summary.expensesApplicable
                    ? 'Chi phí ghi theo tháng — chọn tháng, quý hoặc năm để xem lãi ròng.'
                    : summary.expenses.count === 0
                      ? 'Chưa ghi chi phí kỳ này (mặt bằng, điện, lương…).'
                      : 'Cần lãi gộp của kỳ để tính.'
                }
                action={
                  summary.expensesApplicable && summary.expenses.count === 0
                    ? { label: 'Ghi chi phí', onClick: () => onNavigate('expenses') }
                    : undefined
                }
              />
            )}
          </Tile>

          <Tile title="Hòa vốn">
            {summary.breakEven.revenueNeeded !== null ? (
              <>
                <div className="flex items-center gap-2">
                  {summary.breakEven.passedDay !== null ? (
                    <>
                      <span
                        className="flex h-7 w-7 items-center justify-center rounded-full"
                        style={{ background: C.limeSoft, color: C.limeText }}
                      >
                        <Check className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className="text-xl font-normal">
                        Đã qua ngày {summary.breakEven.passedDate ? dmy(summary.breakEven.passedDate).slice(0, 5) : ''}
                      </span>
                    </>
                  ) : (
                    <span className="text-xl font-normal" style={{ color: C.redText }}>
                      Chưa qua hòa vốn
                    </span>
                  )}
                </div>
                <div className="text-[13px]" style={{ color: C.muted }}>
                  Cần {trUnit(summary.breakEven.revenueNeeded)} doanh thu để đủ chi phí của kỳ
                </div>
                {summary.profit.marginPct !== null && (
                  <div className="mt-auto text-[12.5px]" style={{ color: C.muted }}>
                    Mỗi đồng bán thêm ≈ {pct(summary.profit.marginPct, 0)} là lãi
                  </div>
                )}
              </>
            ) : (
              <NotEnough
                loading={ordersLoading && summary.expensesApplicable}
                text={
                  summary.expensesApplicable
                    ? 'Cần lãi gộp và chi phí của kỳ để tính.'
                    : 'Chi phí ghi theo tháng — chọn tháng, quý hoặc năm để xem hòa vốn.'
                }
              />
            )}
          </Tile>
          </div>
        </div>

        {/* ---------- Hàng 2 ---------- */}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Panel as="section" labelledBy="kd-cd" className="flex min-w-0 flex-col px-5 py-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="kd-cd" className="m-0 text-base font-semibold">
                {period.kind === 'day' ? 'Doanh thu theo giờ' : 'Doanh thu cộng dồn'} · {period.label}
              </h2>
              <div className="flex flex-wrap gap-3.5 text-[12.5px]" style={{ color: C.text2 }}>
                {period.kind === 'day' && summary.hourly ? (
                  <>
                    <span className="flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: C.navy }} />
                      Ngày đang xem
                    </span>
                    {summary.hourly.compare && (
                      <span className="flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: C.periLight }} />
                        {summary.hourly.compareLabel}
                      </span>
                    )}
                  </>
                ) : (
                  summary.cumulative.map((s, i) => (
                    <span key={s.label} className="flex items-center gap-1.5">
                      <span className="h-[3px] w-4 rounded" style={{ background: SERIES_COLORS[i] }} />
                      {i === 0 ? 'Kỳ đang xem' : s.label}
                    </span>
                  ))
                )}
                {summary.target && period.kind !== 'day' && (
                  <span className="flex items-center gap-1.5">
                    <span className="w-4" style={{ borderTop: `2px dashed ${C.muted}` }} />
                    Mục tiêu
                  </span>
                )}
              </div>
            </div>
            {period.kind === 'day' ? <HourlyChart summary={summary} loading={ordersLoading} /> : <CumulativeChart summary={summary} />}
            {summary.projection && (
              <p className="m-0 mt-auto pt-2 text-[13px]" style={{ color: C.muted }}>
                {summary.projection.compareLabel}: phần còn lại của kỳ bán thêm{' '}
                <strong style={{ color: C.navy }}>{trUnit(summary.projection.remainingLastYear)}</strong>. Giữ nhịp như hiện tại,
                kỳ này dự kiến đạt khoảng <strong style={{ color: C.navy }}>{trUnit(summary.projection.value)}</strong>.
              </p>
            )}
          </Panel>

          <Panel as="section" labelledBy="kd-tien" className="flex min-w-0 flex-col gap-3.5 px-5 py-5">
            <div>
              <h2 id="kd-tien" className="m-0 text-base font-semibold">
                Tiền đang nằm ở đâu
              </h2>
              <p className="m-0 mt-0.5 text-[13px]" style={{ color: C.muted }}>
                Số hiện tại, không theo kỳ đang xem
              </p>
            </div>
            <MoneyRow
              color={C.peri}
              label="Nằm trong hàng trên kệ"
              value={money.stockValue}
              ratio={1}
              note={`Theo giá nhập${money.stockDays !== null ? ` · bán hết trong khoảng ${Math.round(money.stockDays)} ngày` : ''}`}
            />
            <MoneyRow
              color={C.amber}
              label="Còn nợ nhà cung cấp"
              value={money.supplierDebt}
              ratio={money.stockValue > 0 ? money.supplierDebt / money.stockValue : 0}
              note={`${money.suppliersOwed} nhà cung cấp đang còn nợ`}
            />
            <div className="rounded-2xl px-3 py-3 text-[13px] leading-relaxed" style={{ background: '#F3F5F9', color: C.text2 }}>
              {money.stockValue > 0 ? (
                <>
                  Trả hết nợ nhà cung cấp, hàng trên kệ còn khoảng{' '}
                  <strong style={{ color: C.navy }}>{trUnit(Math.max(0, money.stockValue - money.supplierDebt))}</strong> là vốn của
                  cửa hàng. Số dư tiền mặt và ngân hàng chưa được theo dõi trong app.
                </>
              ) : (
                'Chưa có tồn kho để tính.'
              )}
            </div>
            <button
              type="button"
              onClick={() => onNavigate('suppliers')}
              className="mt-auto flex min-h-[40px] items-center gap-1 text-left text-sm font-medium"
              style={{ color: C.navy }}
            >
              Xem nợ nhà cung cấp
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </Panel>
        </div>

        {/* ---------- Hàng 3 ---------- */}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Panel as="section" labelledBy="kd-12t" className="flex min-w-0 flex-col px-5 py-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="kd-12t" className="m-0 text-base font-semibold">
                Doanh thu từng tháng · 3 năm
              </h2>
              <div className="flex gap-3.5 text-[12.5px]" style={{ color: C.text2 }}>
                {summary.barYears.map((y, i) => (
                  <span key={y} className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: [C.periLight, C.peri, C.navy][i] }} />
                    {y}
                  </span>
                ))}
              </div>
            </div>
            <MonthBars
              summary={summary}
              onPick={(y, m) => {
                const p = monthPeriod(y, m);
                pickRange(p.start, p.end);
              }}
            />
            <p className="m-0 mt-auto pt-2.5 text-[12.5px]" style={{ color: C.muted }}>
              Tết rơi vào tháng 1 hoặc tháng 2 tùy năm — so hai tháng này nên xem gộp. Bấm vào một cột để xem tháng đó.
            </p>
          </Panel>

          <Panel as="section" labelledBy="kd-ln" className="flex min-w-0 flex-col gap-3 px-5 py-5">
            <h2 id="kd-ln" className="m-0 text-base font-semibold">
              Lợi nhuận · {period.label}
            </h2>
            {summary.profit.available ? (
              <dl className="m-0 flex flex-col gap-2 text-sm">
                <Row label="Doanh thu bán hàng" value={tr(summary.profit.salesRevenue)} strong />
                <Row label="− Giá vốn hàng bán" value={tr(summary.profit.salesRevenue - summary.profit.grossProfit)} muted />
                <Row
                  label={
                    <>
                      = Lãi gộp <span className="font-normal" style={{ color: C.muted }}>({pct(summary.profit.marginPct, 0)})</span>
                    </>
                  }
                  value={tr(summary.profit.grossProfit)}
                  strong
                  divider
                />
                {summary.expenses.lines.slice(0, 5).map(line => (
                  <Row key={line.category} label={`− ${line.category}`} value={tr(line.amount)} muted />
                ))}
                {summary.expenses.lines.length > 5 && (
                  <Row
                    label="− Chi phí khác"
                    value={tr(summary.expenses.lines.slice(5).reduce((s, l) => s + l.amount, 0))}
                    muted
                  />
                )}
                {summary.netProfit !== null ? (
                  <Row
                    label="= Lãi ròng tạm tính"
                    value={tr(summary.netProfit)}
                    strong
                    divider
                    color={summary.netProfit >= 0 ? C.limeText : C.redText}
                  />
                ) : (
                  <div className="pt-2 text-[13px]" style={{ color: C.amberText, borderTop: `1px solid ${C.line}` }}>
                    {summary.expensesApplicable
                      ? 'Chưa ghi chi phí kỳ này nên chưa tính được lãi ròng.'
                      : 'Chi phí ghi theo tháng — chọn tháng, quý hoặc năm để xem lãi ròng.'}
                  </div>
                )}
              </dl>
            ) : (
              <NotEnough loading={ordersLoading} text="Chưa có đơn bán của kỳ này để tính lợi nhuận." />
            )}
            <div className="text-[12.5px]" style={{ color: C.muted }}>
              Đơn vị: triệu đồng · Chi phí lấy từ sổ chi phí trong kỳ
            </div>
            {summary.profit.available && summary.expenses.count > 0 && summary.expenses.count < FEW_EXPENSES && (
              <div className="rounded-2xl px-3 py-2.5 text-[13px]" style={{ background: C.amberSoft, color: C.amberText }}>
                Sổ chi phí kỳ này mới có {summary.expenses.count} khoản. Ghi thêm mặt bằng, điện nước, lãi vay… để lãi ròng
                đúng hơn.
              </div>
            )}
          </Panel>
        </div>

        {/* ---------- Nhóm hàng kéo biên lãi xuống ---------- */}
        {margins && (margins.drags.length > 0 || margins.unmatched.sharePct >= 1) && (
          <Panel as="section" labelledBy="kd-bl" className="flex min-w-0 flex-col gap-3 px-5 py-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="kd-bl" className="m-0 flex items-center gap-1.5 text-base font-semibold">
                <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" style={{ color: C.periText }} />
                Nhóm hàng kéo biên lãi xuống · {period.label}
              </h2>
              <span className="text-[12.5px]" style={{ color: C.muted }}>
                Biên lãi chung khoảng {pct(margins.overallPct, 0)}
              </span>
            </div>
            {margins.drags.length > 0 && (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-[13.5px]">
                    <thead>
                      <tr className="text-xs" style={{ color: C.muted }}>
                        <th className="py-2 pr-3 font-medium">Nhóm hàng</th>
                        <th className="whitespace-nowrap px-3 py-2 text-right font-medium">% doanh thu</th>
                        <th className="whitespace-nowrap px-3 py-2 text-right font-medium">Biên lãi</th>
                        <th className="whitespace-nowrap py-2 pl-3 text-right font-medium">Lãi mất</th>
                      </tr>
                    </thead>
                    <tbody>
                      {margins.drags.map(d => (
                        <tr key={d.group} style={{ borderTop: `1px solid ${C.line}` }}>
                          <td className="py-2.5 pr-3 font-semibold">{d.group}</td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums" style={{ color: C.text2 }}>
                            {pct(d.sharePct, 1)}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums" style={{ color: C.text2 }}>
                            {pct(d.marginPct, 0)}
                          </td>
                          <td
                            className="whitespace-nowrap py-2.5 pl-3 text-right font-semibold tabular-nums"
                            style={{ color: C.redText }}
                          >
                            −{trUnit(d.lostProfit)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p
                  className="m-0 rounded-2xl px-3.5 py-3 text-[13px] leading-relaxed"
                  style={{ background: C.periSoft, color: '#2A2F45' }}
                >
                  Nếu nhóm <strong>{margins.drags[0].group}</strong> lãi bằng mức chung, kỳ này có thêm khoảng{' '}
                  <strong>{trUnit(margins.drags[0].lostProfit)}</strong> tiền lãi; bỏ hẳn nhóm này thì biên lãi khoảng{' '}
                  {pct(margins.drags[0].marginWithoutPct, 0)}.
                </p>
                <div className="text-xs" style={{ color: C.muted }}>
                  Lãi mất = tiền lãi ít đi so với khi nhóm đó lãi bằng mức chung · ước tính theo giá nhập trên hóa đơn
                </div>
              </>
            )}
            {margins.unmatched.sharePct >= 1 && (
              <div className="rounded-2xl px-3.5 py-3 text-[13px]" style={{ background: C.amberSoft, color: C.amberText }}>
                <strong>{pct(margins.unmatched.sharePct, 0)} doanh thu</strong> ({trUnit(margins.unmatched.revenue)}) nằm ở các dòng
                hóa đơn không khớp mã hàng nào nên không biết giá vốn — biên lãi có thể đang cao hơn thực tế.{' '}
                <button type="button" onClick={() => setUnmatchedOpen(true)} className="font-semibold underline underline-offset-2">
                  Xem các dòng này
                </button>
              </div>
            )}
          </Panel>
        )}

        {/* ---------- AI phân tích kỳ đang xem ---------- */}
        <AiInsightBox
          periodLabel={period.label}
          disabled={!summary.cutoff || summary.revenue <= 0}
          contextData={{
            ky: period.label,
            tinhDenNgay: summary.cutoff,
            duLieuBanHangMoiNhat: latestDay,
            doanhThuTrieu: m(summary.revenue),
            mucTieuTrieu: summary.target ? m(summary.target.revenue) : null,
            nguonMucTieu: summary.targetSource,
            tienDoMucTieuPct: round1(summary.targetProgressPct),
            thoiGianDaQuaPct: round1(summary.timeProgressPct),
            canMoiNgayTrieu: summary.neededPerDay !== null ? m(summary.neededPerDay) : null,
            soSanh: summary.compares.map(c => ({
              ky: c.label,
              coDuLieu: c.hasData,
              doanhThuCungKyTrieu: m(c.sameDays),
              thayDoiPct: round1(c.changePct),
            })),
            luyKeNamTrieu: m(summary.ytd.current),
            luyKeNamThayDoiPct: round1(summary.ytd.changePct),
            laiGopTrieu: summary.profit.available ? m(summary.profit.grossProfit) : null,
            bienLaiGopPct: round1(summary.profit.marginPct),
            mucTieuBienLaiPct: summary.profit.targetMarginPct,
            nhomKeoBienLaiXuong: (margins?.drags ?? []).map(d => ({
              nhom: d.group,
              tyTrongDoanhThuPct: round1(d.sharePct),
              bienLaiPct: round1(d.marginPct),
              laiMatTrieu: m(d.lostProfit),
              bienLaiNeuBoNhomPct: round1(d.marginWithoutPct),
            })),
            dongKhongKhopMaHang: margins ? { doanhThuTrieu: m(margins.unmatched.revenue), tyTrongPct: round1(margins.unmatched.sharePct) } : null,
            chiPhiApDung: summary.expensesApplicable,
            chiPhi: summary.expenses.lines.slice(0, 8).map(l => ({ khoan: l.category, trieu: m(l.amount) })),
            soKhoanChiPhi: summary.expenses.count,
            laiRongTrieu: summary.netProfit !== null ? m(summary.netProfit) : null,
            doanhThuHoaVonTrieu: summary.breakEven.revenueNeeded !== null ? m(summary.breakEven.revenueNeeded) : null,
            ngayQuaHoaVon: summary.breakEven.passedDate,
            tienTrongHangTrieu: m(money.stockValue),
            noNhaCungCapTrieu: m(money.supplierDebt),
          }}
        />

        {/* ---------- Hàng 4: Cần bạn xử lý ---------- */}
        <section
          aria-labelledby="kd-xl"
          className="rounded-[28px] p-2.5"
          style={{ background: 'rgba(255,255,255,.5)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
            <h2 id="kd-xl" className="m-0 text-base font-semibold">
              Cần bạn xử lý{' '}
              <span className="ml-1" style={{ color: actions.length ? C.red : C.muted }}>
                {actions.length}
              </span>
            </h2>
            <span className="text-[12.5px]" style={{ color: C.muted }}>
              Gom từ Kinh doanh · Tồn kho · Cảnh báo
            </span>
          </div>
          {actions.length === 0 ? (
            <Panel className="px-4 py-4 text-sm" style={{ color: C.muted }}>
              Không có việc gì cần xử lý.
            </Panel>
          ) : (
            <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))' }}>
              {actions.map(action => {
                const toneColors = {
                  bad: [C.redSoft, C.redText],
                  warn: [C.amberSoft, C.amberText],
                  info: [C.periSoft, C.periText],
                  neutral: [C.track, C.text2],
                }[action.tone];
                const Icon =
                  action.id.startsWith('shelf') ? LayoutGrid : action.id.startsWith('slow') ? Clock : action.id.startsWith('sync') ? CloudUpload : action.id.startsWith('alert') ? AlertTriangle : null;
                const body = (
                  <>
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold"
                      style={{ background: toneColors[0], color: toneColors[1] }}
                    >
                      {Icon ? <Icon className="h-4 w-4" aria-hidden="true" /> : action.badge}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{action.title}</span>
                      <span className="mt-0.5 block text-[13px]" style={{ color: C.muted }}>
                        {action.sub}
                      </span>
                      <span
                        className="mt-2 inline-block rounded-full px-2 py-0.5 text-xs font-semibold"
                        style={{ background: toneColors[0], color: toneColors[1] }}
                      >
                        {action.tag}
                      </span>
                    </span>
                  </>
                );
                return action.target ? (
                  <button
                    key={action.id}
                    type="button"
                    onClick={() => onNavigate(action.target!)}
                    className="flex items-start gap-3 text-left"
                    style={{
                      background: '#FFFFFF',
                      backgroundClip: 'padding-box',
                      border: '6px solid rgba(255,255,255,.62)',
                      borderRadius: 24,
                      padding: 14,
                      color: C.navy,
                    }}
                  >
                    {body}
                  </button>
                ) : (
                  <Panel key={action.id} className="flex items-start gap-3" style={{ padding: 14 }}>
                    {body}
                  </Panel>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <Modal isOpen={unmatchedOpen} onClose={() => setUnmatchedOpen(false)} title="Dòng hóa đơn không khớp mã hàng" size="lg">
        <div className="flex flex-col gap-3 p-5 text-sm text-slate-700">
          <p className="m-0">
            Các mã dưới đây có trên hóa đơn ({period.label}) nhưng không tìm thấy trong danh mục hàng hóa, và hóa đơn cũng không ghi giá
            nhập — thường do mã đã xóa, đổi mã, hoặc mã KiotViet khác mã trong app. Thêm lại hoặc sửa mã cho khớp thì lãi gộp sẽ chính xác.
          </p>
          <div className="max-h-[50vh] overflow-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-[13px]">
              <thead className="sticky top-0 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-3 py-2 font-medium">Mã</th>
                  <th className="px-3 py-2 font-medium">Tên trên hóa đơn</th>
                  <th className="px-3 py-2 text-right font-medium">SL</th>
                  <th className="px-3 py-2 text-right font-medium">Doanh thu</th>
                </tr>
              </thead>
              <tbody>
                {unmatchedLines.slice(0, 100).map(l => (
                  <tr key={`${l.sku}-${l.name}`} className="border-t border-slate-100">
                    <td className="px-3 py-1.5 font-medium">{l.sku || '—'}</td>
                    <td className="px-3 py-1.5">{l.name || '—'}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{l.quantity}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{trUnit(l.revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {unmatchedLines.length > 100 && <p className="m-0 text-xs text-slate-500">Hiện 100 / {unmatchedLines.length} mã có doanh thu lớn nhất.</p>}
        </div>
      </Modal>

      <TargetDialog
        isOpen={targetOpen}
        onClose={() => setTargetOpen(false)}
        monthKey={period.start.slice(0, 7)}
        targets={targets}
        suggestion={lyFull}
        suggestionLabel={lyMonthLabel}
        onSave={next => {
          onUpdateTargets(next);
          setTargetOpen(false);
        }}
      />
    </div>
  );
};

/* ============================================================
   Thành phần nhỏ
   ============================================================ */

const Tile: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <Panel className="flex min-w-0 flex-col gap-1.5 px-5 py-[18px]">
    <div className="text-sm" style={{ color: C.muted }}>
      {title}
    </div>
    {children}
  </Panel>
);

const BigNumber: React.FC<{ value: string; unit: string; color?: string }> = ({ value, unit, color }) => (
  <div className="flex items-baseline gap-1.5">
    <span className="text-[30px] font-light tracking-tight" style={{ color }}>
      {value}
    </span>
    <span style={{ color: C.muted }}>{unit}</span>
  </div>
);

const NotEnough: React.FC<{ text: string; loading?: boolean; action?: { label: string; onClick: () => void } }> = ({
  text,
  loading,
  action,
}) => (
  <div className="flex flex-1 flex-col justify-center gap-2 text-[13px]" style={{ color: C.muted }}>
    {loading ? <span>Đang tải đơn của tháng…</span> : <span>{text}</span>}
    {!loading && action && (
      <button
        type="button"
        onClick={action.onClick}
        className="self-start rounded-full px-3 py-1.5 text-xs font-semibold"
        style={{ background: C.amberSoft, color: C.amberText }}
      >
        {action.label}
      </button>
    )}
  </div>
);

const MoneyRow: React.FC<{ color: string; label: string; value: number; ratio: number; note: string }> = ({
  color,
  label,
  value,
  ratio,
  note,
}) => (
  <div>
    <div className="flex items-baseline justify-between gap-2">
      <span className="flex items-center gap-2">
        <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: color }} />
        {label}
      </span>
      <strong className="font-semibold tabular-nums">{trUnit(value)}</strong>
    </div>
    <div className="mt-1.5 h-2 overflow-hidden rounded-full" style={{ background: C.track }}>
      <div className="h-full" style={{ width: `${Math.max(0, Math.min(100, ratio * 100))}%`, background: color }} />
    </div>
    <div className="mt-1 text-[12.5px]" style={{ color: C.muted }}>
      {note}
    </div>
  </div>
);

const Row: React.FC<{
  label: React.ReactNode;
  value: string;
  strong?: boolean;
  muted?: boolean;
  divider?: boolean;
  color?: string;
}> = ({ label, value, strong, muted, divider, color }) => (
  <div
    className="flex justify-between gap-3"
    style={{
      color: muted ? C.muted : undefined,
      paddingTop: divider ? 8 : undefined,
      borderTop: divider ? `1px solid ${C.line}` : undefined,
    }}
  >
    <dt className={strong ? 'font-semibold' : undefined}>{label}</dt>
    <dd className={`m-0 tabular-nums ${strong ? 'font-semibold' : ''}`} style={{ color }}>
      {value}
    </dd>
  </div>
);

/* ---------- Biểu đồ cộng dồn ---------- */

const niceMax = (value: number) => {
  if (value <= 0) return 1_000_000;
  const exp = Math.pow(10, Math.floor(Math.log10(value)));
  const steps = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
  for (const s of steps) if (s * exp >= value) return s * exp;
  return 10 * exp;
};

const CumulativeChart: React.FC<{ summary: ReturnType<typeof buildBusinessSummary> }> = ({ summary }) => {
  const W = 820;
  const X0 = 52;
  const X1 = 800;
  const Y0 = 268;
  const Y1 = 16;
  const { period } = summary;
  // Trục ngang = ngày thứ mấy của kỳ (kỳ so sánh có thể dài hơn 1–2 ngày, vd tháng âm 29/30).
  const span = Math.max(summary.totalDays, ...summary.cumulative.map(s => s.points.length));
  const allMax = Math.max(summary.target?.revenue ?? 0, ...summary.cumulative.map(s => s.points[s.points.length - 1] ?? 0));
  const yMax = niceMax(allMax * 1.05);
  const xOf = (day: number) => X0 + ((day - 1) * (X1 - X0)) / Math.max(1, span - 1);
  const yOf = (v: number) => Y0 - (v / yMax) * (Y0 - Y1);
  const path = (pts: number[]) => pts.map((v, i) => `${i ? 'L' : 'M'}${xOf(i + 1).toFixed(1)} ${yOf(v).toFixed(1)}`).join(' ');
  const current = summary.cumulative[0];
  const lastIdx = current ? current.points.length - 1 : -1;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map(f => f * yMax);
  const step = Math.max(1, Math.round((span - 1) / 6));
  const dayTicks = Array.from(
    new Set([...Array.from({ length: Math.floor((span - 1) / step) + 1 }, (_, i) => 1 + i * step), summary.elapsedDays])
  )
    .filter(d => d >= 1 && d <= span)
    .sort((a, b) => a - b)
    .filter((d, i, arr) => i === 0 || d - arr[i - 1] >= Math.max(1, step * 0.6) || d === summary.elapsedDays);
  const tickLabel = (d: number) => dmy(addDaysKey(period.start, d - 1)).slice(0, 5);
  const describe = summary.cumulative
    .map(s => `${s.label}: ${trUnit(s.points[Math.min(s.points.length, summary.elapsedDays) - 1] ?? 0)}`)
    .join('; ');

  // Nhãn cuối đường của các kỳ so sánh: đặt dưới đầu đường, đẩy xuống nếu sát nhau (< 15px).
  const endLabels = summary.cumulative
    .slice(1)
    .map(s => ({ label: s.label, value: s.points[s.points.length - 1] ?? 0 }))
    .sort((a, b) => b.value - a.value)
    .reduce<{ label: string; value: number; y: number }[]>((acc, item) => {
      let y = yOf(item.value) + 16;
      const prev = acc[acc.length - 1];
      if (prev && y - prev.y < 15) y = prev.y + 15;
      acc.push({ ...item, y: Math.min(y, Y0 - 4) });
      return acc;
    }, []);

  if (!current || summary.elapsedDays <= 0) {
    return (
      <p className="m-0 mt-6 text-sm" style={{ color: C.muted }}>
        Kỳ này chưa có ngày nào để vẽ.
      </p>
    );
  }

  return (
    <div className="-mx-1 mt-2.5 overflow-x-auto px-1">
      <svg
        viewBox={`0 0 ${W} 300`}
        role="img"
        aria-label={`Doanh thu cộng dồn ${period.label}: ${describe}${summary.target ? `; mục tiêu ${trUnit(summary.target.revenue)}` : ''}`}
        className="block h-auto w-full min-w-[600px]"
      >
        {ticks.map(v => (
          <g key={v}>
            <line x1={X0 - 6} x2={X1 + 8} y1={yOf(v)} y2={yOf(v)} stroke={C.line} />
            <text x={X0 - 12} y={yOf(v) + 4} fill={C.muted} fontSize="11" textAnchor="end">
              {v === 0 ? '0' : `${tr(v, 0)} tr`}
            </text>
          </g>
        ))}
        {dayTicks.map(d => (
          <text key={d} x={xOf(d)} y={292} fill={d === summary.elapsedDays ? C.navy : C.muted} fontSize="11" textAnchor="middle">
            {tickLabel(d)}
          </text>
        ))}
        {summary.elapsedDays < summary.totalDays && (
          <line x1={xOf(summary.elapsedDays)} x2={xOf(summary.elapsedDays)} y1={Y1} y2={Y0} stroke="#DADDE7" strokeDasharray="3 4" />
        )}
        {summary.target && (
          <path
            d={`M${xOf(1)} ${yOf(summary.target.revenue / summary.totalDays)} L${xOf(summary.totalDays)} ${yOf(summary.target.revenue)}`}
            fill="none"
            stroke={C.muted}
            strokeWidth={1.5}
            strokeDasharray="6 5"
          />
        )}
        {summary.cumulative
          .slice(1)
          .reverse()
          .map(s => {
            const idx = summary.cumulative.indexOf(s);
            return <path key={s.label} d={path(s.points)} fill="none" stroke={SERIES_COLORS[idx]} strokeWidth={2.5} />;
          })}
        <path d={path(current.points)} fill="none" stroke={C.navy} strokeWidth={3.5} strokeLinecap="round" />
        {lastIdx >= 0 && (
          <>
            <circle cx={xOf(lastIdx + 1)} cy={yOf(current.points[lastIdx])} r={5.5} fill={C.navy} stroke="#FFFFFF" strokeWidth={2} />
            <text
              x={xOf(lastIdx + 1) + (lastIdx + 1 < span * 0.35 ? 10 : -8)}
              y={yOf(current.points[lastIdx]) - 14}
              fill={C.navy}
              fontSize="13"
              fontWeight={600}
              textAnchor={lastIdx + 1 < span * 0.35 ? 'start' : 'end'}
            >
              {summary.isCurrent ? 'Hôm nay' : tickLabel(lastIdx + 1)} {trUnit(current.points[lastIdx])}
            </text>
          </>
        )}
        {endLabels.map(label => (
          <text key={`l${label.label}`} x={X1 + 6} y={label.y} fill={C.periText} fontSize="11.5" textAnchor="end">
            {label.label}: {trUnit(label.value)}
          </text>
        ))}
      </svg>
    </div>
  );
};

/* ---------- Theo giờ (kỳ 1 ngày) ---------- */

const HourlyChart: React.FC<{ summary: ReturnType<typeof buildBusinessSummary>; loading: boolean }> = ({ summary, loading }) => {
  const hourly = summary.hourly;
  if (loading) {
    return (
      <p className="m-0 mt-6 text-sm" style={{ color: C.muted }}>
        Đang tải đơn của ngày…
      </p>
    );
  }
  if (!hourly || hourly.current.every(v => v === 0)) {
    return (
      <p className="m-0 mt-6 text-sm" style={{ color: C.muted }}>
        Ngày này chưa có đơn bán nào.
      </p>
    );
  }
  // Chỉ vẽ giờ mở cửa thật: từ giờ đầu đến giờ cuối có bán (của cả 2 ngày).
  const active = hourly.current.map((v, h) => (v !== 0 || (hourly.compare?.[h] ?? 0) !== 0 ? h : -1)).filter(h => h >= 0);
  const from = Math.min(...active);
  const to = Math.max(...active);
  const hours = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const max = Math.max(1, ...hours.map(h => Math.max(hourly.current[h], hourly.compare?.[h] ?? 0)));
  const H = 196;
  return (
    <>
      <div
        role="img"
        aria-label={`Doanh thu theo giờ ${summary.period.label}`}
        className="mt-4 grid items-end gap-1.5"
        style={{ gridTemplateColumns: `repeat(${hours.length}, minmax(0, 1fr))`, height: 210, borderBottom: '1px solid #E3E6EE' }}
      >
        {hours.map(h => (
          <div
            key={h}
            title={`${h}h: ${trUnit(hourly.current[h])}${hourly.compare ? ` · ${hourly.compareLabel}: ${trUnit(hourly.compare[h])}` : ''}`}
            className="flex h-full items-end justify-center gap-0.5"
          >
            {hourly.compare && (
              <span
                className="w-[40%] rounded-t-[3px]"
                style={{ height: `${Math.max(0, Math.round((Math.max(0, hourly.compare[h]) / max) * H))}px`, background: C.periLight }}
              />
            )}
            <span
              className="w-[40%] rounded-t-[3px]"
              style={{ height: `${Math.max(0, Math.round((Math.max(0, hourly.current[h]) / max) * H))}px`, background: C.navy }}
            />
          </div>
        ))}
      </div>
      <div className="mt-1.5 grid gap-1.5" style={{ gridTemplateColumns: `repeat(${hours.length}, minmax(0, 1fr))` }}>
        {hours.map(h => (
          <div key={h} className="text-center text-xs" style={{ color: C.muted }}>
            {h}h
          </div>
        ))}
      </div>
    </>
  );
};

/* ---------- 12 tháng × 3 năm ---------- */

const MonthBars: React.FC<{ summary: ReturnType<typeof buildBusinessSummary>; onPick: (year: number, month: number) => void }> = ({
  summary,
  onPick,
}) => {
  const H = 196;
  const max = Math.max(1, ...summary.months.flatMap(m => summary.barYears.map(y => m.values[y] ?? 0)));
  const colors = [C.periLight, C.peri, C.navy];
  const year = summary.barYears[2];
  // Tháng được tô viền: các tháng nằm trong kỳ đang xem (năm của cột mới nhất).
  const inPeriod = (m: number) => {
    const first = `${year}-${String(m).padStart(2, '0')}-01`;
    const last = `${year}-${String(m).padStart(2, '0')}-31`;
    return first <= summary.period.end && last >= summary.period.start;
  };
  return (
    <>
      <div
        role="img"
        aria-label={`Doanh thu từng tháng các năm ${summary.barYears.join(', ')}`}
        className="mt-4 grid items-end gap-2"
        style={{ gridTemplateColumns: 'repeat(12, minmax(0, 1fr))', height: 210, borderBottom: '1px solid #E3E6EE' }}
      >
        {summary.months.map(m => (
          <button
            key={m.month}
            type="button"
            onClick={() => onPick(year, m.month)}
            title={summary.barYears.map(y => `${y}: ${m.values[y] === null ? '—' : trUnit(m.values[y] ?? 0)}`).join(' · ')}
            aria-label={`Xem tháng ${m.month}/${year}`}
            className="flex h-full items-end justify-center gap-0.5 rounded-md hover:bg-slate-50"
            style={{ outline: inPeriod(m.month) ? `2px solid ${C.periLight}` : undefined, outlineOffset: 2 }}
          >
            {summary.barYears.map((y, i) => {
              const v = m.values[y];
              const monthEnd = `${y}-${String(m.month).padStart(2, '0')}-31`;
              const partial = y === year && summary.cutoff !== '' && summary.cutoff < monthEnd && summary.cutoff.slice(0, 7) === monthEnd.slice(0, 7);
              return (
                <span
                  key={y}
                  className="w-[30%] rounded-t-[3px]"
                  style={{
                    height: v ? `${Math.max(2, Math.round((v / max) * H))}px` : 0,
                    background: partial ? C.pale2026 : colors[i],
                  }}
                />
              );
            })}
          </button>
        ))}
      </div>
      <div className="mt-1.5 grid gap-2" style={{ gridTemplateColumns: 'repeat(12, minmax(0, 1fr))' }}>
        {summary.months.map(m => (
          <div
            key={m.month}
            className="text-center text-xs"
            style={{ color: inPeriod(m.month) ? C.navy : C.muted, fontWeight: inPeriod(m.month) ? 600 : 400 }}
          >
            T{m.month}
          </div>
        ))}
      </div>
    </>
  );
};

/* ---------- AI phân tích (qua máy chủ: routes/ai.ts /api/ai/business-insight) ---------- */

const AiInsightBox: React.FC<{ periodLabel: string; disabled: boolean; contextData: Record<string, unknown> }> = ({
  periodLabel,
  disabled,
  contextData,
}) => {
  const hash = hashData(contextData);
  const [state, setState] = useState<{ hash: string; text: string; error: boolean; fromCache: boolean } | null>(null);
  const [loading, setLoading] = useState(false);
  // Đổi kỳ → hiện lại kết quả đã lưu (nếu có) của kỳ đó, không gọi AI.
  useEffect(() => {
    const cached = getCachedAiResult(`business-insight-${hash}`, hash);
    setState(cached ? { hash, text: cached, error: false, fromCache: true } : null);
  }, [hash]);

  const run = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/ai/business-insight', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(await getAuthHeaders()) },
        body: JSON.stringify({ contextData: JSON.stringify(contextData) }),
      });
      const json = (await res.json().catch(() => ({}))) as { result?: string; error?: string };
      if (!res.ok || !json.result) {
        setState({ hash, text: json.error || 'AI chưa trả lời được, thử lại sau.', error: true, fromCache: false });
        return;
      }
      setCachedAiResult(`business-insight-${hash}`, hash, json.result);
      setState({ hash, text: json.result, error: false, fromCache: false });
    } catch {
      setState({ hash, text: 'Không kết nối được tới máy chủ AI.', error: true, fromCache: false });
    } finally {
      setLoading(false);
    }
  };

  const current = state && state.hash === hash ? state : null;
  return (
    <Panel as="section" labelledBy="kd-ai" className="px-5 py-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 id="kd-ai" className="m-0 flex items-center gap-2 text-base font-semibold">
            <Sparkles className="h-[18px] w-[18px]" style={{ color: C.periText }} aria-hidden="true" />
            CFO Brain phân tích · {periodLabel}
          </h2>
          <p className="m-0 mt-0.5 text-[13px]" style={{ color: C.muted }}>
            AI đọc đúng các con số trên màn này rồi viết nhận xét và việc nên làm. Mỗi lần bấm gọi AI một lần; kết quả lưu 4 giờ trên máy này.
          </p>
        </div>
        <button
          type="button"
          onClick={run}
          disabled={loading || disabled}
          className="flex h-11 items-center gap-2 rounded-full px-5 text-sm font-semibold text-white disabled:opacity-40"
          style={{ background: C.navy }}
        >
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          {loading ? 'Đang phân tích…' : current && !current.error ? 'Phân tích lại' : 'Nhờ AI phân tích kỳ này'}
        </button>
      </div>
      {current && (
        <div
          className="mt-4 rounded-2xl px-4 py-3 text-sm leading-relaxed"
          style={{ background: current.error ? C.redSoft : C.periSoft, color: current.error ? C.redText : '#2A2F45' }}
        >
          {current.error ? (
            current.text
          ) : (
            <>
              <div
                className="prose prose-sm max-w-none [&_p]:my-1.5 [&_ul]:my-1.5"
                dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(marked.parse(current.text) as string) }}
              />
              <div className="mt-2 text-xs" style={{ color: C.periText }}>
                {current.fromCache ? 'Kết quả đã lưu' : 'Vừa phân tích'} · AI có thể sai, đối chiếu với số liệu phía trên trước khi quyết định
              </div>
            </>
          )}
        </div>
      )}
    </Panel>
  );
};

/* ---------- Hộp đặt mục tiêu ---------- */

/** "+10%", "−5%", "0%" — làm tròn 1 số lẻ. */
const fmtGrowth = (value: number) => {
  const r = Math.round(value * 10) / 10;
  const text = Math.abs(r).toLocaleString('vi-VN', { maximumFractionDigits: 1 });
  return r > 0 ? `+${text}%` : r < 0 ? `−${text}%` : '0%';
};

const GROWTH_PRESETS = [0, 5, 10, 15, 20];

const TargetDialog: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  monthKey: string;
  targets: MonthlyTargets;
  /** Doanh thu cả tháng cùng kỳ năm trước (đồng) — mục tiêu mặc định. */
  suggestion: number | null;
  suggestionLabel: string;
  onSave: (next: MonthlyTargets) => void;
}> = ({ isOpen, onClose, monthKey, targets, suggestion, suggestionLabel, onSave }) => {
  const { year, month } = parseMonthKey(monthKey);
  const existing = targets[monthKey];
  const [revenue, setRevenue] = useState('');
  const [growth, setGrowth] = useState('');
  const [margin, setMargin] = useState('');
  const [showMargin, setShowMargin] = useState(false);

  const toText = (value: number) => String(Math.round(value * 10) / 10).replace('.', ',');
  const parse = (text: string) => Number(text.replace(/\s/g, '').replace('−', '-').replace('%', '').replace(',', '.'));
  const revenueFromGrowth = (g: number) => (suggestion ? (suggestion * (1 + g / 100)) / 1_000_000 : 0);

  useEffect(() => {
    if (!isOpen) return;
    // Chưa đặt riêng → điền sẵn bằng cùng kỳ năm ngoái (0%), đúng mục tiêu mặc định đang dùng trên màn.
    const base = existing?.revenue ?? suggestion ?? 0;
    setRevenue(base > 0 ? toText(base / 1_000_000) : '');
    setGrowth(suggestion && base > 0 ? toText((base / suggestion - 1) * 100) : '');
    setMargin(existing?.grossMarginPct ? toText(existing.grossMarginPct) : '');
    setShowMargin(Boolean(existing?.grossMarginPct));
  }, [isOpen, existing, suggestion]);

  const onGrowthChange = (text: string) => {
    setGrowth(text);
    const g = parse(text);
    if (text.trim() !== '' && Number.isFinite(g) && revenueFromGrowth(g) > 0) setRevenue(toText(revenueFromGrowth(g)));
  };
  const onRevenueChange = (text: string) => {
    setRevenue(text);
    const r = parse(text);
    if (suggestion && text.trim() !== '' && Number.isFinite(r) && r > 0) setGrowth(toText(((r * 1_000_000) / suggestion - 1) * 100));
  };

  const revenueValue = parse(revenue);
  const marginValue = parse(margin);
  const growthValue = parse(growth);
  const valid =
    revenue.trim() !== '' &&
    Number.isFinite(revenueValue) &&
    revenueValue > 0 &&
    (margin.trim() === '' || (Number.isFinite(marginValue) && marginValue > 0 && marginValue < 100));

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Mục tiêu tháng ${month}/${year}`} size="sm">
      <form
        className="flex flex-col gap-4 p-6"
        onSubmit={e => {
          e.preventDefault();
          if (!valid) return;
          onSave({
            ...targets,
            [monthKey]: {
              revenue: Math.round(revenueValue * 1_000_000),
              ...(margin.trim() !== '' ? { grossMarginPct: marginValue } : {}),
            },
          });
        }}
      >
        {suggestion !== null && (
          <div className="flex flex-col gap-2 text-sm font-medium text-slate-800">
            <label htmlFor="kd-growth">Tăng so với {suggestionLabel}</label>
            <div className="grid grid-cols-5 gap-1.5">
              {GROWTH_PRESETS.map(g => {
                const active = growth.trim() !== '' && Number.isFinite(growthValue) && Math.abs(growthValue - g) < 0.05;
                return (
                  <button
                    key={g}
                    type="button"
                    onClick={() => onGrowthChange(String(g))}
                    aria-pressed={active}
                    className="h-10 rounded-full px-1 text-[13px] font-semibold"
                    style={active ? { background: C.navy, color: '#FFFFFF' } : { background: C.track, color: C.navy }}
                  >
                    {g === 0 ? '0%' : `+${g}%`}
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-2">
              <input
                id="kd-growth"
                inputMode="decimal"
                value={growth}
                onChange={e => onGrowthChange(e.target.value)}
                placeholder="vd 12"
                className="h-11 w-28 rounded-xl border border-slate-300 px-3 text-base font-normal"
              />
              <span className="text-sm font-normal text-slate-500">% (gõ số âm nếu muốn thấp hơn năm ngoái)</span>
            </div>
          </div>
        )}
        <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-800">
          Doanh thu mục tiêu (triệu đồng)
          <input
            inputMode="decimal"
            value={revenue}
            onChange={e => onRevenueChange(e.target.value)}
            placeholder="vd 320"
            className="h-11 rounded-xl border border-slate-300 px-3 text-base font-normal"
            autoFocus={suggestion === null}
          />
          {suggestion !== null && (
            <span className="text-xs font-normal text-slate-500">
              {suggestionLabel.charAt(0).toUpperCase() + suggestionLabel.slice(1)} bán được {trUnit(suggestion)}.
            </span>
          )}
        </label>
        {showMargin ? (
          <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-800">
            Biên lãi gộp mong muốn (%) — không bắt buộc
            <input
              inputMode="decimal"
              value={margin}
              onChange={e => setMargin(e.target.value)}
              placeholder="vd 40"
              className="h-11 rounded-xl border border-slate-300 px-3 text-base font-normal"
            />
          </label>
        ) : (
          <button
            type="button"
            onClick={() => setShowMargin(true)}
            className="self-start text-[13px] font-medium underline underline-offset-2"
            style={{ color: C.muted }}
          >
            + Thêm mục tiêu biên lãi
          </button>
        )}
        <div className="flex flex-wrap justify-between gap-2 pt-1">
          {existing ? (
            <button
              type="button"
              onClick={() => {
                const next = { ...targets };
                delete next[monthKey];
                onSave(next);
              }}
              className="h-11 rounded-full px-4 text-sm font-medium text-rose-700 hover:bg-rose-50"
            >
              {suggestion !== null ? 'Về mặc định (bằng năm ngoái)' : 'Xóa mục tiêu'}
            </button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="h-11 rounded-full px-4 text-sm font-medium text-slate-700 hover:bg-slate-100">
              Hủy
            </button>
            <button
              type="submit"
              disabled={!valid}
              className="h-11 rounded-full px-5 text-sm font-semibold text-white disabled:opacity-40"
              style={{ background: C.navy }}
            >
              Lưu mục tiêu
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
};

export default BusinessDashboard;
