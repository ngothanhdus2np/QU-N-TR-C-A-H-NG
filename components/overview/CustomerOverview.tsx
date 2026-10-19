import React, { useEffect, useMemo, useState } from 'react';
import { Info } from 'lucide-react';
import type { AppData, POSOrder } from '../../types';
import { addDays, dateKey } from '../../src/lib/overviewMetrics';
import { leafOfPath } from '../../src/lib/inventoryMetrics';
import { daysBetweenInclusive, monthPeriod, yearPeriod } from '../../src/lib/periods';
import {
  OVERVIEW_RULES,
  buildCustomerBehavior,
  buildOrderStats,
  staffingHints,
  sumOrderStats,
  type OrderStats,
} from '../../src/lib/overviewScreens';
import { POS_ORDER_BOOTSTRAP_DAYS, apiService } from '../../services/apiService';
import { C, SCREEN_BG, dmy, m, pct, round1 } from '../dashboard-ui/theme';
import { AiInsightBox, BigNumber, NotEnough, Panel, Tile } from '../dashboard-ui/components';
import { BarColumns } from '../dashboard-ui/BarColumns';
import { PeriodBar, useSharedPeriod } from '../dashboard-ui/PeriodBar';
import { useAuthedJson, useSalesAnchor } from '../dashboard-ui/hooks';
import { CardSkeleton } from '../shared/ui/Skeleton';

/**
 * Màn Khách hàng — hành vi mua (BUSINESS-SCREEN-01 màn 5) — theo bản xem trước "KhachhangV1" đã duyệt 19/10/2026.
 * Công thức: src/lib/overviewScreens.ts (có test), FORMULAS.md mục 18. File này chỉ vẽ.
 * Kỳ ngắn (≤ 62 ngày) tính trực tiếp từ đơn; kỳ dài đọc bảng tính sẵn theo tháng (order_month_stats).
 * Không hiện / không gửi AI tên hay số điện thoại khách — chỉ số đếm.
 */

interface Props {
  data: AppData;
  isLoading?: boolean;
  onNavigate: (tabId: string) => void;
}

const DIRECT_MAX_DAYS = 62;

