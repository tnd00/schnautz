/*
 * Verlauf aus dem Textkatalog (src/content/texts/log.ts). Jede Logart wird aus mehreren Blickwinkeln gerendert und
 * mit dem Schnappschuss verglichen. Der Schnappschuss stammt aus der Fassung vor dem Umbau (2.6, alles in
 * src/ui/render/log.ts), jede Zeile bleibt wortgleich, außer sie wurde mit Absicht geändert (2.7: Setzt sich eine KI
 * an den Tisch, nennt die Zeile den Namen aus dem Eintrag und nie „Du“). Ändert sich ein Text mit Absicht, den
 * Schnappschuss mit `npx vitest run tests/unit/log.test.ts -u` neu schreiben und den Unterschied im Diff prüfen.
 */
import { describe, expect, it } from 'vitest';
import type { GameKind, LogEntry, LogKind, View } from '../../src/game/types';
import { addBot, addPlayer, newState } from '../../src/game/state';
import { takeSeat } from '../../src/game/seats';
import { viewFor } from '../../src/game/view';
import { App } from '../../src/ui/app';
import { logLine } from '../../src/ui/render/log';
import { rngF } from './helpers';

/** Lena handelt, Tom ist das Ziel, Mia schaut zu. Zora hat den Tisch verlassen und steht nur noch im Eintrag. */
const PEOPLE = [
  ['a', 'Lena'],
  ['b', 'Tom & Jo'],
  ['c', 'Elfi'],
  ['o', 'Mia'],
] as const;
const GAMES: readonly GameKind[] = ['schnautz', 'shithead', 'durak', 'cabo'];
/** Aus Sicht der Handelnden („du“), des Ziels und einer Unbeteiligten (Name) */
const VIEWERS = ['a', 'b', 'o'] as const;

function view(game: GameKind): View {
  return {
    game,
    phase: 'play',
    games: 1,
    turn: 0,
    dealer: 0,
    log: [],
    players: PEOPLE.map(([id, name]) => ({ id, name })),
  } as unknown as View;
}

type Sample<K extends LogKind> = Omit<Extract<LogEntry, { k: K }>, 'n'>;

