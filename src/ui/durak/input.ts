/*
 * Durak bedienen: Karten antippen, Angriff wählen, Knöpfe. Angreifer wählen gleiche Werte und tippen Angreifen
 * oder Nachlegen. Wer verteidigt, tippt eine Karte und dann den Angriff, den sie schlagen soll. Ist nur ein
 * Angriff offen und schlägt die Karte ihn, reicht ein Tipp. Weiterschieben bleibt dann immer ein bewusster Knopf.
 * Gesendet werden die gemeinten Karten mit, damit beim Gast nie eine andere Karte gespielt wird, falls sich die
 * Hand verschoben hat. Bis die neue Ansicht da ist, ist die Bedienung gesperrt (App.busy).
 */
import { rankOf } from '../../game/cards';
import { dkCheats, dkTransferError } from '../../game/durak';
import { rj } from '../../game/reject';
import type { Action, Card, View } from '../../game/types';
import { doAct } from '../../net/dispatch';
import { App } from '../app';
import { noteTap, showReject } from '../feedback';
import { render } from '../render/index';
import {
  dkAccused,
  dkBeatPair,
  dkBtnState,
  dkHandWhy,
  dkHolds,
  dkMine,
  dkRole,
  dkSelected,
  dkTargets,
  type DkBtn,
} from '../render/durak';
import { sfx, unlockAudio } from '../sound';
import { barGuard } from '../table/bar';
import { grabRects } from '../table/hand';

function redraw(): void {
  App.anim = {};
  render();
}

const handSel = (i: number): string => `#me [data-act="dkh"][data-i="${i}"]`;

/**
 * Senden: Auswahl weg, Bedienung sperren, bis die Antwort da ist. Vorher merken, was zur Aktion gehört, damit bei
 * einer Ablehnung die gemeinten Karten wackeln (showReject). `extra` sind weitere Selektoren, etwa der Angriff. Auch
 * der Abwurf beim Ziehen (src/ui/durak/drag.ts) geht hier durch, `from` ist dann die Abwurfstelle.
 */
export function send(a: Action, idx: number[] = [], extra: string[] = [], from?: DOMRect[]): void {
  // Merkt sich, wo die eigenen Karten lagen, damit sie von dort auf den Tisch fliegen. Nach einem Abwurf starten sie
  // an der Abwurfstelle (dragLanded), dkFlights erkennt das am selben Feld
  const els = idx.flatMap((i) => document.querySelector<HTMLElement>(handSel(i)) ?? []);
  if (from?.length) App.playRects = { t: Date.now(), src: 'hand', rects: from };
  else if (els.length) grabRects(els, 'hand');
  const sel = [...idx.map(handSel), ...extra];
  if (sel.length) noteTap(a.type, sel);
  App.ds = { idx: [], pair: null };
  App.busy = true;
  if (a.type !== 'dkpass' && a.type !== 'dktake') sfx('card');
  doAct(a);
  // Beim Gast dauert die Antwort, die Auswahl soll trotzdem sofort verschwinden
  if (App.busy) redraw();
}

function defend(v: View, pair: number, i: number, f = false): void {
  const hand = dkMine(v) ?? [];
  const ac = v.dk?.table[pair]?.a;
  const c: Card | undefined = hand[i];
  send(
    { type: 'dkdefend', a: pair, i, ...(ac ? { ac } : {}), ...(c ? { c } : {}), ...(f ? { f } : {}) },
    [i],
    [`#center .dkpair[data-i="${pair}"]`],
  );
}

/** Der erste Tipp warnt, derselbe Tipp noch einmal schummelt: nicht als Doppeltipp und nur, solange der Satz nachklingt */
const SURE_MS = [400, 8000] as const;
let warned = { key: '', at: 0 };

/** Ist es der zweite Tipp auf dasselbe? Sonst steht jetzt die Warnung da. */
export function dkSure(key: string, warn: () => void): boolean {
  const ms = Date.now() - warned.at;
  if (warned.key === key && ms < SURE_MS[0]) return false;
  const sure = warned.key === key && ms < SURE_MS[1];
  warned = { key: sure ? '' : key, at: Date.now() };
  if (!sure) warn();
  return sure;
}

