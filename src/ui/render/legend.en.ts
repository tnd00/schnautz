/* English twin of legend.ts: what the cards do. Logic must stay the same as in the original. */
import { CB_SNAP_SLOW_MS } from '../../game/cabo';
import { SC_NAME } from '../../content/texts/common';
import {
  CB_KAMI,
  CB_PENALTY,
  CB_RESET_AT,
  CB_RESET_TO,
  CB_ROUNDS,
  DEFAULT_RULES,
  GI_ALL_PTS,
  DK_FIRST_MAX,
  DK_FULL_DECK,
  DK_MAX_ATTACK,
  PA_BONUS,
  PA_BONUS_AT,
  PA_EXTRA,
  PA_EXTRA_BIG,
  PA_FIXED,
  PA_SERVED,
  SC_CAPS,
  shWinMs,
} from '../../game/constants';
import type { GameKind, Rules, View } from '../../game/types';
import { esc } from '../dom';
import { unreachable } from '../../game/games';

export type LegendItem = [badge: string, title: string, text: string, style?: 'e' | 'r'];

/** Legende von Rommé, trägt sich aus legend-romme.ts ein: mit dem Tisch und mit den Regeln */
let legendRomme: ((rules: Rules) => LegendItem[]) | null = null;
export function addLegendRomme(f: (rules: Rules) => LegendItem[]): void {
  legendRomme = f;
}

export function legendItems(game: GameKind, rules: Rules): LegendItem[] {
  // AFK (2.9) applies in every game, but only with a time limit
  const afk: LegendItem[] = rules.turnSecs
    ? [['💤', 'Three timeouts', 'Then the AI plays for you until you play yourself again.']]
    : [];
  return [...gameItems(game, rules), ...afk];
}

function gameItems(game: GameKind, rules: Rules): LegendItem[] {
  switch (game) {
    case 'shithead':
      return legendSh(rules);
    case 'durak':
      return legendDurak(rules);
    case 'schnautz':
      return legendSchnautz(rules);
    case 'cabo':
      return legendCabo(rules);
    case 'pasch':
      return legendPasch(rules);
    case 'schocken':
      return legendSchocken(rules);
    case 'romme':
      return legendRomme?.(rules) ?? [];
    case 'maumau':
      return legendMaumau(rules);
    case 'bunt':
      return legendBunt(rules);
    case 'gier':
      return legendGier(rules);
    case 'glocke':
      return LEGEND_GLOCKE;
    case 'raus':
      return LEGEND_RAUS;
    default:
      return unreachable(game);
  }
}

function legendSh(rules: Rules): LegendItem[] {
  const R = rules.sh ?? DEFAULT_RULES.sh;
  const it: LegendItem[] = [];
  if (R.two) it.push(['2', 'Reset', 'Always playable. After it, anything goes again.']);
  if (R.three) it.push(['3', 'See-through', 'Always playable. The card below it counts.']);
  if (R.seven) it.push(['7', 'Go lower', 'The next person must play 7 or lower.']);
  if (R.eight) it.push(['8', 'Skip', 'Every 8 makes someone else skip a turn.']);
  if (R.nine) it.push(['9', 'Reverse', 'Every 9 reverses direction. With two people nothing happens.']);
  if (R.ten) it.push(['10', 'Burn', 'Always playable. The pile is gone and you go again.']);
  it.push(['4×', 'Bomb', 'Four of a kind in a row is a bomb and burns the pile. You go again.', 'e']);
  if (R.cut) {
    it.push([
      '💣',
      'Cut in',
      "Got the missing cards for four of a kind? Throw them in as a bomb any time. Even when it's not your turn.",
      'e',
    ]);
  }
  if (R.four) {
    it.push([
      '4',
      'Throw in 4s',
      `On every new pile, everyone may throw in by button, even whoever's turn it is. They play on after ${Math.round(shWinMs({ sh: R }) / 1000)} seconds at most.`,
    ]);
  }
  if (R.four && R.slow) it.push(['⏱️', 'More time', `You have ${shWinMs({ sh: R }) / 1000} seconds to throw in.`, 'e']);
  if (R.luck)
    it.push([
      '?',
      'Try your luck',
      "Play the top card of the draw pile blind. If it doesn't fit, you pick up everything.",
      'e',
    ]);
  it.push(['A', 'Order', '2 to 10, then Jack, Queen, King and Ace.']);
  return it;
}

