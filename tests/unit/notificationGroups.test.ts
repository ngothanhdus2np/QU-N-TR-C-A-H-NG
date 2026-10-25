import { describe, expect, it } from 'vitest';
import { alertSubject, groupAlerts } from '../../components/layout/notificationGroups';
import type { AppAlert } from '../../types';

const mk = (id: string, type: AppAlert['type'], severity: AppAlert['severity'], title: string): AppAlert => ({
  id, type, severity, title, message: 'm', createdAt: '2026-10-25',
});

describe('groupAlerts', () => {
  it('gom cảnh báo cùng loại và cùng mức độ thành một nhóm', () => {
    const groups = groupAlerts([
      mk('1', 'low_stock', 'critical', 'Hết hàng: A'),
      mk('2', 'low_stock', 'warning', 'Sắp hết: B'),
      mk('3', 'low_stock', 'critical', 'Hết hàng: C'),
      mk('4', 'low_stock', 'warning', 'Sắp hết: D'),
    ]);
    expect(groups).toHaveLength(2);
    expect(groups[0].label).toBe('Hết hàng');
    expect(groups[0].alerts.map(a => a.id)).toEqual(['1', '3']);
    expect(groups[1].alerts.map(a => a.id)).toEqual(['2', '4']);
  });

  it('nhóm nghiêm trọng xếp trước dù xuất hiện sau', () => {
    const groups = groupAlerts([
      mk('1', 'overdue_debt', 'warning', 'Công nợ chưa thanh toán: X'),
      mk('2', 'low_stock', 'critical', 'Hết hàng: A'),
    ]);
    expect(groups[0].type).toBe('low_stock');
  });

  it('doanh thu thấp không bị gom với nhau', () => {
    const groups = groupAlerts([
      mk('a', 'revenue_drop', 'warning', 'Doanh thu hôm qua thấp bất thường'),
      mk('b', 'revenue_drop', 'warning', 'Doanh thu hôm qua thấp bất thường'),
    ]);
    expect(groups).toHaveLength(2);
  });

  it('tách tên đối tượng sau dấu hai chấm', () => {
    expect(alertSubject(mk('1', 'low_stock', 'critical', 'Hết hàng: GIÀY A: đen'))).toBe('GIÀY A: đen');
    expect(alertSubject(mk('2', 'revenue_drop', 'warning', 'Doanh thu hôm qua thấp bất thường'))).toBe('Doanh thu hôm qua thấp bất thường');
  });

  it('danh sách rỗng', () => {
    expect(groupAlerts([])).toEqual([]);
  });
});
