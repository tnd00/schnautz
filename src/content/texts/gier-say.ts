// Englischer Zwilling: gier-say.en.ts
/*
 * Gier: Texte am Tisch (Karten, Knöpfe, Zeilen, Ergebnisblatt, Vorlesesätze). Lädt mit dem Stück src/ui/gier nach.
 * Wortlaut aus docs/spiele/gier-texte.md im Repo der App. Namen kommen als Klartext, maskiert wird in der Oberfläche.
 */
import { GI_ALL_PTS, GI_BRAKE } from '../../game/gier-karten';

const pts = (n: number): string => (n === 1 ? 'ein Punkt' : `${n} Punkte`);
/** Hinter einer Zahl: „+12 · 88 Punkte“ */
const sum = (n: number): string => `${n} ${n === 1 ? 'Punkt' : 'Punkte'}`;
const nums = (n: number): string => (n === 1 ? 'eine Zahl' : `${n} Zahlen`);

/** Name einer Karte ohne ihre Nummer, wie ihn der Vorleser sagt */
export function giCard(k: string): string {
  const n = Number(k.slice(1));
  switch (k[0]) {
    case 'z':
      return n === 0 ? 'Null' : n === 1 ? 'Eins' : String(n);
    case 'p':
      return `Sahnehäubchen, plus ${n}`;
    case 'm':
      return 'Doppelt gemoppelt, mal zwei';
    case 'h':
      return 'Feierabend';
    case 'd':
      return 'Nachschlag, drei Karten';
    default:
      return 'Schwein gehabt';
  }
}

export const GI_UI = {
  draw: 'Gib her!',
  stop: 'Reicht!',
  keep: (n: number): string => (n === 1 ? 'Einen Punkt sichern' : `${n} Punkte sichern`),
  queued: 'vorgemerkt',
  left: (n: number): string => `noch ${n}`,
  later: 'danach',
  who: 'Wer bekommt sie?',
  whoHeim: 'Wer hat Feierabend?',
  whoDrei: 'Wer bekommt Nachschlag?',
  whoSchwein: 'Wer bekommt das Schwein?',
  self: 'Ich selbst',
  seatInfo: (p: number, k: number): string => `${pts(p)}, ${nums(k)}`,
  tag: { done: 'satt', bust: 'futsch', full: 'randvoll', all: 'pappsatt' },
  roundPts: (n: number): string => `${pts(n)} in dieser Runde`,
  total: (n: number, goal: number): string => `${n} von ${goal} Punkten`,
  round: (r: number): string => `Runde ${r}`,
  row: (list: string): string => (list ? `Karten, ${list}` : 'Noch keine Karte'),
  deck: (n: number): string => (n ? `Stapel, ${n} ${n === 1 ? 'Karte' : 'Karten'}` : 'Stapel leer'),
  out: 'Du spielst diese Partie nicht mit.',
  notIn: 'spielt nicht mit',
  ai: 'KI',
  loser: 'Krümel',
};

/** Zeilen am eigenen Platz und für den Vorleser */
export const GI_LINE = {
  first: 'Nimm dir eine Karte, ohne geht nichts.',
  onlyPig: 'Nimm dir eine Karte, vom Schwein allein wirst du nicht satt.',
  turn: (n: number): string => `${n === 1 ? 'Ein Punkt' : `${n} Punkte`}. Nehmen oder aufhören?`,
  full: `Randvoll! Eine neue Zahl fehlt noch zu ${GI_ALL_PTS} Extrapunkten.`,
  pig: (n: number): string => `${n === 1 ? 'Ein Punkt' : `${n} Punkte`} und ein Schwein. Trau dich ruhig.`,
  wait: 'Tipp schon mal, was du gleich machst.',
  cleared: 'Neue Karte, neue Wahl.',
  heim: 'Feierabend! Tipp auf jemanden, der heim soll.',
  drei: 'Nachschlag! Tipp auf jemanden mit Hunger.',
  schwein: 'Du hast schon ein Schwein. Verschenk das hier.',
  picks: (name: string): string => `${name} sucht sich jemanden aus.`,
  must: (name: string | null, n: number): string =>
    name === null ? `Nachschlag, noch ${n}.` : `Nachschlag für ${name}, noch ${n}.`,
  safe: (n: number): string => (n === 1 ? 'Ein Punkt ist dir sicher.' : `${n} Punkte sind dir sicher.`),
  bust: 'Diese Runde gibt es nichts. Zuschauen macht auch satt.',
  over: 'Gleich steht fest, wer der Krümel ist.',
  roundOver: (r: number): string => `Runde ${r} ist vorbei.`,
};

