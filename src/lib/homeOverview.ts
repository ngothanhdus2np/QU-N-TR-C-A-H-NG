/**
 * Trang Tổng quan = nơi gom số quan trọng + việc cần làm của mọi trang con (FORMULAS.md mục 20).
 * Việc cần quyết định + tình trạng từng mảng (+ việc 30 ngày tới, chưa hiện).
 * Thuần tính toán: nhận số đã tính ở các thư viện khác, không gọi mạng.
 */
import type { ReorderRow } from './inventoryMetrics';
import type { SupplierDebtSummary } from './overviewScreens';
import { addDaysKey, diffDays, type Period } from './periods';

export const HOME_RULES = {
  /** Kinh doanh: đạt ≥ 100% tiến độ mục tiêu = ổn; 90–100% = cần xem; < 90% = cần xử lý. */
  paceWarnRatio: 0.9,
  /** Tồn kho: % mã đủ size. */
  sizeOkPct: 60,
  sizeWarnPct: 45,
  /** Mua hàng: nhập vượt giá vốn bán ra quá 10% = cần xem. */
  overBuyPct: 10,
  /** Nhân viên: lương ≤ 5% doanh thu và thiếu hụt < 3 lần/tháng = ổn. */
  payrollOkPct: 5,
  shortageRepeat: 3,
  /** Khách hàng: đổi trả ≤ 5% = ổn (SĐT khách chỉ hiện ở trang Khách hàng — cửa hàng chưa lưu SĐT thường xuyên). */
  returnOkPct: 5,
  /** Dưới chừng này % đơn có ghi người bán → doanh số nhân viên sai. */
  sellerTaggedPct: 80,
  /** Sổ chi phí tháng có ít hơn chừng này khoản → lãi ròng có thể cao hơn thực tế. */
  fewExpenses: 3,
  /** Số liệu bán hàng cũ hơn chừng này ngày → việc "Nhập file". */
  staleDays: 2,
  /** Đã qua chừng này ngày của tháng mà chưa ghi chi phí → việc "Ghi chi phí". */
  expenseGraceDays: 5,
} as const;

export type Tone = 'bad' | 'warn' | 'info' | 'neutral';

export interface Decision {
  id: string;
  tone: Tone;
  icon: 'debt' | 'stock' | 'slow' | 'buy' | 'sales' | 'expense' | 'staff' | 'data' | 'sync';
  title: string;
  detail: string;
  chip: string;
  action: string;
  /** Trang mở khi bấm nút. */
  target: string;
  /** Số tiền bị ảnh hưởng (đồng) — để xếp thứ tự trong cùng mức gấp. */
  amount: number;
}

export interface HomeInput {
  todayKey: string;
  latestDay: string;
  debts: SupplierDebtSummary;
  inventory: {
    reorder: ReorderRow[];
    slowCount: number;
    slowCapital: number;
    slowSharePct: number | null;
    fullPct: number | null;
    broken: number;
    stockCost: number;
    topBrokenGroup?: string | null;
  } | null;
  /** Nhập so với bán ra (3 tháng gần nhất đủ số). */
  overBuy: { purchase: number; cogs: number; label: string } | null;
  /** Kinh doanh: doanh thu tháng đang xét so mục tiêu (mặc định = cùng tháng năm trước), đã quy theo tiến độ. */
  sales: { label: string; revenue: number; target: number | null; elapsedRatio: number } | null;
  expensesThisMonth: number;
  staff: { label: string; payrollPct: number | null; shortages: number; topShortageName?: string } | null;
  customers: {
    label: string;
    returnPct: number | null;
    phonePct: number | null;
    /** Giá trị trung bình 1 đơn (đồng). */
    avgOrder?: number | null;
    /** % đơn có ghi người bán. */
    staffPct?: number | null;
  } | null;
  offlinePendingCount: number;
}

