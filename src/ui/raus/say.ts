/*
 * Rausschmiss: Ansagen und Sprüche am Tisch über emit, die Stufe sagt cueOf (src/ui/levels.ts), und die Klänge dazu.
 * Würfel und Figuren sieht man. Gemeldet wird, wer rausfliegt, wer heimkommt und wer beginnt, und immer erst, wenn die
 * Figur dort steht: Die Zeiten kommen aus RA_SHOW wie beim Gastgeber.
 */
import { raShowMs } from '../../game/clock';
import { RA_SHOW } from '../../game/constants';
import type { LogEntry, View } from '../../game/types';
import { RA_SAY } from '../../content/texts/raus-say';
import { ffwdInLog } from '../../net/pace';
import { App } from '../app';
import { esc } from '../dom';
import { emit, type Msg } from '../feedback';
import { nameOf } from '../helpers';
import { cueOf, type LevelCtx } from '../levels';
import { sfx } from '../sound';
import { taunt } from '../taunts';
import { raWackeln } from './fx';
import { RA_MAX_MS } from './logic';

const ich = (id: string): boolean => id === App.me;

/** Vorgespult oder nach einem Funkloch zu viel auf einmal: Nichts wartet und nichts klingt, der Stand ist schon da */
const sofort = (c: LevelCtx): boolean => ffwdInLog(c.v.log) || raShowMs(c.fresh) > RA_MAX_MS;
/** Wann im Schub dieser Eintrag beginnt: Davor rollen noch Würfel und laufen Figuren */
const start = (c: LevelCtx, e: LogEntry): number => (sofort(c) ? 0 : raShowMs(c.fresh.filter((x) => x.n < e.n)));
/** So lange läuft die Figur, bis sie jemanden rauswirft oder im Ziel steht */
const lauf = (e: Extract<LogEntry, { k: 'ramove' }>): number => raShowMs([e]) - (e.to ? RA_SHOW.kick : 0);

/** Klein und mittel warten über `delay`. Groß kennt das nicht, also kommt die ganze Meldung später */
function melde(c: LevelCtx, e: LogEntry, ms: number, m: Msg): void {
  const cue = cueOf(e, c);
  if (!cue) return;
  if (cue.level !== 'big') return emit(cue, { ...m, delay: 60 + ms });
  spaeter(c, ms, () => emit(cue, m));
}
/** Nur, wenn dann noch dieselbe Partie läuft */
function spaeter(c: LevelCtx, ms: number, los: () => void): void {
  if (!ms) return los();
  const { code } = App;
  setTimeout(() => App.code === code && App.view?.games === c.v.games && los(), ms);
}

function wurfspruch(v: View, e: Extract<LogEntry, { k: 'ramove' }>): string {
  const to = e.to!;
  // Der zweite in einem Zug zählt mehr als alles andere, dann die Tür, dann die Rache
  if (e.cnt === 2 && !ich(to))
    return ich(e.p) ? taunt('raDoppelSelf', null, e.n) : taunt('raDoppelOther', { name: nameOf(v, e.p) }, e.n);
  const topf = e.rest! <= 6 ? 'raTuer' : e.rache ? 'raRache' : 'raWurf';
  if (ich(to)) return taunt(`${topf}Me`, { name: nameOf(v, e.p) }, e.n);
  return taunt(`${topf}${ich(e.p) ? 'Self' : 'Other'}`, { name: nameOf(v, to) }, e.n);
}

export function raSays(c: LevelCtx, e: LogEntry): void {
  const { v } = c;
  const ab = start(c, e);
  switch (e.k) {
    case 'raopen':
      return melde(c, e, ab, e.first ? { pid: e.first, ...RA_SAY.begins } : { text: RA_SAY.tied });
    case 'raroll':
      return melde(c, e, sofort(c) ? 0 : ab + RA_SHOW.roll, { pid: e.p, ...RA_SAY.nothing });
    case 'ramove': {
      const ms = sofort(c) ? 0 : ab + lauf(e);
      if (!e.to) return melde(c, e, ms, { pid: e.p, ...RA_SAY.home, taunt: heim(v, e.p, e.n) });
      const text = RA_SAY.kicks(ich(e.p) ? null : nameOf(v, e.p), ich(e.to) ? null : nameOf(v, e.to));
      return melde(c, e, ms, {
        ...{ text, to: e.to, title: RA_SAY.out, sub: esc(text), icon: '🥾', ms: 1500 },
        tone: ich(e.to) ? ('red' as const) : ('gold' as const),
        ...(ich(e.to) ? { me: true as const } : {}),
        taunt: wurfspruch(v, e),
      });
    }
    case 'rastop':
      return melde(c, e, ab, { text: RA_SAY.brake });
  }
}
const heim = (v: View, id: string, n: number): string =>
  ich(id) ? taunt('raHeimSelf', null, n) : taunt('raHeimOther', { name: nameOf(v, id) }, n);

/**
 * Klänge, am Web-Tisch und in der App dieselben. shortcut: geliehen von Pasch, bis der User eigene gewählt hat
 * (Schritte, Rauswurf, Tor)
 */
export function raKlang(c: LevelCtx, e: LogEntry): void {
  if (sofort(c)) return;
  if (e.k === 'rashake' && !ich(e.p)) {
    raWackeln();
    sfx('dicecup');
  } else if (e.k === 'raroll') spaeter(c, start(c, e), () => sfx('dice'));
  else if (e.k === 'ramove') {
    const ab = start(c, e);
    const felder = lauf(e) / RA_SHOW.step;
    for (let i = 1; i <= felder; i++) spaeter(c, ab + i * RA_SHOW.step, () => sfx('diceplace', 0.7));
  }
}
