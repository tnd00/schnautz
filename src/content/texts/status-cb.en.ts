/*
 * Englischer Zwilling von status-cb.ts (Weg A): Lage und Texte am Sneak-Peek-Tisch. Namen und Karten kommen schon
 * maskiert aus der Oberfläche.
 */

export const CB_STATUS = {
  peek: 'Look at cards',
  peekSub: 'Tap two of your cards. They only show briefly, so remember them well.',
  peekOne: 'One more. It only shows briefly, so remember it well.',
  peekGo: 'Starting in a moment.',
  draw: 'Draw from the deck, take the discard or call Peek if you think you have the least.',
  drawNoCards: 'You are out of cards. Draw from the deck and discard or call Peek.',
  last: 'Your last turn!',
  holdMany: (n: number): string => `You swap in ${n} cards at once. If they don't all match, you get a penalty card.`,
  holdPile: 'Swap it for one of your cards or several matching ones. It lies face up afterwards.',
  /** Dasselbe mit dem Schalter „offen liegen“ aus */
  holdPileHidden: 'Swap it for one of your cards or several matching ones. It lies face down afterwards.',
  holdPower: (what: string): string =>
    `Swap it for one of your cards or discard it, then you may ${what.replace(' their ', ' your ')}.`,
  holdPlain: 'Swap it for one or more matching cards or discard it.',
  ownpeek: 'Look!',
  ownpeekSub: 'Tap one of your cards. Only you see it.',
  spy: 'Spy!',
  spySub: "Tap someone else's card. Only you see it.",
  blind: 'Blind swap!',
  blindSub: "Pick one of yours and one of theirs. You won't see what you get.",
  /** Dasselbe mit der Zusatzregel „Fremde Karten tauschen“ */
  blindAmong: 'Pick two cards from two people, yours count too. Nobody gets a look.',
  blindReady: 'All picked. Tap Swap blind.',
  /** Schwarzer König (Hausregel): erst zwei Karten wählen und ansehen, dann tauschen oder behalten */
  king: 'King swap!',
  kingSub: 'Pick one of yours and one of theirs. You look at both, then decide.',
  kingReady: 'All picked. Tap Look.',
  kingDo: 'Swap?',
  kingDoSub: 'Swap the two marked cards or keep yours.',
  /** Fremde Karte zum Schnappen gewählt (Hausregel), jetzt die eigene dafür */
  give: 'Which card do you give for it?',
  again: 'You get one more turn after this.',
  noMore: 'You have no turns left this round.',
  snap: 'Tap the card that matches the discard. Miss and you get a penalty card.',
  nextRound: 'You join from the next round.',
  overSub: 'Results coming up.',
} as const;

/** „You drew a Queen.“, der Wert steht an der Karte */
export const cbHeld = (card: string, fromPile: boolean): string => `You ${fromPile ? 'took' : 'drew'} ${card}.`;

/** Nach dem Ruf: Wie viele kommen nach mir noch dran? */
export function cbLastSub(after: number, pile: boolean): string {
  const how = pile ? 'Draw from the deck or take the discard' : 'Draw from the deck';
  if (!after) return `${how}, then cards are revealed.`;
  return `${how}. Then ${after === 1 ? 'one more person goes' : `${after} more go`}.`;
}

/** „Lena may spy.“ */
export const cbOtherPower = (name: string, what: string): string => `${name} may ${what}.`;
/** „Lena took the Queen from the discard (12 points).“ */
export const cbOtherPile = (name: string, card: string, val: string): string =>
  `${name} took ${card} from the discard${val}.`;
export const cbOtherDeck = (name: string): string => `${name} drew from the deck and is thinking.`;