const TONE_ORDER: Record<Tone, number> = { bad: 0, warn: 1, info: 2, neutral: 3 };
const tr = (v: number) => `${(Math.round(v / 100_000) / 10).toLocaleString('vi-VN')} tr`;
const money = (v: number) =>
  Math.abs(v) >= 1e9 ? `${(Math.round(v / 1e7) / 100).toLocaleString('vi-VN')} tỷ` : tr(v);
const dm = (key: string) => `${key.slice(8, 10)}/${key.slice(5, 7)}`;

/** Việc cần quyết định: gấp trước (đỏ → vàng → xanh), cùng mức thì số tiền lớn trước. */
export const buildDecisions = (input: HomeInput): Decision[] => {
  const list: Decision[] = [];
  const { debts, inventory } = input;

  if (input.offlinePendingCount > 0)
    list.push({
      id: 'sync',
      tone: 'bad',
      icon: 'sync',
      title: `${input.offlinePendingCount} thao tác chưa gửi lên máy chủ`,
      detail: 'Máy đang mất mạng hoặc gửi lỗi. Bấm gửi lại khi có mạng để không mất dữ liệu.',
      chip: 'Chưa đồng bộ',
      action: 'Xem đồng bộ',
      target: 'settings',
      amount: Number.MAX_SAFE_INTEGER,
    });

  const overdue = debts.lines.filter(l => l.overdue);
  if (overdue.length > 0) {
    const top = overdue[0];
    list.push({
      id: 'debt',
      tone: 'bad',
      icon: 'debt',
      title: `Nợ ${top.name} ${tr(top.debt)} chưa trả từ ${top.since ? dm(top.since) : '—'}`,
      detail:
        overdue.length > 1
          ? `${overdue.length} nhà lâu chưa trả (hơn 90 ngày), tổng ${tr(debts.overdueTotal)}.`
          : `Hơn ${top.daysSince ?? 90} ngày chưa trả đồng nào.`,
      chip: 'Lâu chưa trả',
      action: 'Ghi trả nợ',
      target: 'suppliers',
      amount: debts.overdueTotal,
    });
  }

  if (inventory && inventory.reorder.length > 0) {
    const cost = inventory.reorder.reduce((s, r) => s + r.suggest * r.unitCost, 0);
    list.push({
      id: 'reorder',
      tone: 'warn',
      icon: 'stock',
      title: `${inventory.reorder.length} mã bán chạy đang gãy size`,
      detail: `Bán ≥ 2 đôi trong 14 ngày mà chỉ còn 1–2 đôi${inventory.topBrokenGroup ? ` · nhiều nhất ở ${inventory.topBrokenGroup}` : ''}.`,
      chip: 'Nên nhập tuần này',
      action: 'Tạo phiếu nhập',
      target: 'stock-overview',
      amount: cost,
    });
  }

  if (inventory && inventory.slowCount > 0 && (inventory.slowSharePct ?? 0) >= 20) {
    list.push({
      id: 'slow',
      tone: 'warn',
      icon: 'slow',
      title: `Hàng chậm đang giữ ${money(inventory.slowCapital)} tiền vốn`,
      detail: `${inventory.slowCount.toLocaleString('vi-VN')} mã 45 ngày không bán đôi nào${
        inventory.slowSharePct !== null ? ` — ${Math.round(inventory.slowSharePct)}% tiền nằm trong hàng` : ''
      }.`,
      chip: 'Xả bớt',
      action: 'Xem hàng chậm',
      target: 'stock-overview',
      amount: inventory.slowCapital,
    });
  }

  if (input.overBuy && input.overBuy.cogs > 0) {
    const diff = input.overBuy.purchase - input.overBuy.cogs;
    if ((diff / input.overBuy.cogs) * 100 > HOME_RULES.overBuyPct)
      list.push({
        id: 'overbuy',
        tone: 'warn',
        icon: 'buy',
        title: `Nhập nhiều hơn bán ra ${tr(diff)}`,
        detail: `${input.overBuy.label}: nhập ${tr(input.overBuy.purchase)}, bán ra theo giá vốn ${tr(input.overBuy.cogs)}. Tiền đang dồn vào hàng.`,
        chip: input.overBuy.label,
        action: 'Xem mua hàng',
        target: 'purchase-overview',
        amount: diff,
      });
  }

  if (input.sales && input.sales.target && input.sales.target > 0) {
    const expected = input.sales.target * input.sales.elapsedRatio;
    const ratio = expected > 0 ? input.sales.revenue / expected : 1;
    if (ratio < 1)
      list.push({
        id: 'sales',
        tone: ratio < HOME_RULES.paceWarnRatio ? 'bad' : 'warn',
        icon: 'sales',
        title: `Doanh thu ${input.sales.label} chậm hơn mục tiêu`,
        detail: `Đang ${tr(input.sales.revenue)} / cần ${tr(expected)} theo tiến độ (${Math.round(ratio * 100)}%).`,
        chip: `${Math.round(ratio * 100)}% tiến độ`,
        action: 'Xem kinh doanh',
        target: 'business',
        amount: expected - input.sales.revenue,
      });
  }

  const day = Number(input.todayKey.slice(8, 10));
  if (input.expensesThisMonth < HOME_RULES.fewExpenses && day > HOME_RULES.expenseGraceDays)
    list.push({
      id: 'expense',
      tone: 'info',
      icon: 'expense',
      title:
        input.expensesThisMonth === 0
          ? `Chưa ghi chi phí tháng ${Number(input.todayKey.slice(5, 7))}`
          : `Mới ghi ${input.expensesThisMonth} khoản chi phí tháng ${Number(input.todayKey.slice(5, 7))}`,
      detail:
        input.expensesThisMonth === 0
          ? 'Thiếu mặt bằng, điện nước, lương… thì không tính được lãi ròng và ngày hòa vốn.'
          : 'Còn thiếu mặt bằng, điện nước, lương…? Thiếu chi phí thì lãi ròng cao hơn thực tế.',
      chip: 'Sổ quỹ',
      action: 'Ghi chi phí',
      target: 'expenses',
      amount: 0,
    });

  if (input.staff && input.staff.shortages >= HOME_RULES.shortageRepeat)
    list.push({
      id: 'shortage',
      tone: 'warn',
      icon: 'staff',
      title: `Thiếu hụt két ${input.staff.shortages} lần trong ${input.staff.label}`,
      detail: `${input.staff.topShortageName ? `Nhiều nhất: ${input.staff.topShortageName}. ` : ''}Nên kiểm két cuối ca.`,
      chip: 'Lặp lại',
      action: 'Xem nhân viên',
      target: 'staff-overview',
      amount: 0,
    });

  const seller = input.customers?.staffPct;
  if (seller !== null && seller !== undefined && seller < HOME_RULES.sellerTaggedPct)
    list.push({
      id: 'seller',
      tone: 'info',
      icon: 'staff',
      title: `Chỉ ${Math.round(seller)}% đơn có ghi người bán`,
      detail: 'Doanh số từng nhân viên và hoa hồng sẽ bị thiếu. Nhắc nhân viên chọn tên khi bán.',
      chip: input.customers!.label,
      action: 'Xem nhân viên',
      target: 'staff-overview',
      amount: 0,
    });

  const staleDays = input.latestDay ? diffDays(input.latestDay, input.todayKey) : null;
  if (staleDays !== null && staleDays > HOME_RULES.staleDays)
    list.push({
      id: 'stale',
      tone: 'info',
      icon: 'data',
      title: `Số liệu bán hàng dừng ở ${dm(input.latestDay)}`,
      detail: `Nhập file KiotViet từ ${dm(addDaysKey(input.latestDay, 1))} để các số ở trên đúng với hôm nay.`,
      chip: `${staleDays} ngày`,
      action: 'Nhập file',
      target: 'store-revenue',
      amount: 0,
    });

  return list.sort((a, b) => TONE_ORDER[a.tone] - TONE_ORDER[b.tone] || b.amount - a.amount);
};

