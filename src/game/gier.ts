/*
 * Gier: Spiellogik ohne DOM, Netz und KI. Regeln: docs/plans/2026-12-27-gier.md im Swift-Repo (1 bis 14), Karten nur in
 * gier-karten.ts, Typen in gier-typen.ts.
 *
 * VERTRAG
 *
 * Phasen: 'play', zwischen den Runden 'end' (Bereit), dann 'over'. Aus der Partie scheidet niemand aus, `player.out`
 *   bleibt unberührt. Wer aus der Runde raus ist, steht nur in `gi.P`.
 *
 * Nichts Geheimes: Der Stapel steht nirgends, er ist alles, was weder gespielt noch zu sehen ist (giDeck). Welche Karte
 *   kommt, entscheidet erst der Zufall beim Nehmen. Der ganze Stand darf deshalb zu allen.
 *
 * Wer dran ist (st.turn), muss jetzt etwas tun, auch außerhalb des eigenen Zugs. Genau eine Lage, in dieser Reihenfolge:
 *   ask     eine Sonderkarte verteilen: nur gipick
 *   take    Pflichtkarten nehmen: nur gidraw, je Karte einmal
 *   sonst   gidraw oder gistop (mit mindestens einer Karte vor sich, ein Schwein zählt nicht)
 *
 * Zugfolge: Wer dran ist, nimmt am Stück, bis er aufhört, raus ist oder alle sieben hat (User, 28.12.2026). Mit der
 *   Sonderregel `reihum` ist jede Karte ein eigener Zug.
 *
 * Eine Karte kommt (`come`): Zahl neu: liegt. Zahl doppelt: Schwein und Zahl gehen weg, sonst raus. Sieben verschiedene:
 *   fertig mit Bonus, reihum ist damit die ganze Runde vorbei. Bonus: liegt. Schwein: Wer keins hat, behält es, sonst geht es an jemanden ohne. Heim und drei: verteilen,
 *   mitten in Pflichtkarten erst danach. Gibt es nur ein Ziel, wählt niemand.
 *   Fliegt jemand raus, verfallen alle eigenen zurückgelegten Karten, die der anderen bleiben. Wer fertig ist, verteilt
 *   seine noch. Eine Kette von Pflichtkarten läuft erst ganz zu Ende, danach kommt die nächste zurückgelegte Karte.
 *   Weiter geht es immer bei der Person, deren Zug es war, solange sie noch drin ist, reihum bei der nächsten (`after`).
 *
 * Austeilen läuft von selbst und hält nur für eine Wahl oder Pflichtkarten an. Wer vorher nach Hause geschickt wird,
 *   bekommt keine Karte, wer Pflichtkarten hatte, bekommt seine trotzdem.
 *
 * Partieende in fester Reihenfolge wie roEnd: giscore, Plätze, setReign, Zähler, giend, settleDuel, offerRematch.
 *
 * auto (Uhr, Offline): genau eine Entscheidung. Aufhören, sobald eine Zahl daliegt, sonst nehmen, denn ohne Zahl kann
 *   man nicht scheitern. Bei einer Wahl trifft es irgendwen Erlaubtes.
 */
import { rnd } from './cards';
import { DEFAULT_RULES, MAX_SEATS, MIN_SEATS } from './constants';
import { setReign } from './games';
import { GI_ALL, GI_ALL_PTS, GI_BRAKE, GI_THREE, giAll, giKey, giKind } from './gier-karten';
import type { GiAction, GiResult, GiRules, GiSeat, GiState, GiTodo } from './gier-typen';
import type { GameLogic } from './lazy-games';
import { phaseReject, type Reject, rj } from './reject';
import { offerRematch, settleDuel } from './rematch';
import { addLog, countGame, pIdx, startSeats, statsOf } from './state';
import type { ActResult, Rng, State, Table } from './types';

export const giOf = (t: { gi?: GiState | null }): GiState | undefined => t.gi ?? undefined;
export const giRules = (t: Pick<Table, 'rules'>): GiRules => t.rules.gi ?? DEFAULT_RULES.gi;

