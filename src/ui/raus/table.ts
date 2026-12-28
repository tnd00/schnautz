/*
 * Rausschmiss am Tisch.
 * shortcut: schlichter erster Tisch ohne Brett, damit das Gerüst spielbar ist. Das Brett baut schnautz-web-rausschmiss.
 */
import { raDaheim, raMoves, raOf, raRules, raWhyNot } from '../../game/raus';
import type { RaState } from '../../game/raus-typen';
import type { Player, View } from '../../game/types';
import { RA_LINE, RA_UI } from '../../content/texts/raus-say';
import { offline, OFFLINE_WAIT, playFor, STATUS } from '../../content/texts/status';
import { TABLE } from '../../content/texts/table';
import { reignOf } from '../../game/games';
import { App } from '../app';
import { ceremonyOn } from '../ceremony';
import { esc } from '../dom';
import { onlyBotsPlaying, pById, turnId } from '../helpers';
import { reignHTML } from '../render/marks';
import { botsOnlyHTML } from '../render/result';
import { sign } from '../sign';
import { endMain, turnMain, type Status } from '../status';
import { valueHTML } from '../table/seat';
import type { NewTable } from '../table/spec';
import type { CenterModel, MeModel, MeOut, SeatModel, TagModel } from '../table/types';

export const raOfView = (v: View): RaState | null => raOf(v) ?? null;
export const plays = (v: View, id: string): boolean => !!raOf(v)?.P[id];
/** Bis zur Enthüllung verrät der Tisch nicht, wer gewonnen hat */
export const late = (v: View): boolean => v.phase === 'over' && (!!App.zerHide || ceremonyOn());

/** Wo eine Figur steht, für den Vorleser */
export const where = (S: RaState, x: number): string =>
  x < 0 ? RA_UI.wait : x === 0 ? RA_UI.gate : x >= S.W ? RA_UI.home : RA_UI.left(S.W - x);
const short = (S: RaState, x: number): string => (x < 0 ? '💤' : x >= S.W ? '🏠' : String(S.W - x));

/** Was für mich gerade ansteht */
export function note(v: View): string {
  const S = raOf(v);
  if (!S || v.phase !== 'play' || turnId(v) !== App.me) return '';
  if (S.s) return RA_LINE.open;
  if (S.pick) return raMoves(S, raRules(v), App.me, S.d).length === 1 ? RA_LINE.only : RA_LINE.pick;
  return S.left > 1 || S.mid ? RA_LINE.tries(S.left) : RA_LINE.roll;
}

function tag(v: View, p: Player): TagModel | null {
  if (!plays(v, p.id) || late(v)) return null;
  if (v.phase === 'over') {
    if (v.log.some((e) => e.k === 'raend' && e.last === p.id))
      return { text: RA_UI.loserTag, title: RA_UI.loser, sign: '🛋️', kind: 'loser', cls: 'outt' };
    return p.place ? { text: TABLE.tag.place(p.place), kind: 'plain' } : null;
  }
  if (v.phase !== 'play') return null;
  // Beim Anwürfeln steht an jedem Platz, was dort gefallen ist
  const geworfen = raOf(v)?.s?.d[p.id];
  if (geworfen) return { text: String(geworfen), title: RA_UI.threw(geworfen), sign: '🎲', kind: 'plain' };
  if (turnId(v) !== p.id) return null;
  return { text: TABLE.tag.turn, kind: 'turn', cls: 'turn', ...(p.id === App.me ? {} : { think: true }) };
}

export function seatSay(v: View, p: Player): string {
  const S = raOf(v);
  if (!S?.P[p.id]) return RA_UI.notIn;
  const t = tag(v, p);
  return [
    p.bot && p.id !== App.me ? RA_UI.ai : '',
    !late(v) && reignOf(v)?.win === p.id ? TABLE.crown : '',
    ...S.P[p.id].map((x, i) => RA_UI.fig(i + 1, where(S, x))),
    t?.title || t?.text || '',
  ]
    .filter(Boolean)
    .join(', ');
}

