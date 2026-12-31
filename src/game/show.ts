/*
 * Party als Spielshow (2.35): Glücksrad, Sterne nach jedem Spiel, Finale mit Bonussternen. Alles steht in
 * `st.evening.show` und in den Zeilen des Abends, gerechnet wird nur beim Gastgeber. Lädt nach und trägt sich in
 * lazy-games.ts ein, die Fristen liegen in src/net/show.ts. Vertrag mit der App: show-vertrag.md bei web-main.
 *
 *   start, wahl  --spin-->  rad  --6 Sekunden-->  halt  --start-->  spiel  --Partieende-->  wahl oder finale
 *                                                                   spiel  --Abbruch----->  halt
 *
 * Seit 2.39 beginnt nichts von allein (User, 28.12.2026): Nach dem Rad sitzen alle mit dem gezogenen Spiel in der Lobby
 * (`halt`), bis der Gastgeber startet oder neu dreht. Nur das Rad selbst hält nach seiner Zeit an.
 */
import { logAbort, setGame, startLobby, unready } from './actions';
import type { BuRules } from './bunt-typen';
import { asBuRules, detachEvening, joinEvening, newEvening, rowOf, SHOW_OF, trimEvening } from './evening';
import { toLobby } from './flow';
import { GAMES } from './games';
import { countMomente, newMomente, registerShow, type ShowLogic } from './lazy-games';
import { rj, type Reject } from './reject';
import { dropVote, gamesNow, maxSeats } from './state';
import type {
  AbortSeat,
  Action,
  ActResult,
  EveningRow,
  GameKind,
  Player,
  Rng,
  Show,
  ShowBonus,
  State,
  Table,
  View,
} from './types';

/** So viele Menschen braucht eine Show, um weiterzugehen, außer jemand spielt allein gegen die KI (`solo`) */
const SHOW_MIN = 2;

/**
 * Wege der Herausforderungen, für die es im Finale einen Stern gibt, mit den Titeln der App (WegeTexte). Was dort
 * versteckt ist, fehlt hier, sonst verriete es das Finale
 */
const WEGE = [
  'shithead.bombe',
  'shithead.verbrannt',
  'durak.abwehr',
  'durak.druck',
  'cabo.spion',
  'schnautz.feuer',
  'schnautz.s31',
  'pasch.strasse',
  'pasch.pasch',
  'schocken.aus',
  'schocken.eins',
  'romme.joker',
  'romme.anlegen',
  'maumau.ladung',
  'maumau.bube',
  'bunt.kette',
  'bunt.vier',
  'gier.sieben',
  'gier.nachschlag',
  'glocke.fix',
  'glocke.streich',
  'raus.tuer',
  'raus.rache',
];

const people = (t: Table): Player[] => t.players.filter((p) => !p.bot);

/** Genau ein Mensch und mindestens eine KI, auch eine, die erst der Start dazusetzt (Wahl des Users, 27.12.2026) */
const solo = (t: Table): boolean => people(t).length === 1 && (t.rules.fill || t.players.some((p) => !!p.bot));

/** Zu wenige am Tisch, die Show wartet */
export const showFew = (t: Table): boolean => people(t).length < SHOW_MIN && !solo(t);

/** So viele Plätze muss ein Spiel haben. Allein gegen die KI soll auch von ihr niemand zusehen */
const heads = (t: Table): number =>
  solo(t) ? Math.max(t.players.length, t.rules.fill ? t.rules.seats : 0) : people(t).length;

/** Zeilen aller, die um Sterne spielen */
const rowsOf = (st: State): EveningRow[] =>
  (st.evening!.show!.ki ? st.players : people(st)).flatMap((p) => st.evening!.rows.find((r) => r.id === p.id) ?? []);

/**
 * Vor jedem Spiel: Zählt die KI mit? Sie beginnt immer bei null. Setzt sich ein zweiter Mensch dazu (`join`), sind ihre
 * Sterne weg, geht er mitten im Spiel, zählt sie erst ab dem nächsten
 */
function syncKi(st: State): void {
  const ev = st.evening!;
  const s = ev.show!;
  if (solo(st)) {
    // Aus der Zeit außer Konkurrenz bringt sie nichts mit, auch keine richtigen Tipps
    if (!s.ki) for (const r of ev.rows) if (r.bot) forget(r);
    s.ki = true;
    for (const p of st.players) if (p.bot) rowOf(ev, p).s ??= 0;
    trimEvening(ev, st.players);
    if (st.mo) st.mo.k ??= { ...newMomente(st.mo.at), alle: true };
  } else if (s.ki) {
    delete s.ki;
    delete st.mo?.k;
    const weg = ev.rows.filter((r) => r.bot);
    weg.forEach(forget);
    if (s.res) s.res = [0, 1].map((i) => s.res![i].filter((id) => !weg.some((r) => r.id === id))) as typeof s.res;
  }
}

