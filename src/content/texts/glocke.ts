/*
 * Klingelstreich: Sätze im Verlauf, Gründe und wie eine Karte heißt. Laden mit dem Stück (src/ui/glocke/index.ts), im
 * Einstieg wäre kein Platz
 */
import { LOSER_MARK, LOSER_NAME } from '../../game/games';
import type { GlLog } from '../../game/glocke-typen';
import { listJoin } from './list';
import { num, type LogTexts, type P } from './log';
import type { Fill, GlReject, Tpl } from './reject';

/** Die vier Motive, eins und mehrere */
export const GL_NAME: Readonly<Record<string, readonly [string, string, string]>> = {
  a: ['eine', 'Pizza', 'Pizzen'],
  b: ['ein', 'Paket', 'Pakete'],
  c: ['eine', 'Katze', 'Katzen'],
  d: ['ein', 'Stiefel', 'Stiefel'],
};
const WORT = ['keine', 'eins', 'zwei', 'drei', 'vier', 'fünf'];

/** „drei Pizzen“, aus der Kennung der Karte */
export function glCardName(c: string): string {
  const [ein, eins, viele] = GL_NAME[c[0]] ?? ['eine', 'Karte', 'Karten'];
  const n = num(c[1]);
  return n === 1 ? `${ein} ${eins}` : `${WORT[n] ?? n} ${viele}`;
}
/** Dasselbe nach „bei“: „vier Paketen“, „einer Katze“. `n` ist die Summe am Tisch, auch über neun */
export function glAt(motiv: string, n: number): string {
  const [eins, viele] = {
    a: ['einer Pizza', 'Pizzen'],
    b: ['einem Paket', 'Paketen'],
    c: ['einer Katze', 'Katzen'],
    d: ['einem Stiefel', 'Stiefeln'],
  }[motiv] ?? ['einer Karte', 'Karten'];
  return n === 1 ? eins : `${WORT[n] ?? num(n)} ${viele}`;
}
/** Sekunden mit zwei Stellen: „0,46 s“ */
export const glSecs = (ms: number): string => (num(ms) / 1000).toFixed(2).replace('.', ',') + ' s';
const cards = (n: number): string => (num(n) === 1 ? 'eine Karte' : num(n) + ' Karten');
/** „Du und Lena“ */
const namen = (t: P, ps: string[]): string =>
  listJoin([...ps].sort((a, b) => Number(t.self(b)) - Number(t.self(a))).map((x) => t.who(x)));

export const GL_LOG: LogTexts<GlLog['k']> = {
  // Karten kommen zu viele, und die Zeile stünde vor der Karte da
  glcard: () => null,
  glwin: (t, e) => [
    'big',
    t.who(e.p, e.name) +
      t.vb(e.p, ' klingelst', ' klingelt') +
      ` nach ${glSecs(e.ms)} und ` +
      t.vb(e.p, 'holst dir ', 'holt sich ') +
      cards(e.cnt) +
      (e.pot ? ', auch die aus der Mitte.' : '.'),
  ],
  gltie: (t, e) => ['big', namen(t, e.ps) + ' klingeln gleichzeitig. In der Mitte liegen ' + cards(e.cnt) + '.'],
  glfalse: (t, e) => [
    '',
    t.who(e.p, e.name) +
      t.vb(e.p, ' klingelst falsch', ' klingelt falsch') +
      (e.cnt !== undefined
        ? '. ' + t.nm(e.who[0]) + t.vb(e.who[0], ' bekommst ', ' bekommt ') + 'den ganzen Haufen.'
        : e.who.length
          ? t.vb(e.p, ' und zahlst ', ' und zahlt ') + cards(e.who.length) + '.'
          : '.'),
  ],
  glout: (t, e) => [
    '',
    t.who(e.p, e.name) + t.vb(e.p, ' hast', ' hat') + ' keine Karten mehr und ' + t.vb(e.p, 'bist', 'ist') + ' raus.',
  ],
  glre: () => ['', 'Niemand hat mehr verdeckte Karten. Alle drehen ihren Stapel um.'],
  gllast: () => ['', 'Jetzt kommt der letzte Haufen.'],
  glstop: (_t, e) => ['', `${num(e.cnt)} umgedrehte Karten sind genug. Jetzt wird gezählt.`],
  glend: (t, e) => [
    'big',
    (e.p
      ? `${LOSER_MARK.glocke} ${t.who(e.p, e.name)}${t.vb(e.p, ' bist der ', ' ist der ')}${LOSER_NAME.glocke}! `
      : `Hinten liegen mehrere gleichauf, einen ${LOSER_NAME.glocke} gibt es diesmal nicht. `) +
      (e.w
        ? '👑 ' +
          t.who(e.w) +
          (e.again
            ? t.vb(e.w, ' verteidigst die Krone.', ' verteidigt die Krone.')
            : t.vb(e.w, ' holst dir die Krone.', ' holt sich die Krone.'))
        : 'Vorne liegen mehrere gleichauf, die Krone bleibt, wo sie ist.'),
  ],
};

export const GL_REJECT: Readonly<Record<GlReject, Tpl>> = {
  'gl.out': 'Du hast keine Karten mehr. In der nächsten Partie wieder.',
  // Steht nur im Protokoll (showReject zeigt es nicht)
  'gl.stale': 'Da war das Rennen schon vorbei.',
  'gl.wait': 'Moment, da ist noch eine Karte unterwegs.',
  // Zwei Zeilen zu 28 Zeichen über der Klingel, so zeigt sie die App
  'gl.late': (f: Fill) => {
    const p = f.name('p');
    const n = f.num('n');
    return p ? `${p} war ${n ? `${glSecs(n)} ` : ''}schneller. Zu spät!` : 'Zu spät! Der Haufen ist schon weg.';
  },
  'gl.none': 'Zu früh! Noch liegt nichts offen.',
  'gl.again': 'Hier hast du schon geklingelt.',
};
