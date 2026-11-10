import { describe, it, expect } from 'vitest';
import {
  addMonthsToDate,
  buildPolicyTimeline,
  calculateEmployeePayroll,
  determineCurrentPolicy,
  dummyPolicy,
  fullYearsOfService,
  isOfficialOnDate,
  parseFineAmount,
  policyOnDate,
} from '../../src/lib/businessLogic.payroll';
import type {
  AttendanceRecord,
  Employee,
  SalaryPolicy,
  ViolationOccurrence,
  ViolationType,
} from '../../types';

// Bộ nhóm lương giống dữ liệu mặc định của app (Nhóm 3 có mốc 30–30 → trùng mốc với Nhóm 4)
const mk = (p: Partial<SalaryPolicy>): SalaryPolicy => ({ ...dummyPolicy, ...p });
const N1 = mk({
  id: 'n1',
  name: 'Nhóm 1 (7 ngày đầu)',
  salaryType: 'daily',
  baseSalary: 100000,
  startThreshold: 0,
  endThreshold: 7,
  dinnerAllowance: 0,
});
const N2 = mk({
  id: 'n2',
  name: 'Nhóm 2 (Thử việc)',
  salaryType: 'monthly',
  baseSalary: 4500000,
  startThreshold: 8,
  endThreshold: 29,
  attendanceAllowance: 250000,
  cleaningAllowance: 250000,
  customerServiceAllowance: 250000,
  dinnerAllowance: 30000,
  commissionRate: 0.5,
});
const N3 = mk({
  id: 'n3',
  name: 'Nhóm 3 (Chính thức tháng 1)',
  salaryType: 'monthly',
  baseSalary: 4500000,
  startThreshold: 30,
  endThreshold: 30,
});
const N4 = mk({
  id: 'n4',
  name: 'Nhóm 4 (Chính thức năm 1)',
  salaryType: 'monthly',
  baseSalary: 5000000,
  startThreshold: 31,
  endThreshold: 365,
  attendanceAllowance: 500000,
  cleaningAllowance: 500000,
  customerServiceAllowance: 500000,
  housingAllowance: 200000,
  dinnerAllowance: 30000,
  commissionRate: 1,
  seniorityBonusPerYear: 0,
});
const N5 = mk({
  id: 'n5',
  name: 'Nhóm 5 (Chính thức năm 2)',
  salaryType: 'monthly',
  baseSalary: 5500000,
  startThreshold: 366,
  endThreshold: 0,
  attendanceAllowance: 500000,
  cleaningAllowance: 500000,
  customerServiceAllowance: 500000,
  housingAllowance: 200000,
  dinnerAllowance: 30000,
  commissionRate: 1,
  seniorityBonusPerYear: 500000,
});
const QL = mk({
  id: 'ql',
  name: 'Quản lý',
  salaryType: 'monthly',
  baseSalary: 5500000,
  startThreshold: 0,
  endThreshold: 0,
  attendanceAllowance: 500000,
  dinnerAllowance: 30000,
});
const policies = [N1, N2, N3, N4, N5, QL];

const emp = (joinDate: string, extra: Partial<Employee> = {}): Employee =>
  ({
    id: 'e1',
    name: 'NV Test',
    position: 'Nhân viên',
    joinDate,
    photoUrl: '',
    ...extra,
  }) as Employee;

const present = (from: string, to: string): AttendanceRecord[] => {
  const out: AttendanceRecord[] = [];
  const [y, m] = from.split('-').map(Number);
  const start = Number(from.slice(8));
  const end = Number(to.slice(8));
  for (let d = start; d <= end; d++) {
    const date = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    out.push({ id: `a-${date}`, employeeId: 'e1', date, status: 'Present', hours: 11 });
  }
  return out;
};

const payroll = (
  e: Employee,
  month: string,
  attendance: AttendanceRecord[],
  vt: ViolationType[] = [],
  vo: ViolationOccurrence[] = []
) =>
  calculateEmployeePayroll(
    e,
    month,
    policies,
    [],
    attendance,
    [],
    [],
    undefined,
    26,
    vt,
    vo,
    false,
    [],
    []
  );