/** Eine Zeile verliert alles, was sie in der Show gesammelt hat */
function forget(r: EveningRow): void {
  delete r.s;
  delete r.sn;
  delete r.sl;
  delete r.sh;
  if (r.bot) delete r.mo;
}

/** Spiele dieser Version, die mit so vielen gehen (`heads`) */
const fits = (t: Table): GameKind[] => gamesNow().filter((g) => heads(t) <= maxSeats(g));

/** Neu drehen geht einmal je Show, nach einem Abbruch kostet es nichts */
export const canRespin = (s: Show): boolean => !!s.next && (!!s.frei || !s.neu);

/**
 * Felder des Rads: jedes Spiel dieser Version, das mit so vielen geht (`heads`), Gewicht 1 plus die Stimmen. Gespielte
 * fehlen, solange noch ein anderes übrig ist. `no` fehlt, wenn es sonst eins gibt (neu drehen)
 */
export function wheelOf(t: Table, no?: GameKind): [GameKind, number][] {
  const done = t.evening?.show?.done ?? [];
  const votes = Object.values(t.votes ?? {});
  const all = fits(t);
  // Bleibt von der Auswahl des Gastgebers nichts übrig, das mit so vielen geht, dreht das Rad ohne sie
  const an = all.filter((g) => !t.evening?.show?.off?.includes(g));
  const base = an.length ? an : all;
  const pool = base.length > 1 ? base.filter((g) => g !== no) : base;
  const neu = pool.filter((g) => !done.includes(g));
  return (neu.length ? neu : pool).map((g) => [g, 1 + votes.filter((x) => x === g).length]);
}

/**
 * Kurze Fassung an (`true`) oder zurück auf `to`, liefert den alten Stand. Spicker und Pasch haben dafür einen Schalter,
 * Schocken spielt nur eine Hälfte (User, 30.12.2026), Rausschmiss mit zwei Figuren (User, 31.12.2026), Bunt spielt mit der Vorgabe (seine fünf Handkarten gibt der Kern). Andere Spiele haben keine
 */
function kurz(st: State, g: GameKind | undefined, to: boolean | number | BuRules): Show['keep'] {
  const { bu, cb, pa, ra, sc } = st.rules;
  let old: Show['keep'];
  if (g === 'cabo') [old, cb.rounds] = [cb.rounds, to === true];
  if (g === 'pasch') [old, pa.short] = [pa.short, to === true];
  if (g === 'schocken') [old, sc.halves] = [sc.halves, typeof to === 'number' ? to : 1];
  if (g === 'raus') [old, ra.figs] = [ra.figs, typeof to === 'number' ? to : 2];
  if (g === 'bunt') [old, st.rules.bu] = [bu, asBuRules(to)];
  return old;
}

/** Die Partie ist vorbei oder kommt nicht: Der Gastgeber bekommt seine Einstellung zurück, das Rad ist leer */
function clearWheel(st: State, s: Show): void {
  if (s.keep !== undefined) kurz(st, s.next, s.keep);
  delete s.keep;
  delete s.next;
  delete s.w;
  delete s.pos;
  delete s.frei;
}

/** Zurück auf „Ohne Ende“ oder auf Anfang: Alle Zahlen der Show sind weg */
function clearShow(st: State): void {
  const ev = st.evening!;
  if (ev.show) clearWheel(st, ev.show);
  delete ev.show;
  ev.rows.forEach(forget);
}

function spin(st: State, rng: Rng = Math.random): ActResult {
  const s = st.evening!.show!;
  if (showFew(st)) return rj('show.few');
  syncKi(st);
  const old = s.next;
  clearWheel(st, s);
  const w = wheelOf(st, old);
  let x = rng() * w.reduce((n, f) => n + f[1], 0);
  const next = (w.find((f) => (x -= f[1]) < 0) ?? w[0])[0];
  // Nie genau auf der Linie zum Nachbarfeld
  Object.assign(s, { at: 'rad', next, w, pos: Math.round(100 + rng() * 800) / 1000, dreh: s.dreh + 1 });
  setGame(st, next);
  // Bereit war man für das Spiel davor, auch wenn das Rad dasselbe noch einmal zieht
  unready(st);
  const keep = kurz(st, next, true);
  if (keep !== undefined) s.keep = keep;
  return null;
}

