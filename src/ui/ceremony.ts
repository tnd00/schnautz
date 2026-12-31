/*
 * Zeremonie am Partieende: Bei Shithead fliegt die letzte Karte in Zeitlupe, dann wird es dunkel, ein Spotlicht
 * fällt auf den Platz des Verlierers, sein Zeichen (💩 oder 🤡) plumpst darauf, die Posaune spielt und Konfetti
 * fällt. Bei Cabo ist es eine Krönung: goldener Ring um den neuen Cabo-König, die Krone fällt, Fanfare. Reine
 * Darstellung, jeder Browser spielt sie selbst aus dem Logeintrag shend, dkend oder cbend. Antippen beendet sie.
 * Seit 2.10: Bei Durak fliegen vorher die Karten des letzten Angriffs in Zeitlupe, die Enthüllung klingt nach
 * Narrenschellen und bringt Krawatte oder Schulterklappen. Bei Cabo kommt erst die Zählshow, dann der Anlauf
 * (Gesamtstände zählen hoch), dann die Krone. Seit 2.11 auch Schnautz: erst das Aufdecken der letzten Runde, dann
 * versinkt, wer zuletzt unterging, mit 🫧, dann die Krone. Was davon nur hier gebraucht wird, lädt nach (ceremony-kino.ts).
 */
import type { GameKind, LogEntry, View } from '../game/types';
import { ZER_TEXT } from '../content/texts/ceremony';
import { ZER_UI } from '../content/texts/ui-core';
import { ffwdInLog } from '../net/pace';
import { confetti, dropOn, type FlyGOptions } from './animations';
import { App, watch } from './app';
import { focusOpp, CAR_GLIDE_MS } from './carousel';
import { haptic } from './a11y/haptic';
import { plain, sentences } from './a11y/say';
import { $opt, esc, num, reduceMotion, type Timer } from './dom';
import {
  announce,
  type Announcement,
  dropAnnouncements,
  holdForAnnouncements,
  holdOverlay,
  panelFor,
  resetAnnouncements,
  skipHint,
} from './feedback';
import { nameOf } from './helpers';
import { render } from './render/index';
import { renderLog } from './render/log';
import { resetSeq, SEQ } from './shithead/sequence';
import { resetToss } from './toss';
import { resetGameUIs } from './game-ui';
import { heroOf, planOf, revealDelayOf, type Stage, stopped, ZER_REVEAL_MS } from './ceremony-plan';
import { lookNow, paletteOf, sparkOf } from './look';
import { musicSync, sfx } from './sound';
import { taunt } from './taunts';
import { sign } from './sign';

type EndEntry = Extract<
  LogEntry,
  {
    k:
      | 'shend'
      | 'dkend'
      | 'cbend'
      | 'szend'
      | 'paend'
      | 'scend'
      | 'roend'
      | 'mmend'
      | 'giend'
      | 'glend'
      | 'raend'
      | 'buend';
  }
>;

const isEnd = (e: LogEntry): e is EndEntry =>
  e.k === 'shend' ||
  e.k === 'dkend' ||
  e.k === 'cbend' ||
  e.k === 'szend' ||
  e.k === 'paend' ||
  e.k === 'scend' ||
  e.k === 'roend' ||
  e.k === 'mmend' ||
  e.k === 'giend' ||
  e.k === 'glend' ||
  e.k === 'raend' ||
  e.k === 'buend';

export const ZER = {
  /** Enthüllung läuft */
  on: false,
  /** Kinobalken der Zeitlupe sichtbar */
  slow: false,
  gen: 0,
  /** Partie, zu der Balken, Warteschlange oder Enthüllung gehören, sonst -1 */
  games: -1,
  /** Spiel dieser Partie */
  game: 'shithead' as GameKind,
  pid: '',
  /** Ab diesem Eintrag hält der Verlauf zurück, damit er den Shithead nicht vorher verrät */
  logN: 0,
  stop: null as (() => void) | null,
  raf: 0,
  t: null as Timer | null,
  /** Ansicht vor dem Partieende, für alles, was bis zur Enthüllung den alten Stand zeigt */
  before: null as View | null,
};

