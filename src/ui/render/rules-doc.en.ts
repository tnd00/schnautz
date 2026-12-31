/*
 * English twin of rules-doc.ts: rules as data for the rules sheet (render/rules.ts) and the bridge. Logic must stay
 * the same as in the original. Never import statically into the entry chunk.
 */
import { SC_NAME } from '../../content/texts/common';
import {
  AUTO_NEXT_MS,
  BU_HAND,
  BU_PICK_SECS,
  BU_RUF_MS,
  buTurns,
  CB_HAND,
  CB_KAMI,
  CB_PENALTY,
  CB_RESET_AT,
  CB_RESET_TO,
  CB_ROUNDS,
  CB_TARGETS,
  CB_TWO_DECKS,
  DEFAULT_RULES,
  DK_FIRST_MAX,
  DK_FULL_DECK,
  DK_HAND,
  DK_MAX_ATTACK,
  GI_ALL_PTS,
  GI_BRAKE,
  MAX_SEATS,
  MIN_SEATS,
  MM_BRAKE,
  MM_BRAKE_FEW,
  MM_BRAKE_TWO,
  MM_HAND,
  MM_MAU_MS,
  MM_TWO_DECKS,
  MM_WISH_SECS,
  OPEN_SEATS_MAX,
  openSeats,
  PA_BONUS,
  PA_BONUS_AT,
  PA_DICE,
  PA_EXTRA,
  PA_EXTRA_BIG,
  PA_FIELDS,
  PA_FIXED,
  PA_ROLLS,
  PA_SERVED,
  PA_SHORT,
  RA_BRAKE,
  SC_AUTO_ONE,
  SC_CAPS,
  SH_TWO_DECKS,
  shWinMs,
  turnDefault,
} from '../../game/constants';
import type { CbRules, DkRules, GameKind, PaRules, Rules, ShRules, View } from '../../game/types';
import { CB_SNAP_GRACE_MS, CB_SNAP_SLOW_MS } from '../../game/cabo';
import { CB_POWER_SECS, paFirstSecs } from '../../game/clock';
import { GL_TIE_MS } from '../../game/glocke-zeit';
import { LOSER_MARK, LOSER_NAME, ruleTags, unreachable } from '../../game/games';
import { listJoin, num } from '../dom';
import { legendItems, legendTitle } from './legend';
import './legend-romme';
import { deviationNotes } from './gamesettings';

/**
 * Paragraphs are Markdown without HTML, only `**bold**` and `*italic*`. The first paragraph of the first section is
 * the intro, the rules sheet shows it large above house rules and overview.
 */
export interface RulesDoc {
  game: GameKind;
  /** Rules come from the table (same game), otherwise default rules */
  atTable: boolean;
  /** Deviations from the default at the table, empty by default. `section` is the title of the explaining section (W30) */
  sonder: { title: string; text: string; section: string; key?: string }[];
  glance?: { title: string; rows: { label: string; text: string }[] };
  sections: RulesSection[];
}
export interface RulesSection {
  title: string;
  /** Short word for the jump bar, missing for sections without a jump mark */
  jump?: string;
  paragraphs: string[];
}

const sec = (title: string, ...paragraphs: string[]): RulesSection => ({ title, paragraphs });
/** Section with jump mark. `jump` is short, the marks must fit in one line on a phone. */
const jsec = (jump: string, title: string, ...paragraphs: string[]): RulesSection => ({ title, jump, paragraphs });

/** Rules for the bridge: at the table those of the table, for other games and without a table the default. */
export function rulesDoc(game: GameKind, v: View | null): RulesDoc {
  const at = v?.game === game;
  return rulesDocOf(game, at && v ? v.rules : { ...DEFAULT_RULES, turnSecs: turnDefault(game) }, at);
}

export function rulesDocOf(g: GameKind, r: Rules, atTable: boolean): RulesDoc {
  const sections = sectionsOf(g, r).filter((s): s is RulesSection => !!s);
  const like = LIKE[g];
  if (like) sections[0].paragraphs.unshift(like);
  if (r.turnSecs) sections.push(sec('Time limit', timeText(g, r)));
  // Even without a clock, the house rule "No time limit" jumps here
  else
    sections.push(sec('Time limit', 'No clock at this table. Nobody gets rushed, everyone has as long as they need.'));
  if (r.stake)
    sections.push(
      sec(
        'Stake',
        "This table plays for coins, and stakes are placed at the start of every game. We only start once every stake is in the pot. If yours doesn't arrive, maybe because your connection dropped, the AI plays for you after about 45 seconds. Nothing is taken then, and you're welcome back for the next game. Nobody gets thrown out of a running game for any other reason.",
        "Whoever ends the game for everyone loses their stake. Everyone still playing gets their full stake back and nobody wins anything. With just two people, the other one wins. If the host's phone is gone for about a minute mid-game, that counts as ending it too.",
      ),
    );
  const titles = new Set(sections.map((s) => s.title));
  // `sh.four=0` → `four`
  const tags = new Map(ruleTags(r, g).map((t) => [t.replace(/^\w+\.|=.*$/g, ''), t]));
  return {
    game: g,
    atTable,
    sonder: deviationNotes(r, g).map(({ rule, ...n }) => ({
      ...n,
      // Falling back to the intro is only a safety net, the unit test wants its own section for every rule
      section: (HOME[rule] ?? []).find((t) => titles.has(t)) ?? sections[0]!.title,
      key: tags.get(rule),
    })),
    glance: { title: `${legendTitle(g)} at a glance`, rows: glanceRows(g, r) },
    sections,
  };
}

/**
 * Sections that explain a house rule, per key from deviationNotes. The first one that exists with these rules is
 * the jump target (W30). The keys are unique across all games.
 */
const HOME: Record<string, string[]> = {
  turnSecs: ['Time limit'],
  // Thirty-One
  lives: ['Lives and swimming'],
  feuer: ['Thirty-One and Fire', 'Thirty-One'],
  dealerChoice: ['How it goes'],
  knockFirst: ['Knocking'],
  knockDouble: ['Knocking'],
  oneSwim: ['Lives and swimming'],
  low21: ['Lives and swimming'],
  noPass: ['How it goes'],
  // Shithead, without its own section special cards explain the bomb
  two: ['Special cards'],
  three: ['Special cards', 'Flip sixes'],
  seven: ['Special cards'],
  ten: ['Special cards'],
  eight: ['Special cards', 'The 8'],
  nine: ['Special cards', 'What a roll is worth', 'The 9'],
  luck: ['How it goes'],
  four: ['Throw in 4s', 'Special cards'],
  // “More time” has the same key in Shithead and Sneak Peek
  slow: ['Throw in 4s', 'Snapping'],
  cut: ['Cutting in', 'Special cards'],
  deck5: ["What it's about"],
  // Durak
  transfer: ['Transfer'],
  show: ['Transfer'],
  near: ['Attacking and piling on'],
  five: ['Attacking and piling on'],
  deck: ['Dealing and trump'],
  six: ['Dealing and trump'],
  cheat: ['Cheating'],
  // Sneak Peek
  target: ['The end'],
  open: ['Your turn'],
  snap: ['Snapping'],
  kami: ['Scoring'],
  minus: ['House rules from Cambio', 'Card values'],
  king: ['House rules from Cambio', 'Powers'],
  steal: ['House rules from Cambio', 'Snapping'],
  guard: ['House rules from Cambio', 'Calling Peek'],
  rounds: ['The end', 'Scoring and the end', 'The end and scoring'],
  among: ['Powers'],
  fifth: ['Scoring'],
  // Yacht
  more: ['Extra Yachts'],
  force: ['Extra Yachts'],
  hundred: ['Extra Yachts'],
  call: ['House rules at this table', 'House rules'],
  order: ['House rules at this table', 'House rules'],
  short: ['Short game'],
  drop: ['Dice off the table'],
  save: ['House rules at this table', 'House rules'],
  served: ['House rules at this table', 'House rules'],
  low: ['House rules at this table', 'House rules'],
  // Shock, three and nine are listed with Shithead
  halves: ["What it's about"],
  jule: ['What a roll is worth'],
  doof: ['What a roll is worth'],
  hand: ['What a roll is worth'],
  ones: ['Your turn'],
  // Rummy, rounds is listed with Sneak Peek
  first40: ['Your first meld'],
  pure: ['Your first meld'],
  klopfen: ['Knocking'],
  late: ['Your turn'],
  around: ['Runs and sets'],
  // Last Card, eight and nine are listed with Shithead, rounds with Sneak Peek
  stack: ['The 7', 'Draw cards'],
  jack: ['The Jack'],
  ace: ['The Ace'],
  noplay: ['Your turn'],
  noend: ['The end and scoring'],
  // Greedy Guts
  goal: ['Who wins'],
  plain: ['The cards'],
  reihum: ['A round'],
  // Bunt
  swap: ['The 7 and the 0'],
  draw: ['Your turn'],
  wild: ['Clean sweep'],
  // Ding Dong Ditch
  hauls: ['Who wins'],
  // Ludo
  figs: ['The board'],
  zwang: ['Kicking out'],
  haus: ['Heading home'],
  tor: ['Kicking out'],
  sechs: ['Getting out'],
};