const CustomerOverview: React.FC<Props> = ({ data, isLoading = false, onNavigate }) => {
  const products = useMemo(() => data.posProducts || [], [data.posProducts]);
  const loadedOrders = useMemo(() => data.posOrders || [], [data.posOrders]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const now = useMemo(() => new Date(), [loadedOrders]);
  const todayKey = dateKey(now);
  const { latestDay, stale } = useSalesAnchor(data.revenue, loadedOrders, todayKey);
  const { period, pick } = useSharedPeriod(todayKey);

  const end = period.end < todayKey ? period.end : todayKey;
  const direct = daysBetweenInclusive(period.start, end) <= DIRECT_MAX_DAYS;

  /* ---- Kỳ ngắn: đơn có sẵn (60 ngày) hoặc tải riêng ---- */
  const bootstrapStart = dateKey(addDays(now, -(POS_ORDER_BOOTSTRAP_DAYS - 1)));
  const covered = period.start >= bootstrapStart;
  const fetchKey = `${period.start}_${end}`;
  const [fetched, setFetched] = useState<{ key: string; orders: POSOrder[]; status: 'loading' | 'done' | 'error' } | null>(null);
  useEffect(() => {
    if (!direct || covered || period.start > end) return undefined;
    let alive = true;
    setFetched({ key: fetchKey, orders: [], status: 'loading' });
    apiService
      .fetchPosOrdersByDateRange(period.start, end)
      .then(({ data: rows, error }) => alive && setFetched({ key: fetchKey, orders: error ? [] : rows, status: error ? 'error' : 'done' }))
      .catch(() => alive && setFetched({ key: fetchKey, orders: [], status: 'error' }));
    return () => {
      alive = false;
    };
  }, [direct, covered, fetchKey, period.start, end]);

  /* ---- Kỳ dài: bảng tính sẵn theo tháng ---- */
  const monthsRes = useAuthedJson<{ rows: (Partial<OrderStats> & { month: string })[] }>('/api/overview/orders?months=36');

  const { stats, loading, partialMonths } = useMemo(() => {
    if (direct) {
      const orders = covered ? loadedOrders : fetched?.key === fetchKey ? fetched.orders : [];
      return {
        stats: buildOrderStats(orders, products, period.start, end),
        loading: !covered && (fetched?.key !== fetchKey || fetched.status === 'loading'),
        partialMonths: false,
      };
    }
    const fromMonth = period.start.slice(0, 7);
    const toMonth = end.slice(0, 7);
    const rows = (monthsRes.data?.rows ?? []).filter(r => r.month >= fromMonth && r.month <= toMonth);
    return {
      stats: sumOrderStats(rows),
      loading: monthsRes.loading,
      partialMonths: period.kind === 'custom',
    };
  }, [direct, covered, loadedOrders, fetched, fetchKey, products, period, end, monthsRes.data, monthsRes.loading]);

  const behavior = useMemo(() => buildCustomerBehavior(stats), [stats]);
  const hints = useMemo(() => staffingHints(behavior), [behavior]);

  if (isLoading) {
    return (
      <div className="grid gap-4 p-4 md:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <CardSkeleton key={i} />
        ))}
      </div>
    );
  }

  const dataEnd = latestDay && latestDay < end ? latestDay : end;
  const dataDays = dataEnd >= period.start ? daysBetweenInclusive(period.start, dataEnd) : 0;
  const perDay = dataDays > 0 ? stats.orders / dataDays : null;
  const periodHasNoData = Boolean(latestDay && latestDay < period.start);
  const latestMonth = latestDay ? monthPeriod(Number(latestDay.slice(0, 4)), Number(latestDay.slice(5, 7))) : null;
  const latestYear = latestDay ? yearPeriod(Number(latestDay.slice(0, 4))) : null;
  const statusText = periodHasNoData
    ? 'chưa có số liệu bán hàng'
    : latestDay && latestDay < end
      ? `số liệu đến ${dmy(latestDay)}`
      : '';
  const maxWeek = Math.max(1, ...behavior.weekdays.map(w => w.orders));
  const customers = (data.posCustomers || []).length;
  const hourLabel = (h: number) => String(h);
  const segLabel = (from: number, to: number) => `${from}h – ${to + 1}h`;
  const hasOrders = stats.orders > 0;

  const aiContext = {
    ky: period.label,
    tuNgay: period.start,
    denNgay: dataEnd,
    soDon: stats.orders,
    donMoiNgay: round1(perDay),
    giaTriTrungBinhNghin: behavior.avgOrder === null ? null : Math.round(behavior.avgOrder / 1000),
    doiMoiDon: round1(behavior.pairsPerOrder),
    doiTraPct: round1(behavior.returnPct),
    tienTraTrieu: m(stats.return_amount),
    donCoKhachPct: round1(behavior.withCustomerPct),
    donTheoGio: behavior.hours.map(h => ({ gio: h.hour, don: h.orders })),
    khungCaoDiem: behavior.peak ? { tu: behavior.peak.from, den: behavior.peak.to + 1, pct: round1(behavior.peak.pct) } : null,
    donTheoThu: behavior.weekdays.map(w => ({ thu: w.label, don: w.orders })),
    nhomTraNhieu: behavior.returnGroups.map(g => ({ nhom: leafOfPath(g.group), daBan: g.sold, daTra: g.returned, pct: round1(g.pct) })),
    canhBao: [
      latestDay && latestDay < end ? `Số liệu bán hàng chỉ đến ${latestDay}` : null,
      !direct && partialMonths ? 'Kỳ dài tính theo tháng trọn' : null,
    ].filter(Boolean),
  };

  return (
    <div className="min-h-full px-4 py-5 md:px-6 lg:px-8" style={{ background: SCREEN_BG, color: C.navy }}>
      <div className="mx-auto flex max-w-[1400px] flex-col gap-4">
        {/* ---------- Tiêu đề ---------- */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className="m-0 text-[30px] font-light leading-tight tracking-tight md:text-[38px]">Khách hàng</h1>
            <p className="m-0 mt-1 text-sm" style={{ color: C.muted }}>
              <strong className="font-semibold" style={{ color: C.navy }}>
                Khách mua lúc nào, mua bao nhiêu
              </strong>
              {[period.label, statusText].filter(Boolean).map(t => ` · ${t}`).join('')}
            </p>
          </div>
          <PeriodBar todayKey={todayKey} />
        </div>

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
            {periodHasNoData && latestMonth && latestYear && (
              <>
                <button
                  type="button"
                  onClick={() => pick(latestMonth.start, latestMonth.end)}
                  className="rounded-full px-3.5 py-1.5 text-sm font-semibold text-white"
                  style={{ background: C.amberText }}
                >
                  Xem {latestMonth.label.toLowerCase()}
                </button>
                <button
                  type="button"
                  onClick={() => pick(latestYear.start, latestYear.end)}
                  className="rounded-full bg-white px-3.5 py-1.5 text-sm font-semibold"
                  style={{ color: C.amberText }}
                >
                  Xem {latestYear.label.toLowerCase()}
                </button>
              </>
            )}
          </div>
        )}

        {/* ---------- 5 ô số liệu ---------- */}
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
          <Tile twoLineTitleOnMobile title="Số đơn bán">
            {hasOrders ? (
              <>
                <BigNumber value={stats.orders.toLocaleString('vi-VN')} unit="đơn" />
                <div className="mt-auto text-[12.5px]" style={{ color: C.muted }}>
                  {perDay !== null ? `≈ ${perDay.toLocaleString('vi-VN', { maximumFractionDigits: 0 })} đơn mỗi ngày` : ''}
                </div>
              </>
            ) : (
              <NotEnough loading={loading} text="Kỳ này chưa có đơn bán." />
            )}
          </Tile>
          <Tile twoLineTitleOnMobile title="Giá trị trung bình 1 đơn">
            {behavior.avgOrder !== null ? (
              <>
                <BigNumber value={(behavior.avgOrder / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} unit="nghìn" />
                <div className="mt-auto text-[12.5px]" style={{ color: C.muted }}>
                  Tiền khách trả ÷ số đơn
                </div>
              </>
            ) : (
              <NotEnough loading={loading} text="—" />
            )}
          </Tile>
          <Tile twoLineTitleOnMobile title="Số đôi mỗi đơn">
            {behavior.pairsPerOrder !== null ? (
              <>
                <BigNumber value={behavior.pairsPerOrder.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} unit="đôi" />
                <div className="mt-auto text-[12.5px]" style={{ color: C.muted }}>
                  Bán kèm đôi thứ 2 là cách tăng đơn nhanh nhất
                </div>
              </>
            ) : (
              <NotEnough loading={loading} text="—" />
            )}
          </Tile>
          <Tile twoLineTitleOnMobile title="Đổi trả">
            {behavior.returnPct !== null ? (
              <>
                <BigNumber value={pct(behavior.returnPct, 1)} unit="" />
                <div className="mt-auto text-[12.5px]" style={{ color: C.muted }}>
                  {stats.return_orders.toLocaleString('vi-VN')} đơn trả hàng
                </div>
              </>
            ) : (
              <NotEnough loading={loading} text="—" />
            )}
          </Tile>
          <Tile twoLineTitleOnMobile title="Đơn có SĐT khách" className="col-span-2 xl:col-span-1">
            {behavior.withCustomerPct !== null ? (
              <>
                <BigNumber
                  value={pct(behavior.withCustomerPct, 1)}
                  unit=""
                  color={behavior.withCustomerPct < OVERVIEW_RULES.repeatCustomerMinPct ? C.redText : undefined}
                />
                <div
                  className="mt-auto text-[12.5px] font-medium"
                  style={{ color: behavior.withCustomerPct < OVERVIEW_RULES.repeatCustomerMinPct ? C.redText : C.muted }}
                >
                  {stats.with_customer.toLocaleString('vi-VN')} / {stats.orders.toLocaleString('vi-VN')} đơn
                </div>
              </>
            ) : (
              <NotEnough loading={loading} text="—" />
            )}
          </Tile>
        </div>

        {/* ---------- Giờ đông khách ---------- */}
        <Panel as="section" labelledBy="kh-gio" className="flex min-w-0 flex-col gap-3 px-5 py-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="kh-gio" className="m-0 text-base font-semibold">
              Khách đến giờ nào <span className="text-[13px] font-normal" style={{ color: C.muted }}>(theo giờ trong ngày)</span>
            </h2>
            {behavior.peak && (
              <span className="text-[13px]" style={{ color: C.muted }}>
                <strong className="font-semibold" style={{ color: C.navy }}>
                  {segLabel(behavior.peak.from, behavior.peak.to)} chiếm {pct(behavior.peak.pct, 1)} số đơn
                </strong>{' '}
                · cột đậm = giờ cao điểm
              </span>
            )}
          </div>
          {hasOrders ? (
            <BarColumns
              labels={behavior.hours.map(h => hourLabel(h.hour))}
              ariaLabels={behavior.hours.map(h => `${h.hour} giờ: ${h.orders} đơn`)}
              series={[{ name: 'Đơn', color: i => (behavior.hours[i]?.peak ? C.navy : C.periLight), values: behavior.hours.map(h => h.orders) }]}
              height={200}
              gapClass="gap-1 sm:gap-1.5"
              labelClass="text-[10px] sm:text-xs"
              barWidthPct={100}
            />
          ) : (
            <NotEnough loading={loading} text="Kỳ này chưa có đơn bán." />
          )}
          {!direct && partialMonths && hasOrders && (
            <p className="m-0 text-[12.5px]" style={{ color: C.muted }}>
              Kỳ dài hơn 2 tháng tính theo tháng trọn (từ đầu tháng {Number(period.start.slice(5, 7))}).
            </p>
          )}
        </Panel>

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {/* ---------- Ngày trong tuần ---------- */}
          <Panel as="section" labelledBy="kh-thu" className="flex min-w-0 flex-col gap-2.5 px-5 py-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="kh-thu" className="m-0 text-base font-semibold">
                Ngày nào đông khách
              </h2>
              {behavior.busiestWeekdays.length > 0 && (
                <span className="text-[13px]" style={{ color: C.muted }}>
                  {behavior.busiestWeekdays.map(d => (d === 0 ? 'Chủ nhật' : `Thứ ${d + 1}`)).join(' và ')} đông nhất
                </span>
              )}
            </div>
            {hasOrders ? (
              behavior.weekdays.map(w => (
                <div key={w.day} className="grid grid-cols-[34px_minmax(0,1fr)_64px] items-center gap-2.5">
                  <span className="text-[13px]" style={{ color: C.text2 }}>
                    {w.label}
                  </span>
                  <div className="h-3 overflow-hidden rounded-md" style={{ background: C.track }}>
                    <div
                      className="h-full"
                      style={{ width: `${(w.orders / maxWeek) * 100}%`, background: behavior.busiestWeekdays.includes(w.day) ? C.navy : C.peri }}
                    />
                  </div>
                  <span className="text-right text-[13px] tabular-nums">{w.orders.toLocaleString('vi-VN')}</span>
                </div>
              ))
            ) : (
              <NotEnough loading={loading} text="Kỳ này chưa có đơn bán." />
            )}
          </Panel>

          {/* ---------- Gợi ý xếp người ---------- */}
          <Panel as="section" labelledBy="kh-xep" className="flex min-w-0 flex-col gap-1 px-5 py-5">
            <h2 id="kh-xep" className="m-0 mb-1.5 text-base font-semibold">
              Gợi ý xếp người đứng quầy
            </h2>
            {!hasOrders ? (
              <NotEnough loading={loading} text="Chưa có đơn để gợi ý." />
            ) : (
              <>
                {hints
                  .filter(h => h.to - h.from >= 1 || h.kind === 'peak')
                  .map(h => (
                    <div key={`${h.from}-${h.kind}`} className="flex justify-between gap-3 border-t py-2 text-[13.5px]" style={{ borderColor: C.line }}>
                      <span>
                        <strong className="font-semibold">{segLabel(h.from, h.to)}</strong> ·{' '}
                        {h.kind === 'peak' ? 'đông nhất' : h.kind === 'quiet' ? 'vắng' : 'đông vừa'}
                      </span>
                      <span
                        className="text-right font-semibold"
                        style={{ color: h.kind === 'peak' ? C.redText : h.kind === 'quiet' ? C.limeText : C.text2 }}
                      >
                        {h.kind === 'peak' ? 'Cần đủ người' : h.kind === 'quiet' ? 'Nghỉ trưa / kiểm hàng, xếp kệ' : '1 người'}
                      </span>
                    </div>
                  ))}
                {behavior.busiestWeekdays.length > 0 && (
                  <div className="flex justify-between gap-3 border-t py-2 text-[13.5px]" style={{ borderColor: C.line }}>
                    <strong className="font-semibold">
                      {behavior.busiestWeekdays.map(d => (d === 0 ? 'Chủ nhật' : `Thứ ${d + 1}`)).join(', ')}
                    </strong>
                    <span className="font-semibold" style={{ color: C.redText }}>
                      Tránh cho nghỉ
                    </span>
                  </div>
                )}
                <p className="m-0 mt-1 text-[12.5px]" style={{ color: C.muted }}>
                  Tính từ giờ của đơn bán. Giờ có dưới {OVERVIEW_RULES.quietHourPct}% số đơn của giờ đông nhất được coi là vắng.
                </p>
              </>
            )}
          </Panel>
        </div>

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {/* ---------- Đổi trả ---------- */}
          <Panel as="section" labelledBy="kh-tra" className="flex min-w-0 flex-col gap-1 px-5 py-5">
            <div className="mb-1.5">
              <h2 id="kh-tra" className="m-0 text-base font-semibold">
                Hàng bị đổi trả nhiều
              </h2>
              <p className="m-0 mt-0.5 text-[13px]" style={{ color: C.muted }}>
                Nhóm hàng có tỉ lệ trả cao nhất · chỉ xét nhóm bán từ {OVERVIEW_RULES.returnGroupMinSold} đôi
              </p>
            </div>
            {behavior.returnGroups.length === 0 ? (
              <NotEnough loading={loading} text="Không có nhóm hàng nào bị trả đáng kể trong kỳ." />
            ) : (
              behavior.returnGroups.map(g => (
                <div key={g.group} className="flex justify-between gap-3 border-t py-2 text-[13.5px]" style={{ borderColor: C.line }}>
                  <span className="min-w-0 truncate font-semibold" title={g.group.replace(/>>/g, ' › ')}>
                    {leafOfPath(g.group)}
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums" style={{ color: C.redText }}>
                    {pct(g.pct, 1)} · {g.returned.toLocaleString('vi-VN')} / {g.sold.toLocaleString('vi-VN')} đôi
                  </span>
                </div>
              ))
            )}
            <p className="m-0 mt-1 text-[12.5px]" style={{ color: C.muted }}>
              Trả nhiều thường do lệch size hoặc lỗi lô hàng.
            </p>
          </Panel>

          {/* ---------- Khách quen ---------- */}
          <Panel as="section" labelledBy="kh-quen" className="flex min-w-0 flex-col gap-2.5 px-5 py-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="kh-quen" className="m-0 text-base font-semibold">
                Khách quen
              </h2>
              <button type="button" onClick={() => onNavigate('customers')} className="text-[13px] font-semibold underline">
                Danh sách khách
              </button>
            </div>
            <BigNumber value={customers.toLocaleString('vi-VN')} unit="khách đã lưu trong app" />
            {behavior.withCustomerPct !== null && behavior.withCustomerPct >= OVERVIEW_RULES.repeatCustomerMinPct ? (
              <div className="rounded-2xl px-3.5 py-3 text-[13.5px]" style={{ background: C.limeSoft, color: C.limeText }}>
                {pct(behavior.withCustomerPct, 0)} đơn đã có số điện thoại khách — đủ để theo dõi khách quay lại. Phần "khách quay lại / lâu
                không đến" sẽ được thêm ở đợt sau.
              </div>
            ) : (
              <div className="rounded-2xl px-3.5 py-3 text-[13.5px]" style={{ background: C.amberSoft, color: C.amberText }}>
                Hiện gần như không đơn nào ghi số điện thoại, nên chưa biết ai quay lại mua. Chỉ cần hỏi số điện thoại khi tính tiền (tích
                điểm, bảo hành đổi size) — khi từ {OVERVIEW_RULES.repeatCustomerMinPct}% đơn có số, màn này sẽ hiện được{' '}
                <strong>khách quay lại</strong>, <strong>khách lâu không đến</strong> và <strong>khách mua nhiều nhất</strong>.
              </div>
            )}
          </Panel>
        </div>

        <AiInsightBox
          endpoint="/api/ai/customer-insight"
          cachePrefix="customer-insight"
          headingId="kh-ai"
          title="CFO Brain phân tích khách hàng"
          description="Giờ nào nên đẩy bán, cách tăng số đôi mỗi đơn, đổi trả có bất thường không. Không gửi tên hay số điện thoại khách."
          buttonLabel="Nhờ AI phân tích khách hàng"
          disabled={!hasOrders || loading}
          contextData={aiContext}
        />
      </div>
    </div>
  );
};

export default CustomerOverview;
