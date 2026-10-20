import React, { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { deltaPct, type CompareRange, type SalesFigures } from '../../src/lib/todayMetrics';
import { C, pct } from '../dashboard-ui/theme';
import { BigNumber, Panel } from '../dashboard-ui/components';

/**
 * Hàng 6 ô số của trang Tổng quan chính, theo thứ tự đọc ra lãi:
 * Doanh thu → Trả hàng → Doanh thu thuần → Giá vốn → Lợi nhuận → Số hóa đơn.
 * Mỗi ô: 1 dòng "Cùng kỳ năm ngoái" + biểu đồ đường nhỏ, mỗi năm 1 điểm (cùng kỳ của kỳ đang xem). Công thức: src/lib/todayMetrics.ts.
 */

export interface CompareFigures {
  range: CompareRange;
  /** null = kỳ đó chưa có số liệu. */
  figures: SalesFigures | null;
}

/** Số tiền → số lớn + đơn vị, nhỏ hơn 1 triệu ghi bằng nghìn. */
export const bigMoney = (v: number): { value: string; unit: string } => {
  const abs = Math.abs(v);
  if (abs >= 1e9) return { value: (v / 1e9).toLocaleString('vi-VN', { maximumFractionDigits: 2 }), unit: 'tỷ' };
  if (abs >= 1e6) return { value: (v / 1e6).toLocaleString('vi-VN', { maximumFractionDigits: abs < 1e7 ? 2 : 1 }), unit: 'triệu' };
  return { value: Math.round(v / 1e3).toLocaleString('vi-VN'), unit: 'nghìn' };
};

type TileKey = 'revenue' | 'returns' | 'net' | 'cogs' | 'profit' | 'orders';
/** good = tăng là tốt (xanh), bad = tăng là xấu (đỏ), neutral = chỉ báo số (không tô màu). */
const TILES: { key: TileKey; title: string; note?: string; tone: 'good' | 'bad' | 'neutral'; target: string }[] = [
  { key: 'revenue', title: 'Doanh thu', tone: 'good', target: 'business' },
  { key: 'returns', title: 'Trả hàng', tone: 'bad', target: 'order-invoices' },
  { key: 'net', title: 'Doanh thu thuần', note: 'Doanh thu − trả hàng', tone: 'good', target: 'business' },
  { key: 'cogs', title: 'Giá vốn', tone: 'neutral', target: 'business' },
  { key: 'profit', title: 'Lợi nhuận', note: 'Doanh thu thuần − giá vốn', tone: 'good', target: 'business' },
  { key: 'orders', title: 'Số hóa đơn', tone: 'good', target: 'order-invoices' },
];

const valueOf = (f: SalesFigures | null, key: TileKey): number | null => (f ? f[key] : null);

const formatPoint = (key: TileKey, v: number) => {
  if (key === 'orders') return `${v.toLocaleString('vi-VN')} đơn`;
  const m = bigMoney(v);
  return `${m.value} ${m.unit}`;
};

/**
 * Biểu đồ đường nhỏ: mỗi năm 1 điểm, năm nay tô đậm. Năm thiếu số thì bỏ điểm, đường nối các điểm còn lại.
 * Rê chuột (hoặc chạm trên điện thoại) gần một năm → điểm đó to lên và hiện khung "năm: giá trị".
 */
const YearLine: React.FC<{ tileKey: TileKey; years: number[]; values: (number | null)[] }> = ({ tileKey, years, values }) => {
  const [active, setActive] = useState<number | null>(null);
  const W = 120;
  const H = 40;
  const n = years.length;
  const xs = years.map((_, i) => ((i + 0.5) / n) * W);
  const present = values.filter((v): v is number => v !== null);
  const lo = Math.min(...present);
  const hi = Math.max(...present);
  const yOf = (v: number) => (hi === lo ? H / 2 : H - 6 - ((v - lo) / (hi - lo)) * (H - 12));
  const pts = values.map((v, i) => (v === null ? null : { x: xs[i], y: yOf(v), v, year: years[i] }));
  const drawn = pts.filter((p): p is NonNullable<typeof p> => p !== null);
  const last = n - 1;
  const pick = (e: React.MouseEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    if (box.width <= 0) return;
    setActive(Math.min(n - 1, Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * n))));
  };
  const tip = active === null ? null : { year: years[active], v: values[active], x: (xs[active] / W) * 100 };
  return (
    <div
      className="relative mt-1"
      onMouseMove={pick}
      onMouseLeave={() => setActive(null)}
      onClick={e => {
        // Chạm vào biểu đồ chỉ để xem số, không mở trang khác.
        e.stopPropagation();
        pick(e);
      }}
    >
      {tip && (
        <div
          className="pointer-events-none absolute z-10 -translate-x-1/2 whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-semibold tabular-nums shadow-md"
          style={{
            left: `${Math.min(80, Math.max(20, tip.x))}%`,
            bottom: 'calc(100% - 2px)',
            background: C.navy,
            color: '#fff',
          }}
          role="status"
        >
          {tip.year}: {tip.v === null ? 'chưa có số' : formatPoint(tileKey, tip.v)}
        </div>
      )}
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-10 w-full" role="img" aria-label={`Qua các năm: ${pts.map((p, i) => `${years[i]} ${p ? formatPoint(tileKey, p.v) : 'chưa có số'}`).join(', ')}`}>
        {active !== null && <line x1={xs[active]} x2={xs[active]} y1={2} y2={H - 2} stroke={C.periLight} strokeWidth="1" />}
        {drawn.length > 1 && (
          <polyline points={drawn.map(p => `${p.x},${p.y}`).join(' ')} fill="none" stroke={C.peri} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        )}
        {drawn.map(p => {
          const isNow = p.year === years[last];
          const hot = active !== null && years[active] === p.year;
          return (
            <circle key={p.year} cx={p.x} cy={p.y} r={hot ? 4 : isNow ? 3.4 : 2.6} fill={isNow ? C.navy : '#fff'} stroke={isNow ? C.navy : C.peri} strokeWidth="1.4" />
          );
        })}
      </svg>
      <div className="grid text-center text-[11px]" style={{ color: C.muted, gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }} aria-hidden="true">
        {years.map((y, i) => (
          <span key={y} style={i === last ? { color: C.navy, fontWeight: 600 } : active === i ? { color: C.periText, fontWeight: 600 } : undefined}>
            {y}
          </span>
        ))}
      </div>
    </div>
  );
};