/** V5: Ansicht für die Bestenliste. Bis zur Enthüllung zählt die Partie dort noch nicht, sonst verriete sie den Ausgang */
export const boardView = (): View | null => (App.zerHide && ZER.before) || App.view;

type Kino = typeof import('./ceremony-kino');
/** Narrenschellen, Krawatte, Anlauf und Versinken laden außer bei Shithead nach, damit das Einstiegsstück klein bleibt */
let KINO: Kino | null = null;
let KP: Promise<void> | null = null;

function loadKino(): void {
  KP ??= import('./ceremony-kino').then(
    (m) => {
      KINO = m;
      m.sixMark(App.view);
    },
    () => {
      KP = null;
    },
  );
}

/** Krawatte oder Schulterklappen am Platz neu setzen (bleiben, solange jemand Durak ist) */
const mark = (v: View | null = App.view): void => KINO?.sixMark(v);

/** Cabo, letzte Runde mit Kamikaze: Pointe im wartenden Platzhalter der Krönung (ceremony-kino.ts) */
export const zerPointe = (m: Pick<Announcement, 'icon' | 'tone' | 'title' | 'sub'>): boolean => !!KINO?.pointe(m);

/** Durak-Ende (src/ui/durak/flights.ts): Zusatz für flyG, damit der letzte Angriff in Zeitlupe fliegt, sonst null */
export const dkSlowFly = (v: View, fresh: readonly LogEntry[]): ((first: boolean) => FlyGOptions) | null =>
  KINO?.slowFly(v, fresh) ?? null;

/** Durak-Ende (src/ui/durak/effects.ts): Fertig-Meldung und Enthüllung warten auf die Zeitlupe */
export const zerHold = (v: View, fresh: readonly LogEntry[]): void => KINO?.hold(v, fresh);

/** Wer zuerst fertig war, bei Shithead und Durak. */
const firstOf = (v: View): string | undefined => (v.sh?.finished ?? v.dk?.finished)?.[0];

function stage(): HTMLElement | null {
  return $opt('#zer');
}

/**
 * Neue Ansicht mit frischem Partieende: Bis zur Enthüllung zeigen Platz und Zähler den Shithead noch nicht,
 * auch nicht während die letzte Karte in Zeitlupe fliegt. Endet die Partie anders, räumt ceremonyGuard auf.
 */
export function hideShithead(v: View, fresh: readonly LogEntry[]): void {
  // Stand dieser Browser schon am Partieende (eine ganze Partie verpasst), läuft keine Zeremonie, also auch nichts verbergen
  if (v.phase !== 'over' || App.view?.phase === 'over') return;
  const e = fresh.filter(isEnd).pop();
  const who = e && heroOf(e);
  if (!who) return;
  App.zerHide = who;
  ZER.before = App.view;
  ZER.games = v.games;
  ZER.game = v.game;
  loadKino();
  mark(v);
}

/** Ab jetzt darf man es sehen. */
export function unhide(): void {
  if (!App.zerHide) return;
  App.zerHide = '';
  ZER.before = null;
  mark();
  if (App.view && App.role) render();
  // Die Brücke hält das Ergebnis der Partie bis hierher zurück (W36)
  watch.fn?.();
}

export function releaseLog(): void {
  if (!ZER.logN) return;
  ZER.logN = 0;
  if (App.view) renderLog(App.view);
}

/** Kinobalken an oder aus. */
export function zerSlow(on: boolean, games?: number): void {
  const z = stage();
  ZER.slow = on;
  if (on && games != null) ZER.games = games;
  if (!z) return;
  if (on) z.hidden = false;
  z.classList.toggle('slow', on);
  if (!on && !ZER.on) setTimeout(() => !ZER.on && !ZER.slow && z && (z.hidden = true), 400);
}

/** Ring um den Platz des Shitheads, folgt der Kachel, solange sie gleitet. */
/** Kanten der Kachel samt Pille, Etikett und Aufkleber, die über ihren Rand ragen, damit der Ring nichts davon deckt */
function outline(el: HTMLElement, r: DOMRect): { l: number; t: number; r: number; b: number } {
  const b = { l: r.left, t: r.top, r: r.right, b: r.bottom };
  for (const k of el.querySelectorAll<HTMLElement>(':scope > .val, :scope > .tag')) {
    const q = k.getBoundingClientRect();
    if (!q.width || getComputedStyle(k).visibility === 'hidden') continue;
    b.l = Math.min(b.l, q.left);
    b.t = Math.min(b.t, q.top);
    b.r = Math.max(b.r, q.right);
    b.b = Math.max(b.b, q.bottom);
  }
  return b;
}