/** Meldungen am Tisch, `name` null: ich */
type Tut = 'heim' | 'drei' | 'schwein';

/** Wer wem eine Sonderkarte gibt, null: ich. `self`: an sich selbst */
function gives(from: string | null, to: string | null, self: boolean, tut: Tut): string {
  if (self) {
    const own = { heim: 'Feierabend', drei: 'Nachschlag', schwein: 'ein Schwein' }[tut];
    return from === null ? `Du nimmst dir selbst ${own}.` : `${from} nimmt sich selbst ${own}.`;
  }
  const what = {
    heim: 'gibst|gibt|Feierabend',
    drei: 'gibst|gibt|Nachschlag',
    schwein: 'schenkst|schenkt|ein Schwein',
  };
  const [du, er, karte] = what[tut].split('|');
  return `${from === null ? `Du ${du}` : `${from} ${er}`} ${to ?? 'dir'} ${karte}.`;
}

export const GI_SAY = {
  begins: { text: 'fängt an', mine: 'fängst an' },
  fulls: { text: 'ist randvoll', mine: 'bist randvoll' },
  gives,
  /** Feierabend, bevor `to` dran war (null: ich). Sonst sähe es aus, als wäre der Zug verschluckt */
  early: (from: string | null, to: string | null): string =>
    to === null
      ? `${from} schickt dich heim, bevor du dran warst. Frechheit!`
      : `${from === null ? 'Du schickst' : `${from} schickt`} ${to} heim, noch vor dem ersten Zug.`,
  stops: (n: number): { text: string; mine: string } => ({
    text: n === 1 ? 'ist satt mit einem Punkt' : `ist satt mit ${n} Punkten`,
    mine: n === 1 ? 'bist satt mit einem Punkt' : `bist satt mit ${n} Punkten`,
  }),
  alls: { text: 'hat sieben auf einen Streich', mine: 'hast sieben auf einen Streich' },
  lostCard: 'Für diese Karte ist niemand mehr da.',
  lost: 'Alle haben schon ein Schwein. Das hier läuft weg.',
  bust: 'Futsch!',
  busts: (name: string | null, n: string): string =>
    name === null ? `Die ${n} doppelt, du bist futsch.` : `Die ${n} doppelt, ${name} ist futsch.`,
  saves: (name: string | null, n: string): string =>
    name === null
      ? `Die ${n} doppelt, aber du hast Schwein gehabt.`
      : `Die ${n} doppelt, aber ${name} hat Schwein gehabt.`,
  all: 'Sieben auf einen Streich!',
  allSub: (end: boolean): string => (end ? 'Die Runde ist vorbei.' : `Das gibt ${GI_ALL_PTS} Punkte Zugabe.`),
  nobody: 'Niemand ist mehr drin, jetzt wird gezählt.',
  mix: 'Der Stapel ist leer, die gespielten Karten werden gemischt.',
  dry: 'Keine Karten mehr da. Alle sind satt.',
  tied: 'Gleichstand vorn! Alle spielen eine Runde weiter.',
  brake: `${GI_BRAKE} Runden sind genug. Wer am meisten hat, gewinnt.`,
};

export const GI_SHEET = {
  all: (name: string, me: boolean): string =>
    me ? 'Du hast sieben auf einen Streich!' : `${name} hat sieben auf einen Streich!`,
  allBust: 'Alle futsch!',
  /** Wer vorn liegt, `name` null: ich */
  need: (name: string | null, n: number): string =>
    `${name === null ? 'Dir' : name} ${n === 1 ? 'fehlt noch ein Punkt' : `fehlen noch ${n} Punkte`}.`,
  tight: 'Vorn ist es eng.',
  loser: (name: string, me: boolean): string => (me ? 'Du bist der Krümel!' : `${name} ist der Krümel!`),
  noLoser: 'Hinten liegen mehrere gleichauf',
  wins: (name: string, me: boolean, n: number): string =>
    `${me ? 'Du gewinnst' : `${name} gewinnt`} mit ${n} ${n === 1 ? 'Punkt' : 'Punkten'}.`,
  tie: 'Vorn liegen mehrere gleichauf, die Krone bleibt, wo sie ist.',
  core: (round: number, all: number): string => `+${round} · ${sum(all)}`,
  bust: (all: number): string => `futsch · ${sum(all)}`,
  short: (all: number): string => `${all} P`,
  count: (n: number): string => `${n === 1 ? 'einmal' : `${n}-mal`} Krümel`,
};
