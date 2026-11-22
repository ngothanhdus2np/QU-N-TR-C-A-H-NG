import React from 'react';
import { SalaryPolicy } from '../../types';
import {
  Plus,
  ChevronRight,
  Save,
  Trash2,
  Settings,
  Layers,
  CalendarCheck,
  Sparkles,
  ShieldCheck as ResponsibilityIcon,
  Info,
  HeartHandshake,
  Home,
  Utensils,
  Timer,
  Shield,
  Banknote,
} from 'lucide-react';

interface Props {
  policies: SalaryPolicy[];
  selectedPolicyId: string | null;
  setSelectedPolicyId: (id: string | null) => void;
  policyForm: Partial<SalaryPolicy>;
  setPolicyForm: (form: Partial<SalaryPolicy>) => void;
  onSavePolicy: () => void;
  onRemovePolicy: (id: string) => void;
  onAddNewPolicy: () => void;
}

const AllowanceInput = ({
  icon: Icon,
  label,
  value,
  onChange,
  color = 'text-emerald-600',
}: any) => (
  <div className="bg-white p-4 rounded-2xl border border-slate-100 focus-within:border-indigo-200 transition-all shadow-sm flex items-center justify-between">
    <div className="flex items-center gap-3">
      <div className="p-2 bg-slate-50 rounded-xl shadow-sm">
        <Icon className={`w-3.5 h-3.5 ${color}`} />
      </div>
      <span className="text-xs font-normal text-slate-500">
        {label}
      </span>
    </div>
    <input
      type="number"
      value={value || 0}
      onChange={e => onChange(Number(e.target.value))}
      className="w-32 bg-transparent border-none outline-none font-normal text-slate-800 text-right text-sm"
    />
  </div>
);

const AllowanceRow = ({ icon: Icon, label, value, color = 'text-slate-400' }: any) => (
  <div className="flex items-center justify-between border-b border-slate-50 py-2 last:border-none">
    <div className="flex items-center gap-2.5">
      <Icon className={`h-3.5 w-3.5 ${color}`} />
      <span className="text-sm text-slate-600">{label}</span>
    </div>
    <span className="text-sm tabular-nums text-slate-800">{(value || 0).toLocaleString()}đ</span>
  </div>
);

