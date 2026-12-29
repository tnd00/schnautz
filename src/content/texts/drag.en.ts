/* Englischer Zwilling von drag.ts (Weg A), Logik dort gleich halten. */
import type { DropSay, DropSayCode } from '../../game/drop';
import { CB_POWER } from './common';

export interface DragCtx {
  card: (c: string) => string;
  name: (id: string) => string | undefined;
}

interface Arg {
  n: number;
  on: string | null;
  p: string | null;
  v: number | null;
  odd: boolean;
  f: keyof typeof CB_POWER | null;
}

const times = (n: number): string => (n > 1 ? ` ×${n}` : '');

const LABEL: Readonly<Record<DropSayCode, (a: Arg) => string>> = {
  'sh.play': (a) => (a.n > 1 ? `Play all ${a.n}` : 'Play'),
  'sh.blind': () => 'Flip',
  'sh.swap': (a) => (a.on ? `Swap for ${a.on}` : 'Swap'),
  'dk.attack': (a) => `Attack${times(a.n)}`,
  'dk.throw': (a) => `Pile on${times(a.n)}`,
  'dk.beat': (a) => (a.on ? `Beat ${a.on}` : 'Beat'),
  'dk.transfer': (a) => `${a.p ? `Transfer → ${a.p}` : 'Transfer'}${times(a.n)}`,
  'cb.snap': () => '⚡ Snap',
  'cb.swap': (a) => `${a.n > 1 ? `Swap in ${a.n}` : 'Swap in'}${a.odd ? ' · matching only' : ''}`,
  'cb.discard': (a) => (a.f ? `Discard + ${CB_POWER[a.f].sign} ${CB_POWER[a.f].name}` : 'Discard'),
  'cb.take': () => 'Take',
  'cb.takeSwap': (a) => `Take and ${a.n > 1 ? `swap ${a.n}` : 'swap'}${a.odd ? ' · matching only' : ''}`,
  'cb.draw': () => 'Draw',
  'cb.blind': (a) => (a.p ? `🔀 Swap with ${a.p}` : '🔀 Blind swap'),
  'sz.swap': (a) => (a.v != null ? `Swap → ${String(a.v)}` : a.on ? `Swap for ${a.on}` : 'Swap'),
  'pa.hold': () => 'Hold',
  'pa.free': () => 'Back on the table',
  'sc.out': () => 'Set aside',
  'sc.back': () => 'Back in the cup',
  'ro.draw': () => 'Draw',
  'ro.take': () => 'Take',
  'ro.knock': () => 'Knock',
  'ro.lay': () => 'Lay down',
  'ro.add': () => 'Add',
  'ro.swap': () => 'Swap joker',
  'ro.back': () => 'Take back',
  'ro.drop': () => 'Discard',
  'ro.last': () => 'Go out',
  'mm.play': () => 'Play',
  'mm.draw': () => 'Draw',
  'bu.play': () => 'Play',
  'bu.draw': () => 'Draw',
  'gi.take': () => 'Gimme!',
  'gi.give': () => 'Give',
  'ra.move': () => 'Here',
  'ra.raus': () => 'Out!',
};

export function dragLabel(s: DropSay, ctx: DragCtx): string {
  const a = s.a ?? {};
  const str = (k: string): string | null => (typeof a[k] === 'string' && a[k] !== '' ? (a[k] as string) : null);
  const card = (k: string): string | null => {
    const c = str(k);
    return c ? ctx.card(c) : null;
  };
  const p = str('p');
  const num = (k: string): number | null => {
    const x = a[k];
    return typeof x === 'number' && Number.isFinite(x) ? x : null;
  };
  const f = str('f');
  return LABEL[s.k]({
    n: num('n') ?? 1,
    on: card('on'),
    p: p ? (ctx.name(p) ?? 'Someone') : null,
    v: num('v'),
    odd: a.odd === 1,
    f: f && Object.hasOwn(CB_POWER, f) ? (f as keyof typeof CB_POWER) : null,
  });
}

export const DRAG_SR = {
  lift: (what: string, n: number): string => (n > 1 ? `${n} cards picked up` : `${what} picked up`),
  back: 'Back in place',
  card: 'Card',
} as const;
