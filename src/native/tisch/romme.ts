/*
 * Rommé als Szene der Tischsprache v1 (~/Developer/schnautz-swift/docs/tischsprache/v1.md). Gebaut aus der View und
 * derselben Logik wie der Web-Tisch (src/ui/romme/logic.ts), nie aus dem DOM. Neu gegenüber den anderen Spielen: die Zone
 * `figuren` (jede Figur mit `platz`, `form` und ihren zwei Enden), Joker als `bild: 'X'` und `frei` an der Hand (jede Karte
 * steht einzeln, man sortiert frei um). Bis zur Enthüllung nennt nichts Punkte, Plätze oder die Karten der anderen.
 */
import { isJoker, roNeed, roRules } from '../../game/romme';
import { roDropOf, roDropsFor, type RoDragKey, swaps } from '../../game/drop/romme';
import type { DropKey } from '../../game/drop';
import type { RoAction, RoFig } from '../../game/romme-typen';
import type { Card, LogEntry, Player, View } from '../../game/types';
import { rj } from '../../game/reject';
import { dragLabel } from '../../content/texts/drag';
import { RO_SHEET, RO_UI } from '../../content/texts/romme-say';
import { TISCH } from '../../content/texts/tisch';
import { App } from '../../ui/app';
import { num } from '../../ui/dom';
import { nameOf, turnId } from '../../ui/helpers';
import { calm } from '../../ui/prefs';
import { roGo, roPick, roSend, roSort } from '../../ui/romme/input';
import {
  backMove,
  bollen,
  deckMove,
  dropMove,
  figMove,
  handCount,
  handOf,
  knockMove,
  late,
  layMove,
  type Move,
  picked,
  pileMove,
  plays,
  RO,
  roName,
  shownHand,
  standsFor,
  tileMove,
} from '../../ui/romme/logic';
import { roSheet } from '../../ui/romme/sheet';
import { roSpecial, roStatus } from '../../ui/romme/status';
import { roBrief, roBtns, roSeatSay, roSpecBase, withPoints } from '../../ui/romme/table';
import {
  barOf,
  type Built,
  dropKey,
  faceOf,
  type Hit,
  type J,
  type Kino,
  newBuilt,
  own,
  sceneOf,
  seatOf,
  seatsOf,
  sheetOf,
  type TischGame,
  why,
} from './base';

const bildOf = (c: Card): string => (isJoker(c) ? 'X' : faceOf(c));
const tile = (id: string, c: Card, more: J = {}, f?: RoFig): J => ({
  id,
  art: 'karte',
  bild: bildOf(c),
  sag: roName(c, f),
  // Die App zeichnet im Feld die ersetzte Karte mit der Narrenkappe darüber
  ...(f && isJoker(c) ? { fuer: standsFor(c, f) ?? undefined } : {}),
  ...more,
});

/** Tipp als Zug: beim Tippen neu gerechnet, denn seit der Szene kann sich der Tisch geändert haben */
const hit =
  (of: (v: View) => Move | null): Hit =>
  (v, t) => {
    const m = of(v);
    if (!m) return t.fail(v, rj('any.cardGone'));
    if (m.no) return t.fail(v, m.no);
    t.mine(m.a.type);
    roGo(m);
  };

const tapOf = (v: View, m: Move): J => ({ ok: !m.no, ...(m.no ? { grund: why(v, m.no) } : { leuchten: true }) });

/** Kennung eines Ziels. Eine Reihe hat zwei Enden, die Mitte davon nimmt das obere */
function idOf(v: View, dst: DropKey): string {
  switch (dst.z) {
    case 'table':
      return 'figuren';
    case 'fig':
      return v.ro?.figs.find((f) => f.id === dst.i)?.k === 'run'
        ? `fig:${dst.i}:${dst.lo ? 'unten' : 'oben'}`
        : `fig:${dst.i}`;
    case 'joker':
      return `fig:X${dst.i}`;
    case 'hand':
      return `${App.me}:hand`;
    default:
      return dst.z;
  }
}

/** Ziele einer Quelle samt ihren Worten, dazu die Paare für `ablegen` */
function ziehen(v: View, b: Built, id: string, key: RoDragKey): J {
  b.quellen.set(id, key);
  const ziele = roDropsFor(v, App.me, key).flatMap((dst) => {
    const r = roDropOf(v, App.me, key, dst);
    if (!r.ok) return [];
    const nach = idOf(v, dst);
    b.drops.set(dropKey(id, nach), { key, dst });
    // Mitten auf eine Reihe geworfen: das Ende, an dem es passt, oben zuerst
    const ganz = dst.z === 'fig' ? dropKey(id, `fig:${dst.i}`) : '';
    if (ganz && !b.drops.has(ganz)) b.drops.set(ganz, { key, dst });
    return [{ id: nach, text: own(dragLabel(r.say, { card: roName, name: (x) => nameOf(v, x) })) }];
  });
  const mit = key.from === 'hand' ? key.cards.map((c) => `hand:${c}`).filter((x) => x !== id) : [];
  return ziele.length ? { ziehen: { ziele, ...(mit.length ? { mit } : {}) } } : {};
}

