import React from 'react';
import { passwordStrength, type AccountRole } from '../../../src/lib/accountProfile';

export const ROLE_COLOR: Record<AccountRole, { chip: string; avatar: string }> = {
  cashier: { chip: 'bg-blue-50 text-blue-600 border-blue-100', avatar: 'bg-blue-100 text-blue-700' },
  manager: { chip: 'bg-amber-50 text-amber-600 border-amber-100', avatar: 'bg-amber-100 text-amber-700' },
  owner: { chip: 'bg-rose-50 text-rose-600 border-rose-100', avatar: 'bg-rose-100 text-rose-700' },
};

/** Ký tự đầu của họ + chữ cuối ("Ngô Thành Du" → "ND"), màu theo chức vụ. */
export const initialsOf = (name: string): string => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  const a = parts[0][0] ?? '';
  const b = parts.length > 1 ? parts[parts.length - 1][0] ?? '' : '';
  return (a + b).toLocaleUpperCase('vi');
};

export const Avatar: React.FC<{ name: string; role: AccountRole; locked?: boolean; size?: number }> = ({ name, role, locked, size = 40 }) => (
  <div
    className={`flex shrink-0 items-center justify-center rounded-full text-sm font-bold ${locked ? 'bg-slate-100 text-slate-400' : ROLE_COLOR[role].avatar}`}
    style={{ width: size, height: size }}
    aria-hidden="true"
  >
    {initialsOf(name)}
  </div>
);

const METER: Record<string, { w: string; bar: string; text: string }> = {
  weak: { w: 'w-1/3', bar: 'bg-rose-400', text: 'text-rose-500' },
  fair: { w: 'w-2/3', bar: 'bg-amber-400', text: 'text-amber-600' },
  strong: { w: 'w-full', bar: 'bg-emerald-500', text: 'text-emerald-600' },
};

export const PasswordMeter: React.FC<{ password: string }> = ({ password }) => {
  if (!password) return null;
  const { level, label } = passwordStrength(password);
  const m = METER[level];
  return (
    <div className="mt-1.5 flex items-center gap-2" aria-live="polite">
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
        <div className={`h-full rounded-full transition-all ${m.w} ${m.bar}`} />
      </div>
      <span className={`text-[11px] font-medium ${m.text}`}>{label}</span>
    </div>
  );
};
