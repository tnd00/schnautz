import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';

// Node hat keinen localStorage, ohne ihn wäre die Kennung bei jedem Aufruf neu
const mem = new Map<string, string>();
vi.stubGlobal('window', {
  localStorage: {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
  },
});
const { deviceHash, deviceId } = await import('../../src/net/device');

describe('W45: Gerätekennung und Hash', () => {
  it('neue Kennung ist lang, der Hash ist genau das, was der Server nachrechnet', async () => {
    const id = deviceId();
    expect(id).toMatch(/^d-[0-9a-f]{32}$/);
    expect(deviceId()).toBe(id);
    // supabase/migrations/20261211100000_sicherheit_221.sql: left(encode(digest(p_geraet, 'sha256'), 'hex'), 16)
    expect(await deviceHash()).toBe(createHash('sha256').update(id).digest('hex').slice(0, 16));
  });
});
