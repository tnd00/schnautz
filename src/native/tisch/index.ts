/*
 * W78 und W79: Tischsprache v1 für die App (~/Developer/schnautz-swift/docs/tischsprache/v1.md). Lädt erst mit dem
 * Befehl `tisch an` (src/native/bridge.ts), im Browser nie. Schickt nach jedem Zeichnen des Tisches die Szene als
 * JSON-Text, nur wenn sie sich geändert hat und höchstens einmal je Bild. Tipps aus der App laufen nur über die
 * Kennungen der zuletzt gesendeten Szene, nie über einen Selektor, und nehmen danach denselben Weg wie ein Finger.
 * Was gerade nicht geht, kommt als `error` mit `op: 'tisch'` zurück, nie still.
 */
import { dropOf, type DragKey } from '../../game/drop';
import { isLazy } from '../../game/lazy-games';
import type { Reject } from '../../game/reject';
import type { GameKind, LogEntry, View } from '../../game/types';
import { ctxOfView, rejectText } from '../../content/texts';
import { ZER_TEXT } from '../../content/texts/ceremony';
import { TABLE } from '../../content/texts/table';
import { TISCH } from '../../content/texts/tisch';
import { ffwdInLog } from '../../net/pace';
import { App, watch } from '../../ui/app';
import { offeredGames } from '../../ui/app-games';
import { muted } from '../../ui/blocked';
import { ceremonyOn, ZER } from '../../ui/ceremony';
import { dkSlowMs, planOf, ZER_REVEAL_MS } from '../../ui/ceremony-plan';
import { $opt, num } from '../../ui/dom';
import { type CueEvent, type Msg, onCue } from '../../ui/feedback';
import { tableDesign } from '../../ui/look';
import { applyCalm, calm } from '../../ui/prefs';
import { render } from '../../ui/render/index';
import { logLine, renderLog, shownLog } from '../../ui/render/log';
import { SEQ } from '../../ui/shithead/sequence';
import { noteInput, sfx, sfxCalm, sfxCount } from '../../ui/sound';
import { potSay, potSpec, potText } from '../../ui/table/spec';
import {
  type Drop,
  dropKey,
  type Geste,
  type Hit,
  holdKey,
  KANN,
  type Kino,
  newBuilt,
  plain,
  sceneOf,
  seatOf,
  seatsOf,
  sheetWaitMs,
  symOf,
  type TischGame,
  type Tools,
} from './base';
import { durak } from './durak';
import { type Meldung, meldungOf } from './meldung';

/**
 * Spiele mit Szene. Was hier fehlt, zeigt die App als Web-Tisch (`an:false`, grund spiel). Ein neues Spiel kommt in
 * LOAD dazu, `loadGame` holt sein Stück beim ersten Mal und zeichnet dann. Durak liegt im Stück der Tischsprache selbst.
 */
const GAMES: Partial<Record<GameKind, TischGame>> = { durak };
const LOAD: Partial<Record<GameKind, () => Promise<TischGame>>> = {
  shithead: () => import('./shithead').then((m) => m.shithead),
  schnautz: () => import('./schnautz').then((m) => m.schnautz),
  cabo: () => import('./cabo').then((m) => m.cabo),
  pasch: () => import('./pasch').then((m) => m.pasch),
  schocken: () => import('./schocken').then((m) => m.schocken),
  romme: () => import('./romme').then((m) => m.romme),
  maumau: () => import('./maumau').then((m) => m.maumau),
  gier: () => import('./gier').then((m) => m.gier),
  glocke: () => import('./glocke').then((m) => m.glocke),
};
const loading = new Set<GameKind>();

/** W124: Alle setzen, gegeben ist noch nichts. Für jedes Spiel dieselbe leere Szene, nur mit den Leuten */
const pot: TischGame = {
  build(v) {
    const b = newBuilt();
    const plaetze = seatsOf(v).map((p) => seatOf(v, p, potSpec.seat(v, p), { zonen: [], sag: p.bot ? '' : potSay(p) }));
    const mitte = { titel: TABLE.pot.cap, sag: TABLE.pot.cap, zonen: [] };
    b.szene = sceneOf(v, potSpec, plaetze, { mitte, hinweis: { text: potText(v) } });
    return b;
  },
  commit: () => undefined,
  away: () => false,
};