function legendDurak(rules: Rules): LegendItem[] {
  const R = rules.dk ?? DEFAULT_RULES.dk;
  const it: LegendItem[] = [
    ['T', 'Trump', 'The suit of the card under the deck beats everything. Only a higher trump beats a trump.', 'e'],
    ['K', 'Beat', 'With a higher card of the same suit or with a trump. Otherwise you pick everything up.'],
    [
      '+',
      'Pile on',
      (R.near ? 'The neighbors of the defender' : 'Everyone except the defender') +
        ' may pile on with ranks already on the table. If you passed, wait for a new rank or a pickup.',
    ],
    [`${DK_MAX_ATTACK}×`, `Max ${DK_MAX_ATTACK}`, 'Never more attack cards than the defender held at the start.', 'e'],
  ];
  if (R.transfer) {
    it.push([
      '↪',
      'Transfer',
      'While nothing is beaten, transfer with the same rank. Then the next person must defend it all.',
      'e',
    ]);
  }
  if (R.transfer && R.show)
    it.push(['👀', 'Show a trump', 'Just show the trump of the same rank and keep it, once per attack.', 'e']);
  if (R.near) it.push(['↔', 'Neighbors only', 'Only the two people next to the defender may pile on.', 'e']);
  if (R.five)
    it.push([`≤${DK_FIRST_MAX}`, 'First attack', `Until the first Bito, ${DK_FIRST_MAX} cards at most.`, 'e']);
  if (R.six) it.push(['⇅', 'Swap the trump', 'Swap the lowest trump for the card under the deck any time.', 'e']);
  if (R.cheat) it.push(['🤥', 'Cheating', "Play what doesn't fit. Whoever taps a fishy card sends it back.", 'e']);
  it.push([
    '✓',
    'Bito',
    'All beaten and nobody piles on anymore. The cards go on the Bito pile, the defender attacks next.',
    'e',
  ]);
  it.push([
    'A',
    'Order',
    `${R.deck === 24 ? '9 and 10' : R.deck === 52 ? '2 to 10' : '6 to 10'}, then Jack, Queen, King and Ace.` +
      (R.deck ? '' : ` With ${DK_FULL_DECK} people or more it starts at 2.`),
  ]);
  return it;
}

function legendSchnautz(rules: Rules): LegendItem[] {
  const it: LegendItem[] = [
    ['A', '11 points', 'The Ace is the strongest card.'],
    ['K', '10 points', 'King, Queen, Jack and Ten count 10 each.'],
    ['9', 'Face value', 'Nine, Eight and Seven count what they show.'],
    ['♥', 'One suit', 'Only cards of the same suit count.', 'r'],
    ['3×', '30.5', 'Three of a kind, like three Jacks.', 'e'],
    ['31', 'Thirty-One', 'Show your cards at once, the round is over.', 'e'],
  ];
  if (rules.feuer) it.push(['🔥', 'Fire', 'Three Aces count 33. Everyone else loses a life.', 'e']);
  if (rules.oneSwim)
    it.push(['🛟', 'Only one swims', 'The first to run out of lives. After that you are out at once.', 'e']);
  if (rules.low21)
    it.push(['<21', 'Under 21 pays too', 'With 20 or less you lose a life too. The best hand never does.', 'e']);
  if (rules.noPass) it.push(['✋', 'No passing', 'On your turn you swap or knock.', 'e']);
  return it;
}