/** Overview rows from the legend entries, so their texts only live in legend.ts */
function glanceRows(g: GameKind, r: Rules): { label: string; text: string }[] {
  return legendItems(g, r).map(([label, title, text]) => ({ label, text: `**${title}** ${text}` }));
}

/** Time limit per game (src/game/clock.ts). */
function timeText(g: GameKind, r: Rules): string {
  const s = r.turnSecs;
  // Sneak Peek and Yacht: the AI plays the whole rest of the turn (playFor in src/net/clock.ts)
  const was = g === 'cabo' || g === 'pasch' || g === 'schocken' ? 'finishes your turn' : 'plays once for you';
  const weiter =
    "then you carry on as normal. If it runs out three times in a row, the AI keeps playing for you until you play yourself again, tap ready or tap “I'm back”.";
  const ki = `When time runs out, the AI ${was}, ${weiter}`;
  switch (g) {
    case 'durak':
    case 'schnautz':
      return `Every turn has ${s} seconds. ${ki} While cards are flying, the clock stops.`;
    case 'pasch':
      return `Every roll has ${s} seconds, in the first round ${paFirstSecs(s)}. The clock restarts after every roll, after the ${(r.pa ?? DEFAULT_RULES.pa).save ? 'last' : 'third'} you get half as long again to score. ${ki}`;
    case 'schocken':
      return `Every roll has ${s} seconds, then the clock starts over. ${ki} After the cups go up it waits until the lids are dealt.`;
    case 'romme':
      return `Every turn has ${s} seconds. When time runs out, unfinished melds go back to your hand. The AI then draws for you and discards a card, ${weiter}`;
    case 'maumau':
      return `Every turn has ${s} seconds, and you get ${MM_WISH_SECS} more to pick a suit. When time runs out, you automatically draw a card or the whole penalty. ${(r.mm ?? DEFAULT_RULES.mm).noplay ? '' : "If you've already drawn, you keep the card. "}Cards are never played for you. If you didn't pick a suit after a Jack, it's the one you have the most of. ${weiter[0].toUpperCase()}${weiter.slice(1)}`;
    case 'bunt':
      return `Every turn has ${s} seconds, and you get ${BU_PICK_SECS} more when there's something to pick. When time runs out, you automatically draw${(r.bu ?? DEFAULT_RULES.bu).draw ? ' until a card fits' : ' a card'} or the whole penalty. Cards are only played for you when Coins are on the line. If you didn't pick a color, it's the one you have the most of. ${weiter[0].toUpperCase()}${weiter.slice(1)}`;
    case 'gier':
      return `${(r.gi ?? DEFAULT_RULES.gi).reihum ? `Every turn has ${s} seconds` : `You have ${s} seconds for every card`}. When time runs out, you're full. If there's no number in front of you yet, you get a card instead. ${(r.gi ?? DEFAULT_RULES.gi).plain ? '' : "A started extra helping finishes by itself. If you didn't pick a victim, somebody else gets it at random. "}${weiter[0].toUpperCase()}${weiter.slice(1)}`;
    case 'glocke':
      return `Every turn has ${s} seconds. When time runs out, your card flips by itself. The bell is never rung for you. ${weiter[0].toUpperCase()}${weiter.slice(1)} There's no clock on the bell.`;
    case 'raus':
      return `Every roll and every move has ${s} seconds. When time runs out, the AI rolls or moves once for you. If that happens three times in a row on your first roll, it keeps playing until you play yourself again, tap ready or tap “I'm back”.`;
    case 'cabo':
      return `Every turn has ${s} seconds, the first look in each round ${s * 2}. Discard a card with a power and you get ${CB_POWER_SECS} seconds more. ${ki} The clock only starts once the cards from the turn before have landed.`;
    case 'shithead':
      return `Every turn has ${s} seconds, the swap round ${s * 2}. ${ki} While cards are flying${(r.sh ?? DEFAULT_RULES.sh).four ? ' or 4s are coming in' : ''}, the clock stops.`;
    default:
      return unreachable(g);
  }
}

/** Sections per game, `null` for sections that don't exist with these rules. */
type Secs = (RulesSection | null)[];

const LIKE: Partial<Record<GameKind, string>> = {
  gier: "If you know blackjack, you're in.",
  glocke: 'Eyes open, finger on the bell.',
  raus: 'Roll, run and bug everyone who gets in your way.',
};

function sectionsOf(g: GameKind, r: Rules): Secs {
  switch (g) {
    case 'shithead':
      return rulesSh(r.sh || DEFAULT_RULES.sh);
    case 'durak':
      return rulesDurak(r.dk ?? DEFAULT_RULES.dk);
    case 'schnautz':
      return rulesSchnautz(r);
    case 'cabo':
      return rulesCabo(r.cb ?? DEFAULT_RULES.cb);
    case 'pasch':
      return rulesPasch(r.pa ?? DEFAULT_RULES.pa);
    case 'schocken':
      return rulesSchocken(r);
    case 'romme':
      return rulesRomme(r);
    case 'maumau':
      return rulesMaumau(r);
    case 'bunt':
      return rulesBunt(r);
    case 'gier':
      return rulesGier(r);
    case 'glocke':
      return rulesGlocke(r);
    case 'raus':
      return rulesRaus(r);
    default:
      return unreachable(g);
  }
}

function rulesSh(R: ShRules): Secs {
  const sp: string[] = [];
  if (R.two) sp.push('The 2 is always playable. After it, anything goes again.');
  if (R.three) sp.push('The 3 is see-through. It is always playable and for the next person the card below it counts.');
  if (R.seven) sp.push('After a 7 the next person must play 7 or lower.');
  if (R.eight) sp.push('Every 8 makes someone else skip a turn, counted around the table without you.');
  if (R.nine)
    sp.push(
      'Every 9 reverses direction, from then on it goes the other way round. Two at once cancel each other out, with two people nothing happens. If the pile burns, nothing turns either.',
    );
  if (R.ten) sp.push('The 10 is always playable and burns the pile. Whoever plays it goes again right away.');
  sp.push(
    'Four of a kind in a row is a bomb and burns the pile too. Whoever plays the fourth goes again right away.' +
      (R.three ? ' A 3 in between breaks the run.' : ''),
  );
  // Only these three don't count for starting, 7 and 8 do (shAlways in src/game/shithead.ts)
  const free = [R.two && '2', R.three && '3', R.ten && '10'].filter((x): x is string => !!x);
  const two = R.deck5 ? SH_TWO_DECKS - 1 : SH_TWO_DECKS;
  return [
    sec(
      "What it's about",
      `Also known as Palace or Karma. Played with 52 cards, with two decks for ${two} or more people. Ace is high.`,
      'Get rid of all your cards. Whoever is last holding cards at the end is the Shithead and wears the ' +
        LOSER_MARK.shithead +
        ' until the next game of Shithead is over.',
    ),
    jsec(
      'Setup',
      'Setup',
      'Everyone gets three face-down cards, three face up on top and three in hand. Before the start you may swap cards in hand with your face-up table cards.',
    ),
    jsec(
      'Play',
      'How it goes',
      'Whoever holds the lowest card in hand starts. ' +
        (free.length ? `${listJoin(free)} ${free.length > 1 ? "don't" : "doesn't"} count for this. ` : '') +
        'If several hold the same card, priority moves on one seat with every game.',
      'You play one or more cards of the same rank on the pile. They must be as high as or higher than the top card. Then you draw back up to three cards in hand while the draw pile lasts.',
      "If you can't or won't play, you pick up the whole pile and your turn is over.",
      ...(R.luck
        ? [
            "Or you try your luck. While the draw pile lasts, you may play its top card blind instead of a card from your hand. If it fits, it counts as played. If it doesn't, you pick up the pile along with it.",
          ]
        : []),
    ),
    sec(
      'Table cards',
      "Once the draw pile and your hand are empty, you play your face-up table cards. Then come the face-down ones, blind and one at a time. If the flipped card doesn't fit, you pick up the pile along with it.",
    ),
    jsec('Specials', 'Special cards', ...sp),
    R.four
      ? jsec(
          '4s',
          'Throw in 4s',
          `Whenever a new pile starts, so at the start, ${R.ten ? 'after a 10, ' : ''}after a bomb and after a pickup, everyone may throw in the 4s from their hand by button (with an empty hand, the face-up ones from the table), even whoever is up. The order stays the same.`,
          'Whoever is up waits at most ' +
            Math.round(shWinMs({ sh: R }) / 1000) +
            ' seconds and may throw in during that time too. Then they play as normal, their first card closes the window. Throwing in is optional, you can also just play your 4 on your own turn. Whoever throws in the fourth 4 makes a bomb and is up.',
        )
      : null,
    R.cut
      ? sec(
          'Cutting in',
          "If you hold the cards missing for four of a kind on top of the pile, you may throw them in as a bomb any time, even when it's not your turn. Face-up table cards only count once your hand is empty. The pile burns and you go next. First to press wins the race.",
        )
      : null,
    sec(
      'Betting',
      "Once you're out, you bet once per game on who becomes the Shithead. A hit scores as many points as there were people still in the race when you bet, minus one. So betting early pays off. Points show up on the leaderboard.",
    ),
    sec(
      'Rematch',
      'The Shithead can challenge the winner to a rematch from the result sheet. That counts as ready, the winner has been challenged. In the next game, whoever finishes higher wins the duel.',
    ),
  ];
}

