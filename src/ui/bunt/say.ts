/*
 * Bunt: Ansagen und Sprüche am Tisch über emit, die Stufe sagt cueOf (src/ui/levels.ts). Legen und Ziehen klingen nur
 * (flights.ts). Am Partieende nennt hier nichts Punkte oder das Schlusslicht.
 */
import type { LogEntry, View } from '../../game/types';
import { buColor, buWord } from '../../content/texts/bunt-namen';
import { BU_LINE, BU_SAY } from '../../content/texts/bunt-say';
import { ffwdInLog } from '../../net/pace';
import { App } from '../app';
import { esc } from '../dom';
import { emit, holdForSmall, type Msg } from '../feedback';
import { nameOf } from '../helpers';
import { cueOf, SAY, type LevelCtx } from '../levels';
import { sfx } from '../sound';
import { taunt } from '../taunts';
import { buRules } from '../../game/bunt';
import { BU_OUT_MS } from './ceremony';
import { buLeft, buPerHead, handCount, plays } from './logic';

/** Ein Satz hinter einem Namen als ganzer Satz, für die Zeile unter einem großen Titel */
const whole = (v: View, pid: string, m: { text: string; mine: string }): string =>
  esc(`${nameOf(v, pid)} ${pid === App.me ? m.mine : m.text}`);

/** Runde, in der die Notbremse schon angekündigt ist */
let warned = '';

/** Notbremse: einmal ansagen, bevor Schluss ist. Danach zählt der Hinweis in der App mit */
function warn({ prev, v }: LevelCtx): void {
  const left = buLeft(v);
  const key = `${App.code}|${v.games}|${v.bu?.r}`;
  if (!left || warned === key || ffwdInLog(v.log)) return;
  warned = key;
  // Nach dem Neuladen mittendrin steht es schon im Hinweis
  if (buLeft(prev)) return;
  emit(
    { level: 'big', beat: true },
    { text: BU_LINE.last(left), title: BU_SAY.soon, sub: esc(BU_SAY.soonSub(left)), ms: 2000 },
  );
}

