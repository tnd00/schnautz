/*
 * Cabo-Tisch als `NewTable` (Plan 2.8 Runde 4a, 4b): Gegner mit ihrer Reihe aus verdeckten Karten und ihren Punkten,
 * in der Mitte Stapel, gezogene Karte und Ablage, unten die eigene Reihe mit Knöpfen, alles als Modelle für die
 * Bausteine in src/ui/table. Was man ansieht, blitzt nur kurz auf (App.cbShow), danach muss man es sich merken. Was
 * ich gerade tun kann, steht in `cbRole`. Tipps verarbeitet src/ui/cabo/input.ts.
 */
import { cbPower, cbValAt, cbWaiting, cbWhyNot, guarded } from '../../game/cabo';
import { cbVal, rankOf, suitOf } from '../../game/cards';
import { CB_KAMI, CB_PENALTY, CB_RESET_AT, CB_RESET_TO, CB_REVEAL_MS, CB_ROUNDS, SUIT_SYM } from '../../game/constants';
import type { Action, CaboResult, Card, CbSlotView, CbView, LogEntry, Player, View } from '../../game/types';
import { App } from '../app';
import { cardHTML, cardName } from '../cards';
import { esc, num } from '../dom';
import { nameOf, onlyBotsPlaying, pById, turnId } from '../helpers';
import { unreachable } from '../../game/games';
import { taunt } from '../taunts';
import { reignHTML } from './marks';
import { botsOnlyHTML, type Sheet, type SheetRow } from './result';
import { CB_POWER } from '../../content/texts/common';
import { offlineWait, offline, playFor, STATUS } from '../../content/texts/status';
import {
  CB_STATUS,
  CB_UI,
  cbHeld,
  cbLastSub,
  cbOtherDeck,
  cbOtherPile,
  cbOtherPower,
} from '../../content/texts/status-cb';
import { TABLE } from '../../content/texts/table';
import { CB_TABLE } from '../../content/texts/table-cb';
import { ceremonyOn } from '../ceremony';
import { emit } from '../feedback';
import { frameOpen } from '../frame-pause';
import { endMain, turnMain, waitSub, type Status } from '../status';
import { twoLabel } from '../table/bar';
import { whyText } from '../table/hand';
import { deckCards } from '../table/pile';
import { numHTML, valueHTML } from '../table/seat';
import type { NewTable } from '../table/spec';
import type {
  BarButton,
  BarModel,
  BtnIntent,
  CenterModel,
  MeModel,
  MeOut,
  MeState,
  SeatModel,
  SeatState,
  TagModel,
} from '../table/types';
import { sign } from '../sign';

/**
 * Kino (2.10): src/ui/cabo/kino.ts lädt beim ersten Cabo-Tisch nach und hängt sich hier ein (Zählshow, Spur nach
 * Blindtausch, große Spionagekarte, letzte Runde). Ohne Kino zeichnet der Tisch wie bisher.
 */
export const CBK: {
  /** Platz verdeckt zeichnen (Zählshow) oder mit Zusatzklassen */
  slot?: (v: View, owner: string, id: number) => { hide?: boolean; cls?: string } | null;
  seat?: (v: View, p: Player, m: SeatModel) => void;
  me?: (v: View, m: MeModel) => void;
  actor?: (v: View) => string | null;
  /** Lief für diese Runde die Zählshow? Dann urteilt das Blatt nicht noch einmal */
  played?: (v: View) => boolean;
  after?: (v: View) => void;
  /** Startet die Zählshow zu `cbround`, false ohne Show (Vorspulen) */
  show?: (v: View, e: Extract<LogEntry, { k: 'cbround' }>, kami: () => void) => boolean;
  /** Restdauer der Zählshow in ms */
  left?: () => number;
  /** Zählshow überspringen wie ein Tipp auf den Web-Tisch */
  skip?: () => void;
  /** Punkte eines Platzes, wie die Zählshow sie gerade zeigt, null ohne Show */
  pts?: (v: View, p: Player) => number | null;
  /** Daneben fremd geschnappt: Diese Karte sehen gerade alle (Flug in ../cabo/flights.ts, Szene der App) */
  glimpse?: { owner: string; id: number; c: Card; at: number; until: number };
  trail?: (v: View, e: Extract<LogEntry, { k: 'cbblind' }>) => void;
  reveal?: (v: View) => void;
  /** Nach Doppeltausch oder Schnappen gleiten die übrigen Plätze von `was` (Besitzer:Platz) an ihre Stelle */
  slide?: (pid: string, was: Map<string, DOMRect>, skip?: number) => void;
} = {};

/** `king` wählt zwei Karten zum Ansehen, `kingdo` entscheidet danach über den Tausch (Hausregel schwarzer König) */
export type CbRole =
  'look' | 'looked' | 'draw' | 'hold' | 'ownpeek' | 'spy' | 'blind' | 'king' | 'kingdo' | 'wait' | 'none';

/**
 * Eine Cabo-Karte im Satz, der Name vor dem Wert: „eine Dame“ und „, 12“. Bei Zahlenkarten ist der Name schon
 * der Wert, dort gibt es keinen Nachsatz.
 */
function cbCardWords(v: View, c: Card, def: boolean): { name: string; val: string } {
  const w = CB_UI.card(rankOf(c), suitOf(c) === 'H' || suitOf(c) === 'D', def);
  return { name: w.name, val: w.face ? ` (${CB_TABLE.points(cbValAt(v, c))})` : '' };
}

/** Eigene Reihe, wenn ich diese Runde mitspiele. */
export function cbMine(v: View): CbSlotView[] | null {
  return v.cb?.P[App.me] ?? null;
}

/** Was ich gerade tun kann. */
export function cbRole(v: View): CbRole {
  const C = v.cb;
  if (!C || !C.P[App.me]) return 'none';
  if (v.phase === 'peek') return pById(v, App.me)?.ready ? 'looked' : 'look';
  if (v.phase !== 'play') return 'none';
  if (turnId(v) !== App.me) return 'wait';
  if (C.power?.by === App.me) {
    const k = C.power.kind;
    return k === 'peek' ? 'ownpeek' : k === 'spy' ? 'spy' : k === 'swap' ? 'blind' : C.power.look ? 'kingdo' : 'king';
  }
  if (C.hold?.by === App.me) return 'hold';
  return 'draw';
}

/**
 * Darf ich gerade schnappen? Nur mit Schalter, während der Runde und wenn ich nicht gerade selbst ziehe. Ohne eigene
 * Karten nur noch fremde (Hausregel), dann ohne Abgabe.
 */