/**
 * Zeigt die App dieses Spiel als Szene? Ein Spiel, das es in ihrer Version noch nicht gibt, bleibt am Web-Tisch: Mit
 * unbekannten Bausteinen fiele sie sonst bis zum nächsten Tisch zurück statt nur für diese Partie
 */
const hasScene = (g: GameKind): boolean =>
  (!!GAMES[g] || !!LOAD[g]) &&
  (!isLazy(g) || offeredGames().includes(g)) &&
  // Klingelstreich misst in der App, ohne das bleibt der Web-Tisch
  (g !== 'glocke' || KANN.has('klingel'));

function loadGame(g: GameKind): void {
  const load = LOAD[g];
  if (!load || loading.has(g)) return;
  loading.add(g);
  load()
    .then(
      (m) => {
        GAMES[g] = m;
        schedule();
      },
      // Ohne sein Stück zeigt die App den Web-Tisch, der nächste `tisch an` versucht es wieder
      () => {
        if (!S.on || App.view?.game !== g) return;
        stop();
        off('fehler');
      },
    )
    .finally(() => loading.delete(g));
}

/** Was das Stück von der Brücke braucht. Szenen gehen als Text, alles andere als Objekt */
export interface TischApi {
  post(m: string | TischMsg): void;
  /** Zug aus der App merken, damit die Ablehnung des Gastgebers als error zurückgeht (watch.rej) */
  mine(o: 'tisch', type: string): void;
  /** Tischsprache, die Web und App gemeinsam können, 0 ohne */
  v: number;
  /** W81: letzte Chatzeilen mit `platz`, wie in der Lobby */
  chat(v: View, me: string): object[];
  /** W81: Emote oder Wurf, Form wie in der Lobby */
  emote(v: View, e: Extract<LogEntry, { k: 'emote' | 'toss' }>): void;
}
type TischMsg =
  | Meldung
  | { e: 'klang'; from: string; id: string }
  | { e: 'tisch'; an: false; grund: 'spiel' | 'fehler' }
  | { e: 'error'; op: 'tisch'; code: string; text: string };

/** Grenze einer Szene als kompakter JSON-Text in UTF-8 (v1.md, Grenzen beim Dekodieren) */
const MAX_BYTES = 524288;
/** Höchstens eine Szene je Bild */
const FRAME_MS = 16;
/** Solange `sperre` gilt, fragt das Stück so oft nach, ob sie vorbei ist (Ende von Flug, Zeremonie, Fenster) */
const LOCK_POLL_MS = 100;
/** W92: So viele Szenen zurück kennt das Web noch, was die App gerade zeigt */
const SHOWN_MAX = 30;
const S = {
  api: null as TischApi | null,
  /** Die App will Szenen (`tisch an`), bis `tisch an:false` */
  on: false,
  seq: 0,
  /** Szene der letzten Sendung ohne seq und Restzeit der Uhr */
  sig: '',
  code: '',
  /** Für welche Partie (Spiel und Zähler) `an:false` schon gemeldet ist. grund spiel gilt nur für diese Partie */
  off: '',
  hits: new Map<string, Hit>(),
  drops: new Map<string, Drop>(),
  quellen: new Map<string, DragKey>(),
  gesten: new Map<string, Geste>(),
  /** Knöpfe außer der Reihe (4er, Bombe, Für X spielen): Sie gehen auch während `sperre` (v1.md, a0 offen.md 17) */
  free: new Set<string>(),
  /** Ansicht der letzten Szene, ihr letzter Logeintrag und wer da noch verborgen war: Ausgangspunkt fürs Kino */
  prev: null as View | null,
  logN: 0,
  hid: '',
  /** Kino zu einer Meldung (TischGame.moment), geht mit der nächsten Szene hinaus */
  kino: undefined as Kino | undefined,
  /** Meldungen vom Start aus der Lobby: Ohne gezeigte Szene verwirft die App sie, also gehen sie nach der ersten hinaus */
  late: [] as Meldung[],
  /** Ergebnis der Revanche, wartet auf die Enthüllung */
  /** W92: Ansichten der letzten Szenen nach `seq`, die App zeigt eine Szene oft erst nach ihrem Kino */
  shown: new Map<number, View>(),
  /** W85: Zeilen im Verlauf, die zu dieser Szene gehören */
  log: [] as LogEntry[],
  queued: false,
  at: 0,
  hooked: false,
  poll: 0 as ReturnType<typeof setTimeout> | 0,
};

