/*
 * Gegenrichtung zu den Wächtern tisch-*-wache: Alles, was der Gastgeber von einem Platz gerade annähme, ist über die
 * Szene der App auch zu tun. Je Spiel laufen Zufallspartien mit allen Hausregeln, dazu Leute, die offline oder weg sind.
 * In jeder geprüften Lage probiert der Test alle denkbaren Züge am echten `act` aus und geht daneben jeden Weg, den die
 * Szene anbietet (command in src/native/tisch/index.ts), samt jeder Auswahl. Verglichen wird, was am Ende dasteht.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { botDecide } from '../../src/bots/index';
import { act, fallbackMove } from '../../src/game/actions';
import { rankOf } from '../../src/game/cards';
import { clockTurn } from '../../src/game/clock';
import { DK_DECKS, PA_FIELDS } from '../../src/game/constants';
import { dkWaiting } from '../../src/game/durak';
import { mmPlayable, mmRules } from '../../src/game/maumau';
import { addPlayer, newState } from '../../src/game/state';
import type { Action, Card, GameKind, Player, Rng, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import type { J } from '../../src/native/tisch/base';
import { command, flush, start, TISCH_STATE } from '../../src/native/tisch/index';
import { App } from '../../src/ui/app';
import { LS } from '../../src/ui/storage';
import type { TischCmd } from '../../src/native/bridge';
import { cupWhy, PA } from '../../src/ui/pasch/table';
import { resetCup } from '../../src/ui/pasch/cup';
import { rngF } from './helpers';
import { leer, RUHIG } from './tisch-pasch-hilfe';

const net = vi.hoisted(() => ({ doAct: vi.fn() }));
vi.mock('../../src/net/dispatch', () => ({ doAct: net.doAct }));
vi.mock('../../src/ui/render/index', () => ({ render: () => undefined }));
vi.mock('../../src/ui/render/shithead', async (orig) => ({
  ...(await orig<typeof import('../../src/ui/render/shithead')>()),
  renderSh: () => undefined,
}));
vi.mock('../../src/ui/render/schnautz', async (orig) => ({
  ...(await orig<typeof import('../../src/ui/render/schnautz')>()),
  renderGame: () => undefined,
}));
vi.mock('../../src/ui/shithead/kino', async (orig) => ({
  ...(await orig<typeof import('../../src/ui/shithead/kino')>()),
  redraw: () => undefined,
}));
vi.mock('../../src/ui/sound', async (orig) => ({
  ...(await orig<typeof import('../../src/ui/sound')>()),
  unlockAudio: () => undefined,
  sfx: () => () => undefined,
}));
vi.mock('../../src/ui/feedback', async (orig) => ({
  ...(await orig<typeof import('../../src/ui/feedback')>()),
  emit: () => undefined,
}));
// Den Grund zu zwei Karten, die zusammen zu viel wären, zeigt ein nachgeladenes Stück
vi.mock('../../src/ui/reject-show', () => ({ showReject: () => undefined }));

const PARTIEN = Number(process.env.WACHE ?? 6);
/** Diese Züge muss jeder Lauf wirklich geprüft haben, sonst sagt „kein Fund“ nichts */
const MUSS = {
  schnautz: ['swap', 'swapAll', 'pass', 'knock', 'ready'],
  shithead: ['shswap', 'shplay', 'shpickup', 'shthrow', 'shblind', 'shbet', 'shtry'],
  durak: ['dkattack', 'dkdefend', 'dktake', 'dkpass', 'dktransfer', 'dkshow', 'dksix'],
  cabo: ['cblook', 'cbdraw', 'cbswap', 'cbdiscard', 'cbsnap', 'cbcabo', 'cbblind', 'cbblind-fremd'],
  pasch: ['paroll', 'pahold', 'pascore', 'pacall'],
  schocken: ['scthrow', 'schold', 'scturn', 'scstand'],
  maumau: ['mmplay', 'mmdraw', 'mmkeep', 'mmmau', 'mmwish'],
  gier: ['gidraw', 'gistop', 'gipick'],
  glocke: ['glflip'],
  raus: ['raroll', 'ramove'],
};
const IDS = ['h', 'a', 'b', 'c', 'd', 'e', 'f', 'g'];

