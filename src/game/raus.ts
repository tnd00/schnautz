/*
 * Rausschmiss: Spiellogik ohne DOM, Netz und KI. Der Vertrag steht oben in raus-typen.ts, die Regeln 1 bis 16 in
 * docs/spiele/laufspiel/plan.md im Swift-Repo. Der Zufall wird genau einmal je Wurf gefragt und einmal beim Start.
 */
import { rnd } from './cards';
import { DEFAULT_RULES, MAX_SEATS, MIN_SEATS } from './constants';
import { setReign } from './games';
import type { GameLogic } from './lazy-games';
import type { RaAction, RaHit, RaMove, RaRules, RaState } from './raus-typen';
import { phaseReject, type Reject, rj } from './reject';
import { offerRematch, settleDuel } from './rematch';
import { addLog, countGame, pIdx, startSeats, statsOf } from './state';
import type { ActResult, PaFling, Rng, State, Table } from './types';

/** Felder je Abschnitt nach Zahl der Leute (Regel 2) */
export const RA_LEN: Readonly<Record<number, number>> = { 2: 16, 3: 12, 4: 10, 5: 8, 6: 7, 7: 6, 8: 6 };
/** Bis zu so vielen Leuten läuft jede Figur ganz herum, darüber liegt das Ziel gegenüber */
export const RA_FULL = 4;
/** Regel 15: Nach so vielen Runden wird gezählt */
export const RA_BRAKE = 200;
/** Regel 9: So viele Würfe hat, wer nichts zum Ziehen hat */
export const RA_TRIES = 3;

export const raOf = (t: { ra?: RaState | null }): RaState | undefined => t.ra ?? undefined;

/** Die geltenden Regeln. Um Coins ist Rauswerfen immer Pflicht, sonst machen zwei Freunde Gewinn (Plan, „Um Coins“) */
export function raRules(t: Pick<Table, 'rules'>): RaRules {
  const r = t.rules.ra ?? DEFAULT_RULES.ra;
  return t.rules.stake ? { ...r, zwang: true } : r;
}

/** Weg bis zum ersten Zielfeld */
export const raWeg = (n: number): number => RA_LEN[n] * (n > RA_FULL ? Math.ceil(n / 2) : n);

/** Runde ab 1: Jede Person kommt je Runde einmal dran */
export const raRunde = (S: RaState): number => 1 + Math.floor(S.z / S.ids.length);

/** Feld im Ring für die Stelle `x` einer Figur von `id`. 0 ist das Tor der ersten Person in `ids`, -1 heißt nicht auf dem Ring */
export const raFeld = (S: RaState, id: string, x: number): number =>
  x < 0 || x >= S.W ? -1 : (S.ids.indexOf(id) * S.L + x) % (S.ids.length * S.L);

/** Wer auf diesem Feld des Rings steht. Dort steht immer höchstens eine Figur */
export function raAuf(S: RaState, feld: number): { id: string; j: number } | null {
  if (feld < 0) return null;
  for (const id of S.ids) {
    const j = S.P[id].findIndex((x) => raFeld(S, id, x) === feld);
    if (j >= 0) return { id, j };
  }
  return null;
}

/** Gelaufene Felder aller Figuren, wartende zählen null (Regel 12) */
export const raSchritte = (S: RaState, id: string): number => S.P[id].reduce((a, x) => a + Math.max(0, x), 0);
/** Figuren im Ziel */
export const raDaheim = (S: RaState, id: string): number => S.P[id].filter((x) => x >= S.W).length;
/** Regel 12 in einer Zahl: zuerst die Felder, bei gleich vielen die Figuren im Ziel (höchstens vier) */
export const raStand = (S: RaState, id: string): number => raSchritte(S, id) * 10 + raDaheim(S, id);

/** Kommt Figur `i` mit `d` überhaupt hin? Noch ohne die Pflichten */
function reach(S: RaState, R: RaRules, id: string, i: number, d: number): RaMove | Reject {
  const P = S.P[id];
  const v = P[i];
  if (v < 0 && d !== 6) return rj('ra.six');
  if (v < 0 && P.includes(0)) return rj('ra.gate');
  const z = v < 0 ? 0 : v + d;
  if (z >= S.W + P.length) return rj('ra.far');
  if (P.includes(z)) return rj('ra.own');
  if (R.haus && P.some((x) => x >= S.W && x > v && x < z)) return rj('ra.jump');
  const da = raAuf(S, raFeld(S, id, z));
  return da ? { i, v, z, to: da.id, j: da.j } : { i, v, z };
}

