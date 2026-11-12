/**
 * Cài đặt › Dữ liệu › Kiểm tra số liệu (DATA-CHECK-01) — chỉ chủ cửa hàng.
 * So doanh thu thuần từng tháng giữa hai nơi app đang giữ số (từng hóa đơn ↔ bảng doanh thu theo ngày), so với số KiotViet
 * do chủ nhập, và "niêm phong" tháng đã kiểm tra để phát hiện thay đổi về sau. Trang này KHÔNG sửa số liệu bán hàng.
 * Tính toán ở src/lib/dataCheck.ts; máy chủ ở routes/dataCheck.ts.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { getAuthHeaders } from '../../../services/apiService';
import { formatDiff, formatDong, parseMoneyInput, type MonthCheck, type YearSummary } from '../../../src/lib/dataCheck';

interface YearCheckResponse {
  year: number;
  todayKey: string;
  sealsAvailable: boolean;
  months: MonthCheck[];
  summary: YearSummary;
}

const FIRST_YEAR = 2020;

// Quy ước chung của app (index.css): chữ trong thân bảng luôn màu đen, không tô nền nhãn. Vì vậy trạng thái được báo bằng
// KÝ HIỆU + CHỮ (✓ khớp, ✕ lệch, ▲ thiếu một nguồn, ○ chưa có) như đèn ở trang Sơ đồ hệ thống, cộng viền nhãn và nền của cả dòng.
const TONES = {
  ok: { mark: '✓', borderColor: '#6EE7B7' },
  bad: { mark: '✕', borderColor: '#FCA5A5' },
  warn: { mark: '▲', borderColor: '#FCD34D' },
  muted: { mark: '○', borderColor: '#E2E8F0' },
} as const;

const Pill: React.FC<{ tone: keyof typeof TONES; children: React.ReactNode }> = ({ tone, children }) => (
  <span className="inline-block whitespace-nowrap border-b-2 text-xs font-semibold" style={{ borderColor: TONES[tone].borderColor }}>
    {TONES[tone].mark} {children}
  </span>
);

const DiffLine: React.FC<{ label: string; diff: number }> = ({ label, diff }) => (
  <span className={diff === 0 ? '' : 'font-bold'}>
    {diff === 0 ? '✓' : '✕'} {label}: {diff === 0 ? 'khớp' : `lệch ${formatDiff(diff)}`}
  </span>
);

const ROW_BG: Record<string, string> = { changed: '#FEF2F2', mismatch: '#FFFBEB' };
const rowBg = (row: MonthCheck): React.CSSProperties | undefined => {
  const key = row.sealState === 'changed' ? 'changed' : row.sourcesState === 'mismatch' ? 'mismatch' : '';
  return key ? { background: ROW_BG[key] } : undefined;
};

const SourcesCell: React.FC<{ row: MonthCheck }> = ({ row }) => {
  switch (row.sourcesState) {
    case 'match':
      return <Pill tone="ok">Khớp</Pill>;
    case 'mismatch':
      return <Pill tone="bad">Lệch {formatDiff(row.sourcesDiff ?? 0)}</Pill>;
    case 'only-orders':
      return <Pill tone="warn">Chỉ có hóa đơn</Pill>;
    case 'only-records':
      return <Pill tone="warn">Chỉ có bảng theo ngày</Pill>;
    default:
      return <Pill tone="muted">Chưa có số liệu</Pill>;
  }
};

const DataCheckTab: React.FC = () => {
  const thisYear = new Date(Date.now() + 7 * 3600_000).getUTCFullYear();
  const [year, setYear] = useState(thisYear);
  const [data, setData] = useState<YearCheckResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Số KiotViet đang gõ, theo tháng. */
  const [kvText, setKvText] = useState<Record<string, string>>({});
  /** Thao tác đang chờ bấm xác nhận lần hai: 'seal:2026-06' | 'unseal:2026-06'. */
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const load = useCallback(async (y: number, refresh = false) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/data-check/months?year=${y}${refresh ? '&refresh=1' : ''}`, { headers: await getAuthHeaders() });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Không đọc được số liệu để kiểm tra');
      setData(json as YearCheckResponse);
    } catch (e) {
      setData(null);
      setError(e instanceof Error ? e.message : 'Không đọc được số liệu để kiểm tra');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(year);
  }, [year, load]);

  const act = async (kind: 'seal' | 'unseal', month: string) => {
    setBusy(`${kind}:${month}`);
    setActionError(null);
    try {
      const body = kind === 'seal' ? { month, kiotvietNet: parseMoneyInput(kvText[month] ?? '') } : { month };
      const res = await fetch(`/api/data-check/${kind}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(await getAuthHeaders()) },
        body: JSON.stringify(body),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Thao tác không thành công');
      setKvText(prev => {
        const next = { ...prev };
        delete next[month];
        return next;
      });
      await load(year, true);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Thao tác không thành công');
    } finally {
      setBusy(null);
      setConfirming(null);
    }
  };

  const s = data?.summary;
  const changedMonths = data?.months.filter(m => m.sealState === 'changed') ?? [];

  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-6">
        <h3 className="m-0 text-base font-bold text-slate-800">Trang này kiểm tra gì</h3>
        <p className="m-0 text-sm text-slate-600">
          App đang giữ doanh thu ở hai nơi: <b>từng hóa đơn</b> (6 ô trang Tổng quan tính từ đây) và <b>bảng doanh thu theo ngày</b> nhập từ
          báo cáo KiotViet (trang Doanh thu cửa hàng và biểu đồ đọc từ đây). Trang này cộng doanh thu thuần từng tháng ở cả hai nơi rồi so
          với nhau, chính xác tới từng đồng. Bạn có thể gõ thêm số của KiotViet để so ba bên.
        </p>
        <p className="m-0 text-sm text-slate-600">
          Tháng nào bạn đã đối chiếu xong thì bấm <b>Niêm phong</b>: app ghi lại con số lúc đó. Về sau nếu số của tháng ấy thay đổi vì bất kỳ
          lý do gì (sửa app, nhập lại file, xóa đơn), dòng đó sẽ chuyển đỏ kèm số trước và sau. Trang này chỉ đọc, không sửa số liệu bán hàng.
        </p>
      </section>

      <section className="flex flex-wrap items-center gap-x-8 gap-y-3 rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-semibold text-slate-700 disabled:opacity-40"
            disabled={year <= FIRST_YEAR || loading}
            onClick={() => setYear(y => y - 1)}
            aria-label="Năm trước"
          >
            ‹
          </button>
          <div className="min-w-[96px] text-center text-lg font-bold text-slate-800">Năm {year}</div>
          <button
            type="button"
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-semibold text-slate-700 disabled:opacity-40"
            disabled={year >= thisYear || loading}
            onClick={() => setYear(y => y + 1)}
            aria-label="Năm sau"
          >
            ›
          </button>
        </div>
        <div className="min-w-[240px] flex-1 text-sm">
          {loading && <span className="text-slate-500">Đang cộng lại từ từng hóa đơn của năm {year} — có thể mất vài chục giây…</span>}
          {!loading && error && <span className="font-semibold text-red-700">{error}</span>}
          {!loading && s && (
            <span className="font-semibold text-slate-700">
              <span className="text-emerald-700">{s.match} tháng khớp</span>
              {s.mismatch > 0 && <span className="text-red-700"> · {s.mismatch} tháng lệch</span>}
              {s.oneSource > 0 && <span className="text-amber-700"> · {s.oneSource} tháng chỉ có một nguồn</span>}
              {s.none > 0 && <span className="text-slate-500"> · {s.none} tháng chưa có số liệu</span>}
              <span className="text-slate-500"> · đã niêm phong {s.sealed + s.changed}</span>
            </span>
          )}
        </div>
        <button
          type="button"
          className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-semibold text-slate-700 disabled:opacity-40"
          disabled={loading}
          onClick={() => void load(year, true)}
        >
          Tính lại
        </button>
      </section>

      {changedMonths.length > 0 && (
        <section className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-800">
          <div className="text-base font-bold">Có {changedMonths.length} tháng đã niêm phong nhưng số đã thay đổi</div>
          <div className="mt-1">{changedMonths.map(m => m.label).join(', ')} — xem số trước và sau ở dòng tương ứng bên dưới.</div>
        </section>
      )}
      {s && s.summaryMismatch > 0 && (
        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
          <b>Bảng tổng mà ô Tổng quan đọc đang lệch với hóa đơn ở {s.summaryMismatch} tháng.</b> Ô Tổng quan của các kỳ dài lấy số từ một bảng
          cộng sẵn theo ngày; bảng này lẽ ra phải bằng đúng tổng hóa đơn. Dòng nào lệch có ghi chú bên dưới.
        </section>
      )}
      {data && !data.sealsAvailable && (
        <section className="rounded-2xl border border-slate-200 bg-slate-50 p-5 text-sm text-slate-600">
          Chưa niêm phong được: kho dữ liệu chưa có bảng lưu mốc niêm phong (bảng này được tạo khi bản cập nhật được đưa lên). Phần so sánh
          bên dưới vẫn dùng được.
        </section>
      )}
      {actionError && <section className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-700">{actionError}</section>}

      {data && (
        <section className="rounded-2xl border border-slate-200 bg-white p-2">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] border-collapse text-sm">
              <thead>
                <tr className="text-left text-xs font-semibold text-slate-500">
                  <th className="px-3 py-3">Tháng</th>
                  <th className="px-3 py-3 text-right">Tính từ hóa đơn</th>
                  <th className="px-3 py-3 text-right">Bảng theo ngày</th>
                  <th className="px-3 py-3">Hai nguồn</th>
                  <th className="px-3 py-3 text-right">Số KiotViet</th>
                  <th className="px-3 py-3">So với KiotViet</th>
                  <th className="px-3 py-3">Niêm phong</th>
                </tr>
              </thead>
              <tbody>
                {data.months.map(row => {
                  const sealed = row.sealState !== 'none';
                  const typed = kvText[row.month];
                  const kv = typed !== undefined ? parseMoneyInput(typed) : (row.seal?.kiotvietNet ?? null);
                  const hasData = row.sourcesState !== 'none';
                  const canSeal =
                    data.sealsAvailable && hasData && !row.partial && (row.sealState !== 'sealed' || (typed !== undefined && kv !== (row.seal?.kiotvietNet ?? null)));
                  const sealKey = `seal:${row.month}`;
                  const unsealKey = `unseal:${row.month}`;
                  const notes: React.ReactNode[] = [];
                  if (row.partial) notes.push('Tháng đang chạy: số còn thay đổi mỗi ngày nên chưa niêm phong được.');
                  if (row.records && row.records.formulaGap !== 0)
                    notes.push(
                      `Trong bảng theo ngày: (tổng tiền hàng − giảm giá − trả hàng) khác cột doanh thu thuần ${formatDiff(row.records.formulaGap)} đ — trang Doanh thu cửa hàng và biểu đồ Tổng quan có thể hiện hai số khác nhau cho tháng này.`
                    );
                  if (row.summaryDiff !== null && row.summaryDiff !== 0)
                    notes.push(`Bảng tổng mà ô Tổng quan đọc lệch ${formatDiff(row.summaryDiff)} đ so với tổng hóa đơn.`);
                  return (
                    <React.Fragment key={row.month}>
                      <tr className="border-t border-slate-100 align-top" style={rowBg(row)}>
                        <td className="whitespace-nowrap px-3 py-3 font-semibold text-slate-800">{row.label}</td>
                        <td className="px-3 py-3 text-right tabular-nums text-slate-800">
                          {row.orders ? formatDong(row.orders.net) : <span className="text-slate-400">—</span>}
                          {row.orders && <div className="text-xs text-slate-500">{row.orders.orders.toLocaleString('vi-VN')} hóa đơn</div>}
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums text-slate-800">
                          {row.records ? formatDong(row.records.net) : <span className="text-slate-400">—</span>}
                          {row.records && <div className="text-xs text-slate-500">{row.records.days} dòng</div>}
                        </td>
                        <td className="px-3 py-3">
                          <SourcesCell row={row} />
                        </td>
                        <td className="px-3 py-3 text-right">
                          <input
                            type="text"
                            inputMode="numeric"
                            className="w-36 rounded-lg border border-slate-200 px-2 py-1 text-right text-sm tabular-nums text-slate-800 disabled:bg-slate-50 disabled:text-slate-400"
                            placeholder="gõ số KiotViet"
                            aria-label={`Doanh thu thuần KiotViet ${row.label}`}
                            disabled={!hasData}
                            value={typed !== undefined ? typed : row.seal?.kiotvietNet != null ? formatDong(row.seal.kiotvietNet) : ''}
                            onChange={e => setKvText(prev => ({ ...prev, [row.month]: e.target.value }))}
                          />
                        </td>
                        <td className="px-3 py-3 text-xs">
                          {kv === null ? (
                            <span className="text-slate-400">—</span>
                          ) : (
                            <div className="flex flex-col gap-0.5 tabular-nums">
                              {row.orders && <DiffLine label="Hóa đơn" diff={Math.round(row.orders.net) - kv} />}
                              {row.records && <DiffLine label="Bảng theo ngày" diff={Math.round(row.records.net) - kv} />}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-3 text-xs">
                          <div className="flex flex-col items-start gap-1.5">
                            {row.sealState === 'sealed' && <Pill tone="ok">Đã niêm phong · số không đổi</Pill>}
                            {row.sealState === 'changed' && <Pill tone="bad">Số đã thay đổi</Pill>}
                            {row.seal && (
                              <span className="text-slate-500">
                                {new Date(row.seal.sealedAt).toLocaleDateString('vi-VN')}
                                {row.seal.sealedBy ? ` · ${row.seal.sealedBy}` : ''}
                              </span>
                            )}
                            {canSeal &&
                              (confirming === sealKey ? (
                                <span className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    className="rounded-lg bg-slate-900 px-2.5 py-1 font-semibold text-white disabled:opacity-50"
                                    disabled={busy !== null}
                                    onClick={() => void act('seal', row.month)}
                                  >
                                    {busy === sealKey ? 'Đang chốt…' : 'Chốt số hiện tại'}
                                  </button>
                                  <button type="button" className="text-slate-500 underline" onClick={() => setConfirming(null)}>
                                    Thôi
                                  </button>
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  className="rounded-lg border border-slate-300 px-2.5 py-1 font-semibold text-slate-700"
                                  onClick={() => setConfirming(sealKey)}
                                >
                                  {row.sealState === 'changed' ? 'Niêm phong lại theo số mới' : row.sealState === 'sealed' ? 'Lưu số KiotViet mới' : 'Niêm phong'}
                                </button>
                              ))}
                            {sealed &&
                              data.sealsAvailable &&
                              (confirming === unsealKey ? (
                                <span className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    className="rounded-lg border border-red-300 px-2.5 py-1 font-semibold text-red-700 disabled:opacity-50"
                                    disabled={busy !== null}
                                    onClick={() => void act('unseal', row.month)}
                                  >
                                    {busy === unsealKey ? 'Đang bỏ…' : 'Bỏ mốc đã chốt'}
                                  </button>
                                  <button type="button" className="text-slate-500 underline" onClick={() => setConfirming(null)}>
                                    Thôi
                                  </button>
                                </span>
                              ) : (
                                <button type="button" className="text-slate-500 underline" onClick={() => setConfirming(unsealKey)}>
                                  Bỏ niêm phong
                                </button>
                              ))}
                          </div>
                        </td>
                      </tr>
                      {(row.sealChanges.length > 0 || notes.length > 0) && (
                        <tr style={rowBg(row)}>
                          <td />
                          <td colSpan={6} className="px-3 pb-3 text-xs">
                            {row.sealChanges.map(c => (
                              <div key={c.field} className="font-semibold">
                                ✕ {c.label}: lúc niêm phong {c.before === null ? 'chưa có' : formatDong(c.before)} → bây giờ{' '}
                                {c.after === null ? 'không còn' : formatDong(c.after)} ({formatDiff(c.diff)})
                              </div>
                            ))}
                            {notes.map((n, i) => (
                              <div key={i} className="text-slate-500">
                                {n}
                              </div>
                            ))}
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="m-0 px-3 pb-3 pt-2 text-xs text-slate-500">
            Đơn vị: đồng. Các con số là <b>doanh thu thuần</b> (đã trừ giảm giá và trả hàng). "Lệch +" nghĩa là số của app lớn hơn; "lệch −" là
            nhỏ hơn. Dòng nền vàng: hai nguồn lệch nhau. Dòng nền đỏ: tháng đã niêm phong nhưng số đã thay đổi. Đơn đã hủy không được tính.
          </p>
        </section>
      )}
    </div>
  );
};

export default DataCheckTab;
