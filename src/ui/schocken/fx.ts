/*
 * Schocken-Effekte, bei allen am Tisch: Becher klappern, Würfel kippen aus dem Becher, ein verdeckter Wurf bleibt drunter,
 * dann das Lüften (Becher reihum hoch, Deckel wandern) und am Ende die Zeremonie. Meldungen stehen in ./say.ts. Bewegt
 * wird per CSS (table/schocken.css), hier stehen nur Zeiten und Klänge. Keine 3D-Würfel wie bei Pasch: Die gefallen dem
 * User dort nicht (26.12.2026), und ein verdeckter Wurf hat ohnehin keine Augen zum Zeigen.
 */
import { SC_CAPS } from '../../game/constants';
import type { LogEntry, View } from '../../game/types';
import { haptic } from '../a11y/haptic';
import { App, watch } from '../app';
import { shitheadCeremony } from '../ceremony';
import { reduceMotion } from '../dom';
import { turnId } from '../helpers';
import type { LevelCtx } from '../levels';
import { cupSlide, cupWiggle, isShaking, shakeFree } from '../pasch/cup';
import { flightMs, IMPACT, TAP_FLING } from '../pasch/dice3d';
import { calm } from '../prefs';
import { render } from '../render/index';
import { sfx } from '../sound';
import { liftOf, SC, type Show } from './logic';
import { liftSay, scTurnHint } from './say';

export type Throw = Extract<LogEntry, { k: 'scthrow' }>;

/** So lange fliegt dieser Wurf, bis der letzte Würfel liegt. In der App läuft so lange ihr Kino */
export const flyMs = (e: Throw): number => flightMs(e.fl?.v ?? TAP_FLING.v, Math.max(0, e.c - 1));
/** Am Web-Tisch mit „Ruhig“ liegt er sofort, unter der Szene der App wartet er auf ihr Kino */
const landMs = (e: Throw): number => (reduceMotion() && !(watch.scene?.('schocken') && !calm()) ? 0 : flyMs(e));

const redraw = (): void => {
  App.anim = {};
  if (App.view?.game === 'schocken') render();
  // Der native Tisch baut seine Szene neu, auch wenn sich am Web-Tisch nichts zeigt
  watch.table?.();
};

/** Verdeckter Wurf: Der Becher knallt auf den Tisch, darunter klappern die Würfel aus */
function slam(mine: boolean, live: () => boolean = () => true): void {
  setTimeout(() => {
    if (!live()) return;
    sfx('cupslam', mine ? 0.9 : 0.6);
    sfx('dicecup', mine ? 0.9 : 0.6);
    if (mine) haptic('small');
  }, 200);
}

/** Deckel wandern: ein Klang je Übergabe, passend zur Menge */
const lids = (n: number): void => void sfx(n > 3 ? 'lidslide' : n > 1 ? 'lidstack' : 'diceplace');

/** Nach dem Zeichnen (GameUI.flights): Der neueste offene Wurf landet, ein verdeckter klappt auf den Tisch */
export function scFlights(prev: View, v: View, fresh: readonly LogEntry[]): void {
  const e = fresh.filter((x): x is Throw => x.k === 'scthrow').at(-1);
  const mine = e?.p === App.me;
  if (e?.u) slam(mine);
  else if (e) {
    const ms = landMs(e);
    const key = `${v.games}:${v.sc?.t}:${v.sc?.roll}`;
    setTimeout(() => {
      sfx('land', mine ? 0.9 : 0.6);
      if (mine) haptic('small');
    }, ms * IMPACT);
    setTimeout(() => {
      if (mine) shakeFree();
      const now = App.view;
      if (!SC.land || now?.game !== 'schocken' || `${now.games}:${now.sc?.t}:${now.sc?.roll}` !== key) return;
      SC.land = false;
      redraw();
    }, ms);
  }
  // Der Becher rutscht zur nächsten Person, nicht beim Vorspulen mit mehreren Zügen in einem Schub
  const from = turnId(prev);
  const to = v.phase === 'play' ? turnId(v) : null;
  if (from && to && from !== to && prev.phase === 'play' && prev.games === v.games)
    setTimeout(() => App.view?.game === 'schocken' && turnId(App.view) === to && cupSlide(from, to), e ? 700 : 250);
}

/**
 * Lüften (GameUI.show): erst gehen alle Becher reihum hoch, dann wandern die Deckel. Die Ansicht dahinter ist schon in der
 * nächsten Runde und wartet so lange (SEQ.busy)
 */
export function scShow(prev: View, v: View, fresh: LogEntry[]): { ms: number; start(): void; end(): void } | null {
  const s = liftOf(prev, v, fresh);
  if (!s) return null;
  const c: LevelCtx = { prev, v, fresh, me: App.me, seqd: false };
  const e = fresh.find((x) => x.k === 'sclift');
  SC.show = s;
  SC.land = false;
  const live = (): boolean => SC.show?.L === s.L;
  return {
    ms: s.at.ms,
    start: () => {
      if (s.last) slam(s.last.p === App.me, live);
      Object.keys(s.L.w).forEach((_, k) => {
        setTimeout(() => live() && sfx('cuplift'), s.at.lead + k * s.at.cup);
      });
      setTimeout(() => {
        if (!live()) return;
        SC.show = { ...s, step: 2 } satisfies Show;
        redraw();
        lids(s.L.all ? SC_CAPS : s.L.c);
        if (e?.k === 'sclift') liftSay(c, e);
      }, s.at.up);
    },
    end: () => {
      if (!live()) return;
      SC.show = null;
      // Erst jetzt ist sichtbar, wer als Nächstes wirft
      setTimeout(() => App.view?.game === 'schocken' && scTurnHint(App.view));
    },
  };
}

/** Effekt eines Logeintrags, den ./say.ts nicht ansagt: Klappern und Zeremonie */
export function scEffect(c: LevelCtx, e: LogEntry): void {
  const mine = e.p === App.me;
  if (e.k === 'scshake') {
    // Mein eigener Becher klappert schon als Schleife, solange ich ihn halte
    if (mine && isShaking()) return;
    const stop = sfx('cup', mine ? 0.9 : 0.5);
    setTimeout(stop, mine ? 1100 : 800);
    cupWiggle(e.p);
  }
  if (e.k === 'scend' && c.prev.phase !== 'over' && c.v.phase === 'over' && e.p) shitheadCeremony(c.v, e, c.seqd);
}