/** Beispiele für jede Logart. Kommt eine neue Art dazu, kompiliert der Test erst mit einem Beispiel dafür. */
const SAMPLES: { [K in LogKind]: readonly Sample<K>[] } = {
  join: [
    { k: 'join', p: 'a' },
    { k: 'join', p: 'a', bot: true },
    { k: 'join', p: 'a', name: 'Igor & Co', bot: true },
  ],
  leave: [
    { k: 'leave', p: 'a', name: 'Lena' },
    { k: 'leave', p: 'z', name: 'Zora <3' },
    { k: 'leave', p: 'z' },
  ],
  kick: [
    { k: 'kick', p: 'a', to: 'z', out: 'Zora <3' },
    { k: 'kick', p: 'b', to: 'z', out: 'Zora' },
    { k: 'kick', p: 'b', to: 'z', out: 'Zora <3', slow: true },
    { k: 'kick', p: 'b', to: 'z', out: 'Zora <3', slow: 'table' },
  ],
  takeover: [
    { k: 'takeover', p: 'a', from: 'KI Igor & Co' },
    { k: 'takeover', p: 'a', from: 'KI Igor & Co', lobby: true },
  ],
  tobot: [
    { k: 'tobot', p: 'a' },
    { k: 'tobot', p: 'z', name: 'Zora' },
  ],
  back: [{ k: 'back', p: 'a' }],
  timeout: [
    { k: 'timeout', p: 'a' },
    { k: 'timeout', p: 'z', name: 'Zora' },
    { k: 'timeout', p: 'z' },
  ],
  away: [
    { k: 'away', p: 'a' },
    { k: 'away', p: 'z', name: 'Zora' },
  ],
  here: [
    { k: 'here', p: 'a' },
    { k: 'here', p: 'z', name: 'Zora' },
  ],
  game: [
    { k: 'game', g: 2, game: 'shithead' },
    { k: 'game', g: 3, game: 'schnautz' },
    { k: 'game', g: 4, game: 'cabo' },
    { k: 'game', g: 1 },
  ],
  round: [
    { k: 'round', r: 2, p: 'a', start: 'b' },
    { k: 'round', r: 2, p: 'b', start: 'a' },
    { k: 'round', r: 1, p: 'a' },
  ],
  keep: [{ k: 'keep', p: 'a' }],
  take: [{ k: 'take', p: 'a' }],
  swap: [{ k: 'swap', p: 'a', take: 'H7', give: 'SK' }],
  swapAll: [{ k: 'swapAll', p: 'a' }],
  pass: [{ k: 'pass', p: 'a' }],
  renew: [{ k: 'renew' }],
  knock: [{ k: 'knock', p: 'a' }],
  result: [
    {
      k: 'result',
      reason: 'schnautz',
      by: 'a',
      changes: { b: { n: 1, to: 'life' }, c: { n: 1, to: 'swim' } },
      tie: false,
      names: { b: 'Tom & Jo', c: 'Elfi' },
    },
    {
      k: 'result',
      reason: 'feuer',
      by: 'a',
      changes: { b: { n: 1, to: 'out' }, c: { n: 1, to: 'life' } },
      tie: false,
      names: { b: 'Tom & Jo', c: 'Elfi' },
    },
    { k: 'result', reason: 'knock', by: null, changes: { b: { n: 2, to: 'life' } }, tie: false, names: {} },
    { k: 'result', reason: 'knock', by: null, changes: {}, tie: true, names: {} },
    { k: 'result', reason: 'schnautz', by: 'z', changes: { z: { n: 1, to: 'out' } }, tie: false, names: { z: 'Zora' } },
  ],
  szend: [
    { k: 'szend', p: 'a', down: ['b'] },
    { k: 'szend', down: [] },
  ],
  lobby: [{ k: 'lobby' }],
  abort: [
    { k: 'abort', p: 'a', game: 'shithead' },
    { k: 'abort', p: 'a', game: 'durak', bets: true },
  ],
  ffwd: [{ k: 'ffwd', p: 'a' }],
  host: [
    { k: 'host', p: 'a', from: 'b', fn: 'Tom & Jo', why: 'hand' },
    { k: 'host', p: 'b', from: 'z', fn: 'Zora', why: 'leave' },
    { k: 'host', p: 'o', from: 'a', fn: 'Lena', why: 'lost' },
    { k: 'host', p: 'b', from: 'z', fn: 'Zora', why: 'slow' },
    { k: 'host', p: 'b', from: 'a', fn: 'Lena', why: 'slow' },
  ],
  chat: [
    { k: 'chat', p: 'a', text: 'Hallo <i>' },
    { k: 'chat', p: 'b', text: 'Na & so', bot: true },
  ],
  emote: [{ k: 'emote', p: 'a', e: '😀' }],
  toss: [{ k: 'toss', p: 'a', item: 'tomato', to: 'b' }],
  sound: [{ k: 'sound', p: 'a', s: 'tusch' }],
  shdeal: [{ k: 'shdeal' }],
  shstart: [
    { k: 'shstart', p: 'a', card: 'H3' },
    { k: 'shstart', p: 'a', card: null },
  ],
  shplay: [
    { k: 'shplay', p: 'a', cards: ['H7', 'S7'], src: 'hand' },
    { k: 'shplay', p: 'a', cards: ['H7:2'], src: 'up' },
    { k: 'shplay', p: 'a', cards: ['H7'], src: 'down' },
    { k: 'shplay', p: 'a', cards: ['H7'], src: 'deck' },
  ],
  shthrow: [
    { k: 'shthrow', p: 'a', cards: ['H4'], src: 'hand' },
    { k: 'shthrow', p: 'a', cards: ['H4'], src: 'up' },
    { k: 'shthrow', p: 'a', cards: ['H4'] },
  ],
  shbomb: [
    { k: 'shbomb', p: 'a', cards: ['H9', 'S9', 'C9', 'D9'], src: 'hand', out: true },
    { k: 'shbomb', p: 'a', cards: ['H9', 'S9', 'C9', 'D9'], src: 'up', out: false },
  ],
  shburn: [
    { k: 'shburn', p: 'a', four: true, cut: true, cnt: 8 },
    { k: 'shburn', p: 'a', four: true, cut: false, cnt: 4 },
    { k: 'shburn', p: 'a', four: false, cut: false, cnt: 1 },
  ],
  shpickup: [
    { k: 'shpickup', p: 'a', cnt: 1 },
    { k: 'shpickup', p: 'a', cnt: 7 },
  ],
  shblindfail: [
    { k: 'shblindfail', p: 'a', card: 'HK', cnt: 1 },
    { k: 'shblindfail', p: 'a', card: 'HK', cnt: 5 },
    { k: 'shblindfail', p: 'a', card: 'HK', cnt: 5, src: 'deck' },
    { k: 'shblindfail', p: 'z', name: 'Zora', card: 'HK', cnt: 5 },
  ],
  shturn: [{ k: 'shturn', p: 'a' }],
  shdone: [{ k: 'shdone', p: 'a', place: 1 }],
  shend: [{ k: 'shend', p: 'a' }, { k: 'shend' }],
  shbet: [{ k: 'shbet', p: 'a', on: 'b', onName: 'Tom & Jo', q: 2 }],
  rematch: [
    { k: 'rematch', p: 'a', to: 'b', tn: 'Tom & Jo', c: 1 },
    { k: 'rematch', p: 'a', to: 'b', tn: 'Tom & Jo', c: 2 },
    { k: 'rematch', p: 'a', to: null, c: 1 },
    { k: 'rematch', p: 'z', name: 'Zora', to: 'y', tn: 'Yuri', c: 3 },
  ],
  rematchend: [
    { k: 'rematchend', p: 'a', to: 'b', tn: 'Tom & Jo', res: 'won', c: 1 },
    { k: 'rematchend', p: 'a', to: 'b', tn: 'Tom & Jo', res: 'lost', c: 1 },
    { k: 'rematchend', p: 'a', to: 'b', tn: 'Tom & Jo', res: 'tie', c: 1 },
    { k: 'rematchend', p: 'z', name: 'Zora', to: 'y', tn: 'Yuri', res: 'won', c: 1 },
  ],
  dkdeal: [
    { k: 'dkdeal', trump: 'H6', att: 'a', def: 'b' },
    { k: 'dkdeal', trump: 'H6', att: 'a', def: 'b', prev: true },
    { k: 'dkdeal', trump: 'H6', att: 'b', def: 'a', prev: true },
    { k: 'dkdeal', trump: 'H6', att: 'a', def: 'b', rnd: true },
  ],
  dkattack: [
    { k: 'dkattack', p: 'a', cards: ['H7'], lead: true },
    { k: 'dkattack', p: 'a', cards: ['S7', 'C7'] },
  ],
  dkdefend: [{ k: 'dkdefend', p: 'a', a: 'H7', d: 'H9' }],
  dktransfer: [
    { k: 'dktransfer', p: 'a', cards: ['S7'], to: 'b', tn: 'Tom & Jo' },
    { k: 'dktransfer', p: 'a', cards: ['S7'], to: 'z', tn: 'Zora' },
  ],
  dktake: [{ k: 'dktake', p: 'a' }],
  dkpass: [{ k: 'dkpass', p: 'a' }],
  dksix: [{ k: 'dksix', p: 'a', give: 'H6', got: 'HK' }],
  dkcatch: [
    { k: 'dkcatch', p: 'a', c: 'H6', to: 'b', tn: 'Tom & Jo', ok: true, back: 'HK' },
    { k: 'dkcatch', p: 'a', c: 'H6', to: 'b', tn: 'Tom & Jo', ok: false },
  ],
  dkbito: [
    { k: 'dkbito', p: 'a', cnt: 1 },
    { k: 'dkbito', p: 'a', cnt: 6 },
  ],
  dkpickup: [
    { k: 'dkpickup', p: 'a', cnt: 1 },
    { k: 'dkpickup', p: 'a', cnt: 3 },
    { k: 'dkpickup', p: 'a', cnt: 9 },
  ],
  dkout: [{ k: 'dkout', p: 'a', place: 2 }],
  dkend: [{ k: 'dkend', p: 'a' }, { k: 'dkend' }, { k: 'dkend', p: 'a', six: 1 }, { k: 'dkend', p: 'b', six: 2 }],
  cbdeal: [
    { k: 'cbdeal', r: 1, start: 'a' },
    { k: 'cbdeal', r: 2, start: 'b' },
  ],
  cblook: [{ k: 'cblook', p: 'a', ids: [0, 1] }],
  cbdraw: [
    { k: 'cbdraw', p: 'a', from: 'pile', c: 'H5' },
    { k: 'cbdraw', p: 'a', from: 'deck' },
  ],
  cbswap: [
    { k: 'cbswap', p: 'a', out: ['H5'], ok: true, slots: 1 },
    { k: 'cbswap', p: 'a', out: ['H5', 'S5'], ok: true, slots: 2 },
    { k: 'cbswap', p: 'a', out: ['H5', 'S5', 'C5', 'D5', 'H5', 'S5', 'C5'], ok: true, slots: 7 },
    { k: 'cbswap', p: 'a', out: ['H5', 'S6'], ok: false, slots: 2, pen: true },
    { k: 'cbswap', p: 'a', out: ['H5', 'S6'], ok: false, slots: 2 },
  ],
  cbdiscard: [
    { k: 'cbdiscard', p: 'a', c: 'H7', power: 'peek' },
    { k: 'cbdiscard', p: 'a', c: 'H9', power: 'spy' },
    { k: 'cbdiscard', p: 'a', c: 'HB', power: 'swap' },
    { k: 'cbdiscard', p: 'a', c: 'H3' },
  ],
  cbpeek: [{ k: 'cbpeek', p: 'a', id: 0 }],
  cbspy: [
    { k: 'cbspy', p: 'a', to: 'b', tn: 'Tom & Jo', id: 1 },
    { k: 'cbspy', p: 'a', to: 'z', tn: 'Zora', id: 1 },
  ],
  cbblind: [
    { k: 'cbblind', p: 'a', to: 'b', tn: 'Tom & Jo', id: 1, oid: 2 },
    { k: 'cbblind', p: 'a', to: 'z', tn: 'Zora', id: 1, oid: 2 },
    { k: 'cbblind', p: 'a', to: 'b', tn: 'Tom & Jo', id: 1, oid: 2, king: true },
  ],
  cbking: [
    { k: 'cbking', p: 'a', to: 'b', tn: 'Tom & Jo', id: 1, oid: 2 },
    { k: 'cbking', p: 'a', to: 'z', tn: 'Zora', id: 1, oid: 2 },
  ],
  cbskip: [{ k: 'cbskip', p: 'a' }],
  cbcabo: [{ k: 'cbcabo', p: 'a' }],
  cbsnap: [
    { k: 'cbsnap', p: 'a', c: 'H5', ok: true },
    { k: 'cbsnap', p: 'a', c: 'H5', ok: false },
    { k: 'cbsnap', p: 'a', c: 'H5', ok: true, id: 1, to: 'b', tn: 'Tom & Jo', give: 3 },
    { k: 'cbsnap', p: 'a', c: 'H5', ok: false, id: 1, to: 'b', tn: 'Tom & Jo' },
  ],
  cbround: [
    { k: 'cbround', scores: { a: 0, b: 50, c: 50 }, caller: null, ok: null, kami: 'a' },
    { k: 'cbround', scores: { a: 0, b: 12, c: 5 }, caller: 'a', ok: true, kami: null },
    { k: 'cbround', scores: { a: -2, b: 12, c: 5 }, caller: 'a', ok: true, kami: null },
    { k: 'cbround', scores: { a: 22, b: 12, c: 5 }, caller: 'a', ok: false, kami: null },
    { k: 'cbround', scores: { a: 8, b: 12, c: 5 }, caller: 'b', ok: null, kami: null },
    { k: 'cbround', scores: { a: 8, b: 12, c: 5 }, caller: null, ok: null, kami: null },
    { k: 'cbround', scores: {}, caller: null, ok: null, kami: null },
  ],
  cbreset: [{ k: 'cbreset', p: 'a' }],
  cbend: [{ k: 'cbend', p: 'a' }, { k: 'cbend', p: 'a', again: true }, { k: 'cbend' }],
  paroll: [
    { k: 'paroll', p: 'a', d: [3, 3, 5, 6, 1], r: 1 },
    { k: 'paroll', p: 'a', d: [3, 3, 3, 6, 3], r: 2, h: [0, 1, 2] },
    { k: 'paroll', p: 'a', d: [6, 6, 6, 6, 6], r: 3, h: [0, 1, 2, 3] },
    { k: 'paroll', p: 'a', d: [2, 4, 4, 5, 6], r: 1, s: true, fl: { a: -12, v: 70 } },
    { k: 'paroll', p: 'a', d: [1, 3, 4, 6, 6], r: 1, o: true },
    { k: 'paroll', p: 'b', d: [2, 2, 5, 5, 6], r: 1, s: true },
  ],
  pascore: [
    { k: 'pascore', p: 'a', f: 'full', pts: 25 },
    { k: 'pascore', p: 'a', f: 'n1', pts: 0 },
    { k: 'pascore', p: 'a', f: 'k4', pts: 20, x: 50 },
  ],
  pashake: [{ k: 'pashake', p: 'a' }],
  pacall: [{ k: 'pacall', p: 'a', f: 'full' }],
  paopen: [
    { k: 'paopen', d: { a: [6, 6, 5, 1, 2], b: [3, 3, 3, 2, 1] }, first: 'a' },
    { k: 'paopen', d: { a: [1, 2, 3, 4, 5], b: [5, 4, 3, 2, 1] } },
  ],
  pastich: [{ k: 'pastich', d: { a: [6, 6, 5, 1, 2], b: [3, 3, 3, 2, 1] } }],
  paend: [{ k: 'paend', p: 'a' }, { k: 'paend', p: 'a', again: true }, { k: 'paend' }],
  scopen: [
    { k: 'scopen', w: { a: [6, 6, 5], b: [3, 2, 1] }, first: 'b' },
    { k: 'scopen', w: { a: [6, 5, 1], b: [6, 5, 1] } },
  ],
  scthrow: [
    { k: 'scthrow', p: 'a', r: 1, c: 3, d: [6, 6, 2] },
    { k: 'scthrow', p: 'a', r: 2, c: 2, d: [1, 5, 2], h: [0] },
    { k: 'scthrow', p: 'a', r: 3, c: 1, u: true, h: [0, 1] },
  ],
  scshake: [{ k: 'scshake', p: 'a' }],
  scturn: [
    { k: 'scturn', p: 'a', c: 1 },
    { k: 'scturn', p: 'a', c: 2 },
  ],
  scstand: [
    { k: 'scstand', p: 'a', r: 1 },
    { k: 'scstand', p: 'a', r: 1, max: true },
    { k: 'scstand', p: 'a', r: 2, max: true },
  ],
  sclift: [
    {
      k: 'sclift',
      half: 1,
      r: 2,
      m: 2,
      w: { a: { d: [4, 1, 1], n: 1 }, b: { d: [6, 5, 2], n: 2 } },
      hi: 'a',
      lo: 'b',
      c: 4,
    },
    {
      k: 'sclift',
      half: 1,
      r: 2,
      m: 2,
      w: { a: { d: [4, 1, 1], n: 1 }, b: { d: [6, 5, 2], n: 2 } },
      hi: 'a',
      lo: 'b',
      c: 4,
      from: 'a',
    },
    {
      k: 'sclift',
      half: 1,
      r: 2,
      m: 2,
      w: { a: { d: [1, 1, 1], n: 1 }, b: { d: [6, 5, 2], n: 2 } },
      hi: 'a',
      lo: 'b',
      c: 13,
      all: true,
    },
  ],
  schalf: [
    { k: 'schalf', p: 'a', half: 1, z: [] },
    { k: 'schalf', p: 'a', half: 2, z: ['b'] },
  ],
  scnew: [
    { k: 'scnew', p: 'a', half: 2, ids: ['a', 'b'] },
    { k: 'scnew', p: 'a', half: 3, ids: ['a', 'b'] },
  ],
  scend: [
    { k: 'scend', p: 'a', w: 'b' },
    { k: 'scend', p: 'a', w: 'b', again: true },
    { k: 'scend', p: 'a' },
  ],
  budeal: [{ k: 'budeal', r: 2, start: 'b', top: 'u17:0' }],
  buplay: [
    { k: 'buplay', p: 'a', c: 'u17:0' },
    { k: 'buplay', p: 'a', c: 'u4p:1', pen: 4 },
    { k: 'buplay', p: 'a', c: 'u2r:0', rev: true },
    { k: 'buplay', p: 'a', c: 'uw4:3', pen: 4, last: true },
    { k: 'buplay', p: 'a', c: 'u3s:0', auto: true },
    { k: 'buplay', p: 'a', c: 'u3a:0', off: 1 },
    { k: 'buplay', p: 'a', c: 'u1a:0', off: 5 },
  ],
  buwish: [
    { k: 'buwish', p: 'a', f: 1 },
    { k: 'buwish', p: 'a', f: 4, auto: true },
  ],
  budraw: [
    { k: 'budraw', p: 'a', cnt: 1 },
    { k: 'budraw', p: 'a', cnt: 6, must: true },
    { k: 'budraw', p: 'a', cnt: 0 },
  ],
  busit: [{ k: 'busit', p: 'a' }],
  bupass: [{ k: 'bupass', p: 'a' }],
  bumix: [{ k: 'bumix', cnt: 20 }],
  buruf: [{ k: 'buruf', p: 'a' }],
  buforgot: [
    { k: 'buforgot', p: 'a', cnt: 2 },
    { k: 'buforgot', p: 'a', cnt: 1 },
    { k: 'buforgot', p: 'a', cnt: 0 },
  ],
  buswap: [
    { k: 'buswap', p: 'a', to: 'b' },
    { k: 'buswap', p: 'b', to: 'a', auto: true },
  ],
  bugive: [{ k: 'bugive', p: 'a' }],
  buout: [
    { k: 'buout', p: 'a' },
    { k: 'buout', p: 'a', four: true },
  ],
  bustop: [
    { k: 'bustop', how: 'brake' },
    { k: 'bustop', how: 'stuck' },
  ],
  buscore: [
    { k: 'buscore', r: 1, by: 'a', pts: { a: 0, b: 23, c: 61 }, sum: { a: 0, b: 23, c: 61 } },
    { k: 'buscore', r: 1, pts: { a: 5, b: 23, c: 0 }, sum: { a: 5, b: 23, c: 0 } },
  ],
  buend: [
    { k: 'buend', p: 'a', w: 'b' },
    { k: 'buend', p: 'a', w: 'b', again: true },
    { k: 'buend', w: 'b' },
    { k: 'buend', p: 'a' },
    { k: 'buend' },
  ],
  mmdeal: [{ k: 'mmdeal', r: 2, start: 'b', top: 'H9' }],
  mmplay: [
    { k: 'mmplay', p: 'a', c: 'H9' },
    { k: 'mmplay', p: 'a', c: 'S7', pen: 4 },
    { k: 'mmplay', p: 'a', c: 'H9', rev: true },
    { k: 'mmplay', p: 'a', c: 'HB:2', last: true },
  ],
  mmwish: [
    { k: 'mmwish', p: 'a', s: 'H' },
    { k: 'mmwish', p: 'a', s: 'C', auto: true },
  ],
  mmdraw: [
    { k: 'mmdraw', p: 'a', cnt: 1 },
    { k: 'mmdraw', p: 'a', cnt: 4, must: true },
    { k: 'mmdraw', p: 'a', cnt: 0 },
  ],
  mmsit: [{ k: 'mmsit', p: 'a' }],
  mmpass: [{ k: 'mmpass', p: 'a' }],
  mmmix: [{ k: 'mmmix', cnt: 20 }],
  mmmau: [{ k: 'mmmau', p: 'a' }],
  mmforgot: [
    { k: 'mmforgot', p: 'a', cnt: 2 },
    { k: 'mmforgot', p: 'a', cnt: 1 },
    { k: 'mmforgot', p: 'a', cnt: 0 },
  ],
  mmout: [
    { k: 'mmout', p: 'a' },
    { k: 'mmout', p: 'a', jack: true },
  ],
  mmstop: [
    { k: 'mmstop', how: 'brake' },
    { k: 'mmstop', how: 'stuck' },
  ],
  mmscore: [
    { k: 'mmscore', r: 1, by: 'a', pts: { a: 0, b: 23, c: 61 }, sum: { a: 0, b: 23, c: 61 } },
    { k: 'mmscore', r: 1, pts: { a: 5, b: 23, c: 0 }, sum: { a: 5, b: 23, c: 0 } },
  ],
  mmend: [
    { k: 'mmend', p: 'a', w: 'b' },
    { k: 'mmend', p: 'a', w: 'b', again: true },
    { k: 'mmend', w: 'b' },
    { k: 'mmend', p: 'a' },
    { k: 'mmend' },
  ],
  giround: [{ k: 'giround', r: 2, start: 'b' }],
  gicard: [
    ...['z0:1', 'z7:3', 'z12:12', 'p10:1', 'mal2:1', 'heim:1', 'drei:2', 'schwein:3'].map(
      (c) => ({ k: 'gicard', p: 'a', c }) as const,
    ),
    { k: 'gicard', p: 'a', c: 'z7:3', deal: true },
    { k: 'gicard', p: 'a', c: 'z7:3', by: 'b' },
  ],
  gibust: [{ k: 'gibust', p: 'a', c: 'z12:12' }],
  gisave: [{ k: 'gisave', p: 'a', c: 'z7:4', pig: 'schwein:1' }],
  gigive: (['heim:1', 'drei:1', 'schwein:1'] as const).flatMap((c) => [
    { k: 'gigive', p: 'a', c, to: 'b' } as const,
    { k: 'gigive', p: 'b', c, to: 'a' } as const,
    { k: 'gigive', p: 'a', c, to: 'a', only: true } as const,
    ...(c.startsWith('heim') ? [{ k: 'gigive', p: 'a', c, to: 'b', vor: true } as const] : []),
  ]),
  gilost: [
    { k: 'gilost', p: 'a', c: 'schwein:2' },
    { k: 'gilost', p: 'a', c: 'drei:2' },
  ],
  gistop: [
    { k: 'gistop', p: 'a', pts: 19 },
    { k: 'gistop', p: 'a', pts: 1 },
  ],
  giall: [
    { k: 'giall', p: 'a' },
    { k: 'giall', p: 'a', end: true },
  ],
  gimix: [{ k: 'gimix', cnt: 40 }],
  gidry: [{ k: 'gidry' }],
  giscore: [
    { k: 'giscore', r: 1, all: 'b', pts: { a: 0, b: 63, c: 21 }, sum: { a: 0, b: 63, c: 21 } },
    { k: 'giscore', r: 2, pts: { a: 5, b: 23, c: 0 }, sum: { a: 5, b: 86, c: 21 } },
  ],
  giend: [
    { k: 'giend', p: 'a', w: 'b' },
    { k: 'giend', p: 'a', w: 'b', again: true },
    { k: 'giend', w: 'b' },
    { k: 'giend', p: 'a' },
    { k: 'giend' },
  ],
  glcard: [{ k: 'glcard', p: 'a', c: 'a31', t: 4 }],
  glwin: [
    { k: 'glwin', p: 'a', cnt: 9, ms: 812, lead: 140 },
    { k: 'glwin', p: 'a', cnt: 1, ms: 455, pot: 12, bare: true },
  ],
  gltie: [{ k: 'gltie', ps: ['a', 'b'], cnt: 9, ms: 812 }],
  glfalse: [
    { k: 'glfalse', p: 'a', who: ['b', 'c'] },
    { k: 'glfalse', p: 'a', who: ['b'] },
    { k: 'glfalse', p: 'a', who: [] },
    { k: 'glfalse', p: 'a', who: ['b'], cnt: 14 },
  ],
  glout: [{ k: 'glout', p: 'a' }],
  glre: [{ k: 'glre' }],
  gllast: [{ k: 'gllast' }],
  glstop: [{ k: 'glstop', cnt: 900 }],
  raopen: [
    { k: 'raopen', w: { a: 6, b: 2 }, first: 'a' },
    { k: 'raopen', w: { a: 6, b: 6 } },
  ],
  raroll: [
    { k: 'raroll', p: 'a', x: 6, neu: true },
    { k: 'raroll', p: 'a', x: 3, no: true, left: 2 },
    { k: 'raroll', p: 'a', x: 3, no: true },
    { k: 'raroll', p: 'a', x: 5, o: true },
  ],
  rashake: [{ k: 'rashake', p: 'a' }],
  ramove: [
    { k: 'ramove', p: 'a', i: 0, v: -1, z: 0 },
    { k: 'ramove', p: 'a', i: 0, v: 3, z: 4 },
    { k: 'ramove', p: 'a', i: 0, v: 3, z: 8, auto: true },
    { k: 'ramove', p: 'a', i: 1, v: 30, z: 33, home: 1 },
    { k: 'ramove', p: 'a', i: 1, v: 30, z: 33, home: 2 },
    { k: 'ramove', p: 'a', i: 0, v: 3, z: 8, to: 'b', j: 0, at: 10, rest: 20, cnt: 1 },
    { k: 'ramove', p: 'a', i: 0, v: 3, z: 8, to: 'b', j: 0, at: 28, rest: 4, cnt: 1 },
    { k: 'ramove', p: 'a', i: 0, v: 3, z: 8, to: 'b', j: 0, at: 28, rest: 4, cnt: 2, tor: 20, rache: true },
  ],
  rastop: [{ k: 'rastop', r: 200 }],
  raend: [
    { k: 'raend', p: 'a', last: 'b' },
    { k: 'raend', p: 'a', last: 'b', again: true },
    { k: 'raend', p: 'a' },
    { k: 'raend', last: 'b' },
    { k: 'raend' },
  ],
  glend: [
    { k: 'glend', p: 'a', w: 'b' },
    { k: 'glend', p: 'a', w: 'b', again: true },
    { k: 'glend', w: 'b' },
    { k: 'glend', p: 'a' },
    { k: 'glend' },
  ],
  rodeal: [{ k: 'rodeal', r: 2, start: 'b', top: 'H7' }],
  rodraw: [
    { k: 'rodraw', p: 'a', from: 'deck' },
    { k: 'rodraw', p: 'a', from: 'pile', c: 'X1' },
  ],
  rolay: [{ k: 'rolay', p: 'a', f: 1, c: ['H5', 'H6', 'X1'] }],
  roadd: [{ k: 'roadd', p: 'a', f: 1, c: ['H8'] }],
  roswap: [{ k: 'roswap', p: 'a', f: 1, c: 'H7', j: 'X1' }],
  roback: [{ k: 'roback', p: 'a', c: ['H8'] }],
  rodrop: [
    { k: 'rodrop', p: 'a', c: 'C2' },
    {
      k: 'rodrop',
      p: 'a',
      c: 'C2',
      lay: [
        { k: 'run', c: ['H9', 'H10', 'HB'] },
        { k: 'set', c: ['C4', 'S4', 'X2'] },
      ],
      first: 41,
    },
    { k: 'rodrop', p: 'a', c: 'C2', lay: [{ k: 'run', c: ['H5', 'H6', 'H7'] }] },
    { k: 'rodrop', p: 'a', c: 'C2', lay: [{ k: 'set', c: ['C4', 'S4', 'H4'] }], add: ['H8', 'X1'], o: 1 },
    {
      k: 'rodrop',
      p: 'a',
      c: 'C2',
      lay: [
        { k: 'set', c: ['C4', 'S4', 'H4'] },
        { k: 'set', c: ['C5', 'S5', 'H5'] },
      ],
      add: ['H8'],
      swap: ['H7'],
      o: 1,
    },
    { k: 'rodrop', p: 'a', c: 'C2', swap: ['H7', 'D9'] },
  ],
  roknock: [{ k: 'roknock', p: 'a', c: 'H7' }],
  rotake: [
    { k: 'rotake', p: 'a', c: 'H7', pen: true },
    { k: 'rotake', p: 'a', c: 'H7' },
  ],
  romix: [{ k: 'romix', cnt: 40 }],
  roout: [
    { k: 'roout', p: 'a' },
    { k: 'roout', p: 'a', hand: true },
  ],
  roscore: [
    { k: 'roscore', r: 1, by: 'a', pts: { a: 0, b: 23, c: 61 }, sum: { a: 0, b: 23, c: 61 } },
    { k: 'roscore', r: 1, pts: { a: 5, b: 23, c: 0 }, sum: { a: 5, b: 23, c: 0 } },
  ],
  roend: [
    { k: 'roend', p: 'a', w: 'b' },
    { k: 'roend', p: 'a', w: 'b', again: true },
    { k: 'roend', w: 'b' },
    { k: 'roend', p: 'a' },
    { k: 'roend' },
  ],
  dev: [{ k: 'dev', fx: 'confetti' }],
};

