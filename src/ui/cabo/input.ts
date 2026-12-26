/*
 * Cabo bedienen: Zu Beginn zwei eigene Karten antippen, dann blitzen sie kurz auf. Am Zug Stapel oder Ablage
 * antippen (oder die Knöpfe), mit der gezogenen Karte eigene Karten wählen und tauschen oder ablegen. Fähigkeiten
 * gehen über Tipps auf eigene oder fremde Karten. Bis die neue Ansicht da ist, ist die Bedienung gesperrt (App.busy).
 * Einblendungen kommen vom Gastgeber in `v.cb.reveal` und sind nach CB_REVEAL_MS wieder verdeckt.
 */
import { cbWhyNot } from '../../game/cabo';
import { CB_REVEAL_MS } from '../../game/constants';
import type { Action, Card, LogEntry, View } from '../../game/types';
import { CB_TABLE } from '../../content/texts/table-cb';
import { doAct } from '../../net/dispatch';
import { App } from '../app';
import { CAR, carouselRelease } from '../carousel';
import type { Timer } from '../dom';
import { render } from '../render/index';
import { CBK, cbBtnAct, cbCanSnap, cbMine, cbOppProbe, cbProbe, cbRole, cbStealing, type CbBtn } from '../render/cabo';
import { confirmBox } from '../events';
import { emit, noteTap, showReject, tauntLabel } from '../feedback';
import { frameOpen } from '../frame-pause';
import { barGuard } from '../table/bar';
import { sfx, unlockAudio } from '../sound';
import { taunt } from '../taunts';

/**
 * `top` ist die Oberkarte, die beim Wählen einer fremden Karte zum Schnappen oben lag (Hausregel), `viaHold`, ob das
 * Halten den Schnapp-Modus dafür angeschaltet hat (dann schaltet Abbrechen ihn wieder aus).
 */
const CBT = { t: null as Timer | null, hold: false, kino: false, top: undefined as Card | undefined, viaHold: false };

/** Was ich in dieser Runde schon gesehen habe (Besitzer und Platz), für den Spruch beim zweiten Hinsehen */
const SEEN = { key: '', cards: new Map<string, string>() };

function redraw(): void {
  App.anim = {};
  render();
}

const clearSel = (): void => {
  App.cs = { ids: [], opp: null, snap: false };
};

/** Selektor einer eigenen Karte */
const mineSel = (id: number): string => `#me .cbslot[data-sid="${Number(id)}"]`;

/** Selektoren der Karten, Stapel oder Knöpfe zu einer Aktion, damit eine Ablehnung das Richtige wackeln lässt. */
function tapSel(a: Action): string[] {
  const opp = (to: string, id: number) => `#opps .opp[data-pid="${CSS.escape(to)}"] .cbslot[data-sid="${Number(id)}"]`;
  switch (a.type) {
    case 'cblook':
    case 'cbswap':
      return a.ids.map(mineSel);
    case 'cbpeek':
      return [mineSel(a.id)];
    case 'cbsnap':
      return a.to && a.to !== App.me
        ? [opp(a.to, a.id), ...(a.give != null ? [mineSel(a.give)] : [])]
        : [mineSel(a.id)];
    // Die eigene Reihe steht in #me, nicht in #opps
    case 'cbspy':
      return [a.to === App.me ? mineSel(a.id) : opp(a.to, a.id)];
    case 'cbblind':
      if (a.from) return [opp(a.from, a.id), opp(a.to, a.oid)];
      return [mineSel(a.id), ...(a.to ? [opp(a.to, a.oid)] : [])];
    case 'cbking':
      return [mineSel(a.id), ...(a.to ? [opp(a.to, a.oid)] : [])];
    case 'cbtrade':
      return ['#me [data-act="cbtrade"]'];
    case 'cbdraw':
      return [a.from === 'pile' ? '#center .cbpile' : '#center .cbdeck', `#me [data-act="cb${a.from}"]`];
    case 'cbdiscard':
      return ['#me [data-act="cbdiscard"]', '#center .cbpile'];
    case 'cbcabo':
      return ['#me [data-act="cbcabo"]'];
    default:
      return [];
  }
}

