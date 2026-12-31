/*
 * Klingelstreich (Kennung `glocke`): Spiellogik ohne DOM, Netz, KI und Uhr. Regeln und Rechnungen: docs/spiele/glocke-recherche.md im Swift-Repo.
 *
 * VERTRAG
 *
 * Reihum dreht jemand eine Karte um (glFlip), sie deckt die eigene vorige zu. Liegen offen genau fünf gleiche Motive,
 *   hauen alle. Wer zuerst war, entscheidet nicht diese Datei: Das Urteil (GlVerdict) kommt aus glocke-zeit.ts und wird
 *   hier nur vollzogen (glJudge). Falsch gehauen heißt glFalse.
 *
 * Nichts Geheimes: Verdeckte Karten sind nur gezählt. Welche als Nächstes kommt, entscheidet der Zufall beim Umdrehen aus
 *   allen, die nicht offen liegen. Der ganze Stand darf deshalb zu allen. Geheim bleibt nur, dass schon jemand gehauen
 *   hat, und das steht nicht hier (GlRace).
 *
 * Bilder: `t` steigt mit jeder Änderung an den offenen Karten. Ein Schlag gilt für das Bild am eigenen Handy
 *   (glCheck). Eine Fünf, die mehrere Karten übersteht, zählt ab ihrem ersten Bild.
 *
 * Gleichzeitig: Alle offenen Stapel wandern in die Mitte (`pot`), dabei scheidet niemand aus. Der nächste Haufen holt sie
 *   mit.
 *
 * Raus ist, wer ohne verdeckte und offene Karten dasteht, wenn jemand anders den Haufen bekommt, oder wer ohne verdeckte
 *   Karte falsch haut. Was so jemand offen liegen hat, bleibt liegen und zählt weiter.
 *
 * Schluss: nach `hauls` Haufen. Sind bei mehr als zweien am Start nur noch zwei dabei, kommt ein letzter Haufen, haut dort
 *   jemand falsch, bekommt ihn das Gegenüber. Es gewinnt, wer die meisten Karten hat (glPlaces).
 */
import { rnd } from './cards';
import { DEFAULT_RULES, MAX_SEATS, MIN_SEATS } from './constants';
import { setReign } from './games';
import type { GlClaim, GlLog, GlRules, GlState, GlVerdict } from './glocke-typen';
import type { GameLogic } from './lazy-games';
import { phaseReject, rj } from './reject';
import { offerRematch, settleDuel } from './rematch';
import { addLog, countGame, pIdx, startSeats, statsOf } from './state';
import type { ActResult, Action, LogEntry, Rng, State, Table } from './types';

export const GL_FIVE = 5;
/** Vier Motive, welche das sind, entscheidet die Oberfläche */
export const GL_SORTS = ['a', 'b', 'c', 'd'] as const;
/** Je Motiv vier Einer, vier Zweier, drei Dreier, zwei Vierer und ein Fünfer */
const EACH = [4, 4, 3, 2, 1];
/** Karte `a31`: Motiv a, drei Stück, die erste davon */
export const GL_ALL: readonly string[] = GL_SORTS.flatMap((s) =>
  EACH.flatMap((k, i) => Array.from({ length: k }, (_, j) => `${s}${i + 1}${j + 1}`)),
);
/** Notbremse: So viele Karten, dann endet die Partie nach Stand */
export const GL_BRAKE = 900;

/**
 * Tür des Gastgebers (src/net/glocke.ts): Solange er noch auf ein Urteil wartet oder Karten fliegen, dreht niemand um. In
 * Tests und Simulation offen
 */
export const GL_GATE: { shut: (() => boolean) | null } = { shut: null };

export const glRules = (t: Pick<Table, 'rules'>): GlRules => t.rules.gl ?? DEFAULT_RULES.gl;

export const glKind = (c: string): { s: string; n: number } => ({ s: c[0], n: Number(c[1]) });

/** Wie viele von jedem Motiv offen zu sehen sind */
export function glSum(S: Pick<GlState, 'P'>): Record<string, number> {
  const sum: Record<string, number> = {};
  for (const { o } of Object.values(S.P)) {
    const c = o.at(-1);
    if (c) sum[c[0]] = (sum[c[0]] ?? 0) + glKind(c).n;
  }
  return sum;
}

export const glFive = (S: Pick<GlState, 'P'>): boolean => Object.values(glSum(S)).includes(GL_FIVE);
export const glIn = (S: GlState): string[] => S.ids.filter((id) => !S.P[id].out);

