import type { AppAlert } from '../../types';

export interface AlertGroup {
  key: string;
  type: AppAlert['type'];
  severity: AppAlert['severity'];
  /** Tên nhóm, ví dụ "Hết hàng". */
  label: string;
  alerts: AppAlert[];
}

/** Trang mở ra khi bấm vào cảnh báo của từng loại. */
export const ALERT_TARGET_PAGE: Record<AppAlert['type'], string> = {
  low_stock: 'goods',
  overdue_debt: 'suppliers',
  revenue_drop: 'overview',
};

/** Đơn vị đếm hiển thị cạnh số lượng của nhóm. */
export const ALERT_UNIT: Record<AppAlert['type'], string> = {
  low_stock: 'sản phẩm',
  overdue_debt: 'nhà cung cấp',
  revenue_drop: 'cảnh báo',
};

/** Phần tiêu đề trước dấu ":" — "Hết hàng: Dép X" → "Hết hàng". */
export const alertLabel = (alert: AppAlert) => {
  const idx = alert.title.indexOf(':');
  return idx > 0 ? alert.title.slice(0, idx).trim() : alert.title;
};

/** Phần tiêu đề sau dấu ":" — tên sản phẩm / nhà cung cấp. Không có ":" thì giữ nguyên tiêu đề. */
export const alertSubject = (alert: AppAlert) => {
  const idx = alert.title.indexOf(':');
  return idx > 0 ? alert.title.slice(idx + 1).trim() : alert.title;
};

/** Gom cảnh báo cùng loại + cùng mức độ + cùng nhãn thành một nhóm; nhóm nghiêm trọng xếp trước, giữ thứ tự xuất hiện. */
export const groupAlerts = (alerts: AppAlert[]): AlertGroup[] => {
  const map = new Map<string, AlertGroup>();
  for (const alert of alerts) {
    const label = alertLabel(alert);
    const key = `${alert.type}|${alert.severity}|${alert.type === 'revenue_drop' ? alert.id : label}`;
    const existing = map.get(key);
    if (existing) existing.alerts.push(alert);
    else map.set(key, { key, type: alert.type, severity: alert.severity, label, alerts: [alert] });
  }
  const groups = [...map.values()];
  return groups
    .map((group, index) => ({ group, index }))
    .sort((a, b) => Number(b.group.severity === 'critical') - Number(a.group.severity === 'critical') || a.index - b.index)
    .map(entry => entry.group);
};
