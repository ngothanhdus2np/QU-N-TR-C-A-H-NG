import React, { useMemo } from 'react';
import type { AppData } from '../../types';
import type { BusinessSummary } from '../../src/lib/businessMetrics';
import type { InventorySnapshot } from '../../src/lib/inventoryMetrics';
import {
  buildStaffRows,
  buildSupplierDebts,
  computePurchaseSpend,
  computeStaffSales,
  monthsBetween,
  type SupplierMonthInput,
} from '../../src/lib/overviewScreens';
import { NotEnough, Tile } from '../dashboard-ui/components';
import { BreakEvenTile, PurchaseSpendTile, ShelfSizeTile, StaffSalesTile, StockValueTile, SupplierDebtTile } from '../dashboard-ui/metricTiles';

interface Props {
  data: AppData;
  summary: BusinessSummary;
  ordersLoading: boolean;
  snap: InventorySnapshot | null;
  supplierRows: SupplierMonthInput[];
  supplierLoading: boolean;
  periodKind: string;
  fromKey: string;
  toKey: string;
  anchorDay: string;
  dailyRevenue: Map<string, number>;
  latestDay: string;
  onNavigate: (tabId: string) => void;
}

const NOT_COMPUTED = 'Máy chủ đang tính số nhập hàng theo nhà cung cấp (vài giờ sau lần cập nhật đầu tiên). Quay lại sau nhé.';

/** Ô bấm được: mở đúng trang gốc của chỉ số. */
const Link: React.FC<{ target: string; onNavigate: (id: string) => void; children: React.ReactNode }> = ({ target, onNavigate, children }) => (
  <button
    type="button"
    onClick={() => onNavigate(target)}
    className="min-w-0 text-left [&>*]:w-full"
    style={{ all: 'unset', cursor: 'pointer', display: 'flex', minWidth: 0 }}
  >
    {children}
  </button>
);

/**
 * Hàng 2 của Tổng quan: 6 ô lấy từ các trang con — cùng hàm tính, cùng dòng phụ (OVERVIEW-EXTRA-TILES-01).
 * Mỗi ô tự có trạng thái "Đang tải…" để không làm chậm hàng 1.
 */
const ExtraTiles: React.FC<Props> = ({
  data, summary, ordersLoading, snap, supplierRows, supplierLoading, periodKind, fromKey, toKey, anchorDay, dailyRevenue, latestDay, onNavigate,
}) => {
  const months = useMemo(() => monthsBetween(fromKey, toKey < fromKey ? fromKey : toKey), [fromKey, toKey]);
  const debts = useMemo(() => buildSupplierDebts(data.suppliers || [], data.supplierDebts || [], anchorDay), [data.suppliers, data.supplierDebts, anchorDay]);
  const purchase = useMemo(
    () => computePurchaseSpend(data.inventoryTransactions || [], supplierRows, months, fromKey, toKey),
    [data.inventoryTransactions, supplierRows, months, fromKey, toKey]
  );
  const staffRows = useMemo(
    () =>
      buildStaffRows({
        fromKey,
        toKey,
        payrollMonths: months,
        employees: data.employees || [],
        payroll: data.payroll || [],
        attendance: data.attendance || [],
        sales: data.sales || [],
        advances: data.advances || [],
        shortages: data.shortages || [],
      }),
    [fromKey, toKey, months, data.employees, data.payroll, data.attendance, data.sales, data.advances, data.shortages]
  );
  const { staffSales, staffSalesPct } = useMemo(
    () => computeStaffSales(staffRows, dailyRevenue, fromKey, toKey, latestDay),
    [staffRows, dailyRevenue, fromKey, toKey, latestDay]
  );

  const loadingTile = (title: string) => (
    <Tile twoLineTitleOnMobile title={title}>
      <NotEnough text="Đang tải…" />
    </Tile>
  );

  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-6">
      <Link target="business" onNavigate={onNavigate}>
        <BreakEvenTile summary={summary} ordersLoading={ordersLoading} />
      </Link>
      <Link target="purchase-overview" onNavigate={onNavigate}>
        <PurchaseSpendTile purchase={purchase} monthCount={months.length} periodKind={periodKind} loading={supplierLoading} notComputedText={NOT_COMPUTED} />
      </Link>
      <Link target="purchase-overview" onNavigate={onNavigate}>
        <SupplierDebtTile debts={debts} />
      </Link>
      <Link target="stock-overview" onNavigate={onNavigate}>
        {snap ? <StockValueTile snap={snap} /> : loadingTile('Tiền nằm trong hàng')}
      </Link>
      <Link target="stock-overview" onNavigate={onNavigate}>
        {snap ? <ShelfSizeTile snap={snap} /> : loadingTile('Size trên kệ')}
      </Link>
      <Link target="staff-overview" onNavigate={onNavigate}>
        <StaffSalesTile staffSales={staffSales} staffSalesPct={staffSalesPct} />
      </Link>
    </div>
  );
};

export default ExtraTiles;