/** Lowest card per Durak deck */
const DK_FROM: Readonly<Record<number, number>> = { 24: 9, 36: 6, 52: 2 };

function rulesDurak(R: DkRules): Secs {
  const small = DK_FULL_DECK - 1;
  return [
    sec(
      "What it's about",
      'Durak is Russian for fool. Nobody wants that title. ' +
        (R.deck
          ? ''
          : `Up to ${small} people play with 36 cards from 6 to Ace, ${DK_FULL_DECK} or more with all 52. `) +
        'Ace is high.',
      'Get rid of all your cards. Whoever runs out first takes the crown. If two run out first at the same time, there is no crown and the old one is gone too. Whoever is last holding cards is the Durak.',
    ),
    jsec(
      'Setup',
      'Dealing and trump',
      `Everyone gets ${DK_HAND} cards. The bottom card of the deck lies face up underneath. Its suit is trump for the whole game, it gets drawn last.`,
      `If ${R.deck === 24 ? 4 : small} people play with ${R.deck === 24 ? 24 : 36} cards, no deck is left. Then the last card dealt shows trump and stays in hand.`,
      ...(R.deck
        ? [
            `This table uses the deck with ${R.deck} cards from ${DK_FROM[R.deck]} to Ace. If that's not enough for ${DK_HAND} cards each, you take the next bigger one.`,
          ]
        : []),
      ...(R.six
        ? [
            "Whoever holds the lowest trump of the deck may swap it for the face-up card under the deck any time, even when it's not their turn. Just tap the deck. Once the deck is empty, that's over.",
          ]
        : []),
    ),
    jsec(
      'Attack',
      'Attacking and piling on',
      'The attacker plays one card or several of the same rank in front of the defender. While the attack is on, ' +
        (R.near ? 'only the two people next to the defender' : 'everyone except the defender') +
        ' may pile on. Only ranks already on the table are allowed, attacked or beaten.',
      "If you don't want to pile on anymore, you pass. Once you've passed, you can only pile on again when a defense brings a new rank to the table or the defender picks up. If they beat with a rank already there, the pass stands.",
      `An attack holds at most ${DK_MAX_ATTACK} cards and never more than the defender held ${R.transfer ? 'when the attack reached them' : 'at the start'}.`,
      ...(R.five ? [`Until the first Bito of the game, only ${DK_FIRST_MAX} cards fit in.`] : []),
      ...(R.near && R.transfer
        ? ['After a transfer, the neighbors of whoever defends then are the ones who count.']
        : []),
    ),
    jsec(
      'Defend',
      'Defending and picking up',
      'The defender beats each attack card one by one, with a higher card of the same suit or with a trump. Only a higher trump beats a trump.',
      "If you can't or won't beat, you pick everything up. The others may still pile on, and you scoop that up as well.",
    ),
    sec(
      'Bito and drawing',
      'Once everything is beaten, the attack is fended off as soon as everyone else passes or no more cards fit in. That is called Bito. The cards go to the Bito pile and are out of the game, the defender attacks next. Whoever picked up sits out, then the person after them attacks.',
      `Then everyone draws back up to ${DK_HAND} cards while the deck lasts. Attacker first, then the others in turn, the defender last.`,
    ),
    R.transfer
      ? sec(
          'Transfer',
          'While nothing is beaten yet, the defender may transfer by laying down one or more cards of the same rank. Then the next person has to defend it all. They need at least as many cards as are then on the table.',
          'They may transfer again too. Drawing starts with the attacker as always, whoever defends in the end draws last.',
          ...(R.show
            ? [
                'If you hold the trump of the same rank, showing it is enough. It stays in your hand and the attack moves on. Each trump can do that only once per attack. You may still lay it down, for example to go out.',
              ]
            : []),
        )
      : sec(
          'Transfer',
          'Transfer is a switch in the settings and normally off. When on, the defender may transfer with the same rank before beating any card. Then the next person has to defend it all.',
        ),
    ...(R.cheat
      ? [
          sec(
            'Cheating',
            "When piling on and when beating, you may also play a card that doesn't fit. Tap it twice or drag it onto the table. Opening an attack and transferring stay honest.",
            "If a card looks fishy, tap it on the table. If you're right, it goes back to the hand it came from. Whoever piled it on can't add any more cards in this attack. Whoever beat a card with it has to pick up.",
            "If you're wrong, nobody believes you for the rest of this attack and you can't pile on anymore either. Before an attack leaves the table it always stays for a moment, so everyone gets one last look.",
            "The AI never cheats, but it's watching.",
            'No cheating when coins are at stake.',
          ),
        ]
      : []),
    sec(
      'Who starts',
      "In the first game, whoever holds the lowest trump attacks. If nobody has one, it's random. After that the Durak of the last game gets attacked first, by the person to their right. Serves them right.",
    ),
    jsec(
      'End',
      'The end',
      'Once the deck is empty, whoever has no cards left is done. Whoever is last holding cards is the Durak and wears the ' +
        LOSER_MARK.durak +
        ' until the next game of Durak is over. If they pick up an unbeaten 6 in the last attack, a necktie comes with it, for several, epaulettes (only with 36 cards).',
      "If the last ones run out of cards at the same time, it's a draw. Then there is no Durak and in the next game the lowest trump starts again.",
    ),
    sec(
      'Betting',
      "Once you're out, you bet once per game on who becomes the Durak. A hit scores as many points as there were people still in the race when you bet, minus one. So betting early pays off. Points show up on the leaderboard.",
    ),
    sec(
      'Rematch',
      'The Durak can challenge the winner to a rematch from the result sheet. That counts as ready, the winner has been challenged. In the next game, whoever finishes higher wins the duel.',
    ),
  ];
}

/** House rules from Cambio (2.13), only those switched on */
function cambio(R: CbRules): RulesSection | null {
  const ps = [
    R.minus && 'The red King counts −1 instead of 0. Call Peek correctly while under 0 and you keep the minus points.',
    R.king &&
      "Discard a black King from the deck and you may 👑 look at one of yours and one of someone else's. Then you swap them or keep them.",
    R.steal &&
      (R.snap
        ? "You may also snap other people's cards. If it fits, you put one of your own cards in its place. Get it wrong and everyone knows that card and you take a penalty card."
        : 'Snapping others is on, but only works once Snap is on too.'),
    R.guard &&
      'Once someone has called Peek, nobody swaps or snaps with that person anymore.' +
        (R.snap ? " They don't get to snap anymore either." : '') +
        ` Spying with a 9 or 10 still works${R.king ? ", the black King doesn't" : ''}.`,
  ].filter((x): x is string => !!x);
  return ps.length ? jsec('Cambio', 'House rules from Cambio', ...ps) : null;
}

