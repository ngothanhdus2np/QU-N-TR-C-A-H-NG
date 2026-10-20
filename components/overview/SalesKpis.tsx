import React from 'react';
import { ChevronRight } from 'lucide-react';
import { deltaPct, type CompareRange, type SalesFigures } from '../../src/lib/todayMetrics';
import { C, pct } from '../dashboard-ui/theme';
import { BigNumber, Panel } from '../dashboard-ui/components';

/**
 * Hàng ô số của trang Tổng quan chính: Doanh thu, Giá vốn, Trả hàng, Lợi nhuận tạm tính, Số hóa đơn.
 * Mỗi ô có các dòng so sánh: kỳ liền trước (hôm qua…) và cùng kỳ 1–2 năm trước. Công thức: src/lib/todayMetrics.ts.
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

type TileKey = 'revenue' | 'cogs' | 'returns' | 'profit' | 'orders';
/** good = tăng là tốt (xanh), bad = tăng là xấu (đỏ), neutral = chỉ báo số (không tô màu). */
const TILES: { key: TileKey; title: string; tone: 'good' | 'bad' | 'neutral'; target: string }[] = [
  { key: 'revenue', title: 'Doanh thu', tone: 'good', target: 'business' },
  { key: 'cogs', title: 'Giá vốn', tone: 'neutral', target: 'business' },
  { key: 'returns', title: 'Trả hàng', tone: 'bad', target: 'order-invoices' },
  { key: 'profit', title: 'Lợi nhuận tạm tính', tone: 'good', target: 'business' },
  { key: 'orders', title: 'Số hóa đơn', tone: 'good', target: 'order-invoices' },
];

const valueOf = (f: SalesFigures | null, key: TileKey): number | null => (f ? f[key] : null);

const CompareLine: React.FC<{ label: string; delta: number | null; tone: 'good' | 'bad' | 'neutral'; hasFigures: boolean }> = ({
  label,
  delta,
  tone,
  hasFigures,
}) => {
  let color = C.muted;
  if (delta !== null && Math.abs(delta) >= 0.05 && tone !== 'neutral') {
    const up = delta > 0;
    color = (tone === 'good' ? up : !up) ? C.limeText : C.redText;
  }
  return (
    <div className="flex items-baseline justify-between gap-2 text-[12.5px] leading-snug">
      <span className="truncate" style={{ color: C.muted }} title={label}>
        {/^Cùng kỳ \d+$/.test(label) ? (
          <>
            <span className="hidden sm:inline">Cùng kỳ </span>
            {label.slice(-4)}
          </>
        ) : (
          label
        )}
      </span>
      <span className="shrink-0 font-semibold tabular-nums" style={{ color }}>
        {delta !== null ? `${delta > 0 ? '▲' : delta < 0 ? '▼' : ''} ${pct(Math.abs(delta), 1)}` : hasFigures ? '—' : 'chưa có số'}
      </span>
    </div>
  );
};

const SalesKpis: React.FC<{
  current: SalesFigures | null;
  compares: CompareFigures[];
  /** Chữ thay cho số khi chưa có (đang tải / chưa có đơn). */
  emptyText: string;
  onNavigate: (tabId: string) => void;
}> = ({ current, compares, emptyText, onNavigate }) => (
  <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
    {TILES.map((tile, index) => {
      const value = valueOf(current, tile.key);
      const money = value !== null && tile.key !== 'orders' ? bigMoney(value) : null;
      return (
        <button
          key={tile.key}
          type="button"
          onClick={() => onNavigate(tile.target)}
          className="group min-w-0 text-left"
          style={{ all: 'unset', cursor: 'pointer', display: 'flex', minWidth: 0 }}
        >
          <Panel
            className="ps-rise relative flex w-full min-w-0 flex-col gap-1.5 px-5 py-[18px] transition duration-300 ease-out group-hover:-translate-y-1"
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
                {tile.key === 'orders' || tile.key === 'profit' || tile.key === 'cogs' ? emptyText : 'Chưa có số'}
              </div>
            ) : money ? (
              <BigNumber
                animate
                value={money.value}
                unit={money.unit}
                color={tile.key === 'profit' && value < 0 ? C.redText : undefined}
              />
            ) : (
              <BigNumber animate value={value.toLocaleString('vi-VN')} unit="đơn" />
            )}
            {tile.key === 'profit' && (
              <div className="text-[12px] leading-snug" style={{ color: C.muted }}>
                Doanh thu − trả hàng − giá vốn
              </div>
            )}
            <div className="mt-auto flex flex-col gap-0.5 border-t pt-2" style={{ borderColor: C.line }}>
              {compares.map(c => (
                <CompareLine
                  key={c.range.key}
                  label={c.range.label}
                  delta={value === null ? null : deltaPct(value, valueOf(c.figures, tile.key))}
                  tone={tile.tone}
                  hasFigures={valueOf(c.figures, tile.key) !== null}
                />
              ))}
            </div>
          </Panel>
        </button>
      );
    })}
  </div>
);

export default SalesKpis;
