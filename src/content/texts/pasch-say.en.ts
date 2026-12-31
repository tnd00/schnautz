/*
 * Englischer Zwilling von pasch-say.ts (Weg A): Ansagen und Hinweise am Yacht-Tisch. Sätze mit `text` stehen ohne
 * Namen, emit setzt Name oder „You“ davor (`mine` ist die You-Form). Namen in `sub` kommen schon maskiert.
 */
import { PA_CLOSE } from './pasch-say';

export { PA_CLOSE };

export const PA_SAY = {
  pasch: { text: 'rolls a Yacht!', mine: 'roll a Yacht!' },
  large: { text: 'rolls a large straight!', mine: 'roll a large straight!' },
  full: { text: 'rolls a full house', mine: 'roll a full house' },
  stich: 'Roll-off!',
  last: 'Last round!',
  again: 'Tied again! One more round of roll-off.',
  /** Mit Ansage, einmal je Seitenaufruf nach dem ersten eigenen Wurf */
  callFirst: 'Call a box first, then keep rolling. Or score right away.',
  /** Würfel fällt vom Tisch, die Augen kommen danach vom Nachwerfen */
  drop: { text: 'drops a die off the table', mine: 'drop a die off the table' },
  /** Erklärung, wenn iOS gleich nach den Bewegungsdaten fragt */
  motion: 'To roll by shaking, your phone will ask for motion data in a moment.',
  /** W125: Geschüttelt, ohne seit der Landung einen Würfel gehalten zu haben. Auch als Fehler an die App */
  shakeLock: 'Your roll stays put. Tap the cup to roll again.',
} as const;

/** „scores 25 in Full house“, `f` der Feldname */
export const paScored = (pts: number, f: string): { text: string; mine: string } => ({
  text: `scores ${pts} in ${f}`,
  mine: `score ${pts} in ${f}`,
});

export const paStrike = (f: string): { text: string; mine: string } => ({
  text: `scratches ${f}`,
  mine: `scratch ${f}`,
});

/** Serviert: „serves Full house for 30 points!“ */
export const paServedSay = (pts: number, f: string): { text: string; mine: string } => ({
  text: `serves ${f} for ${pts} points!`,
  mine: `serve ${f} for ${pts} points!`,
});

/** Pech: drei Würfe und nichts Gescheites */
export const paNothingSay = {
  text: 'has nothing decent after three rolls',
  mine: 'have nothing decent after three rolls',
};

/** Pech: mickrige Chance, „scores a measly 9 in Chance“ */
export const paTinySay = (pts: number, f: string): { text: string; mine: string } => ({
  text: `scores a measly ${pts} in ${f}`,
  mine: `score a measly ${pts} in ${f}`,
});

export const paBonusSay = (n: number): { text: string; mine: string } => ({
  text: `cracks the bonus, ${n} on top!`,
  mine: `crack the bonus, ${n} on top!`,
});

/** Weiterer Pasch als Joker. Im Englischen braucht die You-Form ein eigenes Verb */
export const paJokerSay = (n: number): { text: string; mine: string } => ({
  text: `plays another Yacht as a joker, ${n} on top!`,
  mine: `play another Yacht as a joker, ${n} on top!`,
});

/** Führungswechsel, hinter dem Eintrag */
export const paLeadSay = (pts: number, chase: boolean): { text: string; mine: string } =>
  chase
    ? { text: `catches up and leads with ${pts}`, mine: `catch up and lead with ${pts}` }
    : { text: `now leads with ${pts}`, mine: `now lead with ${pts}` };

/** Stechwurf: „rolls off with 23“ */
export const paStichRoll = (n: number): { text: string; mine: string } => ({
  text: `rolls off with ${n}`,
  mine: `roll off with ${n}`,
});

/** Anwurf: „opens with 17“ */
export const paOpenRoll = (n: number): { text: string; mine: string } => ({
  text: `opens with ${n}`,
  mine: `open with ${n}`,
});

/** Anwürfeln entschieden: „goes first with 24!“ */
export const paOpenFirst = (n: number): { text: string; mine: string } => ({
  text: `goes first with ${n}!`,
  mine: `go first with ${n}!`,
});

/** Anwürfeln gleichauf: „Tied at 21! You and Lena roll again.“ */
export const paOpenTie = (names: string, n: number, _me: boolean): string => `Tied at ${n}! ${names} roll again.`;