/** Auswahl am Gerät, von der abhängt, was die Szene anbietet */
interface Wahl {
  sel: typeof App.sel;
  ss: typeof App.ss;
  sw: typeof App.sw;
  ds: typeof App.ds;
  cs: typeof App.cs;
  pa: { open: boolean; call: boolean };
}
const NICHTS: Wahl = {
  sel: { h: null, m: null },
  ss: { src: null, idx: [] },
  sw: { h: null, u: null },
  ds: { idx: [], pair: null },
  cs: { ids: [], opp: null, snap: false },
  pa: { open: false, call: false },
};
const setze = (w: Wahl): void => {
  const { pa, ...app } = structuredClone(w);
  Object.assign(App, app, { busy: false, throwing: false });
  // Zwischen zwei Lagen vergeht hier keine Zeit, die Sperre gegen Doppeltipps hielte jeden Wurf auf
  resetCup();
  leer();
  Object.assign(PA, pa);
};
type Opp = NonNullable<typeof App.cs.opp>;
const paar = (a: Opp, b: Opp): { opp: Opp; opp2: Opp } => (a.id < b.id ? { opp: a, opp2: b } : { opp: b, opp2: a });
const lies = (): Wahl => {
  const s = (x: number[]): number[] => [...x].sort((a, b) => a - b);
  return structuredClone({
    sel: App.sel,
    ss: { src: App.ss.idx.length ? App.ss.src : null, idx: s(App.ss.idx) },
    sw: App.sw,
    ds: { idx: s(App.ds.idx), pair: App.ds.pair },
    // Zwei fremde Karten (cb.among) in fester Reihenfolge, welche zuerst kam, ist für den Tausch gleich
    cs: App.cs.opp2
      ? { ...paar(App.cs.opp!, App.cs.opp2), ids: [], snap: false }
      : { ids: s(App.cs.ids), opp: App.cs.opp, snap: App.cs.snap },
    pa: { open: PA.open, call: PA.call },
  });
};

let post: (string | J)[] = [];
let sent: Action[] = [];

type Input = Record<string, unknown> & { t: string };

/** Alles, was die Szene anbietet, egal wo es steht */
function inputs(s: J): Input[] {
  const out: Input[] = [];
  const walk = (x: unknown): void => {
    if (Array.isArray(x)) return x.forEach(walk);
    if (!x || typeof x !== 'object') return;
    const o = x as J & {
      tap?: { ok?: boolean };
      ziehen?: { ziele: { id: string }[] };
      knoepfe?: J[];
      gesten?: string[];
    };
    if (o.tap?.ok) out.push({ t: 'antippen', id: o.id });
    o.ziehen?.ziele.forEach((z) => out.push({ t: 'ablegen', von: o.id, nach: z.id }));
    if (o.gesten?.includes('wurf')) out.push({ t: 'geste', art: 'wurf', id: o.id, a: 0, v: 0 });
    for (const k of o.knoepfe ?? []) {
      const opts = (k.auswahl as { optionen: { id: string }[] } | undefined)?.optionen;
      if (k.ok) (opts?.map((w) => w.id) ?? [undefined]).forEach((wahl) => out.push({ t: 'knopf', id: k.id, wahl }));
    }
    Object.values(o).forEach(walk);
  };
  walk(s);
  return out;
}

function szene(w: Wahl): J {
  setze(w);
  TISCH_STATE.sig = '';
  post = [];
  flush();
  return (JSON.parse(post.find((m) => typeof m === 'string') as string) as { szene: J }).szene;
}

/** Stand nach dem Zug ohne Verlauf, null wenn abgelehnt. Gleicher Zufall, damit derselbe Zug dasselbe ergibt */
function nach(st: State, pid: string, a: Action): string | null {
  const x = structuredClone(st);
  if (act(x, pid, a, rngF(5))) return null;
  return JSON.stringify({ ...x, log: 0, n: 0, last: 0 });
}

