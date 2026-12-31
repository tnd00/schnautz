/*
 * W78: Durak als Szene der Tischsprache v1 (~/Developer/schnautz-swift/docs/tischsprache/v1.md). Gebaut aus der View
 * und denselben Regeln wie der Web-Tisch (dkRole, dkSelected, dkTargets, dkBtnState, dkStatus, dkSheet, dkDropsFor),
 * nie aus dem DOM. Aus den Modellen der Spec kommen nur Klartext-Felder (Etikett, Zustände, Vorlesesätze). Was dort
 * HTML ist (Status, Blatt), wird zu Klartext. Dazu die Tabelle, über die Tipps aus der App wieder zu Zügen werden.
 */
import { suitOf } from '../../game/cards';
import { dkCheats, dkCount, dkLow, dkRoom, dkTrump, dkWaiting } from '../../game/durak';
import { dkDropOf, dkDropsFor } from '../../game/drop/durak';
import { rj } from '../../game/reject';
import type { Card, DkView, LogEntry, Player, View } from '../../game/types';
import { dragLabel } from '../../content/texts/drag';
import { SUIT_NAME, TABLE } from '../../content/texts/table';
import { DK_TABLE } from '../../content/texts/table-dk';
import { DK_SHEET } from '../../content/texts/status-dk';
import { DK_UI } from '../../content/texts/ui-dk-cb-pa';
import { TISCH } from '../../content/texts/tisch';
import { ffwdInLog } from '../../net/pace';
import { App } from '../../ui/app';
import { cardName, cardWord } from '../../ui/cards';
import { DK_FLY, dkSlowMs, ZER_SLOW_FLIGHT_MS } from '../../ui/ceremony-plan';
import { num } from '../../ui/dom';
import { dkButton, dkCheat, dkLetGo, dkSure, dkTapCatch, dkTapHand, dkTapTable, send } from '../../ui/durak/input';
import { dkNudgeLit } from '../../ui/durak/nudge';
import { nameOf, W } from '../../ui/helpers';
import { calm } from '../../ui/prefs';
import { lateOut } from '../../ui/render/marks';
import {
  dkBtnState,
  dkFrom,
  dkHandWhy,
  dkHolds,
  dkMine,
  dkRole,
  dkSelected,
  dkSpec,
  dkTapSay,
  dkTargets,
  selectionError,
  type DkBtn,
} from '../../ui/render/durak';
import {
  barOf,
  type Built,
  card,
  countWords,
  endWord,
  dropKey,
  faceOf,
  type Hit,
  type J,
  KANN,
  type Kino,
  newBuilt,
  own,
  plain,
  sceneOf,
  seatOf,
  seatsOf,
  sheetOf,
  type TischGame,
  why,
} from './base';

/** Welcher Zug aus einem Knopf wird, für die Ablehnung des Gastgebers */
const TYPE: Readonly<Record<DkBtn, string>> = {
  dkgo: 'dkattack',
  dkbeat: 'dkdefend',
  dktransfer: 'dktransfer',
  dkshow: 'dkshow',
  dksix: 'dksix',
  dktake: 'dktake',
  dkpass: 'dkpass',
};

const tapHand =
  (c: Card): Hit =>
  (v, t) => {
    const i = (dkMine(v) ?? []).indexOf(c);
    if (i < 0) return t.fail(v, rj('any.cardGone'));
    const { why: r, cheat } = dkHandWhy(v, c);
    // Die Warnung stand schon an der Karte (`trotzdem`), die App schickt nur den zweiten Tipp
    if (cheat) {
      t.mine(v.dk?.def === App.me ? 'dkdefend' : 'dkattack');
      return dkCheat(v, i);
    }
    if (r) return t.fail(v, r);
    t.mine('dkdefend');
    dkTapHand(i);
  };

const tapPair =
  (a: Card): Hit =>
  (v, t) => {
    const D = v.dk;
    const i = D ? D.table.findIndex((p) => p.a === a) : -1;
    if (!D || i < 0) return t.fail(v, rj('any.cardGone'));
    if (D.table[i].d) return t.fail(v, rj('dk.beaten'));
    if (dkRole(v) !== 'defend') return t.fail(v, rj('dk.notDefender', { p: D.def }));
    const sel = dkSelected(v);
    if (sel.idx.length === 1 && dkCheats(v) && !dkTargets(v, sel.cards[0]).includes(i)) {
      if (!dkSure(`${sel.cards[0]}>${i}`, () => t.fail(v, rj('dk.cheat')))) return;
      t.mine('dkdefend');
      return dkCheat(v, sel.idx[0], i);
    }
    t.mine('dkdefend');
    dkTapTable(i);
  };

