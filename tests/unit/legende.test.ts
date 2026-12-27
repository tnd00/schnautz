/* Die Legende neben dem Tisch lädt nach (src/ui/legend.ts): Bis dahin ist die ganze Spalte unsichtbar, dann steht alles da. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { View } from '../../src/game/types';

const v = { game: 'durak', phase: 'play', rules: { turnSecs: 0 } } as unknown as View;
const side = { style: { visibility: '' } };
const box = { innerHTML: '', parentElement: side };

beforeEach(() => {
  vi.resetModules();
  Object.assign(box, { innerHTML: '' });
  side.style.visibility = '';
  vi.doMock('../../src/ui/dom', () => ({ $: () => box, isMobile: () => false }));
  vi.doMock('../../src/ui/fit', () => ({ fitDesktop: vi.fn() }));
  vi.doMock('../../src/ui/storage', () => ({ LS: { get: (_: string, d: unknown) => d } }));
});

describe('Legende neben dem Tisch', () => {
  it('Spalte erscheint erst mit der Legende und wird danach nur bei Änderungen neu gezeichnet', async () => {
    const html = vi.fn(() => 'Legende');
    vi.doMock('../../src/ui/render/legend', () => ({ legendHTML: html }));
    vi.doMock('../../src/ui/app', () => ({ App: { view: v } }));
    const { loadLegend, renderLegend } = await import('../../src/ui/legend');
    renderLegend(v);
    renderLegend(v);
    expect([box.innerHTML, side.style.visibility]).toEqual(['', 'hidden']);
    await loadLegend();
    await vi.waitFor(() => expect([box.innerHTML, side.style.visibility]).toEqual(['Legende', '']));
    renderLegend(v);
    expect(html).toHaveBeenCalledTimes(1);
  });

  it('scheitert das Laden, steht die Spalte trotzdem da und nicht jedes Zeichnen lädt neu', async () => {
    const load = vi.fn(() => {
      throw new Error('fehlt');
    });
    vi.doMock('../../src/ui/render/legend', load);
    vi.doMock('../../src/ui/app', () => ({ App: { view: v } }));
    const { legendLoading, renderLegend } = await import('../../src/ui/legend');
    renderLegend(v);
    expect([side.style.visibility, legendLoading()]).toEqual(['hidden', true]);
    await vi.waitFor(() => expect([side.style.visibility, legendLoading()]).toEqual(['', false]));
    renderLegend(v);
    await vi.waitFor(() => expect(side.style.visibility).toBe(''));
    expect(load).toHaveBeenCalledTimes(1);
  });
});