/** Mit Ansage: „calls Full house“ */
export const paCallSay = (f: string): { text: string; mine: string } => ({
  text: `calls ${f}`,
  mine: `call ${f}`,
});

/** Angesagt und verfehlt */
export const paCallMiss = (f: string): { text: string; mine: string } => ({
  text: `calls ${f} and has to scratch it`,
  mine: `call ${f} and have to scratch it`,
});

/** Unter „Roll-off!“: „You and Lena are tied at 212. Highest roll wins.“ */
export const paStichGo = (names: string, pts: number, _me: boolean, low: boolean): string =>
  `${names} are tied at ${pts}. ${low ? 'Lowest' : 'Highest'} roll wins.`;

/**
 * Wer vorn liegt, unter „Last round!“ und bei Halbzeit. `lead` schon maskiert („Lena“ oder „You“), `next` der
 * Name dahinter, `gap` der Abstand. Bei Gleichstand vorn sind `lead` mehrere verbundene Namen und `gap` 0.
 */
export function paLeadLine(lead: string, me: boolean, pts: number, gap: number, next: string): string {
  if (!gap) return `${lead} are tied for the lead with ${pts}.`;
  const has = me ? 'lead' : 'leads';
  if (gap <= PA_CLOSE) return `Close one! ${lead} ${has} with ${pts}, just ${gap} ahead of ${next}.`;
  return `${lead} ${has} with ${pts}, ${gap} ahead of ${next}.`;
}

/** Halbzeit, kleiner Hinweis in der Spielfläche */
export const paHalf = (line: string): string => `Halftime! ${line}`;

/** Hinweis zum Würfeln am Anfang jedes eigenen Zugs, wie im Original */
export function paRollHint(
  how: 'shake' | 'touch' | 'mouse',
  first: boolean,
  s: 'stich' | 'open' | null,
  now = '',
): string {
  const head = s === 'stich' ? 'Your roll-off! ' : s === 'open' ? 'Your opening roll! ' : '';
  const tail = now ? (first ? ` Next box, ${now}.` : `, box ${now}`) : '';
  if (how === 'mouse') return head + (first ? 'Drag from the cup to the middle or click it.' : 'Drag or click') + tail;
  if (how === 'shake')
    return head + (first ? 'Swipe from the cup to the middle or shake your phone.' : 'Swipe or shake') + tail;
  return head + (first ? 'Swipe from the cup to the middle or tap it.' : 'Swipe or tap') + tail;
}

/** „scores 29 in Three of a kind, catches up and leads with 32“, ohne Aufholen mit „and“ */
export const paScoredLead = (scored: string, lead: string, chase: boolean): string =>
  `${scored}${chase ? ',' : ' and'} ${lead}`;

/** Satz unter der Siegerzeile nach dem Stechen, `name` schon maskiert, `others` die verbundenen Summen */
export function paStichNote(
  rounds: number,
  name: string,
  me: boolean,
  total: number,
  sum: number,
  others: string,
): string {
  const head = rounds > 1 ? `After ${rounds} rounds of roll-off` : 'In the roll-off';
  const who = me ? 'you win' : `${name} wins`;
  return `Tied at ${total} points. ${head}, ${who} ${sum} to ${others}.`;
}