function seat(v: View, p: Player): SeatModel | null {
  const S = raOf(v);
  if (!S) return null;
  const P = S.P[p.id];
  const homes = P ? RA_UI.homes(raDaheim(S, p.id), P.length) : '';
  return {
    ...{ id: p.id, name: p.name, bot: !!p.bot, count: '', tag: tag(v, p) },
    marks: late(v) ? '' : reignHTML(v, p.id),
    value: P ? valueHTML({ k: 'cards', html: `${raDaheim(S, p.id)}/${P.length}`, title: homes }) : '',
    body: `<div class="tnone">${P ? P.map((x) => short(S, x)).join(' · ') : RA_UI.notIn}</div>`,
    st: [
      ...(v.phase === 'play' && turnId(v) === p.id ? (['turn'] as const) : []),
      ...(p.online ? [] : (['offline'] as const)),
    ],
    aim: v.players.some((q) => q.id === App.me),
    cls: ['sh', 'ra'],
    say: seatSay(v, p),
  };
}

function center(v: View): CenterModel | null {
  const S = raOf(v);
  if (!S) return null;
  const say = RA_UI.die(S.d);
  const body = `<span class="tnone">${sign('🎲', say)} ${S.d || ''}</span>`;
  return { cap: '', label: say, stacks: [{ k: 'pile', cls: 'pile', title: say, body }] };
}

function me(v: View): MeModel | MeOut | null {
  const S = raOf(v);
  if (!S) return null;
  const p = pById(v, App.me);
  const P = S.P[App.me];
  if (!p || !P) return { out: RA_UI.off, cls: ['shme', 'rame'] };
  const why = raWhyNot(v, App.me, { type: 'raroll' });
  const figs = P.map((x, i) => {
    const no = raWhyNot(v, App.me, { type: 'ramove', i });
    const say = RA_UI.fig(i + 1, where(S, x));
    return `<button type="button" class="btn small" data-act="ramove" data-i="${i}" aria-label="${esc(say)}"${no ? ' aria-disabled="true"' : ''}>${short(S, x)}</button>`;
  });
  return {
    head: {
      marks: late(v) ? '' : reignHTML(v, p.id),
      pill: `<span class="pill">${esc(RA_UI.homes(raDaheim(S, p.id), P.length))}</span>`,
    },
    rows: `<div class="btns">${figs.join('')}</div>`,
    bar:
      v.phase === 'play'
        ? {
            btns: [{ act: 'raroll', label: RA_UI.roll, intent: 'go', cls: 'primary', ok: !why, why }],
            slots: 1,
            cls: 'rabar',
          }
        : null,
    st: v.phase === 'play' && turnId(v) === App.me ? ['turn'] : [],
    cls: ['shme', 'rame'],
    say: seatSay(v, p),
  };
}

export function raStatus(v: View): Status {
  if (v.phase === 'over' && raOf(v)) {
    const revealing = late(v);
    return { main: endMain(v, revealing), sub: revealing ? RA_LINE.over : '', tone: 'over' };
  }
  if (v.phase !== 'play' || !raOf(v)) return { main: '', sub: '', tone: 'calm' };
  const cur = turnId(v);
  const own = cur === App.me;
  let st: Status = {
    main: own ? `<em>${STATUS.myTurn}</em>` : turnMain(v, cur),
    sub: esc(note(v)),
    tone: own ? 'turn' : 'calm',
  };
  let quick = !plays(v, App.me) && onlyBotsPlaying(v) ? botsOnlyHTML(v, true) : '';
  const off = v.players.find((p) => p.id === cur && !p.online && !p.bot && !own);
  if (off) {
    const nm = esc(off.name);
    if (App.role === 'host' && !quick) {
      st = { ...st, main: offline(`<b>${nm}</b>`) };
      quick = `<button class="btn ghost small" data-act="skip"><span class="qlbl">${playFor(nm)}</span></button>`;
    } else st = { ...st, sub: `${offline(nm)} ${OFFLINE_WAIT}` };
  }
  return quick ? { ...st, quick } : st;
}

export const raSpecBase: Omit<NewTable, 'status' | 'sheet'> = {
  badge: false,
  actor: (v) => (v.phase === 'play' ? turnId(v) : null),
  seat,
  center,
  me,
  drag: null,
};
