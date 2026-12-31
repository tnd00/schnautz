/*
 * Wächter für alles, was ein Gast als Zug schicken kann (act in src/game/actions.ts): In jeder Lage aller fünf Spiele
 * kommen Aktionen mit fremden, falschen und halb richtigen Werten an, so wie sie aus dem Netz kämen (JSON).
 * 1. Der Gastgeber wirft keinen Fehler. Einzige Ausnahme ist ein Objekt, das sich nicht in Text wandeln lässt
 *    ({ toString: 1 }), und auch das nur, bevor sich etwas ändert: Die Nachricht fällt dann weg, der Tisch läuft weiter.
 * 2. Ein abgelehnter Zug ändert nichts am Stand.
 * 3. Ein angenommener Zug lässt keine Karte entstehen oder verschwinden, und jede Ansicht lässt sich bauen.
 * 4. Was nur der Gastgeber darf, geht für Gäste nie.
 */
import { beforeAll, expect, it } from 'vitest';
import { botDecide } from '../../src/bots/index';
import { act } from '../../src/game/actions';
import { addPlayer, newState } from '../../src/game/state';
import type { Action, Card, GameKind, State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { sanitizeView } from '../../src/net/sanitize-view';
import { rngF } from './helpers';

const IDS = ['h', 'a', 'b', 'c', 'd', 'e', 'f', 'g'];
const CARD = /^(?:[SHDC](?:\d+|[ABDK])(?::2)?|X[1-6])$/;
/** Nur der Gastgeber (GUEST) oder jeder (ANY), mit den Feldern der Aktion */
const HOST: Record<string, string[]> = {
  rules: ['rules'],
  game: ['game'],
  start: [],
  addbot: [],
  rmbot: ['id'],
  kick: ['id'],
  host: ['id'],
  tolobby: [],
  restart: [],
  skip: [],
  force: [],
  shunlock: ['id'],
  dkunlock: ['id'],
};
const ANY: Record<string, string[]> = {
  chat: ['text', 'phrase', 'line', 'bot'],
  emote: ['e', 'bot'],
  toss: ['item', 'to', 'bot'],
  sound: ['s', 'quiet', 'bot'],
  here: [],
  weiter: [],
  vote: ['game'],
  heart: ['to'],
  acc: ['id'],
  cosm: ['c', 'vis'],
  rematch: ['bot'],
  ready: [],
  keep: [],
  take: [],
  swap: ['h', 'm'],
  swapAll: [],
  pass: [],
  knock: [],
  shswap: ['h', 'u'],
  shready: [],
  shplay: ['from', 'idx'],
  shpickup: [],
  shblind: ['i'],
  shthrow: [],
  shbomb: [],
  shbet: ['on'],
  dkattack: ['idx', 'cards', 'f'],
  dkdefend: ['a', 'i', 'ac', 'c', 'f'],
  dktake: [],
  dkpass: [],
  dktransfer: ['idx', 'cards'],
  dkshow: [],
  dksix: [],
  dkcatch: ['c'],
  cblook: ['ids'],
  cbdraw: ['from', 'into'],
  cbcabo: [],
  cbswap: ['ids'],
  cbdiscard: [],
  cbpeek: ['id'],
  cbspy: ['to', 'id'],
  cbblind: ['id', 'to', 'oid', 'from'],
  cbskip: [],
  cbking: ['id', 'to', 'oid'],
  cbtrade: [],
  cbsnap: ['id', 'top', 'to', 'give'],
  paroll: ['keep', 'fl'],
  pashake: [],
  pacall: ['f'],
  pahold: ['i'],
  pascore: ['f'],
  scshake: [],
  scthrow: ['keep', 'fl'],
  schold: ['i'],
  scturn: [],
  scstand: [],
  rodraw: ['from'],
  rolay: ['cards', 'at'],
  roadd: ['f', 'cards', 'lo'],
  roswap: ['f', 'card'],
  roback: ['f', 'card'],
  rodrop: ['card'],
  roknock: ['card'],
  mmplay: ['card'],
  mmdraw: [],
  mmkeep: [],
  mmsit: [],
  mmwish: ['s'],
  mmmau: [],
  mmlate: ['p'],
  buplay: ['card'],
  budraw: [],
  bukeep: [],
  buwish: ['f'],
  buswap: ['p'],
  buruf: [],
  bulate: ['p'],
  bucatch: ['p'],
  gidraw: ['t'],
  gistop: ['t'],
  gipick: ['to', 't'],
  glflip: [],
  glhit: ['bild'],
  gljudge: ['v'],
  constructor: [],
  __proto__x: ['id'],
};
/** Aktionen des laufenden Spiels, sonst käme fast alles zur falschen Zeit */
const OWN: Record<GameKind, RegExp> = {
  schnautz: /^(keep|take|swap|swapAll|pass|knock)$/,
  shithead: /^sh/,
  durak: /^(dk|shbet)/,
  cabo: /^cb/,
  pasch: /^pa/,
  schocken: /^sc/,
  romme: /^ro/,
  maumau: /^mm/,
  gier: /^gi/,
  glocke: /^gl/,
  raus: /^ra/,
  bunt: /^bu/,
};
const GOOD: Record<string, unknown[]> = {
  from: ['hand', 'up', 'deck', 'pile', 'down'],
  game: ['schnautz', 'durak', 'pasch', null],
  item: ['tomato', 'heart'],
  f: ['n1', 'n6', 'k3', 'pasch', 'chance'],
  text: ['Hallo', 'x'.repeat(5000)],
  e: ['😂', '🔥'],
  s: ['horn', 'clap'],
  bot: [true, false],
  quiet: [true],
  vis: [true],
  fl: [
    { a: 10, v: 50 },
    { a: 1e99, v: -1 },
  ],
  rules: [{ seats: 1e9 }, { lives: -5, sh: null }, { sh: { two: 'x' }, turnSecs: 0.5 }],
  c: [{ design: 'design.sticker' }, { emote: ['emote.🥳'] }],
};
const JUNK: unknown[] = [
  undefined,
  null,
  -1,
  0,
  1,
  2,
  3,
  0.5,
  99,
  1e9,
  '',
  '0',
  '1',
  'x',
  '__proto__',
  'constructor',
  'toString',
  true,
  {},
  [],
  { length: 3, 0: 0 },
  { toString: 1, valueOf: 1 },
  [null],
  [{}],
  [[0]],
  [0, 0],
  [-1],
  [0.5],
  ['0'],
  [99],
  [0, 1],
  [1, 0],
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  ['__proto__'],
  'x'.repeat(3000),
];

const pool = (x: unknown, out: string[] = []): string[] => {
  if (typeof x === 'string') {
    if (CARD.test(x)) out.push(x);
  } else if (x && typeof x === 'object') Object.values(x).forEach((y) => pool(y, out));
  return out;
};
/** Alle Karten im Spiel, ohne Verlauf, `last` und Wissen */
function deckOf(st: State): string[] {
  const { hands, middle, deck, discard, spare } = st;
  const C = st.cb && { P: st.cb.P, deck: st.cb.deck, pile: st.cb.pile, hold: st.cb.hold };
  const R = st.ro && { deck: st.ro.deck, pile: st.ro.pile, P: st.ro.P, figs: st.ro.figs.map((f) => f.c) };
  // `drew` nennt nur eine Karte, die schon auf einer Hand liegt
  const M = st.mm && { deck: st.mm.deck, pile: st.mm.pile, P: st.mm.P };
  // `trump` und `shown` nennen nur eine Karte, die im Stapel oder auf einer Hand liegt
  const D = st.dk && { deck: st.dk.deck, P: st.dk.P, table: st.dk.table };
  return pool([hands, middle, deck, discard, spare, st.sh, D, C, R, M]);
}
/** Karten, die `a` mehr hat als `b` */
function minus(a: string[], b: string[]): string[] {
  const rest = [...b];
  return a.filter((c) => {
    const i = rest.indexOf(c);
    if (i >= 0) rest.splice(i, 1);
    return i < 0;
  });
}

beforeAll(async () => {
  await import('../../src/ui/pasch/index');
  await import('../../src/ui/schocken/index');
  await import('../../src/ui/romme/index');
  await import('../../src/ui/maumau/index');
  await import('../../src/ui/gier/index');
  await import('../../src/ui/bunt/index');
  // Auch die KI von Spicker und Durak lädt nach. Ohne sie gäbe es keinen echten Zug und kein Weiterkommen
  await import('../../src/ui/cabo/index');
  await import('../../src/ui/durak/index');
});

it.each(['schnautz', 'shithead', 'durak', 'cabo', 'pasch', 'schocken', 'romme', 'maumau', 'gier'] as const)(
  '%s hält kaputte Züge aus',
  (game: GameKind) => {
    const found = new Map<string, string>();
    const taken = new Set<string>();
    for (let g = 0; g < 6; g++) {
      const rng = rngF(77 + g * 13);
      const pick = rngF(9 + g);
      const any = <T>(a: readonly T[]): T => a[Math.floor(pick() * a.length)];
      let st = newState('h', 'Mia');
      act(st, 'h', { type: 'game', game }, rng);
      const bit = (i: number): boolean => !!((g >> i) & 1);
      const rules = {
        seats: 8,
        sh: { four: bit(0), cut: bit(1) },
        dk: { transfer: bit(0), cheat: bit(1), show: bit(2), six: bit(2) },
        cb: { snap: !bit(2), steal: bit(1), king: bit(0), open: bit(1) },
        pa: { call: bit(0), order: bit(1), short: bit(2) },
        sc: { ones: bit(0), three: bit(1), doof: bit(2) },
        ro: { klopfen: bit(0), around: bit(1), late: bit(2), rounds: 3 },
      };
      act(st, 'h', { type: 'rules', rules } as Action, rng);
      for (let i = 1; i < 2 + (g % 5); i++) addPlayer(st, IDS[i], `P${i}`);
      for (let step = 0; step < 110; step++) {
        for (let k = 0; k < 10; k++) {
          const guestOnly = pick() < 0.15;
          const types = Object.keys(guestOnly ? HOST : ANY);
          const mine = types.filter((t) => OWN[game].test(t));
          let type = any(mine.length && pick() < 0.75 ? mine : types);
          const turn = st.players[st.turn]?.id;
          const by = guestOnly ? any([...IDS.slice(1), 'fremd']) : turn && pick() < 0.6 ? turn : any([...IDS, 'fremd']);
          let raw: Record<string, unknown> = { type };
          // Jeder dritte Versuch ist ein echter Zug mit höchstens einem verfälschten Feld
          const real = !guestOnly && st.players.some((p) => p.id === by) && pick() < 0.35;
          const want = real ? botDecide(viewFor(st, by, true), rng, 'normal') : null;
          if (want) raw = { ...want };
          type = raw.type as string;
          const fields = (guestOnly ? HOST : ANY)[type] ?? [];
          const wrong = want ? (pick() < 0.5 ? [any(fields)] : []) : fields;
          for (const f of wrong.filter(Boolean)) {
            const own = [...(GOOD[f] ?? []), ...IDS.slice(0, 3), ...pool(st).slice(0, 5)];
            raw[f] = pick() < 0.5 ? any(JUNK) : any(own);
            if (pick() < 0.3) raw[f] = Array.from({ length: Math.floor(pick() * 4) }, () => Math.floor(pick() * 9));
            if (pick() < 0.4) raw[f] = Math.floor(pick() * 12);
            if (pick() < 0.25) delete raw[f];
          }
          const a = JSON.parse(JSON.stringify(raw)) as Action;
          const w = structuredClone(st);
          const before = JSON.stringify(w);
          const cards = deckOf(w);
          const at = `${JSON.stringify(a).slice(0, 160)} von ${by}, ${game} ${g}/${step} ${st.phase}`;
          const note = (what: string): void => void (found.has(`${what} ${type}`) || found.set(`${what} ${type}`, at));
          let r: ReturnType<typeof act>;
          try {
            r = act(w, by, a, rng);
          } catch (e) {
            if (!/primitive value/.test((e as Error).message)) note(`wirft „${(e as Error).message.slice(0, 60)}“`);
            if (JSON.stringify(w) !== before) note('wirft und lässt halben Stand');
            continue;
          }
          const changed = JSON.stringify(w) !== before;
          if (r && changed) note('abgelehnt, aber Stand geändert');
          if (guestOnly && !r && changed) note('Gast darf, was nur der Gastgeber darf');
          if (by === 'fremd' && changed) note('Fremder ändert Stand');
          const same = w.phase === st.phase && w.round === st.round && w.games === st.games;
          if (same && st.phase !== 'lobby' && changed) {
            const now = deckOf(w);
            // Bei Durak sind geschlagene Karten aus dem Spiel, nur ihre Zahl bleibt. Der letzte Schlag geht gleich mit
            const beaten = st.dk?.table.flatMap((p) => [p.a, p.d ?? '']) ?? [];
            const gone = minus(minus(cards, now), beaten);
            const last = type === 'dkdefend' && gone.length === 1 && st.dk?.P[by]?.includes(gone[0] as Card);
            if (minus(now, cards).length) note('Karte aus dem Nichts');
            if (gone.length && !last) note('Karte verschwunden');
          }
          if (changed && !r) taken.add(type);
          if (JSON.stringify(w).length > before.length + 3000) note('Stand wächst stark');
          try {
            w.players.forEach((p) => {
              const sent = JSON.stringify(viewFor(w, p.id));
              if (!changed) return;
              // Verwirft die Prüfung beim Gast diese Ansicht, stünde der Tisch bei allen anderen still
              const v = JSON.parse(sent) as View;
              if (!sanitizeView(v)) note('Gäste verwerfen die Ansicht');
              else if (JSON.stringify(v) !== sent) note('Gäste müssen die Ansicht bereinigen');
            });
          } catch (e) {
            note(`Ansicht wirft „${(e as Error).message.slice(0, 60)}“`);
          }
          if (changed && !r && pick() < 0.1) st = w;
        }
        if (st.phase === 'lobby') act(st, 'h', { type: 'start' }, rng);
        else {
          const ids = st.players.map((p) => p.id);
          const from = Math.floor(pick() * ids.length);
          const done = ids.some((_, i) => {
            const by = ids[(from + i) % ids.length];
            const want = botDecide(viewFor(st, by, true), rng, 'normal');
            return !!want && act(st, by, want, rng) === null;
          });
          if (st.dk?.end) act(st, 'h', { type: 'dkunlock', id: st.dk.end.id }, rng);
          const win = st.sh?.win;
          if (!done && win?.lock) act(st, 'h', { type: 'shunlock', id: win.id }, rng);
        }
        st.log = st.log.slice(-15);
      }
    }
    expect([...found].map(([k, d]) => `${k}: ${d}`)).toEqual([]);
    // Der Test zählt nur, wenn die Züge des Spiels auch durchkamen, sonst prüft er bloß „nicht am Zug“
    const own = Object.keys(ANY).filter((t) => OWN[game].test(t));
    expect(own.filter((t) => taken.has(t)).length / own.length).toBeGreaterThan(0.6);
  },
);