function rulesCabo(R: CbRules): Secs {
  const targets = CB_TARGETS.join(' or ');
  return [
    sec(
      "What it's about",
      `A game for good memories and poker faces. Played with 52 cards, with two decks for ${CB_TWO_DECKS} or more people.`,
      'Collect as few points as possible. Your cards lie face down in front of you and you almost never see them. Remember what lies where and you get rid of the expensive ones.',
    ),
    sec(
      'Card values',
      'Ace counts 1, 2 to 10 count what they show. Jack counts 11, Queen 12, the black King 13.',
      R.minus
        ? "The red King counts −1 at this table and is the best card in the game. If you've got one, don't give it away."
        : "The red King counts 0 and is the best card in the game. If you've got one, don't give it away.",
    ),
    jsec(
      'Setup',
      'Setup',
      `Everyone gets ${CB_HAND} face-down cards in a row, one card lies face up on the discard pile. At the start of each round you pick two of your cards and look at them.`,
      "They're only shown for a few seconds, after that you have to remember them. No taking notes.",
    ),
    jsec(
      'Turn',
      'Your turn',
      'You draw from the deck or take the top card of the discard pile. You swap that card for one of yours, the old one goes face up on the discard pile. A card from the discard pile has to be swapped in, ' +
        (R.open
          ? 'it then lies face up in front of you.'
          : 'at this table it then lies face down in front of you. Everyone saw it anyway.'),
      "You may also swap several cards of the same value for the new one at once. Then fewer cards lie in front of you. If they aren't all the same value, they stay face up, the new card goes on the discard pile and you take a penalty card.",
      'A card from the deck may go straight back on the discard pile. If it has a power, you may use it.',
    ),
    jsec(
      'Powers',
      'Powers',
      'With a 7 or 8 you may 👁️ look. You look at one of your own cards.',
      "With a 9 or 10 you may 🔍 spy. You look at someone else's card.",
      "With a Jack or Queen you get a 🔀 blind swap. You swap one of your cards for someone else's, neither gets looked at. If you knew your card, you now know what lies over there. " +
        (R.open ? 'A face-up card stays face up.' : 'A face-up card arrives face down too.'),
      ...(R.among
        ? [
            'At this table a blind swap may also trade the cards of two other people while yours stay put. You never swap two cards of the same person.',
          ]
        : []),
      'This only works with cards you draw from the deck and discard right away. You may also let the power go.',
    ),
    sec(
      'Calling Peek',
      'Think you have the least? Call Peek instead of drawing. Everyone else gets exactly one more turn, then cards are revealed.',
      'If the deck runs out first, the round is over at once, with or without a Peek.',
    ),
    jsec(
      'Scoring',
      'Scoring',
      `At the end your cards are added up. Call Peek with the least and you get 0 points${R.minus ? ', a total below 0 stays' : ''}. A tie is enough. If someone has less, you get your own total plus ${CB_PENALTY} penalty points on top. Big mouth, big penalty.`,
      R.kami
        ? `If someone holds exactly two Queens and two black Kings and nothing else, that's Kamikaze. Everyone else gets ${CB_KAMI} points, that person 0. It beats any Peek call.`
        : 'Kamikaze is off at this table, two Queens and two black Kings count as normal.',
      ...(R.fifth
        ? [
            `Call wrong and you start the next round with ${CB_HAND + 1} cards instead of ${CB_HAND}. You still only look at two. If someone else has Kamikaze, there's no extra card.`,
          ]
        : []),
      ...(R.target >= CB_RESET_AT && !R.rounds
        ? [
            `Land on exactly ${CB_RESET_AT} points and you drop back to ${CB_RESET_TO}. That works once per game for each person.`,
          ]
        : []),
    ),
    sec(
      'Next round',
      `Once everyone is ready or ${Math.round(AUTO_NEXT_MS / 1000)} seconds are up, it goes on by itself. In the first round it's random who starts. After that, whoever scored the fewest points last round starts.`,
    ),
    sec(
      'The end',
      (R.rounds
        ? `After ${CB_ROUNDS} rounds the game is over, there are no target points at this table.`
        : `Once someone goes over ${R.target} points, the game is over.`) +
        ` Whoever has the fewest points then wins and becomes Peek King. The crown stays until someone else wins a game of Sneak Peek.`,
      `On a tie the last round decides. If that's a tie too, there is no winner and the crown stays where it is.${R.rounds ? '' : ` The host sets the target points (${targets}) before the start.`}`,
    ),
    R.snap
      ? sec(
          'Snapping',
          "If there's a card on top of the discard pile and you have one of the same value, you may throw it on, even when it's not your turn. Then one card less lies in front of you. If you've just drawn, finish your turn first.",
          "Drag your card onto the discard pile or tap ⚡ Snap first and then the card. When it's not your turn, you can also hold it in the browser until the ring is full. A short tap alone never snaps.",
          R.slow
            ? `If someone has covered the card, your snap still counts for ${CB_SNAP_SLOW_MS / 1000} seconds. Your card then lands right on the one it matches.`
            : `If someone has only just covered the card, your snap still counts for ${CB_SNAP_GRACE_MS === 1000 ? 'one second' : `${CB_SNAP_GRACE_MS / 1000} seconds`}. Your card then lands right on the one you saw.`,
          'Get it wrong and your card stays face up and you take a penalty card. So think first, then snap.',
        )
      : sec(
          'Snapping',
          'Snapping is a switch in the settings and normally off. When on, anyone may throw a card of the same value as the top discard on it any time, even out of turn. Getting it wrong costs a penalty card.',
        ),
    cambio(R),
    sec(
      'The AI',
      "The AI doesn't cheat and forgets things too. The longer it hasn't seen a card, the likelier it forgets it. Sometimes it even remembers the wrong value. Just like you after midnight." +
        (R.snap ? ' When snapping it needs a moment and misses a card now and then.' : ''),
    ),
    sec(
      'Rematch',
      'Whoever has the most points at the end can challenge the Peek King to a rematch from the result sheet. That counts as ready, the king has been challenged. In the next game, whoever finishes higher wins the duel.',
    ),
  ];
}

function rulesSchnautz(r: Rules): Secs {
  return [
    sec(
      "What it's about",
      'Also known as Scat, Blitz or Schwimmen.',
      'Everyone has three cards. Only cards of the same suit count, the highest in one suit is 31. Whoever has the least at the end of a round loses a life.',
    ),
    jsec(
      'Values',
      'Card values',
      'Ace counts 11. King, Queen, Jack and Ten count 10. Nine, Eight and Seven count what they show.',
      'Three of a kind (like three Jacks) counts 30.5.' + (r.feuer ? ' Three Aces are Fire and count 33.' : ''),
    ),
    jsec(
      'Play',
      'How it goes',
      r.dealerChoice
        ? 'The dealer gets a second hand. After a look at the first hand, the dealer decides to keep it or take the second one blind. The other hand goes face up in the middle.'
        : 'Everyone gets three cards, three more lie face up in the middle.',
      'Whoever lost the last round starts, in the next game too. At the very beginning it is random. The dealer is always the person sitting before them.',
      r.noPass
        ? 'Whoever is up swaps one card with the middle, swaps all three or knocks. There is no passing at this table, so after a knock everyone still has to swap once more.'
        : 'Whoever is up swaps one card with the middle, swaps all three, passes or knocks. If everyone passes in a row, three new cards come into the middle.',
    ),
    jsec(
      'Knock',
      'Knocking',
      'Happy with your hand? Knock. Everyone else gets exactly one more turn. Then cards are revealed.' +
        (r.knockFirst ? '' : " You can't knock until everyone's had a turn.") +
        (r.knockDouble
          ? ` Knock and ${r.low21 ? 'have to pay yourself' : 'end up with the least'}, and you lose two lives. With only one life left, you are out at once.` +
            (r.feuer ? ' With Fire it is only one.' : '')
          : ''),
    ),
    sec(
      'Thirty-One' + (r.feuer ? ' and Fire' : ''),
      'Whoever has 31 in hand reveals at once and the round is over. The game spots it automatically.' +
        (r.dealerChoice ? ' If the dealer gets a second hand, cards are only revealed after they choose.' : '') +
        (r.feuer ? ' With Fire, everyone else loses a life.' : ''),
    ),
    jsec(
      'End',
      'Lives and swimming',
      'Everyone starts with ' +
        (num(r.lives) === 1 ? '1 life' : `${num(r.lives)} lives`) +
        '. ' +
        (r.oneSwim
          ? 'Only the first to run out of lives swims and keeps playing. If it hits several in the same round, they all swim together. After that, losing your last life means you are out at once.'
          : 'Lose your last one and you swim, but you keep playing.') +
        ' Lose again while swimming and you are out. Last one standing wins.',
      r.low21
        ? 'Everyone with 20 or less loses a life, plus everyone with the lowest value above that. The best hand at the table never pays and if everyone has the same, nobody loses.' +
            (r.feuer ? ' With Fire, only the Fire counts.' : '')
        : 'If everyone has the same, nobody loses. On a tie at the bottom, everyone with the lowest value loses.',
    ),
    sec(
      'Rematch',
      'Whoever got knocked out in the last round can challenge the winner to a rematch from the result sheet. That counts as ready, the winner has been challenged. In the next game, whoever lasts longer wins the duel.',
    ),
  ];
}

/** Small numbers as words, "up to three times" instead of "up to 3 times" */
const word = (n: number): string => ['zero', 'one', 'two', 'three', 'four', 'five', 'six'][n] ?? String(n);