/** Zahlen vor einer Person, jede steht nur einmal da */
export const giNums = (P: Pick<GiSeat, 'c'>): string[] => P.c.filter((c) => giKind(c).art === 'zahl');

/** Punkte der Runde: Zahlen, verdoppeln, dazuzählen, zuletzt der Bonus für alle sieben */
export function giPts(P: Pick<GiSeat, 'c' | 's'>): number {
  if (P.s === 'bust') return 0;
  let sum = 0;
  let mal = 1;
  let plus = 0;
  for (const c of P.c) {
    const x = giKind(c);
    if (x.art === 'zahl') sum += x.v ?? 0;
    else {
      mal *= x.mal ?? 1;
      plus += x.v ?? 0;
    }
  }
  return sum * mal + plus + (giNums(P).length >= GI_ALL ? GI_ALL_PTS : 0);
}

const laid = (P: GiSeat): string[] => [...P.c, ...(P.pig ? [P.pig] : []), ...(P.bad ? [P.bad] : [])];
/** Sonderkarten, die noch warten, bis sie jemand bekommt */
export const giHeld = (d: GiTodo): string[] => (d.k === 'take' ? d.held : [d.c]);

/** Alle Karten, die gerade zu sehen sind, also weder gespielt noch im Stapel */
export const giSeen = (S: GiState): string[] => [
  ...Object.values(S.P).flatMap(laid),
  ...S.todo.flatMap(giHeld),
  ...(S.ask ? [S.ask.c] : []),
];

/** Was noch im Stapel liegt, in der Reihenfolge der Tabelle. Leer heißt: Beim nächsten Nehmen wird gemischt */
export function giDeck(S: GiState, R: GiRules): string[] {
  const weg = new Set([...S.used, ...giSeen(S)]);
  return giAll(R.plain).filter((c) => !weg.has(c));
}

const inIds = (st: Pick<Table, 'players'>, S: GiState): string[] =>
  st.players.map((p) => p.id).filter((id) => S.P[id]?.s === 'in');

/** Wer die Sonderkarte `c` von `p` bekommen kann */
export function giTargets(t: Pick<Table, 'players'>, S: GiState, p: string, c: string): string[] {
  const ids = inIds(t, S);
  return giKind(c).tut === 'schwein' ? ids.filter((id) => id !== p && !S.P[id].pig) : ids;
}

/** Nimmt die Person am Zug gerade Pflichtkarten? */
export const giMust = (S: GiState): Extract<GiTodo, { k: 'take' }> | null =>
  !S.ask && S.todo[0]?.k === 'take' ? S.todo[0] : null;

export function giWhyNot(t: Table, pid: string, a: GiAction): Reject | null {
  const ph = phaseReject(t);
  if (ph) return ph;
  const S = giOf(t);
  if (!S) return rj('any.unknown');
  if (a.t !== undefined && a.t !== S.t) return rj('gi.stale');
  const now = t.players[t.turn]?.id;
  const P = S.P[pid];
  // Wer fertig ist und noch verteilt, ist trotzdem dran
  if (now !== pid && P && P.s !== 'in') return rj(P.s === 'bust' ? 'gi.toast' : 'gi.full');
  if (now !== pid) return now ? rj('any.notYourTurn', { p: now }) : rj('any.notYourTurn');
  switch (a.type) {
    case 'gipick':
      if (!S.ask) return rj('gi.noPick');
      if (S.ask.to.includes(a.to)) return null;
      if (S.P[a.to]?.s !== 'in') return rj('gi.notIn', { p: a.to });
      return a.to === pid ? rj('gi.selfPig') : rj('gi.hasPig', { p: a.to });
    case 'gidraw':
      return S.ask ? rj('gi.pickFirst') : null;
    case 'gistop':
      if (S.ask) return rj('gi.pickFirst');
      if (giMust(S)) return rj('gi.serving');
      return P.c.length ? null : rj(P.pig ? 'gi.onlyPig' : 'gi.empty');
    default:
      return rj('any.unknown');
  }
}