export type AreaStatus = 'ok' | 'watch' | 'act' | 'unknown';

export interface Area {
  id: string;
  label: string;
  status: AreaStatus;
  line: string;
  target: string;
  /** 0–100, độ dài thanh nhỏ bên phải. */
  meter: number;
}

/** Tình trạng 5 mảng theo quy tắc HOME_RULES. Thiếu số → 'unknown' (xám). */
export const buildAreas = (input: HomeInput): Area[] => {
  const areas: Area[] = [];
  const s = input.sales;
  if (s && s.target && s.target > 0) {
    const ratio = s.revenue / Math.max(1, s.target * s.elapsedRatio);
    areas.push({
      id: 'business',
      label: 'Kinh doanh',
      status: ratio >= 1 ? 'ok' : ratio >= HOME_RULES.paceWarnRatio ? 'watch' : 'act',
      line: `Doanh thu ${s.label} ${tr(s.revenue)} · ${Math.round(ratio * 100)}% tiến độ`,
      target: 'business',
      meter: Math.min(100, ratio * 100),
    });
  } else
    areas.push({ id: 'business', label: 'Kinh doanh', status: 'unknown', line: 'Chưa đủ số so mục tiêu', target: 'business', meter: 0 });

  const inv = input.inventory;
  if (inv && inv.fullPct !== null)
    areas.push({
      id: 'stock',
      label: 'Tồn kho',
      status: inv.fullPct >= HOME_RULES.sizeOkPct ? 'ok' : inv.fullPct >= HOME_RULES.sizeWarnPct ? 'watch' : 'act',
      line: `${Math.round(inv.fullPct)}% mã đủ size${inv.slowCount > 0 ? ` · hàng chậm giữ ${money(inv.slowCapital)}` : ''}`,
      target: 'stock-overview',
      meter: inv.fullPct,
    });
  else areas.push({ id: 'stock', label: 'Tồn kho', status: 'unknown', line: 'Chưa có hàng hóa', target: 'stock-overview', meter: 0 });

  const overBuyPct =
    input.overBuy && input.overBuy.cogs > 0 ? ((input.overBuy.purchase - input.overBuy.cogs) / input.overBuy.cogs) * 100 : null;
  areas.push({
    id: 'purchase',
    label: 'Mua hàng & NCC',
    status: input.debts.overdueCount > 0 ? 'act' : overBuyPct !== null && overBuyPct > HOME_RULES.overBuyPct ? 'watch' : 'ok',
    line:
      input.debts.overdueCount > 0
        ? `Nợ ${tr(input.debts.total)} · ${input.debts.overdueCount} nhà lâu chưa trả`
        : `Nợ ${tr(input.debts.total)}${overBuyPct !== null && overBuyPct > HOME_RULES.overBuyPct ? ' · nhập nhiều hơn bán' : ''}`,
    target: 'purchase-overview',
    meter: input.debts.total > 0 ? Math.max(5, 100 - (input.debts.overdueTotal / input.debts.total) * 100) : 100,
  });

  const st = input.staff;
  if (st && st.payrollPct !== null)
    areas.push({
      id: 'staff',
      label: 'Nhân viên',
      status: st.payrollPct <= HOME_RULES.payrollOkPct && st.shortages < HOME_RULES.shortageRepeat ? 'ok' : 'watch',
      line: `Lương ${st.payrollPct.toLocaleString('vi-VN', { maximumFractionDigits: 1 })}% doanh thu · thiếu hụt ${st.shortages} lần · ${st.label}`,
      target: 'staff-overview',
      meter: Math.max(5, 100 - st.payrollPct * 10),
    });
  else areas.push({ id: 'staff', label: 'Nhân viên', status: 'unknown', line: 'Chưa có bảng lương đủ số', target: 'staff-overview', meter: 0 });

  const cu = input.customers;
  if (cu && cu.returnPct !== null)
    areas.push({
      id: 'customer',
      label: 'Khách hàng',
      status: cu.returnPct <= HOME_RULES.returnOkPct ? 'ok' : 'watch',
      line: `${cu.avgOrder ? `Đơn TB ${cu.avgOrder >= 1e6 ? tr(cu.avgOrder) : `${Math.round(cu.avgOrder / 1000).toLocaleString('vi-VN')} nghìn`} · ` : ''}đổi trả ${cu.returnPct.toLocaleString('vi-VN', {
        maximumFractionDigits: 1,
      })}% · ${cu.label}`,
      target: 'customer-overview',
      meter: Math.max(5, 100 - cu.returnPct * 10),
    });
  else areas.push({ id: 'customer', label: 'Khách hàng', status: 'unknown', line: 'Chưa có số đơn', target: 'customer-overview', meter: 0 });

  // Thứ tự hiển thị: ổn → cần xem → cần xử lý → chưa đủ số (giống bản thiết kế).
  const order: Record<AreaStatus, number> = { ok: 0, watch: 1, act: 2, unknown: 3 };
  return areas.sort((a, b) => order[a.status] - order[b.status]);
};

