/*
 * Schocken: Ansagen und Sprüche am Tisch über emit, die Stufe sagt cueOf (src/ui/levels.ts). Das Lüften sagt `liftSay` an,
 * sobald die Deckel wandern (./fx.ts), alles andere `scSays` mit dem Effekt des Eintrags. Texte in schocken-say.ts, Töpfe
 * in taunts/schocken.json.
 */
import type { LogEntry } from '../../game/types';
import { SC_NAME } from '../../content/texts/common';
import { SC_SAY } from '../../content/texts/schocken-say';
import { confetti } from '../animations';
import { App } from '../app';
import { esc, listJoin } from '../dom';
import { emit, type Msg } from '../feedback';
import { nameOf } from '../helpers';
import { cueOf, type LevelCtx } from '../levels';
import { taunt } from '../taunts';

type Lift = Extract<LogEntry, { k: 'sclift' }>;

/** Zuletzt angesagtes Lüften, damit der Schub danach es nicht wiederholt */
let told = -1;

export function liftSay(c: LevelCtx, e: Lift): void {
  if (told === e.n) return;
  told = e.n;
  const cue = cueOf(e, c);
  if (!cue) return;
  const nm = (id: string): string => nameOf(c.v, id);
  if (!e.all) return emit(cue, { pid: e.lo, to: e.lo, ...SC_SAY.gets(e.c) });
  emit(cue, {
    pid: e.hi,
    to: e.lo,
    text: `${SC_NAME.aus}! ${SC_SAY.all(nm(e.lo), e.lo === App.me)}`,
    icon: '🎲',
    tone: 'gold',
    title: `${SC_NAME.aus}!`,
    sub: esc(SC_SAY.all(nm(e.lo), e.lo === App.me)),
    ms: 1900,
    sfx: 'jpasch',
    taunt: e.hi === App.me ? taunt('scAusSelf', null, e.n) : taunt('scAusOther', { name: nm(e.hi) }, e.n),
  });
  if (cue.level === 'big') confetti({ n: 60, extra: [{ ch: '🎲', n: 6 }] });
}

/** Sagt den Eintrag an. false: ist Sache von ./fx.ts */
export function scSays(c: LevelCtx, e: LogEntry): boolean {
  const { v } = c;
  const cue = cueOf(e, c);
  const nm = (id: string | undefined): string => nameOf(v, id);
  const say = (m: Msg): true => {
    if (cue) emit(cue, m);
    return true;
  };
  switch (e.k) {
    case 'scopen':
      return say(e.first ? { pid: e.first, ...SC_SAY.open, delay: 700 } : { text: SC_SAY.tie });
    case 'scturn':
      return say({ pid: e.p, ...SC_SAY.turn(e.n === 1 ? 1 : 2) });
    case 'scstand':
      return say({ pid: e.p, ...SC_SAY.max(e.r) });
    case 'sclift':
      // Ohne Ablauf (nach Verpasstem, mehrere im Schub) sagt es der Schub selbst
      liftSay(c, e);
      return true;
    case 'schalf': {
      const me = e.p === App.me;
      const text = SC_SAY.halfLost(nm(e.p), me);
      return say({
        pid: e.p,
        text,
        icon: '🎩',
        tone: 'brown',
        title: SC_SAY.half(e.half),
        sub: esc(text),
        ms: 1700,
        sfx: 'jfail_pa',
        taunt: me ? taunt('scHalfSelf', null, e.n) : taunt('scHalfOther', { name: nm(e.p) }, e.n),
      });
    }
    case 'scnew':
      return say(
        e.half === 3
          ? { text: SC_SAY.final(listJoin(e.ids.map((id) => nm(id)))) }
          : { pid: e.p, ...SC_SAY.begins, delay: 500 },
      );
    default:
      return false;
  }
}

export const sayReset = (): void => {
  told = -1;
};
