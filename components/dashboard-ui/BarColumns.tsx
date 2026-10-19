import React from 'react';
import { C } from './theme';

/**
 * Biểu đồ cột đứng nhóm (vd tiền nhập / bán ra theo tháng, đơn theo giờ) — dùng chung các màn Tổng quan.
 * Mỗi cột có aria-label đọc được bằng trình đọc màn hình; chú thích màu vẽ bằng <Legend>.
 */
export interface BarSeries {
  name: string;
  color: string | ((index: number) => string);
  values: (number | null)[];
}

export const Legend: React.FC<{ items: { name: string; color: string }[] }> = ({ items }) => (
  <div className="flex flex-wrap gap-x-3.5 gap-y-1 text-[12.5px]" style={{ color: C.text2 }}>
    {items.map(i => (
      <span key={i.name} className="flex items-center gap-1.5">
        <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: i.color }} aria-hidden="true" />
        {i.name}
      </span>
    ))}
  </div>
);

export const BarColumns: React.FC<{
  labels: string[];
  series: BarSeries[];
  /** Nhãn đọc cho từng cột (theo thứ tự labels). */
  ariaLabels: string[];
  height?: number;
  gapClass?: string;
  barWidthPct?: number;
  labelClass?: string;
}> = ({ labels, series, ariaLabels, height = 220, gapClass = 'gap-3', barWidthPct, labelClass = 'text-xs' }) => {
  const max = Math.max(1, ...series.flatMap(s => s.values.map(v => v ?? 0)));
  const width = barWidthPct ?? Math.floor(80 / Math.max(1, series.length));
  const cols = { gridTemplateColumns: `repeat(${labels.length}, minmax(0, 1fr))` };
  return (
    <div>
      <div className={`grid items-end border-b ${gapClass}`} style={{ ...cols, height, borderColor: '#E3E6EE' }}>
        {labels.map((label, i) => (
          <div key={label} role="img" aria-label={ariaLabels[i]} className="flex h-full items-end justify-center gap-1">
            {series.map(s => {
              const v = s.values[i];
              const color = typeof s.color === 'function' ? s.color(i) : s.color;
              return (
                <div
                  key={s.name}
                  className="rounded-t"
                  style={{
                    width: `${width}%`,
                    height: v === null ? 0 : `${Math.max(v > 0 ? 1 : 0, (v / max) * 100)}%`,
                    background: color,
                  }}
                />
              );
            })}
          </div>
        ))}
      </div>
      <div className={`mt-2 grid text-center ${labelClass} ${gapClass}`} style={{ ...cols, color: C.muted }} aria-hidden="true">
        {labels.map(label => (
          <span key={label} className="overflow-hidden whitespace-nowrap">
            {label}
          </span>
        ))}
      </div>
    </div>
  );
};