/** Schummeln: Ein Tipp auf eine Karte am Tisch beschuldigt, wer sie gelegt hat */
const tapCatch =
  (c: Card): Hit =>
  (v, t) => {
    const i = v.dk?.table.findIndex((p) => p.a === c || p.d === c) ?? -1;
    if (i < 0) return t.fail(v, rj('any.cardGone'));
    t.mine('dkcatch');
    dkTapCatch(i * 2 + (v.dk?.table[i].d === c ? 1 : 0), true);
  };

const press =
  (act: string): Hit =>
  (v, t) => {
    const kind = act as DkBtn;
    const s = dkBtnState(v, kind);
    if (!s.ok) return t.fail(v, s.why);
    t.mine(TYPE[kind]);
    // Ohne Knopfschutz: Die Kennung trifft genau den Knopf der letzten Szene (a0, offen.md 12)
    dkButton(kind, true);
  };

/** Ein Platz mit Handkarten, Zähler und Rolle dieses Spiels */
function seat(v: View, p: Player, built: Built): J {
  const D = v.dk;
  const mine = p.id === App.me;
  const plays = !!D && p.id in D.P;
  const m = plays ? dkSpec.seat(v, p) : null;
  const hide = App.zerHide === p.id;
  const hn = plays ? dkCount(v, p.id) : 0;
  const zonen: J[] = [];
  const raw = D?.P[p.id];
  // Wer fertig ist, hat keine Hand mehr, auch keine „0 Handkarten“. Mit dem letzten Angriff erst ab der Enthüllung
  const done = !!D?.finished.includes(p.id) && !lateOut(v, p.id);
  if (plays && D) {
    const ts = dkTrump(D);
    const hand = mine ? (dkMine(v) ?? []) : [];
    if (mine && (hand.length || !done)) {
      zonen.push({
        id: `${p.id}:hand`,
        art: 'hand',
        sag: plain(DK_TABLE.me({ doing: null, place: 0, hand: hand.length })),
        teile: handCards(v, hand, built),
        anzahl: hand.length,
      });
    } else if (!mine && v.phase === 'over' && Array.isArray(raw) && raw.length && !hide) {
      // Am Ende zeigt der Durak seine übrigen Karten offen
      zonen.push({
        id: `${p.id}:hand`,
        art: 'hand',
        sag: TISCH.rest(raw.map(cardName).join(', ')),
        teile: raw.map((c) => card(`${p.id}:hand:${c}`, c, suitOf(c) === ts)),
        anzahl: raw.length,
      });
    } else if (!mine && (hn || !done)) {
      zonen.push({ id: `${p.id}:hand`, art: 'hand', sag: TABLE.cards(hn), teile: [], anzahl: hn });
    }
  }
  const lost = v.phase === 'over' && D?.durak === p.id && !hide;
  // Krawatte oder Schulterklappen: so viele Sechsen legt die App an den Platz
  const six = lost ? num(v.log.filter((e) => e.k === 'dkend').pop()?.six) : 0;
  const out = seatOf(v, p, m, {
    lose: 'clown',
    wert: mine && plays && !done && { art: 'karten', zahl: hn, text: TABLE.cards(hn) },
    wieOft: DK_SHEET.count,
    st: [...(plays ? [] : ['zuschauer']), ...(lost ? ['getroffen'] : [])],
    zonen,
    kurz: !mine && plays && (hn > 0 || !done) && TABLE.cards(hn),
    hinweis: mine && !plays && DK_TABLE.out,
    sag: mine ? meSay(v) : (m?.say ?? ''),
  });
  return six ? { ...out, sechsen: six } : out;
}

function meSay(v: View): string {
  const m = dkSpec.me(v);
  return !m ? '' : 'out' in m ? m.out : m.say;
}

