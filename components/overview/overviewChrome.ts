import { createContext, useContext } from 'react';

/**
 * Khung chung của các trang Tổng quan (Tổng quan · Kinh doanh · Tồn kho · Mua hàng & NCC · Nhân viên · Khách hàng).
 *  - mode 'toolbar' (bố cục mới): tiêu đề trang lên thanh trên cùng (máy tính), hàng dưới = các tab + nút chọn kỳ,
 *    dòng phụ nằm dưới hàng tab.
 *  - mode 'page' (bố cục cũ): giữ nguyên — thanh tab nằm trên trang, tiêu đề + dòng phụ bên trái, nút chọn kỳ bên phải.
 */
export interface OverviewChrome {
  mode: 'toolbar' | 'page';
  activeId: string;
  onSelect: (id: string) => void;
  /** Trang này đang được xem? Trang giữ sẵn ở nền (ẩn) không được chiếm tiêu đề thanh trên. */
  active?: boolean;
}

export const OverviewChromeContext = createContext<OverviewChrome | null>(null);
export const useOverviewChrome = () => useContext(OverviewChromeContext);

/** id của chỗ trống ở thanh trên cùng (TopNav) để trang đặt tiêu đề vào. */
export const TOPBAR_TITLE_SLOT_ID = 'topbar-title-slot';