function legendCabo(rules: Rules): LegendItem[] {
  const R = rules.cb ?? DEFAULT_RULES.cb;
  const it: LegendItem[] = [
    ['A', 'Low is good', 'Ace 1, 2 to 10 as shown, Jack 11, Queen 12.'],
    R.minus
      ? ['K', 'King 13 or −1', 'Black counts 13, red counts −1 and is pure gold.', 'r']
      : ['K', 'King 13 or 0', 'Black counts 13, red counts 0 and is pure gold.', 'r'],
    ['7/8', 'Look', 'Draw from the deck, discard it and look at one of your cards.'],
    ['9/10', 'Spy', "Discard it and look at someone else's card."],
    ['J/Q', 'Blind swap', "Discard it and swap one of your cards unseen for someone else's."],
    ['2×', 'Swap a set', 'Swap in cards of the same value at once. Get it wrong and you take a penalty card.', 'e'],
    [
      '📣',
      'Call Peek',
      `Instead of drawing. Everyone else gets one more turn. If you don't have the least, you get ${CB_PENALTY} penalty points on top.`,
      'e',
    ],
  ];
  if (R.among)
    it.push([
      '⇄',
      "Swap others' cards",
      'A blind swap also works with two cards of two other people, without yours.',
      'e',
    ]);
  if (R.fifth) it.push(['5', 'Wrong call', 'Call wrong and you start the next round with five cards.', 'e']);
  if (R.rounds)
    it.push([`${CB_ROUNDS}×`, 'Four rounds', `The game ends after round ${CB_ROUNDS}, the fewest points win.`, 'e']);
  else if (R.target >= CB_RESET_AT)
    it.push([
      `${CB_RESET_AT}`,
      `Back to ${CB_RESET_TO}`,
      `Land on exactly ${CB_RESET_AT} points and you drop to ${CB_RESET_TO}, once per game.`,
      'e',
    ]);
  if (R.kami) it.push(['💥', 'Kamikaze', `Two Queens and two black Kings give everyone else ${CB_KAMI}, you 0.`, 'e']);
  if (R.king)
    it.push([
      '👑',
      'Black King',
      "When drawn and discarded, look at one of yours and one of someone else's, then swap or keep.",
      'e',
    ]);
  if (R.guard)
    it.push([
      '🛡️',
      'Caller protected',
      'After the call nobody swaps or snaps with that person. Spying with a 9 or 10 is fine.',
      'e',
    ]);
  it.push(
    R.open
      ? ['👀', 'Face up', 'Cards from the discard pile lie face up in front of you, everyone sees them.', 'e']
      : ['🙈', 'Face down', 'Cards from the discard pile lie face down in front of you too. Remember them!', 'e'],
  );
  if (R.snap)
    it.push([
      '⚡',
      'Snap',
      'Throw the same value on the discard pile, even out of turn. Get it wrong and you take a penalty card.',
      'e',
    ]);
  if (R.snap && R.slow)
    it.push(['⏱️', 'More time', `You can still snap a covered card for ${CB_SNAP_SLOW_MS / 1000} seconds.`, 'e']);
  if (R.snap && R.steal)
    it.push(['🤏', 'Snap others', "Snap other people's cards too, you give one of yours in return.", 'e']);
  return it;
}

/** The rolls from top to bottom, lids in front */
function legendSchocken(rules: Rules): LegendItem[] {
  const R = rules.sc ?? DEFAULT_RULES.sc;
  const N = SC_NAME;
  const general: LegendItem = ['3', N.general, '6-6-6 to 2-2-2, in one roll.'];
  const doof: LegendItem = ['2', N.doof, '1-1-2.'];
  return [
    [String(SC_CAPS), N.aus, '1-1-1, all lids at once.', 'e'],
    ...(R.nine ? [['9', N.nine, '1-2-2, in one roll.'] as LegendItem] : []),
    ...(R.jule ? [['7', N.jule, '1-2-4, in one roll.'] as LegendItem] : []),
    ['6-3', `${N.schock(6)} to ${N.schock(3)}`, 'Two ones, the number next to them is the lids.'],
    ...(R.doof ? [doof, general] : [general, doof]),
    ['2', N.street, '4-5-6 to 1-2-3, in one roll.'],
    ['1', N.plain, 'Highest die counts first.'],
    [
      '6 6',
      'Flip sixes',
      R.three
        ? 'Two sixes from one roll become a one, three become two. Then you have to roll again.'
        : 'Two sixes from one roll become a one. Then you have to roll again.',
      'e',
    ],
  ];
}