const isMove = (x: RaMove | Reject): x is RaMove => 'z' in x;

/** Alle Züge mit `d`, die nach den Pflichten übrig sind. Von mehreren wartenden Figuren steht nur die erste da */
export function raMoves(S: RaState, R: RaRules, id: string, d: number): RaMove[] {
  const P = S.P[id];
  const all = P.map((_, i) => reach(S, R, id, i, d)).filter(isMove);
  if (P.includes(-1)) {
    // Regel 7: Mit einer Sechs zuerst die wartende. Regel 8: sonst zuerst das Tor räumen
    const raus = all.find((m) => m.v < 0);
    if (raus) return [raus];
    const tor = all.filter((m) => m.v === 0);
    if (tor.length) return tor;
  }
  const hits = R.zwang ? all.filter((m) => m.to) : [];
  return hits.length ? hits : all;
}

/** Warum Figur `i` mit dem Wurf, der daliegt, nicht ziehen darf. null: Sie darf */
function figWhyNot(S: RaState, R: RaRules, id: string, i: number): Reject | null {
  const P = S.P[id];
  if (!Number.isInteger(i) || i < 0 || i >= P.length) return rj('ra.fig');
  const m = reach(S, R, id, i, S.d);
  if (!isMove(m)) return m;
  const ok = raMoves(S, R, id, S.d);
  if (ok.some((x) => x.i === i || (x.v < 0 && P[i] < 0))) return null;
  if (ok[0].v < 0) return rj('ra.enter');
  if (P.includes(-1) && ok[0].v === 0) return rj('ra.clear');
  return rj('ra.zwang', { p: ok[0].to! });
}

export function raWhyNot(t: Table, pid: string, a: RaAction): Reject | null {
  const S = raOf(t);
  const ph = phaseReject(t);
  if (ph) return ph;
  if (!S) return rj('any.unknown');
  const now = t.players[t.turn]?.id;
  if (a.type === 'rago') {
    if (pid !== t.host) return rj('any.hostOnly');
    return S.pick && a.t === S.t && raMoves(S, raRules(t), now, S.d).length === 1 ? null : rj('ra.stale');
  }
  if (now !== pid) return now ? rj('any.notYourTurn', { p: now }) : rj('any.notYourTurn');
  if ('t' in a && a.t !== undefined && a.t !== S.t) return rj('ra.stale');
  switch (a.type) {
    case 'raroll':
    case 'rashake':
      return S.pick ? rj('ra.pick') : null;
    case 'ramove':
      if (S.s) return rj('ra.open');
      return S.pick ? figWhyNot(S, raRules(t), pid, a.i) : rj('ra.roll');
    default:
      return rj('any.unknown');
  }
}

/** Regel 9: Läuft keine Figur und kann im Ziel keine nachrücken, sind es drei Würfe */
export function raTries(S: RaState, R: RaRules, id: string): number {
  if (S.P[id].some((x) => x >= 0 && x < S.W)) return 1;
  const geht = [1, 2, 3, 4, 5].some((d) => raMoves(S, R, id, d).length > 0);
  return geht ? 1 : RA_TRIES;
}

function begin(st: State, rng: Rng | undefined, keepOffline: boolean): ActResult {
  const keep = startSeats(st, keepOffline);
  if (keep.length < MIN_SEATS) return rj('seat.tooFew', { min: MIN_SEATS });
  if (keep.length > MAX_SEATS.raus) return rj('seat.tooMany', { max: MAX_SEATS.raus, g: 'raus' });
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
  addLog(st, { k: 'game', g: st.games, game: 'raus' });
  st.phase = 'play';
  const ids = st.players.map((p) => p.id);
  const R = raRules(st);
  const from = Math.floor(rnd(rng) * ids.length);
  st.ra = {
    ids,
    L: RA_LEN[ids.length],
    W: raWeg(ids.length),
    P: Object.fromEntries(ids.map((id) => [id, Array.from({ length: R.figs }, (_, i) => (i || R.sechs ? -1 : 0))])),
    ...{ t: 0, z: 0, d: 0, left: 1, hit: 0, by: {} },
    s: { ids: [...ids.slice(from), ...ids.slice(0, from)], d: {} },
  };
  st.turn = from;
  return null;
}

