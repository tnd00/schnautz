/* Zeitlimit: Wer hat gerade die Uhr? Die Uhr selbst läuft beim Host (src/net/clock.ts). Dazu AFK (2.9). */
import { GI_SHOW, RA_SHOW, BU_PICK_SECS, MM_WISH_SECS, PA_ROLLS, SC_SHOW, TURN_SECS } from './constants';
import { dkWaiting } from './durak';
import { addLog, pIdx } from './state';
import type { LogEntry, State, Table } from './types';

/** AFK: Nach so vielen abgelaufenen Uhren hintereinander spielt die KI für die Person, bis sie wieder da ist */
export const AFK_LIMIT = 3;

/** Cabo (2.9): Wer eine Karte mit Fähigkeit ablegt, bekommt so viele Sekunden dazu, die Uhr beginnt nicht neu */
export const CB_POWER_SECS = 10;

export interface ClockTurn {
  /** Menschen, die gerade dran sind (in der Tauschrunde alle, die noch nicht fertig sind) */
  ids: string[];
  /** Ändert sich mit jedem neuen Zug, dann beginnt die Uhr von vorn. Auch, wenn jemand weg ist oder wieder da */
  key: string;
  swap: boolean;
  /** Alle, auf die die Uhr wartet, sind weg (`away`): Die KI zieht für sie in ihrer eigenen Taktung */
  away: boolean;
  /** Millisekunden, die zur laufenden Uhr dazukommen, ohne dass sie neu beginnt (Cabo: Fähigkeit nach dem Ablegen) */
  extra: number;
}

/**
 * W61: Sekunden der Uhr für den laufenden Zug. Pasch spielt die erste Runde der Partie eine Stufe kürzer (Standard 30,
 * erste Runde 20), die Uhr gilt dort weiter pro Wurf.
 */
export function turnSecsOf(st: State): number {
  const s = st.rules.turnSecs;
  return st.game !== 'pasch' || (st.pa?.r ?? 1) > 1 || st.pa?.s ? s : paFirstSecs(s);
}

/** W61: Zeit pro Wurf in der ersten Pasch-Runde, eine Stufe unter `s` (10 s bleibt 10 s) */
export function paFirstSecs(s: number): number {
  const i = TURN_SECS.indexOf(s);
  return i > 1 ? TURN_SECS[i - 1] : s;
}

/**
 * Pasch: So viele Würfe hat `pid` in einem Zug, mit „Würfe aufsparen“ samt Guthaben. Liegt hier und nicht in pasch.ts,
 * weil Uhr und Meldestufen im Einstiegsstück sie brauchen und pasch.ts nachlädt.
 */
export const paRollsOf = (t: Pick<Table, 'rules' | 'pa'>, pid: string | null | undefined): number =>
  PA_ROLLS + ((t.rules.pa?.save && t.pa?.sv?.[pid ?? '']) || 0);

/** Wer gerade dran ist und keine KI ist. KIs ziehen von selbst, für sie läuft keine Uhr. */
export function clockTurn(st: State): ClockTurn {
  const t = baseTurn(st);
  if (!t.ids.length) return t;
  const away = t.ids.every((id) => !!st.players[pIdx(st, id)]?.away);
  return away ? { ...t, key: `${t.key}|away`, away } : t;
}

