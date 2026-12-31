/*
 * Rundenende am nativen Tisch, jedes Spiel mit Runden: Das Blatt kommt erst, wenn die letzte Meldung weg ist, und es kommt
 * auch wirklich von selbst. Der Zug geht durch applyView wie am echten Tisch. Gezeichnet wird hier nur so weit, wie das
 * Tischstück davon erfährt, der Web-Tisch weckt es also nicht.
 */
import { readFileSync } from 'node:fs';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from '../../src/game/actions';
import { buMoves, buRules } from '../../src/game/bunt';
import { scShowMs } from '../../src/game/clock';
import { RA_BRAKE, RA_SHOW } from '../../src/game/constants';
import { GL_BRAKE } from '../../src/game/glocke';
import { mmBrake } from '../../src/game/maumau';
import { addLog, addPlayer, newState, sanitizeRules } from '../../src/game/state';
import { finishRound } from '../../src/game/schnautz';
import type { Card, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { ffwdInLog } from '../../src/net/pace';
import { type J, sheetWaitMs } from '../../src/native/tisch/base';
import { command, flush, start, TISCH_STATE } from '../../src/native/tisch/index';
import { App, watch } from '../../src/ui/app';
import { applyView } from '../../src/ui/apply';
import { ANN, emit, skipAnnouncement } from '../../src/ui/feedback';
import { CBK } from '../../src/ui/render/cabo';
import { SZK } from '../../src/ui/render/schnautz';
import '../../src/ui/cabo/index';
import '../../src/ui/cabo/kino';
import '../../src/ui/gier/index';
import '../../src/ui/bunt/index';
import '../../src/ui/glocke/index';
import '../../src/ui/raus/index';
import '../../src/ui/maumau/index';
import '../../src/ui/romme/index';
import '../../src/ui/schnautz/kino';
import '../../src/ui/schocken/index';
import { PLAYABLE, rngF } from './helpers';
import * as gier from './gier-tisch';
import * as maumau from './maumau-tisch';
import * as bunt from './bunt-tisch';
import * as romme from './romme-tisch';
import * as raus from './raus-tisch';

vi.mock('../../src/ui/render/index', () => ({ render: () => watch.table?.() }));
vi.mock('../../src/ui/render/log', async (orig) => ({ ...(await orig<object>()), renderLog: vi.fn() }));
vi.mock('../../src/ui/sound', async (orig) => ({ ...(await orig<object>()), sfx: vi.fn(() => vi.fn()) }));

const classes = () => {
  const set = new Set(['ingame']);
  return {
    add: (c: string) => void set.add(c),
    remove: (c: string) => void set.delete(c),
    toggle: (c: string, on?: boolean) => void ((on ?? !set.has(c)) ? set.add(c) : set.delete(c)),
    contains: (c: string) => set.has(c),
  };
};
/** Element, das alles schluckt */
const element = (): object => ({
  style: { setProperty: vi.fn(), removeProperty: vi.fn() },
  dataset: {},
  classList: classes(),
  append: vi.fn(),
  appendChild: vi.fn(),
  remove: vi.fn(),
  setAttribute: vi.fn(),
  addEventListener: vi.fn(),
  querySelector: () => null,
  querySelectorAll: () => [],
  getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }),
});

type Post = { t: number; m: unknown };
let sent: Post[] = [];
let codes = 0;
let tag = 1_800_000_000_000;
const scenes = (): (J & { t: number })[] =>
  sent.flatMap(({ t, m }) => (typeof m === 'string' ? [{ ...(JSON.parse(m) as { szene: J }).szene, t }] : []));
type Say = { t: number; text: string; stufe: string; dauerMs?: number };
const says = (): Say[] => sent.flatMap(({ t, m }) => ((m as J)?.e === 'meldung' ? [{ ...(m as Say), t }] : []));
/** Zeit vergeht, dazwischen laufen auch die Versprechen der nachgeladenen Stücke */
const wait = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms);

/**
 * Spicker, h hat gerufen, der letzte Platz macht mit `cbdiscard` den letzten Zug. `punkte` von h vor der Runde. Ab fünf
 * Leuten decken alle Karten eines Platzes zugleich auf
 */
