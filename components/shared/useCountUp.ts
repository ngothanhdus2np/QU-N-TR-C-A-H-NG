import { useEffect, useRef, useState } from 'react';

/** Đọc số đã định dạng kiểu Việt ("1.284", "3,18") → số + số chữ số thập phân. Không đọc được → null. */
export const parseViNumber = (s: string): { n: number; dec: number } | null => {
  if (!/^-?[\d.]+(,\d+)?$/.test(s.trim())) return null;
  const t = s.trim();
  const [intPart, frac = ''] = t.split(',');
  const n = Number(`${intPart.replace(/\./g, '')}${frac ? `.${frac}` : ''}`);
  return Number.isFinite(n) ? { n, dec: frac.length } : null;
};

const prefersReduced = (): boolean => {
  try {
    return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
};

/**
 * Số chạy tăng dần từ 0 (lần đầu) hoặc từ số cũ (khi đổi kỳ) tới số đích, dừng đúng bằng chuỗi đã định dạng.
 * Máy bật "giảm chuyển động" hoặc chuỗi không phải số → hiện thẳng, không chạy.
 */
export function useCountUp(text: string, durationMs = 900): string {
  const target = parseViNumber(text);
  const [shown, setShown] = useState<string>(() => (target && !prefersReduced() ? fmt(0, target.dec) : text));
  const fromRef = useRef(0);
  useEffect(() => {
    if (!target || prefersReduced()) {
      setShown(text);
      return;
    }
    const from = fromRef.current;
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - p, 3);
      const v = from + (target.n - from) * eased;
      if (p < 1) {
        setShown(fmt(v, target.dec));
        raf = requestAnimationFrame(tick);
      } else {
        fromRef.current = target.n;
        setShown(text);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, durationMs]);
  return shown;
}

function fmt(v: number, dec: number): string {
  return v.toLocaleString('vi-VN', { minimumFractionDigits: dec, maximumFractionDigits: dec });
}
