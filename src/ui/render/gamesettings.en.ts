/*
 * English twin of gamesettings.ts: rules, deviations and short lines for the lobby. Logic must stay the same as in
 * the original. The sheet itself lives in gamesettings-sheet.ts and is loaded later.
 */
import { SC_NAME } from '../../content/texts/common';
import { CB_SNAP_SLOW_MS } from '../../game/cabo';
import {
  BU_WILD_COINS,
  CB_KAMI,
  CB_ROUNDS,
  CB_TWO_DECKS,
  DEFAULT_RULES,
  DK_FIRST_MAX,
  DK_FULL_DECK,
  GI_BRAKE,
  MM_TWO_DECKS,
  PA_EXTRA,
  PA_EXTRA_BIG,
  PA_FIXED,
  PA_SERVED,
  SH_TWO_DECKS,
  SH_WIN_MS,
  SH_WIN_SLOW_MS,
  shWinMs,
  turnDefault,
} from '../../game/constants';
import type { CbRules, DkRules, GameKind, PaRules, ScRules, Rules, ShRules, View } from '../../game/types';
import { LOSER_MARK, LOSER_NAME, unreachable } from '../../game/games';
export { resetRulesFor } from '../../game/games';
import { num } from '../dom';

export const svg = (d: string, w = 2.5): string =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const ICON_MINUS = svg('<path d="M6 12h12"/>');
export const ICON_PLUS = svg('<path d="M6 12h12M12 6v12"/>');
export const ICON_CHECK = svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>', 3);
const ICON_OFF = svg('<circle cx="12" cy="12" r="8"/><path d="M8 12h8"/>', 2.2);
const ICON_CLOCK = svg('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9.5 2.5h5"/>', 2);

/** Deck size in Durak, 0 means automatic */
export const deckLabel = (n: number): string => (n ? String(n) : 'Auto');
/** Halves in Shock */
const halvesText = (n: number): string => `${num(n)} ${n === 1 ? 'half' : 'halves'}`;
/** Rounds in Rummy */
const roundsText = (n: number): string => `${num(n)} ${n === 1 ? 'round' : 'rounds'}`;
/** Spicker und Gier: gewählte Zielpunkte, 0 bei der Vorgabe und in Spielen ohne Ziel */
const targetDev = (r: Rules, g: GameKind): number => {
  const [n, def] =
    g === 'cabo'
      ? [(r.cb ?? DEFAULT_RULES.cb).target, DEFAULT_RULES.cb.target]
      : g === 'gier'
        ? [(r.gi ?? DEFAULT_RULES.gi).goal, DEFAULT_RULES.gi.goal]
        : [0, 0];
  return n === def ? 0 : n;
};
/** Rommé und Mau-Mau: gewählte Runden, 0 bei der Vorgabe und in Spielen ohne Runden */
const roundsDev = (r: Rules, g: GameKind): number => {
  const k = g === 'romme' ? 'ro' : g === 'maumau' ? 'mm' : g === 'bunt' ? 'bu' : null;
  if (!k) return 0;
  const n = (r[k] ?? DEFAULT_RULES[k]).rounds;
  return n === DEFAULT_RULES[k].rounds ? 0 : n;
};
/** Klingelstreich: gewählte Haufen, 0 bei der Vorgabe und in anderen Spielen */
const haulsDev = (r: Rules, g: GameKind): number => {
  const n = g === 'glocke' ? (r.gl ?? DEFAULT_RULES.gl).hauls : 0;
  return n === DEFAULT_RULES.gl.hauls ? 0 : n;
};
/** Ludo: chosen pieces, 0 for the default and in other games */
const figsDev = (r: Rules, g: GameKind): number => {
  const n = g === 'raus' ? (r.ra ?? DEFAULT_RULES.ra).figs : 0;
  return n === DEFAULT_RULES.ra.figs ? 0 : n;
};
/** Yacht is shorter in the first round and longer when scoring (src/game/clock.ts) */
const about = (g: GameKind): string => (g === 'pasch' ? 'about ' : '');
/** Time per turn as a word: "20 s" or "off". */
export const turnLabel = (s: number, g: GameKind): string => (s ? `${about(g)}${s} s` : 'off');
/** In Yacht the clock runs per roll (src/game/clock.ts) */
export const perTurn = (g: GameKind): string => (g === 'pasch' || g === 'schocken' ? 'per roll' : 'per turn');
/** The same, read aloud at the slider */
export const turnText = (s: number, g: GameKind): string =>
  s ? `${about(g)}${s} seconds ${perTurn(g)}` : 'no time limit';

