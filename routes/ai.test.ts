import { describe, expect, it, beforeAll, afterAll, vi } from 'vitest';
import express from 'express';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';

// Test TẦNG HTTP cho createAiRouter (audit 2026-07-21 GĐ4: route AI — cửa DUY NHẤT được
// phép gọi Claude API theo codebase.md — trước đây 0 test). Trọng tâm bảo mật/chi phí:
// (1) mọi route /api/ai đi qua requireAuth, (2) lỗi từ Claude KHÔNG leak chi tiết kỹ
// thuật/API key ra client, (3) validate input trước khi tốn 1 lời gọi Claude.

const callClaudeMock = vi.fn();
vi.mock('../services/agents/claudeClient', () => ({
  callClaude: (...args: unknown[]) => callClaudeMock(...args),
  callClaudeWithFile: (...args: unknown[]) => callClaudeMock(...args),
  callClaudeChat: (...args: unknown[]) => callClaudeMock(...args),
}));

const { createAiRouter } = await import('./ai');

// requireAuth stub: chặn 401 trừ khi có header x-test-auth — khẳng định router.use gắn đúng.
const requireAuthStub: express.RequestHandler = (req, res, next) => {
  if (req.headers['x-test-auth'] === 'yes') return next();
  res.status(401).json({ error: 'Unauthorized' });
};

function startApp(): Promise<{ server: Server; baseUrl: string }> {
  const app = express();
  app.use(express.json());
  app.use(createAiRouter(requireAuthStub));
  return new Promise(resolve => {
    const server = app.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

const authed = { 'Content-Type': 'application/json', 'x-test-auth': 'yes' };

describe('createAiRouter — auth + không leak lỗi', () => {
  let server: Server;
  let baseUrl: string;
  beforeAll(async () => { ({ server, baseUrl } = await startApp()); });
  afterAll(() => server?.close());

  it('không qua requireAuth → 401 (router.use gắn đúng)', async () => {
    const res = await fetch(`${baseUrl}/api/ai/executive-briefing`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contextData: 'x' }),
    });
    expect(res.status).toBe(401);
    expect(callClaudeMock).not.toHaveBeenCalled();
  });

  it('thiếu contextData → 400, KHÔNG gọi Claude (tiết kiệm chi phí)', async () => {
    callClaudeMock.mockClear();
    const res = await fetch(`${baseUrl}/api/ai/executive-briefing`, {
      method: 'POST', headers: authed, body: JSON.stringify({}),
    });
    expect(res.status).toBe(400);
    expect(callClaudeMock).not.toHaveBeenCalled();
  });

  it('Claude throw lỗi chứa API key → client CHỈ nhận thông báo chung, KHÔNG leak', async () => {
    callClaudeMock.mockClear();
    // Lỗi giả lập lộ secret — đúng thứ KHÔNG được trả về client
    callClaudeMock.mockRejectedValueOnce(
      new Error('401 Unauthorized: invalid x-api-key sk-ant-api03-SECRETKEY123')
    );
    const res = await fetch(`${baseUrl}/api/ai/executive-briefing`, {
      method: 'POST', headers: authed, body: JSON.stringify({ contextData: 'dữ liệu' }),
    });
    expect(res.status).toBe(500);
    const bodyText = await res.text();
    expect(bodyText).not.toContain('sk-ant');
    expect(bodyText).not.toContain('x-api-key');
    expect(bodyText).not.toContain('SECRETKEY');
    // Chỉ trả thông báo chung
    expect(JSON.parse(bodyText).error).toBe('AI service error');
  });

  it('thành công → trả { result } từ Claude', async () => {
    callClaudeMock.mockClear();
    callClaudeMock.mockResolvedValueOnce('Phân tích tài chính...');
    const res = await fetch(`${baseUrl}/api/ai/executive-briefing`, {
      method: 'POST', headers: authed, body: JSON.stringify({ contextData: 'dữ liệu thật' }),
    });
    expect(res.status).toBe(200);
    expect((await res.json()).result).toBe('Phân tích tài chính...');
    expect(callClaudeMock).toHaveBeenCalledTimes(1);
  });
});

describe('/api/ai/business-insight (Màn Kinh doanh)', () => {
  let server: Server;
  let baseUrl: string;
  beforeAll(async () => { ({ server, baseUrl } = await startApp()); });
  afterAll(() => server?.close());

  it('cần đăng nhập; dữ liệu quá dài → 400 không gọi Claude; thành công dùng sonnet', async () => {
    callClaudeMock.mockClear();
    const noAuth = await fetch(`${baseUrl}/api/ai/business-insight`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contextData: 'x' }),
    });
    expect(noAuth.status).toBe(401);

    const tooLong = await fetch(`${baseUrl}/api/ai/business-insight`, {
      method: 'POST', headers: authed, body: JSON.stringify({ contextData: 'x'.repeat(12_001) }),
    });
    expect(tooLong.status).toBe(400);
    expect(callClaudeMock).not.toHaveBeenCalled();

    callClaudeMock.mockResolvedValueOnce('**Tình hình** ...');
    const ok = await fetch(`${baseUrl}/api/ai/business-insight`, {
      method: 'POST', headers: authed, body: JSON.stringify({ contextData: '{"kỳ":"Tháng 7/2026"}' }),
    });
    expect(ok.status).toBe(200);
    expect((await ok.json()).result).toBe('**Tình hình** ...');
    expect(callClaudeMock.mock.calls[0][0]).toMatchObject({ model: 'claude-sonnet-4-6' });
  });
});

