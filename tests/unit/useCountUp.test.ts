import { describe, it, expect } from 'vitest';
import { parseViNumber } from '../../components/shared/useCountUp';

describe('parseViNumber', () => {
  it('đọc số kiểu Việt', () => {
    expect(parseViNumber('1.284')).toEqual({ n: 1284, dec: 0 });
    expect(parseViNumber('3,18')).toEqual({ n: 3.18, dec: 2 });
    expect(parseViNumber('549')).toEqual({ n: 549, dec: 0 });
    expect(parseViNumber('-12,5')).toEqual({ n: -12.5, dec: 1 });
  });
  it('không phải số → null', () => {
    expect(parseViNumber('—')).toBeNull();
    expect(parseViNumber('12 tỷ')).toBeNull();
  });
});
