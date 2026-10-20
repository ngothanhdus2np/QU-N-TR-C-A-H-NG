import React, { useMemo, useState } from 'react';
import type { StockValuePoint } from '../../src/lib/inventoryMetrics';
import { Panel } from '../dashboard-ui/components';
import { C, pct, trUnit } from '../dashboard-ui/theme';

/**
 * Giá trị kho từng tháng (theo giá vốn, số cuối tháng) — trang Tồn kho. Công thức: FORMULAS.md mục 21.
 * Cột nhạt = số chốt cuối tháng · cột đậm = tháng này (tồn kho hiện tại) · cột cam = tháng có điều chỉnh (xem ghi chú).
 * Rê chuột / chạm vào cột để đọc số; mỗi cột cũng có nhãn cho trình đọc màn hình.
 */
const monthLabel = (month: string) => `Tháng ${Number(month.slice(5, 7))}/${month.slice(0, 4)}`;
const shortLabel = (month: string) => `T${Number(month.slice(5, 7))}/${month.slice(2, 4)}`;

/** Chia trục tung thành các vạch tròn tỷ (0,5 / 1 / 2 tỷ… tuỳ độ cao). */
const niceAxis = (max: number) => {
  const steps = [250e6, 500e6, 1e9, 2e9, 5e9];
  const step = steps.find(s => max / s <= 5) ?? 5e9;
  const top = Math.ceil(max / step) * step;
  return { top, ticks: Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step) };
};
const axisLabel = (v: number) => (v === 0 ? '0' : v >= 1e9 ? `${(v / 1e9).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} tỷ` : `${v / 1e6} tr`);

const StockValueChart: React.FC<{ points: StockValuePoint[] }> = ({ points }) => {
  const [hover, setHover] = useState<number | null>(null);
  const axis = useMemo(() => niceAxis(Math.max(1, ...points.map(p => p.value))), [points]);
  if (points.length < 2) return null;

  const activeIndex = hover ?? points.length - 1;
  const active = points[activeIndex];
  const last = points[points.length - 1];
  // So với đúng 12 tháng trước (nếu có số).
  const yearAgoMonth = `${Number(last.month.slice(0, 4)) - 1}${last.month.slice(4)}`;
  const yearAgo = points.find(p => p.month === yearAgoMonth);
  const change = yearAgo && yearAgo.value > 0 ? ((last.value - yearAgo.value) / yearAgo.value) * 100 : null;
  const hasNote = points.some(p => p.note);
  const colorOf = (p: StockValuePoint) => (p.note ? C.amber : p.kind === 'live' ? C.navy : C.periLight);

  return (
    <Panel as="section" labelledBy="tk-gtk" className="flex min-w-0 flex-col gap-3.5 px-5 py-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 id="tk-gtk" className="m-0 text-base font-semibold">
            Giá trị kho từng tháng
          </h2>
          <p className="m-0 mt-0.5 text-[12.5px]" style={{ color: C.muted }}>
            Theo giá vốn, số cuối mỗi tháng · cột đậm là tháng này (tồn kho hiện tại)
          </p>
        </div>
        <div className="text-right text-[12.5px]" style={{ color: C.muted }} aria-live="polite">
          <span className="text-[15px] font-semibold tabular-nums" style={{ color: C.navy }}>
            {trUnit(active.value)}
          </span>{' '}
          · {monthLabel(active.month)}
          {hover === null && change !== null && (
            <div style={{ color: change > 0 ? C.amberText : C.limeText }}>
              {pct(change, 0, true)} so với {monthLabel(yearAgoMonth).toLowerCase()}
            </div>
          )}
        </div>
      </div>

      <div className="relative pl-12">
        <div className="relative h-[200px]">
          {axis.ticks.map(t => (
            <div key={t} className="absolute inset-x-0" style={{ bottom: `${(t / axis.top) * 100}%` }}>
              <span className="absolute -left-12 w-10 -translate-y-1/2 text-right text-[11px] tabular-nums" style={{ color: C.muted }}>
                {axisLabel(t)}
              </span>
              <div className="border-t" style={{ borderColor: t === 0 ? '#E3E6EE' : C.line }} />
            </div>
          ))}
          <div className="absolute inset-0 grid items-end gap-[3px]" style={{ gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` }}>
            {points.map((p, i) => (
              <button
                key={p.month}
                type="button"
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                onClick={() => setHover(i)}
                aria-label={`${monthLabel(p.month)}: ${trUnit(p.value)}${p.note ? ` — ${p.note}` : ''}`}
                className="group flex h-full items-end justify-center outline-none"
              >
                <span
                  className="w-full rounded-t transition-opacity"
                  style={{
                    height: `${Math.max(1, (p.value / axis.top) * 100)}%`,
                    background: colorOf(p),
                    opacity: hover !== null && hover !== i ? 0.55 : 1,
                  }}
                />
              </button>
            ))}
          </div>
        </div>
        {/* Nhãn tháng: cách 3 tháng một nhãn tính từ tháng mới nhất (màn nhỏ thưa dần: 6 rồi 12 tháng). */}
        <div className="mt-1.5 grid h-4 gap-[3px] text-[11px]" style={{ gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))`, color: C.muted }} aria-hidden="true">
          {points.map((p, i) => {
            const fromEnd = points.length - 1 - i;
            if (fromEnd % 3 !== 0) return <span key={p.month} />;
            const cls = fromEnd % 12 === 0 ? '' : fromEnd % 6 === 0 ? 'hidden sm:block' : 'hidden md:block';
            return (
              <span key={p.month} className={`relative ${cls}`}>
                <span className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap">{shortLabel(p.month)}</span>
              </span>
            );
          })}
        </div>
      </div>

      {(active.note || hasNote) && (
        <div className="flex items-start gap-2 text-[12.5px]" style={{ color: C.amberText }}>
          <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: C.amber }} aria-hidden="true" />
          <span>
            {active.note
              ? `${monthLabel(active.month)}: ${active.note}`
              : 'Cột cam: tháng có điều chỉnh số liệu — rê chuột vào cột để xem ghi chú.'}
          </span>
        </div>
      )}
    </Panel>
  );
};

export default StockValueChart;
