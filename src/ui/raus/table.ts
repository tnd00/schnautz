/*
 * Rausschmiss am Tisch: in der Mitte das Brett mit Ring, Toren, Zielfeldern, Figuren und dem Becher, oben die anderen mit
 * ihren wartenden Figuren, unten meine. Wo ein Feld liegt, rechnet brett.ts, hier trägt jedes nur seine Klasse, ./fx.ts
 * legt die Maße dazu. So ändert ein neuer Stand nie einen Stil.
 */
import { raFeld, raMoves, raOf, raRules } from '../../game/raus';
import type { RaState } from '../../game/raus-typen';
import type { Player, View } from '../../game/types';
import { RA_LINE, RA_UI } from '../../content/texts/raus-say';
import { offline, offlineWait, playFor, STATUS } from '../../content/texts/status';
import { TABLE } from '../../content/texts/table';
import { reignOf } from '../../game/games';
import { App } from '../app';
import { ceremonyOn } from '../ceremony';
import { esc } from '../dom';
import { nameOf, onlyBotsPlaying, pById, turnId } from '../helpers';
import { cupSvg } from '../pasch/cup';
import { pipsHTML } from '../pasch/dice3d';
import { avatarImg } from '../pics';
import { reignHTML } from '../render/marks';
import { botsOnlyHTML } from '../render/result';
import { whyText } from '../table/hand';
import { endMain, turnMain, type Status } from '../status';
import type { NewTable } from '../table/spec';
import { ENG_AB } from './brett';
import { raLegen } from './legen';
import { wurf, zug } from './input';
import {
  figId,
  gedreht,
  gezeigt,
  laeuft,
  ortOf,
  RF,
  ringOf,
  steht,
  stubenhocker,
  waehlt,
  wegOf,
  zeichenOf,
  zuege,
} from './logic';
import type { CenterModel, MeModel, MeOut, SeatModel, TagModel } from '../table/types';

export const plays = (v: View, id: string): boolean => !!raOf(v)?.P[id];
/** Bis zur Enthüllung verrät der Tisch nicht, wer gewonnen hat */
export const late = (v: View): boolean => v.phase === 'over' && (!!App.zerHide || ceremonyOn());

/** Wo eine Figur steht, für den Vorleser */
export const where = (S: RaState, x: number): string =>
  x < 0 ? RA_UI.wait : x === 0 ? RA_UI.gate : x >= S.W ? RA_UI.home : RA_UI.left(S.W - x);
/** Was für mich gerade ansteht */
export function note(v: View): string {
  const S = raOf(v);
  if (!S || v.phase !== 'play' || laeuft() || turnId(v) !== App.me) return '';
  if (S.s) return RA_LINE.open;
  if (S.pick) return raMoves(S, raRules(v), App.me, S.d).length === 1 ? RA_LINE.only : RA_LINE.pick;
  return S.left > 1 || S.mid ? RA_LINE.tries(S.left) : RA_LINE.roll;
}

/** Wer zuletzt geworfen hat */
const wuerfelt = (v: View): string | undefined => {
  const e = v.log.filter((x) => x.k === 'raroll').at(-1);
  return e?.k === 'raroll' ? e.p : undefined;
};

function tag(v: View, p: Player): TagModel | null {
  if (!plays(v, p.id) || late(v)) return null;
  if (v.phase === 'over') {
    if (stubenhocker(v) === p.id)
      return { text: RA_UI.loserTag, title: RA_UI.loser, sign: '🛋️', kind: 'loser', cls: 'outt' };
    return p.place ? { text: TABLE.tag.place(p.place), kind: 'plain' } : null;
  }
  if (v.phase !== 'play') return null;
  // Beim Anwürfeln steht an jedem Platz, was dort gefallen ist
  const geworfen = laeuft() && wuerfelt(v) === p.id ? 0 : raOf(v)?.s?.d[p.id];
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
    ...S.P[p.id].map((_, i) => RA_UI.fig(i + 1, where(S, steht(S, p.id, i)))),
    t?.title || t?.text || '',
  ]
    .filter(Boolean)
    .join(', ');
}

/** Zeichen je Person, dieselben wie in der App (RA_ZEICHEN) */
const PFAD: Record<ReturnType<typeof zeichenOf>, string> = {
  stern: 'M12 1.5l3.1 6.8 7.4.8-5.5 5 1.5 7.3L12 17.7l-6.5 3.7L7 14.1l-5.5-5 7.4-.8z',
  herz: 'M12 21.5C4 15.5 1.5 11.5 1.5 7.8A5.3 5.3 0 0 1 12 6a5.3 5.3 0 0 1 10.5 1.8c0 3.7-2.5 7.7-10.5 13.7z',
  blitz: 'M14 1 3.5 14H11l-2 9L20 9.5h-7.5z',
  mond: 'M15.5 1.8A10.5 10.5 0 1 0 22 17.2 9.3 9.3 0 0 1 15.5 1.8z',
  tropfen: 'M12 1C8 7.5 4.5 11 4.5 15.2a7.5 7.5 0 0 0 15 0C19.5 11 16 7.5 12 1z',
  dreieck: 'M12 2.5 23 21.5H1z',
  quadrat: 'M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  plus: 'M8.5 2h7v6.5H22v7h-6.5V22h-7v-6.5H2v-7h6.5z',
};
const zeichen = (S: RaState, id: string): string =>
  `<svg class="razei" viewBox="0 0 24 24" aria-hidden="true"><path d="${PFAD[zeichenOf(S, id)]}"/></svg>`;
