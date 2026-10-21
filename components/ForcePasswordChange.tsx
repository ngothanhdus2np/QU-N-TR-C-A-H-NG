import React, { useState } from 'react';
import { Eye, EyeOff, KeyRound, Loader2, Wand2 } from 'lucide-react';
import { changeMyPassword, useMyAccount } from '../services/myAccount';
import { generatePassword, passwordProblem, passwordStrength } from '../src/lib/accountProfile';
import { PasswordMeter } from './settings/tabs/accountsParts';

/** Chặn toàn màn hình cho đến khi tài khoản mới / vừa được đặt lại mật khẩu tự đặt mật khẩu của riêng mình. */
export default function ForcePasswordChange() {
  const me = useMyAccount();
  const [pw, setPw] = useState('');
  const [again, setAgain] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const problem = passwordProblem(pw);
    if (problem) return setError(problem);
    if (passwordStrength(pw).level === 'weak') return setError('Mật khẩu còn quá yếu — thêm chữ hoa, số hoặc dài hơn.');
    if (pw !== again) return setError('Hai lần nhập mật khẩu chưa giống nhau.');
    setBusy(true);
    const r = await changeMyPassword(pw);
    setBusy(false);
    if (!r.ok) setError(r.error ?? 'Không đổi được mật khẩu.');
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/40 px-4 backdrop-blur-sm">
      <form onSubmit={submit} className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl">
        <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
          <KeyRound className="h-5 w-5" />
        </div>
        <h2 className="text-lg font-bold text-slate-800">
          Xin chào{me.shortName ? `, ${me.shortName}` : ''} — hãy tự đặt mật khẩu của bạn
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Mật khẩu hiện tại do người quản lý đặt hộ. Đặt mật khẩu riêng để chỉ mình bạn biết.
        </p>
        <div className="relative mt-4">
          <input
            type={show ? 'text' : 'password'}
            value={pw}
            onChange={e => setPw(e.target.value)}
            autoComplete="new-password"
            placeholder="Mật khẩu mới (từ 8 ký tự)"
            className="w-full rounded-xl border border-slate-200 py-2.5 pl-3 pr-20 text-sm outline-none focus:border-indigo-300"
          />
          <div className="absolute right-1.5 top-1/2 flex -translate-y-1/2 gap-0.5">
            <button type="button" onClick={() => { const g = generatePassword(); setPw(g); setAgain(g); setShow(true); }} title="Tạo mật khẩu ngẫu nhiên" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-indigo-600">
              <Wand2 className="h-4 w-4" />
            </button>
            <button type="button" onClick={() => setShow(s => !s)} aria-label={show ? 'Ẩn' : 'Hiện'} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100">
              {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>
        <PasswordMeter password={pw} />
        <input
          type={show ? 'text' : 'password'}
          value={again}
          onChange={e => setAgain(e.target.value)}
          autoComplete="new-password"
          placeholder="Nhập lại mật khẩu mới"
          className="mt-3 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-indigo-300"
        />
        {error && <p className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-600">{error}</p>}
        <button type="submit" disabled={busy} className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60">
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Lưu mật khẩu và tiếp tục
        </button>
      </form>
    </div>
  );
}
