/*
 * W78: Durak als Szene der Tischsprache v1 (~/Developer/schnautz-swift/docs/tischsprache/v1.md). Gebaut aus der View
 * und denselben Regeln wie der Web-Tisch (dkRole, dkSelected, dkTargets, dkBtnState, dkStatus, dkSheet, dkDropsFor),
 * nie aus dem DOM. Aus den Modellen der Spec kommen nur Klartext-Felder (Etikett, Zustände, Vorlesesätze). Was dort
 * HTML ist (Status, Blatt), wird zu Klartext. Dazu die Tabelle, über die Tipps aus der App wieder zu Zügen werden.
 */
import { suitOf } from '../../game/cards';
import { dkCount, dkRoom, dkTrump, dkWhyNot } from '../../game/durak';
import { dkDropsFor } from '../../game/drop/durak';
import type { DropKey } from '../../game/drop';
import { reignOf } from '../../game/games';
import type { Card, Player, View } from '../../game/types';
import { ctxOfView, rejectText } from '../../content/texts';
import { SUIT_NAME, TABLE } from '../../content/texts/table';
import { DK_TABLE } from '../../content/texts/table-dk';
import { DK_SHEET } from '../../content/texts/status-dk';
import { DK_UI } from '../../content/texts/ui-dk-cb-pa';
import { RESULT } from '../../content/texts/ui-docs';
import { TISCH } from '../../content/texts/tisch';
import { App } from '../../ui/app';
import { cardName } from '../../ui/cards';
import { pById, seatOrder, W } from '../../ui/helpers';
import { dkFrom, dkMine, dkRole, dkSelected, dkSpec, dkTargets } from '../../ui/render/durak';
import { sheetWaits, waitsFor } from '../../ui/render/result';
import { canChallenge, mustAccept } from '../../ui/render/rematch';
import type { BarButton, TagKind } from '../../ui/table/types';
import type { StatusTone } from '../../ui/status';
import type { Reject } from '../../game/reject';

/** Ein Objekt der Szene. Felder mit undefined fallen beim JSON-Text weg (fehlt heißt null, v1.md Schema) */
export type J = { [k: string]: unknown };

/** Was eine Kennung der letzten Szene beim Tipp auslöst. Karten statt Indizes, die Hand kann sich verschieben */
export type Hit = { k: 'hand'; c: Card } | { k: 'pair'; a: Card } | { k: 'btn'; act: string };

/** Ein erlaubtes Paar fürs Ablegen: die gezogenen Karten und das Ziel wie beim Ziehen im Web */
export interface Drop {
  cards: Card[];
  dst: DropKey;
}

export interface Built {
  szene: J;
  hits: Map<string, Hit>;
  /** Schlüssel `von` + NUL + `nach` */
  drops: Map<string, Drop>;
}

export const dropKey = (von: string, nach: string): string => `${von}\u0000${nach}`;

/** HTML aus eigenem Code (Status, Blatt) als Klartext: Auszeichnung weg, Entities zurück. Namen kamen maskiert hinein */
export function plain(h: string): string {
  return h
    .replace(/<[^>]*>/g, '')
    .replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|nbsp);/gi, (_, e: string) => {
      const k = e.toLowerCase();
      if (k === 'amp') return '&';
      if (k === 'lt') return '<';
      if (k === 'gt') return '>';
      if (k === 'quot') return '"';
      if (k === 'nbsp') return ' ';
      return String.fromCodePoint(k.startsWith('#x') ? parseInt(k.slice(2), 16) : Number(k.slice(1)));
    })
    .replace(/\s+/g, ' ')
    .trim();
}

/** Eigene Beschriftungen ohne Zeichen („gepasst ✓“, „⚔️ Revanche“): Symbole kommen in der Szene getrennt vom Text */
const own = (s: string): string =>
  plain(s)
    .replace(/[\u{1F000}-\u{1FAFF}☀-➿]|️|‍/gu, '')
    .replace(/\s+/g, ' ')
    .trim();

const why = (v: View, r: Reject | null | undefined): string | undefined =>
  r ? rejectText(r, ctxOfView(v)) : undefined;

