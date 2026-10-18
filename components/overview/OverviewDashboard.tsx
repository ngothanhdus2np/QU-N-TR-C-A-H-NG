import React, { useMemo, useRef } from 'react';
import {
  AlertTriangle,
  ChevronRight,
  Clock,
  CloudUpload,
  Inbox,
  LayoutGrid,
  PackagePlus,
  Sparkles,
  UserRound,
} from 'lucide-react';
import type { AppAlert, AppData } from '../../types';
import {
  ActionItem,
  ActionTone,
  buildActionItems,
  buildInsight,
  buildModels,
  buildRevenueSummary,
  buildShelfHealth,
  formatMoneyShort,
  greetingFor,
  weekdayLong,
} from '../../src/lib/overviewMetrics';
import { CardSkeleton } from '../shared/ui/Skeleton';
import { parseShelfLocation } from '../../src/lib/shelfMap';

/**
 * Màn Tổng quan của "Bố cục mới" (LAYOUT-SIDEBAR-01, giai đoạn 1).
 * Dựng theo bản thiết kế "CFO Brain 4.0 – Tổng quan": 5 ô số liệu, việc cần xử lý,
 * doanh thu 7 ngày, sức khỏe kệ hàng, gợi ý cải thiện.
 *
 * Mọi số liệu tính trong src/lib/overviewMetrics.ts (có test) — file này chỉ vẽ.
 * Class màu dùng slate/indigo/white để hệ theme map sang bộ màu đang chọn.
 */

interface Props {
  data: AppData;
  isLoading?: boolean;
  alerts?: AppAlert[];
  offlinePendingCount?: number;
  onDrainOfflineQueue?: () => Promise<{ synced: number; failed: number }>;
  onNavigate: (tabId: string) => void;
}

/* Màu dữ liệu (lưới kệ, biểu đồ) — cố định, không theo theme, để nghĩa màu không đổi. */
const DATA_BLUE = '#2B5C8A';
const DATA_BLUE_LIGHT = '#A9C8E6';
const DATA_ORANGE = '#C2410C';

const TAG_CLASS: Record<ActionTone, string> = {
  accent: 'bg-indigo-50 text-indigo-700',
  amber: 'bg-amber-50 text-amber-700',
  info: 'bg-blue-50 text-blue-700',
  neutral: 'bg-slate-100 text-slate-700',
};

const KIND_ICON: Record<ActionItem['kind'], React.ElementType> = {
  shelf: LayoutGrid,
  alert: AlertTriangle,
  slow: Clock,
  sync: CloudUpload,
};

const pctText = (value: number | null, digits = 0) =>
  value === null ? '' : `${value > 0 ? '+' : ''}${value.toFixed(digits).replace('.', ',')}%`;

const Card: React.FC<{ className?: string; children: React.ReactNode }> = ({ className = '', children }) => (
  <div className={`rounded-2xl border border-slate-200 bg-white ${className}`}>{children}</div>
);

const Kpi: React.FC<{
  label: string;
  value: string;
  unit?: string;
  note?: string;
  noteTone?: 'good' | 'bad' | 'muted' | 'accent';
  dot?: string;
}> = ({ label, value, unit, note, noteTone = 'muted', dot }) => (
  <Card className="px-4 py-3.5 md:px-5 md:py-4">
    <p className="flex items-center gap-1.5 text-sm text-slate-600">
      {dot && <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: dot }} aria-hidden="true" />}
      {label}
    </p>
    <p className="mt-1.5 flex items-baseline gap-1.5">
      <span className="text-2xl font-semibold leading-none tracking-tight text-slate-900 md:text-[28px]">{value}</span>
      {unit && <span className="text-sm text-slate-600">{unit}</span>}
    </p>
    {note && (
      <p
        className={`mt-2 text-xs font-medium ${
          noteTone === 'good'
            ? 'text-emerald-700'
            : noteTone === 'bad'
              ? 'text-rose-700'
              : noteTone === 'accent'
                ? 'text-indigo-700'
                : 'text-slate-600'
        }`}
      >
        {note}
      </p>
    )}
  </Card>
);

