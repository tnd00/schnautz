/*
 * Rausschmiss als Szene der Tischsprache v1 (~/Developer/schnautz-swift/docs/tischsprache/v1.md, Absprache für dieses
 * Spiel: Zone `brett` und Teil `figur`). Gebaut aus der View und denselben Regeln wie der Web-Tisch, nie aus dem DOM. Zu
 * verbergen gibt es nichts, alles liegt offen.
 *
 * Eine Zone `brett` nennt nur, wie viele Felder es gibt und wo die Tore sind. Wo ein Feld auf dem Bildschirm liegt, weiß
 * allein die App. Jede Figur trägt ihren Ort (`ring:12`, `p2:ziel:0`, `p2:warte:1`), gedreht ist schon hier.
 */
import { RA_SHOW } from '../../game/constants';
import { raDaheim, raFeld, raOf, raRules } from '../../game/raus';
import type { RaDragKey } from '../../game/drop/raus';
import type { RaAction, RaMove, RaState } from '../../game/raus-typen';
import type { LogEntry, Player, View } from '../../game/types';
import { dragLabel } from '../../content/texts/drag';
import { RA_LINE, RA_UI } from '../../content/texts/raus-say';
import { App } from '../../ui/app';
import { cardName } from '../../ui/cards';
import { nameOf, turnId } from '../../ui/helpers';
import { TAP_FLING } from '../../ui/pasch/dice3d';
import { type Move, raSend, wurf, zug } from '../../ui/raus/input';
import {
  RA_MAX_MS,
  figId,
  gedreht,
  lageOf,
  ortOf,
  raLeft,
  ringOf,
  waehlt,
  wegOf,
  wuerfe,
  zeichenOf,
  zuege,
  zugOf,
} from '../../ui/raus/logic';
import { raSheet } from '../../ui/raus/sheet';
import { late, note, plays, raSpecBase, raStatus, seatSay, where } from '../../ui/raus/table';
import {
  barOf,
  type Built,
  dropKey,
  type Hit,
  type J,
  type Kino,
  newBuilt,
  sceneOf,
  seatOf,
  seatsOf,
  sheetOf,
  type TischGame,
  why,
} from './base';

const spec = { ...raSpecBase, status: raStatus, sheet: raSheet };

/** Tipp als Zug: beim Tippen neu gerechnet, denn seit der Szene kann sich der Tisch geändert haben */
const hit =
  (of: (v: View) => Move): Hit =>
  (v, t) => {
    const m = of(v);
    if (m.no) return t.fail(v, m.no);
    t.mine(m.a.type);
    raSend(m.a);
  };

/** Eine Figur. Meine tragen den Tipp, solange ich ziehen muss, und die, die können, ihren ganzen Weg */
function figur(v: View, S: RaState, id: string, i: number, b: Built): J {
  const x = S.P[id][i];
  const fid = figId(id, i);
  const ich = id === App.me;
  const m = ich ? zugOf(v, i) : null;
  const sag = ich ? RA_UI.mine(i + 1, where(S, x)) : RA_UI.other(nameOf(v, id), i + 1, where(S, x));
  const teil: J = { id: fid, art: 'figur', platz: id, ort: ortOf(S, id, i, x) };
  if (!ich || !waehlt(v)) return { ...teil, sag };
  b.hits.set(
    fid,
    hit((v2) => zug(v2, i)),
  );
  // Auch wer nicht darf, steht in den Quellen: Dann nennt ein Fehlwurf seinen Grund (Q15)
  b.quellen.set(fid, { g: 'raus', i });
  const { no } = zug(v, i);
  if (!m || no) return { ...teil, tap: { ok: false, grund: why(v, no) }, sag };
  const weg = wegOf(S, id, m);
  const nach = weg.at(-1)!;
  const key: RaDragKey = { g: 'raus', i };
  b.drops.set(dropKey(fid, nach), { key, dst: { z: 'ort', id: nach } });
  // Ein Tipp auf das leuchtende Feld zieht dieselbe Figur
  b.hits.set(
    nach,
    hit((v2) => zug(v2, i)),
  );
  return {
    ...teil,
    tap: { ok: true, leuchten: true },
    ziehen: {
      ziele: [
        {
          id: nach,
          text: dragLabel({ k: m.to ? 'ra.raus' : 'ra.move' }, { card: cardName, name: (p) => nameOf(v, p) }),
        },
      ],
    },
    zug: { nach, weg, ...(m.to ? { raus: figId(m.to, m.j!) } : {}) },
    ...(zuege(v).length === 1 ? { allein: true } : {}),
    sag: m.to ? `${sag}, ${RA_UI.hits(nameOf(v, m.to))}` : sag,
  };
}

function brett(v: View, S: RaState, b: Built): J {
  const ring = ringOf(S);
  return {
    ...{ id: 'brett', art: 'brett', sag: RA_UI.board(ring), ring, abschnitt: S.L, ziele: raRules(v).figs },
    leute: S.ids.map((id) => ({
      ...{ platz: id, zeichen: zeichenOf(S, id) },
      tor: gedreht(S, raFeld(S, id, 0)),
      ein: gedreht(S, raFeld(S, id, S.W - 1)),
    })),
    teile: S.ids.flatMap((id) => S.P[id].map((_, i) => figur(v, S, id, i, b))),
  };
}

