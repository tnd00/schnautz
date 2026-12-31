/*
 * W78: Schnautz als Szene der Tischsprache v1. Gebaut wie ./shithead.ts aus der View und denselben Regeln wie der
 * Web-Tisch (szWhyNot, szDropOf, handValue, szSpec), nie aus dem DOM.
 *
 * Am Rundenende steht das Ergebnis sofort in der View, der Tisch deckt es aber erst reihum auf (src/ui/schnautz/kino.ts).
 * Was die Show von einem Platz schon zeigt, sagt `SZK.stage`: Bis dahin bleiben fremde Hände verdeckt, Leben und
 * Zustand die alten, das Ergebnisblatt fehlt. In der letzten Runde ist niemand als Sieger oder Verlierer markiert, bis
 * das Web beides enthüllt (App.zerHide, sceneEnd in src/ui/ceremony-kino.ts).
 */
import type { DragKey } from '../../game/drop';
import { szDropOf, szDropsFor } from '../../game/drop/schnautz';
import { reignOf } from '../../game/games';
import { rj } from '../../game/reject';
import { handValue, type SzMove, szWhyNot } from '../../game/schnautz';
import { SZ_SHOW } from '../../game/schnautz-show';
import type { Action, Card, HandValue, LogEntry, Player, SchnautzResult, Suit, View } from '../../game/types';
import { ctxOfView } from '../../content/texts';
import { dragLabel } from '../../content/texts/drag';
import { STATUS } from '../../content/texts/status';
import { SZ_SHEET, SZ_STATUS } from '../../content/texts/status-schnautz';
import { TABLE } from '../../content/texts/table';
import { SZ_TABLE } from '../../content/texts/table-sz';
import { TISCH_SZ } from '../../content/texts/tisch-sz';
import { SZ_UI } from '../../content/texts/ui-sz-sh';
import { doAct } from '../../net/dispatch';
import { App } from '../../ui/app';
import { cardName, fmtVal } from '../../ui/cards';
import { SZ_SINK_MS } from '../../ui/ceremony-plan';
import { num } from '../../ui/dom';
import { selCard } from '../../ui/events';
import { dealerId, myTurn, pById, schnautzResult } from '../../ui/helpers';
import { plaque, SZK, szFresh, szSpec } from '../../ui/render/schnautz';
import { sfx } from '../../ui/sound';
import { whoHTML } from '../../ui/status';
import type { BarButton, SeatModel, TagModel } from '../../ui/table/types';
import {
  barOf,
  type Built,
  card,
  dropKey,
  faceOf,
  type Hit,
  type J,
  type Kino,
  newBuilt,
  plain,
  sceneOf,
  seatOf,
  seatsOf,
  sheetOf,
  blattFrei,
  symOf,
  type TischGame,
  why,
} from './base';

type Row = 'hand' | 'mid';

/** Aufgedeckte Runde am Runden- und Partieende */
const resultOf = (v: View): SchnautzResult | null =>
  v.phase === 'end' || v.phase === 'over' ? schnautzResult(v) : null;

const rowOf = (v: View, row: Row): Card[] => {
  const h = row === 'mid' ? v.middle : v.hands[App.me];
  return Array.isArray(h) ? h : [];
};

/** Tipp auf eine eigene Handkarte oder eine Karte der Mitte: wählen oder loslassen (selCard) */
const tapCard =
  (row: Row, c: Card): Hit =>
  (v, t) => {
    const r = szWhyNot(v, App.me, 'swap');
    if (r) return t.fail(v, r);
    const i = rowOf(v, row).indexOf(c);
    if (i < 0) return t.fail(v, rj('any.cardGone'));
    selCard(row === 'hand' ? 'h' : 'm', i);
  };

const SOUND: Partial<Record<SzMove, Parameters<typeof sfx>[0]>> = {
  swap: 'swap',
  swapAll: 'swap',
  knock: 'knock',
  take: 'draw',
};

