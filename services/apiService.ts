import { supabase } from './supabase';
import { AppData, CustomerDebtRecord, InventoryTransaction, POSOrder, RevenueDelta } from '../types';
import { buildVariantProductName, isUUID } from '../src/lib';

export const TABLE_MAP: Record<string, string> = {
  employees: 'employees',
  salaryPolicies: 'salary_policies',
  revenue: 'revenue_records',
  expenses: 'expense_records',
  attendance: 'attendance_records',
  overtime: 'overtime_records',
  sales: 'sales_records',
  shortages: 'shortage_records',
  advances: 'advance_records',
  payroll: 'payroll_records',
  staffPerformance: 'staff_performance',
  knowledgeBase: 'knowledge_base',
  productGroups: 'product_groups',
  productGroupRevenue: 'product_group_revenue',
  promotions: 'promotions',
  brandProfile: 'brand_profile',
  shopeeRevenue: 'shopee_revenue_records',
  shopeeProductGroupRevenue: 'shopee_product_group_revenue',
  shopeeSourceData: 'shopee_source_data',
  shopeeInventoryIn: 'shopee_inventory_in',
  shopeeInventoryOut: 'shopee_inventory_out',
  posProducts: 'pos_products',
  posOrders: 'pos_orders',
  posCustomers: 'pos_customers',
  customerDebtHistory: 'customer_debt_history',
  inventoryTransactions: 'inventory_transactions',
  suppliers: 'suppliers',
  supplierDebts: 'supplier_debts',
  cashflow: 'cashflow_records',
  recurringExpenses: 'recurring_expenses',
};