/**
 * Die Karte, die mit dem gezeigten Bild umgedreht wurde. Nur aus dieser Partie: `t` zählt je Partie neu ab 1, im
 * Verlauf stehen aber auch die Karten der vorigen
 */
export function glNew(v: Pick<State, 'gl' | 'log'>): Extract<LogEntry, { k: 'glcard' }> | undefined {
  const e = [...v.log].reverse().find((x) => x.k === 'glcard' || x.k === 'game');
  return e?.k === 'glcard' && e.t === v.gl?.t ? e : undefined;
}

/** Der nächste Haufen ist der letzte */
export const glLast = (S: GlState, R: GlRules): boolean =>
  S.won >= R.hauls - 1 || (S.ids.length > 2 && glIn(S).length === 2);

/** Die offenen Karten haben sich geändert */
function show(S: GlState): void {
  S.t++;
  S.bad = [];
  if (glFive(S)) S.five ??= S.t;
  else if (S.five) {
    S.was = S.five;
    delete S.five;
  }
}

export function glStart(ids: readonly string[], start: string): GlState {
  const i = Math.max(0, ids.indexOf(start));
  // Die Karten, die beim Teilen übrig bleiben, bekommen die Letzten am Zug
  const zug = [...ids.slice(i), ...ids.slice(0, i)].reverse();
  const n = Math.floor(GL_ALL.length / ids.length);
  const P = Object.fromEntries(zug.map((id, k) => [id, { n: n + (k < GL_ALL.length % ids.length ? 1 : 0), o: [] }]));
  return { t: 1, ab: 1, ids: [...ids], turn: ids[i], P, pot: [], won: 0, bad: [], cnt: 0 };
}

/**
 * Nach `id` ist dran, wer noch verdeckte Karten hat. Hat niemand welche, werden gleich alle Stapel umgedreht, also wer
 * offene hat, sonst käme danach keine Karte und ein Schlag auf den leeren Tisch kostete etwas
 */
function pass(S: GlState, id: string): void {
  const i = S.ids.indexOf(id);
  const kreis = [...S.ids.slice(i + 1), ...S.ids.slice(0, i + 1)].filter((x) => !S.P[x].out);
  S.turn = kreis.find((x) => S.P[x].n) ?? kreis.find((x) => S.P[x].o.length) ?? kreis[0];
}

/** Niemand hat mehr verdeckte Karten: offene Stapel umdrehen. Liegt alles in der Mitte, wird das neu verteilt */
function again(S: GlState, log: GlLog[]): void {
  const da = glIn(S);
  for (const id of S.ids) {
    const P = S.P[id];
    if (P.out) S.pot.push(...P.o);
    else P.n = P.o.length;
    P.o = [];
  }
  if (da.every((id) => !S.P[id].n)) {
    S.pot.forEach((_, k) => S.P[da[k % da.length]].n++);
    S.pot = [];
  }
  log.push({ k: 'glre' });
  show(S);
}

/** Eine Karte umdrehen, `id` ist am Zug */
export function glFlip(S: GlState, id: string, rng?: Rng): GlLog[] {
  const log: GlLog[] = [];
  const P = S.P[id];
  if (!P.n) again(S, log);
  if (P.n) {
    const offen = new Set([...S.pot, ...Object.values(S.P).flatMap((x) => x.o)]);
    const rest = GL_ALL.filter((c) => !offen.has(c));
    const c = rest[Math.floor(rnd(rng) * rest.length)];
    P.n--;
    P.o.push(c);
    S.cnt++;
    show(S);
    log.push({ k: 'glcard', p: id, c, t: S.t });
  }
  pass(S, id);
  if (S.cnt >= GL_BRAKE) {
    S.over = true;
    log.push({ k: 'glstop', cnt: S.cnt });
  }
  return log;
}

/**
 * Was ein Schlag auf dieses Bild wert ist. `late` kostet nichts: Das Rennen war schon entschieden. Auch der leere Tisch
 * nach dem Urteil (`ab`), denn wer einen Moment zu spät kommt, meint ihn, selbst wenn dort gerade die nächste Karte liegt.
 */
export function glCheck(S: GlState, id: string, h: Pick<GlClaim, 'bild'>): 'five' | 'false' | 'late' {
  if (S.over || !S.P[id] || S.P[id].out || h.bild <= S.ab) return 'late';
  if (h.bild === S.five || h.bild === S.was) return 'five';
  return S.bad.includes(id) ? 'late' : 'false';
}

/** Der ganze Haufen: alle offenen Stapel und die Mitte */
function sweep(S: GlState): number {
  const cnt = S.pot.length + Object.values(S.P).reduce((s, P) => s + P.o.length, 0);
  for (const P of Object.values(S.P)) P.o = [];
  S.pot = [];
  return cnt;
}

