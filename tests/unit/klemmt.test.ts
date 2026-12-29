/*
 * Klemmt der Tisch? (src/native/klemmt.ts) Je Art ein Fall, der sie auslöst, und die, in denen nichts kommen darf:
 * langsame Leute, gesperrtes Gerät, Abriss, Chat. Dazu ganze Partien der KI: Kein Zug lässt die Lage stehen.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { botDecide } from '../../src/bots/index';
import { act } from '../../src/game/actions';
import { addBot, newState } from '../../src/game/state';
import type { Action, State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { fehlerText, KI_MS, kiLage, Stand, wache, ZUG_MS, type Klemmt } from '../../src/native/klemmt';
import { G } from '../../src/net/guest';
import { H } from '../../src/net/host';
import { App, watch } from '../../src/ui/app';
import { PLAYABLE, rngF } from './helpers';

beforeAll(async () => {
  for (const g of ['pasch', 'schocken', 'romme', 'maumau', 'gier', 'bunt', 'cabo', 'durak'] as const)
    await import(`../../src/ui/${g}/index.ts`);
});

function tisch(game: (typeof PLAYABLE)[number], seed: number, leute = 4): State {
  const st = newState('h', 'Mia');
  const rng = rngF(seed);
  act(st, 'h', { type: 'game', game }, rng);
  act(st, 'h', { type: 'rules', rules: { seats: leute, turnSecs: 0, dk: { cheat: seed % 2 === 0 } } }, rng);
  while (st.players.length < leute) addBot(st, rng);
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  return st;
}

describe('ki', () => {
  it.each(PLAYABLE)('%s: in ganzen Partien steht die Lage nach keinem Zug der KI still', (game) => {
    let gesehen = 0;
    let laengste = 0;
    for (let g = 0; g < 12; g++) {
      const rng = rngF(900 + g);
      const st = tisch(game, 900 + g, 2 + (g % 4));
      // Der Gastgeber schaut nur zu, sonst wartete die Partie nie allein auf die KI
      st.players[0].bot = true;
      let alt: string | null = null;
      let gleich = 0;
      for (let i = 0; st.phase !== 'over' && i < 3000; i++) {
        const jetzt = kiLage(st);
        gleich = jetzt !== null && jetzt === alt ? gleich + 1 : 0;
        laengste = Math.max(laengste, gleich);
        alt = jetzt;
        if (jetzt) gesehen++;
        if (st.sh?.win?.lock) act(st, 'h', { type: 'shunlock', id: st.sh.win.id }, rng);
        else if (st.dk?.end) act(st, 'h', { type: 'dkunlock', id: st.dk.end.id }, rng);
        else {
          const zug = st.players.some((p) => {
            const a = botDecide(viewFor(st, p.id), rng, 'normal');
            return !!a && !act(st, p.id, a, rng);
          });
          expect(zug, `${game} ${g}: niemand zieht`).toBe(true);
        }
      }
    }
    expect(gesehen).toBeGreaterThan(50);
    expect(laengste).toBe(0);
  });

  it.each(PLAYABLE)('%s: Wartet die Partie auf einen Menschen, ist es keine Lage', (game) => {
    const st = tisch(game, 31);
    st.players.forEach((p) => delete p.bot);
    expect(kiLage(st)).toBeNull();
  });

  it('Lobby und Partieende zählen nicht, der letzte Blick bei Durak auch nicht', () => {
    const st = tisch('durak', 32);
    st.players.forEach((p) => (p.bot = true));
    expect(kiLage(st)).not.toBeNull();
    expect(kiLage({ ...st, dk: { ...st.dk!, end: { id: 1 } } })).toBeNull();
    for (const phase of ['lobby', 'over', 'end'] as const) expect(kiLage({ ...st, phase })).toBeNull();
  });

  it('Chat ändert die Lage nicht, ein Tisch mit Dauerplauderei klemmt trotzdem', () => {
    const st = tisch('schnautz', 33);
    st.players.slice(1).forEach((p) => (p.bot = true));
    st.turn = 1;
    st.phase = 'play';
    const vor = kiLage(st);
    expect(vor).not.toBeNull();
    expect(act(st, 'h', { type: 'chat', text: 'Hallo?' })).toBeNull();
    expect(kiLage(st)).toBe(vor);
  });
});

describe('Stand', () => {
  const lauf = (s: Stand, lage: unknown, sek: number, dt = 1000): (number | null)[] =>
    Array.from({ length: sek }, () => s.takt(lage, dt)).filter((x) => x !== null);

  it('meldet einmal nach der Frist und erst nach einer Änderung wieder', () => {
    const s = new Stand(30_000);
    expect(lauf(s, 'a', 30)).toEqual([]);
    expect(lauf(s, 'a', 100)).toEqual([30]);
    expect(lauf(s, 'b', 31)).toEqual([30]);
  });

  it('zählt nach einer Lücke neu und kommt mit null nie an', () => {
    const s = new Stand(30_000);
    lauf(s, 'a', 25);
    expect(s.takt('a', 600_000)).toBeNull();
    expect(lauf(s, 'a', 29)).toEqual([]);
    expect(lauf(s, null, 200)).toEqual([]);
    expect(lauf(s, 'a', 200, Infinity)).toEqual([]);
  });
});

describe('fehler', () => {
  const mit = (e: Error, stack: string): Error => Object.assign(e, { stack });

  it('nennt bei Fehlern im Code Wortlaut und Stelle, bei anderen nur Name und Stelle', () => {
    const stack = 'f@https://x.example/assets/index-abc.js:12:345';
    expect(fehlerText(mit(new TypeError('undefined is not an object'), stack))).toBe(
      'TypeError: undefined is not an object (index-abc.js:12:345)',
    );
    expect(fehlerText(mit(new Error('Karte H7 von Mia'), stack))).toBe('Error (index-abc.js:12:345)');
    expect(fehlerText(mit(new RangeError('x'.repeat(900)), stack))).toHaveLength(300);
  });

  it('übergeht Netz, Nachladen, Ton und alles, was kein Fehler ist', () => {
    for (const m of ['Load failed', 'Failed to fetch', 'Importing a module script failed.'])
      expect(fehlerText(new TypeError(m))).toBeNull();
    // So weist der Tisch eine fremde Verbindung ab (net/ids.ts), sonst könnte jeder Fremde Berichte auslösen
    expect(fehlerText(new Error('Verbindung abgelehnt, nur JSON'))).toBeNull();
    expect(fehlerText(new DOMException('play() abgelehnt', 'NotAllowedError'))).toBeNull();
    for (const x of [undefined, null, 'Text', { message: 'x' }]) expect(fehlerText(x)).toBeNull();
  });
});

describe('wache', () => {
  let kam: Klemmt[];
  let hoert: Record<string, (e: unknown) => void>;
  const doc = { visibilityState: 'visible' };
  const conn = { open: true };
  const zieh = (a: Action = { type: 'dkpass' }): void => watch.act?.(a);
  /** Sekunden vergehen, mit Herzschlag, solange `puls` gilt */
  const warte = (sek: number, puls = true): void => {
    for (let i = 0; i < sek; i++) {
      vi.advanceTimersByTime(1000);
      if (puls) G.lastPong = Date.now();
    }
  };

  beforeEach(() => {
    vi.useFakeTimers();
    kam = [];
    hoert = {};
    doc.visibilityState = 'visible';
    conn.open = true;
    vi.stubGlobal('document', doc);
    vi.stubGlobal('window', { addEventListener: (n: string, f: (e: unknown) => void) => (hoert[n] = f) });
    Object.assign(watch, { act: undefined, rej: undefined });
    Object.assign(App, { role: 'guest', view: {} as View, net: 'online' });
    Object.assign(G, { conn, last: {}, lastPong: 0 });
    wache((k) => kam.push(k));
  });
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    Object.assign(watch, { act: undefined, rej: undefined });
    Object.assign(App, { role: null, view: null, net: 'off' });
    Object.assign(G, { conn: null, last: null, lastPong: 0 });
    Object.assign(H, { st: null, live: false });
  });

  it('zug: keine Antwort trotz Herzschlag', () => {
    zieh();
    warte(ZUG_MS / 1000 + 5);
    expect(kam).toEqual([{ e: 'klemmt', art: 'zug', sekunden: ZUG_MS / 1000 }]);
  });

  it.each<[string, () => void]>([
    ['neue Ansicht', () => (G.last = {} as View)],
    ['Ablehnung', () => watch.rej?.('any.done', 'dkpass', 'Text')],
    ['neue Verbindung', () => (G.conn = { open: true } as typeof G.conn)],
    ['Verbindung zu', () => (conn.open = false)],
    ['offline', () => (App.net = 'reconnecting')],
  ])('zug: nichts nach %s', (_n, tu) => {
    zieh();
    warte(5);
    tu();
    warte(60);
    expect(kam).toEqual([]);
  });

  it('zug: nichts ohne Herzschlag, ohne Zug und nach Chat oder Wurf', () => {
    warte(60);
    zieh({ type: 'chat', text: 'x' });
    zieh({ type: 'toss', item: 'tomato', to: 'h' } as Action);
    warte(60);
    G.lastPong = 0;
    zieh();
    warte(60, false);
    expect(kam).toEqual([]);
  });

  it('ki: beim Gastgeber nach der Frist, im Hintergrund nie', () => {
    const st = tisch('schnautz', 34);
    st.players.forEach((p) => (p.bot = true));
    Object.assign(App, { role: 'host' });
    Object.assign(H, { st, live: true });
    doc.visibilityState = 'hidden';
    warte(100);
    expect(kam).toEqual([]);
    doc.visibilityState = 'visible';
    warte(KI_MS / 1000 + 5);
    expect(kam).toEqual([{ e: 'klemmt', art: 'ki', sekunden: KI_MS / 1000 }]);
  });

  it('fehler: nur der erste und nur an einem Tisch', () => {
    App.view = null;
    hoert.error({ error: new TypeError('a') });
    expect(kam).toEqual([]);
    App.view = {} as View;
    hoert.unhandledrejection({ reason: new TypeError('b') });
    hoert.error({ error: new TypeError('c') });
    expect(kam.map((k) => [k.art, k.fehler?.slice(0, 12)])).toEqual([['fehler', 'TypeError: b']]);
  });
});
