import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import SwimlaneDiagram from '../../components/settings/tabs/SwimlaneDiagram';
import { S2, S6, S7, S8 } from '../../components/settings/tabs/systemMapLaneData';
import { TASKS } from '../../src/lib/taskRegistry';

const resolve = (id: string) => ({ text: `ĐÈN:${id}`, color: '#166534' });

describe('SwimlaneDiagram', () => {
  it.each([['trang 2', S2], ['trang 6', S6], ['trang 7', S7], ['trang 8', S8]])('dựng được %s và hiện đèn sống', (_n, sections) => {
    const html = renderToStaticMarkup(React.createElement(SwimlaneDiagram, { sections, resolveLamp: resolve }));
    expect(html).toContain('Nhân viên');
    expect(html).toContain('Kho sổ sách');
    expect(html).toContain('ĐÈN:');
    expect(html).not.toContain('NaN');
  });
  it('mọi lampId trong sơ đồ đều có trong sổ đăng ký tác vụ', () => {
    const ids = new Set(TASKS.map(t => t.id));
    for (const sections of [S2, S6, S7, S8]) {
      for (const s of sections) for (const r of s.rows) {
        if (r.lampId) expect(ids.has(r.lampId), r.lampId).toBe(true);
      }
    }
  });
});