const MechanismsSalarySubTab: React.FC<Props> = ({
  policies,
  selectedPolicyId,
  setSelectedPolicyId,
  policyForm,
  setPolicyForm,
  onSavePolicy,
  onRemovePolicy,
  onAddNewPolicy,
}) => {
  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 items-start gap-6 pb-8 md:grid-cols-2 xl:grid-cols-3">
        {policies.map(p => {
          const totalFixedIncome =
            (p.baseSalary || 0) +
            (p.attendanceAllowance || 0) +
            (p.cleaningAllowance || 0) +
            (p.customerServiceAllowance || 0) +
            (p.housingAllowance || 0) +
            (p.responsibilityAllowance || 0);
          const isSelected = selectedPolicyId === p.id;
          return (
            <div
              key={p.id}
              onClick={() => {
                setSelectedPolicyId(p.id);
                setTimeout(
                  () =>
                    document
                      .getElementById('policy-editor')
                      ?.scrollIntoView({ behavior: 'smooth' }),
                  100
                );
              }}
              className={`group relative flex cursor-pointer flex-col rounded-2xl border bg-white p-6 transition-colors ${isSelected ? 'border-indigo-500 ring-2 ring-indigo-100' : 'border-slate-200 hover:border-slate-300'}`}
            >
              <div className="mb-4 flex items-start gap-3">
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${isSelected ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-500'}`}
                >
                  <Layers className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <h4 className="break-words text-base font-semibold text-slate-900">{p.name}</h4>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-600">
                      {p.salaryType === 'monthly' ? 'Lương tháng' : 'Lương ngày'}
                    </span>
                    <span className="break-all text-slate-400">Mã: {p.id}</span>
                  </div>
                </div>
              </div>

              <div className="mb-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="mb-1 flex items-center gap-2 text-xs text-slate-500">
                  <Banknote className="h-4 w-4 text-slate-400" />
                  Gói thu nhập cố định
                </div>
                <p className="text-2xl font-semibold tabular-nums text-slate-900">
                  {totalFixedIncome.toLocaleString()}đ
                </p>
                <p className="mt-1 text-xs text-slate-400">Chưa gồm hoa hồng, ăn tối, tăng ca</p>
              </div>

              <div className="mb-4 flex items-center justify-between rounded-xl border border-slate-100 px-4 py-3 text-sm">
                <span className="flex items-center gap-2 text-xs text-slate-500">
                  <Timer className="h-4 w-4 text-slate-400" />
                  Thâm niên nhảy bậc
                </span>
                <span className="flex items-center gap-2 font-medium tabular-nums text-slate-800">
                  {p.startThreshold} ngày
                  <ChevronRight className="h-3.5 w-3.5 text-slate-300" />
                  {p.endThreshold === 0 ? 'không giới hạn' : `${p.endThreshold} ngày`}
                </span>
              </div>

              <div className="flex-1">
                <div className="flex items-baseline justify-between border-b border-slate-100 pb-3">
                  <span className="text-sm text-slate-500">Lương cơ bản</span>
                  <span className="text-lg font-semibold tabular-nums text-slate-900">
                    {(p.baseSalary || 0).toLocaleString()}đ
                  </span>
                </div>

                <p className="mb-1 mt-4 text-xs font-medium text-slate-500">Phụ cấp</p>
                <AllowanceRow icon={CalendarCheck} label="Chuyên cần" value={p.attendanceAllowance} />
                <AllowanceRow icon={Sparkles} label="Vệ sinh" value={p.cleaningAllowance} />
                <AllowanceRow icon={HeartHandshake} label="Chăm sóc khách hàng" value={p.customerServiceAllowance} />
                <AllowanceRow icon={Utensils} label="Ăn tối (mỗi ngày)" value={p.dinnerAllowance} />
                <AllowanceRow icon={Home} label="Hỗ trợ chỗ ở" value={p.housingAllowance} />
                <AllowanceRow icon={Shield} label="Trách nhiệm" value={p.responsibilityAllowance} />

                <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4">
                  <div>
                    <p className="text-xs text-slate-500">Hoa hồng</p>
                    <p className="text-sm font-medium tabular-nums text-slate-900">{p.commissionRate || 0}%</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Đơn giá tăng ca</p>
                    <p className="text-sm font-medium tabular-nums text-slate-900">
                      {(p.otRate || 0).toLocaleString()}đ/giờ
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4">
                <button
                  onClick={e => {
                    e.stopPropagation();
                    onRemovePolicy(p.id);
                  }}
                  aria-label={`Xóa nhóm lương ${p.name}`}
                  title="Xóa nhóm lương"
                  className="rounded-lg p-2 text-slate-300 transition-colors hover:bg-rose-50 hover:text-rose-500"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
                <div className="rounded-lg bg-slate-100 px-4 py-2 text-sm font-medium text-slate-700 transition-colors group-hover:bg-indigo-600 group-hover:text-white">
                  Sửa cơ chế
                </div>
              </div>
            </div>
          );
        })}
        <button
          onClick={onAddNewPolicy}
          className="flex min-h-[200px] flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-slate-200 p-8 text-slate-400 transition-colors hover:border-indigo-300 hover:text-indigo-500"
        >
          <Plus className="h-8 w-8" />
          <span className="text-sm font-medium">Thêm nhóm lương</span>
        </button>
      </div>

      {selectedPolicyId && (
        <div
          id="policy-editor"
          className="bg-white rounded-2xl border border-slate-200 shadow-sm p-10 space-y-12 animate-in slide-in-from-top-4 duration-500 scroll-mt-20"
        >
          <div className="flex items-center justify-between border-b border-slate-50 pb-8">
            <div className="flex items-center gap-5">
              <div className="p-4 bg-indigo-600 text-white rounded-xl shadow-sm">
                <Settings className="w-8 h-8" />
              </div>
              <div>
                <h4 className="text-3xl font-semibold text-slate-900">
                  Cấu hình: {policyForm.name}
                </h4>
                <p className="text-xs font-normal text-slate-400 mt-1">
                  Chỉnh sửa điều kiện nhảy bậc và phụ cấp
                </p>
              </div>
            </div>
            <div className="flex gap-4">
              <button
                onClick={() => setSelectedPolicyId(null)}
                className="px-8 py-5 rounded-2xl font-normal text-xs text-slate-400"
              >
                Hủy
              </button>
              <button
                onClick={onSavePolicy}
                className="bg-indigo-600 text-white px-12 py-5 rounded-2xl font-normal text-xs shadow-sm flex items-center gap-4 hover:bg-black transition-all"
              >
                <Save className="w-6 h-6" /> Lưu cơ chế
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-16">
            <div className="xl:col-span-2 space-y-12">
              <div className="p-8 bg-indigo-50 rounded-2xl border border-indigo-100 space-y-8">
                <div className="flex items-center gap-3 border-b border-indigo-200 pb-4">
                  <Timer className="w-6 h-6 text-indigo-600" />
                  <h5 className="text-xs font-semibold text-indigo-900">
                    Điều kiện thời gian (nhảy bậc tự động)
                  </h5>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-10">
                  <div className="space-y-4">
                    <label className="text-xs font-normal text-slate-500 ml-1">
                      Mốc bắt đầu (ngày công tác)
                    </label>
                    <div className="relative">
                      <input
                        type="number"
                        value={policyForm.startThreshold || 0}
                        onChange={e =>
                          setPolicyForm({
                            ...policyForm,
                            startThreshold: Number(e.target.value),
                          })
                        }
                        className="w-full px-8 py-5 bg-white border-2 border-indigo-200 rounded-xl text-xl font-normal text-indigo-900 outline-none focus:border-indigo-500 transition-all"
                      />
                      <span className="absolute right-8 top-1/2 -translate-y-1/2 text-xs font-normal text-slate-300">
                        ngày
                      </span>
                    </div>
                  </div>
                  <div className="space-y-4">
                    <label className="text-xs font-normal text-slate-500 ml-1">
                      Mốc kết thúc (0 = không giới hạn)
                    </label>
                    <div className="relative">
                      <input
                        type="number"
                        value={policyForm.endThreshold || 0}
                        onChange={e =>
                          setPolicyForm({
                            ...policyForm,
                            endThreshold: Number(e.target.value),
                          })
                        }
                        className="w-full px-8 py-5 bg-white border-2 border-indigo-200 rounded-xl text-xl font-normal text-indigo-900 outline-none focus:border-indigo-500 transition-all"
                      />
                      <div className="absolute right-8 top-1/2 -translate-y-1/2 flex items-center gap-2">
                        {policyForm.endThreshold === 0 && (
                          <span className="text-2xl font-normal text-indigo-400">∞</span>
                        )}
                        <span className="text-xs font-normal text-slate-300">
                          {policyForm.endThreshold === 0 ? 'trở đi' : 'ngày'}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
                <div className="flex items-start gap-4 p-4 bg-indigo-100/50 rounded-2xl border border-indigo-200/50">
                  <Info className="w-5 h-5 text-indigo-600 mt-1" />
                  <p className="text-xs text-indigo-800 font-normal leading-relaxed">
                    Gợi ý: Hệ thống sẽ tự động gán bậc lương dựa trên số ngày nhân viên đã
                    làm việc. Nếu mốc Kết thúc là 0, bậc này sẽ kéo dài mãi mãi cho đến khi
                    có bậc cao hơn.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-10">
                <div className="space-y-2">
                  <label className="text-xs font-normal text-slate-400 ml-1">
                    Tên nhóm
                  </label>
                  <input
                    type="text"
                    value={policyForm.name || ''}
                    onChange={e => setPolicyForm({ ...policyForm, name: e.target.value })}
                    className="w-full px-6 py-4 bg-slate-50 border-none rounded-2xl text-base font-normal outline-none"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-normal text-slate-400 ml-1">
                    Lương gốc (đ)
                  </label>
                  <input
                    type="number"
                    value={policyForm.baseSalary || 0}
                    onChange={e =>
                      setPolicyForm({ ...policyForm, baseSalary: Number(e.target.value) })
                    }
                    className="w-full px-6 py-4 bg-slate-50 border-none rounded-2xl text-base font-normal outline-none"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-normal text-slate-400 ml-1">
                    Đơn giá tăng ca (đ/giờ)
                  </label>
                  <input
                    type="number"
                    value={policyForm.otRate || 0}
                    onChange={e =>
                      setPolicyForm({ ...policyForm, otRate: Number(e.target.value) })
                    }
                    className="w-full px-6 py-4 bg-slate-50 border-none rounded-2xl text-base font-normal outline-none"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-normal text-slate-400 ml-1">
                    Hoa hồng (%)
                  </label>
                  <input
                    type="number"
                    value={policyForm.commissionRate || 0}
                    onChange={e =>
                      setPolicyForm({
                        ...policyForm,
                        commissionRate: Number(e.target.value),
                      })
                    }
                    className="w-full px-6 py-4 bg-slate-50 border-none rounded-2xl text-base font-normal outline-none"
                  />
                </div>
              </div>
            </div>
            <div className="space-y-8 bg-slate-50 p-8 rounded-2xl border border-slate-100">
              <div className="flex items-center gap-3 border-b border-slate-200 pb-4">
                <Sparkles className="w-6 h-6 text-emerald-500" />
                <h5 className="text-xs font-semibold text-slate-800">
                  Phụ cấp cố định
                </h5>
              </div>
              <div className="space-y-5">
                <AllowanceInput
                  icon={CalendarCheck}
                  label="Chuyên cần"
                  value={policyForm.attendanceAllowance}
                  onChange={(v: number) =>
                    setPolicyForm({ ...policyForm, attendanceAllowance: v })
                  }
                />
                <AllowanceInput
                  icon={Sparkles}
                  label="Vệ sinh"
                  value={policyForm.cleaningAllowance}
                  onChange={(v: number) =>
                    setPolicyForm({ ...policyForm, cleaningAllowance: v })
                  }
                />
                <AllowanceInput
                  icon={HeartHandshake}
                  label="Chăm sóc khách hàng"
                  value={policyForm.customerServiceAllowance}
                  onChange={(v: number) =>
                    setPolicyForm({ ...policyForm, customerServiceAllowance: v })
                  }
                />
                <AllowanceInput
                  icon={Utensils}
                  label="Ăn tối (mỗi ngày)"
                  value={policyForm.dinnerAllowance}
                  onChange={(v: number) =>
                    setPolicyForm({ ...policyForm, dinnerAllowance: v })
                  }
                />
                <AllowanceInput
                  icon={Home}
                  label="Hỗ trợ chỗ ở"
                  value={policyForm.housingAllowance}
                  onChange={(v: number) =>
                    setPolicyForm({ ...policyForm, housingAllowance: v })
                  }
                />
                <AllowanceInput
                  icon={ResponsibilityIcon}
                  label="Trách nhiệm"
                  value={policyForm.responsibilityAllowance}
                  onChange={(v: number) =>
                    setPolicyForm({ ...policyForm, responsibilityAllowance: v })
                  }
                  color="text-rose-500"
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default React.memo(MechanismsSalarySubTab);
