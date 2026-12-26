/* Englischer Zwilling von reject.ts (Weg A): gleiche Codes und Logik, nur der Text ist englisch. */
import { GAME_NAME, isGame } from '../../game/games';
import { isReject, type Reject, type RejectArgs, type RejectCode } from '../../game/reject';
import type { State, View } from '../../game/types';

/** Wer liest (eigener Platz heißt „du“) und wie Platz-IDs zu Namen werden. */
export interface RejectCtx {
  me: string;
  name: (id: string) => string | undefined;
}

/** Zugriff auf die Argumente beim Rendern. null heißt: fehlt oder passt nicht, dann gilt der Rückfall. */
interface Fill {
  /** Ist das Argument der eigene Platz? */
  me: (k: string) => boolean;
  /** Steht das Argument überhaupt da? */
  has: (k: string) => boolean;
  /** Name zur Platz-ID, „Jemand“ bei unbekannter ID */
  name: (k: string) => string | null;
  num: (k: string) => number | null;
  game: (k: string) => string | null;
}

/** Text mit Platzhaltern ({n}, {min}, {max}, {game} aus `g`, {p}, {on}) oder Funktion für Blickwinkel und Mehrzahl. */
type Tpl = string | ((f: Fill) => string | null);

const NUM_WORD: Readonly<Record<number, string>> = { 2: 'two' };
/** Yacht: upper fields, "to the Fours" */
const PA_UPPER_DAT: Readonly<Record<number, string>> = {
  1: 'Ones',
  2: 'Twos',
  3: 'Threes',
  4: 'Fours',
  5: 'Fives',
  6: 'Sixes',
};