export function cbCanSnap(v: View): boolean {
  const C = v.cb;
  const role = cbRole(v);
  const mine = cbMine(v);
  return (
    !!v.rules.cb?.snap &&
    !guarded(v, App.me) &&
    !!C?.pile.length &&
    !!mine &&
    (mine.length > 0 || !!v.rules.cb.steal) &&
    (role === 'wait' || role === 'draw')
  );
}

/** Schnapp-Modus mit der Hausregel „fremde Karten schnappen“: Dann sind auch fremde Karten wählbar. */
export function cbStealing(v: View): boolean {
  return App.cs.snap && !!v.rules.cb?.steal && cbCanSnap(v);
}

/** Reagieren fremde Karten gerade auf einen Tipp? */
export function cbOppTap(v: View): boolean {
  const role = cbRole(v);
  return role === 'spy' || role === 'blind' || role === 'king' || cbStealing(v);
}

/** Eigene Karten: wählbar (`pick`, leuchtet) oder nur antippbar (`tap`), dann nennt die Karte ihren Grund (cbProbe) */
export function cbMineTap(v: View): { pick: boolean; tap: boolean } {
  const role = cbRole(v);
  const pick =
    role === 'look' ||
    role === 'hold' ||
    role === 'ownpeek' ||
    role === 'blind' ||
    role === 'king' ||
    (App.cs.snap && cbCanSnap(v));
  return { pick, tap: pick || ((v.phase === 'play' || v.phase === 'peek') && role !== 'looked') };
}

/**
 * Zug, an dem eine fremde Karte ihren Grund prüft, solange die Person, die gerufen hat, geschützt ist (Hausregel
 * „Rufer geschützt“). Sonst null, dann ist die Karte wählbar. Er geht nie raus.
 */
export function cbOppProbe(v: View, to: string, oid: number): Action | null {
  if (!v.rules.cb?.guard || v.cb?.cabo !== to) return null;
  const role = cbRole(v);
  if (role === 'blind') return { type: 'cbblind', id: -1, to, oid };
  if (role === 'king') return { type: 'cbking', id: -1, to, oid };
  return cbStealing(v) ? { type: 'cbsnap', id: oid, to } : null;
}

/**
 * Lassen sich eigene Plätze einzeln ziehen? Wie cbCanDrag in src/game/drop/cabo.ts, ohne die Regeln ins Einstiegsstück
 * zu holen. drop-cabo.test.ts prüft, dass beide gleich bleiben.
 */
export function cbSlotsDrag(v: View): boolean {
  const role = cbRole(v);
  return role === 'hold' || role === 'blind' || cbCanSnap(v);
}

/** Knöpfe am eigenen Platz, Stapel und Ablage */
export type CbBtn =
  'cbdeck' | 'cbpile' | 'cbcabo' | 'cbswap' | 'cbdiscard' | 'cbblind' | 'cbking' | 'cbtrade' | 'cbskip' | 'cbsnapmode';

/** Beim Blindtausch oder König steht beides fest: eine eigene und eine fremde, mit `cb.among` auch zwei fremde */
const cbPaired = (): boolean => !!App.cs.opp && (App.cs.ids.length === 1 || !!App.cs.opp2);

/** Vier Runden (Zusatzregel): so viele Runden hat die Partie, sonst undefined */
const roundsOf = (v: View): number | undefined => (v.rules.cb?.rounds ? CB_ROUNDS : undefined);

/** Zug hinter einem Knopf, Stapel oder der Ablage, für den Tipp und für den Grund am gesperrten Knopf. */
export function cbBtnAct(kind: CbBtn): Action | null {
  const o = App.cs.opp;
  const o2 = App.cs.opp2;
  switch (kind) {
    case 'cbdeck':
      return { type: 'cbdraw', from: 'deck' };
    case 'cbpile':
      return { type: 'cbdraw', from: 'pile' };
    case 'cbcabo':
      return { type: 'cbcabo' };
    case 'cbswap':
      return { type: 'cbswap', ids: App.cs.ids.slice() };
    case 'cbdiscard':
      return { type: 'cbdiscard' };
    case 'cbblind':
      if (o && o2) return { type: 'cbblind', from: o.to, id: o.id, to: o2.to, oid: o2.id };
      return { type: 'cbblind', id: App.cs.ids[0] ?? -1, to: o?.to ?? '', oid: o?.id ?? -1 };
    case 'cbking':
      return { type: 'cbking', id: App.cs.ids[0] ?? -1, to: o?.to ?? '', oid: o?.id ?? -1 };
    case 'cbtrade':
      return { type: 'cbtrade' };
    // Ohne eigenen Zug dahinter, cbButton in src/ui/cabo/input.ts erledigt sie
    case 'cbskip':
    case 'cbsnapmode':
      return null;
    default:
      return unreachable(kind);
  }
}

/**
 * Zug, an dem eine eigene, gerade nicht wählbare Karte ihren Grund prüft (cbWhyNot). Er geht nie raus, er liefert
 * nur den Code für den Tipp und den Vorleser.
 */
export function cbProbe(v: View, id: number): Action | null {
  switch (cbRole(v)) {
    case 'draw':
    case 'wait':
      // Nach dem eigenen Ruf fehlt der Knopf „Schnappen“, die Karte sagt warum
      if (v.rules.cb?.snap && guarded(v, App.me)) return { type: 'cbsnap', id };
      return { type: 'cbswap', ids: [id] };
    case 'spy':
      return { type: 'cbspy', to: App.me, id };
    default:
      return null;
  }
}

/** Karte, die ich gerade kurz sehen darf, sonst null. */
export function cbSeen(owner: string, slot: number): Card | null {
  const S = App.cbShow;
  if (Date.now() >= S.until) return null;
  return S.items.find((x) => x.owner === owner && x.slot === slot)?.c ?? null;
}

/**
 * Punkte, die gerade angezeigt werden. Bis zur Krönung steht noch der Stand vor der letzten Runde da, sonst verriete
 * der kleinste Wert den neuen Cabo-König schon vorher.
 */
export function cbShownPoints(v: View, p: Player): number {
  const r = caboResult(v);
  if (!App.zerHide || v.phase !== 'over' || !r || !(p.id in r.scores)) return num(p.cbp);
  const before = r.resets.includes(p.id) ? CB_RESET_AT : num(r.totals[p.id]);
  // Mit der Hausregel −1 kann der Stand auch unter 0 liegen
  return before - num(r.scores[p.id]);
}

/** Wie stark sich Karten überlappen, damit `n` Karten in den Platz für `room` Karten passen. */
const overlap = (n: number, room: number): number => (n <= room ? 0 : (room - 1) / (n - 1) - 1);

