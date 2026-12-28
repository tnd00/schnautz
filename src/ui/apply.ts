/*
 * Neue Ansicht anwenden. Herzstück der Oberfläche: setzt Auswahl zurück, startet Animationen,
 * spielt bei Shithead Sequenzen ab und löst Töne und Meldungen aus.
 */
import type { View } from '../game/types';
import { cosmSamples } from './soundboard';
import { markLost, runFlights } from './animations';
import { App, watch } from './app';
import { num } from './dom';
import { effects } from './effects';
import { beginBatch, emit } from './feedback';
import { ownSeatNote } from './feedback-rules';
import { SS } from './storage';
import { pById } from './helpers';
import { render } from './render/index';
import { renderLog } from './render/log';
import { SEQ, runSeq, shPlan, totalMs, type Step } from './shithead/sequence';
import { syncWin } from './shithead/window';
import { syncClock } from './clock';
import { sfx, sfxCalm } from './sound';
import { ceremonyGuard, hideShithead, ZER, zerSlow } from './ceremony';
import { liveFx } from './livefx';
import { syncNext } from './nextround';
import { placePick } from './toss';
import { viewSig } from './viewsig';
import { gameMissing, lazyUI, loadGame, lobbyMissing, uiOf } from './game-ui';
import { setWait, showScreen } from './screens';
import { GAME_NAME } from '../game/games';
import { CORE_TEXT } from '../content/texts/ui-core';
import { sockeSync } from './socke';

function bumpSeen(v: View): void {
  App.seenN = v.log.reduce((mx, e) => Math.max(mx, e.n), App.seenN);
}

/** Sequenzen, die wegen Hintergrund-Tab o. ä. hängen, nach einer Weile beenden. */
const SEQ_WATCHDOG_MS = 2500;

/** Ansicht, die auf das Stück ihres Spiels oder der Lobby wartet (src/ui/game-ui.ts). Nur die neueste zählt. */
let parked: View | null = null;
/** Das jüngste Laden, `code` ist sein Tisch. Ältere wenden nichts mehr an */
let loader = { code: '' };
/** Abstand, in dem ein gescheitertes Stück neu lädt */
const LOAD_AGAIN_MS = 3000;

/**
 * Das Stück des Spiels fehlt noch: laden, solange die letzte Ansicht parken und sie danach anwenden. In der Lobby
 * bleibt die alte Ansicht stehen, sonst zeigt der Wartebildschirm, was lädt.
 */
function waitForGame(v: View): void {
  // Wer den Tisch wechselt, während noch der alte lädt, fängt neu an
  const first = !parked || loader.code !== App.code;
  parked = v;
  if (!first) return;
  if (!App.view || v.phase !== 'lobby') {
    showScreen('wait');
    setWait(CORE_TEXT.loading(gameMissing(v.game) ? GAME_NAME[v.game] : CORE_TEXT.lobby));
  }
  loadParked((loader = { code: App.code }));
}

/**
 * Scheitert das Laden, lädt im Browser main.ts die Seite einmal neu. Sonst (App, zweiter Fehler, Gast in der Partie)
 * versucht es sich hier alle paar Sekunden noch einmal, solange man an diesem Tisch sitzt: Ist gerade eine KI dran, die
 * mit dem Stück kommt, gäbe es keine neue Ansicht mehr und der Tisch stünde
 */
function loadParked(l: typeof loader): void {
  // Die geparkte Ansicht, solange sie noch gilt: am selben Tisch, und kein anderes Spiel kam inzwischen dazwischen
  const mine = (): View | null => {
    if (l !== loader) return null;
    if (!App.role || App.code !== l.code) parked = null;
    return parked;
  };
  const v = mine();
  if (!v) return;
  // In der Lobby fehlen beim ersten Mal oft beide Stücke, sie laden dann nebeneinander
  Promise.all([loadGame(v.game), v.phase === 'lobby' && loadGame('lobby')]).then(
    () => {
      const p = mine();
      if (!p) return;
      parked = null;
      applyView(p);
    },
    () => {
      // Wer vor dem Wartebildschirm sitzt, soll wissen, dass es am Netz hängt
      if (mine() && !App.view) setWait(CORE_TEXT.loadFail, CORE_TEXT.loadFailSub);
      setTimeout(() => loadParked(l), LOAD_AGAIN_MS);
    },
  );
}

