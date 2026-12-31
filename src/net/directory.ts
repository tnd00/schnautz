/*
 * Verzeichnis offener Tische (2.16) in Supabase (Projekt „cards“): Der Gastgeber meldet seinen Tisch, solange er offen
 * ist, alle anderen lesen die Liste. Alles läuft über RPC, der öffentliche Schlüssel darf nur diese Funktionen rufen.
 * Einträge verfallen nach 90 s ohne Meldung, deshalb gibt es kein Abmelden beim Schließen der Seite. Nachgeladen aus
 * src/net/host.ts und der Startseite, nie statisch importieren.
 */
import type { Peer } from 'peerjs';
import { act } from '../game/actions';
import { GAMES, ruleTags } from '../game/games';
import { cut } from '../game/names-filter';
import { openGuard } from '../game/open-guard';
import { banKey, freeGame, openSeats } from '../game/seats';
import { isAcc, seatLimit } from '../game/state';
import type { GameKind, State } from '../game/types';
import { APP_VERSION } from '../content/version';
import { NET_TEXT } from '../content/texts/ui-core';
import { App } from '../ui/app';
import { isApp } from '../ui/native';
import { LS } from '../ui/storage';
import { deviceHash, deviceId } from './device';
import { cleanName } from './ids';
import { chainOf, heirsOf, newKey, setChain, setHeirs, type Heir } from './dirkeys';
import { noLive } from './nolive';
import { toast } from '../ui/feedback';
import { H, hostCommit, hostSend } from './host';

/** Ort und öffentlicher Schlüssel wie in src/net/stats.ts */
const BASE = 'https://qmaepdlgaqsdhfbeowih.supabase.co/rest/v1/rpc/';
const KEY = 'sb_publishable__kQMZsP3jLjn_4B5s5LpGA_kWuMl-q_';

/** Ohne Änderung höchstens so oft melden, mit Änderung nie öfter als MIN_MS */
const EVERY_MS = 30_000;
const MIN_MS = 10_000;
/**
 * W100: Eine Meldung keine 5 s nach der letzten übernommenen verwirft der Server still und antwortet trotzdem mit 200.
 * Für einen Einsatz zählt eine Antwort deshalb nur, wenn die Meldung so lange nach der vorigen hinausging
 */
const SURE_MS = 6000;
/** 2.30: Kam so lange kein Takt (alle 5 s), stand die Seite still, etwa das Handy im Hintergrund */
const STILL_MS = 20_000;

/** Nur mit dem Testparameter ?peerhost= kürzt ?callms=<Faktor> die Uhren um den Einsatz (E2E) */
export function testMs(ms: number): number {
  const q = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
  const f = Number(q.get('callms'));
  return q.has('peerhost') && f > 0 ? ms * f : ms;
}

export interface OpenRow {
  code: string;
  spiel: GameKind;
  frei: number;
  plaetze: number;
  laeuft: boolean;
  gastgeber: string;
  kennung: string;
  /** W37: Grundeinsatz, nur für die App. Fehlt bei Tischen ohne Einsatz und vor der Migration 20261210160000 */
  stake?: number | null;
  /** W57: Sonderregeln als `key` oder `key=wert` (ruleTags), nur für die App, fehlt vor der Migration 20261210200000 */
  regeln?: string[] | null;
}

/** Gleiches Tor wie das Spiel-Log (logStats in host.ts), dazu `dirtest` nur für E2E */
export function dirAllowed(): boolean {
  if (import.meta.env.VITE_UPDATE_BASE || typeof location === 'undefined') return false;
  return LS.get<string>('dirtest', '') === '1' || location.hostname === 'tnd00.github.io' || isApp();
}