/**
 * Wertmarke unter offenen Karten. Die Zahl zeichnet CSS aus `data-v`, den Wert nennt schon der Name der Karte, und als
 * Text stünde sie in Ablage und Plätzen zwischen den Wörtern ihres Namens (WCAG 2.5.3).
 */
const valBadge = (v: View, c: Card): string => {
  const n = cbValAt(v, c);
  return `<span class="cbv${n <= 0 ? ' zero' : ''}" data-v="${CB_TABLE.val(n)}"></span>`;
};

/**
 * Eine Karte ohne eigene Rolle, die Rolle trägt der Platz drumherum. Offen nennt sie ihren Wert („Pik 7, 7 Punkte“).
 * `dd` sind Quelle und Ziel fürs Ziehen (src/ui/cabo/drag.ts).
 */
const card = (
  c: Card | null | undefined,
  cls = '',
  mute = false,
  dd: { drag?: 'pile' | 'hold' | 'deck' | false; drop?: 'pile' | 'hold' } = {},
  v?: View,
): string =>
  cardHTML(c ?? null, {
    key: '',
    cls,
    mute,
    value: c ? (v ? cbValAt(v, c) : cbVal(c)) : undefined,
    drag: dd.drag || undefined,
    drop: dd.drop,
  });

/** Leeres Feld in der Mitte, als Ziel fürs Ziehen */
const emptySlot = (text: string, drop?: 'pile' | 'hold', cls = ''): string =>
  `<div class="emptyslot${cls}"${drop ? ` data-drop="${drop}"` : ''}>${text}</div>`;

interface SlotOpts {
  act?: string;
  sel?: boolean;
  /** Leuchtet als wählbar. Ohne Angabe jede Karte mit `act`, sonst bleibt sie antippbar und nennt ihren Grund */
  pick?: boolean;
  /** Name für den Vorleser, etwa „Deine 2. Karte“ */
  name?: string;
  /** Zug, an dem eine antippbare, aber nicht wählbare Karte ihren Grund prüft (cbProbe), geht nie raus */
  probe?: Action | null;
  /** Eigener Platz, der sich gerade ziehen lässt (Regeln in src/game/drop/cabo.ts) */
  drag?: boolean;
}

/**
 * Ein Platz: verdeckt, offen für alle, oder nur für mich gerade kurz zu sehen. Der Platz bleibt eine Hülle um die
 * Karte (`.cbslot > .card`), damit Legacy gleich aussieht. Antippbar ist er ein Knopf mit Namen und Fokus-Schlüssel.
 */
function slotHTML(v: View, owner: string, s: CbSlotView, o: SlotOpts = {}): string {
  const k = CBK.slot?.(v, owner, s.id);
  const seen = s.c || k?.hide ? null : cbSeen(owner, s.id);
  const c = k?.hide ? null : (s.c ?? seen);
  const pick = o.pick ?? !!o.act;
  const cls = ['cbslot', s.up && 'up', seen && 'seen', o.sel && 'sel', pick && 'pick', k?.cls]
    .filter(Boolean)
    .join(' ');
  // Der Balken, der die Restzeit zeigt, läuft beim Neuzeichnen an derselben Stelle weiter
  const left = seen ? Math.max(0, App.cbShow.until - Date.now()) : 0;
  const style = seen
    ? ` style="--cbms:${CB_REVEAL_MS}ms; --cbgone:${Math.round((CB_REVEAL_MS - left) / 50) * 50}ms"`
    : '';
  // Gesperrt mit Grund wie in allen Spielen (aria-disabled), ausgegraut wird sie dabei nicht, nur nicht hervorgehoben
  const why = o.act && !pick && o.probe ? whyText(cbWhyNot(v, App.me, o.probe)) : null;
  // Offen in der Reihe (von der Ablage, daneben gegriffen): ein Zeichen, damit es nicht wie kurz angesehen wirkt
  const open = s.up && (v.phase === 'play' || v.phase === 'peek');
  const name = `${o.name ?? ''}${c ? `: ${cardName(c)}${TABLE.points(cbValAt(v, c))}` : CB_TABLE.hidden}${open ? CB_TABLE.openSay : ''}`;
  const attrs = o.act
    ? ` data-act="${o.act}" data-fk="cb:${esc(owner)}:${num(s.id)}" role="button" tabindex="0"` +
      ` aria-pressed="${!!o.sel}" aria-label="${esc(name)}"` +
      (why ? ` aria-disabled="true" aria-description="${esc(why)}"` : '')
    : '';
  // Jeder Platz ist Ziel fürs Ziehen, eigene sind dazu Quelle, wenn gerade etwas mit ihnen geht
  const dd = ` data-o="${esc(owner)}" data-drop="slot"${o.drag ? ' data-drag="slot"' : ''}`;
  return (
    `<div class="${cls}" data-sid="${num(s.id)}"${dd}${attrs}${style}>` +
    card(c, App.anim.deal ? 'deal' : '', false, {}, v) +
    (c ? valBadge(v, c) : '') +
    (seen ? '<span class="cbeye" aria-hidden="true">👁️</span>' : '') +
    (open ? `<span class="cbup" aria-hidden="true">${CB_TABLE.open}</span>` : '') +
    '</div>'
  );
}

/** Etikett an der Kachel: schaut, ist dran, überlegt, Cabo!, noch einmal, +n, Platz oder Cabo-König */
function cbTag(v: View, C: CbView, p: Player, waiting: string[]): TagModel | null {
  const r = caboResult(v);
  const turn = (text: string): TagModel => ({ text, kind: 'turn', cls: 'turn', think: true });
  const plain = (text: string): TagModel => ({ text, kind: 'plain' });
  if (v.phase === 'over') {
    // Bis zur Krönung keine Plätze, auch Platz 2 und 3 verrieten den König
    if (App.zerHide) return null;
    if (v.winner === p.id) return { text: CB_TABLE.tag.king, sign: '👑', kind: 'king', cls: 'king' };
    return p.place ? plain(TABLE.tag.place(num(p.place))) : null;
  }
  if (v.phase === 'end' && r && p.id in r.scores) return plain(signed(num(r.scores[p.id])));
  const T = CB_TABLE.tag;
  if (v.phase === 'peek') return p.ready ? { text: TABLE.tag.ready, kind: 'done', cls: 'done' } : turn(T.look);
  if (C.cabo === p.id) return { text: T.call, kind: 'call', cls: 'cabo' };
  // Letzte Runde: wer noch darf, trägt „letzter Zug“, danach abgehakt
  if (!waiting.includes(p.id)) {
    if (!C.cabo || !C.P[p.id]) return null;
    return C.left.includes(p.id) ? plain(T.again) : { text: T.lastDone, kind: 'done', cls: 'done' };
  }
  const pk = C.power?.by === p.id ? C.power.kind : null;
  // Mit dem schwarzen König schaut man erst und überlegt dann
  if (pk)
    return turn(pk === 'spy' ? T.spy : pk === 'swap' ? T.blind : pk === 'king' && C.power?.look ? T.hold : T.look);
  return turn(C.hold?.by === p.id ? T.hold : TABLE.tag.turn);
}

