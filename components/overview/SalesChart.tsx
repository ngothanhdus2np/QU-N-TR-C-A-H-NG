import React, { useEffect, useMemo, useState } from 'react';
import type { POSOrder } from '../../types';
import { addDaysKey, diffDays } from '../../src/lib/periods';
import { netRevenueByDay, revenueByHour, revenueByWeekday } from '../../src/lib/todayMetrics';
import { C, dmy, trUnit } from '../dashboard-ui/theme';
import { Panel } from '../dashboard-ui/components';

/**
 * Biểu đồ doanh thu thuần kiểu KiotViet: cột theo ngày (kỳ dài: theo tháng) / theo giờ / theo thứ, theo kỳ chọn ở đầu trang.
 * Kỳ 1 ngày (Hôm nay, Hôm qua…) tự mở "Theo giờ".
 * Doanh thu thuần = doanh thu sau giảm giá, đã trừ trả hàng (cùng số ô Doanh thu của màn Kinh doanh).
 */

type TabKey = 'day' | 'hour' | 'weekday';
const TAB_LABEL: Record<TabKey, string> = { day: 'Theo ngày', hour: 'Theo giờ', weekday: 'Theo thứ' };

const WEEKDAYS = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'];
/** Kỳ dài hơn số ngày này thì "Theo ngày" gộp thành cột theo tháng, và không có "Theo giờ" (quá nhiều đơn). */
const MAX_DAY_BARS = 62;

