/* Klingelstreich: Ansagen und Sprüche am Tisch über emit, die Stufe sagt cueOf (src/ui/levels.ts) */
import type { LogEntry, View } from '../../game/types';
import { glSecs } from '../../content/texts/glocke';
import { GL_LINE, GL_SAY, GL_UI } from '../../content/texts/glocke-say';
import { ffwdInLog } from '../../net/pace';
import { App } from '../app';
import { esc, listJoin } from '../dom';
import { emit, labelText, type Msg } from '../feedback';
import { STOP_MS } from '../ceremony-plan';
import { nameOf } from '../helpers';
import { cueOf, type LevelCtx } from '../levels';
import { sfx } from '../sound';
import { taunt } from '../taunts';
import { verdictIn } from './input';
import { GL, glLeft, nearFive } from './logic';

/** „Du und Lena“ */
const names = (v: View, ps: readonly string[]): string =>
  listJoin([...ps].sort((a, b) => Number(b === App.me) - Number(a === App.me)).map((id) => nameOf(v, id)));

/** Was mich in dieser Partie zuletzt rausgeworfen hat, steht dann in „Du bist raus!“ */
let zuletzt = '';

/** Partie, in der die Notbremse schon angekündigt ist */
let warned = '';

/** Notbremse: einmal ansagen, bevor Schluss ist. Danach zählt der Hinweis in der App mit */
function warn({ prev, v }: LevelCtx): void {
  const left = glLeft(v);
  const key = `${App.code}|${v.games}`;
  if (!left || warned === key || ffwdInLog(v.log)) return;
  warned = key;
  // Nach dem Neuladen mittendrin steht es schon im Hinweis
  if (glLeft(prev)) return;
  emit(
    { level: 'big', beat: true },
    { text: GL_LINE.last(left), title: GL_SAY.soon, sub: esc(GL_SAY.soonSub(left)), ms: 1700 },
  );
}

export function glSays(c: LevelCtx, e: LogEntry): void {
  warn(c);
  // Mein Schlag, falls dieses Urteil auch ihn beantwortet
  const { hit } = GL;
  if (hit && (e.k === 'glwin' || e.k === 'gltie' || (e.k === 'glfalse' && e.p === App.me))) GL.hit = null;
  const cue = cueOf(e, c);
  if (!cue) return;
  // Das Urteil, das mich am Ende rauswarf: Als kleine Meldung käme es erst nach der Krone, also steht es in „Du bist raus!“
  const raus = c.fresh.findIndex((x) => x.k === 'glout' && x.p === App.me);
  const urteil =
    raus >= 0 && c.fresh.some((x) => x.k === 'glend')
      ? c.fresh
          .slice(0, raus)
          .filter((x) => x.k === 'glwin' || x.k === 'glfalse')
          .at(-1)
      : undefined;
  const say = (m: Msg): void => {
    if (e.n !== urteil?.n) return emit(cue, m);
    zuletzt = `${labelText(m.pid, m.text, m.mine)}.`;
    if (m.sfx) setTimeout(sfx, m.sfxIn ?? 0, m.sfx);
  };
  const spruch = (pot: string, p: string, n?: number): string =>
    p === App.me ? taunt(`${pot}Self`, { n }, e.n) : taunt(`${pot}Other`, { name: nameOf(c.v, p), n }, e.n);
  switch (e.k) {
    case 'glwin': {
      const vor = hit?.five && e.p !== App.me ? hit.ms - e.ms : 0;
      return say({
        ...{ pid: e.p, ...GL_SAY.wins(e.cnt), sfx: 'gl_richtig', sfxIn: verdictIn() },
        ...(vor > 0 ? { text: GL_SAY.before(glSecs(vor), e.cnt) } : {}),
        taunt: spruch(e.pot ? 'glPot' : 'glHaul', e.p, e.cnt),
      });
    }
    case 'gltie': {
      const text = GL_SAY.ties(names(c.v, e.ps), e.cnt);
      return say({
        ...{ text, title: GL_SAY.tie, sub: esc(text), icon: '🤝', ms: 1500 },
        taunt: taunt('glTie', null, e.n),
      });
    }
    case 'glfalse': {
      const was = e.p === App.me && hit ? nearFive(hit.sum) : '';
      return say({
        ...{ pid: e.p, ...GL_SAY.wrong, sfx: 'gl_falsch', sfxIn: verdictIn() },
        ...(was ? { mine: GL_SAY.wrongAt(was) } : {}),
        taunt: spruch('glFalse', e.p),
      });
    }
    case 'glout':
      return say({
        ...{
          pid: e.p,
          ...GL_SAY.out,
          title: GL_SAY.outTitle,
          sub: esc(urteil ? zuletzt : GL_UI.out),
          icon: '🚪',
          ms: 1500,
        },
        taunt: spruch('glOut', e.p),
      });
    case 'glre':
      return say({ text: GL_SAY.again, sfx: 'deal' });
    case 'gllast':
      return say({ text: GL_SAY.last });
    case 'glstop':
      return say({
        ...{ text: GL_SAY.brake(e.cnt), title: GL_SAY.stop, sub: esc(GL_SAY.stopSub(e.cnt)), ms: STOP_MS },
      });
  }
}
