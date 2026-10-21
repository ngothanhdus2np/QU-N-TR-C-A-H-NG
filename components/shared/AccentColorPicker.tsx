import React, { useEffect, useState } from 'react';
import { Check, RotateCcw } from 'lucide-react';
import { useAccentColor } from '../../hooks/useAccentColor';
import { DEFAULT_ACCENT_HEX, normalizeHex } from '../../src/lib/accentPalette';

const SWATCHES: { hex: string; label: string }[] = [
  { hex: '#5F86F2', label: 'Xanh dương' },
  { hex: '#2F9E9A', label: 'Xanh ngọc' },
  { hex: '#7C6CF0', label: 'Tím' },
  { hex: '#E4A62A', label: 'Vàng' },
  { hex: '#E46A8F', label: 'Hồng' },
  { hex: '#E0703A', label: 'Cam' },
  { hex: '#4B5563', label: 'Than chì' },
];

/**
 * Chọn MỘT màu chính — app tự sinh nền chuyển màu + màu nhấn từ màu đó (src/lib/accentPalette.ts).
 * Đổi là áp dụng ngay, lưu theo từng máy. Nút đỏ Bán hàng / Thanh toán giữ nguyên màu thương hiệu.
 */
const AccentColorPicker: React.FC = () => {
  const { accentColor, setAccentColor } = useAccentColor();
  const shown = accentColor ?? DEFAULT_ACCENT_HEX;
  const [text, setText] = useState(shown);
  useEffect(() => setText(shown), [shown]);

  const commitText = (value: string) => {
    setText(value);
    const ok = normalizeHex(value);
    if (ok) setAccentColor(ok);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Màu gợi ý">
        {SWATCHES.map(sw => {
          const selected = accentColor !== null && normalizeHex(sw.hex) === accentColor;
          return (
            <button
              key={sw.hex}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={sw.label}
              title={sw.label}
              onClick={() => setAccentColor(sw.hex)}
              className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-white shadow-md ring-1 ring-slate-200 transition-transform hover:scale-110"
              style={{ background: sw.hex }}
            >
              {selected && <Check className="h-4 w-4 text-white" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
      <div className="flex items-center gap-2">
        <input
          type="color"
          value={shown}
          onChange={e => setAccentColor(e.target.value)}
          aria-label="Chọn màu chính tự do"
          className="h-9 w-12 cursor-pointer rounded-lg border border-slate-200 bg-white p-0.5"
        />
        <input
          type="text"
          value={text}
          onChange={e => commitText(e.target.value)}
          aria-label="Mã màu"
          maxLength={7}
          className="w-24 rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs uppercase text-slate-700 outline-none focus:border-indigo-300"
        />
        <button
          type="button"
          onClick={() => setAccentColor(null)}
          disabled={accentColor === null}
          className="ml-auto flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs text-slate-600 hover:bg-slate-100 disabled:opacity-40"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          Màu mặc định
        </button>
      </div>
      <p className="text-xs leading-snug text-slate-500">
        Chọn một màu, app tự làm nền chuyển màu và các màu nhấn theo màu đó. Màu quá sáng hoặc quá chói sẽ được làm dịu để dễ đọc.
      </p>
    </div>
  );
};

export default AccentColorPicker;
