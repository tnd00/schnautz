/*
 * W78: Spicker (Kennung cabo) als Szene der Tischsprache v1 (~/Developer/schnautz-swift/docs/tischsprache/v1.md).
 * Gebaut aus der View und denselben Regeln wie der Web-Tisch (cbRole, cbMineTap, cbOppTap, cbWhyNot, cbDropsFor), nie
 * aus dem DOM. Lädt nach, eingetragen in LOAD (./index.ts).
 *
 * Verdeckt bleibt verdeckt: Das kurze Ansehen kommt nur aus `cbSeen`, nie aus `v.cb.reveal`, denn die Ansicht trägt
 * die Karte länger mit, als man sie sehen darf. Während der Zählshow (src/ui/cabo/kino.ts) zeigt die Szene nur, was der
 * Web-Tisch schon aufgedeckt hat, das Blatt kommt danach. Am Partieende warten Krone, Endstände und Blatt auf die
 * Enthüllung (App.zerHide, sceneEnd in src/ui/ceremony-kino.ts).
 */
import { cbPower, cbValAt, cbWhyNot } from '../../game/cabo';
import { CB_SHOW } from '../../game/cabo-show';
import { CB_PENALTY, CB_RESET_AT, CB_REVEAL_MS } from '../../game/constants';
import { cbDropOf, cbDropsFor, type CbDragKey } from '../../game/drop/cabo';
import type { DropKey } from '../../game/drop';
import { reignOf } from '../../game/games';
import { rj } from '../../game/reject';
import type { Action, Card, CbSlotView, CbView, LogEntry, Player, View } from '../../game/types';
import { ZER_TEXT } from '../../content/texts/ceremony';
import { CB_POWER } from '../../content/texts/common';
import { dragLabel } from '../../content/texts/drag';
import { CB_UI } from '../../content/texts/status-cb';
import { TABLE } from '../../content/texts/table';
import { CB_TABLE } from '../../content/texts/table-cb';
import { CB_KINO } from '../../content/texts/table-cb-kino';
import { TISCH_CB } from '../../content/texts/tisch-cb';
import { App, watch } from '../../ui/app';
import { cardName } from '../../ui/cards';
import { CALL_MS } from '../../ui/cabo/hold';
import {
  cbButton,
  cbCallNow,
  cbDragSend,
  cbHoldSnap,
  cbStealPick,
  cbTapAway,
  cbTapMine,
  cbTapOpp,
} from '../../ui/cabo/input';
import { drum } from '../../ui/cabo/kino';
import { CB_CLIMB_MS, CB_RUN_MS } from '../../ui/ceremony-plan';
import { num } from '../../ui/dom';
import { nameOf } from '../../ui/helpers';
import {
  CBK,
  cbBtnAct,
  cbCanSnap,
  cbMine,
  cbMineTap,
  cbOppProbe,
  cbOppTap,
  cbProbe,
  cbRole,
  cbSeen,
  cbSheet,
  cbShownPoints,
  cbSlotsDrag,
  cbSpec,
  cbStealing,
  type CbBtn,
} from '../../ui/render/cabo';
import type { Sheet } from '../../ui/render/result';
import type { BarButton } from '../../ui/table/types';
import {
  barOf,
  type Built,
  card,
  dropKey,
  type Hit,
  holdKey,
  type J,
  type Kino,
  newBuilt,
  own,
  sceneOf,
  seatOf,
  seatsOf,
  sheetOf,
  symOf,
  type TischGame,
  why,
} from './base';

/** Läuft die Zählshow? Dann bleibt alles verborgen, was sie erst aufdeckt */
const counting = (): boolean => !!CBK.left?.();

/** Was die letzte Szene der Zählshow noch zuhielt und welche Punkte sie zeigte */
const SHOW = { key: '', zu: [] as string[], pts: {} as Record<string, number>, stempel: false };

/** W129: Beide Karten des letzten Blindtauschs tragen eine Weile eine Spur, wie am Web-Tisch (TRAIL_MS, ui/cabo/kino.ts) */
const SPUR_MS = 5000;
const SPUR = { key: '', ids: [] as string[], bis: 0 };
const rundeOf = (v: View): string => `${v.games}.${v.round}`;

/**
 * Q6: Vor der Krönung steigen alle Gesamtstände zugleich vom Stand vor der letzten Runde auf den neuen, wie climb in
 * src/ui/ceremony-kino.ts. `neu`, solange das Kino dazu noch aussteht. Danach zeigen die Plätze den neuen Stand, die
 * Krone wartet weiter auf die Enthüllung.
 */