function send(a: Action): void {
  clearSel();
  App.busy = true;
  if (a.type === 'cbdraw') sfx('draw');
  else if (a.type === 'cbswap') sfx('swap');
  else if (a.type === 'cbdiscard' || a.type === 'cbsnap') sfx('card');
  noteTap(a.type, tapSel(a));
  if (App.role === 'host') {
    // Der Gastgeber lehnt sofort ab: erst neu zeichnen (Auswahl weg), damit die Ablehnung am neuen Element wackelt
    redraw();
    doAct(a);
    return;
  }
  const v0 = App.view;
  doAct(a);
  // Beim Gast dauert die Antwort, die Auswahl soll trotzdem sofort verschwinden
  if (App.view === v0) redraw();
}

/**
 * Geht der Zug? Sonst bleibt alles stehen, die Karte oder der Knopf wackelt und der Grund steht am Tisch, mit
 * denselben Codes, die der Gastgeber schicken würde (cbWhyNot).
 */
function trySend(v: View, a: Action): void {
  if (!explain(v, a, tapSel(a))) send(a);
}

/**
 * Geht der Zug nicht, wackelt, was unter `sels` steht, der Grund steht am Tisch und es kommt true. Ein Zug geht dabei
 * nie raus, so nennen auch gerade nicht wählbare Karten ihren Grund.
 */
function explain(v: View, a: Action, sels: string[]): boolean {
  const no = cbWhyNot(v, App.me, a);
  if (!no) return false;
  noteTap(a.type, sels);
  showReject(no, a.type);
  return true;
}

/** Abwurf beim Ziehen (src/ui/cabo/drag.ts): geprüft hat schon dropOf, geschickt wird wie beim Tippen */
export function cbDragSend(a: Action): void {
  unlockAudio();
  send(a);
}

/** Eigene Karte angetippt. `top`: Oberkarte der Ablage, die man dabei sah (die App zeigt manchmal noch die vorige) */
export function cbTapMine(id: number, top = App.view?.cb?.pile.at(-1)): void {
  const v = App.view;
  const row = v ? cbMine(v) : null;
  if (!v || !row || App.busy || !row.some((s) => s.id === id)) return;
  unlockAudio();
  if (App.cs.snap && cbCanSnap(v)) {
    const o = App.cs.opp;
    // Fremde Karte schon gewählt (Hausregel): Die angetippte eigene ist die, die man dafür abgibt
    if (o) send({ type: 'cbsnap', id: o.id, to: o.to, top: CBT.top, give: id });
    // Mit der gesehenen Oberkarte: liegt beim Gastgeber schon eine andere oben, gibt es keine Strafkarte
    else send({ type: 'cbsnap', id, top });
    return;
  }
  const cur = App.cs.ids;
  switch (cbRole(v)) {
    case 'look': {
      const want = Math.min(2, row.length);
      App.cs.ids = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id].slice(-want);
      if (App.cs.ids.length === want) {
        send({ type: 'cblook', ids: App.cs.ids });
        return;
      }
      break;
    }
    case 'hold':
      App.cs.ids = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
      break;
    case 'ownpeek':
      send({ type: 'cbpeek', id });
      return;
    case 'blind':
    case 'king':
      App.cs.ids = cur.includes(id) ? [] : [id];
      // Mit einer eigenen gilt nur noch die zuletzt gewählte fremde
      if (App.cs.opp2) App.cs = { ids: App.cs.ids, opp: App.cs.opp2, snap: App.cs.snap };
      break;
    // Nicht wählbar: Die Karte nennt ihren Grund, ein Zug geht dabei nie raus. Nicht am Zug schnappt erst Halten
    default: {
      if (cbRole(v) === 'wait' && cbCanSnap(v)) {
        emit({ level: 'small' }, { text: CB_TABLE.holdHint });
        return;
      }
      const a = cbProbe(v, id);
      if (a) explain(v, a, [mineSel(id)]);
      return;
    }
  }
  redraw();
}

/**
 * Eigene Karte lange genug gehalten (./hold.ts): schnappen mit der Oberkarte, die beim Aufsetzen oben lag. Liegt
 * beim Gastgeber inzwischen eine neuere darauf, hilft die Karenz (src/game/cabo.ts).
 */