function track(): void {
  cancelAnimationFrame(ZER.raf);
  const z = stage();
  const ring = $opt('#zer .zer-ring');
  if (!z || !ring || !ZER.on) return;
  const el = panelFor(ZER.pid);
  const r = el?.getBoundingClientRect();
  const visible =
    !!el &&
    !!r &&
    r.width > 0 &&
    getComputedStyle(el).visibility !== 'hidden' &&
    r.right > 0 &&
    r.left < innerWidth &&
    r.bottom > 0 &&
    r.top < innerHeight;
  z.classList.toggle('hole', visible);
  z.classList.toggle('nohole', !visible);
  if (visible && r) {
    const b = outline(el, r);
    // translate statt transform, damit das Heranzoomen über scale um die Mitte des Rings läuft
    const t = `${Math.round(b.l - 6)}px ${Math.round(b.t - 6)}px`;
    if (ring.style.translate !== t) ring.style.translate = t;
    const w = `${Math.round(b.r - b.l + 12)}px`;
    const h = `${Math.round(b.b - b.t + 12)}px`;
    if (ring.style.width !== w) ring.style.width = w;
    if (ring.style.height !== h) ring.style.height = h;
    // Das Zeichen sitzt rechts oben über dem Ring, am rechten Bildrand innen in der Ecke (sonst ragt es hinaus)
    ring.classList.toggle('edge', b.r + 6 + 24 > innerWidth);
  }
  ZER.raf = requestAnimationFrame(track);
}

/** Jingle der Enthüllung. Klingt davor noch einer, kommt er danach. Abbrechen geht auch, solange er wartet */
export function jingle(look: Stage): () => void {
  const { nach } = look;
  let stop: (() => void) | undefined;
  let t: Timer | undefined;
  const los = (): void => {
    stop = sfx(look.sfx);
    const n = App.view?.games;
    if (nach)
      t = setTimeout(() => {
        const v = App.view;
        // Die Enthüllung ist dann schon vorbei, eine neue Partie bricht ihn über ZER.stop trotzdem ab
        if (v?.phase === 'over' && v.games === n && nach.wer(v)) stop = ZER.stop = sfx(nach.sfx);
      }, nach.ms);
  };
  const ms = look.rest?.() ?? 0;
  if (ms > 0) t = setTimeout(los, ms);
  else los();
  return () => {
    clearTimeout(t);
    stop?.();
  };
}

/** Bühne an: Abdunkeln, Spotlicht, Posaune, Haufen und Konfetti. */
function reveal(v: View, pid: string, gen: number, six: number): void {
  const cur = App.view;
  if (gen !== ZER.gen || !cur || cur.game !== v.game || cur.phase !== 'over' || cur.games !== v.games) return;
  const look = planOf(v.game);
  if (look.kind === 'none') return;
  releaseLog();
  unhide();
  if (document.hidden) return;
  const z = stage();
  if (!z) return;
  ZER.on = true;
  // Musik schweigt während der ganzen Zeremonie, nicht nur solange ein Jingle läuft (Shithead hat die Posaune)
  musicSync();
  ZER.pid = pid;
  const moved = focusOpp(pid);
  z.hidden = false;
  z.classList.remove('slow');
  void z.offsetWidth;
  const crown = look.kind === 'crown';
  z.classList.toggle('crown', crown);
  const zring = $opt('#zer .zer-ring');
  if (zring) zring.innerHTML = sign(look.mark);
  z.classList.add('reveal');
  track();
  ZER.stop = jingle(look);
  const calm = reduceMotion();
  const ring = $opt('#zer .zer-ring');
  setTimeout(
    () => {
      if (gen !== ZER.gen || !ZER.on) return;
      const el = panelFor(pid);
      // Am eigenen Platz auf die Karten wie bei den Gegnern, die Kopfzeile mit Leben und Punkten bleibt frei
      const at = el?.querySelector<HTMLElement>(':scope>.mehead+*') ?? el;
      if (at && !calm && z.classList.contains('hole'))
        dropOn(at, look.mark, () => {
          ring?.classList.add('mark');
          if (at !== el) haptic('big');
        });
      else ring?.classList.add('mark');
      // Krawatte oder Schulterklappen: Die Sechs fliegt nach dem Zeichen auf den Platz
      if (six) KINO?.sixFly(v, pid, gen);
    },
    // Erst zoomt das Spotlicht heran, dann plumpst der Haufen
    moved ? CAR_GLIDE_MS + 300 : 500,
  );
  if (!calm) {
    const loser = pid === App.me && !crown;
    const first = firstOf(v) === App.me || (crown && pid === App.me);
    setTimeout(() => {
      if (gen !== ZER.gen || !ZER.on) return;
      const l = lookNow();
      const colors = paletteOf(l, look.palette);
      // Wer den Titel zum ersten Mal hat, bekommt zusätzlich Funken
      const spark = sparkOf(l, crown && look.palette === 'gold');
      confetti({
        colors: first ? [...colors, spark, spark] : [...colors],
        n: 80,
        dur: [3200, 1400],
        extra: [{ ch: look.mark, n: loser || (crown && pid === App.me) ? 12 : 4 }],
        cls: 'zerc',
      });
    }, 500);
  }
  if (ZER.t) clearTimeout(ZER.t);
  ZER.t = setTimeout(() => stopCeremony(true), ZER_REVEAL_MS + 5000);
}