/** Texte aus src/ui/render/cabo.ts und src/ui/cabo/effects.ts, Namen kommen schon maskiert */
export const CB_UI = {
  /** Eine Karte im Satz, bestimmt (`def`) oder unbestimmt. `face`: Bild oder Ass, dann folgt der Wert dahinter */
  card: (r: string, red: boolean, def: boolean): { name: string; face: boolean } => {
    const w: Readonly<Record<string, readonly [string, string]>> = {
      A: ['an Ace', 'the Ace'],
      B: ['a Jack', 'the Jack'],
      D: ['a Queen', 'the Queen'],
      K: red ? ['a red King', 'the red King'] : ['a black King', 'the black King'],
    };
    const f = w[r];
    return f
      ? { name: f[def ? 1 : 0], face: true }
      : { name: `${def ? 'the' : r === '8' ? 'an' : 'a'} ${r}`, face: false };
  },
  /** Leerer Platz für die gezogene Karte */
  drawn: 'drawn',
  yourCard: 'Your card',
  /** Am Handy bleibt nur das Zeichen der Fähigkeit */
  yourCardPow: (sign: string, name: string): string =>
    `<span class="cnl">Your card · </span>${sign}<span class="cnl"> ${name}</span>`,
  capRound: (round: number, target: number): string => `Round ${round} · to ${target} points`,
  capCalled: (n: number): string => `📣 Peek called · ${n} ${n === 1 ? 'turn' : 'turns'} left`,
  capDeck: (n: number): string => (n ? `Only ${n} ${n === 1 ? 'card' : 'cards'} left in the deck` : 'Deck empty'),
  capPeek: (round: number, of?: number): string =>
    of ? `${CB_UI.round(round, of)} · look at two cards` : `Round ${round} · everyone looks at two cards`,
  deck: 'Deck',
  pile: 'Discard pile',
  /** Knöpfe, `long` und `short` wie in twoLabel */
  btn: {
    call: '📣 Peek!',
    pile: { long: 'Take discard', short: 'Take' },
    deck: { long: 'From deck', short: 'Draw' },
    discard: 'Discard',
    discardPow: (name: string, sign: string): { long: string; short: string } => ({
      long: `Discard + ${name}`,
      short: `Discard ${sign}`,
    }),
    skip: 'Skip',
    look: 'Look',
    blind: 'Swap blind',
    keep: 'Keep',
    trade: 'Swap',
    unsnap: 'Never mind',
    snap: '⚡ Snap',
  },
  /** Knopf Eintauschen mit reservierter Breite für die längste Form */
  swap: (n: number): string =>
    `<span>${n > 1 ? `Swap in ${n}` : 'Swap in'}</span><span aria-hidden="true">Swap in 9</span>`,
  /** Rückfall auf 50 in der Zeile des Ergebnisblatts */
  resetTo: (to: number): string => `back to ${to}`,
  exactReset: (to: number): string => `exactly 100 · back to ${to}`,
  kami: 'Kamikaze',
  callFail: 'Peek missed',
  kingTitle: (name: string, me: boolean): string =>
    `${name} ${me ? 'are' : 'is'} <span class="g" style="white-space:nowrap">Peek King!</span>`,
  tie: 'Tie!',
  tieLead: "The top spot is tied, so there's no new King this time.",
  tieSub: 'The top spot is tied. No new Peek King this time.',
  round: (n: number, of?: number): string => (of ? `Round ${n} of ${of}` : `Round ${n}`),
  kamiTitle: 'Kamikaze!',
  kamiLead: (n: number): string => `Everyone else gets ${n} points.`,
  kamiSub: (name: string, me: boolean, n: number): string =>
    `${name} ${me ? 'have' : 'has'} two Queens and two black Kings. Everyone else gets ${n}.`,
  callOk: 'Peek nailed it!',
  callFailTitle: 'Peek missed!',
  okLead: (name: string, _me: boolean): string => `${name} had the least.`,
  failLead: (name: string, me: boolean, n: number): string =>
    `${name} ${me ? 'get' : 'gets'} ${n} penalty points on top.`,
  deckEmpty: 'Deck empty!',
  deckEmptyLead: 'No cards left, the round is over.',
  deckEmptySub: 'All cards on the table.',
  /** Ich als Ziel nach „with“ oder „from“ */
  toMe: 'you',
  dealTitle: 'Sneak Peek!',
  dealSub: (first: boolean, name: string, me: boolean): string =>
    (first ? 'Lowest score wins. ' : '') +
    'Look at two of your cards and remember them well. ' +
    `${name} ${me ? 'go' : 'goes'} first.`,
  five: (name: string, me: boolean): string => `${name} ${me ? 'start' : 'starts'} with five cards.`,
  takesPile: 'takes from the discard',
  swapFail: { text: 'grabs the wrong one, penalty card!', mine: 'grab the wrong one, penalty card!' },
  swapMany: (n: number): { text: string; mine: string } => ({
    text: `throws away ${n} of a kind`,
    mine: `throw away ${n} of a kind`,
  }),
  /** Fähigkeit nach dem Ablegen, `may` aus CB_POWER */
  may: (may: string): { text: string; mine: string } => ({
    text: `may ${may}`,
    mine: `may ${may.replace(' their ', ' your ')}`,
  }),
  /** Welche Karte in der Reihe, ab 1, oder 0, wenn unbekannt (W119) */
  peeks: (i: number): string => (i ? `looks at their card #${i}` : 'looks at a card'),
  spies: (to: string, i: number): string => `spies on ${to}${i ? ` (card #${i})` : ''}`,
  kingLooks: (to: string, i: number, j: number): string =>
    `looks at a card of their own and one from ${to}${i && j ? ` (#${i} and #${j})` : ''}`,
  /** Blindtausch oder Königstausch, `i` und `j` ab 1 oder 0, wenn unbekannt */
  swaps: (blind: boolean, to: string, i: number, j: number): { text: string; mine: string } => {
    const how = blind ? ' blind' : '';
    const pos = i && j ? ` (#${i} for #${j})` : '';
    return { text: `swaps${how} with ${to}${pos}`, mine: `swap${how} with ${to}${pos}` };
  },
  swapsAmong: (from: string, i: number, to: string, j: number): { text: string; mine: string } => {
    const at = (n: number): string => (n ? ` (#${n})` : '');
    const what = `cards from ${from}${at(i)} and ${to}${at(j)}`;
    return { text: `swaps ${what}`, mine: `swap ${what}` };
  },
  calls: { text: 'calls Peek!', mine: 'call Peek!' },
  callSub: 'Everyone else gets one more turn.',
  /** Schnappen, `to` leer bei der Ablage, sonst bei wem (Hausregel) */
  snap: (to: string): { text: string; mine: string } => {
    const at = to ? ` from ${to}` : '';
    return { text: `snaps${at}!`, mine: `snap${at}!` };
  },
  snapFail: (to: string): { text: string; mine: string } => {
    const at = to ? ` from ${to}` : '';
    return { text: `snaps${at} and misses, penalty card!`, mine: `snap${at} and miss, penalty card!` };
  },
  reset: (at: number, to: number): { text: string; mine: string } => ({
    text: `lands exactly on ${at} and drops to ${to}`,
    mine: `land exactly on ${at} and drop to ${to}`,
  }),
} as const;
