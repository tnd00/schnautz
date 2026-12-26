/*
 * Texte zu den Ablehnungscodes (src/game/reject.ts). Eine Vorlage pro Code, der Record erzwingt das. Der Wortlaut
 * bleibt im Umbau so nah wie möglich am alten Text (Entscheidung E2). Drei Vorlagen sind eingefroren, weil Gäste von
 * 2.6 an ihnen erkennen, ob die Einladung bleibt: „Der Tisch ist voll.“, „alle Plätze sind besetzt“ und
 * „Lade die Seite neu“. Gerendert wird als reiner Text, wer ihn in HTML setzt, maskiert ihn selbst.
 */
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

const NUM_WORD: Readonly<Record<number, string>> = { 2: 'zwei' };
/** Pasch: obere Felder im Dativ Plural, „zu den Vierern“ */
const PA_UPPER_DAT: Readonly<Record<number, string>> = {
  1: 'Einern',
  2: 'Zweiern',
  3: 'Dreiern',
  4: 'Vierern',
  5: 'Fünfern',
  6: 'Sechsern',
};

export const REJECT_TEXT: Readonly<Record<RejectCode, Tpl>> = {
  'any.unknown': 'Unbekannte Aktion.',
  'any.notSeated': 'Du sitzt nicht an diesem Tisch.',
  'any.noSuchSeat': 'Die Person sitzt nicht mehr am Tisch.',
  'any.hostOnly': 'Nur der Gastgeber kann das.',
  'any.lobbyOnly': 'Das geht nur vor dem Start.',
  'any.running': 'Die Partie läuft schon.',
  'any.notStarted': 'Die Partie hat noch gar nicht angefangen.',
  'any.over': 'Die Partie ist vorbei.',
  'any.roundOver': 'Die Runde ist vorbei.',
  'any.notYourTurn': 'Du bist gerade nicht dran.',
  'any.cardGone': 'Die Karte ist nicht mehr da.',
  'any.pickCard': 'Wähle zuerst eine Karte.',
  'any.sameRank': 'Zusammen geht nur mit gleichem Wert.',
  'any.notPlaying': 'Du spielst diese Partie nicht mit.',
  'any.done': 'Du bist schon fertig.',
  'any.ready': 'Du hast dich schon bereit gemeldet.',
  'any.allHere': (f) => {
    if (!f.has('p')) return 'Alle sind da.';
    if (f.me('p')) return 'Du bist wieder da.';
    const p = f.name('p');
    return p && `${p} ist wieder da.`;
  },
  'any.noDrop': 'Da passt das nicht hin.',
  'seat.tooFew': (f) => {
    const n = f.num('min');
    return n == null ? null : `Ihr braucht mindestens ${NUM_WORD[n] ?? n} Leute am Tisch.`;
  },
  'seat.tooMany': '{game} geht mit höchstens {max} Leuten.',
  'seat.full': 'Der Tisch ist voll.',
  'seat.fullPlaying': 'Die Partie läuft schon und alle Plätze sind besetzt.',
  'seat.taken': 'Dieser Platz ist schon besetzt.',
  'seat.kicked': 'Der Gastgeber hat dich rausgeworfen. An diesen Tisch kommst du nicht mehr zurück.',
  'seat.slow': 'Du warst nicht rechtzeitig bereit, dein Platz ist weg. Setz dich gern wieder dazu.',
  'seat.seal':
    'Dein Platz ist noch da, aber hier geht es um Coins und dieses Gerät kennt der Tisch nicht. Komm mit dem Gerät zurück, mit dem du dich gesetzt hast.',
  'seat.knockNo': 'Der Gastgeber lässt dich diesmal nicht rein. Nächste Partie vielleicht.',
  'seat.knockLate': 'Keiner hat aufgemacht. Klopf später nochmal an.',
  'seat.knockBusy': 'Da klopft gerade schon jemand. Versuch es gleich nochmal.',
  'net.oldPage': 'An diesem Tisch läuft {game}. Lade die Seite neu, dann kannst du mitspielen.',
  // Wortteil „Lade die Seite neu“ eingefroren: Gäste von 2.7 kennen den Code nicht und lesen nur msg (keepsInvite)
  'net.update': 'An diesem Tisch läuft eine neuere Version. Lade die Seite neu, dann kannst du mitspielen.',
  'net.hostOld':
    'An diesem Tisch läuft noch eine ältere Version. Spätestens nach der Partie kommst du hinein, versuch es dann noch einmal.',
  'net.loading': '{game} lädt noch. Einen Moment.',
  'open.chat': 'Hier gibt es nur Kurzsprüche.',
  'open.name': 'So ein Name bleibt hier draußen. Such dir einen anderen aus.',
  'open.names': 'Ein Name am Tisch passt nicht zu offenen Tischen.',
  'open.private': 'Dieser Tisch ist nicht mehr offen.',
  'open.locked': 'Hier sitzt gerade jemand Fremdes, so lange bleibt der Tisch offen.',
  'open.device': 'Dein Gerät lässt sich hier nicht erkennen. Lade die Seite neu.',
  'open.game': 'Dieser offene Tisch bleibt bei {game}.',
  'open.turn': 'An offenen Tischen gehen nur {min} bis {max} Sekunden pro Zug.',
  'open.rules': (f) =>
    f.num('max')
      ? `An offenen Tischen gehen höchstens ${f.num('max')} Sonderregeln.`
      : 'Sonderregeln gibt es an offenen Tischen nur mit Premium in der App.',
  'open.seats': 'An offenen Tischen sitzen höchstens {max} Leute.',
  'sh.swapOver': 'Tauschen geht nur vor dem Start.',
  'sh.swapping': "Erst wird getauscht. Los geht's, wenn alle fertig getauscht haben.",
  'sh.noFour': 'Du hast keine 4.',
  'sh.winClosed': 'Zu spät, die erste Karte liegt schon.',
  'sh.blindOnly': 'Mit verdeckten Karten geht das nicht.',
  'sh.bombWin': 'Moment, die 4er werden noch reingeworfen.',
  'sh.bombLate': 'Zu spät, das geht nicht mehr.',
  'sh.cutOff': 'Bomben sind an diesem Tisch aus.',
  'sh.winLock': 'Kurz warten, erst dürfen alle ihre 4er reinwerfen.',
  'sh.handFirst': 'Erst die Handkarten ausspielen.',
  'sh.noFit': 'Die Karte passt nicht auf den Stapel.',
  'sh.pileEmpty': 'Der Stapel ist leer. Leg einfach eine Karte.',
  'sh.blindLast': 'Erst Hand und offene Karten spielen.',
  'sh.luckOff': 'Vom Stapel probieren ist an diesem Tisch aus.',
  'sh.luckEmpty': 'Der Nachziehstapel ist leer.',
  'dk.defending': 'Du verteidigst gerade.',
  'dk.notLead': 'Zuerst greift jemand anderes an.',
  'dk.rankNotOnTable': 'Nachlegen geht nur mit Werten, die schon auf dem Tisch liegen.',
  'dk.passed': 'Du hast gepasst. Nachlegen geht erst wieder bei einem neuen Wert oder wenn aufgenommen wird.',
  'dk.passedTake': 'Du hast gepasst. In diesen Angriff legst du nichts mehr nach.',
  'dk.room': (f) => {
    const n = f.num('n');
    if (n == null) return null;
    if (n <= 0) return 'Dieser Angriff ist voll.';
    return n === 1 ? 'In diesen Angriff darf nur noch eine Karte.' : `In diesen Angriff dürfen nur noch ${n} Karten.`;
  },
  'dk.transferOff': 'Weiterschieben ist an diesem Tisch aus.',
  'dk.notDefender': 'Das kann nur, wer verteidigt.',
  'dk.transferLate': 'Schon geschlagen, Schieben geht nicht mehr.',
  'dk.taking': 'Du nimmst schon auf.',
  'dk.tableEmpty': 'Noch liegt nichts auf dem Tisch.',
  'dk.transferRank': 'Weiterschieben geht nur mit dem gleichen Wert.',
  'dk.nextShort': (f) => {
    const p = f.name('p');
    const n = f.num('n');
    if (!p || f.me('p')) return 'Der Nächste hat dafür zu wenige Karten.';
    return n == null ? `${p} hat dafür zu wenige Karten.` : `${p} hat nur ${n} ${n === 1 ? 'Karte' : 'Karten'}.`;
  },
  'dk.pairGone': 'Diese Karte liegt nicht auf dem Tisch.',
  'dk.beaten': 'Diese Karte ist schon geschlagen.',
  'dk.noBeat': 'Die Karte schlägt das nicht.',
  'dk.allBeaten': 'Alles ist geschlagen.',
  'dk.leadFirst': 'Du musst zuerst angreifen.',
  'dk.openCards': 'Erst muss alles geschlagen sein.',
  'dk.noTarget': 'Diese Karte schlägt keinen offenen Angriff.',
  'dk.pickPair': 'Tippe den Angriff an, den du schlagen willst.',
  'dk.oneCard': 'Schlagen geht mit genau einer Karte.',
  'dk.dropPair': 'Zieh die Karte auf den Angriff, den du schlagen willst.',
  'dk.notNear': (f) =>
    f.name('p') && !f.me('p')
      ? `Nachlegen dürfen nur die Nachbarn von ${f.name('p')}.`
      : 'Nachlegen dürfen nur die Nachbarn.',
  'dk.showOff': 'Trumpf zeigen ist an diesem Tisch aus.',
  'dk.showNone': 'Zeigen geht nur mit dem Trumpf vom gleichen Wert.',
  'dk.shown': 'Diesen Trumpf hast du in diesem Angriff schon gezeigt.',
  'dk.sixOff': 'Den kleinsten Trumpf tauschen ist an diesem Tisch aus.',
  'dk.sixNone': 'Zum Tauschen brauchst du den kleinsten Trumpf.',
  'dk.sixGone': 'Unter dem Stapel liegt kein Trumpf mehr.',
  'cb.peekOver': 'Ansehen geht nur zu Beginn der Runde.',
  'cb.pickTwo': (f) => (f.num('n') === 1 ? 'Wähle eine deiner Karten.' : 'Wähle zwei deiner Karten.'),
  'cb.peeking': 'Erst sehen sich alle ihre zwei Karten an.',
  'cb.drawn': 'Du hast schon gezogen.',
  'cb.pileNoCards': 'Ohne eigene Karten kannst du die Ablage nicht nehmen. Zieh vom Stapel.',
  'cb.pileEmpty': 'Die Ablage ist leer.',
  'cb.deckEmpty': 'Der Stapel ist leer.',
  'cb.caboLate': 'Spick rufst du statt zu ziehen.',
  'cb.called': 'Spick wurde schon gerufen.',
  'cb.drawFirst': 'Zieh zuerst eine Karte.',
  'cb.mustSwap': 'Eine Karte von der Ablage musst du tauschen.',
  'cb.noPeek': 'Ansehen geht nur mit einer 7 oder 8.',
  'cb.pickOwn': 'Wähle eine deiner Karten.',
  'cb.noSpy': 'Ausspionieren geht nur mit einer 9 oder 10.',
  'cb.pickOther': 'Wähle eine Karte von jemand anderem.',
  'cb.noBlind': 'Blind tauschen geht nur mit Bube oder Dame.',
  // `n`: Zusatzregel „Fremde Karten tauschen“, dann müssen es nur zwei verschiedene Leute sein
  'cb.pickPair': (f) =>
    f.has('n') ? 'Wähle zwei Karten von zwei verschiedenen Leuten.' : 'Wähle eine eigene und eine fremde Karte.',
  'cb.pickSwap': 'Wähle die Karten, die du tauschen willst.',
  'cb.snapOff': 'Schnappen ist an diesem Tisch aus.',
  'cb.snapLate': 'Zu spät, oben liegt schon eine andere Karte.',
  'cb.finishTurn': 'Spiel erst deinen Zug zu Ende.',
  'cb.noKing': 'Ansehen und tauschen geht nur mit einem schwarzen König.',
  'cb.noTrade': 'Sieh dir zuerst eine eigene und eine fremde Karte an.',
  'cb.kingGone': 'Eine der beiden Karten ist inzwischen weg, du kannst nur noch behalten.',
  'cb.guarded': (f) => (f.has('p') ? `${f.name('p')} hat gerufen, die Karten sind geschützt.` : null),
  'cb.guardSelf': 'Du hast gerufen, jetzt schnappst auch du nicht mehr.',
  'cb.stealOff': 'Fremde Karten schnappen ist an diesem Tisch aus.',
  'cb.pickGive': 'Wähle die eigene Karte, die du dafür abgibst.',
  'cb.amongOff': 'An diesem Tisch tauschst du nur mit einer eigenen Karte.',
  'pa.noRoll': 'Erst würfeln.',
  // Würfe aufsparen: `n` ist die Zahl aller Würfe in diesem Zug
  'pa.noRolls': (f) =>
    f.num('n')
      ? `Du hast alle ${f.num('n')} Würfe verbraucht. Trag jetzt ein Feld ein.`
      : 'Du hast schon dreimal gewürfelt. Trag jetzt ein Feld ein.',
  'pa.allHeld': 'Alle Würfel sind gehalten. Gib einen frei oder trag ein Feld ein.',
  'pa.taken': 'Dieses Feld ist schon eingetragen.',
  'pa.noField': 'Dieses Feld gibt es in dieser Partie nicht.',
  'pa.noDie': 'Diesen Würfel gibt es nicht.',
  'pa.joker': (f) => {
    const n = PA_UPPER_DAT[f.num('n') ?? 0];
    return n ? `Dieser Pasch gehört zuerst zu den ${n}.` : 'Dieser Pasch gehört zuerst in sein oberes Feld.';
  },
  'pa.jokerLow': 'Solange unten ein Feld frei ist, gehört der Pasch nach unten.',
  'pa.stich': 'Beim Stechen zählt nur ein Wurf mit allen fünf Würfeln.',
  'pa.open': 'Beim Anwürfeln zählt nur ein Wurf mit allen fünf Würfeln.',
  'pa.callFirst': 'Erst ansagen, dann weiterwürfeln.',
  'pa.called': 'Angesagt ist angesagt. Das Feld steht schon fest.',
  'pa.callDone': 'Du hast schon angesagt.',
  'pa.noCall': 'Ansagen gibt es nur mit der Hausregel „Mit Ansage“.',
  'pa.order': 'Von oben nach unten: erst das oberste freie Feld.',
  'pa.five': 'Besser wird es nicht. Trag deinen Pasch ein.',
  'sc.noRoll': 'Erst würfeln.',
  'sc.noDie': 'Diesen Würfel gibt es nicht.',
  'sc.fixed': 'Der liegt fest. Rausgelegt ist rausgelegt.',
  'sc.onesOnly': 'An diesem Tisch dürfen nur Einsen raus.',
  'sc.allHeld': 'Alle drei liegen draußen. Nimm einen zurück oder lass stehen.',
  'sc.must': 'Wer Sechsen dreht, muss weiterwerfen.',
  'sc.noSixes': 'Drehen geht nur mit zwei Sechsen aus einem Wurf.',
  'sc.lift': 'Erst gehen die Becher hoch.',
  // Rommé
  'ro.drawFirst': 'Zieh zuerst eine Karte.',
  'ro.drawn': 'Du hast schon gezogen.',
  'ro.pileEmpty': 'Die Ablage ist leer.',
  'ro.pileLocked': 'Die Ablage darfst du erst nehmen, wenn du ausgelegt hast.',
  'ro.noMeld': 'Das ist weder eine Reihe noch ein Satz.',
  'ro.tooShort': 'Eine Figur braucht mindestens drei Karten.',
  'ro.sameSuit': 'In einem Satz kommt jede Farbe nur einmal vor.',
  'ro.setFull': 'Der Satz hat schon alle vier Farben.',
  'ro.aceMid': 'Das Ass steht vor der 2 oder nach dem König, nicht dazwischen.',
  'ro.jokers': 'Joker müssen in der Unterzahl sein.',
  'ro.jokerPair': 'Zwei Joker dürfen nicht nebeneinander liegen.',
  'ro.points': (f) => {
    const n = f.num('n');
    return n == null
      ? null
      : n === 1
        ? 'Zum ersten Auslegen fehlt noch ein Punkt.'
        : `Zum ersten Auslegen fehlen noch ${n} Punkte.`;
  },
  'ro.pure': 'An diesem Tisch legst du beim ersten Mal ohne Joker aus.',
  'ro.addLate': 'Anlegen darfst du erst, wenn du selbst ausgelegt hast.',
  'ro.noFit': 'Die Karte passt nicht an diese Figur.',
  'ro.jokerCard': 'Für diesen Joker brauchst du genau die Karte, die er ersetzt.',
  'ro.jokerSet': 'Aus einem Satz geht das nur, wenn danach vier Farben liegen.',
  'ro.jokerBack': 'Leg erst den getauschten Joker wieder aus.',
  'ro.keepOne': 'Behalt eine Karte, mit dem Ablegen machst du aus.',
  'ro.jokerDrop': 'Einen Joker darfst du nur ablegen, wenn es deine letzte Karte ist.',
  'ro.sameCard': 'Die hast du gerade erst genommen. Leg eine andere ab.',
  'ro.fixed': 'Was nach dem Ablegen liegt, bleibt liegen.',
  'ro.knockOff': 'Klopfen ist an diesem Tisch aus.',
  'ro.knockLate': 'Zu spät, die Karte ist schon weg.',
  'ro.knockTurn': 'Du bist dran, nimm sie einfach.',
  'ro.knockOwn': 'Die hast du selbst abgelegt. Weg ist weg.',
  'sz.chosen': 'Die Karten sind schon verteilt, gewählt wird jetzt nicht mehr.',
  'sz.dealerOnly': 'Das entscheidet, wer gibt.',
  'sz.choosing': (f) => {
    if (!f.has('p')) return 'Erst wird entschieden, ob die Karten bleiben.';
    if (f.me('p')) return 'Erst entscheidest du, ob deine Karten bleiben.';
    const p = f.name('p');
    return p && `Erst entscheidet ${p}, ob die Karten bleiben.`;
  },
  'sz.knocked': 'Es wurde schon geklopft.',
  'sz.knockEarly': 'Klopfen geht erst, wenn jeder einmal dran war.',
  'sz.noPass': 'Schieben ist an diesem Tisch aus. Tausch oder klopf.',
  'bet.closed': 'Tippen geht nur während der Partie.',
  'bet.notDone': 'Tippen kannst du, sobald du fertig bist.',
  'bet.twice': 'Du hast schon getippt.',
  'bet.targetDone': (f) => {
    if (f.me('p')) return 'Du bist schon fertig. Tipp auf jemand anderen.';
    const p = f.name('p');
    return p && `${p} ist schon fertig. Tipp auf jemand anderen.`;
  },
  'host.self': 'Du bist schon Gastgeber.',
  'host.bot': 'Eine KI kann nicht Gastgeber werden.',
  'host.offline': 'Die Person ist gerade nicht verbunden.',
  'host.unknown': 'Die Person sitzt nicht mehr am Tisch.',
  'vote.fixed': 'Dieser offene Tisch bleibt bei {game}, abstimmen geht hier nicht.',
  'heart.self': 'Dir selbst ein Herz geben gilt nicht. Wer war heute sonst noch lustig?',
  'heart.bot': 'Die KI lacht nie mit. Dein Herz geht an einen Menschen.',
  'heart.unknown': 'Die Person war heute Abend nicht am Tisch.',
  'chat.word': 'So ein Wort bleibt hier draußen. Schreib es anders.',
  'stake.fixed': 'Der Einsatz steht seit dem Aufmachen fest.',
  'stake.noAcc': 'Einen Moment, dein Konto setzt sich gerade dazu.',
  'stake.wait': 'Es geht los, sobald alle bereit sind.',
  'stake.app': 'Hier geht es um Coins, das klappt nur in der App.',
  'stake.soon': 'Hier geht es gleich los. Versuch es nach der Partie noch einmal.',
  'stake.low': 'Dafür reichen deine Coins nicht.',
  'stake.locked': 'Um Coins kannst du gerade nicht spielen.',
  'stake.refund': 'Bei dir ist noch eine Erstattung offen, so lange geht es nicht um Coins.',
  'stake.dir': 'Der Einsatz lässt sich gerade nicht prüfen, die Partie wartet. Versuch es gleich noch einmal.',
  'stake.proof': 'Dein Konto ließ sich an diesem Platz nicht bestätigen. Sitzt du gerade noch woanders?',
  'stake.table': 'An diesem Tisch kann es gerade nicht um Coins gehen. Für die nächste Partie wurde nichts abgebucht.',
  'stake.unpaid':
    'Dein Einsatz ist nicht angekommen, abgebucht wurde nichts. Die KI spielt für dich zu Ende, zur nächsten Partie bist du wieder willkommen.',
  'stake.pot': 'Erst kommen die Einsätze in den Topf.',
  'acc.taken': 'Dieses Konto sitzt schon an einem anderen Platz.',
  'acc.locked': 'Das Konto am Platz steht bis zum Ende der Partie fest.',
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
      return v ? (ctx.name(v) ?? 'Jemand') : null;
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
export function rejectText(r: Reject | null | undefined, ctx: RejectCtx, fallback = 'Das geht gerade nicht.'): string {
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