export interface Upcoming {
  date: string;
  days: number;
  title: string;
  where: string;
  tone: Tone;
}

/** Việc 30 ngày tới mà app tự biết (lịch tự đặt để đợt sau). */
export const buildUpcoming = (todayKey: string, latestDay: string): Upcoming[] => {
  const [y, m] = todayKey.split('-').map(Number);
  const pad = (n: number) => String(n).padStart(2, '0');
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const monthEnd = `${y}-${pad(m)}-${pad(lastDay)}`;
  const next = m === 12 ? { y: y + 1, m: 1 } : { y, m: m + 1 };
  const firstNext = `${next.y}-${pad(next.m)}-01`;
  const list: Upcoming[] = [
    { date: monthEnd, days: diffDays(todayKey, monthEnd), title: 'Chốt tồn kho cuối tháng', where: 'Máy chủ tự làm lúc 23:50', tone: 'info' },
    { date: firstNext, days: diffDays(todayKey, firstNext), title: `Tính lương tháng ${m}`, where: 'Lương & Thưởng', tone: 'neutral' },
    { date: firstNext, days: diffDays(todayKey, firstNext), title: `Ghi đủ chi phí tháng ${m}`, where: 'Sổ quỹ', tone: 'warn' },
  ];
  if (latestDay && diffDays(latestDay, todayKey) > HOME_RULES.staleDays)
    list.unshift({ date: todayKey, days: 0, title: 'Nhập file KiotViet', where: `Số liệu đang dừng ở ${dm(latestDay)}`, tone: 'bad' });
  return list.filter(x => x.days >= 0 && x.days <= 30).sort((a, b) => a.days - b.days);
};