const STIEG = { key: '', neu: false };
const gestiegen = (v: View): boolean => v.phase === 'over' && STIEG.key === `${App.code}.${rundeOf(v)}`;

/** Q27: laufender Trommelwirbel, solange die App „Spick!“ hält */
let still: (() => void) | null = null;

const slotId = (owner: string, id: number): string => `cb:${owner}:${id}`;
/** Die Karte auf dem Platz. Die Kennung hängt am Platz und bleibt, wenn die Karte wechselt */
const cardId = (owner: string, id: number): string => `karte:${owner}:${id}`;
/** Wo die gezogene Karte liegt: meine in der Mitte, fremde über ihrer Reihe */
const heldAt = (pid: string): string => (pid === App.me ? 'hold' : `${pid}:hold`);

/** Karte mit Wert, beim Vorlesen „Pik 7, 7 Punkte“ */
const say = (v: View, c: Card): string => cardName(c) + TABLE.points(cbValAt(v, c));

/**
 * W92: Oben auf der Ablage, wie die App es beim Tipp zeigte. Der Gastgeber entscheidet danach wie beim Halten am
 * Web-Tisch: kurz danach zählt der Schnapp noch auf die gesehene Karte, später kommt `cb.snapLate` ohne Strafkarte
 */
const topSeen = (v: View, seen = v): Card | undefined => seen.cb?.pile.at(-1);

/** Eigene Karte. Ohne wählbare Rolle nennt sie den Grund, den auch der Web-Tisch nennt */
const tapMine =
  (id: number): Hit =>
  (v, t) => {
    if (!cbMine(v)?.some((s) => s.id === id)) return t.fail(v, rj('any.cardGone'));
    if (!cbMineTap(v).pick) return t.fail(v, cbWhyNot(v, App.me, cbProbe(v, id) ?? { type: 'cbswap', ids: [id] }));
    const role = cbRole(v);
    const type = App.cs.snap && cbCanSnap(v) ? 'cbsnap' : role === 'look' ? 'cblook' : role === 'ownpeek' && 'cbpeek';
    if (type) t.mine(type);
    cbTapMine(id, topSeen(v, t.seen));
  };

/** Fremde Karte: ansehen, für den Tausch wählen oder schnappen (Hausregel) */
const tapOpp =
  (owner: string, id: number): Hit =>
  (v, t) => {
    if (!v.cb?.P[owner]?.some((s) => s.id === id)) return t.fail(v, rj('any.cardGone'));
    const probe: Action | null = cbOppTap(v) ? cbOppProbe(v, owner, id) : { type: 'cbspy', to: owner, id };
    const r = probe && cbWhyNot(v, App.me, probe);
    if (r) return t.fail(v, r);
    // Fremd schnappen braucht noch die eigene Karte, eine überholte Oberkarte trägt nicht bis dahin
    if (cbStealing(v) && topSeen(v, t.seen) !== topSeen(v)) return t.fail(v, rj('cb.snapLate'));
    if (cbRole(v) === 'spy') t.mine('cbspy');
    // Ohne eigene Karten geht der Schnapp gleich raus, sonst erst mit der Karte, die man dafür abgibt
    else if (App.cs.snap && !cbMine(v)?.length) t.mine('cbsnap');
    cbTapOpp(owner, id);
  };

/** Knöpfe, Stapel und Ablage. Ohne Knopfschutz: Die Kennung trifft genau den Knopf der letzten Szene */
const press =
  (act: string): Hit =>
  (v, t) => {
    const kind = act as CbBtn;
    const a: Action = cbBtnAct(kind) ?? (kind === 'cbskip' ? { type: 'cbskip' } : { type: 'cbsnap', id: -1 });
    if (kind === 'cbsnapmode' && cbCanSnap(v)) return cbButton(kind, false);
    const r = cbWhyNot(v, App.me, a);
    if (r) return t.fail(v, r);
    // Der Ruf fragt nach, wie der kurze Tipp am Web-Tisch
    if (kind === 'cbcabo' && t.wahl !== 'ja') return;
    t.mine(a.type);
    if (kind === 'cbcabo') cbCallNow();
    else cbButton(kind, false);
  };