function spicker(h: Card[], p1: Card[], punkte = 0, n = 2): State {
  const st = newState('h', 'Mia');
  const rng = rngF(13);
  act(st, 'h', { type: 'game', game: 'cabo' }, rng);
  act(st, 'h', { type: 'rules', rules: { turnSecs: 0, seats: n } }, rng);
  for (let i = 1; i < n; i++) addPlayer(st, `p${i}`, `P${i}`);
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  const C = st.cb!;
  for (const p of st.players) act(st, p.id, { type: 'cblook', ids: C.P[p.id].slice(0, 2).map((x) => x.id) });
  C.P.h.forEach((x, i) => (x.c = h[i]));
  C.P.p1.forEach((x, i) => (x.c = p1[i]));
  st.players[0].cbp = punkte;
  st.turn = 0;
  // Ohne Fähigkeit, sonst wäre der Zug nach dem Ablegen nicht vorbei
  C.deck.fill('S2');
  expect(act(st, 'h', { type: 'cbcabo' })).toBeNull();
  for (let i = 1; i < n; i++) {
    expect(act(st, `p${i}`, { type: 'cbdraw', from: 'deck' })).toBeNull();
    if (i < n - 1) lege(st);
  }
  return st;
}
const lege = (st: State): void => expect(act(st, st.players[st.turn].id, { type: 'cbdiscard' })).toBeNull();
const KLEIN: Card[] = ['HA', 'CA', 'DA', 'H2'];

/** Letzter Zug der Runde 1, danach steht das Blatt aus. Hinter dem Spiel steht, was daran besonders ist */
const FAELLE: Record<string, { lage(): State; zug(st: State): void }> = {
  cabo: { lage: () => spicker(KLEIN, ['S10', 'C10', 'D9', 'H9']), zug: lege },
  'cabo Kamikaze': { lage: () => spicker(['S10', 'C10', 'D9', 'H9'], ['HD', 'DD', 'SK', 'CK']), zug: lege },
  // Falsch gerufen: 38 und 10 dazu machen aus 52 genau 100
  'cabo Rückfall': { lage: () => spicker(['S10', 'C10', 'D9', 'H9'], KLEIN, 52), zug: lege },
  'cabo Kamikaze und Rückfall': {
    lage: () => spicker(['S10', 'C10', 'D9', 'H9'], ['HD', 'DD', 'SK', 'CK'], 50),
    zug: lege,
  },
  'cabo zu fünft, Kamikaze und Rückfall': {
    lage: () => spicker(['S10', 'C10', 'D9', 'H9'], ['HD', 'DD', 'SK', 'CK'], 50, 5),
    zug: lege,
  },
  schnautz: {
    lage: () => {
      const st = newState('h', 'Mia');
      act(st, 'h', { type: 'rules', rules: { turnSecs: 0, seats: 2 } });
      addPlayer(st, 'p1', 'P1');
      expect(act(st, 'h', { type: 'start' }, rngF(3))).toBeNull();
      Object.assign(st, { phase: 'play', knocker: 'p1', turn: 0, result: null, middle: ['H7', 'D9', 'S8'] });
      Object.assign(st.hands, { h: ['D7', 'C9', 'H8'], p1: ['SK', 'SD', 'H9'] });
      return st;
    },
    zug: (st) => finishRound(st, 'knock', 'p1'),
  },
  romme: {
    lage: () => {
      const st = romme.lage({ h: 'S8', p1: 'C2 C3', p2: 'D3 D4', open: ['h'] }, { rounds: 3 });
      romme.zieh(st, 'S9');
      romme.ro(st).P.h = ['S8'];
      return st;
    },
    zug: (st) => romme.ok(st, { type: 'rodrop', card: 'S8' }, 'h'),
  },
  maumau: {
    lage: () => maumau.lage(['HK', 'C10 S7', 'D8 SA'], { pile: 'H9', r: 1 }, { rounds: 3 }),
    zug: (st) => maumau.leg(st, 'HK'),
  },
  bunt: {
    lage: () => bunt.lage(['17', '28 29', '36 37'], { r: 1, ruf: ['h'] }, { rounds: 3 }),
    zug: (st) => bunt.leg(st, '17'),
  },
  gier: {
    lage: () => {
      const st = gier.tisch(2, 'z5 z6');
      gier.stopp(st);
      return st;
    },
    zug: (st) => gier.stopp(st),
  },
  schocken: {
    // p1 hat zwölf Deckel und wirft als Letzte schlechter als h: Mit dem Lüften ist die Hälfte vorbei
    lage: () => {
      const st = newState('h', 'Mia');
      st.game = 'schocken';
      st.rules = sanitizeRules({ turnSecs: 0, seats: 4 }, st.rules);
      addPlayer(st, 'p1', 'P1');
      expect(act(st, 'h', { type: 'start' }, rngF(2))).toBeNull();
      const cups = { h: { d: [1, 1, 6], n: 1 } };
      Object.assign(st.sc!, {
        order: ['h', 'p1'],
        cups,
        P: { h: 1, p1: 12 },
        pot: 0,
        max: 2,
        roll: 1,
        dice: [2, 3, 6],
      });
      st.turn = 1;
      return st;
    },
    zug: (st) => expect(act(st, 'p1', { type: 'scstand' })).toBeNull(),
  },
};