/** "1 life" or "3 lives" */
const livesOf = (r: Pick<Rules, 'lives'>): string => `${num(r.lives)} ${num(r.lives) === 1 ? 'life' : 'lives'}`;

/** One rule as a switch. Locked for guests. */
export type RuleDef = {
  attr:
    | 'rule'
    | 'shrule'
    | 'dkrule'
    | 'cbrule'
    | 'parule'
    | 'scrule'
    | 'rorule'
    | 'mmrule'
    | 'girule'
    | 'rarule'
    | 'burule';
  key: string;
  on: boolean;
  def: boolean;
  label: string;
  sub: string;
  /** Sentence for the house rules card when the rule is off and the subtitle covers both cases */
  off?: string;
  /** Fixed at this table, with the reason */
  lock?: string;
};

export function ruleDefs(r: Rules, g: GameKind): RuleDef[] {
  switch (g) {
    case 'shithead': {
      const sr: ShRules = r.sh ?? DEFAULT_RULES.sh;
      const t = (key: keyof ShRules, label: string, sub: string): RuleDef => ({
        attr: 'shrule',
        key,
        on: sr[key],
        def: DEFAULT_RULES.sh[key],
        label,
        sub,
      });
      return [
        t('two', '2 resets', 'Always playable, after it anything goes again'),
        t('ten', '10 burns', 'Always playable, the pile is gone and you go again'),
        t('seven', '7 means lower', 'The next person must play 7 or lower'),
        t('three', '3 is see-through', 'Always playable, the card below it counts'),
        t('eight', '8 skips', 'Every 8 makes someone else skip a turn'),
        t(
          'four',
          'Throw in 4s',
          `On every new pile everyone may, even whoever's turn it is. Play goes on after up to ${Math.round(shWinMs(r) / 1000)} seconds`,
        ),
        ...(sr.four
          ? [
              t(
                'slow',
                'More time to throw in',
                `${SH_WIN_SLOW_MS / 1000} seconds instead of ${SH_WIN_MS / 1000}, handy with VoiceOver or Switch Control`,
              ),
            ]
          : []),
        t('cut', 'Cut in a bomb', 'Got the missing cards for four of a kind? Throw them in as a bomb any time'),
        t('deck5', `Two decks from ${SH_TWO_DECKS - 1}`, `With ${SH_TWO_DECKS} or more people it's always two decks`),
        t('nine', '9 reverses direction', 'Every 9 reverses who goes next. With two people nothing happens'),
        t(
          'luck',
          'Try your luck',
          "Instead of a hand card you play the top card of the deck blind. If it doesn't fit, you pick everything up",
        ),
      ];
    }
    case 'durak': {
      const dr: DkRules = r.dk ?? DEFAULT_RULES.dk;
      const d = (key: 'near' | 'five' | 'show' | 'six' | 'cheat', label: string, sub: string): RuleDef => ({
        attr: 'dkrule',
        key,
        on: dr[key],
        def: DEFAULT_RULES.dk[key],
        label,
        sub,
      });
      return [
        {
          attr: 'dkrule',
          key: 'transfer',
          on: dr.transfer,
          def: DEFAULT_RULES.dk.transfer,
          label: 'Transfer',
          sub: 'Before beating any card the defender transfers with the same rank, then the next person is up',
        },
        ...(dr.transfer
          ? [
              d(
                'show',
                'Show a trump',
                'To transfer it is enough to show the trump of the same rank, it stays in your hand',
              ),
            ]
          : []),
        d('near', 'Only neighbors add cards', 'Only the two people sitting next to the defender may add cards'),
        d(
          'five',
          `First attack ${DK_FIRST_MAX} at most`,
          `Until the first attack is beaten, only ${DK_FIRST_MAX} cards fit on the table`,
        ),
        d(
          'six',
          'Swap the lowest trump',
          'Whoever has the lowest trump swaps it any time for the face-up card under the deck',
        ),
        // Um Coins wird nicht geschummelt (dkCheats)
        ...(r.stake ? [] : [d('cheat', 'Cheating', "Play what doesn't fit. If someone catches you, you take it back")]),
      ];
    }
    case 'cabo': {
      const cr: CbRules = r.cb ?? DEFAULT_RULES.cb;
      const c = (
        key: 'minus' | 'king' | 'steal' | 'guard' | 'slow' | 'rounds' | 'among' | 'fifth',
        label: string,
        sub: string,
      ): RuleDef => ({
        attr: 'cbrule',
        key,
        on: cr[key],
        def: DEFAULT_RULES.cb[key],
        label,
        sub,
      });
      return [
        {
          attr: 'cbrule',
          key: 'open',
          on: cr.open,
          def: DEFAULT_RULES.cb.open,
          label: 'Face up',
          sub: 'Cards from the discard pile lie face up in front of you, when off they stay face down and everyone has to remember them',
          off: 'Cards from the discard pile stay face down, everyone has to remember them.',
        },
        {
          attr: 'cbrule',
          key: 'snap',
          on: cr.snap,
          def: DEFAULT_RULES.cb.snap,
          label: 'Snap',
          sub: 'Throw the same value as the top discard on it any time, get it wrong and you take a penalty card',
        },
        ...(cr.snap
          ? [
              c(
                'slow',
                'More time to snap',
                `If someone covers the card, you can still snap it for ${CB_SNAP_SLOW_MS / 1000} seconds instead of just one`,
              ),
            ]
          : []),
        {
          attr: 'cbrule',
          key: 'kami',
          on: cr.kami,
          def: DEFAULT_RULES.cb.kami,
          label: 'Kamikaze',
          sub: `Exactly two Queens and two black Kings, everyone else gets ${CB_KAMI}`,
          off: 'Two Queens and two black Kings count as normal here.',
        },
        c('minus', 'Red King −1', 'From Cambio, call Peek correctly and keep the minus'),
        c('king', 'Black King swap', 'From Cambio, look and then swap'),
        c(
          'steal',
          'Snap others',
          cr.snap ? 'From Cambio, you give one of yours in return' : 'From Cambio, only works with Snap',
        ),
        c(
          'guard',
          'Caller protected',
          'From Cambio, safe from swaps and snaps after the call, but no more snapping yourself',
        ),
        c('rounds', 'Four rounds', `The game ends after ${CB_ROUNDS} rounds, there are no target points then`),
        c('among', "Swap others' cards", 'With a blind swap you may also swap the cards of two other people'),
        c('fifth', 'Wrong call, five cards', 'Call wrong and you start the next round with one card more'),
      ];
    }
    case 'schnautz': {
      const t = (
        key: 'feuer' | 'dealerChoice' | 'knockFirst' | 'knockDouble' | 'oneSwim' | 'low21' | 'noPass',
        label: string,
        sub: string,
      ): RuleDef => ({
        attr: 'rule',
        key,
        on: r[key],
        def: DEFAULT_RULES[key],
        label,
        sub,
      });
      return [
        t('feuer', 'Three Aces are Fire', 'Counts 33, everyone else loses a life'),
        t('dealerChoice', 'Dealer gets a second hand', 'Keep it or swap blind'),
        t('knockFirst', 'Knock right away', "Otherwise not until everyone's had a turn"),
        t('knockDouble', 'Knocker loses double', 'Knock and end up lowest, lose two lives'),
        t(
          'oneSwim',
          'Only one swims',
          'Only the first to run out of lives swims. Everyone else is out with their last life',
        ),
        t(
          'low21',
          'Under 21 pays too',
          'Everyone with 20 or less loses a life, plus the lowest above that. The best hand never pays',
        ),
        t('noPass', 'No passing', 'On your turn you swap or knock'),
      ];
    }
    case 'pasch': {
      const pr: PaRules = r.pa ?? DEFAULT_RULES.pa;
      const t = (key: keyof PaRules, label: string, sub: string, off?: string): RuleDef => ({
        attr: 'parule',
        key,
        on: pr[key],
        def: DEFAULT_RULES.pa[key],
        label,
        sub,
        ...(off ? { off } : {}),
      });
      // Without the Yacht box (short game) there are no extra Yachts, without extra Yachts no joker and no 100.
      // The switches would have no purpose then
      const extra = pr.hundred ? PA_EXTRA_BIG : PA_EXTRA;
      const more = t(
        'more',
        'Extra Yachts',
        `Once Yacht has ${PA_FIXED.pasch}, every extra one gives ${extra} on top and is a joker`,
        'An extra Yacht counts like any other roll, no bonus points and no joker.',
      );
      const joker =
        pr.short || !pr.more
          ? []
          : [
              t('force', 'Forced joker', 'An extra Yacht must go into its upper box first, only then down below'),
              t(
                'hundred',
                `Extra Yachts ${PA_EXTRA_BIG}`,
                `Every extra Yacht gives ${PA_EXTRA_BIG} instead of ${PA_EXTRA} on top`,
              ),
            ];
      return [
        ...(pr.short ? [] : [more]),
        ...joker,
        t('call', 'Call it', 'Before the second roll you call your box, everyone sees it and you may only score there'),
        t('order', 'Top to bottom', 'Boxes are filled in order, always the topmost open one'),
        t('short', 'Short game', 'Only Ones to Sixes and Chance, good for big groups'),
        t(
          'drop',
          'Dice fall off the table',
          'Now and then a die rolls over the edge and gets rerolled, just for show',
          'No dice fall off the table, they all stay put.',
        ),
        t('save', 'Save rolls', 'Rolls you do not use stay yours for later'),
        ...(pr.short
          ? []
          : [
              t(
                'served',
                'Served',
                `Full House, a straight, Four of a Kind or Yacht on the very first roll gives ${PA_SERVED} extra points`,
              ),
            ]),
        t('low', 'Fewest points win', 'Everything upside down, whoever has the least at the end wins'),
      ];
    }
    case 'schocken': {
      const sr: ScRules = r.sc ?? DEFAULT_RULES.sc;
      const t = (key: Exclude<keyof ScRules, 'halves'>, label: string, sub: string, off?: string): RuleDef => ({
        attr: 'scrule',
        key,
        on: sr[key],
        def: DEFAULT_RULES.sc[key],
        label,
        sub,
        ...(off ? { off } : {}),
      });
      return [
        t(
          'jule',
          'Jule',
          `1-2-4 in one roll costs 7 lids, only ${SC_NAME.aus}${sr.nine ? ' and the Niner beat' : ' beats'} it`,
          '1-2-4 counts like any other roll, so one lid.',
        ),
        t('doof', `${SC_NAME.doof} beats General`, '1-1-2 ranks above three of a kind from 2-2-2 to 6-6-6'),
        t('ones', 'Only set aside ones', 'Everything else goes back in the cup'),
        t('nine', SC_NAME.nine, `1-2-2 in one roll costs 9 lids, only ${SC_NAME.aus} beats it`),
        t('three', 'Flip three sixes', 'Three sixes in one roll become two ones instead of one'),
        t(
          'hand',
          `${SC_NAME.aus} in one go`,
          'Three ones in one roll beat collected ones, no matter how many tries it took',
        ),
      ];
    }
    case 'romme': {
      const R = r.ro ?? DEFAULT_RULES.ro;
      const t = (key: Exclude<keyof typeof R, 'rounds'>, label: string, sub: string): RuleDef => ({
        attr: 'rorule',
        key,
        on: R[key],
        def: DEFAULT_RULES.ro[key],
        label,
        sub,
      });
      return [
        t('first40', '40 for the first meld', 'Your first melds need 40 points together instead of 30'),
        t('klopfen', 'Knocking', 'You may take the discard out of turn, but it costs a penalty card'),
        t('late', 'Discard pile after laying down', 'Until then you only draw from the deck'),
        t('around', 'Runs around the Ace', 'King, Ace and 2 may sit in the same run'),
        t('pure', 'First meld without jokers', 'Only real cards count the first time, jokers are fine after that'),
      ];
    }
    case 'gier':
      return [
        {
          attr: 'girule',
          key: 'plain',
          on: (r.gi ?? DEFAULT_RULES.gi).plain,
          def: DEFAULT_RULES.gi.plain,
          label: 'No special cards',
          sub: 'Home time, extra helping and lucky pig stay in the box',
        },
        {
          attr: 'girule',
          key: 'reihum',
          on: (r.gi ?? DEFAULT_RULES.gi).reihum,
          def: DEFAULT_RULES.gi.reihum,
          label: 'One card each',
          sub: "After every card it is the next person's turn, instead of taking card after card",
        },
      ];
    case 'maumau': {
      const R = r.mm ?? DEFAULT_RULES.mm;
      const t = (key: Exclude<keyof typeof R, 'rounds'>, label: string, sub: string, off?: string): RuleDef => ({
        attr: 'mmrule',
        key,
        on: R[key],
        def: DEFAULT_RULES.mm[key],
        label,
        sub,
        ...(off ? { off } : {}),
      });
      return [
        t(
          'stack',
          'Pass on the 7',
          'Play your own 7 and the penalty moves on, two cards bigger. Off means the next person always draws two',
          'After a 7 the next person always draws two cards, no passing it on',
        ),
        t('jack', 'Jack on Jack', 'A Jack may go on a Jack and calls a new suit'),
        t('ace', 'Go again after an Ace', 'After an Ace you play another card right away. If none fits, you draw one'),
        t('nine', '9 turns it around', 'After a 9, play goes the other way. With two people nothing happens'),
        t('eight', 'Pass on the 8', 'Play your own 8 and the person after you sits out instead'),
        t('noplay', 'Drawing ends your turn', 'Whatever you draw stays in your hand for now, even if it fits'),
        t('noend', 'No special card to finish', "7s, 8s and Jacks can't be your last card"),
      ];
    }
    case 'glocke':
      return [];
    case 'bunt': {
      const R = r.bu ?? DEFAULT_RULES.bu;
      const t = (key: Exclude<keyof typeof R, 'rounds'>, label: string, sub: string, off?: string): RuleDef => ({
        attr: 'burule',
        key,
        on: R[key],
        def: DEFAULT_RULES.bu[key],
        label,
        sub,
        ...(off ? { off } : {}),
        ...(r.stake && !(key === 'wild' && BU_WILD_COINS)
          ? {
              lock:
                key === 'stack'
                  ? 'With coins at stake, stacking is always on.'
                  : key === 'catch'
                    ? 'Always on when playing for coins.'
                    : 'Not when playing for coins.',
            }
          : key === 'stack' && R.wild
            ? { lock: 'With “Wild”, stacking is always on.' }
            : {}),
      });
      return [
        t('wild', 'Wild', 'Twice as many cards, plus “Clean sweep”, which takes all your cards of one color with it'),
        t(
          'stack',
          'Stack draw cards',
          'With a +2 or +4 of your own you pass the penalty on and it grows. When off, whoever is next draws',
          'After +2 and +4 the next person always draws, passing it on is not possible',
        ),
        t('swap', 'Swap hands', 'After a 7 you swap hands with someone, after a 0 everyone passes theirs on'),
        t('draw', 'Draw until it fits', 'Instead of one card you keep drawing until one fits'),
        t(
          'catch',
          'Catching',
          'Forget to call before your last card and you only get penalty cards if somebody notices. When off, they come by themselves',
          'Forget to call before your last card and the penalty cards come by themselves',
        ),
      ];
    }
    case 'raus': {
      const R = r.ra ?? DEFAULT_RULES.ra;
      const t = (key: Exclude<keyof typeof R, 'figs'>, label: string, sub: string): RuleDef => ({
        attr: 'rarule',
        key,
        on: R[key],
        def: DEFAULT_RULES.ra[key],
        label,
        sub,
        ...(key === 'zwang' && r.stake ? { lock: 'With coins at stake, kicking out is always a must.' } : {}),
      });
      return [
        t('zwang', 'You have to kick', 'If you can kick someone out, you must. With coins at stake this is always on'),
        // Not at open tables (sanitizeRules)
        ...(r.open
          ? []
          : [
              t(
                'haus',
                'No pushing past at home',
                'Nobody overtakes at home. Stop too early and you block the way for the others',
              ),
              t(
                'tor',
                'Only back to the last gate',
                'If you get kicked, you land on the last free gate behind you instead of all the way home',
              ),
              t('sechs', 'A six to get going', 'Nobody starts outside. Without a six you go nowhere'),
            ]),
      ];
    }
    default:
      return unreachable(g);
  }
}

