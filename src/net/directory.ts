/*
 * Verzeichnis offener Tische (2.16) in Supabase (Projekt „cards“): Der Gastgeber meldet seinen Tisch, solange er offen
 * ist, alle anderen lesen die Liste. Alles läuft über RPC, der öffentliche Schlüssel darf nur diese Funktionen rufen.
 * Einträge verfallen nach 90 s ohne Meldung, deshalb gibt es kein Abmelden beim Schließen der Seite. Nachgeladen aus
 * src/net/host.ts und der Startseite, nie statisch importieren.
 */
import { act } from '../game/actions';
import { GAMES, ruleTags } from '../game/games';
import { cut } from '../game/names-filter';
import { openGuard } from '../game/open-guard';
import { banKey, openSeats } from '../game/seats';
import { isAcc, seatLimit } from '../game/state';
import type { GameKind, State } from '../game/types';
import { APP_VERSION } from '../content/version';
import { NET_TEXT } from '../content/texts/ui-core';
import { App } from '../ui/app';
import { isApp } from '../ui/native';
import { LS } from '../ui/storage';
import { deviceHash, deviceId } from './device';
import { noLive } from './nolive';
import { toast } from '../ui/feedback';
import { H, hostCommit } from './host';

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
/** W100: So lange darf eine Antwort brauchen, dann gilt sie als ausgeblieben */
const ANSWER_MS = 5000;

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
function tableKey(code: string): string {
  const old = LS.get<unknown>('dirkey:' + code, '');
  if (typeof old === 'string' && /^[0-9a-f]{24}$/.test(old)) return old;
  const k = [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join('');
  LS.set('dirkey:' + code, k);
  return k;
}

/** Zuletzt gemeldeter Stand (Code, frei, läuft, Spiel, Gastgeber) und wann */
let sentSig = '';
/** Hinweis bei abgelehntem Eintrag schon gezeigt */
let warned = false;
let sentAt = 0;

/** W100: Was der Server über die Konten am Tisch weiß, nur an Tischen mit Einsatz gebraucht */
const D = {
  st: null as State | null,
  /** Letzte Antwort oder Beginn als Gastgeber, davor kann eine Meldung des Vorgängers liegen */
  base: 0,
  /** Bestätigte Konten (stakeSig), leer heißt unklar */
  sure: '',
  /** Unbeantwortete Meldung seit, 0 ohne */
  out: 0,
  /** Letzte Absage */
  no: 0,
};
/** Was beim ersten Setzen für die Partie festgeschrieben wird */
const stakeSig = (st: State, code: string): string =>
  st.rules.stake ? JSON.stringify([code, st.game, st.rules.stake, kontenOf(st, 8)]) : '';

/** W100: Kennt der Server genau diese Konten? `no`: Eine Meldung seit `from` ist abgelehnt oder unbeantwortet */
export function dirSure(st: State, code: string, from: number): 'ok' | 'wait' | 'no' {
  if (!dirAllowed() || noLive()) return 'ok';
  if (D.st === st && D.sure === stakeSig(st, code)) return 'ok';
  return D.no > from || (D.out >= from && Date.now() - D.out > ANSWER_MS) ? 'no' : 'wait';
}

/**
 * W37 Nachtrag: Konto-Kennungen der Plätze für die Spalte `konten`, nur an Tischen mit Einsatz (sonst leer, dann darf
 * niemand setzen). Nur gültige UUIDs, klein, ohne Doppelte, höchstens `max` (so viele Plätze, wie gemeldet werden).
 * Auch KI-Plätze, die jemand mit Konto verlassen hat, denn der Platz gehört ihm weiter (keyOnly in seats.ts)
 */
export const kontenOf = (st: State, max: number): string[] =>
  st.rules.stake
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

/** Gastgeber: bei jeder Änderung und alle 5 s, solange der Tisch offen ist oder es eben noch war. */
export function dirTick(st: State, code: string, close?: boolean): void {
  if (!dirAllowed() || noLive()) return;
  if (close || !st.rules.open) {
    if (!H.dirOn) return;
    H.dirOn = false;
    sentSig = '';
    sentAt = 0;
    D.st = null;
    rpc('tisch_schliessen', { p_code: code, p_schluessel: tableKey(code) }, true).catch(() => undefined);
    return;
  }
  // Ohne Wächter weist der Gastgeber alle Gäste ab, dann gehört der Tisch nicht ins Verzeichnis
  if (!openGuard()) return;
  H.dirOn = true;
  const frei = openSeats(st);
  const laeuft = st.phase !== 'lobby';
  const sig = JSON.stringify([code, frei, laeuft, st.game, hostName(st), kontenOf(st, 8), ruleTags(st.rules, st.game)]);
  const now = Date.now();
  if (D.st !== st) Object.assign(D, { st, base: now, sure: '', out: 0, no: 0 });
  const konten = stakeSig(st, code);
  const gap = testMs(SURE_MS);
  const news = konten
    ? (sig !== sentSig || konten !== D.sure) && now - Math.max(sentAt, D.base) >= gap
    : sig !== sentSig && now - sentAt >= MIN_MS;
  if (sentAt && now - sentAt < EVERY_MS && !news) return;
  const counts = now - D.base >= gap;
  sentSig = sig;
  sentAt = now;
  if (D.sure !== konten) D.sure = '';
  D.out = now;
  void melden(st, code, frei, laeuft)
    .catch(() => false)
    .then((ok) => {
      if (D.st !== st) return;
      Object.assign(D, { out: 0, base: Date.now() });
      if (!ok) D.no = D.base;
      else if (counts) D.sure = konten;
    });
}

/** true, wenn der Server die Meldung angenommen hat */
async function melden(st: State, code: string, frei: number, laeuft: boolean): Promise<boolean> {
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
  const body = {
    p_code: code,
    p_schluessel: tableKey(code),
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
  };
  let res = await rpc('tisch_melden', body);
  // W74: Kennt die Datenbank p_avatar noch nicht (vor S6), lehnt PostgREST den ganzen Aufruf ab (PGRST202). Dann
  // sofort ohne Avatar und in dieser Sitzung nie mehr mit, damit der Tisch in der Liste bleibt
  if (res.status === 404 && 'p_avatar' in body && (await codeOf(res)) === 'PGRST202') {
    avatarOk = false;
    const rest: Partial<typeof body> = { ...body };
    delete rest.p_avatar;
    res = await rpc('tisch_melden', rest);
  }
  if (!res.ok) {
    // Abgelehnt (etwa drei Tische hinter einer Adresse oder Name gesperrt): einmal sagen, nicht bei jedem Versuch
    if (res.status < 500 && !warned) {
      warned = true;
      toast(NET_TEXT.dirMissing);
    }
    return false;
  }
  warned = false;
  const out = (await res.json()) as { gesperrt?: unknown };
  const banned = Array.isArray(out?.gesperrt) ? out.gesperrt.filter((x): x is string => typeof x === 'string') : [];
  if (!banned.length) return true;
  // Die Liste kommt bei jeder Meldung wieder, doppelte Einträge würden ältere Sperren aus der Liste drängen
  for (const dh of banned) if (!st.ban?.includes(dh)) banKey(st, dh);
  if (st.phase !== 'lobby') return true;
  const out2 = st.players.filter((p) => !p.bot && p.id !== st.host && p.dh && banned.includes(p.dh));
  for (const p of out2) act(st, App.me, { type: 'kick', id: p.id });
  if (out2.length) hostCommit();
  return true;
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
    return Array.isArray(rows) ? rows.filter(isRow).filter((r) => isApp() || !r.stake) : [];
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
