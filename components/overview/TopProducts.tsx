import React, { useMemo, useState } from 'react';
import type { POSOrder, POSProduct } from '../../types';
import { topSellingModels } from '../../src/lib/todayMetrics';
import { C, trUnit } from '../dashboard-ui/theme';
import { Panel } from '../dashboard-ui/components';
import { RangeSelect } from './SalesChart';

/** Top 10 hàng bán chạy theo mã sản phẩm (mã cha, như KiotViet): chọn theo doanh thu thuần hoặc số lượng, theo kỳ chọn ở đầu trang. */

const TopProducts: React.FC<{
  /** Kỳ đang xem ở đầu trang (ngày đầu – ngày cuối đã cắt đến hôm nay). */
  start: string;
  end: string;
  products: POSProduct[];
  orders: POSOrder[];
  loading: boolean;
}> = ({ start, end, products, orders, loading }) => {
  const [by, setBy] = useState<'revenue' | 'quantity'>('revenue');
  const rows = useMemo(() => topSellingModels(orders, products, start, end, by, 10), [orders, products, start, end, by]);
  const max = Math.max(1, ...rows.map(r => (by === 'revenue' ? r.revenue : r.quantity)));

  return (
    <Panel as="section" labelledBy="tq-top" className="ps-rise flex min-w-0 flex-col gap-3 px-5 py-5" style={{ ['--i' as string]: 9 }}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="tq-top" className="m-0 text-base font-semibold">
          Top 10 hàng bán chạy
        </h2>
        <div className="flex gap-2">
          <RangeSelect
            label="Xếp theo"
            value={by}
            onChange={v => setBy(v as 'revenue' | 'quantity')}
            options={[
              ['revenue', 'Theo doanh thu thuần'],
              ['quantity', 'Theo số lượng'],
            ]}
          />
        </div>
      </div>
      {loading ? (
        <p className="m-0 py-8 text-center text-sm" style={{ color: C.muted }}>
          Đang tải đơn…
        </p>
      ) : rows.length === 0 ? (
        <p className="m-0 py-8 text-center text-sm" style={{ color: C.muted }}>
          Khoảng này chưa có đơn bán.
        </p>
      ) : (
        <ol className="m-0 flex list-none flex-col gap-2.5 p-0">
          {rows.map((r, i) => {
            const v = by === 'revenue' ? r.revenue : r.quantity;
            return (
              <li key={r.key} title={`${r.name}${r.sku ? ` (${r.sku})` : ''}`}>
                <div className="flex items-baseline justify-between gap-2 text-[13px]">
                  <span className="flex min-w-0 items-baseline gap-2">
                    <span className="w-4 shrink-0 text-[12px] tabular-nums" style={{ color: C.muted }}>
                      {i + 1}
                    </span>
                    <span className="truncate font-medium">{r.name}</span>
                  </span>
                  <strong className="shrink-0 font-semibold tabular-nums">{by === 'revenue' ? trUnit(v) : `${v.toLocaleString('vi-VN')} đôi`}</strong>
                </div>
                <div className="ml-6 mt-1 h-2 overflow-hidden rounded-full" style={{ background: C.track }}>
                  <div className="ps-bar-grow h-full rounded-full" style={{ width: `${(v / max) * 100}%`, background: C.peri, ['--i' as string]: i }} />
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </Panel>
  );
};

export default TopProducts;