export const REJECT_TEXT: Readonly<Record<RejectCode, Tpl>> = {
  'any.unknown': 'Unknown action.',
  'any.notSeated': "You're not at this table.",
  'any.noSuchSeat': "That person isn't at the table anymore.",
  'any.hostOnly': 'Only the host can do that.',
  'any.lobbyOnly': 'That only works before the start.',
  'any.running': 'The game is already on.',
  'any.notStarted': "The game hasn't even started yet.",
  'any.over': 'The game is over.',
  'any.roundOver': 'The round is over.',
  'any.notYourTurn': "It's not your turn.",
  'any.cardGone': "That card isn't there anymore.",
  'any.pickCard': 'Pick a card first.',
  'any.sameRank': 'Only cards of the same rank go together.',
  'any.notPlaying': "You're not playing this game.",
  'any.done': "You're already done.",
  'any.ready': 'You already tapped Ready.',
  'any.allHere': (f) => {
    if (!f.has('p')) return "Everyone's here.";
    if (f.me('p')) return "You're back.";
    const p = f.name('p');
    return p && `${p} is back.`;
  },
  'any.noDrop': "That doesn't go there.",
  'seat.tooFew': (f) => {
    const n = f.num('min');
    return n == null ? null : `You need at least ${NUM_WORD[n] ?? n} people at the table.`;
  },
  'seat.tooMany': '{game} works with {max} people at most.',
  'seat.full': 'The table is full.',
  'seat.fullPlaying': 'The game is already on and all seats are taken.',
  'seat.taken': 'That seat is already taken.',
  'seat.kicked': "The host kicked you out. You can't come back to this table.",
  'seat.slow': "You weren't ready in time, so your seat is gone. Feel free to sit down again.",
  'seat.seal':
    "Your seat is still there, but this table plays for coins and doesn't know this device. Come back on the device you sat down with.",
  'seat.knockNo': "The host won't let you in this time. Maybe next game.",
  'seat.knockLate': 'Nobody opened up. Knock again later.',
  'seat.knockBusy': 'Someone else is knocking right now. Try again in a moment.',
  'net.oldPage': 'This table is playing {game}. Reload the page to join in.',
  'net.update': 'This table runs a newer version. Reload the page to join in.',
  'net.hostOld':
    'This table still runs an older version. You can get in after this game at the latest, just try again then.',
  'net.loading': '{game} is still loading. One moment.',
  'open.chat': 'Only quick phrases here.',
  'open.name': 'That name stays out. Pick a different one.',
  'open.names': "A name at the table doesn't fit open tables.",
  'open.private': "This table isn't open anymore.",
  'open.locked': 'A stranger is sitting here, so the table stays open for now.',
  'open.device': "Your device can't be recognized here. Reload the page.",
  'open.game': 'This open table sticks with {game}.',
  'open.turn': 'Open tables only allow {min} to {max} seconds per turn.',
  'open.rules': (f) =>
    f.num('max')
      ? `Open tables allow at most ${f.num('max')} house rules.`
      : 'House rules at open tables need Premium in the app.',
  'open.seats': 'Open tables seat {max} people at most.',
  'sh.swapOver': 'Swapping only works before the start.',
  'sh.swapping': "Swapping first. We start once everyone's done swapping.",
  'sh.noFour': "You don't have a 4.",
  'sh.winClosed': 'Too late, the first card is already down.',
  'sh.blindOnly': "That doesn't work with face-down cards.",
  'sh.bombWin': 'Hold on, the 4s are still being thrown in.',
  'sh.bombLate': "Too late, that doesn't work anymore.",
  'sh.cutOff': 'Bombs are off at this table.',
  'sh.winLock': 'Wait a sec, everyone gets to throw in their 4s first.',
  'sh.handFirst': 'Play your hand first.',
  'sh.noFit': "That card doesn't go on the pile.",
  'sh.pileEmpty': 'The pile is empty. Just play a card.',
  'sh.blindLast': 'Play your hand and face-up cards first.',
  'sh.luckOff': 'Trying your luck from the deck is off at this table.',
  'sh.luckEmpty': 'The deck is empty.',
  'dk.defending': "You're defending right now.",
  'dk.notLead': 'Someone else attacks first.',
  'dk.rankNotOnTable': 'You can only pile on with ranks already on the table.',
  'dk.passed': 'You passed. You can pile on again once a new rank shows up or someone picks up.',
  'dk.passedTake': "You passed. You're not piling on to this attack.",
  'dk.room': (f) => {
    const n = f.num('n');
    if (n == null) return null;
    if (n <= 0) return 'This attack is full.';
    return n === 1 ? 'Only one more card fits in this attack.' : `Only ${n} more cards fit in this attack.`;
  },
  'dk.transferOff': 'Transfer is off at this table.',
  'dk.notDefender': 'Only the defender can do that.',
  'dk.transferLate': 'Already beaten, too late to transfer.',
  'dk.taking': "You're already picking up.",
  'dk.tableEmpty': 'Nothing on the table yet.',
  'dk.transferRank': 'You can only transfer with the same rank.',
  'dk.nextShort': (f) => {
    const p = f.name('p');
    const n = f.num('n');
    if (!p || f.me('p')) return "The next person doesn't have enough cards for that.";
    return n == null ? `${p} doesn't have enough cards for that.` : `${p} only has ${n} ${n === 1 ? 'card' : 'cards'}.`;
  },
  'dk.pairGone': "That card isn't on the table.",
  'dk.beaten': 'That card is already beaten.',
  'dk.noBeat': "That card doesn't beat it.",
  'dk.allBeaten': 'Everything is beaten.',
  'dk.leadFirst': 'You have to attack first.',
  'dk.openCards': 'Everything has to be beaten first.',
  'dk.noTarget': "That card doesn't beat any open attack.",
  'dk.pickPair': 'Tap the attack you want to beat.',
  'dk.oneCard': 'You beat a card with exactly one card.',
  'dk.dropPair': 'Drag the card onto the attack you want to beat.',
  'dk.notNear': (f) =>
    f.name('p') && !f.me('p')
      ? `Only the neighbors of ${f.name('p')} can add cards.`
      : 'Only the neighbors can add cards.',
  'dk.showOff': 'Showing a trump is off at this table.',
  'dk.showNone': 'You can only show the trump of the same rank.',
  'dk.shown': 'You already showed that trump in this attack.',
  'dk.sixOff': 'Swapping the lowest trump is off at this table.',
  'dk.sixNone': 'You need the lowest trump to swap.',
  'dk.sixGone': "There's no trump left under the deck.",
  'cb.peekOver': 'The first look only works at the start of the round.',
  'cb.pickTwo': (f) => (f.num('n') === 1 ? 'Pick one of your cards.' : 'Pick two of your cards.'),
  'cb.peeking': 'Everyone looks at their two cards first.',
  'cb.drawn': 'You already drew.',
  'cb.pileNoCards': "You can't take from the discard pile without cards of your own. Draw from the deck.",
  'cb.pileEmpty': 'The discard pile is empty.',
  'cb.deckEmpty': 'The deck is empty.',
  'cb.caboLate': 'You can only call Peek instead of drawing.',
  'cb.called': 'Peek was already called.',
  'cb.drawFirst': 'Draw a card first.',
  'cb.mustSwap': 'A card from the discard pile has to be swapped in.',
  'cb.noPeek': 'You can only look with a 7 or 8.',
  'cb.pickOwn': 'Pick one of your cards.',
  'cb.noSpy': 'Spying only works with a 9 or 10.',
  'cb.pickOther': "Pick someone else's card.",
  'cb.noBlind': 'Blind swaps only work with a Jack or Queen.',
  'cb.pickPair': (f) =>
    f.has('n') ? 'Pick two cards from two different people.' : 'Pick one of your cards and one of theirs.',
  'cb.pickSwap': 'Pick the cards you want to swap.',
  'cb.snapOff': 'Snapping is off at this table.',
  'cb.snapLate': "Too late, there's a different card on top now.",
  'cb.finishTurn': 'Finish your turn first.',
  'cb.noKing': 'Look and swap only works with a black King.',
  'cb.noTrade': 'Look at one of your cards and one of theirs first.',
  'cb.kingGone': 'One of the two cards is gone, you can only keep now.',
  'cb.guarded': (f) => (f.has('p') ? `${f.name('p')} called, their cards are protected.` : null),
  'cb.guardSelf': 'You called, so no more snapping for you either.',
  'cb.stealOff': "Snapping other people's cards is off at this table.",
  'cb.pickGive': 'Pick the card of yours you give away for it.',
  'cb.amongOff': 'At this table you only swap with a card of your own.',
  'pa.noRoll': 'Roll first.',
  // Save rolls: `n` is the number of all rolls in this turn
  'pa.noRolls': (f) =>
    f.num('n')
      ? `You've used all ${f.num('n')} rolls. Score a box now.`
      : "You've rolled three times already. Score a box now.",
  'pa.allHeld': 'All dice are held. Release one or score a box.',
  'pa.taken': 'That box is already scored.',
  'pa.noField': "That box doesn't exist in this game.",
  'pa.noDie': "That die doesn't exist.",
  'pa.joker': (f) => {
    const n = PA_UPPER_DAT[f.num('n') ?? 0];
    return n ? `This Yacht goes in the ${n} first.` : 'This Yacht goes in its upper box first.';
  },
  'pa.jokerLow': 'While a lower box is open, the Yacht goes down there.',
  'pa.stich': 'In a roll-off only a roll with all five dice counts.',
  'pa.open': 'In the opening roll only a roll with all five dice counts.',
  'pa.callFirst': 'Call a box first, then keep rolling.',
  'pa.called': 'Called is called. That box is set.',
  'pa.callDone': 'You already called.',
  'pa.noCall': 'Calling only works with the “Call it” house rule.',
  'pa.order': 'Top to bottom, so the topmost open box first.',
  'pa.five': "It doesn't get better than this. Score your Yacht.",
  'sc.noRoll': 'Roll first.',
  'sc.noDie': "That die doesn't exist.",
  'sc.fixed': 'That one stays out. No take-backs.',
  'sc.onesOnly': 'Only ones may go out at this table.',
  'sc.allHeld': 'All three are out. Take one back or stand.',
  'sc.must': 'Flip your sixes and you have to roll again.',
  'sc.noSixes': 'You can only flip two sixes from the same roll.',
  'sc.lift': 'Cups go up first.',
  // Rommé
  'ro.drawFirst': 'Draw a card first.',
  'ro.drawn': 'You already drew.',
  'ro.pileEmpty': 'The discard pile is empty.',
  'ro.pileLocked': "You can only take from the discard pile once you've laid down.",
  'ro.noMeld': "That's neither a run nor a set.",
  'ro.tooShort': 'A meld needs at least three cards.',
  'ro.sameSuit': 'Each suit only goes into a set once.',
  'ro.setFull': 'That set already has all four suits.',
  'ro.aceMid': 'The Ace goes before the 2 or after the King, not in between.',
  'ro.jokers': 'Jokers have to be outnumbered.',
  'ro.jokerPair': "Two jokers can't sit next to each other.",
  'ro.points': (f) => {
    const n = f.num('n');
    return n == null
      ? null
      : n === 1
        ? 'You need 1 more point for your first meld.'
        : `You need ${n} more points for your first meld.`;
  },
  'ro.pure': "At this table your first meld can't include jokers.",
  'ro.addLate': "You can only add cards once you've laid down yourself.",
  'ro.noFit': "That card doesn't fit this meld.",
  'ro.jokerCard': 'You need the exact card this joker stands for.',
  'ro.jokerSet': 'In a set that only works if all four suits are there afterwards.',
  'ro.jokerBack': 'Lay the swapped joker back down first.',
  'ro.keepOne': 'Keep one card, you go out by discarding it.',
  'ro.jokerDrop': 'You can only discard a joker as your last card.',
  'ro.sameCard': 'You only just took that one. Discard another.',
  'ro.fixed': "Once you've discarded, melds stay put.",
  'ro.knockOff': 'Knocking is off at this table.',
  'ro.knockLate': 'Too late, that card is gone.',
  'ro.knockTurn': "It's your turn, just take it.",
  'ro.knockOwn': 'You discarded that one yourself. Gone is gone.',
  'sz.chosen': 'The cards are dealt, no more choosing now.',
  'sz.dealerOnly': 'The dealer decides that.',
  'sz.choosing': (f) => {
    if (!f.has('p')) return 'First the dealer decides if the cards stay.';
    if (f.me('p')) return 'First you decide whether your cards stay.';
    const p = f.name('p');
    return p && `First ${p} decides whether the cards stay.`;
  },
  'sz.knocked': 'Someone already knocked.',
  'sz.knockEarly': "You can't knock until everyone's had a turn.",
  'sz.noPass': 'Passing is off at this table. Swap or knock.',
  'bet.closed': 'Betting only works during the game.',
  'bet.notDone': "You can bet once you're done.",
  'bet.twice': 'You already placed your bet.',
  'bet.targetDone': (f) => {
    if (f.me('p')) return "You're already done. Bet on someone else.";
    const p = f.name('p');
    return p && `${p} is already done. Bet on someone else.`;
  },
  'host.self': "You're already the host.",
  'host.bot': "An AI can't be host.",
  'host.offline': "That person isn't connected right now.",
  'host.unknown': "That person isn't at the table anymore.",
  'vote.fixed': 'This open table sticks with {game}, no voting here.',
  'heart.self': "Giving yourself a heart doesn't count. Who else was funny tonight?",
  'heart.bot': 'The AI never laughs along. Your heart goes to a human.',
  'heart.unknown': "That person wasn't at the table tonight.",
  'chat.word': 'That word stays out. Say it differently.',
  'stake.fixed': 'The stake has been fixed since the table opened.',
  'stake.noAcc': 'One moment, your account is just sitting down.',
  'stake.wait': 'It starts as soon as everyone is ready.',
  'stake.app': 'This table plays for coins, that only works in the app.',
  'stake.soon': 'This game is about to start. Try again when it is over.',
  'stake.low': "You don't have enough coins for that.",
  'stake.locked': "You can't play for coins right now.",
  'stake.refund': "You still have a refund pending, so you can't play for coins until it's done.",
  'stake.dir': "The stake can't be checked right now, so the game is waiting. Try again in a moment.",
  'stake.proof': "Your account couldn't be confirmed at this seat. Are you still sitting somewhere else?",
  'stake.table': "This table can't play for coins right now. Nothing was taken for the next game.",
  'stake.unpaid':
    "Your stake didn't arrive, so nothing was taken. The AI finishes the game for you, and you're welcome back for the next one.",
  'stake.pot': 'The stakes go into the pot first.',
  'acc.taken': 'This account is already in another seat.',
  'acc.locked': 'The account in this seat is fixed until the game ends.',
};

