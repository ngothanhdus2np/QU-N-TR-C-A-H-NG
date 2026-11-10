import type {
  Employee,
  SalaryPolicy,
  AttendanceRecord,
  OvertimeRecord,
  SalesRecord,
  ShortageRecord,
  AdvanceRecord,
  PayrollRecord,
  Holiday,
  TetCampaign,
  ViolationType,
  ViolationOccurrence,
} from '../../types';
import { generateId } from './businessLogic.core';

export const dummyPolicy: SalaryPolicy = {
  id: 'dummy',
  name: 'Chưa thiết lập',
  salaryType: 'monthly',
  baseSalary: 0,
  startThreshold: 0,
  endThreshold: 0,
  otRate: 0,
  commissionRate: 0,
  seniorityBonusPerYear: 0,
  attendanceAllowance: 0,
  cleaningAllowance: 0,
  customerServiceAllowance: 0,
  dinnerAllowance: 0,
  housingAllowance: 0,
  responsibilityAllowance: 0,
  isProRated: false,
};

export const isStaffActive = (e: Pick<Employee, 'resignedDate'> | null | undefined) => {
  if (!e) return false;
  const resigned = e.resignedDate;
  return !resigned || String(resigned).trim() === '';
};

export const shouldCutAttendanceAllowanceByLeave = (attendance: AttendanceRecord[]): boolean => {
  const authorizedLeaveDays = attendance.filter(a => a.status === 'AuthorizedLeave').length;
  const unauthorizedLeaveDays = attendance.filter(a => a.status === 'UnauthorizedLeave').length;
  return authorizedLeaveDays > 1 || unauthorizedLeaveDays > 0;
};

export const calculateSeniority = (joinDateStr: string, asOfDateStr?: string): number => {
  if (!joinDateStr) return 0;
  const joinDate = new Date(joinDateStr);
  const targetDate = asOfDateStr ? new Date(asOfDateStr) : new Date();

  if (isNaN(joinDate.getTime()) || isNaN(targetDate.getTime())) return 0;

  try {
    joinDate.setHours(0, 0, 0, 0);
    targetDate.setHours(0, 0, 0, 0);
  } catch {
    return 0;
  }

  const diffTime = targetDate.getTime() - joinDate.getTime();
  // +1 để tính cả ngày gia nhập (inclusive): nhân viên join ngày 1/1 → tính thâm niên từ ngày đó luôn
  const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24)) + 1;
  return diffDays < 0 ? 0 : diffDays;
};

export const determineCurrentPolicy = (
  employee: Employee,
  policies: SalaryPolicy[],
  seniorityDays: number
): { policy: SalaryPolicy; isOfficial: boolean } => {
  const safePolicies = (policies || []).filter(Boolean);
  if (safePolicies.length === 0) return { policy: dummyPolicy, isOfficial: false };

  if (employee && employee.assignedPolicyId) {
    const assigned = safePolicies.find(p => p.id === employee.assignedPolicyId);
    if (assigned) return { policy: assigned, isOfficial: true };
  }

  let candidates = [...safePolicies];
  if (employee.position === 'Nhân viên') {
    candidates = candidates.filter(p => !p.name.toLowerCase().includes('quản lý'));
  }

  const sortedCandidates = candidates.sort(
    (a, b) => (b.startThreshold || 0) - (a.startThreshold || 0)
  );

  // Chọn nhóm có mốc bắt đầu cao nhất mà thâm niên đã đạt. Không dùng endThreshold nữa:
  // trước đây ngày kết thúc là "không bao gồm" nên thâm niên 7, 29, 30 rơi vào khoảng hở
  // và bị lùi về nhóm thấp nhất (mất phụ cấp).
  const match = sortedCandidates.find(p => seniorityDays >= (p.startThreshold || 0));

  const finalPolicy = match || sortedCandidates[sortedCandidates.length - 1] || dummyPolicy;

  return {
    policy: finalPolicy,
    isOfficial: seniorityDays >= 30,
  };
};

