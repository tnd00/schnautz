/*
 * W27: Gastgeber-Wechsel. Geordnet (von Hand weitergeben, Verlassen) schickt der alte Gastgeber dem Nachfolger den
 * ganzen Stand samt Handkarten in Stücken, nur ihm. Erst nach dessen Bestätigung zieht der Tisch um: `moving` an alle,
 * Peer sauber zu (der Code ist beim Server sofort frei), der Nachfolger macht ihn unter demselben Code auf, alle anderen
 * suchen weiter wie nach einem Neuladen. Nach einem Absturz baut der Nachfolger aus seiner letzten Ansicht eine Lobby
 * (lobbyFromView). Nachgeladen aus host.ts, guest.ts und events.ts, nie statisch importieren (einstieg.test.ts).
 */
import type { DataConnection, Peer } from 'peerjs';
import { abortable, abortStake } from '../game/abort';
import { lobbyFromView, quitPlayer, toLobby, unpaidSeat } from '../game/flow';
import { setHost, successorOf } from '../game/seats';
import { addLog, pIdx } from '../game/state';
import type { LogInput, State, View } from '../game/types';
import { fitView, viewFor } from '../game/view';
import { App } from '../ui/app';
import { dlog } from '../ui/devlog';
import { LS } from '../ui/storage';
import { setNet } from '../ui/screens';
import { clearBackMark } from '../ui/update';
import { SEAT } from '../content/texts/seat';
import { hostNote } from '../ui/effects';
import { dropHeir, G, guestStart, guestStop, hostGone, sendToHost } from './guest';
import {
  dropKnock,
  H,
  hostClose,
  hostCommit,
  hostLeaving,
  hostResume,
  hostSend,
  REJOIN_MS,
  stopHostClocks,
} from './host';
import { asChain, chainOf, dropKeys, renewKey, setHeirs } from './dirkeys';
import { genId, PREFIX, peerOptions } from './ids';
import { peerLib } from './peerlib';
import { asMessage, asSavedHost, type HostMessage, type SavedHost } from './protocol';
import { sanitizeState } from './sanitize-view';
// Trägt die Spielshow ein, bevor hier jemand den Tisch übernimmt (lobbyFromView, hostResume)
import './show';
import { guestNet } from './outage';
import { keepSignal, safeDestroy } from './signal';
import { releaseHostLock, tryHostLock } from './tablock';

// Gehört zu diesem Stück, nachgeladen über handover.ts
export { guestPulse, hostPulse, resultSure } from './outage';

/** Stand für den Nachfolger: wie der Speicher des Gastgebers, dazu die Schlüssel fürs Verzeichnis (src/net/dirkeys.ts) */
export interface Handover extends SavedHost {
  dir?: string[];
}

/**
 * Zeichen je Stück. Als JSON im JSON wird ein Zeichen höchstens zu zwei (Anführungszeichen, Backslash) oder drei Bytes
 * (Umlaute, Emoji), 5000 bleibt also sicher unter der PeerJS-Grenze von 16 300 Bytes (tests/unit/handover.test.ts).
 */
export const PART = 5000;
/** Mehr Stücke nimmt der Nachfolger nicht an (rund 1 MB) */
export const MAX_PARTS = 200;
/** So lange wartet der alte Gastgeber auf die Bestätigung, dann der Nächste oder zurück */
export const ACK_MS = 10_000;
/** So lange wartet der Nachfolger nach `moving`, bis der alte Gastgeber seinen Peer zu hat */
const CLOSE_WAIT_MS = 2000;
/** Ein Versuch wie ein Gast: Antwortet unter dem Code ein lebender Gastgeber? */
const PROBE_MS = 6000;
/** Nach einem Absturz übernimmt der Zweite nach dieser Zeit, wenn der Erste es nicht getan hat, der Dritte danach usw. */
export const HEIR_STEP_MS = 30_000;

export function partsOf(text: string, size = PART): string[] {
  const out: string[] = [];
  for (let i = 0; i < text.length; i += size) out.push(text.slice(i, i + size));
  return out;
}

/** Ein Stück vom Draht, streng geprüft. */
export function asPart(m: unknown): { i: number; n: number; part: string } | null {
  const o = asMessage<HostMessage>(m);
  if (o?.t !== 'handover') return null;
  const { i, n, part } = o;
  const ok =
    Number.isInteger(n) &&
    n > 0 &&
    n <= MAX_PARTS &&
    Number.isInteger(i) &&
    i >= 0 &&
    i < n &&
    typeof part === 'string' &&
    part.length <= PART;
  return ok ? { i, n, part } : null;
}

