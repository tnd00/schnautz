/*
 * Bunt: Karten gleiten von ihrer alten Stelle an die neue. Vor dem Zeichnen merkt sich buSnap, wo jede eigene Karte
 * lag, danach bewegt sich das echte Element. Was andere legen, kommt von ihrem Platz, Verdecktes fliegt als Rücken.
 */
import { buAfter } from '../../game/bunt';
import type { LogEntry, View } from '../../game/types';
import { flyG } from '../animations';
import { App } from '../app';
import { $opt, reduceMotion } from '../dom';
import { panelFor } from '../feedback';
import { SAY } from '../levels';
import { sfxCalm } from '../sound';
import { dragLanded } from '../table/drag';
import { handCount } from './logic';

export type BuSnap = Map<string, DOMRect>;

const MS = 360;
/** Was unter „Alles weg“ mitgeht, folgt einzeln, alle zusammen in dieser Zeit */
const OFF_GAP = 70;
const OFF_ALL = 700;
/** So viele Rücken fliegen höchstens hintereinander, die Zahl am Platz sagt den Rest */
const BACKS = 4;
const cards = (): HTMLElement[] =>
  Array.from(document.querySelectorAll<HTMLElement>('#center .bupile .card[data-fk], #me .buhand .card[data-fk]'));
const codeOf = (el: HTMLElement): string => el.dataset.fk!.replace(/^\w+:/, '');

export function buSnap(prev: View): BuSnap {
  const m: BuSnap = new Map();
  if (prev.game === 'bunt') for (const el of cards()) m.set(codeOf(el), el.getBoundingClientRect());
  return m;
}

export function buFlights(prev: View, v: View, snap: BuSnap | null, fresh: readonly LogEntry[]): void {
  if (!prev.bu || !v.bu || prev.games !== v.games || prev.bu.r !== v.bu.r) return;
  const took = fresh.flatMap((e) => ((e.k === 'budraw' || e.k === 'buforgot') && e.cnt ? [e] : []));
  const laid = fresh.flatMap((e) => (e.k === 'buplay' ? [e] : []));
  const pile = took.some((e) => e.k === 'budraw' && e.p === App.me && e.cnt >= SAY.buChain);
  if (fresh.some((e) => e.k === 'bumix')) sfxCalm('deal', 600);
  // Muss ich im selben Schub den Haufen ziehen, klingt nur das Pech (say.ts)
  else if (laid.some((e) => e.off)) sfxCalm('deal', 600);
  else if (laid.length) sfxCalm(laid.at(-1)?.pen && !pile ? 'mm_sieben' : 'card', 200);
  // Beim vergessenen Ruf sind die Karten schon im Klang
  else if (took.some((e) => e.k === 'budraw')) sfxCalm('draw', 600);
  if (laid.some((e) => e.rev)) sfxCalm('mm_richtung', 600);
  if (fresh.some((e) => e.k === 'busit')) sfxCalm('mm_aussetzen', 600);
  if (fresh.some((e) => e.k === 'buwish')) sfxCalm('mm_wunsch', 600);
  if (!snap || reduceMotion()) return;
  // Losgelassene Karten starten dort, wo der Finger sie ließ
  const land = dragLanded();
  if (land?.key.g === 'bunt' && land.key.from === 'hand' && land.rects[0]) snap.set(land.key.card, land.rects[0]);
  const deck = $opt('#center [data-k="deck"]')?.getBoundingClientRect();
  const rectOf = (pid: string): DOMRect | undefined => panelFor(pid)?.getBoundingClientRect();
  // Nach einer 7 oder 0 wandern ganze Hände, `from` gibt mir meine neue
  const hands = fresh.flatMap((e): [string, string][] =>
    e.k === 'buswap'
      ? [
          [e.p, e.to],
          [e.to, e.p],
        ]
      : e.k === 'bugive'
        ? Object.keys(v.bu!.sum).map((id): [string, string] => [id, buAfter(v, v.bu!, id)])
        : [],
  );
  const from = hands.filter(([, to]) => to === App.me).at(-1)?.[0];
  const swept = laid.filter((e) => e.off).at(-1);
  const top = swept && v.bu.pile.at(-1) === swept.c ? v.bu.pile.length - 1 : 0;
  const under = top ? v.bu.pile.slice(top - swept!.off!, top) : [];
  const gap = Math.min(OFF_GAP, OFF_ALL / under.length);
  let ms = MS;
  let moved = false;
  for (const el of cards()) {
    const c = codeOf(el);
    const i = under.indexOf(c);
    // Was schon länger liegt, bewegt sich nicht
    if (i < 0 && el.matches('.buold')) continue;
    const by = i < 0 ? laid.filter((e) => e.c === c).pop()?.p : swept!.p;
    const delay = i < 0 ? 0 : (i + 1) * gap;
    const a =
      snap.get(c) ?? (by && by !== App.me ? rectOf(by) : !el.closest('#me') ? undefined : from ? rectOf(from) : deck);
    const b = el.getBoundingClientRect();
    if (!a || !b.width || (Math.abs(a.left - b.left) < 2 && Math.abs(a.top - b.top) < 2)) continue;
    const dx = a.left + a.width / 2 - b.left - b.width / 2;
    const dy = a.top + a.height / 2 - b.top - b.height / 2;
    const s = Math.min(3, Math.max(0.3, (snap.has(c) ? a.width : b.width * 0.8) / b.width));
    moved ||= !!el.closest('#center');
    ms = Math.max(ms, MS + delay);
    el.animate(
      [
        { translate: `${dx}px ${dy}px`, scale: s, zIndex: 6 },
        { translate: '0 0', scale: 1, zIndex: 6 },
      ],
      { duration: MS, delay, fill: 'backwards', easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
    );
  }
  // Die Mitte liegt im DOM vor dem eigenen Platz, ihre Karte flöge sonst darunter durch
  const center = $opt('#center');
  if (moved && center) {
    center.classList.add('bufly');
    setTimeout(() => center.classList.remove('bufly'), ms);
  }
  const backs = (a: DOMRect | undefined, pid: string, n: number, w: number): void => {
    for (let i = 0; i < Math.min(n, BACKS); i++)
      setTimeout(() => App.view === v && a && flyG(a, rectOf(pid), null, { pid, w, fade: true, dur: 460 }), i * 110);
  };
  const w = deck?.width ?? 60;
  for (const [a, b] of hands) if (b !== App.me) backs(rectOf(a), b, handCount(v, b), w);
  for (const e of took) {
    if (e.p !== App.me) backs(deck, e.p, e.cnt, w);
  }
}