/** Ziele fürs Ziehen von `von` aus, dieselben Regeln wie am Web-Tisch */
function targets(v: View, b: Built, von: string, key: CbDragKey, mit: readonly string[] = []): J {
  const ziele = cbDropsFor(v, App.me, key).flatMap((dst: DropKey) => {
    const nach = dst.z === 'slot' ? slotId(dst.owner, dst.id) : dst.z;
    const r = cbDropOf(v, App.me, key, dst);
    if (!r.ok) return [];
    b.drops.set(dropKey(von, nach), { key, dst });
    return [{ id: nach, text: own(dragLabel(r.say, { card: cardName, name: (id) => nameOf(v, id) })) }];
  });
  return ziele.length ? { ziehen: { ziele, ...(mit.length ? { mit } : {}) } } : {};
}

/** Was der Leser von einem Platz gerade sehen darf, mit der Uhr fürs kurze Ansehen */
function faceUp(v: View, owner: string, s: CbSlotView): { c: Card | null; seen?: J } {
  if (CBK.slot?.(v, owner, s.id)?.hide) return { c: null };
  if (s.c) return { c: s.c };
  const mine = cbSeen(owner, s.id);
  const g = CBK.glimpse;
  const [c, until, vollMs] = mine
    ? [mine, App.cbShow.until, CB_REVEAL_MS]
    : g?.owner === owner && g.id === s.id
      ? [g.c, g.until, g.until - g.at]
      : [null, 0, 0];
  const restMs = Math.min(vollMs, until - Date.now());
  return c && restMs > 0 ? { c, seen: { marke: 'gesehen', uhr: { restMs, vollMs } } } : { c: null };
}

/** Ein Platz der Reihe. Kennung ist der Fokus-Schlüssel des Web-Tischs, sie nennt nie eine Karte */
function field(v: View, b: Built, p: Player, s: CbSlotView, i: number): J {
  const me = p.id === App.me;
  const id = slotId(p.id, s.id);
  const teil = cardId(p.id, s.id);
  const { c, seen } = faceUp(v, p.id, s);
  const live = v.phase === 'play' || v.phase === 'peek';
  const open = !!c && !!s.up && live;
  const look = cbRole(v) === 'kingdo' ? v.cb?.power?.look : undefined;
  const opps = [App.cs.opp, App.cs.opp2];
  const wahl = me
    ? App.cs.ids.includes(s.id) || look?.id === s.id
    : opps.some((o) => o?.to === p.id && o.id === s.id) || (look?.to === p.id && look.oid === s.id);
  let tap: J | undefined;
  if (me) {
    const { pick, tap: can } = cbMineTap(v);
    const probe = pick ? null : cbProbe(v, s.id);
    const r = probe && cbWhyNot(v, App.me, probe);
    const grund = cbRole(v) === 'wait' && cbCanSnap(v) ? TISCH_CB.snapHow : why(v, r);
    if (pick) tap = { ok: true, leuchten: true };
    else if (can && grund) tap = { ok: false, grund };
    if (tap) b.hits.set(id, tapMine(s.id));
  } else if (cbOppTap(v)) {
    const probe = cbOppProbe(v, p.id, s.id);
    const r = probe && cbWhyNot(v, App.me, probe);
    tap = r ? { ok: false, grund: why(v, r) } : { ok: true, leuchten: true };
    b.hits.set(id, tapOpp(p.id, s.id));
  }
  const halten = kannHalten(v, p.id);
  if (halten) b.hits.set(holdKey(id), haltIt(p.id, s.id));
  // Eine gewählte Karte nimmt alle gewählten mit, eine andere zieht allein (src/ui/cabo/drag.ts)
  const ids = App.cs.ids.includes(s.id) ? App.cs.ids.slice() : [s.id];
  const drag =
    me && cbSlotsDrag(v)
      ? targets(
          v,
          b,
          teil,
          { g: 'cabo', from: 'slot', ids },
          ids.flatMap((x) => (x === s.id ? [] : [cardId(p.id, x)])),
        )
      : {};
  const spur = SPUR.key === rundeOf(v) && Date.now() < SPUR.bis && SPUR.ids.includes(teil) ? { spur: true } : {};
  const name = me ? CB_TABLE.mine(i) : CB_TABLE.theirs(i, p.name);
  return {
    id,
    teile: [
      c
        ? card(teil, c, false, { wert: cbValAt(v, c), ...(open ? { marke: 'offen' } : seen), ...drag, ...spur })
        : { id: teil, art: 'karte', bild: null, sag: TABLE.back, ...drag, ...spur },
    ],
    ...(tap ? { tap } : {}),
    ...(halten ? { halten: true } : {}),
    ...(v.phase === 'play' ? { ziel: true } : {}),
    ...(wahl ? { wahl: true } : {}),
    sag: name + (c ? `: ${say(v, c)}` : CB_TABLE.hidden) + (open ? CB_TABLE.openSay : ''),
  };
}

