import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { StockValuePoint } from '../../src/lib/inventoryMetrics';
import { Panel } from '../dashboard-ui/components';
import { C, pct, trUnit } from '../dashboard-ui/theme';

/**
 * Giá trị kho từng tháng (theo giá vốn, số cuối tháng) — trang Tồn kho. Công thức: FORMULAS.md mục 21.
 * Biểu đồ đường: mỗi điểm = số chốt cuối tháng · chấm đậm = tháng này (tồn kho hiện tại) · chấm cam = tháng có điều chỉnh (xem ghi chú).
 * Rê chuột / chạm vào biểu đồ để đọc số từng tháng (điểm gần nhất).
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

const H = 232;
const PAD_L = 52;
const PAD_R = 10;
const PAD_T = 10;
const PAD_B = 24;

const StockValueChart: React.FC<{ points: StockValuePoint[] }> = ({ points }) => {
  const [hover, setHover] = useState<number | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => setWidth(Math.max(240, Math.floor(el.clientWidth)));
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
    // Khung chỉ có khi đã đủ số liệu (≥ 2 tháng) → đo lại lúc đó.
  }, [points.length >= 2]);
  const axis = useMemo(() => niceAxis(Math.max(1, ...points.map(p => p.value))), [points]);
  if (points.length < 2) return null;

  const plotW = width - PAD_L - PAD_R;
  const plotH = H - PAD_T - PAD_B;
  const xOf = (i: number) => PAD_L + (plotW * i) / (points.length - 1);
  const yOf = (v: number) => PAD_T + plotH - (v / axis.top) * plotH;
  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)} ${yOf(p.value).toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L${xOf(points.length - 1).toFixed(1)} ${yOf(0)} L${xOf(0).toFixed(1)} ${yOf(0)} Z`;
  // Nhãn tháng thưa dần theo bề rộng: mỗi nhãn cần ~48px.
  const perLabel = (plotW / Math.max(1, points.length - 1)) * 3;
  const labelEvery = perLabel >= 48 ? 3 : perLabel * 2 >= 48 ? 6 : 12;
  const onPointer = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = (e.clientX - rect.left - PAD_L) / plotW;
    setHover(Math.min(points.length - 1, Math.max(0, Math.round(ratio * (points.length - 1)))));
  };

  const activeIndex = hover ?? points.length - 1;
  const active = points[activeIndex];
  const last = points[points.length - 1];
  // So với đúng 12 tháng trước (nếu có số).
  const yearAgoMonth = `${Number(last.month.slice(0, 4)) - 1}${last.month.slice(4)}`;
  const yearAgo = points.find(p => p.month === yearAgoMonth);
  const change = yearAgo && yearAgo.value > 0 ? ((last.value - yearAgo.value) / yearAgo.value) * 100 : null;
  const hasNote = points.some(p => p.note);

  return (
    <Panel as="section" labelledBy="tk-gtk" className="flex min-w-0 flex-col gap-3.5 px-5 py-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 id="tk-gtk" className="m-0 text-base font-semibold">
            Giá trị kho từng tháng
          </h2>
          <p className="m-0 mt-0.5 text-[12.5px]" style={{ color: C.muted }}>
            Theo giá vốn, số cuối mỗi tháng · chấm đậm là tháng này (tồn kho hiện tại)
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

      <div ref={wrapRef} className="relative">
        <svg
          width={width}
          height={H}
          role="img"
          aria-label={`Đường giá trị kho từng tháng, từ ${monthLabel(points[0].month)} đến ${monthLabel(last.month)}. Mới nhất ${trUnit(last.value)}.`}
          className="block touch-pan-y select-none"
          onPointerMove={onPointer}
          onPointerDown={onPointer}
          onPointerLeave={() => setHover(null)}
        >
          <defs>
            <linearGradient id="tk-gtk-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={C.peri} stopOpacity="0.28" />
              <stop offset="100%" stopColor={C.peri} stopOpacity="0.02" />
            </linearGradient>
          </defs>
          {axis.ticks.map(t => (
            <g key={t}>
              <line x1={PAD_L} x2={width - PAD_R} y1={yOf(t)} y2={yOf(t)} stroke={t === 0 ? '#E3E6EE' : C.line} />
              <text x={PAD_L - 8} y={yOf(t)} textAnchor="end" dominantBaseline="middle" fontSize="11" fill={C.muted}>
                {axisLabel(t)}
              </text>
            </g>
          ))}
          {points.map((p, i) => {
            const fromEnd = points.length - 1 - i;
            if (fromEnd % labelEvery !== 0) return null;
            return (
              <text key={p.month} x={xOf(i)} y={H - 4} textAnchor={xOf(i) > width - 24 ? 'end' : 'middle'} fontSize="11" fill={C.muted}>
                {shortLabel(p.month)}
              </text>
            );
          })}
          <path d={areaPath} fill="url(#tk-gtk-fill)" />
          <path d={linePath} fill="none" stroke={C.periText} strokeWidth="2.25" strokeLinejoin="round" strokeLinecap="round" />
          {points.map((p, i) =>
            p.note ? (
              <circle key={p.month} cx={xOf(i)} cy={yOf(p.value)} r="5" fill={C.amber} stroke="#fff" strokeWidth="2" />
            ) : null
          )}
          {/* Tháng này: chấm đậm */}
          <circle cx={xOf(points.length - 1)} cy={yOf(last.value)} r="5" fill={C.navy} stroke="#fff" strokeWidth="2" />
          {hover !== null && (
            <g pointerEvents="none">
              <line x1={xOf(hover)} x2={xOf(hover)} y1={PAD_T} y2={H - PAD_B} stroke={C.periLight} strokeDasharray="3 3" />
              <circle cx={xOf(hover)} cy={yOf(active.value)} r="5.5" fill="#fff" stroke={active.note ? C.amber : C.periText} strokeWidth="2.5" />
            </g>
          )}
        </svg>
      </div>

      {(active.note || hasNote) && (
        <div className="flex items-start gap-2 text-[12.5px]" style={{ color: C.amberText }}>
          <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: C.amber }} aria-hidden="true" />
          <span>
            {active.note
              ? `${monthLabel(active.month)}: ${active.note}`
              : 'Chấm cam: tháng có điều chỉnh số liệu — rê chuột vào điểm để xem ghi chú.'}
          </span>
        </div>
      )}
    </Panel>
  );
};

export default StockValueChart;
