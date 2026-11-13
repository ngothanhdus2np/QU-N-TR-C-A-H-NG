import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import {
  computeBillDiscountAmount,
  sanitizeBillDiscountValue,
  MAX_BILL_DISCOUNT_PERCENT,
} from '../../src/lib/billDiscount';

interface POSBillDiscountPopupProps {
  rect: DOMRect | null;
  totalBeforeDiscount: number;
  discountValue: number;
  discountType: 'fixed' | 'percent';
  onUpdate: (updates: { discountValue?: number; discountType?: 'fixed' | 'percent' }) => void;
  onClose: () => void;
}

const POSBillDiscountPopup: React.FC<POSBillDiscountPopupProps> = ({
  rect,
  totalBeforeDiscount,
  discountValue,
  discountType,
  onUpdate,
  onClose,
}) => {
  useEffect(() => {
    if (!rect) return;
    const handler = (e: MouseEvent) => {
      const popup = document.getElementById('bill-discount-popup');
      if (popup && !popup.contains(e.target as Node)) onClose();
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [!!rect, onClose]);

  if (!rect) return null;

  const popupH = 220;
  const top = rect.bottom + popupH > window.innerHeight ? rect.top - popupH - 8 : rect.bottom + 8;
  const left = Math.min(rect.left, window.innerWidth - 300 - 16);
  // Giới hạn: không âm; % tối đa 100; tiền tối đa bằng tiền hàng (src/lib/billDiscount.ts).
  const previewDiscount = computeBillDiscountAmount(totalBeforeDiscount, discountValue, discountType);
  const switchType = (type: 'fixed' | 'percent') =>
    onUpdate({
      discountType: type,
      // Đổi đơn vị thì chuẩn hóa lại số đang gõ theo đơn vị mới (vd 50.000đ → không thể là 50.000%)
      discountValue: sanitizeBillDiscountValue(discountValue, type, totalBeforeDiscount),
    });

  return (
    <div
      id="bill-discount-popup"
      className="fixed z-modal bg-white rounded-2xl shadow-2xl border border-slate-200 w-[300px] p-4 animate-in fade-in zoom-in-95 duration-150"
      style={{ top, left }}
    >
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs font-normal text-slate-700 uppercase tracking-wider">Chiết khấu hóa đơn</span>
        <button onMouseDown={onClose} className="h-7 w-7 flex items-center justify-center rounded-xl hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors">
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="space-y-3">
        <div className="flex justify-between text-xs text-slate-500">
          <span>Tiền hàng</span>
          <span className="font-normal text-slate-800">{totalBeforeDiscount.toLocaleString()}</span>
        </div>
        <div className="flex bg-slate-100 rounded-xl p-0.5">
          <button
            onMouseDown={(e) => { e.preventDefault(); switchType('fixed'); }}
            className={`flex-1 py-1.5 rounded-lg text-xs font-normal transition-colors ${discountType === 'fixed' ? 'bg-white shadow-sm text-indigo-600' : 'text-slate-400'}`}
          >VNĐ</button>
          <button
            onMouseDown={(e) => { e.preventDefault(); switchType('percent'); }}
            className={`flex-1 py-1.5 rounded-lg text-xs font-normal transition-colors ${discountType === 'percent' ? 'bg-white shadow-sm text-indigo-600' : 'text-slate-400'}`}
          >%</button>
        </div>
        <input
          type="number"
          autoFocus
          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-normal text-slate-800 outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 text-right tabular-nums [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
          placeholder="0"
          min={0}
          max={discountType === 'percent' ? MAX_BILL_DISCOUNT_PERCENT : totalBeforeDiscount > 0 ? totalBeforeDiscount : undefined}
          value={discountValue || ''}
          onChange={(e) =>
            onUpdate({
              discountValue: sanitizeBillDiscountValue(e.target.value, discountType, totalBeforeDiscount),
            })
          }
          onKeyDown={(e) => {
            // Chặn gõ dấu trừ và ký hiệu mũ (e) — ô số của trình duyệt vẫn cho gõ 2 ký tự này
            if (e.key === '-' || e.key === 'e' || e.key === 'E') e.preventDefault();
            if (e.key === 'Enter') onClose();
          }}
        />
        <p className="text-[11px] text-slate-400 -mt-1">
          {discountType === 'percent' ? 'Từ 0 đến 100%' : 'Không vượt quá tiền hàng'}
        </p>
        <div className="flex justify-between text-xs border-t border-slate-100 pt-2">
          <span className="text-slate-500">Cần thanh toán</span>
          <span className="font-normal text-indigo-600 tabular-nums">
            {Math.max(0, totalBeforeDiscount - previewDiscount).toLocaleString()}
          </span>
        </div>
        <button
          onMouseDown={onClose}
          className="w-full bg-slate-900 hover:bg-indigo-600 text-white py-2.5 rounded-xl text-xs font-normal uppercase tracking-wider transition-colors"
        >Xác nhận</button>
      </div>
    </div>
  );
};

export default POSBillDiscountPopup;