/** Wer gerade gefragt ist, nur während Ansehen und Runde */
const waitingOf = (v: View): string[] => (v.phase === 'play' || v.phase === 'peek' ? cbWaiting(v) : []);

/**
 * Gegnerkachel: Reihe samt gezogener Karte über ihr (verdeckt, außer sie kam von der Ablage), Name, KI-Zeichen, die
 * Krone als Eckaufkleber und die Punkte dieser Partie als Wert auf der Unterkante. Bis zur Krönung zeigt der Wert den
 * Stand vor der letzten Runde (cbShownPoints), Krone und Etikett bleiben leer.
 */
function cbSeat(v: View, p: Player): SeatModel | null {
  const C = v.cb;
  if (!C) return null;
  const row = C.P[p.id];
  const role = cbRole(v);
  const act = cbOppTap(v) ? 'cbo' : '';
  const waiting = waitingOf(v);
  // Mit dem schwarzen König bleiben beide angesehenen Plätze markiert, bis entschieden ist
  const look = role === 'kingdo' ? C.power?.look : undefined;
  const slots = row
    ? row
        .map((s, i) => {
          const probe = act ? cbOppProbe(v, p.id, s.id) : null;
          return slotHTML(v, p.id, s, {
            act,
            pick: !!act && !probe,
            probe,
            sel:
              [App.cs.opp, App.cs.opp2].some((o) => o?.to === p.id && o.id === s.id) ||
              (look?.to === p.id && look.oid === s.id),
            name: CB_TABLE.theirs(i, p.name),
          });
        })
        .join('')
    : `<div class="tnone">${CB_TABLE.later}</div>`;
  const held =
    C.hold?.by === p.id ? `<div class="cbheld" title="${CB_TABLE.held}">${card(C.hold.c, '', false, {}, v)}</div>` : '';
  const called = C.cabo === p.id && v.phase === 'play';
  const st: SeatState[] = [];
  if (waiting.includes(p.id)) st.push('turn');
  if (!p.online) st.push('offline');
  if (act) st.push('target');
  if (called) st.push('called');
  const tag = cbTag(v, C, p, waiting);
  const pts = cbShownPoints(v, p);
  const marks = reignHTML(v, p.id);
  // Ab 15 Punkten vor dem Ziel ein Tinten-Sticker, kein Rot (gefuehl.md P26)
  const rest = num(v.rules.cb?.target ?? 100) - pts;
  const near =
    !roundsOf(v) && v.phase !== 'over' && rest > 0 && rest <= 15
      ? `<span class="cbrest">${CB_TABLE.rest(rest)}</span>`
      : '';
  const m: SeatModel = {
    id: p.id,
    name: p.name,
    marks,
    bot: !!p.bot,
    value: valueHTML({ k: 'points', html: CB_TABLE.points(pts) + near, title: CB_TABLE.points(pts) }),
    count: '',
    tag,
    body:
      `<div class="cbrow${row && row.length > 4 ? ' many' : ''}" style="--ov:${overlap(row?.length ?? 0, 4.2).toFixed(3)}">` +
      `${slots}${held}</div>`,
    st,
    aim: v.players.some((q) => q.id === App.me),
    cls: ['sh', 'cb', ...(act ? ['aimable'] : []), ...(called ? ['called'] : [])],
    // reignHTML ist bis zur Krönung leer, das Etikett ebenso. „Cabo gerufen“ statt des Etiketts mit 📣
    say: CB_TABLE.seat({ bot: !!p.bot, crown: !!marks, points: pts, called, tag: called ? '' : (tag?.text ?? '') }),
  };
  CBK.seat?.(v, p, m);
  return m;
}

/** Stapel wie deckCards, aber jeder Rücken ist Quelle fürs Ziehen, wenn ich ziehen darf */
function deckBacks(n: number): string {
  const back = card(null, '', false, { drag: 'deck' });
  return back + (n > 1 ? back : '') + (n > 2 ? back : '');
}