function legendPasch(rules: Rules): LegendItem[] {
  const R = rules.pa ?? DEFAULT_RULES.pa;
  const it: LegendItem[] = [
    ['6', 'Ones to Sixes', 'Up top, the sum of the matching dice counts.'],
    ['+', `Bonus ${PA_BONUS}`, `From ${PA_BONUS_AT} points up top.`, 'e'],
  ];
  if (R.short) it.push(['7', 'Short game', 'Only Ones to Sixes and Chance.', 'e']);
  else
    it.push(
      ['3×', 'Three of a kind', 'Three the same, counts all dice.'],
      ['4×', 'Four of a kind', 'Four the same, counts all dice.'],
      ['FH', `Full house ${PA_FIXED.full}`, 'Three the same and two others the same.'],
      ['4↗', `Small straight ${PA_FIXED.small}`, 'Four dice in a row.'],
      ['5↗', `Large straight ${PA_FIXED.large}`, 'Five dice in a row.'],
      ['5×', `Yacht ${PA_FIXED.pasch}`, 'Five of the same.', 'e'],
    );
  it.push(['Σ', 'Chance', 'Always counts all dice.']);
  if (!R.short && R.more)
    it.push([
      '🎲',
      `Extra Yachts +${R.hundred ? PA_EXTRA_BIG : PA_EXTRA}`,
      `Only once Yacht has ${PA_FIXED.pasch}${R.served ? ` or ${PA_FIXED.pasch! + PA_SERVED}` : ''}.` +
        (R.order
          ? ''
          : R.force
            ? ' Then a joker, first into the matching upper box.'
            : ' Then a joker, matching box up top or any down below.'),
      'e',
    ]);
  if (R.call) it.push(['📢', 'Call it', 'Before the second roll, call a box and only score there.', 'e']);
  if (R.order) it.push(['↓', 'Top to bottom', 'Always the topmost open box.', 'e']);
  if (R.save) it.push(['📥', 'Save rolls', "Rolls you don't use are yours next time.", 'e']);
  if (R.served && !R.short)
    it.push([`+${PA_SERVED}`, 'Served', 'Four of a kind, full house, straight or Yacht on the first roll.', 'e']);
  if (R.low) it.push(['min', 'Fewest points win', 'Zeros are good, bonus and extra Yachts hurt.', 'e']);
  it.push([
    '🤝',
    'Opening roll and roll-off',
    R.low
      ? 'Highest roll starts, a tie for the win goes to the lowest roll.'
      : 'Highest roll starts, a tie for the win goes to a roll-off.',
    'e',
  ]);
  return it;
}

/** Grid with card badge and explanation, for side panel and rules sheet. */
export function legendGrid(game: GameKind, rules: Rules): string {
  const rows = legendItems(game, rules).map(
    ([badge, title, text, style]) =>
      `<span class="rk${style ? ` ${style}` : ''}">${esc(badge)}</span><span class="t"><b>${esc(title)}</b><span>${esc(text)}</span></span>`,
  );
  return `<div class="lg">${rows.join('')}</div>`;
}

function legendMaumau(rules: Rules): LegendItem[] {
  const R = rules.mm ?? DEFAULT_RULES.mm;
  const it: LegendItem[] = [
    [
      '7',
      'Draw two',
      R.stack
        ? "The next person draws two cards or plays a 7 on top. Then it's four, six and so on."
        : 'The next person draws two cards.',
    ],
    [
      '8',
      'Sit out',
      R.eight ? 'The next person sits out or passes it on with an 8.' : 'The next person sits out once.',
    ],
    [
      'J',
      'Call a suit',
      R.jack ? 'Fits on anything, even a Jack. You call a suit.' : 'Fits on anything except a Jack. You call a suit.',
    ],
  ];
  if (R.nine) it.push(['9', 'Turn around', 'Play goes the other way. With two people nothing happens.']);
  if (R.ace) it.push(['A', 'Go again', 'Play another card right away. If none fits, draw one.']);
  it.push(
    ['!', 'Last card', "Call “Last card” when you're down to one. Forgetting costs two cards."],
    ['20', 'Jack in hand', "If you're stuck with it at the end, it costs 20 points."],
  );
  return it;
}

