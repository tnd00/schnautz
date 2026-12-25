/*
 * Wurfleiste per Tastatur (openPick, closePick): Der Fokus geht nur mit, wenn der Auslöser ihn hatte, und kommt beim
 * Schließen zurück. Den Weg mit Tab im echten Browser prüft schnautz.spec.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addPlayer, newState } from '../../src/game/state';
import { viewFor } from '../../src/game/view';

/** Nachgebautes Element: Fokus und Attribute, mehr braucht die Leiste hier nicht */
interface Fake {
  attrs: Record<string, string>;
  kids: Fake[];
  [k: string]: unknown;
}
const dom = vi.hoisted(() => ({ active: null as unknown, pick: null as unknown, row: null as unknown }));
vi.mock('../../src/ui/dom', async (orig) => ({
  ...(await orig<object>()),
  $opt: (q: string) =>
    q === '#tosspick' ? dom.pick : q === '#overlay .modal' && dom.row ? { querySelector: () => dom.row } : null,
}));

function fake(attrs: Record<string, string> = {}, kids: Fake[] = []): Fake {
  const el: Fake = {
    attrs,
    kids,
    isConnected: true,
    classList: { toggle: () => {} },
    style: {},
    innerHTML: '',
    setAttribute: (k: string, v: string) => void (attrs[k] = v),
    removeAttribute: (k: string) => void delete attrs[k],
    matches: () => 'tabindex' in attrs,
    contains: (x: unknown) => !!x && (x === el || kids.includes(x as Fake)),
    querySelector: () => kids.find((k) => !('disabled' in k.attrs)) ?? null,
    querySelectorAll: () => [],
    closest: () => null,
    getBoundingClientRect: () => ({ left: 0, top: 0, bottom: 40, width: 200, height: 40 }),
    focus: () => void (dom.active = el),
    remove: () => {
      if ((el.contains as (x: unknown) => boolean)(dom.active)) dom.active = null;
      dom.pick = null;
    },
  };
  return el;
}

let row: Fake;
let first: Fake;
let pick: Fake;
beforeEach(async () => {
  first = fake();
  dom.pick = pick = fake({}, [fake({ disabled: '' }), first]);
  dom.row = row = fake({ tabindex: '0' });
  dom.active = null;
  vi.stubGlobal('document', {
    body: { classList: { contains: () => true } },
    addEventListener: () => {},
    get activeElement() {
      return dom.active;
    },
  });
  vi.stubGlobal('window', { innerWidth: 390, innerHeight: 844 });
  vi.stubGlobal('addEventListener', () => {});
  vi.stubGlobal('CSS', { escape: (s: string) => s });
  vi.stubGlobal('cancelAnimationFrame', () => {});
  const { App } = await import('../../src/ui/app');
  const st = newState('h', 'Host');
  addPlayer(st, 'p1', 'Paul');
  Object.assign(App, { me: 'h', role: 'guest', view: viewFor(st, 'h') });
});
afterEach(() => vi.unstubAllGlobals());

describe('Wurfleiste per Tastatur', () => {
  it('Zeile hat den Fokus: Er geht auf den ersten freien Wurf und kommt beim Schließen zurück', async () => {
    const { closePick, openPick, TOSS } = await import('../../src/ui/toss');
    dom.active = row;
    openPick('p1');
    expect(dom.active).toBe(first);
    expect(pick.attrs).toMatchObject({ role: 'dialog', 'aria-modal': 'true' });
    closePick();
    expect(TOSS.pick).toBeNull();
    expect(dom.active).toBe(row);
  });

  it('sind alle Würfe kurz gesperrt, nimmt die Leiste selbst den Fokus', async () => {
    const { openPick } = await import('../../src/ui/toss');
    pick.kids.forEach((k) => (k.attrs.disabled = ''));
    dom.active = row;
    openPick('p1');
    expect(dom.active).toBe(pick);
  });

  it('Fokus liegt woanders (Chat): Öffnen und Schließen lassen ihn dort', async () => {
    const { closePick, openPick } = await import('../../src/ui/toss');
    const chat = (dom.active = fake());
    openPick('p1');
    expect(dom.active).toBe(chat);
    expect(pick.attrs).toEqual({ 'aria-label': expect.any(String), role: 'group' });
    closePick();
    expect(dom.active).toBe(chat);
  });
});