/** Knöpfe wie onAction in src/ui/events.ts */
const press =
  (act: string): Hit =>
  (v, t) => {
    const type = act as SzMove;
    const { h, m } = App.sel;
    const r = szWhyNot(v, App.me, type) ?? (type === 'swap' && (h == null || m == null) ? rj('any.pickCard') : null);
    if (r) return t.fail(v, r);
    t.mine(type);
    const s = SOUND[type];
    if (s) sfx(s);
    doAct((type === 'swap' ? { type, h, m } : { type }) as Action);
  };

/** Handkarte oder Karte der Mitte: am eigenen Zug wählbar und auf die andere Seite zu ziehen, sonst mit Grund */
function pickCard(v: View, b: Built, row: Row, c: Card, i: number): J {
  const id = `${row}:${i}`;
  if (v.phase !== 'choose' && v.phase !== 'play') return card(id, c, false);
  b.hits.set(id, tapCard(row, c));
  const r = szWhyNot(v, App.me, 'swap');
  if (r) return card(id, c, false, { tap: { ok: false, grund: why(v, r) } });
  const key: Extract<DragKey, { g: 'schnautz' }> = { g: 'schnautz', from: row, i };
  const ziele = szDropsFor(v, App.me, key).flatMap((dst) => {
    const d = szDropOf(v, App.me, key, dst);
    if (!d.ok || !('i' in dst)) return [];
    const nach = `${dst.z}:${dst.i}`;
    b.drops.set(dropKey(id, nach), { key, dst });
    return [{ id: nach, text: dragLabel(d.say, { card: (x) => cardName(x as Card), name: ctxOfView(v).name }) }];
  });
  return card(id, c, false, {
    tap: { ok: true, leuchten: true },
    ...((row === 'hand' ? App.sel.h : App.sel.m) === i ? { wahl: true } : {}),
    ziel: true,
    ...(ziele.length ? { ziehen: { ziele } } : {}),
  });
}

/** Q18: In welcher Farbe der Wert liegt, als Buchstabe wie in den Karten. Fehlt bei 30½, 31 und Feuer wie am Web-Tisch */
const farbe = (x: HandValue): { farbe?: Suit } => (x.kind === 'normal' && x.suit ? { farbe: x.suit } : {});

/** Handwert, bei gewählter Hand- und Mittelkarte mit dem Wert nach dem Tausch */
function worth(v: View, hand: Card[], mine: boolean): J | undefined {
  const x = handValue(hand, v.rules);
  if (x.kind === 'none') return undefined;
  const { h, m } = App.sel;
  let vorschau: J | undefined;
  if (mine && myTurn(v) && h != null && m != null) {
    const after = hand.slice();
    after[h] = v.middle[m];
    const w = handValue(after, v.rules);
    vorschau = { zahl: w.v, text: fmtVal(w.v), ...farbe(w) };
  }
  return {
    art: 'handwert',
    zahl: x.v,
    text: fmtVal(x.v),
    ...farbe(x),
    ...(x.v >= 30.5 ? { heiss: true } : {}),
    vorschau,
  };
}

type Stage = ReturnType<NonNullable<typeof SZK.stage>>;

/** Letzte Runde vor der Enthüllung. Die Show zählt mit, falls die Zeremonie nicht lädt */
const hidden = (v: View): boolean => v.phase === 'over' && (!!App.zerHide || !!SZK.left?.());

/** Etikett: im Spiel das des Web-Tischs, am Rundenende die Folge, sobald die Show sie zeigt, bis dahin ✊ am Klopfer */
function tagOf(v: View, p: Player, m: SeatModel, r: SchnautzResult | null, show: Stage): TagModel | null {
  if (!r) {
    // Am eigenen Platz sagen Rahmen und Knöpfe, dass man dran ist
    if (p.id !== App.me || m.tag?.kind === 'knock') return m.tag;
    return m.tag && dealerId(v) === App.me ? { text: SZ_TABLE.me.deal, kind: 'role' } : null;
  }
  if ((!show || show.done) && !hidden(v)) {
    // Zuerst blinkt 💔. Ob jemand schwimmt oder raus ist, steht erst da, wenn das Leben weggeflogen ist
    const wait = !!show && show.lives !== p && !!r.changes[p.id];
    const life = SZ_TABLE.plaque.life(Math.max(1, num(show?.lives.lives) - num(p.lives)));
    const t = wait ? { text: life.text, title: life.say, kind: 'loser' as const } : plaque(v, r, p.id);
    if (t) return t;
  }
  return r.reason === 'knock' && r.knocker === p.id ? { text: `✊ ${SZ_SHEET.knockedShort}`, kind: 'knock' } : null;
}