function start(st: State, rng?: Rng): ActResult {
  const s = st.evening!.show!;
  if (s.at === 'finale') {
    clearShow(st);
    return startLobby(st, rng);
  }
  // Solange es sich dreht, startet nichts, auch kein Doppeltipp auf der Webseite (dort dreht derselbe Knopf)
  if (s.at === 'rad') return null;
  if (!s.next) return spin(st, rng);
  if (showFew(st)) return rj('show.few');
  // Wessen Handy gerade gesperrt ist, der behält Platz und Sterne wie zwischen zwei Partien
  // (der Merker gilt als abgelaufen und fällt mit dem nächsten Herzschlag weg)
  for (const p of people(st)) if (!p.online) p.rejoin ??= 1;
  const err = startLobby(st, rng);
  if (err) return err;
  // Erst jetzt sind auch die KIs da, mit denen der Start aufgefüllt hat
  syncKi(st);
  s.at = 'spiel';
  delete s.w;
  delete s.pos;
  return null;
}

/** Sterne: 3, 2 und 1, bis zwei Leute 2 und 0. Die KI zählt nur mit `ki` mit, gleicher Platz heißt gleiche Sterne */
function count(st: State, rk: readonly AbortSeat[]): void {
  const ev = st.evening!;
  const s = ev.show!;
  s.done.push(st.game);
  for (const r of ev.rows) if (r.s !== undefined) r.sn = 0;
  // Bit 2 ist die KI, Bit 4 ein Platz, den die KI erspielt hat
  const seats = rk.filter(([, , f = 0]) => !(f & (s.ki ? 4 : 6)));
  const place = (x: AbortSeat): number => 1 + seats.filter((y) => y[1] < x[1]).length;
  const last = Math.max(0, ...seats.map(place));
  const ids = (n: number): string[] => seats.filter((x) => place(x) === n).map(([id]) => id);
  s.res = [ids(1), last > 1 ? ids(last) : []];
  for (const x of seats) {
    const r = ev.rows.find((y) => y.id === x[0]);
    if (!r) continue;
    r.sn = (seats.length > 2 ? [3, 2, 1] : [2])[place(x) - 1] ?? 0;
    r.s = (r.s ?? 0) + r.sn;
    if (s.res[1].includes(r.id)) r.sl = (r.sl ?? 0) + 1;
  }
}

/** Zufällig `n` aus der Liste, in der Reihenfolge, in der sie gezogen wurden */
function pick<T>(from: readonly T[], n: number, rng: Rng): T[] {
  const l = [...from];
  return Array.from({ length: Math.min(n, l.length) }, () => l.splice(Math.floor(rng() * l.length), 1)[0]);
}

/** Bonussterne nur für Leute, die noch da sind und um Sterne spielen: einer für Liebling oder Pechvogel, zwei aus den übrigen Titeln */
function finale(st: State, rng: Rng = Math.random): void {
  const ev = st.evening!;
  const s = ev.show!;
  clearWheel(st, s);
  const rows = rowsOf(st);
  const best = (t: string, of: (r: EveningRow) => number | undefined): ShowBonus[] => {
    const n = Math.max(0, ...rows.map((r) => of(r) ?? 0));
    return n ? [{ t, n, ids: rows.filter((r) => of(r) === n).map((r) => r.id) }] : [];
  };
  const hearts = Object.entries(ev.hearts ?? {}).filter(([from]) => people(st).some((p) => p.id === from));
  const love = best('liebling', (r) => hearts.filter(([, to]) => to === r.id).length);
  const rest = WEGE.flatMap((t) => best(t, (r) => r.mo?.[t.split('.')[1]]));
  s.bonus = [
    ...pick([...love, ...best('pech', (r) => r.sl)], 1, rng),
    ...pick([...best('hellseher', (r) => r.sh), ...rest], 2, rng),
  ];
  for (const r of rows) r.s = (r.s ?? 0) + s.bonus.filter((b) => b.ids.includes(r.id)).length;
  const top = Math.max(...rows.map((r) => r.s!));
  s.win = rows.filter((r) => r.s === top).map((r) => r.id);
  s.at = 'finale';
}

function leave(st: State): void {
  const s = st.evening!.show!;
  if (s.at !== 'spiel') return;
  if (st.phase !== 'over') {
    s.at = 'halt';
    s.frei = true;
    return;
  }
  // Endete die Partie an act() vorbei, fehlten sonst ihre Momente
  countMomente(st, null);
  if (s.done.length >= s.of) return finale(st);
  clearWheel(st, s);
  s.at = 'wahl';
}

/** Das Rad steht (src/net/show.ts): Alle sitzen mit dem gezogenen Spiel in der Lobby, der Gastgeber startet */
export function halt(st: State): void {
  const s = st.evening!.show!;
  s.at = 'halt';
  delete s.w;
  delete s.pos;
}

/** Wer neu ist, beginnt mit den wenigsten Sternen am Tisch, wer schon dabei war, hat seine noch */
function join(st: State, p: Player): void {
  const ev = st.evening!;
  // Nur ausschalten: Nach einem Absturz sitzt der Nachfolger allein, das Spiel davor lief aber noch zu zweit (`lost`).
  // Im Finale steht fest, wer gewonnen hat, auch wenn es die KI war
  if (!solo(st) && ev.show!.at !== 'finale') syncKi(st);
  const r = rowOf(ev, p);
  const others = rowsOf(st).filter((x) => x !== r && x.s !== undefined);
  r.s ??= others.length ? Math.min(...others.map((x) => x.s!)) : 0;
  r.sn ??= 0;
  trimEvening(ev, st.players);
}