/** Ein Platz mit Reihe, Punkten und fremder gezogener Karte */
function seat(v: View, p: Player, C: CbView, b: Built): J {
  const me = p.id === App.me;
  const row = C.P[p.id];
  const m = cbSpec.seat(v, p);
  // Am eigenen Platz sagen Rahmen und Hinweis, was zu tun ist, das Etikett bleibt für Ruf und Runde
  if (m && me) {
    m.st = m.st.filter((s) => s !== 'target');
    if (m.tag?.kind === 'turn') m.tag = null;
  }
  // Die Zählshow der letzten Runde läuft noch: Krone und `vorn` warten, auch wenn die Zeremonie nicht geladen hat und
  // App.zerHide leer ist. Am Rundenende bleibt der König König
  const late = v.phase === 'over' && counting();
  const pts = gestiegen(v) ? num(p.cbp) : (CBK.pts?.(v, p) ?? cbShownPoints(v, p));
  // Vier Runden (Zusatzregel): Es gibt kein Ziel, also weder „noch 12“ noch `max`
  const target = v.rules.cb?.rounds ? undefined : (v.rules.cb?.target ?? 100);
  const rest = target === undefined ? 0 : target - pts;
  const called = C.cabo === p.id && v.phase === 'play';
  const crown = !App.zerHide && !late && reignOf(v)?.win === p.id;
  const zonen: J[] = [];
  if (row)
    zonen.push({
      id: `${p.id}:auslage`,
      art: 'auslage',
      sag: me ? CB_TABLE.row : TISCH_CB.row(p.name),
      felder: row.map((s, i) => field(v, b, p, s, i)),
    });
  if (!me && C.hold?.by === p.id) {
    const id = `${p.id}:hold`;
    const c = C.hold.c;
    zonen.push({
      id,
      art: 'hand',
      sag: TISCH_CB.heldBy(p.name) + (c ? `, ${say(v, c)}` : CB_TABLE.hidden),
      teile: [
        c
          ? card(`${id}:karte`, c, false, { wert: cbValAt(v, c) })
          : { id: `${id}:karte`, art: 'karte', bild: null, sag: TABLE.back },
      ],
      anzahl: 1,
    });
  }
  const near = v.phase !== 'over' && rest > 0 && rest <= 15 ? `, ${CB_TABLE.rest(rest)}` : '';
  const out = seatOf(v, p, m, {
    zonen,
    wert: {
      art: 'punkte',
      zahl: pts,
      text: CB_TABLE.points(pts) + near,
      ...(target === undefined ? {} : { max: target }),
    },
    st: row ? [] : ['zuschauer'],
    kurz: !!row && TISCH_CB.cards(row.length),
    hinweis: !row && (me ? CB_TABLE.out : CB_TABLE.later),
    late,
    // Der Satz der Spec kennt schon den neuen Stand, während die Zählshow noch zählt
    sag: me
      ? CB_TABLE.me({ turn: !!m?.st.includes('turn') && v.phase === 'play', called, points: pts })
      : CB_TABLE.seat({ bot: !!p.bot, crown, points: pts, called, tag: called ? '' : (m?.tag?.text ?? '') }),
  });
  if (m?.tag?.kind === 'call') Object.assign(out.etikett as J, { symbol: 'megafon' });
  return out;
}

