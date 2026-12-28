/*
 * W80: Kino am nativen Tisch (src/native/tisch/index.ts, sceneEnd in src/ui/ceremony-kino.ts). Der letzte Zug geht durch
 * applyView wie am echten Tisch, mit falschen Zeitgebern: Der Verlierer bleibt verborgen, solange die Zeitlupe läuft,
 * genau eine Szene trägt die Zeitlupe und genau eine die Enthüllung samt Blatt. Mit TISCH_OUT=<ordner> schreibt der Test
 * die Szenen für `python3 werkzeuge/pruefe.py <ordner>`.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from '../../src/game/actions';
import { addPlayer, newState } from '../../src/game/state';
import type { Card, GameKind, LogEntry, State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { giShowMs, raShowMs, scShowMs } from '../../src/game/clock';
import { RA_MAX_MS } from '../../src/game/constants';
import { TABLE } from '../../src/content/texts/table';
import type { J, Kino } from '../../src/native/tisch/base';
import { command, flush, start } from '../../src/native/tisch/index';
// Am Tisch lädt das Stück gleich mit der ersten Ansicht, hier ist es vorher da, denn die Uhr des Tests ist falsch
import { sceneEnd } from '../../src/ui/ceremony-kino';
import { SEQ } from '../../src/ui/shithead/sequence';
import { App, watch } from '../../src/ui/app';
import { applyView } from '../../src/ui/apply';
import { boardView, resetCeremony, stopTableFx, ZER } from '../../src/ui/ceremony';
import { dkSlowMs, revealDelayOf, ZER_REVEAL_MS } from '../../src/ui/ceremony-plan';
import { emit } from '../../src/ui/feedback';
import { loadGame } from '../../src/ui/game-ui';
import { myMoveNow } from '../../src/ui/helpers';
import { setPref } from '../../src/ui/prefs';
import { boardDoc } from '../../src/ui/render/board-doc';
import { CBK } from '../../src/ui/render/cabo';
import { endFindings, playOut, rngF } from './helpers';

// Das DOM fehlt hier, gezeichnet wird nur so weit, wie das Tischstück davon erfährt
vi.mock('../../src/ui/render/index', () => ({ render: () => watch.table?.() }));
vi.mock('../../src/ui/render/log', async (orig) => ({ ...(await orig<object>()), renderLog: vi.fn() }));
const sfx = vi.hoisted(() => vi.fn(() => vi.fn()));
vi.mock('../../src/ui/sound', async (orig) => ({ ...(await orig<object>()), sfx }));

/** Element, das alles schluckt: Große Meldungen hängen sich ein, sehen will sie hier niemand */
const element = (): object => {
  const kids: object[] = [];
  return {
    style: { setProperty: vi.fn(), removeProperty: vi.fn() },
    dataset: {},
    classList: classes('ingame'),
    append: (x: object) => void kids.push(x),
    appendChild: (x: object) => void kids.push(x),
    remove: vi.fn(),
    setAttribute: vi.fn(),
    addEventListener: vi.fn(),
    querySelector: () => null,
    querySelectorAll: () => [],
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }),
  };
};

type Msg = { t: number; m: unknown };
let st: State;
let codes = 0;
let sent: Msg[] = [];

const scenes = (): (J & { t: number; kino?: Kino })[] =>
  sent.flatMap(({ t, m }) => (typeof m === 'string' ? [{ ...(JSON.parse(m) as { szene: J }).szene, t }] : []));
const kinos = () => scenes().filter((s) => s.kino);
const seat = (s: J, id: string): J => (s.plaetze as J[]).find((p) => p.id === id)!;
const bare = (s: J): J => ({ ...s, seq: 0, t: 0, kino: 0 });

/** classList mit Gedächtnis, denn „calm“ an html entscheidet, ob der verdeckte Web-Tisch Shows spielt */
function classes(...have: string[]) {
  const set = new Set(have);
  return {
    add: (c: string) => void set.add(c),
    remove: (c: string) => void set.delete(c),
    toggle: (c: string, on?: boolean) => void ((on ?? !set.has(c)) ? set.add(c) : set.delete(c)),
    contains: (c: string) => set.has(c),
  };
}