/** Argumente nie roh einsetzen: Namen über die Platz-ID, Spiele über GAME_NAME, Zahlen nur endlich. */
function fillOf(a: RejectArgs | undefined, ctx: RejectCtx): Fill {
  const id = (k: string): string | null => {
    const v = a?.[k];
    return typeof v === 'string' && v.length > 0 && v.length <= 40 ? v : null;
  };
  return {
    me: (k) => {
      const v = id(k);
      return !!v && v === ctx.me;
    },
    has: (k) => a?.[k] != null,
    name: (k) => {
      const v = id(k);
      return v ? (ctx.name(v) ?? 'Someone') : null;
    },
    num: (k) => {
      const v = a?.[k];
      return typeof v === 'number' && Number.isFinite(v) ? v : null;
    },
    game: (k) => {
      const v = a?.[k];
      return isGame(v) ? GAME_NAME[v] : null;
    },
  };
}

function render(r: Reject, ctx: RejectCtx): string | null {
  const tpl = REJECT_TEXT[r.e];
  if (tpl == null) return null;
  const f = fillOf(r.a, ctx);
  if (typeof tpl === 'function') return tpl(f);
  let ok = true;
  const out = tpl.replace(/\{(\w+)\}/g, (_, k: string) => {
    const v = k === 'game' ? f.game('g') : k === 'p' || k === 'on' ? f.name(k) : f.num(k);
    if (v == null) ok = false;
    return String(v ?? '');
  });
  return ok ? out : null;
}

