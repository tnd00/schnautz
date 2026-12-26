/*
 * Pasch-Effekte (Hub Stufe 3), bei allen am Tisch: Schüttelt jemand den Becher, klappert es und sein Becher wackelt.
 * Ein Wurf fliegt als 3D-Würfel vom Platz des Werfers in die Wurfzone, schlägt hörbar auf und rollt auf die neuen
 * Augen (./throw.ts), gehaltene bleiben liegen. Halten und Freigeben gleitet zwischen Wurf und Bank. Das Stechen am
 * Partieende zeigt die Würfel je Person nacheinander in der Mitte, danach fällt die Krone. Meldungen zu Wurf, Eintragen
 * und Stechen stehen in ./say.ts. Echt wie am Tisch: Stift beim Eintragen (Strich bei 0), Tippen beim Ansagen, Klick
 * beim Legen in die Bank, und der Becher rutscht nach dem Eintragen, Anwürfeln und Stechen zur nächsten Person.
 */
import type { LogEntry, View } from '../../game/types';
import { App, watch } from '../app';
import { shitheadCeremony } from '../ceremony';
import { $opt, reduceMotion } from '../dom';
import { render } from '../render/index';
import { dragLanded } from '../table/drag';
import type { LevelCtx } from '../levels';
import { sfx } from '../sound';
import { paStichMs } from '../ceremony-plan';
import { turnId } from '../helpers';
import { paSpent, stichTimes } from './logic';
import { skinCheck, skinLanded } from './skin';
import { cupWhy, PA, rollSeed } from './table';
import { cupSlide, cupWiggle, flyIn, isShaking } from './throw';

type Rects = Map<string, DOMRect>;
/** Welche Würfel vor dem Zeichnen in der Bank lagen, je Lage aus diceRects */
const BANKED = new WeakMap<Rects, ReadonlySet<string>>();
const inBank = (el: Element): boolean => !!el.closest('#center .pbank');

/** Wo die Würfel der Mitte gerade liegen, je Index */
export function diceRects(): Rects {
  const m: Rects = new Map();
  const bank = new Set<string>();
  document.querySelectorAll<HTMLElement>('#center .pamid .pdie[data-i]').forEach((el) => {
    m.set(el.dataset.i ?? '', el.getBoundingClientRect());
    if (inBank(el)) bank.add(el.dataset.i ?? '');
  });
  BANKED.set(m, bank);
  return m;
}

/**
 * Würfel, die zwischen Wurf und Bank gewechselt sind, gleiten von ihrem alten Platz an den neuen. Kommt dabei einer
 * in die Bank, klickt es einmal (beim Antippen sofort, beim Ziehen und bei allen anderen mit der neuen Ansicht).
 */
export function flipDice(before: Rects, skip: ReadonlySet<string> = new Set()): void {
  const was = BANKED.get(before);
  if (was && !skip.size) {
    const now = [...document.querySelectorAll<HTMLElement>('#center .pamid .pdie[data-i]')];
    if (now.some((el) => inBank(el) && !was.has(el.dataset.i ?? '') && before.has(el.dataset.i ?? '')))
      sfx('diceplace', App.view && turnId(App.view) === App.me ? 0.9 : 0.6);
  }
  if (reduceMotion() || !before.size) return;
  document.querySelectorAll<HTMLElement>('#center .pamid .pdie[data-i]').forEach((el) => {
    const i = el.dataset.i ?? '';
    const a = before.get(i);
    if (!a || skip.has(i)) return;
    const b = el.getBoundingClientRect();
    const dx = a.left + a.width / 2 - (b.left + b.width / 2);
    const dy = a.top + a.height / 2 - (b.top + b.height / 2);
    if (Math.abs(dx) < 2 && Math.abs(dy) < 2) return;
    const s = a.width / (b.width || 1);
    el.animate([{ transform: `translate(${dx}px, ${dy}px) scale(${s})` }, { transform: 'none' }], {
      duration: 260,
      easing: 'cubic-bezier(.2,.8,.3,1)',
    });
  });
}

