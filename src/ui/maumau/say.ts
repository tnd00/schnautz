/*
 * Mau-Mau: Ansagen und Sprüche am Tisch über emit, die Stufe sagt cueOf (src/ui/levels.ts). Legen und Ziehen klingen nur
 * (flights.ts). Am Partieende nennt hier nichts Punkte oder den Hamster.
 */
import type { LogEntry, View } from '../../game/types';
import { MM_LINE, MM_RUF, MM_SAY } from '../../content/texts/maumau-say';
import { SUIT_NAME } from '../../content/texts/table';
import { ffwdInLog } from '../../net/pace';
import { App } from '../app';
import { esc } from '../dom';
import { emit, holdForSmall, type Msg } from '../feedback';
import { nameOf } from '../helpers';
import { cueOf, type LevelCtx } from '../levels';
import { sfx } from '../sound';
import { taunt } from '../taunts';
import { MM_OUT_MS } from './ceremony';
import { handCount, mmLeft, mmPerHead, plays } from './logic';

/** Ein Satz hinter einem Namen als ganzer Satz, für die Zeile unter einem großen Titel */
const whole = (v: View, pid: string, m: { text: string; mine: string }): string =>
  esc(`${nameOf(v, pid)} ${pid === App.me ? m.mine : m.text}`);

/** Runde, in der die Notbremse schon angekündigt ist */
let warned = '';

/** Notbremse: einmal ansagen, bevor Schluss ist. Danach zählt der Hinweis in der App mit */
function warn({ prev, v }: LevelCtx): void {
  const left = mmLeft(v);
  const key = `${App.code}|${v.games}|${v.mm?.r}`;
  if (!left || warned === key || ffwdInLog(v.log)) return;
  warned = key;
  // Nach dem Neuladen mittendrin steht es schon im Hinweis
  if (mmLeft(prev)) return;
  emit(
    { level: 'big', beat: true },
    { text: MM_LINE.last(left), title: MM_SAY.soon, sub: esc(MM_SAY.soonSub(left)), ms: 2000 },
  );
}

