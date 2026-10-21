import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { useAccentColor } from '../../hooks/useAccentColor';
import { DEFAULT_ACCENT_HEX, hexToHsl, hslToHex, normalizeHex } from '../../src/lib/accentPalette';

const SIZE = 184;
const R = SIZE / 2;
const HANDLE = 22;
const L_MIN = 0.4;
const L_MAX = 0.66;

const WHEEL_BG =
  'radial-gradient(circle closest-side, hsl(0 0% 58%) 0%, hsla(0 0% 58% / 0) 100%), ' +
  'conic-gradient(hsl(0 100% 50%), hsl(60 100% 50%), hsl(120 100% 50%), hsl(180 100% 50%), hsl(240 100% 50%), hsl(300 100% 50%), hsl(360 100% 50%))';

/**
 * Chọn MỘT màu chính bằng vòng tròn màu: xoay quanh = chọn màu, vào gần tâm = nhạt/xám hơn;
 * thanh bên dưới chỉnh đậm – nhạt. App tự sinh nền chuyển màu + màu nhấn từ màu này (src/lib/accentPalette.ts).
 * Đổi là áp dụng ngay, lưu theo từng máy. Nút đỏ Bán hàng / Thanh toán giữ nguyên màu thương hiệu.
 */
const AccentColorPicker: React.FC = () => {
  const { accentColor, setAccentColor } = useAccentColor();
  const shown = accentColor ?? DEFAULT_ACCENT_HEX;
  const [hsl, setHsl] = useState(() => hexToHsl(shown));
  const [text, setText] = useState(shown);
  const wheelRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const frame = useRef<number | null>(null);

  // Màu đổi từ nơi khác (gõ mã, "Màu mặc định") → đồng bộ lại vòng tròn.
  useEffect(() => {
    if (dragging.current) return;
    setText(shown);
    setHsl(prev => (hslToHex(prev.h, prev.s, prev.l) === shown ? prev : hexToHsl(shown)));
  }, [shown]);

  const commit = useCallback(
    (next: { h: number; s: number; l: number }) => {
      setHsl(next);
      setText(hslToHex(next.h, next.s, next.l));
      if (frame.current !== null) cancelAnimationFrame(frame.current);
      frame.current = requestAnimationFrame(() => {
        frame.current = null;
        setAccentColor(hslToHex(next.h, next.s, next.l));
      });
    },
    [setAccentColor]
  );

  const pick = (clientX: number, clientY: number) => {
    const el = wheelRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const dx = clientX - (rect.left + rect.width / 2);
    const dy = clientY - (rect.top + rect.height / 2);
    const hue = ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360;
    const sat = Math.min(1, Math.hypot(dx, dy) / (rect.width / 2));
    commit({ h: hue, s: sat, l: clampL(hsl.l) });
  };

  const clampL = (v: number) => Math.min(L_MAX, Math.max(L_MIN, v));

  const onKey = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 15 : 5;
    if (e.key === 'ArrowRight') commit({ ...hsl, h: (hsl.h + step) % 360 });
    else if (e.key === 'ArrowLeft') commit({ ...hsl, h: (hsl.h - step + 360) % 360 });
    else if (e.key === 'ArrowUp') commit({ ...hsl, s: Math.min(1, hsl.s + 0.05) });
    else if (e.key === 'ArrowDown') commit({ ...hsl, s: Math.max(0, hsl.s - 0.05) });
    else return;
    e.preventDefault();
  };

  const angle = (hsl.h * Math.PI) / 180;
  const rad = Math.min(1, hsl.s) * (R - HANDLE / 2 - 2);
  const hx = R + Math.sin(angle) * rad - HANDLE / 2;
  const hy = R - Math.cos(angle) * rad - HANDLE / 2;
  const current = hslToHex(hsl.h, hsl.s, clampL(hsl.l));

  return (
    <div className="space-y-3">
      <div
        ref={wheelRef}
        className="relative mx-auto touch-none select-none rounded-full shadow-md ring-4 ring-white"
        style={{ width: SIZE, height: SIZE, background: WHEEL_BG, cursor: 'crosshair', outline: '1px solid rgba(20,27,52,.12)' }}
        onPointerDown={e => {
          dragging.current = true;
          (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
          pick(e.clientX, e.clientY);
        }}
        onPointerMove={e => {
          if (dragging.current) pick(e.clientX, e.clientY);
        }}
        onPointerUp={() => {
          dragging.current = false;
        }}
        onPointerCancel={() => {
          dragging.current = false;
        }}
      >
        <div
          role="slider"
          tabIndex={0}
          aria-label="Màu chính: dùng phím mũi tên trái phải để đổi màu, lên xuống để đổi độ nhạt"
          aria-valuemin={0}
          aria-valuemax={360}
          aria-valuenow={Math.round(hsl.h)}
          aria-valuetext={current}
          onKeyDown={onKey}
          className="absolute rounded-full border-[3px] border-white shadow-lg outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
          style={{ width: HANDLE, height: HANDLE, left: hx, top: hy, background: current, pointerEvents: 'none' }}
        />
      </div>

      <label className="block">
        <span className="mb-1 flex justify-between text-xs text-slate-600">
          <span>Nhạt</span>
          <span>Đậm</span>
        </span>
        <input
          type="range"
          min={L_MIN}
          max={L_MAX}
          step={0.005}
          value={L_MAX + L_MIN - clampL(hsl.l)}
          onChange={e => commit({ ...hsl, l: L_MAX + L_MIN - Number(e.target.value) })}
          aria-label="Độ đậm nhạt của màu chính"
          className="w-full"
          style={{ accentColor: current }}
        />
      </label>

      <div className="flex items-center gap-2">
        <span className="h-8 w-8 shrink-0 rounded-full border-2 border-white shadow ring-1 ring-slate-200" style={{ background: current }} aria-hidden="true" />
        <input
          type="text"
          value={text}
          onChange={e => {
            setText(e.target.value);
            const ok = normalizeHex(e.target.value);
            if (ok) setAccentColor(ok);
          }}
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
        Rê trên vòng tròn để chọn màu, app tự làm nền chuyển màu và các màu nhấn theo màu đó. Màu quá sáng hoặc quá chói sẽ được làm dịu để dễ đọc.
      </p>
    </div>
  );
};

export default AccentColorPicker;
