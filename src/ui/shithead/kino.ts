/*
 * Shithead-Kino und Gemeinsames aus 2.11, nachgeladen (Einstiegsstück bleibt klein):
 *
 * - Stapelhand (Punkt 1): `stacks` ordnet die Hand ab 10 Karten bei Shithead und 15 bei Durak in Stapel gleicher
 *   Werte. src/ui/table/hand.ts holt das Stück beim ersten Mal und zeichnet danach neu, bis dahin liegt die Hand wie
 *   gewohnt. Das Aussehen steht in src/styles/shithead-stack.css.
 * - Finale-Band (Punkt 2): Spielen bei Shithead oder Durak nur noch zwei, kommt einmal „Finale!“ (src/ui/effects.ts).
 * - 4er-Fenster nach der Sperre (Punkt 38): „Offen für 4er, bis Heinzi legt“ (src/ui/shithead/window.ts).
 */
import '../../styles/shithead-stack.css';
import type { View } from '../../game/types';
import { SH_KINO } from '../../content/texts/table-sh-kino';
import { ffwdInLog } from '../../net/pace';
import { App } from '../app';
import { esc } from '../dom';
import { emit } from '../feedback';
import { nameOf, pById } from '../helpers';
import { render } from '../render/index';
import { rankOf } from '../../game/cards';
import { handCard } from '../table/hand';
import type { HandCard } from '../table/types';

/** Nach dem Nachladen einmal neu zeichnen, damit die Hand gestapelt liegt */
export const redraw = (): void => {
  if (App.view) render();
};

/**
 * Gleiche Werte liegen aufeinander, Durak-Trümpfe bilden eigene Stapel. Oben (zuletzt) liegt die nächste ungewählte
 * Karte nach der zuletzt gewählten, spielbare zuerst. So wählt jeder Tipp auf den Stapel die nächste Karte dieses Werts,
 * gewählte schauen angehoben darunter hervor und lassen sich dort wieder abwählen.
 */
export function stacks(cards: readonly HandCard[]): HandCard[][] {
  const key = (x: HandCard): string => (x.c ? rankOf(x.c) + (x.trump ? '*' : '') : `#${x.i}`);
  const out: HandCard[][] = [];
  for (const x of cards) {
    const g = out[out.length - 1];
    if (g && key(g[0]) === key(x)) g.push(x);
    else out.push([x]);
  }
  return out.map((g) => {
    const last = g.map((x) => !!x.sel).lastIndexOf(true);
    const free = [...g.slice(last + 1), ...g.slice(0, last + 1)].filter((x) => !x.sel);
    const top = free.find((x) => !x.dim) ?? free[0] ?? g[last];
    return [...g.filter((x) => x !== top), top];
  });
}

/**
 * Die Hand als Stapel: Die übrigen Karten eines Stapels liegen unter der obersten (`stk`), die die Zahl trägt
 * (`stop`). Bei Durak rücken die Trümpfe etwas ab (`tgap`). Jede Karte bleibt ein eigenes Element mit `data-i`,
 * damit Tippen, Ziehen, Flüge und Gründe wie gewohnt laufen.
 */
export function stackHTML(cards: readonly HandCard[], stop: HandCard | undefined): string {
  const groups = stacks(cards);
  return groups
    .flatMap((g, j) =>
      g.map((x, k) => {
        const top = k > 0 && k === g.length - 1;
        const gap = !k && x.trump && j > 0 && !groups[j - 1][0].trump;
        return handCard(
          x,
          x === stop,
          top ? `<b class="stkn" aria-hidden="true">${g.length}</b>` : '',
          [x.cls, k && 'stk', top && 'stop', gap && 'tgap'].filter(Boolean).join(' '),
        );
      }),
    )
    .join('');
}

/** Wer bei Shithead oder Durak noch spielt: mit Karten, nicht fertig und nicht gegangen */
export function stillIn(v: View): string[] {
  const S = v.game === 'shithead' ? v.sh : v.game === 'durak' ? v.dk : null;
  return S ? Object.keys(S.P).filter((id) => !S.finished.includes(id) && !pById(v, id)?.out) : [];
}

/**
 * Finale-Band: Wurde jemand fertig und spielen danach nur noch zwei, nachdem es vorher mindestens drei waren, kommt
 * einmal pro Partie „Finale!“ mit beiden Namen. Groß, außer im selben Schub lief schon ein Großes (eigenes Fertig,
 * Platz 1), dann mittel. Beim Vorspulen nicht.
 */
export function finale(prev: View, v: View): void {
  if (v.phase !== 'play' || ffwdInLog(v.log)) return;
  const two = stillIn(v);
  if (two.length !== 2 || stillIn(prev).length < 3) return;
  const [a, b] = two.includes(App.me) ? [App.me, ...two.filter((x) => x !== App.me)] : two;
  const nm = (id: string): string => (id === App.me ? SH_KINO.you : nameOf(v, id));
  const sub = SH_KINO.finaleSub(nm(a), nm(b));
  emit(
    { level: 'big' },
    { text: `${SH_KINO.finale} ${sub}`, icon: '🥊', title: SH_KINO.finale, sub: esc(sub), ms: 2200, sfx: 'duel' },
  );
}

/** Die Sperre ist vorbei, das Fenster offen, bis die Person am Zug legt */
export function openNote(v: View, turn: string): void {
  emit({ level: 'small' }, { text: SH_KINO.open(nameOf(v, turn)) });
}