export const sanitizeItem = (key: keyof AppData, item: any) => {
  // Common helper for cleaning numbers to avoid NaN errors in Supabase
  const n = (val: any) => {
    const parsed = Number(val);
    return isNaN(parsed) ? 0 : parsed;
  };

  if (key === 'posProducts') {
    const variantAttributes = item.variantAttributes || {};
    const name = item.parentId && !item.isParent
      ? buildVariantProductName(item.name, variantAttributes)
      : item.name;
    return {
      id: item.id,
      sku: item.isParent && !item.sku ? `__PARENT__${item.id}` : item.sku,
      name,
      category_id: item.categoryId,
      category_path: item.categoryPath || null,
      import_price: n(item.importPrice),
      sale_price: n(item.salePrice),
      // [IMPORT-02] Bỏ HẲN cột stock khỏi payload khi caller cố tình không gửi (item.stock ===
      // undefined) → PostgREST upsert giữ nguyên tồn kho DB thay vì ghi đè. Dùng cho luồng
      // import Excel cập nhật sản phẩm cũ (tồn kho do app quản lý qua nhập/xuất/kiểm kho).
      // Mọi caller cũ luôn gửi stock là số → không đổi hành vi.
      ...(item.stock === undefined ? {} : { stock: n(item.stock) }),
      expected_out_of_stock: item.expectedOutOfStock || null,
      min_stock: n(item.minStock),
      max_stock: n(item.maxStock) || 999999,
      unit: item.unit,
      base_unit_code: item.baseUnitCode || null,
      conversion_value: n(item.conversionValue) || 1,
      brand: item.brand,
      barcode: item.barcode,
      attributes_text: item.attributesText || null,
      description: item.description,
      note_template: item.noteTemplate || null,
      components: item.components || null,
      warranty: item.warranty,
      periodic_maintenance: item.periodicMaintenance || null,
      allow_points: !!item.allowPoints,
      weight: n(item.weight),
      weight_unit: item.weightUnit,
      location: item.location,
      related_sku: item.relatedSku || null,
      // Bật lại 30/08/2026 kèm migration 043_pos_products_discount_percent.sql — trước đó
      // bị comment nên giảm giá % người dùng đặt ở Thiết lập giá không bao giờ xuống DB.
      discount_percent: n(item.discountPercent || 0),
      customer_orders: n(item.customerOrders || 0),
      direct_sale: item.directSale !== false,
      product_type: item.productType || 'Hàng hóa',
      images: item.images || [],
      status: item.status,
      units: item.units || [],
      attributes: item.attributes || [],
      variant_attributes: variantAttributes,
      parent_id: item.parentId || null,
      is_parent: item.isParent || false,
      variant_count: n(item.variantCount || 0),
    };
  }
  if (key === 'posOrders') {
    return {
      id: item.id,
      order_code: item.orderCode,
      date: item.date,
      customer_id: isUUID(item.customerId) ? item.customerId : null,
      customer_name: item.customerName,
      items: item.items || [],
      total_amount: n(item.totalAmount),
      discount: n(item.discount),
      final_amount: n(item.finalAmount),
      payment_method: item.paymentMethod,
      staff_id: item.staffId || null,
      staff_name: item.staffName || null,
      created_by: item.createdBy || item.staffId || null,
      channel: item.channel || 'direct',
      channel_name: item.channelName || 'Bán trực tiếp',
      price_book_id: item.priceBookId || null,
      price_book_name: item.priceBookName || null,
      status: item.status || 'completed',
      is_return: !!item.isReturn,
      notes: item.notes,
      points_earned: n(item.pointsEarned),
      refund_amount: n(item.refundAmount),
      split_payments: item.splitPayments || null,
      cash_received: item.cashReceived != null ? n(item.cashReceived) : null,
      original_order_id: item.originalOrderId || null,
      return_fee: item.returnFee != null ? n(item.returnFee) : null,
      return_other_refund: item.returnOtherRefund != null ? n(item.returnOtherRefund) : null,
    };
  }
  if (key === 'posCustomers') {
    return {
      id: item.id,
      name: item.name,
      phone: item.phone,
      email: item.email,
      address: item.address,
      notes: item.notes || null,
      points: n(item.points),
      total_spent: n(item.totalSpent),
      last_visit: item.lastVisit,
      tier: item.tier,
      ...(item.isStarred !== undefined ? { is_starred: !!item.isStarred } : {}),
    };
  }
  if (key === 'inventoryTransactions') {
    return {
      id: item.id,
      date: item.date,
      type: item.type,
      items: item.items || [],
      note: item.note,
      reference_id: item.referenceId,
      staff_id: item.staffId,
      supplier_id: item.supplierId || null,
      supplier_name: item.supplierName || null,
      total_amount: n(item.totalAmount),
      status: item.status || null,
      balanced_date: item.balancedDate || null,
      total_actual_qty: item.totalActualQty == null ? null : n(item.totalActualQty),
      total_diff: item.totalDiff == null ? null : n(item.totalDiff),
      increase_count: item.increaseCount == null ? null : n(item.increaseCount),
      decrease_count: item.decreaseCount == null ? null : n(item.decreaseCount),
    };
  }
  if (key === 'salaryPolicies') {
    return {
      id: item.id,
      name: item.name,
      salary_type: item.salaryType,
      base_salary: n(item.baseSalary),
      is_pro_rated: !!item.isProRated,
      start_threshold: n(item.startThreshold),
      end_threshold: n(item.endThreshold),
      ot_rate: n(item.otRate),
      commission_rate: n(item.commissionRate),
      seniority_bonus_per_year: n(item.seniorityBonusPerYear),
      attendance_allowance: n(item.attendanceAllowance),
      cleaning_allowance: n(item.cleaningAllowance),
      customer_service_allowance: n(item.customerServiceAllowance),
      dinner_allowance: n(item.dinnerAllowance),
      housing_allowance: n(item.housingAllowance),
      responsibility_allowance: n(item.responsibilityAllowance),
    };
  }
  if (key === 'productGroups')
    return { id: item.id, name: item.name, target: n(item.target) || null };
  if (key === 'attendance')
    return {
      id: item.id,
      employee_id: item.employeeId,
      employee_name: item.employeeName,
      date: item.date,
      status: item.status,
      hours: n(item.hours),
    };
  if (key === 'overtime')
    return {
      id: item.id,
      employee_id: item.employeeId,
      employee_name: item.employeeName,
      date: item.date,
      hours: n(item.hours),
      multiplier: n(item.multiplier) || 1,
    };
  if (key === 'sales')
    return {
      id: item.id,
      employee_id: item.employeeId,
      employee_name: item.employeeName,
      date: item.date,
      sales_amount: n(item.salesAmount),
      commission_rate: n(item.commissionRate),
      commission_earned: n(item.commissionEarned),
    };
  if (key === 'shortages')
    return {
      id: item.id,
      employee_id: item.employeeId,
      employee_name: item.employeeName,
      date: item.date,
      amount: n(item.amount),
    };
  if (key === 'advances')
    return {
      id: item.id,
      employee_id: item.employeeId,
      employee_name: item.employeeName,
      date: item.date,
      amount: n(item.amount),
    };
  if (key === 'payroll')
    return {
      id: item.id,
      employee_id: item.employeeId,
      employee_name: item.employeeName,
      month: item.month,
      basic_salary: Math.round(n(item.basicSalary)),
      allowance: Math.round(n(item.allowance)),
      responsibility_pay: Math.round(n(item.responsibilityPay)),
      overtime_pay: Math.round(n(item.overtimePay)),
      commission_pay: Math.round(n(item.commissionPay)),
      seniority_bonus: Math.round(n(item.seniorityBonus)),
      holiday_bonus: Math.round(n(item.holidayBonus)),
      tet_bonus: Math.round(n(item.tetBonus)),
      tet_bonus_before: Math.round(n(item.tetBonusBefore)),
      tet_bonus_after: Math.round(n(item.tetBonusAfter)),
      advance: Math.round(n(item.advance)),
      shortage: Math.round(n(item.shortage)),
      fine: Math.round(n(item.fine)),
      net_pay: Math.round(n(item.netPay)),
      seniority_days: Math.round(n(item.seniorityDays)),
      is_official: !!item.isOfficial,
      has_tet_commitment: !!item.hasTetCommitment,
      calculation_note: item.calculationNote || null,
      carry_forward_deduction: Math.round(n(item.carryForwardDeduction)),
      carry_forward_debt_out: Math.round(n(item.carryForwardDebtOut)),
    };
  if (key === 'staffPerformance')
    return {
      id: item.id,
      employee_id: item.employeeId,
      employee_name: item.employeeName,
      month: item.month,
      total_sales: Math.round(n(item.totalSales)),
      total_income: Math.round(n(item.totalIncome)),
      roi: n(item.roi),
      rank: item.rank || null,
    };
  if (key === 'employees') {
    const resDateVal = item.resignedDate;
    return {
      id: item.id,
      employee_code: item.employeeCode || item.employee_code,
      name: item.name,
      position: item.position,
      join_date: item.joinDate || item.join_date,
      resigned_date: resDateVal && String(resDateVal).trim() !== '' ? resDateVal : null,
      assigned_policy_id: item.assignedPolicyId || item.assigned_policy_id,
      dob: item.dob,
      phone: item.phone,
      address: item.address,
      bank_account_number: item.bankAccountNumber || item.bank_account_number,
      bank_name: item.bankName || item.bank_name,
      bank_account_holder: item.bankAccountHolder || item.bank_account_holder,
      notes: item.notes,
      photo_url: item.photoUrl || item.photo_url,
      blood_type: item.bloodType,
      email: item.email,
      carry_forward_debt: Math.round(n(item.carryForwardDebt)),
    };
  }
  if (key === 'expenses')
    return {
      id: item.id,
      date: item.date,
      category: item.category || 'Khác',
      amount: Math.round(n(item.amount)),
      description: item.description || null,
    };
  if (key === 'knowledgeBase') {
    const payload: Record<string, any> = {
      id: item.id,
      category: item.category || 'Khác',
      title: item.title,
      content: item.content || '',
      updated_at: item.updatedAt || new Date().toISOString(),
    };
    if (item.sourceFileName) payload.source_file_name = item.sourceFileName;
    if (item.sourceFilePath) payload.source_file_path = item.sourceFilePath;
    if (item.sourceFileUrl) payload.source_file_url = item.sourceFileUrl;
    if (item.sourceFileType) payload.source_file_type = item.sourceFileType;
    if (item.sourceFileSize) payload.source_file_size = n(item.sourceFileSize);
    return payload;
  }
  const k = key as string;
  if (k === 'revenue' || k === 'shopeeRevenue')
    return {
      id: item.id,
      date: item.date,
      total_gross_revenue: Math.round(n(item.totalGrossRevenue)),
      discount: Math.round(n(item.discount)),
      revenue_other: Math.round(n(item.revenueOther)),
      returns_value: Math.round(n(item.returnsValue)),
      net_revenue: Math.round(n(item.netRevenue)),
      total_cogs: Math.round(n(item.totalCogs)),
      gross_profit: Math.round(n(item.grossProfit)),
    };
  if (k === 'productGroupRevenue' || k === 'shopeeProductGroupRevenue')
    return {
      id: item.id,
      date: item.date,
      group_id: isUUID(item.groupId) ? item.groupId : null,
      group_name: item.groupName,
      amount: n(item.amount),
      quantity: n(item.quantity),
      returns_quantity: n(item.returnsQuantity),
      returns_value: n(item.returnsValue),
      net_revenue: n(item.netRevenue),
      cogs: n(item.cogs),
    };
  if (key === 'promotions')
    return {
      id: item.id,
      name: item.name,
      start_date: item.startDate,
      end_date: item.endDate,
      type: item.type,
      budget: n(item.budget),
      target_revenue: n(item.targetRevenue),
      description: item.description,
      status: item.status,
      gift_tiers: item.giftTiers || [],
      actual_revenue: n(item.actualRevenue),
      actual_cost: n(item.actualCost),
      incremental_revenue: n(item.incrementalRevenue),
      actual_roi: n(item.actualRoi),
    };
  if (key === 'brandProfile')
    return {
      id: '00000000-0000-0000-0000-000000000000',
      name: item.name || null,
      story: item.story,
      voice: item.voice,
      target_audience: item.targetAudience,
      competitive_advantage: item.competitiveAdvantage,
      logo: item.logo,
      inventory: item.inventory || [],
      phone: item.phone,
      address: item.address,
      hashtags: item.hashtags,
    };
  if (key === 'shopeeSourceData')
    return {
      id: item.id,
      sku: item.sku,
      name: item.name,
      import_price: n(item.importPrice),
      sale_price: n(item.salePrice),
      status: item.status,
      group_id: item.groupId ?? null,
      starred: item.starred ?? false,
      image_url: item.imageUrl ?? null,
      description: item.description ?? null,
      shops: item.shops ?? null,
    };
  if (key === 'shopeeInventoryIn')
    return {
      id: item.id,
      date: item.date,
      sku: item.sku,
      quantity: n(item.quantity),
      import_price: n(item.importPrice),
      note: item.note,
    };
  if (key === 'suppliers')
    return {
      id: item.id,
      name: item.name,
      code: item.code || null,
      phone: item.phone || null,
      email: item.email || null,
      address: item.address || null,
      supplier_group: item.group || null,
      status: item.status || 'active',
      notes: item.notes || null,
      company_name: item.companyName || null,
      tax_code: item.taxCode || null,
      invoice_company_name: item.invoiceCompanyName || null,
      invoice_tax_code: item.invoiceTaxCode || null,
      invoice_phone: item.invoicePhone || null,
      invoice_address: item.invoiceAddress || null,
    };
  if (key === 'supplierDebts')
    return {
      id: item.id,
      supplier_id: item.supplierId,
      supplier_name: item.supplierName,
      date: item.date,
      type: item.type,
      amount: n(item.amount),
      description: item.description || '',
    };
  if (key === 'shopeeInventoryOut')
    return {
      id: item.id,
      date: item.date,
      status: item.status,
      order_id: item.orderId,
      sku: item.sku,
      quantity: n(item.quantity),
      sale_price: n(item.salePrice),
      customer_paid: n(item.customerPaid),
      platform_fee: n(item.platformFee),
      payment_fee: n(item.paymentFee),
      freeship_extra: n(item.freeshipExtra),
      affiliate_fee: n(item.affiliateFee),
      handling_fee: n(item.handlingFee),
      piship_fee: n(item.pishipFee),
      vat_tax: n(item.vatTax),
      ads_cost: n(item.adsCost),
      ads_tax: n(item.adsTax),
      personal_income_tax: n(item.personalIncomeTax),
      net_profit: n(item.netProfit),
      address: item.address,
      shipping_unit: item.shippingUnit,
      product_name: item.productName || null,
      tracking_number: item.trackingNumber || item.orderId || null,
      ship_date: item.shipDate || item.date || null,
      platform: item.platform || null,
      profit_status: item.profitStatus || null,
    };
  if (key === 'customerDebtHistory')
    return {
      id: item.id,
      customer_id: item.customerId,
      date: item.date,
      order_id: item.orderId || null,
      type: item.type,
      amount: Math.round(n(item.amount)),
      note: item.note || null,
    };
  if (key === 'cashflow')
    return {
      id: item.id,
      date: item.date,
      type: item.type,
      category: item.category,
      amount: n(item.amount),
      description: item.description || null,
      reference_id: item.referenceId || null,
    };
  if (key === 'recurringExpenses')
    return {
      id: item.id,
      name: item.name,
      category: item.category,
      amount: n(item.amount),
      frequency: item.frequency,
      start_date: item.startDate,
      end_date: item.endDate || null,
      last_generated: item.lastGenerated || null,
      is_active: item.isActive !== false,
      description: item.description || null,
    };
  return item;
};

