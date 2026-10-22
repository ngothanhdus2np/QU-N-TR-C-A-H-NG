import React, { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { getAuthHeaders } from '../../services/apiService';
import { getCachedAiResult, hashData, setCachedAiResult } from '../../services/aiCache';
import { C, pct } from './theme';
import { useCountUpRef } from '../shared/useCountUp';
import { useOverviewChrome } from '../overview/overviewChrome';

/** Khung trắng 2 lớp (viền mờ) — ô chuẩn của các màn Toàn cảnh. */
export const Panel: React.FC<{
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
  as?: 'section' | 'div';
  labelledBy?: string;
}> = ({ className = '', style, children, as = 'div', labelledBy }) => {
  const Tag = as;
  return (
    <Tag
      aria-labelledby={labelledBy}
      className={className}
      style={{
        background: 'var(--acc-panel, #FFFFFF)',
        backgroundClip: 'padding-box',
        border: 'var(--acc-edge, 6px solid rgba(255,255,255,.62))',
        backdropFilter: 'var(--acc-blur, none)',
        WebkitBackdropFilter: 'var(--acc-blur, none)',
        borderRadius: 24,
        // Khung nổi rõ trên nền: 1 lớp bóng sát + 1 lớp bóng loang rất nhẹ.
        boxShadow: 'var(--acc-shadow, 0 1px 2px rgba(20,27,52,.04), 0 12px 32px -18px rgba(20,27,52,.22))',
        ...style,
      }}
    >
      {children}
    </Tag>
  );
};

export const Pill: React.FC<{ tone: 'good' | 'bad' | 'warn' | 'info' | 'neutral'; children: React.ReactNode }> = ({
  tone,
  children,
}) => {
  const map = {
    good: [C.limeSoft, C.limeText],
    bad: [C.redSoft, C.redText],
    warn: [C.amberSoft, C.amberText],
    info: [C.periSoft, C.periText],
    neutral: [C.track, C.text2],
  } as const;
  const [bg, fg] = map[tone];
  return (
    <span
      className="inline-flex items-center self-start whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold"
      style={{ background: bg, color: fg }}
    >
      {children}
    </span>
  );
};

export const ChangeText: React.FC<{ value: number | null }> = ({ value }) =>
  value === null ? (
    <span style={{ color: C.muted }}>chưa có dữ liệu</span>
  ) : (
    <span style={{ color: value >= 0 ? C.limeText : C.redText }}>{pct(value, 1, true)}</span>
  );

export const Tile: React.FC<{
  title: string;
  children: React.ReactNode;
  className?: string;
  /** Ô nằm 2 cột trên điện thoại: tiêu đề giữ chỗ 2 dòng để số lớn 2 ô cạnh nhau vẫn thẳng hàng. */
  twoLineTitleOnMobile?: boolean;
}> = ({ title, children, className = '', twoLineTitleOnMobile = false }) => (
  <Panel className={`flex min-w-0 flex-col gap-1.5 px-5 py-[18px] ${className}`}>
    {/* Tiêu đề cố định số dòng để số lớn của các ô cùng hàng luôn thẳng nhau */}
    <div
      className={`text-sm ${twoLineTitleOnMobile ? 'line-clamp-2 min-h-[2.9em] leading-snug xl:min-h-0 xl:truncate' : 'truncate'}`}
      style={{ color: C.muted }}
      title={title}
    >
      {title}
    </div>
    {children}
  </Panel>
);

const CountedText: React.FC<{ value: string }> = ({ value }) => {
  const chrome = useOverviewChrome();
  const ref = useCountUpRef(value, 700, chrome?.active !== false);
  return <span ref={ref}>{value}</span>;
};

/** Số chạy tăng dần tới số đích (user chốt 21/10/2026: mọi trang Tổng quan); truyền `animate={false}` để tắt. */
export const BigNumber: React.FC<{ value: string; unit: string; color?: string; animate?: boolean }> = ({ value, unit, color, animate = true }) => (
  <div className="flex items-baseline gap-1.5">
    <span className="text-[30px] font-light tracking-tight" style={{ color }}>
      {animate ? <CountedText value={value} /> : value}
    </span>
    <span style={{ color: C.muted }}>{unit}</span>
  </div>
);

export const NotEnough: React.FC<{ text: string; loading?: boolean; action?: { label: string; onClick: () => void } }> = ({
  text,
  loading,
  action,
}) => (
  <div className="flex flex-1 flex-col justify-center gap-2 text-[13px]" style={{ color: C.muted }}>
    {loading ? <span>Đang tải đơn của tháng…</span> : <span>{text}</span>}
    {!loading && action && (
      <button
        type="button"
        onClick={action.onClick}
        className="self-start rounded-full px-3 py-1.5 text-xs font-semibold"
        style={{ background: C.amberSoft, color: C.amberText }}
      >
        {action.label}
      </button>
    )}
  </div>
);

/**
 * Khung "CFO Brain phân tích": bấm mới gọi AI (qua máy chủ, routes/ai.ts), kết quả lưu 4 giờ
 * trên máy theo nội dung số liệu gửi đi. Markdown được làm sạch bằng DOMPurify.
 */
export const AiInsightBox: React.FC<{
  endpoint: string;
  cachePrefix: string;
  headingId: string;
  title: string;
  description: string;
  buttonLabel: string;
  disabled: boolean;
  contextData: Record<string, unknown>;
}> = ({ endpoint, cachePrefix, headingId, title, description, buttonLabel, disabled, contextData }) => {
  const hash = hashData(contextData);
  const [state, setState] = useState<{ hash: string; text: string; error: boolean; fromCache: boolean } | null>(null);
  const [loading, setLoading] = useState(false);
  // Số liệu đổi → hiện lại kết quả đã lưu (nếu có) của bộ số đó, không gọi AI.
  useEffect(() => {
    const cached = getCachedAiResult(`${cachePrefix}-${hash}`, hash);
    setState(cached ? { hash, text: cached, error: false, fromCache: true } : null);
  }, [hash, cachePrefix]);

  const run = async () => {
    setLoading(true);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(await getAuthHeaders()) },
        body: JSON.stringify({ contextData: JSON.stringify(contextData) }),
      });
      const json = (await res.json().catch(() => ({}))) as { result?: string; error?: string };
      if (!res.ok || !json.result) {
        setState({ hash, text: json.error || 'AI chưa trả lời được, thử lại sau.', error: true, fromCache: false });
        return;
      }
      setCachedAiResult(`${cachePrefix}-${hash}`, hash, json.result);
      setState({ hash, text: json.result, error: false, fromCache: false });
    } catch {
      setState({ hash, text: 'Không kết nối được tới máy chủ AI.', error: true, fromCache: false });
    } finally {
      setLoading(false);
    }
  };

  const current = state && state.hash === hash ? state : null;
  return (
    <Panel as="section" labelledBy={headingId} className="px-5 py-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 id={headingId} className="m-0 flex items-center gap-2 text-base font-semibold">
            <Sparkles className="h-[18px] w-[18px]" style={{ color: C.periText }} aria-hidden="true" />
            {title}
          </h2>
          <p className="m-0 mt-0.5 text-[13px]" style={{ color: C.muted }}>
            {description}
          </p>
        </div>
        <button
          type="button"
          onClick={run}
          disabled={loading || disabled}
          className="flex h-11 items-center gap-2 rounded-full px-5 text-sm font-semibold text-white disabled:opacity-40"
          style={{ background: C.navy }}
        >
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          {loading ? 'Đang phân tích…' : current && !current.error ? 'Phân tích lại' : buttonLabel}
        </button>
      </div>
      {current && (
        <div
          className="mt-4 rounded-2xl px-4 py-3 text-sm leading-relaxed"
          style={{ background: current.error ? C.redSoft : C.periSoft, color: current.error ? C.redText : '#2A2F45' }}
        >
          {current.error ? (
            current.text
          ) : (
            <>
              <div
                className="prose prose-sm max-w-none [&_p]:my-1.5 [&_ul]:my-1.5"
                dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(marked.parse(current.text) as string) }}
              />
              <div className="mt-2 text-xs" style={{ color: C.periText }}>
                {current.fromCache ? 'Kết quả đã lưu' : 'Vừa phân tích'} · AI có thể sai, đối chiếu với số liệu phía trên trước khi quyết định
              </div>
            </>
          )}
        </div>
      )}
    </Panel>
  );
};