function move(st: State, pid: string, _pi: number, action: unknown, rng?: Rng): ActResult {
  const a = action as RaAction;
  const why = raWhyNot(st, pid, a);
  if (why) return why;
  const S = raOf(st)!;
  switch (a.type) {
    case 'rashake':
      // Einmal je Wurf hörbar, jedes weitere Schütteln bis zum Wurf bleibt still
      if (S.shk) return null;
      S.shk = true;
      addLog(st, { k: 'rashake', p: pid });
      return null;
    case 'raroll':
      roll(st, S, pid, flingOf(a.fl), rng);
      return null;
    case 'ramove':
    case 'rago': {
      const id = st.players[st.turn].id;
      const ok = raMoves(S, raRules(st), id, S.d);
      const m = a.type === 'rago' ? ok[0] : ok.find((x) => x.i === a.i || (x.v < 0 && S.P[id][a.i] < 0));
      go(st, S, id, m!, a.type === 'rago');
      return null;
    }
  }
}

/** Richtung und Schwung einer Geste, gerundet und begrenzt. Alles andere zählt als Wurf ohne Geste (wie bei Pasch) */
function flingOf(x: unknown): PaFling | undefined {
  if (!x || typeof x !== 'object') return undefined;
  const { a, v } = x as Record<string, unknown>;
  if (typeof a !== 'number' || typeof v !== 'number' || !Number.isFinite(a) || !Number.isFinite(v)) return undefined;
  return { a: Math.max(-180, Math.min(180, Math.round(a))), v: Math.max(0, Math.min(100, Math.round(v))) };
}

function roll(st: State, S: RaState, pid: string, fl: PaFling | undefined, rng?: Rng): void {
  const x = 1 + Math.floor(rnd(rng) * 6);
  const geste = fl ? { fl } : {};
  S.d = x;
  S.t++;
  delete S.shk;
  if (S.s) {
    S.s.d[pid] = x;
    addLog(st, { k: 'raroll', p: pid, x, o: true, ...geste });
    opening(st, S, S.s);
    return;
  }
  const neu = S.mid ? {} : { neu: true as const };
  S.mid = true;
  if (raMoves(S, raRules(st), pid, x).length) {
    S.pick = true;
    addLog(st, { k: 'raroll', p: pid, x, ...neu, ...geste });
    return;
  }
  // Nach einer Sechs wird noch einmal gewürfelt, auch wenn nichts ging
  S.left = x === 6 ? 1 : S.left - 1;
  addLog(st, { k: 'raroll', p: pid, x, ...neu, no: true, left: S.left, ...geste });
  if (!S.left) next(st, S, pid);
}

/** Anwürfeln: Haben alle geworfen, beginnt der höchste Wurf, bei Gleichstand werfen nur die Besten noch einmal */
function opening(st: State, S: RaState, s: NonNullable<RaState['s']>): void {
  const offen = s.ids.find((id) => !(id in s.d));
  if (offen) {
    st.turn = pIdx(st, offen);
    return;
  }
  const best = Math.max(...Object.values(s.d));
  const top = s.ids.filter((id) => s.d[id] === best);
  addLog(st, { k: 'raopen', w: s.d, ...(top.length === 1 ? { first: top[0] } : {}) });
  if (top.length > 1) S.s = { ids: top, d: {} };
  else {
    delete S.s;
    S.left = raTries(S, raRules(st), top[0]);
  }
  st.turn = pIdx(st, top[0]);
}

function go(st: State, S: RaState, id: string, m: RaMove, auto: boolean): void {
  S.t++;
  delete S.pick;
  S.P[id][m.i] = m.z;
  const hit = m.to === undefined ? {} : kick(S, raRules(st), id, m.to, m.j!);
  const home = m.z >= S.W && m.v < S.W ? { home: raDaheim(S, id) } : {};
  addLog(st, { k: 'ramove', p: id, i: m.i, v: m.v, z: m.z, ...hit, ...home, ...(auto ? { auto: true } : {}) });
  if (raDaheim(S, id) === S.P[id].length) end(st, S);
  else if (S.d === 6) S.left = 1;
  else next(st, S, id);
}

