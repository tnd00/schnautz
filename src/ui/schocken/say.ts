/*
 * Schocken: Ansagen und Sprüche am Tisch über emit, die Stufe sagt cueOf (src/ui/levels.ts). Das Lüften sagt `liftSay` an,
 * sobald die Deckel wandern (./fx.ts), alles andere `scSays` mit dem Effekt des Eintrags. Texte in schocken-say.ts, Töpfe
 * in taunts/schocken.json.
 */
import type { LogEntry, View } from '../../game/types';
import { ffwdInLog } from '../../net/pace';
import { SC_NAME } from '../../content/texts/common';
import { SC_SAY, SC_UI } from '../../content/texts/schocken-say';
import { confetti } from '../animations';
import { App } from '../app';
import { esc, listJoin } from '../dom';
import { annLeft, emit, type Msg, toast } from '../feedback';
import { frameOpen } from '../frame-pause';
import { nameOf, turnId } from '../helpers';
import { cueOf, type LevelCtx } from '../levels';
import { isApp } from '../native';
import { askOnFirstTap, motionAsks, motionAvail } from '../pasch/shake';
import { prefs } from '../prefs';
import { taunt } from '../taunts';
import { cupName, rival } from './logic';

type Lift = Extract<LogEntry, { k: 'sclift' }>;

/** Zuletzt angesagtes Lüften, damit der Schub danach es nicht wiederholt */
let told = -1;

export function liftSay(c: LevelCtx, e: Lift): void {
  if (told === e.n) return;
  told = e.n;
  const cue = cueOf(e, c);
  if (!cue) return;
  const nm = (id: string): string => nameOf(c.v, id);
  if (!e.all) {
    const top = e.w[e.hi];
    return emit(cue, { pid: e.lo, to: e.lo, ...SC_SAY.gets(e.c, top ? cupName(c.v, top) : '', nm(e.hi)) });
  }
  emit(cue, {
    pid: e.hi,
    to: e.lo,
    text: `${SC_NAME.aus}! ${SC_SAY.all(nm(e.lo), e.lo === App.me)}`,
    icon: '🎲',
    tone: 'gold',
    title: `${SC_NAME.aus}!`,
    sub: esc(SC_SAY.all(nm(e.lo), e.lo === App.me)),
    ms: 1900,
    sfx: 'jschock',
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
      return say({ pid: e.p, ...SC_SAY.turn(e.c === 1 ? 1 : 2) });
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
        sfx: 'jfail_sc',
        taunt: me ? taunt('scHalfSelf', null, e.n) : taunt('scHalfOther', { name: nm(e.p) }, e.n),
        // Das Blatt wartet auf die Ansage, beim Vorspulen kommt keins und die KI soll nicht warten
        ...(ffwdInLog(v.log) ? {} : { hold: 250 }),
      });
    }
    case 'scnew':
      return say(
        e.half === 3
          ? { text: SC_SAY.final(listJoin(e.ids.map((id) => nm(id))), rival(e.ids, nm)) }
          : { pid: e.p, ...SC_SAY.begins, delay: 500 },
      );
    default:
      return false;
  }
}

const HINT = { key: '', shown: false };

/** Nach dem Zeichnen am Anfang jedes eigenen Zugs: wie man würfelt, beim ersten Mal ausführlich */
export function scTurnHint(v: View): void {
  const S = v.sc;
  const key = S && v.phase === 'play' && turnId(v) === App.me && !S.roll ? `${v.games}:${S.t}` : '';
  if (key === HINT.key) return;
  HINT.key = key;
  if (!key) return;
  setTimeout(() => {
    if (HINT.key !== key || frameOpen()) return;
    const first = !HINT.shown;
    HINT.shown = true;
    const touch = !!window.matchMedia?.('(pointer: coarse)').matches;
    const how = !touch ? 'mouse' : (isApp() || motionAvail()) && prefs().shake ? 'shake' : 'touch';
    emit({ level: first ? 'mid' : 'small' }, { text: SC_UI.hint(how, first), now: true });
  }, 1200 + annLeft());
}

/** Bewegungsdaten beim ersten Tipp erfragen, sobald Schocken gewählt ist, wie paMotionEarly */
export function scMotionEarly(): void {
  askOnFirstTap(
    () => App.view?.game === 'schocken' && prefs().shake,
    () => {
      if (motionAsks()) toast(SC_UI.motion, 3600);
    },
  );
}

export const sayReset = (): void => {
  told = -1;
  HINT.key = '';
};
