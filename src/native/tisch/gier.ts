/*
 * Gier als Szene der Tischsprache v1 (~/Developer/schnautz-swift/docs/tischsprache/v1.md, Absprache für dieses Spiel in
 * docs/plans/2026-12-27-gier.md dort). Gebaut aus der View und derselben Logik wie der Web-Tisch (src/ui/gier/logic.ts),
 * nie aus dem DOM.
 *
 * Eigen sind hier: Karten mit kleinem Code (`z7`), eine Zeile je Person (`zeile`), Punkte der Runde an der Zone und der
 * Gesamtstand am Platz, das Ziel über `tap` am Platz oder den Knopf mit `auswahl`. Eine doppelte Zahl liegt erst in einer
 * eigenen Szene da, ihre Folge kommt mit der nächsten (GameUI.show). Die nächste Karte steht nirgends, es gibt sie noch
 * gar nicht.
 */
import { giNums, giOf } from '../../game/gier';
import { giKey, giKind } from '../../game/gier-karten';
import type { GiAction } from '../../game/gier-typen';
import type { Player, View } from '../../game/types';
import { GI_SHEET, GI_UI } from '../../content/texts/gier-say';
import { App } from '../../ui/app';
import { nameOf } from '../../ui/helpers';
import { GI_PRE, giGo, giPre, giSend, isPre } from '../../ui/gier/input';
import {
  canPick,
  cardSay,
  deckCount,
  drawMove,
  GI,
  giSpecial,
  late,
  type Move,
  myTurn,
  openCard,
  pickMove,
  picking,
  plays,
  roundPts,
  rowOf,
  shown,
  stopMove,
  sumOf,
  waiting,
} from '../../ui/gier/logic';
import { giSheet } from '../../ui/gier/sheet';
import { giStatus } from '../../ui/gier/status';
import { giBtns, giSays, giSeatSay, giSpecBase, totalText } from '../../ui/gier/table';
import {
  barOf,
  type Built,
  type Hit,
  type J,
  newBuilt,
  own,
  sceneOf,
  seatOf,
  seatsOf,
  sheetOf,
  type TischGame,
  why,
} from './base';

const spec = { ...giSpecBase, status: giStatus, sheet: giSheet };

/** Eine eigene Karte. `bild` ist ihre Art, die Kennung bleibt je Karte eindeutig */
const giTeil = (c: string, id = c): J => ({ id, art: 'karte', bild: giKey(c), sag: cardSay(c) });

/** Tipp als Zug: beim Tippen neu gerechnet, denn seit der Szene kann sich der Tisch geändert haben */
const hit =
  (of: (v: View, wahl: string | undefined) => Move | null): Hit =>
  (v, t) => {
    const m = of(v, t.wahl);
    if (!m) return;
    if (m.no) return t.fail(v, m.no);
    t.mine(m.a.type);
    giGo(m);
  };

const tapOf = (v: View, no: Move['no']): J => ({
  ok: !no,
  ...(no ? { grund: why(v, no) } : { leuchten: true }),
});

/** Reihe einer Person mit den Punkten dieser Runde. Wer nicht mitspielt, hat eine leere, denn `zeile` steht an allen */
function row(v: View, id: string): J {
  const P = giOf(v)?.P[id];
  if (!P) return { id: `${id}:reihe`, art: 'auslage', zeile: true, sag: GI_UI.notIn, felder: [] };
  const n = roundPts(v, id);
  const cards = rowOf(P);
  // Wer futsch ist: Nur das doppelte Paar bleibt kräftig, daran lag es
  const pair = (c: string): boolean => !!P.bad && giKey(c) === giKey(P.bad);
  const pale = (c: string): boolean => P.s === 'bust' && !pair(c);
  return {
    id: `${id}:reihe`,
    art: 'auslage',
    zeile: true,
    sag: GI_UI.row(cards.map(cardSay).join(', ')),
    wert: { art: 'punkte', zahl: n, text: GI_UI.roundPts(n) },
    felder: cards.map((c) => ({
      id: `${id}:${c}`,
      teile: [{ ...giTeil(c), ...(pale(c) ? { blass: true } : {}) }],
      // Liegt die doppelte Zahl nur erst da (GI.show), lässt die App beide zucken (W133)
      ...(pair(c) && P.s === 'in' ? { marke: 'knall' } : {}),
    })),
  };
}

function seat(v: View, p: Player, b: Built): J {
  const has = plays(v, p.id);
  const choose = has && picking(v);
  if (choose)
    b.hits.set(
      p.id,
      hit((v2) => (picking(v2) ? pickMove(v2, p.id) : null)),
    );
  const sum = sumOf(v, p.id);
  const nope = choose && !!canPick(v, p.id);
  const s = seatOf(v, p, spec.seat(v, p), {
    lose: 'kruemel',
    wert: has && { art: 'punkte', zahl: sum, text: totalText(v, p.id) },
    wieOft: GI_SHEET.count,
    st: has ? [] : ['zuschauer'],
    zonen: [row(v, p.id)],
    hinweis: !has && (p.id === App.me ? GI_UI.out : GI_UI.notIn),
    ...(choose ? { tap: tapOf(v, canPick(v, p.id)) } : {}),
    late: late(v),
    sag: giSeatSay(v, p),
  });
  // Wer die Karte nicht bekommen darf, ist kein Ziel und nennt beim Tipp den Grund
  if (nope) s.zustaende = (s.zustaende as string[]).filter((x) => x !== 'ziel');
  return s;
}

