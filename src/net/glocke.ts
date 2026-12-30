/*
 * Klingelstreich am Gastgeber und am Gerät: Wer hat zuerst geklingelt? Gerechnet wird in src/game/glocke-zeit.ts, hier
 * hängen Netz, Uhr und KI daran. Lädt mit dem Stück src/ui/glocke und trägt sich in `H.gl` ein.
 *
 * AM GERÄT: Der Tisch meldet drei Zeitpunkte einer Uhr, der Browser aus requestAnimationFrame und event.timeStamp, die
 *   App aus ihrem Bildschirmtakt: glSeen (Bild ist zu sehen), glAim und glRing (Berührung), glQuiet (bis hier kam nichts).
 *   Verschickt werden nur Abstände, als eigene Nachricht `gl` und nicht als Aktion: Zehn Meldungen je Sekunde dürfen
 *   weder Zugsperre noch Versand auslösen.
 *
 * BEIM GASTGEBER: Läuft ein Rennen, erfährt das niemand, es steht deshalb nur hier. Umdrehen ruht dann (`GL_GATE`), bis
 *   das Urteil da ist. Nach Neuladen und Gastgeberwechsel beginnt das Rennen um eine liegende Fünf neu.
 */
import { botGlHit } from '../bots/glocke';
import { act } from '../game/actions';
import { GL_GATE, glCheck, glIn, glNew } from '../game/glocke';
import type { GlClaim, GlState } from '../game/glocke-typen';
import {
  GL_FLIP_MS,
  GL_GRACE_MS,
  type GlRace,
  type GlSeen,
  glClaim,
  glDeadline,
  glHit,
  glHot,
  glOffset,
  glRace,
  glStill,
  glVerdict,
} from '../game/glocke-zeit';
import { pIdx } from '../game/state';
import type { State } from '../game/types';
import { App } from '../ui/app';
import type { Timer } from '../ui/dom';
import { BOTS } from './bots';
import { G, sendToHost } from './guest';
import { H, hostCommit } from './host';
import { ffwdInLog } from './pace';
import { allowBurst } from './rate';

/** So lange fliegen die Karten nach einem Urteil, vorher dreht niemand um */
export const GL_FLY_MS = 900;
/** So viel früher darf die nächste Karte kommen, als die letzte beim Gastgeber zu sehen ist: Uhren gehen ungenau */
const EARLY_MS = 150;
/** Meldungen je Sekunde und Platz, gebraucht werden zehn */
const RATE = 25;

// --- Gastgeber ---

const S = {
  of: null as State | null,
  /** Letztes verarbeitetes Bild und ob dort eine Fünf lag */
  t: 0,
  five: undefined as number | undefined,
  races: [] as GlRace[],
  /** Wann die KIs klingeln: Bild, das sie meinen, und Zeitpunkt */
  plan: new Map<string, { bild: number; um: number; five: boolean; timer: Timer }>(),
  /** Bis dahin dreht niemand um */
  free: 0,
  judge: null as Timer | null,
  /** Wem die Karten vorgelesen werden, wer also länger braucht */
  slow: new Set<string>(),
};

const drop = (id: string): void => {
  clearTimeout(S.plan.get(id)?.timer);
  S.plan.delete(id);
};

function clear(): void {
  for (const id of [...S.plan.keys()]) drop(id);
  if (S.judge) clearTimeout(S.judge);
  S.judge = null;
  S.races = [];
}

const playing = (): GlState | null => {
  const st = H.st;
  return App.role === 'host' && st === S.of && st?.game === 'glocke' && st.phase === 'play' ? (st.gl ?? null) : null;
};