export function mmSays(c: LevelCtx, e: LogEntry): void {
  warn(c);
  const cue = cueOf(e, c);
  // Nach der Runde wartet das Blatt auf die Meldungen. Beim Vorspulen kommt keins, am Partieende wartet die Zeremonie
  const last = c.v.phase === 'end' && !ffwdInLog(c.v.log);
  const say = (m: Msg): void => {
    if (!cue) return;
    if (!last) return emit(cue, m);
    // Kleine dann ohne Spruch: Mit ihm stünden sie fast drei Sekunden, und er steht auf dem Blatt
    emit(cue, cue.level === 'big' ? { ...m, hold: 250 } : { ...m, taunt: '' });
    holdForSmall();
  };
  const spruch = (pot: string, p: string, d: { n?: number; what?: string } = {}, self = 'Self'): string =>
    p === App.me ? taunt(pot + self, d, e.n) : taunt(`${pot}Other`, { name: nameOf(c.v, p), ...d }, e.n);
  switch (e.k) {
    case 'mmdeal':
      return say({ pid: e.start, ...MM_SAY.begins, delay: 700 });
    case 'mmplay':
      if (e.rev) say({ text: MM_SAY.turn });
      // Die Ansicht kennt nur den neuesten Stand, bei mehreren Zügen im Schub gilt er für den letzten dieser Person
      if (
        e.p !== App.me &&
        !e.last &&
        c.v.phase === 'play' &&
        handCount(c.v, e.p) === 1 &&
        !c.v.mm?.mau.includes(e.p) &&
        !c.fresh.some((x) => x.k === 'mmplay' && x.p === e.p && x.n > e.n)
      )
        emit({ level: 'small' }, { pid: e.p, ...MM_SAY.one });
      return;
    case 'mmwish': {
      const suit = SUIT_NAME[e.s];
      if (e.auto && e.p === App.me) return say({ text: MM_SAY.wishLate(suit), me: true });
      return say({
        pid: e.p,
        ...MM_SAY.wish(suit),
        taunt: spruch('mmJack', e.p, { what: suit }),
      });
    }
    case 'mmdraw': {
      const chain = e.cnt >= 4;
      const m = MM_SAY.draws(e.cnt);
      return say({
        pid: e.p,
        ...m,
        ...(chain
          ? {
              title: MM_SAY.chain(e.cnt),
              sub: whole(c.v, e.p, m),
              icon: '🃏',
              tone: 'red' as const,
              ms: 1700,
            }
          : {}),
        // Nur wer selbst zieht, hört Pech. Zu acht setzte sonst ständig die Musik aus
        ...(chain && e.p === App.me ? { sfx: 'jfail_mm' as const } : {}),
        // Die Sprüche zur Sieben sagen „zwei“, bei leerem Stapel können es weniger sein
        taunt: chain
          ? spruch('mmChain', e.p, { n: e.cnt })
          : e.cnt === 2
            ? spruch('mmSeven', e.p, {}, 'Me')
            : undefined,
      });
    }
    case 'mmsit': {
      // Zu zweit bin nach der Acht wieder ich dran
      const two = e.p !== App.me && plays(c.v, App.me) && Object.keys(c.v.mm?.sum ?? {}).length === 2;
      return say({
        ...(two ? { text: MM_LINE.sitsTwo(nameOf(c.v, e.p)) } : { pid: e.p, ...MM_SAY.sits }),
        taunt: spruch('mmEight', e.p),
      });
    }
    case 'mmpass':
      return say({ pid: e.p, ...MM_SAY.pass });
    case 'mmmix':
      return say({ text: MM_SAY.mix });
    case 'mmmau':
      return say({ pid: e.p, ...MM_SAY.mau, taunt: spruch('mmMau', e.p), sfx: MM_RUF.mau });
    case 'mmforgot': {
      const m = MM_SAY.forgets(e.cnt);
      return say({
        pid: e.p,
        ...m,
        ...{ title: MM_SAY.forgot, sub: whole(c.v, e.p, m), icon: '🙀', tone: 'red' as const, ms: 1700 },
        // Wie bei der Sieben: Manche Sprüche sagen „zwei“
        taunt: e.cnt === 2 ? spruch('mmForgot', e.p) : undefined,
        sfx: 'mm_vergessen',
      });
    }
    case 'mmout':
      return say({
        pid: e.p,
        ...MM_SAY.outs,
        ...{ title: MM_SAY.out, sub: whole(c.v, e.p, MM_SAY.outs), icon: '🐱', tone: 'gold' as const, ms: 1900 },
        taunt: spruch(e.jack ? 'mmOutJack' : 'mmOut', e.p),
        sfx: MM_RUF.out,
      });
    case 'mmstop':
      return say({
        text: e.how === 'brake' ? MM_SAY.brake(mmPerHead(c.v)) : MM_SAY.stuck,
        title: MM_SAY.stop,
        sub: esc(e.how === 'brake' ? MM_SAY.brakeSub(mmPerHead(c.v)) : MM_SAY.stuckSub),
        ms: 2000,
      });
    case 'mmscore': {
      // Pech klingt nur, wo ich hinten liege, erst nach „Mau-Mau“ und am Partieende nie (Enthüllung)
      const most = Math.max(...Object.values(e.pts));
      if (cue && most > 0 && e.pts[App.me] === most) {
        const here = (): boolean => App.view?.phase === 'end' && App.view.games === c.v.games && App.view.mm?.r === e.r;
        setTimeout(() => here() && sfx('jfail_rm'), e.by ? MM_OUT_MS : 0);
      }
      return e.by ? say({ text: MM_LINE.roundOver(e.r) }) : undefined;
    }
  }
}