/** Nur für Tests: Stand und Tabellen der letzten Szene */
export const TISCH_STATE = S;

export function start(api: TischApi): void {
  S.api = api;
  if (S.hooked) return;
  S.hooked = true;
  // Neue Ansicht, Bildschirmwechsel, Zeremonie (watch.fn der Brücke) und jedes Zeichnen des Tisches (watch.table)
  const prev = watch.fn;
  watch.fn = () => {
    prev?.();
    schedule();
  };
  // W81: nur solange die App diese Partie als Szene zeigt, sonst zeigt der Web-Tisch selbst alles
  onCue(meldung);
}

function meldung(c: CueEvent, m: Msg): void {
  const v = App.view;
  if (!v || !watch.scene?.(v.game)) return;
  S.kino = GAMES[v.game]?.moment?.(c, m) ?? S.kino;
  if (S.kino) schedule();
  const msg = meldungOf(c, m);
  // P22: Das Ergebnis der Revanche verriete, wer von beiden vorn liegt. Nach der Enthüllung steht es im Blatt
  if (c.kind === 'rematchend' && App.zerHide) return;
  // „Kalle ist fertig!“ und „nimmt 1 Karte“ warten, bis der letzte Angriff in Zeitlupe gelandet ist. Später im selben
  // Warten kommt nichts Neues dazu, dann ist der Schub gesehen (App.seenN)
  const fresh = !calm() ? v.log.filter((e) => e.n > App.seenN) : [];
  // Kleine und mittlere kommen wie am Web-Tisch mit ihrer Verzögerung, etwa erst nach der Zählshow (smallMsg)
  const wait = Math.max(dkSlowMs(fresh, ffwdInLog(v.log)), c.level === 'big' ? 0 : (m.delay ?? 0));
  if (!wait) return say(msg);
  setTimeout(() => {
    if (S.on && same(App.view, v) && App.view?.phase !== 'lobby') say(msg);
  }, wait);
}

/**
 * Die App zeigt Meldungen nacheinander: eine große ganz, jede andere macht nach 0,9 s Platz, wenn die nächste wartet
 * (zeige und bleibt in App/Tisch/TischEreignisse.swift). `ab` dann ist Platz, `bis` dann ist die letzte weg
 */
const REIHE = { ab: 0, bis: 0 };
function reihe(m: Meldung): void {
  const an = Math.max(Date.now(), REIHE.ab);
  const ms = m.dauerMs ?? 1800;
  REIHE.ab = an + (m.stufe === 'gross' ? ms : Math.min(ms, m.art === 'timeout' ? 1800 : 900));
  REIHE.bis = an + ms;
}

function say(m: Meldung): void {
  reihe(m);
  if (S.prev) return S.api?.post(m);
  S.late.push(m);
  schedule();
}

function sayLate(): void {
  for (const m of S.late.splice(0)) S.api?.post(m);
}

/** Dieselbe Partie? */
const same = (a: View | null, b: View): boolean => a?.game === b.game && a.games === b.games;

/** Ausgangspunkt fürs Kino vergessen: Die nächste Szene steht einfach da */
function cut(): void {
  S.prev = null;
  S.hid = '';
  S.kino = undefined;
}

/** So lange nach Beginn der Enthüllung schlägt das Zeichen in der App auf (`schlaege` in App/Tisch/TischKino.swift) */
const PLOPP_MS = 790;

/**
 * Enthüllung am Partieende, für jedes Spiel gleich: Das Web hat den Verlierer oder Sieger bis eben verborgen
 * (App.zerHide, sceneEnd in src/ui/ceremony-kino.ts), diese Szene zeigt ihn samt Blatt zum ersten Mal.
 */