/**
 * Text zur Ablehnung aus Sicht von `ctx.me`. Unbekannter Code (Gastgeber neuer als Gast), fehlendes oder krummes
 * Argument: dann steht `fallback` da.
 */
export function rejectText(
  r: Reject | null | undefined,
  ctx: RejectCtx,
  fallback = 'That does not work right now.',
): string {
  if (r == null) return '';
  return (isReject(r) && render(r, ctx)) || fallback;
}

/** Blickwinkel und Namen aus einer Ansicht. Beim Beitritt gibt es noch keine, dann ohne Namen. */
export function ctxOfView(v: View | null | undefined): RejectCtx {
  return { me: v?.me ?? '', name: (id) => v?.players.find((p) => p.id === id)?.name };
}

/** Blickwinkel einer bestimmten Person aus dem vollen Zustand, beim Gastgeber für den Text an einen Gast. */
export function ctxOfState(st: State | null | undefined, me: string): RejectCtx {
  return { me, name: (id) => st?.players.find((p) => p.id === id)?.name };
}

/** Fürs Protokoll: Text und Code mit Argumenten, Platz-IDs stehen dort als ID. */
export function rejectLog(r: Reject | null | undefined, ctx?: RejectCtx): string {
  if (r == null) return '';
  const args = Object.entries(r.a ?? {})
    .map(([k, v]) => ` ${k}=${v}`)
    .join('');
  return `${rejectText(r, ctx ?? { me: '', name: (id) => id })} [${r.e}${args}]`;
}
