import React, { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CHART_COLORS, CHART_SERIES } from '../../constants/chartColors';
import { FONT_CHOICES, type FontChoice } from '../../constants/themes';

/**
 * Trang xem trước "Bộ chuẩn" giao diện — chỉ để chủ app duyệt trước khi áp cho toàn app.
 * Truy cập bằng địa chỉ /style-guide (không có trong menu). Không đọc/ghi dữ liệu thật.
 */

const FONT_STACKS: Record<FontChoice, string> = {
  theme: "'Inter', ui-sans-serif, system-ui, sans-serif",
  gon: "'Inter', ui-sans-serif, system-ui, sans-serif",
  thoang: "'Be Vietnam Pro', 'Inter', ui-sans-serif, sans-serif",
};

const REVENUE = [
  { thang: 'T6', nayNam: 182, cungKy: 160 },
  { thang: 'T7', nayNam: 210, cungKy: 175 },
  { thang: 'T8', nayNam: 195, cungKy: 201 },
  { thang: 'T9', nayNam: 248, cungKy: 190 },
  { thang: 'T10', nayNam: 262, cungKy: 230 },
  { thang: 'T11', nayNam: 290, cungKy: 241 },
];

const CHANNELS = [
  { thang: 'T9', cuaHang: 120, shopee: 70, tiktok: 38, facebook: 20 },
  { thang: 'T10', cuaHang: 132, shopee: 78, tiktok: 40, facebook: 12 },
  { thang: 'T11', cuaHang: 150, shopee: 82, tiktok: 44, facebook: 14 },
];

const TABLE_ROWS = [
  { ten: 'Giày sandal nữ quai ngang', ma: 'SD-0142', ton: 38, gia: '285.000', trang: 'Còn hàng', tone: 'ok' },
  { ten: 'Dép lê nam đế cao su', ma: 'DL-0087', ton: 4, gia: '120.000', trang: 'Sắp hết', tone: 'warn' },
  { ten: 'Giày thể thao trẻ em', ma: 'TT-0310', ton: 0, gia: '340.000', trang: 'Hết hàng', tone: 'bad' },
];

const TONE_CLASS: Record<string, string> = {
  ok: 'bg-emerald-50 text-emerald-700',
  warn: 'bg-amber-50 text-amber-700',
  bad: 'bg-rose-50 text-rose-700',
};

const Section: React.FC<{ no: number; title: string; note?: string; children: React.ReactNode }> = ({
  no,
  title,
  note,
  children,
}) => (
  <section className="rounded-2xl border border-slate-200 bg-white p-5">
    <h2 className="text-base font-semibold text-slate-900">
      {no}. {title}
    </h2>
    {note && <p className="mt-1 text-sm text-slate-500">{note}</p>}
    <div className="mt-4">{children}</div>
  </section>
);

const Rule: React.FC<{ good?: boolean; children: React.ReactNode }> = ({ good, children }) => (
  <div
    className={`rounded-xl border p-3 text-sm ${
      good ? 'border-emerald-200 bg-emerald-50/50 text-slate-700' : 'border-rose-200 bg-rose-50/50 text-slate-700'
    }`}
  >
    <div className={`mb-2 text-xs font-medium uppercase tracking-wide ${good ? 'text-emerald-700' : 'text-rose-700'}`}>
      {good ? 'Nên' : 'Không nên'}
    </div>
    {children}
  </div>
);