/** Ende der Enthüllung. Übersprungen heißt: alles sofort weg, auch Klang und Konfetti. */
export function stopCeremony(skipped: boolean): void {
  if (ZER.t) clearTimeout(ZER.t);
  ZER.t = null;
  cancelAnimationFrame(ZER.raf);
  ZER.on = false;
  musicSync();
  ZER.games = -1;
  releaseLog();
  unhide();
  mark();
  KINO?.unsink();
  const z = stage();
  if (z) {
    z.classList.remove('reveal', 'hole', 'nohole', 'slow', 'crown');
    $opt('#zer .zer-ring')?.classList.remove('mark');
    setTimeout(() => !ZER.on && !ZER.slow && (z.hidden = true), 260);
  }
  ZER.slow = false;
  // Der Haufen geht mit der Zeremonie, sonst schimmert er durch das aufgehende Blatt (über „1.“ oder Knöpfen)
  if (skipped) ZER.stop?.();
  document.querySelectorAll<HTMLElement>(skipped ? '.zerc, .zerdrop' : '.zerdrop').forEach((c) => {
    c.style.transition = 'opacity .2s';
    c.style.opacity = '0';
    setTimeout(() => c.remove(), 220);
  });
  ZER.stop = null;
}

/** Neuer Tisch, Verlassen, Fortsetzen: alles zurück. */
export function resetCeremony(): void {
  ZER.gen++;
  App.zerHide = '';
  ZER.before = null;
  stopCeremony(true);
  watch.fn?.();
}

/**
 * Zurück in die Lobby (Partie abbrechen, Zur Lobby, Neue Partie): Abläufe, Flüge, Meldungen, Sprechblasen, Würfe,
 * Cabo-Einblendungen und die Zeremonie enden sofort, nichts läuft über der Lobby weiter (Punkt 82). Verlassen und
 * neuer Tisch räumen dasselbe über resetTableUI ab.
 */
export function stopTableFx(): void {
  resetSeq();
  resetAnnouncements();
  resetToss();
  resetGameUIs();
  resetCeremony();
  App.holdUntil = 0;
  if (App.holdT) clearTimeout(App.holdT);
  App.holdT = null;
}

/**
 * Jede neue Ansicht: Gehört sie nicht mehr zur Partie der Zeremonie (Lobby, neue Tauschrunde),
 * wird alles abgebrochen. Chat oder Reaktionen während der Zeitlupe lassen sie laufen. Geht es vom Tisch in die
 * Lobby, endet alles vom Tisch, auch ein Shithead-Ablauf, der die Lobby sonst bis zu seinem Ende zurückhielte.
 */
export function ceremonyGuard(v: View): void {
  if (v.game !== 'shithead') loadKino();
  guard(v);
  mark(v);
}