function rulesPasch(R: PaRules): Secs {
  const fx = (f: keyof typeof PA_FIXED): number => PA_FIXED[f] ?? 0;
  const fields = R.short ? PA_SHORT.length : PA_FIELDS.length;
  const more = !R.short && R.more;
  const extra = R.hundred ? PA_EXTRA_BIG : PA_EXTRA;
  // House rules that apply at this table
  const house: string[] = [];
  if (R.call)
    house.push(
      "With “Call it” you call a box after the first roll before rolling on. Everyone sees the call and you may only score there. If you score right after the first roll, you don't need to call. Tapping a box scores it, calling goes through the “Call” button.",
    );
  if (R.order)
    house.push(
      'Top to bottom means the boxes come in order, first Ones, then Twos and so on. You always score in the topmost open box.',
    );
  if (more && R.hundred) house.push(`Every extra Yacht gives ${PA_EXTRA_BIG} instead of ${PA_EXTRA} points on top.`);
  if (more && R.force)
    house.push(
      'With Forced joker an extra Yacht must go into its matching upper box first. Only once that is full may it go down below.' +
        (R.call ? ' You may also only call what you could score.' : ''),
    );
  if (R.save)
    house.push(
      `With “Save rolls” every roll you don't need stays yours. Score right after the first one and you have ${PA_ROLLS - 1} more next time. Save as many as you like, whatever is left after the game is gone.`,
    );
  if (R.served && !R.short)
    house.push(
      `Served means the combination is there right after the first roll. Four of a kind, Full house, the straights and Yacht then give ${PA_SERVED} points more, right in the box. A joker that counts as a full house or straight gets nothing extra.`,
    );
  if (R.low)
    house.push(
      'Everything is upside down here, the fewest points win. Bonus and extra Yachts count as always and hurt. The lowest sum wins the roll-off too, only the opening roll still goes to the highest.',
    );
  return [
    sec(
      "What it's about",
      `${word(PA_DICE)[0].toUpperCase()}${word(PA_DICE).slice(1)} dice, ${word(PA_ROLLS)} rolls, one scorecard.`,
      `Everyone has a scorecard with ${fields} boxes. Whoever is up rolls and then fills exactly one open box. After ${fields} rounds all scorecards are full, then whoever has the ${R.low ? 'fewest' : 'most'} points wins.`,
    ),
    jsec(
      'Opening',
      'Opening roll',
      `Before it starts, everyone rolls all ${word(PA_DICE)} dice once. Whoever has the highest roll starts, then it goes round in turn. If several tie for the lead, only they roll again.`,
    ),
    jsec(
      'Turn',
      'Your turn',
      `You roll ${word(PA_DICE)} dice, up to ${word(PA_ROLLS)} times${R.save ? ', more with saved rolls' : ''}. After each roll you tap the dice you want to keep. The rest roll again next time. Kept dice can be released again before that.`,
      "You may score after any roll, you don't have to use all rolls. If the roll fits nowhere, you scratch a box for 0 points. " +
        (R.low ? "That's exactly what you want at this table." : "It hurts, but that's the game."),
    ),
    jsec(
      'Boxes',
      'The boxes',
      'Up top are Ones to Sixes. There the sum of the matching dice counts, so three Fours give 12.',
      R.short
        ? 'This table plays the short game. Down below there is only Chance, it always counts the sum of all dice.'
        : `Down below, Three of a kind and Four of a kind count the sum of all dice when at least three or four match. A full house (three the same and two others the same) gives ${fx('full')}, the small straight (four in a row) ${fx('small')} and the large straight (five in a row) ${fx('large')}. Five of the same are a Yacht and give ${fx('pasch')}. Chance always counts the sum of all dice.`,
    ),
    sec(
      'Bonus',
      `Score at least ${PA_BONUS_AT} points up top and you get a ${PA_BONUS}-point bonus on top. ${R.low ? 'At this table you would rather not.' : 'Three of each kind does it.'}`,
    ),
    R.short
      ? null
      : more
        ? sec(
            'Extra Yachts',
            `Once Yacht has ${fx('pasch')}${R.served ? ` or ${fx('pasch') + PA_SERVED}` : ''}, every extra Yacht gives ${extra} points on top. ` +
              // Top to bottom: after the Yacht box only Chance is still open
              (R.order
                ? 'As you score from top to bottom, only Chance is still open by then, it counts all dice there.'
                : R.force
                  ? "It's also a joker. It must go into its matching upper box first, so five Sixes go to Sixes. Once that is full, it may go into any open lower box and counts in full there, even as a full house or straight."
                  : "It's also a joker. You score it freely, either in its matching upper box (five Sixes to Sixes) or in any open lower box. There it counts in full, even as a full house or straight.") +
              (R.order ? '' : ' If both are full, you scratch an upper box.'),
            'If Yacht has a 0, there are no bonus points and no joker.',
          )
        : sec(
            'Extra Yachts',
            'Extra Yachts are off at this table. A second Yacht counts like any other roll, no bonus points and no joker.',
          ),
    house.length
      ? sec('House rules at this table', ...house)
      : sec(
          'House rules',
          'The host can switch on house rules before the start, like “Call it” or “Top to bottom”. Whatever applies then shows up here.',
        ),
    sec(
      'Short game',
      R.short
        ? `Only Ones to Sixes and Chance are played, so ${PA_SHORT.length} rounds instead of ${PA_FIELDS.length}. The upper bonus still applies, there are no extra Yachts.`
        : `For big groups the host can switch on the short game before the start. Then there are only Ones to Sixes and Chance, so ${PA_SHORT.length} instead of ${PA_FIELDS.length} rounds.`,
    ),
    R.drop
      ? sec(
          'Dice off the table',
          'Now and then a die rolls over the edge and gets rerolled, just like at a real table. That is only for show, the host decides the dice as always.',
        )
      : sec('Dice off the table', 'No dice fall off this table, they all stay put.'),
    jsec(
      'End',
      'The end and roll-off',
      `Once all scorecards are full, the boxes plus bonus are added up. Whoever has the ${R.low ? 'fewest' : 'most'} points wins the game and gets the crown 👑.`,
      `If several tie for the lead, there's a roll-off. Everyone with the ${R.low ? 'lowest' : 'top'} score rolls ${word(PA_DICE)} dice in turn, the ${R.low ? 'lower' : 'higher'} sum wins. If that ties too, only those who tie for first again keep rolling. Whoever drops out earlier ranks lower.`,
    ),
    sec('The AI', "The AI doesn't cheat. It sees the same dice and scorecards as you and has no extra luck."),
    sec(
      'Rematch',
      `Whoever has the ${R.low ? 'most' : 'fewest'} points at the end can challenge the winner to a rematch from the result sheet. That counts as ready, the winner has been challenged. In the next game, whoever finishes higher wins the duel.`,
    ),
  ];
}

/** Rolls from top to bottom with their lids, the same rows for the legend are in legend.ts */
function rulesSchocken(r: Rules): Secs {
  const R = r.sc ?? DEFAULT_RULES.sc;
  const N = SC_NAME;
  const title = LOSER_NAME.schocken;
  const one = R.halves === 1 && !r.stake;
  const alle = `all ${SC_CAPS}`;
  const general = `**${N.general}** 6-6-6 to 2-2-2, in one roll, 3 lids.`;
  const doof = `**${N.doof}** 1-1-2, 2 lids.`;
  const werte = [
    `**${N.aus}** 1-1-1, ${alle} lids.`,
    R.nine && `**${N.nine}** 1-2-2, in one roll, 9 lids.`,
    R.jule && `**${N.jule}** 1-2-4, in one roll, 7 lids.`,
    `**${N.schock(6)} to ${N.schock(3)}**, two ones and that number, 6 to 3 lids.`,
    ...(R.doof ? [doof, general] : [general, doof]),
    `**${N.street}** 4-5-6 to 1-2-3, in one roll, 2 lids.`,
    `**${N.plain}**, highest die counts first, 1 lid.`,
  ].filter((x): x is string => !!x);
  return [
    sec(
      "What it's about",
      `Three dice, one cup, ${SC_CAPS} lids. Nobody wants the lids. If you end up with ${alle}, you lose the half.`,
      one
        ? 'You play one half. Lose it and you lose the game.'
        : 'You play two halves, each with everyone. If two different people lose one each, only they play the final. Lose both and you lose the whole game right away.' +
            (R.halves || r.stake ? '' : ` With ${SC_AUTO_ONE} or more people it is just one half.`),
    ),
    jsec(
      'Opening',
      'Opening roll',
      'Everyone rolls once, the lowest roll starts. If several people tie for lowest, only they roll again. No lids for this one yet.',
    ),
    jsec(
      'Turn',
      'Your turn',
      'Whoever starts the round rolls one to three times. That is also the limit for everyone else.',
      (R.ones
        ? 'After each roll you may set ones aside, everything else goes back in the cup. '
        : 'After each roll you may set dice aside. ') +
        'They are locked in with your next roll, until then you can take them back. Happy with your roll? Let it stand.',
      'Your last allowed roll stays under the cup, even for you. If you stop earlier, your dice are open for all to see.',
    ),
    sec(
      'Flip sixes',
      'You may flip two sixes from one roll into a single one. The other six goes back in the cup and you have to roll again. After your last roll this is no longer possible. ' +
        (R.three
          ? 'Three sixes make two ones.'
          : 'Three sixes also make only a single one, ' +
            (R.ones ? 'the others go back in the cup.' : 'the third may stay.')),
    ),
    jsec(
      'Values',
      'What a roll is worth',
      'From top to bottom, followed by the lids.',
      ...werte,
      `“In one roll” means all three dice land together and none is locked in. That still works on your second or third try. Otherwise the same roll only counts as “${N.plain}.”`,
      'If two rolls are equal, the one with fewer tries ranks higher, then the earlier one.' +
        (R.hand ? ` A ${N.aus} in one roll always beats a collected one.` : ''),
    ),
    jsec(
      'Lids',
      'Lifting and lids',
      'Once everyone has rolled, the cups go up one after another. The lowest roll gets as many lids as the highest is worth. They come from the middle. If there are not enough, you only get the rest. If the middle is empty, the highest roll hands over its own lids, at most all it has.',
      'Once the middle is empty, you are safe without lids and get to watch the others. Whoever got lids last starts the next round' +
        (one ? '.' : ', whoever lost the last half starts the next one.'),
      `With a ${N.aus}, the lowest roll gets ${alle} lids at once, including the ones already dealt. That ends the half.`,
    ),
    jsec(
      'End',
      'The end',
      `Whoever loses is the ${title}. ` +
        (one
          ? 'Among everyone else, whoever took the fewest lids wins. Lids you gave away again still count.'
          : 'The person who lost the other half comes right before them. Among everyone else, whoever took the fewest lids in the game wins. Lids you gave away again still count.'),
      "If it's a tie, whoever had the highest roll more often wins, then the best single roll. If that is equal too, they share the place and the crown stays where it is.",
    ),
    sec('The AI', "The AI doesn't cheat. It knows as little about what is under a cup as you do."),
    sec(
      'Rematch',
      'Whoever loses can challenge the winner to a rematch from the result sheet. That counts as ready, the winner has been challenged. In the next game the duel goes to whoever finishes higher.',
    ),
  ];
}

