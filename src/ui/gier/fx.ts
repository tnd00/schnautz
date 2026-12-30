/*
 * Gier: Karten gleiten vom Stapel an ihren Platz, und bevor eine doppelte Zahl ihre Folge zeigt, liegt sie erst da
 * (Zwischenbilder aus src/game/gier-show.ts). Meldungen stehen in ./say.ts, sie kommen nach dem letzten Bild.
 */
import { giNums, giOf } from '../../game/gier';
import { giFrames } from '../../game/gier-show';
import type { GiState } from '../../game/gier-typen';
import type { LogEntry, View } from '../../game/types';
import { App, watch } from '../app';
import { $opt, reduceMotion } from '../dom';
import { turnId } from '../helpers';
import { render } from '../render/index';
import type { GameUI } from '../game-ui';
import { musicSync, sfx } from '../sound';
import { dragLanded } from '../table/drag';
import { giAuto } from './input';
import { giTones, KLANG } from './klang';
import { GI, late, mine, preStep, shown } from './logic';

/** Wo jede offene Karte gerade liegt, nach ihrer Kennung */
export type GiSnap = Map<string, DOMRect>;

const MS = 380;
/** Abstand, wenn ein Schub mehrere verschiedene Töne bringt */
const TONE_GAP = 110;
const cards = (): HTMLElement[] => Array.from(document.querySelectorAll<HTMLElement>('#table .gic[data-fk]'));

export const giSnap = (): GiSnap => new Map(cards().map((el) => [el.dataset.fk!, el.getBoundingClientRect()]));

/** Was von `a` nach `b` neu liegt, klingt, danach hört die Musik auf den neuen Stand */
function giHear(a: GiState | undefined, b: GiState | undefined): void {
  if (b)
    giTones(a, b).forEach((t, i) => {
      const play = (): void => void sfx(t.s, 1, t.rate);
      if (i) setTimeout(play, i * TONE_GAP);
      else play();
    });
  musicSync();
}

/**
 * Musik (GameUI.music): Nach dem eigenen „Futsch“ ist bis zur nächsten Runde Ruhe, die Trommel schlägt für die Person am
 * Zug, ab ihrer dritten Zahl
 */
export const giMusic: NonNullable<GameUI['music']> = (v0) => {
  const v = shown(v0);
  const P = giOf(v)?.P;
  // Solange die entscheidende Karte liegt, schlägt sie weiter für die Person, die sie bekam
  const who = GI.show ? turnId(GI.show.prev) : v.phase === 'play' ? turnId(v) : '';
  const S = who ? P?.[who] : undefined;
  const gain = S?.s === 'in' ? KLANG.trommel[Math.min(giNums(S).length, 6) - 3] : undefined;
  return {
    still: P?.[App.me]?.s === 'bust' && (v.phase === 'play' || v.phase === 'end' || late(v)),
    ...(who && gain ? { drum: { gain, who } } : {}),
  };
};

/** Neue Karten kommen vom Stapel, verschenkte von dort, wo sie lagen */
export function giFly(from: GiSnap | null): void {
  if (!from) return;
  const els = cards();
  if (reduceMotion()) return;
  const deck = $opt('#center [data-k="deck"]')?.getBoundingClientRect();
  // Losgelassen startet die Karte dort, wo der Finger sie ließ
  const land = dragLanded();
  for (const el of els) {
    const fk = el.dataset.fk!;
    const a = (land?.key.g === 'gier' && !from.has(fk) && land.rects[0]) || from.get(fk) || deck;
    const b = el.getBoundingClientRect();
    if (!a?.width || !b.width || (Math.abs(a.left - b.left) < 2 && Math.abs(a.top - b.top) < 2)) continue;
    const dx = a.left + a.width / 2 - b.left - b.width / 2;
    const dy = a.top + a.height / 2 - b.top - b.height / 2;
    el.animate(
      [
        { translate: `${dx}px ${dy}px`, scale: Math.min(2.5, a.width / b.width), zIndex: 6 },
        { translate: '0 0', scale: 1, zIndex: 6 },
      ],
      { duration: MS, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
    );
  }
}

/** Vor dem Zeichnen (GameUI.sync): Gilt die Vorwahl noch? Bin ich dran, schickt giAuto sie nach dem Zeichnen ab */
export function giSync(prev: View | null, v: View): void {
  if (prev && (mine(v)?.c.length ?? 0) > (mine(prev)?.c.length ?? 0)) GI.at = Date.now();
  if (!GI.pre || turnId(v) !== App.me) preStep(v);
}

/** Nach dem Zeichnen (GameUI.flights) */
export function giFlights(prev: View, v: View, snap: GiSnap | null): void {
  if (prev.games === v.games) giFly(snap);
  giHear(giOf(prev), giOf(v));
  setTimeout(giAuto);
}

/**
 * Hält eine Ansicht zurück, solange die entscheidende Karte liegt (GameUI.show). Der native Tisch baut je Bild eine
 * eigene Szene
 */
export function giShow(prev: View, v: View, fresh: LogEntry[]): { ms: number; start(): void; end(): void } | null {
  const frames = giFrames(prev, v, fresh);
  if (!frames.length) return null;
  const show = { frames, i: 0, prev };
  // Noch steht der alte Tisch
  const before = giSnap();
  GI.show = show;
  const live = (): boolean => GI.show === show;
  return {
    ms: frames.reduce((ms, f) => ms + f.ms, 0),
    start: () => {
      giFly(before);
      giHear(giOf(prev), frames[0].gi);
      let at = 0;
      frames.slice(0, -1).forEach((f, k) => {
        at += f.ms;
        setTimeout(() => {
          if (!live()) return;
          const old = giSnap();
          show.i = k + 1;
          App.anim = {};
          render();
          watch.table?.();
          giFly(old);
          giHear(f.gi, frames[k + 1].gi);
        }, at);
      });
    },
    end: () => {
      if (!live()) return;
      const old = giSnap();
      GI.show = null;
      // Gleich nach dem Ende zeichnet der Tisch den neuen Stand
      setTimeout(() => {
        if (App.view === v) giFly(old);
        giHear(show.frames.at(-1)?.gi, giOf(v));
        giAuto();
      });
    },
  };
}