/** Hängt die Zeile vom Spiel am Tisch ab? Dann aus allen vier Spielen rendern, sonst reicht eines. */
const BY_GAME: ReadonlySet<LogKind> = new Set<LogKind>(['rematch', 'rematchend']);

function render(me: string, game: GameKind, e: LogEntry): ReturnType<typeof logLine> {
  const me0 = App.me;
  try {
    App.me = me;
    return logLine(view(game), e);
  } finally {
    App.me = me0;
  }
}

/** Alle Beispiele aus allen Blickwinkeln, als „Art Beispiel aus Sicht von x (Spiel)“ → [Klasse, HTML] */
function renderAll(): Record<string, ReturnType<typeof logLine>> {
  const out: Record<string, ReturnType<typeof logLine>> = {};
  let n = 1;
  for (const [k, list] of Object.entries(SAMPLES) as [LogKind, readonly Sample<LogKind>[]][]) {
    for (const s of list) {
      const e = { ...s, n: n++ } as LogEntry;
      for (const game of BY_GAME.has(k) ? GAMES : (['shithead'] as const)) {
        for (const me of VIEWERS) out[`${k} ${JSON.stringify(s)} aus Sicht von ${me} (${game})`] = render(me, game, e);
      }
    }
  }
  return out;
}

describe('Verlauf aus dem Textkatalog', () => {
  it('rendert jede Logart wortgleich zur Fassung vor dem Umbau', () => {
    expect(renderAll()).toMatchSnapshot();
  });

  it('nennt die KI beim Hinsetzen mit dem Namen aus dem Eintrag, auch nachdem jemand ihren Platz übernommen hat', () => {
    const st = newState('h', 'Tahna');
    addPlayer(st, 'g', 'Lena');
    expect(addBot(st, rngF(4))).toBeNull();
    const seat = st.players[2];
    const kiName = seat.name;
    // Die Partie läuft, ein neuer Gast übernimmt den KI-Platz samt ID
    st.phase = 'play';
    takeSeat(st, seat.id, 'Bartholomäus-Kim');
    const join = st.log.find((e) => e.k === 'join' && e.p === seat.id)!;
    for (const me of [seat.id, 'h', 'g']) {
      App.me = me;
      const line = logLine(viewFor(st, me), join);
      expect(line?.[1], me).toBe(`<b>${kiName}</b> (KI) setzt sich an den Tisch.`);
      expect(line?.[1]).not.toMatch(/\bDu\b|Bartholom/);
    }
    App.me = '';
  });

  it('überspringt unbekannte Logarten von neueren Gastgebern still', () => {
    for (const k of ['zukunft', 'toString', 'constructor', '__proto__', 'hasOwnProperty']) {
      const e = { k, n: 1, p: 'a' } as unknown as LogEntry;
      for (const me of VIEWERS) expect(render(me, 'shithead', e)).toBeNull();
    }
  });

  it('übersteht Einträge mit fehlenden oder fremden Feldern wie vor dem Umbau', () => {
    const broken = [
      { k: 'shplay', n: 1, p: 'a' },
      { k: 'shplay', n: 2, p: 'a', cards: ['XX', 7], src: 'hand' },
      { k: 'dkattack', n: 3, p: 'a', cards: 'H7' },
      { k: 'cbround', n: 4 },
      { k: 'cbround', n: 5, scores: { a: 'x', b: 3 }, caller: 'a', ok: true },
      { k: 'result', n: 6, reason: 'knock' },
      { k: 'game', n: 7, g: 'x', game: 'poker' },
      { k: 'shpickup', n: 8, p: 'a' },
      { k: 'dkbito', n: 9, p: 'a', cnt: 'viele' },
      { k: 'cbswap', n: 10, p: 'a', out: ['H5'], ok: true, slots: 9 },
      { k: 'cbdiscard', n: 11, p: 'a', c: 'H7' },
      { k: 'takeover', n: 12, p: 'a' },
    ] as unknown as LogEntry[];
    const out: Record<string, ReturnType<typeof logLine>> = {};
    for (const e of broken)
      for (const me of VIEWERS) out[`${JSON.stringify(e)} aus Sicht von ${me}`] = render(me, 'shithead', e);
    expect(out).toMatchSnapshot();
  });
});