function reveal(v: View, pid: string): Kino | undefined {
  const look = planOf(v.game);
  if (look.kind === 'none' || v.phase !== 'over') return undefined;
  const crown = look.kind === 'crown';
  const end = v.log.filter((e) => e.k === look.endKind).pop();
  // Durak mit Krawatte oder Schulterklappen heißt auch so
  const six = end?.k === 'dkend' ? num(end.six) : 0;
  const text = plain(six ? ZER_TEXT.six(six) : look.what);
  // Erst steht der Platz, dann fällt das Zeichen (500 ms wie in reveal, src/ui/ceremony.ts)
  const rest = { beiMs: 500, dauerMs: ZER_REVEAL_MS - 500 };
  // Das Plopp dazu macht am Web-Tisch dropOn (src/ui/animations.ts), nur ohne „Ruhig“. In der App sitzt das Zeichen dann
  if (!calm()) setTimeout(() => S.on && same(App.view, v) && App.view?.phase === 'over' && sfx('plop'), PLOPP_MS);
  return {
    dauerMs: ZER_REVEAL_MS,
    schritte: [
      { art: 'markieren', ...rest, ziel: pid, symbol: symOf(look.mark), text, ton: crown ? 'gut' : 'schlecht' },
      { art: 'effekt', ...rest, vorlage: crown ? 'krone' : 'schande', ort: pid },
      { art: 'effekt', ...rest, vorlage: 'konfetti', ort: pid },
    ],
  };
}

/** Kino für die Szene zu `v`, gerechnet ab der letzten Szene. Gilt nur einmal, die nächste steht wieder ohne da */
function kinoFor(g: TischGame, v: View): Kino | undefined {
  const { prev, logN, hid, kino } = S;
  S.prev = v;
  S.logN = v.log.reduce((n, e) => Math.max(n, e.n), 0);
  S.hid = App.zerHide;
  S.kino = undefined;
  if (kino) return kino;
  if (!prev || !same(prev, v)) return undefined;
  if (hid && !App.zerHide) return reveal(v, hid);
  return g.kino?.(
    prev,
    v,
    v.log.filter((e) => e.n > logN),
  );
}

function schedule(): void {
  if (!S.on || S.queued) return;
  S.queued = true;
  setTimeout(flush, Math.max(0, S.at + FRAME_MS - Date.now()));
}

/**
 * Flüge und Zeremonien einer Partie, die die App als Szene zeigt, sieht niemand: Die Klasse calm (wie „Ruhig“) kürzt
 * sie, ohne die Einstellung zu ändern. Lobby, Spiele ohne Szene und `an:false` stellen per applyCalm den eingestellten
 * Stand wieder her, denn dort zeigt die App den Web-Tisch.
 */
function hush(on: boolean): void {
  if (typeof window === 'undefined') return;
  if (on) document.documentElement.classList.add('calm');
  else applyCalm();
}

function stop(): void {
  S.on = false;
  watch.table = undefined;
  watch.scene = undefined;
  watch.msgs = undefined;
  watch.fx = undefined;
  watch.falls = undefined;
  hush(false);
  // Der Verlauf stand still, solange die App den Tisch zeigte (renderLog). Für sich, damit ein Fehler darin die Meldung
  // an die App (off) nicht aufhält
  setTimeout(() => App.view && renderLog(App.view));
}

/** Tabellen der letzten Szene leeren: Ab jetzt trifft keine alte Kennung mehr */
function forget(): void {
  cut();
  S.hits.clear();
  S.drops.clear();
  S.quellen.clear();
  S.gesten.clear();
  S.free.clear();
  S.late = [];
  S.log = [];
}

function off(grund: 'spiel' | 'fehler'): void {
  S.api?.post({ e: 'tisch', an: false, grund });
  // Die nächste Szene geht auf jeden Fall wieder ganz hinaus, auch wenn sie der letzten gleicht
  S.sig = '';
  forget();
}

