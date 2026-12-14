/*
 * Englischer Zwilling von table-sz-kino.ts (Weg A). Namen kommen schon maskiert, „you“ klein, die Oberfläche setzt
 * den Satzanfang groß.
 */

const lives = (n: number): string => (n === 2 ? 'two lives' : 'a life');

type Group = (names: string, many: boolean) => string;

export const SZ_KINO = {
  show: 'Revealing …',
  knocked: '✊ knocked',
  title: { knock: 'Revealed!', schnautz: 'Thirty-One!', feuer: 'Fire!' },
  icon: { knock: '🃏', schnautz: '⭐', feuer: '🔥' },
  stamp31: '⭐ 31',
  knockWith: (who: string, mine: boolean, val: string): string => `${who} ${mine ? 'knock' : 'knocks'} with ${val}`,
  has31: (who: string, mine: boolean): string => `${who} ${mine ? 'have' : 'has'} 31`,
  hasFire: (who: string, mine: boolean): string => `${who} ${mine ? 'have' : 'has'} three aces`,
  low: (names: string, many: boolean, me: boolean, val: string): string =>
    `${names} only ${many || me ? 'have' : 'has'} ${val}`,
  lowSelf: (mine: boolean): string => ` and ${mine ? 'have' : 'has'} the lowest`,
  same: (names: string, many: boolean, me: boolean): string => `${names} ${many || me ? 'have' : 'has'} just as little`,
  tie: 'Tie, nobody loses a life.',
  mine: {
    life: (n: number): string => `💔 ${n === 2 ? 'Two lives' : 'One life'} gone`,
    swim: "🛟 You're swimming now",
    out: '🫧 You go under',
    outWith: (names: string): string => `🫧 You and ${names} go under`,
  },
  others: {
    life:
      (n: number): Group =>
      (names, many) =>
        n ? `💔 ${names} ${many ? 'each lose' : 'loses'} ${lives(n)}` : `💔 ${names} lose lives`,
    swim: ((names, many) => `🛟 ${names} ${many ? 'are' : 'is'} swimming now`) as Group,
    out: ((names, many) => `🫧 ${names} ${many ? 'go' : 'goes'} under`) as Group,
  },
  people: (n: number): string => `${n} people`,
  othersN: (n: number): string => `${n} others`,
  round: (r: number, dealer: string, dMine: boolean, start: string, sMine: boolean): string =>
    `Round ${r} · ${dealer} ${dMine ? 'deal' : 'deals'}, ${start} ${sMine ? 'start' : 'starts'}`,
  goal: 'Weakest hand loses a life',
  round1: 'Round 1 · ',
  du: 'you',
} as const;