/** Tischmitte: Stapel, gezogene Karte oder Fähigkeit, Ablage */
function middle(v: View, C: CbView, b: Built): J {
  const m = cbSpec.center(v);
  const act = (k: string): { tap?: J } => {
    const s = m?.stacks.find((x) => x.k === k);
    if (!s?.act) return {};
    const a = cbBtnAct(s.act.act as CbBtn);
    const r = a && cbWhyNot(v, App.me, a);
    b.hits.set(k, press(s.act.act));
    return { tap: r ? { ok: false, grund: why(v, r) } : { ok: true, ...(s.can ? { leuchten: true } : {}) } };
  };
  const play = v.phase === 'play';
  const role = cbRole(v);
  const ziel = play ? { ziel: true } : {};
  const top = C.pile.at(-1);
  const under = C.pile.at(-2);
  const h = C.hold?.by === App.me ? C.hold : null;
  const pw = h?.c && h.from === 'deck' ? cbPower(h.c, v.rules.cb) : null;
  const sel = App.cs.ids.length ? { sel: App.cs.ids.slice() } : {};
  const pileId = `pile:${top}`;
  const holdId = `hold:${h?.c}`;
  const teile = h?.c
    ? [
        card(holdId, h.c, false, {
          wert: cbValAt(v, h.c),
          ...(role === 'hold' ? targets(v, b, holdId, { g: 'cabo', from: 'hold', ...sel }) : {}),
        }),
      ]
    : [];
  const text = h?.c
    ? CB_UI.yourCard + (pw ? ` · ${CB_POWER[pw].name}` : '')
    : C.power
      ? CB_POWER[C.power.kind].name
      : '';
  const kraft = pw ?? C.power?.kind;
  return {
    titel: own(m?.cap ?? ''),
    sag: own(m?.label ?? ''),
    zonen: [
      {
        id: 'deck',
        art: 'stapel',
        sag: TISCH_CB.deck(C.deck),
        teile: [],
        anzahl: C.deck,
        ...(C.deck ? { verdeckt: true } : { leer: TABLE.empty }),
        ...act('deck'),
      },
      {
        id: 'hold',
        art: 'auslage',
        sag: h?.c ? TISCH_CB.held(say(v, h.c)) : C.power ? TISCH_CB.power(text) : TISCH_CB.holdEmpty,
        felder: text ? [{ id: 'hold:feld', teile }] : [],
        ...(text ? { text } : { leer: CB_UI.drawn }),
        // Q22: Zeichen der Fähigkeit
        ...(kraft ? { symbol: symOf(CB_POWER[kraft].sign) } : {}),
        ...ziel,
      },
      {
        id: 'pile',
        art: 'stapel',
        sag: `${CB_UI.pile}, ${top ? say(v, top) : TABLE.empty}`,
        teile: [
          ...(under ? [card(`pile:${under}`, under, false, { wert: cbValAt(v, under) })] : []),
          ...(top
            ? [
                card(pileId, top, false, {
                  wert: cbValAt(v, top),
                  ...(role === 'draw' ? targets(v, b, pileId, { g: 'cabo', from: 'pile' }) : {}),
                }),
              ]
            : []),
        ],
        anzahl: C.pile.length,
        ...(top ? {} : { leer: TABLE.empty }),
        ...ziel,
        ...act('pile'),
      },
    ],
  };
}

/** W127: Schnappen per Halten, eigene Karten immer, fremde nur mit der Hausregel (canHold in src/ui/cabo/hold.ts) */
const kannHalten = (v: View, owner: string): boolean =>
  cbRole(v) === 'wait' && cbCanSnap(v) && !App.cs.snap && (owner === App.me || !!v.rules.cb?.steal);
const haltIt =
  (owner: string, id: number): Hit =>
  (v, t) => {
    if (!v.cb?.P[owner]?.some((s) => s.id === id)) return t.fail(v, rj('any.cardGone'));
    if (!kannHalten(v, owner)) return;
    const top = topSeen(v, t.seen);
    if (owner === App.me) {
      t.mine('cbsnap');
      return cbHoldSnap(id, top);
    }
    const no = cbWhyNot(v, App.me, { type: 'cbsnap', id, to: owner, top });
    // Welche eigene Karte ich dafür abgebe, wähle ich danach
    if (no && no.e !== 'cb.pickGive') return t.fail(v, no);
    if (!cbMine(v)?.length) t.mine('cbsnap');
    cbStealPick(owner, id, top, true);
  };

/** Knopf-Felder, die nur Spicker braucht */
function extra(k: BarButton): J {
  switch (k.act) {
    case 'cbcabo':
      return {
        symbol: 'megafon',
        auswahl: { titel: CB_TABLE.callAsk, optionen: [{ id: 'ja', text: CB_TABLE.callOk }] },
      };
    case 'cbswap':
      // Der Web-Tisch hält mit einem unsichtbaren zweiten Text die Breite frei
      return { text: own(k.label.replace(/<span aria-hidden="true">.*?<\/span>/, '')) };
    case 'cbsnapmode':
      // Die Kurzform ist nur ein Zeichen, davon bliebe nichts übrig
      return { an: !!k.on, kurz: undefined };
    default:
      return {};
  }
}