/**
 * Nach einem Absturz: Der Nachfolger kennt den Abend nur aus der Lobby vor der Partie. War sie schon zu Ende, zählt er
 * ihre Wertung nach (die hat nur, wer mitspielte), sonst wartet dasselbe Spiel. Die Momente sind weg
 */
function lost(st: State, v: View): void {
  const ev = st.evening!;
  const s = ev.show!;
  // Wer sich erst während der Partie an diesen Platz gesetzt hat, bekommt nicht die Zeile, die vorher dort stand
  for (const p of people(st)) {
    const r = ev.rows.find((x) => x.id === p.id);
    if (r && !r.bot && r.name === p.name) continue;
    if (r) detachEvening(st, p.id, r.name);
    joinEvening(st, p);
  }
  if (s.at === 'start' || s.at === 'finale') return;
  if (v.phase === 'over' && v.prev) {
    count(st, v.prev.rk);
    if (s.done.length >= s.of) return finale(st);
    clearWheel(st, s);
  } else if (v.phase !== 'lobby') s.frei = true;
  halt(st);
}

/** Spiele, die der Gastgeber vom Rad nimmt. Zwei müssen übrig bleiben, die mit allen am Tisch gehen */
function offOf(st: State, x: unknown): GameKind[] | Reject {
  const off = GAMES.filter((g) => Array.isArray(x) && x.includes(g));
  return fits(st).filter((g) => !off.includes(g)).length < 2 ? rj('show.least') : off;
}

/** Wer für ein Spiel gestimmt hat, das der Gastgeber herausnimmt, kann neu stimmen */
function freeVotes(st: State, off: readonly GameKind[]): void {
  for (const [id, g] of Object.entries(st.votes ?? {})) if (off.includes(g)) dropVote(st, id);
}

function begin(st: State, of: number, x: unknown): ActResult {
  if (st.rules.open || st.rules.stake) return rj('show.private');
  if (of && !SHOW_OF.includes(of)) return rj('any.unknown');
  const ev = (st.evening ??= newEvening());
  const off = x === undefined ? ev.show?.off : offOf(st, x);
  if (off && 'e' in off) return off;
  const dreh = ev.show?.dreh ?? 0;
  clearShow(st);
  if (!of) return null;
  for (const r of ev.rows) delete r.mo;
  ev.show = { of, at: 'start', done: [], dreh, ...(off?.length ? { off } : {}) };
  freeVotes(st, off ?? []);
  for (const p of people(st)) rowOf(ev, p).s = 0;
  syncKi(st);
  trimEvening(ev, st.players);
  return null;
}

/** Länge und Auswahl mitten in der Show, Sterne und gespielte Spiele bleiben */
function set(st: State, s: Show, of: unknown, x: unknown): ActResult {
  if (of !== undefined && !SHOW_OF.includes(of)) return rj('any.unknown');
  if (of !== undefined && (of as number) <= s.done.length) return rj('show.length');
  if (x !== undefined) {
    const off = offOf(st, x);
    if ('e' in off) return off;
    if (off.length) s.off = off;
    else delete s.off;
    freeVotes(st, off);
    // Damit sagt der Gastgeber „das nicht“: Gezogen bleibt es, bis er dreht, aber das kostet dann nichts
    if (s.next && off.includes(s.next)) s.frei = true;
  }
  if (of !== undefined) s.of = of as number;
  return null;
}

function move(st: State, me: Player, a: Action, rng?: Rng): ActResult {
  const s = st.evening?.show;
  if (me.id !== st.host) return rj('any.hostOnly');
  if (a.type !== 'finale' && st.phase !== 'lobby') return rj('any.lobbyOnly');
  if (a.type === 'show') return begin(st, a.of, a.off);
  if (!s || s.at === 'finale') return rj('any.unknown');
  if (a.type === 'showset') return set(st, s, a.of, a.off);
  if (a.type === 'finale') {
    if (!s.done.length) return rj('show.early');
    if (st.phase !== 'lobby') {
      logAbort(st, me.id);
      toLobby(st, true);
    }
    // Nach dem letzten Spiel war das schon das Finale
    if (!s.bonus) finale(st, rng);
    return null;
  }
  if (s.next && !canRespin(s)) return rj('show.spun');
  const kostet = !!s.next && !s.frei;
  const err = spin(st, rng);
  if (!err && kostet) s.neu = true;
  return err;
}

const LOGIC: ShowLogic = { act: move, start, count, leave, join, lost };
registerShow(LOGIC);