// Giới hạn mặc định cho các bảng time-series nhỏ. Các bảng import lớn dùng fetchAllRows.
const DEFAULT_LIMIT = 2000;
const DEFAULT_META_LIMIT = 5000;
const SUPABASE_PAGE_SIZE = 5000;
export const POS_ORDER_BOOTSTRAP_DAYS = 60;
const POS_ORDER_BOOTSTRAP_COLUMNS = [
  'id', 'order_code', 'date', 'customer_id', 'customer_name',
  'items', 'total_amount', 'discount', 'final_amount', 'payment_method',
  'staff_id', 'staff_name', 'created_by', 'channel', 'channel_name',
  'price_book_id', 'price_book_name', 'status', 'notes',
  'points_earned', 'is_return', 'refund_amount', 'split_payments', 'cash_received',
  // Liên kết phiếu trả → đơn gốc (migration 025) — guard chống trả trùng cần sau reload
  'original_order_id', 'return_fee', 'return_other_refund',
].join(',');
// Export để test hồi quy khoá được danh sách cột: nếu một cột bị bỏ khỏi đây thì
// PostgREST không trả về, dataMapper đọc ra undefined và dữ liệu "biến mất" âm thầm
// mà không có lỗi nào — đúng cách discount_percent từng hỏng (DISCOUNT-PERCENT-0829).
export const POS_PRODUCT_BOOTSTRAP_COLUMNS = [
  'id',
  'sku',
  'name',
  'category_id',
  'category_path',
  'import_price',
  'sale_price',
  'stock',
  'expected_out_of_stock',
  'min_stock',
  'max_stock',
  'unit',
  'base_unit_code',
  'conversion_value',
  'brand',
  'barcode',
  'attributes_text',
  'variant_attributes',
  'allow_points',
  'weight',
  'weight_unit',
  'location',
  'related_sku',
  'created_at',
  'discount_percent', // bật lại 30/08/2026 cùng migration 043 — xem ghi chú ở sanitizeItem
  'customer_orders',
  'direct_sale',
  'product_type',
  'status',
  'parent_id',
  'is_parent',
  'variant_count',
  'images',
].join(',');

