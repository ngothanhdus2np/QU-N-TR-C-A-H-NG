import { describe, expect, it } from 'vitest';
import { cleanDisplayName } from '../../services/displayName';
import { greetingWithName } from '../../src/lib/overviewMetrics';

describe('cleanDisplayName', () => {
  it('gọn khoảng trắng và cắt 60 ký tự', () => {
    expect(cleanDisplayName('  Ngô   Thành  Du ')).toBe('Ngô Thành Du');
    expect(cleanDisplayName('a'.repeat(80))).toHaveLength(60);
    expect(cleanDisplayName('   ')).toBe('');
  });
});

describe('lời chào có tên', () => {
  const noon = new Date(2026, 9, 21, 12, 0, 0);
  it('"Ngô Thành Du" → "Chào buổi trưa, Du"', () => {
    expect(greetingWithName(noon, cleanDisplayName('Ngô Thành Du'))).toBe('Chào buổi trưa, Du');
    expect(greetingWithName(noon, 'Du')).toBe('Chào buổi trưa, Du');
  });
  it('chưa có tên hoặc là email → chỉ lời chào', () => {
    expect(greetingWithName(noon, '')).toBe('Chào buổi trưa');
    expect(greetingWithName(noon, 'admin@cfobrain.local')).toBe('Chào buổi trưa');
  });
});