export function cbHoldSnap(id: number, top: Card | undefined): void {
  const v = App.view;
  if (!v || App.busy || cbRole(v) !== 'wait' || !cbCanSnap(v) || !cbMine(v)?.some((s) => s.id === id)) return;
  unlockAudio();
  send({ type: 'cbsnap', id, top });
}

/** Cabo rufen, nachdem jemand den Knopf gehalten oder die Rückfrage bestätigt hat (./hold.ts). */
export function cbCallNow(): void {
  const v = App.view;
  const a: Action = { type: 'cbcabo' };
  if (!v || App.busy || cbRole(v) !== 'draw' || cbWhyNot(v, App.me, a)) return;
  unlockAudio();
  send(a);
}

/** Fremde Karte angetippt (Spionieren, Blindtausch, schwarzer König und fremd schnappen). */
export function cbTapOpp(owner: string, id: number): void {
  const v = App.view;
  if (!v || App.busy || owner === App.me || !v.cb?.P[owner]?.some((s) => s.id === id)) return;
  unlockAudio();
  const role = cbRole(v);
  if (role === 'spy') {
    send({ type: 'cbspy', to: owner, id });
    return;
  }
  const steal = cbStealing(v);
  if (role !== 'blind' && role !== 'king' && !steal) return;
  // Wer gerufen hat, ist geschützt (Hausregel): nur den Grund zeigen
  const probe = cbOppProbe(v, owner, id);
  if (probe && explain(v, probe, tapSel(probe))) return;
  const was = [App.cs.opp, App.cs.opp2].filter((x) => !!x);
  const off = was.some((x) => x.to === owner && x.id === id);
  if (steal && !off) return cbStealPick(owner, id, v.cb.pile.at(-1), CBT.viaHold);
  // „Fremde Karten tauschen“: ohne eigene Karte gelten zwei fremde, je Person eine, eine dritte ersetzt die ältere
  const max = role === 'blind' && v.rules.cb?.among && !App.cs.ids.length ? 2 : 1;
  const rest = was.filter((x) => x.to !== owner);
  const [opp = null, opp2] = off ? rest : [...rest, { to: owner, id }].slice(-max);
  App.cs = { ids: App.cs.ids, opp, ...(opp2 ? { opp2 } : {}), snap: App.cs.snap };
  redraw();
}

/**
 * Fremde Karte zum Schnappen gewählt (Hausregel, per Tipp oder Halten in ./hold.ts): merken samt Oberkarte, dann wählt
 * man die eigene, die man dafür abgibt (Hinweis über cbHint). Ohne eigene Karten geht der Schnapp gleich raus.
 */
export function cbStealPick(owner: string, id: number, top: Card | undefined, viaHold: boolean): void {
  const v = App.view;
  if (!v) return;
  if (!cbMine(v)?.length) return trySend(v, { type: 'cbsnap', id, to: owner, top });
  App.cs = { ids: [], opp: { to: owner, id }, snap: true };
  Object.assign(CBT, { top, viaHold });
  redraw();
}

/** Tipp neben Karten und Knöpfe (src/ui/events.ts): eine gewählte fremde Karte zum Schnappen fällt wieder weg. */
export function cbTapAway(): void {
  if (App.view?.game !== 'cabo' || !App.cs.snap || !App.cs.opp) return;
  App.cs = { ids: [], opp: null, snap: !CBT.viaHold };
  CBT.viaHold = false;
  redraw();
}