/** Rummy: where a setting changes something, the other version is in the same paragraph */
function rulesRomme(r: Rules): Secs {
  const R = r.ro ?? DEFAULT_RULES.ro;
  const title = LOSER_NAME.romme;
  const m = R.first40 ? 40 : 30;
  return [
    sec(
      "What it's about",
      'Get rid of your cards before anyone else does. You do that by laying them down as runs and sets. Whatever is left in your hand at the end counts against you. Fewest points win.',
      'You play with two decks and 6 jokers, 110 cards in all.',
    ),
    sec(
      'Setup',
      'Everyone gets 13 cards. One card lies face up on the discard pile, the rest is the deck.',
      'Arrange your hand any way you like. Two buttons sort it by runs or by sets. Nobody else sees that.',
    ),
    jsec(
      'Turn',
      'Your turn',
      "First you draw a card, from the deck or the top one from the discard pile. Then you may lay down and add as much as you want. At the end you discard one card. You can't discard the card you just took from the discard pile, unless it's your last one.",
      ...(R.late ? ["You may only take from the discard pile once you've laid down."] : []),
      'Until you discard, you can take back and rebuild anything from this turn. After that it stays put.',
    ),
    jsec(
      'Melds',
      'Runs and sets',
      'A run is at least three cards of one suit in a row, like the 5, 6 and 7 of Hearts. The Ace goes before the 2 or after the King. ' +
        (R.around
          ? 'At this table a run may continue past the Ace, so King, Ace and 2 work too.'
          : "King, Ace and 2 in one run don't work."),
      'A set is three or four cards of the same rank, each suit at most once.',
    ),
    jsec(
      'First meld',
      'Your first meld',
      `Your first melds have to be worth at least ${m} points together, all in the same turn. Jack, Queen, King and 10 are worth 10 each, other numbers their value. The Ace is worth 11, or just 1 in a run before the 2. ` +
        (R.pure ? 'No jokers allowed the first time.' : 'A joker is worth as much as the card it stands for.'),
    ),
    sec(
      'Adding cards',
      "Once you've laid down, you may add cards to any meld on the table, even other people's. That already works in the same turn.",
    ),
    jsec(
      'Jokers',
      'Jokers',
      'A joker stands for any card. In every meld jokers are outnumbered and never sit next to each other.',
      "If you've laid down and hold the card a joker stands for, you can swap it in. The joker has to go back down in the same turn. In a set this only works if all four suits are there afterwards.",
    ),
    sec(
      'Going out',
      "Get rid of all your cards and you go out, which ends the round. The last card is always discarded. That's the only time it may be a joker.",
      `If you haven't laid anything down before and get rid of everything in a single turn, that's a Hand Rummy. You don't need ${m} points for it. It gives no extra points either, just some very long faces.`,
      'If the deck is empty, the discard pile is shuffled once. If it runs out again, the round ends even if nobody goes out.',
    ),
    jsec(
      'The end',
      'Scoring and the end',
      "What's left in your hand counts. Jokers cost 20, Aces 11, face cards and the 10 are 10 each, other numbers their value. Whoever goes out gets 0.",
      (R.rounds > 1
        ? `After ${num(R.rounds)} rounds the game is over. Whoever has the fewest points in total`
        : 'Whoever has the fewest points') + ` wins and gets the crown 👑. Whoever has the most is the ${title}.`,
      ...(R.rounds > 1
        ? [
            "Whoever has the most points in a round gets a mule dropping 🟤 at their seat, and in a tie everyone who has the most does. If everyone has the same, nobody gets one. It doesn't cost any points, just dignity.",
          ]
        : []),
      "If it's a tie, they share the place. If several people tie for first, the crown stays where it is.",
    ),
    R.klopfen
      ? jsec(
          'Knocking',
          'Knocking',
          "Want the top discard even though it's not your turn? Knock. Whoever's turn it is goes first. If they draw from the deck instead, you get the card plus a penalty card. If several people knock, the first one gets it.",
        )
      : null,
    sec('The AI', "The AI doesn't cheat. It only sees its own cards and what's face up on the table."),
    sec(
      'Rematch',
      'Whoever has the most points at the end can challenge the winner to a rematch from the result sheet. That counts as ready, the winner has been challenged. In the next game, whoever finishes higher wins the duel.',
    ),
  ];
}

/** Last Card: where a setting changes something, the other version is in the same paragraph */
function rulesMaumau(r: Rules): Secs {
  const R = r.mm ?? DEFAULT_RULES.mm;
  const title = LOSER_NAME.maumau;
  return [
    sec(
      "What it's about",
      "Get rid of your cards before anyone else does. You play one card after another onto the discard pile, always matching the top one. And when you're down to one, call “Last card”!",
      `With up to ${num(MM_TWO_DECKS - 1)} people you play with 32 cards, from 7 to Ace. With ${num(MM_TWO_DECKS)} or more there are twice as many, so you'll meet every card twice.`,
    ),
    sec(
      'Setup',
      `Everyone gets ${num(MM_HAND)} cards. One card lies face up on the discard pile, the rest is the deck. ` +
        (R.nine || R.ace
          ? 'The first card is never one that does something.'
          : 'The first card is never a 7, an 8 or a Jack.'),
      'Chance decides who starts' + (R.rounds > 1 ? ', after that everyone takes a turn at starting.' : '.'),
    ),
    jsec(
      'Turn',
      'Your turn',
      'Play a card that matches the top one in suit or rank. So any Heart or any 9 goes on the 9 of Hearts.',
      "If you can't or don't want to, draw a card from the deck. " +
        (R.noplay
          ? 'That ends your turn, even if it fits.'
          : 'If it fits, you may play it right away. Otherwise your turn is over.'),
    ),
    jsec(
      '7',
      'The 7',
      ...(R.stack
        ? [
            "After a 7, the next person draws two cards. If they have a 7 themselves, they may play it on top and the penalty moves on, so it's four, six or even more. Nothing else works, not even a Jack.",
            "Whoever draws doesn't play anything that turn. After that the penalty is gone.",
          ]
        : [
            "After a 7, the next person draws two cards and doesn't play anything that turn. There's no passing it on at this table.",
          ]),
    ),
    jsec(
      '8',
      'The 8',
      R.eight
        ? 'After an 8, the next person sits out once. If you have an 8 yourself, you may play it on top. Then the person after you sits out.'
        : "After an 8, the next person sits out once. With two people it's your turn again right away.",
    ),
    jsec(
      'Jack',
      'The Jack',
      (R.jack ? 'A Jack fits on anything, even another Jack.' : 'A Jack fits on anything except another Jack.') +
        ' You call a suit, and sticking with the old one is fine. It counts until someone matches it.',
    ),
    R.nine ? sec('The 9', 'A 9 turns the direction around. With two people nothing happens.') : null,
    R.ace
      ? sec(
          'The Ace',
          'After an Ace you play another card right away. ' +
            (R.noplay
              ? 'If none fits, you draw one and your turn is over.'
              : 'If none fits, you draw one and may play it if it fits.') +
            " If the Ace is your last card, you draw another. You don't get away that easily.",
        )
      : null,
    jsec(
      'Last card',
      'Calling “Last card”',
      `When you play your second to last card, call “Last card”. On your turn you can do it in advance, as soon as you're down to two cards. Afterwards you have ${num(MM_MAU_MS / 1000)} more seconds.`,
      'Forget it and you get two penalty cards. Playing your last card without having called counts as forgetting too. The round then goes on, sadly with you in it.',
      'The “All gone!” with your very last card is called for you.',
    ),
    jsec(
      'The end',
      'The end and scoring',
      'Whoever runs out of cards wins the round on the spot. ' +
        (R.noend
          ? "7s, 8s and Jacks can't be the last card."
          : `Any card${R.ace ? ' except an Ace' : ''} may be the last one, whatever it does is ignored.`),
      "For everyone else, what's left in the hand counts. A Jack costs 20 points, an Ace 11, King, Queen and 10 are 10 each, the other numbers count as printed.",
      R.rounds > 1
        ? `After ${num(R.rounds)} rounds the game is over. Whoever has the fewest points in total wins and gets the crown 👑. Whoever has the most is the ${title}.`
        : `The winner gets the crown 👑. Behind that it goes by points, the fewer the better. Whoever has the most is the ${title}.`,
      (R.rounds > 1
        ? 'If points are tied, they share the place. If several people tie for first, the crown stays where it is.'
        : 'If points are tied, fewer cards win. If those are tied too, they share the place.') +
        ` If several people share last place, there's no ${title}.`,
    ),
    sec(
      'When the deck runs out',
      'The top card of the discard pile stays, the rest gets shuffled. That can happen any number of times.',
      `If nobody can play or draw any more, the round ends and you count. The same happens after ${num(MM_BRAKE)} turns each, ${num(MM_BRAKE_FEW)} with up to ${num(MM_TWO_DECKS - 1)} people and ${num(MM_BRAKE_TWO)} with two. That way nobody keeps drawing until breakfast.`,
    ),
    sec(
      'The AI',
      "The AI doesn't cheat. It only sees its own cards and what's face up on the table. And yes, it sometimes forgets to call, too.",
    ),
    sec(
      'Rematch',
      'Whoever has the most points at the end can challenge the winner to a rematch from the result sheet. That counts as ready, the winner has been challenged. In the next game, whoever finishes higher wins the duel.',
    ),
  ];
}

