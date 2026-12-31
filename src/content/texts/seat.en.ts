/* Englischer Zwilling von seat.ts (Weg A): gleiche Exporte und Schlüssel, nur der Text ist englisch. */
import type { GameKind } from '../../game/types';

/** What comes along when taking over a seat: the scorecard in Yacht, otherwise the cards */
export const seatStuff = (g: GameKind): string =>
  g === 'pasch'
    ? 'scorecard and all'
    : g === 'schocken'
      ? 'lids and all'
      : g === 'raus'
        ? 'pieces and all'
        : 'cards and all';

/** Possessive for "X's seat": Lena's seat, Klaus' seat. */
export function genitive(name: string): string {
  const n = name.trim();
  if (!n) return n;
  return /s$/i.test(n) ? `${n}'` : `${n}'s`;
}

export const SEAT = {
  takeover: (name: string, from: string) => `${name} takes ${genitive(from)} seat.`,
  takeoverSelf: (from: string, g: GameKind) => `You take over ${genitive(from)} seat, ${seatStuff(g)}.`,
  tobot: (name: string, pay?: true) =>
    pay ? `The stake from ${name} didn't arrive, the AI plays on.` : `${name} left, the AI plays on.`,
  back: (name: string) => `${name} is back.`,
  backSelf: 'You are back in your seat.',
  backPlayed: 'You are back. The AI played for you.',
  join: (name: string) => `${name} joined the table.`,
  joined: (names: string, _n: number) => `${names} joined the table.`,
  left: (names: string, _n: number) => `${names} left.`,
  kick: (name: string, me: boolean, out: string) => `${name} ${me ? 'kick' : 'kicks'} ${out} out. Bye!`,
  slow: (out: string) => `${out} wasn't ready in time and is out.`,
  table: (out: string) => `${out} is out, this table can't play for coins right now.`,
  timeout: (name: string) => `⏰ Time's up, the AI plays once for ${name}.`,
  timeoutPassSelf: "⏰ Time's up, the AI passed for you.",
  timeoutTitle: "Time's up!",
  timeoutSub: 'The AI played for you.',
  timeoutPeekSub: 'The AI showed you two cards.',
  host: (name: string) => `${name} takes over the table.`,
  hostSelf: 'You take over the table. Starting and settings are up to you now.',
  hostLost: (name: string) => `${name} takes over the table, the game is called off.`,
  hostLostSelf: 'You take over the table, the game is called off.',
  hostBack: (name: string) => `${name} took over the table, you are back in.`,
  handFailed: (name: string) => `Handing over to ${name} did not work, you stay host.`,
  leaveTo: (name: string, playing: boolean) =>
    `Leave the table? ${name} takes over${playing ? ', the AI plays on for you' : ''}.`,
  leaveStakeTo: (name: string, n: number) =>
    `Leave the table? ${name} takes over. Your ${n.toLocaleString('en')} coin stake is gone then.`,
  close: 'Close the table? It closes for everyone.',
  closeStake: 'Close the table? It closes for everyone. All stakes come back, that can take up to two hours.',
  closeStakeLost: (n: number) =>
    `Close the table? Your ${n.toLocaleString('en')} coin stake is gone then. Everyone still playing gets their stake back. The table closes for everyone.`,
  closeStakeTwo: (n: number) =>
    `Close the table? Your ${n.toLocaleString('en')} coin stake is gone then and the other person wins. The table closes for everyone.`,
  closeStakeGone: (n: number) =>
    `Close the table? Your ${n.toLocaleString('en')} coin stake is gone then. Play to the end and you win.`,
  handBtn: 'Make host',
  handAsk: (name: string) => `Make ${name} the host? Then ${name} starts the games.`,
  handOk: 'Hand over',
  kickAsk: (name: string) => `Kick ${name}? ${name} can't come back to this table.`,
  kickOk: 'Kick out',
} as const;

export const LOBBY_TALK = {
  placeholder: 'Say something…',
  send: 'Send',
  quick: 'Send a quick phrase',
  toast: (name: string, text: string) => `${name}: ${text}`,
  vote: (game: string) => `Vote for ${game}`,
  unvote: (game: string) => `Take back vote for ${game}`,
  votes: (n: number) => (n === 1 ? 'one vote' : `${n} votes`),
  aimMe: 'Send a reaction',
  aimOther: (name: string) => `Throw at ${name}`,
} as const;
