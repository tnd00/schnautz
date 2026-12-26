/* Englischer Zwilling von log.ts (Weg A): gleiche Logarten, Klassen und Logik, nur der Text ist englisch. */
import { chatHTML } from '../chat-text';
import { CB_KAMI, CB_PENALTY, CB_RESET_AT, CB_RESET_TO, PA_SERVED } from '../../game/constants';
import { CB_POWER, PA_FIELD_NAME, SC_NAME, scCaps } from './common';
import { seatStuff } from './seat';
import { GAME_NAME, LOSER_MARK, LOSER_NAME, isGame } from '../../game/games';
import type { GameKind, LogEntry, LogKind } from '../../game/types';
import type { Fmt, LogLine } from './log';

export type { Fmt, LogLine };

const num = (x: unknown): number => {
  const n = Number(x);
  return Number.isFinite(n) ? n : 0;
};

/** Perspective: the reader is "You" or "you", everyone else goes by name. */
export function persp(f: Fmt) {
  const self = (id: string | null | undefined): boolean => id === f.me;
  return {
    game: f.game,
    self,
    who: (id: string | null | undefined, fb?: string) => f.wrap(self(id) ? 'You' : f.name(id, fb)),
    whom: (id: string | null | undefined, fb?: string) => (self(id) ? 'you' : f.wrap(f.name(id, fb))),
    toWhom: (id: string | null | undefined, fb?: string) => (self(id) ? 'you' : f.wrap(f.name(id, fb))),
    nm: (id: string | null | undefined, fb?: string) => f.esc(self(id) ? 'You' : f.name(id, fb)),
    du: (id: string | null | undefined, fb?: string) => f.esc(self(id) ? 'you' : f.name(id, fb)),
    /** Verb form for "You" or a name, e.g. vb(id, ' play', ' plays') */
    vb: (id: string | null | undefined, du: string, er: string) => (self(id) ? du : er),
    name: f.name,
    wrap: f.wrap,
    esc: f.esc,
    card: f.card,
    cards: (cs: unknown) => (Array.isArray(cs) ? cs.map(f.card).join(' ') : ''),
    count: (n: unknown) => num(n) + (num(n) === 1 ? ' card' : ' cards'),
  };
}
export type P = ReturnType<typeof persp>;

const pts = (n: number): string => (n < 0 ? '−' + -n : String(n));

const NUM_WORD: Readonly<Record<number, string>> = { 2: 'two', 3: 'three', 4: 'four', 5: 'five', 6: 'six' };

/** How a duel ends in a draw, per game: after "You" and after "A and B" */
export const TIE_TEXT: Readonly<Record<GameKind, readonly [string, string]>> = {
  schnautz: ['both go out in the same round', 'go out in the same round'],
  shithead: ['both finished at the same time', 'finished at the same time'],
  durak: ['both finished at the same time', 'finished at the same time'],
  cabo: ['both have the same points', 'have the same points'],
  pasch: ['both have the same points', 'have the same points'],
  schocken: ['share the same place', 'share the same place'],
  romme: ['both have the same points', 'have the same points'],
};

export function duelText(t: P, d: { by: string; vs: string; res?: string }, bn?: string, vn?: string): string {
  const by = t.self(d.by);
  const vs = t.self(d.vs);
  if (d.res === 'tie') {
    const [du, er] = TIE_TEXT[t.game];
    return by || vs ? `Draw! You ${du}.` : `Draw! ${t.nm(d.by, bn)} and ${t.nm(d.vs, vn)} ${er}.`;
  }
  if (d.res === 'won')
    return by
      ? `Rematch won! You beat ${t.nm(d.vs, vn)}.`
      : vs
        ? `Rematch won! ${t.nm(d.by, bn)} beats you.`
        : `Rematch won! ${t.nm(d.by, bn)} beats ${t.nm(d.vs, vn)}.`;
  return by
    ? `Rematch blown! ${t.nm(d.vs, vn)} stays ahead.`
    : vs
      ? 'Rematch blown! You stay ahead.'
      : `Rematch blown! ${t.nm(d.vs, vn)} stays ahead.`;
}

export const LOG_EMPTY = 'Everything that happens at the table shows up here. You can chat too.';

const hidden = (): LogLine => null;

/** Schocken: Augen eines Wurfs, der höchste zuerst („6-5-3“). Drei Einsen haben einen Namen */
const scDice = (d: unknown): string => {
  const x = (Array.isArray(d) ? d : []).map(num).sort((a, b) => b - a);
  return x.length && x.every((n) => n === 1) ? SC_NAME.aus : x.join('-');
};
/** Schocken: jeder Becher der Runde, durch Komma */
const cups = (t: P, w: unknown): string =>
  Object.entries(w && typeof w === 'object' ? w : {})
    .map(([id, d]) => t.who(id) + ' ' + scDice(d))
    .join(', ');