/** Vor dem Zeichnen: Lage der Würfel. Ein gerade abgelegter Würfel startet dort, wo der Finger ihn losließ. */
export function paSnap(): Rects {
  const m = diceRects();
  const l = dragLanded();
  if (l?.key.g === 'pasch' && l.rects[0]) m.set(String(l.key.i), l.rects[0]);
  return m;
}

/** Pause zwischen Landung des letzten Wurfs und dem Wandern in die Bank (ms) */
export const BANK_PAUSE_MS = 450;

/**
 * Der neueste Wurf liegt: Punkte der Vorschläge zeigen, nach dem letzten Wurf nach einer kurzen Pause alle Würfel in
 * die Bank gleiten lassen. Nur Anzeige, bei allen am Tisch gleich (jedes Gerät nach seiner eigenen Landung). Läuft
 * noch ein Effekt der Würfel-Kosmetik (`fxMs`, ./skin.ts), bleiben sie liegen, bis er durch ist.
 */
function settle(v: View, fxMs = 0): void {
  if (!PA.land) return;
  PA.land = false;
  for (const el of document.querySelectorAll('#me .pawait')) el.classList.remove('pawait');
  // Der native Tisch hat keine Klassen: Seine Szene bekommt die Punkte erst durch neues Bauen
  watch.table?.();
  const P = v.pa;
  // Nichts mehr zu werfen: verbraucht, oder es liegt mein Pasch (W125), dann sperrt sich der Becher
  const done = (w: View): boolean => paSpent(w, turnId(w)) || cupWhy(w)?.e === 'pa.five';
  if (!P || P.s || !done(v)) return;
  const key = `${v.games}:${P.t}`;
  setTimeout(
    () => {
      const now = App.view;
      if (now?.game !== 'pasch' || PA.land || `${now.games}:${now.pa?.t}` !== key || !done(now)) return;
      const before = diceRects();
      App.anim = {};
      render();
      flipDice(before);
    },
    Math.max(BANK_PAUSE_MS, fxMs),
  );
}

/** Pause nach dem Stift, bevor der Becher weiterrutscht, und nach der Landung beim Anwürfeln und Stechen (ms) */
export const CUP_SLIDE_MS = { score: 350, roll: 550 } as const;

/** Becher zur Person, die jetzt dran ist, wenn sie es nach der Pause noch ist */
function passCup(v: View, from: string | undefined, wait: number): void {
  const to = v.phase === 'play' ? turnId(v) : '';
  if (!from || !to || from === to) return;
  setTimeout(() => {
    const now = App.view;
    if (now?.game === 'pasch' && now.games === v.games && now.phase === 'play' && turnId(now) === to)
      cupSlide(from, to);
  }, wait);
}

/**
 * Stift und Becher (bei allen am Tisch, nach dem Zeichnen, damit Plätze und Block schon stehen): Eintragen kratzt
 * mit dem Stift, bei 0 ein Strich, danach rutscht der Becher weiter. Ansagen tippt mit dem Stift aufs Feld. Nur der
 * jeweils letzte Eintrag eines Schubs klingt (Vorspulen).
 */
function penAndCup(v: View, fresh: readonly LogEntry[]): void {
  const sc = fresh.filter((e) => e.k === 'pascore').at(-1);
  if (sc?.k === 'pascore') {
    sfx(sc.pts ? 'pen' : 'strike', sc.p === App.me ? 0.9 : 0.6);
    // Ein Wurf der nächsten Person im selben Schub nimmt den Becher schon mit
    if (!fresh.some((e) => e.k === 'paroll' && e.n > sc.n)) passCup(v, sc.p, CUP_SLIDE_MS.score);
  }
  const call = fresh.filter((e) => e.k === 'pacall').at(-1);
  if (call && !(sc && sc.n > call.n)) sfx('pencall', call.p === App.me ? 0.9 : 0.6);
}

