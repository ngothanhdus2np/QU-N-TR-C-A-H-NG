import React from 'react';
import { Check } from 'lucide-react';
import { FONT_CHOICES } from '../../constants/themes';
import { useFontChoice } from '../../hooks/useFontChoice';

const SAMPLE = 'Doanh thu tháng 10 · 18.450.000 đ';

/**
 * Chọn kiểu chữ (Mặc định / Gọn / Thoáng) — dùng ở Cài đặt › Giao diện và menu "Phong cách & bố cục".
 * Đổi là áp dụng ngay, lưu theo từng máy.
 */
const FontChoicePicker: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { fontChoice, setFontChoice } = useFontChoice();
  return (
    <div role="radiogroup" aria-label="Kiểu chữ" className={compact ? 'space-y-1' : 'space-y-2'}>
      {FONT_CHOICES.map(choice => {
        const selected = fontChoice === choice.id;
        return (
          <button
            key={choice.id}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => setFontChoice(choice.id)}
            className={`flex w-full items-start gap-3 rounded-2xl text-left transition-colors ${
              compact ? 'px-3 py-2' : 'border px-3 py-2.5'
            } ${
              selected
                ? compact
                  ? 'bg-indigo-50'
                  : 'border-indigo-200 bg-indigo-50'
                : compact
                  ? 'hover:bg-slate-50'
                  : 'border-slate-100 bg-white hover:border-slate-200 hover:bg-slate-50'
            }`}
          >
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-slate-800">{choice.label}</span>
              {choice.sample ? (
                <span className="mt-0.5 block truncate text-[15px] text-slate-700" style={{ fontFamily: choice.sample }}>
                  {SAMPLE}
                </span>
              ) : null}
              <span className="mt-0.5 block text-xs leading-snug text-slate-500">{choice.description}</span>
            </span>
            {selected && <Check className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" aria-hidden="true" />}
          </button>
        );
      })}
    </div>
  );
};

export default FontChoicePicker;
