/**
 * Cài đặt › Sơ đồ hệ thống (SYSTEM-MAP-01) — 6 trang, chỉ chủ cửa hàng.
 * Ô "Tình trạng hiện tại" hiện ở đầu CẢ 6 trang. Đèn lấy từ /api/system/status (làm mới mỗi 10 giây).
 * Nội dung chữ viết cho người không biết lập trình; tên kỹ thuật nằm ở trang Từ điển.
 */
import React, { useEffect, useId, useMemo, useState } from 'react';
import { apiService } from '../../../services/apiService';
import {
  TASKS,
  formatVnTime,
  getTaskDef,
  type Lamp,
  type LampState,
} from '../../../src/lib/taskRegistry';

export type SystemMapPage = 'overview' | 'order' | 'sales' | 'jobs' | 'errors' | 'dictionary';

// ───────────────────────── Dữ liệu trạng thái ─────────────────────────

interface SystemStatus {
  now: string;
  lamps: Lamp[];
  counts: Record<string, number>;
}

const POLL_MS = 10_000;

function useSystemStatus() {
  const [status, setStatus] = useState<SystemStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      try {
        const s = (await apiService.fetchSystemStatus()) as SystemStatus;
        if (alive) {
          setStatus(s);
          setError(null);
        }
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : 'Không đọc được trạng thái');
      }
    };
    void load();
    const timer = setInterval(load, POLL_MS);
    const onVisible = () => { if (!document.hidden) void load(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const lampById = useMemo(() => {
    const m = new Map<string, Lamp>();
    status?.lamps.forEach(l => m.set(l.id, l));
    return m;
  }, [status]);

  return { status, error, lampById };
}

// ───────────────────────── Màu sắc / đèn ─────────────────────────

interface Tone { bg: string; border: string; text: string; sub: string }
const TONES: Record<string, Tone> = {
  teal: { bg: '#E1F5EE', border: '#5DCAA5', text: '#085041', sub: '#0F6E56' },
  coral: { bg: '#FAECE7', border: '#F0997B', text: '#712B13', sub: '#993C1D' },
  purple: { bg: '#EEEDFE', border: '#AFA9EC', text: '#3C3489', sub: '#534AB7' },
  amber: { bg: '#FAEEDA', border: '#EF9F27', text: '#633806', sub: '#854F0B' },
  gray: { bg: '#f8fafc', border: '#cbd5e1', text: '#1e293b', sub: '#475569' },
  warn: { bg: '#FEF3C7', border: '#D97706', text: '#78350F', sub: '#92400E' },
  error: { bg: '#FEE2E2', border: '#DC2626', text: '#7F1D1D', sub: '#991B1B' },
};

const LAMP_UI: Record<LampState, { glyph: string; label: string; color: string; border: string }> = {
  ok: { glyph: '●', label: 'Bình thường', color: '#166534', border: '#86EFAC' },
  warn: { glyph: '▲', label: 'Cần chú ý', color: '#92400E', border: '#D97706' },
  error: { glyph: '✕', label: 'Lỗi', color: '#991B1B', border: '#DC2626' },
  nodata: { glyph: '○', label: 'Chưa có dữ liệu', color: '#475569', border: '#cbd5e1' },
  untracked: { glyph: '○', label: 'Chưa theo dõi', color: '#475569', border: '#cbd5e1' },
};

/** Màu thẻ: đèn vàng/đỏ ghi đè màu gốc của thẻ */
function toneFor(base: Tone, lamp?: Lamp): Tone {
  if (lamp?.state === 'error') return TONES.error;
  if (lamp?.state === 'warn') return TONES.warn;
  return base;
}

function lampText(lamp?: Lamp): string {
  if (!lamp) return '○ Chưa có dữ liệu';
  const ui = LAMP_UI[lamp.state];
  if (lamp.state === 'warn' || lamp.state === 'error') return `${ui.glyph} ${ui.label}: ${lamp.summary}`;
  return `${ui.glyph} ${ui.label}`;
}

// ───────────────────────── Ô tình trạng hiện tại (hiện ở mọi trang) ─────────────────────────

const StatusBanner: React.FC<{ status: SystemStatus | null; error: string | null }> = ({ status, error }) => {
  const c = status?.counts;
  const err = c?.error ?? 0;
  const warn = c?.warn ?? 0;
  const ok = c?.ok ?? 0;
  const noData = c?.nodata ?? 0;
  const borderColor = error ? '#cbd5e1' : err > 0 ? '#DC2626' : warn > 0 ? '#D97706' : '#86EFAC';

  return (
    <section
      aria-label="Tình trạng hiện tại"
      className="flex flex-wrap items-center gap-x-8 gap-y-3 rounded-2xl bg-white p-5"
      style={{ border: `1px solid ${borderColor}` }}
    >
      <div className="min-w-[260px] flex-1">
        <div className="text-xs font-semibold text-slate-500">Tình trạng hiện tại</div>
        {error ? (
          <div className="mt-1 text-lg font-bold text-slate-700">Không đọc được tình trạng hệ thống</div>
        ) : !status ? (
          <div className="mt-1 text-lg font-bold text-slate-500">Đang đọc tình trạng…</div>
        ) : (
          <div className="mt-1 text-xl font-bold leading-snug">
            <span style={{ color: '#991B1B' }}>{err} lỗi</span> ·{' '}
            <span style={{ color: '#92400E' }}>{warn} việc cần chú ý</span> ·{' '}
            <span style={{ color: '#166534' }}>{ok} bình thường</span>
            {noData > 0 && <span className="text-slate-500"> · {noData} chưa có dữ liệu</span>}
          </div>
        )}
        <div className="mt-1 text-xs text-slate-500">
          {error
            ? `${error}. Máy chủ có thể đang tắt hoặc mất mạng.`
            : status
              ? `Cập nhật lúc ${formatVnTime(status.now)} · tự làm mới mỗi 10 giây`
              : ''}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {(['ok', 'warn', 'error', 'untracked'] as LampState[]).map(k => (
          <span
            key={k}
            className="rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold"
            style={{ color: LAMP_UI[k].color, border: `1px solid ${LAMP_UI[k].border}` }}
          >
            {LAMP_UI[k].glyph} {LAMP_UI[k].label}
          </span>
        ))}
      </div>
    </section>
  );
};

// ───────────────────────── Bộ vẽ sơ đồ ─────────────────────────

const Canvas: React.FC<{ w: number; h: number; children: React.ReactNode }> = ({ w, h, children }) => (
  <div className="overflow-x-auto">
    <div style={{ position: 'relative', width: w, height: h }}>{children}</div>
  </div>
);

const Band: React.FC<{ y: number; h: number; fill?: string; border: string; dashed?: boolean; label: string; labelColor: string }> = ({
  y, h, fill, border, dashed, label, labelColor,
}) => (
  <>
    <div style={{ position: 'absolute', left: 0, top: y, width: 960, height: h, boxSizing: 'border-box', borderRadius: 16, background: fill, border: `1px ${dashed ? 'dashed' : 'solid'} ${border}` }} />
    <div style={{ position: 'absolute', left: 16, top: y + 10, fontSize: 12, fontWeight: 700, color: labelColor }}>{label}</div>
  </>
);

const Label: React.FC<{ x: number; y: number; w?: number; align?: 'left' | 'right'; children: React.ReactNode }> = ({ x, y, w, align, children }) => (
  <div style={{ position: 'absolute', left: x, top: y, width: w, textAlign: align, fontSize: 13, lineHeight: '16px', color: '#475569' }}>{children}</div>
);

interface BoxProps {
  x: number; y: number; w: number; h: number;
  tone: Tone;
  dashed?: boolean;
  align?: 'center' | 'left';
  children: React.ReactNode;
}
const Box: React.FC<BoxProps> = ({ x, y, w, h, tone, dashed, align = 'center', children }) => (
  <div
    style={{
      position: 'absolute', left: x, top: y, width: w, height: h, boxSizing: 'border-box', padding: '8px 12px',
      display: 'flex', alignItems: 'center', justifyContent: align === 'center' ? 'center' : 'flex-start',
      textAlign: align, borderRadius: 10, background: tone.bg, border: `1px ${dashed ? 'dashed' : 'solid'} ${tone.border}`,
      color: tone.text, fontSize: 14, lineHeight: 1.35,
    }}
  >
    <span>{children}</span>
  </div>
);

const Sub: React.FC<{ tone: Tone; children: React.ReactNode }> = ({ tone, children }) => (
  <span style={{ fontSize: 12, color: tone.sub }}>{children}</span>
);

/** Mũi tên thẳng. (x,y) = điểm bắt đầu; với 'down' x là tâm đường; với 'right'/'left' y là tâm đường. */
const Arrow: React.FC<{ x: number; y: number; len: number; dir: 'down' | 'right' | 'left'; color?: string; head?: boolean }> = ({
  x, y, len, dir, color = '#64748b', head = true,
}) => {
  const raw = useId();
  const id = `ah-${raw.replace(/[^a-zA-Z0-9]/g, '')}`;
  const common: React.CSSProperties = { position: 'absolute', overflow: 'visible', fill: 'none', stroke: color, strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' };
  const h = head ? 4 : 0;
  let box: React.CSSProperties;
  let path: string;
  let vb: string;
  if (dir === 'down') {
    box = { left: x - 4, top: y, width: 8, height: len };
    path = `M 4 0 L 4 ${len - h}`;
    vb = `0 0 8 ${len}`;
  } else if (dir === 'right') {
    box = { left: x, top: y - 4, width: len, height: 8 };
    path = `M 0 4 L ${len - h} 4`;
    vb = `0 0 ${len} 8`;
  } else {
    box = { left: x, top: y - 4, width: len, height: 8 };
    path = `M ${len} 4 L ${4 - 0} 4`;
    vb = `0 0 ${len} 8`;
  }
  return (
    <svg aria-hidden="true" viewBox={vb} preserveAspectRatio="none" style={{ ...common, ...box }}>
      {head && (
        <defs>
          <marker id={id} orient="auto" markerWidth="5" markerHeight="5" refX="2" refY="2" overflow="visible">
            <path d="M0 0 L4 2 L0 4 Z" fill={color} stroke="none" />
          </marker>
        </defs>
      )}
      <path d={path} markerEnd={head ? `url(#${id})` : undefined} />
    </svg>
  );
};

const Legend: React.FC<{ items: { name: string; tone: Tone }[] }> = ({ items }) => (
  <div className="flex flex-wrap gap-2">
    {items.map(i => (
      <span key={i.name} className="rounded-full px-2.5 py-0.5 text-xs font-semibold" style={{ color: i.tone.text, background: i.tone.bg, border: `1px solid ${i.tone.border}` }}>
        {i.name}
      </span>
    ))}
  </div>
);

const Card: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <section className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-6">{children}</section>
);

// ───────────────────────── Trang 1: Bức tranh tổng thể ─────────────────────────

const OverviewPage: React.FC<{ lampById: Map<string, Lamp> }> = ({ lampById }) => {
  const L = (id: string) => lampById.get(id);
  const LampLine: React.FC<{ id: string; tone: Tone }> = ({ id, tone }) => {
    const lamp = L(id);
    const t = toneFor(tone, lamp);
    return <b style={{ fontSize: 12, color: lamp && (lamp.state === 'ok') ? '#166534' : t.sub }}>{lampText(lamp)}</b>;
  };
  const T = TONES;
  return (
    <Card>
      <p className="m-0 text-slate-600">
        Máy bán hàng nói chuyện với iMac qua Cloudflare. iMac là bộ não, và gọi ra các dịch vụ bên ngoài khi cần. Ô nào có chữ trạng thái là ô đã được theo dõi.
      </p>
      <Legend items={[{ name: 'Trên máy bán hàng', tone: T.teal }, { name: 'Trên iMac', tone: T.coral }, { name: 'Dịch vụ bên ngoài', tone: T.purple }]} />
      <Canvas w={960} h={710}>
        <Band y={0} h={132} fill="#f1f5f9" border="#e2e8f0" label="Thiết bị của nhân viên" labelColor="#475569" />
        <Band y={250} h={184} fill="#FEF2F2" border="#FECACA" label="iMac, máy chủ đặt tại cửa hàng" labelColor="#991B1B" />
        <Band y={500} h={190} dashed border="#94a3b8" label="Dịch vụ bên ngoài" labelColor="#475569" />

        <Arrow x={480} y={132} len={39} dir="down" />
        <Arrow x={480} y={216} len={79} dir="down" />
        <Arrow x={305} y={342} len={35} dir="left" />
        <Arrow x={620} y={342} len={35} dir="right" />
        <Arrow x={480} y={388} len={86} dir="down" head={false} />
        <Arrow x={126} y={474} len={708} dir="right" head={false} />
        {[126, 362, 598, 834].map(cx => <Arrow key={cx} x={cx} y={474} len={85} dir="down" />)}
        <Label x={492} y={144} w={70}>internet</Label>
        <Label x={492} y={228} w={100}>đi vào iMac</Label>
        <Label x={492} y={442} w={150}>gọi ra ngoài khi cần</Label>

        <Box x={24} y={54} w={280} h={60} tone={T.teal}><b>Màn hình app</b><br /><Sub tone={T.teal}>bấm bán hàng, xem báo cáo</Sub></Box>
        <Box x={340} y={54} w={280} h={60} tone={T.teal}><b>Bản lưu sẵn trong máy</b><br /><Sub tone={T.teal}>mở app nhanh, chạy được khi mất mạng</Sub></Box>
        <Box x={656} y={54} w={280} h={60} tone={T.amber}><b>Sổ tạm trong máy</b><br /><Sub tone={T.amber}>giữ một số thao tác khi mất mạng</Sub></Box>
        <Box x={340} y={172} w={280} h={44} tone={T.gray}><b>Cloudflare</b> · app.phucsang.com.vn</Box>

        <Box x={24} y={296} w={280} h={92} tone={toneFor(T.coral, L('svc-db'))}>
          <b>Kho sổ sách</b><br /><Sub tone={toneFor(T.coral, L('svc-db'))}>lưu đơn hàng, tồn kho, công nợ</Sub><br /><LampLine id="svc-db" tone={T.coral} />
        </Box>
        <Box x={340} y={296} w={280} h={92} tone={toneFor(T.coral, L('svc-server'))}>
          <b>Người quản lý</b><br /><Sub tone={toneFor(T.coral, L('svc-server'))}>kiểm tra đăng nhập, ra lệnh cho mọi phần</Sub><br /><LampLine id="svc-server" tone={T.coral} />
        </Box>
        <Box x={656} y={296} w={280} h={92} tone={toneFor(T.coral, L('svc-shopee-bot'))}>
          <b>Bot Shopee</b><br /><Sub tone={toneFor(T.coral, L('svc-shopee-bot'))}>chương trình riêng, lấy đơn Shopee về</Sub><br /><LampLine id="svc-shopee-bot" tone={T.coral} />
        </Box>

        <Box x={24} y={560} w={204} h={96} tone={toneFor(T.purple, L('svc-claude'))}>
          <b>Claude AI</b><br /><Sub tone={toneFor(T.purple, L('svc-claude'))}>phân tích, hỏi đáp, đọc ảnh hóa đơn</Sub><br /><LampLine id="svc-claude" tone={T.purple} />
        </Box>
        <Box x={260} y={560} w={204} h={96} tone={toneFor(T.purple, L('svc-facebook'))}>
          <b>Facebook</b><br /><Sub tone={toneFor(T.purple, L('svc-facebook'))}>đăng bài theo lịch hẹn</Sub><br /><LampLine id="svc-facebook" tone={T.purple} />
        </Box>
        <Box x={496} y={560} w={204} h={96} tone={toneFor(T.purple, L('svc-zalo-email'))}>
          <b>Zalo và Email</b><br /><Sub tone={toneFor(T.purple, L('svc-zalo-email'))}>gửi cảnh báo cho chủ cửa hàng</Sub><br /><LampLine id="svc-zalo-email" tone={T.purple} />
        </Box>
        <Box x={732} y={560} w={204} h={96} tone={T.purple}>
          <b>Cloudflare R2</b><br /><Sub tone={T.purple}>kho lưu ảnh trên mạng</Sub><br /><LampLine id="svc-r2" tone={T.purple} />
        </Box>
      </Canvas>
      <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-slate-700">
        <span aria-hidden="true">🔒</span>
        <div><b>Chìa khóa AI chỉ nằm trên iMac.</b> Máy bán hàng và điện thoại không giữ chìa khóa này. Mọi câu hỏi gửi cho Claude đều đi qua Người quản lý trong iMac.</div>
      </div>
    </Card>
  );
};

// ───────────────────────── Trang 2: Một đơn hàng đi đâu ─────────────────────────

const OrderPage: React.FC = () => {
  const T = TONES;
  return (
    <Card>
      <p className="m-0 text-slate-600">
        Từ lúc nhân viên bấm Thanh toán đến lúc đơn nằm trong sổ sách. Đọc từ trên xuống, từ trái sang phải. Ô vàng là chỗ có chuyện. Đèn trạng thái cho từng bước sẽ thêm ở giai đoạn sau.
      </p>
      <Legend items={[{ name: 'Trên máy bán hàng', tone: T.teal }, { name: 'Trên iMac', tone: T.coral }, { name: 'Chỗ cần lưu ý', tone: T.amber }]} />
      <Canvas w={960} h={740}>
        <Band y={0} h={250} fill="#f8fafc" border="#e2e8f0" label="Trên máy bán hàng" labelColor="#475569" />
        <Band y={280} h={250} fill="#FEF2F2" border="#FECACA" label="Trên iMac" labelColor="#991B1B" />
        <Band y={560} h={160} fill="#f8fafc" border="#e2e8f0" label="Trên máy bán hàng, bước cuối" labelColor="#475569" />

        <Arrow x={294} y={84} len={50} dir="right" />
        <Arrow x={615} y={84} len={50} dir="right" />
        <Arrow x={480} y={116} len={47} dir="down" color="#EF9F27" />
        <Arrow x={751} y={116} len={47} dir="down" color="#EF9F27" />
        <Arrow x={886} y={116} len={239} dir="down" />
        <Arrow x={685} y={402} len={51} dir="left" />
        <Arrow x={354} y={480} len={131} dir="down" />
        <Label x={770} y={256} w={104} align="right">qua internet</Label>
        <Label x={366} y={536} w={120}>đơn đã ghi xong</Label>

        <Box x={24} y={52} w={270} h={64} tone={T.teal}><b>1. Nhân viên bấm Thanh toán</b><br /><Sub tone={T.teal}>sau khi chọn giày và khách</Sub></Box>
        <Box x={345} y={52} w={270} h={64} tone={T.teal}><b>2. App kiểm tra tồn kho</b><br /><Sub tone={T.teal}>xem hàng có đủ để bán không</Sub></Box>
        <Box x={666} y={52} w={270} h={64} tone={T.teal}><b>3. Gửi đơn lên iMac</b><br /><Sub tone={T.teal}>bước này bắt buộc phải có mạng</Sub></Box>

        <Box x={345} y={164} w={270} h={72} tone={T.amber}><b>Hàng không đủ: dừng</b><br /><Sub tone={T.amber}>báo “Không đủ tồn kho”, trừ khi cửa hàng cho bán âm kho</Sub></Box>
        <Box x={666} y={164} w={170} h={72} tone={T.amber}><b>Mất mạng</b><br /><Sub tone={T.amber}>báo lỗi, đơn chưa được tạo</Sub></Box>

        <Box x={736} y={356} w={200} h={92} tone={T.coral}><b>4. Kiểm tra thẻ đăng nhập</b><br /><Sub tone={T.coral}>đúng nhân viên mới được đi tiếp</Sub></Box>
        <Box x={24} y={324} w={660} h={156} tone={T.coral} align="left">
          <b>5. Kho sổ sách ghi một lần trọn gói</b><br />
          Lưu đơn hàng<br />Ghi phiếu xuất kho và trừ tồn<br />Ghi công nợ, nếu khách mua nợ<br />Cộng dồn doanh thu của ngày<br />
          <Sub tone={T.coral}>Một việc lỗi (ví dụ tồn kho âm) thì hoàn tác cả bốn. iMac tự kiểm tra tồn kho lần nữa.</Sub>
        </Box>

        <Box x={24} y={612} w={660} h={72} tone={T.teal}><b>6. App cập nhật màn hình cho khớp</b><br /><Sub tone={T.teal}>rồi cộng điểm, xét hạng khách. Bước này riêng: lỗi cũng không mất đơn đã ghi</Sub></Box>
        <Box x={712} y={588} w={224} h={112} tone={T.amber} align="left"><b>Còn thao tác khác?</b><br /><Sub tone={T.amber}>Nhiều thao tác nhập, sửa dữ liệu được cất vào sổ tạm và tự gửi lại khi có mạng, tối đa 5 lần.</Sub></Box>
      </Canvas>
    </Card>
  );
};

// ───────────────────────── Trang 3: Việc máy chủ tự chạy ─────────────────────────

const JOB_IDS = ['fb-autopost', 'eod-report', 'smart-alerts', 'inventory-out-sync', 'inventory-summary', 'sales-day', 'ads-spend-sync'];

function buildCopyText(lampId: string, lamp: Lamp): string {
  const def = getTaskDef(lampId);
  const lines = [
    `Việc: ${def?.title ?? lampId} (mã ${lampId})`,
    `Trạng thái: ${LAMP_UI[lamp.state].label}`,
    `Số lần lỗi liên tiếp: ${lamp.consecutiveFails}`,
    lamp.firstErrorAt ? `Lần lỗi đầu: ${formatVnTime(lamp.firstErrorAt)} (giờ Việt Nam)` : '',
    lamp.lastErrorAt ? `Lần lỗi gần nhất: ${formatVnTime(lamp.lastErrorAt)} (giờ Việt Nam)` : '',
    lamp.lastOkAt ? `Lần chạy tốt gần nhất: ${formatVnTime(lamp.lastOkAt)} (giờ Việt Nam)` : '',
    `Thông báo: ${lamp.lastMessage ?? '—'}`,
  ];
  if (lamp.lastDetail != null) lines.push(`Chi tiết kỹ thuật: ${JSON.stringify(lamp.lastDetail)}`);
  return lines.filter(Boolean).join('\n');
}

const JobDetail: React.FC<{ id: string; lamp?: Lamp }> = ({ id, lamp }) => {
  const def = getTaskDef(id);
  const [copied, setCopied] = useState(false);
  useEffect(() => { setCopied(false); }, [id]);
  if (!def) return null;

  if (!lamp || lamp.state === 'ok' || lamp.state === 'nodata') {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
        <b>{def.title}:</b> {lamp?.state === 'ok' ? `bình thường. ${lamp.summary}.` : 'chưa có dữ liệu. Sổ sự kiện chỉ bắt đầu ghi từ khi máy chủ chạy bản mới; vài chục phút sau sẽ có đèn.'}
      </div>
    );
  }

  const isError = lamp.state === 'error';
  const tone = isError ? TONES.error : TONES.warn;
  const happened = isError
    ? `${def.title} đã thất bại ${lamp.consecutiveFails} lần liên tiếp${lamp.firstErrorAt ? `, lần đầu lúc ${formatVnTime(lamp.firstErrorAt)}` : ''}.`
    : lamp.summary + (lamp.lastEventAt ? ` (ghi nhận lúc ${formatVnTime(lamp.lastEventAt)}).` : '.');

  const copy = async () => {
    const text = buildCopyText(id, lamp);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      window.prompt('Sao chép nội dung dưới đây:', text);
    }
  };

  return (
    <div className="flex flex-col gap-4 rounded-xl p-5" style={{ background: isError ? '#FEF2F2' : '#FFFBEB', border: `1px solid ${tone.border}` }}>
      <div className="text-base font-bold" style={{ color: tone.text }}>
        {LAMP_UI[lamp.state].glyph} {def.title} {isError ? 'đang lỗi' : 'cần chú ý'}
      </div>
      <div className="flex flex-wrap gap-3">
        {[
          ['Chuyện gì xảy ra', happened],
          ['Ảnh hưởng', def.impact],
          ['Bạn nên làm gì', def.advice],
        ].map(([title, body]) => (
          <div key={title} className="min-w-[220px] flex-1 rounded-lg border bg-white p-3" style={{ borderColor: tone.border }}>
            <div className="text-xs font-bold" style={{ color: tone.sub }}>{title}</div>
            <div className="mt-1 text-sm text-slate-700">{body}</div>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={copy}
          className="min-h-[44px] rounded-[10px] px-4 py-2.5 text-sm font-semibold text-white"
          style={{ background: tone.sub, border: `1px solid ${tone.sub}` }}
        >
          {copied ? 'Đã sao chép' : 'Sao chép chi tiết cho người kỹ thuật'}
        </button>
        <span className="text-xs text-slate-500">Chi tiết đã được che mật khẩu và khóa trước khi ghi sổ.</span>
      </div>
      <pre className="m-0 whitespace-pre-wrap break-words rounded-lg border border-slate-200 bg-white p-3 text-xs leading-relaxed text-slate-700">{buildCopyText(id, lamp)}</pre>
    </div>
  );
};

const JobsPage: React.FC<{ lampById: Map<string, Lamp> }> = ({ lampById }) => {
  const defaultId = useMemo(() => {
    const worst = (s: LampState) => JOB_IDS.find(id => lampById.get(id)?.state === s);
    return worst('error') ?? worst('warn') ?? JOB_IDS[0];
  }, [lampById]);
  const [picked, setPicked] = useState<string | null>(null);
  const selected = picked ?? defaultId;

  return (
    <Card>
      <p className="m-0 text-slate-600">
        iMac tự làm 7 việc này mà không cần ai bấm. Ô nào đổi màu là việc đó đang có chuyện. Bấm vào một ô để xem chi tiết. Nếu iMac tắt hoặc mất điện, cả bảy việc cùng dừng.
      </p>
      <Canvas w={960} h={570}>
        <Arrow x={224} y={284} len={48} dir="right" head={false} />
        <Arrow x={272} y={56} len={456} dir="down" head={false} />
        {JOB_IDS.map((_, i) => <Arrow key={i} x={272} y={56 + 76 * i} len={57} dir="right" />)}

        <Box x={24} y={248} w={200} h={72} tone={TONES.gray}><b>iMac tự canh giờ</b><br /><Sub tone={TONES.gray}>không cần ai bấm</Sub></Box>

        {JOB_IDS.map((id, i) => {
          const def = TASKS.find(t => t.id === id)!;
          const lamp = lampById.get(id);
          const tone = toneFor(TONES.coral, lamp);
          const ui = LAMP_UI[lamp?.state ?? 'nodata'];
          const y = 24 + 76 * i;
          const isSel = selected === id;
          return (
            <React.Fragment key={id}>
              <button
                type="button"
                onClick={() => setPicked(id)}
                aria-pressed={isSel}
                aria-label={`${def.title}: ${lampText(lamp)}`}
                style={{
                  position: 'absolute', left: 330, top: y, width: 606, height: 64, boxSizing: 'border-box', padding: '6px 176px 6px 16px',
                  display: 'flex', alignItems: 'center', textAlign: 'left', borderRadius: 10, cursor: 'pointer',
                  background: tone.bg, border: `${lamp?.state === 'error' || isSel ? 2 : 1}px solid ${tone.border}`,
                  outline: isSel ? `2px solid ${tone.sub}` : 'none', outlineOffset: 2,
                  color: tone.text, fontSize: 14, lineHeight: 1.35, fontFamily: 'inherit',
                }}
              >
                <span>
                  <b>{def.schedule} · {def.title}</b><br />
                  <span style={{ fontSize: 12, color: tone.sub }}>{def.description}</span>
                </span>
              </button>
              <div
                style={{
                  position: 'absolute', left: 774, top: y + 10, width: 150, height: 44, boxSizing: 'border-box', padding: '4px 8px',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center', borderRadius: 10,
                  background: '#fff', border: `1px solid ${ui.border}`, fontSize: 12, lineHeight: 1.3, color: ui.color, pointerEvents: 'none',
                }}
              >
                <span><b>{ui.glyph} {ui.label}</b><br /><span style={{ fontSize: 11, color: '#475569' }}>{lamp ? lamp.summary : ''}</span></span>
              </div>
            </React.Fragment>
          );
        })}
      </Canvas>
      <JobDetail id={selected} lamp={lampById.get(selected)} />
    </Card>
  );
};

// ───────────────────────── Trang: Bán hàng và kiểm tra số liệu (giai đoạn 1) ─────────────────────────

interface CheckFinding { id: string; title: string; count: number; samples: string[]; certainty: string; alert: boolean }
interface CheckResult { findings: CheckFinding[]; scannedOrders: number; truncated: boolean }

const SALES_STEPS: { id: string; note: string }[] = [
  { id: 'pos-place-order', note: 'Nhân viên bấm Thanh toán → iMac ghi đơn, trừ kho, cộng doanh thu trong một lượt.' },
  { id: 'pos-void', note: 'Xóa đơn, sửa đơn, hủy phiếu trả: hoàn kho và đảo doanh thu trong một lượt.' },
  { id: 'pos-customer-points', note: 'Máy bán hàng cộng điểm cho khách sau khi đơn đã lưu. Lỗi ở đây trước đây không ai biết.' },
  { id: 'data-check', note: 'Mỗi đêm đối chiếu đơn, doanh thu ngày và tồn kho. Chỉ đọc, không sửa gì.' },
];

const SalesPage: React.FC<{ lampById: Map<string, Lamp> }> = ({ lampById }) => {
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<CheckResult | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const run = async () => {
    setRunning(true);
    setErr(null);
    try {
      setResult(await apiService.runDataCheck());
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Không chạy được kiểm tra');
    } finally {
      setRunning(false);
    }
  };

  return (
    <Card>
      <p className="m-0 text-slate-600">
        Các bước của việc bán hàng và hủy/trả, mỗi bước một đèn. Đèn xanh chỉ nghĩa là bước đó chạy không báo lỗi, chưa chắc số liệu đã đúng. Muốn biết số có lệch không, bấm "Chạy kiểm tra ngay".
      </p>
      <div className="flex flex-col gap-3">
        {SALES_STEPS.map(step => {
          const def = getTaskDef(step.id);
          const lamp = lampById.get(step.id);
          const tone = toneFor(TONES.gray, lamp);
          const ui = LAMP_UI[lamp?.state ?? 'nodata'];
          return (
            <div key={step.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl p-4" style={{ background: tone.bg, border: `1px solid ${tone.border}`, color: tone.text }}>
              <div className="min-w-[240px] flex-1">
                <div className="font-bold">{def?.title}</div>
                <div className="text-xs" style={{ color: tone.sub }}>{step.note}</div>
              </div>
              <div className="text-xs font-semibold" style={{ color: ui.color }}>{ui.glyph} {ui.label}{lamp && lamp.state !== 'ok' && lamp.state !== 'nodata' ? `: ${lamp.summary}` : ''}</div>
            </div>
          );
        })}
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-bold text-slate-800">Kiểm tra số liệu</div>
            <div className="text-xs text-slate-500">Đang ở chế độ xem thử: kết quả chỉ hiện ở đây, chưa làm đèn vàng hay nhắn Zalo cho tới khi bạn duyệt.</div>
          </div>
          <button
            type="button"
            onClick={run}
            disabled={running}
            className="h-9 rounded-lg bg-slate-800 px-4 text-sm font-bold text-white disabled:opacity-50"
          >
            {running ? 'Đang kiểm tra…' : 'Chạy kiểm tra ngay'}
          </button>
        </div>
        {err && <div className="text-sm text-red-700">{err}</div>}
        {result && (
          <div className="flex flex-col gap-2">
            <div className="text-xs text-slate-600">
              Đã đọc {result.scannedOrders} đơn gần đây{result.truncated ? ' (chạm giới hạn 2000 đơn: kết quả chỉ phủ phần mới nhất)' : ''}.
            </div>
            {result.findings.map(f => (
              <div key={f.id} className="rounded-lg border bg-white p-3 text-sm" style={{ borderColor: f.count > 0 ? '#D97706' : '#e2e8f0' }}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <b>{f.id} · {f.title}</b>
                  <span className="text-xs font-semibold" style={{ color: f.count > 0 ? '#92400E' : '#166534' }}>
                    {f.count > 0 ? `${f.count} mục cần xem` : 'Chưa thấy lệch'} · công thức: {f.certainty}
                  </span>
                </div>
                {f.samples.length > 0 && (
                  <ul className="m-0 mt-2 list-disc pl-5 text-xs text-slate-600">
                    {f.samples.map((x, i) => <li key={i}>{x}</li>)}
                  </ul>
                )}
              </div>
            ))}
            <div className="text-xs text-slate-500">Mục nào ghi "ước đoán" có thể báo nhầm vì công thức chưa được đối chiếu với dữ liệu thật. Hãy xem ví dụ rồi cho biết số nào đúng, số nào sai.</div>
          </div>
        )}
      </div>
    </Card>
  );
};

// ───────────────────────── Trang 4: Khi có lỗi, bạn được báo thế nào ─────────────────────────

const ErrorsPage: React.FC = () => {
  const T = TONES;
  return (
    <Card>
      <p className="m-0 text-slate-600">
        Lỗi được ghi lại một chỗ, đèn trên sơ đồ đổi màu, và chỉ lỗi nặng hoặc lỗi lặp lại mới nhắn Zalo cho bạn để không bị làm phiền.
      </p>
      <div className="flex flex-wrap gap-2">
        <span className="rounded-full border border-slate-500 bg-white px-2.5 py-0.5 text-xs font-semibold text-slate-700">Nét liền: đã có sẵn</span>
        <span className="rounded-full border border-dashed border-slate-500 bg-white px-2.5 py-0.5 text-xs font-semibold text-slate-700">Nét đứt: làm mới ở bản này</span>
      </div>
      <Canvas w={960} h={500}>
        <Band y={330} h={140} dashed border="#94a3b8" label="Trường hợp iMac tắt hẳn" labelColor="#475569" />
        <Arrow x={294} y={98} len={50} dir="right" />
        <Arrow x={615} y={98} len={50} dir="right" />
        <Arrow x={480} y={140} len={59} dir="down" />
        <Label x={492} y={160} w={190}>lỗi nặng hoặc lặp 3 lần</Label>
        <Label x={24} y={452} w={900}>Khi iMac tắt, script bên trái và cảnh báo Zalo của app đều im vì cùng nằm trên iMac — nên cần người canh đứng ngoài.</Label>

        <Box x={24} y={56} w={270} h={84} tone={T.coral}><b>Một việc gặp lỗi</b><br /><Sub tone={T.coral}>việc chạy ngầm hoặc cuộc gọi dịch vụ ngoài</Sub></Box>
        <Box x={345} y={56} w={270} h={84} tone={{ ...T.coral, border: '#C2410C' }} dashed><b>Sổ sự kiện trên iMac</b><br /><Sub tone={T.coral}>ghi lại, che mật khẩu, giữ 30 ngày</Sub></Box>
        <Box x={666} y={56} w={270} h={84} tone={T.gray} dashed><b>Đèn trên sơ đồ đổi màu</b><br /><Sub tone={T.gray}>trong vòng 10 giây, chỉ chủ xem được</Sub></Box>
        <Box x={345} y={200} w={270} h={84} tone={{ ...T.purple, border: '#7F77DD' }} dashed><b>Zalo nhắn cho chủ</b><br /><Sub tone={T.purple}>tin ngắn, ghi rõ việc nào bị lỗi</Sub></Box>

        <Box x={24} y={376} w={420} h={72} tone={T.gray}><b>Script canh sức khỏe (đã có sẵn)</b><br /><Sub tone={T.gray}>chạy trên iMac mỗi 5 phút, nhắn Zalo nếu app im 2 lần</Sub></Box>
        <Box x={516} y={376} w={420} h={72} tone={T.gray} dashed><b>GitHub canh từ bên ngoài (mới)</b><br /><Sub tone={T.gray}>15 phút gọi app 1 lần; im thì gửi email, và Zalo nếu bạn khai báo. Có tác dụng sau khi gộp vào main</Sub></Box>
      </Canvas>
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
        <b>Khi nào app nhắn Zalo:</b> một việc lỗi <b>3 lần liên tiếp</b>, hoặc lỗi nặng ngay lần đầu. Mỗi việc không bị nhắn lại trong 6 giờ (lỗi nặng: 1 giờ). Báo lỗi Zalo/Email thì không nhắn bằng chính Zalo để khỏi lặp vô hạn.
      </div>
    </Card>
  );
};

// ───────────────────────── Trang 5: Từ điển ─────────────────────────

const DICTIONARY: [string, string][] = [
  ['Express', 'Người quản lý trong iMac: nhận mọi yêu cầu và quyết định cho qua hay không.'],
  ['requireAuth, JWT', 'Bảo vệ cửa: kiểm tra thẻ đăng nhập.'],
  ['Supabase, Postgres', 'Kho sổ sách: nơi lưu mọi dữ liệu của cửa hàng.'],
  ['routes/', 'Các quầy chuyên trách, mỗi quầy lo một mảng: đơn hàng, AI, Shopee, thông báo.'],
  ['services/', 'Người chạy việc phía màn hình: đi hỏi và gửi dữ liệu cho Người quản lý.'],
  ['src/lib/', 'Máy tính công thức: doanh thu, lợi nhuận, tồn kho.'],
  ['IndexedDB', 'Sổ tạm trong máy bán hàng.'],
  ['Transaction', 'Làm trọn gói: hoặc xong hết, hoặc hoàn tác hết.'],
  ['launchd, PM2', 'Người trông máy: tự bật lại chương trình khi iMac khởi động.'],
  ['system_events (Sổ sự kiện)', 'Cuốn nhật ký hệ thống: ghi mỗi lần một việc chạy xong hoặc bị lỗi.'],
  ['taskRegistry (Sổ đăng ký tác vụ)', 'Danh sách duy nhất của mọi việc trong app, từ đó sinh ra sơ đồ, đèn và câu báo lỗi.'],
];

const DictionaryPage: React.FC = () => (
  <Card>
    <p className="m-0 text-slate-600">Khi nhờ người làm phần mềm sửa gì đó, bạn dùng bảng này để hiểu họ đang nói về phần nào.</p>
    <div className="overflow-hidden rounded-xl border border-slate-200">
      <div className="flex flex-wrap gap-x-4 gap-y-1 bg-slate-100 px-4 py-2.5 text-xs font-semibold text-slate-600">
        <span className="min-w-[200px] flex-1">Tên trong code</span>
        <span className="min-w-[280px] flex-[2]">Nghĩa đời thường</span>
      </div>
      {DICTIONARY.map(([name, meaning]) => (
        <div key={name} className="flex flex-wrap gap-x-4 gap-y-1 border-t border-slate-200 px-4 py-3">
          <span className="min-w-[200px] flex-1 font-mono text-[13px] text-slate-700">{name}</span>
          <span className="min-w-[280px] flex-[2] text-slate-700">{meaning}</span>
        </div>
      ))}
    </div>
  </Card>
);

// ───────────────────────── Tab ─────────────────────────

const SystemMapTab: React.FC<{ page: SystemMapPage }> = ({ page }) => {
  const { status, error, lampById } = useSystemStatus();
  return (
    <div className="flex flex-col gap-5">
      <StatusBanner status={status} error={error} />
      {page === 'overview' && <OverviewPage lampById={lampById} />}
      {page === 'order' && <OrderPage />}
      {page === 'sales' && <SalesPage lampById={lampById} />}
      {page === 'jobs' && <JobsPage lampById={lampById} />}
      {page === 'errors' && <ErrorsPage />}
      {page === 'dictionary' && <DictionaryPage />}
      <p className="m-0 px-1 text-xs text-slate-500">
        Sơ đồ viết tay theo code ngày 05/11/2026. Danh sách việc và đèn lấy từ sổ đăng ký tác vụ (src/lib/taskRegistry.ts).
      </p>
    </div>
  );
};

export default SystemMapTab;