/** Gesicht mit kleinem Zeichen. Wer keins hat, trägt das Zeichen groß */
export function gesicht(v: View, S: RaState, id: string): string {
  const img = avatarImg(v, id, 'raavi');
  return img ? `${img}<span class="ramark">${zeichen(S, id)}</span>` : zeichen(S, id);
}
/** Farbe einer Person: ihre Stelle in der Reihe, auf jedem Gerät dieselbe (raus.css) */
export const farbe = (S: RaState, id: string): string => ` data-f="${S.ids.indexOf(id)}"`;

/** Klasse eines Orts, ./fx.ts schreibt zu jeder die Lage */
export const lage = (S: RaState, ort: string): string => {
  const [wer, k] = [ort.slice(0, ort.indexOf(':')), ort.slice(ort.lastIndexOf(':') + 1)];
  return ort.startsWith('ring:') ? `ralr${k}` : `ralz${S.ids.indexOf(wer)}-${k}`;
};

/** Wen einer meiner Züge träfe */
const trifft = (v: View, id: string, i: number): boolean => !laeuft() && zuege(v).some((m) => m.to === id && m.j === i);

/** Eine Figur, auf dem Brett oder wartend am Platz. Meine sind Knöpfe, solange ich ziehen muss */
function figur(v: View, S: RaState, id: string, i: number): string {
  const x = S.P[id][i];
  const fid = figId(id, i);
  const cls = [
    'rafig',
    RF.luft.has(fid) ? 'luft' : '',
    trifft(v, id, i) ? 'opfer' : '',
    x < 0 ? '' : lage(S, ortOf(S, id, i, x)),
  ];
  const ich = id === App.me;
  const wo = where(S, steht(S, id, i));
  const was = ich ? RA_UI.mine(i + 1, wo) : RA_UI.other(nameOf(v, id), i + 1, wo);
  const kopf = (extra: string): string =>
    `class="${[...cls, extra].filter(Boolean).join(' ')}" data-fig="${esc(fid)}"${farbe(S, id)}`;
  if (!ich || !waehlt(v) || laeuft())
    return `<span ${kopf('')} role="img" aria-label="${esc(was)}">${gesicht(v, S, id)}</span>`;
  const { no } = zug(v, i);
  const ziel = zuege(v).find((m) => m.i === i || (m.v < 0 && x < 0));
  const say = ziel?.to && !no ? `${was}, ${RA_UI.hits(nameOf(v, ziel.to))}` : was;
  return (
    `<button type="button" ${kopf(no ? '' : 'kann')} data-act="ramove" data-i="${i}" data-fk="ra:f${i}" aria-label="${esc(say)}"` +
    `${no ? ` aria-disabled="true" aria-description="${esc(whyText(no) ?? '')}"` : ' data-drag="fig"'}>${gesicht(v, S, id)}</button>`
  );
}

/** Warteplätze einer Person, besetzt oder frei */
const warte = (v: View, S: RaState, id: string, cls = ''): string =>
  `<span class="rawarte${cls}"${farbe(S, id)}>` +
  S.P[id]
    .map(
      (x, i) => `<span class="raplatz" data-o="${esc(ortOf(S, id, i, -1))}">${x < 0 ? figur(v, S, id, i) : ''}</span>`,
    )
    .join('') +
  '</span>';

function seat(v: View, p: Player): SeatModel | null {
  const S = raOf(v);
  if (!S) return null;
  return {
    ...{ id: p.id, name: p.name, bot: !!p.bot, count: '', value: '', tag: tag(v, p) },
    marks: late(v) ? '' : reignHTML(v, p.id),
    body: S.P[p.id]
      ? `<span class="rakopf"${farbe(S, p.id)} aria-hidden="true">${gesicht(v, S, p.id)}</span>${warte(v, S, p.id)}`
      : `<div class="tnone">${RA_UI.notIn}</div>`,
    st: [
      ...(v.phase === 'play' && turnId(v) === p.id ? (['turn'] as const) : []),
      ...(p.online ? [] : (['offline'] as const)),
    ],
    aim: v.players.some((q) => q.id === App.me),
    cls: ['sh', 'ra'],
    say: seatSay(v, p),
  };
}