/** Texte aus src/ui/pasch (Tisch, Blatt, fremder Block, Zeremonie) */
export const PA_UI = {
  /** Ich in einer Liste von Namen und als Ziel nach „ahead of“ */
  me: 'You',
  toMe: 'you',
  /** Feldname fehlt */
  aField: 'a box',
  /** Wort der Zeremonie */
  winner: 'Winner',
  points: (n: number): string => `${n} ${n === 1 ? 'point' : 'points'}`,
  /** Würfel für den Vorleser, `n` 0 vor dem ersten Wurf */
  die: (n: number, held: boolean): string => (n ? `Die ${n}${held ? ', held' : ''}` : 'Die, not rolled yet'),
  open: 'Opening roll',
  stich: 'Roll-off',
  roll: 'Roll',
  /** Verb nach dem Namen auf dem Becher */
  verb: { open: 'rolls to start', stich: 'rolls off', roll: 'rolls' },
  stichWin: 'Roll-off for the win',
  /** „Roll-off, round 2“ */
  capRound: (word: string, r: number): string => `${word}, round ${r}`,
  openWho: 'Opening roll, who starts?',
  meBegins: 'You start',
  begins: (name: string): string => `${name} starts`,
  over: 'Game over',
  /** Im Stechen noch ohne Wurf */
  pending: 'still to roll',
  sayOpen: (cap: string, sums: string): string => `${cap}, opening rolls ${sums}`,
  thrown: 'Rolled',
  held: 'Held',
  heldLbl: 'held',
  /** Letzter Eintrag an der Kachel, gestrichen */
  struck: (f: string): string => `${f} scratched`,
  notIn: 'not playing',
  ai: 'AI',
  seatPts: (pts: string, done: number, all: number): string => `${pts}, ${done} of ${all} boxes`,
  seatCall: (f: string): string => `calls ${f}`,
  seatLast: (last: string): string => `last ${last}`,
  /** Großer Vorschlag (Block zu) für den Vorleser */
  fieldSay: (name: string, called: boolean, pts: number | null): string =>
    `${name}${called ? ', called' : ''}, ${pts != null ? `could score ${pts}` : 'open'}`,
  /** Feld im offenen Block für den Vorleser */
  tile: {
    set: (name: string, n: number, max: number): string => `${name}, scored ${n} of ${max}`,
    struck: (name: string): string => `${name}, scratched`,
    call: (name: string, pts: number, max: number): string => `Call ${name}, now ${pts} of ${max}`,
    can: (name: string, called: boolean, pts: number, max: number): string =>
      `${name}${called ? ', called' : ''}, could score ${pts} of ${max}`,
    lock: (name: string): string => `${name}, locked`,
    free: (name: string, max: number): string => `${name}, open, up to ${max}`,
  },
  /** Weitere Pasche am Feld Yacht */
  more: (x: number): string => `extra Yachts ${x}`,
  /** Dasselbe als Anfang für den Vorleser vor „+2“ */
  moreSr: 'extra Yachts',
  /** Vorleser vor dem Höchstwert eines freien Felds im fremden Block, dahinter folgt die Zahl */
  freeTo: 'open, up to',
  calledSr: 'called:',
  myBlock: 'Your scorecard',
  myBlockCall: 'Your scorecard, call a box',
  callMode: '📣 Call a box',
  callBack: 'Score instead',
  upper: 'Upper',
  lower: 'Lower',
  entered: 'Scored',
  best: 'Best open boxes',
  /** Also shown while others roll, so always with “you” */
  bonusDone: (n: number): string => `You made the bonus, ${n} on top`,
  bonusWay: (up: number, at: number, n: number): string => `You have ${up} of ${at} up top for a ${n} bonus`,
  /** Wenigste Punkte gewinnen: Dort schadet der Bonus */
  bonusHit: (n: number): string => `You caught the bonus, ${n} on top`,
  bonusNear: (up: number, at: number): string => `You have ${up} up top, the bonus hits at ${at}`,
  /** Würfe aufsparen, am eigenen Platz und für den Vorleser */
  saved: (n: number): string => `${n} ${n === 1 ? 'roll' : 'rolls'} saved`,
  /** Serviert, Zusatz am Feld für den Vorleser */
  served: (n: number): string => `served, ${n} of it extra`,
  oneRoll: 'one roll, all five',
  callFirst: 'call first',
  enter: 'Score a box',
  blockClose: 'Close scorecard',
  blockCall: '<span>Call<small>Pick a box</small></span>',
  block: (free: number): string => `<span>Scorecard<small>${free} open</small></span>`,
  blockCloseSay: 'Close scorecard',
  blockCallSay: 'Open scorecard and call a box',
  blockSay: (free: number): string => `Open scorecard, ${free} ${free === 1 ? 'box' : 'boxes'} left`,
  cup: (word: string, next: string): string => `Cup, ${word}, ${next}`,
  out: 'You are sitting this game out.',
  meSay: (turn: boolean, pts: string): string => `${turn ? 'Your turn, ' : ''}${pts}`,
  /** Fremder Block, `name` im Klartext oder als HTML */
  blockOf: (name: string): string => `${name}'s scorecard`,
  peekSay: (name: string): string => `${name}'s scorecard, view only`,
  /** Zeile im Ergebnisblatt */
  upOf: (up: number, at: number): string => `upper ${up} of ${at}`,
  yachts: 'Yachts',
  stichLost: 'lost roll-off',
  tie: 'Tie!',
  winMe: 'You <span class="g">win!</span>',
  wins: (name: string): string => `${name} <span class="g">wins!</span>`,
  decided: '<span class="g">We have a winner!</span>',
} as const;