/** Eigene Handkarten mit Grund, Auswahl und Zielen fürs Ziehen. Kennung ist der Fokus-Schlüssel `hand:<Karte>` */
function handCards(v: View, hand: readonly Card[], built: Built): J[] {
  const D = v.dk;
  if (!D) return [];
  const role = dkRole(v);
  const acting = role === 'lead' || role === 'throw' || role === 'defend';
  const tappable = acting || role === 'wait' || role === 'taking';
  const sel = new Set(dkSelected(v).idx);
  const ts = dkTrump(D);
  return hand.map((c, i) => {
    const id = `hand:${c}`;
    const { why: r, cheat } = tappable ? dkHandWhy(v, c) : { why: null, cheat: false };
    if (tappable) built.hits.set(id, tapHand(c));
    // Wie der Adapter beim Ziehen: eine gewählte Karte nimmt alle gewählten mit
    const cards = sel.has(i) ? [...sel].map((j) => hand[j]) : [c];
    if (acting) built.quellen.set(id, { g: 'durak', cards });
    const ziele: J[] = [];
    if (acting && (!r || cheat)) {
      for (const dst of dkDropsFor(v, App.me, { g: 'durak', cards })) {
        // W129: `schieben` steht nirgends sonst in der Szene, die App legt das Ziel beim Ziehen selbst hin. Eine App,
        // die es nicht kennt, übergeht es (v1.md, Rückfall), dann bleibt der Knopf
        const nach =
          dst.z === 'table'
            ? 'table'
            : dst.z === 'transfer'
              ? 'schieben'
              : dst.z === 'pair'
                ? `pair:${D.table[dst.i]?.a}`
                : '';
        if (!nach || nach === 'pair:undefined') continue;
        built.drops.set(dropKey(id, nach), { key: { g: 'durak', cards }, dst });
        const r = dst.z === 'transfer' ? dkDropOf(v, App.me, { g: 'durak', cards }, dst) : null;
        const push = r?.ok ? own(dragLabel(r.say, { card: cardName, name: (x) => nameOf(v, x) })) : undefined;
        ziele.push({ id: nach, text: dst.z === 'pair' ? DK_UI.btn.beat : push });
      }
    }
    return card(id, c, suitOf(c) === ts, {
      ...(tappable
        ? {
            tap: {
              ok: !r,
              ...(r ? { grund: why(v, r) } : {}),
              ...(cheat ? { trotzdem: true } : {}),
              ...(acting && !r ? { leuchten: true } : {}),
            },
          }
        : {}),
      ...(sel.has(i) ? { wahl: true } : {}),
      ...(acting && r ? { blass: true } : {}),
      ...(ziele.length
        ? {
            ziehen: {
              ziele,
              ...(cards.length > 1 ? { mit: cards.filter((x) => x !== c).map((x) => `hand:${x}`) } : {}),
            },
          }
        : {}),
    });
  });
}