let st: State;
let ich = '';
let fall = '';
async function auf(name: string, wer: string, lage = FAELLE[name]?.lage): Promise<void> {
  ich = wer;
  fall = name;
  // Die Uhr des vorigen Falls lief weit vor, und sein letzter Zeitgeber läuft nie ab
  Object.assign(TISCH_STATE, { at: 0, queued: false });
  st = lage();
  st.players.forEach((p) => (p.online = true));
  Object.assign(App, { me: ich, role: 'guest', code: `RB${++codes}` });
  start({ post: (m) => void sent.push({ t: Date.now(), m }), mine: vi.fn(), v: 1, chat: () => [], emote: vi.fn() });
  command({ t: 'tisch', an: true, v: 1, kann: ['klingel'] });
  applyView(viewFor(st, ich));
  await vi.waitFor(() => expect(scenes().length).toBeGreaterThan(0));
  await wait(3000);
  expect(scenes().at(-1), 'der Tisch steht').toMatchObject({ spiel: st.game });
  expect(scenes().every((s) => !s.ergebnis)).toBe(true);
  sent = [];
}
/** Letzter Zug bis zum Moment der Ansage, bei Schocken also samt Lüften. `vorher` läuft 200 ms davor */
async function letzterZug(vorher?: () => void): Promise<number> {
  const ab = st.log.at(-1)?.n ?? 0;
  FAELLE[fall].zug(st);
  expect(st.phase).toBe('end');
  const fresh = st.log.filter((e) => e.n > ab);
  const show = scShowMs(fresh, ffwdInLog(st.log));
  expect(show > 0).toBe(st.game === 'schocken');
  if (show) applyView(viewFor(st, ich));
  if (show) await wait(show - 200);
  vorher?.();
  if (show || vorher) await wait(200);
  if (!show) applyView(viewFor(st, ich));
  zaehlt = Date.now() + (CBK.left?.() || SZK.left?.() || 0);
  return Date.now();
}
/** Bis dann deckt die Zählshow auf (Spicker, Schnautz), vorher gibt es kein Blatt */
let zaehlt = 0;
/** So lange dauert sie noch, und so viel später kommen Kamikaze oder Rückfall danach */
const mehr = (): number => (zaehlt > Date.now() ? zaehlt - Date.now() + 2500 : 0);
/**
 * Bis wann die App ihre Meldungen zeigt: eine nach der anderen, eine große ganz, jede andere macht nach 0,9 s Platz,
 * wenn die nächste wartet (zeige und bleibt in App/Tisch/TischEreignisse.swift)
 */
function gezeigtBis(): number {
  let ab = 0;
  let bis = 0;
  for (const m of says()) {
    const an = Math.max(m.t, ab);
    const ms = m.dauerMs ?? 1800;
    ab = an + (m.stufe === 'gross' ? ms : Math.min(ms, 900));
    bis = an + ms;
  }
  return Math.max(bis, zaehlt);
}
const blatt = () => scenes().find((s) => s.ergebnis);

/** Jedes Spiel, dessen Kern zwischen zwei Runden anhält. Ein neues ohne Fall hier macht den Test rot */
const MIT_RUNDEN = PLAYABLE.filter((g) =>
  /phase = 'end'/.test(readFileSync(new URL(`../../src/game/${g}.ts`, import.meta.url), 'utf8')),
);
it('kein Spiel mit Runden fehlt hier', () => {
  expect(MIT_RUNDEN).toContain('schnautz');
  expect([...new Set(Object.keys(FAELLE).map((x) => x.split(' ')[0]))].sort()).toEqual([...MIT_RUNDEN].sort());
});