/** Meine Hand in meiner Ordnung. Wählen geht auch außer der Reihe, zum Planen */
function handCards(v: View, b: Built): J[] {
  const sel = [...picked(v)];
  const play = v.phase === 'play';
  return handOf(v).map((c) => {
    const id = `hand:${c}`;
    if (!play) return tile(id, c);
    b.hits.set(id, (v2, t) => {
      if (!roPick(v2, c)) t.fail(v2, rj('any.cardGone'));
    });
    const cards = sel.includes(c) ? sel : [c];
    return tile(id, c, {
      tap: { ok: true },
      ...(sel.includes(c) ? { wahl: true } : {}),
      ...(turnId(v) === App.me ? ziehen(v, b, id, { g: 'romme', from: 'hand', cards }) : {}),
    });
  });
}

function seat(v: View, p: Player, b: Built): J {
  const mine = p.id === App.me;
  const has = plays(v, p.id);
  const n = handCount(v, p.id);
  const id = `${p.id}:hand`;
  const zonen: J[] = [];
  const open = has ? shownHand(v, p.id) : null;
  if (has && mine)
    zonen.push({
      ...{ id, art: 'hand', frei: true, sag: RO_UI.hand(n), teile: handCards(v, b), anzahl: n },
      ...(v.ro!.figs.some((f) => f.neu) && turnId(v) === p.id ? { ziel: true } : {}),
    });
  else if (open)
    zonen.push({
      ...{ id, art: 'hand', sag: RO_UI.rest(open.map((c) => roName(c)).join(', ')) },
      ...{ teile: open.map((c) => tile(`${p.id}:hand:${c}`, c)), anzahl: n },
    });
  else if (has) zonen.push({ id, art: 'hand', sag: RO_UI.handOf(n), teile: [], anzahl: n });
  const s = seatOf(v, p, roSpecBase.seat(v, p), {
    lose: 'esel',
    // Wie bei Mau-Mau: Meine Kartenzahl steht schon an der Hand. Bei den anderen zählt sie, ihre Punkte stehen in `kurz`
    wert:
      has &&
      (mine && withPoints(v)
        ? { art: 'punkte', zahl: num(v.ro!.sum[p.id]), text: RO_UI.points(num(v.ro!.sum[p.id])) }
        : { art: 'karten', zahl: n, text: RO_UI.cards(n) }),
    wieOft: RO_SHEET.count,
    st: has ? [] : ['zuschauer'],
    zonen,
    kurz: !mine && has && roBrief(v, p.id),
    hinweis: mine && !has && RO_UI.out,
    late: late(v),
    sag: roSeatSay(v, p),
  });
  const dung = bollen(v, p.id);
  if (dung)
    s.marken = [
      { symbol: 'bollen', zahl: dung, text: RO_UI.bollenWhy(dung) },
      ...((s.marken as J[] | undefined) ?? []),
    ];
  return s;
}

function figure(v: View, b: Built, f: RoFig): J {
  const id = `fig:${f.id}`;
  const mine = v.phase === 'play' && turnId(v) === App.me;
  const sel = picked(v);
  const neu = f.neu?.length === f.c.length;
  const m = figMove(v, f.id);
  if (m)
    b.hits.set(
      id,
      hit((v2) => figMove(v2, f.id)),
    );
  const teile = f.c.map((c) => {
    const tid = `fig:${c}`;
    const fresh = !!f.neu?.includes(c);
    const t = tileMove(v, f, c);
    if (t)
      b.hits.set(
        tid,
        hit((v2) => {
          const g = v2.ro?.figs.find((x) => x.id === f.id && x.c.includes(c));
          return g ? tileMove(v2, g, c) : null;
        }),
      );
    const x = tile(tid, c, {}, f);
    return {
      ...x,
      ...(fresh ? { vorlaeufig: true, sag: RO_UI.neu(x.sag as string) } : {}),
      ...(t ? { tap: tapOf(v, t) } : {}),
      ...(mine && isJoker(c) && handOf(v).some((h) => swaps(v, App.me, h, f, c)) ? { ziel: true } : {}),
      ...(mine && fresh ? ziehen(v, b, tid, { g: 'romme', from: 'fig', c }) : {}),
    };
  });
  return {
    id,
    form: f.k === 'run' ? 'reihe' : 'satz',
    platz: f.by,
    teile,
    sag: RO_UI.fig(f.k === 'run', f.by === App.me ? null : nameOf(v, f.by), f.c.length, neu),
    ...(neu ? { vorlaeufig: true } : {}),
    ...(mine ? { ziel: true, ...(f.k === 'run' ? { unten: `${id}:unten`, oben: `${id}:oben` } : {}) } : {}),
    ...(m ? { tap: tapOf(v, m), ...(sel.length ? {} : { zurueck: RO_UI.back }) } : {}),
  };
}