/** Tischmitte: Stapel, gezogene Karte, Ablage und darüber, was gerade los ist. */
function cbCenter(v: View): CenterModel | null {
  const C = v.cb;
  if (!C) return null;
  const role = cbRole(v);
  const dn = num(C.deck);
  const play = v.phase === 'play';
  const deckAct = role === 'draw' && dn > 0;
  const top = C.pile[C.pile.length - 1];
  const under = C.pile[C.pile.length - 2];
  const canPile = role === 'draw' && !!top && !!cbMine(v)?.length;
  const pileAct = canPile
    ? 'cbpile'
    : role === 'hold' && (C.hold?.from === 'deck' || !cbMine(v)?.length)
      ? 'cbdiscard'
      : '';
  // Stapel und Ablage bleiben während der Runde antippbar und nennen sonst ihren Grund, leuchten aber nur, wenn es geht
  const live = play && !!cbMine(v);
  const pileTap = pileAct || (live ? (role === 'hold' ? 'cbdiscard' : 'cbpile') : '');
  const pile = top
    ? // Untere Karte ohne sichtbaren Text, sonst stünde ihr Wert im Knopf „Von der Ablage nehmen“ (WCAG 2.5.3)
      (under ? card(under, 'under', true, {}, v) : '') +
      card(top, App.anim.pilePop ? 'pop' : '', false, { drag: canPile && 'pile', drop: 'pile' }, v) +
      valBadge(v, top)
    : emptySlot(TABLE.empty, 'pile');
  // Die Namen von Stapel und Ablage enthalten, was sichtbar darauf steht (WCAG 2.5.3)
  const pileSay = top ? `, ${cardName(top)}${TABLE.points(cbValAt(v, top))}` : `, ${TABLE.empty}`;
  // Meine gezogene Karte liegt groß in der Mitte, fremde schweben über der Reihe der Person
  const mineHeld = C.hold?.by === App.me && C.hold.c;
  let hold = emptySlot(CB_UI.drawn, 'hold');
  let holdCnt = '';
  if (mineHeld && C.hold?.c) {
    hold = card(C.hold.c, 'held', false, { drag: role === 'hold' && 'hold', drop: 'hold' }, v) + valBadge(v, C.hold.c);
    const pw = C.hold.from === 'deck' ? cbPower(C.hold.c, v.rules.cb) : null;
    // Am Handy bleibt nur das Zeichen der Fähigkeit, wie im Knopf „Ablegen 🔀“
    holdCnt = pw ? CB_UI.yourCardPow(CB_POWER[pw].sign, CB_POWER[pw].name) : CB_UI.yourCard;
  } else if (C.power) {
    // Die Karte liegt schon auf der Ablage, hier steht nur, was sie gerade erlaubt
    hold = emptySlot(CB_POWER[C.power.kind].sign, undefined, ' cbpow');
    // Nach dem Ansehen mit dem König liegen beide Karten groß darüber, die Knöpfe sagen den Rest
    if (C.power.by === App.me && !C.power.look) holdCnt = CB_POWER[C.power.kind].name;
  }
  const of = roundsOf(v);
  let cap = of ? CB_UI.round(num(v.round), of) : CB_UI.capRound(num(v.round), num(v.rules.cb?.target ?? 100));
  if (C.cabo && play) {
    const n = C.left.length;
    // Kurz halten, wer gerufen hat, steht schon an der Kachel
    cap = CB_UI.capCalled(n);
  } else if (play && dn <= 5) cap = CB_UI.capDeck(dn);
  else if (v.phase === 'peek') cap = CB_UI.capPeek(num(v.round), of);
  return {
    cap,
    label: CB_TABLE.center(cap),
    stacks: [
      {
        k: 'deck',
        cls: 'deck cbdeck',
        title: CB_UI.deck,
        body:
          (deckAct ? deckBacks(dn) : deckCards(dn)) +
          (dn ? numHTML(dn, { cls: 'pcount', title: CB_TABLE.deckCount }) : ''),
        can: deckAct,
        act: live || deckAct ? { act: 'cbdeck', label: CB_TABLE.deckSay(dn) } : undefined,
      },
      {
        k: 'hold',
        cls: `cbhold${mineHeld || C.power ? ' on' : ''}`,
        title: '',
        // Die Beschriftung trägt HTML (am Handy nur das Zeichen), deshalb im Körper statt in `cnt`
        body: hold + (holdCnt ? `<span class="cnt">${holdCnt}</span>` : ''),
      },
      {
        k: 'pile',
        cls: 'pile cbpile',
        title: CB_UI.pile,
        body: pile,
        can: !!pileAct,
        act: pileTap
          ? { act: pileTap, label: (pileTap === 'cbpile' ? CB_TABLE.pile : CB_TABLE.discard) + pileSay }
          : undefined,
      },
    ],
  };
}

/** Name im Nebensatz, ohne KI-Zeichen (das trägt nur die Hauptzeile) */
const plainName = (v: View, id: string | null): string => esc(nameOf(v, id));

/**
 * Status als Daten: was ich tun soll oder worauf wir warten. Ohne DOM, damit Vitest jede Phase prüfen kann.
 * renderTable liest daraus Vorlesetext und Knöpfe (src/ui/status.ts), die Anweisungen kommen als Kurzhinweis (cbHint).
 */
export function cbStatus(v: View): Status {
  const C = v.cb;
  if (!C) return { main: '', sub: '', tone: 'calm' };
  const role = cbRole(v);
  const n = App.cs.ids.length;
  const cur = turnId(v);
  const cards = !!cbMine(v)?.length;
  let st: Status = { main: '', sub: '', tone: 'calm' };
  let quick = '';
  switch (role) {
    case 'look':
      st = { main: `<em>${CB_STATUS.peek}</em>`, sub: n === 1 ? CB_STATUS.peekOne : CB_STATUS.peekSub, tone: 'turn' };
      break;
    case 'looked':
      st = { main: CB_STATUS.peek, sub: waitSub(v, cbWaiting(v)) || CB_STATUS.peekGo, tone: 'calm' };
      break;
    case 'draw': {
      const after = C.left.filter((id) => id !== App.me).length;
      st = C.cabo
        ? { main: `<em>${CB_STATUS.last}</em>`, sub: cbLastSub(after, cards), tone: 'knock' }
        : { main: `<em>${STATUS.myTurn}</em>`, sub: cards ? CB_STATUS.draw : CB_STATUS.drawNoCards, tone: 'turn' };
      break;
    }
    case 'hold': {
      const c = C.hold?.c;
      const fromPile = C.hold?.from === 'pile';
      const pw = !fromPile && c ? cbPower(c, v.rules.cb) : null;
      const sub =
        n > 1
          ? CB_STATUS.holdMany(n)
          : fromPile
            ? v.rules.cb?.open === false
              ? CB_STATUS.holdPileHidden
              : CB_STATUS.holdPile
            : pw
              ? CB_STATUS.holdPower(CB_POWER[pw].may)
              : CB_STATUS.holdPlain;
      st = {
        main: `<em>${c ? cbHeld(cbCardWords(v, c, false).name, fromPile) : STATUS.myTurn}</em>`,
        sub,
        tone: 'turn',
      };
      break;
    }
    case 'ownpeek':
      st = { main: `<em>${CB_STATUS.ownpeek}</em>`, sub: CB_STATUS.ownpeekSub, tone: 'turn' };
      break;
    case 'spy':
      st = { main: `<em>${CB_STATUS.spy}</em>`, sub: CB_STATUS.spySub, tone: 'turn' };
      break;
    case 'blind':
      st = {
        main: `<em>${CB_STATUS.blind}</em>`,
        sub: cbPaired() ? CB_STATUS.blindReady : v.rules.cb?.among ? CB_STATUS.blindAmong : CB_STATUS.blindSub,
        tone: 'turn',
      };
      break;
    case 'king':
      st = {
        main: `<em>${CB_STATUS.king}</em>`,
        sub: n && App.cs.opp ? CB_STATUS.kingReady : CB_STATUS.kingSub,
        tone: 'turn',
      };
      break;
    // Ist eine der beiden Karten inzwischen weg, nennt der gesperrte Knopf „Tauschen“ den Grund
    case 'kingdo':
      st = { main: `<em>${CB_STATUS.kingDo}</em>`, sub: CB_STATUS.kingDoSub, tone: 'turn' };
      break;
    case 'wait': {
      let sub = '';
      if (C.power?.by === cur) sub = cbOtherPower(plainName(v, cur), CB_POWER[C.power.kind].may);
      else if (C.hold?.by === cur) {
        const cw = C.hold.from === 'pile' && C.hold.c ? cbCardWords(v, C.hold.c, true) : null;
        sub = cw ? cbOtherPile(plainName(v, cur), cw.name, cw.val) : cbOtherDeck(plainName(v, cur));
      } else if (C.cabo) sub = C.left.includes(App.me) ? CB_STATUS.again : CB_STATUS.noMore;
      st = { main: turnMain(v, cur), sub, tone: C.cabo ? 'knock' : 'calm' };
      break;
    }
    case 'none':
      if (v.phase === 'end' || v.phase === 'over') {
        const revealing = v.phase === 'over' && (!!App.zerHide || ceremonyOn());
        st = { main: endMain(v, revealing), sub: revealing ? CB_STATUS.overSub : '', tone: 'over' };
      } else if (v.phase === 'play' || v.phase === 'peek') {
        // Erst ab der nächsten Runde dabei: zusehen, bei reinen KI-Runden abkürzen
        st = {
          main: v.phase === 'play' ? turnMain(v, cur) : CB_STATUS.peek,
          sub: CB_STATUS.nextRound,
          tone: 'calm',
        };
        if (onlyBotsPlaying(v)) quick = botsOnlyHTML(v, true);
      }
      break;
  }
  if ((role === 'draw' || role === 'wait') && cbCanSnap(v) && App.cs.snap)
    st = { ...st, sub: App.cs.opp ? CB_STATUS.give : CB_STATUS.snap };
  // Wer gerade aufhält und offline ist. Wer selbst noch ansehen muss, liest erst seinen eigenen Hinweis
  const waiting = cbWaiting(v);
  const off = v.players.find((p) => waiting.includes(p.id) && !p.online && !p.bot && p.id !== App.me);
  if ((v.phase === 'play' || v.phase === 'peek') && off && role !== 'look') {
    const nm = esc(off.name);
    st = { ...st, off: off.id };
    if (App.role === 'host' && !quick) {
      st = { ...st, main: offline(`<b>${nm}</b>`) };
      quick = `<button class="btn ghost small" data-act="skip"><span class="qlbl">${playFor(nm, v.rules.turnSecs)}</span></button>`;
    } else st = { ...st, sub: offlineWait(nm, v.rules.turnSecs) };
  }
  return quick ? { ...st, quick } : st;
}

