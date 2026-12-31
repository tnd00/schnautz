import { DEFAULT_RULES } from './constants';
import { abortable, stakersOf } from './abort';
import { cosmView } from './cosmetics';
import { isLazy, logicOf } from './lazy-games';
import { strangerSits } from './open-guard';
import type { CbView, DkView, LogEntry, ShView, State, View } from './types';

const VIEW_LOG_LIMIT = 90;

/**
 * So groß darf eine Ansicht als JSON höchstens werden (UTF-8-Bytes). PeerJS verweigert im JSON-Kanal
 * Nachrichten ab 16 300 Bytes, der Rest ist Luft für die Hülle der Nachricht.
 */
export const VIEW_MAX_BYTES = 15_000;

const utf8 = new TextEncoder();
const bytesOf = (x: unknown): number => utf8.encode(JSON.stringify(x)).byteLength;

/**
 * Stelle des `ffwd`, der noch gilt, sonst -1: der jüngste, solange danach keine neue Partie, keine Lobby und keine
 * Übernahme durch einen Menschen kam (`ffwdInLog` in src/net/pace.ts).
 */
export function ffwdAt(log: readonly LogEntry[]): number {
  for (let i = log.length - 1; i >= 0; i--) {
    const k = log[i].k;
    if (k === 'ffwd') return i;
    if (k === 'game' || k === 'takeover' || k === 'back' || k === 'lobby') return -1;
  }
  return -1;
}

/**
 * Streicht die ersten `cut` Einträge des Verlaufs (an Ort und Stelle). Ein geltendes `ffwd` bleibt vorn stehen, sonst
 * läsen alle nach langem Vorspulen wieder „Der Gastgeber kann vorspulen.“ und bekämen Show und Countdown zurück.
 */
export function dropLog(log: LogEntry[], cut: number): LogEntry[] {
  const f = ffwdAt(log);
  const ff = log.splice(0, cut)[f];
  if (ff) log.unshift(ff);
  return log;
}

/**
 * Kürzt den Verlauf von vorn, bis die Ansicht in eine Nachricht passt (dazu höchstens ein geltendes `ffwd`, die Grenze
 * hat genug Luft). Lange Chatnachrichten mit Emojis würden sie sonst bei vollem Tisch sprengen und die Gäste
 * verlören die Verbindung.
 */
export function fitView(v: View, max = VIEW_MAX_BYTES): View {
  let over = bytesOf(v) - max;
  let cut = 0;
  // Jeder Eintrag kostet sein JSON plus ein Komma
  while (over > 0 && cut < v.log.length) over -= bytesOf(v.log[cut++]) + 1;
  dropLog(v.log, cut);
  return v;
}

/** Sicher ist die Zahl erst, wenn der Server alle Einsätze dieser Partie bestätigt hat (`paid`, src/net/unpaid.ts) */
const stakersIn = (st: State, me: string): number | undefined =>
  (st.rules.stake && abortable(st) && st.phase !== 'pot' && st.paid === st.evening?.starts && stakersOf(st, me)) ||
  undefined;

/**
 * Ansicht für einen Platz am Tisch: fremde Handkarten und alle verdeckten Karten werden zu Anzahlen.
 * Nur das darf an Gäste und an die KI gehen, damit niemand schummeln kann.
 * `ownKnow`: Nur beim Host, wenn die KI für einen Menschen zieht (Zeitablauf): Dann bekommt sie bei Cabo, was diese
 * Person selbst gesehen hat. Diese Ansicht verlässt den Host nie.
 */
