import { describe, it, expect } from 'vitest';
import { splitNumberText } from '../../components/shared/pageCountUp';

describe('splitNumberText', () => {
  it('đọc số có đơn vị', () => {
    expect(splitNumberText('1.284.500 đ')).toEqual({ n: 1284500, dec: 0, suffix: ' đ' });
    expect(splitNumberText('12,5%')).toEqual({ n: 12.5, dec: 1, suffix: '%' });
    expect(splitNumberText('36')).toEqual({ n: 36, dec: 0, suffix: '' });
    expect(splitNumberText(' 549 ')?.n).toBe(549);
  });
  it('bỏ qua mã, SĐT, ngày, số sai cụm', () => {
    expect(splitNumberText('0912345678')).toBeNull();
    expect(splitNumberText('8934567890123')).toBeNull();
    expect(splitNumberText('21/10/2026')).toBeNull();
    expect(splitNumberText('12.34')).toBeNull();
    expect(splitNumberText('007')).toBeNull();
    expect(splitNumberText('SP001')).toBeNull();
    expect(splitNumberText('12 tỷ rưỡi')).toBeNull();
  });
});
