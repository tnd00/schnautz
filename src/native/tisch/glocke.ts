/*
 * Klingelstreich als Szene der Tischsprache (Absprache mit design: docs/spiele/glocke-tisch.md im Repo der App). Eigen ist
 * das Feld `klingel` neben `mitte`. Die App misst selbst und schickt drei Zeitpunkte ihrer Uhr (`zeit`): wann ein Bild
 * zu sehen war, wann ein Finger aufkam und bis wann sicher keiner kam. Gerechnet wird in src/net/glocke.ts.
 *
 * Solange sich eine Karte umdreht (`neu` bis `aufUm`), nennt kein Satz sie außer `klingel.sag`, den die App erst danach
 * vorliest. `still` verrät die Fünf, die App zeigt es
 * nirgends.
 */
import type { Player, View } from '../../game/types';
import { glCardName } from '../../content/texts/glocke';
import { GL_LINE, GL_SHEET, GL_UI } from '../../content/texts/glocke-say';
import { glClock, glQuiet, glRead, glSeen } from '../../net/glocke';
import { App } from '../../ui/app';
import { glFlipNow, ringAt } from '../../ui/glocke/input';
import {
  bare,
  canRing,
  GL,
  glBtnWhy,
  glLeft,
  glOf,
  isOut,
  lastPile,
  late,
  myTurn,
  openSay,
  plays,
  quietTil,
  topOf,
  turning,
  verdict,
} from '../../ui/glocke/logic';
import { glSheet } from '../../ui/glocke/sheet';
import { glNote, glStatus } from '../../ui/glocke/status';
import { glBtns, glSeatSay, glSpecBase, pileText } from '../../ui/glocke/table';
import {
  barOf,
  type Built,
  type Hit,
  type J,
  newBuilt,
  sceneOf,
  seatOf,
  seatsOf,
  sheetOf,
  type TischGame,
  why,
} from './base';

const spec = { ...glSpecBase, status: glStatus, sheet: glSheet };
const teil = (c: string): string => `gl:${c}`;

/** Umdrehen, beim Tippen neu geprüft */
const flip: Hit = (v, t) => {
  const no = glBtnWhy(v);
  if (no) return t.fail(v, no);
  t.mine('glflip');
  glFlipNow();
};

function open(v: View, id: string): J {
  const S = glOf(v)!;
  const o = topOf(S, id);
  return {
    ...{ id: `offen:${id}`, art: 'stapel', sag: GL_UI.open(openSay(S, id)), anzahl: S.P[id].o.length },
    teile: o.map((c) => ({
      ...{ id: teil(c), art: 'karte', bild: c.slice(0, 2) },
      sag: turning() && GL.neu?.c === c ? GL_UI.flip : glCardName(c),
    })),
  };
}

function seat(v: View, p: Player, b: Built): J {
  const S = glOf(v)!;
  const da = plays(v, p.id);
  const mine = p.id === App.me;
  // Was jemand offen liegen hat, zählt auch nach dem Ausscheiden weiter
  const zonen = da && (!isOut(v, p.id) || S.P[p.id].o.length) ? [open(v, p.id)] : [];
  if (mine && zonen.length && !isOut(v, p.id)) {
    const { n } = S.P[p.id];
    const no = glBtnWhy(v);
    if (myTurn(v)) b.hits.set(`deck:${p.id}`, flip);
    zonen.push({
      ...{
        id: `deck:${p.id}`,
        art: 'stapel',
        sag: GL_UI.deck(n),
        teile: [],
        anzahl: n,
        ...(n ? { verdeckt: true } : {}),
      },
      ...(myTurn(v) ? { tap: { ok: !no, ...(no ? { grund: why(v, no) } : { leuchten: true }) } } : {}),
    });
  }
  return seatOf(v, p, spec.seat(v, p), {
    lose: 'fussmatte',
    wert: da && !isOut(v, p.id) && { art: 'karten', zahl: S.P[p.id].n, text: GL_UI.cards(S.P[p.id].n) },
    wieOft: GL_SHEET.count,
    late: late(v),
    st: da ? [] : ['zuschauer'],
    zonen,
    hinweis: !da ? (mine ? GL_UI.off : GL_UI.notIn) : isOut(v, p.id) && mine ? GL_UI.out : false,
    sag: glSeatSay(v, p),
  });
}

const ART = { glwin: 'geholt', glfalse: 'falsch', gltie: 'gleich' } as const;

function bell(v: View): J {
  const S = glOf(v)!;
  const e = verdict(v);
  const offen = canRing(v);
  return {
    bild: S.t,
    ...(GL.neu ? { neu: teil(GL.neu.c), aufUm: GL.at, sag: glCardName(GL.neu.c) } : {}),
    still: Date.now() < quietTil(v),
    offen,
    ...(offen || v.phase !== 'play' ? {} : { grund: isOut(v, App.me) ? why(v, { e: 'gl.out' }) : GL_UI.off }),
    haufen: S.pot.length,
    ...(v.phase === 'play' && lastPile(v) ? { letzter: true } : {}),
    ...(e
      ? {
          urteil: {
            ...{ nr: e.n, art: ART[e.k], ids: e.k === 'gltie' ? e.ps : [e.p] },
            ...(e.k === 'glfalse' ? { an: e.who, karten: e.cnt ?? e.who.length } : { karten: e.cnt, ms: e.ms }),
          },
        }
      : {}),
  };
}

function build(v: View): Built {
  const b = newBuilt();
  const S = glOf(v);
  if (!S) return b;
  const titel = v.phase === 'play' ? pileText(v) : '';
  const sheet = glSheet(v);
  const left = glLeft(v);
  const hinweis = bare(v, App.me) ? glNote(v) : left ? GL_LINE.last(left) : '';
  b.szene = sceneOf(
    v,
    spec,
    seatsOf(v).map((p) => seat(v, p, b)),
    {
      mitte: {
        ...(titel ? { titel } : {}),
        sag: [titel, GL_UI.middle(S.pot.length)].filter(Boolean).join('. '),
        zonen: [],
      },
      leiste: barOf(v, b, glBtns(v), () => flip, { quick: glStatus(v).quick }),
      hinweis: hinweis ? { text: hinweis } : undefined,
      ergebnis: sheetOf(v, b, sheet, {
        kopf: sheet?.key ? 'krone' : 'handschlag',
        zeile: (r) => (r.tone === 'lose' ? 'fussmatte' : r.tone === 'win' ? 'krone' : undefined),
      }),
    },
  );
  b.szene.klingel = bell(v);
  return b;
}

export const glocke: TischGame = {
  build,
  commit: () => undefined,
  away: () => false,
  zeit(v, x) {
    const um = x.um;
    if (typeof um !== 'number' || !Number.isFinite(um) || um < 0) return;
    glClock(true, um);
    if (x.t === 'klingeln') return ringAt(v, um);
    if (x.t === 'still') return glQuiet(um);
    const bild = x.bild as number;
    // Nur ein Bild, das dieses Gerät wirklich bekommen hat, alles andere steht nicht in der Liste
    if (!GL.five.has(bild)) return;
    const g = { t: bild, five: GL.five.get(bild) };
    if (x.t === 'gelesen') glRead(g, um);
    else glSeen(g, um, x.vorgelesen === true);
  },
};