/** Alle `n` Stücke zusammen, sonst null (fehlende Stücke sind Lücken im Feld). */
export function joinParts(buf: readonly (string | undefined)[], n: number): string | null {
  const all = Array.from({ length: n }, (_, i) => buf[i]);
  return all.every((x) => typeof x === 'string') ? all.join('') : null;
}

/**
 * Gelieferten Stand prüfen: Er ist sauber (sanitizeState), gehört zu diesem Tisch, nennt diesen Platz als Gastgeber
 * und hat ihn am Tisch. Code, Platz und Name kommen vom Empfänger, nicht vom Draht.
 */
export function asHandover(text: string, code: string, me: string): Handover | null {
  let x: unknown;
  try {
    x = JSON.parse(text);
  } catch {
    return null;
  }
  const s = asSavedHost(x) as Handover | null;
  // W55: Der Stand kommt vom Draht wie eine Ansicht und landet ebenso als HTML am Tisch
  if (!s || !sanitizeState(s.st) || s.code !== code || s.me !== me || s.st.host !== me) return null;
  const seat = s.st.players[pIdx(s.st, me)];
  if (!seat || seat.bot) return null;
  const own = s.keys && typeof s.keys === 'object' && !Array.isArray(s.keys) ? s.keys : {};
  const keys = Object.fromEntries(Object.entries(own).filter(([, k]) => typeof k === 'string'));
  const h: Handover = { code, me, name: seat.name, st: s.st, keys, ts: Date.now() };
  const dir = asChain(s.dir);
  if (dir.length) h.dir = dir;
  return h;
}

/* ---------- Alter Gastgeber ---------- */

/** Was der alte Gastgeber während der Übergabe festhält, abgekoppelt von `H` */
interface Out {
  st: State;
  peer: Peer;
  conns: Map<string, DataConnection>;
  keys: Record<string, string>;
  code: string;
  me: string;
  name: string;
  /** Neuer Schlüssel für den eigenen Platz, wenn er ein Mensch bleibt (von Hand weitergegeben), sonst leer */
  key: string;
  to: string;
  timer: ReturnType<typeof setTimeout> | null;
  off: (() => void) | null;
  /** 2.30: Der Stand ohne den Wechsel, falls ihn niemand annimmt, und was nach der Übergabe kommt (hostUnpaid) */
  unpaid?: { st: State; gone: () => void };
  /** Frage 89: Der Gastgeber geht selbst aus einer Partie um Coins, mit der Wertung vom Stand beim Gehen */
  leave?: { gone: (end?: View) => void; abort: LogInput };
}

let out: Out | null = null;

/**
 * „Tisch verlassen“ und „Tisch auflösen“ des Gastgebers (src/ui/events.ts): Sitzt noch ein Mensch online am Tisch,
 * übernimmt der, der am längsten da ist. Sonst ist der Tisch für alle zu wie bisher. `slow` (W100): Die Uhr hat den
 * Gastgeber vom Platz genommen (src/net/call.ts). `gone` (watch.leaving) erfährt, ob jemand übernommen hat, `quit` wie
 * bei hostClose.
 */
export function hostLeave(why: 'leave' | 'slow' = 'leave', gone?: (end?: View) => void, quit = false): void {
  const st = H.st;
  const to = st && H.live && H.peer && !out ? successorOf(st) : null;
  if (!st || !to) return hostClose(quit);
  const abort: LogInput = {
    k: 'abort',
    p: App.me,
    game: st.game,
    ...abortStake(st, App.me, st.evening?.starts ?? 0),
  };
  setHost(st, to, why);
  // Wie bei einem Gast, der geht: in der Lobby weg, in der Partie spielt die KI. toBot lässt den Gastgeber aus
  quitPlayer(st, App.me);
  LS.del('host');
  handOff(undefined, gone && { gone, abort });
}

/**
 * 2.30: Der Einsatz des Gastgebers kam nicht an (src/net/unpaid.ts). Der Nachfolger bekommt eine Kopie, auf der die KI
 * den Platz schon hat, `gone` räumt nach seiner Bestätigung hier ab. Antwortet niemand (Handy gesperrt), geht es mit dem
 * eigenen Stand weiter, sonst wäre der Tisch auch für alle zu, die gesetzt haben.
 */
