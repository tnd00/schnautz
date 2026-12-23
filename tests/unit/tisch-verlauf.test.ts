/*
 * W84 und W85 (2.28): Klänge mit Absender und der Verlauf am nativen Tisch. Der Verlauf ist genau der Stand der zuletzt
 * geschickten Szene, ohne Chat, als Klartext, und verrät bis zur Enthüllung nicht, wer übrig bleibt.
 */
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from '../../src/game/actions';
import { addPlayer, newState } from '../../src/game/state';
import type { GameKind, LogEntry, State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import type { J } from '../../src/native/tisch/base';
import { command, flush, start, TISCH_STATE, verlauf } from '../../src/native/tisch/index';
import { App, watch } from '../../src/ui/app';
import { setMuted } from '../../src/ui/blocked';
import { hideShithead, ZER } from '../../src/ui/ceremony';
import { planOf } from '../../src/ui/ceremony-plan';
import { liveFx } from '../../src/ui/livefx';
import { SEQ } from '../../src/ui/shithead/sequence';
import { PLAYABLE, playOut, rngF } from './helpers';
import { DOKUMENT } from './tisch-cabo-hilfe';

vi.mock('../../src/net/dispatch', () => ({ doAct: vi.fn() }));
vi.mock('../../src/ui/render/index', async (orig) => ({ ...(await orig<object>()), render: vi.fn() }));
vi.mock('../../src/ui/soundboard', async (orig) => ({ ...(await orig<object>()), playSounds: vi.fn() }));

const posts: (string | J)[] = [];
const klaenge = (): J[] => posts.filter((x): x is J => typeof x === 'object' && x.e === 'klang');
const NAMES = ['Mia', 'Lena & Co', 'Kalle'];

beforeAll(async () => {
  vi.stubGlobal('CSS', { escape: (x: string) => x });
  vi.stubGlobal('document', { ...DOKUMENT, hidden: false });
  start({ post: (m) => void posts.push(m as string | J), mine: vi.fn(), v: 1, chat: () => [], emote: vi.fn() });
  command({ t: 'tisch', an: true, v: 1 });
  // Die Stücke der Spiele laden nach, die erste Szene kommt erst danach
  for (const game of PLAYABLE) {
    posts.length = 0;
    const st = table(game);
    sit(st, 'a');
    flush();
    await vi.waitFor(() => expect(posts.length, game).toBeGreaterThan(0), 30_000);
  }
}, 90_000);
afterAll(async () => {
  command({ t: 'tisch', an: false });
  // Das Kino der Zeremonie lädt nach und zeichnet dann noch einmal. Unter Last dauerte das länger als die 50 ms
  App.view = null;
  await import('../../src/ui/ceremony-kino');
  await new Promise((r) => setTimeout(r, 50));
  vi.unstubAllGlobals();
});
beforeEach(() => {
  posts.length = 0;
  Object.assign(App, { zerHide: '', seenN: 0 });
  Object.assign(ZER, { logN: 0 });
  SEQ.busy = false;
  setMuted(() => false);
});

function table(game: GameKind, seed = 3): State {
  const rng = rngF(seed);
  const st = newState('h', NAMES[0]);
  addPlayer(st, 'a', NAMES[1]);
  addPlayer(st, 'b', NAMES[2]);
  st.game = game;
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  return st;
}

function sit(st: State, me: string): View {
  Object.assign(App, { me, role: 'guest', busy: false, code: 'TEST', view: viewFor(st, me) });
  return App.view!;
}

const ids = (): number[] => verlauf().zeilen.map((z) => z.id);
const texts = (): string[] => verlauf().zeilen.map((z) => z.text);

describe('W85 Verlauf zur Szene', () => {
  it.each(PLAYABLE)('%s: Klartext, aufsteigend, ohne Chat, mit Köpfen und nie weiter als die letzte Szene', (game) => {
    const rng = rngF(9);
    const st = table(game, 9);
    let n = 0;
    let koepfe = 0;
    let last = 0;
    for (let i = 0; i < 400; i++) {
      if (i % 7 === 0) act(st, 'h', { type: 'chat', text: `Geheimwort ${i}` }, rng);
      let k = 0;
      playOut(st, rng, () => k++ > 0);
      const v = sit(st, 'a');
      if (st.phase === 'over') break;
      flush();
      const z = verlauf().zeilen;
      expect(z.length).toBeLessThanOrEqual(90);
      expect(z.map((x) => x.id)).toEqual([...z.map((x) => x.id)].sort((a, b) => a - b));
      for (const x of z) {
        expect(x.text, JSON.stringify(x)).toMatch(/\S/);
        expect(x.text).not.toMatch(/<|&\w+;|undefined|NaN|Geheimwort|\s{2}|^\s|\s$/);
        expect(x.text.length).toBeLessThanOrEqual(240);
        if (x.kopf) koepfe++;
      }
      // Ein neuer Stand ohne neue Szene ändert die Antwort nicht
      const vorher = z.at(-1)?.id ?? 0;
      act(st, 'h', { type: 'emote', e: '👍' }, rng);
      act(st, 'h', { type: 'chat', text: 'Geheimwort' }, rng);
      App.view = { ...v, log: [...v.log, { k: 'tobot', n: 9e8, p: 'b', name: 'Kalle' } as LogEntry] };
      expect(verlauf().zeilen.at(-1)?.id ?? 0).toBe(vorher);
      App.view = v;
      n++;
      last = Math.max(last, vorher);
    }
    expect(n).toBeGreaterThan(5);
    // Form wie im Beispiel für die App
    const bsp = JSON.parse(readFileSync(new URL('../fixtures/bridge/data-verlauf.json', import.meta.url), 'utf8')) as {
      data: { zeilen: J[] };
    };
    const form = (z: object): string => Object.keys(z).sort().join();
    const formen = new Set(bsp.data.zeilen.map(form));
    for (const z of verlauf().zeilen) expect(formen).toContain(form(z));
    expect(koepfe).toBeGreaterThan(0);
    expect(last).toBeGreaterThan(5);
  });

  it('verrät bis zur Enthüllung nicht, wie die Partie ausging, danach steht alles da', () => {
    let fertig = 0;
    for (const game of PLAYABLE)
      for (let seed = 1; seed <= 6; seed++) {
        const st = table(game, seed);
        const v0 = sit(st, 'a');
        playOut(st, rngF(seed));
        const v = viewFor(st, 'a');
        const look = planOf(game);
        if (look.kind === 'none') throw new Error(game);
        // Wie applyView: Der Ausgang ist schon verborgen, wenn der Tisch gezeichnet wird
        App.view = v0;
        hideShithead(v, v.log);
        App.view = v;
        if (!App.zerHide) continue;
        flush();
        const end = v.log.findIndex((e) => e.k === look.endKind);
        const zeigt = ids();
        const kinds = v.log.filter((e) => zeigt.includes(e.n)).map((e) => e.k);
        expect(kinds, game).not.toContain(look.endKind);
        expect(Math.max(...zeigt)).toBeLessThan(v.log[end].n);
        if (look.doneKind && v.log[end - 1].k === look.doneKind) {
          fertig++;
          expect(zeigt).not.toContain(v.log[end - 1].n);
        }
        App.zerHide = '';
        flush();
        expect(ids()).toContain(v.log[end].n);
      }
    expect(fertig).toBeGreaterThan(5);
  });

  it('hält zurück, was der Web-Tisch zurückhält: Ablauf bei Shithead, Aufdecken, Blockierte', () => {
    const st = table('shithead');
    playOut(st, rngF(4), (s) => s.log.length > 25);
    const v = sit(st, 'a');
    flush();
    const alle = ids();
    const mitte = alle[Math.floor(alle.length / 2)];
    SEQ.busy = true;
    App.seenN = mitte;
    TISCH_STATE.sig = '';
    flush();
    expect(Math.max(...ids())).toBe(mitte);
    SEQ.busy = false;
    ZER.logN = mitte;
    TISCH_STATE.sig = '';
    flush();
    expect(Math.max(...ids())).toBeLessThan(mitte);
    ZER.logN = 0;
    TISCH_STATE.sig = '';
    flush();
    expect(ids()).toEqual(alle);
    // Blockieren gilt sofort, auch ohne neue Szene
    const vonB = v.log.filter((e) => 'p' in e && e.p === 'b').map((e) => e.n);
    setMuted((_v, e) => 'p' in e && e.p === 'b');
    expect(ids().some((n) => vonB.includes(n))).toBe(false);
  });

  it('ist ohne Szene leer: vor dem ersten Zeichnen, in der Lobby und nach tisch an:false', () => {
    const st = table('durak');
    sit(st, 'a');
    flush();
    expect(texts().length).toBeGreaterThan(0);
    act(st, 'h', { type: 'tolobby' });
    sit(st, 'a');
    flush();
    expect(verlauf()).toEqual({ zeilen: [] });
    sit(table('durak', 4), 'a');
    flush();
    expect(texts().length).toBeGreaterThan(0);
    command({ t: 'tisch', an: false });
    expect(verlauf()).toEqual({ zeilen: [] });
    command({ t: 'tisch', an: true, v: 1 });
  });
});

describe('W84 Klang mit Absender', () => {
  it('jeder neue Klang einmal, auch der eigene, nichts Altes und nichts von Blockierten', () => {
    const st = table('schnautz');
    const show = (): void => {
      liveFx(viewFor(st, 'a'));
      sit(st, 'a');
    };
    sit(st, 'a');
    App.fxSync = true;
    App.fxQuietUntil = 0;
    show();
    act(st, 'a', { type: 'sound', s: 'horn' });
    act(st, 'b', { type: 'sound', s: 'clap' });
    show();
    show();
    const bsp = JSON.parse(
      readFileSync(new URL('../fixtures/bridge/nachricht-klang.json', import.meta.url), 'utf8'),
    ) as J;
    expect(klaenge()).toEqual([
      { e: 'klang', from: 'a', id: 'horn' },
      { e: 'klang', from: 'b', id: 'clap' },
    ]);
    expect(Object.keys(klaenge()[0]).sort()).toEqual(Object.keys(bsp).sort());
    posts.length = 0;
    setMuted((_v, e) => 'p' in e && e.p === 'b');
    act(st, 'b', { type: 'sound', s: 'horn' });
    show();
    expect(klaenge()).toEqual([]);
    // Ohne Szene spielt der Web-Tisch alles selbst
    setMuted(() => false);
    command({ t: 'tisch', an: false });
    act(st, 'b', { type: 'sound', s: 'horn' });
    show();
    expect(klaenge()).toEqual([]);
    expect(watch.fx).toBeUndefined();
    command({ t: 'tisch', an: true, v: 1 });
  });
});