function middle(v: View, b: Built): J {
  const S = v.ro;
  if (!S) return { sag: '', zonen: [] };
  const R = roRules(v);
  const mine = v.phase === 'play' && turnId(v) === App.me;
  const live = v.phase === 'play' && plays(v, App.me);
  const deck = deckMove(v);
  const pile = pileMove(v);
  // Außer der Reihe ist die Ablage nur antippbar, wenn Klopfen gerade etwas bringt
  const tapPile = live && (mine || !knockMove(v).no);
  if (mine) b.hits.set('deck', hit(deckMove));
  if (tapPile) b.hits.set('pile', hit(pileMove));
  const top = S.pile.at(-1);
  const titel = R.rounds > 1 ? RO_UI.round(S.r, R.rounds) : '';
  return {
    ...(titel ? { titel } : {}),
    sag: [titel, RO_UI.figs(S.figs.length)].filter(Boolean).join('. '),
    zonen: [
      {
        ...{ id: 'deck', art: 'stapel', sag: RO_UI.deck(S.deck), teile: [], anzahl: S.deck },
        ...(S.deck ? { verdeckt: true } : {}),
        ...(mine ? { tap: tapOf(v, deck) } : {}),
      },
      {
        ...{ id: 'pile', art: 'stapel', sag: RO_UI.pile(top ? roName(top) : '', S.piles), anzahl: S.piles },
        teile: S.pile.map((c) =>
          tile(
            `pile:${c}`,
            c,
            c === top && tapPile && !S.drew ? ziehen(v, b, `pile:${c}`, { g: 'romme', from: 'pile' }) : {},
          ),
        ),
        ...(mine && S.drew ? { ziel: true } : {}),
        ...(tapPile ? { tap: tapOf(v, pile) } : {}),
      },
      {
        ...{ id: 'figuren', art: 'figuren', sag: RO_UI.figs(S.figs.length) },
        figuren: S.figs.map((f) => figure(v, b, f)),
        ...(S.figs.length ? {} : { leer: RO_UI.figs(0) }),
        ...(mine && S.drew ? { ziel: true } : {}),
        ...(mine && S.pts && !S.open.includes(App.me)
          ? {
              wert: {
                ...{ art: 'punkte', zahl: S.pts, max: roNeed(R) },
                text: RO_UI.progress(S.pts, roNeed(R)),
              },
            }
          : {}),
      },
    ],
  };
}

const BTN: Readonly<Record<string, (v: View) => Move>> = {
  roback: backMove,
  rolay: layMove,
  rodrop: dropMove,
  roknock: knockMove,
};
const press = (act: string): Hit =>
  act === 'rosort' ? (v) => roSort(v) : Object.hasOwn(BTN, act) ? hit(BTN[act]) : (v, t) => t.fail(v, null);

function build(v: View): Built {
  const b = newBuilt();
  const plaetze = seatsOf(v).map((p) => seat(v, p, b));
  const live = v.phase === 'play' && plays(v, App.me);
  const spec = { ...roSpecBase, status: roStatus, sheet: roSheet };
  const note = roSpecial(v);
  const sheet = roSheet(v);
  b.szene = sceneOf(v, spec, plaetze, {
    mitte: middle(v, b),
    leiste: barOf(v, b, live ? roBtns(v) : [], press, {
      quick: roStatus(v).quick,
      more: (k) => (k.act === 'roknock' ? { ausserReihe: true, symbol: 'klopfen' } : {}),
    }),
    hinweis: note ? { text: note } : undefined,
    ergebnis: sheetOf(v, b, sheet, {
      kopf: v.phase === 'end' ? 'karten' : sheet?.key ? 'krone' : 'handschlag',
      zeile: (r) => (r.tone === 'lose' ? 'esel' : v.phase === 'over' && r.tone === 'win' ? 'krone' : undefined),
      kurz: (r) => TISCH.points(num(v.ro!.sum[r.id])),
    }),
  });
  return b;
}

const FLY_MS = 420;
/** Alles Übliche fliegt nach Karte und Ort von selbst. Nur beim Klopfen geht die Ablage an jemanden, der nicht dran ist */
function kino(_prev: View, _v: View, fresh: readonly LogEntry[]): Kino | undefined {
  const e = fresh.find((x) => x.k === 'rotake');
  if (e?.k !== 'rotake' || calm()) return undefined;
  const flug = { art: 'bewegen', beiMs: 0, dauerMs: FLY_MS, teile: [`pile:${e.c}`], bild: [bildOf(e.c)] };
  return { dauerMs: FLY_MS, schritte: [{ ...flug, von: 'pile', nach: `${e.p}:hand` }] };
}

export const romme: TischGame = {
  build,
  kino,
  commit(_v, a) {
    roSend(a as RoAction);
  },
  ort(v, nach) {
    if (nach === 'figuren') return { z: 'table' };
    if (nach === 'pile') return { z: 'pile' };
    const j = /^fig:X([1-6])$/.exec(nach);
    if (j) return { z: 'joker', i: Number(j[1]) };
    const f = /^fig:(\d+)(?::(unten|oben))?$/.exec(nach);
    return f && v.ro?.figs.some((x) => x.id === Number(f[1]))
      ? { z: 'fig', i: Number(f[1]), ...(f[2] === 'unten' ? { lo: true as const } : {}) }
      : undefined;
  },
  away() {
    if (!RO.sel.length) return false;
    RO.sel = [];
    return true;
  },
};
