/*
 * Gier: Ansagen und Sprüche am Tisch über emit, die Stufe sagt cueOf (src/ui/levels.ts). Karten sieht und hört man nur
 * (fx.ts). Am Partieende nennt hier nichts Punkte oder den Krümel.
 */
import { giOf } from '../../game/gier';
import { giKey, giKind } from '../../game/gier-karten';
import type { LogEntry, View } from '../../game/types';
import { GI_LINE, GI_SAY } from '../../content/texts/gier-say';
import { ffwdInLog } from '../../net/pace';
import { App } from '../app';
import { esc } from '../dom';
import { emit, type Msg } from '../feedback';
import { nameOf } from '../helpers';
import { cueOf, type LevelCtx, SAY } from '../levels';
import { taunt } from '../taunts';
import { isFull } from './logic';

const no = (c: string): number => Number(giKey(c).slice(1));
const who = (v: View, id: string): string | null => (id === App.me ? null : nameOf(v, id));

/** So lange steht eine kleine Meldung (feedback.ts), am Rundenende wartet das Blatt sie ab */
const SMALL_MS = 1900;

export function giSays(c: LevelCtx, e: LogEntry): void {
  const cue = cueOf(e, c);
  if (!cue) return;
  const last = c.v.phase === 'end';
  const wait = (): void => void (App.holdUntil = Math.max(App.holdUntil, Date.now() + SMALL_MS));
  const say = (m: Msg): void => {
    if (!last || cue.level === 'big') return emit(cue, { ...m, hold: 250 });
    // Am Rundenende kleine Meldungen ohne Spruch, mit ihm stünden sie fast drei Sekunden
    emit(cue, { ...m, taunt: '' });
    if (ffwdInLog(c.v.log)) return;
    wait();
    // Sie erscheinen erst nach dem Zeichnen, das dauert auf langsamen Geräten. Ab da zählt die Zeit
    setTimeout(wait, 60);
  };
  const spruch = (pot: string, p: string, n?: number): string =>
    p === App.me ? taunt(`${pot}Self`, { n }, e.n) : taunt(`${pot}Other`, { name: nameOf(c.v, p), n }, e.n);
  switch (e.k) {
    case 'giround':
      return say({ pid: e.start, ...GI_SAY.begins, delay: 700 });
    case 'gicard': {
      const P = giOf(c.v)?.P[e.p];
      return P && isFull(P) ? say({ pid: e.p, ...GI_SAY.fulls, taunt: spruch('giRandvoll', e.p) }) : undefined;
    }
    case 'gibust': {
      const text = GI_SAY.busts(who(c.v, e.p), String(no(e.c)));
      return say({
        ...{ text, title: GI_SAY.bust, sub: esc(text), icon: '💥', tone: 'red' as const, ms: 1500 },
        taunt: spruch('giFutsch', e.p, no(e.c)),
        ...(e.p === App.me ? { me: true as const, sfx: 'jfail_rm' as const } : {}),
      });
    }
    case 'gisave':
      return say({
        text: GI_SAY.saves(who(c.v, e.p), String(no(e.c))),
        taunt: spruch('giSchwein', e.p, no(e.c)),
        ...(e.p === App.me ? { me: true as const } : {}),
      });
    case 'gigive': {
      const tut = giKind(e.c).tut ?? 'heim';
      const pot = tut === 'heim' ? 'giFeierabend' : 'giNachschlag';
      return say({
        ...{ text: GI_SAY.gives(who(c.v, e.p), who(c.v, e.to), e.p === e.to, tut), to: e.to },
        ...(tut === 'schwein' ? {} : { taunt: spruch(pot, e.to) }),
      });
    }
    case 'gistop':
      return say({
        ...{ pid: e.p, ...GI_SAY.stops(e.pts) },
        taunt:
          e.p !== App.me && e.pts < SAY.giFrueh
            ? taunt('giFrueh', { name: nameOf(c.v, e.p), n: e.pts }, e.n)
            : spruch('giSatt', e.p, e.pts),
      });
    case 'gilost':
      return say({ text: e.c.startsWith('schwein') ? GI_SAY.lost : GI_SAY.lostCard });
    case 'gimix':
      return say({ text: GI_SAY.mix, sfx: 'deal' });
    case 'gidry':
      return say({ text: GI_SAY.dry });
    case 'giall':
      return say({
        ...{ pid: e.p, ...GI_SAY.alls, title: GI_SAY.all, sub: esc(GI_SAY.allSub) },
        ...{ icon: '🏆', tone: 'gold' as const, ms: 1900, taunt: spruch('giSieben', e.p), sfx: 'jout_rm' as const },
      });
    case 'giscore':
      return say({ text: e.all ? GI_LINE.roundOver(e.r) : GI_SAY.nobody });
  }
}