/** Tischmitte: Stapel mit Trumpf darunter, Angriffe als Auslage, Bito */
function middle(v: View, built: Built): J {
  const D = v.dk;
  if (!D) return { sag: '', zonen: [] };
  const ts = dkTrump(D);
  const role = dkRole(v);
  const sel = dkSelected(v);
  const targets = role === 'defend' && sel.cards.length === 1 ? dkTargets(v, sel.cards[0]) : [];
  const over = v.phase !== 'play';
  const dn = D.deck;
  const trump = DK_UI.trumpOf(SUIT_NAME[ts]);
  const swap = dkBtnState(v, 'dksix').ok;
  if (swap) built.hits.set('deck', press('dksix'));
  const felder = D.table.map((p, i) => {
    const id = `pair:${p.a}`;
    // Schummeln: Wo ein Tipp beschuldigt, trägt jede Karte ihr eigenes `tap` und das Feld keins
    const teil = (c: Card): J => {
      const say = dkTapSay(v, c);
      if (say) built.hits.set(`tisch:${c}`, dkHolds(v) ? dkLetGo : tapCatch(c));
      return card(`tisch:${c}`, c, suitOf(c) === ts, say ? { sag: `${cardName(c)}, ${say}`, tap: { ok: true } } : {});
    };
    // Ist nur eine Karte antippbar, sagt es auch das Feld
    const says = [p.a, ...(p.d ? [p.d] : [])].flatMap((c) => dkTapSay(v, c) ?? []);
    const say = says.length === 1 ? says[0] : null;
    const pick = role === 'defend' && !p.d;
    const tap = pick && !say;
    if (tap) built.hits.set(id, tapPair(p.a));
    return {
      id,
      teile: [teil(p.a), ...(p.d ? [teil(p.d)] : [])],
      ...(tap ? { tap: { ok: true, ...(targets.includes(i) ? { leuchten: true } : {}) } } : {}),
      ...(pick ? { ziel: true } : {}),
      ...(App.ds.pair === i ? { wahl: true } : {}),
      sag: (p.d ? TISCH.beaten(cardName(p.a), cardName(p.d)) : TISCH.open(cardName(p.a))) + (say ? `, ${say}` : ''),
    };
  });
  const info = over
    ? ''
    : D.end
      ? DK_TABLE.look
      : !D.table.length
        ? DK_UI.upTo(D.limit)
        : D.take
          ? DK_UI.takeInfo(W(v, D.def), D.def === App.me, dkRoom(D))
          : dkRoom(D)
            ? DK_UI.room(dkRoom(D))
            : DK_UI.full;
  return {
    titel: trump,
    trumpf: ts,
    sag: plain(DK_TABLE.center(SUIT_NAME[ts])),
    zonen: [
      {
        id: 'deck',
        art: 'stapel',
        sag: swap
          ? `${TISCH.deck(dn, cardName(D.trump))}, ${DK_TABLE.swap(cardWord(dkLow(D)), cardWord(D.trump))}`
          : dn
            ? TISCH.deck(dn, cardName(D.trump))
            : TISCH.deckEmpty(trump),
        teile: [],
        anzahl: dn,
        ...(dn > 1 ? { verdeckt: true } : {}),
        ...(swap ? { tap: { ok: true, leuchten: true }, text: DK_UI.btn.swap } : {}),
        ...(dn ? { unten: card(`trumpf:${D.trump}`, D.trump, true) } : { leer: trump }),
      },
      {
        id: 'table',
        art: 'auslage',
        sag: D.table.length ? TISCH.table : TISCH.tableEmpty,
        felder,
        ...(over ? {} : { ziel: true }),
        ...(info ? { text: plain(info) } : {}),
        ...(felder.length ? {} : { leer: over ? DK_UI.over : DK_UI.attackHere }),
      },
      { id: 'counter', art: 'stapel', sag: TISCH.bito(D.discard), teile: [], anzahl: D.discard, text: TISCH.bitoWord },
    ],
  };
}

/** W128: Ich muss verteidigen, oder die Partie wartet auf mich, ob ich nachlege oder passe */
function note(v: View, D: DkView): J | undefined {
  const role = dkRole(v);
  // Eine Auswahl, die so nicht geht, nennt erst ihren Grund
  const err = selectionError(v, role);
  if (err) return { text: why(v, err) };
  if (role === 'defend') return { text: TISCH.defend };
  if (role !== 'throw' || !dkWaiting(v).includes(App.me)) return undefined;
  return { text: D.take ? TISCH.pileTake(nameOf(v, D.def)) : TISCH.pile };
}

function build(v: View): Built {
  const built = newBuilt();
  const D = v.dk;
  const plaetze = seatsOf(v).map((p) => seat(v, p, built));
  const play = v.phase === 'play' && !!D;
  const m = play ? dkSpec.me(v) : null;
  const btns = m && !('out' in m) ? (m.bar?.btns ?? []) : [];
  const sheet = countWords(v, dkSpec.sheet(v), DK_SHEET);
  built.szene = sceneOf(v, dkSpec, plaetze, {
    richtung: play && !D.take && v.players.some((p) => p.id === D.def) && { von: dkFrom(v, D), an: D.def },
    mitte: middle(v, built),
    leiste: barOf(v, built, btns, press, {
      quick: dkSpec.status(v).quick,
      // W104: Erinnerung ans Passen, am Web-Tisch die Klasse dknudge
      more: (k) => (k.act === 'dkpass' && dkNudgeLit() ? { puls: true } : {}),
    }),
    hinweis: play ? note(v, D) : undefined,
    ergebnis: sheetOf(v, built, sheet, {
      kopf: sheet?.key === App.me ? 'clown' : sheet?.key ? 'pokal' : 'handschlag',
      zeile: (r) => (r.id === sheet?.key ? 'clown' : r.tone === 'win' ? 'krone' : undefined),
      kurz: endWord(DK_SHEET),
    }),
  });
  return built;
}

/** So lange fliegt der gezeigte Trumpf wie am Web-Tisch (src/ui/durak/kino.ts) */
const SHOW_MS = 900;

/**
 * W132: Der gezeigte Trumpf („Trumpf zeigen“) fliegt zur Tischmitte und verblasst dort, die Karte bleibt auf der Hand.
 * `zeig:` steht in keiner Szene, daran erkennt es die App. Nur für Apps, die es mit `kann` ansagen
 */