/** Zieh Vier (Kennung bunt) */
function rulesBunt(r: Rules): Secs {
  const R = r.bu ?? DEFAULT_RULES.bu;
  const title = LOSER_NAME.bunt;
  return [
    sec(
      "What it's about",
      "Get rid of your cards before anyone else does. You play one after another, always matching the top one. And when you're down to one, say it out loud!",
      `You play with ${R.wild ? '232 cards, two full sets,' : '108 cards'} in four colors. ${MIN_SEATS} to ${MAX_SEATS.bunt} people can join, at open tables ${openSeats('bunt')} at most.`,
    ),
    sec(
      'Setup',
      `Everyone gets ${num(BU_HAND)} cards${R.wild ? ', at least one of them a “Clean sweep”' : ''}. A number lies face up on the discard pile, the rest is the deck.`,
      'Chance decides who starts' + (R.rounds > 1 ? ', after that everyone takes a turn at starting.' : '.'),
    ),
    jsec(
      'Turn',
      'Your turn',
      'Play a card with the same color, the same number or the same symbol as the top one.',
      "If you can't or don't want to, draw " +
        (R.draw ? 'until a card fits.' : 'a card. If it fits,') +
        (R.draw ? ' You may play that one right away or keep it.' : ' you may play it right away or keep it.'),
      'When Coins are on the line, you have to play if you can, even the card you just drew.',
    ),
    jsec(
      'Symbols',
      'Skip, reverse and color',
      'After a skip the next person misses one turn. After a reverse play goes the other way. With two people you go again right away after both.',
      'The color card goes on anything, unless someone has to draw right now. You pick a color, the old one is fine too.',
    ),
    jsec(
      '+2',
      'Draw cards',
      'After a +2 the next person draws two cards and misses a turn. The +4 goes on anything, and you pick a color with it.',
      R.stack
        ? 'Whoever would have to draw may play a draw card of their own on top. The penalty then moves on and grows. Any +2 or +4 goes on a +2, but only another +4 goes on a +4.'
        : 'Passing it on is not possible at this table.',
      'When Coins are on the line, you can always pass it on, and you only play one round.',
    ),
    R.wild
      ? jsec(
          'Sweep',
          'Clean sweep',
          'This card takes all your cards of the same color to the discard pile with it, black ones stay in your hand. Whatever goes along has no effect, not even a +2.',
          "It goes on its own color and on any other “Clean sweep”. When you have to draw, it doesn't help.",
          'If you have nothing left after that, you win the round.',
        )
      : null,
    R.swap
      ? jsec(
          'Swapping',
          'The 7 and the 0',
          'After a 7 you swap hands with a person of your choice, you have to. After a 0 everyone passes their hand on in playing direction.',
          'With a 7 or 0 as your last card you win, and nobody swaps.',
        )
      : null,
    jsec(
      'Calling',
      'Last card',
      `When you play your second to last card, call out. You can do it earlier in your turn, as soon as you're down to two cards${R.wild ? ' or a “Clean sweep” would leave you with one' : ''}.${R.catch ? '' : ` After that you have ${num(BU_RUF_MS / 1000)} seconds left.`}`,
      ...(R.catch
        ? [
            `After that you get a moment to yourself, ${num(BU_RUF_MS / 1000)} seconds when playing for coins. Then the others see “Catch!” at your seat, whether you called or not.`,
            'Whoever catches you without a call gives you two penalty cards. That works for at least three seconds and until the next person is done, and you can still call until then. If nobody notices, lucky you.',
            'If you play your last card in that time without a call, you get the penalty cards right away. Suspecting you for no reason costs nothing.',
          ]
        : ['Whoever forgets gets two penalty cards.']),
    ),
    jsec(
      'The end',
      'End and scoring',
      'Whoever has no cards left wins the round right away. If the last one was a draw card, the next person still draws before you count.',
      'For everyone else, what is left in hand counts. Numbers cost their value, skip, reverse' +
        (R.wild ? ', +2 and “Clean sweep”' : ' and +2') +
        ' cost 20 points each, the color card and +4 cost 50 each.',
      R.rounds > 1
        ? `After ${num(R.rounds)} rounds the game is over. Whoever has the fewest points overall wins and gets the crown 👑. Whoever has the most is the ${title}.`
        : `The winner gets the crown 👑. Everyone else is ranked by points, the fewer the better. Whoever has the most is the ${title}.`,
      (R.rounds > 1
        ? 'If points are tied, they share the place.'
        : "If points are tied, whoever has fewer cards ranks higher. If that's tied too, they share the place.") +
        ` If several people share last place, there is no ${title}.`,
    ),
    sec(
      'When the deck runs out',
      'The top card of the discard pile stays, the rest is shuffled again.',
      `If nobody can play or draw anymore, the round ends and you count. The same happens when it takes too long: with two people after ${num(buTurns(2, R.draw))} turns each, with three after ${num(buTurns(3, R.draw))}, with four after ${num(buTurns(4, R.draw))}, otherwise after ${num(buTurns(5, R.draw))}.`,
    ),
    sec('The AI', "The AI doesn't cheat. It only sees its own cards and what lies face up on the table."),
    sec(
      'Rematch',
      'Whoever has the most points at the end can challenge the winner to a rematch from the result sheet. That counts as ready, the winner has been challenged. In the next game, whoever finishes higher wins the duel.',
    ),
  ];
}

