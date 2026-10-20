import { describe, it, expect } from 'vitest';
import { givenName, greetingWithName } from '../../src/lib/overviewMetrics';

describe('givenName', () => {
  it('lấy từ cuối của họ tên', () => {
    expect(givenName('Ngô Thành Du')).toBe('Du');
    expect(givenName('  Du ')).toBe('Du');
  });
  it('rỗng hoặc email → rỗng', () => {
    expect(givenName('')).toBe('');
    expect(givenName(undefined)).toBe('');
    expect(givenName('abc@gmail.com')).toBe('');
  });
});

describe('greetingWithName', () => {
  it('thêm tên sau dấu phẩy, không có tên thì giữ câu chào', () => {
    const afternoon = new Date(2026, 9, 20, 15, 0);
    expect(greetingWithName(afternoon, 'Ngô Thành Du')).toBe('Chào buổi chiều, Du');
    expect(greetingWithName(afternoon, '')).toBe('Chào buổi chiều');
  });
});
