// Englischer Zwilling: bunt.en.ts
/* Bunt: Sätze im Verlauf und Gründe. Laden mit dem Stück (src/ui/bunt/index.ts), im Einstieg wäre kein Platz */
import { LOSER_MARK, LOSER_NAME } from '../../game/games';
import { buKind, isBuCard } from '../../game/bunt-karten';
import type { BuColor, BuLog } from '../../game/bunt-typen';
import { BU_CALL, BU_COLOR, buColor, buValue, buWord } from './bunt-namen';
import { num, type LogLine, type LogTexts } from './log';
import type { BuReject, Fill, Tpl } from './reject';

const cards = (n: number): string => (n === 1 ? 'eine Karte' : `${n} Karten`);
const word = (c: unknown): string => (isBuCard(c) ? buWord(c) : '?');
const color = (f: number | null): string => (f && Object.hasOwn(BU_COLOR, f) ? buColor(f as BuColor) : '?');

export const BU_LOG: LogTexts<BuLog['k']> = {
  budeal: (t, e) => ['round', 'Runde ' + num(e.r) + ' · ' + t.nm(e.start) + t.vb(e.start, ' fängst an', ' fängt an')],
  buplay: (t, e): LogLine => [
    '',
    (e.auto ? 'Zeit um. ' : '') +
      t.who(e.p, e.name) +
      t.vb(e.p, ' legst ', ' legt ') +
      word(e.c) +
      (e.rev ? ' und ' + t.vb(e.p, 'drehst', 'dreht') + ' die Richtung' : '') +
      (e.off ? t.vb(e.p, ' und wirfst ', ' und wirft ') + cards(num(e.off)) + ' gleich mit ab' : '') +
      (e.pen ? `, die Strafe steht bei ${num(e.pen)}.` : '.'),
  ],
  buwish: (t, e) => [
    '',
    (e.auto ? 'Zeit um. ' : '') +
      t.who(e.p, e.name) +
      t.vb(e.p, ' wünschst dir ', ' wünscht sich ') +
      color(num(e.f)) +
      '.',
  ],
  budraw: (t, e) => [
    '',
    t.who(e.p, e.name) +
      (num(e.cnt)
        ? t.vb(e.p, ' ziehst ', ' zieht ') + cards(num(e.cnt)) + '.'
        : t.vb(e.p, ' hast Glück', ' hat Glück') + ', es gibt keine Karten mehr zum Ziehen.'),
  ],
  busit: (t, e) => ['', t.who(e.p, e.name) + t.vb(e.p, ' setzt aus.', ' setzt aus.')],
  bupass: (t, e) => [
    '',
    t.who(e.p, e.name) + t.vb(e.p, ' legst nichts und ziehst nichts.', ' legt nichts und zieht nichts.'),
  ],
  bumix: () => ['', 'Der Stapel ist leer, die Ablage wird gemischt.'],
  buruf: (t, e) => ['', t.who(e.p, e.name) + t.vb(e.p, ' rufst', ' ruft') + ` „${BU_CALL}“`],
  buforgot: (t, e) => [
    'big',
    t.who(e.p, e.name) +
      t.vb(e.p, ' hast', ' hat') +
      ' das Rufen vergessen' +
      (e.by ? t.vb(e.p, ', wirst von ', ', wird von ') + t.vb(e.by, 'dir', t.nm(e.by)) + ' erwischt' : '') +
      (num(e.cnt)
        ? ' und ' + t.vb(e.p, 'ziehst ', 'zieht ') + (num(e.cnt) === 1 ? 'eine Strafkarte.' : 'zwei Strafkarten.')
        : ', aber es ist keine Karte mehr da.'),
  ],
  buswap: (t, e) => [
    '',
    (e.auto ? 'Zeit um. ' : '') +
      t.who(e.p, e.name) +
      t.vb(e.p, ' tauschst', ' tauscht') +
      ' die Hand mit ' +
      t.vb(e.to, 'dir', t.nm(e.to)) +
      '.',
  ],
  bugive: () => ['', 'Alle geben ihre Hand weiter.'],
  buout: (t, e) => [
    'big',
    'Hand leer! ' +
      t.who(e.p, e.name) +
      t.vb(e.p, ' hast', ' hat') +
      ' keine Karten mehr' +
      (e.four ? ', die letzte war eine Farbwahl +4.' : '.'),
  ],
  bustop: (_t, e) => [
    '',
    e.how === 'brake'
      ? 'Genug Züge für eine Runde, jetzt wird gezählt.'
      : 'Niemand kann mehr legen oder ziehen, jetzt wird gezählt.',
  ],
  buscore: (t, e) => [
    '',
    Object.entries(e.pts ?? {})
      .map(([id, n]) => `${t.nm(id)} ${num(n)}`)
      .join(', ') + ' Punkte in dieser Runde.',
  ],
  buend: (t, e) => [
    'big',
    (e.p
      ? `${LOSER_MARK.bunt} ${t.who(e.p, e.name)}${t.vb(e.p, ' bist das ', ' ist das ')}${LOSER_NAME.bunt}! `
      : `Hinten liegen mehrere gleichauf, ein ${LOSER_NAME.bunt} gibt es diesmal nicht. `) +
      (e.w
        ? '👑 ' +
          t.who(e.w) +
          (e.again
            ? t.vb(e.w, ' verteidigst die Krone.', ' verteidigt die Krone.')
            : t.vb(e.w, ' holst dir die Krone.', ' holt sich die Krone.'))
        : 'Vorne liegen mehrere gleichauf, die Krone bleibt, wo sie ist.'),
  ],
};

export const BU_REJECT: Readonly<Record<BuReject, Tpl>> = {
  'bu.noMatch': (f: Fill) => {
    const top = f.raw('top');
    const color = isBuCard(top) ? buKind(top).f : undefined;
    return color ? `Die passt nicht. Gefragt ist ${buColor(color)} oder ${buValue(top!)}.` : 'Die passt nicht.';
  },
  'bu.wish': (f: Fill) => (f.num('f') ? `Gewünscht ist ${color(f.num('f'))}.` : 'Gewünscht ist eine andere Farbe.'),
  'bu.penOnly': 'Jetzt hilft nur eine Ziehkarte. Oder ziehen.',
  'bu.penFour': 'Auf die +4 passt nur noch eine +4. Oder ziehen.',
  'bu.penOff': 'Weitergeben ist an diesem Tisch aus. Zieh deine Karten.',
  'bu.drawnOnly': 'Jetzt geht nur die Karte, die du gerade gezogen hast.',
  'bu.drawn': 'Du hast schon gezogen.',
  'bu.noKeep': 'Zieh zuerst eine Karte.',
  'bu.pickColor': 'Wünsch dir zuerst eine Farbe.',
  'bu.noWish': 'Eine Farbe wünschst du dir nur mit einer Farbwahl.',
  'bu.pickSeat': 'Such dir zuerst jemanden zum Tauschen aus.',
  'bu.noSwap': 'Getauscht wird nur nach einer 7.',
  'bu.early': 'So weit bist du noch nicht.',
  'bu.done': 'Du hast schon gerufen. Einmal reicht.',
  'bu.late': 'Dafür ist es zu spät.',
  'bu.called': (f: Fill) => `${f.name('p')} hat gerufen, da gibt es nichts zu erwischen.`,
  'bu.noCatch': 'Hier gibt es gerade nichts zu erwischen.',
  'bu.empty': 'Es gibt keine Karten mehr zum Ziehen.',
  'bu.mustPlay': 'Um Coins musst du legen, wenn du kannst.',
};