describe('Xếp nhóm lương theo tháng lịch', () => {
  it('cộng tháng theo lịch, kẹp ngày cuối tháng', () => {
    expect(addMonthsToDate('2026-01-20', 1)).toBe('2026-02-20');
    expect(addMonthsToDate('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonthsToDate('2024-01-31', 1)).toBe('2024-02-29');
    expect(addMonthsToDate('2025-12-15', 1)).toBe('2026-01-15');
  });

  it('vào 20/1: 7 ngày đầu → thử việc từ 27/1 → chính thức đúng 20/2 → năm 2 đúng 20/1 năm sau', () => {
    const tl = buildPolicyTimeline(emp('2026-01-20'), policies);
    // Nhóm 3 trùng mốc 1 tháng với Nhóm 4 → bị bỏ qua
    expect(tl.map(t => t.policy.id)).toEqual(['n1', 'n2', 'n4', 'n5']);
    expect(policyOnDate(tl, '2026-01-20').id).toBe('n1');
    expect(policyOnDate(tl, '2026-01-26').id).toBe('n1');
    expect(policyOnDate(tl, '2026-01-27').id).toBe('n2');
    expect(policyOnDate(tl, '2026-02-19').id).toBe('n2');
    expect(policyOnDate(tl, '2026-02-20').id).toBe('n4');
    expect(policyOnDate(tl, '2027-01-19').id).toBe('n4');
    expect(policyOnDate(tl, '2027-01-20').id).toBe('n5');
  });

  it('vào 31/1: đủ 1 tháng vào 28/2', () => {
    const tl = buildPolicyTimeline(emp('2026-01-31'), policies);
    expect(policyOnDate(tl, '2026-02-27').id).toBe('n2');
    expect(policyOnDate(tl, '2026-02-28').id).toBe('n4');
    expect(isOfficialOnDate(emp('2026-01-31'), '2026-02-27')).toBe(false);
    expect(isOfficialOnDate(emp('2026-01-31'), '2026-02-28')).toBe(true);
  });

  it('quản lý chưa gán nhóm vẫn nhận nhóm Quản lý; nhân viên thường không bao giờ rơi vào nhóm Quản lý', () => {
    const ql = buildPolicyTimeline(emp('2026-01-20', { position: 'Quản lý' }), policies);
    expect(ql).toHaveLength(1);
    expect(ql[0].policy.id).toBe('ql');
    const nv = buildPolicyTimeline(emp('2020-01-01'), policies);
    expect(nv.some(t => t.policy.id === 'ql')).toBe(false);
  });

  it('gán nhóm cố định thì luôn theo nhóm đó', () => {
    const tl = buildPolicyTimeline(emp('2026-01-20', { assignedPolicyId: 'n5' }), policies);
    expect(tl).toHaveLength(1);
    expect(policyOnDate(tl, '2026-01-21').id).toBe('n5');
  });

  it('năm tròn tính theo tháng lịch', () => {
    expect(fullYearsOfService('2025-03-01', '2026-02-28')).toBe(0);
    expect(fullYearsOfService('2025-03-01', '2026-03-01')).toBe(1);
    expect(fullYearsOfService('2024-02-29', '2025-02-28')).toBe(1);
  });

  it('determineCurrentPolicy (theo số ngày) không còn khoảng hở ở thâm niên 7, 29, 30', () => {
    const nonManager = [N1, N2, N3, N4, N5];
    const e = emp('2026-01-01');
    expect(determineCurrentPolicy(e, nonManager, 7).policy.id).toBe('n1');
    expect(determineCurrentPolicy(e, nonManager, 8).policy.id).toBe('n2');
    expect(determineCurrentPolicy(e, nonManager, 29).policy.id).toBe('n2');
    expect(determineCurrentPolicy(e, nonManager, 30).policy.id).not.toBe('n1');
  });
});

describe('Tính lương theo từng đoạn nhóm trong cùng một tháng', () => {
  it('7 ngày đầu chỉ nhận 100k/ngày, không phụ cấp', () => {
    const r = payroll(emp('2026-01-20'), '2026-01', present('2026-01-20', '2026-01-26'));
    expect(r.basicSalary).toBe(700000);
    expect(r.allowance).toBe(0);
    expect(r.isOfficial).toBe(false);
  });

  it('tháng 2 (28 ngày): vào 20/1, đủ 1 tháng đúng 20/2 → 19 ngày thử việc + 9 ngày chính thức', () => {
    const r = payroll(emp('2026-01-20'), '2026-02', present('2026-02-01', '2026-02-28'));
    const basic = Math.round((4500000 / 28) * 19) + Math.round((5000000 / 28) * 9);
    const allowance =
      Math.round(750000 * (19 / 28)) +
      30000 * 19 +
      Math.round(1700000 * (9 / 28)) +
      30000 * 9;
    expect(r.basicSalary).toBe(basic);
    expect(r.allowance).toBe(allowance);
    expect(r.isOfficial).toBe(true);
    expect(r.calculationNote).toContain('19 ngày công');
    expect(r.calculationNote).toContain('9 ngày công');
  });

  it('ăn tối: đi đủ tháng 31 ngày = 930k, đủ tháng 30 ngày = 900k', () => {
    const e = emp('2025-01-01');
    const r31 = payroll(e, '2026-03', present('2026-03-01', '2026-03-31'));
    const r30 = payroll(e, '2026-04', present('2026-04-01', '2026-04-30'));
    // Chỉ lấy phần cơm: allowance - phụ cấp tháng đủ ngày (1.700.000)
    expect(r31.allowance - 1700000).toBe(930000);
    expect(r30.allowance - 1700000).toBe(900000);
  });

  it('nghỉ ngày nào không làm chậm ngày lên chính thức (theo lịch)', () => {
    // Vào 20/1, chỉ đi làm đúng ngày 20/2 → ngày đó đã là chính thức
    const r = payroll(emp('2026-01-20'), '2026-02', present('2026-02-20', '2026-02-20'));
    expect(r.basicSalary).toBe(Math.round(5000000 / 28));
  });

  it('thưởng thâm niên chỉ tính khi đủ 12 tháng lịch', () => {
    const e = emp('2025-03-01');
    const before = payroll(e, '2026-02', present('2026-02-01', '2026-02-28'));
    const after = payroll(e, '2026-03', present('2026-03-01', '2026-03-31'));
    expect(before.seniorityBonus).toBe(0);
    expect(after.seniorityBonus).toBe(500000);
  });
});

describe('Đọc tiền phạt', () => {
  it('hiểu số có dấu chấm và cách gõ thừa số 0', () => {
    expect(parseFineAmount('30.000 / lan')).toBe(30000);
    expect(parseFineAmount('30.0000 / lan')).toBe(30000);
    expect(parseFineAmount('1.000.000')).toBe(1000000);
    expect(parseFineAmount('50k')).toBe(50000);
    expect(parseFineAmount('30000')).toBe(30000);
    expect(parseFineAmount('30')).toBe(30000);
    expect(parseFineAmount('nhac nho')).toBe(0);
    expect(parseFineAmount('tru tien cham soc khach hang')).toBe(0);
  });

  it('phạt "30.000 / lần" thật sự bị trừ 30.000đ', () => {
    const vt: ViolationType[] = [
      { id: 'v1', name: 'Đi trễ', fine1: 'Nhắc nhở', fine2: '30.000 / lần', fine3: 'Cho nghỉ việc' },
    ];
    const vo: ViolationOccurrence[] = [
      { employeeId: 'e1', violationTypeId: 'v1', occurrence: 2, month: '2026-03' },
    ];
    const e = emp('2025-01-01');
    const att = present('2026-03-01', '2026-03-31');
    expect(payroll(e, '2026-03', att, vt, vo).fine).toBe(30000);
  });

  it('"Trừ tiền chăm sóc khách hàng" làm mất phụ cấp CSKH', () => {
    const vt: ViolationType[] = [
      {
        id: 'v2',
        name: 'Dùng điện thoại riêng',
        fine1: 'Nhắc nhở',
        fine2: 'Trừ tiền chăm sóc khách hàng',
        fine3: 'Cho nghỉ việc',
      },
    ];
    const vo: ViolationOccurrence[] = [
      { employeeId: 'e1', violationTypeId: 'v2', occurrence: 2, month: '2026-03' },
    ];
    const e = emp('2025-01-01');
    const att = present('2026-03-01', '2026-03-31');
    const without = payroll(e, '2026-03', att);
    const withViolation = payroll(e, '2026-03', att, vt, vo);
    expect(without.allowance - withViolation.allowance).toBe(500000);
  });
});