const TAG_ART: Readonly<Record<TagKind, string>> = {
  plain: 'schlicht',
  turn: 'dran',
  done: 'fertig',
  role: 'rolle',
  take: 'nimmt',
  knock: 'klopft',
  call: 'ruft',
  king: 'koenig',
  loser: 'verlierer',
  four: 'rein',
  bet: 'tipp',
};
/** Zeichen des Web (Emoji, sign) als Symbolname der Tischsprache */
const SYMBOL: Readonly<Record<string, string>> = {
  '👑': 'krone',
  '💩': 'haufen',
  '🤡': 'clown',
  '🏆': 'pokal',
  '🤝': 'handschlag',
};
const symOf = (ch: string | undefined): string | undefined =>
  ch && Object.hasOwn(SYMBOL, ch) ? SYMBOL[ch] : undefined;
const TONE: Readonly<Record<StatusTone, string>> = {
  calm: 'ruhig',
  turn: 'dran',
  alert: 'alarm',
  knock: 'klopfen',
  over: 'ende',
};
const STATE: Readonly<Record<string, string>> = {
  turn: 'dran',
  think: 'denkt',
  done: 'fertig',
  out: 'raus',
  offline: 'offline',
  target: 'ziel',
  win: 'vorn',
  lose: 'getroffen',
  called: 'gerufen',
};
const INTENT: Readonly<Record<BarButton['intent'], string>> = {
  go: 'los',
  alt: 'neben',
  take: 'nehmen',
  call: 'ruf',
  toggle: 'schalter',
};

const card = (id: string, c: Card, trump: boolean, more: J = {}): J => ({
  id,
  art: 'karte',
  bild: c,
  sag: cardName(c),
  ...(trump ? { trumpf: true } : {}),
  ...more,
});

/** Uhr ab jetzt, Swift zählt selbst weiter (v1.md, Uhr) */
function clockOf(v: View, ids: readonly string[]): J | undefined {
  const c = v.clock;
  if (!c || !c.ids.length) return undefined;
  const voll = Math.max(0, Math.min(600000, Math.round(c.total)));
  const end = c.at ? c.at : Date.now() + c.left;
  const rest = Math.max(0, Math.min(voll, Math.round(end - Date.now())));
  const in_ = c.ids.filter((id) => ids.includes(id));
  return in_.length ? { ids: in_, restMs: rest, vollMs: voll } : undefined;
}