/** What belongs to the game itself and can't be switched. Empty if there's nothing to say. */
export function ruleNote(g: GameKind): string {
  switch (g) {
    case 'shithead':
      return 'Four of a kind in a row is always a bomb and burns the pile. Whoever plays the fourth goes again.';
    case 'durak':
      return `Without a fixed deck size, up to ${DK_FULL_DECK - 1} people play with 36 cards from 6 to Ace, ${DK_FULL_DECK} or more with all 52. Whoever is left holding cards is the Durak and wears the ${LOSER_MARK.durak}.`;
    case 'cabo':
      return `With ${CB_TWO_DECKS} or more people it's two decks. Whoever has the fewest points at the end becomes Peek King and keeps the crown until someone else wins.`;
    case 'pasch':
      return 'At the start everyone rolls all five dice once, the highest roll starts. If several tie for the lead at the end, there is a roll-off.';
    case 'schocken':
      return 'Everyone rolls once to start, the lowest roll goes first. The last allowed roll stays under the cup until everyone is done.';
    case 'romme':
      return `You play with two decks and six jokers, everyone gets 13 cards. Whoever has the most points at the end is the ${LOSER_NAME.romme} and wears the ${LOSER_MARK.romme}.`;
    case 'maumau':
      return `With up to ${num(MM_TWO_DECKS - 1)} people you play with 32 cards from 7 to Ace, with ${num(MM_TWO_DECKS)} or more it's twice as many. Whoever has the most points at the end is the ${LOSER_NAME.maumau} and wears the ${LOSER_MARK.maumau}.`;
    case 'gier':
      return `If the top spot is tied you keep playing, for ${num(GI_BRAKE)} rounds at most. Whoever has the fewest points at the end is the ${LOSER_NAME.gier} and wears the ${LOSER_MARK.gier}.`;
    case 'glocke':
      return `You play with 56 cards, dealt out evenly. Whoever has the fewest at the end is the ${LOSER_NAME.glocke} and wears the ${LOSER_MARK.glocke}.`;
    case 'bunt':
      return `Whoever has the most points at the end is the ${LOSER_NAME.bunt} and wears the ${LOSER_MARK.bunt}.`;
    case 'raus':
      return `Whoever ends up last is the ${LOSER_NAME.raus} and wears the ${LOSER_MARK.raus}.`;
    case 'schnautz':
      return '';
    default:
      return unreachable(g);
  }
}