function zeigen(fresh: readonly LogEntry[]): Kino | undefined {
  if (!KANN.has('zeigen') || calm()) return undefined;
  const schritte = fresh.flatMap((e) =>
    e.k === 'dktransfer' && e.show && e.p
      ? [
          {
            art: 'bewegen',
            beiMs: 0,
            dauerMs: SHOW_MS,
            teile: [`zeig:${e.show}`],
            bild: [faceOf(e.show)],
            von: e.p,
            nach: 'table',
          },
        ]
      : [],
  );
  return schritte.length ? { dauerMs: SHOW_MS, schritte } : undefined;
}

/** Schummeln: Ertappte Karten gehen sichtbar zurück, fremde Hände stehen in der Szene nur als Zahl */
const BACK_MS = 480;
function zurueck(prev: View, fresh: readonly LogEntry[]): Kino | undefined {
  if (calm()) return undefined;
  const def = prev.dk?.def;
  const schritte = fresh.flatMap((e) =>
    e.k === 'dkcatch' && e.ok ? [{ c: e.c, to: e.to }, ...(e.back && def ? [{ c: e.back, to: def }] : [])] : [],
  );
  if (!schritte.length) return undefined;
  return {
    dauerMs: BACK_MS,
    schritte: schritte.map(({ c, to }) => ({
      art: 'bewegen',
      beiMs: 0,
      dauerMs: BACK_MS,
      teile: [`tisch:${c}`],
      bild: [faceOf(c)],
      von: 'table',
      nach: `${to}:hand`,
    })),
  };
}

/**
 * Letzter Angriff der Partie in Zeitlupe (dkFlights am Web-Tisch): Alles vom Tisch fliegt zum Bito oder zu dem, der
 * aufnimmt. Was erst in diesem Schub gelegt wurde, lag nie auf dem Tisch und kommt vom Platz der Person.
 */
function kino(prev: View, v: View, fresh: readonly LogEntry[]): Kino | undefined {
  const end = fresh.find((e) => e.k === 'dkbito' || e.k === 'dkpickup');
  const dauerMs = App.zerHide && !calm() ? dkSlowMs(fresh, ffwdInLog(v.log)) : 0;
  if (!dauerMs || !end) return zurueck(prev, fresh) ?? zeigen(fresh);
  const nach = end.k === 'dkbito' ? 'counter' : `${end.p}:hand`;
  const lay = (prev.dk?.table ?? []).flatMap((p) => (p.d ? [p.a, p.d] : [p.a]));
  const late = fresh.flatMap((e) =>
    e.k === 'dkdefend'
      ? [{ von: e.p, cards: [e.d] }]
      : e.k === 'dkattack' || e.k === 'dktransfer'
        ? [{ von: e.p, cards: e.cards }]
        : [],
  );
  const flug = DK_FLY.dur + ZER_SLOW_FLIGHT_MS;
  const gap = end.k === 'dkpickup' && num(end.cnt) >= 6 ? DK_FLY.pack : DK_FLY.gap;
  let k = 0;
  const schritte = [{ von: 'table', cards: lay }, ...late].flatMap(({ von, cards }) => {
    const own = cards.filter((c) => von === 'table' || !lay.includes(c));
    if (!von || !own.length) return [];
    const beiMs = Math.min(DK_FLY.lead + k * gap, dauerMs - flug);
    k += own.length;
    return [
      {
        art: 'bewegen',
        beiMs,
        dauerMs: Math.min(flug + (own.length - 1) * gap, dauerMs - beiMs),
        teile: own.map((c) => `tisch:${c}`),
        bild: own.map(faceOf),
        von,
        nach,
        abstandMs: gap,
        zeitlupe: true,
      },
    ];
  });
  return { dauerMs, schritte };
}

export const durak: TischGame = {
  build,
  kino,
  commit(_v, a) {
    if (a.type === 'dkdefend') send(a, [a.i]);
    else if (a.type === 'dkattack' || a.type === 'dktransfer') send(a, a.idx);
  },
  ort(v, nach) {
    if (nach === 'table') return { z: 'table' };
    const i = v.dk?.table.findIndex((p) => `pair:${p.a}` === nach) ?? -1;
    return i < 0 ? undefined : { z: 'pair', i };
  },
  away() {
    if (!App.ds.idx.length && App.ds.pair == null) return false;
    App.ds = { idx: [], pair: null };
    return true;
  },
};