// ─── Xếp nhóm lương theo NGÀY (tháng lịch) ────────────────────────────────
// Quy tắc chủ quán: 7 ngày đầu → thử việc → ĐỦ 1 THÁNG LỊCH (đúng ngày đó) → chính thức
// → đủ 12 tháng lịch → chính thức năm 2. Không đóng cứng 30 ngày.
// Mốc của mỗi nhóm lấy từ startThreshold: < 30 là số ngày; >= 30 làm tròn thành số tháng
// (30/31 → 1 tháng, 365/366 → 12 tháng). Hai nhóm trùng mốc → lấy nhóm có startThreshold cao hơn.

const pad2 = (n: number) => String(n).padStart(2, '0');

const daysInMonthOf = (year: number, month: number) =>
  new Date(Date.UTC(year, month, 0)).getUTCDate();

/** Chuẩn hóa về YYYY-MM-DD; trả '' nếu không hợp lệ. */
const normalizeDateStr = (value: unknown): string => {
  const s = String(value ?? '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
};

export const addDaysToDate = (dateStr: string, days: number): string => {
  const [y, m, d] = dateStr.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return `${t.getUTCFullYear()}-${pad2(t.getUTCMonth() + 1)}-${pad2(t.getUTCDate())}`;
};

/** Cộng tháng theo lịch; ngày không tồn tại thì lấy ngày cuối tháng (31/1 + 1 tháng = 28/2). */
export const addMonthsToDate = (dateStr: string, months: number): string => {
  const [y, m, d] = dateStr.split('-').map(Number);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const nd = Math.min(d, daysInMonthOf(ny, nm));
  return `${ny}-${pad2(nm)}-${pad2(nd)}`;
};

const thresholdToDate = (joinDate: string, threshold: number): string => {
  const t = Number(threshold) || 0;
  if (t <= 1) return joinDate;
  if (t < 30) return addDaysToDate(joinDate, t - 1);
  return addMonthsToDate(joinDate, Math.round(t / 30.4375));
};

const isManagerName = (name: string) => String(name || '').toLowerCase().includes('quản lý');
const isManagerPosition = (position: string) =>
  String(position || '').toLowerCase().includes('quản lý');

export interface PolicyTimelineEntry {
  policy: SalaryPolicy;
  /** Ngày đầu tiên nhóm này áp dụng (YYYY-MM-DD); '' = từ ngày vào làm. */
  from: string;
}

export const buildPolicyTimeline = (
  employee: Employee,
  policies: SalaryPolicy[]
): PolicyTimelineEntry[] => {
  const safe = (policies || []).filter(Boolean);
  if (safe.length === 0) return [{ policy: dummyPolicy, from: '' }];

  // Nhóm gán cố định (quản lý...) luôn thắng
  if (employee?.assignedPolicyId) {
    const assigned = safe.find(p => p.id === employee.assignedPolicyId);
    if (assigned) return [{ policy: assigned, from: '' }];
  }

  // Chức danh Quản lý mà chưa gán nhóm → tự lấy nhóm có chữ "quản lý" (quản lý luôn có phụ cấp)
  const managerPolicies = safe.filter(p => isManagerName(p.name));
  if (isManagerPosition(employee?.position) && managerPolicies.length > 0) {
    return [{ policy: managerPolicies[0], from: '' }];
  }

  const nonManager = safe.filter(p => !isManagerName(p.name));
  const candidates = (nonManager.length > 0 ? nonManager : safe)
    .slice()
    .sort((a, b) => (a.startThreshold || 0) - (b.startThreshold || 0));

  const join = normalizeDateStr(employee?.joinDate);
  if (!join) return [{ policy: candidates[0], from: '' }];

  const entries: PolicyTimelineEntry[] = [];
  candidates.forEach(p => {
    const from = thresholdToDate(join, p.startThreshold);
    const last = entries[entries.length - 1];
    if (last && last.from === from) entries[entries.length - 1] = { policy: p, from };
    else entries.push({ policy: p, from });
  });
  entries[0] = { ...entries[0], from: '' }; // bậc đầu áp dụng từ ngày vào làm
  return entries;
};

export const policyOnDate = (timeline: PolicyTimelineEntry[], dateStr: string): SalaryPolicy => {
  for (let i = timeline.length - 1; i >= 0; i--) {
    if (timeline[i].from === '' || timeline[i].from <= dateStr) return timeline[i].policy;
  }
  return timeline[0]?.policy ?? dummyPolicy;
};

/** Chính thức = đã đủ 1 tháng lịch kể từ ngày vào (hoặc được gán nhóm / là quản lý). */
export const isOfficialOnDate = (employee: Employee, dateStr: string): boolean => {
  if (employee?.assignedPolicyId) return true;
  if (isManagerPosition(employee?.position)) return true;
  const join = normalizeDateStr(employee?.joinDate);
  if (!join) return false;
  return dateStr >= addMonthsToDate(join, 1);
};

/** Số năm tròn (đủ 12 tháng lịch) kể từ ngày vào đến ngày `asOf`. */
export const fullYearsOfService = (joinDateStr: string, asOf: string): number => {
  const join = normalizeDateStr(joinDateStr);
  if (!join) return 0;
  let years = 0;
  while (years < 100 && addMonthsToDate(join, 12 * (years + 1)) <= asOf) years++;
  return years;
};

/** Ngày cuối tháng dạng YYYY-MM-DD từ 'YYYY-MM' (không phụ thuộc múi giờ). */
export const monthEndOf = (selectedMonth: string): string => {
  const [y, m] = String(selectedMonth).split('-').map(Number);
  if (!y || !m) return '';
  return `${y}-${pad2(m)}-${pad2(daysInMonthOf(y, m))}`;
};

/** Hôm nay dạng YYYY-MM-DD theo giờ máy (không dùng toISOString vì lệch múi giờ). */
export const todayDateStr = (now: Date = new Date()): string =>
  `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;

/** Ngày dùng để xác định nhóm lương khi xem phiếu: hôm nay nếu còn trong tháng, ngược lại cuối tháng. */
export const payrollAsOfDate = (selectedMonth: string, now: Date = new Date()): string => {
  const end = monthEndOf(selectedMonth);
  const today = todayDateStr(now);
  return end && today > end ? end : today;
};

export const determinePolicyOnDate = (
  employee: Employee,
  policies: SalaryPolicy[],
  dateStr: string
): { policy: SalaryPolicy; isOfficial: boolean } => ({
  policy: policyOnDate(buildPolicyTimeline(employee, policies), dateStr),
  isOfficial: isOfficialOnDate(employee, dateStr),
});

/**
 * Đọc số tiền phạt từ chuỗi đã chuẩn hóa (bỏ dấu, lowercase).
 * Hiểu: "50k", "30000", "30.000", "1.000.000", "30" (=30k). "30.0000" (gõ thừa số 0) hiểu là 30k.
 */
export const parseFineAmount = (normalizedFine: string): number => {
  const kMatch = normalizedFine.match(/(\d+)\s*k\b/i);
  if (kMatch) return parseInt(kMatch[1], 10) * 1000;
  const tokens = normalizedFine.match(/\d+(?:[.,]\d+)*/g);
  if (!tokens) return 0;
  const last = tokens[tokens.length - 1];
  const groups = last.split(/[.,]/);
  const isThousandGrouped = groups.length > 1 && groups.slice(1).every(g => g.length === 3);
  const value = isThousandGrouped ? parseInt(groups.join(''), 10) : parseFloat(last.replace(',', '.'));
  if (!isFinite(value) || value <= 0) return 0;
  return value < 1000 ? Math.round(value * 1000) : Math.round(value);
};

export const calculateEmployeePayroll = (
  emp: Employee,
  selectedMonth: string,
  policies: SalaryPolicy[],
  holidays: Holiday[],
  attendance: AttendanceRecord[],
  overtime: OvertimeRecord[],
  sales: SalesRecord[],
  tetConfig?: TetCampaign,
  _workingDaysFixed: number = 26,
  violationTypes: ViolationType[] = [],
  violationOccurrences: ViolationOccurrence[] = [],
  isResponsibilityApproved: boolean = false,
  shortages: ShortageRecord[] = [],
  advances: AdvanceRecord[] = [],
  existingId?: string,
  carryForwardDebt: number = 0
): PayrollRecord => {
  const parts = (selectedMonth || '').split('-');
  if (parts.length < 2) {
    return {
      id: existingId || generateId(),
      employeeId: emp.id,
      employeeName: emp.name,
      month: selectedMonth || '',
      basicSalary: 0,
      allowance: 0,
      responsibilityPay: 0,
      overtimePay: 0,
      commissionPay: 0,
      seniorityBonus: 0,
      holidayBonus: 0,
      tetBonus: 0,
      tetBonusBefore: 0,
      tetBonusAfter: 0,
      advance: 0,
      shortage: 0,
      fine: 0,
      netPay: 0,
      seniorityDays: 0,
      isOfficial: false,
      hasTetCommitment: false,
      carryForwardDeduction: 0,
      carryForwardDebtOut: 0,
    };
  }

  const [year, month] = parts.map(Number);
  if (isNaN(year) || isNaN(month)) {
    return {
      id: existingId || generateId(),
      employeeId: emp.id,
      employeeName: emp.name,
      month: selectedMonth || '',
      basicSalary: 0,
      allowance: 0,
      responsibilityPay: 0,
      overtimePay: 0,
      commissionPay: 0,
      seniorityBonus: 0,
      holidayBonus: 0,
      tetBonus: 0,
      tetBonusBefore: 0,
      tetBonusAfter: 0,
      advance: 0,
      shortage: 0,
      fine: 0,
      netPay: 0,
      seniorityDays: 0,
      isOfficial: false,
      hasTetCommitment: false,
      carryForwardDeduction: 0,
      carryForwardDebtOut: 0,
    };
  }

  // 1. Xếp nhóm lương theo NGÀY: mỗi ngày công thuộc nhóm đang áp dụng đúng ngày đó
  const timeline = buildPolicyTimeline(emp, policies);
  const policyAt = (dateStr: string) => policyOnDate(timeline, dateStr);

  const dateObj = new Date(year, month, 0);
  const daysInMonthTotal = isNaN(dateObj.getTime()) ? 30 : dateObj.getDate();
  const currentMonthStr = month.toString().padStart(2, '0');
  // Dựng chuỗi ngày cuối tháng thuần chuỗi (toISOString lệch 1 ngày ở múi giờ UTC+7)
  const monthEndStr = `${year}-${currentMonthStr}-${String(daysInMonthTotal).padStart(2, '0')}`;
  const currentPolicy = policyAt(monthEndStr); // nhóm cuối tháng — dùng cho ghi chú/thâm niên
  const isOfficial = isOfficialOnDate(emp, monthEndStr);
  const seniorityAtReference = calculateSeniority(emp.joinDate, monthEndStr);

  // 2. Attendance Stats
  const monthAttendance = attendance.filter(
    a => a.employeeId === emp.id && a.date.startsWith(selectedMonth)
  );

  interface StageUsage {
    policy: SalaryPolicy;
    days: number; // ngày công (Present + Holiday)
    hours: number; // giờ làm (chỉ Present)
    holidayWorked: number; // ngày lễ có đi làm
    sales: number; // doanh số bán trong nhóm này
    otHours: number; // giờ tăng ca trong nhóm này
  }
  const stageUsage = new Map<string, StageUsage>();
  const usageOf = (p: SalaryPolicy): StageUsage => {
    let u = stageUsage.get(p.id);
    if (!u) {
      u = { policy: p, days: 0, hours: 0, holidayWorked: 0, sales: 0, otHours: 0 };
      stageUsage.set(p.id, u);
    }
    return u;
  };

  // Ngày lễ (Holiday) = ngày nghỉ lễ theo quy định → vẫn tính như ngày công để không bị trừ lương cơ bản
  monthAttendance.forEach(a => {
    if (a.status === 'Present' || a.status === 'Holiday') {
      const u = usageOf(policyAt(a.date));
      u.days++;
      if (a.status === 'Present') u.hours += Number(a.hours) || 0;
    }
  });

  for (let d = 1; d <= (daysInMonthTotal || 30); d++) {
    // Hỗ trợ cả 2 format: MM-DD (chuẩn lưu ngày lễ) và YYYY-MM-DD (legacy)
    const dayStr = `${currentMonthStr}-${d.toString().padStart(2, '0')}`;
    const fullDateStr = `${year}-${dayStr}`;
    if (holidays.some(h => h.date === dayStr || h.date === fullDateStr)) {
      // Chỉ tính thưởng ngày lễ nếu nhân viên thực sự đi làm ngày đó
      if (monthAttendance.some(a => a.date === fullDateStr && a.status === 'Present')) {
        usageOf(policyAt(fullDateStr)).holidayWorked++;
      }
    }
  }

  sales
    .filter(s => s.employeeId === emp.id && s.date.startsWith(selectedMonth))
    .forEach(s => {
      usageOf(policyAt(String(s.date).slice(0, 10))).sales += Number(s.salesAmount) || 0;
    });
  overtime
    .filter(ot => ot.employeeId === emp.id && ot.date.startsWith(selectedMonth))
    .forEach(ot => {
      usageOf(policyAt(String(ot.date).slice(0, 10))).otHours += (Number(ot.hours) || 0) / 60;
    });

  // Thứ tự theo thời gian (nhóm thấp → cao)
  const usages: StageUsage[] = timeline
    .map(e => stageUsage.get(e.policy.id))
    .filter((u): u is StageUsage => Boolean(u));
  const workingDays = usages.reduce((sum, u) => sum + u.days, 0);

  // 3. Disciplinary Deductions
  const notes: string[] = [];
  notes.push(
    `Bậc lương cuối tháng: ${currentPolicy.name} (Thâm niên đến ${monthEndStr}: ${seniorityAtReference} ngày)`
  );
  if (usages.filter(u => u.days > 0).length > 1) {
    usages.forEach(u => {
      if (u.days > 0) notes.push(`Đoạn "${u.policy.name}": ${u.days} ngày công.`);
    });
  }

  let lostAttendance = false,
    lostCleaning = false,
    lostCSKH = false,
    lostDinner = false,
    lostHousing = false,
    lostResponsibility = false;
  let disciplinaryDeduction = 0;
  const lostAttendanceByLeave = shouldCutAttendanceAllowanceByLeave(monthAttendance);
  if (lostAttendanceByLeave) {
    lostAttendance = true;
    const authorizedLeaveDays = monthAttendance.filter(a => a.status === 'AuthorizedLeave').length;
    const unauthorizedLeaveDays = monthAttendance.filter(
      a => a.status === 'UnauthorizedLeave'
    ).length;
    notes.push(`Chuyên cần: Mất do CP ${authorizedLeaveDays} ngày, KP ${unauthorizedLeaveDays} ngày.`);
  }

  // Chuẩn hóa chuỗi phạt: bỏ dấu, lowercase, giữ spaces — tránh miss-match do lỗi gõ dấu
  const normVN = (s: string) =>
    s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[đĐ]/g, 'd');

  violationOccurrences
    .filter(vo => vo.employeeId === emp.id && vo.month === selectedMonth)
    .forEach(vo => {
      const vType = violationTypes.find(vt => vt.id === vo.violationTypeId);
      if (vType) {
        const rawPenaltyStr =
          (vo.occurrence === 1 ? vType.fine1 : vo.occurrence === 2 ? vType.fine2 : vType.fine3) ||
          '';
        const pStr = normVN(String(rawPenaltyStr));
        if (pStr.includes('chuyen can')) lostAttendance = true;
        if (pStr.includes('ve sinh')) lostCleaning = true;
        if (pStr.includes('cskh') || pStr.includes('cham soc khach')) lostCSKH = true;
        if (pStr.includes('an toi')) lostDinner = true;
        if (pStr.includes('nha o') || pStr.includes('ho tro o') || pStr.includes('mat o'))
          lostHousing = true;
        if (pStr.includes('trach nhiem')) lostResponsibility = true;

        // Parse số tiền phạt: "50k", "30000", "30.000" (có dấu chấm), "1.000.000"
        const penaltyAmount = parseFineAmount(pStr);
        if (penaltyAmount > 0) {
          disciplinaryDeduction += penaltyAmount;
          notes.push(`Phạt: ${vType.name} (${penaltyAmount.toLocaleString()}đ)`);
        }
      }
    });

  // 4. Basic Salary Calculation
  // Tính từng đoạn (mỗi nhóm lương một đoạn) rồi cộng lại
  let basicActual = 0;
  const unitDailyBase = (p: SalaryPolicy) => {
    const b = Number(p.baseSalary) || 0;
    return (p.salaryType || 'monthly') === 'daily' ? b : b / (daysInMonthTotal || 30);
  };

  if (usages.length === 0) {
    const b = Number(currentPolicy.baseSalary) || 0;
    notes.push(`Lương cơ bản: ${b.toLocaleString()}đ. Chưa có ngày công trong tháng.`);
  }
  usages.forEach(u => {
    const baseSalary = Number(u.policy.baseSalary) || 0;
    if ((u.policy.salaryType || 'monthly') === 'daily') {
      basicActual += Math.round((baseSalary / 11) * u.hours);
      notes.push(
        `Lương cơ bản "${u.policy.name}" (Theo giờ): ${baseSalary.toLocaleString()}đ/ca 11h. Thực tính: ${u.hours}h.`
      );
    } else {
      basicActual += Math.round((baseSalary / (daysInMonthTotal || 30)) * u.days);
      notes.push(
        `Lương cơ bản "${u.policy.name}" (Tháng): ${baseSalary.toLocaleString()}đ. Pro-rated: ${u.days}/${daysInMonthTotal} ngày.`
      );
    }
  });

  // 5. Allowances
  let totalAllowance = 0;
  usages.forEach(u => {
    const p = u.policy;
    const attAll = lostAttendance ? 0 : Number(p.attendanceAllowance) || 0;
    const cleanAll = lostCleaning ? 0 : Number(p.cleaningAllowance) || 0;
    const csAll = lostCSKH ? 0 : Number(p.customerServiceAllowance) || 0;
    const houseAll = lostHousing ? 0 : Number(p.housingAllowance) || 0;
    const dinnerAll = lostDinner ? 0 : Number(p.dinnerAllowance) || 0;
    const stageFactor = daysInMonthTotal > 0 ? u.days / daysInMonthTotal : 0;

    if ((p.salaryType || 'monthly') === 'monthly') {
      totalAllowance +=
        Math.round((attAll + cleanAll + csAll + houseAll) * stageFactor) +
        Math.round(dinnerAll * u.days);
      notes.push(
        `Phụ cấp tháng "${p.name}" (Chuyên cần, VS, CSKH, Nhà): Pro-rated ${u.days}/${daysInMonthTotal}. Cơm: ${dinnerAll.toLocaleString()}đ x ${u.days} ngày.`
      );
    } else {
      totalAllowance += Math.round(dinnerAll * u.days);
      notes.push(`Phụ cấp cơm "${p.name}": ${dinnerAll.toLocaleString()}đ x ${u.days} ngày.`);
    }
  });

  // 6. Responsibility Pay
  let responsibilityPay = 0;
  if (isResponsibilityApproved) {
    if (!lostResponsibility) {
      usages.forEach(u => {
        responsibilityPay += Math.round(
          ((Number(u.policy.responsibilityAllowance) || 0) / (daysInMonthTotal || 30)) * u.days
        );
      });
      notes.push(`Lương trách nhiệm: Duyệt OK. Thực tính pro-rated theo ngày công.`);
    } else {
      notes.push(`Lương trách nhiệm: Bị tước do vi phạm kỷ luật.`);
    }
  } else {
    const hasResponsibility =
      usages.some(u => (Number(u.policy.responsibilityAllowance) || 0) > 0) ||
      (Number(currentPolicy.responsibilityAllowance) || 0) > 0;
    if (hasResponsibility) {
      notes.push(`Lương trách nhiệm: Chưa có phê duyệt (responsibilityApprovals).`);
    }
  }

  // 7. OT, Commission, Seniority — mỗi khoản tính theo nhóm đang áp dụng đúng ngày phát sinh
  let commPay = 0;
  let otPay = 0;
  let otHours = 0;
  let holidayBonus = 0;
  usages.forEach(u => {
    commPay += Math.round(u.sales * ((Number(u.policy.commissionRate) || 0) / 100));
    otPay += Math.round(u.otHours * (Number(u.policy.otRate) || 0));
    otHours += u.otHours;
    holidayBonus += Math.round(u.holidayWorked * unitDailyBase(u.policy));
  });

  if (otPay > 0)
    notes.push(`Tăng ca: ${otHours.toFixed(1)}h, thành tiền ${otPay.toLocaleString()}đ.`);
  if (commPay > 0) notes.push(`Hoa hồng: ${commPay.toLocaleString()}đ.`);

  // 8. Tet Bonus
  let tetBonusBefore = 0;
  let tetBonusAfter = 0;
  if (tetConfig) {
    const monthStr = selectedMonth;
    if (tetConfig.date28Tet && monthStr === tetConfig.date28Tet.slice(0, 7)) {
      if (monthAttendance.some(a => a.date === tetConfig.date28Tet && a.status === 'Present'))
        tetBonusBefore += Number(tetConfig.carAllowance) || 0;
    }
    if (tetConfig.date29Tet && monthStr === tetConfig.date29Tet.slice(0, 7)) {
      if (monthAttendance.some(a => a.date === tetConfig.date29Tet && a.status === 'Present'))
        tetBonusBefore += Number(tetConfig.bonus29Tet) || 0;
    }
    if (tetConfig.date30Tet && monthStr === tetConfig.date30Tet.slice(0, 7)) {
      if (monthAttendance.some(a => a.date === tetConfig.date30Tet && a.status === 'Present'))
        tetBonusBefore += Number(tetConfig.bonus30Tet) || 0;
    }
    if (tetConfig.beforeTetExtraDays && tetConfig.beforeTetExtraDays.length > 0) {
      // Dùng toàn bộ attendance (không chỉ tháng hiện tại) để xử lý ngày extra vượt ranh giới tháng
      const allBeforeExtraPresent = tetConfig.beforeTetExtraDays.every(d =>
        attendance.some(a => a.employeeId === emp.id && a.date === d && a.status === 'Present')
      );
      if (allBeforeExtraPresent && monthStr === tetConfig.beforeTetExtraDays[0].slice(0, 7)) {
        tetBonusBefore += Number(tetConfig.beforeTetExtraBonus) || 0;
      }
    }
    if (tetConfig.afterTetDate && monthStr === tetConfig.afterTetDate.slice(0, 7)) {
      if (monthAttendance.some(a => a.date === tetConfig.afterTetDate && a.status === 'Present'))
        tetBonusAfter += Number(tetConfig.lixiBonus) || 0;
    }
    if (tetConfig.afterTetExtraDays && tetConfig.afterTetExtraDays.length > 0) {
      // Dùng toàn bộ attendance để xử lý ngày extra vượt ranh giới tháng
      const allAfterExtraPresent = tetConfig.afterTetExtraDays.every(d =>
        attendance.some(a => a.employeeId === emp.id && a.date === d && a.status === 'Present')
      );
      if (allAfterExtraPresent && monthStr === tetConfig.afterTetExtraDays[0].slice(0, 7)) {
        tetBonusAfter += Number(tetConfig.afterTetExtraBonus) || 0;
      }
    }
  }

  const seniorityAtMonthEnd = seniorityAtReference;
  // Thưởng thâm niên: số năm tròn theo THÁNG LỊCH (đủ 12 tháng mới tính), theo nhóm cuối tháng
  const yearsOfService = fullYearsOfService(emp.joinDate, monthEndStr);
  const seniorityBonus = isOfficial
    ? yearsOfService * (Number(currentPolicy.seniorityBonusPerYear) || 0)
    : 0;
  if (seniorityBonus > 0) notes.push(`Thưởng thâm niên: ${yearsOfService} năm.`);

  const shortageAmount = shortages
    .filter(s => s.employeeId === emp.id && s.date.startsWith(selectedMonth))
    .reduce((sum, s) => sum + (Number(s.amount) || 0), 0);
  const totalAdvance = advances
    .filter(ad => ad.employeeId === emp.id && ad.date.startsWith(selectedMonth))
    .reduce((sum, ad) => sum + (Number(ad.amount) || 0), 0);

  if (totalAdvance > 0) notes.push(`ỨNG LƯƠNG: -${totalAdvance.toLocaleString()}đ.`);
  if (shortageAmount > 0) notes.push(`THIẾU HỤT: -${shortageAmount.toLocaleString()}đ.`);

  const tetTotal = tetBonusBefore + tetBonusAfter;
  const rawNet = Math.round(
    basicActual +
      totalAllowance +
      responsibilityPay +
      otPay +
      commPay +
      seniorityBonus +
      holidayBonus +
      tetTotal -
      disciplinaryDeduction -
      shortageAmount -
      totalAdvance
  );

  // Carry-forward debt: phần lương âm kỳ này được cộng vào nợ chuyển kỳ sau
  const totalDebt = Number(carryForwardDebt) || 0;
  const available = Math.max(0, rawNet);
  const cfDeduction = Math.min(available, totalDebt);
  const finalNetPay = available - cfDeduction;
  const newDebtThisPeriod = Math.max(0, -rawNet);
  const cfDebtOut = totalDebt - cfDeduction + newDebtThisPeriod;

  if (cfDeduction > 0)
    notes.push(`NỢ KỲ TRƯỚC: -${cfDeduction.toLocaleString()}đ (còn nợ sau kỳ: ${cfDebtOut.toLocaleString()}đ).`);
  if (newDebtThisPeriod > 0)
    notes.push(`LƯƠNG ÂM: ${newDebtThisPeriod.toLocaleString()}đ sẽ trừ vào kỳ sau.`);

  return {
    id: existingId || generateId(),
    employeeId: emp.id,
    employeeName: emp.name,
    month: selectedMonth,
    basicSalary: Number(basicActual) || 0,
    allowance: Number(totalAllowance) || 0,
    responsibilityPay: Number(responsibilityPay) || 0,
    overtimePay: Number(otPay) || 0,
    commissionPay: Number(commPay) || 0,
    seniorityBonus: Number(seniorityBonus) || 0,
    holidayBonus: Number(holidayBonus) || 0,
    tetBonus: tetTotal,
    tetBonusBefore,
    tetBonusAfter,
    advance: Number(totalAdvance) || 0,
    shortage: Number(shortageAmount) || 0,
    fine: Number(disciplinaryDeduction) || 0,
    netPay: isNaN(finalNetPay) ? 0 : finalNetPay,
    seniorityDays: Number(seniorityAtMonthEnd) || 0,
    isOfficial,
    hasTetCommitment: tetTotal > 0 || Boolean(tetConfig),
    calculationNote: notes.join(' | '),
    carryForwardDeduction: cfDeduction,
    carryForwardDebtOut: cfDebtOut,
  };
};

export const calculateStaffRanking = (
  sales: SalesRecord[],
  employees: Employee[],
  month: string
) => {
  const monthSales = sales.filter(s => s.date.startsWith(month));
  const totalStoreSales = monthSales.reduce((sum, s) => sum + (Number(s.salesAmount) || 0), 0);
  const rankings = employees
    .map(emp => {
      const empSales = monthSales.filter(s => s.employeeId === emp.id);
      const totalAmount = empSales.reduce((sum, s) => sum + (Number(s.salesAmount) || 0), 0);
      const contribution = totalStoreSales > 0 ? (totalAmount / totalStoreSales) * 100 : 0;
      return { id: emp.id, name: emp.name, totalAmount, contribution, photoUrl: emp.photoUrl };
    })
    .filter(r => r.totalAmount > 0)
    .sort((a, b) => b.totalAmount - a.totalAmount);
  return rankings.map((r, idx) => ({ ...r, rank: idx + 1 }));
};