function seat(v: View, p: Player, b: Built): J {
  const mine = p.id === App.me;
  const r = resultOf(v);
  const show = SZK.stage?.(v, p) ?? null;
  const lives = show?.lives ?? p;
  const m = szSpec.seat(v, p);
  const tag = m && tagOf(v, p, m, r, show);
  // Alle Zeichen stehen in den Texten von Schnautz vorn, seatOf kennt nur die mit eigenem Symbol
  if (m) m.tag = tag && { ...tag, sign: tag.text.split(' ')[0] };
  const open = r?.hands[p.id];
  const own = v.hands[p.id];
  // Die eigene Hand liegt immer offen, eine fremde erst, wenn die Show bei ihr war
  const hand = mine ? (open ?? rowOf(v, 'hand')) : (!show || show.open) && open ? open : null;
  const n = hand?.length ?? open?.length ?? (typeof own === 'number' ? own : 0);
  const wert = hand ? worth(v, hand, mine) : undefined;
  const val = wert ? String(wert.text) : '';
  // Krone, `vorn` und `getroffen` verrieten vorher, wer übrig bleibt
  const hide = hidden(v);
  if (m && hide) m.st = m.st.filter((x) => x !== 'win' && x !== 'lose');
  const crown = !hide && reignOf(v)?.win === p.id;
  const text = SZ_TABLE.lives(lives);
  // „schwimmt jetzt“ und „ist raus“ sagen die Leben schon mit
  const told = tag?.kind === 'loser' && lives === p && (p.out || p.lives === 0);
  const say = { crown, lives: told ? '' : text, tag: tag?.title ?? tag?.text ?? '' };
  return seatOf(v, p, m, {
    zonen: n
      ? [
          {
            id: `${p.id}:hand`,
            art: 'hand',
            sag: mine ? SZ_TABLE.hand(n) : hand ? TISCH_SZ.open(val) : TISCH_SZ.closed(n),
            teile: (hand ?? []).map((c, i) =>
              mine ? pickCard(v, b, 'hand', c, i) : card(`${p.id}:hand:${i}`, c, false),
            ),
            anzahl: n,
            ...(wert ? { wert } : {}),
          },
        ]
      : [],
    wert: {
      art: 'leben',
      zahl: lives.out ? 0 : num(lives.lives),
      max: Math.max(num(v.rules.lives), num(lives.lives)),
      text,
      ...(!lives.out && lives.lives === 0 ? { symbol: 'boje' } : {}),
    },
    // Fremd passt die Hand nicht immer hin: verdeckt ihre Karten, aufgedeckt der Wert
    kurz: !mine && !!n && (val ? SZ_SHEET.handVal(val) : TISCH_SZ.closed(n)),
    hinweis: mine && p.out && !open && SZ_STATUS.out,
    late: hide,
    sag: mine
      ? SZ_TABLE.meSay({ ...say, turn: !r && !!m?.st.includes('turn'), val })
      : SZ_TABLE.seat({ ...say, bot: !!p.bot }),
  });
}

