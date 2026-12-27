/* Mau-Mau: Sätze im Verlauf und Gründe. Laden mit dem Stück (src/ui/maumau/index.ts), im Einstieg wäre kein Platz */
import { rankOf, suitOf } from '../../game/cards';
import { LOSER_MARK, LOSER_NAME } from '../../game/games';
import type { MmLog } from '../../game/maumau-typen';
import type { Suit } from '../../game/types';
import { num, type LogLine, type LogTexts } from './log';
import type { Fill, MmReject, Tpl } from './reject';
import { RANK_NAME, SUIT_NAME } from './table';

/** Wert, wie man ihn sagt: „9“, „Bube“ */
const rank = (r: string): string => (Number(r) ? r : (RANK_NAME[r] ?? r));
const suit = (s: string): string => SUIT_NAME[s as Suit] ?? s;

export const MM_LOG: LogTexts<MmLog['k']> = {
  mmdeal: (t, e) => ['round', 'Runde ' + num(e.r) + ' · ' + t.nm(e.start) + t.vb(e.start, ' fängst an', ' fängt an')],
  mmplay: (t, e): LogLine => [
    '',
    t.who(e.p, e.name) +
      t.vb(e.p, ' legst ', ' legt ') +
      t.card(e.c) +
      (e.rev ? ' und ' + t.vb(e.p, 'drehst', 'dreht') + ' die Richtung' : '') +
      (e.pen ? `, die Strafe steht bei ${num(e.pen)}.` : '.'),
  ],
  mmwish: (t, e) => [
    '',
    (e.auto ? 'Zeit um. ' : '') + t.who(e.p, e.name) + t.vb(e.p, ' wünschst dir ', ' wünscht sich ') + suit(e.s) + '.',
  ],
  mmdraw: (t, e) => [
    '',
    t.who(e.p, e.name) +
      (num(e.cnt)
        ? t.vb(e.p, ' ziehst ', ' zieht ') + (num(e.cnt) === 1 ? 'eine Karte.' : num(e.cnt) + ' Karten.')
        : t.vb(e.p, ' hast Glück', ' hat Glück') + ', es gibt keine Karten mehr zum Ziehen.'),
  ],
  mmsit: (t, e) => ['', t.who(e.p, e.name) + t.vb(e.p, ' setzt aus.', ' setzt aus.')],
  mmpass: (t, e) => [
    '',
    t.who(e.p, e.name) + t.vb(e.p, ' legst nichts und ziehst nichts.', ' legt nichts und zieht nichts.'),
  ],
  mmmix: () => ['', 'Der Stapel ist leer, die Ablage wird gemischt.'],
  mmmau: (t, e) => ['', t.who(e.p, e.name) + t.vb(e.p, ' rufst „Mau“.', ' ruft „Mau“.')],
  mmforgot: (t, e) => [
    'big',
    t.who(e.p, e.name) +
      t.vb(e.p, ' hast', ' hat') +
      ' „Mau“ vergessen' +
      (num(e.cnt)
        ? ' und ' + t.vb(e.p, 'ziehst ', 'zieht ') + (num(e.cnt) === 1 ? 'eine Strafkarte.' : 'zwei Strafkarten.')
        : ', aber es ist keine Karte mehr da.'),
  ],
  mmout: (t, e) => [
    'big',
    'Mau-Mau! ' +
      t.who(e.p, e.name) +
      t.vb(e.p, ' hast', ' hat') +
      ' keine Karten mehr' +
      (e.jack ? ', die letzte war ein Bube.' : '.'),
  ],
  mmstop: (_t, e) => [
    '',
    e.how === 'brake'
      ? 'Genug Züge für eine Runde, jetzt wird gezählt.'
      : 'Niemand kann mehr legen oder ziehen, jetzt wird gezählt.',
  ],
  mmscore: (t, e) => [
    '',
    Object.entries(e.pts ?? {})
      .map(([id, n]) => `${t.nm(id)} ${num(n)}`)
      .join(', ') + ' Punkte in dieser Runde.',
  ],
  mmend: (t, e) => [
    'big',
    (e.p
      ? `${LOSER_MARK.maumau} ${t.who(e.p, e.name)}${t.vb(e.p, ' bist der ', ' ist der ')}${LOSER_NAME.maumau}! `
      : `Hinten liegen mehrere gleichauf, einen ${LOSER_NAME.maumau} gibt es diesmal nicht. `) +
      (e.w
        ? '👑 ' +
          t.who(e.w) +
          (e.again
            ? t.vb(e.w, ' verteidigst die Krone.', ' verteidigt die Krone.')
            : t.vb(e.w, ' holst dir die Krone.', ' holt sich die Krone.'))
        : 'Vorne liegen mehrere gleichauf, die Krone bleibt, wo sie ist.'),
  ],
};

export const MM_REJECT: Readonly<Record<MmReject, Tpl>> = {
  'mm.noMatch': (f: Fill) => {
    const top = f.raw('top');
    return top ? `Die passt nicht. Gefragt ist ${suit(suitOf(top))} oder ${rank(rankOf(top))}.` : 'Die passt nicht.';
  },
  'mm.wish': (f: Fill) => {
    const s = f.raw('s');
    return s ? `Gewünscht ist ${suit(s)}.` : 'Gewünscht ist eine andere Farbe.';
  },
  'mm.jackJack': 'Bube auf Bube stinkt!',
  'mm.sevenOnly': 'Jetzt hilft nur eine 7. Oder ziehen.',
  'mm.sevenJack': 'Auch der Bube rettet dich nicht vor der 7.',
  'mm.sevenOff': 'Weitergeben ist an diesem Tisch aus. Zieh deine zwei Karten.',
  'mm.eightOnly': 'Jetzt hilft nur eine 8. Oder aussetzen.',
  'mm.drawnOnly': 'Jetzt geht nur die Karte, die du gerade gezogen hast.',
  'mm.drawn': 'Du hast schon gezogen.',
  'mm.noKeep': 'Zieh zuerst eine Karte.',
  'mm.noSit': 'Aussetzen musst du nur nach einer 8.',
  'mm.pickSuit': 'Wünsch dir zuerst eine Farbe.',
  'mm.noWish': 'Eine Farbe wünschst du dir nur mit einem Buben.',
  'mm.lastSpecial': '7, 8 und Bube dürfen hier nicht die letzte Karte sein.',
  'mm.mauEarly': 'So weit bist du noch nicht.',
  'mm.mauDone': 'Du hast schon gerufen. Einmal reicht.',
  'mm.mauLate': 'Zu spät, die Strafkarten sind schon da.',
  'mm.empty': 'Es gibt keine Karten mehr zum Ziehen.',
};