const fetchAllRows = async (
  tableName: string,
  orderColumn = 'id',
  neqFilters?: Record<string, unknown>,
  columns = '*'
) => {
  const allRows: any[] = [];
  let offset = 0;

  while (true) {
    let q: any = supabase
      .from(tableName)
      .select(columns)
      .order(orderColumn, { ascending: true })
      .range(offset, offset + SUPABASE_PAGE_SIZE - 1);

    if (neqFilters) {
      for (const [col, val] of Object.entries(neqFilters)) {
        q = q.neq(col, val);
      }
    }

    const { data, error } = await q;

    if (error) return { data: allRows, error };
    const page = data || [];
    allRows.push(...page);
    if (page.length === 0) return { data: allRows, error: null };
    offset += page.length;
  }
};

const fetchRecentPosOrders = async (days = POS_ORDER_BOOTSTRAP_DAYS) => {
  const allRows: any[] = [];
  let offset = 0;
  while (true) {
    let query = supabase
      .from('pos_orders')
      .select(POS_ORDER_BOOTSTRAP_COLUMNS)
      .order('date', { ascending: false })
      .range(offset, offset + SUPABASE_PAGE_SIZE - 1);
    if (days > 0) {
      const fromDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000)
        .toISOString()
        .split('T')[0];
      query = query.gte('date', fromDate);
    }
    const { data, error } = await query;
    if (error) return { data: allRows, error };
    const page = data || [];
    allRows.push(...page);
    if (page.length === 0) return { data: allRows, error: null };
    offset += page.length;
  }
};

// Gắn JWT của session đăng nhập vào request tới /api/* để server requireAuth xác thực được.
// Bắt buộc khi chạy production qua tunnel (app.phucsang.com.vn) — lúc đó dev-bypass theo localhost
// bị tắt, nếu không có Bearer token thì mọi ghi/đọc đều 401. Dev/LAN không có session → rỗng,
// requireAuth dùng dev-bypass như cũ. supabase-js tự refresh token hết hạn.
export const getAuthHeaders = async (): Promise<Record<string, string>> => {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    const jwt = session?.access_token;
    return jwt ? { Authorization: `Bearer ${jwt}` } : {};
  } catch {
    return {};
  }
};

const postDataRoute = async (path: string, body: Record<string, unknown>) => {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(await getAuthHeaders()) },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.ok === false) {
    throw new Error(data?.error || `Yêu cầu ghi dữ liệu thất bại (${res.status})`);
  }
  return data;
};

// customer_debt_history bị RLS chặn role anon → không đọc trực tiếp qua supabase client (anon) được.
// Đọc qua server (service-role) để khớp cách bảng này được ghi. Trả cùng shape { data, error }
// như các query supabase khác trong fetchAllData.
const fetchCustomerDebtHistory = async (): Promise<{ data: any[]; error: { message: string } | null }> => {
  try {
    const res = await fetch('/api/data/customer-debt-history', { headers: await getAuthHeaders() });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return { data: [], error: { message: json?.error || `HTTP ${res.status}` } };
    return { data: json?.data || [], error: null };
  } catch (e: unknown) {
    return { data: [], error: { message: e instanceof Error ? e.message : 'fetch failed' } };
  }
};

export type CustomerStatRow = {
  customerId: string;
  sold: number;
  returned: number;
  debt: number;
  lastTransactionDate: string | null;
  spentInRange: number;
};

// Cache TTL ngắn (60s) — tránh gọi lại /api/data/customer-stats mỗi lần user chuyển tab qua lại
// trang Khách hàng (MainContent.tsx render CustomerListPage qua switch(activeTab) nên unmount/
// mount lại mỗi lần chuyển tab). Key theo dateFrom|dateTo vì route hỗ trợ lọc "spent in range".
const CUSTOMER_STATS_CACHE_TTL_MS = 60_000;
const customerStatsCache = new Map<string, { data: CustomerStatRow[]; expiresAt: number }>();

