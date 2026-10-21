import { useLayoutEffect, type RefObject } from 'react';
import { parseViNumber } from './useCountUp';

/**
 * Số chạy tăng dần cho MỌI trang (user chốt 21/10/2026: "cả số trong bảng và toàn bộ trang").
 * Không sửa từng trang: sau khi vào trang, quét các ô chữ chỉ chứa một con số (có thể kèm đơn vị ngắn như "đ", "%", "đôi")
 * rồi cho số chạy từ 0 tới số thật bằng cách ghi thẳng vào nút chữ của DOM — không setState nên không làm trang dựng lại.
 * Dữ liệu về muộn (>1,5s sau khi vào trang) thì hiện thẳng, không chạy.
 */

export interface NumberText {
  n: number;
  dec: number;
  suffix: string;
}

/** Tách "1.284 đ" → {n:1284, dec:0, suffix:' đ'}. Không phải một con số "sạch" (mã, SĐT, ngày…) → null. */
export const splitNumberText = (raw: string): NumberText | null => {
  const text = raw.trim();
  const m = /^(-?[\d.]+(?:,\d+)?)(\s?[^\d\s.,/:+-]{1,4})?$/.exec(text);
  if (!m) return null;
  const numPart = m[1];
  const intPart = numPart.replace(/^-/, '').split(',')[0];
  // Có dấu chấm thì phải đúng cụm 3 chữ số (1.284.500), không thì là mã/SĐT → bỏ.
  if (intPart.includes('.') && !/^\d{1,3}(\.\d{3})+$/.test(intPart)) return null;
  // Chuỗi số dài không có dấu phân cách (mã vạch, SĐT) hoặc bắt đầu bằng 0 → không phải số tiền/số lượng.
  if (!intPart.includes('.') && (intPart.length >= 7 || (intPart.length > 1 && intPart.startsWith('0')))) return null;
  const parsed = parseViNumber(numPart);
  if (!parsed) return null;
  return { n: parsed.n, dec: parsed.dec, suffix: m[2] ?? '' };
};

const fmt = (v: number, dec: number): string =>
  v.toLocaleString('vi-VN', { minimumFractionDigits: dec, maximumFractionDigits: dec });

const prefersReduced = (): boolean => {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
};

interface Job {
  node: Text;
  /** Các nút chữ cùng phần tử (React tách `{số} đ` thành 2 nút): chữ chạy ghi vào nút đầu, các nút sau để trống. */
  extra: Text[];
  finals: string[];
  finalText: string;
  lead: string;
  info: NumberText;
  trail: string;
}

const SKIP = 'input,textarea,select,script,style,svg,[contenteditable="true"],[data-no-count],.ov-pane';
const MAX_JOBS = 160;

const collect = (root: HTMLElement, seen: WeakSet<Text>): Job[] => {
  const jobs: Job[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const vh = window.innerHeight;
  for (let node = walker.nextNode() as Text | null; node && jobs.length < MAX_JOBS; node = walker.nextNode() as Text | null) {
    if (seen.has(node)) continue;
    const el = node.parentElement;
    if (!el || el.closest(SKIP)) continue;
    const kids = Array.from(el.childNodes);
    // Phần tử chỉ chứa chữ (1 hay nhiều nút chữ), không lẫn phần tử con; nút đầu tiên mới xử lý, các nút sau bỏ qua.
    if (kids[0] !== node || !kids.every(k => k.nodeType === Node.TEXT_NODE)) continue;
    const texts = kids as Text[];
    const value = texts.map(t => t.nodeValue ?? '').join('');
    if (value.length > 24 || !/\d/.test(value)) continue;
    const info = splitNumberText(value);
    if (!info) continue;
    const r = el.getBoundingClientRect();
    if (r.height === 0 || r.top > vh || r.bottom < 0) continue;
    const lead = /^\s*/.exec(value)?.[0] ?? '';
    const trail = /\s*$/.exec(value)?.[0] ?? '';
    texts.forEach(t => seen.add(t));
    jobs.push({ node, extra: texts.slice(1), finals: texts.map(t => t.nodeValue ?? ''), finalText: value, lead, info, trail });
  }
  return jobs;
};

const run = (jobs: Job[], durationMs: number): (() => void) => {
  if (!jobs.length) return () => {};
  const start = performance.now();
  let raf = 0;
  const written = new Map<Text, string>();
  const restore = (j: Job) => {
    [j.node, ...j.extra].forEach((t, i) => {
      if (t.nodeValue !== j.finals[i]) t.nodeValue = j.finals[i];
    });
  };
  const tick = (now: number) => {
    const p = Math.min(1, (now - start) / durationMs);
    const eased = 1 - Math.pow(1 - p, 3);
    for (const j of jobs) {
      // React đã đổi chữ này giữa chừng (dữ liệu mới về) → nhường, không ghi đè.
      if (written.has(j.node) && j.node.nodeValue !== written.get(j.node)) continue;
      if (p < 1) {
        const next = `${j.lead}${fmt(j.info.n * eased, j.info.dec)}${j.info.suffix}${j.trail}`;
        j.node.nodeValue = next;
        written.set(j.node, next);
        j.extra.forEach(t => {
          if (t.nodeValue) t.nodeValue = '';
        });
      } else if (written.has(j.node)) {
        restore(j);
        written.delete(j.node);
      }
    }
    if (p < 1) raf = requestAnimationFrame(tick);
  };
  // Ghi ngay chữ khởi đầu (số 0) trước khi vẽ để không có khung hình hiện số thật rồi mới nhảy về 0.
  for (const j of jobs) {
    const first = `${j.lead}${fmt(0, j.info.dec)}${j.info.suffix}${j.trail}`;
    j.node.nodeValue = first;
    written.set(j.node, first);
    j.extra.forEach(t => {
      if (t.nodeValue) t.nodeValue = '';
    });
  }
  raf = requestAnimationFrame(tick);
  return () => {
    cancelAnimationFrame(raf);
    for (const j of jobs) if (written.has(j.node) && j.node.nodeValue === written.get(j.node)) restore(j);
  };
};

/**
 * Gắn vào khung bao của trang: quét ngay khi vào trang rồi theo dõi nội dung mới xuất hiện trong 1,5 giây đầu
 * (trang tải theo kiểu lazy, dữ liệu về dần) — số mới hiện ra được bắt đầu từ 0 ngay trước khi vẽ lên màn hình.
 */
export function useAutoCountUp(ref: RefObject<HTMLElement | null>, enabled = true): void {
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root || !enabled || prefersReduced()) return;
    const seen = new WeakSet<Text>();
    const stops: Array<() => void> = [];
    const scan = () => stops.push(run(collect(root, seen), 650));
    scan();
    const mo = new MutationObserver(() => scan());
    mo.observe(root, { childList: true, subtree: true });
    const end = window.setTimeout(() => mo.disconnect(), 1500);
    return () => {
      window.clearTimeout(end);
      mo.disconnect();
      stops.forEach(s => s());
    };
  }, [ref, enabled]);
}
