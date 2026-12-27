/*
 * Gier: Karten gleiten vom Stapel an ihren Platz, und bevor eine doppelte Zahl ihre Folge zeigt, liegt sie erst da
 * (Zwischenbilder aus src/game/gier-show.ts). Meldungen stehen in ./say.ts, sie kommen nach dem letzten Bild.
 */
import { giFrames } from '../../game/gier-show';
import type { LogEntry, View } from '../../game/types';
import { App, watch } from '../app';
import { $opt, reduceMotion } from '../dom';
import { turnId } from '../helpers';
import { render } from '../render/index';
import { sfxCalm } from '../sound';
import { dragLanded } from '../table/drag';
import { giAuto } from './input';
import { GI, preStep } from './logic';

/** Wo jede offene Karte gerade liegt, nach ihrer Kennung */
export type GiSnap = Map<string, DOMRect>;

const MS = 380;
const cards = (): HTMLElement[] => Array.from(document.querySelectorAll<HTMLElement>('#table .gic[data-fk]'));

export const giSnap = (): GiSnap => new Map(cards().map((el) => [el.dataset.fk!, el.getBoundingClientRect()]));

/** Neue Karten kommen vom Stapel, verschenkte von dort, wo sie lagen */
export function giFly(from: GiSnap | null): void {
  if (!from) return;
  const els = cards();
  if (els.some((el) => !from.has(el.dataset.fk!))) sfxCalm('card', 150);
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
export function giSync(v: View): void {
  if (!GI.pre || turnId(v) !== App.me) preStep(v);
}

/** Nach dem Zeichnen (GameUI.flights) */
export function giFlights(prev: View, v: View, snap: GiSnap | null): void {
  if (prev.games === v.games) giFly(snap);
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
        giAuto();
      });
    },
  };
}