function baseTurn(st: State): ClockTurn {
  const none: ClockTurn = { ids: [], key: '', swap: false, away: false, extra: 0 };
  if (!st.rules.turnSecs) return none;
  const base = `${st.game}|${st.games}|${st.round}|${st.phase}`;
  // Tauschrunde bei Shithead und Ansehen bei Cabo: alle gleichzeitig, doppelte Zeit
  if (st.phase === 'swap' || st.phase === 'peek') {
    const ids = st.players.filter((p) => !p.bot && !p.out && !p.ready).map((p) => p.id);
    return ids.length ? { ids, key: base, swap: true, away: false, extra: 0 } : none;
  }
  // Durak: Es können mehrere gleichzeitig dran sein, etwa alle, die noch fertig sagen müssen
  if (st.game === 'durak') {
    if (st.phase !== 'play' || !st.dk) return none;
    const ids = dkWaiting(st).filter((id) => {
      const p = st.players[pIdx(st, id)];
      return !!p && !p.bot;
    });
    return ids.length
      ? { ids, key: `${base}|${st.dk.bout}|${st.last?.n ?? 0}`, swap: false, away: false, extra: 0 }
      : none;
  }
  const i = st.phase === 'choose' ? st.dealer : st.phase === 'play' ? st.turn : -1;
  const p = st.players[i];
  if (!p || p.bot || p.out || st.sh?.finished.includes(p.id)) return none;
  // Cabo: Die Uhr gilt für den ganzen Zug (ziehen, tauschen oder ablegen, Fähigkeit), Schnappen ändert nichts. Für
  // die Fähigkeit gibt es Zeit dazu
  if (st.game === 'cabo') {
    const extra = st.cb?.power ? CB_POWER_SECS * 1000 : 0;
    return { ids: [p.id], key: `${base}|${i}|t${st.cb?.t ?? 0}`, swap: false, away: false, extra };
  }
  // Pasch (Wunsch des Users 9.12.2026): Die Uhr gilt pro Wurf und beginnt nach jedem Wurf neu. Nach dem letzten
  // Wurf (samt gesparten) bleibt die halbe Zeit mehr zum Entscheiden (1,5-fach), Schütteln ändert nichts
  if (st.game === 'pasch') {
    const roll = st.pa?.roll ?? 0;
    const extra = roll >= paRollsOf(st, p.id) ? turnSecsOf(st) * 500 : 0;
    return {
      ids: [p.id],
      key: `${base}|${i}|t${st.pa?.t ?? 0}|r${roll}${st.pa?.s ? `|${st.pa.s.k ?? 's'}` : ''}`,
      swap: false,
      away: false,
      extra,
    };
  }
  // Schocken: wie Pasch pro Wurf. Nach dem letzten Wurf ist nichts mehr zu entscheiden, also auch nichts dazu
  if (st.game === 'schocken') {
    const S = st.sc;
    const key = `${base}|${i}|t${S?.t ?? 0}|r${S?.roll ?? 0}${S?.must ? '|m' : ''}`;
    return { ids: [p.id], key, swap: false, away: false, extra: 0 };
  }
  // Rommé: ein Zug, eine Uhr. Ziehen, Auslegen und Zurücknehmen ändern nichts daran
  if (st.game === 'romme')
    return { ids: [p.id], key: `${base}|${i}|t${st.ro?.t ?? 0}`, swap: false, away: false, extra: 0 };
  // Mau-Mau: ein Zug, eine Uhr. Fürs Aussuchen der Farbe gibt es Zeit dazu, Rufen und Strafen ändern nichts
  if (st.game === 'maumau') {
    const extra = st.mm?.pick ? MM_WISH_SECS * 1000 : 0;
    return { ids: [p.id], key: `${base}|${i}|t${st.mm?.t ?? 0}`, swap: false, away: false, extra };
  }
  // Bunt: ebenso, Zeit dazu gibt es für die Farbe und für die Person zum Tauschen
  if (st.game === 'bunt') {
    const extra = st.bu?.pick || st.bu?.seat ? BU_PICK_SECS * 1000 : 0;
    return { ids: [p.id], key: `${base}|${i}|t${st.bu?.t ?? 0}`, swap: false, away: false, extra };
  }
  // Gier: eine Entscheidung, eine Uhr. `last` gibt es dort nicht
  if (st.game === 'gier')
    return { ids: [p.id], key: `${base}|${i}|t${st.gi?.t ?? 0}`, swap: false, away: false, extra: 0 };
  // Klingelstreich: eine Karte, eine Uhr
  if (st.game === 'glocke')
    return { ids: [p.id], key: `${base}|${i}|t${st.gl?.t ?? 0}`, swap: false, away: false, extra: 0 };
  // Rausschmiss: ein Wurf oder ein Zug, eine Uhr
  if (st.game === 'raus')
    return { ids: [p.id], key: `${base}|${i}|t${st.ra?.t ?? 0}`, swap: false, away: false, extra: 0 };
  // Jeder Zug setzt `last` neu, auch wenn dieselbe Person nochmal dran ist (etwa nach einer 10)
  return { ids: [p.id], key: `${base}|${i}|${st.last?.n ?? 0}`, swap: false, away: false, extra: 0 };
}

/**
 * Im Verlauf festhalten, dass die Zeit abgelaufen ist und die KI gleich zieht. Wer weg ist, bekommt keine Meldung,
 * dort spielt die KI ohnehin.
 */
export function noteTimeout(st: State, pid: string): void {
  if (st.players[pIdx(st, pid)]?.away) return;
  addLog(st, { k: 'timeout', p: pid });
}

/** Hat die KI nach dem Ablauf ab Eintrag `from` für die Person bei Durak nur gepasst? */
function onlyPassed(log: readonly LogEntry[], pid: string, from: number): boolean {
  const own = log.filter((e) => e.n > from && e.p === pid && e.k !== 'timeout');
  return own.length > 0 && own.every((e) => e.k === 'dkpass');
}