const rpc = (name: string, body: unknown, keepalive = false): Promise<Response> =>
  fetch(BASE + name, {
    method: 'POST',
    keepalive,
    headers: { apikey: KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

/** Schlüssel des Eintrags je Tischcode, gemerkt, damit Neuladen denselben Eintrag weiterführt */
function tableKeys(code: string): string[] {
  const old = chainOf(code);
  if (old.length) return old;
  const keys = [newKey()];
  setChain(code, keys);
  return keys;
}

/**
 * 2.30: Jeder Mensch am Tisch außer dem Gastgeber hat einen eigenen Schlüssel, mit dem er den Eintrag nach einem Absturz
 * übernehmen darf (`p_nachfolger`). Er hängt am Platz, nicht an der Verbindung: Jede Meldung ersetzt die Liste beim
 * Server, und fiele der Gastgeber aus, solange sie leer ist, bekäme eine Stunde lang niemand den Tisch.
 */
function heirs(st: State, code: string): Heir[] {
  const old = heirsOf(code);
  const now: Record<string, Heir> = {};
  for (const p of st.players) {
    const of = H.keys[p.id];
    if (p.bot || p.id === st.host || !of) continue;
    now[p.id] = old[p.id]?.of === of ? old[p.id] : { k: newKey(), of };
  }
  setHeirs(code, now);
  handKeys(now);
  return Object.values(now);
}

/** Erst wenn der Server ihn sicher kennt, sonst tauschte ein Gast einen gültigen gegen einen, der noch nichts wert ist */
function handKeys(all: Readonly<Record<string, Heir>>): void {
  for (const [pid, { k, ok }] of Object.entries(all)) {
    const conn = H.conns.get(pid);
    const ci = conn && H.info.get(conn);
    if (!ok || !conn?.open || !ci || ci.dirkey === k) continue;
    ci.dirkey = k;
    hostSend(conn, { t: 'dirkey', k });
  }
}

/** Eine Meldung mit diesen Schlüsseln hat der Server übernommen */
function heirsKnown(code: string, keys: readonly string[]): void {
  const all = heirsOf(code);
  for (const h of Object.values(all)) if (keys.includes(h.k)) h.ok = true;
  setHeirs(code, all);
  handKeys(all);
}

/** Zuletzt gemeldeter Stand (Code, frei, läuft, Spiel, Gastgeber) und wann */
let sentSig = '';
/** Hinweis bei abgelehntem Eintrag schon gezeigt */
let warned = false;
/** Letzte Meldung abgelehnt */
let refused = false;
let sentAt = 0;
/** W114: Wievielte Meldung das war, mit einer höheren Nummer können zwei gleichzeitig unterwegs sein */
let sentNr = 0;

/** W100: Was der Server über die Konten am Tisch weiß, nur an Tischen mit Einsatz gebraucht */
const D = {
  st: null as State | null,
  /** Letzte Antwort oder Beginn als Gastgeber, davor kann eine Meldung des Vorgängers liegen */
  base: 0,
  /** Bestätigte Konten (stakeSig), leer heißt unklar */
  sure: '',
  /** Zuletzt gemeldet (stakeSig) und mit welcher Meldung zuerst: Ältere bestätigen das nicht mehr */
  last: '',
  from: 0,
  /** Letzte Absage */
  no: 0,
  /** 2.30: Der Server hat diesen Gastgeber schon einmal angenommen oder seinen Schlüssel verworfen (`lost`) */
  heard: false,
  /** 2.30: Der Schlüssel dieses Gastgebers gilt nicht mehr (PT410), der Eintrag gehört jemand anderem */
  lost: false,
  /** Die letzte Meldung ist abgelehnt, die nächste kann wieder durchgehen */
  miss: false,
  /** Letzter Takt oder letzte Antwort des Vermittlungsservers an `peer` */
  at: 0,
  peer: null as Peer | null,
  /** W114: Zuletzt gemeldete Nummer, undefined ohne, null heißt von diesem Gastgeber noch nichts */
  n: null as number | null | undefined,
  /** W114: Alle sind bereit, gemeldet wird schon die Nummer der nächsten Partie (dirNext) */
  next: false,
};

/** W114: Nur call.ts, solange der Start auf den Server wartet */
export const dirNext = (on: boolean): void => void (D.next = on);

/** W114: Kennt der Server p_since und p_n? Ab dem ersten Nein in dieser Sitzung nie mehr mitschicken */
let nummerOk = true;
/** Darüber nimmt er keine an (tisch_nummer.sql) */
const N_MAX = 100_000;
/**
 * W114: Beginn des Abends und Nummer der Partie, die läuft, zuletzt lief oder gleich beginnt, nur um Coins. Der Server
 * lässt niemanden für eine spätere bezahlen. Nach einem Wechsel stammt beides vom vorigen Gastgeber, und eine krumme Zahl
 * kostete den ganzen Eintrag
 */
function nummerOf(st: State): { p_since?: number; p_n?: number } {
  const { since = 0, starts = 0 } = st.evening ?? {};
  const n = starts + (D.next ? 1 : 0);
  const ok = Number.isSafeInteger(since) && since > 0 && Number.isInteger(n) && n >= 0 && n <= N_MAX;
  return nummerOk && st.rules.stake && ok ? { p_since: since, p_n: n } : {};
}

/** Was beim ersten Setzen für die Partie festgeschrieben wird, dazu ihre Nummer (W114) */
const stakeSig = (st: State, code: string): string =>
  st.rules.stake ? JSON.stringify([code, st.game, st.rules.stake, kontenOf(st, 8), nummerOf(st)]) : '';

/**
 * W100: Kennt der Server genau diese Konten? `no`: Eine Meldung seit `from` ist abgelehnt. Eine Störung oder langsame
 * Antwort heißt warten (call.ts, höchstens CALL.confirm): Seit W114 hängt jeder Start an einer Antwort, nicht nur einer
 * mit neuen Konten
 */
export function dirSure(st: State, code: string, from: number): 'ok' | 'wait' | 'no' {
  if (!dirAllowed() || noLive()) return 'ok';
  if (D.st === st && D.sure === stakeSig(st, code)) return 'ok';
  return D.no > from ? 'no' : 'wait';
}

/**
 * 2.30: Hat der Server über diesen Gastgeber noch nichts gesagt? Vorher kann kein Gast sein Konto beweisen, nach einem
 * Absturz bis zu 75 s lang, weil er den vorigen Gastgeber noch für da hält
 */
export const dirEarly = (st: State): boolean => dirAllowed() && !noLive() && !(D.st === st && D.heard);

/**
 * 2.30: Hat der Server diesen Tisch abgelehnt? Zählt nur bei der Meldung: Sie schickt nach einem Wechsel alten und neuen
 * Schlüssel mit, eine verlorene Antwort führt dort also nie zu PT410 (anders bei `belege`)
 */
export const dirLost = (st: State): boolean => D.st === st && D.lost;

/** W134: Steht der offene Tisch gerade nicht in der Liste? `gone` heißt, der Eintrag gehört jemand anderem. Eine Störung zählt nicht */
export const dirListing = (st: State): 'missing' | 'gone' | undefined =>
  D.st !== st || !st.rules.open ? undefined : D.lost ? 'gone' : D.miss ? 'missing' : undefined;

/**
 * W37 Nachtrag: Konto-Kennungen der Plätze für die Spalte `konten`, nur an Tischen mit Einsatz (sonst leer, dann darf
 * niemand setzen). Nur gültige UUIDs, klein, ohne Doppelte, höchstens `max` (so viele Plätze, wie gemeldet werden).
 * Auch KI-Plätze, die jemand mit Konto verlassen hat, denn der Platz gehört ihm weiter (keyOnly in seats.ts)
 * R1: Für eine Partie ohne Einsatz darf niemand nachträglich setzen, sonst zahlten zwei Dazugekommene in einen Topf. Die
 * Liste bleibt leer, bis alle für die nächste bereit sind, deren Nummer dann mitgeht (Absprache mit server, 30.12.2026)
 */
export const kontenOf = (st: State, max: number): string[] =>
  st.rules.stake && (D.next || !freeGame(st))
    ? [...new Set(st.players.flatMap((p) => (isAcc(p.acc) ? [p.acc.toLowerCase()] : [])))].slice(0, Math.max(0, max))
    : [];

/** W57: Abweichungen vom Standard, nur wenn es welche gibt */
const regelnOf = (st: State): { p_regeln?: string[] } => {
  const t = ruleTags(st.rules, st.game);
  return t.length ? { p_regeln: t } : {};
};

/** W74: Figur des Gastgebers als Kennung wie an der Brücke (`avatar.🦊`), nur wenn er eine trägt und der Server sie kennt */
let avatarOk = true;
const avatarOf = (st: State): { p_avatar?: string } => {
  const a = st.players.find((p) => p.id === st.host)?.cosm?.avatar;
  return avatarOk && a ? { p_avatar: `avatar.${a}` } : {};
};

/** Fehlercode einer PostgREST-Antwort, ohne den Körper für andere Leser zu verbrauchen */
const codeOf = (res: Response): Promise<unknown> =>
  res
    .clone()
    .json()
    .then(
      (o: { code?: unknown } | null) => o?.code,
      () => undefined,
    );

const hostName = (st: State): string => cut(st.players.find((p) => p.id === st.host)?.name ?? '', 16);

/**
 * 2.30: Nach einem Stillstand hat vielleicht schon ein Nachfolger den Tisch. Eine Meldung mit dem alten Schlüssel hielte
 * ihn weitere 75 s auf. Deshalb erst neu beim Vermittlungsserver anmelden: Gehört der Code noch hierher, geht es nach dem
 * `open` weiter (keepSignal), sonst übernimmt checkRival in host.ts.
 */
function stoodStill(): boolean {
  if (D.peer !== H.peer) {
    D.peer = H.peer;
    D.at = 0;
    D.peer?.on('open', () => (D.at = Date.now()));
  }
  const was = D.at;
  D.at = Date.now();
  return !!was && D.at - was > STILL_MS;
}

/** Gastgeber: bei jeder Änderung und alle 5 s, solange der Tisch offen ist oder es eben noch war. */
export function dirTick(st: State, code: string, close?: boolean): void {
  if (!dirAllowed() || noLive()) return;
  if (close || !st.rules.open) {
    if (!H.dirOn) return;
    H.dirOn = false;
    sentSig = '';
    sentAt = 0;
    refused = false;
    D.st = null;
    setHeirs(code, {});
    // Ist die Antwort auf einen Wechsel noch offen, gilt vielleicht schon der neue
    for (const k of tableKeys(code).slice(0, 2))
      rpc('tisch_schliessen', { p_code: code, p_schluessel: k }, true).catch(() => undefined);
    return;
  }
  // Ohne Wächter weist der Gastgeber alle Gäste ab, dann gehört der Tisch nicht ins Verzeichnis
  if (!openGuard()) return;
  // Privat war kein Stillstand, sonst meldete sich der Gastgeber beim Wiederöffnen kurz ab
  if (!H.dirOn) D.at = 0;
  H.dirOn = true;
  // Übernehmen kann nur, wer noch am Tisch sitzt. Allein bliebe ein versteckter Tab, dessen Uhren der Browser auf eine
  // Runde je Minute drosselt, sonst ständig abgemeldet
  const still = stoodStill() && st.players.some((p) => !p.bot && p.id !== st.host);
  // Um Coins beginnt erst wieder etwas, wenn der Server den Tisch noch einmal bestätigt hat
  if (still) D.sure = '';
  // Ohne Vermittlungsserver kommt niemand herein, und vielleicht hat schon ein Nachfolger den Code
  if (!H.peer?.open) return;
  if (still) return H.peer.disconnect();
  const frei = openSeats(st);
  const laeuft = st.phase !== 'lobby';
  const next = heirs(st, code);
  const keys = next.map((h) => h.k);
  const fresh = !refused && next.some((h) => !h.ok);
  const sig = JSON.stringify([
    code,
    frei,
    laeuft,
    st.game,
    hostName(st),
    kontenOf(st, 8),
    ruleTags(st.rules, st.game),
    keys,
    tableKeys(code).length,
  ]);
  const now = Date.now();
  if (D.st !== st)
    Object.assign(D, { st, base: now, sure: '', last: '', no: 0, heard: false, lost: false, miss: false, n: null });
  const konten = stakeSig(st, code);
  const gap = testMs(SURE_MS);
  // W114: Eine höhere Nummer nimmt der Server immer und ganz an, darauf wartet beim Start der ganze Tisch. Eine kleinere
  // verwürfe er keine 5 s nach der letzten Meldung, sie wartet also wie jede Änderung. Sind bis dahin wieder alle bereit,
  // gilt die Bestätigung von eben weiter (`sure`), denn dazwischen hat er nichts anderes gehört
  const nummer = nummerOf(st);
  const higher = nummer.p_n !== undefined && D.n !== null && nummer.p_n > (D.n ?? -1);
  const news = konten
    ? higher || ((sig !== sentSig || konten !== D.sure || fresh) && now - Math.max(sentAt, D.base) >= gap)
    : (sig !== sentSig || fresh) && now - sentAt >= MIN_MS;
  if (sentAt && now - sentAt < EVERY_MS && !news) return;
  const counts = higher || now - D.base >= gap;
  // Einen Wechsel übernimmt der Server immer, und die Schlüssel der Gäste vom vorigen Gastgeber sind damit wertlos
  const change = tableKeys(code).length > 1;
  sentSig = sig;
  sentAt = now;
  if (D.sure !== konten) D.sure = '';
  D.n = nummer.p_n;
  const nr = ++sentNr;
  if (D.last !== konten) Object.assign(D, { last: konten, from: nr });
  void melden(st, code, frei, laeuft, keys, nummer)
    .catch(() => null)
    .then((ok) => {
      // Ohne Antwort oder zu früh: bald noch einmal, eine Absage wartet auf die nächste halbe Minute
      if (ok === null || ok === 'soon') sentSig = '';
      refused = ok === false || ok === 'lost';
      if (ok === true && (counts || change)) heirsKnown(code, keys);
      if (D.st !== st) return;
      D.base = Date.now();
      D.miss = ok === false;
      // Eine andere Absage (etwa zu viele Tische hinter einer Adresse) kann gleich vorbei sein, und bis dahin kann kein
      // Gast sein Konto beweisen. Also läuft um Coins auch keine Frist für ihn
      if (ok === true || ok === 'lost') Object.assign(D, { heard: true, lost: ok === 'lost' });
      // W114: Danach ging schon etwas anderes hinaus. Kam das zuerst an, ist offen, was gilt
      if (nr < D.from) {
        if (D.sure !== konten) D.sure = '';
        return;
      }
      if (ok === 'soon' || ok === null) return;
      if (ok !== true) D.no = D.base;
      else if (counts) D.sure = konten;
    });
}

/**
 * true, wenn der Server die Meldung angenommen hat, `soon`, wenn für ihn der alte Gastgeber noch da sein kann oder sie zu
 * schnell kam, `lost`,
 * wenn der Tisch jemand anderem gehört, null bei einer Störung
 */
async function melden(
  st: State,
  code: string,
  frei: number,
  laeuft: boolean,
  keys: readonly string[],
  nummer: ReturnType<typeof nummerOf>,
): Promise<boolean | 'soon' | 'lost' | null> {
  const me = st.players.find((p) => p.id === App.me);
  if (me && !me.dh) {
    const dh = await deviceHash();
    // Gleich allen schicken, sonst kann man den Gastgeber an einem ruhigen Tisch erst nach dem nächsten Zug blockieren
    if (dh) {
      me.dh = dh;
      if (H.st === st) hostCommit();
    }
  }
  const plaetze = Math.min(8, laeuft ? st.players.length : seatLimit(st));
  const [key, neu] = tableKeys(code);
  const body = {
    p_code: code,
    p_schluessel: key,
    ...(neu ? { p_neu: neu } : {}),
    p_nachfolger: keys,
    p_spiel: st.game,
    p_frei: frei,
    p_plaetze: plaetze,
    p_laeuft: laeuft,
    p_gastgeber: hostName(st),
    p_version: APP_VERSION,
    p_kennung: st.players.find((p) => p.id === st.host)?.dh ?? '',
    // W45: Der Server rechnet die Kennung daraus nach, eine fremde lässt sich so nicht eintragen
    p_geraet: deviceId(),
    p_leute: st.players.flatMap((p) => (!p.bot && p.dh ? [p.dh] : [])).slice(0, 8),
    // W37: nur mit Einsatz, so passt der Aufruf auch zur Datenbank vor der Migration 20261210160000
    // Die Konten ebenso, jede Meldung ersetzt die Liste
    ...(st.rules.stake ? { p_stake: st.rules.stake, p_konten: kontenOf(st, plaetze) } : {}),
    // W57: Sonderregeln für die App, nur wenn es welche gibt (passt so auch zur Datenbank vor 20261210200000)
    ...regelnOf(st),
    ...avatarOf(st),
    ...nummer,
  };
  let res = await rpc('tisch_melden', body);
  // Kennt die Datenbank eine Angabe noch nicht, lehnt PostgREST den ganzen Aufruf ab (PGRST202) und sagt nicht, welche.
  // Dann sofort ohne sie und in dieser Sitzung nie mehr mit, damit der Tisch in der Liste bleibt. Erst ohne Nummer
  // (W114), denn jede Datenbank, die sie kennt, kennt auch p_avatar (W74)
  const unknown = async () => res.status === 404 && (await codeOf(res)) === 'PGRST202';
  if ('p_n' in body && (await unknown())) {
    nummerOk = false;
    delete body.p_since;
    delete body.p_n;
    res = await rpc('tisch_melden', body);
  }
  if ('p_avatar' in body && (await unknown())) {
    avatarOk = false;
    delete body.p_avatar;
    res = await rpc('tisch_melden', body);
  }
  if (!res.ok) {
    // Nachfolger nach einem Absturz: Bis 75 s nach der letzten Meldung gilt nur der alte Schlüssel
    const no = await codeOf(res);
    if (no === 'PT409') return 'soon';
    // Eine Meldung von vor einem Schlüsselwechsel kann spät ankommen, dann sagt PT410 nichts über den Schlüssel von jetzt
    const has = chainOf(code);
    if (no === 'PT410' && (has[0] !== key || has[1] !== neu)) return null;
    // 2.30: Eine Störung ist keine Absage, sonst liefe um Coins eine Frist, in der niemand sein Konto beweisen kann
    if (res.status >= 500 || res.status === 429) return null;
    // Abgelehnt (etwa drei Tische hinter einer Adresse oder Name gesperrt): einmal sagen, nicht bei jedem Versuch
    if (!warned) {
      warned = true;
      toast(no === 'PT410' ? NET_TEXT.dirGone : NET_TEXT.dirMissing);
    }
    return no === 'PT410' ? 'lost' : false;
  }
  warned = false;
  // Einen Wechsel übernimmt der Server auch keine 5 s nach der letzten Meldung, 200 heißt hier also immer: gilt.
  // Hat eine Übergabe die Kette inzwischen geändert, bleibt sie stehen
  const now = chainOf(code);
  if (neu && now[0] === key && now[1] === neu) setChain(code, now.slice(1));
  const out = (await res.json()) as { gesperrt?: unknown; verworfen?: unknown };
  // Zu schnell nach der letzten Meldung (seit Migration 60 steht es da): Diese Konten und Schlüssel hat er nicht. Die
  // Sperren gelten trotzdem
  const ok = out?.verworfen === true ? 'soon' : true;
  const banned = Array.isArray(out?.gesperrt) ? out.gesperrt.filter((x): x is string => typeof x === 'string') : [];
  if (!banned.length) return ok;
  // Die Liste kommt bei jeder Meldung wieder, doppelte Einträge würden ältere Sperren aus der Liste drängen
  for (const dh of banned) if (!st.ban?.includes(dh)) banKey(st, dh);
  if (st.phase !== 'lobby') return ok;
  const out2 = st.players.filter((p) => !p.bot && p.id !== st.host && p.dh && banned.includes(p.dh));
  for (const p of out2) act(st, App.me, { type: 'kick', id: p.id });
  if (out2.length) hostCommit();
  return ok;
}

/** Je Konto ja oder nein, null heißt unklar. `soon`: Der Server nimmt die Frage noch nicht an, gleich noch einmal */
export type Belege = (boolean | null)[] | 'soon' | null;

/**
 * 2.30: Fragt den Server nach Konten an diesem Tisch, die Antworten in derselben Reihenfolge. Mit `belege`, ob sich das
 * Konto mit genau diesem Einmalwert angemeldet hat, mit `since` und `n`, ob es für die Partie gesetzt hat. `end` ist die
 * letzte Frage, danach kann es das für diese Partie nicht mehr. Nur false heißt nein: Ein Fehler, eine krumme Antwort
 * oder ein leerer Eintrag ist nie ein Nein.
 */
export async function belege(
  code: string,
  konten: readonly string[],
  q: { belege: readonly string[] } | { since: number; n: number; end?: true },
): Promise<Belege> {
  const own = 'belege' in q;
  const res = await rpc('tisch_belege', {
    p_code: code,
    p_schluessel: tableKeys(code)[0],
    p_konten: konten,
    ...(own ? { p_belege: q.belege } : { p_since: q.since, p_n: q.n, ...(q.end ? { p_endgueltig: true } : {}) }),
  }).catch(() => null);
  if (!res) return null;
  if (!res.ok) return res.status === 409 && (await codeOf(res)) === 'PT409' ? 'soon' : null;
  const o = (await res.json().catch(() => null)) as { belegt?: unknown; gesetzt?: unknown } | null;
  const list = own ? o?.belegt : o?.gesetzt;
  if (!Array.isArray(list) || list.length !== konten.length) return null;
  return list.map((x) => (typeof x === 'boolean' ? x : null));
}

const isRow = (r: unknown): r is OpenRow => {
  const o = r as Record<string, unknown> | null;
  return (
    !!o &&
    typeof o.code === 'string' &&
    GAMES.includes(o.spiel as GameKind) &&
    typeof o.frei === 'number' &&
    typeof o.plaetze === 'number' &&
    typeof o.laeuft === 'boolean' &&
    typeof o.gastgeber === 'string' &&
    typeof o.kennung === 'string' &&
    (o.stake == null || typeof o.stake === 'number') &&
    (o.regeln == null || (Array.isArray(o.regeln) && o.regeln.every((x) => typeof x === 'string')))
  );
};

/** Offene Tische dieser Version. Fehler heißen leere Liste. */
export async function listTables(): Promise<OpenRow[]> {
  if (!dirAllowed()) return [];
  try {
    const res = await rpc('offene_tische', { p_version: APP_VERSION });
    if (!res.ok) return [];
    const rows: unknown = await res.json();
    // W100: Um Coins geht es nur in der App
    // Den Namen schreibt ein Fremder: Richtungszeichen drehten ihn sonst am Filter des Servers vorbei
    return Array.isArray(rows)
      ? rows
          .filter(isRow)
          .filter((r) => isApp() || !r.stake)
          .map((r) => ({ ...r, gastgeber: cleanName(r.gastgeber) }))
      : [];
  } catch {
    return [];
  }
}

/** Höchstens so lang geht eine gemeldete Chatnachricht mit (W34) */
export const REPORT_TEXT_MAX = 240;
/** Längere Namen lehnt `meldung` ab */
const REPORT_NAME_MAX = 24;

/**
 * Tisch oder Person melden. true, wenn die Meldung angekommen ist, null, wenn dieses Gerät oder Netz gerade schon viel
 * gemeldet hat (42501), sonst false. `text` (W34): die gemeldete Chatnachricht, macht
 * daraus eine Meldung der Art `chat`, die auch an privaten Tischen geht. Ohne `text` bleiben die Felder weg, so passt
 * der Aufruf auch zur Datenbank vor der Migration 20261210140000.
 */
export async function report(
  code: string,
  name: string,
  grund: 'name' | 'verhalten' | 'spam',
  gemeldet?: string,
  text?: string,
): Promise<boolean | null> {
  if (!dirAllowed() || noLive()) return false;
  const chat = cut(text?.trim() ?? '', REPORT_TEXT_MAX);
  try {
    const res = await rpc('meldung', {
      p_code: code,
      p_name: cut(name, REPORT_NAME_MAX),
      p_grund: grund,
      p_melder: await deviceHash(),
      p_gemeldet: gemeldet ?? null,
      ...(chat ? { p_kind: 'chat', p_text: chat } : {}),
    });
    return res.ok || ((await codeOf(res)) === '42501' ? null : false);
  } catch {
    return false;
  }
}
