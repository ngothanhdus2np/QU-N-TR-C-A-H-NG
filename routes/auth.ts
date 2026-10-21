import { Router, RequestHandler, Request } from 'express';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import {
  ACCOUNT_AUDIT_TABLE,
  LoginLimiter,
  MIN_PASSWORD_LENGTH,
  autoShortName,
  isSessionValid,
  normalizeFullName,
  passwordProblem,
  resolveNames,
  resolvePermissions,
  sanitizePermissions,
} from '../src/lib/accountProfile';

type CallerInfo = { role: string; userId: string; name: string };

export function createAuthRouter(supabase: SupabaseClient, requireAuth: RequestHandler) {
  const router = Router();

  const ROLE_RANK: Record<string, number> = { cashier: 1, manager: 2, owner: 3 };
  const rankOf = (role: string): number => ROLE_RANK[role] ?? 1;

  /**
   * Xác định chức vụ của người gọi từ JWT (server-side — KHÔNG tin client).
   * - Dev/LAN: requireAuth đã cho qua mà không kèm JWT → coi như owner (giống adminStore).
   * - Có JWT hợp lệ nhưng thiếu/không rõ role → mặc định 'cashier' (thấp nhất) để fail an toàn.
   * - JWT có nhưng không hợp lệ → trả null (caller trả 401).
   */
  const resolveCaller = async (req: Request): Promise<CallerInfo | null> => {
    const authHeader = req.headers.authorization;
    const jwt = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
    if (!jwt) return null; // defense-in-depth: requireAuth (Lớp 1) đã chặn LAN-bypass trước
    const { data: { user }, error } = await supabase.auth.getUser(jwt);
    if (error || !user) return null;
    // Đăng xuất từ xa: phiên cấp trước mốc sessions_valid_after bị coi là hết hiệu lực
    if (!isSessionValid(jwtIssuedAt(jwt), user.user_metadata?.sessions_valid_after as string | undefined)) return null;
    return {
      role: String(user.user_metadata?.role ?? 'cashier').toLowerCase(),
      userId: user.id,
      name: resolveNames(user.user_metadata, user.email ?? '').fullName || user.email?.split('@')[0] || '',
    };
  };

  /** iat (giây) trong JWT; không đọc được → undefined (coi như hợp lệ). */
  const jwtIssuedAt = (jwt: string): number | undefined => {
    try {
      const payload = JSON.parse(Buffer.from(jwt.split('.')[1] ?? '', 'base64url').toString('utf8'));
      return typeof payload.iat === 'number' ? payload.iat : undefined;
    } catch {
      return undefined;
    }
  };

  /** Ghi nhật ký tài khoản vào audit_logs. Lỗi ghi không chặn thao tác chính. */
  const audit = async (
    caller: { userId: string; name: string; role?: string } | null,
    targetId: string,
    action: string,
    detail: Record<string, unknown> = {}
  ): Promise<void> => {
    try {
      const { error } = await supabase.from('audit_logs').insert({
        table_name: ACCOUNT_AUDIT_TABLE,
        record_id: targetId,
        action,
        snapshot: { ...detail, actor_id: caller?.userId ?? null, actor_name: caller?.name ?? '', actor_role: caller?.role ?? '' },
      });
      if (error) console.error('[AUTH] audit error:', error.message);
    } catch (e) {
      console.error('[AUTH] audit error:', e instanceof Error ? e.message : e);
    }
  };

  const getTarget = async (id: string) => {
    const { data } = await supabase.auth.admin.getUserById(id);
    return data?.user ?? null;
  };
  const targetLabel = (u: { email?: string; user_metadata?: Record<string, unknown> } | null): string =>
    (u && (resolveNames(u.user_metadata, u.email ?? '').fullName || u.email?.split('@')[0])) || '';

  /** Quản lý chỉ được động tới thu ngân. Trả về lỗi 403 hoặc null nếu hợp lệ. */
  const managerScopeError = (caller: CallerInfo, targetRole: string): string | null =>
    caller.role !== 'owner' && targetRole !== 'cashier' ? 'Quản lý chỉ được thao tác trên tài khoản thu ngân.' : null;

  const mergeMeta = async (id: string, patch: Record<string, unknown>) => {
    const target = await getTarget(id);
    const meta = { ...(target?.user_metadata || {}), ...patch };
    return supabase.auth.admin.updateUserById(id, { user_metadata: meta });
  };

  const loginLimiter = new LoginLimiter();

  const countOwners = async (): Promise<number> => {
    const { data } = await supabase.auth.admin.listUsers({ perPage: 1000 });
    return (data?.users ?? []).filter(
      u => String(u.user_metadata?.role ?? '').toLowerCase() === 'owner'
    ).length;
  };

  const getTargetRole = async (id: string): Promise<string> => {
    const { data } = await supabase.auth.admin.getUserById(id);
    return String(data?.user?.user_metadata?.role ?? 'cashier').toLowerCase();
  };

  // Cổng: chỉ chủ cửa hàng (owner)
  const requireOwner: RequestHandler = async (req, res, next) => {
    const caller = await resolveCaller(req);
    if (!caller) return res.status(401).json({ error: 'Phiên đăng nhập không hợp lệ.' });
    if (caller.role !== 'owner') {
      return res.status(403).json({ error: 'Chỉ chủ cửa hàng mới có quyền thực hiện thao tác này.' });
    }
    res.locals.caller = caller;
    next();
  };

  // Cổng: quản lý hoặc chủ cửa hàng
  const requireManagerOrOwner: RequestHandler = async (req, res, next) => {
    const caller = await resolveCaller(req);
    if (!caller) return res.status(401).json({ error: 'Phiên đăng nhập không hợp lệ.' });
    if (rankOf(caller.role) < rankOf('manager')) {
      return res.status(403).json({ error: 'Bạn không có quyền quản lý tài khoản.' });
    }
    res.locals.caller = caller;
    next();
  };

  /**
   * GET /api/auth/has-accounts
   * Không cần đăng nhập — cho frontend biết hệ thống đã có tài khoản nào chưa, để quyết định
   * hiện màn hình đăng nhập bình thường hay màn hình "Thiết lập lần đầu" (sau khi trắng hóa).
   */
  router.get('/api/auth/has-accounts', async (_req, res) => {
    const { data, error } = await supabase.auth.admin.listUsers({ perPage: 1 });
    if (error) return res.status(500).json({ error: error.message });
    return res.json({ hasAccounts: (data?.users?.length ?? 0) > 0 });
  });

  /**
   * POST /api/auth/bootstrap-owner
   * Không cần đăng nhập (chicken-and-egg: sau khi trắng hóa không còn ai đăng nhập được) —
   * NHƯNG chỉ hoạt động khi hệ thống thật sự chưa có tài khoản nào (kiểm tra phía server,
   * không tin client) — nếu đã có tài khoản, từ chối ngay để tránh bị lợi dụng chiếm quyền.
   */
  router.post('/api/auth/bootstrap-owner', async (req, res) => {
    const { data: existing, error: listErr } = await supabase.auth.admin.listUsers({ perPage: 1 });
    if (listErr) return res.status(500).json({ error: listErr.message });
    if ((existing?.users?.length ?? 0) > 0) {
      return res.status(403).json({ error: 'Hệ thống đã có tài khoản — không thể thiết lập lại.' });
    }

    const { email, password, displayName } = req.body as {
      email?: string;
      password?: string;
      displayName?: string;
    };
    if (!email || !password) {
      return res.status(400).json({ error: 'Thiếu email hoặc mật khẩu.' });
    }
    const pwErr = passwordProblem(password);
    if (pwErr) return res.status(400).json({ error: pwErr });

    const fullName = normalizeFullName(displayName);
    const { data, error } = await supabase.auth.admin.createUser({
      email: email.trim().toLowerCase(),
      password,
      email_confirm: true,
      user_metadata: {
        role: 'owner',
        full_name: fullName,
        display_name: fullName || email.split('@')[0],
        short_name: autoShortName(fullName),
      },
    });
    if (error) return res.status(400).json({ error: error.message });
    return res.json({ success: true, userId: data.user?.id });
  });

  /**
   * POST /api/auth/register
   * Tạo user mới bằng Admin API — bỏ qua xác nhận email hoàn toàn.
   * Thu ngân: { username, password, role: 'cashier', fullName }
   * Quản lý/Chủ: { email, password, role, fullName }
   * fullName BẮT BUỘC. shortName tùy chọn (mặc định = từ cuối của họ tên).
   * Tài khoản mới bị buộc đổi mật khẩu ở lần đăng nhập đầu.
   */
  router.post('/api/auth/register', requireAuth, requireManagerOrOwner, async (req, res) => {
    const { username, email, password, role, fullName, displayName, shortName, employeeId, permissions } = req.body as {
      username?: string;
      email?: string;
      password?: string;
      role?: string;
      fullName?: string;
      displayName?: string; // tương thích cũ
      shortName?: string;
      employeeId?: string;
      permissions?: unknown;
    };

    if (!password) {
      return res.status(400).json({ error: 'Thiếu mật khẩu.' });
    }
    const pwErr = passwordProblem(password);
    if (pwErr) return res.status(400).json({ error: pwErr });

    const name = normalizeFullName(fullName || displayName);
    if (name.length < 2 || name.includes('@')) {
      return res.status(400).json({ error: 'Vui lòng nhập họ và tên đầy đủ của nhân viên.' });
    }

    const resolvedRole = (role || 'cashier').toLowerCase();
    if (!['cashier', 'manager', 'owner'].includes(resolvedRole)) {
      return res.status(400).json({ error: 'Chức vụ không hợp lệ.' });
    }
    // Quản lý chỉ được tạo thu ngân — không được tạo manager/owner (chống leo thang đặc quyền)
    const caller = res.locals.caller as CallerInfo;
    if (caller.role !== 'owner' && resolvedRole !== 'cashier') {
      return res.status(403).json({ error: 'Quản lý chỉ được tạo tài khoản thu ngân.' });
    }
    let resolvedEmail: string;

    if (email) {
      // Quản lý / Chủ cửa hàng: dùng email thật hoặc SĐT → @sdt.local
      const isPhoneNumber = /^[0-9+\s\-()]{8,15}$/.test(email.trim());
      resolvedEmail = isPhoneNumber
        ? `${email.trim().replace(/\D/g, '')}@sdt.local`
        : email.trim().toLowerCase();
    } else if (username) {
      const usernameClean = username.trim().toLowerCase();
      if (!/^[a-z0-9_.\-]+$/.test(usernameClean)) {
        return res.status(400).json({ error: 'Tên đăng nhập chỉ được chứa chữ thường, số, dấu _ hoặc dấu chấm.' });
      }
      resolvedEmail = `${usernameClean}@cfobrain.local`;
    } else {
      return res.status(400).json({ error: 'Thiếu tên đăng nhập hoặc email.' });
    }

    const meta: Record<string, unknown> = {
      role: resolvedRole,
      full_name: name,
      display_name: name, // giữ cho code cũ đọc display_name
      short_name: normalizeFullName(shortName) || autoShortName(name),
      must_change_password: true,
      created_by: caller.userId,
    };
    if (employeeId) meta.employee_id = String(employeeId);
    // Quyền chi tiết riêng: chỉ chủ được đặt
    if (caller.role === 'owner' && resolvedRole !== 'owner') {
      const custom = sanitizePermissions(permissions);
      if (Object.keys(custom).length) meta.permissions = custom;
    }

    const { data, error } = await supabase.auth.admin.createUser({
      email: resolvedEmail,
      password,
      email_confirm: true,
      user_metadata: meta,
    });

    if (error) {
      if (error.message?.includes('already registered') || error.message?.includes('already exists')) {
        return res.status(409).json({ error: 'Tài khoản này đã được sử dụng.' });
      }
      return res.status(400).json({ error: error.message });
    }

    await audit(caller, data.user?.id ?? '', 'create', { target_name: name, role: resolvedRole, login: resolvedEmail });
    return res.json({ success: true, userId: data.user?.id });
  });

  /**
   * GET /api/auth/accounts
   * Lấy danh sách tất cả tài khoản (chỉ dùng trong Settings).
   */
  router.get('/api/auth/accounts', requireAuth, requireManagerOrOwner, async (_req, res) => {
    const { data, error } = await supabase.auth.admin.listUsers({ perPage: 1000 });
    if (error) {
      console.error('[AUTH] admin.listUsers error:', error.message, error.status);
      return res.status(500).json({ error: error.message });
    }

    const accounts = data.users.map(u => {
      const role = String(u.user_metadata?.role || 'owner').toLowerCase();
      const names = resolveNames(u.user_metadata, u.email ?? '');
      return {
        id: u.id,
        email: u.email,
        role,
        fullName: names.fullName,
        shortName: names.shortName,
        missingFullName: names.missingFullName,
        // Tương thích cũ: tên để hiện — họ tên, chưa có thì phần trước @ của tên đăng nhập
        displayName: names.fullName || u.email?.split('@')[0] || '',
        createdAt: u.created_at,
        lastSignIn: u.last_sign_in_at ?? null,
        banned: u.banned_until ? new Date(u.banned_until) > new Date() : false,
        mustChangePassword: u.user_metadata?.must_change_password === true,
        employeeId: (u.user_metadata?.employee_id as string | undefined) ?? null,
        permissions: resolvePermissions(role, u.user_metadata?.permissions),
        hasCustomPermissions: !!u.user_metadata?.permissions && Object.keys(sanitizePermissions(u.user_metadata.permissions)).length > 0,
      };
    });

    return res.json({ accounts });
  });

  /**
   * GET /api/auth/audit — nhật ký thao tác tài khoản (100 dòng gần nhất).
   */
  router.get('/api/auth/audit', requireAuth, requireManagerOrOwner, async (req, res) => {
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 100));
    const { data, error } = await supabase
      .from('audit_logs')
      .select('id, record_id, action, snapshot, created_at')
      .eq('table_name', ACCOUNT_AUDIT_TABLE)
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) return res.status(500).json({ error: error.message });
    return res.json({ entries: data ?? [] });
  });

  /**
   * PATCH /api/auth/accounts/:id/profile — sửa họ tên / tên gọi.
   * Chủ: mọi tài khoản. Quản lý: chỉ thu ngân.
   */
  router.patch('/api/auth/accounts/:id/profile', requireAuth, requireManagerOrOwner, async (req, res) => {
    const { id } = req.params as { id: string };
    const { fullName, shortName } = req.body as { fullName?: string; shortName?: string };
    const name = normalizeFullName(fullName);
    if (name.length < 2 || name.includes('@')) {
      return res.status(400).json({ error: 'Vui lòng nhập họ và tên đầy đủ.' });
    }
    const caller = res.locals.caller as CallerInfo;
    const target = await getTarget(id);
    if (!target) return res.status(404).json({ error: 'Không tìm thấy tài khoản.' });
    const scope = managerScopeError(caller, String(target.user_metadata?.role ?? 'cashier').toLowerCase());
    if (scope) return res.status(403).json({ error: scope });

    const short = normalizeFullName(shortName) || autoShortName(name);
    const { error } = await mergeMeta(id, { full_name: name, display_name: name, short_name: short });
    if (error) return res.status(400).json({ error: error.message });
    await audit(caller, id, 'profile', { target_name: name, from: targetLabel(target), short_name: short });
    return res.json({ success: true, fullName: name, shortName: short });
  });

  /**
   * PATCH /api/auth/accounts/:id/role
   * Đổi chức vụ cho tài khoản.
   */
  router.patch('/api/auth/accounts/:id/role', requireAuth, requireOwner, async (req, res) => {
    const { id } = req.params as { id: string };
    const { role } = req.body as { role?: string };
    if (!role || !['cashier', 'manager', 'owner'].includes(role)) {
      return res.status(400).json({ error: 'Chức vụ không hợp lệ.' });
    }
    const caller = res.locals.caller as CallerInfo;
    if (id === caller.userId) {
      return res.status(400).json({ error: 'Không thể tự đổi chức vụ của chính mình.' });
    }
    // Hạ quyền một owner → đảm bảo vẫn còn ít nhất 1 owner khác
    const currentRole = await getTargetRole(id);
    if (currentRole === 'owner' && role !== 'owner' && (await countOwners()) <= 1) {
      return res.status(400).json({ error: 'Không thể hạ quyền chủ cửa hàng cuối cùng.' });
    }
    const target = await getTarget(id);
    const { error } = await mergeMeta(id, { role });
    if (error) return res.status(400).json({ error: error.message });
    await audit(caller, id, 'role', { target_name: targetLabel(target), from: currentRole, to: role });
    return res.json({ success: true });
  });

  /**
   * PATCH /api/auth/accounts/:id/password
   * Đặt lại mật khẩu cho tài khoản. Buộc đổi ở lần đăng nhập sau + đăng xuất các phiên cũ.
   */
  router.patch('/api/auth/accounts/:id/password', requireAuth, requireManagerOrOwner, async (req, res) => {
    const { id } = req.params as { id: string };
    const { password } = req.body as { password?: string };
    const pwErr = passwordProblem(password ?? '');
    if (!password || pwErr) {
      return res.status(400).json({ error: pwErr ?? 'Thiếu mật khẩu.' });
    }
    // Quản lý chỉ được đặt lại mật khẩu cho thu ngân
    const caller = res.locals.caller as CallerInfo;
    if (caller.role !== 'owner' && (await getTargetRole(id)) !== 'cashier') {
      return res.status(403).json({ error: 'Quản lý chỉ được đặt lại mật khẩu cho thu ngân.' });
    }
    const target = await getTarget(id);
    const { error } = await supabase.auth.admin.updateUserById(id, {
      password,
      user_metadata: {
        ...(target?.user_metadata || {}),
        must_change_password: true,
        sessions_valid_after: new Date().toISOString(),
      },
    });
    if (error) return res.status(400).json({ error: error.message });
    await audit(caller, id, 'password', { target_name: targetLabel(target) });
    return res.json({ success: true });
  });

  /**
   * PATCH /api/auth/accounts/:id/ban — khóa / mở khóa tài khoản (thay cho xóa).
   * Khóa = không đăng nhập được + đăng xuất mọi phiên; tên vẫn nằm trên hóa đơn cũ.
   */
  router.patch('/api/auth/accounts/:id/ban', requireAuth, requireManagerOrOwner, async (req, res) => {
    const { id } = req.params as { id: string };
    const { locked } = req.body as { locked?: boolean };
    if (typeof locked !== 'boolean') return res.status(400).json({ error: 'Thiếu trạng thái khóa.' });
    const caller = res.locals.caller as CallerInfo;
    if (id === caller.userId) return res.status(400).json({ error: 'Không thể tự khóa tài khoản của chính mình.' });
    const target = await getTarget(id);
    if (!target) return res.status(404).json({ error: 'Không tìm thấy tài khoản.' });
    const targetRole = String(target.user_metadata?.role ?? 'cashier').toLowerCase();
    const scope = managerScopeError(caller, targetRole);
    if (scope) return res.status(403).json({ error: scope });
    if (locked && targetRole === 'owner' && (await countOwners()) <= 1) {
      return res.status(400).json({ error: 'Không thể khóa chủ cửa hàng cuối cùng.' });
    }
    const { error } = await supabase.auth.admin.updateUserById(id, {
      ban_duration: locked ? '876000h' : 'none',
      user_metadata: locked
        ? { ...(target.user_metadata || {}), sessions_valid_after: new Date().toISOString() }
        : target.user_metadata,
    });
    if (error) return res.status(400).json({ error: error.message });
    await audit(caller, id, locked ? 'lock' : 'unlock', { target_name: targetLabel(target) });
    return res.json({ success: true });
  });

  /**
   * POST /api/auth/accounts/:id/logout — đăng xuất mọi thiết bị của tài khoản.
   */
  router.post('/api/auth/accounts/:id/logout', requireAuth, requireManagerOrOwner, async (req, res) => {
    const { id } = req.params as { id: string };
    const caller = res.locals.caller as CallerInfo;
    const target = await getTarget(id);
    if (!target) return res.status(404).json({ error: 'Không tìm thấy tài khoản.' });
    const scope = managerScopeError(caller, String(target.user_metadata?.role ?? 'cashier').toLowerCase());
    if (scope) return res.status(403).json({ error: scope });
    const { error } = await mergeMeta(id, { sessions_valid_after: new Date().toISOString() });
    if (error) return res.status(400).json({ error: error.message });
    await audit(caller, id, 'logout-all', { target_name: targetLabel(target) });
    return res.json({ success: true });
  });

  /**
   * PATCH /api/auth/accounts/:id/permissions — quyền chi tiết (chỉ chủ). { permissions: {...} | null }
   */
  router.patch('/api/auth/accounts/:id/permissions', requireAuth, requireOwner, async (req, res) => {
    const { id } = req.params as { id: string };
    const caller = res.locals.caller as CallerInfo;
    const target = await getTarget(id);
    if (!target) return res.status(404).json({ error: 'Không tìm thấy tài khoản.' });
    const targetRole = String(target.user_metadata?.role ?? 'cashier').toLowerCase();
    if (targetRole === 'owner') return res.status(400).json({ error: 'Chủ cửa hàng luôn có đủ quyền.' });
    const custom = req.body?.permissions === null ? null : sanitizePermissions(req.body?.permissions);
    const { error } = await mergeMeta(id, { permissions: custom && Object.keys(custom).length ? custom : null });
    if (error) return res.status(400).json({ error: error.message });
    await audit(caller, id, 'permissions', { target_name: targetLabel(target), permissions: custom });
    return res.json({ success: true, permissions: resolvePermissions(targetRole, custom) });
  });

  /**
   * PATCH /api/auth/accounts/:id/employee — liên kết tài khoản với nhân viên trong Nhân sự. { employeeId | null }
   */
  router.patch('/api/auth/accounts/:id/employee', requireAuth, requireManagerOrOwner, async (req, res) => {
    const { id } = req.params as { id: string };
    const { employeeId } = req.body as { employeeId?: string | null };
    const caller = res.locals.caller as CallerInfo;
    const target = await getTarget(id);
    if (!target) return res.status(404).json({ error: 'Không tìm thấy tài khoản.' });
    const scope = managerScopeError(caller, String(target.user_metadata?.role ?? 'cashier').toLowerCase());
    if (scope) return res.status(403).json({ error: scope });
    const { error } = await mergeMeta(id, { employee_id: employeeId ? String(employeeId) : null });
    if (error) return res.status(400).json({ error: error.message });
    await audit(caller, id, 'link-employee', { target_name: targetLabel(target), employee_id: employeeId ?? null });
    return res.json({ success: true });
  });

  /**
   * DELETE /api/auth/accounts/:id
   * Xóa tài khoản — CHỈ khi chưa từng đăng nhập (tài khoản đã dùng thì khóa, để giữ tên trên hóa đơn/nhật ký).
   */
  router.delete('/api/auth/accounts/:id', requireAuth, requireManagerOrOwner, async (req, res) => {
    const { id } = req.params as { id: string };
    const caller = res.locals.caller as CallerInfo;
    if (id === caller.userId) {
      return res.status(400).json({ error: 'Không thể tự xóa tài khoản của chính mình.' });
    }
    const target = await getTarget(id);
    const targetRole = String(target?.user_metadata?.role ?? 'cashier').toLowerCase();
    // Quản lý chỉ được xóa thu ngân
    if (caller.role !== 'owner' && targetRole !== 'cashier') {
      return res.status(403).json({ error: 'Quản lý chỉ được xóa tài khoản thu ngân.' });
    }
    // Không cho xóa owner cuối cùng
    if (targetRole === 'owner' && (await countOwners()) <= 1) {
      return res.status(400).json({ error: 'Không thể xóa chủ cửa hàng cuối cùng.' });
    }
    if (target?.last_sign_in_at) {
      return res.status(409).json({ error: 'Tài khoản này đã từng đăng nhập — hãy khóa thay vì xóa để giữ tên trên hóa đơn cũ.' });
    }
    const { error } = await supabase.auth.admin.deleteUser(id);
    if (error) return res.status(400).json({ error: error.message });
    await audit(caller, id, 'delete', { target_name: targetLabel(target), role: targetRole });
    return res.json({ success: true });
  });

  /**
   * PATCH /api/auth/me/profile — tự sửa họ tên / tên gọi của chính mình.
   */
  router.patch('/api/auth/me/profile', requireAuth, async (req, res) => {
    const caller = await resolveCaller(req);
    if (!caller) return res.status(401).json({ error: 'Phiên đăng nhập không hợp lệ.' });
    const { fullName, shortName } = req.body as { fullName?: string; shortName?: string };
    const name = normalizeFullName(fullName);
    if (name.length < 2 || name.includes('@')) {
      return res.status(400).json({ error: 'Vui lòng nhập họ và tên đầy đủ.' });
    }
    const short = normalizeFullName(shortName) || autoShortName(name);
    const { error } = await mergeMeta(caller.userId, { full_name: name, display_name: name, short_name: short });
    if (error) return res.status(400).json({ error: error.message });
    await audit({ ...caller, name }, caller.userId, 'profile', { target_name: name, from: caller.name, self: true });
    return res.json({ success: true, fullName: name, shortName: short });
  });

  /**
   * POST /api/auth/me/password — tự đổi mật khẩu; gỡ cờ "buộc đổi mật khẩu".
   */
  router.post('/api/auth/me/password', requireAuth, async (req, res) => {
    const caller = await resolveCaller(req);
    if (!caller) return res.status(401).json({ error: 'Phiên đăng nhập không hợp lệ.' });
    const { newPassword } = req.body as { newPassword?: string };
    const pwErr = passwordProblem(newPassword ?? '');
    if (!newPassword || pwErr) return res.status(400).json({ error: pwErr ?? 'Thiếu mật khẩu mới.' });
    const target = await getTarget(caller.userId);
    const { error } = await supabase.auth.admin.updateUserById(caller.userId, {
      password: newPassword,
      user_metadata: { ...(target?.user_metadata || {}), must_change_password: false },
    });
    if (error) return res.status(400).json({ error: error.message });
    await audit(caller, caller.userId, 'self-password', { target_name: caller.name });
    return res.json({ success: true });
  });

  /**
   * POST /api/auth/session-event — trình duyệt báo "tôi vừa đăng nhập", kèm mã thiết bị.
   * Thiết bị lạ (tài khoản đã có thiết bị khác) → ghi nhật ký 'new-device'.
   */
  router.post('/api/auth/session-event', requireAuth, async (req, res) => {
    const caller = await resolveCaller(req);
    if (!caller) return res.status(401).json({ error: 'Phiên đăng nhập không hợp lệ.' });
    const deviceId = String(req.body?.deviceId ?? '').slice(0, 64);
    if (!/^[A-Za-z0-9-]{8,64}$/.test(deviceId)) return res.status(400).json({ error: 'Mã thiết bị không hợp lệ.' });
    const target = await getTarget(caller.userId);
    const known: string[] = Array.isArray(target?.user_metadata?.known_devices) ? (target!.user_metadata!.known_devices as string[]) : [];
    if (known.includes(deviceId)) return res.json({ newDevice: false });
    const next = [...known, deviceId].slice(-10);
    await mergeMeta(caller.userId, { known_devices: next });
    const isNew = known.length > 0; // lần đầu tiên không tính là "lạ"
    if (isNew) {
      await audit(caller, caller.userId, 'new-device', {
        target_name: caller.name,
        user_agent: String(req.headers['user-agent'] ?? '').slice(0, 120),
      });
    }
    return res.json({ newDevice: isNew });
  });

  /**
   * POST /api/auth/verify-manager
   * Xác minh credentials của manager/owner mà không đổi session hiện tại.
   * Giới hạn đăng nhập sai: 5 lần / 10 phút → khóa 5 phút (theo tên đăng nhập + IP).
   */
  router.post('/api/auth/verify-manager', async (req, res) => {
    const { username, password } = req.body as { username?: string; password?: string };
    if (!username || !password) {
      return res.status(400).json({ error: 'Thiếu thông tin đăng nhập.' });
    }

    const limiterKey = `${username.trim().toLowerCase()}|${req.ip ?? ''}`;
    const wait = loginLimiter.retryAfter(limiterKey);
    if (wait > 0) {
      res.setHeader('Retry-After', String(wait));
      return res.status(429).json({ error: `Nhập sai quá nhiều lần. Thử lại sau ${Math.ceil(wait / 60)} phút.` });
    }

    const email = username.includes('@')
      ? username
      : `${username.trim().toLowerCase()}@cfobrain.local`;

    const tempClient = createClient(
      process.env.SUPABASE_URL!,
      process.env.SUPABASE_ANON_KEY!
    );

    const { data, error } = await tempClient.auth.signInWithPassword({ email, password });
    if (error || !data.user) {
      const lockedFor = loginLimiter.fail(limiterKey);
      if (lockedFor > 0) {
        res.setHeader('Retry-After', String(lockedFor));
        return res.status(429).json({ error: `Nhập sai quá nhiều lần. Thử lại sau ${Math.ceil(lockedFor / 60)} phút.` });
      }
      return res.status(401).json({ error: 'Tài khoản hoặc mật khẩu không đúng.' });
    }
    loginLimiter.success(limiterKey);

    // Fail an toàn: thiếu role → chuỗi rỗng (KHÔNG mặc định 'owner')
    const role = String(data.user.user_metadata?.role ?? '').toLowerCase();
    await tempClient.auth.signOut();

    if (role !== 'manager' && role !== 'owner') {
      return res.status(403).json({ error: 'Tài khoản này không có quyền quản lý.' });
    }

    const names = resolveNames(data.user.user_metadata, data.user.email ?? '');
    return res.json({
      success: true,
      role,
      displayName: names.fullName || username,
      shortName: names.shortName,
    });
  });

  return router;
}