const niceMax = (value: number) => {
  if (value <= 0) return 1_000_000;
  const exp = Math.pow(10, Math.floor(Math.log10(value)));
  for (const s of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (s * exp >= value) return s * exp;
  return 10 * exp;
};
const axisText = (v: number) => (v === 0 ? '0' : v >= 1e6 ? `${(v / 1e6).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} tr` : `${Math.round(v / 1e3)}k`);

export const RangeSelect: React.FC<{ value: string; onChange: (v: string) => void; options: [string, string][]; label: string }> = ({
  value,
  onChange,
  options,
  label,
}) => (
  <select
    aria-label={label}
    value={value}
    onChange={e => onChange(e.target.value)}
    className="h-9 rounded-xl border bg-white px-3 text-[13px] font-medium"
    style={{ borderColor: '#DDE1EA', color: C.navy }}
  >
    {options.map(([k, text]) => (
      <option key={k} value={k}>
        {text}
      </option>
    ))}
  </select>
);

const SalesChart: React.FC<{
  /** Kỳ đang xem (ngày đầu – ngày cuối đã cắt đến hôm nay). */
  start: string;
  end: string;
  daily: Map<string, number>;
  /** Đơn của kỳ (để vẽ theo giờ). */
  orders: POSOrder[];
  ordersLoading: boolean;
}> = ({ start, end, daily, orders, ordersLoading }) => {
  const span = end >= start ? diffDays(start, end) + 1 : 0;
  const longRange = span > MAX_DAY_BARS;
  const defaultTab: TabKey = span === 1 ? 'hour' : 'day';
  const [picked, setPicked] = useState<TabKey | null>(null);
  // Đổi kỳ ở đầu trang → quay về cách xem mặc định của kỳ đó.
  useEffect(() => setPicked(null), [start, end]);
  const tabs = (Object.keys(TAB_LABEL) as TabKey[]).filter(k => !(longRange && k === 'hour'));
  const tab: TabKey = picked && tabs.includes(picked) ? picked : longRange && defaultTab === 'hour' ? 'day' : defaultTab;
  // Ngày bảng KiotViet chưa có dòng thì lấy từ đơn app (giống màn Kinh doanh).
  const fromOrders = useMemo(() => netRevenueByDay(orders), [orders]);
  const valueOn = (k: string) => daily.get(k) ?? fromOrders.get(k) ?? 0;

  const data = useMemo(() => {
    if (tab === 'hour') {
      const hours = revenueByHour(orders, start, end);
      return { labels: hours.map((_, h) => String(h)), values: hours, titles: hours.map((_, h) => `${h}h–${h + 1}h`) };
    }
    if (tab === 'weekday') {
      const merged = new Map<string, number>();
      for (let k = start; k <= end; k = addDaysKey(k, 1)) merged.set(k, valueOn(k));
      const v = revenueByWeekday(merged, start, end);
      return { labels: WEEKDAYS, values: v, titles: WEEKDAYS };
    }
    const labels: string[] = [];
    const values: number[] = [];
    const titles: string[] = [];
    if (longRange) {
      const byMonth = new Map<string, number>();
      for (let k = start; k <= end; k = addDaysKey(k, 1)) byMonth.set(k.slice(0, 7), (byMonth.get(k.slice(0, 7)) ?? 0) + valueOn(k));
      byMonth.forEach((v, ym) => {
        labels.push(`T${Number(ym.slice(5, 7))}`);
        values.push(v);
        titles.push(`Tháng ${Number(ym.slice(5, 7))}/${ym.slice(0, 4)}`);
      });
      return { labels, values, titles };
    }
    for (let k = start; k <= end; k = addDaysKey(k, 1)) {
      labels.push(k.slice(8, 10));
      values.push(valueOn(k));
      titles.push(dmy(k));
    }
    return { labels, values, titles };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, start, end, longRange, daily, fromOrders, orders]);

  const total = useMemo(() => {
    let sum = 0;
    for (let k = start; k <= end; k = addDaysKey(k, 1)) sum += valueOn(k);
    return sum;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [start, end, daily, fromOrders]);
  const max = niceMax(Math.max(0, ...data.values));
  const ticks = [0, 1, 2, 3, 4].map(i => (max / 4) * i);
  const hasAny = data.values.some(v => v !== 0);

  return (
    <Panel as="section" labelledBy="tq-bd" className="ps-rise flex min-w-0 flex-col gap-3 px-5 py-5" style={{ ['--i' as string]: 6 }}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <h2 id="tq-bd" className="m-0 text-base font-semibold">
            Doanh thu thuần
          </h2>
          <span className="rounded-lg px-2.5 py-1 text-[15px] font-semibold tabular-nums" style={{ background: C.periSoft, color: C.periText }}>
            {total.toLocaleString('vi-VN')}
          </span>
        </div>
        <span className="text-[12.5px]" style={{ color: C.muted }}>
          {start === end ? dmy(start) : `${dmy(start)} – ${dmy(end)}`}
        </span>
      </div>
      <div role="tablist" aria-label="Cách xem biểu đồ" className="flex gap-5 border-b" style={{ borderColor: C.line }}>
        {tabs.map(k => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => setPicked(k)}
            className="-mb-px min-h-[40px] border-b-2 px-1 text-[14px] font-medium"
            style={{ borderColor: tab === k ? C.periText : 'transparent', color: tab === k ? C.periText : C.muted }}
          >
            {k === 'day' && longRange ? 'Theo tháng' : TAB_LABEL[k]}
          </button>
        ))}
      </div>
      {ordersLoading && tab === 'hour' ? (
        <p className="m-0 py-10 text-center text-sm" style={{ color: C.muted }}>
          Đang tải đơn…
        </p>
      ) : !hasAny ? (
        <p className="m-0 py-10 text-center text-sm" style={{ color: C.muted }}>
          Khoảng này chưa có số liệu bán hàng.
        </p>
      ) : (
        <div className="flex gap-2 pt-3">
          <div className="relative w-11 shrink-0 text-right text-[11px]" style={{ height: 240, color: C.muted }} aria-hidden="true">
            {ticks.map(t => (
              <span key={t} className="absolute right-0 -translate-y-1/2 whitespace-nowrap" style={{ bottom: `${(t / max) * 100}%` }}>
                {axisText(t)}
              </span>
            ))}
          </div>
          <div className="min-w-0 flex-1">
            <div className="relative" style={{ height: 240 }}>
              {ticks.map(t => (
                <div
                  key={t}
                  className="pointer-events-none absolute inset-x-0 border-t"
                  style={{ bottom: `${(t / max) * 100}%`, borderColor: t === 0 ? '#CDD2DE' : '#EEF0F5' }}
                  aria-hidden="true"
                />
              ))}
              <div
                className="absolute inset-0 grid items-end gap-[3px] px-1"
                style={{ gridTemplateColumns: `repeat(${data.values.length}, minmax(0, 1fr))` }}
              >
                {data.values.map((v, i) => (
                  <div
                    key={i}
                    role="img"
                    aria-label={`${data.titles[i]}: ${trUnit(v)}`}
                    title={`${data.titles[i]}: ${trUnit(v)}`}
                    className="flex h-full items-end justify-center"
                  >
                    <div
                      className="ps-bar-grow w-[62%] max-w-[34px] rounded-t"
                      style={{ ['--i' as string]: i, height: `${Math.max(v > 0 ? 0.8 : 0, (v / max) * 100)}%`, background: C.periBar }}
                    />
                  </div>
                ))}
              </div>
            </div>
            <div
              className="mt-1.5 grid gap-[3px] px-1 text-center text-[11.5px]"
              style={{ gridTemplateColumns: `repeat(${data.labels.length}, minmax(0, 1fr))`, color: C.muted }}
              aria-hidden="true"
            >
              {data.labels.map((l, i) => (
                <span
                  key={i}
                  className={`whitespace-nowrap ${tab === 'day' && !longRange && data.labels.length > 10 ? `${i % 3 !== 0 ? 'max-sm:invisible' : ''} ${i % 2 === 1 ? 'max-xl:invisible' : ''}` : ''}`}
                >
                  {tab === 'hour' && i % 2 === 1 ? '' : l}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}
    </Panel>
  );
};

export default SalesChart;