/** Schummeln mit Handkarte `i`: nachlegen, oder als Verteidiger den gewählten, sonst den ersten offenen Angriff schlagen. */
export function dkCheat(v: View, i: number, pair = App.ds.pair): void {
  const D = v.dk;
  const c = dkMine(v)?.[i];
  if (!D || !c) return;
  if (D.def === App.me) defend(v, pair ?? D.table.findIndex((p) => !p.d), i, true);
  else send({ type: 'dkattack', idx: [i], cards: [c], f: true }, [i]);
}

/** Schummeln: Tischkarte angetippt, `k` ist Paar mal zwei, die obere Karte plus eins. `app` für Tipps aus der App. */
export function dkTapCatch(k: number, app = false): void {
  const v = App.view;
  const p = v?.dk?.table[k >> 1];
  const c = k & 1 ? p?.d : p?.a;
  // Kurz nach einer Änderung am Tisch galt der Tipp vermutlich der Karte, die vorher dort lag
  if (!v || !c || App.busy || !dkAccused(v, c) || (!app && Date.now() - tableAt < SURE_MS[0])) return;
  unlockAudio();
  if (dkHolds(v)) return dkLetGo();
  noteTap('dkcatch', [`#center .dkpair [data-act="dkcatch"][data-i="${k}"]`]);
  App.ds = { idx: [], pair: null };
  App.busy = true;
  doAct({ type: 'dkcatch', c });
}
let tableAt = 0;

export function dkLetGo(): void {
  App.ds = { idx: [], pair: null };
  redraw();
}

/** Handkarte angetippt. */
export function dkTapHand(i: number): void {
  const v = App.view;
  const hand = v ? dkMine(v) : null;
  if (!v || !hand || !hand[i] || App.busy) return;
  unlockAudio();
  // Ausgegraute Karte: nicht auswählen, sondern sagen warum (dieselben Codes wie beim Host)
  const { why, cheat } = dkHandWhy(v, hand[i]);
  if (why) {
    const warn = (): void => {
      noteTap('dkh', [handSel(i)]);
      showReject(why, 'dkh');
    };
    if (!cheat) warn();
    else if (dkSure(hand[i], warn)) dkCheat(v, i);
    return;
  }
  const role = dkRole(v);
  const cur = App.ds.idx;
  if (role === 'lead' || role === 'throw') {
    // Gleiche Werte lassen sich zusammen wählen, ein anderer Wert startet neu
    if (cur.includes(i)) App.ds.idx = cur.filter((x) => x !== i);
    else if (cur.length && rankOf(hand[cur[0]]) === rankOf(hand[i])) App.ds.idx = [...cur, i];
    else App.ds.idx = [i];
    redraw();
    return;
  }
  if (role !== 'defend') return;
  const c = hand[i];
  const targets = dkTargets(v, c);
  // Schon ein Angriff gewählt, den diese Karte schlägt: sofort schlagen
  if (App.ds.pair != null && targets.includes(App.ds.pair)) {
    defend(v, App.ds.pair, i);
    return;
  }
  // Nur ein Angriff offen und eindeutig: ein Tipp reicht, außer Weiterschieben wäre auch möglich
  const open = v.dk?.table.filter((p) => !p.d).length ?? 0;
  const canTransfer = !dkTransferError(v, App.me, [c]);
  if (open === 1 && targets.length === 1 && !canTransfer) {
    defend(v, targets[0], i);
    return;
  }
  // Sonst auswählen. Gleiche Werte zum Weiterschieben lassen sich sammeln
  const more = cur.length ? [...cur, i].map((x) => hand[x]) : [];
  const same = canTransfer && cur.length > 0 && !cur.includes(i) && rankOf(hand[cur[0]]) === rankOf(c);
  const tooMany = same ? dkTransferError(v, App.me, more) : null;
  // Eine weitere Karte gleichen Werts, die zum Schieben zu viel wäre, ersetzt nicht still die gewählte: Grund nennen
  if (tooMany && !targets.length) {
    noteTap('dkh', [handSel(i)]);
    showReject(tooMany, 'dkh');
    return;
  }
  if (cur.includes(i)) App.ds.idx = cur.filter((x) => x !== i);
  else if (same && !tooMany) App.ds.idx = [...cur, i];
  else App.ds.idx = [i];
  App.ds.pair = null;
  redraw();
}