export function buSays(c: LevelCtx, e: LogEntry): void {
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
  const spruch = (pot: string, p: string, d: { n?: number } = {}): string =>
    p === App.me ? taunt(`${pot}Self`, d, e.n) : taunt(`${pot}Other`, { name: nameOf(c.v, p), ...d }, e.n);
  const people = Object.keys(c.v.bu?.sum ?? {}).length;
  switch (e.k) {
    case 'budeal':
      return say({ pid: e.start, ...BU_SAY.begins, delay: 700 });
    case 'buplay':
      // Um Coins liegt eine gezogene Karte, die passt, von selbst (buMust). Direkt davor steht dann das Ziehen
      if (
        c.v.rules.stake &&
        e.p === App.me &&
        !e.auto &&
        c.fresh.some((x) => x.n === e.n - 1 && x.k === 'budraw' && !x.must)
      )
        emit({ level: 'mid' }, { text: BU_SAY.laid });
      if (e.rev) say({ text: BU_SAY.turn });
      if (e.off && !e.last) {
        const m = BU_SAY.sweeps(e.off + 1);
        const many = e.off >= SAY.buWeg;
        say({
          pid: e.p,
          ...m,
          ...(many
            ? {
                ...{
                  title: BU_SAY.sweep(e.off + 1),
                  sub: whole(c.v, e.p, m),
                  icon: '🧹',
                  tone: 'gold' as const,
                  ms: 1700,
                },
                taunt: spruch('buWeg', e.p, { n: e.off + 1 }),
              }
            : {}),
        });
      }
      // Um Coins legt die Uhr. Die Stufe kennt das nicht, sagen muss es trotzdem jemand
      if (e.auto && e.p === App.me) emit({ level: 'mid' }, { text: BU_SAY.playLate(buWord(e.c)), me: true });
      // Die Ansicht kennt nur den neuesten Stand, bei mehreren Zügen im Schub gilt er für den letzten dieser Person
      if (
        e.p !== App.me &&
        !e.last &&
        c.v.phase === 'play' &&
        handCount(c.v, e.p) === 1 &&
        // Sonst sagte es, wer den Ruf vergessen hat
        !buRules(c.v).catch &&
        !c.v.bu?.ruf.includes(e.p) &&
        !c.fresh.some((x) => (x.k === 'buplay' && x.p === e.p && x.n > e.n) || x.k === 'buswap' || x.k === 'bugive')
      )
        emit({ level: 'small' }, { pid: e.p, ...BU_SAY.one });
      return;
    case 'buwish': {
      const color = buColor(e.f);
      if (e.auto && e.p === App.me) return say({ text: BU_SAY.wishLate(color), me: true });
      return say({ pid: e.p, ...BU_SAY.wish(color) });
    }
    case 'budraw': {
      const chain = e.cnt >= SAY.buChain;
      const m = BU_SAY.draws(e.cnt);
      return say({
        pid: e.p,
        ...m,
        ...(chain
          ? {
              ...{ title: BU_SAY.chain(e.cnt), sub: whole(c.v, e.p, m), icon: '🃏', tone: 'red' as const, ms: 1700 },
              taunt: spruch('buChain', e.p, { n: e.cnt }),
            }
          : {}),
        // Nur wer selbst zieht, hört Pech. Zu acht setzte sonst ständig die Musik aus
        ...(chain && e.p === App.me ? { sfx: 'jfail_mm' as const } : {}),
      });
    }
    case 'busit': {
      // Zu zweit bin nach dem Aussetzen wieder ich dran
      const two = e.p !== App.me && plays(c.v, App.me) && people === 2;
      return say(two ? { text: BU_LINE.sitsTwo(nameOf(c.v, e.p)) } : { pid: e.p, ...BU_SAY.sits });
    }
    case 'bupass':
      return say({ pid: e.p, ...BU_SAY.pass });
    case 'bumix':
      return say({ text: BU_SAY.mix });
    case 'buruf':
      return say({ pid: e.p, ...BU_SAY.call, taunt: spruch('buRuf', e.p), sfx: 'mm_letzte' });
    case 'buforgot': {
      const by = e.by ? (e.by === App.me ? null : nameOf(c.v, e.by)) : undefined;
      const m = by === undefined ? BU_SAY.forgets(e.cnt) : BU_SAY.caught(by, e.cnt);
      return say({
        pid: e.p,
        ...m,
        ...{
          title: e.by ? BU_SAY.gotcha : BU_SAY.forgot,
          sub: whole(c.v, e.p, m),
          icon: '🙀',
          tone: 'red' as const,
          ms: 1700,
        },
        // Manche Sprüche sagen „zwei“, bei leerem Stapel können es weniger sein
        taunt: e.cnt === 2 ? spruch('buForgot', e.p) : undefined,
      });
    }
    case 'buswap': {
      const me = e.p === App.me || e.to === App.me;
      return say({
        pid: e.p,
        ...BU_SAY.swaps(e.to === App.me ? null : nameOf(c.v, e.to)),
        // Wer mit mir tauscht, steht im Spruch, nie wie gut die Hand war: Die kennen nur wir beide
        taunt: me ? taunt('buSwapMe', { name: nameOf(c.v, e.p === App.me ? e.to : e.p) }, e.n) : undefined,
      });
    }
    case 'bugive':
      return say({ text: BU_SAY.gives });
    case 'buout':
      return say({
        pid: e.p,
        ...BU_SAY.outs,
        ...{ title: BU_SAY.out, sub: whole(c.v, e.p, BU_SAY.outs), icon: '🏁', tone: 'gold' as const, ms: 1900 },
        taunt: spruch(e.four ? 'buOutFour' : 'buOut', e.p),
        sfx: 'jout_rm',
      });
    case 'bustop':
      return say({
        text: e.how === 'brake' ? BU_SAY.brake(buPerHead(c.v)) : BU_SAY.stuck,
        title: BU_SAY.stop,
        sub: esc(e.how === 'brake' ? BU_SAY.brakeSub(buPerHead(c.v)) : BU_SAY.stuckSub),
        ms: 2000,
      });
    case 'buscore': {
      // Pech klingt nur, wo ich hinten liege, erst nach „Alles weg“ und am Partieende nie (Enthüllung)
      const most = Math.max(...Object.values(e.pts));
      if (cue && most > 0 && e.pts[App.me] === most) {
        const here = (): boolean => App.view?.phase === 'end' && App.view.games === c.v.games && App.view.bu?.r === e.r;
        setTimeout(() => here() && sfx('jfail_rm'), e.by ? BU_OUT_MS : 0);
      }
      return e.by ? say({ text: BU_LINE.roundOver(e.r) }) : undefined;
    }
  }
}