function felder(v: View, S: RaState): string {
  // Wohin meine Züge führen. Ein Tipp auf das Feld zieht dieselbe Figur, der Vorleser nimmt die Figur selbst
  const hin = new Map(laeuft() ? [] : zuege(v).map((m) => [wegOf(S, App.me, m).at(-1)!, m] as const));
  const feld = (ort: string, cls: string, extra = '', inhalt = ''): string => {
    const m = hin.get(ort);
    return (
      `<span class="${cls} ${lage(S, ort)}${m ? ' hin' : ''}" data-drop="ort" data-o="${esc(ort)}"${extra}` +
      `${m ? ` data-act="ramove" data-i="${m.i}"` : ''}>${inhalt}</span>`
    );
  };
  const tore = new Map(S.ids.map((id) => [gedreht(S, raFeld(S, id, 0)), id]));
  const ring = Array.from({ length: ringOf(S) }, (_, i) => {
    const wer = tore.get(i);
    return wer ? feld(`ring:${i}`, 'rafeld tor', farbe(S, wer), zeichen(S, wer)) : feld(`ring:${i}`, 'rafeld');
  });
  const ziele = S.ids.flatMap((id) =>
    S.P[id].map((_, k) => feld(ortOf(S, id, 0, S.W + k), 'rafeld ziel', farbe(S, id), zeichen(S, id))),
  );
  return `<div class="rafelder" aria-hidden="true">${[...ring, ...ziele].join('')}</div>`;
}

/** Becher mit Würfel, der ganze Kreis ist die Fläche zum Tippen, Halten und Wischen (../pasch/cup.ts) */
function becher(v: View, S: RaState): string {
  const { no } = wurf(v);
  const d = laeuft() ? RF.augen : S.d;
  const meins = v.phase === 'play' && turnId(gezeigt(v)) === App.me && plays(v, App.me);
  const say = `${RA_UI.roll}. ${RA_UI.die(d)}`;
  const inhalt = `${cupSvg()}<span class="pdie rawurf${d ? '' : ' blank'}" data-n="${d}">${pipsHTML(d)}</span>`;
  if (!meins) return `<div class="rabecher" role="img" aria-label="${esc(RA_UI.die(d))}">${inhalt}</div>`;
  return (
    `<button type="button" class="rabecher pacup${no || laeuft() ? '' : ' dran'}" data-act="raroll" data-fk="ra:cup" aria-label="${esc(say)}"` +
    `${no ? ` aria-disabled="true" aria-description="${esc(whyText(no) ?? '')}"` : ''}>${inhalt}</button>`
  );
}

function center(v: View): CenterModel | null {
  const S = raOf(v);
  if (!S) return null;
  const da = S.ids.flatMap((id) => S.P[id].map((x, i) => ({ id, i, x }))).filter((f) => f.x >= 0);
  // Meine zuletzt, sie liegen oben
  da.sort((a, b) => Number(a.id === App.me) - Number(b.id === App.me));
  // Wen mein Zug träfe, trägt ein Kreuz. Es liegt über allen Figuren, sonst deckt es meine Figur vom Feld daneben zu
  const kreuze = da
    .filter((f) => trifft(v, f.id, f.i))
    .map((f) => `<i class="rakreuz ${lage(S, ortOf(S, f.id, f.i, f.x))}" aria-hidden="true">✕</i>`);
  return {
    ...{ cap: '', label: RA_UI.board(ringOf(S)) },
    stacks: [
      {
        ...{ k: 'table', cls: `rabrett${S.ids.length >= ENG_AB ? ' eng' : ''}`, title: '' },
        body: felder(v, S) + da.map((f) => figur(v, S, f.id, f.i)).join('') + kreuze.join('') + becher(v, S),
      },
    ],
  };
}

function me(v: View): MeModel | MeOut | null {
  const S = raOf(v);
  if (!S) return null;
  const p = pById(v, App.me);
  if (!p || !S.P[App.me]) return { out: RA_UI.off, cls: ['shme', 'rame'] };
  return {
    head: { marks: late(v) ? '' : reignHTML(v, p.id) },
    rows: warte(v, S, App.me, ' meine'),
    // Kein Knopf „Würfeln“: Der Becher auf dem Brett ist der Tipp-Weg
    bar: null,
    st: v.phase === 'play' && turnId(gezeigt(v)) === App.me ? ['turn'] : [],
    cls: ['shme', 'rame'],
    say: seatSay(gezeigt(v), p),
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
  // Läuft noch etwas, träfe „Für … spielen“ schon die nächste Person
  const off = !laeuft() && v.players.find((p) => p.id === cur && !p.online && !p.bot && !own);
  if (off) {
    const nm = esc(off.name);
    st = { ...st, off: off.id };
    if (App.role === 'host' && !quick) {
      st = { ...st, main: offline(`<b>${nm}</b>`) };
      quick = `<button class="btn ghost small" data-act="skip"><span class="qlbl">${playFor(nm, v.rules.turnSecs)}</span></button>`;
    } else st = { ...st, sub: offlineWait(nm, v.rules.turnSecs) };
  }
  return quick ? { ...st, quick } : st;
}

export const raSpecBase: Omit<NewTable, 'status' | 'sheet'> = {
  badge: false,
  actor: (v) => (v.phase === 'play' ? turnId(v) : null),
  held: (v) => (laeuft() ? gezeigt(v) : null),
  seat,
  center,
  me,
  wrote: (el) => raLegen(el),
  drag: true,
};