describe('/api/ai/inventory-insight (Màn Tồn kho)', () => {
  let server: Server;
  let baseUrl: string;
  beforeAll(async () => { ({ server, baseUrl } = await startApp()); });
  afterAll(() => server?.close());

  it('cần đăng nhập; dữ liệu quá dài → 400 không gọi Claude; thành công dùng sonnet', async () => {
    callClaudeMock.mockClear();
    const noAuth = await fetch(`${baseUrl}/api/ai/inventory-insight`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contextData: 'x' }),
    });
    expect(noAuth.status).toBe(401);

    const tooLong = await fetch(`${baseUrl}/api/ai/inventory-insight`, {
      method: 'POST', headers: authed, body: JSON.stringify({ contextData: 'x'.repeat(12_001) }),
    });
    expect(tooLong.status).toBe(400);
    expect(callClaudeMock).not.toHaveBeenCalled();

    callClaudeMock.mockResolvedValueOnce('**Tình hình** ...');
    const ok = await fetch(`${baseUrl}/api/ai/inventory-insight`, {
      method: 'POST', headers: authed, body: JSON.stringify({ contextData: '{"tienTrongHangTrieu":412}' }),
    });
    expect(ok.status).toBe(200);
    expect(callClaudeMock.mock.calls[0][0]).toMatchObject({ model: 'claude-sonnet-4-6' });
  });
});

describe('/api/ai/{purchase,staff,customer}-insight (Mua hàng · Nhân viên · Khách hàng)', () => {
  let server: Server;
  let baseUrl: string;
  beforeAll(async () => { ({ server, baseUrl } = await startApp()); });
  afterAll(() => server?.close());

  it.each(['purchase-insight', 'staff-insight', 'customer-insight'])(
    '%s: cần đăng nhập; quá dài → 400; thành công dùng sonnet',
    async path => {
      callClaudeMock.mockClear();
      const noAuth = await fetch(`${baseUrl}/api/ai/${path}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contextData: 'x' }),
      });
      expect(noAuth.status).toBe(401);
      const tooLong = await fetch(`${baseUrl}/api/ai/${path}`, {
        method: 'POST', headers: authed, body: JSON.stringify({ contextData: 'x'.repeat(12_001) }),
      });
      expect(tooLong.status).toBe(400);
      expect(callClaudeMock).not.toHaveBeenCalled();
      callClaudeMock.mockResolvedValueOnce('**Tình hình** ...');
      const ok = await fetch(`${baseUrl}/api/ai/${path}`, {
        method: 'POST', headers: authed, body: JSON.stringify({ contextData: '{"so":1}' }),
      });
      expect(ok.status).toBe(200);
      expect(callClaudeMock.mock.calls[0][0]).toMatchObject({ model: 'claude-sonnet-4-6' });
    }
  );
});

// Khung chat (CHAT-COMPARE-01): chỉ tài khoản chủ được hỏi về tiền. Cổng nằm ở máy chủ — AI không nhận công cụ
// về tiền khi người gọi không phải chủ, nên dù trình duyệt bị sửa cũng không gọi được.
describe('POST /api/ai/chat — công cụ theo vai trò', () => {
  const toolNames = () => {
    const params = callClaudeMock.mock.calls.at(-1)?.[0] as { tools: { name: string }[]; system: string };
    return { names: params.tools.map(t => t.name), system: params.system };
  };

  async function chatAs(role: string | null): Promise<void> {
    const app = express();
    app.use(express.json());
    app.use(role === null ? createAiRouter(requireAuthStub) : createAiRouter(requireAuthStub, async () => role));
    const server: Server = await new Promise(resolve => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    try {
      const { port } = server.address() as AddressInfo;
      callClaudeMock.mockClear();
      callClaudeMock.mockResolvedValueOnce([{ type: 'text', text: 'ok' }]);
      const res = await fetch(`http://127.0.0.1:${port}/api/ai/chat`, {
        method: 'POST',
        headers: authed,
        body: JSON.stringify({ messages: [{ role: 'user', content: 'Doanh thu tháng này so với năm ngoái?' }], domain: 'sales' }),
      });
      expect(res.status).toBe(200);
    } finally {
      server.close();
    }
  }

  it('chủ: nhận compare_revenue và các công cụ về tiền', async () => {
    await chatAs('owner');
    const { names, system } = toolNames();
    expect(names).toContain('compare_revenue');
    expect(names).toContain('get_payroll_preview');
    expect(system).toContain('compare_revenue');
  });

  it('thu ngân: không có công cụ nào về tiền, lời dặn AI là từ chối', async () => {
    await chatAs('cashier');
    const { names, system } = toolNames();
    expect(names.sort()).toEqual(['get_inventory_alerts', 'get_product_details']);
    expect(system).toContain('chỉ tài khoản chủ cửa hàng xem được');
  });

  it('quản lý cũng không phải chủ', async () => {
    await chatAs('manager');
    expect(toolNames().names).not.toContain('compare_revenue');
  });

  it('quên nối dây vai trò → mặc định quyền thấp nhất (không ai xem được số tiền)', async () => {
    await chatAs(null);
    expect(toolNames().names).not.toContain('compare_revenue');
    expect(toolNames().names).not.toContain('query_ledgers');
  });
});