/** Nachziehstapel und die drei Karten der Mitte, beim Wählen des Gebers liegt dort das zweite Blatt verdeckt */
function middle(v: View, b: Built): J {
  const m = szSpec.center(v);
  const n = num(v.deck);
  const choose = v.phase === 'choose';
  const teile = choose
    ? [0, 1, 2].map((i): J => ({ id: `mid:${i}`, art: 'karte', bild: null, sag: TABLE.back }))
    : // `neu` geht immer mit, ob der Ring zu sehen ist, entscheidet die App nach ihrem „Ruhig“
      rowOf(v, 'mid').map((c, i) => ({ ...pickCard(v, b, 'mid', c, i), ...(szFresh(v, i) ? { neu: true } : {}) }));
  const text = m?.stacks.find((s) => s.k === 'middle')?.cnt?.text;
  return {
    titel: m?.cap,
    sag: m?.label ?? '',
    zonen: [
      {
        id: 'deck',
        art: 'stapel',
        sag: SZ_TABLE.deck(n),
        teile: [],
        anzahl: n,
        ...(n ? { verdeckt: true } : { leer: TABLE.empty }),
      },
      {
        id: 'middle',
        art: 'auslage',
        sag: choose ? TISCH_SZ.spare : TISCH_SZ.middle,
        felder: teile.map((t, i) => ({ id: `mitte:${i}`, teile: [t] })),
        ...(text ? { text } : {}),
      },
    ],
  };
}

/** Zeichen am Klopfen und längere Namen für den Vorleser, am Web-Tisch hängen sie als Hinweis am Knopf */
function extra(v: View, k: BarButton): J {
  if (k.act === 'knock') return { symbol: 'klopfen', ...(k.ok ? { sag: `${SZ_UI.knock}, ${SZ_UI.knockTitle}` } : {}) };
  return k.act === 'swapAll' ? { sag: TISCH_SZ.all(fmtVal(handValue(v.middle, v.rules).v)) } : {};
}

/** Leben im Blatt als Punkte (livesHTML, livesShort), immer am Ende der Zeile, und die Bilanz der Partie als Zeichen */
const LIVES = /<span class="(?:lives|swim)\b.*$/s;
const TALLY = /<span class="sztl" title="([^"]*)">.*?<\/span>/s;

/** Ergebnisblatt mit Leben und Bilanz als Wort statt als Zeichen */
function result(v: View, b: Built): J | undefined {
  const s = szSpec.sheet(v);
  const r = resultOf(v);
  if (!s || !r) return undefined;
  const over = v.phase === 'over';
  const rows = s.rows.map((row) => {
    const p = pById(v, row.id);
    const words = (h: string): string => h.replace(LIVES, p ? SZ_TABLE.lives(p) : '').replace(TALLY, '$1');
    if (!over) return { ...row, core: words(row.core), short: row.short && words(row.short) };
    // Die Bilanz steht am Web-Tisch rechts, als Satz ist sie dafür zu lang. Kurz bleibt, wie es ausging
    const core = words(row.val ? `${row.core} · ${row.val}` : row.core);
    return { ...row, core, short: row.core.split(' · ')[0], val: undefined };
  });
  // Das Urteil beginnt im Web mit seinem Zeichen
  const keyNote = s.keyNote?.replace(/^\p{Extended_Pictographic}\s*/u, '');
  const mine = symOf(rows.find((x) => x.id === App.me)?.hat);
  return sheetOf(
    v,
    b,
    { ...s, rows, keyNote },
    {
      kopf: over ? 'pokal' : (mine ?? (Object.keys(r.changes).length ? 'karten' : 'handschlag')),
      zeile: (x) => (over && x.id === v.winner ? 'krone' : symOf(x.hat)),
      // Punkte gibt es hier nicht: die Leben, die übrig sind, oder die Runde, in der jemand rausflog
      kurz: (x) => {
        const p = pById(v, x.id)!;
        return p.out && p.outRound ? SZ_TABLE.cap(num(p.outRound), false) : SZ_TABLE.lives(p);
      },
    },
  );
}

/** W128: Ich gebe und wähle das Blatt, oder jemand hat geklopft und das ist mein letzter Zug */
function note(v: View): J | undefined {
  if (v.phase === 'choose' && dealerId(v) === App.me) return { text: TISCH_SZ.choose };
  if (!myTurn(v) || !v.knocker) return undefined;
  return { text: plain(SZ_STATUS.lastMine(whoHTML(v, v.knocker))) };
}