/**
 * What differs from the usual, as chips: numbers (time, lives, target) just like the switches.
 * Empty means standard rules.
 */
export function deviations(r: Rules, g: GameKind): string[] {
  const out: string[] = [];
  const s = r.turnSecs;
  if (g === 'schnautz' && r.lives !== DEFAULT_RULES.lives) out.push(`<li class="rc on num">${livesOf(r)} each</li>`);
  if (g === 'durak' && r.dk?.deck) out.push(`<li class="rc on num">${num(r.dk.deck)} cards</li>`);
  if (g === 'schocken' && r.sc?.halves) out.push(`<li class="rc on num">${halvesText(r.sc.halves)}</li>`);
  const rounds = roundsDev(r, g);
  if (rounds) out.push(`<li class="rc on num">${roundsText(rounds)}</li>`);
  const hauls = haulsDev(r, g);
  if (hauls) out.push(`<li class="rc on num">${num(hauls)} piles</li>`);
  const figs = figsDev(r, g);
  if (figs) out.push(`<li class="rc on num">${num(figs)} pieces</li>`);
  const target = targetDev(r, g);
  if (target) out.push(`<li class="rc on num">Up to ${num(target)} points</li>`);
  if (s !== turnDefault(g))
    out.push(`<li class="rc on num">${ICON_CLOCK}${s ? `${about(g)}${num(s)} s ${perTurn(g)}` : 'No time limit'}</li>`);
  ruleDefs(r, g)
    .filter((d) => d.on !== d.def)
    .forEach((d) =>
      out.push(
        `<li class="rc${d.on ? ' on' : ' off'}">${d.on ? ICON_CHECK : ICON_OFF}${d.label}` +
          (d.on ? '<span class="sr"> on</span>' : '<span class="rc-off">off</span>') +
          '</li>',
      ),
    );
  return out;
}