/** Alle Szenen bis hierher als Dateien für pruefe.py */
function save(name: string): void {
  const out = process.env.TISCH_OUT;
  if (!out) return;
  mkdirSync(out, { recursive: true });
  scenes().forEach(({ t: _t, ...szene }, i) =>
    writeFileSync(join(out, `${name}-${i + 1}.json`), JSON.stringify({ e: 'szene', szene }, null, 1)),
  );
}

/** Zug beim Gastgeber, danach seine neue Ansicht wie nach hostCommit */
function play(pid: string, a: Parameters<typeof act>[2]): void {
  expect(act(st, pid, a, rngF(1))).toBeNull();
  applyView(viewFor(st, App.me));
}

/** Zeit vergeht, dazwischen laufen auch die Versprechen der nachgeladenen Stücke */
const wait = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms);

/** Durak zu dritt, der Stapel ist leer, a verteidigt mit zwei Karten gegen die letzte Karte von h. b ist fertig */
function lastMove(): void {
  const D = st.dk!;
  Object.assign(D, {
    trump: 'D6',
    deck: [],
    att: 'h',
    def: 'a',
    table: [{ a: 'H9', by: 'h' }],
    take: false,
    done: [],
    limit: 6,
    finished: ['b'],
    discard: 20,
    P: { h: [], a: ['H10', 'C8'] as Card[], b: [] },
  });
  st.players.find((p) => p.id === 'b')!.place = 1;
}

beforeEach(async () => {
  const ann = element();
  const root = { ...element(), classList: classes() };
  vi.stubGlobal('document', {
    hidden: false,
    querySelector: (q: string) => (q === '#announce' ? ann : null),
    querySelectorAll: () => [],
    getElementById: () => null,
    documentElement: root,
    body: element(),
    head: element(),
    createElement: element,
  });
  // Mit window setzt das Tischstück wie in der App die Klasse calm (hush)
  vi.stubGlobal('window', {
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    matchMedia: () => ({ matches: false, addEventListener: vi.fn() }),
  });
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  vi.stubGlobal('CSS', { escape: (x: string) => x });
  vi.useFakeTimers();
  sent = [];
  sfx.mockClear();
  const rng = rngF(7);
  st = newState('h', 'Mia');
  act(st, 'h', { type: 'game', game: 'durak' }, rng);
  addPlayer(st, 'a', 'Ben');
  addPlayer(st, 'b', 'Lena');
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  lastMove();
  Object.assign(App, { me: 'h', role: 'host', zerHide: '', busy: false, code: `KI${++codes}`, holdUntil: 0 });
  App.ds = { idx: [], pair: null };
  App.view = null;
  App.lastSig = null;
  App.seenN = 0;
  start({
    post: (m) => void sent.push({ t: Date.now(), m }),
    mine: vi.fn(),
    v: 1,
    chat: () => [],
    emote: vi.fn(),
  });
  command({ t: 'tisch', an: true, v: 1 });
  applyView(viewFor(st, 'h'));
  // Ein Zeitgeber aus dem vorigen Fall läuft nie ab, deshalb der erste Aufruf von Hand
  flush();
  await wait(50);
  expect(scenes()).toHaveLength(1);
});

