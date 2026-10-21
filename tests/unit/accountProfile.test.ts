import { describe, expect, it } from 'vitest';
import {
  autoShortName, normalizeFullName, titleCaseName, resolveNames, passwordStrength, generatePassword,
  resolvePermissions, sanitizePermissions, isSessionValid, relativeTime, isStaleAccount, LoginLimiter, clientBackoffSeconds,
} from '../../src/lib/accountProfile';

describe('họ tên', () => {
  it('tên gọi = từ cuối', () => {
    expect(autoShortName('Ngô Thành Du')).toBe('Du');
    expect(autoShortName('  Lan  ')).toBe('Lan');
    expect(autoShortName('a@b.com')).toBe('');
  });
  it('chuẩn hóa & viết hoa', () => {
    expect(normalizeFullName('  ngô   thành du ')).toBe('ngô thành du');
    expect(titleCaseName('ngô  THÀNH du')).toBe('Ngô Thành Du');
  });
  it('resolveNames: mới, cũ, thiếu', () => {
    expect(resolveNames({ full_name: 'Ngô Thành Du' }, 'x@y.com')).toEqual({ fullName: 'Ngô Thành Du', shortName: 'Du', missingFullName: false });
    expect(resolveNames({ full_name: 'Ngô Thành Du', short_name: 'Anh Du' }).shortName).toBe('Anh Du');
    expect(resolveNames({ display_name: 'Trần Văn Bình' }).shortName).toBe('Bình');
    const old = resolveNames({ display_name: 'thungan1' }, 'thungan1@cfobrain.local');
    expect(old.missingFullName).toBe(true);
    expect(old.fullName).toBe('');
  });
});

describe('mật khẩu', () => {
  it('đánh giá độ mạnh', () => {
    expect(passwordStrength('abc').level).toBe('weak');
    expect(passwordStrength('12345678').level).toBe('weak');
    expect(passwordStrength('Abcdef12').level).toBe('fair');
    expect(passwordStrength('Abcdef12!xyz').level).toBe('strong');
  });
  it('generatePassword đủ loại ký tự và mạnh', () => {
    for (let i = 0; i < 20; i++) {
      const p = generatePassword();
      expect(p).toHaveLength(10);
      expect(/[a-z]/.test(p) && /[A-Z]/.test(p) && /\d/.test(p)).toBe(true);
      expect(passwordStrength(p).level).not.toBe('weak');
    }
  });
});

describe('quyền chi tiết', () => {
  it('mặc định theo chức vụ, owner luôn đủ', () => {
    expect(resolvePermissions('cashier').viewCost).toBe(false);
    expect(resolvePermissions('manager').viewPayroll).toBe(true);
    expect(resolvePermissions('manager', { viewPayroll: false }).viewPayroll).toBe(false);
    expect(resolvePermissions('owner', { viewCost: false }).viewCost).toBe(true);
  });
  it('ghi đè riêng & lọc rác', () => {
    expect(resolvePermissions('cashier', { viewCost: true }).viewCost).toBe(true);
    expect(sanitizePermissions({ viewCost: true, hack: true, editPrice: 'x' })).toEqual({ viewCost: true });
  });
});

describe('đăng xuất từ xa', () => {
  const after = Date.parse('2026-10-21T10:00:00Z');
  it('phiên cũ bị vô hiệu, phiên mới hợp lệ', () => {
    expect(isSessionValid(after / 1000 - 3600, new Date(after).toISOString())).toBe(false);
    expect(isSessionValid(after / 1000 + 5, new Date(after).toISOString())).toBe(true);
    expect(isSessionValid(1, null)).toBe(true);
    expect(isSessionValid(undefined, after)).toBe(true);
  });
});

describe('thời gian', () => {
  const now = Date.parse('2026-10-21T12:00:00Z');
  it('tương đối', () => {
    expect(relativeTime(null, now)).toBe('Chưa từng đăng nhập');
    expect(relativeTime('2026-10-21T11:59:30Z', now)).toBe('Vừa xong');
    expect(relativeTime('2026-10-21T10:00:00Z', now)).toBe('2 giờ trước');
    expect(relativeTime('2026-10-11T12:00:00Z', now)).toBe('10 ngày trước');
  });
  it('lâu không dùng', () => {
    expect(isStaleAccount('2026-06-01T00:00:00Z', null, now)).toBe(true);
    expect(isStaleAccount('2026-10-01T00:00:00Z', null, now)).toBe(false);
    expect(isStaleAccount(null, '2026-01-01T00:00:00Z', now)).toBe(true);
  });
});

describe('giới hạn đăng nhập sai', () => {
  it('khóa sau 5 lần, thành công thì xóa', () => {
    const l = new LoginLimiter(5, 600_000, 300_000);
    for (let i = 0; i < 4; i++) expect(l.fail('a', 1000 + i)).toBe(0);
    expect(l.fail('a', 2000)).toBe(300);
    expect(l.retryAfter('a', 2000 + 100_000)).toBe(200);
    expect(l.retryAfter('a', 2000 + 300_001)).toBe(0);
    l.success('a');
    expect(l.retryAfter('a', 2500)).toBe(0);
  });
  it('backoff phía trình duyệt', () => {
    expect([0, 2, 3, 4, 5, 9].map(clientBackoffSeconds)).toEqual([0, 0, 2, 4, 8, 60]);
  });
});

import { describeAuditEntry } from '../../src/lib/accountProfile';
describe('nhật ký', () => {
  it('mô tả dòng nhật ký', () => {
    expect(describeAuditEntry({ action: 'role', snapshot: { actor_name: 'Du', target_name: 'Lan', from: 'cashier', to: 'manager' } }))
      .toBe('Du đã đổi chức vụ của Lan: Thu ngân → Quản lý');
    expect(describeAuditEntry({ action: 'lock', snapshot: { actor_name: 'Du', target_name: 'Lan' } })).toBe('Du đã khóa tài khoản Lan');
    expect(describeAuditEntry({ action: 'new-device', snapshot: { target_name: 'Lan' } })).toBe('Lan đăng nhập từ một thiết bị mới');
  });
});