const StyleGuidePage: React.FC = () => {
  const [font, setFont] = useState<FontChoice>('theme');

  return (
    <div className="h-full overflow-y-auto bg-slate-50" style={{ fontFamily: FONT_STACKS[font] }}>
      <div className="mx-auto flex max-w-5xl flex-col gap-4 p-6">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-slate-900">Bộ chuẩn giao diện (bản xem trước)</h1>
            <p className="mt-1 text-sm text-slate-500">
              Trang chỉ để duyệt. Chưa áp cho các trang khác. Giữ nguyên phong cách kính tím đã chọn.
            </p>
          </div>
          <div className="flex items-center gap-2" role="group" aria-label="Thử đổi font">
            <span className="text-xs font-medium text-slate-500">Thử font:</span>
            {FONT_CHOICES.map(choice => (
              <button
                key={choice.id}
                type="button"
                onClick={() => setFont(choice.id)}
                aria-pressed={font === choice.id}
                className={`rounded-xl border px-3 py-1.5 text-sm font-medium ${
                  font === choice.id
                    ? 'border-indigo-500 bg-indigo-50 text-indigo-700'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {choice.label}
              </button>
            ))}
          </div>
        </header>
        <p className="text-sm text-slate-500">
          Nút thử font chỉ có tác dụng trên trang này. Chọn font thật nằm ở Cài đặt → Giao diện.
        </p>

        <Section
          no={1}
          title="Cỡ chữ"
          note="Nhỏ nhất 12px. Chỉ 5 cỡ này, không dùng cỡ lẻ (8, 9, 10, 11, 12.5, 13.5 px...)."
        >
          <div className="flex flex-col gap-3">
            <div className="flex items-baseline gap-4">
              <span className="w-24 shrink-0 text-xs text-slate-500">12px phụ chú</span>
              <span className="text-xs text-slate-600">Cập nhật lúc 20:30 · Nguồn: KiotViet</span>
            </div>
            <div className="flex items-baseline gap-4">
              <span className="w-24 shrink-0 text-xs text-slate-500">14px nội dung</span>
              <span className="text-sm text-slate-800">Doanh thu tháng này tăng so với cùng kỳ năm trước.</span>
            </div>
            <div className="flex items-baseline gap-4">
              <span className="w-24 shrink-0 text-xs text-slate-500">16px tiêu đề mục</span>
              <span className="text-base font-semibold text-slate-900">Doanh thu theo kênh bán</span>
            </div>
            <div className="flex items-baseline gap-4">
              <span className="w-24 shrink-0 text-xs text-slate-500">20px tiêu đề trang</span>
              <span className="text-xl font-semibold text-slate-900">Báo cáo bán hàng</span>
            </div>
            <div className="flex items-baseline gap-4">
              <span className="w-24 shrink-0 text-xs text-slate-500">28px số lớn</span>
              <span className="text-[28px] font-semibold leading-9 tabular-nums text-slate-900">290.400.000</span>
            </div>
          </div>
        </Section>

        <Section no={2} title="Độ đậm" note="3 mức. Bỏ font-black và font-light.">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl bg-slate-50 p-3 text-sm font-normal text-slate-800">Thường: nội dung, ghi chú</div>
            <div className="rounded-xl bg-slate-50 p-3 text-sm font-medium text-slate-800">Vừa: nhãn, tên cột, nút</div>
            <div className="rounded-xl bg-slate-50 p-3 text-sm font-semibold text-slate-800">Đậm: tiêu đề, số quan trọng</div>
          </div>
        </Section>

        <Section
          no={3}
          title="Tiêu đề"
          note="Tiêu đề trang: 20px đậm. Tiêu đề mục: 16px đậm. Cùng một màu chữ (slate-900) ở mọi trang."
        >
          <div className="rounded-xl border border-dashed border-slate-300 p-4">
            <div className="text-xl font-semibold text-slate-900">Hàng hóa</div>
            <p className="mt-1 text-sm text-slate-500">Mô tả ngắn một dòng, viết thường đầu câu.</p>
            <div className="mt-4 text-base font-semibold text-slate-900">Nhóm hàng bán chạy</div>
          </div>
        </Section>

        <Section
          no={4}
          title="Chữ in hoa: có quy tắc"
          note="Chỉ 4 trường hợp được in hoa: nhãn cột bảng, tên nhóm trong menu, huy hiệu trạng thái ngắn (tối đa 2 từ), từ viết tắt. Kiểu chuẩn: 12px, độ đậm vừa, giãn chữ nhẹ."
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Rule good>
              <div className="flex flex-col gap-2">
                <div className="text-xs font-medium uppercase tracking-wide text-slate-500">Nhãn cột: Tên hàng</div>
                <div className="text-xs font-medium uppercase tracking-wide text-slate-400">Nhóm menu: Kinh doanh</div>
                <div>
                  <span className="rounded-lg bg-emerald-50 px-2 py-0.5 text-xs font-medium uppercase tracking-wide text-emerald-700">
                    Đã chốt
                  </span>
                </div>
                <div className="text-sm">Hóa đơn VAT, mã SKU, máy POS</div>
              </div>
            </Rule>
            <Rule>
              <div className="flex flex-col gap-2">
                <div className="text-sm font-semibold uppercase tracking-widest text-slate-900">
                  BÁO CÁO BÁN HÀNG THÁNG NÀY
                </div>
                <div className="text-[9px] font-black uppercase tracking-widest text-slate-400">
                  Chữ siêu nhỏ, in hoa, giãn rộng
                </div>
                <button type="button" className="self-start rounded-xl bg-indigo-600 px-3 py-1.5 text-sm font-medium uppercase text-white">
                  LƯU THAY ĐỔI
                </button>
                <div className="text-sm uppercase">MỘT CÂU MÔ TẢ DÀI VIẾT HOA TOÀN BỘ RẤT KHÓ ĐỌC</div>
              </div>
            </Rule>
          </div>
        </Section>

        <Section
          no={5}
          title="Thẻ và khoảng cách"
          note="Thẻ: padding p-5, bo góc 2xl, viền mảnh. Trong thẻ cách nhau gap-3. Giữa các thẻ gap-4. Nút và ô nhập: bo góc xl."
        >
          <div className="grid gap-4 sm:grid-cols-3">
            {[
              { nhan: 'Doanh thu hôm nay', so: '12.450.000', ghi: '+8% so với hôm qua' },
              { nhan: 'Số đơn', so: '38', ghi: 'Cùng kỳ: 35' },
              { nhan: 'Khách mới', so: '6', ghi: 'Cùng kỳ: 9' },
            ].map(card => (
              <div key={card.nhan} className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5">
                <div className="text-sm font-medium text-slate-500">{card.nhan}</div>
                <div className="text-[28px] font-semibold leading-9 tabular-nums text-slate-900">{card.so}</div>
                <div className="text-xs text-slate-500">{card.ghi}</div>
              </div>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button type="button" className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700">
              Lưu
            </button>
            <button type="button" className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
              Hủy
            </button>
            <input
              type="text"
              placeholder="Ô nhập liệu"
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400"
            />
          </div>
        </Section>

        <Section no={6} title="Bảng" note="Nhãn cột in hoa 12px. Nội dung 14px. Số căn phải, dùng chữ số đều (tabular-nums).">
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50">
                <tr className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-3">Tên hàng</th>
                  <th className="px-4 py-3">Mã</th>
                  <th className="px-4 py-3 text-right">Tồn</th>
                  <th className="px-4 py-3 text-right">Giá bán</th>
                  <th className="px-4 py-3">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {TABLE_ROWS.map(row => (
                  <tr key={row.ma} className="text-slate-800">
                    <td className="px-4 py-3">{row.ten}</td>
                    <td className="px-4 py-3 text-slate-500">{row.ma}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{row.ton}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{row.gia}</td>
                    <td className="px-4 py-3">
                      <span className={`rounded-lg px-2 py-0.5 text-xs font-medium uppercase tracking-wide ${TONE_CLASS[row.tone]}`}>
                        {row.trang}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>

        <Section
          no={7}
          title="Màu biểu đồ"
          note="Một bảng màu chung theo ý nghĩa. Đỏ chỉ dùng cho việc xấu thật (giảm, lỗ, quá hạn)."
        >
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {(
              [
                ['Tăng / lãi', CHART_COLORS.up],
                ['Giảm / lỗ', CHART_COLORS.down],
                ['Nhấn chủ đạo', CHART_COLORS.accent],
                ['Cùng kỳ / so sánh', CHART_COLORS.compare],
                ['Đường lưới', CHART_COLORS.grid],
                ['Chữ trục', CHART_COLORS.axis],
              ] as const
            ).map(([name, color]) => (
              <div key={name} className="flex items-center gap-2 text-sm text-slate-700">
                <span className="h-6 w-6 shrink-0 rounded-lg border border-slate-200" style={{ backgroundColor: color }} />
                <span className="leading-tight">{name}</span>
              </div>
            ))}
          </div>
          <div className="mt-4 text-sm font-medium text-slate-700">Dãy màu khi có nhiều nhóm (đúng thứ tự)</div>
          <div className="mt-2 flex gap-2">
            {CHART_SERIES.map((color, index) => (
              <span
                key={color}
                title={`Màu ${index + 1}`}
                className="h-8 w-8 rounded-lg border border-slate-200"
                style={{ backgroundColor: color }}
              />
            ))}
          </div>

          <div className="mt-6 grid gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 p-4">
              <div className="mb-2 text-base font-semibold text-slate-900">Doanh thu: năm nay và cùng kỳ</div>
              <div className="h-56" role="img" aria-label="Biểu đồ cột doanh thu năm nay và cùng kỳ">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={REVENUE} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid stroke={CHART_COLORS.grid} vertical={false} />
                    <XAxis dataKey="thang" tick={{ fill: CHART_COLORS.axis, fontSize: 12 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: CHART_COLORS.axis, fontSize: 12 }} axisLine={false} tickLine={false} />
                    <Tooltip />
                    <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="nayNam" name="Năm nay" fill={CHART_COLORS.accent} radius={[6, 6, 0, 0]} />
                    <Bar dataKey="cungKy" name="Cùng kỳ" fill={CHART_COLORS.compare} radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 p-4">
              <div className="mb-2 text-base font-semibold text-slate-900">Doanh thu theo kênh (nhiều nhóm)</div>
              <div className="h-56" role="img" aria-label="Biểu đồ đường doanh thu theo kênh bán">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={CHANNELS} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid stroke={CHART_COLORS.grid} vertical={false} />
                    <XAxis dataKey="thang" tick={{ fill: CHART_COLORS.axis, fontSize: 12 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: CHART_COLORS.axis, fontSize: 12 }} axisLine={false} tickLine={false} />
                    <Tooltip />
                    <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                    <Line type="monotone" dataKey="cuaHang" name="Cửa hàng" stroke={CHART_SERIES[0]} strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="shopee" name="Shopee" stroke={CHART_SERIES[1]} strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="tiktok" name="TikTok" stroke={CHART_SERIES[2]} strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="facebook" name="Facebook" stroke={CHART_SERIES[3]} strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </Section>
      </div>
    </div>
  );
};

export default StyleGuidePage;