const ICON: Readonly<Record<string, string>> = { '🃏': 'karten', '💥': 'bombe', '🎯': 'treffer', '🙈': 'niete' };

/** Blatt mit Urteil und ohne Kartenzeichen in der Wertzeile, die Karten stehen daneben */
function result(v: View, b: Built): J | undefined {
  const s: Sheet | null = counting() ? null : cbSheet(v, true);
  if (!s) return undefined;
  const rows = s.rows.map((r) => ({ ...r, core: own(r.core), short: r.short && own(r.short) }));
  return sheetOf(
    v,
    b,
    { ...s, rows },
    {
      kopf: v.phase === 'over' ? (s.key ? 'krone' : 'handschlag') : ICON[s.icon],
      zeile: (r) =>
        v.phase === 'over' && r.id === s.key
          ? 'krone'
          : r.hat === '💥'
            ? 'bombe'
            : r.hat === '📣'
              ? 'megafon'
              : undefined,
    },
  );
}

function build(v: View): Built {
  const b = newBuilt();
  const C = v.cb;
  if (!C) throw new Error('Spicker ohne Stand');
  // Neue Runde oder neuer Tisch: Die letzte Zählshow zählt nicht mehr
  if (v.phase === 'peek' || v.phase === 'play') SHOW.key = '';
  if (App.zerHide && v.phase === 'over' && !counting() && !gestiegen(v))
    Object.assign(STIEG, { key: `${App.code}.${rundeOf(v)}`, neu: true });
  const show = counting();
  const status: typeof cbSpec.status = (x) => (show ? { main: CB_KINO.show, sub: '', tone: 'over' } : cbSpec.status(x));
  const st = status(v);
  const role = cbRole(v);
  const m = cbSpec.me(v);
  // Wer nur wartet, braucht keine Anleitung, außer er schnappt gerade oder hat nur noch diesen Zug
  const lead =
    (role !== 'wait' && role !== 'none' && role !== 'looked' && role !== 'draw') ||
    (role === 'draw' && !!C.cabo) ||
    (App.cs.snap && cbCanSnap(v));
  b.szene = sceneOf(
    v,
    { ...cbSpec, status },
    seatsOf(v).map((p) => seat(v, p, C, b)),
    {
      mitte: middle(v, C, b),
      leiste: barOf(v, b, (m && !('out' in m) && m.bar?.btns) || [], press, { quick: st.quick, more: extra }),
      hinweis: lead && st.sub ? { text: own(st.sub) } : undefined,
      ergebnis: result(v, b),
    },
  );
  return b;
}

type Schritt = Kino['schritte'][number] & { dauerMs: number };

/**
 * Flüge wie am Web-Tisch (src/ui/cabo/flights.ts, dieselben Zeiten). Kennungen hängen hier an Plätzen und Stapeln, von
 * allein bewegte die App also nichts, ein Blindtausch bliebe sogar unsichtbar. `bild` steht nie dabei: Was offen
 * fliegen darf, ist in der Szene offen.
 */