export function hostUnpaid(gone: () => void): void {
  const st = H.st;
  const to = st && H.live && H.peer && !out ? successorOf(st) : null;
  if (!st || !to) return dlog('net', 'Niemand kann übernehmen, der Gastgeber bleibt');
  const next = structuredClone(st);
  setHost(next, to, 'unpaid');
  unpaidSeat(next, App.me);
  hostLeaving();
  H.st = next;
  handOff({ st, gone });
}

/**
 * Der Stand nennt einen anderen als Gastgeber (hostCommit oder hostLeave). Abkoppeln, damit keine KI zieht, keine Uhr
 * läuft, nichts gespeichert wird und ein neuer Tisch in diesem Tab nichts stört, dann den Stand an den Nachfolger.
 */
export function handOff(unpaid?: Out['unpaid'], leave?: Out['leave']): void {
  const st = H.st;
  const peer = H.peer;
  if (!st || !peer || st.host === App.me || out) return;
  const me = App.me;
  // Bleibt der eigene Platz ein Mensch, geht es danach als Gast weiter, mit eigenem Schlüssel statt Namensvergleich
  const key = st.players.some((p) => p.id === me && !p.bot) ? genId('k') : '';
  if (key) H.keys[me] = key;
  out = {
    st,
    peer,
    conns: H.conns,
    keys: H.keys,
    code: App.code,
    me,
    name: App.name,
    key,
    to: '',
    timer: null,
    off: null,
    unpaid,
    leave,
  };
  stopHostClocks();
  dropKnock();
  Object.assign(H, { live: false, st: null, peer: null, conns: new Map() });
  send(out);
}

function send(o: Out): void {
  o.to = o.st.host;
  const conn = o.conns.get(o.to);
  const p = o.st.players[pIdx(o.st, o.to)];
  dlog('net', `Übergabe an ${p?.name ?? o.to}`);
  const h: Handover = { code: o.code, me: o.to, name: p?.name ?? '', st: o.st, keys: o.keys, ts: Date.now() };
  const dir = chainOf(o.code);
  if (dir.length) h.dir = dir;
  const parts = conn?.open && p ? partsOf(JSON.stringify(h)) : [];
  if (conn && parts.length) {
    // Direkt an der Verbindung: hostMsg sieht abgekoppelt nichts mehr
    const onData = (m: unknown) => {
      if (asMessage(m)?.t === 'handover-ok') done(o);
    };
    conn.on('data', onData);
    o.off = () => conn.off('data', onData);
    parts.forEach((part, i) => hostSend(conn, { t: 'handover', i, n: parts.length, part }));
  }
  o.timer = setTimeout(() => failed(o), parts.length ? ACK_MS : 0);
}

function done(o: Out): void {
  if (out !== o) return;
  out = null;
  if (o.timer) clearTimeout(o.timer);
  o.off?.();
  dlog('net', 'Übergabe bestätigt, der Tisch zieht um');
  o.leave?.gone();
  dropKeys(o.code);
  o.conns.forEach((c) => hostSend(c, { t: 'moving', to: o.to }));
  // Kurz warten, damit `moving` noch rausgeht
  safeDestroy(o.peer, 400);
  forget(o.code);
  if (!stillHere(o)) return;
  if (o.key) guestStart(o.code, o.name, o.me, o.key, true, true);
  else o.unpaid?.gone();
}

/** Sitzt dieser Tab noch am übergebenen Tisch? Wer von selbst ging, hat ihn schon verlassen */
const stillHere = (o: Out): boolean => App.role === 'host' && App.code === o.code && !H.st;

/** Die Übergabe hat nicht geklappt, dieser Tab bleibt mit `st` Gastgeber */
function stay(o: Out, st: State): void {
  out = null;
  // Der Stand samt Schlüssel kann trotzdem angekommen sein
  renewKey(o.code);
  // Während der Übergabe hat niemand gezählt, wer sich meldet (hostMsg), sonst gälten gleich alle als weg
  o.conns.forEach((c) => {
    const i = H.info.get(c);
    if (i) i.seen = Date.now();
  });
  Object.assign(H, { st, peer: o.peer, conns: o.conns, keys: o.keys, live: true, leaving: false });
  hostCommit();
  // Ging der Vermittlungsserver derweil verloren, hat das niemand gemerkt (cur in hostOpen). Ohne ihn wäre der Tischcode
  // frei, ein Nachfolger könnte ihn öffnen und es gäbe zwei Gastgeber
  if (!o.peer.open) setNet('reconnecting');
  keepSignal(o.peer, () => H.peer === o.peer);
}