/** Angriff auf dem Tisch angetippt (nur wer verteidigt). */
export function dkTapTable(pair: number): void {
  const v = App.view;
  if (!v || dkRole(v) !== 'defend' || App.busy) return;
  unlockAudio();
  const sel = dkSelected(v);
  if (sel.idx.length === 1 && dkTargets(v, sel.cards[0]).includes(pair)) {
    defend(v, pair, sel.idx[0]);
    return;
  }
  // Schummeln: Die gewählte Karte schlägt hier nicht, sonst aber woanders
  if (sel.idx.length === 1 && dkCheats(v)) {
    const warn = (): void => {
      noteTap('dkt', [`#center .dkpair[data-i="${pair}"]`]);
      showReject(rj('dk.cheat'), 'dkt');
    };
    if (dkSure(`${sel.cards[0]}>${pair}`, warn)) defend(v, pair, sel.idx[0], true);
    return;
  }
  App.ds.pair = App.ds.pair === pair ? null : pair;
  App.ds.idx = [];
  redraw();
}

/**
 * Knöpfe am eigenen Platz. Ein gesperrter Knopf (aria-disabled) nennt seinen Grund aus der Spiellogik (dkBtnState),
 * ohne einen Zug als Probe zu schicken. Ohne passenden Code bleibt der Tipp still.
 */
/**
 * Hat sich die Knopfzeile gerade geändert, galt ein Fingertipp vermutlich dem Knopf, der vorher dort stand. Die App
 * tippt über die Kennung aus ihrer letzten Szene, sie trifft nie den falschen Knopf (a0, offen.md 12)
 */
export const dkGuarded = (kind: DkBtn, app: boolean): boolean => !app && kind !== 'dksix' && barGuard(kind);

/** Knopf der Leiste, `app` für Tipps aus der App (src/native/tisch) */
export function dkButton(kind: DkBtn, app = false): void {
  const v = App.view;
  if (!v || App.busy || dkGuarded(kind, app)) return;
  unlockAudio();
  const s = dkBtnState(v, kind);
  if (!s.ok) {
    if (s.why) {
      noteTap(kind, [`#me [data-act="${kind}"]`]);
      showReject(s.why, kind);
    }
    return;
  }
  const sel = dkSelected(v);
  switch (kind) {
    case 'dkgo':
      send({ type: 'dkattack', idx: sel.idx, cards: sel.cards }, sel.idx);
      return;
    case 'dkbeat': {
      const pair = dkBeatPair(v);
      if (pair != null) defend(v, pair, sel.idx[0]);
      return;
    }
    case 'dktransfer':
      send({ type: 'dktransfer', idx: sel.idx, cards: sel.cards }, sel.idx);
      return;
    case 'dktake':
    case 'dkpass':
    case 'dkshow':
    case 'dksix':
      send({ type: kind });
      return;
  }
}

/**
 * Nach einer neuen Ansicht: Die Auswahl bleibt, solange die eigene Hand und der Angriff gleich sind. Legt jemand
 * anderes nach, ändern sich weder Hand noch Tischplätze. Ein gewählter Angriff, der inzwischen geschlagen ist,
 * gilt nicht mehr.
 */
export function dkSyncSelection(prev: View | null, v: View): void {
  // Auch der letzte Blick zählt: Mit ihm beschuldigt derselbe Tipp, der eben noch die Auswahl losließ
  const lage = (x: View | null): string => JSON.stringify([x?.dk?.table, x?.dk?.end]);
  if (lage(prev) !== lage(v)) {
    tableAt = Date.now();
    warned.key = '';
  }
  const same =
    v.game === 'durak' &&
    !!prev &&
    prev.dk?.bout === v.dk?.bout &&
    JSON.stringify(prev.dk?.P[App.me]) === JSON.stringify(v.dk?.P[App.me]);
  // Gepasst (auch durch die Uhr oder den Gastgeber): Nachlegen geht nicht, eine alte Auswahl bliebe sonst hängen
  if (!same || (v.dk?.table.length && v.dk.done.includes(App.me))) {
    App.ds = { idx: [], pair: null };
    return;
  }
  if (App.ds.pair != null && (!v.dk?.table[App.ds.pair] || v.dk.table[App.ds.pair].d)) App.ds.pair = null;
}
