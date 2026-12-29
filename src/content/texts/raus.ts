/* Rausschmiss: Sätze im Verlauf und Gründe. Laden mit dem Stück (src/ui/raus/index.ts), im Einstieg wäre kein Platz */
import { LOSER_MARK, LOSER_NAME } from '../../game/games';
import type { RaLog } from '../../game/raus-typen';
import { num, type LogTexts } from './log';
import type { RaReject, Tpl } from './reject';

const felder = (n: number): string => (n === 1 ? 'ein Feld' : n + ' Felder');

export const RA_LOG: LogTexts<RaLog['k']> = {
  raopen: (t, e) => [
    'round',
    Object.entries(e.w ?? {})
      .map(([id, x]) => `${t.nm(id)} ${num(x)}`)
      .join(', ') +
      ' · ' +
      (e.first ? t.nm(e.first) + t.vb(e.first, ' fängst an', ' fängt an') : 'Gleichstand, noch ein Wurf'),
  ],
  raroll: (t, e) => [
    '',
    t.who(e.p, e.name) +
      t.vb(e.p, ' würfelst eine ', ' würfelt eine ') +
      num(e.x) +
      (e.no ? (e.left ? '. Da geht nichts, noch ein Wurf.' : '. Da geht nichts.') : '.'),
  ],
  // Nur zu hören
  rashake: () => null,
  ramove: (t, e) => {
    const wer = t.who(e.p, e.name);
    if (e.to)
      return [
        'big',
        wer +
          t.vb(e.p, ' wirfst ', ' wirft ') +
          t.whom(e.to) +
          ' raus' +
          (e.rache ? '. Das ist die Rache!' : num(e.rest) <= 6 ? ', kurz vor dem Ziel!' : '.'),
      ];
    if (num(e.v) < 0) return ['', wer + t.vb(e.p, ' schickst', ' schickt') + ' eine neue Figur los.'];
    if (e.home)
      return [
        '',
        wer +
          t.vb(e.p, ' bringst', ' bringt') +
          ' eine Figur ins Ziel' +
          (num(e.home) > 1 ? ', die ' + num(e.home) + '. ist da.' : '.'),
      ];
    return ['', wer + t.vb(e.p, ' ziehst ', ' zieht ') + felder(num(e.z) - num(e.v)) + ' weiter.'];
  },
  rastop: (_t, e) => ['', num(e.r) + ' Runden sind genug. Jetzt zählen zuerst die Figuren im Ziel, dann die Felder.'],
  raend: (t, e) => [
    'big',
    (e.p
      ? '👑 ' +
        t.who(e.p, e.name) +
        (e.again
          ? t.vb(e.p, ' verteidigst die Krone.', ' verteidigt die Krone.')
          : t.vb(e.p, ' holst dir die Krone.', ' holt sich die Krone.'))
      : 'Vorne liegen mehrere gleichauf, die Krone bleibt, wo sie ist.') +
      (e.last
        ? ` ${LOSER_MARK.raus} ${t.who(e.last)}${t.vb(e.last, ' bist der ', ' ist der ')}${LOSER_NAME.raus}.`
        : ` Hinten liegen mehrere gleichauf, einen ${LOSER_NAME.raus} gibt es diesmal nicht.`),
  ],
};

export const RA_REJECT: Readonly<Record<RaReject, Tpl>> = {
  'ra.open': 'Erst würfelt ihr aus, wer beginnt.',
  'ra.roll': 'Erst würfeln, dann ziehen.',
  'ra.pick': 'Gewürfelt ist schon. Zieh eine Figur.',
  'ra.six': 'Die kommt nur mit einer Sechs raus.',
  'ra.gate': 'Auf deinem Tor steht noch eine von dir.',
  'ra.enter': 'Sechs! Erst muss eine neue Figur raus.',
  'ra.clear': 'Erst muss dein Tor frei werden.',
  'ra.own': 'Da steht schon eine von dir.',
  'ra.far': 'Das ist zu weit. Ins Ziel geht es nur mit der genauen Zahl.',
  'ra.jump': 'Im Ziel wird nicht gedrängelt.',
  'ra.zwang': (f) => `Rauswerfen ist Pflicht und ${f.name('p') ?? 'jemand'} steht im Weg.`,
  'ra.fig': 'Diese Figur gibt es nicht.',
  // Steht nur im Protokoll (showReject zeigt es nicht)
  'ra.stale': 'Das ist schon passiert.',
};
