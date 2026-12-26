/* Rommé: Sätze im Verlauf und Gründe. Laden mit dem Stück (src/ui/romme/index.ts), im Einstieg wäre kein Platz dafür */
import { LOSER_MARK, LOSER_NAME } from '../../game/games';
import type { RoLog } from '../../game/romme-typen';
import { num, type LogLine, type LogTexts } from './log';
import type { RoReject, Tpl } from './reject';

const hidden = (): LogLine => null;

export const RO_LOG: LogTexts<RoLog['k']> = {
  // Rommé: Was bis zum Ablegen vorläufig liegt, steht nicht im Verlauf, der ganze Zug steht in rodrop
  rodeal: (t, e) => ['round', 'Runde ' + num(e.r) + ' · ' + t.nm(e.start) + t.vb(e.start, ' fängst an', ' fängt an')],
  rodraw: (t, e) => [
    '',
    t.who(e.p, e.name) +
      (e.c
        ? t.vb(e.p, ' nimmst ', ' nimmt ') + t.card(e.c) + ' von der Ablage.'
        : t.vb(e.p, ' ziehst vom Stapel.', ' zieht vom Stapel.')),
  ],
  rolay: hidden,
  roadd: hidden,
  roswap: hidden,
  roback: hidden,
  rodrop: (t, e) => {
    const lay = e.lay ?? [];
    const legt = t.vb(e.p, 'legst ', 'legt ');
    const did = [
      lay.length &&
        legt +
          (e.first
            ? `zum ersten Mal mit ${num(e.first)} Punkten aus`
            : lay.length > 1
              ? `${lay.length} Figuren aus`
              : lay[0]?.k === 'run'
                ? 'eine Reihe aus'
                : 'einen Satz aus'),
      e.add?.length && legt + t.cards(e.add) + ' an',
      e.swap?.length &&
        t.vb(e.p, 'tauschst ', 'tauscht ') +
          (e.swap.length > 1 ? `${e.swap.length} Joker gegen ` : 'einen Joker gegen ') +
          t.cards(e.swap),
    ].filter(Boolean);
    return ['', `${t.who(e.p, e.name)} ${did.length ? did.join(', ') + ' und ' : ''}${legt}${t.card(e.c)} ab.`];
  },
  roknock: (t, e) => [
    '',
    '✊ ' + t.who(e.p, e.name) + t.vb(e.p, ' klopfst und willst ', ' klopft und will ') + t.card(e.c) + '.',
  ],
  rotake: (t, e) => [
    '',
    '✊ ' +
      t.who(e.p, e.name) +
      t.vb(e.p, ' bekommst ', ' bekommt ') +
      t.card(e.c) +
      (e.pen ? ' mit Strafkarte.' : '.'),
  ],
  romix: () => ['', 'Der Stapel ist leer, die Ablage wird gemischt. Das passiert nur einmal.'],
  roout: (t, e) => [
    'big',
    e.hand
      ? 'Hand-Rommé! ' + t.who(e.p, e.name) + t.vb(e.p, ' machst in einem Zug aus.', ' macht in einem Zug aus.')
      : t.who(e.p, e.name) + t.vb(e.p, ' machst aus!', ' macht aus!'),
  ],
  roscore: (t, e) => [
    '',
    (e.by ? '' : 'Der Stapel ist wieder leer, jetzt wird gezählt. ') +
      Object.entries(e.pts ?? {})
        .map(([id, n]) => `${t.nm(id)} ${num(n)}`)
        .join(', ') +
      ' Punkte in dieser Runde.',
  ],
  roend: (t, e) => [
    'big',
    (e.p
      ? `${LOSER_MARK.romme} ${t.who(e.p, e.name)}${t.vb(e.p, ' bist der ', ' ist der ')}${LOSER_NAME.romme}! `
      : `Hinten liegen mehrere gleichauf, einen ${LOSER_NAME.romme} gibt es diesmal nicht. `) +
      (e.w
        ? '👑 ' +
          t.who(e.w) +
          (e.again
            ? t.vb(e.w, ' verteidigst die Krone.', ' verteidigt die Krone.')
            : t.vb(e.w, ' holst dir die Krone.', ' holt sich die Krone.'))
        : 'Vorne liegen mehrere gleichauf, die Krone bleibt, wo sie ist.'),
  ],
};

export const RO_REJECT: Readonly<Record<RoReject, Tpl>> = {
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
};
