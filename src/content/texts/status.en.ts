/* Englischer Zwilling von status.ts (Weg A): gleiche Exporte und Schlüssel, nur der Text ist englisch. */

import { ordinal } from './list.en';
import { LOSER_MARK, LOSER_NAME } from '../../game/games';
import { sign } from '../../ui/sign';

export const STATUS = {
  myTurn: 'Your turn.',
  soon: "You're up next.",
  done: "You're done!",
  roundOver: 'Round over.',
  gameOver: 'Game over.',
  reveal: 'Revealing …',
  bot: 'AI',
} as const;

/** "Lena's turn." */
export const turnOf = (name: string): string => `${name}'s turn.`;

/** "Waiting for Tom and AI Igor." */
export const waitFor = (names: string): string => `Waiting for ${names}.`;

const andMore = (names: string, n: number): string => `${names} and ${n} more`;

const andJoin = (a: readonly string[]): string =>
  a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`;

export function waitWho(names: readonly string[]): string {
  return names.length < 4 ? andJoin(names) : andMore(names.slice(0, 2).join(', '), names.length - 2);
}

export const waitLine = (names: readonly string[]): string => (names.length ? waitFor(waitWho(names)) : '');

export const WAIT_MARK = 'not ready yet';
export const waitCount = (n: number): string => (n === 1 ? '1 still missing.' : `${n} still missing.`);
export const WAIT_GO = "Let's go…";
export const nextIn = (secs: string): string => `Next in ${secs} s`;

export function waitForms(names: readonly string[]): string[] {
  if (!names.length) return [WAIT_GO];
  const forms = [waitLine(names)];
  if (names.length >= 3) forms.push(waitFor(andMore(names[0], names.length - 1)));
  forms.push(waitCount(names.length));
  return forms;
}

export const offline = (name: string): string => `${name} is offline right now.`;
export const offlineWait = (name: string, secs: number): string =>
  secs ? `${name} is offline. The AI is about to play.` : `${offline(name)} The game is waiting.`;
export const playFor = (name: string, secs: number): string => (secs ? "Don't wait" : `Play for ${name}`);

export const SH_SHEET = {
  first: 'out first',
  firstShort: 'first',
  done: 'done',
  left: (n: number): string => `${n} ${n === 1 ? 'card left' : 'cards left'}`,
  count: (n: number): string => `${n}× Shithead`,
  countShort: (n: number): string =>
    `<span title="Times as Shithead">${sign(LOSER_MARK.shithead, LOSER_NAME.shithead)} ${n}</span>`,
} as const;

export const SH_STATUS = {
  blind: 'Play blind!',
  blindSub: "Tap a face-down card. If it doesn't fit, you pick up the pile.",
  noFit: 'No card fits. You have to pick up the pile.',
  noFitTry: 'No card fits. Try your luck with the deck or pick up the pile.',
  upNow: 'Your hand is empty. Now play your face-up cards.',
  pick: 'Play one card or several of the same rank.',
  winMine: 'New pile, everyone can throw in their 4s now, you too.',
  swap: 'Swap round',
  swapSub: 'Swap hand and table cards, then tap Ready.',
  doneSub: (place: number): string => `You came ${ordinal(place)}. You can still throw stuff and honk.`,
  overSub: 'Results coming up.',
} as const;