afterEach(() => {
  command({ t: 'tisch', an: false });
  resetCeremony();
  setPref('calm', 'auto');
  Object.assign(App, { me: '', role: null, zerHide: '', view: null, code: '', holdUntil: 0 });
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const defend = (): void => play('a', { type: 'dkdefend', a: 0, i: 0, ac: 'H9', c: 'H10' });
const freshOf = (): LogEntry[] => st.log.filter((e) => e.n > 0);

describe('Kino am Partieende', () => {
  it('Durak: erst die Zeitlupe ohne Verlierer, dann er samt Blatt als eigene Szene, beides genau einmal', async () => {
    const t0 = Date.now();
    defend();
    const slow = dkSlowMs(st.log, false);
    const lead = revealDelayOf('durak', freshOf(), 0);
    expect(slow).toBeGreaterThan(2000);
    await wait(100);
    const a = kinos();
    expect(a).toHaveLength(1);
    expect(a[0].kino?.dauerMs).toBe(slow);
    // Beide Karten waren schon zu sehen oder haben ein Bild und kommen vom Platz
    expect(a[0].kino?.schritte).toMatchObject([
      { art: 'bewegen', beiMs: 80, teile: ['tisch:H9'], von: 'table', nach: 'counter', bild: ['H9'], zeitlupe: true },
      { art: 'bewegen', beiMs: 120, teile: ['tisch:H10'], von: 'a', nach: 'counter', bild: ['H10'], zeitlupe: true },
    ]);
    // Bis zur Enthüllung verrät keine Szene den Verlierer, und die App ist gesperrt
    await wait(lead - 200);
    expect(sfx).toHaveBeenCalledWith('slowmo');
    expect(sfx).not.toHaveBeenCalledWith('jlose_dk');
    for (const s of scenes().slice(1)) {
      expect(JSON.stringify(s)).not.toContain('"getroffen"');
      expect(s.ergebnis).toBeUndefined();
      expect(s.sperre).toBe(true);
      // Wer mit diesem Angriff fertig wurde, hat noch keinen Platz, sonst stünde der Durak fest (Fund n4 der App)
      expect(seat(s, 'h').etikett).toBeUndefined();
      expect(seat(s, 'h').zustaende).not.toContain('fertig');
      expect(seat(s, 'h').sag).not.toContain('Platz');
      expect(seat(s, 'b').etikett).toMatchObject({ text: 'Platz 1' });
    }
    await wait(400);
    expect(sfx).toHaveBeenCalledWith('jlose_dk');
    const b = kinos().slice(1);
    expect(b).toHaveLength(1);
    expect(b[0].t - t0).toBeGreaterThanOrEqual(lead);
    expect(b[0].ergebnis).toMatchObject({ schluessel: 'a' });
    expect(seat(b[0], 'h').etikett).toMatchObject({ text: 'Platz 2' });
    expect(seat(b[0], 'h').zustaende).toContain('fertig');
    expect(b[0].kino?.dauerMs).toBe(ZER_REVEAL_MS);
    expect(b[0].kino?.schritte).toMatchObject([
      { art: 'markieren', ziel: 'a', symbol: 'clown', text: 'Durak', ton: 'schlecht' },
      { art: 'effekt', vorlage: 'schande', ort: 'a' },
      { art: 'effekt', vorlage: 'konfetti', ort: 'a' },
    ]);
    // W129: Das Plopp kommt, wenn die Kappe in der App sitzt
    expect(sfx).not.toHaveBeenCalledWith('plop');
    await wait(790);
    expect(sfx).toHaveBeenCalledWith('plop');
    // Was danach noch kommt, trägt kein Kino mehr
    await wait(10_000);
    expect(kinos()).toHaveLength(2);
    // Die KIs warten wie nach der ganzen Enthüllung am Web-Tisch
    expect(App.holdUntil).toBeGreaterThanOrEqual(t0 + lead + ZER_REVEAL_MS);
    save('durak-kino');
  });

  it('P22: Das Ergebnis der Revanche geht nicht vor der Enthüllung an die App, danach steht es im Blatt', async () => {
    st.rematchDuel = { by: 'a', vs: 'h', game: st.games, n: 1 };
    defend();
    expect(st.log.some((e) => e.k === 'rematchend')).toBe(true);
    await wait(10_000);
    expect(sent.some(({ m }) => (m as { art?: string }).art === 'rematchend')).toBe(false);
    expect(JSON.stringify(sent.at(-1)!.m)).toContain('Revanche');
  });

  it('V5: Die Bestenliste zählt die Partie erst mit der Enthüllung', async () => {
    const gespielt = (): number => boardDoc(boardView()!).played;
    defend();
    await wait(revealDelayOf('durak', freshOf(), 0) - 100);
    expect(App.view?.phase).toBe('over');
    expect(gespielt()).toBe(0);
    await wait(400);
    expect(gespielt()).toBe(1);
    expect(ZER.before).toBeNull();
  });

  it('„… ist fertig!“ kommt erst nach der Zeitlupe', async () => {
    const t0 = Date.now();
    defend();
    const slow = dkSlowMs(st.log, false);
    await wait(slow + 200);
    const out = sent.filter(({ m }) => (m as { art?: string }).art === 'dkout');
    expect(out).toHaveLength(1);
    expect(out[0].t - t0).toBe(slow);
  });

  it('Beim Aufnehmen fliegt alles auf die Hand des Verlierers', async () => {
    play('a', { type: 'dktake' });
    await wait(100);
    expect(st.phase).toBe('over');
    expect(kinos()[0].kino?.schritte).toMatchObject([{ teile: ['tisch:H9'], von: 'table', nach: 'a:hand' }]);
    // „nimmt 1 Karte“ erst, wenn sie gelandet ist, und ohne Spruch, den der Web-Tisch erst ab sechs Karten zeigt
    const took = () => sent.flatMap(({ m }) => ((m as { art?: string }).art === 'dkpickup' ? [m] : []));
    expect(took()).toHaveLength(0);
    await wait(dkSlowMs(st.log, false));
    expect(took()).toHaveLength(1);
    expect(took()[0]).not.toHaveProperty('spruch');
  });

  it.each(['h', 'a'])('zu zweit verrät auch die Krone des Siegers nichts, gesehen von %s', async (me) => {
    Object.assign(st.dk!, { finished: [] });
    st.players = st.players.filter((p) => p.id !== 'b');
    delete st.dk!.P.b;
    Object.assign(App, { me, role: me === 'h' ? 'host' : 'guest', view: null, lastSig: null });
    applyView(viewFor(st, me));
    await wait(100);
    sent = [];
    defend();
    expect(st.phase).toBe('over');
    await wait(dkSlowMs(st.log, false));
    expect(kinos()).toHaveLength(1);
    // Auch der Vorlesesatz am Platz schweigt (Fund E3 von server), egal wie groß geschrieben
    expect(JSON.stringify(scenes())).not.toMatch(/krone/i);
    for (const s of scenes()) expect(endFindings(s, 'h', true, ['h'])).toEqual([]);
    await wait(10_000);
    expect(seat(kinos()[1], 'h')).toMatchObject({ zeichen: ['krone'], zustaende: ['fertig', 'vorn'] });
    if (me === 'a') expect(seat(kinos()[1], 'h').sag).toContain(TABLE.crown);
    expect(endFindings(kinos()[1], 'h', false)).toEqual([]);
  });

  it('Ruhig: keine Zeitlupe, die Enthüllung kommt entsprechend früher', async () => {
    setPref('calm', 'on');
    const t0 = Date.now();
    defend();
    const lead = revealDelayOf('durak', freshOf(), 0) - dkSlowMs(st.log, false);
    await wait(lead + 100);
    expect(kinos()).toHaveLength(1);
    expect(kinos()[0].ergebnis).toBeTruthy();
    expect(kinos()[0].t - t0).toBeLessThan(lead + 100);
    expect(sfx).not.toHaveBeenCalledWith('slowmo');
  });

  it('Neue Partie, Lobby und tisch an mitten im Warten: keine Enthüllung, kein Jingle', async () => {
    defend();
    await wait(500);
    expect(kinos()).toHaveLength(1);
    expect(act(st, 'h', { type: 'tolobby' }, rngF(1))).toBeNull();
    applyView(viewFor(st, 'h'));
    await wait(10_000);
    expect(kinos()).toHaveLength(1);
    expect(sfx).not.toHaveBeenCalledWith('jlose_dk');
    expect(App.zerHide).toBe('');
  });

  it('Neu am Tisch nach dem Ende: das Blatt steht da, ohne Kino', async () => {
    defend();
    stopTableFx();
    App.view = null;
    App.lastSig = null;
    command({ t: 'tisch', an: true, v: 1 });
    sent = [];
    applyView(viewFor(st, 'h'));
    await wait(10_000);
    expect(scenes()[0].ergebnis).toBeTruthy();
    expect(kinos()).toHaveLength(0);
  });

  it('wartet auf eine Zählshow, wer sie überspringt, wartet nur noch den Rest', async () => {
    const left = CBK.left;
    let until = Date.now() + 9000;
    CBK.left = () => Math.max(0, until - Date.now());
    defend();
    await wait(8900);
    expect(App.zerHide).toBe('a');
    await wait(400);
    expect(App.zerHide).toBe('');
    CBK.left = left;
    stopTableFx();

    // Noch einmal mit einer Show, die in die Wartezeit hineingerechnet ist und übersprungen wird
    until = Date.now() + 2000;
    CBK.left = () => Math.max(0, until - Date.now());
    App.zerHide = 'a';
    // Wie nach dem Aufdecken bei Schnautz (src/ui/schnautz/kino.ts): Den Verlauf gibt erst die Enthüllung frei
    ZER.logN = 1;
    const lead = revealDelayOf('durak', freshOf(), 0);
    sceneEnd(App.view!, freshOf(), ZER.gen);
    await wait(500);
    until = 0;
    await wait(lead - 2000);
    expect(App.zerHide).toBe('a');
    expect(ZER.logN).toBe(1);
    await wait(200);
    expect(App.zerHide).toBe('');
    expect(ZER.logN).toBe(0);
    CBK.left = left;
  });
});

describe('Enthüllung nach einem eigenen Ablauf', () => {
  /** Ganze Partie bis zum Ende und der Stand direkt davor, mit `ffwd` spult der Gastgeber vor */
  function schluss(game: GameKind, ffwd: boolean, seed: number): { vor: State; ende: State } {
    const rng = rngF(seed);
    const ende = newState('h', 'Mia');
    act(ende, 'h', { type: 'game', game }, rng);
    for (const id of ['a', 'b', 'c']) addPlayer(ende, id, `KI ${id}`);
    expect(act(ende, 'h', { type: 'start' }, rng)).toBeNull();
    let vor = ende;
    playOut(ende, rng, (s) => ((vor = structuredClone(s)), false));
    expect(ende.phase).toBe('over');
    // Der Eintrag vom Anfang wäre am Ende längst aus dem gekürzten Verlauf
    const n = vor.log.at(-1)!.n;
    if (ffwd) for (const s of [vor, ende]) s.log = s.log.map((e) => (e.n === n ? { n, k: 'ffwd' } : e));
    return { vor, ende };
  }

  it.each([
    ['schocken', false],
    ['schocken', true],
    ['gier', false],
    ['gier', true],
  ] as const)(
    '%s, Vorspulen %s: Die KI spottet nicht vor der Enthüllung und wartet nicht viel länger',
    async (game, ffwd) => {
      await Promise.all([import('../../src/native/tisch/schocken'), import('../../src/native/tisch/gier')]);
      // Eine Partie, deren letzter Schub einen Ablauf hat, sonst prüfte der Fall nichts
      let seed = 0;
      let { vor, ende } = schluss(game, ffwd, ++seed);
      const dauer = (): number => {
        const neu = ende.log.filter((e) => e.n > vor.n);
        return scShowMs(neu, ffwd) + giShowMs(neu);
      };
      while (!dauer()) ({ vor, ende } = schluss(game, ffwd, ++seed));
      Object.assign(App, { view: null, lastSig: null, seenN: 0, code: `KI${++codes}`, holdUntil: 0 });
      applyView(viewFor(vor, 'h'));
      await wait(200);
      const fresh = ende.log.filter((e) => e.n > vor.n);
      // So lange wartet die KI des Gastgebers (endWait in src/net/bots.ts)
      const ki = revealDelayOf(game, fresh, 0, { ffwd, result: ende.result });
      expect(ki).toBeGreaterThan(0);
      applyView(viewFor(ende, 'h'));
      expect(App.zerHide).not.toBe('');
      let ms = 0;
      for (; App.zerHide && ms < 60_000; ms += 50) await wait(50);
      expect(ms, `KI nach ${ki} ms`).toBeLessThanOrEqual(ki + 100);
      expect(ms, `KI nach ${ki} ms`).toBeGreaterThanOrEqual(ki - 100);
    },
  );
});

describe('Ton „du bist dran“', () => {
  const ablauf = (s: State, ab: number): number => {
    const neu = s.log.filter((e) => e.n > ab);
    return scShowMs(neu, false) + giShowMs(neu) + raShowMs(neu);
  };
  const dran = (s: State): boolean => myMoveNow(viewFor(s, 'h'));
  const toene = (): number =>
    (sfx.mock.calls as unknown[][]).filter(([name]) => name === 'turn' || name === 'turnsoft').length;

  /** Ein Zug anderer, nach dem ich dran bin, `mit` Ablauf oder ohne, und der Stand davor */
  function schub(game: GameKind, mit: boolean): { vor: State; nach: State } {
    for (let seed = 1; seed <= 40; seed++) {
      const rng = rngF(seed);
      const nach = newState('h', 'Mia');
      act(nach, 'h', { type: 'game', game }, rng);
      for (const id of ['a', 'b', 'c']) addPlayer(nach, id, `KI ${id}`);
      expect(act(nach, 'h', { type: 'start' }, rng)).toBeNull();
      let vor = nach;
      playOut(nach, rng, (s) => {
        if (vor.phase === 'play' && !dran(vor) && dran(s) && ablauf(s, vor.n) > 0 === mit) return true;
        vor = structuredClone(s);
        return false;
      });
      if (nach.phase === 'play') return { vor, nach };
    }
    throw new Error(`${game}: kein passender Zug`);
  }

  async function zeig({ vor, nach }: { vor: State; nach: State }): Promise<void> {
    Object.assign(App, { view: null, lastSig: null, seenN: 0, code: `KI${++codes}`, holdUntil: 0 });
    applyView(viewFor(vor, 'h'));
    await wait(200);
    sfx.mockClear();
    applyView(viewFor(nach, 'h'));
  }

  it.each(['schocken', 'gier', 'raus'] as const)('%s: er wartet genau einmal auf den Ablauf davor', async (game) => {
    await loadGame(game);
    const s = schub(game, true);
    await zeig(s);
    await wait(ablauf(s.nach, s.vor.n) - 100);
    expect(toene()).toBe(0);
    await wait(200);
    expect(toene()).toBe(1);
  });

  it('Durak: ohne Ablauf kommt er sofort', async () => {
    await loadGame('durak');
    await zeig(schub('durak', false));
    expect(toene()).toBe(1);
  });

  it('Rausschmiss: Habe ich in der Zwischenzeit schon gezogen, bleibt er aus', async () => {
    await loadGame('raus');
    const s = schub('raus', true);
    await zeig(s);
    playOut(s.nach, rngF(2), (x) => !dran(x));
    applyView(viewFor(s.nach, 'h'));
    await wait(5000);
    expect(toene()).toBe(0);
  });

  it('Rausschmiss: Nach einem Funkloch kommt er sofort, denn dann zeigt der Tisch keinen Ablauf', async () => {
    await loadGame('raus');
    const s = schub('raus', true);
    playOut(s.nach, rngF(3), (x) => dran(x) && ablauf(x, s.vor.n) > RA_MAX_MS);
    await zeig(s);
    expect(toene()).toBe(1);
  });
});

describe('Shithead: die letzte Karte', () => {
  it('fliegt in Zeitlupe vom Platz auf die Ablage, danach die Enthüllung, dazwischen nichts vom Verlierer', async () => {
    const rng = rngF(5);
    st = newState('h', 'Mia');
    act(st, 'h', { type: 'game', game: 'shithead' }, rng);
    addPlayer(st, 'a', 'Ben');
    expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
    for (const id of ['h', 'a']) expect(act(st, id, { type: 'shready' })).toBeNull();
    Object.assign(st.sh!, {
      P: { h: { hand: ['C6', 'H6'], up: [], down: [] }, a: { hand: ['HA'], up: [], down: [] } },
      pile: ['DK'],
      deck: [],
      win: null,
    });
    st.turn = st.players.findIndex((p) => p.id === 'a');
    App.view = null;
    App.lastSig = null;
    App.seenN = Math.max(...st.log.map((e) => e.n));
    applyView(viewFor(st, 'h'));
    await vi.waitFor(() => expect(scenes().at(-1)?.spiel).toBe('shithead'), { timeout: 30_000 });
    sfx.mockClear();
    const n = scenes().length;
    play('a', { type: 'shplay', from: 'hand', idx: [0] });
    expect(st.phase).toBe('over');
    await wait(100);
    expect(kinos().map((s) => s.kino)).toEqual([
      {
        dauerMs: 2060,
        schritte: [
          {
            art: 'bewegen',
            beiMs: 0,
            dauerMs: 2060,
            teile: ['pile:HA'],
            bild: ['HA'],
            von: 'a',
            nach: 'pile',
            abstandMs: 110,
            zeitlupe: true,
          },
        ],
      },
    ]);
    await wait(2100);
    expect(sfx).toHaveBeenCalledWith('slowmo');
    expect(scenes().some((s) => s.ergebnis)).toBe(false);
    // Auch nach der Landung: a hat gewonnen, das zeigen Platz, Krone und Vorlesesatz erst mit der Enthüllung
    await vi.waitFor(() => expect(SEQ.busy).toBe(false), { timeout: 30_000 });
    await wait(100);
    expect(App.zerHide).toBe('h');
    const seen = scenes().slice(n);
    expect(seen.length).toBeGreaterThan(1);
    for (const s of seen) expect(endFindings(s, 'a', true, ['a'])).toEqual([]);
    expect(JSON.stringify(seen)).not.toMatch(/krone/i);
    await wait(6000);
    expect(seat(kinos()[1], 'a')).toMatchObject({ zeichen: ['krone'], zustaende: ['fertig', 'vorn'] });
    expect(kinos()).toHaveLength(2);
    expect(kinos()[1].ergebnis).toMatchObject({ schluessel: 'h' });
    save('shithead-kino');
  });
});

describe('Meldungen mit Verzögerung (E2)', () => {
  const texts = () =>
    sent.flatMap(({ m }) => ((m as { e?: string }).e === 'meldung' ? [(m as { text: string }).text] : []));

  it('kleine warten wie am Web-Tisch, große kennen keine Verzögerung', async () => {
    emit({ level: 'small' }, { text: 'fällt auf 50', delay: 400 });
    emit({ level: 'mid' }, { text: 'gleich' });
    emit({ level: 'big' }, { text: 'groß', delay: 400 });
    expect(texts()).toEqual(['gleich', 'groß']);
    await wait(390);
    expect(texts()).toHaveLength(2);
    await wait(20);
    expect(texts()).toEqual(['gleich', 'groß', 'fällt auf 50']);
  });

  it('nach „Zur Lobby“ kommt keine mehr nach', async () => {
    emit({ level: 'small' }, { text: 'zu spät', delay: 400 });
    expect(act(st, 'h', { type: 'tolobby' }, rngF(1))).toBeNull();
    applyView(viewFor(st, 'h'));
    await wait(1000);
    expect(texts()).not.toContain('zu spät');
  });
});

describe('Kino zu einer Meldung', () => {
  it('Bombe und Verbrennen am Stapel, auch wenn die Szene sonst gleich bleibt', async () => {
    const rng = rngF(5);
    st = newState('h', 'Mia');
    act(st, 'h', { type: 'game', game: 'shithead' }, rng);
    addPlayer(st, 'a', 'Ben');
    expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
    App.view = null;
    applyView(viewFor(st, 'h') as View);
    // Das Stück von Shithead lädt nach
    await vi.waitFor(() => expect(scenes().at(-1)?.spiel).toBe('shithead'), { timeout: 30_000 });
    const n = scenes().length;
    for (const [icon, vorlage] of [
      ['💣', 'bombe'],
      ['🔥', 'verbrennen'],
    ]) {
      emit({ level: 'mid', kind: 'shburn' }, { pid: 'a', text: 'verbrennt', icon });
      await wait(50);
      const s = scenes().at(-1)!;
      expect(s.kino).toEqual({
        dauerMs: 700,
        schritte: [{ art: 'effekt', beiMs: 0, dauerMs: 700, vorlage, ort: 'pile' }],
      });
      expect(bare(s)).toEqual(bare(scenes()[n - 1]));
    }
    emit({ level: 'mid', kind: 'shpickup' }, { pid: 'a', text: 'nimmt auf' });
    flush();
    await wait(50);
    expect(scenes()).toHaveLength(n + 2);
  });
});

it('hält keinen Rest der Zeremonie fest', () => {
  expect(ZER.on).toBe(false);
});