/** Ein Platz. `ich` ist der eigene, `meIn` ob ich überhaupt am Tisch sitze (sonst ist niemand Wurfziel) */
function seat(v: View, p: Player, meIn: boolean, built: Built): J {
  const D = v.dk;
  const mine = p.id === App.me;
  const plays = !!D && p.id in D.P;
  const m = plays ? dkSpec.seat(v, p) : null;
  const hide = App.zerHide === p.id;
  const rg = reignOf(v);
  const zeichen = hide ? [] : [rg?.win === p.id && 'krone', rg?.lose === p.id && 'clown'].filter(Boolean);
  const hn = plays ? dkCount(v, p.id) : 0;
  const zonen: J[] = [];
  const raw = D?.P[p.id];
  // Wer fertig ist, hat keine Hand mehr, auch keine „0 Handkarten“
  const done = !!D?.finished.includes(p.id);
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
  const st = new Set((m?.st ?? []).map((s) => STATE[s]).filter(Boolean));
  if (m?.tag?.think) st.add('denkt');
  if (p.away && !p.bot) st.add('weg');
  if (!plays) st.add('zuschauer');
  if (v.phase === 'over' && D?.durak === p.id && !hide) st.add('getroffen');
  const tag = m?.tag;
  const n = p.dkc ?? 0;
  return {
    id: p.id,
    name: p.name,
    ...(mine ? { ich: true } : {}),
    ...(p.bot ? { ki: true } : {}),
    ...(p.cosm?.avatar ? { figur: `avatar.${p.cosm.avatar}` } : {}),
    ...(p.cosm?.badge ? { abzeichen: true } : {}),
    // Vinyl dunkel gibt es seit 2.26.6 nur noch als Alias von Vinyl (folgt dem Thema des Betrachters)
    ...(p.cosm?.karten
      ? { kosmetik: { karten: `karten.${p.cosm.karten === 'vinyl-dark' ? 'vinyl' : p.cosm.karten}` } }
      : {}),
    ...(zeichen.length ? { zeichen } : {}),
    ...(mine && plays && !done ? { wert: { art: 'karten', zahl: hn, text: TABLE.cards(hn) } } : {}),
    ...(n && !hide ? { marken: [{ symbol: 'clown', zahl: n, text: own(DK_SHEET.count(n)) }] } : {}),
    ...(tag
      ? {
          etikett: {
            text: own(tag.text) || own(tag.title ?? ''),
            art: TAG_ART[tag.kind],
            ...(tag.think ? { denkt: true } : {}),
            ...(symOf(tag.sign) ? { symbol: symOf(tag.sign) } : {}),
          },
        }
      : {}),
    zustaende: [...st],
    wurfziel: meIn && !mine,
    ...(!meIn || mine ? { wurfgrund: mine ? TISCH.aimSelf : TISCH.aimNoSeat } : {}),
    zonen,
    ...(!mine && plays && (hn || !done) ? { kurz: TABLE.cards(hn) } : {}),
    ...(mine && !plays ? { hinweis: DK_TABLE.out } : {}),
    sag: own(mine ? meSay(v) : (m?.say ?? '')) || p.name,
  };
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
    const r = tappable ? dkWhyNot(v, App.me, c) : null;
    if (tappable) built.hits.set(id, { k: 'hand', c });
    // Wie der Adapter beim Ziehen: eine gewählte Karte nimmt alle gewählten mit
    const cards = sel.has(i) ? [...sel].map((j) => hand[j]) : [c];
    const ziele: J[] = [];
    if (acting && !r) {
      for (const dst of dkDropsFor(v, App.me, { g: 'durak', cards })) {
        // Weiterschieben per Ziehen hat in v1 kein Ziel in der Szene, es bleibt der Knopf
        const nach = dst.z === 'table' ? 'table' : dst.z === 'pair' ? `pair:${D.table[dst.i]?.a}` : '';
        if (!nach || nach === 'pair:undefined') continue;
        built.drops.set(dropKey(id, nach), { cards, dst });
        ziele.push({ id: nach, text: dst.z === 'pair' ? DK_UI.btn.beat : undefined });
      }
    }
    return card(id, c, suitOf(c) === ts, {
      ...(tappable
        ? { tap: { ok: !r, ...(r ? { grund: why(v, r) } : {}), ...(acting && !r ? { leuchten: true } : {}) } }
        : {}),
      ...(sel.has(i) ? { wahl: true } : {}),
      ...(acting && r ? { blass: true } : {}),
      ...(ziele.length ? { ziehen: { ziele } } : {}),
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
  const felder = D.table.map((p, i) => {
    const pick = role === 'defend' && !p.d;
    const id = `pair:${p.a}`;
    if (pick) built.hits.set(id, { k: 'pair', a: p.a });
    return {
      id,
      teile: [
        card(`tisch:${p.a}`, p.a, suitOf(p.a) === ts),
        ...(p.d ? [card(`tisch:${p.d}`, p.d, suitOf(p.d) === ts)] : []),
      ],
      ...(pick ? { tap: { ok: true, ...(targets.includes(i) ? { leuchten: true } : {}) }, ziel: true } : {}),
      ...(App.ds.pair === i ? { wahl: true } : {}),
      sag: p.d ? TISCH.beaten(cardName(p.a), cardName(p.d)) : TISCH.open(cardName(p.a)),
    };
  });
  const info = over
    ? ''
    : !D.table.length
      ? DK_UI.upTo(D.limit)
      : D.take
        ? DK_UI.takeInfo(W(v, D.def), D.def === App.me, dkRoom(D))
        : dkRoom(D)
          ? DK_UI.room(dkRoom(D))
          : DK_UI.full;
  return {
    titel: trump,
    sag: plain(DK_TABLE.center(SUIT_NAME[ts])),
    zonen: [
      {
        id: 'deck',
        art: 'stapel',
        sag: dn ? TISCH.deck(dn, cardName(D.trump)) : TISCH.deckEmpty(trump),
        teile: [],
        anzahl: dn,
        ...(dn > 1 ? { verdeckt: true } : {}),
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
      { id: 'counter', art: 'stapel', sag: TISCH.bito(D.discard), teile: [], anzahl: D.discard, text: 'Bito' },
    ],
  };
}

/** Knöpfe am eigenen Platz aus dem Modell (dkBar über dkSpec.me), Gründe als Klartext */
function bar(v: View, built: Built): J | undefined {
  const m = dkSpec.me(v);
  const btns = m && !('out' in m) ? (m.bar?.btns ?? []) : [];
  if (!btns.length) return undefined;
  return {
    knoepfe: btns.map((b) => {
      built.hits.set(b.act, { k: 'btn', act: b.act });
      // Weiterschieben trägt zwei Beschriftungen (twoLabel), der Vorlesename ist die lange
      const text = own(b.aria ?? b.label);
      return {
        id: b.act,
        text,
        art: INTENT[b.intent],
        ok: b.ok,
        ...(b.ok ? {} : { grund: why(v, b.why) }),
        ...(b.pulse ? { puls: true } : {}),
      };
    }),
  };
}

/** Ergebnis am Partieende aus dkSheet, Knöpfe wie sheetBtns ohne „Tisch ansehen“ (den Tisch zeigt die App selbst) */
function result(v: View, built: Built): J | undefined {
  const s = dkSpec.sheet(v);
  if (!s || App.zerHide) return undefined;
  const me = pById(v, App.me);
  const host = App.role === 'host';
  const knoepfe: J[] = [];
  const btn = (id: string, text: string, art: string): void => {
    built.hits.set(id, { k: 'btn', act: id });
    knoepfe.push({ id, text: own(text), art, ok: true });
  };
  if (host && v.phase === 'over') btn('lobbynow', RESULT.toLobby, 'neben');
  if (me?.ready) {
    if (host && v.players.some((p) => waitsFor(v, p))) btn('force', RESULT.force, 'neben');
  } else if (me) {
    if (mustAccept(v)) btn('ready', RESULT.rematchAccept, 'los');
    else if (canChallenge(v)) {
      btn('ready', RESULT.newGame, 'neben');
      btn('rematch', RESULT.rematch, 'los');
    } else btn('ready', s.next === 'game' ? RESULT.newGame : RESULT.nextRound, 'los');
  }
  const loser = s.key;
  return {
    titel: plain(s.title),
    symbol: loser === App.me ? 'clown' : loser ? 'pokal' : 'handschlag',
    ...(plain(s.lead) ? { text: plain(s.lead) } : {}),
    ...(loser ? { schluessel: loser } : {}),
    ...(s.keyNote && plain(s.keyNote) ? { urteil: plain(s.keyNote) } : {}),
    ...(s.taunt?.text ? { spruch: { text: s.taunt.text, gut: s.taunt.good } } : {}),
    ...(own(s.bets) ? { tipps: own(s.bets) } : {}),
    zeilen: s.rows.map((r) => ({
      platz: r.id,
      ...(r.place != null ? { rang: r.place } : {}),
      name: plain(r.name),
      ...(r.id === loser ? { symbol: 'clown' } : r.tone === 'win' ? { symbol: 'krone' } : {}),
      kern: plain(r.core),
      ...(r.short ? { kurz: plain(r.short) } : {}),
      ...(r.cards?.length ? { karten: [...r.cards] } : {}),
      ...(r.tone ? { ton: r.tone === 'win' ? 'gut' : r.tone === 'lose' ? 'schlecht' : 'schwimmt' } : {}),
    })),
    weiter: s.next === 'game' ? 'partie' : 'runde',
    leiste: { knoepfe },
    ...(sheetWaits(v).ids.length ? { wartet: sheetWaits(v).ids } : {}),
  };
}

/** Die ganze Szene ohne `seq`, die setzt der Absender */
export function buildDurak(v: View): Built {
  const built: Built = { szene: {}, hits: new Map(), drops: new Map() };
  const D = v.dk;
  const meP = pById(v, App.me);
  const meIn = !!meP;
  const order = meP ? [meP, ...seatOrder(v)] : v.players;
  const plaetze = order.map((p) => seat(v, p, meIn, built));
  const st = dkSpec.status(v);
  const actor = dkSpec.actor(v);
  const play = v.phase === 'play' && !!D;
  const ids = order.map((p) => p.id);
  const ergebnis = result(v, built);
  built.szene = {
    v: 1,
    seq: 0,
    spiel: 'durak',
    ich: App.me,
    plaetze,
    ...(actor && ids.includes(actor) ? { fokus: actor } : {}),
    ...(play && D && !D.take && ids.includes(D.def) ? { richtung: { von: dkFrom(v, D), an: D.def } } : {}),
    mitte: middle(v, built),
    ...(play ? { leiste: bar(v, built) } : {}),
    status: { text: plain(st.main), ...(plain(st.sub) ? { unter: plain(st.sub) } : {}), ton: TONE[st.tone] },
    ...(play ? { uhr: clockOf(v, ids) } : {}),
    ...(ergebnis ? { ergebnis } : {}),
  };
  return built;
}