/** Knöpfe am eigenen Platz und Tipps auf Stapel oder Ablage. */
export function cbButton(kind: CbBtn, fromButton = true): void {
  const v = App.view;
  if (!v || App.busy) return;
  // Hat sich die Knopfzeile gerade geändert, galt der Tipp vermutlich dem Knopf, der vorher dort stand
  if (fromButton && barGuard(kind)) return;
  if (!v.cb) return;
  unlockAudio();
  const role = cbRole(v);
  // Ausgegraute Knöpfe, Stapel und Ablage nennen ihren Grund statt still nichts zu tun
  const a = cbBtnAct(kind);
  // Ein kurzer Tipp ruft nicht gleich, er fragt nach. Halten ruft sofort (./hold.ts)
  if (a?.type === 'cbcabo' && !cbWhyNot(v, App.me, a)) confirmBox(CB_TABLE.callAsk, CB_TABLE.callOk, cbCallNow);
  else if (a) trySend(v, a);
  else if (kind === 'cbskip') {
    if (role === 'ownpeek' || role === 'spy' || role === 'blind' || role === 'king' || role === 'kingdo')
      send({ type: 'cbskip' });
  } else if (kind === 'cbsnapmode' && cbCanSnap(v)) {
    CBT.viaHold = false;
    App.cs = { ids: [], opp: null, snap: !App.cs.snap };
    redraw();
  }
}

/**
 * Nach einer neuen Ansicht: Die Auswahl bleibt nur, solange derselbe Zug läuft und meine Reihe gleich ist.
 * Schnappen bleibt an, solange es noch geht.
 */
export function cbSyncSelection(prev: View | null, v: View): void {
  // Schnappen per Halten lädt beim ersten Cabo-Tisch nach, das Einstiegsstück bleibt klein
  if (v.game === 'cabo' && !CBT.hold && typeof document !== 'undefined') {
    CBT.hold = true;
    import('./hold').then(
      (m) => m.initHold(),
      () => (CBT.hold = false),
    );
  }
  // Kino (Zählshow, Spur, große Spionagekarte) lädt ebenso nach und hängt sich in src/ui/render/cabo.ts ein
  if (v.game === 'cabo' && !CBT.kino && typeof document !== 'undefined') {
    CBT.kino = true;
    import('./kino').then(
      () => undefined,
      () => (CBT.kino = false),
    );
  }
  const P = prev?.cb;
  const C = v.cb;
  const rowSig = (x: View['cb']) => JSON.stringify(x?.P[App.me]?.map((s) => s.id) ?? null);
  const same =
    v.game === 'cabo' &&
    !!P &&
    !!C &&
    prev?.phase === v.phase &&
    prev.round === v.round &&
    P.t === C.t &&
    !!P.hold === !!C.hold &&
    P.power?.kind === C.power?.kind &&
    !!P.power?.look === !!C.power?.look &&
    rowSig(P) === rowSig(C);
  const snap = App.cs.snap && cbCanSnap(v);
  if (!snap) CBT.viaHold = false;
  if (!same) {
    // Eine zum Schnappen gewählte fremde Karte bleibt, solange sie noch da ist und oben dieselbe Karte liegt
    const o = App.cs.opp;
    const keep = snap && o && C?.pile.at(-1) === CBT.top && C?.P[o.to]?.some((s) => s.id === o.id) ? o : null;
    App.cs = { ids: [], opp: keep, snap };
    return;
  }
  if (!snap && App.cs.snap) App.cs.opp = null;
  App.cs.snap = snap;
  // Inzwischen weggeschnappte Karten sind nicht mehr gewählt, eigene wie fremde
  const mine = new Set((C?.P[App.me] ?? []).map((s) => s.id));
  App.cs.ids = App.cs.ids.filter((id) => mine.has(id));
  const [opp = null, opp2] = [App.cs.opp, App.cs.opp2].filter((o) => !!o && C?.P[o.to]?.some((s) => s.id === o.id));
  App.cs = { ids: App.cs.ids, opp, ...(opp2 ? { opp2 } : {}), snap };
}

/** Plätze, die nach Logeintrag `from` eine andere Karte bekommen haben oder verschwunden sind. */
function changedSlots(fresh: readonly LogEntry[], from: number): Set<string> {
  const out = new Set<string>();
  fresh.forEach((e) => {
    if (e.n <= from) return;
    const add = (owner: string | undefined, id: number | undefined) => owner && id != null && out.add(`${owner}:${id}`);
    if (e.k === 'cbswap' && e.ok) (e.ids ?? []).forEach((id) => add(e.p, id));
    else if (e.k === 'cbblind') {
      add(e.from ?? e.p, e.id);
      add(e.to, e.oid);
    } else if (e.k === 'cbsnap' && e.ok) {
      // Fremd geschnappt (Hausregel): Die abgegebene Karte wechselt die Reihe
      add(e.to ?? e.p, e.id);
      add(e.p, e.give);
    }
  });
  return out;
}