function failed(o: Out): void {
  if (out !== o) return;
  o.off?.();
  o.off = null;
  const st = o.st;
  dlog('net', `Übergabe an ${o.to} kam nicht an`);
  // Den Eintrag zum Wechsel hat bisher nur der Nachfolger gesehen (hostCommit schickt ihn erst nach dem Umzug)
  const e = hostEntry(st, o.to);
  // Von Hand weitergegeben und noch am Tisch: einfach weiter Gastgeber, ohne Eintrag, für alle anderen ändert sich nichts
  if (o.key && stillHere(o)) {
    delete o.keys[o.me];
    if (e) st.log.splice(st.log.indexOf(e), 1);
    st.host = o.me;
    stay(o, st);
    hostNote(SEAT.handFailed(st.players[pIdx(st, o.to)]?.name ?? ''));
    return;
  }
  // Gegangen: der Nächste. Wer nicht antwortet, und der eigene Platz zählen nicht mehr mit
  for (const id of [o.me, o.to]) {
    const p = st.players[pIdx(st, id)];
    if (p && !p.bot) p.online = false;
  }
  const next = successorOf(st, o.to);
  if (next) {
    // Derselbe Eintrag nennt den Nächsten, sonst stünde der Gescheiterte als Gegangener im Verlauf
    if (e) {
      e.p = next;
      st.host = next;
    } else setHost(st, next, 'leave');
    send(o);
    return;
  }
  if (o.unpaid && stillHere(o)) return stay(o, o.unpaid.st);
  out = null;
  if (o.leave) {
    // Niemand hat übernommen, also war es doch ein Auflösen: Wer noch verbunden ist, meldet dieselbe Wertung (hostClose)
    addLog(st, o.leave.abort);
    toLobby(st, true);
    o.conns.forEach((c, id) => hostSend(c, { t: 'state', s: fitView(viewFor(st, id)) }));
    o.leave.gone(viewFor(st, o.me));
  }
  o.conns.forEach((c) => hostSend(c, { t: 'closed' }));
  safeDestroy(o.peer, 400);
  forget(o.code);
}

/** Der jüngste Eintrag, der `to` zum Gastgeber macht */
function hostEntry(st: State, to: string): State['log'][number] | undefined {
  for (let i = st.log.length - 1; i >= 0; i--) if (st.log[i].k === 'host' && st.log[i].p === to) return st.log[i];
  return undefined;
}

/** Nichts bringt den alten Gastgeber als Gastgeber an diesen Tisch zurück: kein Fortsetzen, kein Merker, keine Sperre */
function forget(code: string): void {
  if (asSavedHost(LS.get<unknown>('host', null))?.code === code) LS.del('host');
  clearBackMark();
  // Hat dieser Tab inzwischen einen neuen Tisch, gehört die Sperre dem
  if (!H.st) releaseHostLock();
}

/* ---------- Nachfolger ---------- */

/** `moving` an diesen Platz kam schon, bevor der Stand ganz da war */
let moving = false;
let taking = false;

/**
 * Ein Stück des Stands (Puffer und Stand liegen in `G`, damit guest.ts sie ohne dieses Stück verwerfen kann). Ist
 * alles da und passt, erst die Tab-Sperre holen, dann bestätigen. Ohne Sperre bestätigt dieser Platz nicht, dann
 * kommt nach ACK_MS der Nächste dran und der volle Stand bleibt beim alten Gastgeber. Übernommen wird bei `moving`.
 */
export async function heirPart(m: unknown): Promise<void> {
  const p = asPart(m);
  if (!p || App.role !== 'guest') return;
  // Stücke in beliebiger Reihenfolge: gesammelt wird, bis alle n da sind (Reste einer anderen Länge fallen weg)
  if (G.parts.length > p.n) G.parts = [];
  G.parts[p.i] = p.part;
  for (let i = 0; i < p.n; i++) if (typeof G.parts[i] !== 'string') return;
  const text = joinParts(G.parts, p.n);
  G.parts = [];
  const h = text === null ? null : asHandover(text, App.code, App.me);
  if (!h) {
    dlog('net', 'Übergabe unvollständig oder ungültig');
    return;
  }
  const [conn, last] = [G.conn, G.last];
  if (!(await tryHostLock())) {
    dlog('net', 'Übergabe nicht bestätigt, ein anderer Tab hält einen Tisch');
    return;
  }
  // Inzwischen kam eine neue Ansicht, die Verbindung ist weg oder dieser Tab hat etwas anderes vor
  if (App.role !== 'guest' || G.stopped || G.conn !== conn || G.last !== last) return releaseHostLock();
  G.heir = h;
  sendToHost({ t: 'handover-ok' });
  if (moving) heirTake();
}