function begin(st: State, rng: Rng | undefined, keepOffline: boolean): ActResult {
  const keep = startSeats(st, keepOffline);
  if (keep.length < MIN_SEATS) return rj('seat.tooFew', { min: MIN_SEATS });
  if (keep.length > MAX_SEATS.gier) return rj('seat.tooMany', { max: MAX_SEATS.gier, g: 'gier' });
  st.players = keep;
  st.players.forEach((p) => {
    p.out = false;
    p.ready = false;
    p.place = 0;
  });
  st.games++;
  st.round = 0;
  st.winner = null;
  st.result = null;
  st.last = null;
  addLog(st, { k: 'game', g: st.games, game: 'gier' });
  const ids = keep.map((p) => p.id);
  const sum = Object.fromEntries(ids.map((id) => [id, 0]));
  const S: GiState = { r: 0, t: 0, start: '', P: {}, used: [], deal: [], todo: [], after: '', sum };
  st.gi = S;
  round(st, S, ids[Math.floor(rnd(rng) * ids.length)], rng);
  return null;
}

function nextRound(st: State, rng?: Rng): void {
  const S = giOf(st);
  if (!S || st.phase !== 'end') return;
  st.players.forEach((p) => (p.ready = false));
  const ids = st.players.map((p) => p.id).filter((id) => id in S.sum);
  round(st, S, ids[(ids.indexOf(S.start) + 1) % ids.length], rng);
}

/** Neue Runde: Was lag, ist gespielt. Der Stapel läuft weiter */
function round(st: State, S: GiState, start: string, rng?: Rng): void {
  S.used.push(...Object.values(S.P).flatMap(laid));
  const ids = st.players.map((p) => p.id).filter((id) => id in S.sum);
  const i = ids.indexOf(start);
  S.P = Object.fromEntries(ids.map((id) => [id, { c: [], s: 'in' }]));
  S.deal = [...ids.slice(i), ...ids.slice(0, i)];
  S.todo = [];
  S.dran = [];
  S.start = start;
  // Nach dem Austeilen sucht `turnTo` ab hier die nächste Person, also beginnt `start`
  S.after = S.deal[S.deal.length - 1];
  S.r++;
  S.t++;
  delete S.ask;
  delete S.res;
  st.phase = 'play';
  st.round = S.r;
  addLog(st, { k: 'giround', r: S.r, start });
  run(st, S, rng);
}

/** Weiter, bis jemand etwas entscheiden muss oder die Runde vorbei ist */
function run(st: State, S: GiState, rng?: Rng): void {
  while (st.phase === 'play' && !S.ask) {
    const d = S.todo[0];
    if (d?.k === 'take') {
      if (d.left) return turnTo(st, d.p);
      S.todo.splice(0, 1, ...d.held.map((c): GiTodo => ({ k: 'give', p: d.p, c })));
    } else if (d) {
      S.todo.shift();
      give(st, S, d.p, d.c);
    } else if (S.deal.length) {
      const id = S.deal.shift()!;
      if (S.P[id].s === 'in') take(st, S, id, { deal: true }, rng);
    } else {
      const ids = st.players.map((p) => p.id);
      const i = ids.indexOf(S.after);
      const next = [...ids.slice(i + 1), ...ids.slice(0, i + 1)].find((id) => S.P[id]?.s === 'in');
      return next ? turnTo(st, next) : score(st, S);
    }
  }
}

const turnTo = (st: State, id: string): void => void (st.turn = pIdx(st, id));

const before = (st: State, id: string): string => st.players.at(pIdx(st, id) - 1)!.id;

/** Die Sonderkarte `c` von `p` verteilen: fragen, von selbst oder gar nicht */
function give(st: State, S: GiState, p: string, c: string): void {
  const to = giTargets(st, S, p, c);
  if (to.length > 1) {
    S.ask = { c, to };
    return turnTo(st, p);
  }
  if (to.length) return effect(st, S, p, c, to[0], true);
  S.used.push(c);
  addLog(st, { k: 'gilost', p, c });
}