/** Baut die Szene und schickt sie, wenn sie sich geändert hat. Außerhalb einer Partie schweigt das Web */
export function flush(): void {
  S.queued = false;
  const v = App.view;
  if (!S.on || !S.api) return;
  if (App.code !== S.code) {
    // Neuer Tisch: seq beginnt neu (v1.md, Szene)
    S.code = App.code;
    S.seq = 0;
    S.sig = '';
    S.off = '';
    S.shown.clear();
    cut();
  }
  if (!v || v.phase === 'lobby') {
    // Kein `an:false` in der Lobby (v1.md 3f88850), die nächste Partie meldet sich neu, auch wenn ihre erste Szene
    // der letzten gleicht (Pasch vor dem ersten Wurf): Die App hat ihr Bild in der Lobby geleert
    hush(false);
    S.off = '';
    S.sig = '';
    forget();
    return;
  }
  if (!hasScene(v.game)) {
    // Hier zeigt die App den Web-Tisch selbst: Bewegung wie eingestellt
    hush(false);
    const key = `${v.game}|${v.games}`;
    if (S.off !== key) {
      S.off = key;
      off('spiel');
    }
    return;
  }
  S.off = '';
  const g = v.phase === 'pot' ? pot : GAMES[v.game];
  if (!g) return loadGame(v.game);
  // Einmal vor dem Bauen gefragt: Läuft die Zeit dazwischen ab, fehlte sonst das Blatt und auch der Wecker
  const rest = sheetWaitMs(v);
  let b;
  try {
    b = g.build(v);
  } catch {
    stop();
    return off('fehler');
  }
  hush(true);
  const chat = S.api.chat(v, App.me);
  if (chat.length) b.szene.chat = chat;
  b.szene.design = tableDesign();
  // Sperre (v1.md a86655a): Die Szene geht trotzdem hinaus, ihr Ende bringt eine neue Szene ohne sperre
  const lock = locked();
  if (lock) b.szene.sperre = true;
  const wait = lock ? LOCK_POLL_MS : rest;
  if (wait) {
    // Ein Zeitgeber reicht, weitere Auslöser während der Sperre stellen ihn nur neu
    if (S.poll) clearTimeout(S.poll);
    S.poll = setTimeout(schedule, wait);
  }
  // Der Vergleich übergeht seq und jede Restzeit (Zuguhr, 4er-Fenster, angesehene Karte), Swift zählt selbst herunter
  const sig = JSON.stringify(b.szene, (k, x: unknown) => (k === 'restMs' || k === 'weiterMs' ? 0 : x));
  S.hits = b.hits;
  S.drops = b.drops;
  S.quellen = b.quellen;
  S.gesten = b.gesten;
  const { knoepfe = [] } = (b.szene.leiste ?? {}) as { knoepfe?: { id: string; ausserReihe?: boolean }[] };
  S.free = new Set(knoepfe.filter((k) => k.ausserReihe).map((k) => k.id));
  // Ein Kino geht auch hinaus, wenn die Szene sonst der letzten gleicht, dann läuft es über dem stehenden Tisch
  // Scheitert es, geht die Szene ohne Kino hinaus, die Tabellen oben gelten schon für sie
  let kino: Kino | undefined;
  try {
    kino = kinoFor(g, v);
  } catch (er) {
    console.warn(er);
  }
  if (sig === S.sig && !kino) return sayLate();
  if (kino) b.szene.kino = kino;
  S.seq += 1;
  b.szene.seq = S.seq;
  const text = JSON.stringify({ e: 'szene', szene: b.szene });
  // Ein Zeichen braucht höchstens drei Bytes: Die Kopie zum Zählen lohnt erst nahe der Grenze
  if (text.length * 3 > MAX_BYTES && new TextEncoder().encode(text).length > MAX_BYTES) {
    stop();
    return off('fehler');
  }
  S.sig = sig;
  S.at = Date.now();
  // Nur Spicker fragt nach der gezeigten Ansicht (cabo.ts), sonst lägen hier 30 volle Ansichten umsonst
  if (v.game === 'cabo') S.shown.set(S.seq, v).delete(S.seq - SHOWN_MAX);
  else S.shown.clear();
  S.log = logFor(v);
  S.api.post(text);
  sayLate();
}

/**
 * W85: Verlauf zur Szene, ohne Chat, den trägt sie selbst. Solange das Web den Ausgang verbirgt (App.zerHide), endet er
 * vor dem Partieende samt der Fertig-Meldung aus demselben Zug, denn auch die verrät, wer übrig blieb
 */
function logFor(v: View): LogEntry[] {
  const list = shownLog(v).filter((e) => e.k !== 'chat');
  const look = planOf(v.game);
  if (!App.zerHide || look.kind === 'none') return list;
  let i = list.map((e) => e.k).lastIndexOf(look.endKind);
  while (i > 0 && list[i - 1].k === look.doneKind) i--;
  return i < 0 ? list : list.slice(0, i);
}