/** Alle Stände, die dieser Platz über die Szene herbeiführen kann, und was sie anbot, obwohl der Gastgeber es ablehnt */
function wege(st: State, pid: string): { da: Map<string, Action>; falsch: Action[] } {
  const da = new Map<string, Action>();
  const falsch: Action[] = [];
  const seen = new Set<string>();
  const offen: Wahl[] = [structuredClone(NICHTS)];
  Object.assign(App, { me: pid, role: pid === st.host ? 'host' : 'guest', zerHide: '', view: viewFor(st, pid) });
  // Mit „Fremde Karten tauschen“ gibt es viel mehr Paare, bei acht Leuten knapp 500
  while (offen.length && seen.size < (App.view?.rules.cb?.among && st.cb?.power?.kind === 'swap' ? 600 : 120)) {
    const w = offen.pop()!;
    const key = JSON.stringify(w);
    if (seen.has(key)) continue;
    seen.add(key);
    const xs = inputs(szene(w));
    const { hits, drops, gesten, free } = TISCH_STATE;
    for (const x of xs) {
      setze(w);
      Object.assign(TISCH_STATE, { hits, drops, gesten, free });
      sent = [];
      command({ ...x } as TischCmd);
      if (!sent.length) offen.push(lies());
      for (const a of sent) {
        const s = nach(st, pid, a);
        if (s) da.set(s, a);
        else falsch.push(a);
      }
    }
  }
  return { da, falsch };
}

const teile = <T>(xs: readonly T[]): T[][] =>
  xs.reduce<T[][]>((all, x) => [...all, ...all.map((s) => [...s, x])], [[]]).filter((s) => s.length);
/** Indizes gleicher Werte, jede Teilmenge */
const gleiche = (hand: readonly Card[]): number[][] => {
  const by = new Map<string, number[]>();
  hand.forEach((c, i) => by.set(rankOf(c), [...(by.get(rankOf(c)) ?? []), i]));
  return [...by.values()].flatMap(teile);
};

/** Jeder Zug, den es in diesem Spiel gibt, mit jedem denkbaren Inhalt */
function denkbar(st: State, pid: string): Action[] {
  const immer: Action[] = [
    { type: 'ready' },
    { type: 'rematch' },
    { type: 'here' },
    { type: 'skip' },
    { type: 'force' },
  ];
  const wetten = st.players.map((p): Action => ({ type: 'shbet', on: p.id }));
  const drei = [0, 1, 2];
  switch (st.game) {
    case 'schnautz':
      return [
        ...immer,
        ...(['keep', 'take', 'swapAll', 'pass', 'knock'] as const).map((type) => ({ type })),
        ...drei.flatMap((h) => drei.map((m): Action => ({ type: 'swap', h, m }))),
      ];
    case 'shithead': {
      const P = st.sh!.P[pid];
      if (!P) return immer;
      return [
        ...immer,
        ...wetten,
        ...(['shready', 'shpickup', 'shtry', 'shthrow', 'shbomb'] as const).map((type) => ({ type })),
        ...P.hand.flatMap((_, h) => P.up.map((__, u): Action => ({ type: 'shswap', h, u }))),
        ...(['hand', 'up'] as const).flatMap((from) =>
          gleiche(P[from]).map((idx): Action => ({ type: 'shplay', from, idx })),
        ),
        ...P.down.map((_, i): Action => ({ type: 'shblind', i })),
      ];
    }
    case 'durak': {
      const D = st.dk!;
      const hand = D.P[pid];
      if (!hand) return immer;
      return [
        ...immer,
        ...wetten,
        ...(['dktake', 'dkpass', 'dkshow', 'dksix'] as const).map((type) => ({ type })),
        ...gleiche(hand).flatMap((idx): Action[] => [
          { type: 'dkattack', idx },
          { type: 'dktransfer', idx },
        ]),
        ...D.table.flatMap((_, a) => hand.map((__, i): Action => ({ type: 'dkdefend', a, i }))),
      ];
    }
    case 'cabo': {
      const C = st.cb!;
      const ids = (C.P[pid] ?? []).map((s) => s.id);
      const fremd = Object.entries(C.P).flatMap(([to, row]) => (to === pid ? [] : row.map((s) => ({ to, id: s.id }))));
      const top = C.pile.at(-1);
      return [
        ...immer,
        ...ids.flatMap((a, i) => ids.slice(i + 1).map((b): Action => ({ type: 'cblook', ids: [a, b] }))),
        ...ids.map((a): Action => ({ type: 'cblook', ids: [a] })),
        { type: 'cbdraw', from: 'deck' },
        { type: 'cbdraw', from: 'pile' },
        ...(['cbcabo', 'cbdiscard', 'cbtrade', 'cbskip'] as const).map((type) => ({ type })),
        ...teile(ids.slice(0, 6)).map((x): Action => ({ type: 'cbswap', ids: x })),
        ...ids.flatMap((id): Action[] => [
          { type: 'cbpeek', id },
          { type: 'cbsnap', id, top },
        ]),
        ...(C.power?.kind === 'swap'
          ? fremd.flatMap((x, i) =>
              fremd.slice(i + 1).map((y): Action => ({ type: 'cbblind', from: x.to, id: x.id, to: y.to, oid: y.id })),
            )
          : []),
        ...fremd.flatMap(({ to, id }): Action[] => [
          { type: 'cbspy', to, id },
          ...(ids.length ? [] : [{ type: 'cbsnap', to, id, top } as Action]),
          ...ids.flatMap((x): Action[] => [
            { type: 'cbblind', id: x, to, oid: id },
            { type: 'cbking', id: x, to, oid: id },
            { type: 'cbsnap', to, id, top, give: x },
          ]),
        ]),
      ];
    }
    case 'pasch':
      return [
        ...immer,
        { type: 'paroll' },
        ...[0, 1, 2, 3, 4].map((i): Action => ({ type: 'pahold', i })),
        ...PA_FIELDS.flatMap((f): Action[] => [
          { type: 'pascore', f },
          { type: 'pacall', f },
        ]),
      ];
    case 'schocken':
      return [
        ...immer,
        ...(['scthrow', 'scturn', 'scstand'] as const).map((type) => ({ type })),
        ...drei.map((i): Action => ({ type: 'schold', i })),
      ];
    case 'romme':
      // 14 Handkarten ergeben zu viele Auswahlen zum Durchprobieren. tisch-romme-wache.test.ts spielt stattdessen jeden
      // Zug der KI über die Szene
      return immer;
    case 'maumau':
      return [
        ...immer,
        ...(st.mm?.P[pid] ?? []).map((card): Action => ({ type: 'mmplay', card })),
        ...(['mmdraw', 'mmkeep', 'mmsit', 'mmmau'] as const).map((type) => ({ type })),
        ...(['C', 'S', 'H', 'D'] as const).map((s): Action => ({ type: 'mmwish', s })),
      ];
    case 'bunt':
      return [
        ...immer,
        ...(st.bu?.P[pid] ?? []).map((card): Action => ({ type: 'buplay', card })),
        ...(['budraw', 'bukeep', 'buruf'] as const).map((type) => ({ type })),
        ...([1, 2, 3, 4] as const).map((f): Action => ({ type: 'buwish', f })),
        ...st.players.map((p): Action => ({ type: 'buswap', p: p.id })),
      ];
    case 'gier':
      return [
        ...immer,
        ...(['gidraw', 'gistop'] as const).map((type) => ({ type, t: st.gi?.t })),
        ...st.players.map((p): Action => ({ type: 'gipick', to: p.id, t: st.gi?.t })),
      ];
    // Klingeln geht nicht als Zug, das prüft glocke-tisch.test.ts
    case 'glocke':
      return [...immer, { type: 'glflip' }];
    case 'raus':
      return [...immer, { type: 'raroll' }, ...[0, 1, 2, 3].map((i): Action => ({ type: 'ramove', i }))];
  }
}

