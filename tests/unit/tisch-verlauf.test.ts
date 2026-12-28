/*
 * W84 und W85 (2.28): Klänge mit Absender und der Verlauf am nativen Tisch. Der Verlauf ist genau der Stand der zuletzt
 * geschickten Szene, ohne Chat, als Klartext, und verrät bis zur Enthüllung nicht, wer übrig bleibt.
 */
import { readFileSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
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
import { logLine, renderLog, resetLog, shownLog } from '../../src/ui/render/log';
import { SEQ } from '../../src/ui/shithead/sequence';
import { LS } from '../../src/ui/storage';
import { MIT_SZENE, playOut, rngF } from './helpers';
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
  // Auch Spiele im Bau (`since`), wie der Schalter im Dev-Menü
  const echt = LS.get.bind(LS);
  vi.spyOn(LS, 'get').mockImplementation(((k: string, d: unknown) =>
    k === 'allgames' ? true : echt(k, d as never)) as never);
  start({ post: (m) => void posts.push(m as string | J), mine: vi.fn(), v: 1, chat: () => [], emote: vi.fn() });
  command({ t: 'tisch', an: true, v: 1, kann: ['klingel'] });
  // Die Stücke der Spiele laden nach, die erste Szene kommt erst danach
  for (const game of MIT_SZENE) {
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
  it.each(MIT_SZENE)('%s: Klartext, aufsteigend, ohne Chat, mit Köpfen und nie weiter als die letzte Szene', (game) => {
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
    for (const game of MIT_SZENE)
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
    command({ t: 'tisch', an: true, v: 1, kann: ['klingel'] });
  });
});

describe('Speicher am nativen Tisch: nichts mitschreiben, was dort niemand liest', () => {
  const API = { mine: vi.fn(), v: 1, emote: vi.fn(), post: (m: unknown) => void posts.push(m as string | J) };
  const web = { innerHTML: '', scrollHeight: 0, scrollTop: 0, clientHeight: 0 };
  const rest = { textContent: '', hidden: false, setAttribute: vi.fn() };
  const warte = (): Promise<void> => new Promise((r) => setTimeout(r, 5));
  const zeilen = (): number => web.innerHTML.split('<div class="e ').length - 1;
  /** Nicht jeder Eintrag hat eine Zeile */
  const soll = (v: View): number => shownLog(v).filter((e) => logLine(v, e)).length;

  beforeEach(() => {
    web.innerHTML = '';
    resetLog();
    vi.stubGlobal('document', {
      ...DOKUMENT,
      hidden: false,
      querySelector: (q: string) =>
        q === '#log' ? web : q === '#unread' || q === '#logfab' ? rest : DOKUMENT.querySelector(q),
    });
  });
  afterEach(() => {
    vi.stubGlobal('document', { ...DOKUMENT, hidden: false });
    start({ ...API, chat: () => [] });
    command({ t: 'tisch', an: true, v: 1, kann: ['klingel'] });
  });

  it.each(MIT_SZENE)('%s: Der Web-Verlauf ruht unter der Szene und steht nach tisch an:false voll da', async (game) => {
    const st = table(game);
    const v = sit(st, 'a');
    renderLog(v);
    expect(web.innerHTML).toBe('');
    // Ohne neuen Eintrag und ohne neue Ansicht, allein durch das Zurückschalten
    command({ t: 'tisch', an: false });
    await warte();
    expect(zeilen()).toBe(soll(v));
    expect(zeilen()).toBeGreaterThan(0);
  });

  it('holt nach, was während der Szene dazukam, auch wenn der Verlauf vorher schon gezeichnet war', async () => {
    const st = table('durak');
    command({ t: 'tisch', an: false });
    renderLog(sit(st, 'a'));
    const vorher = zeilen();
    command({ t: 'tisch', an: true, v: 1, kann: ['klingel'] });
    playOut(st, rngF(2), (s) => s.log.length > 25);
    const v = sit(st, 'a');
    renderLog(v);
    expect(zeilen()).toBe(vorher);
    command({ t: 'tisch', an: false });
    await warte();
    expect(zeilen()).toBe(soll(v));
    expect(zeilen()).toBeGreaterThan(vorher);
  });

  it('zeichnet den Verlauf in der Lobby weiter, dort gibt es keine Szene', () => {
    const st = table('durak');
    act(st, 'h', { type: 'tolobby' });
    renderLog(sit(st, 'a'));
    expect(zeilen()).toBeGreaterThan(0);
  });

  it('merkt gezeigte Ansichten nur bei Spicker, höchstens 30, und vergisst sie im nächsten Spiel', () => {
    const { shown } = TISCH_STATE;
    const zeige = (game: GameKind): void => {
      sit(table(game), 'a');
      TISCH_STATE.sig = '';
      flush();
    };
    for (let i = 0; i < 40; i++) zeige('cabo');
    expect(shown.size).toBe(30);
    expect(shown.get(TISCH_STATE.seq)).toBe(App.view);
    for (const game of MIT_SZENE.filter((g) => g !== 'cabo')) {
      zeige('cabo');
      expect(shown.size, game).toBeGreaterThan(0);
      zeige(game);
      expect(shown.size, game).toBe(0);
    }
  });

  it('hält die Grenze einer Szene in Bytes ein, auch wenn sie in Zeichen noch passt', () => {
    const schicke = (text: string): unknown => {
      start({ ...API, chat: () => [{ text }] as never });
      command({ t: 'tisch', an: true, v: 1, kann: ['klingel'] });
      sit(table('durak'), 'a');
      posts.length = 0;
      flush();
      return posts.at(-1);
    };
    expect(schicke('a'.repeat(400_000))).toBeTypeOf('string');
    expect(schicke('ä'.repeat(200_000))).toBeTypeOf('string');
    // 270.000 Zeichen, aber 540.000 Bytes
    expect(schicke('ä'.repeat(270_000))).toMatchObject({ e: 'tisch', an: false, grund: 'fehler' });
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
    command({ t: 'tisch', an: true, v: 1, kann: ['klingel'] });
  });
});
