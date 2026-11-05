/**
 * Route trạng thái hệ thống (SYSTEM-MAP-01) — cho trang Cài đặt › Sơ đồ hệ thống.
 * Chỉ chủ cửa hàng (owner) được gọi: nội dung lỗi có thể chứa chi tiết kỹ thuật.
 * Chỉ ĐỌC — mọi ghi sổ nằm ở services/systemEvents.ts.
 */
import { Router, RequestHandler, Request, Response } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  TASKS,
  computeLamp,
  countLamps,
  worstLamp,
  type Lamp,
  type SystemEventRow,
} from '../src/lib/taskRegistry';
import { errMessage, recordTaskEvent, runTracked } from '../services/systemEvents';
import { runDataChecks } from '../services/dataCheckJob';
import { summarizeDataChecks } from '../services/dataChecks';

const EVENTS_PER_TASK = 20;

export function createSystemRouter(supabase: SupabaseClient, requireAuth: RequestHandler): Router {
  const router = Router();

  /** Cùng quy tắc với /api/data/audit-logs: có JWT thì phải là owner; dev/LAN không JWT → coi như owner. Trả true nếu được qua. */
  const ensureOwner = async (req: Request, res: Response): Promise<boolean> => {
    const authHeader = req.headers.authorization;
    const jwt = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
    if (!jwt) return true;
    const { data: { user }, error: userError } = await supabase.auth.getUser(jwt);
    if (userError || !user) { res.status(401).json({ error: 'Phiên đăng nhập không hợp lệ' }); return false; }
    const role = String(user.user_metadata?.role ?? 'cashier').toLowerCase();
    if (role !== 'owner') { res.status(403).json({ error: 'Chỉ chủ cửa hàng mới được xem trạng thái hệ thống' }); return false; }
    return true;
  };

  // Chạy kiểm tra số liệu ngay (CHỈ ĐỌC) và trả kết quả đầy đủ để chủ xem. Cũng ghi vào sổ như lần chạy đêm.
  router.post('/api/system/data-check', requireAuth, async (req, res) => {
    if (!(await ensureOwner(req, res))) return;
    try {
      const result = await runTracked('data-check', () => runDataChecks(supabase), summarizeDataChecks);
      res.json({ data: result });
    } catch (e) {
      console.error('[SystemRoute] data-check failed:', errMessage(e));
      res.status(500).json({ error: 'Không chạy được kiểm tra số liệu' });
    }
  });

  // Máy bán hàng báo lỗi về iMac. Chỉ nhận các mã trong danh sách, giới hạn tần suất để không làm đầy sổ.
  const CLIENT_TASKS = new Set(['pos-customer-points']);
  const clientWindow: number[] = [];
  router.post('/api/system/client-error', requireAuth, (req, res) => {
    const task = String(req.body?.task ?? '');
    if (!CLIENT_TASKS.has(task)) return res.status(400).json({ error: 'Mã báo lỗi không hợp lệ' });
    const now = Date.now();
    while (clientWindow.length > 0 && now - clientWindow[0] > 60_000) clientWindow.shift();
    if (clientWindow.length >= 20) return res.status(429).json({ error: 'Báo lỗi quá dày' });
    clientWindow.push(now);
    const message = String(req.body?.message ?? 'Lỗi không rõ').slice(0, 300);
    recordTaskEvent(task, 'error', `Máy bán hàng báo: ${message}`);
    res.json({ ok: true });
  });

  router.get('/api/system/status', requireAuth, async (req, res) => {
    if (!(await ensureOwner(req, res))) return;

    try {
      const now = new Date();

      // Mã sự kiện thật sự có trong sổ: các việc chạy ngầm + dịch vụ ghi trực tiếp (kể cả mã con Zalo/Email)
      const recordedIds = new Set<string>();
      for (const t of TASKS) {
        if (!t.tracked) continue;
        if (t.kind === 'job') recordedIds.add(t.id);
        for (const c of t.combine ?? []) recordedIds.add(c);
        if (t.kind === 'service' && !t.fromTask && !t.combine && t.id !== 'svc-server' && t.id !== 'svc-db') recordedIds.add(t.id);
      }

      const eventsById = new Map<string, SystemEventRow[]>();
      await Promise.all(
        [...recordedIds].map(async id => {
          const { data, error } = await supabase
            .from('system_events')
            .select('task_id,status,message,detail,created_at')
            .eq('task_id', id)
            .order('created_at', { ascending: false })
            .limit(EVENTS_PER_TASK);
          if (error) throw new Error(error.message);
          eventsById.set(id, (data ?? []) as SystemEventRow[]);
        })
      );

      // Kiểm tra sống: kho sổ sách
      let dbOk = true;
      let dbMsg: string | null = null;
      try {
        const { error } = await supabase.from('system_events').select('id', { head: true, count: 'exact' }).limit(1);
        if (error) { dbOk = false; dbMsg = error.message; }
      } catch (e) {
        dbOk = false;
        dbMsg = errMessage(e);
      }

      const lamps: Lamp[] = TASKS.map((def): Lamp => {
        if (def.id === 'svc-server') {
          return { ...computeLamp({ ...def, tracked: true }, [], now), state: 'ok', summary: 'Đang chạy' };
        }
        if (def.id === 'svc-db') {
          const base = computeLamp({ ...def, tracked: true }, [], now);
          return dbOk
            ? { ...base, state: 'ok', summary: 'Đọc/ghi được' }
            : { ...base, state: 'error', summary: 'Không đọc/ghi được', lastMessage: dbMsg };
        }
        if (def.fromTask) {
          const src = TASKS.find(t => t.id === def.fromTask)!;
          return { ...computeLamp(src, eventsById.get(src.id) ?? [], now), id: def.id };
        }
        if (def.combine) {
          const children = def.combine.map(cid => computeLamp({ ...def, id: cid, staleAfterMin: undefined }, eventsById.get(cid) ?? [], now));
          return worstLamp(def.id, children);
        }
        return computeLamp(def, eventsById.get(def.id) ?? [], now);
      });

      res.json({
        data: {
          now: now.toISOString(),
          lamps,
          counts: countLamps(lamps),
        },
      });
    } catch (e) {
      console.error('[SystemRoute] status failed:', errMessage(e));
      res.status(500).json({ error: 'Không đọc được trạng thái hệ thống' });
    }
  });

  return router;
}