/**
 * Neue Einblendung vom Gastgeber: kurz zeigen, danach wieder verdecken. Nach dem Laden oder Neuverbinden wird nichts
 * nachgezeigt, sonst könnte man sich Karten durch Neuladen noch einmal ansehen.
 */
export function cbSyncReveal(prev: View | null, v: View, fresh: readonly LogEntry[] = []): void {
  if (v.game !== 'cabo') return;
  // Jede Partie zählt ihre Einblendungen von vorn, und in einer neuen Runde gehören die Platz-IDs anderen Karten
  const S = App.cbShow;
  if (S.g !== v.games) App.cbShow = { rid: 0, g: v.games, round: v.round, until: 0, items: [] };
  else if (S.round !== v.round) App.cbShow = { ...S, round: v.round, until: 0, items: [] };
  const r = v.cb?.reveal;
  if (!r || r.id <= App.cbShow.rid) {
    dropChanged(fresh, 0);
    return;
  }
  if (!prev || prev.game !== 'cabo') {
    App.cbShow = { ...App.cbShow, rid: r.id, until: 0, items: [] };
    return;
  }
  App.cbShow = {
    rid: r.id,
    g: v.games,
    round: v.round,
    until: Date.now() + CB_REVEAL_MS,
    items: r.items.map((x) => ({ ...x })),
  };
  // Was jemand gleich nach dem Ansehen tauscht oder wegschnappt, ist nicht mehr die gezeigte Karte
  const own = fresh.filter(
    (e) => e.p === App.me && (e.k === 'cblook' || e.k === 'cbpeek' || e.k === 'cbspy' || e.k === 'cbking'),
  );
  dropChanged(fresh, own.length ? own[own.length - 1].n : 0);
  // Merkpause: Gastgeber hält KI und Uhr kurz an, hier steht nur der Hinweis
  if (own.length && !frameOpen()) emit({ level: 'small' }, { text: CB_TABLE.memo, delay: 200 });
  CBK.reveal?.(v);
  // Eine fremde Karte soll nicht gleich aus dem Karussell gleiten, weil schon die nächste Person dran ist
  if (App.cbShow.items.some((x) => x.owner !== App.me)) CAR.hold = App.cbShow.until;
  // Schaut man sich dieselbe Karte noch einmal an, hat man sie wohl vergessen
  const round = `${v.games}.${v.round}`;
  if (SEEN.key !== round) SEEN.cards.clear();
  SEEN.key = round;
  const one = r.items.length === 1 ? r.items[0] : null;
  if (one && one.owner === App.me && SEEN.cards.get(`${one.owner}:${one.slot}`) === one.c)
    setTimeout(() => tauntLabel(taunt('cbForgotSelf', null, r.id)), 500);
  r.items.forEach((x) => SEEN.cards.set(`${x.owner}:${x.slot}`, x.c));
  if (CBT.t) clearTimeout(CBT.t);
  CBT.t = setTimeout(() => {
    CBT.t = null;
    if (CAR.hold === App.cbShow.until) carouselRelease();
    if (App.view?.game === 'cabo') redraw();
  }, CB_REVEAL_MS + 30);
}

/** Einblendung auf Plätzen beenden, die seitdem eine andere Karte haben. */
function dropChanged(fresh: readonly LogEntry[], from: number): void {
  const S = App.cbShow;
  if (!S.items.length || !fresh.length) return;
  const gone = changedSlots(fresh, from);
  if (gone.size) S.items = S.items.filter((x) => !gone.has(`${x.owner}:${x.slot}`));
}

/** Neuer Tisch oder Verlassen: nichts mehr zeigen. */
export function resetCaboUI(): void {
  if (CBT.t) clearTimeout(CBT.t);
  CBT.t = null;
  App.cbShow = { rid: 0, g: -1, round: 0, until: 0, items: [] };
  SEEN.cards.clear();
  SEEN.key = '';
  clearSel();
}