/** Was der Gastgeber annähme, die Oberfläche aber mit Absicht nicht anbietet, am Web-Tisch genauso */
function gewollt(st: State, me: Player, a: Action): boolean {
  // Wer weg ist, hat in der Leiste nur „Ich bin wieder da“
  if (me.away) return a.type !== 'here';
  switch (a.type) {
    // „Nicht warten“ erst, wenn man selbst bereit ist. Beim Ansehen (Spicker) gibt es nur die Uhr und „Für X spielen“
    case 'force':
      return !me.ready || st.phase === 'peek' || st.players.every((p) => p.ready || p.bot || !p.online);
    // Erst selbst handeln, dann für andere: beim Ansehen und solange Durak auch auf mich wartet (dkStatus)
    case 'skip':
      return (st.phase === 'peek' && !me.ready) || (st.game === 'durak' && dkWaiting(st).includes(me.id));
    // Wer schon bereit ist, meldet oder fordert nicht noch einmal. Geht die letzte Person, auf die alle warten, offline,
    // beginnt der Gastgeber selbst (src/net/host.ts). Hier wird `online` nur gewürfelt, deshalb wirkte es noch
    case 'ready':
    case 'rematch':
      return !!me.ready;
    // Ohne Handkarten wartet niemand auf mich, Passen ändert dann nichts am Angriff
    case 'dkpass':
      return !st.dk!.P[me.id].length;
    // W125: Liegt mein Pasch und zählt er, sperrt sich der Becher nur in der Oberfläche
    case 'paroll':
      return cupWhy(App.view!)?.e === 'pa.five';
    // Nur noch verdeckte Karten: aufdecken statt aufnehmen
    case 'shpickup': {
      const P = st.sh!.P[me.id];
      return !P.hand.length && !P.up.length;
    }
    // „Mau!“ ohne passende Karte bringt nichts, der Knopf kommt erst mit einer oder wenn die Frist läuft
    case 'mmmau': {
      const S = st.mm!;
      return !S.pick && !S.late.includes(me.id) && !mmPlayable(S, mmRules(st), S.P[me.id]).length;
    }
    default:
      return false;
  }
}