/** `moving` an diesen Platz */
export function heirMoving(): void {
  moving = true;
  heirTake();
}

/** Wer nach einem Absturz übernehmen kann, der Nachfolger zuerst */
function heirsOf(v: View): string[] {
  const out: string[] = [];
  for (;;) {
    const s = successorOf({ ...v, players: v.players.filter((p) => p.id !== v.host && !out.includes(p.id)) });
    if (!s) return out;
    out.push(s);
  }
}

/** Rang beim Rückfall nach einem Absturz: 0 der Nachfolger, 1 der danach usw., -1 gar nicht (KI, offline, weg) */
export const heirRank = (v: View, me: string): number => heirsOf(v).indexOf(me);

/** Läuft in dieser Ansicht eine Partie um Coins? */
const forCoins = (v: View): boolean => !!v.rules.stake && abortable(v);

/**
 * Darf die Partie mit dem ganzen Stand weitergehen? Um Coins nur mit `moving`: Kam die Bestätigung nicht an, hat der
 * alte Gastgeber sie nach ACK_MS abgebrochen und so gemeldet. Ein anderes Ende widerspräche dem.
 */
const mayGoOn = (): boolean => !!G.heir && (moving || !G.last || !forCoins(G.last));

/** Übernehmen, sobald der alte Gastgeber seinen Peer zu hat (dann ist der Code frei), höchstens nach CLOSE_WAIT_MS. */
export function heirTake(): void {
  const h = G.heir;
  if (!h || taking || App.role !== 'guest' || !mayGoOn()) return;
  G.heir = null;
  moving = false;
  taking = true;
  const t0 = Date.now();
  const wait = (): void => {
    if (G.conn?.open && Date.now() - t0 < CLOSE_WAIT_MS) setTimeout(wait, 100);
    else void becomeHost(h);
  };
  wait();
}

/**
 * Gast: Der Gastgeber ist `lost` ms weg (guestHeartbeat, hostGone mit `notFound` und Frist `ms`). Wer nach der letzten
 * Ansicht nachfolgt, macht den Tisch unter demselben Code als Lobby wieder auf, die anderen suchen weiter. Lädt der
 * Nachfolger in der Zeit neu oder geht er, kennt er keine Ansicht mehr: Dann kommt nach HEIR_STEP_MS der Nächste dran,
 * aber nur, wenn unter dem Code noch niemand antwortet. Mit dem ganzen Stand aus einer abgebrochenen Übergabe geht
 * sogar die Partie weiter.
 * Frage 106: Wer in einer Partie um Coins selbst ohne Netz war (outage.ts), kennt ihren Ausgang vielleicht nicht. Er
 * stellt sich hinter alle anderen und wertet nicht. Ohne Netz übernimmt dort niemand.
 */
export async function hostLost(lost: number, notFound: boolean, ms: number): Promise<void> {
  const v = G.last;
  if (!v || App.role !== 'guest' || taking || G.stopped) return;
  if (mayGoOn()) return heirTake();
  dropHeir();
  const heirs = heirsOf(v);
  let rank = heirs.indexOf(App.me);
  const net = forCoins(v) ? guestNet() : null;
  if (rank < 0 || net?.off) return;
  if (net?.away && heirs.length > 1) {
    // Ab der Rückkehr gerechnet, sonst machte gerade die Lücke ihn zum Schnellsten
    rank += heirs.length;
    lost = net.since;
  }
  if (!hostGone(lost - rank * HEIR_STEP_MS, notFound, ms)) return;
  if (rank > 0) {
    taking = true;
    const live = await probeHost(App.code).finally(() => (taking = false));
    if (live || G.last !== v || G.conn?.open || App.role !== 'guest' || G.stopped || taking) return;
    dlog('net', `Nachfolger meldet sich nicht, Platz ${rank + 1} übernimmt`);
  }
  const now = Date.now();
  // W31: Wer eben noch online war, behält den Platz, bis er sich beim neuen Gastgeber meldet
  const seen = { ...v, evening: v.evening ?? G.evening ?? undefined };
  const st = lobbyFromView(seen, App.me, now, now + REJOIN_MS, net?.away);
  // Wer sich nicht wieder meldet, geht nach der üblichen Frist aus der Lobby (hostHeartbeat)
  for (const p of st.players) if (!p.bot && p.id !== App.me) p.offSince = now;
  dlog('net', `Gastgeber weg, dieser Platz übernimmt den Tisch${net?.away ? ' ohne Wertung, er war selbst weg' : ''}`);
  const h: Handover = {
    code: App.code,
    me: App.me,
    name: st.players[pIdx(st, App.me)]?.name ?? App.name,
    st,
    keys: {},
    ts: now,
  };
  if (G.dirkey) h.dir = [G.dirkey];
  taking = true;
  void becomeHost(h);
}