function guard(v: View): void {
  // In die Lobby oder eine neue Partie („Neue Partie“, Revanche): Was von der alten noch läuft, hört sofort auf
  const old = App.view;
  if (old && old.phase !== 'lobby' && (v.phase === 'lobby' || v.games !== old.games)) stopTableFx();
  if (ZER.games < 0) return;
  if (v.game === ZER.game && v.phase === 'over' && v.games === ZER.games) return;
  // Die neue Ansicht zeichnet gleich ohnehin alles neu
  resetCeremony();
  dropAnnouncements('zer');
}

/** Meldung für den Verlierer, mit Spruch, Zähler und Ergebnis des eigenen Tipps, dazu derselbe Text für den Vorleser. */
export function message(v: View, e: EndEntry, look: Stage): { title: string; sub: string; say: string } {
  const pid = heroOf(e) ?? '';
  const mine = pid === App.me;
  const name = nameOf(v, pid, e.name);
  // Durak mit Krawatte oder Schulterklappen (Punkt 14), der Zähler bleibt beim Durak
  const what = e.k === 'dkend' && e.six ? ZER_TEXT.six(e.six) : look.what;
  const crown = look.kind === 'crown';
  // Verteidigt der Cabo-König die Krone, gibt es dafür einen eigenen Spruch (Pasch nur, wenn es einen Topf gibt)
  const stays = (e.k === 'cbend' || e.k === 'paend') && !!e.again && !mine ? look.taunts.stays : undefined;
  const t = mine ? taunt(look.taunts.self, null, e.n) : taunt(stays ?? look.taunts.other, { name }, e.n);
  const cnt = look.count(v, pid);
  // Ab dem zweiten Titel an diesem Tisch der Wiederholungsspruch, er nennt die Zahl selbst (Punkt 16). Er redet in
  // der dritten Person, für einen selbst bleibt der eigene Spruch mit Zählerzeile
  const again = !stays && !mine && cnt >= 2 ? look.taunts.again : undefined;
  let sub = `<span class="tt">${esc(again ? taunt(again, { name, n: cnt }, e.n) : t)}</span>`;
  if (cnt >= 2 && !again) sub += `<span class="zer-n">${ZER_UI.count(cnt, look.what)}</span>`;
  const hit = 'hits' in e ? e.hits?.[App.me] : undefined;
  const bet = (v.sh?.bets ?? v.dk?.bets)?.[App.me];
  if (hit) sub += `<span class="tt bt">${ZER_UI.betHit(num(hit.q))}</span>`;
  else if (bet && typeof bet.on === 'string') sub += `<span class="tt bt">${ZER_UI.betMiss}</span>`;
  // Ohne den Hinweis zum Überspringen, jeder Teil ein eigener Satz
  const said = [...sub.matchAll(/<span[^>]*>(.*?)<\/span>/g)].map((x) => plain(x[1]));
  sub += `<span class="zer-hint">${skipHint()}</span>`;
  const cls = crown ? 'g' : 'r';
  const title =
    crown && e.k !== 'cbend'
      ? ZER_TEXT.won(mine ? '' : esc(name))
      : `${ZER_UI.lead(mine, esc(name), crown)}<span class="${cls}">${what}!</span>`;
  return { title, sub, say: sentences(plain(title), ...said) };
}

/**
 * Startet die Zeremonie zum Eintrag shend, dkend, cbend, szend oder paend. Die Enthüllung beginnt, wenn die Meldung dran
 * ist. `shown`: Der Ablauf des Spiels ist gerade zu Ende gegangen (LevelCtx.seqd)
 */