function effect(st: State, S: GiState, p: string, c: string, to: string, only = false): void {
  const tut = giKind(c).tut!;
  addLog(st, {
    ...{ k: 'gigive' as const, p, c, to },
    ...(only ? { only: true as const } : {}),
    ...(tut === 'heim' && p !== to && !S.dran?.includes(to) ? { vor: true as const } : {}),
  });
  if (tut === 'schwein') {
    S.P[to].pig = c;
    return;
  }
  S.used.push(c);
  if (tut === 'heim') S.P[to].s = 'done';
  else S.todo.unshift({ k: 'take', p: to, by: p, left: GI_THREE, held: [] });
}

/** Die nächste Karte, null: Es gibt keine mehr */
function next(st: State, S: GiState, rng?: Rng): string | null {
  const R = giRules(st);
  let deck = giDeck(S, R);
  if (!deck.length && S.used.length) {
    addLog(st, { k: 'gimix', cnt: S.used.length });
    S.used = [];
    deck = giDeck(S, R);
  }
  return deck.length ? deck[Math.floor(rnd(rng) * deck.length)] : null;
}

/** `p` bekommt eine Karte. Ist gar keine mehr da, hören alle auf */
function take(st: State, S: GiState, p: string, how: { deal?: true; by?: string }, rng?: Rng): void {
  const c = next(st, S, rng);
  if (!c) {
    addLog(st, { k: 'gidry' });
    for (const id of inIds(st, S)) S.P[id].s = 'done';
    return clear(S);
  }
  addLog(st, { k: 'gicard', p, c, ...how });
  come(st, S, p, c, how.by);
}

function come(st: State, S: GiState, p: string, c: string, by?: string): void {
  const P = S.P[p];
  const x = giKind(c);
  const must = giMust(S);
  switch (x.art) {
    case 'bonus':
      P.c.push(c);
      return;
    case 'zahl':
      if (!P.c.some((y) => giKey(y) === x.k)) {
        P.c.push(c);
        if (giNums(P).length < GI_ALL) return;
        S.all = p;
        const end = giRules(st).reihum;
        addLog(st, { k: 'giall', p, ...(end ? { end: true as const } : {}) });
        if (end) {
          clear(S);
          return score(st, S);
        }
        P.s = 'done';
        // Der Rest vom Nachschlag entfällt, was sie zurückgelegt hat, verteilt sie noch
        if (must) must.left = 0;
        return;
      }
      if (P.pig) {
        addLog(st, { k: 'gisave', p, c, pig: P.pig });
        S.used.push(c, P.pig);
        delete P.pig;
        return;
      }
      P.s = 'bust';
      P.bad = c;
      addLog(st, { k: 'gibust', p, c, ...(by ? { by } : {}) });
      // Raus heißt: Auch was die Person schon vorher zurückgelegt hatte, verfällt. Was anderen gehört, bleibt
      S.used.push(...S.todo.filter((d) => d.p === p).flatMap(giHeld));
      S.todo = S.todo.filter((d) => d.p !== p);
      return;
    case 'aktion':
      if (x.tut === 'schwein' && !P.pig) P.pig = c;
      else if (must && x.tut !== 'schwein') must.held.push(c);
      else give(st, S, p, c);
      return;
  }
}

/** Alles Offene verfällt */
function clear(S: GiState): void {
  S.used.push(...S.todo.flatMap(giHeld), ...(S.ask ? [S.ask.c] : []));
  S.todo = [];
  S.deal = [];
  delete S.ask;
}

const own = (S: GiState, id: string): void => {
  if (!S.dran?.includes(id)) S.dran = [...(S.dran ?? []), id];
};

function move(st: State, pid: string, _pi: number, act: unknown, rng?: Rng): ActResult {
  const a = act as GiAction;
  const why = giWhyNot(st, pid, a);
  if (why) return why;
  const S = giOf(st)!;
  S.t++;
  switch (a.type) {
    case 'gipick': {
      const { c } = S.ask!;
      delete S.ask;
      effect(st, S, pid, c, a.to);
      break;
    }
    case 'gistop':
      S.P[pid].s = 'done';
      own(S, pid);
      S.after = pid;
      addLog(st, { k: 'gistop', p: pid, pts: giPts(S.P[pid]) });
      break;
    case 'gidraw': {
      const must = giMust(S);
      if (must) must.left--;
      else {
        own(S, pid);
        S.after = giRules(st).reihum ? pid : before(st, pid);
      }
      take(st, S, pid, must ? { by: must.by } : {}, rng);
    }
  }
  run(st, S, rng);
  return null;
}