// Die Stücke der App laden sonst erst mit der ersten Szene, und dann steht die Uhr des Tests schon still
beforeAll(async () => {
  for (const g of MIT_RUNDEN) await import(`../../src/native/tisch/${g}.ts`);
});
beforeEach(() => {
  const ann = element();
  vi.stubGlobal('document', {
    hidden: false,
    querySelector: (q: string) => (q === '#announce' ? ann : null),
    querySelectorAll: () => [],
    getElementById: () => null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    documentElement: element(),
    body: element(),
    head: element(),
    createElement: element,
  });
  vi.stubGlobal('window', {
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    matchMedia: () => ({ matches: false, addEventListener: vi.fn() }),
  });
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  vi.stubGlobal('CSS', { escape: (x: string) => x });
  // Jeder Fall beginnt später als der vorige, sonst liefe dessen Zählshow hier noch
  vi.useFakeTimers({ now: (tag += 1e7) });
  sent = [];
  Object.assign(App, { zerHide: '', busy: false, holdUntil: 0, view: null, lastSig: null, seenN: 0 });
});
afterEach(async () => {
  await wait(20_000);
  command({ t: 'tisch', an: false });
  Object.assign(App, { me: '', role: null, view: null, code: '', holdUntil: 0 });
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const WER = Object.keys(FAELLE).flatMap((g) => ['h', 'p1'].map((p) => [g, p] as const));
describe.each(WER)('%s aus Sicht von %s', (name, wer) => {
  it('das Blatt kommt erst nach der letzten Meldung und dann von selbst', async () => {
    await auf(name, wer);
    const t = await letzterZug();
    await wait(1700);
    expect(scenes().at(-1), 'die Szene selbst geht sofort hinaus').toBeDefined();
    expect(says().length, 'eine Meldung am Rundenende').toBeGreaterThan(0);
    expect(blatt(), 'noch kein Blatt').toBeUndefined();
    await wait(6000 + mehr());
    const b = blatt()!;
    expect(b, 'das Blatt kommt').toBeDefined();
    expect(b.t - Math.max(...says().map((m) => m.t))).toBeGreaterThanOrEqual(1700);
    // „Aufdecken …“ ist längst weg, wenn die Zählshow endet
    expect(b.t - Math.max(t + 1700, gezeigtBis()), 'und lässt nicht länger warten als nötig').toBeLessThan(800);
  });

  it.each([
    ['eine kleine', 'small', 1],
    ['drei kleine', 'small', 3],
    ['eine große', 'big', 1],
  ] as const)('steht in der App davor noch %s Meldung, wartet das Blatt auf beide', async (_n, level, n) => {
    await auf(name, wer);
    await letzterZug(() => {
      for (let i = 0; i < n; i++) emit({ level }, { text: `Vorher ${i}`, ms: 1800 });
    });
    await wait(12_000);
    const b = blatt()!;
    expect(says().length).toBeGreaterThan(n);
    expect(b.t - gezeigtBis(), 'die letzte Meldung steht noch').toBeGreaterThanOrEqual(0);
    // Der Web-Tisch rechnet je großer Meldung 260 ms Übergang dazu, bei zweien also 520, und danach 250
    expect(b.t - gezeigtBis(), 'und niemand wartet auf nichts').toBeLessThan(800);
  });

  it('Meldungen nach dem Blatt nehmen es nicht wieder weg', async () => {
    await auf(name, wer);
    await letzterZug();
    await wait(6000 + mehr());
    expect(scenes().at(-1)?.ergebnis).toBeDefined();
    for (let i = 0; i < 5; i++) emit({ level: 'small' }, { text: `Nachher ${i}` });
    applyView({ ...viewFor(st, ich), phase: 'end' });
    flush();
    await wait(300);
    expect(scenes().at(-1)?.ergebnis).toBeDefined();
  });

  it('dreißig Meldungen dicht hintereinander halten es höchstens 4 s länger auf und die KI gar nicht', async () => {
    await auf(name, wer);
    const t = await letzterZug(() => {
      for (let i = 0; i < 30; i++) emit({ level: 'small' }, { text: `Vorher ${i}` });
    });
    const dauert = mehr();
    await wait(100);
    // Danach richtet sich die Taktung der KI (src/net/bots.ts)
    expect(App.holdUntil - t).toBeLessThan(5000 + dauert);
    await wait(20_000);
    expect(blatt()!.t - t).toBeLessThan(9100 + dauert);
  });

  it('es wartet auch auf „Zeit um!“, wenn die KI den letzten Zug macht', async () => {
    await auf(name, wer);
    const dran = st.players[st.turn].id;
    addLog(st, { k: 'timeout', p: dran });
    await letzterZug();
    await wait(10_000 + mehr());
    const b = blatt()!;
    expect(b, 'das Blatt kommt').toBeDefined();
    if (wer === dran) expect(says().find((m) => m.stufe === 'gross')?.text).toMatch(/^Zeit um/);
    // Große stehen nacheinander, „Zeit um!“ zwei Sekunden, sonst 1,7 s wie die kleinen
    const gross = says().filter((m) => m.stufe === 'gross');
    expect(b.t - says()[0].t).toBeGreaterThanOrEqual(gross.reduce((t, m) => t + (m.dauerMs ?? 1700), 0));
    expect(b.t - says().at(-1)!.t).toBeGreaterThanOrEqual(1700);
  });

  it('läuft die Zeit ab, während die Szene entsteht, kommt es trotzdem', async () => {
    // Der Wecker klingelt eine Millisekunde zu früh, und bei der n-ten Frage nach der Uhr ist die Zeit um
    for (let n = 0; n < 12; n++) {
      await auf(name, wer);
      await letzterZug();
      await wait(1000);
      // Spicker und Schnautz: bis kurz vor Schluss, denn Kamikaze und Rückfall schieben es noch hinaus
      while (sheetWaitMs(App.view!) > 800) await wait(sheetWaitMs(App.view!) - 700);
      const ende = Date.now() + sheetWaitMs(App.view!);
      await wait(ende - Date.now() - 1);
      expect(blatt()).toBeUndefined();
      clearTimeout(TISCH_STATE.poll as ReturnType<typeof setTimeout>);
      let fragen = 0;
      const uhr = vi.spyOn(Date, 'now').mockImplementation(() => (fragen++ < n ? ende - 1 : ende));
      flush();
      uhr.mockRestore();
      await wait(200);
      expect(blatt(), `Frage ${n}`).toBeDefined();
      await wait(20_000);
      sent = [];
      Object.assign(App, { view: null, lastSig: null, seenN: 0, holdUntil: 0 });
    }
  });

  it('nach einem Tipp auf die Meldung kommt es auch', async () => {
    await auf(name, wer);
    await letzterZug();
    await wait(300);
    if (ANN.busy) skipAnnouncement();
    // Die App zeigt danach vielleicht noch eine kleine
    await wait(4000 + mehr());
    expect(blatt()).toBeDefined();
  });

  it('ein Tipp auf den Tisch überspringt die Zählshow, dann kommt das Blatt sofort', async () => {
    await auf(name, wer);
    await letzterZug();
    if (!/^(?:cabo|schnautz)/.test(name)) return expect(zaehlt).toBeLessThanOrEqual(Date.now());
    await wait(600);
    expect(blatt()).toBeUndefined();
    command({ t: 'daneben' });
    await wait(100);
    expect(scenes().at(-1)?.ergebnis).toBeDefined();
    // Was danach noch gesagt wird, nimmt es nicht wieder weg
    await wait(8000);
    expect(
      scenes()
        .slice(scenes().findIndex((s) => s.ergebnis))
        .every((s) => s.ergebnis),
    ).toBe(true);
  });

  it('beim Vorspulen gibt es keins, und nichts weckt den Tisch dafür', async () => {
    await auf(name, wer);
    addLog(st, { k: 'ffwd', p: 'h' });
    const t = await letzterZug();
    // Sonst stünde die KI bei jeder Hälfte still (thinkTime in src/net/bots.ts)
    if (name === 'schocken') expect(App.holdUntil - t).toBeLessThanOrEqual(250);
    await wait(6000);
    expect(blatt()).toBeUndefined();
  });

  it('wer die Runde beendet vorfindet, sieht es sofort', async () => {
    await auf(name, wer);
    FAELLE[name].zug(st);
    Object.assign(App, { view: null, lastSig: null, holdUntil: 0 });
    applyView(viewFor(st, ich));
    await wait(100);
    expect(blatt()).toBeDefined();
  });
});

it.each(['h', 'p1'])(
  'Schocken ohne Lüften, etwa nach dem Neuverbinden: Auch dann wartet das Blatt, Sicht von %s',
  async (wer) => {
    await auf('schocken', wer);
    // Eine Runde verpasst: liftOf zeigt dann nur den neuen Stand
    App.view!.sc!.r--;
    FAELLE.schocken.zug(st);
    applyView(viewFor(st, ich));
    await wait(12_000);
    expect(says().map((m) => m.stufe)).toContain('gross');
    expect(blatt()!.t - gezeigtBis(), 'die letzte Meldung steht noch').toBeGreaterThanOrEqual(0);
    expect(blatt()!.t - gezeigtBis(), 'und niemand wartet auf nichts').toBeLessThan(700);
  },
);

/** Notbremse im letzten Zug der Partie: Person 8 sah in der App nicht, warum Schluss war (31.12.2026) */
const BREMSE: Record<string, { lage(): State; zug(st: State): void }> = {
  'Zieh Vier': {
    lage: () => {
      const st = bunt.lage(['11 12 22 33', '13 14 24', '18 19 35'], {}, { rounds: 1 });
      st.bu!.n = buMoves(3, buRules(st)) - 1;
      return st;
    },
    zug: (st) => bunt.leg(st, '11'),
  },
  'Mau-Mau': {
    lage: () => {
      const st = maumau.lage(['H10 HK C9 S10', 'HD D9 C8', 'HA D10 SK'], { pile: 'H9' }, { rounds: 1 });
      st.mm!.n = 3 * mmBrake(3) - 1;
      return st;
    },
    zug: (st) => maumau.leg(st, 'H10'),
  },
  Klingelstreich: {
    lage: () => {
      const st = newState('h', 'Mia');
      st.game = 'glocke';
      st.rules = sanitizeRules({ turnSecs: 0 }, st.rules);
      addPlayer(st, 'p1', 'P1');
      addPlayer(st, 'p2', 'P2');
      expect(act(st, 'h', { type: 'start' }, rngF(2))).toBeNull();
      st.gl!.cnt = GL_BRAKE - 1;
      // Sonst teilen sich alle den Platz und niemand wird gekrönt
      Object.values(st.gl!.P).forEach((P, i) => (P.n += 3 * i));
      return st;
    },
    zug: (st) => expect(act(st, st.players[st.turn].id, { type: 'glflip' }, rngF(2))).toBeNull(),
  },
  Rausschmiss: {
    // p1 läuft fünf Felder und wirft h raus, erst dann steht der Grund da
    lage: () => {
      const st = raus.tisch(2);
      raus.stell(st, { h: [21, -1, -1], p1: [0, 9, -1] }, 'p1');
      raus.ra(st).z = RA_BRAKE * 2 - 1;
      return st;
    },
    zug: (st) => {
      raus.wirf(st, 5);
      raus.zieh(st, 0);
      expect(raus.letzter(st, 'ramove').to).toBe('h');
    },
  },
};
/** So lange läuft vorher noch die letzte Figur */
const VORHER: Record<string, number> = { Rausschmiss: RA_SHOW.roll + 5 * RA_SHOW.step + RA_SHOW.kick };
const GRUND: Record<string, RegExp> = {
  Klingelstreich: /^Schluss nach 900 umgedrehten Karten\. /,
  Rausschmiss: /^Schluss nach 200 Runden\. /,
};
describe.each(Object.keys(BREMSE).flatMap((g) => ['h', 'p1'].map((p) => [g, p] as const)))(
  'Notbremse am Partieende, %s aus Sicht von %s',
  (g, wer) => {
    it('die große Meldung geht sofort an die App, das Ergebnis mit dem Grund erst danach', async () => {
      await auf(g, wer, BREMSE[g].lage);
      const ab = Date.now();
      BREMSE[g].zug(st);
      expect(st.phase).toBe('over');
      applyView(viewFor(st, ich));
      await wait(9000);
      const los = ab + (VORHER[g] ?? 0);
      const gross = says().filter((m) => m.stufe === 'gross');
      expect(gross).toMatchObject([{ t: los, titel: 'Schluss, jetzt wird gezählt!', dauerMs: 2000 }]);
      expect(blatt()!.t - los).toBeGreaterThanOrEqual(2000);
      expect(blatt()!.t - los).toBeLessThan(2800);
      expect((blatt()!.ergebnis as J).text).toMatch(GRUND[g] ?? /^Schluss nach \d+ Zügen pro Kopf\. /);
    });
  },
);