/** Der Becher mit einem Würfel. Der letzte Wurf bleibt liegen, bis jemand neu wirft. Ohne Knopf, also mit `tap` */
function schale(v: View, S: RaState, b: Built): J {
  const cur = turnId(v);
  const meins = v.phase === 'play' && cur === App.me;
  const { no } = wurf(v);
  if (meins)
    b.hits.set(
      'schale',
      hit((v2) => wurf(v2)),
    );
  if (meins && !no) b.gesten.set('schale', (v2, t, a, schwung) => hit((v3) => wurf(v3, { a, v: schwung }))(v2, t));
  return {
    ...{ id: 'schale', art: 'schale', sag: `${RA_UI.cup}. ${RA_UI.die(S.d)}` },
    teile: [{ id: 'mid:ra', art: 'wuerfel', augen: S.d, sag: RA_UI.die(S.d), ...(S.d ? { lage: lageOf(S) } : {}) }],
    wurf: wuerfe(v),
    ...(v.phase === 'play' && cur ? { wirft: cur } : {}),
    ...(meins ? { tap: no ? { ok: false, grund: why(v, no) } : { ok: true, leuchten: true } } : {}),
    ...(meins && !no ? { gesten: ['schuetteln', 'wurf'] } : {}),
    ...(S.shk ? { geschuettelt: true } : {}),
  };
}

function seat(v: View, p: Player): J {
  const S = raOf(v)!;
  const has = plays(v, p.id);
  const [n, von] = has ? [raDaheim(S, p.id), S.P[p.id].length] : [0, 0];
  return seatOf(v, p, spec.seat(v, p), {
    lose: 'sofa',
    zonen: [],
    wert: has && { art: 'punkte', zahl: n, text: RA_UI.homes(n, von) },
    kurz: has && `${n}/${von}`,
    st: has ? [] : ['zuschauer'],
    hinweis: !has && (p.id === App.me ? RA_UI.off : RA_UI.notIn),
    late: late(v),
    sag: seatSay(v, p),
  });
}

/** Die übliche Zeile steht im Status, hier nur, was gerade besonders ist */
function lead(v: View): string {
  const text = note(v);
  return text === RA_LINE.roll || text === RA_LINE.pick ? '' : text;
}

function build(v: View): Built {
  const b = newBuilt();
  const S = raOf(v);
  if (!S) throw new Error('Rausschmiss ohne Stand');
  const s = raSheet(v);
  const left = raLeft(v);
  const text = lead(v) || (left ? RA_LINE.last(left) : '');
  b.szene = sceneOf(
    v,
    spec,
    seatsOf(v).map((p) => seat(v, p)),
    {
      mitte: { sag: RA_UI.die(S.d), zonen: [brett(v, S, b), schale(v, S, b)] },
      leiste: barOf(v, b, [], () => () => undefined, { quick: raStatus(v).quick }),
      hinweis: text ? { text } : undefined,
      ergebnis: sheetOf(v, b, s, {
        kopf: v.winner ? 'krone' : 'handschlag',
        zeile: (r) => (r.tone === 'lose' ? 'sofa' : r.tone === 'win' ? 'krone' : undefined),
      }),
    },
  );
  return b;
}

/**
 * Was seit der letzten Szene geschah, der Reihe nach: Der Würfel rollt, die Figur läuft Feld für Feld, und erst wenn sie
 * steht, fliegt die andere. Dieselben Zeiten hält der Gastgeber ein (raShowMs). Wer viel verpasst hat, sieht nur das Ende.
 */
function kino(prev: View, v: View, fresh: readonly LogEntry[]): Kino | undefined {
  const S = raOf(v);
  if (!S || !raOf(prev)) return undefined;
  const schritte: Kino['schritte'] = [];
  let ms = 0;
  const dazu = (dauerMs: number, x: { art: string } & J): void => {
    schritte.push({ beiMs: ms, dauerMs, ...x });
    ms += dauerMs;
  };
  for (const e of fresh) {
    if (e.k === 'rashake' && e.p !== App.me && S.shk) dazu(1000, { art: 'schuetteln', zone: 'schale', platz: e.p });
    else if (e.k === 'raroll') {
      const { a, v: schwung } = e.fl ?? TAP_FLING;
      dazu(RA_SHOW.roll, {
        ...{ art: 'wuerfeln', zone: 'schale', platz: e.p, augen: [e.x], teile: ['mid:ra'], a, v: schwung },
      });
    } else if (e.k === 'ramove') {
      const weg = wegOf(S, e.p, e as RaMove);
      dazu(weg.length * RA_SHOW.step, {
        ...{ art: 'laufen', teil: figId(e.p, e.i), von: ortOf(S, e.p, e.i, e.v), weg, proFeldMs: RA_SHOW.step },
      });
      if (e.to)
        dazu(RA_SHOW.kick, {
          ...{ art: 'rauswurf', teil: figId(e.to, e.j!), von: weg.at(-1), durch: e.p },
          nach: ortOf(S, e.to, e.j!, e.tor ?? -1),
          ...(e.rest! <= 6 ? { gross: true } : {}),
        });
    }
  }
  if (!schritte.length || ms > RA_MAX_MS) return undefined;
  return { dauerMs: ms, schritte };
}

export const raus: TischGame = {
  build,
  kino,
  commit: (_v, a) => raSend(a as RaAction),
  ort: (_v, nach) => (/^ring:|:ziel:/.test(nach) ? { z: 'ort', id: nach } : undefined),
  away: () => false,
};