function legendBunt(rules: Rules): LegendItem[] {
  const R = rules.bu ?? DEFAULT_RULES.bu;
  const it: LegendItem[] = [
    ['⊘', 'Skip', 'The next person misses one turn.'],
    ['⇄', 'Reverse', 'Play now goes the other way. With two people you go again right away.'],
    [
      '+2',
      'Draw two',
      R.stack
        ? 'The next person draws two cards or plays a +2 or +4 of their own on top. Then it adds up.'
        : 'The next person draws two cards and misses a turn.',
    ],
    ['?', 'Pick a color', 'Goes on almost anything. You pick the color.'],
    [
      '+4',
      'Pick and draw four',
      'You pick the color and the next person draws four cards.' + (R.stack ? ' Only another +4 can stop it.' : ''),
    ],
  ];
  if (R.wild)
    it.push(['↡', 'Clean sweep', 'Takes all your cards of the same color to the discard pile. Black ones stay.']);
  if (R.swap)
    it.push(
      ['7', 'Swap hands', 'You swap hands with a person of your choice.'],
      ['0', 'Pass them on', 'Everyone passes their hand on in playing direction.'],
    );
  it.push([
    '!',
    'Last card',
    R.catch
      ? 'Call out before your last card. If somebody catches you without a call, it costs two cards.'
      : 'Call out before your last card. Forgetting costs two cards.',
  ]);
  return it;
}

function legendGier(rules: Rules): LegendItem[] {
  const R = rules.gi ?? DEFAULT_RULES.gi;
  const it: LegendItem[] = [
    ['9', 'Numbers', 'The number is both score and count. A 9 scores nine and is in the deck nine times.'],
    ['0', 'Zero', 'Counts zero, but fills one of the seven spots.'],
    ['9 9', 'Doubles', "If a number shows up twice, you're toast and get nothing this round."],
    [
      '7',
      'Seven different ones',
      `That cleans up. ${R.reihum ? 'Everyone stops' : 'Your turn is over'} and you pocket ${GI_ALL_PTS} points on top.`,
    ],
    ['+4', 'Cherry on top', 'Extra points, from 2 to 10. They never come up twice.'],
    ['×2', 'Double dip', 'Doubles your numbers, but not the cherries on top.'],
  ];
  if (!R.plain)
    it.push(
      ['🐷', 'Lucky pig', 'Saves you from doubles once. You can only keep one pig.'],
      ['🪑', 'Home time', 'Sends someone home with all their points. You can pick yourself, too.'],
      ['🍿', 'Extra helping', 'Someone has to take three cards.'],
    );
  return it;
}

const LEGEND_GLOCKE: LegendItem[] = [
  ['🔔', 'Exactly five', 'If exactly five of the same picture are showing, ring. On one card or on several together.'],
  ['6', 'Six is too many', "Then it's wrong again. Only the top card in front of each person counts."],
  ['⚡', 'Same time', 'The pile goes to the middle. Whoever wins next gets it on top.'],
  ['✋', 'Wrong ring', 'Everyone else gets a card from you.'],
];

const LEGEND_RAUS: LegendItem[] = [
  ['🎲', 'Six', 'A new piece comes out and you roll again.'],
  ['👣', 'Move', 'One of your pieces walks as many spaces as the die shows.'],
  ['🥾', 'Kicked out', 'If someone else is standing there, their piece goes back home.'],
  ['🏠', 'Home', 'You only get in with the exact number.'],
];

export function legendTitle(game: GameKind): string {
  switch (game) {
    case 'shithead':
      return 'Special cards';
    case 'durak':
      return 'The essentials';
    case 'schnautz':
      return 'Card values';
    case 'cabo':
      return 'Values and powers';
    case 'pasch':
      return 'The scorecard';
    case 'schocken':
      return 'Rolls and lids';
    case 'romme':
      return 'Melds and points';
    case 'maumau':
    case 'bunt':
      return 'Special cards';
    case 'gier':
      return 'The cards';
    case 'glocke':
      return 'When to ring';
    case 'raus':
      return 'On the board';
    default:
      return unreachable(game);
  }
}

export function legendHTML(v: View, mobile: boolean, on: boolean): string {
  let h =
    `<div class="legend-h"><span>${legendTitle(v.game)}</span>` +
    `<button type="button" data-act="legend" data-m="${mobile ? 1 : 0}">${on ? 'hide' : 'show'}</button></div>`;
  if (on) h += legendGrid(v.game, v.rules);
  return h;
}