/**
 * Knöpfe am eigenen Platz. Sie stehen je Rolle immer an derselben Stelle und werden nur gesperrt (aria-disabled mit
 * Grund aus cbWhyNot), damit nicht plötzlich ein anderer Knopf unter dem Finger liegt. Ändert sich die Zeile, sind
 * Tipps kurz gesperrt (barGuard in src/ui/cabo/input.ts).
 */
function cbBar(v: View, C: CbView): BarModel {
  const role = cbRole(v);
  const n = App.cs.ids.length;
  const b = (act: CbBtn, intent: BtnIntent, cls: string, label: string, ok: boolean): BarButton => {
    const a = ok ? null : cbBtnAct(act);
    return { act, intent, cls, label, ok, why: a && cbWhyNot(v, App.me, a) };
  };
  const btns: BarButton[] = [];
  switch (role) {
    // Der häufigste Zug rechts unter dem Daumen, der teure Ruf links (wie in den anderen Spielen, User 28.11.2026)
    case 'draw':
      btns.push(b('cbcabo', 'call', 'wood cabo', CB_UI.btn.call, !C.cabo));
      btns.push(
        b(
          'cbpile',
          'alt',
          'ghost',
          twoLabel(CB_UI.btn.pile.long, CB_UI.btn.pile.short),
          C.pile.length > 0 && !!cbMine(v)?.length,
        ),
      );
      btns.push(b('cbdeck', 'go', 'primary', twoLabel(CB_UI.btn.deck.long, CB_UI.btn.deck.short), C.deck > 0));
      break;
    case 'hold': {
      const fromDeck = C.hold?.from === 'deck';
      const pw = fromDeck && C.hold?.c ? cbPower(C.hold.c, v.rules.cb) : null;
      // Die Breite für „9 eintauschen“ ist reserviert, dann wächst der Knopf beim Wählen nicht und bricht nie um
      const swap = CB_UI.swap(n);
      // Am Handy reicht das Zeichen der Fähigkeit, sonst bricht „Eintauschen“ daneben um
      const dp = pw ? CB_UI.btn.discardPow(CB_POWER[pw].name, CB_POWER[pw].sign) : null;
      const discard = dp ? twoLabel(dp.long, dp.short) : CB_UI.btn.discard;
      btns.push(b('cbdiscard', 'alt', 'ghost', discard, fromDeck || !cbMine(v)?.length));
      btns.push(b('cbswap', 'go', 'primary', `<span class="cbres">${swap}</span>`, n > 0));
      break;
    }
    case 'ownpeek':
    case 'spy':
      btns.push(b('cbskip', 'alt', 'ghost', CB_UI.btn.skip, true));
      break;
    // Schwarzer König auf denselben Plätzen wie der Blindtausch: links weglassen, rechts weiter
    case 'blind':
    case 'king': {
      const ok = cbPaired();
      btns.push(b('cbskip', 'alt', 'ghost', CB_UI.btn.skip, true));
      btns.push(
        role === 'king'
          ? b('cbking', 'go', 'primary', CB_UI.btn.look, ok)
          : b('cbblind', 'go', 'primary', CB_UI.btn.blind, ok),
      );
      break;
    }
    case 'kingdo':
      btns.push(b('cbskip', 'alt', 'ghost', CB_UI.btn.keep, true));
      btns.push(b('cbtrade', 'go', 'primary', CB_UI.btn.trade, !cbWhyNot(v, App.me, { type: 'cbtrade' })));
      break;
    default:
      break;
  }
  if (cbCanSnap(v)) {
    const on = App.cs.snap;
    const label = on ? twoLabel(CB_UI.btn.unsnap, '✕') : twoLabel(CB_UI.btn.snap, '⚡');
    // Vorn, damit der Hauptzug auch mit Schnappen rechts unter dem Daumen bleibt
    btns.unshift({ ...b('cbsnapmode', 'toggle', `${on ? 'primary' : 'ghost'} snapb`, label, true), on });
  }
  return { btns };
}