/** W85: Antwort auf `get verlauf`, genau der Stand der zuletzt geschickten Szene. `kopf` beginnt Partie oder Runde */
export function verlauf(): { zeilen: { id: number; text: string; kopf?: true }[] } {
  const v = S.on ? App.view : null;
  return {
    zeilen: v
      ? S.log.flatMap((e) => {
          const l = muted(v, e) ? null : logLine(v, e);
          return l ? [{ id: e.n, text: plain(l[1]), ...(/\bround\b/.test(l[0]) ? { kopf: true as const } : {}) }] : [];
        })
      : [],
  };
}

const str = (x: unknown): x is string => typeof x === 'string' && x.length > 0 && x.length <= 64;

/** Befehl der Tischsprache, ungeprüft aus der App */
export function command(x: Record<string, unknown>): void {
  // Klingelstreich: Zehnmal je Sekunde kommt „bis hier nichts“, das ist keine Eingabe. An jeder Sperre vorbei
  if (x.t === 'gesehen' || x.t === 'gelesen' || x.t === 'klingeln' || x.t === 'still') {
    if (x.t === 'klingeln') noteInput();
    if (S.on && App.view) GAMES[App.view.game]?.zeit?.(App.view, x);
    return;
  }
  // W103: Der Zug-Ton „Wenn weg“ zählt auch, was in der App getippt wird
  if (x.t !== 'tisch') noteInput();
  // Q26: Ein Tipp klingt leise, außer die Aktion spielt im selben Moment selbst etwas (wie im Browser, ui/music.ts)
  if (x.t === 'antippen' || x.t === 'knopf') {
    const n = sfxCount();
    setTimeout(() => sfxCount() === n && sfx('tap', 0.6));
  }
  switch (x.t) {
    case 'tisch':
      if (x.an === true) {
        if (x.v !== S.api?.v) return off('fehler');
        S.on = true;
        S.sig = '';
        cut();
        uncover();
        watch.table = schedule;
        watch.scene = hasScene;
        // Etwas Luft: Die App prüft alle 50 ms, ob eine weg darf
        REIHE.ab = REIHE.bis = 0;
        watch.msgs = () => REIHE.bis + 200;
        KANN.clear();
        if (Array.isArray(x.kann)) x.kann.forEach((k) => KANN.add(k));
        watch.falls = KANN.has('vomTisch');
        watch.fx = (v, e) => {
          if (!hasScene(v.game)) return;
          // W84: Den Ton spielt der Web-Teil selbst, die App zeigt, von wem er kommt, auch beim eigenen
          if (e.k === 'sound') S.api?.post({ e: 'klang', from: e.p ?? '', id: e.s });
          else S.api?.emote(v, e);
        };
        schedule();
      } else if (x.an === false) {
        stop();
        forget();
      }
      return;
    case 'antippen':
      // W127: Gehalten trifft nur, was `halten` trägt, nie den Tipp darunter
      return str(x.id) ? tap(x.halten === true ? holdKey(x.id) : x.id, undefined, x.seq) : undefined;
    case 'knopf':
      return str(x.id) ? tap(x.id, str(x.wahl) ? x.wahl : undefined) : undefined;
    case 'geste':
      if (!str(x.id)) return;
      if (x.art === 'wurf') return swipe(x.id, x.a, x.v);
      // Q27: Eine Karte hebt sich vom Tisch, ein Knopf wird gehalten oder losgelassen. Beides klingt nur
      if (x.art === 'heben') sfx('lift', 0.8);
      // Q26: Die App lehnt den Tipp schon selbst ab und zeigt den Grund, hier klingt es nur
      else if (x.art === 'nein') sfxCalm('nope', 400);
      else if (x.art === 'halten' && S.on && App.view) GAMES[App.view.game]?.halten?.(App.view, x.id, x.an === true);
      return;
    case 'ablegen':
      return str(x.von) && str(x.nach) ? drop(x.von, x.nach, x.seq) : undefined;
    case 'daneben':
      return away();
  }
}

/**
 * L2: Ab jetzt liegt der native Tisch über dem Web-Tisch. Ein Bogen, der noch offen ist (etwa „Design“, dort hat gerade
 * jemand Legacy verlassen), wäre unerreichbar und sperrte jeden Zug (locked). Das Dev-Menü zeigt die App selbst
 */