function score(st: State, S: GiState): void {
  const { all } = S;
  delete S.all;
  const pts = Object.fromEntries(Object.entries(S.P).map(([id, P]) => [id, giPts(P)]));
  for (const id of Object.keys(pts)) S.sum[id] += pts[id];
  const res: GiResult = { pts, ...(all ? { all } : {}) };
  S.res = res;
  addLog(st, { k: 'giscore', r: S.r, ...res, sum: { ...S.sum } });
  st.turn = -1;
  st.players.forEach((p) => (p.ready = false));
  const max = Math.max(...Object.values(S.sum));
  const vorn = Object.values(S.sum).filter((n) => n === max).length;
  if ((max >= giRules(st).goal && vorn === 1) || S.r >= GI_BRAKE) end(st, S);
  else st.phase = 'end';
}

function end(st: State, S: GiState): void {
  st.phase = 'over';
  const ids = st.players.map((p) => p.id).filter((id) => id in S.sum);
  const all = ids.map((id) => S.sum[id]);
  const mit = (n: number): string[] => ids.filter((id) => S.sum[id] === n);
  const first = mit(Math.max(...all));
  const winner = first.length === 1 ? first[0] : null;
  // Den Titel für den letzten Platz gibt es nur allein. Haben alle gleich viel, ist niemand hinten
  const last = first.length === ids.length ? [] : mit(Math.min(...all));
  const loser = last.length === 1 ? last[0] : null;
  const old = st.reigns?.gier?.win ?? null;
  st.winner = winner;
  for (const p of st.players) {
    if (!(p.id in S.sum)) continue;
    p.place = 1 + all.filter((n) => n > S.sum[p.id]).length;
    if (p.id === winner) p.wins = (p.wins || 0) + 1;
  }
  setReign(st, 'gier', winner ?? (old && last.includes(old) ? null : old), loser);
  countGame(st, 'gier', winner, loser ? [loser] : []);
  for (const p of st.players) {
    if (!p.place || p.late) continue;
    const ps = statsOf(p, 'gier');
    ps.places = (ps.places ?? 0) + p.place;
    if (p.id === loser) ps.lost = (ps.lost ?? 0) + 1;
  }
  addLog(st, {
    k: 'giend',
    ...(loser ? { p: loser } : {}),
    ...(winner ? { w: winner, ...(old === winner ? { again: true as const } : {}) } : {}),
  });
  settleDuel(st);
  offerRematch(st, last);
}

function auto(st: State, pid: string, rng?: Rng): ActResult {
  const S = giOf(st);
  if (!S || st.players[st.turn]?.id !== pid) return rj('any.notYourTurn');
  if (S.ask) {
    // Nie gegen die Person, deren Zeit ablief, außer es ist sonst niemand da
    const others = S.ask.to.filter((id) => id !== pid);
    const to = others.length ? others : S.ask.to;
    return move(st, pid, 0, { type: 'gipick', to: to[Math.floor(rnd(rng) * to.length)] }, rng);
  }
  const stop = !giMust(S) && giNums(S.P[pid]).length > 0;
  return move(st, pid, 0, { type: stop ? 'gistop' : 'gidraw' }, rng);
}

export const giLogic: GameLogic = {
  begin,
  nextRound,
  move,
  auto,
  waiting: (t) => (t.phase === 'play' && giOf(t) && t.players[t.turn] ? [t.players[t.turn].id] : []),
  live: (t) => t.players.filter((p) => p.id in (giOf(t)?.sum ?? {})),
  pts: (t, id) => {
    const S = giOf(t);
    if (!S || !(id in S.sum)) return 0;
    // Am Rundenende stecken die Karten schon in der Summe
    return S.sum[id] + (t.phase === 'play' ? giPts(S.P[id]) : 0);
  },
};