function partie(game: GameKind, g: number): { st: State; rng: Rng } {
  const rng = rngF(5100 + g);
  const n = 2 + (g % (game === 'durak' ? 5 : 7));
  const st = newState('h', 'Mia');
  const bit = (k: number): boolean => ((g >> k) & 1) === 1;
  act(st, 'h', { type: 'game', game }, rng);
  const rules = {
    seats: n,
    fill: false,
    knockFirst: bit(0),
    oneSwim: bit(1),
    low21: bit(0),
    noPass: bit(1),
    sh: { four: !bit(0), cut: !bit(1), nine: !bit(1), luck: !bit(1) },
    dk: { transfer: !bit(0), show: !bit(1), near: bit(1), five: bit(2), six: !bit(2), deck: DK_DECKS[g % 4] },
    cb: {
      ...{ snap: !bit(0), steal: !bit(1), king: !bit(2), guard: bit(1), open: !bit(2), target: 50 },
      ...{ among: g !== 3, fifth: !bit(0), rounds: bit(2) },
    },
    pa: {
      ...{ short: bit(1), call: bit(0), order: g % 5 === 1, force: bit(2), more: true },
      ...{ save: g % 3 === 1, served: g % 4 === 1, low: g % 7 > 4 },
    },
    sc: { jule: !bit(0), doof: bit(1), ones: bit(2), nine: bit(0), three: !bit(1), hand: bit(2), halves: g % 3 },
  };
  expect(act(st, 'h', { type: 'rules', rules }, rng)).toBeNull();
  for (let i = 1; i < n; i++) addPlayer(st, IDS[i], `P${i}`);
  st.players.forEach((p) => (p.online = true));
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  return { st, rng };
}

beforeAll(async () => {
  // Auch Spiele, die es erst ab einer späteren Version gibt
  const echt = LS.get.bind(LS);
  vi.spyOn(LS, 'get').mockImplementation(((k: string, d: unknown) =>
    k === 'allgames' ? true : echt(k, d as never)) as never);
  vi.stubGlobal('CSS', { escape: (x: string) => x });
  vi.stubGlobal('document', { ...RUHIG, hidden: false });
  vi.stubGlobal('innerWidth', 390);
  vi.stubGlobal('innerHeight', 844);
  await import('../../src/ui/shithead/kino');
  net.doAct.mockImplementation((a: Action) => void sent.push(a));
  start({
    post: (m) => void post.push(m as string | J),
    mine: () => undefined,
    v: 1,
    chat: () => [],
    emote: () => undefined,
  });
  command({ t: 'tisch', an: true, v: 1 });
  App.code = 'WEGE1';
  for (const g of ['shithead', 'schnautz', 'cabo', 'pasch', 'schocken', 'maumau', 'gier'] as const) {
    Object.assign(App, { me: 'h', role: 'host', view: viewFor(partie(g, 0).st, 'h') });
    post = [];
    flush();
    await vi.waitFor(() => expect(post.length).toBeGreaterThan(0), 30_000);
  }
}, 60_000);
afterAll(() => {
  command({ t: 'tisch', an: false });
  setze(NICHTS);
  Object.assign(App, { me: '', role: null, view: null, code: '' });
  vi.unstubAllGlobals();
});

