import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import express from 'express';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { SupabaseClient } from '@supabase/supabase-js';
import { createDataRouter } from './data';

// Test TẦNG HTTP cho lớp chặn xóa khách hàng (routes/data.ts → findCustomerDeleteBlock).
// Khách còn nợ / đã có đơn / có lịch sử công nợ → 409, KHÔNG gọi lệnh xóa.
// Cùng khuôn với routes/data.test.ts: express thật + fetch, supabase giả.

interface Scenario {
  debtAmount?: number;
  orderCount?: number;
  debtHistoryCount?: number;
  countError?: boolean;
}

function makeSupabaseMock(scenario: Scenario) {
  const deleteCalls: { table: string; id: string }[] = [];
  const countQueries: { table: string; column: string; id: string }[] = [];

  const client = {
    auth: { getUser: () => Promise.resolve({ data: { user: null }, error: { message: 'no jwt' } }) },
    from: (table: string) => {
      if (table === 'audit_logs') {
        return { insert: () => Promise.resolve({ error: null }) };
      }
      return {
        // select('*') → .eq().single() (snapshot) ; select('id', {count, head}) → .eq() (đếm)
        select: (_cols: string, options?: { count?: string; head?: boolean }) => ({
          eq: (column: string, id: string) => {
            if (options?.head) {
              countQueries.push({ table, column, id });
              if (scenario.countError) {
                return Promise.resolve({ count: null, error: { message: 'db down' } });
              }
              const count =
                table === 'pos_orders'
                  ? scenario.orderCount ?? 0
                  : table === 'customer_debt_history'
                    ? scenario.debtHistoryCount ?? 0
                    : 0;
              return Promise.resolve({ count, error: null });
            }
            return {
              single: () =>
                Promise.resolve({
                  data: { id, name: 'Khách thử', debt_amount: scenario.debtAmount ?? 0 },
                  error: null,
                }),
            };
          },
        }),
        delete: () => ({
          eq: (_col: string, id: string) => {
            deleteCalls.push({ table, id });
            return Promise.resolve({ error: null });
          },
        }),
      };
    },
  } as unknown as SupabaseClient;

  return { client, deleteCalls, countQueries };
}

const passAuth: express.RequestHandler = (_req, _res, next) => next();

function startApp(client: SupabaseClient): Promise<{ server: Server; baseUrl: string }> {
  const app = express();
  app.use(express.json());
  app.use(createDataRouter(client, passAuth));
  return new Promise(resolve => {
    const server = app.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

async function del(baseUrl: string, key: string, id: string) {
  const res = await fetch(`${baseUrl}/api/data/delete`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key, id }),
  });
  return { status: res.status, json: (await res.json()) as Record<string, unknown> };
}

describe('xóa khách hàng — chặn khi còn nợ / đã có đơn (tầng HTTP)', () => {
  let server: Server | null = null;
  const originalConsoleError = console.error;

  beforeEach(() => {
    console.error = () => {}; // route log lỗi 500 có chủ đích trong test "countError"
  });
  afterEach(() => {
    console.error = originalConsoleError;
    server?.close();
    server = null;
  });

  async function run(scenario: Scenario, key = 'posCustomers') {
    const mock = makeSupabaseMock(scenario);
    const started = await startApp(mock.client);
    server = started.server;
    const result = await del(started.baseUrl, key, 'c-1');
    return { ...result, mock };
  }

  it('khách sạch (không nợ, không đơn, không lịch sử nợ) → 200 và xóa đúng dòng', async () => {
    const { status, mock } = await run({});
    expect(status).toBe(200);
    expect(mock.deleteCalls).toEqual([{ table: 'pos_customers', id: 'c-1' }]);
    // Đã thật sự hỏi cả 2 bảng theo đúng cột customer_id trước khi xóa
    expect(mock.countQueries).toEqual([
      { table: 'pos_orders', column: 'customer_id', id: 'c-1' },
      { table: 'customer_debt_history', column: 'customer_id', id: 'c-1' },
    ]);
  });

  it('khách còn nợ → 409, thông báo tiếng Việt, KHÔNG xóa', async () => {
    const { status, json, mock } = await run({ debtAmount: 150000 });
    expect(status).toBe(409);
    expect(String(json.error)).toContain('còn nợ');
    expect(mock.deleteCalls).toHaveLength(0);
  });

  it('khách đã có đơn hàng → 409, KHÔNG xóa', async () => {
    const { status, json, mock } = await run({ orderCount: 3 });
    expect(status).toBe(409);
    expect(String(json.error)).toContain('đã có đơn hàng');
    expect(mock.deleteCalls).toHaveLength(0);
  });

  it('khách không còn đơn nhưng có lịch sử công nợ → 409, KHÔNG xóa', async () => {
    const { status, json, mock } = await run({ debtHistoryCount: 2 });
    expect(status).toBe(409);
    expect(String(json.error)).toContain('lịch sử công nợ');
    expect(mock.deleteCalls).toHaveLength(0);
  });

  it('không kiểm tra được (DB lỗi) → 500 và KHÔNG xóa (thà chặn nhầm còn hơn xóa nhầm)', async () => {
    const { status, mock } = await run({ countError: true });
    expect(status).toBe(500);
    expect(mock.deleteCalls).toHaveLength(0);
  });

  it('bảng khác (hàng hóa) không bị lớp chặn này ảnh hưởng', async () => {
    const { status, mock } = await run({ orderCount: 99, debtAmount: 99 }, 'posProducts');
    expect(status).toBe(200);
    expect(mock.deleteCalls).toEqual([{ table: 'pos_products', id: 'c-1' }]);
    expect(mock.countQueries).toHaveLength(0);
  });
});
