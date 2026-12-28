/* Gier: Sätze im Verlauf und Gründe. Laden mit dem Stück (src/ui/gier/index.ts), im Einstieg wäre kein Platz */
import { LOSER_MARK, LOSER_NAME } from '../../game/games';
import { GI_ALL_PTS } from '../../game/gier-karten';
import type { GiLog } from '../../game/gier-typen';
import { num, type LogTexts, type P } from './log';
import type { Fill, GiReject, Tpl } from './reject';

/** Karte im Satz: „die 7“, „+4“, „Nachschlag“ */
function card(c: string): string {
  const n = nr(c);
  switch (c[0]) {
    case 'z':
      return 'die ' + n;
    case 'p':
      return '+' + n;
    case 'm':
      return '×2';
    case 'h':
      return 'Feierabend';
    case 'd':
      return 'Nachschlag';
    default:
      return 'ein Schwein';
  }
}
const nr = (c: string): number => num(c.slice(1, c.indexOf(':')));
const pts = (n: number): string => (num(n) === 1 ? 'ein Punkt' : num(n) + ' Punkte');

/** Wem jemand die Sonderkarte gibt */
function gives(t: P, e: Extract<GiLog, { k: 'gigive' }>): string {
  const own = e.p === e.to;
  switch (e.c[0]) {
    case 'h':
      return own
        ? t.vb(e.p, ' machst', ' macht') + ' selbst Feierabend.'
        : t.vb(e.p, ' schickst ', ' schickt ') +
            t.whom(e.to) +
            (e.vor ? ' in den Feierabend, noch vor dem ersten Zug.' : ' in den Feierabend.');
    case 'd':
      return own
        ? t.vb(e.p, ' nimmst dir', ' nimmt sich') + ' selbst Nachschlag.'
        : t.vb(e.p, ' gibst ', ' gibt ') + t.toWhom(e.to) + ' Nachschlag.';
    default:
      return own
        ? t.vb(e.p, ' behältst', ' behält') + ' das Schwein selbst.'
        : t.vb(e.p, ' schenkst ', ' schenkt ') + t.toWhom(e.to) + ' ein Schwein.';
  }
}

export const GI_LOG: LogTexts<GiLog['k']> = {
  giround: (t, e) => ['round', 'Runde ' + num(e.r) + ' · ' + t.nm(e.start) + t.vb(e.start, ' fängst an', ' fängt an')],
  gicard: (t, e) => [
    '',
    t.who(e.p, e.name) +
      (e.deal ? t.vb(e.p, ' bekommst ', ' bekommt ') : t.vb(e.p, ' nimmst ', ' nimmt ')) +
      card(e.c) +
      '.',
  ],
  gibust: (t, e) => [
    'big',
    t.who(e.p, e.name) +
      t.vb(e.p, ' hast ', ' hat ') +
      card(e.c) +
      ' doppelt und ' +
      t.vb(e.p, 'bist', 'ist') +
      ' futsch.',
  ],
  gisave: (t, e) => ['', 'Das Schwein rettet ' + t.whom(e.p, e.name) + ' vor der ' + nr(e.c) + '.'],
  gigive: (t, e) => ['', t.who(e.p, e.name) + gives(t, e)],
  gilost: (_t, e) => [
    '',
    e.c.startsWith('s')
      ? 'Alle haben schon ein Schwein, das hier läuft weg.'
      : 'Für ' + card(e.c) + ' ist niemand mehr da.',
  ],
  gistop: (t, e) => ['', t.who(e.p, e.name) + t.vb(e.p, ' bist satt, ', ' ist satt, ') + pts(e.pts) + '.'],
  giall: (t, e) => [
    'big',
    'Sieben auf einen Streich! ' +
      t.who(e.p, e.name) +
      (e.end
        ? t.vb(e.p, ' beendest', ' beendet') + ' die Runde.'
        : t.vb(e.p, ' kassierst ', ' kassiert ') + GI_ALL_PTS + ' Punkte Zugabe.'),
  ],
  gimix: () => ['', 'Die gespielten Karten werden gemischt.'],
  gidry: () => ['', 'Keine Karten mehr da. Alle sind satt.'],
  giscore: (t, e) => [
    '',
    Object.entries(e.pts ?? {})
      .map(([id, n]) => `${t.nm(id)} ${num(n)}`)
      .join(', ') + ' Punkte in dieser Runde.',
  ],
  giend: (t, e) => [
    'big',
    (e.p
      ? `${LOSER_MARK.gier} ${t.who(e.p, e.name)}${t.vb(e.p, ' bist der ', ' ist der ')}${LOSER_NAME.gier}! `
      : `Hinten liegen mehrere gleichauf, einen ${LOSER_NAME.gier} gibt es diesmal nicht. `) +
      (e.w
        ? '👑 ' +
          t.who(e.w) +
          (e.again
            ? t.vb(e.w, ' verteidigst die Krone.', ' verteidigt die Krone.')
            : t.vb(e.w, ' holst dir die Krone.', ' holt sich die Krone.'))
        : 'Vorne liegen mehrere gleichauf, die Krone bleibt, wo sie ist.'),
  ],
};

export const GI_REJECT: Readonly<Record<GiReject, Tpl>> = {
  'gi.empty': 'Ohne Karte kannst du nicht aufhören. Nimm erst eine.',
  'gi.onlyPig': 'Erst eine Karte, vom Schwein allein wirst du nicht satt.',
  'gi.full': 'Du bist schon satt. In der nächsten Runde wieder.',
  'gi.toast': 'Du bist futsch. In der nächsten Runde wieder.',
  'gi.serving': 'Erst kommt der Nachschlag auf den Tisch.',
  'gi.pickFirst': 'Such erst aus, wer die Karte bekommt.',
  'gi.noPick': 'Gerade gibt es nichts zu verteilen.',
  'gi.notIn': (f: Fill) => (f.me('p') ? 'Du bist nicht mehr drin.' : `${f.name('p') ?? 'Jemand'} ist nicht mehr drin.`),
  'gi.hasPig': (f: Fill) => `${f.name('p') ?? 'Jemand'} hat schon ein Schwein.`,
  'gi.selfPig': 'Du hast schon eins. Gib es jemand anderem.',
  // Steht nur im Protokoll (showReject zeigt es nicht)
  'gi.stale': 'Das ist schon passiert.',
};