/** Figur `j` von `to` fliegt. `id` steht schon auf ihrem Feld */
function kick(S: RaState, R: RaRules, id: string, to: string, j: number): RaHit {
  const at = S.P[to][j];
  // Wer schon auf einem Tor steht, muss bis zu dem davor
  let g = R.tor ? Math.floor((at - 1) / S.L) * S.L : 0;
  while (g > 0 && raAuf(S, raFeld(S, to, g))) g -= S.L;
  S.P[to][j] = g > 0 ? g : -1;
  const rache = S.by[id] === to;
  if (rache) delete S.by[id];
  S.by[to] = id;
  return {
    ...{ to, j, at, rest: S.W - at, cnt: ++S.hit },
    ...(g > 0 ? { tor: g } : {}),
    ...(rache ? { rache } : {}),
  };
}

function next(st: State, S: RaState, id: string): void {
  S.z++;
  S.hit = 0;
  delete S.mid;
  delete S.by[id];
  const who = S.ids[(S.ids.indexOf(id) + 1) % S.ids.length];
  st.turn = pIdx(st, who);
  S.left = raTries(S, raRules(st), who);
  if (S.z < RA_BRAKE * S.ids.length) return;
  addLog(st, { k: 'rastop', r: RA_BRAKE });
  end(st, S);
}

function end(st: State, S: RaState): void {
  st.phase = 'over';
  st.turn = -1;
  const all = S.ids.map((id) => raStand(S, id));
  const mit = (n: number): string[] => S.ids.filter((id) => raStand(S, id) === n);
  const first = mit(Math.max(...all));
  const winner = first.length === 1 ? first[0] : null;
  // Den Titel für den letzten Platz gibt es nur allein. Haben alle gleich viel, ist niemand hinten
  const last = first.length === S.ids.length ? [] : mit(Math.min(...all));
  const loser = last.length === 1 ? last[0] : null;
  const old = st.reigns?.raus?.win ?? null;
  st.winner = winner;
  for (const p of st.players) {
    if (!(p.id in S.P)) continue;
    p.place = 1 + all.filter((n) => n > raStand(S, p.id)).length;
    if (p.id === winner) p.wins = (p.wins || 0) + 1;
  }
  setReign(st, 'raus', winner ?? (old && last.includes(old) ? null : old), loser);
  countGame(st, 'raus', winner, loser ? [loser] : []);
  for (const p of st.players) {
    if (!p.place || p.late) continue;
    const ps = statsOf(p, 'raus');
    ps.places = (ps.places ?? 0) + p.place;
    if (p.id === loser) ps.lost = (ps.lost ?? 0) + 1;
  }
  addLog(st, {
    k: 'raend',
    ...(winner ? { p: winner, ...(old === winner ? { again: true as const } : {}) } : {}),
    ...(loser ? { last: loser } : {}),
  });
  settleDuel(st);
  offerRematch(st, last);
}

/** Uhr, Offline und abgelehnte KI-Züge: genau ein Wurf oder ein Zug. Rauswerfen geht vor, sonst läuft die vorderste Figur */
function auto(st: State, pid: string, rng?: Rng): ActResult {
  const S = raOf(st);
  if (!S || st.players[st.turn]?.id !== pid) return rj('any.notYourTurn');
  if (!S.pick) return move(st, pid, 0, { type: 'raroll' }, rng);
  const [m] = raMoves(S, raRules(st), pid, S.d).sort((a, b) => Number(!!b.to) - Number(!!a.to) || b.z - a.z);
  return move(st, pid, 0, { type: 'ramove', i: m.i }, rng);
}

export const raLogic: GameLogic = {
  begin,
  nextRound: () => {},
  move,
  auto,
  waiting: (t) => (t.phase === 'play' && raOf(t) && t.players[t.turn] ? [t.players[t.turn].id] : []),
  live: (t) => t.players.filter((p) => p.id in (raOf(t)?.P ?? {})),
  pts: (t, id) => {
    const S = raOf(t);
    return S && id in S.P ? raStand(S, id) : 0;
  },
};