/** Nach dem Zeichnen: Wurf, Gleiten zwischen Wurf und Bank, Stechen am Partieende, Stift und Becher */
export function paFlights(prev: View, v: View, snap: unknown, fresh: LogEntry[]): void {
  if (v.game !== 'pasch') return;
  skinCheck(v);
  penAndCup(v, fresh);
  const rolled = fresh.filter((e) => e.k === 'paroll').at(-1);
  // Ganzer Zug in einem Schub (Uhr abgelaufen, jemand ist weg): Der Wurf ist schon eingetragen, die Würfel der
  // nächsten Person liegen ruhig. Nichts fliegt, der neue Stand gleitet nur an seinen Platz
  const scored = !!rolled && fresh.some((e) => e.k === 'pascore' && e.n > rolled.n);
  if (v.phase === 'over' && fresh.some((e) => e.k === 'pastich')) stichShow(paStichMs(fresh));
  else if (rolled?.k === 'paroll' && v.phase === 'play' && !scored) {
    const all = rolled.s || rolled.o;
    const kept = new Set((all ? [] : (rolled.h ?? [])).map(String));
    flyIn(v, rolled, () => {
      // Fliegt inzwischen schon der nächste Wurf, landet erst der
      if (App.view?.game === 'pasch' && rollSeed(App.view) !== rolled.n) return;
      settle(v, skinLanded(v, rolled.p, !!all));
      // Anwürfeln und Stechen: Wer geworfen hat, schiebt den Becher weiter
      if (all) passCup(v, rolled.p, CUP_SLIDE_MS.roll);
    });
    flipDice(
      snap instanceof Map ? (snap as Rects) : new Map(),
      new Set(['0', '1', '2', '3', '4'].filter((i) => !kept.has(i))),
    );
    return;
  } else if (snap instanceof Map) flipDice(snap as Rects);
  // Neuer Wurf ohne Eintrag im Verlauf (Aufwachen): nichts fliegt, also gleich hinlegen. Eine andere Ansicht mitten im
  // Flug lässt die Würfel weiterfliegen.
  if (prev.pa?.roll !== v.pa?.roll || prev.pa?.t !== v.pa?.t) settle(v);
}

/** Stechen: Zeilen erscheinen nacheinander, jede mit Würfelklang */
function stichShow(total: number): void {
  const rows = [...document.querySelectorAll<HTMLElement>('#center .pastich .pstich')];
  const at = stichTimes(rows.length, total);
  rows.forEach((row, k) => {
    const delay = at[k];
    if (reduceMotion()) row.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, delay, fill: 'backwards' });
    else
      row.animate(
        [
          { opacity: 0, transform: 'translateY(10px) scale(.94)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 320, delay, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'backwards' },
      );
    setTimeout(() => {
      if (row.isConnected) sfx('dice', 0.8);
    }, delay);
  });
  // Erst nach dem letzten Stechwurf leuchtet die Siegerzeile auf
  const win = $opt('#center .pastich .pstich.win');
  if (!win || !rows.length) return;
  win.classList.remove('win');
  setTimeout(
    () => {
      if (win.isConnected) win.classList.add('win');
    },
    (at.at(-1) ?? 0) + 320,
  );
}

/** Effekt eines Logeintrags am Pasch-Tisch (GameUI.effect): Becher und Krönung. Wurf, Eintragen und Stechen sagt
 * ./say.ts an (paSays), damit nichts doppelt kommt. */
export function paEffect(c: LevelCtx, e: LogEntry): void {
  const { prev, v, fresh } = c;
  const mine = e.p === App.me;
  switch (e.k) {
    case 'pashake': {
      // Mein eigener Becher klappert schon als Schleife, solange ich ihn halte
      if (mine && isShaking()) return;
      const stop = sfx('cup', mine ? 0.9 : 0.5);
      setTimeout(stop, mine ? 1100 : 800);
      cupWiggle(e.p);
      return;
    }
    case 'paend': {
      if (prev.phase === 'over' || v.phase !== 'over' || !e.p) return;
      const wait = paStichMs(fresh);
      if (!wait) {
        shitheadCeremony(v, e);
        return;
      }
      // Das Ergebnisblatt wartet, bis das Stechen in der Mitte durch ist, danach übernimmt die Krönung
      App.holdUntil = Math.max(App.holdUntil, Date.now() + wait + 250);
      setTimeout(() => {
        const now = App.view;
        if (now?.game === 'pasch' && now.games === v.games && now.phase === 'over') shitheadCeremony(v, e);
      }, wait);
      return;
    }
    default:
      return;
  }
}