/* ============================================================
   Biểu đồ doanh thu của trang Tổng quan
   ============================================================ */

export interface RevenueBar {
  key: string;
  label: string;
  /** Doanh thu kỳ đang xem; null = ngày/tháng chưa tới hoặc sau ngày cuối có số liệu. */
  current: number | null;
  /** Cùng ngày / tháng năm trước; null = năm trước không có số liệu của kỳ. */
  lastYear: number | null;
}

export interface RevenueBars {
  unit: 'day' | 'month';
  bars: RevenueBar[];
  total: number;
  /** Cùng khoảng (chỉ các cột đã có số) năm trước; null nếu năm trước không có số liệu. */
  lastYearTotal: number | null;
  changePct: number | null;
  /** Mức cần bán mỗi cột để đạt mục tiêu (chỉ kỳ tháng / năm có mục tiêu). */
  targetPerBar: number | null;
}

/** Kỳ dài hơn chừng này ngày thì gom theo tháng. */
const DAILY_MAX_DAYS = 62;

/** Cùng ngày năm trước ("2026-03-15" → "2025-03-15"; 29/2 → 28/2). */
export const sameDayLastYear = (key: string) => {
  const y = Number(key.slice(0, 4)) - 1;
  const md = key.slice(5) === '02-29' ? '02-28' : key.slice(5);
  return `${y}-${md}`;
};