describe.each(['schnautz', 'shithead', 'durak', 'cabo', 'pasch', 'schocken', 'maumau', 'gier'] as const)(
  '%s',
  (game) => {
    it('was der Gastgeber annähme, geht auch über die Szene', () => {
      const funde = new Map<string, string>();
      const geprueft: Record<string, number> = {};
      let lagen = 0;
      const note = (k: string, d: () => string): void => void (funde.has(k) || funde.set(k, d()));

      const pruefe = (st: State, pid: string): void => {
        lagen++;
        const vorher = JSON.stringify({ ...structuredClone(st), log: 0, n: 0, last: 0 });
        const { da, falsch } = wege(st, pid);
        const me = st.players.find((p) => p.id === pid)!;
        const lage = `${st.phase}${me.away ? ' weg' : ''}${me.ready ? ' bereit' : ''}${pid === st.host ? ' Gastgeber' : ''}`;
        const detail = (a: Action) => () =>
          JSON.stringify({ pid, a, cb: st.cb, dk: st.dk, sh: st.sh, pa: st.pa, m: st.middle, h: st.hands }).slice(
            0,
            1500,
          );
        for (const a of falsch) note(`angeboten, aber abgelehnt: ${a.type} (${lage})`, detail(a));
        for (const a of denkbar(st, pid)) {
          const s = nach(st, pid, a);
          // Abgelehnt oder ohne jede Wirkung: nichts, was fehlen könnte
          if (!s || s === vorher || gewollt(st, me, a)) continue;
          const art = a.type === 'cbblind' && a.from ? 'cbblind-fremd' : a.type;
          geprueft[art] = (geprueft[art] ?? 0) + 1;
          if (!da.has(s)) note(`fehlt in der Szene: ${a.type} (${lage})`, detail(a));
        }
      };

      // Der Blindtausch kommt in der Stichprobe zu selten: einmal zu dritt gezielt, mit und ohne eigene Karten
      for (const ohne of game === 'cabo' ? [false, true] : []) {
        const { st } = partie(game, 1);
        for (const p of st.players)
          act(st, p.id, { type: 'cblook', ids: st.cb!.P[p.id].slice(0, 2).map((s) => s.id) }, rngF(1));
        const pid = st.players[st.turn].id;
        if (ohne) st.cb!.P[pid] = [];
        st.cb!.power = { by: pid, kind: 'swap', c: 'HB' };
        pruefe(st, pid);
      }
      for (let g = 0; g < PARTIEN; g++) {
        const { st, rng } = partie(game, g);
        const pick = rngF(900 + g);
        let guard = 0;
        while (st.phase !== 'over' && guard++ < 1500) {
          if (st.log.length > 60) st.log = st.log.slice(-30);
          if (st.sh?.win?.lock) {
            if (pick() < 0.3) pruefe(st, st.players[Math.floor(pick() * st.players.length)].id);
            act(st, st.host, { type: 'shunlock', id: st.sh.win.id }, rng);
            continue;
          }
          const ids = st.phase === 'end' ? st.players.filter((p) => !p.ready).map((p) => p.id) : clockTurn(st).ids;
          // Selten ist jemand offline oder dreimal nicht gekommen
          for (const p of st.players) {
            p.online = p.id === 'h' || pick() > 0.05;
            if (pick() < 0.03) p.away = true;
            else delete p.away;
          }
          // Den kleinsten Trumpf tauscht die KI im ersten Zug, danach käme er nie mehr vor
          if (game === 'durak' && guard === 1) for (const p of st.players) pruefe(st, p.id);
          // Spicker hat die meisten Wege, dort reicht eine kleinere Stichprobe
          if (pick() < (game === 'cabo' ? 0.02 : 0.2)) {
            pruefe(st, ids[0]);
            pruefe(st, st.players[Math.floor(pick() * st.players.length)].id);
          }
          const pid = ids[Math.floor(pick() * ids.length)];
          const alle = st.players.map((p) => p.id);
          let ok = false;
          for (const id of pick() < 0.3 ? [...alle, pid] : [pid, ...alle]) {
            const a =
              st.phase === 'end' ? ({ type: 'ready' } as const) : botDecide(viewFor(st, id, true), rng, 'normal');
            if (!a || act(st, id, a, rng)) continue;
            ok = true;
            break;
          }
          if (!ok) fallbackMove(st, pid, rng);
        }
        if (st.phase === 'over') for (const p of st.players) pruefe(st, p.id);
        if (st.phase === 'over') {
          act(st, 'h', { type: 'ready' }, rng);
          if ((st.phase as string) === 'over') for (const p of st.players) pruefe(st, p.id);
        }
      }
      console.log('erreichbar', game, JSON.stringify({ lagen, geprueft, funde: funde.size }));
      for (const [k, v] of funde) console.log(`FUND ${k}\n  ${v}`);
      expect([...funde.keys()]).toEqual([]);
      expect(MUSS[game].filter((t) => !geprueft[t])).toEqual([]);
    });
  },
);
