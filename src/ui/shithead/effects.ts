import type { LogEntry } from '../../game/types';
import { App } from '../app';
import { esc, num } from '../dom';
import { emit } from '../feedback';
import { cueOf, type LevelCtx } from '../levels';
import { nameOf, vb } from '../helpers';
import { sfx } from '../sound';
import { shitheadCeremony } from '../ceremony';
import { ZER_SHDONE_MS } from '../ceremony-plan';
import { taunt } from '../taunts';
import { blindMsg, burnAnn, burnMsg } from './sequence';
import { SH_FX } from '../../content/texts/ui-sz-sh';

/**
 * Shithead: Klänge, Verbrennen und kleine Hinweise ohne Ablauf, Fertig-Meldungen und die Zeremonie.
 * `c.seqd` heißt: Die Shithead-Sequenz hat Karten, Verbrennen und Aufnehmen schon gezeigt.
 * Stufen und Spruchschwellen kommen aus `cueOf` (src/ui/levels.ts), beide Wege melden dasselbe.
 */
export function shitheadEffect(c: LevelCtx, e: LogEntry): void {
  const { v, prev, fresh, seqd } = c;
  const N = (id: string | null | undefined, fb?: string) => esc(nameOf(v, id, fb));
  const nm = nameOf(v, e.p, e.name);
  const mine = e.p === App.me;
  const cue = cueOf(e, c);
  if (!seqd) {
    if ((e.k === 'shplay' || e.k === 'shblindfail' || e.k === 'shthrow') && !mine)
      sfx(e.k === 'shblindfail' || (e.k === 'shplay' && (e.src === 'down' || e.src === 'deck')) ? 'flip' : 'card');
    if (e.k === 'shpickup' && !mine) sfx('take');
    switch (e.k) {
      case 'shburn': {
        const a = burnAnn(v, e);
        emit(cue, {
          pid: e.p,
          ...burnMsg(v, e),
          icon: a.icon,
          tone: a.tone,
          title: a.title,
          sub: a.sub,
          ms: a.ms,
          sfx: e.four ? 'bomb' : 'burn',
        });
        break;
      }
      case 'shthrow':
        emit(cue, { pid: e.p, text: SH_FX.throw, mine: SH_FX.throwMine });
        break;
      case 'shbomb':
        emit(cue, { pid: e.p, text: SH_FX.bomb, mine: SH_FX.bombMine });
        break;
      case 'shplay':
        emit(cue, { pid: e.p, ...blindMsg(e.src, true) });
        break;
      case 'shpickup': {
        const n = num(e.cnt);
        emit(cue, {
          pid: e.p,
          text: SH_FX.pickup(n),
          mine: SH_FX.pickupMine(n),
          taunt: mine ? taunt('pickupSelf', { n }, e.n) : taunt('pickupOther', { name: nm, n }, e.n),
        });
        break;
      }
      case 'shblindfail':
        emit(cue, {
          pid: e.p,
          ...blindMsg(e.src, false),
          sfx: 'nope',
          taunt: mine ? taunt('blindFailSelf', null, e.n) : taunt('blindFailOther', { name: nm }, e.n),
        });
        break;
    }
  }
  // Nach dem Ablauf, die 9 liegt dann schon
  if (e.k === 'shturn') emit(cue, { pid: e.p, text: SH_FX.turn, mine: SH_FX.turnMine });
  if (e.k === 'shdone') {
    // Direkt vor der Zeremonie nur kurz, der Spruch für Platz 1 steht dann im Ergebnisfenster
    const toEnd = fresh.some((x) => x.k === 'shend' && x.p);
    emit(cue, {
      pid: e.p,
      text: SH_FX.done(num(e.place)),
      mine: SH_FX.doneMine(num(e.place)),
      icon: e.place === 1 ? '🥇' : '✅',
      tone: 'gold',
      title: N(e.p, e.name) + ' ' + vb(e.p, SH_FX.doneTitleMine, SH_FX.doneTitle),
      sub: SH_FX.place(num(e.place)),
      taunt: taunt('shWinSelf', null, e.n),
      ms: toEnd ? ZER_SHDONE_MS : mine ? 2200 : 1600,
    });
    // Als Erster raus: eigener Jingle; sonst ein kurzes Fertig (nicht beim Letzten, da folgt die Zeremonie)
    if (mine && e.place === 1) setTimeout(() => sfx('jwin_sh'), 200);
    else if (!toEnd) setTimeout(() => sfx('done'), 200);
  }
  // Der Shithead steht fest: Zeremonie statt einfacher Meldung
  if (e.k === 'shend' && e.p && prev.phase !== 'over' && v.phase === 'over') shitheadCeremony(v, e);
}