/** The same deviations as short words for a single line, like "8 skips off". */
export function deviationWords(r: Rules, g: GameKind): string[] {
  const out: string[] = [];
  if (g === 'schnautz' && r.lives !== DEFAULT_RULES.lives) out.push(livesOf(r));
  if (g === 'durak' && r.dk?.deck) out.push(`${num(r.dk.deck)} cards`);
  if (g === 'schocken' && r.sc?.halves) out.push(halvesText(r.sc.halves));
  const rounds = roundsDev(r, g);
  if (rounds) out.push(roundsText(rounds));
  const hauls = haulsDev(r, g);
  if (hauls) out.push(`${num(hauls)} piles`);
  const figs = figsDev(r, g);
  if (figs) out.push(`${num(figs)} pieces`);
  const target = targetDev(r, g);
  if (target) out.push(`up to ${num(target)} points`);
  if (r.turnSecs !== turnDefault(g))
    out.push(r.turnSecs ? `${about(g)}${num(r.turnSecs)} s ${perTurn(g)}` : 'no time limit');
  ruleDefs(r, g)
    .filter((d) => d.on !== d.def)
    .forEach((d) => out.push(`${d.label} ${d.on ? 'on' : 'off'}`));
  return out;
}

/** Full stop for subtitles that stand without one in the sheet */
const dot = (s: string): string => (/[.!?]$/.test(s) ? s : `${s}.`);