function moves(v: View, C: CbView, fresh: readonly LogEntry[]): Schritt[] {
  const out: Schritt[] = [];
  const has = (pid: string, id: number | undefined): id is number => !!C.P[pid]?.some((s) => s.id === id);
  const flug = (teil: string, von: string, nach: string, beiMs: number, dauerMs: number): void =>
    void out.push({ art: 'bewegen', beiMs, dauerMs, teile: [teil], von, nach });
  /** Auf die Ablage. Die Szene zeigt nur die zwei obersten */
  const weg = (c: Card, von: string, beiMs: number, dauerMs: number): void => {
    if (C.pile.slice(-2).includes(c)) flug(`pile:${c}`, von, 'pile', beiMs, dauerMs);
  };
  const strafe = (pid: string): void => {
    const last = C.P[pid]?.at(-1);
    if (last) flug(cardId(pid, last.id), 'deck', slotId(pid, last.id), 380, 520);
  };
  /** Hier schaut gerade jemand hin: Alle sollen sehen, welche Karte es ist. Kurz, denn ein Kino hält spätere Szenen auf */
  const schaut = (pid: string, id: number | undefined): void => {
    if (has(pid, id))
      out.push({ art: 'markieren', beiMs: 0, dauerMs: 700, ziel: cardId(pid, id), ton: 'ruhig', blinken: 1 });
  };
  // Ziehen und Ablegen in einem Schub: Die Karte fliegt nur einmal, gleich vom Stapel aus
  const drew = new Map<string, string>();
  for (const e of fresh) {
    const pid = e.p ?? '';
    const von = drew.get(pid) ?? heldAt(pid);
    switch (e.k) {
      case 'cblook':
        if (pid !== App.me) e.ids?.forEach((id) => schaut(pid, id));
        break;
      case 'cbpeek':
        if (pid !== App.me) schaut(pid, e.id);
        break;
      case 'cbspy':
        if (pid !== App.me) schaut(e.to, e.id);
        break;
      case 'cbking':
        if (pid !== App.me) {
          schaut(pid, e.id);
          schaut(e.to, e.oid);
        }
        break;
      case 'cbdraw':
        if (C.hold?.by !== pid) drew.set(pid, e.from);
        else flug(pid === App.me ? `hold:${C.hold.c}` : `${pid}:hold:karte`, e.from, heldAt(pid), 0, 420);
        break;
      case 'cbdiscard':
        weg(e.c, von, 0, 420);
        break;
      case 'cbswap': {
        const top = C.pile.at(-1);
        const [first] = e.ids ?? [];
        if (e.ok) {
          e.out.forEach((c, i) => e.ids?.[i] !== undefined && weg(c, slotId(pid, e.ids[i]), 80 + i * 90, 460));
          if (has(pid, first)) flug(cardId(pid, first), von, slotId(pid, first), 160, 480);
        } else if (top) weg(top, von, 0, 420);
        if (e.pen) strafe(pid);
        break;
      }
      case 'cbsnap': {
        const to = e.to;
        if (!e.ok) strafe(pid);
        else if (e.id !== undefined) weg(e.c, slotId(to ?? pid, e.id), 0, 380);
        // Dafür wandert die abgegebene eigene Karte an die frei gewordene Stelle
        if (e.ok && to && has(to, e.give)) flug(cardId(to, e.give), slotId(pid, e.give), slotId(to, e.give), 200, 560);
        break;
      }
      case 'cbblind':
        // Zwei fremde Karten (Zusatzregel): Die erste gehört e.from statt der Person am Zug
        if (!has(e.from ?? pid, e.id) || !has(e.to, e.oid)) break;
        flug(cardId(e.from ?? pid, e.id), slotId(e.to, e.oid), slotId(e.from ?? pid, e.id), 0, 640);
        flug(cardId(e.to, e.oid), slotId(e.from ?? pid, e.id), slotId(e.to, e.oid), 0, 640);
        Object.assign(SPUR, {
          key: rundeOf(v),
          ids: [cardId(e.from ?? pid, e.id), cardId(e.to, e.oid)],
          bis: Date.now() + 640 + SPUR_MS,
        });
        // Eine Szene, wenn beide gelandet sind, und eine, wenn die Spur verblasst
        for (const ms of [640, 640 + SPUR_MS]) setTimeout(() => watch.table?.(), ms + 20);
        break;
      default:
        break;
    }
  }
  return out;
}

/**
 * Zählshow: Jede Szene deckt auf, was seit der letzten dran war, und zählt gelandete Punkte hoch. Am Schluss steht der
 * Stempel beim Rufer (Kamikaze ist im Web eine große Meldung). Jeder Schritt ist fertig, bevor der nächste kommt.
 */
