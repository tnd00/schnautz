/*
 * Pasch-Effekte (Hub Stufe 3), bei allen am Tisch: Schüttelt jemand den Becher, klappert es und sein Becher wackelt.
 * Ein Wurf fliegt als 3D-Würfel vom Platz des Werfers in die Wurfzone, schlägt hörbar auf und rollt auf die neuen
 * Augen (./throw.ts), gehaltene bleiben liegen. Halten und Freigeben gleitet zwischen Wurf und Bank. Das Stechen am
 * Partieende zeigt die Würfel je Person nacheinander in der Mitte, danach fällt die Krone. Meldungen nur über emit,
 * die Stufe sagt cueOf (src/ui/levels.ts).
 */
import { PA_BONUS, PA_BONUS_AT, PA_ROLLS, PA_UPPER } from '../../game/constants';
import type { LogEntry, View } from '../../game/types';
import { PA_FIELD_NAME } from '../../content/texts/common';
import { App } from '../app';
import { shitheadCeremony } from '../ceremony';
import { $opt, reduceMotion } from '../dom';
import { emit } from '../feedback';
import { render } from '../render/index';
import { dragLanded } from '../table/drag';
import { cueOf, type LevelCtx } from '../levels';
import { sfx } from '../sound';
import { paStichMs } from '../ceremony-plan';
import { flightMs } from './dice3d';
import { stichTimes } from './logic';
import { PA } from './table';
import { cupWiggle, flyIn, isShaking } from './throw';

type Rects = Map<string, DOMRect>;

/** Wo die Würfel der Mitte gerade liegen, je Index */
export function diceRects(): Rects {
  const m: Rects = new Map();
  document.querySelectorAll<HTMLElement>('#center .pamid .pdie[data-i]').forEach((el) => {
    m.set(el.dataset.i ?? '', el.getBoundingClientRect());
  });
  return m;
}

/** Würfel, die zwischen Wurf und Bank gewechselt sind, gleiten von ihrem alten Platz an den neuen */
export function flipDice(before: Rects, skip: ReadonlySet<string> = new Set()): void {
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

/** Pause zwischen Landung des dritten Wurfs und dem Wandern in die Bank (ms) */
export const BANK_PAUSE_MS = 450;

/**
 * Der neueste Wurf liegt: Punkte der Vorschläge zeigen, nach dem dritten Wurf nach einer kurzen Pause alle Würfel in
 * die Bank gleiten lassen. Nur Anzeige, bei allen am Tisch gleich (jedes Gerät nach seiner eigenen Landung).
 */
function settle(v: View): void {
  if (!PA.land) return;
  PA.land = false;
  document.querySelector('#me .ppicks.pawait')?.classList.remove('pawait');
  const P = v.pa;
  if (!P || P.s || P.roll < PA_ROLLS) return;
  const key = `${v.games}:${P.t}`;
  setTimeout(() => {
    const now = App.view;
    if (now?.game !== 'pasch' || PA.land || `${now.games}:${now.pa?.t}` !== key || (now.pa?.roll ?? 0) < PA_ROLLS)
      return;
    const before = diceRects();
    App.anim = {};
    render();
    flipDice(before);
  }, BANK_PAUSE_MS);
}

/** Nach dem Zeichnen: Wurf, Gleiten zwischen Wurf und Bank, Stechen am Partieende */
export function paFlights(prev: View, v: View, snap: unknown, fresh: LogEntry[]): void {
  if (v.game !== 'pasch') return;
  const rolled = fresh.filter((e) => e.k === 'paroll').at(-1);
  if (v.phase === 'over' && fresh.some((e) => e.k === 'pastich')) stichShow(paStichMs(fresh));
  else if (rolled?.k === 'paroll' && v.phase === 'play') {
    const kept = new Set((rolled.s ? [] : (rolled.h ?? [])).map(String));
    flyIn(v, rolled, () => settle(v));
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

/** Eine Meldung erst, wenn die Würfel liegen: so lange wie der längste Flug */
const afterLanding = (e: Extract<LogEntry, { k: 'paroll' }>, f: () => void): void => {
  if (reduceMotion()) return f();
  setTimeout(f, flightMs(e.fl?.v ?? 50, 4));
};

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

/** Effekt eines Logeintrags am Pasch-Tisch (GameUI.effect) */
export function paEffect(c: LevelCtx, e: LogEntry): void {
  const { prev, v, fresh } = c;
  const cue = cueOf(e, c);
  const mine = e.p === App.me;
  switch (e.k) {
    case 'paroll': {
      // Aufschlag und Vibration kommen mit dem Flug (./throw.ts), hier nur die Meldung, wenn alles liegt
      const d = e.d;
      if (d.length === 5 && d[0] >= 1 && d.every((x) => x === d[0]))
        afterLanding(e, () =>
          emit(cue, {
            pid: e.p,
            text: 'würfelt einen Pasch!',
            mine: 'würfelst einen Pasch!',
            icon: '🎲',
            tone: 'gold',
            ms: 1800,
          }),
        );
      return;
    }
    case 'pashake': {
      // Mein eigener Becher klappert schon als Schleife, solange ich ihn halte
      if (mine && isShaking()) return;
      const stop = sfx('cup', mine ? 0.9 : 0.5);
      setTimeout(stop, mine ? 1100 : 800);
      cupWiggle(e.p);
      return;
    }
    case 'pascore': {
      const f = PA_FIELD_NAME[e.f] ?? 'ein Feld';
      const card = v.pa?.P[e.p ?? ''];
      const up = card ? PA_UPPER.reduce((a, x) => a + (card[x] ?? 0), 0) : 0;
      const bonus = PA_UPPER.includes(e.f) && up >= PA_BONUS_AT && up - e.pts < PA_BONUS_AT;
      if (e.x)
        emit(cue, {
          pid: e.p,
          text: `würfelt noch einen Pasch, ${e.x} obendrauf!`,
          mine: `würfelst noch einen Pasch, ${e.x} obendrauf!`,
        });
      else if (e.pts <= 0) emit(cue, { pid: e.p, text: `streicht ${f}`, mine: `streichst ${f}` });
      else if (bonus)
        emit(cue, {
          pid: e.p,
          text: `knackt den Bonus, ${PA_BONUS} obendrauf!`,
          mine: `knackst den Bonus, ${PA_BONUS} obendrauf!`,
        });
      else emit(cue, { pid: e.p, text: `trägt ${e.pts} bei ${f} ein`, mine: `trägst ${e.pts} bei ${f} ein` });
      return;
    }
    case 'pastich':
      // Nur einmal je Schub ansagen, auch wenn mehrere Stechrunden nötig waren
      if (fresh.find((x) => x.k === 'pastich') !== e) return;
      emit(cue, {
        text: 'Stechen!',
        icon: '🎲',
        tone: 'gold',
        sub: 'Gleichstand vorn, jetzt entscheiden die Würfel.',
        ms: 900,
      });
      return;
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