/** `rule` is the rule key (field in Rules or RuleDef.key), rules-doc.ts uses it to find the jump target (W30) */
export type DeviationNote = { title: string; text: string; rule: string };

export function deviationNotes(r: Rules, g: GameKind): DeviationNote[] {
  const out: DeviationNote[] = [];
  if (g === 'schnautz' && r.lives !== DEFAULT_RULES.lives)
    out.push({
      title: livesOf(r),
      text: `Everyone starts with ${livesOf(r)} instead of ${DEFAULT_RULES.lives}.`,
      rule: 'lives',
    });
  if (g === 'durak' && r.dk?.deck)
    out.push({
      title: `${num(r.dk.deck)} cards`,
      text: `You play with ${num(r.dk.deck)} cards. If that is not enough for everyone, the next bigger deck is used.`,
      rule: 'deck',
    });
  if (g === 'schocken' && r.sc?.halves)
    out.push({
      title: halvesText(r.sc.halves),
      text:
        r.sc.halves === 1
          ? 'You play just one half. Lose it and you lose the game.'
          : 'You always play two halves, no matter how many you are.',
      rule: 'halves',
    });
  const rounds = roundsDev(r, g);
  if (rounds)
    out.push({
      title: roundsText(rounds),
      text: rounds === 1 ? 'You play just one round.' : `You play ${num(rounds)} rounds and the points are added up.`,
      rule: 'rounds',
    });
  const hauls = haulsDev(r, g);
  if (hauls)
    out.push({
      title: `${num(hauls)} piles`,
      text: `The game ends once ${num(hauls)} piles have been won.`,
      rule: 'hauls',
    });
  const figs = figsDev(r, g);
  if (figs)
    out.push({
      title: `${num(figs)} pieces`,
      text: `Everyone plays with ${num(figs)} pieces instead of ${DEFAULT_RULES.ra.figs}.`,
      rule: 'figs',
    });
  const target = targetDev(r, g);
  if (target)
    out.push({
      title: `Up to ${num(target)} points`,
      text:
        g === 'gier'
          ? `Once ${num(target)} points are cracked at the end of a round, whoever has the most wins.`
          : `Whoever goes over ${num(target)} points first ends the game.`,
      rule: g === 'gier' ? 'goal' : 'target',
    });
  if (r.turnSecs !== turnDefault(g))
    out.push(
      r.turnSecs
        ? {
            title: `${about(g)}${num(r.turnSecs)} s ${perTurn(g)}`,
            text:
              g === 'maumau' || g === 'bunt'
                ? 'When time runs out, you draw automatically.'
                : g === 'gier'
                  ? "When time runs out, you're full."
                  : 'When time runs out, the AI makes one move for you.',
            rule: 'turnSecs',
          }
        : { title: 'No time limit', text: 'Nobody gets rushed, there is no clock.', rule: 'turnSecs' },
    );
  ruleDefs(r, g)
    .filter((d) => d.on !== d.def)
    .forEach((d) =>
      out.push(
        d.on
          ? { title: d.label, text: dot(d.sub), rule: d.key }
          : {
              title: `No “${d.label}”`,
              text: d.off ?? `Doesn't apply at this table. The standard rule says “${dot(d.sub)}”`,
              rule: d.key,
            },
      ),
    );
  return out;
}

/* ---------- Sheet, loaded later ---------- */

type Sheet = typeof import('./gamesettings-sheet');
let SHEET: Sheet | null = null;
let loading: Promise<Sheet> | null = null;

/** Loads the sheet once. If it fails, the next call tries again. */
function loadSheet(): Promise<Sheet> {
  loading ??= import('./gamesettings-sheet').then(
    (m) => (SHEET = m),
    (er: unknown) => {
      loading = null;
      throw er;
    },
  );
  return loading;
}

/** Opens the sheet for a game. Guests always see the chosen game. */
export function openGameSettings(v: View, g: GameKind): void {
  if (SHEET) SHEET.openGameSettings(v, g);
  else
    loadSheet().then(
      (m) => m.openGameSettings(v, g),
      () => undefined,
    );
}

/** On every new view in the lobby: keep an open sheet in step. Without a loaded sheet none is open. */
export function syncGameSettings(v: View): void {
  if (SHEET) SHEET.syncGameSettings(v);
  else loadSheet().catch(() => undefined);
}