/** Vom Gast zum Gastgeber am selben Tisch, die Ansicht bleibt stehen. Klappt es nicht, bleibt es beim Gast. */
async function becomeHost(h: Handover): Promise<void> {
  const back = { pid: App.me, key: App.key, name: App.name };
  const code = App.code;
  const here = () => App.role === 'guest' && App.code === code;
  try {
    // Ein Browser hält nur einen Tisch. Hat ein anderer Tab schon einen, bleibt dieser Platz Gast
    if (!here() || !(await tryHostLock())) return dlog('net', 'Übernahme geht nicht, ein anderer Tab hält einen Tisch');
    if (!here()) return releaseHostLock();
    guestStop();
    // Den Schlüssel kannte der alte Gastgeber: Mit der ersten Meldung legt dieser Platz einen eigenen fest
    renewKey(code, h.dir ?? []);
    setHeirs(code, {});
    hostResume(h, true);
    H.took = back;
  } finally {
    taking = false;
  }
}

/* ---------- Code belegt ---------- */

let probing = false;

/** Antwortet unter dem Code ein lebender Gastgeber? Er schickt beim Öffnen jeder Verbindung sofort den Einmalwert. */
export function probeHost(code: string, ms = PROBE_MS): Promise<boolean> {
  const P = peerLib();
  if (!P) return Promise.resolve(false);
  return new Promise((resolve) => {
    const peer = new P.Peer(peerOptions());
    const end = (live: boolean) => {
      clearTimeout(t);
      safeDestroy(peer);
      resolve(live);
    };
    const t = setTimeout(() => end(false), ms);
    peer.on('open', () =>
      peer
        .connect(PREFIX + code, { reliable: true, serialization: 'json' })
        ?.on('data', (m) => asMessage(m)?.t === 'nonce' && end(true)),
    );
    peer.on('error', () => end(false));
  });
}

/**
 * Gastgeber, dessen Code belegt ist (hostOpen): Hat ihn ein anderer, der antwortet (Nachfolger nach einem Absturz),
 * geht es als Gast weiter. Hält ihn nur die eigene alte Verbindung, wird weiter um ihn gekämpft wie bisher.
 */
export async function checkRival(): Promise<void> {
  if (probing || App.role !== 'host') return;
  probing = true;
  const code = App.code;
  const live = await probeHost(code).finally(() => (probing = false));
  if (live && App.role === 'host' && App.code === code && !H.peer?.open) hostToGuest();
}

/** Aufhören als Gastgeber, als Gast an den eigenen Platz. Ein Nachfolger nimmt seinen alten Platz samt Schlüssel. */
export function hostToGuest(): void {
  const st = H.st;
  if (App.role !== 'host' || !st) return;
  const code = App.code;
  const took = H.took;
  const back = took ?? { pid: App.me, key: genId('k'), name: st.players[pIdx(st, App.me)]?.name ?? App.name };
  dlog('net', `Tisch ${code} hat jetzt ein anderer Gastgeber, weiter als Gast`);
  stopHostClocks();
  safeDestroy(H.peer);
  Object.assign(H, { peer: null, st: null, live: false, conns: new Map(), took: null });
  if (asSavedHost(LS.get<unknown>('host', null))?.code === code) LS.del('host');
  dropKeys(code);
  releaseHostLock();
  guestStart(code, back.name, back.pid, back.key, true, !!took);
  // Ohne vorige Ansicht meldet die erste, wer den Tisch übernommen hat (guest.ts)
  G.note = true;
  // W101: Kennt der andere den Schlüssel nicht, holt der Beweis zum Siegel den Platz zurück
  G.adopt = true;
}
