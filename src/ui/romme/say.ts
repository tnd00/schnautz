/*
 * Rommé: Ansagen und Sprüche am Tisch über emit, die Stufe sagt cueOf (src/ui/levels.ts). Auslegen, Anlegen, Tauschen und
 * Zurücknehmen klingen nur (flights.ts) und melden nichts, bis der Zug gilt (rodrop). Am Partieende nennt hier nichts Punkte oder den Packesel.
 */
import type { LogEntry } from '../../game/types';
import { RO_LINE, RO_SAY } from '../../content/texts/romme-say';
import { ffwdInLog } from '../../net/pace';
import { App } from '../app';
import { esc } from '../dom';
import { emit, type Msg, tellCue } from '../feedback';
import { nameOf } from '../helpers';
import { cueOf, type LevelCtx } from '../levels';
import { sfx } from '../sound';
import { taunt } from '../taunts';
import { RO_OUT_MS } from './ceremony';
import { handCount } from './logic';

/** So lange steht eine kleine Meldung (feedback.ts), am Rundenende wartet das Blatt sie ab */
const SMALL_MS = 1900;

export function roSays(c: LevelCtx, e: LogEntry): void {
  const cue = cueOf(e, c);
  // Beim Vorspulen wartet das Blatt auf nichts
  const last = c.v.phase === 'end' && !ffwdInLog(c.v.log);
  const wait = (): void => void (App.holdUntil = Math.max(App.holdUntil, Date.now() + SMALL_MS));
  const say = (m: Msg): void => {
    if (!cue) return;
    emit(cue, last ? { ...m, hold: 250 } : m);
    if (!last || cue.level === 'big') return;
    wait();
    // Kleine Meldungen erscheinen erst nach dem Zeichnen, das dauert auf langsamen Geräten. Ab da zählt die Zeit
    setTimeout(wait, 60);
  };
  const spruch = (pot: string, p: string, n?: number): string =>
    p === App.me ? taunt(`${pot}Self`, { n }, e.n) : taunt(`${pot}Other`, { name: nameOf(c.v, p), n }, e.n);
  switch (e.k) {
    case 'rodeal':
      return say({ pid: e.start, ...RO_SAY.begins, delay: 700 });
    case 'rodrop':
      if (e.swap) say({ pid: e.p, ...RO_SAY.joker, taunt: spruch('roJoker', e.p) });
      else if (e.first) say({ pid: e.p, ...RO_SAY.first });
      // Die Ansicht kennt nur den neuesten Stand, bei mehreren Zügen im Schub gilt er für den letzten dieser Person
      if (
        e.p !== App.me &&
        c.v.phase === 'play' &&
        handCount(c.v, e.p) === 1 &&
        !c.fresh.some((x) => x.k === 'rodrop' && x.p === e.p && x.n > e.n)
      )
        emit({ level: 'small' }, { pid: e.p, ...RO_SAY.one });
      return;
    case 'roknock':
      return say({ pid: e.p, ...RO_SAY.knocks, sfx: 'knock' });
    case 'rotake':
      return say({ pid: e.p, ...RO_SAY.takes, taunt: spruch('roKnock', e.p) });
    case 'romix':
      return say({ text: RO_SAY.mix });
    case 'roout': {
      const me = e.p === App.me;
      const hand = RO_SAY.handSub(nameOf(c.v, e.p), me);
      return say({
        pid: e.p,
        ...(e.hand
          ? {
              text: `${RO_SAY.hand} ${hand}`,
              title: RO_SAY.hand,
              sub: esc(hand),
              icon: '🃏',
              tone: 'gold' as const,
              ms: 1900,
            }
          : RO_SAY.out),
        // „ausgemacht“ am Rundenende ohne Spruch, er steht gleich auf dem Blatt
        taunt: last && !e.hand ? '' : spruch(e.hand ? 'roHand' : 'roOut', e.p),
        sfx: 'jout_rm',
      });
    }
    case 'roscore': {
      const stuck = Object.entries(e.pts).sort((a, b) => b[1] - a[1])[0]?.[0];
      // Pech klingt genau dann, wenn auch der Spruch dazu kommt, und erst nach „ausgemacht“. Am Partieende nie (Enthüllung)
      if (cue?.taunt) {
        const here = (): boolean => App.view?.phase === 'end' && App.view.games === c.v.games && App.view.ro?.r === e.r;
        setTimeout(() => here() && sfx('jfail_rm'), e.by ? RO_OUT_MS : 0);
      }
      const m: Msg = {
        text: e.by ? RO_LINE.roundOver(e.r) : RO_SAY.empty,
        // Mit Spruch länger, sonst ist er nicht zu lesen
        ...(stuck && cue?.taunt
          ? { taunt: spruch('roStuck', stuck, e.pts[stuck]), ...(last ? { ms: 2600 } : {}) }
          : {}),
      };
      // Nach Hand-Rommé käme der Satz erst nach der großen Meldung und hielte das Blatt auf. Die App bekommt ihn weiter
      if (cue && last && c.v.ro?.res?.hand) return tellCue({ level: cue.level, kind: e.k }, m);
      return say(m);
    }
  }
}