export function viewFor(st: State, pid: string, ownKnow = false): View {
  const copy = structuredClone(st);
  // Die Sperrliste (Namen und Schlüssel) verlässt den Gastgeber nie
  delete copy.ban;
  delete copy.paid;
  // W123: Momente gehen erst nach dem Ende hinaus und jedem nur die eigenen
  delete copy.mo;
  // Ebenso, was im Finale der Spielshow Bonussterne bringt
  if (Array.isArray(copy.evening?.rows))
    for (const r of copy.evening.rows) {
      delete r.mo;
      delete r.sl;
      delete r.sh;
    }
  // W97: Die Wertung der letzten Partie geht nur an Leute, die in ihr saßen
  if (!copy.prev?.rk.some(([id, , f = 0]) => id === pid && !(f & 4))) delete copy.prev;
  else if (copy.prev?.mo) copy.prev.mo = copy.prev.mo[pid] ? { [pid]: copy.prev.mo[pid] } : undefined;
  // W33: Den Abend liest nur die Lobby, in der Partie bleibt die Ansicht ohne ihn klein (Gäste merken ihn, guest.ts)
  if (st.phase !== 'lobby') delete copy.evening;
  // W37: Fremde Konto-Kennungen nur am Tisch mit Einsatz und dort von Start bis Partieende (Fall 12, Entscheidung des
  // Users): Alle Geräte melden dasselbe Ergebnis, und auch ein Nachfolger schreibt die Abbruch-Wertung vollständig
  if (!st.rules.stake || st.phase === 'lobby') copy.players.forEach((p) => p.id !== pid && delete p.acc);
  // W59: fremde Kosmetik sehen alle, am Tisch ohne die Listen der Menüs, Würfe, Emotes und Klänge im Verlauf wie geschickt
  copy.players.forEach((p) => cosmView(p, pid, st.phase === 'lobby', st.host));
  // W101: Die Siegel braucht nur ein Nachfolger an Tischen mit Einsatz
  if (!st.rules.stake) copy.players.forEach((p) => delete p.sl);
  // W34: Gerätekennungen (Hash `dh`) stehen an jedem Tisch in der Ansicht, damit man überall aus dem Chat blockieren kann
  const hands: View['hands'] = {};
  Object.entries(copy.hands).forEach(([id, h]) => {
    hands[id] = id === pid ? h : h.length;
  });
  let sh: ShView | null = null;
  if (copy.sh) {
    const S = copy.sh;
    const reveal = st.phase === 'over';
    const P: ShView['P'] = {};
    Object.entries(S.P).forEach(([id, p]) => {
      P[id] = reveal ? p : { up: p.up, down: p.down.length, hand: id === pid ? p.hand : p.hand.length };
    });
    sh = { ...S, deck: S.deck.length, burned: S.burned.length, P };
  }
  let dk: DkView | null = null;
  if (copy.dk) {
    const D = copy.dk;
    // Am Ende liegen alle Hände offen, vorher sieht jeder nur die eigene
    const reveal = st.phase === 'over';
    const P: DkView['P'] = {};
    Object.entries(D.P).forEach(([id, h]) => {
      P[id] = reveal || id === pid ? h : h.length;
    });
    dk = { ...D, deck: D.deck.length, P };
    // Schummeln: Was falsch liegt, weiß nur der Gastgeber. Auch er sieht es an seinem Tisch nicht
    delete (dk as { fake?: unknown }).fake;
    if (D.end) dk.end = { id: D.end.id };
  }
  let cb: CbView | null = null;
  if (copy.cb) {
    const C = copy.cb;
    // Nach der Runde liegt alles offen, vorher nur offene Plätze. Wissen und Einblendung gehören nur einem selbst
    const reveal = st.phase === 'end' || st.phase === 'over';
    const P: CbView['P'] = {};
    Object.entries(C.P).forEach(([id, row]) => {
      P[id] = row.map((s) => (reveal || s.up ? { ...s } : { id: s.id }));
    });
    const hold =
      C.hold && (C.hold.by === pid || C.hold.from === 'pile') ? C.hold : C.hold && { by: C.hold.by, from: C.hold.from };
    const bot = ownKnow || !!st.players.find((p) => p.id === pid)?.bot;
    const { know, reveal: shows, ...rest } = C;
    cb = {
      ...rest,
      deck: C.deck.length,
      P,
      hold,
      ...(bot ? { know: know[pid] ?? {} } : {}),
      // Nur kurz: Danach muss man es sich merken, auch nach Neuladen steht es nicht mehr in der Ansicht
      ...(shows[pid] && C.t <= shows[pid].t + 1 ? { reveal: shows[pid] } : {}),
    };
  }
  const ev = st.evening;
  // Pasch, Schocken, Gier, Klingelstreich und Rausschmiss kommen mit `...copy` unverändert mit, dort ist nichts verdeckt
  return {
    ...copy,
    game: copy.game || 'schnautz',
    rules: {
      ...copy.rules,
      sh: copy.rules.sh ?? { ...DEFAULT_RULES.sh },
      dk: copy.rules.dk ?? { ...DEFAULT_RULES.dk },
      cb: copy.rules.cb ?? { ...DEFAULT_RULES.cb },
      pa: copy.rules.pa ?? { ...DEFAULT_RULES.pa },
      sc: copy.rules.sc ?? { ...DEFAULT_RULES.sc },
      ro: copy.rules.ro ?? { ...DEFAULT_RULES.ro },
      mm: copy.rules.mm ?? { ...DEFAULT_RULES.mm },
      gi: copy.rules.gi ?? { ...DEFAULT_RULES.gi },
      gl: copy.rules.gl ?? { ...DEFAULT_RULES.gl },
      ra: copy.rules.ra ?? { ...DEFAULT_RULES.ra },
      bu: copy.rules.bu ?? { ...DEFAULT_RULES.bu },
      // W66, W70: abgeleitet, nie gespeichert (`strangerSits`)
      locked: strangerSits(st) ? true : undefined,
    },
    deck: st.deck.length,
    discard: st.discard.length,
    spare: st.spare ? st.spare.length : 0,
    hands,
    sh,
    dk,
    cb,
    // Fehlt das Stück noch, fehlt auch der Stand: `...copy` trüge sonst alle Hände und den Stapel hinaus
    ro: undefined,
    mm: undefined,
    bu: undefined,
    ...(isLazy(copy.game) ? logicOf(copy.game)?.view?.(copy, pid) : {}),
    log: dropLog(copy.log, copy.log.length - VIEW_LOG_LIMIT),
    me: pid,
    stakers: stakersIn(st, pid),
    ...(ev ? { eve: ev.show ? [ev.since, ev.games, ev.starts, 1] : [ev.since, ev.games, ev.starts] } : {}),
  };
}