function middle(v: View, b: Built): J {
  const S = giOf(v);
  if (!S) return { sag: '', zonen: [] };
  const say = giSays(v);
  const o = openCard(v);
  const w = waiting(v);
  const n = deckCount(v);
  const draw = myTurn(v) && !S.ask;
  if (draw)
    b.hits.set(
      'deck',
      hit((v2) => drawMove(v2)),
    );
  const titel = GI_UI.round(S.r);
  return {
    titel,
    sag: [titel, say.deck, say.card, say.later].filter(Boolean).join('. '),
    zonen: [
      {
        ...{ id: 'deck', art: 'stapel', sag: say.deck, teile: [], anzahl: n },
        ...(n ? { verdeckt: true } : {}),
        ...(draw ? { tap: tapOf(v, drawMove(v).no) } : {}),
      },
      ...(o
        ? [
            {
              ...{ id: 'offen', art: 'stapel', sag: say.card, teile: [giTeil(o.c, `offen:${o.c}`)], anzahl: 1 },
              ...(o.left === undefined ? {} : { text: GI_UI.left(o.left) }),
            },
          ]
        : []),
      ...(w.length
        ? [
            {
              ...{ id: 'danach', art: 'stapel', sag: say.later, text: GI_UI.later, anzahl: w.length },
              teile: w.map((c) => giTeil(c, `danach:${c}`)),
            },
          ]
        : []),
    ],
  };
}

const WHO = { heim: GI_UI.whoHeim, drei: GI_UI.whoDrei, schwein: GI_UI.whoSchwein } as const;

/** Der zweite Weg zur Zielwahl, auch für mich selbst und für den Vorleser: ein Knopf mit allen erlaubten Plätzen */
function choice(v: View, b: Built): J {
  const S = giOf(v)!;
  const { c, to } = S.ask!;
  b.hits.set(
    'gipick',
    hit((v2, wahl) => (wahl && picking(v2) ? pickMove(v2, wahl) : null)),
  );
  return {
    ...{ id: 'gipick', text: GI_UI.who, art: 'los', ok: true },
    auswahl: {
      titel: WHO[giKind(c).tut ?? 'heim'],
      // Vom Gastgeber: Wer keine Reihe hat, ist kein Ziel
      optionen: to
        .filter((id) => S.P[id])
        .map((id) => ({
          id,
          text: id === App.me ? GI_UI.self : nameOf(v, id),
          zusatz: GI_UI.seatInfo(roundPts(v, id), giNums(S.P[id]).length),
        })),
    },
  };
}

function press(act: string): Hit {
  if (isPre(act))
    return (v, t) => {
      // Inzwischen dran oder futsch: Der Tipp galt der Vorwahl und tut nichts mehr
      if (myTurn(v)) return;
      const r = giPre(v, act);
      if (r) t.fail(v, r);
    };
  return hit((v) => (act === 'gidraw' ? drawMove(v) : act === 'gistop' ? stopMove(v) : null));
}

function bar(v: View, b: Built): J | undefined {
  const pick = picking(v);
  const J0 = barOf(v, b, pick ? [] : giBtns(v), press, {
    quick: giStatus(v).quick,
    more: (k) => {
      const [klein] = /<small>.*?<\/small>/s.exec(k.label) ?? [''];
      return {
        ...(klein ? { text: own(k.label.replace(klein, '')), unter: own(klein) } : {}),
        ...(isPre(k.act) ? { an: GI.pre?.a === GI_PRE[k.act], ausserReihe: true } : {}),
      };
    },
  });
  // Wer weg ist, sieht nur den Knopf zurück an den Tisch
  const known = (J0?.knoepfe as J[] | undefined) ?? [];
  if (!pick || known.some((k) => k.id === 'here')) return J0;
  return { knoepfe: [choice(v, b), ...known] };
}

function build(v0: View): Built {
  const b = newBuilt();
  const v = shown(v0);
  const note = giSpecial(v0);
  const sheet = giSheet(v0);
  b.szene = sceneOf(
    v,
    spec,
    seatsOf(v).map((p) => seat(v, p, b)),
    {
      mitte: middle(v, b),
      leiste: bar(v, b),
      hinweis: note ? { text: note } : undefined,
      ergebnis: sheetOf(v0, b, sheet, {
        kopf: v0.phase === 'end' ? (sheet?.key ? 'pokal' : 'karten') : sheet?.key === App.me ? 'kruemel' : 'pokal',
        zeile: (r) => (r.tone === 'lose' ? 'kruemel' : v0.phase === 'over' && r.tone === 'win' ? 'krone' : undefined),
      }),
    },
  );
  return b;
}

export const gier: TischGame = {
  build,
  commit(_v, a) {
    giSend(a as GiAction);
  },
  away: () => false,
};
