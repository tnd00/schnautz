import { describe, expect, it } from 'vitest';
import { GAMES } from '../../src/game/games';
import type { GameKind, LogEntry, LogInput, LogKind, PaField, Phase, View } from '../../src/game/types';
import { DK_MAX_ATTACK } from '../../src/game/constants';
import { levelInBatch, newBatch } from '../../src/ui/feedback-rules';
import {
  burnCue,
  cueOf,
  levelOf,
  PA_DROP_EVERY,
  PA_TINY,
  paCalledOf,
  paDropOf,
  paNothing,
  paPechOf,
  SAY,
  type Cue,
  type Level,
  type LevelCtx,
} from '../../src/ui/levels';

const ME = 'me';

function view(game: GameKind, extra: Partial<View> = {}): View {
  return {
    game,
    phase: 'play',
    games: 1,
    turn: 0,
    dealer: 0,
    log: [],
    players: [
      { id: ME, name: 'Tahna' },
      { id: 'a', name: 'Lena' },
      { id: 'b', name: 'Bodo', bot: true },
    ],
    ...extra,
  } as unknown as View;
}

let N = 100;
const L = (x: LogInput): LogEntry => ({ n: ++N, ...x }) as LogEntry;

function ctx(game: GameKind, fresh: LogEntry[] = [], o: { prev?: Partial<View>; v?: Partial<View> } = {}): LevelCtx {
  return { prev: view(game, o.prev), v: view(game, o.v), fresh, me: ME, seqd: false };
}

/** Stufe ohne `kind` (die Logart prüft levels-kind.test.ts) */
const cue = (e: LogEntry, c: LevelCtx): Cue | null => {
  const x = cueOf(e, c);
  return x && { ...x, kind: undefined };
};

/** Ein Schub in Logreihenfolge wie in emit: Stufe je Eintrag nach „höchstens ein Großes“. */
function batch(c: LevelCtx): (Level | null)[] {
  const b = newBatch(c.fresh);
  return c.fresh.map((e) => {
    const x = cueOf(e, c);
    return x ? levelInBatch(x, b) : null;
  });
}

