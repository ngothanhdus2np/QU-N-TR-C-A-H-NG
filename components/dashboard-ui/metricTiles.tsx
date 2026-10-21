import React from 'react';
import { Check } from 'lucide-react';
import type { BusinessSummary } from '../../src/lib/businessMetrics';
import type { InventorySnapshot } from '../../src/lib/inventoryMetrics';
import type { SupplierDebtSummary } from '../../src/lib/overviewScreens';
import { C, dmy, pct, tr, trUnit } from './theme';
import { BigNumber, NotEnough, Tile } from './components';

/**
 * Các ô chỉ số dùng CHUNG giữa trang Tổng quan chính và các trang con (Kinh doanh, Mua hàng & NCC, Tồn kho, Nhân viên).
 * Một nơi vẽ duy nhất → số và dòng phụ ở Tổng quan luôn giống trang con (OVERVIEW-EXTRA-TILES-01).
 * Các ô này chỉ VẼ; số do trang tính bằng hàm trong src/lib (xem FORMULAS.md).
 */

/** Hòa vốn — màn Kinh doanh. */
export const BreakEvenTile: React.FC<{ summary: BusinessSummary; ordersLoading?: boolean }> = ({ summary, ordersLoading = false }) => (
  <Tile title="Hòa vốn">
    {summary.breakEven.revenueNeeded !== null ? (
      <>
        <div className="flex items-center gap-2">
          {summary.breakEven.passedDay !== null ? (
            <>
              <span className="flex h-7 w-7 items-center justify-center rounded-full" style={{ background: C.limeSoft, color: C.limeText }}>
                <Check className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="text-xl font-normal">Đã qua ngày {summary.breakEven.passedDate ? dmy(summary.breakEven.passedDate).slice(0, 5) : ''}</span>
            </>
          ) : (
            <span className="text-xl font-normal" style={{ color: C.redText }}>
              Chưa qua hòa vốn
            </span>
          )}
        </div>
        <div className="text-[13px]" style={{ color: C.muted }}>
          Cần {trUnit(summary.breakEven.revenueNeeded)} doanh thu để đủ chi phí của kỳ
        </div>
        {summary.profit.marginPct !== null && (
          <div className="mt-auto text-[12.5px]" style={{ color: C.muted }}>
            Mỗi đồng bán thêm ≈ {pct(summary.profit.marginPct, 0)} là lãi
          </div>
        )}
      </>
    ) : (
      <NotEnough
        loading={ordersLoading && summary.expensesApplicable}
        text={
          summary.expensesApplicable
            ? 'Cần lãi gộp và chi phí của kỳ để tính.'
            : 'Chi phí ghi theo tháng — chọn tháng, quý hoặc năm để xem hòa vốn.'
        }
      />
    )}
  </Tile>
);

/** Còn nợ nhà cung cấp — màn Mua hàng & NCC (số hiện tại, không theo kỳ). */
export const SupplierDebtTile: React.FC<{ debts: SupplierDebtSummary }> = ({ debts }) => (
  <Tile twoLineTitleOnMobile title="Còn nợ nhà cung cấp">
    <BigNumber value={tr(debts.total)} unit="triệu" />
    <div className="mt-auto text-[12.5px]" style={{ color: C.muted }}>
      {debts.count} nhà cung cấp
    </div>
  </Tile>
);

export interface PurchaseSpend {
  total: number;
  /** true = cộng bảng tháng trọn (không phải tính thẳng từ phiếu). */
  wholeMonths: boolean;
  ok: boolean;
}

/** Tiền nhập trong kỳ — màn Mua hàng & NCC. */
export const PurchaseSpendTile: React.FC<{
  purchase: PurchaseSpend;
  monthCount: number;
  periodKind: string;
  loading?: boolean;
  notComputedText: string;
}> = ({ purchase, monthCount, periodKind, loading = false, notComputedText }) => (
  <Tile twoLineTitleOnMobile title="Tiền nhập trong kỳ">
    {purchase.ok ? (
      <>
        <BigNumber
          value={purchase.total >= 1e9 ? (purchase.total / 1e9).toLocaleString('vi-VN', { maximumFractionDigits: 2 }) : tr(purchase.total)}
          unit={purchase.total >= 1e9 ? 'tỷ' : 'triệu'}
        />
        <div className="mt-auto text-[12.5px]" style={{ color: C.muted }}>
          Đã trừ trả hàng NCC
          {purchase.wholeMonths && monthCount > 1 ? ` · trung bình ${trUnit(purchase.total / monthCount)}/tháng` : ''}
          {purchase.wholeMonths && periodKind === 'custom' ? ' · tính theo tháng trọn' : ''}
        </div>
      </>
    ) : (
      <NotEnough loading={loading} text={notComputedText} />
    )}
  </Tile>
);

/** Tiền nằm trong hàng (giá trị kho) — màn Tồn kho. */
export const StockValueTile: React.FC<{ snap: InventorySnapshot }> = ({ snap }) => (
  <Tile twoLineTitleOnMobile title="Tiền nằm trong hàng">
    <BigNumber value={tr(snap.stockCost)} unit="triệu" />
    <div className="mt-auto text-[12.5px]" style={{ color: C.muted }}>
      Theo giá vốn · theo giá bán ≈ {trUnit(snap.stockSale)}
    </div>
    {snap.missingCostModels > 0 && (
      <div className="text-[12.5px]" style={{ color: C.amberText }}>
        {snap.missingCostModels} mã chưa có giá vốn
      </div>
    )}
  </Tile>
);

/** Size trên kệ — màn Tồn kho. */
export const ShelfSizeTile: React.FC<{ snap: InventorySnapshot; className?: string }> = ({ snap, className = '' }) => (
  <Tile twoLineTitleOnMobile title="Size trên kệ" className={className}>
    <BigNumber value={pct(snap.size.fullPct, 0)} unit="đủ size" />
    <div className="mt-auto pt-1">
      <div className="flex h-2 gap-0.5 overflow-hidden rounded">
        <div style={{ flex: snap.size.full || 0.0001, background: C.lime }} />
        <div style={{ flex: snap.size.partial || 0.0001, background: C.periMid }} />
        <div style={{ flex: snap.size.broken || 0.0001, background: C.red }} />
      </div>
      <div className="mt-1.5 text-xs" style={{ color: C.muted }}>
        {snap.size.full.toLocaleString('vi-VN')} đủ · {snap.size.partial.toLocaleString('vi-VN')} thiếu vài size ·{' '}
        {snap.size.broken.toLocaleString('vi-VN')} gãy
      </div>
    </div>
  </Tile>
);

/** Nhân viên bán được — màn Nhân viên. */
export const StaffSalesTile: React.FC<{ staffSales: number; staffSalesPct: number | null }> = ({ staffSales, staffSalesPct }) => (
  <Tile twoLineTitleOnMobile title="Nhân viên bán được">
    <BigNumber value={tr(staffSales)} unit="triệu" />
    <div className="mt-auto text-[12.5px]" style={{ color: C.muted }}>
      {staffSalesPct !== null ? `≈ ${pct(staffSalesPct, 0)} doanh thu cửa hàng` : 'Theo bảng doanh số nhân viên'}
    </div>
  </Tile>
);

