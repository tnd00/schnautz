/*
 * Durak-Momente, die nachladen (Plan 2.10, Einstiegsstück): Stempel auf dem Bito-Stapel, der Richtungschip springt
 * beim Weiterschieben, die Kachel schwillt beim Aufnehmen ab sechs Karten an, und die letzte Karte vom Stapel, der
 * offene Trumpf, fliegt offen zu dem, der sie gezogen hat. Die eigene Hand deckt ihn selbst auf (flights.ts).
 * Zusatzregeln: Ein gezeigter Trumpf fliegt kurz zum Tisch, der kleinste Trumpf tauscht mit der Karte am Stapel.
 * Ruhig gibt es nur den Stempel, ohne Bewegung (durak.css).
 */
import { DK_TABLE } from '../../content/texts/table-dk';
import { dkCount } from '../../game/durak';
import type { Card, LogEntry, View } from '../../game/types';
import { flyG } from '../animations';
import { App } from '../app';
import { $opt, reduceMotion } from '../dom';
import { panelFor } from '../feedback';
import { cardW, seatRect, type DkSnap } from './flights';

const num = (x: unknown): number => (typeof x === 'number' ? x : 0);

export function dkKino(prev: View, v: View, snap: DkSnap, fresh: readonly LogEntry[]): void {
  const D = v.dk;
  if (!D) return;
  const end = fresh.find((e) => e.k === 'dkbito' || e.k === 'dkpickup');
  const bito = end?.k === 'dkbito' ? $opt<HTMLElement>('#center .dkbito') : null;
  if (bito) {
    bito.dataset.stamp = DK_TABLE.bito;
    setTimeout(() => delete bito.dataset.stamp, 1500);
  }
  if (reduceMotion()) return;
  if (fresh.some((e) => e.k === 'dktransfer'))
    $opt('#center .dkdir')?.animate(
      [
        { translate: '-16px 0', opacity: 0.2 },
        { translate: '0 0', opacity: 1 },
      ],
      { duration: 360, easing: 'cubic-bezier(.2,.9,.3,1.3)' },
    );
  // Der Packen landet nach den Flügen in flights.ts (80 ms Vorlauf, 6 ms Abstand, 520 ms Flug)
  if (end?.k === 'dkpickup' && num(end.cnt) >= 6 && end.p !== App.me)
    panelFor(end.p)?.animate([{ scale: 1 }, { scale: 1.07 }, { scale: 1 }], {
      duration: 320,
      delay: 80 + num(end.cnt) * 6 + 480,
    });
  const w = cardW();
  const deck = $opt('#center .dkdeck')?.getBoundingClientRect();
  for (const e of fresh) {
    if (e.k !== 'dksix' && !(e.k === 'dktransfer' && e.show)) continue;
    const seat = seatRect(e.p, w);
    const o = { pid: e.p, w, fade: true };
    if (e.k === 'dksix') {
      flyG(seat, snap.trump ?? deck, e.give, { ...o, dur: 520 });
      flyG(snap.trump ?? deck, seat, e.got, { ...o, dur: 520, delay: 160 });
    } else if (e.show) flyG(seat, $opt('#center .dktable')?.getBoundingClientRect(), e.show, { ...o, dur: 900 });
  }
  if (num(D.deck) || !num(prev.dk?.deck)) return;
  const owner = trumpOwner(prev, v, fresh);
  if (!owner || owner === App.me) return;
  flyG(snap.trump ?? deck, seatRect(owner, w), D.trump, {
    pid: owner,
    w,
    fade: true,
    dur: 620,
    delay: 560,
  });
}

/**
 * Wer die letzte Karte vom Stapel (den offenen Trumpf) gezogen hat: Nachgezogen wird ab dem Angreifer reihum, der
 * Verteidiger zuletzt, also hat sie der Letzte in dieser Reihe, der etwas vom Stapel bekam. Was jemand gelegt oder
 * aufgenommen hat, rechnet die Lognummer heraus. Eigene Hand zählt nur, wenn der Trumpf darin liegt.
 */
export function trumpOwner(prev: View, v: View, fresh: readonly LogEntry[]): string | null {
  const P = prev.dk;
  const D = v.dk;
  if (!P || !D) return null;
  const played: Record<string, number> = {};
  const add = (id: string | undefined, n: number) => id && (played[id] = (played[id] ?? 0) + n);
  fresh.forEach((e) => {
    if (e.k === 'dkattack' || e.k === 'dktransfer') add(e.p, e.cards.length);
    else if (e.k === 'dkdefend') add(e.p, 1);
    else if (e.k === 'dkpickup') add(e.p, -num(e.cnt));
    // Schummeln: Ertappte Karten kommen vom Tisch zurück, nicht vom Stapel
    else if (e.k === 'dkcatch' && e.ok) {
      add(e.to, -1);
      if (e.back) add(P.def, -1);
    }
  });
  const ids = v.players.map((p) => p.id);
  const ai = Math.max(0, ids.indexOf(P.att));
  const order = [...ids.slice(ai), ...ids.slice(0, ai)].filter((id) => id !== P.def && id in D.P);
  if (P.def in D.P) order.push(P.def);
  const drew = order.filter((id) => dkCount(v, id) - dkCount(prev, id) + (played[id] ?? 0) > 0);
  const last = drew.at(-1) ?? null;
  const mine = Array.isArray(D.P[App.me]) && (D.P[App.me] as Card[]).includes(D.trump);
  if (mine) return App.me;
  return last === App.me ? null : last;
}
