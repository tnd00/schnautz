/*
 * Bunt: Vorderseite der Karten am Web-Tisch. Vorläufig schlicht gezeichnet, bis das Kartenbild gewählt ist. Gebaut wird
 * nur aus eigenen Texten und der geprüften Kennung (OWN in src/ui/cards.ts).
 */
import { buKind, isBuCard } from '../../game/bunt-karten';
import type { BuColor } from '../../game/bunt-typen';
import type { Card } from '../../game/types';
import { buName } from '../../content/texts/bunt-namen';
import type { OwnFace } from '../cards';

const SIGN: Readonly<Record<BuColor, string>> = { 1: '🔥', 2: '⚡', 3: '🍃', 4: '💧' };
/** Zeichen einer Farbe, wo ihr Name daneben steht */
export const signHTML = (f: BuColor): string => `<i class="busign bk${f}" aria-hidden="true">${SIGN[f]}</i>`;

const MARK: Readonly<Record<string, string>> = { s: '⊘', r: '⇄', p: '+2' };

export function buFace(c: Card): OwnFace | null {
  if (!isBuCard(c)) return null;
  const { k, f } = buKind(c);
  const t = f ? (MARK[k[2]] ?? k[2]) : k === 'uw4' ? '+4' : '?';
  const sign = f ? SIGN[f] : '';
  return {
    cls: `bk bk${f ?? 0}`,
    html: `<span class="bkix" aria-hidden="true">${t}<i>${sign}</i></span><b class="bkbig" aria-hidden="true" data-sign="${sign}">${t}</b>`,
    name: buName(c),
  };
}