/** Vor jedem Versand (hostCommit): Zeigt der Stand ein neues Bild? */
function sync(st: State): void {
  const g = st.game === 'glocke' && st.phase === 'play' ? st.gl : null;
  if (st !== S.of || !g) {
    clear();
    S.slow.clear();
    Object.assign(S, { of: g ? st : null, t: 0, five: undefined, free: 0 });
  }
  if (!g || g.t === S.t) return;
  const now = Date.now();
  const flip = glNew(st);
  // Umgedreht ist die Karte erst, wenn alle sie zugleich sehen. Alles andere (Haufen weg) gilt sofort
  const at = (g.at = now + (S.t && flip ? GL_FLIP_MS : 0));
  if (g.ab > S.t) {
    clear();
    if (S.t) S.free = now + GL_FLY_MS;
  }
  H.memoUntil = Math.max(H.memoUntil, at);
  const da = glIn(g);
  const war = S.five !== undefined;
  if (g.five !== undefined && g.five !== S.five) {
    const ids = da.filter((id) => {
      const p = st.players[pIdx(st, id)];
      return p?.bot || (p?.online && !p.away);
    });
    S.races.push(glRace(g.five, at, ids));
  }
  for (const r of S.races) if (r.bild !== g.five) r.end ??= at;
  S.t = g.t;
  S.five = g.five;
  const kis = da.filter((id) => st.players[pIdx(st, id)]?.bot);
  for (const id of kis) plan(st, g, id, at, war, kis.length);
}

/** Die KI schaut hin und plant ihren Schlag. Wer die Fünf schon übersehen hat, schaut nur jedes zweite Mal noch einmal hin */
function plan(st: State, g: GlState, id: string, at: number, war: boolean, kis: number): void {
  if (BOTS.hold) return;
  const old = S.plan.get(id);
  // Fünf zugedeckt oder verzählt und schon ein neues Bild: Nur wer den Finger in Bewegung hat, klingelt noch
  if (old && old.bild !== g.five && old.um > at + GL_GRACE_MS) drop(id);
  if (S.plan.has(id) || (g.five !== undefined && war && Math.random() < 0.5)) return;
  const ms = botGlHit(g, 'normal', undefined, kis);
  if (ms === null) return;
  const bild = g.five ?? g.t;
  const um = at + (ffwdInLog(st.log) ? ms / 2 : ms);
  const timer = setTimeout(() => {
    S.plan.delete(id);
    if (BOTS.hold) return;
    const r = S.races.find((x) => x.bild === bild);
    hit(id, { bild, ms: Math.round(um - (r?.at ?? at)) });
  }, um - Date.now());
  S.plan.set(id, { bild, um, five: g.five !== undefined, timer });
}

/** Ein Schlag ist angekommen */
function hit(id: string, c: GlClaim): void {
  const g = playing();
  const st = S.of;
  if (!g || !st || !g.P[id]) return;
  const was = glCheck(g, id, c);
  if (was === 'late') return;
  const p = st.players[pIdx(st, id)];
  if (p?.away) act(st, id, { type: 'here' });
  if (was === 'false') {
    if (!act(st, id, { type: 'glhit', bild: c.bild })) hostCommit();
    return;
  }
  // Wer erst während der Fünf zurückkam, spielt mit
  const r = S.races.find((x) => x.bild === c.bild);
  if (r && !r.ids.includes(id)) r.ids = [...r.ids, id];
  if (glHit(S.races, id, c, Date.now())) judge();
}

/** Urteilen, sobald niemand mehr schneller gewesen sein kann */
function judge(): void {
  const st = S.of;
  if (!st || !playing()) return;
  const now = Date.now();
  // Was die KIs vorhaben, weiß der Gastgeber schon. Sein eigenes Gerät meldet wie alle anderen
  const races = S.races.map((r) => {
    const still = { ...r.still };
    for (const id of r.ids)
      if (st.players[pIdx(st, id)]?.bot) {
        const p = S.plan.get(id);
        still[id] = p?.bild === r.bild ? p.um - r.at : Infinity;
      }
    return { ...r, still, slow: S.slow };
  });
  const v = glVerdict(races, now);
  if (S.judge) clearTimeout(S.judge);
  S.judge = null;
  if (v) {
    S.races = [];
    if (!act(st, st.host, { type: 'gljudge', v }, undefined, true)) hostCommit();
    return;
  }
  const bis = glDeadline(races);
  if (bis !== null) S.judge = setTimeout(judge, Math.max(0, bis - now));
}

function still(id: string, c: GlClaim): void {
  glStill(S.races, id, c);
  if (glHot(S.races)) judge();
}

/** Nachricht eines Geräts, ungeprüft */
function msg(id: string, m: { b?: unknown; ms?: unknown; s?: unknown; v?: unknown }): void {
  if (!playing() || !allowBurst(H.rate, 'gl', id, 1000, Date.now(), RATE)) return;
  if (!Number.isInteger(m.b) || typeof m.ms !== 'number' || !(m.ms >= 0)) return;
  if (m.v === 1) S.slow.add(id);
  const c = { bild: m.b as number, ms: m.ms };
  if (m.s === 1) still(id, c);
  else hit(id, c);
}