function uncover(): void {
  const [box, menu] = [$opt('#modal'), $opt('#menu')];
  if (box && !$opt('#modal .devm')) box.innerHTML = '';
  if (menu) menu.hidden = true;
}

function fail(v: View | null, r: Reject | null, code?: string, text?: string): void {
  if (r?.e === 'gi.stale' || r?.e === 'gl.stale') return;
  // Wie am Web-Tisch (showReject). Während `sperre` bleibt es still, dort schluckt der Tisch den Tipp auch im Browser
  if (r) sfxCalm('nope', 400);
  S.api?.post({
    e: 'error',
    op: 'tisch',
    code: code ?? r?.e ?? 'any.unknown',
    text: text ?? rejectText(r, ctxOfView(v)),
  });
}

/**
 * Sperren wie beim Finger: Antwort auf den letzten Zug steht aus (App.busy, auch für die Eingaben der Spiele), ein
 * Ablauf läuft (SEQ.busy), Zeremonie samt Zeitlupe und verborgenem Verlierer, ein Fenster mit Rückfrage (#modal).
 * Der Finger trifft in diesen Lagen nichts oder wird geschluckt, die App bekommt den Grund.
 */
function locked(): boolean {
  return App.busy || SEQ.busy || ceremonyOn() || ZER.slow || !!App.zerHide || !!$opt('#modal > *');
}

const tools = (wahl?: string, seen?: View): Tools => ({
  fail,
  mine: (type) => S.api?.mine('tisch', type),
  seen,
  wahl,
});

/** Ansicht für eine Eingabe, null solange gesperrt ist (dann geht der Grund an die App). `free` übergeht die Sperre */
function ready(free = false): View | null {
  const v = App.view;
  if (!v) return null;
  if (free || !locked()) return v;
  fail(v, null, 'tisch.busy', TISCH.busy);
  return null;
}

/** Karten, Felder, Zonen, Plätze und Knöpfe. Unbekannte Kennungen fallen still weg (v1.md, App an Web) */
function tap(id: string, wahl?: string, seq?: unknown): void {
  const hit = S.on ? S.hits.get(id) : undefined;
  const v = hit && ready(S.free.has(id));
  if (v) hit(v, tools(wahl, S.shown.get(seq as number)));
}

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

/** Wurf per Wischen auf eine Zone mit `gesten` */
function swipe(id: string, a: unknown, schwung: unknown): void {
  const go = S.on ? S.gesten.get(id) : undefined;
  if (!go || !Number.isFinite(a) || !Number.isFinite(schwung)) return;
  const v = ready();
  if (v) go(v, tools(), clamp(a as number, -180, 180), clamp(schwung as number, 0, 100));
}

/** Ablegen nur als Paar aus der Tabelle, geprüft gegen die aktuelle Ansicht wie beim Ziehen */
function drop(von: string, nach: string, seq: unknown): void {
  const d = S.on ? S.drops.get(dropKey(von, nach)) : undefined;
  if (!d) return miss(von, nach);
  const v = ready();
  if (!v) return;
  const r = dropOf(v, App.me, d.key, d.dst);
  if (!r.ok) return fail(v, r.r);
  S.api?.mine('tisch', r.a.type);
  GAMES[v.game]?.commit(v, r.a, S.shown.get(seq as number));
}

/**
 * Q15: Die Karte landete auf etwas, das nicht in ihren Zielen steht. Gespielt wird dabei nie, die App bekommt nur den
 * Grund, den am Web-Tisch das Etikett am Finger nennt. Kennt die Regel keinen eigenen, bleibt es still.
 */
function miss(von: string, nach: string): void {
  const v = App.view;
  if (!S.on || !v || locked()) return;
  const key = S.quellen.get(von);
  const dst = key && GAMES[v.game]?.ort?.(v, nach);
  if (!dst) return;
  const r = dropOf(v, App.me, key, dst);
  if (!r.ok && !/^any\./.test(r.r.e)) fail(v, r.r);
}

/** Tipp daneben: Auswahl loslassen wie Escape am Tisch */
function away(): void {
  const g = App.view?.game;
  if (S.on && g && GAMES[g]?.away()) render();
}