const CompareLine: React.FC<{ delta: number | null; tone: 'good' | 'bad' | 'neutral'; hasFigures: boolean }> = ({ delta, tone, hasFigures }) => {
  let color = C.muted;
  if (delta !== null && Math.abs(delta) >= 0.05 && tone !== 'neutral') {
    const up = delta > 0;
    color = (tone === 'good' ? up : !up) ? C.limeText : C.redText;
  }
  return (
    <div className="flex items-baseline justify-between gap-1.5 whitespace-nowrap text-[12px] leading-snug">
      <span style={{ color: C.muted }}>
        Cùng kỳ năm ngoái
      </span>
      <span className="shrink-0 font-semibold tabular-nums" style={{ color }}>
        {delta !== null ? `${delta > 0 ? '▲' : delta < 0 ? '▼' : ''} ${pct(Math.abs(delta), 1)}` : hasFigures ? '—' : 'chưa có'}
      </span>
    </div>
  );
};

const SalesKpis: React.FC<{
  current: SalesFigures | null;
  /** Cùng kỳ 1, 2, 3 năm trước (key 'ly', 'ly2', 'ly3'). */
  compares: CompareFigures[];
  /** Năm của kỳ đang xem. */
  year: number;
  /** Chữ thay cho số khi chưa có (đang tải / chưa có đơn). */
  emptyText: string;
  onNavigate: (tabId: string) => void;
}> = ({ current, compares, year, emptyText, onNavigate }) => {
  const ly = compares.find(c => c.range.key === 'ly')?.figures ?? null;
  const ly2 = compares.find(c => c.range.key === 'ly2')?.figures ?? null;
  const ly3 = compares.find(c => c.range.key === 'ly3')?.figures ?? null;
  const years = [year - 3, year - 2, year - 1, year];
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      {TILES.map((tile, index) => {
        const value = valueOf(current, tile.key);
        const lyValue = valueOf(ly, tile.key);
        const money = value !== null && tile.key !== 'orders' ? bigMoney(value) : null;
        const line = [valueOf(ly3, tile.key), valueOf(ly2, tile.key), lyValue, value];
        return (
          <button
            key={tile.key}
            type="button"
            onClick={() => onNavigate(tile.target)}
            className="group min-w-0 text-left"
            style={{ all: 'unset', cursor: 'pointer', display: 'flex', minWidth: 0 }}
          >
            <Panel
              className="ps-rise relative flex w-full min-w-0 flex-col gap-1.5 px-5 xl:px-4 py-[18px] transition duration-300 ease-out group-hover:-translate-y-1"
              style={{ ['--i' as string]: index }}
            >
              <div className="text-sm" style={{ color: C.muted }}>
                <span className="block truncate" title={tile.title}>
                  {tile.title}
                </span>
                <ChevronRight
                  className="absolute right-3 top-[18px] h-4 w-4 -translate-x-1 opacity-0 transition duration-300 group-hover:translate-x-0 group-hover:opacity-60"
                  aria-hidden="true"
                />
              </div>
              {value === null ? (
                <div className="min-h-[45px] text-[13px]" style={{ color: C.muted }}>
                  {tile.key === 'revenue' || tile.key === 'returns' ? 'Chưa có số' : emptyText}
                </div>
              ) : money ? (
                <BigNumber animate value={money.value} unit={money.unit} color={tile.key === 'profit' && value < 0 ? C.redText : undefined} />
              ) : (
                <BigNumber animate value={value.toLocaleString('vi-VN')} unit="đơn" />
              )}
              <div className="min-h-[16px] text-[12px] leading-snug" style={{ color: C.muted }}>
                {tile.note ?? ''}
              </div>
              <div className="mt-auto flex flex-col gap-1 border-t pt-2" style={{ borderColor: C.line }}>
                <CompareLine delta={value === null ? null : deltaPct(value, lyValue)} tone={tile.tone} hasFigures={lyValue !== null} />
                {value !== null && line.some(v => v !== null) && <YearLine tileKey={tile.key} years={years} values={line} />}
              </div>
            </Panel>
          </button>
        );
      })}
    </div>
  );
};

export default SalesKpis;