function build(v: View): Built {
  const b = newBuilt();
  track(v);
  const show = !!SZK.left?.();
  const m = szSpec.me(v);
  const early = myTurn(v) ? szWhyNot(v, App.me, 'knock') : null;
  const status: typeof szSpec.status = (x) => {
    if (show) return { main: STATUS.reveal, sub: '', tone: 'over' };
    const st = szSpec.status(x);
    // Mit dem Stand beim Schieben wäre es zu lang (satzlaenge.test.ts), er steht auch an der Mitte
    return early?.e === 'sz.knockEarly' ? { ...st, sub: `${SZ_STATUS.tip} ${why(v, early)}` } : st;
  };
  b.szene = sceneOf(
    v,
    { ...szSpec, status },
    seatsOf(v).map((p) => seat(v, p, b)),
    {
      mitte: middle(v, b),
      leiste: barOf(v, b, (m && !('out' in m) && m.bar?.btns) || [], press, {
        quick: status(v).quick,
        more: (k) => extra(v, k),
      }),
      hinweis: show ? undefined : note(v),
      ergebnis: show ? undefined : result(v, b),
    },
  );
  return b;
}

type Schritt = Kino['schritte'][number];

/** Flüge wie runFlights (src/ui/animations.ts), etwas kürzer: Sie landen, bevor am Rundenende der erste Platz aufdeckt */
const FLUG_MS = SZ_SHOW.lead - 100;
const GAP_MS = 80;

const flug = (beiMs: number, teile: string[], bild: Card[] | null, von: string, nach: string): Schritt => ({
  art: 'bewegen',
  beiMs,
  dauerMs: FLUG_MS + (teile.length - 1) * GAP_MS,
  teile,
  ...(bild?.length ? { bild: bild.map(faceOf) } : {}),
  von,
  nach,
  ...(teile.length > 1 ? { abstandMs: GAP_MS } : {}),
});

/**
 * Tauschen, zweites Blatt nehmen und neue Mitte. Die Plätze behalten ihre Kennung, nur das Bild wechselt, von selbst
 * flöge in der App also nichts. Zu sehen ist nur, was offen in der Mitte lag oder dort landet.
 */
function flights(v: View, fresh: readonly LogEntry[]): Schritt[] {
  const L = v.last;
  if (!L || !fresh.some((e) => e.n === L.n)) return [];
  const list = (x: typeof L.give): Card[] => (Array.isArray(x) ? x : x ? [x] : []);
  const [give, take] = [list(L.give), list(L.take)];
  const mid = give.map((_, i) => `mid:${L.m ?? i}`);
  const at = mid.length === 1 ? `mitte:${L.m}` : 'middle';
  const home = `${L.p}:hand`;
  const hand = give.map((_, i) => `${L.p === App.me ? 'hand' : home}:${L.h ?? i}`);
  switch (L.k) {
    case 'swap':
    case 'swapAll':
      return [flug(0, mid, give, home, at), flug(90, hand, take, at, home)];
    case 'take':
      // Das zweite Blatt sieht nur, wer es nimmt
      return [flug(0, mid, give, home, at), flug(140, hand, L.p === App.me ? rowOf(v, 'hand') : null, at, home)];
    case 'renew': {
      const old = L.old ?? [];
      return [
        flug(
          0,
          old.map((_, i) => `alt:${i}`),
          old,
          at,
          'deck',
        ),
        flug(
          380,
          v.middle.map((_, i) => `mid:${i}`),
          v.middle,
          'deck',
          at,
        ),
      ].filter((s) => (s.teile as string[]).length);
    }
    default:
      return [];
  }
}

/** Was eine Szene vom Aufdecken zeigt */
interface Shown {
  key: string;
  open: string[];
  heart: boolean;
  flown: boolean;
  on: boolean;
}
const NONE: Shown = { key: '', open: [], heart: false, flown: false, on: false };
/** Stand der letzten und dieser Szene. build() führt beides mit, denn die erste Szene nach `tisch an` hat kein Kino */
let was = NONE;
let now = NONE;