/**
 * AFK: Nach dem Ersatzzug der KI (`from` ist `st.n` vor noteTimeout) zählen. Beim dritten Ablauf hintereinander wird
 * die Meldung zu „weg“ und die KI spielt für die Person, bis sie selbst zieht oder „Ich bin wieder da“ tippt. Die
 * Tauschrunde und das Ansehen bei Cabo zählen nicht, ebenso bei Durak ein Ablauf, in dem die KI nur gepasst hat (wer
 * da war, hat vielleicht nur das Passen vergessen). Bei Rausschmiss läuft die Uhr je Wurf und je Zug, dort zählt nur der
 * erste Wurf eines Zugs, sonst wäre nach einer Sechs schon im ersten Zug weg, wer nur lange überlegt.
 */
export function countTimeout(st: State, pid: string, from: number, swap: boolean): void {
  const p = st.players[pIdx(st, pid)];
  if (!p || p.bot || p.away || swap) return;
  if (st.game === 'durak' && onlyPassed(st.log, pid, from)) return;
  if (st.game === 'raus' && !st.log.some((e) => e.n > from && e.k === 'raroll' && e.p === pid && (e.neu || e.o)))
    return;
  p.afk = (p.afk ?? 0) + 1;
  if (p.afk < AFK_LIMIT) return;
  p.away = true;
  // Eine Meldung statt zwei: Der Eintrag „Zeit um“ vor dem Zug wird zu „weg“
  const i = st.log.findIndex((e) => e.n === from + 1 && e.k === 'timeout' && e.p === pid);
  if (i >= 0) st.log[i] = { k: 'away', p: pid, name: p.name, n: st.log[i].n };
  else addLog(st, { k: 'away', p: pid });
}

/** Ein eigener Zug oder „Ich bin wieder da“: Zähler auf null, wer weg war, spielt wieder selbst. */
export function noteHere(st: State, pid: string): void {
  const p = st.players[pIdx(st, pid)];
  if (!p || p.bot) return;
  if (p.afk) p.afk = 0;
  if (!p.away) return;
  delete p.away;
  addLog(st, { k: 'here', p: pid });
}

/** Schocken: Dauer des Lüftens mit `n` Bechern. `cup` je Becher, ab `up` wandern die Deckel, nach `ms` geht es weiter */
export function scShow(n: number, ffwd = false): { lead: number; cup: number; up: number; ms: number } {
  const up = SC_SHOW.lead + n * SC_SHOW.cup + SC_SHOW.look;
  const k = ffwd ? Math.min(1, SC_SHOW.fast / (up + SC_SHOW.caps)) : 1;
  const r = (x: number): number => Math.round(x * k);
  return { lead: r(SC_SHOW.lead), cup: r(SC_SHOW.cup), up: r(up), ms: r(up + SC_SHOW.caps) };
}

/** So lange läuft das Lüften, das dieser Schub auslöst, 0 ohne. KI, Uhr und Sprüche warten es ab */
export function scShowMs(fresh: readonly LogEntry[], ffwd: boolean): number {
  const e = fresh.filter((x) => x.k === 'sclift').at(-1);
  return e?.k === 'sclift' ? scShow(Object.keys(e.w).length, ffwd).ms : 0;
}

/** Gier: So lange halten die Zwischenbilder dieses Schubs (gier-show.ts) den neuen Stand zurück */
export const giShowMs = (fresh: readonly LogEntry[]): number =>
  fresh.reduce((ms, e) => {
    if (e.k === 'gibust' || e.k === 'gisave' || e.k === 'giall') return ms + GI_SHOW.hold;
    if (e.k === 'giround' && e.r > 1) return ms + GI_SHOW.gone;
    return ms + (e.k === 'gilost' || (e.k === 'gigive' && e.only) ? GI_SHOW.card : 0);
  }, 0);

/** Rausschmiss: So lange rollt der Würfel, laufen Figuren und fliegt jemand raus. Uhr, KI und die drei Sekunden warten */
export const raShowMs = (fresh: readonly LogEntry[]): number =>
  fresh.reduce((ms, e) => {
    if (e.k === 'raroll') return ms + RA_SHOW.roll + (e.o ? RA_SHOW.open : 0);
    if (e.k !== 'ramove') return ms;
    return ms + Math.max(1, e.z - Math.max(0, e.v)) * RA_SHOW.step + (e.to ? RA_SHOW.kick : 0);
  }, 0);