const fetchCustomerStats = async (dateFrom?: string, dateTo?: string): Promise<CustomerStatRow[]> => {
  const cacheKey = `${dateFrom || ''}|${dateTo || ''}`;
  const cached = customerStatsCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.data;

  const params = new URLSearchParams();
  if (dateFrom) params.set('date_from', dateFrom);
  if (dateTo) params.set('date_to', dateTo);
  const qs = params.toString();
  const res = await fetch(`/api/data/customer-stats${qs ? `?${qs}` : ''}`, { headers: await getAuthHeaders() });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`);
  const data: CustomerStatRow[] = json?.data || [];
  customerStatsCache.set(cacheKey, { data, expiresAt: Date.now() + CUSTOMER_STATS_CACHE_TTL_MS });
  return data;
};

// Gọi sau khi tạo/sửa/xóa đơn hàng hoặc ghi công nợ, để lần fetch tiếp theo không trả số liệu cũ.
const invalidateCustomerStatsCache = () => customerStatsCache.clear();

type PosOrderPageFilters = {
  search?: string;
  startDate?: string;
  endDate?: string;
  typeFilter?: string[];
  paymentFilter?: string[];
  deliveryTypeFilter?: string[];   // 'no-delivery' | 'delivery'
  statusFilter?: string[];         // 'processing' | 'completed' | 'failed' | 'cancelled'
};

// AUDIT-008: chỉ dùng is_return (explicit) — bỏ heuristic prefix "TH" / finalAmount<0 để
// NHẤT QUÁN với services/dataMapper.ts (tránh false positive: đơn giảm giá 100%, hoặc mã
// bắt đầu "TH" nhưng là đơn bán). Trước đây 2 đường map lệch nhau → cùng đơn ra doanh thu khác dấu.
const inferIsReturnOrder = (_orderCode: string, _finalAmount: number, explicit?: boolean) =>
  explicit === true;

const mapPosOrderRow = (o: any): POSOrder => ({
  id: o.id,
  orderCode: o.order_code || o.orderCode || '',
  date: o.date,
  customerId: o.customer_id || o.customerId,
  customerName: o.customer_name || o.customerName,
  items: o.items || [],
  totalAmount: Number(o.total_amount || o.totalAmount || 0),
  discount: Number(o.discount || 0),
  finalAmount: Number(o.final_amount || o.finalAmount || 0),
  paymentMethod: o.payment_method || o.paymentMethod || 'Cash',
  staffId: o.staff_id || o.staffId || '',
  createdBy: o.created_by || o.createdBy || o.staff_id || o.staffId,
  channel: o.channel || 'direct',
  channelName: o.channel_name || o.channelName || 'Bán trực tiếp',
  priceBookId: o.price_book_id || o.priceBookId || undefined,
  priceBookName: o.price_book_name || o.priceBookName || undefined,
  status: o.status || o.orderStatus || 'completed',
  notes: o.notes,
  pointsEarned: Number(o.points_earned || o.pointsEarned || 0),
  isReturn: inferIsReturnOrder(
    o.order_code || o.orderCode || '',
    Number(o.final_amount || o.finalAmount || 0),
    o.is_return ?? o.isReturn
  ),
  refundAmount: Number(o.refund_amount || o.refundAmount || 0),
  cashReceived: (o.cash_received != null || o.cashReceived != null)
    ? Number(o.cash_received ?? o.cashReceived ?? 0)
    : undefined,
  splitPayments: o.split_payments || o.splitPayments || undefined,
  staffName: o.staff_name || o.staffName || undefined,
  originalOrderId: o.original_order_id || o.originalOrderId || undefined,
  returnFee: (o.return_fee != null) ? Number(o.return_fee) : (o.returnFee != null ? Number(o.returnFee) : undefined),
  returnOtherRefund: (o.return_other_refund != null) ? Number(o.return_other_refund) : (o.returnOtherRefund != null ? Number(o.returnOtherRefund) : undefined),
});

const MISSING_POS_ORDER_COLUMN_RE =
  /Could not find the '([^']+)' column of 'pos_orders' in the schema cache/;

const applyPosOrderFilters = (
  query: any,
  filters: PosOrderPageFilters,
  ignoredColumns = new Set<string>()
) => {
  const search = filters.search?.trim();
  if (search) {
    const safeSearch = search.replace(/[%_,]/g, '\\$&');
    const searchColumns = [
      !ignoredColumns.has('order_code') && `order_code.ilike.%${safeSearch}%`,
      !ignoredColumns.has('customer_name') && `customer_name.ilike.%${safeSearch}%`,
    ].filter(Boolean);
    if (searchColumns.length > 0) query = query.or(searchColumns.join(','));
  }
  if (filters.startDate) query = query.gte('date', `${filters.startDate}T00:00:00+07:00`);
  if (filters.endDate) query = query.lte('date', `${filters.endDate}T23:59:59+07:00`);
  if (filters.typeFilter?.length === 1 && !ignoredColumns.has('is_return')) {
    query = query.eq('is_return', filters.typeFilter[0] === 'return');
  }
  if (filters.paymentFilter && filters.paymentFilter.length > 0 && !ignoredColumns.has('payment_method')) {
    query = query.in('payment_method', filters.paymentFilter);
  }
  if (filters.deliveryTypeFilter && filters.deliveryTypeFilter.length === 1 && !ignoredColumns.has('channel')) {
    if (filters.deliveryTypeFilter[0] === 'delivery') query = query.eq('channel', 'delivery');
    else if (filters.deliveryTypeFilter[0] === 'no-delivery') query = query.neq('channel', 'delivery');
  }
  if (filters.statusFilter && filters.statusFilter.length > 0 && !ignoredColumns.has('status')) {
    query = query.in('status', filters.statusFilter);
  } else {
    // Soft-delete: mặc định ẨN đơn đã hủy — chỉ hiện khi người dùng chọn lọc "Đã hủy".
    // Dùng neq (không dùng or) vì query summary dùng aggregate sum() — PostgREST trả 400
    // khi kết hợp or với aggregate. Mọi dòng pos_orders đều có status (write path luôn set).
    query = query.neq('status', 'cancelled');
  }
  return query;
};

const buildPosOrdersPageQuery = (
  page: number,
  pageSize: number,
  filters: PosOrderPageFilters,
  ignoredColumns = new Set<string>()
) => {
  const from = Math.max(0, (page - 1) * pageSize);
  const to = from + pageSize - 1;
  const query = supabase
    .from('pos_orders')
    .select(POS_ORDER_BOOTSTRAP_COLUMNS, { count: 'exact' })
    .order('date', { ascending: false })
    .range(from, to);
  return applyPosOrderFilters(query, filters, ignoredColumns);
};

const buildPosOrdersSummaryQuery = (
  filters: PosOrderPageFilters,
  ignoredColumns = new Set<string>()
) => {
  const query = supabase
    .from('pos_orders')
    .select('total_amount.sum(),discount.sum(),final_amount.sum()');
  return applyPosOrderFilters(query, filters, ignoredColumns);
};

export const apiService = {
  // Fetch orders theo khoảng ngày — dùng cho báo cáo nằm ngoài bootstrap window
  async fetchPosOrdersByDateRange(startDate: string, endDate: string): Promise<{ data: POSOrder[]; error: any }> {
    const allRows: any[] = [];
    let offset = 0;
    while (true) {
      const { data, error } = await supabase
        .from('pos_orders')
        .select(POS_ORDER_BOOTSTRAP_COLUMNS)
        .gte('date', `${startDate}T00:00:00+07:00`)
        .lte('date', `${endDate}T23:59:59+07:00`)
        // Soft-delete: báo cáo không tính đơn đã hủy
        .or('status.is.null,status.neq.cancelled')
        .order('date', { ascending: false })
        .range(offset, offset + SUPABASE_PAGE_SIZE - 1);
      if (error) return { data: allRows.map(mapPosOrderRow), error };
      const page = data || [];
      allRows.push(...page);
      if (page.length === 0) return { data: allRows.map(mapPosOrderRow), error: null };
      offset += page.length;
    }
  },

  // Tổng hợp per-customer (sold/returned/debt/last-transaction) — tính ở server (routes/data.ts
  // GET /api/data/customer-stats) thay vì kéo hết pos_orders về client, xem CustomerListPage.tsx.
  fetchCustomerStats,
  invalidateCustomerStatsCache,

  // Đơn hàng của 1 khách hàng — dùng khi mở chi tiết khách (CustomerDetailPage), chỉ fetch theo
  // customerId thay vì kéo hết pos_orders như trước, vì mỗi lần chỉ xem 1 khách.
  async fetchOrdersForCustomer(customerId: string): Promise<POSOrder[]> {
    const { data, error } = await supabase
      .from('pos_orders')
      .select(POS_ORDER_BOOTSTRAP_COLUMNS)
      .eq('customer_id', customerId)
      .or('status.is.null,status.neq.cancelled')
      .order('date', { ascending: false })
      .limit(DEFAULT_LIMIT);
    if (error) throw error;
    return (data || []).map(mapPosOrderRow);
  },

  // Fetch riêng shopee_inventory_out (lazy, không block main sync timeout)
  // Order by id (UUID, unique) để tránh page overlap khi nhiều đơn cùng ngày
  // Dedup bằng order_id (mã vận đơn) — primary key thực tế của bảng này
  async fetchShopeeInventoryOut() {
    const result = await fetchAllRows('shopee_inventory_out', 'id');
    if (result.data) {
      // Dedup theo order_id + sku — 1 đơn Shopee nhiều sản phẩm khác nhau = nhiều dòng
      // (mỗi SKU 1 dòng, phí đã prorate ở inventoryOutSync.mapOrderToRows). Gộp theo order_id
      // đơn thuần sẽ nuốt mất SKU thứ 2 (đơn đa sản phẩm chỉ còn 1 dòng ở trang Xuất kho).
      // Vẫn giữ dedup để loại bản ghi trùng thật (cùng order_id+sku), chọn bản đầy đủ nhất.
      const bestByOrder = new Map<string, any>();
      const score = (r: any) =>
        (r.sku ? 100 : 0) +
        (Number(r.customer_paid ?? 0) > 0 ? 50 : 0) +
        (Number(r.platform_fee ?? 0) > 0 ? 20 : 0) +
        (r.product_name ? 10 : 0) +
        (Number(r.sale_price ?? 0) > 0 ? 5 : 0);
      for (const r of result.data) {
        const key = r.order_id ? `${r.order_id}||${r.sku ?? ''}` : r.id;
        if (!key) continue;
        const existing = bestByOrder.get(key);
        if (!existing || score(r) > score(existing)) bestByOrder.set(key, r);
      }
      result.data = Array.from(bestByOrder.values());
    }
    return result;
  },

  // Nhật ký hoạt động — đọc qua server route (chỉ owner, xem routes/data.ts) thay vì supabase
  // client trực tiếp, vì audit_logs không mở SELECT rộng rãi cho anon. Trả tối đa 1000 dòng
  // gần nhất, trang hiển thị tự lọc/phân trang phía client.
  async fetchAuditLogs(): Promise<{ data: any[] }> {
    const res = await fetch('/api/data/audit-logs', { headers: await getAuthHeaders() });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json?.error || `Không thể tải nhật ký hoạt động (${res.status})`);
    return { data: json?.data || [] };
  },

  // Lấy một trang dữ liệu từ bất kỳ bảng nào (dùng cho lazy load / load thêm)
  async fetchTablePage(tableName: string, limit = 100, offset = 0) {
    const { data, error, count } = await supabase
      .from(tableName)
      .select('*', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);
    if (error) throw new Error(`Lỗi fetch ${tableName}: ${error.message}`);
    return { data: data ?? [], total: count ?? 0 };
  },

  async fetchPosOrdersPage(
    page: number,
    pageSize: number,
    filters: PosOrderPageFilters = {}
  ) {
    const ignoredColumns = new Set<string>();
    let result = await buildPosOrdersPageQuery(page, pageSize, filters, ignoredColumns);
    let { data, error, count } = result;

    while (error) {
      const missingColumn = error.message.match(MISSING_POS_ORDER_COLUMN_RE)?.[1];
      if (
        !missingColumn ||
        !['customer_name', 'is_return', 'payment_method'].includes(missingColumn) ||
        ignoredColumns.has(missingColumn)
      ) {
        break;
      }
      ignoredColumns.add(missingColumn);
      result = await buildPosOrdersPageQuery(page, pageSize, filters, ignoredColumns);
      data = result.data;
      error = result.error;
      count = result.count;
    }

    if (error) throw new Error(`Lỗi tải hóa đơn: ${error.message}`);

    // Lấy aggregate totals cho toàn bộ filter (không chỉ trang hiện tại)
    let summary = { totalAmount: 0, discount: 0, finalAmount: 0 };
    try {
      const { data: sumData } = await buildPosOrdersSummaryQuery(filters, ignoredColumns);
      const row = (sumData as any)?.[0];
      if (row) {
        summary = {
          totalAmount: Number(row.total_amount) || 0,
          discount: Number(row.discount) || 0,
          finalAmount: Number(row.final_amount) || 0,
        };
      }
    } catch {
      // summary là best-effort, không block kết quả chính
    }

    return {
      data: (data ?? []).map(mapPosOrderRow),
      total: count ?? 0,
      summary,
    };
  },

  async fetchAllData(options: { skipPosProducts?: boolean } = {}) {
    try {
      const skippedResult = { data: [], error: null };
      const [
        employees,
        policies,
        revenue,
        expenses,
        attendance,
        overtime,
        sales,
        shortages,
        advances,
        payroll,
        perf,
        kb,
        configs,
        pGroups,
        pGroupRev,
        promotions,
        brand,
        shopeeRevenue,
        shopeePGroupRev,
        shopeeSource,
        shopeeIn,
        shopeeOut,
        posProducts,
        posOrders,
        posCustomers,
        transactions,
        suppliers,
        supplierDebts,
        cashflow,
        recurringExpenses,
        customerDebtHistory,
      ] = await Promise.all([
        supabase.from('employees').select('*').limit(500),
        supabase.from('salary_policies').select('*'),
        fetchAllRows('revenue_records', 'date'),
        supabase
          .from('expense_records')
          .select('*')
          .order('date', { ascending: false })
          .limit(DEFAULT_LIMIT),
        supabase
          .from('attendance_records')
          .select('*')
          .order('date', { ascending: false })
          .limit(DEFAULT_LIMIT),
        supabase
          .from('overtime_records')
          .select('*')
          .order('date', { ascending: false })
          .limit(DEFAULT_LIMIT),
        supabase
          .from('sales_records')
          .select('*')
          .order('date', { ascending: false })
          .limit(DEFAULT_LIMIT),
        supabase
          .from('shortage_records')
          .select('*')
          .order('date', { ascending: false })
          .limit(DEFAULT_LIMIT),
        supabase
          .from('advance_records')
          .select('*')
          .order('date', { ascending: false })
          .limit(DEFAULT_LIMIT),
        supabase
          .from('payroll_records')
          .select('*')
          .order('month', { ascending: false })
          .limit(DEFAULT_LIMIT),
        supabase
          .from('staff_performance')
          .select('*')
          .order('month', { ascending: false })
          .limit(DEFAULT_LIMIT),
        supabase.from('knowledge_base').select('*').limit(DEFAULT_META_LIMIT),
        supabase.from('system_configs').select('*').limit(DEFAULT_META_LIMIT),
        supabase.from('product_groups').select('*').limit(DEFAULT_META_LIMIT),
        supabase.from('product_group_revenue').select('*').order('date', { ascending: false }).limit(DEFAULT_LIMIT),
        supabase.from('promotions').select('*').limit(DEFAULT_META_LIMIT),
        supabase.from('brand_profile').select('*').limit(1),
        supabase
          .from('shopee_revenue_records')
          .select('*')
          .order('date', { ascending: false })
          .limit(DEFAULT_LIMIT),
        supabase
          .from('shopee_product_group_revenue')
          .select('*')
          .order('date', { ascending: false })
          .limit(DEFAULT_LIMIT),
        supabase.from('shopee_source_data').select('*').limit(DEFAULT_META_LIMIT),
        supabase
          .from('shopee_inventory_in')
          .select('*')
          .order('date', { ascending: false })
          .limit(DEFAULT_LIMIT),
        // shopee_inventory_out được fetch riêng sau (lazy) để tránh làm chậm Promise.all chính
        Promise.resolve({ data: [] as any[], error: null }),
        options.skipPosProducts
          ? skippedResult
          : fetchAllRows('pos_products', 'id', undefined, POS_PRODUCT_BOOTSTRAP_COLUMNS),
        fetchRecentPosOrders(),
        supabase.from('pos_customers').select('*').limit(2000),
        supabase
          .from('inventory_transactions')
          .select('*')
          .order('date', { ascending: false })
          .limit(DEFAULT_LIMIT),
        supabase.from('suppliers').select('*').order('name', { ascending: true }).limit(DEFAULT_META_LIMIT),
        // Nợ NCC = cộng dồn TOÀN BỘ giao dịch (mua − trả) → không được cắt 2000 dòng,
        // nếu không các giao dịch cũ nhất bị mất và số nợ sai (prod đã có > 2000 dòng).
        fetchAllRows('supplier_debts', 'date'),
        supabase
          .from('cashflow_records')
          .select('*')
          .order('date', { ascending: false })
          .limit(DEFAULT_LIMIT),
        supabase
          .from('recurring_expenses')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(DEFAULT_META_LIMIT),
        fetchCustomerDebtHistory(),
      ]);

      const res_arr = [
        { name: 'Employees', res: employees },
        { name: 'Policies', res: policies },
        { name: 'Revenue', res: revenue },
        { name: 'Expenses', res: expenses },
        { name: 'Attendance', res: attendance },
        { name: 'Overtime', res: overtime },
        { name: 'Sales', res: sales },
        { name: 'Shortages', res: shortages },
        { name: 'Advances', res: advances },
        { name: 'Payroll', res: payroll },
        { name: 'Performance', res: perf },
        { name: 'KB', res: kb },
        { name: 'Configs', res: configs },
        { name: 'Groups', res: pGroups },
        { name: 'GroupRev', res: pGroupRev },
        { name: 'Promotions', res: promotions },
        { name: 'Brand', res: brand },
        { name: 'ShopeeRevenue', res: shopeeRevenue },
        { name: 'ShopeeGroupRev', res: shopeePGroupRev },
        { name: 'ShopeeSource', res: shopeeSource },
        { name: 'ShopeeInvIn', res: shopeeIn },
        { name: 'ShopeeInvOut', res: shopeeOut },
        { name: 'PosProducts', res: posProducts },
        { name: 'PosOrders', res: posOrders },
        { name: 'PosCustomers', res: posCustomers },
        { name: 'Transactions', res: transactions },
        { name: 'Suppliers', res: suppliers },
        { name: 'SupplierDebts', res: supplierDebts },
        { name: 'Cashflow', res: cashflow },
        { name: 'RecurringExpenses', res: recurringExpenses },
        { name: 'CustomerDebtHistory', res: customerDebtHistory },
      ];

      const errors = res_arr
        .filter(r => r.res.error)
        .map(r => `[${r.name}] ${r.res.error?.message || 'Unknown'}`);

      return {
        data: {
          employees: employees.data,
          policies: policies.data,
          revenue: revenue.data,
          expenses: expenses.data,
          attendance: attendance.data,
          overtime: overtime.data,
          sales: sales.data,
          shortages: shortages.data,
          advances: advances.data,
          payroll: payroll.data,
          perf: perf.data,
          kb: kb.data,
          configs: configs.data,
          pGroups: pGroups.data,
          pGroupRev: pGroupRev.data,
          promotions: promotions.data,
          brandProfile: brand.data?.[0],
          shopeeRevenue: shopeeRevenue.data,
          shopeeProductGroupRevenue: shopeePGroupRev.data,
          shopeeSourceData: shopeeSource.data,
          shopeeInventoryIn: shopeeIn.data,
          shopeeInventoryOut: shopeeOut.data,
          posProducts: posProducts.data,
          posOrders: posOrders.data,
          posCustomers: posCustomers.data,
          inventoryTransactions: transactions.data,
          suppliers: suppliers.data,
          supplierDebts: supplierDebts.data,
          cashflow: cashflow.data,
          recurringExpenses: recurringExpenses.data,
          customerDebtHistory: customerDebtHistory.data,
        },
        errors: errors.length > 0 ? errors : null,
      };
    } catch (e: any) {
      return { data: {}, errors: [`Lỗi hệ thống nghiêm trọng: ${e.message}`] };
    }
  },

  async deleteItem(key: keyof AppData, id: string) {
    const tableName = TABLE_MAP[key as string];
    if (!tableName) {
      throw new Error(`Không tìm thấy bảng cho key: ${key}`);
    }
    await postDataRoute('/api/data/delete', { key, id });
    return { success: true, id, key };
  },

  async clearTable(key: keyof AppData) {
    const tableName = TABLE_MAP[key as string];
    if (!tableName) {
      throw new Error(`Không tìm thấy bảng cho key: ${key}`);
    }
    const res = await fetch('/api/data/clear', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await getAuthHeaders()) },
      body: JSON.stringify({ key }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data?.ok === false) {
      throw new Error(data?.error || `Yêu cầu xóa dữ liệu thất bại (${res.status})`);
    }
    return { success: true, key, message: `Đã xóa toàn bộ dữ liệu từ ${tableName}` };
  },

  async upsertItem(key: keyof AppData, item: any) {
    const tableName = TABLE_MAP[key as string];
    if (!tableName) {
      throw new Error(`Không tìm thấy bảng cho key: ${key}`);
    }
    const payload = sanitizeItem(key, item);
    await postDataRoute('/api/data/upsert', { key, payload, recordId: item.id });
    return { success: true, id: item.id, key };
  },

  async toggleCustomerStar(id: string, isStarred: boolean) {
    await postDataRoute('/api/data/upsert', {
      key: 'posCustomers',
      payload: { id, is_starred: isStarred },
      recordId: id,
    });
    return { success: true, id, isStarred };
  },

  async upsertMany(key: keyof AppData, items: any[]) {
    const tableName = TABLE_MAP[key as string];
    if (!tableName) {
      throw new Error(`Không tìm thấy bảng cho key: ${key}`);
    }
    const payload = items.map(item => sanitizeItem(key, item));
    await postDataRoute('/api/data/upsert-many', { key, payload });
    return { success: true, count: items.length, key };
  },

  async applyInventoryTransactionWithStock(transaction: InventoryTransaction) {
    const payload = {
      ...sanitizeItem('inventoryTransactions', transaction),
      allow_negative_stock: !!transaction.allowNegativeStock,
    };
    await postDataRoute('/api/data/inventory/apply', {
      transactionId: transaction.id,
      payload,
    });
    return { success: true, transactionId: transaction.id };
  },

  async deleteInventoryTransactionWithStock(transactionId: string) {
    await postDataRoute('/api/data/inventory/delete', { transactionId });
    return { success: true, transactionId };
  },

  // [TXN-RPC-01] Xóa đơn bán qua RPC delete_pos_order_tx (1 transaction DB)
  async deletePosOrderTx(orderId: string) {
    await postDataRoute('/api/data/pos-orders/delete-tx', { orderId });
    return { success: true, orderId };
  },

  // [TXN-RPC-01] Hủy phiếu trả hàng qua RPC cancel_pos_return_tx (1 transaction DB)
  async cancelPosReturnTx(returnOrderId: string) {
    await postDataRoute('/api/data/pos-orders/cancel-return-tx', { returnOrderId });
    return { success: true, returnOrderId };
  },

  // [TXN-RPC-01] Sửa đơn bán qua RPC edit_pos_order_tx (1 transaction DB)
  async editPosOrderTx(
    orderId: string,
    updatedOrder: POSOrder,
    debtRecord: CustomerDebtRecord | null,
    allowSellOutOfStock: boolean
  ) {
    await postDataRoute('/api/data/pos-orders/edit-tx', {
      orderId,
      updatedOrder,
      debtRecord,
      allowSellOutOfStock,
    });
    return { success: true, orderId };
  },

  // [TXN-RPC-01] Tạo đơn bán mới qua RPC place_pos_order_tx (1 transaction DB)
  async placePosOrderTx(
    order: POSOrder,
    debtRecord: CustomerDebtRecord | null,
    allowSellOutOfStock: boolean
  ) {
    await postDataRoute('/api/data/pos-orders/place-tx', {
      order,
      debtRecord,
      allowSellOutOfStock,
    });
    return { success: true, orderId: order.id };
  },

  // [DATA-02] Cộng dồn doanh thu theo delta atomic (thay read-modify-write ghi đè cả dòng)
  async applyRevenueDelta(id: string, dateKey: string, delta: RevenueDelta) {
    const rounded = {
      totalGrossRevenue: Math.round(delta.totalGrossRevenue || 0),
      discount: Math.round(delta.discount || 0),
      revenueOther: Math.round(delta.revenueOther || 0),
      returnsValue: Math.round(delta.returnsValue || 0),
      netRevenue: Math.round(delta.netRevenue || 0),
      totalCogs: Math.round(delta.totalCogs || 0),
      grossProfit: Math.round(delta.grossProfit || 0),
    };
    await postDataRoute('/api/data/revenue/apply-delta', { id, dateKey, delta: rounded });
    return { success: true, dateKey };
  },

  async upsertConfig(key: string, value: any) {
    await postDataRoute('/api/data/config', { key, value });
    return { success: true, key, value };
  },

  async fetchPriceBooks(): Promise<PriceBook[]> {
    const { data, error } = await supabase
      .from('price_books')
      .select('*')
      .order('created_at', { ascending: true });
    if (error) throw error;
    return (data || []).map((pb: any) => ({
      id: pb.id,
      name: pb.name,
      startDate: pb.start_date,
      endDate: pb.end_date,
      isActive: pb.is_active,
      createdAt: pb.created_at,
    }));
  },

  async savePriceBook(pb: { id?: string; name: string; startDate?: string; endDate?: string; isActive?: boolean }): Promise<PriceBook> {
    const payload: any = {
      name: pb.name,
      start_date: pb.startDate || null,
      end_date: pb.endDate || null,
      is_active: pb.isActive !== false,
    };
    if (pb.id) {
      payload.updated_at = new Date().toISOString();
      const { data, error } = await supabase
        .from('price_books')
        .update(payload)
        .eq('id', pb.id)
        .select()
        .single();
      if (error) throw error;
      return { id: data.id, name: data.name, startDate: data.start_date, endDate: data.end_date, isActive: data.is_active, createdAt: data.created_at };
    }
    const { data: { user } } = await supabase.auth.getUser();
    payload.user_id = user?.id;
    const { data, error } = await supabase
      .from('price_books')
      .insert(payload)
      .select()
      .single();
    if (error) throw error;
    return { id: data.id, name: data.name, startDate: data.start_date, endDate: data.end_date, isActive: data.is_active, createdAt: data.created_at };
  },

  async deletePriceBook(id: string) {
    const { error } = await supabase.from('price_books').delete().eq('id', id);
    if (error) throw error;
    return { success: true };
  },

  async fetchPriceBookItems(priceBookId: string): Promise<PriceBookItem[]> {
    const { data, error } = await supabase
      .from('price_book_items')
      .select('*')
      .eq('price_book_id', priceBookId);
    if (error) throw error;
    return (data || []).map((item: any) => ({
      id: item.id,
      priceBookId: item.price_book_id,
      productId: item.product_id,
      salePrice: Number(item.sale_price || 0),
    }));
  },

  async savePriceBookItems(priceBookId: string, items: { productId: string; salePrice: number }[]) {
    const payload = items.map(item => ({
      price_book_id: priceBookId,
      product_id: item.productId,
      sale_price: item.salePrice,
      updated_at: new Date().toISOString(),
    }));
    const { error } = await supabase
      .from('price_book_items')
      .upsert(payload, { onConflict: 'price_book_id,product_id' });
    if (error) throw error;
    return { success: true };
  },
};

export interface PriceBook {
  id: string;
  name: string;
  startDate?: string;
  endDate?: string;
  isActive: boolean;
  createdAt?: string;
}

export interface PriceBookItem {
  id: string;
  priceBookId: string;
  productId: string;
  salePrice: number;
}