export function applyView(v: View): void {
  watch.fn?.();
  if (gameMissing(v.game) || lobbyMissing(v)) return waitForGame(v);
  // Diese Ansicht ist neuer als eine, die noch auf ihr Stück wartet (anderes Spiel gewählt)
  parked = null;
  sockeSync(v);
  // Gehört die Zeremonie nicht mehr zu dieser Partie, endet sie sofort
  ceremonyGuard(v);
  // Würfe und Klänge sofort, auch während eine Sequenz die Ansicht noch zurückhält
  liveFx(v);
  if (SEQ.busy && Date.now() > SEQ.endAt + SEQ_WATCHDOG_MS) {
    if (SEQ.t) clearTimeout(SEQ.t);
    SEQ.t = null;
    if (SEQ.done) SEQ.done();
    else {
      SEQ.busy = false;
      SEQ.ov = null;
      zerSlow(false);
    }
  }
  if (SEQ.busy) {
    SEQ.next = v;
    return;
  }
  const prev = App.view;
  const sig = viewSig(v);
  if (prev && App.lastSig === sig) {
    // Nur Chat, Reaktionen, Würfe, Klänge oder neue Restzeiten: kein volles Neuzeichnen
    App.view = v;
    syncWin(v);
    syncClock(v);
    syncNext(v);
    effects(prev, v);
    bumpSeen(v);
    renderLog(v);
    return;
  }
  const fresh = v.log.filter((e) => e.n > App.seenN);
  // Nur wenn die Zeremonie auch läuft, also nicht nach Laden oder Neuverbinden
  if (prev) hideShithead(v, fresh);
  App.lastSig = sig;
  App.view = v;
  App.busy = false;
  // Kosmetik: Klänge vorladen, die hier jemand besitzt (W38)
  cosmSamples(v);
  syncWin(v);
  syncClock(v);
  syncNext(v);
  resetSelection(prev, v);
  // Beide räumen Auswahl und Einblendungen auch nach einem Spielwechsel ab, sobald ihr Stück einmal geladen ist
  const cuis = [uiOf('durak'), uiOf('cabo')];
  cuis.forEach((u) => u?.sync?.(prev, v, fresh));
  const lui = lazyUI(v.game);
  lui?.sync?.(prev, v, fresh);
  setAnimations(prev, v);

  const steps = prev ? shPlan(prev, v, fresh) : [];
  // Der Ablauf zeigt Verbrennen schon vor effects(): Sein Schub beginnt hier, damit er als das Große des Zugs zählt
  if (prev && steps.length) beginBatch(fresh);
  if (prev && steps.length && startSequence(prev, v, steps)) return;
  const show = prev && lui?.show?.(prev, v, fresh);
  if (prev && show) return startShow(prev, v, show);

  const lostNow: Record<string, true> = {};
  prev?.players.forEach((q) => {
    const p = pById(v, q.id);
    if (p && (p.lives < q.lives || (p.out && !q.out))) lostNow[p.id] = true;
  });
  if (prev) effects(prev, v);
  bumpSeen(v);
  // Durak und Spicker: Wo lagen die Karten vor dem Zeichnen? Danach fliegen sie von dort
  const csnaps = cuis.map((u) => prev && u?.snap?.(prev));
  const lsnap = prev && lui?.snap ? lui.snap(prev) : null;
  render();
  if (prev) runFlights(prev, v);
  if (prev) cuis.forEach((u, i) => csnaps[i] && u?.flights?.(prev, v, csnaps[i], fresh));
  if (prev) lui?.flights?.(prev, v, lsnap, fresh);
  markLost(lostNow, v);
  placePick();
  if (!prev) ownSeat(v);
}

/**
 * Eigene Übernahme oder Rückkehr: Die erste Ansicht spielt keine Effekte ab, deshalb hier einmal klein am Tisch.
 * Die Lognummer steht in sessionStorage, damit Neuladen nichts wiederholt. Ein neuer Tab kennt sie nicht, dort
 * hält ownSeatNote alte Einträge zurück. In der Lobby gibt es keine Meldung, gemerkt wird trotzdem.
 */
function ownSeat(v: View): void {
  if (!App.code) return;
  const key = `seat:${App.code}`;
  const note = ownSeatNote(v.log, App.me, SS.get<number>(key, -1), v.game);
  if (!note) return;
  // Auch in der Lobby merken, damit eine Übernahme dort später am Tisch nicht nachkommt
  SS.set(key, note.n);
  if (v.phase !== 'lobby') emit({ level: 'small' }, { text: note.text, delay: 400 });
}