export const LOG: { readonly [K in LogKind]: (t: P, e: Extract<LogEntry, { k: K }>) => LogLine } = {
  // Seats and table
  join: (t, e) =>
    e.bot
      ? ['sys', e.name ? t.wrap(e.name) + ' (AI) sits down at the table.' : 'An AI sits down at the table.']
      : [
          'sys',
          (e.name && !(t.self(e.p) && t.name(e.p) === e.name) ? t.wrap(e.name) : t.who(e.p)) + ' joined the table.',
        ],
  leave: (t, e) => ['sys', t.wrap(e.name || 'Someone') + ' left.'],
  kick: (t, e) => [
    'sys',
    e.slow === 'table'
      ? t.wrap(e.out) + " is out, this table can't play for coins right now."
      : e.slow
        ? t.wrap(e.out) + " wasn't ready in time and is out."
        : t.who(e.p, e.name) + t.vb(e.p, ' kick ', ' kicks ') + t.wrap(e.out) + ' out. Bye!',
  ],
  takeover: (t, e) => [
    'big',
    t.who(e.p, e.name) +
      t.vb(e.p, ' take over', ' takes over') +
      ' from ' +
      t.wrap(e.from) +
      (e.lobby ? '.' : `, ${seatStuff(t.game)}.`),
  ],
  tobot: (t, e) => [
    'big',
    e.pay
      ? 'The stake from ' + t.toWhom(e.p, e.name) + " didn't arrive. The AI plays on from here."
      : t.who(e.p, e.name) +
        t.vb(
          e.p,
          ' left. The AI plays on for you from here.',
          ' left. The AI plays on for ' + t.whom(e.p, e.name) + ' from here.',
        ),
  ],
  timeout: (t, e) => ['big', "⏰ Time's up, the AI plays once for " + t.whom(e.p, e.name) + '.'],
  away: (t, e) => [
    'big',
    '💤 ' +
      t.who(e.p, e.name) +
      t.vb(
        e.p,
        ' missed three turns. The AI plays for you until you tap again.',
        ' missed three turns. The AI plays for ' + t.whom(e.p, e.name) + ' now.',
      ),
  ],
  here: (t, e) => ['big', t.who(e.p, e.name) + t.vb(e.p, ' are back and playing.', ' is back and playing.')],
  back: (t, e) => [
    'big',
    t.who(e.p, e.name) + t.vb(e.p, ' are back and playing again.', ' is back and playing again.'),
  ],
  game: (_t, e) => [
    'round',
    'Game ' + num(e.g) + ' starts' + (isGame(e.game) && e.game !== 'schnautz' ? ' · ' + GAME_NAME[e.game] : ''),
  ],
  lobby: () => ['sys', 'Back to picking a game.'],
  abort: (t, e) => [
    'big',
    t.who(e.p, e.name) +
      t.vb(e.p, ' canceled the game.', ' canceled the game.') +
      (e.bets ? ' All bets are void.' : ''),
  ],
  ffwd: (t, e) => [
    'sys',
    '⏩ ' + t.who(e.p, e.name) + t.vb(e.p, ' fast-forward.', ' fast-forwards.') + ' The AIs play out the game quickly.',
  ],
  host: (t, e) => {
    const takes = t.vb(e.p, ' take over the table', ' takes over the table');
    if (e.why === 'hand') return ['big', t.who(e.p, e.name) + takes + ' from ' + t.toWhom(e.from, e.fn) + '.'];
    const gone =
      e.why === 'unpaid'
        ? ''
        : e.why === 'leave'
          ? t.who(e.from, e.fn) + t.vb(e.from, ' left. ', ' left. ')
          : e.why === 'slow'
            ? t.who(e.from, e.fn) + t.vb(e.from, " weren't", " wasn't") + ' ready in time. '
            : t.self(e.from)
              ? 'Your connection dropped. '
              : 'Lost the connection to ' + t.toWhom(e.from, e.fn) + '. ';
    return ['big', gone + t.who(e.p, e.name) + takes + '.'];
  },
  chat: (t, e) => ['chat' + (t.self(e.p) ? ' mine' : ''), (t.self(e.p) ? '' : t.who(e.p)) + chatHTML(e, t.esc)],
  emote: hidden,
  toss: hidden,
  sound: hidden,
  dev: hidden,

  // Rematch
  rematch: (t, e) => {
    const nr = e.c >= 2 ? ` (#${e.c})` : '';
    if (!e.to) return ['big', t.self(e.p) ? '⚔️ You want a rematch.' : `⚔️ ${t.who(e.p, e.name)} wants a rematch.`];
    if (t.self(e.p)) return ['big', `⚔️ You challenge ${t.who(e.to, e.tn)} to a rematch${nr}.`];
    if (t.self(e.to)) return ['big', `⚔️ ${t.who(e.p, e.name)} challenges you to a rematch${nr}.`];
    return ['big', `⚔️ ${t.who(e.p, e.name)} challenges ${t.who(e.to, e.tn)} to a rematch${nr}.`];
  },
  rematchend: (t, e) => ['big', `⚔️ ${duelText(t, { by: e.p ?? '', vs: e.to, res: e.res }, e.name, e.tn)}`],

  // Thirty-One
  round: (t, e) => [
    'round',
    'Round ' +
      num(e.r) +
      ' · ' +
      t.nm(e.p) +
      t.vb(e.p, ' deal', ' deals') +
      (e.start ? ', ' + t.du(e.start) + t.vb(e.start, ' start', ' starts') : ''),
  ],
  keep: (t, e) => ['', t.who(e.p, e.name) + t.vb(e.p, ' keep your own hand.', ' keeps their own hand.')],
  take: (t, e) => [
    '',
    t.who(e.p, e.name) + t.vb(e.p, ' blindly take the second hand.', ' blindly takes the second hand.'),
  ],
  swap: (t, e) => [
    '',
    t.who(e.p, e.name) +
      t.vb(e.p, ' take ', ' takes ') +
      t.card(e.take) +
      t.vb(e.p, ' and put down ', ' and puts down ') +
      t.card(e.give) +
      '.',
  ],
  swapAll: (t, e) => ['', t.who(e.p, e.name) + t.vb(e.p, ' swap all three cards.', ' swaps all three cards.')],
  pass: (t, e) => ['', t.who(e.p, e.name) + t.vb(e.p, ' pass.', ' passes.')],
  renew: () => ['sys', 'Everyone passed. Three new cards are out.'],
  knock: (t, e) => [
    'big',
    t.who(e.p, e.name) +
      t.vb(e.p, ' knock! Everyone else gets one more turn.', ' knocks! Everyone else gets one more turn.'),
  ],
  result: (t, e) => {
    const parts: string[] = [];
    const by = e.by;
    const byName = () => t.who(by, by ? e.names?.[by] : undefined);
    if (e.reason === 'schnautz' && by) parts.push('Thirty-One! ' + byName() + t.vb(by, ' have 31.', ' has 31.'));
    else if (e.reason === 'feuer' && by)
      parts.push('Fire! ' + byName() + t.vb(by, ' have three Aces.', ' has three Aces.'));
    else parts.push('Cards up.');
    if (e.tie) parts.push('Tie. Nobody loses a life.');
    Object.keys(e.changes || {}).forEach((id) => {
      const c = e.changes[id],
        w = t.who(id, e.names?.[id]);
      if (c.to === 'out') parts.push(w + t.vb(id, ' are out.', ' is out.'));
      else if (c.to === 'swim') parts.push(w + t.vb(id, ' are swimming now.', ' is swimming now.'));
      else parts.push(w + t.vb(id, ' lose ', ' loses ') + (c.n === 2 ? 'two lives.' : 'a life.'));
    });
    return ['big', parts.join(' ')];
  },
  szend: (t, e) => [
    'big',
    e.p ? '🏆 ' + t.who(e.p, e.name) + t.vb(e.p, ' win the game!', ' wins the game!') : 'The game is over.',
  ],

  // Shithead
  shdeal: () => ['sys', 'Cards are dealt. Before the start everyone can swap hand and table cards.'],
  shstart: (t, e) => [
    '',
    t.who(e.p, e.name) + t.vb(e.p, ' start', ' starts') + (e.card ? ' (lowest card ' + t.card(e.card) + ').' : '.'),
  ],
  shplay: (t, e) => [
    '',
    t.who(e.p, e.name) +
      t.vb(e.p, ' play ', ' plays ') +
      t.cards(e.cards) +
      (e.src === 'up'
        ? ' from the table'
        : e.src === 'down'
          ? ' blind'
          : e.src === 'deck'
            ? ' blind from the deck'
            : '') +
      '.',
  ],
  shthrow: (t, e) => [
    '',
    t.who(e.p, e.name) +
      t.vb(e.p, ' throw in ', ' throws in ') +
      t.cards(e.cards) +
      (e.src === 'up' ? ' from the table' : '') +
      '.',
  ],
  shbomb: (t, e) => [
    'big',
    '💣 ' +
      t.who(e.p, e.name) +
      t.vb(e.p, ' throw in ', ' throws in ') +
      t.cards(e.cards) +
      (e.out ? ' out of turn' : '') +
      ' as a bomb.',
  ],
  shburn: (t, e) => [
    'big',
    (e.four ? '💣 Bomb! ' : '🔥 ') +
      t.who(e.p, e.name) +
      t.vb(e.p, ' burn the pile', ' burns the pile') +
      (num(e.cnt) ? ' (' + t.count(e.cnt) + ').' : '.'),
  ],
  shpickup: (t, e) => [
    '',
    t.who(e.p, e.name) +
      t.vb(e.p, ' pick up the pile (', ' picks up the pile (') +
      num(e.cnt) +
      (num(e.cnt) === 1 ? ' card).' : ' cards).'),
  ],
  shblindfail: (t, e) => [
    '',
    t.who(e.p, e.name) +
      (e.src === 'deck' ? t.vb(e.p, ' draw ', ' draws ') : t.vb(e.p, ' flip ', ' flips ')) +
      t.card(e.card) +
      " blind. It doesn't fit. " +
      t.nm(e.p, e.name) +
      t.vb(e.p, ' pick up ', ' picks up ') +
      num(e.cnt) +
      (num(e.cnt) === 1 ? ' card.' : ' cards.'),
  ],
  shturn: (t, e) => [
    '',
    '🔄 ' +
      t.who(e.p, e.name) +
      t.vb(e.p, ' reverse direction.', ' reverses direction.') +
      ' Now it goes the other way round.',
  ],
  shdone: (t, e) => [
    'big',
    t.who(e.p, e.name) + t.vb(e.p, ' are done! Place ', ' is done! Place ') + num(e.place) + '.',
  ],
  shend: (t, e) => [
    'big',
    e.p
      ? LOSER_MARK.shithead + ' ' + t.who(e.p, e.name) + t.vb(e.p, ' are the Shithead!', ' is the Shithead!')
      : 'The game is over.',
  ],
  shbet: hidden,

  // Durak
  dkdeal: (t, e) =>
    e.prev
      ? [
          'big',
          'Trump is ' +
            t.card(e.trump) +
            '. ' +
            LOSER_MARK.durak +
            ' ' +
            t.who(e.def) +
            t.vb(e.def, ' were the Durak last time and get ', ' was the Durak last time and gets ') +
            'hit first. ' +
            t.who(e.att) +
            t.vb(e.att, ' attack.', ' attacks.'),
        ]
      : [
          '',
          'Trump is ' +
            t.card(e.trump) +
            '. ' +
            t.who(e.att) +
            t.vb(e.att, ' attack ', ' attacks ') +
            t.whom(e.def) +
            ' first.',
        ],
  dkattack: (t, e) => [
    '',
    t.who(e.p, e.name) +
      (e.lead
        ? t.vb(e.p, ' attack with ', ' attacks with ') + t.cards(e.cards) + '.'
        : t.vb(e.p, ' pile on ', ' piles on ') + t.cards(e.cards) + '.'),
  ],
  dkdefend: (t, e) => [
    '',
    t.who(e.p, e.name) + t.vb(e.p, ' beat ', ' beats ') + t.card(e.a) + ' with ' + t.card(e.d) + '.',
  ],
  dktransfer: (t, e) => [
    '',
    t.who(e.p, e.name) +
      (e.show
        ? t.vb(e.p, ' show ', ' shows ') + t.card(e.show) + t.vb(e.p, ' and transfer', ' and transfers')
        : t.vb(e.p, ' transfer ', ' transfers ') + t.cards(e.cards)) +
      ' to ' +
      t.whom(e.to, e.tn) +
      '.',
  ],
  dksix: (t, e) => [
    '',
    t.who(e.p, e.name) + t.vb(e.p, ' swap ', ' swaps ') + t.card(e.give) + ' for ' + t.card(e.got) + ' under the deck.',
  ],
  dktake: (t, e) => [
    '',
    t.who(e.p, e.name) +
      t.vb(
        e.p,
        ' give up and take everything. The others can still pile more on you.',
        ' gives up and takes everything. Quick, pile on!',
      ),
  ],
  dkpass: hidden,
  dkbito: (t, e) => [
    '',
    'Bito! ' +
      t.who(e.p, e.name) +
      t.vb(e.p, ' fend off everything, ', ' fends off everything, ') +
      t.count(e.cnt) +
      (num(e.cnt) === 1 ? ' goes on the Bito pile.' : ' go on the Bito pile.'),
  ],
  dkpickup: (t, e) => [
    '',
    t.who(e.p, e.name) +
      t.vb(e.p, ' pick up ', ' picks up ') +
      t.count(e.cnt) +
      '.' +
      (num(e.cnt) >= 8 ? ' Nice fan.' : ''),
  ],
  dkout: (t, e) => [
    'big',
    t.who(e.p, e.name) + t.vb(e.p, ' are done! Place ', ' is done! Place ') + num(e.place) + '.',
  ],
  dkend: (t, e) => [
    'big',
    e.p
      ? LOSER_MARK.durak +
        ' ' +
        t.who(e.p, e.name) +
        t.vb(e.p, ' are the Durak', ' is the Durak') +
        (e.six === 2 ? ' with epaulettes!' : e.six === 1 ? ' with a necktie!' : '!')
      : '🤝 Draw! The last ones finished at the same time. No Durak this time.',
  ],

  // Sneak Peek
  cbdeal: (t, e) => [
    'round',
    'Round ' +
      num(e.r) +
      ' · ' +
      t.nm(e.start) +
      t.vb(e.start, ' start', ' starts') +
      (e.five ? ', ' + t.du(e.five) + t.vb(e.five, ' get', ' gets') + ' five cards' : ''),
  ],
  cblook: hidden,
  cbskip: hidden,
  cbdraw: (t, e) =>
    e.from === 'pile'
      ? ['', t.who(e.p, e.name) + t.vb(e.p, ' take ', ' takes ') + t.card(e.c) + ' from the discard pile.']
      : ['', t.who(e.p, e.name) + t.vb(e.p, ' draw from the deck.', ' draws from the deck.')],
  cbswap: (t, e) => {
    const n = num(e.slots);
    if (!e.ok)
      return [
        'big',
        t.who(e.p, e.name) +
          t.vb(e.p, ' try to dump ', ' tries to dump ') +
          t.cards(e.out) +
          ' together. Miss! The cards are face up now' +
          (e.pen ? t.vb(e.p, ', and you get a penalty card.', ', plus a penalty card.') : '.'),
      ];
    if (n > 1)
      return [
        '',
        t.who(e.p, e.name) +
          t.vb(e.p, ' discard ', ' discards ') +
          (NUM_WORD[n] ?? String(n)) +
          ' of a kind at once (' +
          t.cards(e.out) +
          ').',
      ];
    return [
      '',
      t.who(e.p, e.name) +
        (e.at
          ? t.vb(e.p, ' swap', ' swaps') + ` card #${num(e.at)}` + t.vb(e.p, ' and discard ', ' and discards ')
          : t.vb(e.p, ' swap in and discard ', ' swaps in and discards ')) +
        t.cards(e.out) +
        '.',
    ];
  },
  cbdiscard: (t, e) => [
    '',
    t.who(e.p, e.name) +
      t.vb(e.p, ' discard ', ' discards ') +
      t.card(e.c) +
      (e.power
        ? t.vb(e.p, ' and get to ', ' and gets to ') +
          CB_POWER[e.power].may.replace(' their ', t.vb(e.p, ' your ', ' their '))
        : '') +
      '.',
  ],
  cbpeek: (t, e) => [
    '',
    t.who(e.p, e.name) +
      t.vb(e.p, ' look at one of your cards', ' looks at one of their cards') +
      (e.at ? ` (#${num(e.at)}).` : '.'),
  ],
  cbspy: (t, e) => [
    '',
    '🔍 ' +
      t.who(e.p, e.name) +
      t.vb(e.p, ' spy on ', ' spies on ') +
      t.whom(e.to, e.tn) +
      (e.at ? ` (card #${num(e.at)}).` : '.'),
  ],
  cbking: (t, e) => [
    '',
    '👑 ' +
      t.who(e.p, e.name) +
      t.vb(e.p, ' look at one of your cards and one from ', ' looks at one of their cards and one from ') +
      t.toWhom(e.to, e.tn) +
      (e.at && e.oat ? ` (#${num(e.at)} and #${num(e.oat)}).` : '.'),
  ],
  cbblind: (t, e) => [
    '',
    t.who(e.p, e.name) +
      (e.king
        ? t.vb(e.p, ' take a look, then swap a card with ', ' takes a look, then swaps a card with ')
        : e.from
          ? t.vb(e.p, ' blindly swap a card from ', ' blindly swaps a card from ') +
            t.toWhom(e.from, e.fn) +
            ' for one from '
          : t.vb(e.p, ' blindly swap a card with ', ' blindly swaps a card with ')) +
      t.toWhom(e.to, e.tn) +
      (e.at && e.oat ? ` (#${num(e.at)} for #${num(e.oat)})` : '') +
      (t.self(e.to) || t.self(e.from) ? ". Hope it wasn't your red King." : '.'),
  ],
  cbcabo: (t, e) => [
    'big',
    '📣 ' +
      t.who(e.p, e.name) +
      t.vb(e.p, ' call PEEK! Everyone else gets one more turn.', ' calls PEEK! Everyone else gets one more turn.'),
  ],
  cbsnap: (t, e) =>
    e.ok
      ? [
          '',
          '⚡ ' +
            t.who(e.p, e.name) +
            t.vb(e.p, ' snap ', ' snaps ') +
            t.card(e.c) +
            (e.to ? ' from ' + t.toWhom(e.to, e.tn) : '') +
            ' onto the discard pile' +
            (e.to && e.give !== undefined
              ? t.vb(e.p, ' and give one of your own for it.', ' and gives one of their own for it.')
              : '.'),
        ]
      : [
          'big',
          t.who(e.p, e.name) +
            t.vb(e.p, ' miss a snap with ', ' misses a snap with ') +
            t.card(e.c) +
            (e.to ? ' from ' + t.toWhom(e.to, e.tn) : '') +
            '. Too greedy! ' +
            (e.to ? 'Everyone knows the card now' : 'The card stays face up') +
            ', plus a penalty card.',
        ],
  cbround: (t, e) => {
    const c = e.caller;
    let head: string;
    if (e.kami)
      head =
        '💥 Kamikaze! ' +
        t.who(e.kami) +
        t.vb(e.kami, ' have', ' has') +
        ' two Queens and two black Kings, everyone else takes ' +
        CB_KAMI +
        '.';
    else if (c && e.ok === true)
      head =
        '🎯 ' +
        t.who(c) +
        t.vb(c, ' were right to call Peek, ', ' was right to call Peek, ') +
        pts(Math.min(0, num(e.scores?.[c]))) +
        (num(e.scores?.[c]) === -1 ? ' point.' : ' points.');
    else if (c && e.ok === false)
      head =
        '🙈 ' +
        t.who(c) +
        t.vb(c, ' blew it with Peek, ', ' blew it with Peek, ') +
        CB_PENALTY +
        ' penalty points on top.';
    else head = c ? 'Cards up!' : 'The deck is empty, everyone reveals.';
    const scores = e.scores || {};
    const list = Object.keys(scores)
      .sort((a, b) => num(scores[a]) - num(scores[b]))
      .map((id) => t.nm(id) + ' ' + (num(scores[id]) < 0 ? '' : '+') + pts(num(scores[id])))
      .join(' · ');
    return ['big', head + (list ? ' ' + list : '')];
  },
  cbreset: (t, e) => [
    'big',
    t.who(e.p, e.name) +
      t.vb(e.p, ' land exactly on ', ' lands exactly on ') +
      CB_RESET_AT +
      t.vb(e.p, ' and drop back to ', ' and drops back to ') +
      CB_RESET_TO +
      '. Lucky!',
  ],
  cbend: (t, e) => [
    'big',
    e.p
      ? e.again
        ? '👑 ' +
          t.who(e.p, e.name) +
          t.vb(e.p, ' defend the crown and stay Peek King!', ' defends the crown and stays Peek King!')
        : '👑 ' + t.who(e.p, e.name) + t.vb(e.p, ' are the new Peek King!', ' is the new Peek King!')
      : '🤝 Draw! The top spot is tied. No new Peek King this time.',
  ],
  paroll: (t, e) => {
    const d = Array.isArray(e.d) ? e.d.map(num) : [];
    const five = d.length === 5 && d[0] >= 1 && d.every((x) => x === d[0]);
    const verb = e.o
      ? t.vb(e.p, ' open with', ' opens with')
      : e.s
        ? t.vb(e.p, ' roll off with', ' rolls off with')
        : '';
    return five
      ? ['big', '🎲 Yacht! ' + t.who(e.p, e.name) + t.vb(e.p, ' roll five ', ' rolls five ') + d[0] + 's.']
      : [
          '',
          '🎲 ' +
            t.who(e.p, e.name) +
            (verb || t.vb(e.p, ' roll', ' rolls')) +
            (d.length ? ' ' + d.join(' · ') : '') +
            '.',
        ];
  },
  pascore: (t, e) => {
    const f = Object.hasOwn(PA_FIELD_NAME, e.f) ? PA_FIELD_NAME[e.f] : null;
    const n = num(e.pts);
    const head =
      n > 0
        ? t.who(e.p, e.name) + t.vb(e.p, ' score ', ' scores ') + n + (f ? ' in ' + f : ' points') + '.'
        : '✂️ ' + t.who(e.p, e.name) + t.vb(e.p, ' scratch ', ' scratches ') + (f ?? 'a box') + '.';
    return [
      '',
      head +
        (num(e.x) > 0 ? ' Another Yacht, ' + num(e.x) + ' on top!' : '') +
        (e.srv ? ' Served, ' + PA_SERVED + ' extra!' : ''),
    ];
  },
  pashake: hidden,
  pacall: (t, e) => {
    const f = Object.hasOwn(PA_FIELD_NAME, e.f) ? PA_FIELD_NAME[e.f] : null;
    return ['', '📣 ' + t.who(e.p, e.name) + t.vb(e.p, ' call ', ' calls ') + (f ?? 'a box') + '.'];
  },
  paopen: (t, e) => [
    '',
    '🎲 Opening roll! ' +
      Object.entries(e.d && typeof e.d === 'object' ? e.d : {})
        .map(([id, d]) => t.who(id) + ' ' + (Array.isArray(d) ? d.reduce((a: number, b) => a + num(b), 0) : 0))
        .join(', ') +
      (e.first ? '. ' + t.who(e.first) + t.vb(e.first, ' start.', ' starts.') : '. Tie, roll again!'),
  ],
  pastich: (t, e) => [
    '',
    '🎲 Roll-off for the win! ' +
      Object.entries(e.d && typeof e.d === 'object' ? e.d : {})
        .map(([id, d]) => t.who(id) + ' ' + (Array.isArray(d) ? d.reduce((a: number, b) => a + num(b), 0) : 0))
        .join(', ') +
      '.',
  ],
  paend: (t, e) => [
    'big',
    e.p
      ? e.again
        ? '👑 ' + t.who(e.p, e.name) + t.vb(e.p, ' defend the crown at Yacht!', ' defends the crown at Yacht!')
        : '👑 ' + t.who(e.p, e.name) + t.vb(e.p, ' win Yacht!', ' wins Yacht!')
      : '🤝 Draw! The top spot is tied.',
  ],
  scopen: (t, e) => [
    '',
    '🎲 Opening roll! ' +
      cups(t, e.w) +
      (e.first ? '. ' + t.who(e.first) + t.vb(e.first, ' start.', ' starts.') : '. Tied at the bottom, roll again!'),
  ],
  scthrow: (t, e) => [
    '',
    '🎲 ' +
      t.who(e.p, e.name) +
      (Array.isArray(e.d)
        ? t.vb(e.p, ' roll ', ' rolls ') + scDice(e.d) + '.'
        : t.vb(e.p, ' roll, the cup stays on.', ' rolls, the cup stays on.')),
  ],
  scshake: hidden,
  scturn: (t, e) => [
    '',
    '🔁 ' +
      t.who(e.p, e.name) +
      t.vb(e.p, ' flip ', ' flips ') +
      (num(e.c) === 2 ? 'three sixes into two ones.' : 'two sixes into a one.'),
  ],
  scstand: (t, e) => [
    '',
    '✋ ' +
      t.who(e.p, e.name) +
      t.vb(e.p, ' stand.', ' stands.') +
      (e.max ? (num(e.r) === 1 ? ' Everyone gets 1 roll.' : ` Everyone gets ${num(e.r)} rolls.`) : ''),
  ],
  sclift: (t, e) => [
    e.all ? 'big' : '',
    '🥤 Cups up! ' +
      cups(t, Object.fromEntries(Object.entries(e.w ?? {}).map(([id, c]) => [id, c.d]))) +
      '. ' +
      t.who(e.lo) +
      t.vb(e.lo, ' get ', ' gets ') +
      (e.all
        ? 'every single lid!'
        : scCaps(num(e.c)) + (e.from ? ' from ' + t.toWhom(e.from) : ' from the middle') + '.'),
  ],
  schalf: (t, e) => [
    'big',
    LOSER_MARK.schocken +
      ' ' +
      t.who(e.p, e.name) +
      t.vb(e.p, ' have', ' has') +
      ' all the lids and' +
      t.vb(e.p, ' lose ', ' loses ') +
      (num(e.half) === 3 ? 'the final.' : `half ${num(e.half)}.`),
  ],
  scnew: (t, e) => [
    '',
    (num(e.half) === 3 ? '🏁 Final! ' + (e.ids ?? []).map((id) => t.who(id)).join(' vs. ') + '. ' : '🥤 New half! ') +
      t.who(e.p, e.name) +
      t.vb(e.p, ' start.', ' starts.'),
  ],
  rodeal: (t, e) => ['round', 'Round ' + num(e.r) + ' · ' + t.nm(e.start) + t.vb(e.start, ' start', ' starts')],
  rodraw: (t, e) => [
    '',
    t.who(e.p, e.name) +
      (e.c
        ? t.vb(e.p, ' take ', ' takes ') + t.card(e.c) + ' from the discard pile.'
        : t.vb(e.p, ' draw from the deck.', ' draws from the deck.')),
  ],
  rolay: hidden,
  roadd: hidden,
  roswap: hidden,
  roback: hidden,
  rodrop: (t, e) => {
    const lay = e.lay ?? [];
    const did = [
      lay.length &&
        (e.first
          ? t.vb(e.p, 'make', 'makes') + ` a first meld of ${num(e.first)} points`
          : t.vb(e.p, 'lay down ', 'lays down ') +
            (lay.length > 1 ? `${lay.length} melds` : lay[0]?.k === 'run' ? 'a run' : 'a set')),
      e.add?.length && t.vb(e.p, 'add ', 'adds ') + t.cards(e.add),
      e.swap?.length &&
        t.vb(e.p, 'swap ', 'swaps ') +
          (e.swap.length > 1 ? `${e.swap.length} jokers for ` : 'a joker for ') +
          t.cards(e.swap),
    ].filter(Boolean);
    return [
      '',
      `${t.who(e.p, e.name)} ${did.length ? did.join(', ') + ' and ' : ''}${t.vb(e.p, 'discard', 'discards')} ${t.card(e.c)}.`,
    ];
  },
  roknock: (t, e) => [
    '',
    '✊ ' + t.who(e.p, e.name) + t.vb(e.p, ' knock and want ', ' knocks and wants ') + t.card(e.c) + '.',
  ],
  rotake: (t, e) => [
    '',
    '✊ ' + t.who(e.p, e.name) + t.vb(e.p, ' get ', ' gets ') + t.card(e.c) + (e.pen ? ' plus a penalty card.' : '.'),
  ],
  romix: () => ['', 'The deck is empty, so the discard pile gets shuffled. That only happens once.'],
  roout: (t, e) => [
    'big',
    e.hand
      ? 'Hand Rummy! ' + t.who(e.p, e.name) + t.vb(e.p, ' go out in a single turn.', ' goes out in a single turn.')
      : t.who(e.p, e.name) + t.vb(e.p, ' go out!', ' goes out!'),
  ],
  roscore: (t, e) => [
    '',
    (e.by ? '' : 'The deck is empty again, time to count. ') +
      Object.entries(e.pts ?? {})
        .map(([id, n]) => `${t.nm(id)} ${num(n)}`)
        .join(', ') +
      ' points this round.',
  ],
  roend: (t, e) => [
    'big',
    (e.p
      ? `${LOSER_MARK.romme} ${t.who(e.p, e.name)}${t.vb(e.p, ' are the ', ' is the ')}${LOSER_NAME.romme}! `
      : `Last place is tied, so there is no ${LOSER_NAME.romme} this time. `) +
      (e.w
        ? '👑 ' +
          t.who(e.w) +
          (e.again
            ? t.vb(e.w, ' defend the crown.', ' defends the crown.')
            : t.vb(e.w, ' take the crown.', ' takes the crown.'))
        : 'The top spot is tied, the crown stays where it is.'),
  ],
  scend: (t, e) => [
    'big',
    LOSER_MARK.schocken +
      ' ' +
      t.who(e.p, e.name) +
      t.vb(e.p, ' are the ', ' is the ') +
      LOSER_NAME.schocken +
      '! ' +
      (e.w
        ? '👑 ' +
          t.who(e.w) +
          (e.again
            ? t.vb(e.w, ' defend the crown.', ' defends the crown.')
            : t.vb(e.w, ' take the crown.', ' takes the crown.'))
        : 'The top spot is tied, the crown stays where it is.'),
  ],
};

export function logText(t: P, e: LogEntry): LogLine {
  if (!Object.hasOwn(LOG, e.k)) return null;
  const f = (LOG as Readonly<Record<string, (t: P, e: LogEntry) => LogLine>>)[e.k];
  return f(t, e);
}