function track(v: View): void {
  const r = resultOf(v);
  const at = r ? v.players.flatMap((p) => ({ p, s: SZK.stage?.(v, p) })).filter((x) => x.s) : [];
  const heart = at.some((x) => x.s?.done);
  const key = `${App.code}.${v.games}.${v.round}`;
  was = now.key === key ? now : NONE;
  now = {
    key,
    open: at.filter((x) => x.s?.open && r?.hands[x.p.id]).map((x) => x.p.id),
    heart,
    flown: heart && at.every((x) => x.s?.lives === x.p),
    on: at.length > 0,
  };
}

/** Schritte des Aufdeckens, die mit dieser Szene dazukommen (src/game/schnautz-show.ts), jeder zu seiner Zeit */
function showSteps(v: View): Schritt[] {
  const r = resultOf(v);
  if (!r) return [];
  const lost = Object.keys(r.changes);
  if (!now.on) {
    // Letzte Runde nach der Show: Wer zuletzt unterging, versinkt, dann kommt die Enthüllung aus ./index.ts
    const sink = was.on && v.phase === 'over' ? lost.filter((id) => r.changes[id].to === 'out') : [];
    // Der Klang hängt im Web an der Zeremonie (sink in src/ui/ceremony-kino.ts), die es unter der Szene nicht gibt
    if (sink.length) sfx('blub');
    return sink.map((ort) => ({ art: 'effekt', beiMs: 0, dauerMs: SZ_SINK_MS, vorlage: 'versinken', ort }));
  }
  const neu = now.open.filter((id) => !was.open.includes(id));
  // 31 und Feuer heben sich mit Stempel, bevor alle anderen zugleich aufdecken
  const lift = r.reason !== 'knock' && neu.length === 1 && neu[0] === r.by;
  const turn = neu.filter((id) => id !== App.me).flatMap((id) => r.hands[id].map((_, i) => `${id}:hand:${i}`));
  const steps: Schritt[] = turn.length ? [{ art: 'umdrehen', beiMs: 0, dauerMs: SZ_SHOW.seat, teile: turn }] : [];
  for (const id of neu)
    steps.push({
      art: 'markieren',
      beiMs: 100,
      dauerMs: (lift ? SZ_SHOW.lift : SZ_SHOW.seat) - 100,
      ziel: `${id}:hand`,
      text: fmtVal(handValue(r.hands[id], v.rules).v),
      ton: lift ? 'gut' : 'ruhig',
      ...(lift ? { symbol: r.reason === 'feuer' ? 'flamme' : 'stern' } : {}),
    });
  if (lift)
    steps.push({ art: 'effekt', beiMs: 100, dauerMs: SZ_SHOW.lift - 100, vorlage: 'stempel', ort: `${neu[0]}:hand` });
  for (const ziel of now.heart && !was.heart ? lost : [])
    steps.push({
      art: 'markieren',
      beiMs: 0,
      dauerMs: SZ_SHOW.blink,
      ziel,
      symbol: 'herzbruch',
      ton: 'schlecht',
      blinken: 2,
    });
  for (const ort of now.flown && !was.flown ? lost : [])
    steps.push({ art: 'effekt', beiMs: 0, dauerMs: SZ_SHOW.fly, vorlage: 'lebenWeg', ort });
  return steps;
}

/** Jeder Teil der Show kommt mit seiner eigenen Szene und kurzem Kino, so greift keines vor und Überspringen geht */
function kino(_prev: View, v: View, fresh: readonly LogEntry[]): Kino | undefined {
  const schritte = [...flights(v, fresh), ...showSteps(v)].sort((a, b) => a.beiMs - b.beiMs);
  if (!schritte.length) return undefined;
  return { dauerMs: Math.max(...schritte.map((s) => s.beiMs + (s.dauerMs ?? 0))), schritte };
}

export const schnautz: TischGame = {
  build,
  kino,
  commit(_v, a) {
    sfx('swap');
    doAct(a);
  },
  away() {
    // Wie am Web-Tisch überspringt ein Tipp die Show, das zeichnet schon selbst neu
    if (SZK.left?.()) {
      SZK.skip?.();
      blattFrei();
      return false;
    }
    if (App.sel.h == null && App.sel.m == null) return false;
    App.sel = { h: null, m: null };
    return true;
  },
};