function resetSelection(prev: View | null, v: View): void {
  const turnChanged = !prev || prev.turn !== v.turn || prev.phase !== v.phase || prev.round !== v.round;
  if (turnChanged || prev?.last?.n !== v.last?.n) App.ss = { src: null, idx: [] };
  if (turnChanged) {
    App.sel = { h: null, m: null };
    App.sw = { h: null, u: null };
  }
  if (!prev || prev.phase !== v.phase) App.peek = false;
}

function setAnimations(prev: View | null, v: View): void {
  App.anim = {};
  // Cabo beginnt jede Runde mit dem Ansehen
  const live = v.phase === 'choose' || v.phase === 'play' || v.phase === 'peek';
  // Neue Runde oder neue Partie: austeilen (Durak bleibt in Runde 1, also zählt auch die Partie)
  if ((!prev || v.round !== prev.round || v.games !== prev.games) && live) App.anim.deal = true;
  if (prev && v.phase === 'play' && prev.phase === 'choose') {
    App.anim.dealMid = true;
    if (v.last?.k === 'take' && v.last.p === App.me) App.anim.dealHand = true;
  }
  if (v.last && v.last.n > (prev?.last?.n ?? 0) && v.last.k === 'shplay' && v.last.p !== App.me)
    App.anim.pilePop = true;
  if (v.game === 'shithead' && v.phase === 'swap' && prev?.phase !== 'swap') App.anim.deal = true;
  // Karten erscheinen: kurzes Austeilgeräusch, bei neuer Runde oder Partie vorher gemischt
  if (prev && App.anim.deal && (v.round !== prev.round || v.games !== prev.games)) {
    sfx('shuffle');
    setTimeout(() => sfxCalm('deal', 600), 450);
  } else if (prev && (App.anim.deal || App.anim.dealMid)) sfxCalm('deal', 600);
}

/** Startet eine Shithead-Sequenz. Gibt false zurück, wenn das Zeichnen scheitert (dann normal weiter). */
function startSequence(prev: View, v: View, steps: Step[]): boolean {
  const total = totalMs(steps);
  App.holdUntil = Math.max(App.holdUntil, Date.now() + total + 250);
  App.anim.pilePop = false;
  SEQ.busy = true;
  SEQ.endAt = Date.now() + total;
  SEQ.ov = { pile: (prev.sh?.pile ?? []).slice(), burned: num(prev.sh?.burned), myHand: null };
  const pm = prev.sh?.P[App.me];
  const iPickUp = steps.some((x) => (x.k === 'pickup' || x.k === 'blind') && x.e.p === App.me);
  if (pm && Array.isArray(pm.hand) && iPickUp) SEQ.ov.myHand = pm.hand.slice();
  try {
    render();
  } catch (er) {
    console.warn(er);
    SEQ.busy = false;
    SEQ.ov = null;
    App.holdUntil = 0;
    return false;
  }
  SEQ.done = seqDone(prev, v);
  runSeq(steps, v, () => SEQ.done?.());
  return true;
}

/** Ablauf eines nachgeladenen Spiels (GameUI.show): gleiche Sperre und gleiches Ende wie bei Shithead */
function startShow(prev: View, v: View, show: { ms: number; start(): void; end(): void }): void {
  App.holdUntil = Math.max(App.holdUntil, Date.now() + show.ms + 250);
  SEQ.busy = true;
  SEQ.endAt = Date.now() + show.ms;
  beginBatch(v.log.filter((e) => e.n > App.seenN));
  const done = seqDone(prev, v);
  SEQ.done = () => {
    show.end();
    done();
  };
  try {
    render();
    show.start();
  } catch (er) {
    // Scheitert das Zeichnen, darf die Sperre nicht hängen bleiben
    console.error(er);
    return SEQ.done();
  }
  SEQ.t = setTimeout(() => SEQ.done?.(), show.ms);
}

/** Ende eines Ablaufs: neuer Stand, seine Effekte und Zeilen, dann die Ansicht, die so lange gewartet hat */
function seqDone(prev: View, v: View): () => void {
  const gen = SEQ.gen;
  return () => {
    SEQ.done = null;
    if (ZER.slow) zerSlow(false);
    if (gen !== SEQ.gen) return;
    SEQ.busy = false;
    SEQ.ov = null;
    App.anim = {};
    if (App.view !== v || !App.role) return;
    render();
    effects(prev, v, true);
    bumpSeen(v);
    renderLog(v);
    if (SEQ.next) {
      const nx = SEQ.next;
      SEQ.next = null;
      applyView(nx);
    }
  };
}
