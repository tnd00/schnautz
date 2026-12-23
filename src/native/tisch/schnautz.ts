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
import type { Action, Card, Player, SchnautzResult, View } from '../../game/types';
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
import { num } from '../../ui/dom';
import { selCard } from '../../ui/events';
import { dealerId, myTurn, pById, schnautzResult } from '../../ui/helpers';
import { plaque, SZK, szSpec } from '../../ui/render/schnautz';
import { sfx } from '../../ui/sound';
import type { BarButton, SeatModel, TagModel } from '../../ui/table/types';
import {
  barOf,
  type Built,
  card,
  dropKey,
  type Hit,
  type J,
  newBuilt,
  sceneOf,
  seatOf,
  seatsOf,
  sheetOf,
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

/** Handwert, bei gewählter Hand- und Mittelkarte mit dem Wert nach dem Tausch */
function worth(v: View, hand: Card[], mine: boolean): J | undefined {
  const x = handValue(hand, v.rules);
  if (x.kind === 'none') return undefined;
  const { h, m } = App.sel;
  let vorschau: J | undefined;
  if (mine && myTurn(v) && h != null && m != null) {
    const after = hand.slice();
    after[h] = v.middle[m];
    const zahl = handValue(after, v.rules).v;
    vorschau = { zahl, text: fmtVal(zahl) };
  }
  return { art: 'handwert', zahl: x.v, text: fmtVal(x.v), ...(x.v >= 30.5 ? { heiss: true } : {}), vorschau };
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
  const out = seatOf(v, p, m, {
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
    hinweis: mine && p.out && !open && SZ_STATUS.out,
    sag: mine
      ? SZ_TABLE.meSay({ ...say, turn: !r && !!m?.st.includes('turn'), val })
      : SZ_TABLE.seat({ ...say, bot: !!p.bot }),
  });
  if (hide) delete out.zeichen;
  return out;
}

/** Nachziehstapel und die drei Karten der Mitte, beim Wählen des Gebers liegt dort das zweite Blatt verdeckt */
function middle(v: View, b: Built): J {
  const m = szSpec.center(v);
  const n = num(v.deck);
  const choose = v.phase === 'choose';
  const teile = choose
    ? [0, 1, 2].map((i): J => ({ id: `mid:${i}`, art: 'karte', bild: null, sag: TABLE.back }))
    : rowOf(v, 'mid').map((c, i) => pickCard(v, b, 'mid', c, i));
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
    },
  );
}

function build(v: View): Built {
  const b = newBuilt();
  const show = !!SZK.left?.();
  const m = szSpec.me(v);
  const early = myTurn(v) ? szWhyNot(v, App.me, 'knock') : null;
  const status: typeof szSpec.status = (x) =>
    show ? { main: STATUS.reveal, sub: '', tone: 'over' } : szSpec.status(x);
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
      hinweis: early?.e === 'sz.knockEarly' ? { text: why(v, early) } : undefined,
      ergebnis: show ? undefined : result(v, b),
    },
  );
  return b;
}

export const schnautz: TischGame = {
  build,
  commit(_v, a) {
    sfx('swap');
    doAct(a);
  },
  away() {
    // Wie am Web-Tisch überspringt ein Tipp die Show, das zeichnet schon selbst neu
    if (SZK.left?.()) {
      SZK.skip?.();
      return false;
    }
    if (App.sel.h == null && App.sel.m == null) return false;
    App.sel = { h: null, m: null };
    return true;
  },
};