/** Jede Logart braucht ein Beispiel, sonst kompiliert der Test nicht. Das hält die Tabelle vollständig. */
const SAMPLES: { [K in LogKind]: Omit<Extract<LogEntry, { k: K }>, 'n'> } = {
  join: { k: 'join', p: 'a' },
  leave: { k: 'leave', p: 'a' },
  kick: { k: 'kick', p: 'a', to: 'b', out: 'Kalle' },
  takeover: { k: 'takeover', p: 'a', from: 'Bodo' },
  tobot: { k: 'tobot', p: 'a' },
  back: { k: 'back', p: 'a' },
  timeout: { k: 'timeout', p: 'a' },
  away: { k: 'away', p: 'a' },
  here: { k: 'here', p: 'a' },
  host: { k: 'host', p: 'a', from: 'b', fn: 'Bodo', why: 'leave' },
  game: { k: 'game', g: 2 },
  round: { k: 'round', r: 1 },
  keep: { k: 'keep', p: 'a' },
  take: { k: 'take', p: 'a' },
  swap: { k: 'swap', p: 'a', take: 'HA', give: 'H7' },
  swapAll: { k: 'swapAll', p: 'a' },
  pass: { k: 'pass', p: 'a' },
  renew: { k: 'renew' },
  knock: { k: 'knock', p: 'a' },
  result: { k: 'result', reason: 'knock', by: 'a', changes: { a: { to: 'life', n: 1 } }, tie: false, names: {} },
  szend: { k: 'szend', p: 'a', down: ['b'] },
  lobby: { k: 'lobby' },
  abort: { k: 'abort', p: ME, game: 'shithead' },
  ffwd: { k: 'ffwd', p: ME },
  chat: { k: 'chat', p: 'a', text: 'hi' },
  emote: { k: 'emote', p: 'a', e: '😂' },
  toss: { k: 'toss', p: 'a', item: 'tomato', to: ME },
  sound: { k: 'sound', p: 'a', s: 'horn' },
  shdeal: { k: 'shdeal' },
  shstart: { k: 'shstart', card: null },
  shplay: { k: 'shplay', p: 'a', cards: ['H5'], src: 'hand' },
  shthrow: { k: 'shthrow', p: 'a', cards: ['H4'] },
  shbomb: { k: 'shbomb', p: 'a', cards: ['H9', 'D9', 'S9', 'C9'], src: 'hand', out: true },
  shburn: { k: 'shburn', p: 'a', four: false, cut: false, cnt: 4 },
  shpickup: { k: 'shpickup', p: 'a', cnt: 3 },
  shblindfail: { k: 'shblindfail', p: 'a', card: 'H3', cnt: 4 },
  shturn: { k: 'shturn', p: 'a' },
  shdone: { k: 'shdone', p: 'a', place: 2 },
  shend: { k: 'shend', p: 'a' },
  shbet: { k: 'shbet', p: 'a', on: 'b', onName: 'Bodo', q: 1 },
  rematch: { k: 'rematch', p: 'a', to: ME, c: 1 },
  rematchend: { k: 'rematchend', p: 'a', to: ME, tn: 'Tahna', res: 'won', c: 1 },
  dkdeal: { k: 'dkdeal', trump: 'HA', att: 'a', def: ME },
  dkattack: { k: 'dkattack', p: 'a', cards: ['H6'] },
  dkdefend: { k: 'dkdefend', p: 'a', a: 'H6', d: 'H7' },
  dktransfer: { k: 'dktransfer', p: 'a', cards: ['S6'], to: 'b' },
  dktake: { k: 'dktake', p: 'a' },
  dkpass: { k: 'dkpass', p: 'a' },
  dksix: { k: 'dksix', p: 'a', give: 'H6', got: 'HK' },
  dkcatch: { k: 'dkcatch', p: 'a', c: 'H6', to: 'b', ok: true },
  dkbito: { k: 'dkbito', p: 'a', cnt: 4 },
  dkpickup: { k: 'dkpickup', p: 'a', cnt: 3 },
  dkout: { k: 'dkout', p: 'a', place: 2 },
  dkend: { k: 'dkend', p: 'a' },
  cbdeal: { k: 'cbdeal', r: 1, start: 'a' },
  cblook: { k: 'cblook', p: ME },
  cbdraw: { k: 'cbdraw', p: 'a', from: 'pile' },
  cbswap: { k: 'cbswap', p: 'a', out: ['H5'], ok: true, slots: 1 },
  cbdiscard: { k: 'cbdiscard', p: 'a', c: 'H9', power: 'spy' },
  cbpeek: { k: 'cbpeek', p: 'a' },
  cbspy: { k: 'cbspy', p: 'a', to: 'b' },
  cbblind: { k: 'cbblind', p: 'a', to: 'b', id: 1, oid: 2 },
  cbking: { k: 'cbking', p: 'a', to: 'b', id: 1, oid: 2 },
  cbskip: { k: 'cbskip', p: 'a' },
  cbcabo: { k: 'cbcabo', p: 'a' },
  cbsnap: { k: 'cbsnap', p: 'a', c: 'H5', ok: true },
  cbround: { k: 'cbround', scores: {}, caller: null, ok: null, kami: null },
  cbreset: { k: 'cbreset', p: 'a' },
  cbend: { k: 'cbend', p: 'a' },
  paroll: { k: 'paroll', p: 'a', d: [3, 3, 5, 6, 1], r: 1 },
  pascore: { k: 'pascore', p: 'a', f: 'full', pts: 25 },
  pashake: { k: 'pashake', p: 'a' },
  pacall: { k: 'pacall', p: 'a', f: 'full' },
  paopen: { k: 'paopen', d: { a: [6, 6, 5, 1, 2] }, first: 'a' },
  pastich: { k: 'pastich', d: { a: [6, 6, 5, 1, 2], b: [3, 3, 3, 2, 1] } },
  paend: { k: 'paend', p: 'a' },
  scopen: { k: 'scopen', w: { a: [6, 6, 5], b: [3, 2, 1] }, first: 'b' },
  scthrow: { k: 'scthrow', p: 'a', r: 1, c: 3, d: [6, 6, 2] },
  scshake: { k: 'scshake', p: 'a' },
  scturn: { k: 'scturn', p: 'a', c: 1 },
  scstand: { k: 'scstand', p: 'a', r: 1 },
  sclift: {
    k: 'sclift',
    half: 1,
    r: 2,
    m: 2,
    w: { a: { d: [4, 1, 1], n: 1 }, b: { d: [6, 5, 2], n: 2 } },
    hi: 'a',
    lo: 'b',
    c: 4,
  },
  schalf: { k: 'schalf', p: 'a', half: 1, z: [] },
  scnew: { k: 'scnew', p: 'a', half: 2, ids: ['a', 'b'] },
  scend: { k: 'scend', p: 'a', w: 'b' },
  rodeal: { k: 'rodeal', r: 2, start: 'b', top: 'H7' },
  rodraw: { k: 'rodraw', p: 'a', from: 'deck' },
  rolay: { k: 'rolay', p: 'a', f: 1, c: ['H5', 'H6', 'X1'] },
  roadd: { k: 'roadd', p: 'a', f: 1, c: ['H8'] },
  roswap: { k: 'roswap', p: 'a', f: 1, c: 'H7', j: 'X1' },
  roback: { k: 'roback', p: 'a', c: ['H8'] },
  rodrop: { k: 'rodrop', p: 'a', c: 'C2' },
  roknock: { k: 'roknock', p: 'a', c: 'H7' },
  rotake: { k: 'rotake', p: 'a', c: 'H7', pen: true },
  romix: { k: 'romix', cnt: 40 },
  roout: { k: 'roout', p: 'a' },
  roscore: { k: 'roscore', r: 1, by: 'a', pts: { a: 0, b: 23, c: 61 }, sum: { a: 0, b: 23, c: 61 } },
  roend: { k: 'roend', p: 'a', w: 'b' },
  mmdeal: { k: 'mmdeal', r: 2, start: 'b', top: 'H9' },
  mmplay: { k: 'mmplay', p: 'a', c: 'H9' },
  mmwish: { k: 'mmwish', p: 'a', s: 'H' },
  mmdraw: { k: 'mmdraw', p: 'a', cnt: 1 },
  mmsit: { k: 'mmsit', p: 'a' },
  mmpass: { k: 'mmpass', p: 'a' },
  mmmix: { k: 'mmmix', cnt: 20 },
  mmmau: { k: 'mmmau', p: 'a' },
  mmforgot: { k: 'mmforgot', p: 'a', cnt: 2 },
  mmout: { k: 'mmout', p: 'a' },
  mmstop: { k: 'mmstop', how: 'brake' },
  mmscore: { k: 'mmscore', r: 1, by: 'a', pts: { a: 0, b: 23, c: 61 }, sum: { a: 0, b: 23, c: 61 } },
  mmend: { k: 'mmend', p: 'a', w: 'b' },
  budeal: { k: 'budeal', r: 2, start: 'b', top: 'u15:0' },
  buplay: { k: 'buplay', p: 'a', c: 'u1a:0', off: 2 },
  buwish: { k: 'buwish', p: 'a', f: 2 },
  budraw: { k: 'budraw', p: 'a', cnt: 4, must: true },
  busit: { k: 'busit', p: 'a' },
  bupass: { k: 'bupass', p: 'a' },
  bumix: { k: 'bumix', cnt: 60 },
  buruf: { k: 'buruf', p: 'a' },
  buforgot: { k: 'buforgot', p: 'a', cnt: 2 },
  buswap: { k: 'buswap', p: 'a', to: 'b' },
  bugive: { k: 'bugive', p: 'a' },
  buout: { k: 'buout', p: 'a' },
  bustop: { k: 'bustop', how: 'brake' },
  buscore: { k: 'buscore', r: 1, by: 'a', pts: { a: 0, b: 23, c: 61 }, sum: { a: 0, b: 23, c: 61 } },
  buend: { k: 'buend', p: 'a', w: 'b' },
  giround: { k: 'giround', r: 2, start: 'b' },
  gicard: { k: 'gicard', p: 'a', c: 'z7:3' },
  gibust: { k: 'gibust', p: 'a', c: 'z7:4' },
  gisave: { k: 'gisave', p: 'a', c: 'z7:4', pig: 'schwein:1' },
  gigive: { k: 'gigive', p: 'a', c: 'drei:1', to: 'b' },
  gilost: { k: 'gilost', p: 'a', c: 'schwein:2' },
  gistop: { k: 'gistop', p: 'a', pts: 19 },
  giall: { k: 'giall', p: 'a' },
  gimix: { k: 'gimix', cnt: 40 },
  gidry: { k: 'gidry' },
  giscore: { k: 'giscore', r: 1, pts: { a: 0, b: 23, c: 61 }, sum: { a: 0, b: 23, c: 61 } },
  giend: { k: 'giend', p: 'a', w: 'b' },
  glcard: { k: 'glcard', p: 'a', c: 'a31', t: 4 },
  glwin: { k: 'glwin', p: 'a', cnt: 9, ms: 812, lead: 140 },
  gltie: { k: 'gltie', ps: ['a', 'b'], cnt: 9, ms: 812 },
  glfalse: { k: 'glfalse', p: 'a', who: ['b', 'c'] },
  glout: { k: 'glout', p: 'a' },
  glre: { k: 'glre' },
  gllast: { k: 'gllast' },
  glstop: { k: 'glstop', cnt: 900 },
  raopen: { k: 'raopen', w: { a: 6, b: 2 }, first: 'a' },
  raroll: { k: 'raroll', p: 'a', x: 3, no: true },
  rashake: { k: 'rashake', p: 'a' },
  ramove: { k: 'ramove', p: 'a', i: 0, v: 3, z: 8, to: 'b', j: 0, at: 28, rest: 4, cnt: 1 },
  rastop: { k: 'rastop', r: 200 },
  raend: { k: 'raend', p: 'a', last: 'b' },
  glend: { k: 'glend', p: 'a', w: 'b' },
  dev: { k: 'dev', fx: 'confetti' },
};