/**
 * Cột doanh thu theo kỳ: tháng / tuần / tự chọn ≤ 62 ngày → từng ngày; năm hoặc kỳ dài → từng tháng;
 * kỳ 1 ngày → 7 ngày tính tới ngày đó. Số lấy từ chỉ mục doanh thu ngày (revenue_records — mục 13.1).
 * `cutoff` = ngày cuối được tính (hôm nay / ngày cuối có số liệu); sau đó cột để trống, không vẽ 0.
 */
export const buildRevenueBars = (input: {
  period: Pick<Period, 'kind' | 'start' | 'end'>;
  dailyRevenue: Map<string, number>;
  cutoff: string;
  targetRevenue?: number | null;
}): RevenueBars => {
  const { period, dailyRevenue, cutoff } = input;
  const start = period.kind === 'day' ? addDaysKey(period.start, -6) : period.start;
  const end = period.kind === 'day' ? period.start : period.end;
  const days = diffDays(start, end) + 1;
  const unit: 'day' | 'month' = period.kind === 'year' || days > DAILY_MAX_DAYS ? 'month' : 'day';

  const keys: string[] = [];
  if (unit === 'day') for (let i = 0; i < days; i++) keys.push(addDaysKey(start, i));
  else for (let m = start.slice(0, 7); m <= end.slice(0, 7) && keys.length < 60; ) {
    keys.push(m);
    const [y, mo] = m.split('-').map(Number);
    m = mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, '0')}`;
  }

  // Năm trước có số liệu của khoảng này không (tránh vẽ 0 cho năm chưa dùng app).
  const lyStart = sameDayLastYear(start);
  const lyEnd = sameDayLastYear(end);
  let lyHasData = false;
  dailyRevenue.forEach((_, day) => {
    if (day >= lyStart && day <= lyEnd) lyHasData = true;
  });

  const sumMonth = (month: string, upTo?: string) => {
    let total = 0;
    dailyRevenue.forEach((v, day) => {
      if (day.startsWith(month) && (!upTo || day <= upTo)) total += v;
    });
    return total;
  };

  let total = 0;
  let lyComparable = 0;
  const bars: RevenueBar[] = keys.map(key => {
    if (unit === 'day') {
      const current = key <= cutoff ? dailyRevenue.get(key) ?? 0 : null;
      const ly = lyHasData ? dailyRevenue.get(sameDayLastYear(key)) ?? 0 : null;
      if (current !== null) {
        total += current;
        lyComparable += ly ?? 0;
      }
      return { key, label: String(Number(key.slice(8, 10))), current, lastYear: ly };
    }
    const started = `${key}-01` <= cutoff;
    const current = started ? sumMonth(key, cutoff) : null;
    const lyMonth = `${Number(key.slice(0, 4)) - 1}${key.slice(4)}`;
    const ly = lyHasData ? sumMonth(lyMonth) : null;
    if (current !== null) {
      total += current;
      // So cùng khoảng: tháng đang chạy thì năm trước chỉ cộng tới cùng ngày.
      lyComparable += cutoff.startsWith(key) ? sumMonth(lyMonth, sameDayLastYear(cutoff)) : ly ?? 0;
    }
    return { key, label: `T${Number(key.slice(5, 7))}`, current, lastYear: ly };
  });

  const lastYearTotal = lyHasData ? lyComparable : null;
  const target = input.targetRevenue && input.targetRevenue > 0 ? input.targetRevenue : null;
  return {
    unit,
    bars,
    total,
    lastYearTotal,
    changePct: lastYearTotal && lastYearTotal > 0 ? ((total - lastYearTotal) / lastYearTotal) * 100 : null,
    targetPerBar:
      target && (period.kind === 'month' || period.kind === 'year') ? target / bars.length : null,
  };
};