function out(S: GlState, id: string, log: GlLog[]): void {
  S.P[id].out = 1 + S.ids.filter((x) => S.P[x].out).length;
  log.push({ k: 'glout', p: id });
}

/** Nach einem Urteil: neues Bild, alte Schläge gelten nicht mehr */
function fresh(S: GlState): void {
  delete S.five;
  delete S.was;
  show(S);
  S.ab = S.t;
}

function haul(S: GlState, R: GlRules, id: string, log: GlLog[]): void {
  const vorher = glLast(S, R);
  S.P[id].n += sweep(S);
  S.won++;
  for (const x of glIn(S)) if (!S.P[x].n) out(S, x, log);
  fresh(S);
  S.turn = id;
  if (vorher || glIn(S).length < 2) S.over = true;
  else if (glLast(S, R)) log.push({ k: 'gllast' });
}

/** Das Urteil über die liegende oder gerade zugedeckte Fünf vollziehen */
export function glJudge(S: GlState, R: GlRules, v: GlVerdict): GlLog[] {
  const log: GlLog[] = [];
  if ('tie' in v) {
    const von = S.turn;
    for (const P of Object.values(S.P)) {
      S.pot.push(...P.o);
      P.o = [];
    }
    log.push({ k: 'gltie', ps: v.tie, cnt: S.pot.length, ms: v.ms });
    fresh(S);
    // Wer an der Reihe war, bleibt es, solange noch verdeckte Karten da sind
    if (!S.P[von].n) pass(S, von);
    return log;
  }
  const pot = S.pot.length;
  const cnt = pot + Object.values(S.P).reduce((s, P) => s + P.o.length, 0);
  log.push({
    ...{ k: 'glwin', p: v.win, cnt, ms: v.ms },
    ...(v.lead === undefined ? {} : { lead: v.lead }),
    ...(pot ? { pot } : {}),
    ...(S.P[v.win].n ? {} : { bare: true as const }),
  });
  haul(S, R, v.win, log);
  return log;
}

/** Falsch gehauen: allen anderen eine verdeckte Karte, solange welche da sind */
export function glFalse(S: GlState, R: GlRules, id: string): GlLog[] {
  const P = S.P[id];
  const da = glIn(S);
  const log: GlLog[] = [];
  S.bad.push(id);
  if (da.length === 2 && glLast(S, R)) {
    const to = da.find((x) => x !== id)!;
    const cnt = sweep(S);
    S.P[to].n += cnt;
    S.won++;
    log.push({ k: 'glfalse', p: id, who: [to], cnt });
    if (!P.n) out(S, id, log);
    fresh(S);
    S.over = true;
    return log;
  }
  const i = S.ids.indexOf(id);
  const who = [...S.ids.slice(i + 1), ...S.ids.slice(0, i)].filter((x) => !S.P[x].out).slice(0, P.n);
  for (const x of who) S.P[x].n++;
  log.push({ k: 'glfalse', p: id, who });
  const leer = !P.n;
  P.n -= who.length;
  if (leer || (!P.n && !P.o.length && !S.pot.length)) {
    out(S, id, log);
    if (glIn(S).length < 2) S.over = true;
    else if (glLast(S, R)) log.push({ k: 'gllast' });
  }
  if (P.out || !P.n) if (S.turn === id) pass(S, id);
  return log;
}

/** Karten einer Person, verdeckt und offen */
export const glCards = (S: GlState, id: string): number => S.P[id].n + S.P[id].o.length;

/** Platz je Person: Wer noch dabei ist, nach Karten, dahinter die Ausgeschiedenen, zuletzt Gegangene zuerst */
export function glPlaces(S: GlState): Record<string, number> {
  const wert = (id: string): number => (S.P[id].out ? S.P[id].out! - 100 : glCards(S, id));
  return Object.fromEntries(S.ids.map((id) => [id, 1 + S.ids.filter((x) => wert(x) > wert(id)).length]));
}

// --- Am Tisch ---

/** Wer am Zug ist und wer raus ist, steht auch an den Plätzen, der Rahmen liest es dort */
function seat(st: State, S: GlState): void {
  st.turn = S.over ? -1 : pIdx(st, S.turn);
  for (const p of st.players) p.out = !!S.P[p.id]?.out;
}

function done(st: State, S: GlState, log: GlLog[]): ActResult {
  for (const e of log) addLog(st, e);
  if (S.over) end(st, S);
  else seat(st, S);
  return null;
}