describe('Rückmeldestufen (levels.ts)', () => {
  it('kennt jede Logart in jedem Spiel und Blickwinkel, ohne zu werfen', () => {
    for (const game of GAMES)
      for (const phase of ['lobby', 'play', 'over'] as Phase[])
        for (const s of Object.values(SAMPLES)) {
          const e = L(s);
          for (const me of [ME, 'a']) {
            const c = { ...ctx(game, [e], { prev: { phase: 'play' }, v: { phase } }), me };
            const r = cueOf(e, c);
            if (r) expect(['small', 'mid', 'big']).toContain(r.level);
            expect(levelOf(e, c)).toBe(r?.level ?? null);
          }
        }
  });

  it('Spicker: Wessen Karte vertauscht wurde, merkt es deutlicher, egal auf welcher Seite', () => {
    const e = L({ k: 'cbblind', p: 'a', from: ME, to: 'b', id: 1, oid: 2 });
    const lv = (me: string) => levelOf(e, { ...ctx('cabo', [e]), me });
    expect([lv(ME), lv('b'), lv('a'), lv('c')]).toEqual(['mid', 'mid', 'small', 'small']);
  });

  it('bleibt bei unbekannten Arten eines neueren Gastgebers still', () => {
    const e = { n: 1, k: 'zukunft', p: 'a' } as unknown as LogEntry;
    expect(cueOf(e, ctx('shithead', [e]))).toBeNull();
  });

  it('meldet Automatisches klein mit Ton, eigene Zeit um als Takt', () => {
    const take = L({ k: 'takeover', p: 'a', from: 'Bodo' });
    const gone = L({ k: 'tobot', p: 'a' });
    const late = L({ k: 'timeout', p: 'a' });
    for (const e of [take, gone, late]) expect(cue(e, ctx('shithead', [e]))).toEqual({ level: 'small', sound: true });
    const mine = L({ k: 'timeout', p: ME });
    expect(cue(mine, ctx('cabo', [mine]))).toEqual({ level: 'big', beat: true });
    // In der Lobby kommen Kommen und Gehen als Toast, dort gibt es keine Stufe
    expect(cue(take, ctx('shithead', [take], { v: { phase: 'lobby' } }))).toBeNull();
    expect(cue(L({ k: 'back', p: 'a' }), ctx('durak'))).toEqual({ level: 'small' });
  });

  it('meldet den neuen Gastgeber bei allen, auch in der Lobby, wer übernimmt mittel', () => {
    for (const why of ['hand', 'leave', 'lost'] as const)
      for (const phase of ['lobby', 'play'] as Phase[]) {
        const other = L({ k: 'host', p: 'a', from: 'b', why });
        expect(cue(other, ctx('durak', [other], { v: { phase } }))).toEqual({ level: 'small', sound: true });
        const mine = L({ k: 'host', p: ME, from: 'b', why });
        expect(cue(mine, ctx('pasch', [mine], { v: { phase } }))).toEqual({ level: 'mid' });
      }
  });

  it('macht eigene Zeit um bei Durak klein, wenn die KI nur gepasst hat', () => {
    const t = L({ k: 'timeout', p: ME });
    const pass = L({ k: 'dkpass', p: ME });
    expect(cue(t, ctx('durak', [t, L({ k: 'chat', p: 'a', text: 'na' }), pass]))).toEqual({
      level: 'small',
      sound: true,
    });
    const att = L({ k: 'dkattack', p: ME, cards: ['H6'] });
    expect(cue(t, ctx('durak', [t, att]))?.level).toBe('big');
  });

  it('stuft Verbrennen nach Kartenzahl, Bombe immer groß', () => {
    const few = L({ k: 'shburn', p: 'a', four: false, cut: false, cnt: 4 });
    const many = L({ k: 'shburn', p: 'a', four: false, cut: false, cnt: SAY.burnBig });
    expect(cue(few, ctx('shithead', [few]))?.level).toBe('mid');
    expect(cue(many, ctx('shithead', [many]))?.level).toBe('big');
    // Einträge vor 2.11 ohne `cnt` rechnen aus den Ansichten
    const burn = L({ k: 'shburn', p: 'a', four: false, cut: false } as unknown as LogInput);
    const sh = (burned: number) => ({ burned }) as View['sh'];
    expect(cue(burn, ctx('shithead', [burn], { prev: { sh: sh(0) }, v: { sh: sh(4) } }))?.level).toBe('mid');
    expect(cue(burn, ctx('shithead', [burn], { prev: { sh: sh(0) }, v: { sh: sh(SAY.burnBig) } }))?.level).toBe('big');
    const bomb = L({ k: 'shburn', p: 'a', four: true, cut: true, cnt: 4 });
    expect(cue(bomb, ctx('shithead', [bomb]))?.level).toBe('big');
  });

  it('nimmt Aufnehmen erst ab der Spruchschwelle mittel mit Spruch', () => {
    const few = L({ k: 'shpickup', p: 'a', cnt: SAY.pickupTaunt - 1 });
    const many = L({ k: 'shpickup', p: 'a', cnt: SAY.pickupTaunt });
    expect(cue(few, ctx('shithead', [few]))).toEqual({ level: 'small' });
    expect(cue(many, ctx('shithead', [many]))).toEqual({ level: 'mid', taunt: true });
    const dk = L({ k: 'dkpickup', p: 'a', cnt: SAY.pickupTaunt });
    expect(cue(dk, ctx('durak', [dk]))).toEqual({ level: 'mid', taunt: true });
    // Endet die Partie im selben Schub, schweigt der Spruch
    expect(cue(dk, ctx('durak', [dk, L({ k: 'dkend', p: 'b' })]))).toEqual({ level: 'mid' });
  });

  it('lässt Durak-Aufnehmen still, wenn das Aufnehmen sofort folgt', () => {
    const take = L({ k: 'dktake', p: 'a' });
    expect(cue(take, ctx('durak', [take, L({ k: 'dkpickup', p: 'a', cnt: 2 })]))).toBeNull();
    expect(cue(take, ctx('durak', [take]))?.level).toBe('small');
  });

  it('macht Bito nur nach vollem Tisch mit sechs Angriffen groß', () => {
    const dk = (limit: number) => ({ limit }) as View['dk'];
    const half = L({ k: 'dkbito', p: 'a', cnt: 4 });
    const full = L({ k: 'dkbito', p: 'a', cnt: 2 * DK_MAX_ATTACK });
    expect(cue(half, ctx('durak', [half], { prev: { dk: dk(6) } }))?.level).toBe('mid');
    expect(cue(full, ctx('durak', [full], { prev: { dk: dk(6) } }))?.level).toBe('big');
    // Kleines Limit (Verteidiger mit ein oder zwei Handkarten): alles abgewehrt, aber kein voller Tisch
    const one = L({ k: 'dkbito', p: 'a', cnt: 2 });
    const two = L({ k: 'dkbito', p: 'a', cnt: 4 });
    expect(cue(one, ctx('durak', [one], { prev: { dk: dk(1) } }))).toEqual({ level: 'mid' });
    expect(cue(two, ctx('durak', [two], { prev: { dk: dk(2) } }))).toEqual({ level: 'mid' });
    const five = L({ k: 'dkbito', p: 'a', cnt: 10 });
    expect(cue(five, ctx('durak', [five], { prev: { dk: dk(5) } }))?.level).toBe('mid');
    // Der eigene Spruch hängt weiter an SAY.bitoTaunt Karten, nicht am vollen Tisch
    const mineTwo = L({ k: 'dkbito', p: ME, cnt: 6 });
    expect(cue(mineTwo, ctx('durak', [mineTwo], { prev: { dk: dk(3) } }))).toEqual({ level: 'mid', taunt: true });
    // Endet die Partie im selben Schub, kommt kein neues Großes vor die Enthüllung
    const end = L({ k: 'dkend', p: 'b' });
    expect(cue(full, ctx('durak', [full, end], { prev: { dk: dk(6) } }))?.level).toBe('mid');
    const tr = L({ k: 'dktransfer', p: 'a', cards: ['H6'], to: ME });
    expect(cue(tr, ctx('durak', [tr, end]))).toEqual({ level: 'mid' });
  });

  it('meldet Fertig eigenes und Platz 1 groß, andere mittel, vor der Zeremonie als Takt', () => {
    const other = L({ k: 'shdone', p: 'a', place: 2 });
    const first = L({ k: 'shdone', p: 'a', place: 1 });
    const mine = L({ k: 'shdone', p: ME, place: 1 });
    expect(cue(other, ctx('shithead', [other]))).toEqual({ level: 'mid' });
    expect(cue(first, ctx('shithead', [first]))).toEqual({ level: 'big' });
    expect(cue(mine, ctx('shithead', [mine]))).toEqual({ level: 'big', taunt: true });
    expect(cue(other, ctx('shithead', [other, L({ k: 'shend', p: 'b' })]))).toEqual({ level: 'big', beat: true });
    const out = L({ k: 'dkout', p: ME, place: 1 });
    const same = L({ k: 'dkout', p: 'a', place: 1 });
    expect(cue(out, ctx('durak', [out, same]))).toEqual({ level: 'big' });
  });

  describe('Fertig und Platz 1 schlagen Bito und Verbrennen im selben Schub', () => {
    const dk = { limit: DK_MAX_ATTACK } as View['dk'];
    const sh = (burned: number) => ({ burned }) as View['sh'];

    it('Durak: Bito wird mittel ohne Spruch, das eigene Fertig bleibt groß', () => {
      const bito = L({ k: 'dkbito', p: ME, cnt: 2 * DK_MAX_ATTACK });
      // Allein ist dieses Bito groß mit Spruch, der Test prüft also wirklich den Vorrang
      expect(cue(bito, ctx('durak', [bito], { prev: { dk } }))).toEqual({ level: 'big', taunt: true });
      const out = L({ k: 'dkout', p: ME, place: 1 });
      const c = ctx('durak', [bito, out], { prev: { dk } });
      expect(cue(bito, c)).toEqual({ level: 'mid' });
      expect(batch(c)).toEqual(['mid', 'big']);
      // Fertig auf einem späteren Platz ist für mich ebenso groß
      const out3 = L({ k: 'dkout', p: ME, place: 3 });
      expect(batch(ctx('durak', [bito, out3], { prev: { dk } }))).toEqual(['mid', 'big']);
    });

    it('Durak: Platz 1 von anderen schlägt das Bito, ein späterer Platz anderer nicht', () => {
      const bito = L({ k: 'dkbito', p: 'a', cnt: 2 * DK_MAX_ATTACK });
      const first = L({ k: 'dkout', p: 'a', place: 1 });
      expect(batch(ctx('durak', [bito, first], { prev: { dk } }))).toEqual(['mid', 'big']);
      const second = L({ k: 'dkout', p: 'a', place: 2 });
      expect(batch(ctx('durak', [bito, second], { prev: { dk } }))).toEqual(['big', 'mid']);
    });

    it('Shithead: Bombe wird mittel, das eigene Fertig oder Platz 1 bleibt groß', () => {
      const bomb = L({ k: 'shburn', p: ME, four: true, cut: false, cnt: 4 });
      expect(cue(bomb, ctx('shithead', [bomb]))?.level).toBe('big');
      const done = L({ k: 'shdone', p: ME, place: 1 });
      expect(batch(ctx('shithead', [bomb, done]))).toEqual(['mid', 'big']);
      // Bombe außer der Reihe von anderen, ich werde fertig
      const cut = L({ k: 'shburn', p: 'a', four: true, cut: true, cnt: 4 });
      const mine3 = L({ k: 'shdone', p: ME, place: 3 });
      expect(batch(ctx('shithead', [cut, mine3]))).toEqual(['mid', 'big']);
      // Platz 1 von anderen schlägt meine Bombe, ein späterer Platz anderer nicht
      const first = L({ k: 'shdone', p: 'a', place: 1 });
      expect(batch(ctx('shithead', [bomb, first]))).toEqual(['mid', 'big']);
      const second = L({ k: 'shdone', p: 'a', place: 2 });
      expect(batch(ctx('shithead', [bomb, second]))).toEqual(['big', 'mid']);
    });

    it('Shithead: Verbrennen mit 12 Karten wird mittel, das Fertig bleibt groß', () => {
      const burn = L({ k: 'shburn', p: ME, four: false, cut: false, cnt: 12 });
      const o = { prev: { sh: sh(0) }, v: { sh: sh(12) } };
      expect(cue(burn, ctx('shithead', [burn], o))?.level).toBe('big');
      const done = L({ k: 'shdone', p: ME, place: 2 });
      expect(batch(ctx('shithead', [burn, done], o))).toEqual(['mid', 'big']);
    });

    it('Steht das Partieende im Schub, ist Fertig ein Takt und nichts wird gekürzt', () => {
      const bomb = L({ k: 'shburn', p: ME, four: true, cut: false, cnt: 4 });
      const done = L({ k: 'shdone', p: ME, place: 1 });
      const end = L({ k: 'shend', p: 'b' });
      expect(batch(ctx('shithead', [bomb, done, end]))).toEqual(['big', 'big', null]);
      expect(cue(done, ctx('shithead', [bomb, done, end]))).toEqual({ level: 'big', beat: true });
      // Durak: mit dkend im Schub ist das Bito ohnehin mittel, das Fertig ein Takt
      const bito = L({ k: 'dkbito', p: ME, cnt: 2 * DK_MAX_ATTACK });
      const out = L({ k: 'dkout', p: ME, place: 2 });
      const dkEnd = L({ k: 'dkend', p: 'b' });
      expect(batch(ctx('durak', [bito, out, dkEnd], { prev: { dk } }))).toEqual(['mid', 'big', null]);
    });

    it('Ablauf (sequence.ts): Stufe nach den Karten des Schritts, Vorrang über den ganzen Schub', () => {
      type Burn = Extract<LogEntry, { k: 'shburn' }>;
      const bomb = L({ k: 'shburn', p: ME, four: true, cut: false, cnt: 4 }) as Burn;
      const burn = L({ k: 'shburn', p: ME, four: false, cut: false, cnt: 12 }) as Burn;
      const done = L({ k: 'shdone', p: ME, place: 1 });
      // Der Ablauf kennt nur seinen Stand vor und nach dem Schritt, die Ansicht steht schon am Ende des Schubs
      const alone = ctx('shithead', [burn]);
      expect(burnCue(burn, 12, alone).level).toBe('big');
      expect(burnCue(burn, SAY.burnBig - 1, alone).level).toBe('mid');
      expect(burnCue(burn, 4, alone).level).toBe('mid');
      expect(burnCue(bomb, 4, ctx('shithead', [bomb])).level).toBe('big');
      for (const [e, n] of [
        [bomb, 4],
        [burn, 12],
      ] as const) {
        const full = ctx('shithead', [e, done], { prev: { sh: sh(0) }, v: { sh: sh(n) } });
        // apply.ts beginnt den Schub vor dem Ablauf, runStep meldet das Verbrennen
        const b = newBatch(full.fresh);
        expect(levelInBatch(burnCue(e, n, { ...full, prev: full.v }), b)).toBe('mid');
        // effects(prev, v, true) zählt ein großes Verbrennen des Ablaufs nur mit, wenn cueOf es groß nennt
        if (cueOf(e, full)?.level === 'big') b.big = true;
        expect(levelInBatch(cueOf(done, full) as Cue, b)).toBe('big');
      }
    });
  });

  it('zeigt das Partieende nur beim Wechsel nach „over“', () => {
    const end = L({ k: 'cbend', p: 'a' });
    expect(cue(end, ctx('cabo', [end], { v: { phase: 'over' } }))).toEqual({ level: 'big' });
    expect(cue(end, ctx('cabo', [end], { prev: { phase: 'over' }, v: { phase: 'over' } }))).toBeNull();
    const tie = L({ k: 'dkend' });
    expect(cue(tie, ctx('durak', [tie], { v: { phase: 'over' } }))).toEqual({ level: 'big', beat: true });
    const pa = L({ k: 'paend', p: 'a' });
    expect(cue(pa, ctx('pasch', [pa], { v: { phase: 'over' } }))).toEqual({ level: 'big' });
    const paTie = L({ k: 'paend' });
    expect(cue(paTie, ctx('pasch', [paTie], { v: { phase: 'over' } }))).toEqual({ level: 'big', beat: true });
  });

  describe('Pasch', () => {
    const roll = (p: string, d: number[]) => L({ k: 'paroll', p, d, r: 1 });
    const score = (p: string, f: PaField, pts: number) => L({ k: 'pascore', p, f, pts });
    const pa = (P: Record<string, Partial<Record<PaField, number>>>): Partial<View> =>
      ({ pa: { dice: [0, 0, 0, 0, 0], held: [], roll: 0, t: 0, r: 1, P, x: {} } }) as unknown as Partial<View>;

    it('lässt normales Würfeln still und macht fünf Gleiche groß für alle', () => {
      const plain = roll('a', [3, 3, 5, 6, 1]);
      expect(cue(plain, ctx('pasch', [plain]))).toBeNull();
      for (const p of [ME, 'a', 'b']) {
        const five = roll(p, [6, 6, 6, 6, 6]);
        expect(cue(five, ctx('pasch', [five]))).toEqual({ level: 'big', taunt: true });
      }
    });

    it('meldet große Straße mittel und Full House klein, solange das Feld frei ist', () => {
      const large = roll('a', [5, 3, 2, 4, 6]);
      const full = roll(ME, [2, 5, 2, 5, 5]);
      expect(cue(large, ctx('pasch', [large]))).toEqual({ level: 'mid' });
      expect(cue(full, ctx('pasch', [full]))).toEqual({ level: 'small' });
      // Feld schon eingetragen (auch gestrichen): still
      expect(cue(large, ctx('pasch', [large], { v: pa({ a: { large: 0 } }) }))).toBeNull();
      expect(cue(full, ctx('pasch', [full], { v: pa({ [ME]: { full: 25 } }) }))).toBeNull();
      // Kleine Straße und Drilling ohne Paar sind kein Moment, die kurze Partie kennt die Felder nicht
      expect(cue(roll('a', [1, 2, 3, 4, 6]), ctx('pasch'))).toBeNull();
      expect(cue(roll('a', [3, 3, 3, 1, 2]), ctx('pasch'))).toBeNull();
      const short = { rules: { pa: { more: true, short: true } } } as unknown as Partial<View>;
      expect(cue(large, ctx('pasch', [large], { v: short }))).toBeNull();
    });

    it('meldet Stechwürfe klein, einen Pasch darin groß, den letzten vor der Krönung nicht', () => {
      const s = L({ k: 'paroll', p: 'a', d: [6, 6, 5, 6, 6], r: 1, s: true });
      expect(cue(s, ctx('pasch', [s]))).toEqual({ level: 'small' });
      const five = L({ k: 'paroll', p: 'a', d: [6, 6, 6, 6, 6], r: 1, s: true });
      expect(cue(five, ctx('pasch', [five]))).toEqual({ level: 'big', taunt: true });
      const end = L({ k: 'paend', p: 'a' });
      expect(cue(s, ctx('pasch', [s, end], { v: { phase: 'over' } }))).toBeNull();
      expect(cue(five, ctx('pasch', [five, end], { v: { phase: 'over' } }))).toBeNull();
    });

    it('erkennt Pech: Streichen, Pasch gestrichen, mickrige Chance, drei Würfe ohne Gescheites', () => {
      expect(paPechOf(score('a', 'large', 0))).toBe('strike');
      expect(paPechOf(score('a', 'pasch', 0))).toBe('paschgone');
      expect(paPechOf(score('a', 'chance', PA_TINY - 1))).toBe('tiny');
      expect(paPechOf(score('a', 'chance', PA_TINY))).toBeNull();
      expect(paPechOf(score('a', 'n1', 2))).toBeNull();
      expect(paPechOf(L({ k: 'pascore', p: 'a', f: 'pasch', pts: 0, x: 50 }))).toBeNull();
      const third = (d: number[], s?: true) => L({ k: 'paroll', p: 'a', d, r: 3, ...(s ? { s } : {}) });
      expect(paPechOf(third([1, 1, 3, 5, 6]))).toBe('nothing');
      expect(paPechOf(third([1, 2, 4, 5, 2]))).toBe('nothing');
      // Erst nach dem dritten Wurf, nie im Stechen
      expect(paPechOf(roll('a', [1, 1, 3, 5, 6]))).toBeNull();
      expect(paPechOf(third([1, 1, 3, 5, 6], true))).toBeNull();
    });

    it('kennt nichts Gescheites: höchstens ein Paar, kein Drilling, keine Folge von drei', () => {
      expect(paNothing([1, 1, 3, 5, 6])).toBe(true);
      expect(paNothing([2, 2, 4, 6, 1])).toBe(true);
      expect(paNothing([1, 1, 3, 3, 6])).toBe(false);
      expect(paNothing([4, 4, 4, 1, 6])).toBe(false);
      expect(paNothing([1, 2, 3, 6, 6])).toBe(false);
      expect(paNothing([1, 3, 4, 5, 5])).toBe(false);
      // Fünf verschiedene haben immer eine Folge von drei
      for (const miss of [1, 2, 3, 4, 5, 6])
        expect(paNothing([1, 2, 3, 4, 5, 6].filter((x) => x !== miss))).toBe(false);
    });

    it('macht den Joker mittel mit Spruch', () => {
      const j = L({ k: 'pascore', p: 'a', f: 'full', pts: 25, x: 50 });
      expect(cue(j, ctx('pasch', [j]))).toEqual({ level: 'mid', taunt: true });
    });

    it('macht fünf Gleiche mittel, wenn die Partie im selben Schub endet', () => {
      const five = roll('a', [2, 2, 2, 2, 2]);
      const sc = score('a', 'chance', 10);
      const end = L({ k: 'paend', p: 'a' });
      const c = ctx('pasch', [five, sc, end], { v: { phase: 'over' } });
      expect(cue(five, c)).toEqual({ level: 'mid' });
      expect(batch(c)).toEqual(['mid', 'small', 'big']);
    });

    it('meldet Streichen klein mit Spruch, bei mir immer, bei anderen jedes zweite Mal', () => {
      const z = score(ME, 'large', 0);
      expect(cue(z, ctx('pasch', [z]))).toEqual({ level: 'small', taunt: true });
      const at = (n: number) => ({ ...score('a', 'large', 0), n }) as LogEntry;
      expect(cue(at(10), ctx('pasch', [at(10)]))).toEqual({ level: 'small', taunt: true });
      expect(cue(at(11), ctx('pasch', [at(11)]))).toEqual({ level: 'small' });
    });

    it('meldet normales Eintragen nur bei anderen klein', () => {
      const other = score('a', 'full', 25);
      expect(cue(other, ctx('pasch', [other]))).toEqual({ level: 'small' });
      const mine = score(ME, 'n4', 12);
      expect(cue(mine, ctx('pasch', [mine]))).toBeNull();
    });

    it('macht den Bonus oben mittel, nur beim Eintragen, das die Grenze überschreitet', () => {
      // 3 + 6 + 12 + 16 + 15 + 12 = 64, vorher 52
      const card = { n1: 3, n2: 6, n3: 12, n4: 16, n5: 15, n6: 12 };
      const hit = score(ME, 'n6', 12);
      expect(cue(hit, ctx('pasch', [hit], { v: pa({ [ME]: card }) }))).toEqual({ level: 'mid', taunt: true });
      const other = score('a', 'n6', 12);
      expect(cue(other, ctx('pasch', [other], { v: pa({ a: card }) }))).toEqual({ level: 'mid', taunt: true });
      // Schon vorher über der Grenze: kein Bonus-Moment mehr
      const over = { ...card, n1: 5, n6: 24 };
      const late = score(ME, 'n1', 5);
      expect(cue(late, ctx('pasch', [late], { v: pa({ [ME]: over }) }))).toBeNull();
      // Unten eingetragen zählt nie als Bonus
      const low = score(ME, 'chance', 20);
      expect(cue(low, ctx('pasch', [low], { v: pa({ [ME]: { ...card, chance: 20 } }) }))).toBeNull();
      // Vorspulen: zwei Einträge derselben Person im Schub. Ohne n5 stehen 49 im Block, erst n5 hebt über 63
      const first = score('a', 'n6', 12);
      const second = score('a', 'n5', 15);
      const both = ctx('pasch', [first, second], { v: pa({ a: card }) });
      expect(cue(first, both)).toEqual({ level: 'small' });
      expect(cue(second, both)).toEqual({ level: 'mid', taunt: true });
    });

    it('meldet ein weiteres Stechen mittel, das letzte überlässt es der Krönung', () => {
      const st = L({ k: 'pastich', d: { a: [6, 6, 5, 1, 2], b: [3, 3, 3, 2, 1] } });
      const end = L({ k: 'paend', p: 'a' });
      // Nach dem Partieende steht pa.s noch im Stand (die Reihenfolge des Ausscheidens)
      const again = { pa: { ...pa({}).pa!, s: { top: ['a', 'b'], ids: ['a', 'b'], d: {} } } } as Partial<View>;
      const c = ctx('pasch', [st, end], { v: { ...again, phase: 'over' } });
      expect(cue(st, c)).toBeNull();
      expect(batch(c)).toEqual([null, 'big']);
      expect(cue(st, ctx('pasch', [st], { v: { ...again, phase: 'play' } }))).toEqual({ level: 'mid' });
    });

    it('meldet Anwürfe klein, wer anfängt mittel mit Spruch, Gleichstand klein', () => {
      const o = L({ k: 'paroll', p: 'a', d: [6, 6, 5, 1, 2], r: 1, o: true });
      expect(cue(o, ctx('pasch', [o]))).toEqual({ level: 'small' });
      const five = L({ k: 'paroll', p: 'a', d: [2, 2, 2, 2, 2], r: 1, o: true });
      expect(cue(five, ctx('pasch', [five]))).toEqual({ level: 'big', taunt: true });
      // Ein Anwurf ohne Gescheites ist kein Pech, es zählt nur die Summe
      expect(paPechOf(L({ k: 'paroll', p: 'a', d: [1, 1, 3, 5, 6], r: 1, o: true }))).toBeNull();
      const first = L({ k: 'paopen', d: { a: [6, 6, 5, 1, 2], b: [1, 1, 2, 3, 4] }, first: 'a' });
      expect(cue(first, ctx('pasch', [first]))).toEqual({ level: 'mid', taunt: true });
      const tie = L({ k: 'paopen', d: { a: [6, 6, 5, 1, 2], b: [6, 6, 5, 2, 1] } });
      expect(cue(tie, ctx('pasch', [tie]))).toEqual({ level: 'small' });
    });

    it('meldet fremde Ansagen klein, die eigene zeigt der Block', () => {
      const other = L({ k: 'pacall', p: 'a', f: 'full' });
      expect(cue(other, ctx('pasch', [other]))).toEqual({ level: 'small' });
      const mine = L({ k: 'pacall', p: ME, f: 'full' });
      expect(cue(mine, ctx('pasch', [mine]))).toBeNull();
    });

    it('findet die Ansage zum Eintrag, aber nicht die aus einem früheren Zug', () => {
      const game = L({ k: 'game', g: 1, game: 'pasch' });
      const call = L({ k: 'pacall', p: 'a', f: 'full' });
      const sc = L({ k: 'pascore', p: 'a', f: 'full', pts: 0 });
      expect(paCalledOf([game, call, sc], sc)).toBe('full');
      const next = L({ k: 'pascore', p: 'b', f: 'n1', pts: 3 });
      expect(paCalledOf([game, call, sc, next], next)).toBeNull();
      // Ohne Ansage im eigenen Zug: nichts, auch wenn vor dem letzten Eintrag eine stand
      const old = L({ k: 'pascore', p: 'a', f: 'n2', pts: 4 });
      expect(paCalledOf([game, call, sc, old], old)).toBeNull();
    });

    it('lässt selten und für alle gleich einen geworfenen Würfel vom Tisch fallen, auch für das Pasch-Stück', () => {
      const R = { drop: true };
      const rolls = Array.from(
        { length: 4000 },
        (_, i) => ({ k: 'paroll', p: 'a', d: [1, 2, 3, 4, 5], r: 2, h: [0, 1], n: i + 1 }) as LogEntry,
      );
      const hits = rolls.map((e) => paDropOf(e, R)).filter((x) => x !== null);
      // Im Schnitt jeder PA_DROP_EVERY-te Wurf, nie ein gehaltener Würfel
      expect(hits.length).toBeGreaterThan(4000 / PA_DROP_EVERY / 1.5);
      expect(hits.length).toBeLessThan((4000 / PA_DROP_EVERY) * 1.5);
      expect(hits.every((i) => i >= 2 && i <= 4)).toBe(true);
      expect(rolls.some((e) => paDropOf(e, { drop: false }) !== null)).toBe(false);
      expect(rolls.some((e) => paDropOf(e, R, true) !== null)).toBe(false);
      expect(paDropOf(L({ k: 'pascore', p: 'a', f: 'full', pts: 25 }), R)).toBeNull();
    });

    it('lässt je Schub höchstens ein großes Fünf-Gleiche zu', () => {
      const a = roll('a', [4, 4, 4, 4, 4]);
      const b = roll('b', [5, 5, 5, 5, 5]);
      expect(batch(ctx('pasch', [a, b]))).toEqual(['big', 'mid']);
    });
  });

  it('macht Treffen auf mich stärker als bei anderen', () => {
    const spy = (n: number) => ({ ...L({ k: 'cbspy', p: 'a', to: ME }), n }) as LogEntry;
    const even = spy(2 * SAY.cbSpyEvery);
    const odd = spy(2 * SAY.cbSpyEvery + 1);
    expect(cue(even, ctx('cabo', [even]))).toEqual({ level: 'mid', taunt: true });
    expect(cue(odd, ctx('cabo', [odd]))).toEqual({ level: 'mid' });
    const tr = L({ k: 'dktransfer', p: 'a', cards: ['H6'], to: ME });
    expect(cue(tr, ctx('durak', [tr]))).toEqual({ level: 'big', taunt: true });
    const toss = L({ k: 'toss', p: 'a', item: 'egg', to: 'b' });
    expect(cue(toss, ctx('schnautz', [toss]))).toBeNull();
  });

  it('meldet das Revanche-Ergebnis nur mit Menschen und mehr als zwei Leuten', () => {
    const e = L({ k: 'rematchend', p: 'b', to: ME, tn: 'Tahna', res: 'lost', c: 1 });
    expect(cue(e, ctx('shithead', [e]))).toEqual({ level: 'big', beat: true });
    const bots = L({ k: 'rematchend', p: 'b', to: 'b', tn: 'Bodo', res: 'lost', c: 1 });
    expect(cue(bots, ctx('shithead', [bots]))).toBeNull();
  });

  it('Mau-Mau: Der Spruch zur Sieben hebt die Stufe nur bei genau zwei Karten', () => {
    const zieht = (cnt: number) => {
      const e = { ...L({ k: 'mmdraw', p: 'b', cnt, must: true }), n: SAY.mmRhyme * 20 };
      return cue(e, ctx('maumau', [e]));
    };
    expect(zieht(2)?.level).toBe('mid');
    expect(zieht(1)?.level).toBe('small');
    expect(zieht(0)?.level).toBe('small');
  });

  it('hält die Schwellen an einer Stelle', () => {
    expect(SAY).toEqual({
      pickupTaunt: 6,
      dkTakeEvery: 3,
      cbSpyEvery: 2,
      bitoTaunt: 6,
      roStuck: 60,
      mmChain: 4,
      buChain: 6,
      buWeg: 4,
      mmRhyme: 5,
      giSatt: 25,
      giFrueh: 10,
      giEvery: 2,
      glEvery: 2,
      burnBig: 10,
    });
  });
});