function counted(v: View, C: CbView): Schritt[] {
  const key = `${v.games}.${v.round}`;
  const zu = Object.entries(C.P).flatMap(([pid, row]) =>
    row.flatMap((s) => (CBK.slot?.(v, pid, s.id)?.hide ? [cardId(pid, s.id)] : [])),
  );
  const pts = Object.fromEntries(v.players.map((p) => [p.id, CBK.pts?.(v, p) ?? cbShownPoints(v, p)]));
  const r = v.result?.reason === 'cabo' ? v.result : null;
  const last = SHOW.key === key ? { ...SHOW } : null;
  const left = CBK.left?.() ?? 0;
  const stempel = left > 0 && left <= CB_SHOW.stamp && !!r?.caller && r.ok !== null && !r.kami;
  Object.assign(SHOW, { key, zu, pts, stempel });
  if (!last || !r) return [];
  const offen = last.zu.filter((x) => !zu.includes(x));
  if (offen.length)
    // Reihum liegen nur 220 ms zwischen zwei Karten, ab fünf Leuten dreht eine ganze Reihe zugleich
    return [{ art: 'umdrehen', beiMs: 0, dauerMs: offen.length > 1 ? CB_SHOW.flip : CB_SHOW.card - 20, teile: offen }];
  if (stempel && !last.stempel) {
    const text = r.ok ? CB_KINO.stampOk : CB_KINO.stampFail(CB_PENALTY);
    const wie = r.ok ? { ton: 'gut', symbol: 'treffer' } : { ton: 'schlecht', symbol: 'niete' };
    return [{ art: 'markieren', beiMs: 0, dauerMs: CB_SHOW.stamp, ziel: r.caller, text: own(text), ...wie }];
  }
  // Unter dem Stempel wartet die neue Zahl, bis er weg ist
  if (stempel || !left) return [];
  return v.players.flatMap((p) =>
    last.pts[p.id] === pts[p.id]
      ? []
      : [{ art: 'zaehlen', beiMs: 0, dauerMs: 320, platz: p.id, von: last.pts[p.id], nach: pts[p.id] }],
  );
}

/** Anlauf vor der Krönung. Wer genau auf dem Ziel landet und zurückfällt, zählt erst bis dorthin und dann hinunter */
function steigen(v: View): Schritt[] {
  const los = STIEG.neu && !!App.zerHide;
  STIEG.neu = false;
  const r = v.result?.reason === 'cabo' ? v.result : null;
  if (!los || !r) return [];
  const ziel = v.rules.cb?.rounds ? Infinity : num(v.rules.cb?.target ?? 100);
  return v.players.flatMap((p): Schritt[] => {
    if (!(p.id in r.scores)) return [];
    const reset = r.resets.includes(p.id);
    const oben = reset ? CB_RESET_AT : num(r.totals[p.id]);
    const von = Math.max(0, oben - num(r.scores[p.id]));
    const nach = num(p.cbp);
    const zahl = (beiMs: number, dauerMs: number, a: number, z: number): Schritt[] =>
      a === z ? [] : [{ art: 'zaehlen', beiMs, dauerMs, platz: p.id, von: a, nach: z }];
    const halb = CB_CLIMB_MS / 2;
    const drueber: Schritt[] =
      nach > ziel
        ? [
            {
              art: 'markieren',
              beiMs: CB_CLIMB_MS,
              dauerMs: CB_RUN_MS - CB_CLIMB_MS,
              ziel: p.id,
              text: ZER_TEXT.over(ziel),
              ton: 'schlecht',
            },
          ]
        : [];
    return reset
      ? [...zahl(0, halb, von, oben), ...zahl(halb, halb, oben, nach)]
      : [...zahl(0, CB_CLIMB_MS, von, nach), ...drueber];
  });
}

function kino(prev: View, v: View, fresh: readonly LogEntry[]): Kino | undefined {
  const C = v.cb;
  if (!C) return undefined;
  const show = v.phase === 'end' || v.phase === 'over' ? [...counted(v, C), ...steigen(v)] : [];
  const schritte = [...(prev.round === v.round ? moves(v, C, fresh) : []), ...show].sort((a, b) => a.beiMs - b.beiMs);
  return schritte.length ? { dauerMs: Math.max(...schritte.map((s) => s.beiMs + s.dauerMs)), schritte } : undefined;
}

export const cabo: TischGame = {
  build,
  kino,
  ort(v, nach) {
    if (nach === 'pile' || nach === 'hold') return { z: nach };
    for (const [owner, row] of Object.entries(v.cb?.P ?? {}))
      for (const s of row) if (slotId(owner, s.id) === nach) return { z: 'slot', owner, id: s.id };
    return undefined;
  },
  halten(v, id, an) {
    still?.();
    still =
      an && id === 'cbcabo' && cbRole(v) === 'draw' && !cbWhyNot(v, App.me, { type: 'cbcabo' }) ? drum(CALL_MS) : null;
  },
  commit: (v, a, seen) => cbDragSend(a.type === 'cbsnap' ? { ...a, top: topSeen(v, seen) } : a),
  away() {
    // Wie am Web-Tisch: Während der Zählshow überspringt der Tipp sie. Beides zeichnet schon selbst neu
    if (counting()) CBK.skip?.();
    else cbTapAway();
    return false;
  },
};