function rulesGier(r: Rules): Secs {
  const R = r.gi ?? DEFAULT_RULES.gi;
  const goal = num(R.goal);
  return [
    sec(
      "What it's about",
      "A row of cards grows in front of you, and your loot grows with every new number. Just don't let one show up twice, or it's all gone. Quit while it still tastes good, or risk another bite.",
      `Get to ${goal} points first and you're close to winning. Everyone draws from the same deck, with ${MIN_SEATS} to ${MAX_SEATS.gier} people, or up to ${OPEN_SEATS_MAX} at open tables.`,
    ),
    jsec(
      'Cards',
      'The cards',
      'Every number tells you how often to expect it: the 9 is in the deck nine times, the 3 three times, the 1 just once. So the fattest loot is also the riskiest. The 0 is one of a kind.',
      `Hidden in between are six side dishes${R.plain ? '' : ' and nine special cards'}. They're harmless, only a double number turns you into toast.`,
    ),
    jsec(
      'Round',
      'A round',
      'Chance decides who starts the first round, after that everyone takes a turn at starting. First everyone gets a card. ' +
        (R.plain
          ? ''
          : 'If yours is a special card you hand out, you start with nothing and have to take one on your first turn. ') +
        (R.reihum
          ? "After that you go around the table: on your turn you take a card, or you're full."
          : "After that you eat one after the other: on your turn you take card after card until you're full or toast. Only then is the next person up."),
      "Once you're full, your points are safe and you watch the others. You can't do that with an empty plate" +
        (R.plain ? '.' : ", and a pig alone won't fill you up either.") +
        ' A side dish on its own is enough, though.',
      "If you get a number you already have, you're toast. That means zero points for this round, side dishes included.",
      'While you wait, you can already tap what you want to do next. If anything in front of you changes before then, your tap no longer counts.',
    ),
    jsec(
      'Seven',
      'Seven at one blow',
      R.reihum
        ? `Your seventh new number cleans up. Everyone stops and you pocket ${GI_ALL_PTS} points on top. Even the 0 helps you get there. The others don't go home empty-handed: whatever they have by then counts, unless they're toast.`
        : `Your seventh new number cleans up and you pocket ${GI_ALL_PTS} points on top. Even the 0 helps you get there. That ends your turn, the others still get theirs as usual.`,
    ),
    sec(
      'Side dishes',
      'Cherries on top give you 2, 4, 6, 8 or 10 extra points.',
      `Double dip doubles your numbers. Cherries on top and the ${GI_ALL_PTS} extra points stay as they are.`,
    ),
    R.plain
      ? null
      : jsec(
          'Specials',
          'Special cards',
          'Nobody has more than one **lucky pig**. It waits in front of you until a number shows up twice. Then it takes the fall, takes the number along and you stay in. ' +
            (R.reihum
              ? "That's it for your turn, only a started extra helping keeps going, and the double counts as one of its cards. "
              : 'Then you decide again, take or quit. In an extra helping, the double counts as one of the three cards. ') +
            "Draw another pig and you give it away on the spot. If you can't find anyone without one, it runs off. You can't save it for the next round.",
          "Draw home time or extra helping and you get to pick a victim from everyone who's still eating. That includes you. If nobody else is left, you're stuck with it.",
          '**Home time** means off you go, with all your points in the bag. Not even a pig can stop it. If you have no points yet, you leave with zero. It can even hit you before you had a turn in the round.',
          "With an **extra helping**, three cards land on the plate, and quitting is not an option. It only ends early if the victim is toast or finds a seventh new number. Any home time or extra helping that turns up is set aside and handed out after the third card. If the victim is toast, it's lost. " +
            (R.reihum ? 'Then play goes on with the person after you.' : "Then your turn goes on, if you're still in."),
        ),
    jsec(
      'Counting',
      'Counting',
      `Your numbers get added up first. With double dip they count twice. Then come the cherries on top, and last of all the ${GI_ALL_PTS} for seven different numbers.`,
      'For example, 10, 3 and ×2 make 26 points. With a +8 it would be 34.',
    ),
    jsec(
      'End',
      'Who wins',
      `Once ${goal} is cracked at the end of a round, the biggest pile wins and takes the crown 👑. Whoever got the least is the ${LOSER_NAME.gier}. If several people share last place, there isn't one.`,
      `If several people are tied for the lead, everyone keeps playing until one person is ahead. After ${num(GI_BRAKE)} rounds it's over no matter what. Whoever has the most wins, and if it's still a tie, you share the place.`,
    ),
    sec(
      'When the deck runs out',
      "The deck lasts for several rounds. When it's empty, the used cards get shuffled. Whatever is still in front of someone stays there. So it pays to remember what's already gone.",
    ),
    sec(
      'The AI',
      "The AI doesn't cheat. It doesn't know which card comes next. It's just good at remembering what's already gone.",
    ),
    sec(
      'Rematch',
      'Whoever has the fewest points at the end can challenge the winner to a rematch from the result sheet. That counts as ready, the winner has been challenged. In the next game, whoever finishes higher wins the duel.',
    ),
  ];
}

function rulesRaus(r: Rules): Secs {
  const R = r.ra ?? DEFAULT_RULES.ra;
  const zwang = R.zwang || !!r.stake;
  return [
    sec(
      "What it's about",
      'Take all your pieces around the board and bring them home. Anyone who lands on your space kicks you out. Of course you can do that too.',
      `You play with ${MIN_SEATS} to ${MAX_SEATS.raus} people, at open tables with ${OPEN_SEATS_MAX} at most.`,
    ),
    jsec(
      'Board',
      'The board',
      `Everyone has ${num(R.figs)} pieces, a gate and a home of their own. The more people play, the more gates the ring has.`,
      'You roll to see who starts. If it is a tie, the best ones roll again.',
    ),
    jsec(
      'Start',
      'Getting out',
      R.sechs
        ? 'At the start all pieces wait. It takes a six to bring one out onto your gate.'
        : 'One piece already stands on your gate at the start, the others wait. A six brings out the next one.',
      'If you roll a six and a piece is still waiting, it has to come out. As long as another one is waiting, you have to clear your gate as soon as you can.',
      'If none of your pieces is on the track and nothing can move at home, you get three rolls.',
    ),
    jsec(
      'Turn',
      'Your turn',
      'You roll and move one piece as many spaces as the die shows. Only one piece fits on a space, but you can jump over others.',
      'After a six you roll again. If there is only one move, the piece sets off by itself after three seconds.',
    ),
    jsec(
      'Kick',
      'Kicking out',
      R.tor
        ? "If you land exactly on someone else's piece, it gets kicked out. It lands on the last free gate behind it, or back at the start if there is none."
        : "If you land exactly on someone else's piece, it gets kicked out and has to start all over again.",
      zwang
        ? 'You have to kick. If you can kick someone out, you must. Only a piece that has to come out or clear your gate goes first.'
        : "You may kick someone out, but you don't have to.",
    ),
    jsec(
      'Home',
      'Heading home',
      'With up to four people you go all the way around, from five people on your home is across from your gate. You only get in with the exact number, and once inside you are safe.',
      R.haus
        ? 'Nobody overtakes at home. So move your pieces in as far as you can.'
        : 'At home you can overtake your own pieces and still move up.',
    ),
    jsec(
      'The end',
      'Who wins',
      'Whoever gets all their pieces home first wins and gets the crown 👑. That ends the game.',
      `After ${RA_BRAKE} rounds it is over in any case. Then whoever has the most pieces home wins. If that is a tie, the spaces moved count.`,
      `For everyone else it is also pieces home first, then spaces moved. Whoever ends up last is the ${LOSER_NAME.raus}. If several people share last place, there is none.`,
    ),
    sec('The AI', "The AI doesn't cheat. It doesn't know the next roll either."),
    sec(
      'Rematch',
      'Whoever ends up last can challenge the winner to a rematch in the results window. That counts as ready, and the winner has been challenged. In the next game, whoever places better wins the duel.',
    ),
  ];
}

function rulesGlocke(r: Rules): Secs {
  const R = r.gl ?? DEFAULT_RULES.gl;
  return [
    sec(
      "What it's about",
      "Everyone has a stack and there's a bell in the middle. As soon as exactly five of the same picture are showing, ring as fast as you can. The fastest person takes all the face-up cards.",
      `You play with ${MIN_SEATS} to ${MAX_SEATS.glocke} people, at open tables with ${OPEN_SEATS_MAX} at most.`,
    ),
    jsec(
      'Cards',
      'The cards',
      'Each of the 56 cards shows one to five pizzas, parcels, cats or boots. All cards are dealt out evenly and lie face down in front of you.',
    ),
    jsec(
      'Turn',
      'Flipping a card',
      "On your turn you flip your top card. It covers your last one. So only what's on top in front of each person counts.",
      'When nobody has face-down cards left, everyone turns their open pile over and you keep going.',
    ),
    jsec(
      'Ringing',
      'Ringing',
      "Two pizzas in front of you and three in front of Lena make five. Ring! Five on a single card count too. Six is too many, four isn't enough.",
      "Anyone may ring, no matter whose turn it is. Time is measured from the moment the card shows on your device. So a slow connection doesn't cost you anything.",
      'Whoever gets the pile puts it under their face-down cards and flips next.',
    ),
    sec(
      'Same time',
      `If two people are no more than ${GL_TIE_MS} thousandths of a second apart, nobody gets the pile yet. It goes to the middle and belongs to whoever takes the next five.`,
    ),
    jsec(
      'Wrong',
      'Ringing at the wrong time',
      "If it wasn't five, everyone else gets a card from you. You only pay once for the same card, however twitchy your finger is.",
      'If you ring right after a five got covered, or while no card is face up, it costs nothing.',
    ),
    jsec(
      'Out',
      'When you have no cards left',
      "With an empty stack you're still in while you have open cards in front of you. One quick ring gets you everything back. If someone else takes the pile, you're out. The same goes if you ring wrongly without a face-down card.",
    ),
    jsec(
      'The end',
      'Who wins',
      `The game ends after ${num(R.hauls)} piles. If only two people are left before that, they play for one last pile. Whoever rings wrongly there gives it to the other person.`,
      `Whoever has the most cards wins and gets the crown 👑. Whoever has the fewest is the ${LOSER_NAME.glocke}. If several people share last place, there is none.`,
    ),
    sec('The AI', "The AI doesn't cheat. Like you, it needs a moment to spot the five, and sometimes it miscounts."),
    sec(
      'Rematch',
      'Whoever has the fewest cards at the end can challenge the winner to a rematch in the results window. That counts as ready, and the winner has been challenged. In the next game, whoever places better wins the duel.',
    ),
  ];
}