function begin(st: State, rng: Rng | undefined, keepOffline: boolean): ActResult {
  const keep = startSeats(st, keepOffline);
  if (keep.length < MIN_SEATS) return rj('seat.tooFew', { min: MIN_SEATS });
  if (keep.length > MAX_SEATS.glocke) return rj('seat.tooMany', { max: MAX_SEATS.glocke, g: 'glocke' });
  st.players = keep;
  st.players.forEach((p) => {
    p.place = 0;
    p.ready = false;
  });
  st.games = (st.games || 0) + 1;
  st.round = 1;
  st.winner = null;
  st.result = null;
  st.last = null;
  st.phase = 'play';
  addLog(st, { k: 'game', g: st.games, game: 'glocke' });
  const ids = keep.map((p) => p.id);
  st.gl = glStart(ids, ids[Math.floor(rnd(rng) * ids.length)]);
  seat(st, st.gl);
  return null;
}

/** Auch vom Platz des Gastgebers kommt nur, was am Tisch stimmen kann */
const okVerdict = (S: GlState, v: GlVerdict | undefined): v is GlVerdict => {
  const ids = !v ? [] : 'tie' in v ? v.tie : [v.win];
  return Array.isArray(ids) && ids.length > 0 && ids.every((id) => S.P[id] && !S.P[id].out) && Number.isFinite(v?.ms);
};

function move(st: State, pid: string, _pi: number, a: Action, rng?: Rng): ActResult {
  const S = st.gl;
  const ph = phaseReject(st);
  if (ph) return ph;
  if (!S || !(pid in S.P)) return rj('any.unknown');
  const R = glRules(st);
  switch (a.type) {
    case 'gljudge':
      if (pid !== st.host) return rj('any.hostOnly');
      return (S.five ?? S.was) !== undefined && okVerdict(S, a.v) ? done(st, S, glJudge(S, R, a.v)) : rj('gl.stale');
    case 'glhit':
      if (S.P[pid].out) return rj('gl.out');
      return glCheck(S, pid, a) === 'false' ? done(st, S, glFalse(S, R, pid)) : rj('gl.stale');
    case 'glflip':
      if (S.P[pid].out) return rj('gl.out');
      if (S.turn !== pid) return rj('any.notYourTurn', { p: S.turn });
      return GL_GATE.shut?.() ? rj('gl.stale') : done(st, S, glFlip(S, pid, rng));
    default:
      return rj('any.unknown');
  }
}

function end(st: State, S: GlState): void {
  st.phase = 'over';
  st.turn = -1;
  const place = glPlaces(S);
  const da = st.players.filter((p) => p.id in place);
  const max = Math.max(...da.map((p) => place[p.id]));
  const first = da.filter((p) => place[p.id] === 1).map((p) => p.id);
  const last = max === 1 ? [] : da.filter((p) => place[p.id] === max).map((p) => p.id);
  const winner = first.length === 1 ? first[0] : null;
  const loser = last.length === 1 ? last[0] : null;
  const old = st.reigns?.glocke?.win ?? null;
  st.winner = winner;
  for (const p of da) {
    p.out = false;
    p.place = place[p.id];
    if (p.id === winner) p.wins = (p.wins || 0) + 1;
  }
  setReign(st, 'glocke', winner ?? (old && last.includes(old) ? null : old), loser);
  countGame(st, 'glocke', winner, loser ? [loser] : []);
  for (const p of da) {
    if (p.late) continue;
    const ps = statsOf(p, 'glocke');
    ps.places = (ps.places ?? 0) + (p.place ?? 0);
    if (p.id === loser) ps.lost = (ps.lost ?? 0) + 1;
  }
  addLog(st, {
    k: 'glend',
    ...(loser ? { p: loser } : {}),
    ...(winner ? { w: winner, ...(old === winner ? { again: true as const } : {}) } : {}),
  });
  settleDuel(st);
  offerRematch(st, last);
}

export const glLogic: GameLogic = {
  begin,
  nextRound: () => undefined,
  move,
  // Umdrehen ist der einzige Zug, den jemand anders übernehmen kann. Gehauen wird nie für jemanden
  auto: (st, pid, rng) => move(st, pid, 0, { type: 'glflip' }, rng),
  waiting: (t) => (t.phase === 'play' && t.gl ? [t.gl.turn] : []),
  live: (t) => t.players.filter((p) => t.gl?.P[p.id] && !t.gl.P[p.id].out),
  pts: (t, id) => (t.gl && id in t.gl.P ? (t.gl.P[id].out ? t.gl.P[id].out! - 100 : glCards(t.gl, id)) : 0),
};