export function shitheadCeremony(v: View, e: EndEntry, shown = false): void {
  const pid = heroOf(e);
  // Hat dieser Browser mehrere Partien verpasst, zählt nur das letzte Ende, wie in hideShithead
  if (!pid || v.log.some((x) => isEnd(x) && x.n > e.n)) return;
  const look = planOf(v.game);
  // Ohne Zeremonie in diesem Spiel (Schnautz) oder mit einem Eintrag aus einem anderen Spiel gibt es keine Show
  if (look.kind === 'none' || e.k !== look.endKind) {
    unhide();
    return;
  }
  // Zeigt die App dieses Spiel als Szene, sähe die Show niemand: sceneEnd hält das Ergebnis so lange zurück, wie sie
  // dauern würde. Der Schub zählt jetzt, gleich danach gilt er als gesehen. Lädt das Stück nicht, wartet das Ergebnis
  // genauso lange, nur ohne Klang
  const fresh = v.log.filter((x) => x.n > App.seenN || x === e);
  const ff = ffwdInLog(v.log);
  const lead = revealDelayOf(v.game, fresh, 0, { ffwd: ff, result: v.result, shown });
  if (watch.scene?.(v.game)) {
    const gen = ++ZER.gen;
    loadKino();
    void KP?.then(() => {
      if (KINO) return KINO.sceneEnd(v, fresh, gen, shown);
      setTimeout(() => {
        if (gen !== ZER.gen) return;
        releaseLog();
        unhide();
      }, lead);
    });
    return;
  }
  // Steht schon eine Ansicht aus einer anderen Partie an, lohnt sich nichts mehr
  const nx = SEQ.next;
  if (nx && !(nx.game === v.game && nx.phase === 'over' && nx.games === v.games)) {
    unhide();
    return;
  }
  ZER.games = v.games;
  ZER.game = v.game;
  const gen = ++ZER.gen;
  // Schnautz: Hält das Aufdecken der letzten Runde den Verlauf schon früher an, bleibt es dabei. Das Kino gibt ihn
  // dann nicht frei, solange die Zeremonie wartet (ZER.games, src/ui/schnautz/kino.ts)
  // Rommé, Mau-Mau, Gier und Bunt: Direkt davor stehen schon alle Punkte (roscore, mmscore, giscore, buscore)
  const scored = e.k === 'roend' || e.k === 'mmend' || e.k === 'giend' || e.k === 'buend';
  ZER.logN = e.k === 'szend' && ZER.logN && ZER.logN < e.n ? ZER.logN : scored ? e.n - 1 : e.n;
  renderLog(v);
  // Cabo: erst die Zählshow der letzten Runde, dann zählen die Gesamtstände hoch, dann fällt die Krone. Schnautz:
  // erst das Aufdecken, dann versinkt, wer zuletzt unterging. Beim Vorspulen gibt es beides nicht. Der Platzhalter
  // hält auch die Revanche-Ansage dahinter
  if (e.k === 'cbend' && !ff) KINO?.crownWait(v, gen);
  if (e.k === 'szend' && !ff) KINO?.sinkWait(v, e.down ?? [], gen);
  if (scored) KINO?.outWait(look.leadMs);
  // Rausschmiss: erst rollt der Würfel aus und die letzte Figur kommt heim. Klingelstreich: erst fliegt der letzte
  // Haufen, nach „Du bist raus!“ liegt er schon
  const out = fresh.some((x) => x.k === 'glout' && x.p === App.me);
  // Nach der Notbremse hält die Meldung dazu die Krone selbst zurück
  if ((e.k === 'raend' || (e.k === 'glend' && !out)) && !ff && !stopped(fresh)) KINO?.outWait(lead);
  const m = message(v, e, look);
  announce({
    icon: look.mark,
    tone: look.tone,
    cls: 'zer',
    title: m.title,
    sub: m.sub,
    ms: ZER_REVEAL_MS,
    // annNext spricht ihn nach onShow, also mit der Enthüllung und erst nach unhide (App.zerHide)
    say: m.say,
    onShow: () => reveal(v, pid, gen, e.k === 'dkend' ? num(e.six) : 0),
    onEnd: (skipped) => {
      if (gen === ZER.gen) stopCeremony(skipped);
    },
  });
  holdForAnnouncements();
  holdOverlay();
}

/** Vor der nächsten großen Meldung so lange warten, sobald das Kino da ist */
export const outWait = (ms: number): void => KINO?.outWait(ms);

/** Dev-Menü: Die Enthüllung der letzten Partie noch einmal zeigen, nur in diesem Browser (lädt mit dem Kino) */
export function replayCeremony(): void {
  loadKino();
  void KP?.then(() => KINO?.replay());
}

/** Tippt jemand während der Enthüllung auf den Tisch, ist sie vorbei. */
export const ceremonyOn = (): boolean => ZER.on;