const OverviewDashboard: React.FC<Props> = ({
  data,
  isLoading = false,
  alerts = [],
  offlinePendingCount = 0,
  onDrainOfflineQueue,
  onNavigate,
}) => {
  const listRef = useRef<HTMLElement>(null);
  const products = useMemo(() => data.posProducts || [], [data.posProducts]);
  const orders = useMemo(() => data.posOrders || [], [data.posOrders]);
  // Mốc thời gian chốt lại mỗi khi dữ liệu đổi — tránh số nhảy theo từng lần re-render.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const now = useMemo(() => new Date(), [orders, products]);

  const revenue = useMemo(
    () => buildRevenueSummary(orders, products, now, data.inventoryTransactions),
    [orders, products, now, data.inventoryTransactions]
  );
  const models = useMemo(() => buildModels(products), [products]);
  const shelves = useMemo(() => buildShelfHealth(models), [models]);
  const actions = useMemo(
    () =>
      buildActionItems({
        models,
        shelves,
        orders,
        products,
        inventoryTransactions: data.inventoryTransactions,
        alerts,
        offlinePendingCount,
        now,
      }),
    [models, shelves, orders, products, data.inventoryTransactions, alerts, offlinePendingCount, now]
  );
  const insight = useMemo(() => buildInsight(models, revenue), [models, revenue]);

  if (isLoading && products.length === 0 && orders.length === 0) {
    return (
      <div className="mx-auto max-w-[1400px] space-y-4 py-6">
        <div className="grid grid-cols-[repeat(auto-fit,minmax(190px,1fr))] gap-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <CardSkeleton key={i} />
          ))}
        </div>
        <CardSkeleton />
      </div>
    );
  }

  const today = formatMoneyShort(revenue.today);
  const monthProfit = formatMoneyShort(revenue.monthProfit);
  const week = formatMoneyShort(revenue.last7Total);
  const highImpact = actions.filter(a => a.impact === 'high').length;
  const { totals } = shelves;
  const fullPct = totals.displayed > 0 ? Math.round((totals.full / totals.displayed) * 100) : null;
  const maxBar = Math.max(1, ...revenue.last7.map(d => d.revenue));
  const attention = shelves.shelves.filter(s => s.status === 'broken');
  const shownShelves = shelves.shelves.slice(0, 40);
  // Bấm 1 ô kệ → mở Sơ đồ kệ chọn sẵn đúng kệ/mặt đó (chỉ khi đang chia theo Vị trí và đọc được mã kệ)
  const openShelf = (label?: string) => {
    if (shelves.groupedBy === 'location' && label && parseShelfLocation(label)) {
      onNavigate(`shelf-map?shelf=${encodeURIComponent(label)}`);
    } else {
      onNavigate('shelf-map');
    }
  };
  const [lead, ...rest] = actions;

  const handleAction = (item: ActionItem) => {
    if (item.kind === 'sync') {
      void onDrainOfflineQueue?.();
      return;
    }
    if (item.target) onNavigate(item.target);
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-4 py-6 font-[inherit]">
      {/* ---------- Lời chào ---------- */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 md:text-[28px]">
            {greetingFor(now)}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {weekdayLong(now)}, {String(now.getDate()).padStart(2, '0')}/{String(now.getMonth() + 1).padStart(2, '0')} · Hôm nay{' '}
            {revenue.todayOrders} đơn
            {revenue.todayReturns > 0 ? `, ${revenue.todayReturns} phiếu trả` : ''}
            {actions.length > 0 ? ` · ${actions.length} việc cần bạn xem` : ' · không có việc nào cần bạn quyết'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onNavigate('goods-purchase')}
            className="flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800 hover:bg-slate-50"
          >
            <PackagePlus className="h-4 w-4" aria-hidden="true" />
            Nhập hàng
          </button>
          {actions.length > 0 && (
            <button
              type="button"
              onClick={() => listRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
              className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              Xử lý {actions.length} việc
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* ---------- 5 ô số liệu ---------- */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-[repeat(auto-fit,minmax(190px,1fr))]">
        <Kpi
          label="Doanh thu hôm nay"
          value={today.value}
          unit={today.unit}
          note={
            revenue.todayChangePct === null
              ? 'Chưa có số tuần trước để so'
              : `${pctText(revenue.todayChangePct)} so với ${weekdayLong(now).toLowerCase()} trước`
          }
          noteTone={revenue.todayChangePct === null ? 'muted' : revenue.todayChangePct >= 0 ? 'good' : 'bad'}
        />
        <Kpi
          label={`Lãi gộp tháng ${now.getMonth() + 1}`}
          value={monthProfit.value}
          unit={monthProfit.unit}
          note={
            revenue.monthMarginPct === null
              ? 'Chưa có doanh thu tháng này'
              : `Biên ${Math.round(revenue.monthMarginPct)}%${
                  revenue.prevMonthMarginPct !== null
                    ? ` · tháng ${now.getMonth() === 0 ? 12 : now.getMonth()} là ${Math.round(revenue.prevMonthMarginPct)}%`
                    : ''
                }`
          }
        />
        <Kpi
          label="Mã còn đủ size"
          dot={DATA_BLUE}
          value={String(totals.full)}
          unit={`/ ${totals.displayed} mã`}
          note={fullPct === null ? 'Chưa có hàng trên kệ' : `${fullPct}% số mã đang bày`}
        />
        <Kpi
          label="Mã gãy size"
          dot={DATA_ORANGE}
          value={String(totals.broken)}
          unit="mã"
          note="Còn 1–2 đôi"
          noteTone={totals.broken > 0 ? 'accent' : 'muted'}
        />
        <Kpi
          label="Cần bạn xử lý"
          dot={DATA_ORANGE}
          value={String(actions.length)}
          unit="việc"
          note={highImpact > 0 ? `${highImpact} việc ảnh hưởng lớn` : actions.length ? 'Không có việc gấp' : 'Mọi thứ đang ổn'}
          noteTone={highImpact > 0 ? 'accent' : 'muted'}
        />
      </div>

      <div className="flex flex-wrap items-start gap-4">
        {/* ---------- Việc cần xử lý ---------- */}
        <section
          ref={listRef}
          aria-labelledby="overview-actions"
          className="min-w-0 flex-[999_1_560px] scroll-mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-2"
        >
          <div className="flex items-center justify-between px-3 pb-2 pt-2">
            <h2 id="overview-actions" className="text-base font-semibold text-slate-900">
              Cần bạn xử lý{' '}
              {actions.length > 0 && <span className="ml-1 text-indigo-700">{actions.length}</span>}
            </h2>
            <span className="text-xs text-slate-600">Sắp theo mức ảnh hưởng</span>
          </div>

          {actions.length === 0 && (
            <Card className="flex items-center gap-3 px-5 py-8">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                <Inbox className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <p className="text-sm font-semibold text-slate-900">Không có việc nào cần bạn quyết</p>
                <p className="text-sm text-slate-600">Tồn kho, đơn hàng và đồng bộ đều ổn.</p>
              </div>
            </Card>
          )}

          {lead && (
            <LeadAction item={lead} onAction={handleAction} onNavigate={onNavigate} />
          )}

          {rest.length > 0 && (
            <ul className="px-3">
              {rest.map((item, index) => {
                const Icon = KIND_ICON[item.kind];
                return (
                  <li key={item.id} className={index < rest.length - 1 ? 'border-b border-slate-200' : ''}>
                    <button
                      type="button"
                      onClick={() => handleAction(item)}
                      className="flex w-full items-center gap-3 py-3.5 text-left"
                    >
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${TAG_CLASS[item.tag.tone]}`}
                      >
                        <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-slate-900">{item.title}</span>
                        <span className="block truncate text-sm text-slate-600">{item.subtitle}</span>
                      </span>
                      <span
                        className={`hidden shrink-0 rounded-md px-2 py-1 text-xs font-semibold sm:inline ${TAG_CLASS[item.tag.tone]}`}
                      >
                        {item.tag.label}
                      </span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* ---------- Cột phải ---------- */}
        <div className="flex min-w-0 flex-[1_1_340px] flex-col gap-4">
          {/* Doanh thu 7 ngày */}
          <Card className="p-5">
            <div className="flex items-baseline justify-between">
              <h2 className="text-base font-semibold text-slate-900">Doanh thu 7 ngày</h2>
              <span className="text-xs text-slate-600">
                {revenue.last7[0]?.key.slice(8, 10)}/{revenue.last7[0]?.key.slice(5, 7)} –{' '}
                {revenue.last7[6]?.key.slice(8, 10)}/{revenue.last7[6]?.key.slice(5, 7)}
              </span>
            </div>
            <p className="mt-2 flex flex-wrap items-baseline gap-2">
              <span className="text-2xl font-semibold tracking-tight text-slate-900">
                {week.value} {week.unit}
              </span>
              {revenue.last7ChangePct !== null && (
                <span
                  className={`text-sm font-medium ${revenue.last7ChangePct >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}
                >
                  {pctText(revenue.last7ChangePct)} so với tuần trước
                </span>
              )}
            </p>
            <div
              role="img"
              aria-label={`Doanh thu 7 ngày: ${revenue.last7
                .map(d => `${d.label} ${formatMoneyShort(d.revenue).value} ${formatMoneyShort(d.revenue).unit}`)
                .join(', ')}`}
              className="mt-4 grid h-40 grid-cols-7 items-end gap-2 border-b border-slate-200 pb-1"
            >
              {revenue.last7.map((day, index) => {
                const isToday = index === revenue.last7.length - 1;
                const short = day.revenue >= 1_000_000
                  ? (day.revenue / 1_000_000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })
                  : day.revenue > 0
                    ? `${Math.round(day.revenue / 1000)}k`
                    : '0';
                return (
                  <div key={day.key} className="flex h-full flex-col items-center justify-end gap-1">
                    <span className="text-[11px] tabular-nums text-slate-600">{short}</span>
                    <div
                      className={`w-full max-w-[34px] rounded-t-md ${isToday ? 'bg-indigo-600' : ''}`}
                      style={{
                        height: `${Math.max(2, Math.round((day.revenue / maxBar) * 112))}px`,
                        backgroundColor: isToday ? undefined : DATA_BLUE,
                      }}
                    />
                  </div>
                );
              })}
            </div>
            <div className="mt-1.5 grid grid-cols-7 gap-2">
              {revenue.last7.map(day => (
                <span key={day.key} className="text-center text-xs leading-tight text-slate-600">
                  {day.label}
                </span>
              ))}
            </div>
            <button
              type="button"
              onClick={() => onNavigate('report-sales')}
              className="mt-3 flex min-h-[40px] items-center gap-1 text-sm font-medium text-slate-800 hover:text-indigo-700"
            >
              Xem báo cáo bán hàng
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </Card>

          {/* Sức khỏe kệ hàng */}
          <Card className="p-5">
            <div className="flex items-baseline justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                {shelves.groupedBy === 'location' ? 'Sức khỏe kệ hàng' : 'Sức khỏe nhóm hàng'}
              </h2>
              <span className="text-xs text-slate-600">
                {shelves.shelves.length} {shelves.groupedBy === 'location' ? 'kệ' : 'nhóm'}
              </span>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-3 text-xs text-slate-700">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: DATA_BLUE }} />
                Đủ size
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: DATA_BLUE_LIGHT }} />
                Thiếu vài size
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: DATA_ORANGE }} />
                Gãy size nhiều
              </span>
            </div>
            {shownShelves.length === 0 ? (
              <p className="mt-4 text-sm text-slate-600">Chưa có hàng nào còn tồn trên kệ.</p>
            ) : (
              <div className="mt-3 grid grid-cols-8 gap-1.5">
                {shownShelves.map(shelf => {
                  const bg =
                    shelf.status === 'broken' ? DATA_ORANGE : shelf.status === 'partial' ? DATA_BLUE_LIGHT : DATA_BLUE;
                  const fg = shelf.status === 'partial' ? '#12324F' : '#FFFFFF';
                  return (
                    <button
                      type="button"
                      key={shelf.key}
                      onClick={() => openShelf(shelf.label)}
                      title={`${shelf.label}: ${shelf.displayed} mã · ${shelf.full} đủ size · ${shelf.partial} thiếu vài size · ${shelf.broken} gãy size — bấm để mở Sơ đồ kệ`}
                      aria-label={`${shelf.label}, mở trên Sơ đồ kệ`}
                      className="flex h-[34px] items-center justify-center rounded-lg font-mono text-[11px] font-semibold transition hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
                      style={{ backgroundColor: bg, color: fg }}
                    >
                      {shelf.short}
                    </button>
                  );
                })}
              </div>
            )}
            {shelves.shelves.length > shownShelves.length && (
              <p className="mt-2 text-xs text-slate-600">
                và {shelves.shelves.length - shownShelves.length} {shelves.groupedBy === 'location' ? 'kệ' : 'nhóm'} khác
              </p>
            )}
            {shelves.groupedBy === 'group' && shownShelves.length > 0 && (
              <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-700">
                Phần lớn hàng hóa chưa có <strong className="font-semibold">Vị trí</strong> nên đang tạm chia theo nhóm hàng.
                Điền ô Vị trí (ví dụ “Kệ 12”) trong Hàng hóa để thấy đúng từng kệ.
              </p>
            )}
            {shelves.groupedBy === 'location' && shelves.unassigned > 0 && (
              <p className="mt-2 text-xs text-slate-600">{shelves.unassigned} mã đang bày chưa có vị trí kệ.</p>
            )}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
              {attention.length > 0 ? (
                <span className="text-slate-600">
                  Cần chú ý:{' '}
                  <strong className="font-semibold text-slate-900">
                    {attention
                      .slice(0, 4)
                      .map(s => s.label)
                      .join(' · ')}
                    {attention.length > 4 ? ` +${attention.length - 4}` : ''}
                  </strong>
                </span>
              ) : (
                <span className="text-slate-600">Chưa có kệ nào gãy size nhiều.</span>
              )}
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate('goods')}
                  className="flex min-h-[40px] items-center gap-1 font-medium text-slate-600 hover:text-indigo-700"
                >
                  Mở hàng hóa
                </button>
                <button
                  type="button"
                  onClick={() => openShelf()}
                  className="flex min-h-[40px] items-center gap-1 font-medium text-slate-800 hover:text-indigo-700"
                >
                  Mở sơ đồ kệ
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          </Card>

          {/* Gợi ý cải thiện */}
          {insight && (
            <section
              aria-labelledby="overview-insight"
              className="rounded-2xl border border-blue-200 bg-blue-50 p-5"
            >
              <h2 id="overview-insight" className="flex items-center gap-2 text-sm font-semibold text-blue-700">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                Gợi ý cải thiện
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-800">{insight.text}</p>
              <p className="mt-2 text-xs text-blue-700">Nguồn: {insight.source}</p>
              <button
                type="button"
                onClick={() => onNavigate(insight.target)}
                className="mt-3 min-h-[40px] rounded-xl border border-blue-200 bg-white px-4 text-sm font-semibold text-blue-700 hover:bg-blue-50"
              >
                {insight.actionLabel}
              </button>
            </section>
          )}
        </div>
      </div>
    </div>
  );
};

/** Thẻ mở rộng cho việc quan trọng nhất (giống bản thiết kế). */
const LeadAction: React.FC<{
  item: ActionItem;
  onAction: (item: ActionItem) => void;
  onNavigate: (tabId: string) => void;
}> = ({ item, onAction, onNavigate }) => {
  const Icon = KIND_ICON[item.kind];
  const detail = item.detail;
  return (
    <article className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5">
      <div className="flex items-start gap-3">
        <span
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${TAG_CLASS[item.tag.tone]}`}
        >
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <h3 className="text-[15px] font-semibold text-slate-900">{item.title}</h3>
            <span className={`shrink-0 rounded-md px-2 py-1 text-xs font-semibold ${TAG_CLASS[item.tag.tone]}`}>
              {item.tag.label}
            </span>
          </div>
          <p className="mt-0.5 text-sm text-slate-600">{item.subtitle}</p>
        </div>
      </div>

      {detail && (
        <div className="grid gap-4 border-t border-slate-100 pt-4 md:grid-cols-3">
          <div>
            <p className="mb-1.5 text-xs font-semibold text-slate-500">Câu hỏi</p>
            <p className="text-[17px] font-medium leading-snug text-slate-900">{detail.question}</p>
          </div>
          <div>
            <p className="mb-1.5 text-xs font-semibold text-slate-500">CFO Brain đã biết</p>
            <dl className="space-y-1.5 text-sm">
              {detail.facts.map(fact => (
                <div key={fact.label} className="flex justify-between gap-3">
                  <dt className="text-slate-600">{fact.label}</dt>
                  <dd className="font-mono font-semibold tabular-nums text-slate-900">{fact.value}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3">
            <p className="flex items-center gap-1.5 text-sm font-semibold text-indigo-700">
              <UserRound className="h-4 w-4" aria-hidden="true" />
              Vì sao cần bạn
            </p>
            <p className="mt-1 text-sm text-slate-800">{detail.why}</p>
            <p className="mt-1.5 text-xs text-indigo-700">Nguồn: {detail.source}</p>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {detail ? (
          <>
            <button
              type="button"
              onClick={() => onNavigate(detail.primaryTarget)}
              className="min-h-[44px] rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              {detail.primaryLabel}
            </button>
            {detail.secondaryLabel && detail.secondaryTarget && (
              <button
                type="button"
                onClick={() => onNavigate(detail.secondaryTarget!)}
                className="min-h-[44px] rounded-xl border border-indigo-200 bg-indigo-50 px-4 text-sm font-semibold text-indigo-700"
              >
                {detail.secondaryLabel}
              </button>
            )}
          </>
        ) : (
          <button
            type="button"
            onClick={() => onAction(item)}
            className="min-h-[44px] rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            {item.kind === 'sync' ? 'Đồng bộ ngay' : 'Xem chi tiết'}
          </button>
        )}
      </div>
    </article>
  );
};

export default OverviewDashboard;