/** Läuft gerade ein Rennen, in dem schon jemand geklingelt hat? */
const hot = (): boolean => !!playing() && glHot(S.races);

const shut = (): boolean => hot() || (!!playing() && Date.now() < Math.max(S.free, (S.of?.gl?.at ?? 0) - EARLY_MS));

H.gl = { sync, msg, hot, shut };
GL_GATE.shut = shut;

// --- Gerät ---

const D = {
  seen: [] as GlSeen[],
  /** Bild, für das dieses Gerät schon geklingelt hat */
  rang: 0,
  /** Die Karten werden vorgelesen (App) */
  read: false,
  /** Uhr, in der `seen` steht: die der App oder die des Browsers */
  app: false,
  /** Uhr der App minus die des Browsers */
  off: 0,
};

/**
 * Vor jeder Meldung: In wessen Uhr stehen die Zeiten? Fällt die App auf den Web-Tisch zurück, gelten die Bilder weiter,
 * nur in der anderen Uhr. Ohne Umrechnen läge die Fünf auf dem Tisch weit in der Zukunft und kein Schlag träfe sie.
 * Mit `um`, der Zeit der App bei dieser Meldung
 */
export function glClock(app: boolean, um = 0): void {
  if (app) D.off = um - performance.now();
  if (D.app === app) return;
  D.app = app;
  const d = app ? D.off : -D.off;
  D.seen = D.seen.map((s) => ({ ...s, at: s.at + d, ...(s.read === undefined ? {} : { read: s.read + d }) }));
}

/** Uhr des Gastgebers in eigene Zeit (Date.now) umgerechnet. Ohne Ping (gerade beigetreten) dreht die Karte ganz um */
export function glLocal(at: number): number {
  if (App.role !== 'guest') return at;
  const off = glOffset(G.pings);
  return off === null ? Infinity : at - off;
}

/** Neue Partie oder neuer Tisch: Die Bilder zählen von vorn (glReset in src/ui/glocke/logic.ts) */
export const glForget = (): void => void Object.assign(D, { seen: [], rang: 0, read: false });

/** Dieses Bild ist seit `at` zu sehen. Eine Fünf heißt wie ihr erstes Bild, auch wenn dieses Gerät es verpasst hat */
export function glSeen(g: Pick<GlState, 't' | 'five'>, at: number, read = false): void {
  const bild = g.five ?? g.t;
  D.read = read;
  if (D.seen.at(-1)?.bild !== bild)
    D.seen = [...D.seen.slice(-6), { bild, five: g.five !== undefined, at, ...(read ? { read: Infinity } : {}) }];
}

/** Die Karte zu diesem Bild ist zu Ende vorgelesen */
export function glRead(g: Pick<GlState, 't' | 'five'>, at: number): void {
  const s = D.seen.find((x) => x.bild === (g.five ?? g.t));
  if (s?.read === Infinity) s.read = at;
}

function send(c: GlClaim, quiet: boolean): void {
  const m = { b: c.bild, ms: c.ms, ...(quiet ? { s: 1 as const } : {}), ...(D.read ? { v: 1 as const } : {}) };
  if (App.role === 'host') msg(App.me, m);
  else sendToHost({ t: 'gl', ...m });
}

/** Welches Bild ein Schlag meint, `at` ist der Beginn der Berührung. `again`: Dafür hat dieses Gerät schon geklingelt */
export function glAim(at: number): (GlClaim & { again: boolean }) | null {
  const c = glClaim(D.seen, at);
  return c && { ...c, again: c.bild === D.rang };
}

/** Geklingelt */
export function glRing(c: GlClaim): void {
  D.rang = c.bild;
  send(c, false);
}

/** Wie lange die letzte Fünf bei `at` schon zu sehen war. Vorgelesene Karten zählen anders, dann null */
export function glSinceFive(at: number): number | null {
  const s = D.seen.filter((x) => x.five).at(-1);
  return s && s.read === undefined ? Math.round(at - s.at) : null;
}

/** Bis `at` kam an diesem Gerät keine Berührung */
export function glQuiet(at: number): void {
  const c = glClaim(D.seen, at);
  if (c && c.bild !== D.rang) send(c, true);
}