/** Eigener Platz: Kopf mit Punkten, die eigene Reihe und Knöpfe. Wer diese Runde nicht mitspielt, bekommt einen Satz. */
function cbMe(v: View): MeModel | MeOut | null {
  const C = v.cb;
  if (!C) return null;
  const me = pById(v, App.me);
  const row = cbMine(v);
  if (!me || !row) return { out: CB_TABLE.out, cls: ['shme', 'cbme'] };
  const role = cbRole(v);
  const snap = App.cs.snap && cbCanSnap(v);
  const { pick: pickable, tap: tappable } = cbMineTap(v);
  const sel = new Set(App.cs.ids);
  const look = role === 'kingdo' ? C.power?.look : undefined;
  if (look) sel.add(look.id);
  const r = caboResult(v);
  const score =
    v.phase === 'end' && r && App.me in r.scores ? `<span class="tag">${signed(num(r.scores[App.me]))}</span>` : '';
  const called = C.cabo === App.me && v.phase === 'play';
  const turn = v.phase === 'play' && cbWaiting(v).includes(App.me);
  const st: MeState[] = [];
  if (turn) st.push('turn');
  if (role === 'look') st.push('looking');
  if (snap) st.push('snapping');
  const n = cbShownPoints(v, me);
  const canDragSlot = cbSlotsDrag(v);
  const slots = row.map((s, i) =>
    slotHTML(v, App.me, s, {
      act: tappable ? 'cbm' : '',
      pick: pickable,
      sel: sel.has(s.id),
      name: CB_TABLE.mine(i),
      probe: pickable ? null : cbProbe(v, s.id),
      drag: canDragSlot,
    }),
  );
  const m: MeModel = {
    head: {
      marks: reignHTML(v, me.id),
      tags: (called ? `<span class="tag cabo">${CB_TABLE.tag.call}</span>` : '') + score,
      pill: `<span class="pill">${CB_TABLE.points(n)}</span>`,
    },
    rows:
      `<div class="cbrow mine${row.length > 4 ? ' many' : ''}${snap ? ' snapping' : ''}" role="group"` +
      ` aria-label="${CB_TABLE.row}" style="--ov:${overlap(row.length, 6).toFixed(3)}">${slots.join('')}</div>`,
    bar: cbBar(v, C),
    st,
    cls: ['shme', 'cbme'],
    say: CB_TABLE.me({ turn, called, points: n }),
  };
  CBK.me?.(v, m);
  return m;
}

export function caboResult(v: View): CaboResult | null {
  return v.result?.reason === 'cabo' ? v.result : null;
}

/**
 * Kernzahl jeder Zeile: am Rundenende die nachrechenbare Wertzeile und die Punkte der Runde, der Stand steht rechts.
 * Bei Kamikaze zählt die Summe der anderen nicht, ihre 50 erklärt
 * schon der Satz unter dem Titel. Am Partieende steht das Urteil der letzten Runde in der Zeile, denn der Kopf nennt
 * dann nur den König. Urteil und Rückfall auf 50 stecken in `.cbwhy`, damit sie am Handy unter den Namen rücken
 * (src/styles/cabo.css).
 */
function rowNote(v: View, r: CaboResult, id: string, over: boolean): string {
  const sum = num(r.sums[id]);
  const score = num(r.scores[id]);
  const plus = signed(score);
  const reset = r.resets.includes(id) ? `\u00a0· ${CB_UI.resetTo(CB_RESET_TO)}` : '';
  if (over) {
    if (reset) return `<span class="cbwhy">${CB_UI.exactReset(CB_RESET_TO)}</span>`;
    const why = r.kami === id ? CB_UI.kami : r.caller === id && r.ok === false ? CB_UI.callFail : '';
    return why ? `<span class="cbwhy">${why} · ${plus}</span>` : plus;
  }
  // Nachrechenbar: „13♠ · 12♥ · 0♦ = 25“, bei Kamikaze zählt die Summe der anderen nicht
  const vals = (r.hands[id] ?? [])
    .map(
      (c) =>
        `${CB_TABLE.val(cbValAt(v, c))}<small class="cs${suitOf(c) === 'H' || suitOf(c) === 'D' ? ' r' : ''}">${SUIT_SYM[suitOf(c)]}</small>`,
    )
    // Umbruch nur nach einem Punkt, nie vor „·“ oder zwischen „=“ und der Summe (Wertzeile neben dem Kartenfächer)
    .join('\u00a0· ');
  // Die Punkte der Runde nur, wenn sie von der Summe abweichen (Rufer, Strafe, Kamikaze)
  const line =
    !(r.kami && r.kami !== id) && vals ? `<span class="cbvl">${vals}\u00a0=\u00a0${CB_TABLE.val(sum)}</span>` : '';
  const note = line && score === sum ? `${line}${reset}` : `${line ? `${line}\u00a0· ` : ''}${plus}${reset}`;
  // Wer auf 50 zurückfällt, bekommt am Handy ebenfalls eine zweite Zeile
  return reset ? `<span class="cbwhy">${note}</span>` : note;
}

/** Punkte einer Runde mit Vorzeichen: „+12“ oder „−1“ (Hausregel roter König −1) */
const signed = (n: number): string => (n < 0 ? CB_TABLE.val(n) : `+${n}`);

/**
 * Kurzform der Kernzahl am Rundenende ohne Wertzeile, wenn ein langer Name sonst nicht ganz passt (fitRows in
 * src/ui/render/result.ts).
 */
function rowShort(r: CaboResult, id: string, over: boolean): string | undefined {
  const score = num(r.scores[id]);
  if (over || (r.kami && r.kami !== id)) return undefined;
  const reset = r.resets.includes(id) ? `\u00a0· ${CB_UI.resetTo(CB_RESET_TO)}` : '';
  return reset ? `<span class="cbwhy">${signed(score)}${reset}</span>` : signed(score);
}

/** Spruch passend zum Ende der Runde oder der Partie, aus meiner Sicht. */
function overlayTaunt(v: View, r: CaboResult): { text: string; good: boolean } {
  const seed = `c${v.games}.${v.round}`;
  const names = r.names ?? {};
  const nm = (id: string) => nameOf(v, id, names[id]);
  if (v.phase === 'over') {
    if (!r.winner) return { text: '', good: false };
    if (r.winner === App.me) return { text: taunt('cbKingSelf', null, seed), good: true };
    // Hat der König seine Krone verteidigt, klingt der Spruch anders
    const again = v.log.some((e) => e.k === 'cbend' && e.p === r.winner && e.again);
    return { text: taunt(again ? 'cbKingStays' : 'cbKingOther', { name: nm(r.winner) }, seed), good: false };
  }
  if (r.kami === App.me) return { text: taunt('cbKamiSelf', null, seed), good: true };
  if (r.kami) return { text: taunt('cbKamiOther', { name: nm(r.kami) }, seed), good: false };
  if (r.resets.includes(App.me)) return { text: taunt('cbResetSelf', null, seed), good: true };
  if (r.caller === App.me) {
    return r.ok
      ? { text: taunt('cbCaboOkSelf', null, seed), good: true }
      : { text: taunt('cbCaboFailSelf', null, seed), good: false };
  }
  if (r.caller && r.ok === false) return { text: taunt('cbCaboFailOther', { name: nm(r.caller) }, seed), good: false };
  return { text: '', good: false };
}

/**
 * Ergebnisblatt als Daten. Am Rundenende ist die Schlüsselzeile, wer Cabo rief (oder Kamikaze hatte), mit Karten,
 * am Partieende der neue Cabo-König ohne Karten. Alle Zeilen nach Stand, rechts die Gesamtpunkte. Sonst `null`.
 * `verdict`: Das Urteil auch nach der Zählshow nennen, denn ihren Stempel sieht nur der Web-Tisch.
 */
export function cbSheet(v: View, verdict = false): Sheet | null {
  const r = caboResult(v);
  if ((v.phase !== 'end' && v.phase !== 'over') || !r) return null;
  const names = r.names ?? {};
  const nm = (id: string) => esc(nameOf(v, id, names[id]));
  const over = v.phase === 'over';
  let icon = '🃏';
  let title: string;
  let lead: string;
  if (over) {
    const w = r.winner;
    icon = sign(w ? '👑' : '🤝');
    title = w ? CB_UI.kingTitle(nm(w), w === App.me) : CB_UI.tie;
    // Wer über die Grenze kam, zeigen die Punkte rechts. Bei acht Leuten kostet der Satz sonst zwei Zeilen
    lead = w ? '' : CB_UI.tieLead;
  } else if (!verdict && CBK.played?.(v)) {
    // Das Urteil kam schon in der Zählshow, das Blatt zeigt nur noch die Tabelle
    title = CB_UI.round(num(v.round), roundsOf(v));
    lead = '';
  } else if (r.kami) {
    icon = '💥';
    title = CB_UI.kamiTitle;
    lead = CB_UI.kamiLead(CB_KAMI);
  } else if (r.caller) {
    icon = r.ok ? '🎯' : '🙈';
    title = r.ok ? CB_UI.callOk : CB_UI.callFailTitle;
    // Kurz, bei acht Leuten und langen Namen zählt jede Zeile
    lead = r.ok
      ? CB_UI.okLead(nm(r.caller), r.caller === App.me)
      : CB_UI.failLead(nm(r.caller), r.caller === App.me, CB_PENALTY);
  } else {
    title = CB_UI.deckEmpty;
    lead = CB_UI.deckEmptyLead;
  }
  const key = over ? (r.winner ?? null) : (r.kami ?? r.caller ?? null);
  const order = Object.keys(r.totals).sort((a, b) => r.totals[a] - r.totals[b] || num(r.scores[a]) - num(r.scores[b]));
  const rows: SheetRow[] = order.map((id, i) => {
    const win = over && v.winner === id;
    const ok = !over && r.caller === id && r.ok;
    const fail = !over && r.caller === id && r.ok === false;
    return {
      id,
      // Nach der Runde steht oben, wer gerufen hat. Platzzahlen daneben kämen durcheinander, es gibt sie erst am Ende
      place: over ? num(pById(v, id)?.place) || i + 1 : null,
      name: nm(id),
      hat: win ? sign('👑') : r.kami === id ? '💥' : r.caller === id ? '📣' : undefined,
      core: rowNote(v, r, id, over),
      short: rowShort(r, id, over),
      val: CB_TABLE.val(num(r.totals[id])),
      // Am Rundenende zählen die Karten von Rufer oder Kamikaze, am Partieende nur noch die Punkte
      cards: over ? undefined : (r.hands[id] ?? []),
      tone: win || ok ? 'win' : fail ? 'lose' : undefined,
    };
  });
  const tt = overlayTaunt(v, r);
  return {
    icon,
    title,
    lead,
    key,
    taunt: tt.text ? tt : null,
    bets: '',
    rows,
    next: over ? 'game' : 'round',
    cls: 'cbsheet',
  };
}

/** Zuletzt gemeldete Lage und welche einmaligen Hinweise (je Partie) schon kamen */
const HINT = { key: '', once: new Set<string>() };

/**
 * Was ich in dieser Lage tun soll, als Kurzhinweis statt der früheren Statuszeile. Ziehen und gezogene Karte kommen
 * nur einmal je Partie, Fähigkeiten, letzter Zug und Schnappen bei jedem Wechsel. Ansehen erklärt schon die Ansage
 * zum Austeilen, Ziehen erklären die Knöpfe.
 */
export function cbHintText(v: View, C: CbView, role: CbRole, snap: boolean): string | null {
  const once = (k: string): boolean => {
    const id = `${v.games}:${k}`;
    if (HINT.once.has(id)) return false;
    HINT.once.add(id);
    return true;
  };
  if (snap) return App.cs.opp ? CB_STATUS.give : CB_STATUS.snap;
  switch (role) {
    case 'draw':
      return C.cabo
        ? `${CB_STATUS.last} ${cbLastSub(C.left.filter((id) => id !== App.me).length, !!cbMine(v)?.length)}`
        : null;
    case 'hold': {
      if (C.hold?.from === 'pile')
        return once('pile') ? (v.rules.cb?.open === false ? CB_TABLE.pileHidden : CB_TABLE.pileOpen) : null;
      const pw = C.hold?.c ? cbPower(C.hold.c, v.rules.cb) : null;
      return once('deck') ? (pw ? CB_STATUS.holdPower(CB_POWER[pw].may) : CB_STATUS.holdPlain) : null;
    }
    case 'ownpeek':
      return CB_STATUS.ownpeekSub;
    case 'spy':
      return CB_STATUS.spySub;
    case 'blind':
      return v.rules.cb?.among ? CB_STATUS.blindAmong : CB_STATUS.blindSub;
    case 'king':
      return CB_STATUS.kingSub;
    case 'kingdo':
      return CB_STATUS.kingDoSub;
    default:
      return null;
  }
}

/** Meldet einen Lagewechsel einmal (renderTable ruft das nach jedem Zeichnen der Plätze) */
function cbHint(v: View): void {
  const C = v.cb;
  const role = cbRole(v);
  const snap = App.cs.snap && cbCanSnap(v);
  const key =
    C && v.phase === 'play'
      ? `${v.games}:${num(v.round)}:${role}:${snap && (App.cs.opp ? 'give' : 1)}:${C.hold?.from ?? ''}`
      : '';
  if (key === HINT.key) return;
  HINT.key = key;
  const text = C && key ? cbHintText(v, C, role, snap) : null;
  // Rahmen der App offen (W11): kein Hinweis, auch nicht nachgeholt
  if (text && !frameOpen()) emit({ level: 'small' }, { text, now: true });
}

export const cbSpec: NewTable = {
  badge: false,
  actor: (v) => CBK.actor?.(v) ?? (v.phase === 'play' ? turnId(v) : null),
  seat: cbSeat,
  center: cbCenter,
  me: cbMe,
  status: cbStatus,
  sheet: (v) => cbSheet(v),
  drag: true,
  after: (v) => {
    cbHint(v);
    CBK.after?.(v);
  },
};
