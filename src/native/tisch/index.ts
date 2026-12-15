/*
 * W78 und W79: Tischsprache v1 für die App (~/Developer/schnautz-swift/docs/tischsprache/v1.md). Lädt erst mit dem
 * Befehl `tisch an` (src/native/bridge.ts), im Browser nie. Schickt nach jedem Zeichnen des Tisches die Szene als
 * JSON-Text, nur wenn sie sich geändert hat und höchstens einmal je Bild. Tipps aus der App laufen nur über die
 * Kennungen der zuletzt gesendeten Szene, nie über einen Selektor, und nehmen danach denselben Weg wie ein Finger.
 * Was gerade nicht geht, kommt als `error` mit `op: 'tisch'` zurück, nie still.
 */
import { dkDropOf } from '../../game/drop/durak';
import { dkWhyNot } from '../../game/durak';
import { rj, type Reject } from '../../game/reject';
import type { Action, View } from '../../game/types';
import { ctxOfView, rejectText } from '../../content/texts';
import { TISCH } from '../../content/texts/tisch';
import { doAct } from '../../net/dispatch';
import { App, watch } from '../../ui/app';
import { ceremonyOn, ZER } from '../../ui/ceremony';
import { $opt } from '../../ui/dom';
import { applyCalm } from '../../ui/prefs';
import { dkButton, dkTapHand, dkTapTable, send } from '../../ui/durak/input';
import { dkBtnState, dkMine, dkRole, type DkBtn } from '../../ui/render/durak';
import { render } from '../../ui/render/index';
import { SEQ } from '../../ui/shithead/sequence';
import { BAR, barGuard } from '../../ui/table/bar';
import { BAR_GUARD_MS } from '../../ui/table/consts';
import { buildDurak, dropKey, type Drop, type Hit } from './durak';

/** Was das Stück von der Brücke braucht. Szenen gehen als Text, alles andere als Objekt */
export interface TischApi {
  post(m: string | TischMsg): void;
  /** Zug aus der App merken, damit die Ablehnung des Gastgebers als error zurückgeht (watch.rej) */
  mine(o: 'tisch', type: string): void;
  /** Tischsprache, die Web und App gemeinsam können, 0 ohne */
  v: number;
}
type TischMsg =
  { e: 'tisch'; an: false; grund: 'spiel' | 'fehler' } | { e: 'error'; op: 'tisch'; code: string; text: string };

/** Grenze einer Szene als kompakter JSON-Text in UTF-8 (v1.md, Grenzen beim Dekodieren) */
const MAX_BYTES = 524288;
/** Höchstens eine Szene je Bild */
const FRAME_MS = 16;
/** Solange `sperre` gilt, fragt das Stück so oft nach, ob sie vorbei ist (Ende von Flug, Zeremonie, Fenster) */
const LOCK_POLL_MS = 100;
const DK_BTNS: readonly string[] = ['dkgo', 'dkpass', 'dkbeat', 'dktransfer', 'dktake'];
/** Welcher Zug aus einem Tipp werden kann, für die Ablehnung des Gastgebers */
const TYPE: Readonly<Record<string, string>> = {
  dkgo: 'dkattack',
  dkbeat: 'dkdefend',
  dktransfer: 'dktransfer',
  dktake: 'dktake',
  dkpass: 'dkpass',
  ready: 'ready',
  force: 'force',
  rematch: 'rematch',
  lobbynow: 'tolobby',
};

const S = {
  api: null as TischApi | null,
  /** Die App will Szenen (`tisch an`), bis `tisch an:false` */
  on: false,
  seq: 0,
  /** Szene der letzten Sendung ohne seq und Restzeit der Uhr */
  sig: '',
  code: '',
  /** Für welche Partie (Spiel und Zähler) `an:false` schon gemeldet ist. grund spiel gilt nur für diese Partie */
  off: '',
  hits: new Map<string, Hit>(),
  drops: new Map<string, Drop>(),
  queued: false,
  at: 0,
  hooked: false,
  poll: 0 as ReturnType<typeof setTimeout> | 0,
};

/** Nur für Tests: Stand und Tabellen der letzten Szene */
export const TISCH_STATE = S;

export function start(api: TischApi): void {
  S.api = api;
  if (S.hooked) return;
  S.hooked = true;
  // Neue Ansicht, Bildschirmwechsel, Zeremonie (watch.fn der Brücke) und jedes Zeichnen des Tisches (watch.table)
  const prev = watch.fn;
  watch.fn = () => {
    prev?.();
    schedule();
  };
}

function schedule(): void {
  if (!S.on || S.queued) return;
  S.queued = true;
  setTimeout(flush, Math.max(0, S.at + FRAME_MS - Date.now()));
}

/**
 * Flüge und Zeremonien einer Partie, die die App als Szene zeigt, sieht niemand: Die Klasse calm (wie „Ruhig“) kürzt
 * sie, ohne die Einstellung zu ändern. Lobby, andere Spiele und `an:false` stellen per applyCalm den eingestellten Stand
 * wieder her, denn dort zeigt die App den Web-Tisch.
 */
function hush(on: boolean): void {
  if (typeof window === 'undefined') return;
  if (on) document.documentElement.classList.add('calm');
  else applyCalm();
}

function stop(): void {
  S.on = false;
  watch.table = undefined;
  hush(false);
}

function off(grund: 'spiel' | 'fehler'): void {
  S.api?.post({ e: 'tisch', an: false, grund });
  // Die nächste Szene geht auf jeden Fall wieder ganz hinaus, auch wenn sie der letzten gleicht
  S.sig = '';
  S.hits.clear();
  S.drops.clear();
}

/** Baut die Szene und schickt sie, wenn sie sich geändert hat. Außerhalb einer Partie schweigt das Web */
export function flush(): void {
  S.queued = false;
  const v = App.view;
  if (!S.on || !S.api) return;
  if (App.code !== S.code) {
    // Neuer Tisch: seq beginnt neu (v1.md, Szene)
    S.code = App.code;
    S.seq = 0;
    S.sig = '';
    S.off = '';
  }
  if (!v || v.phase === 'lobby') {
    // Kein `an:false` in der Lobby (v1.md 3f88850), die nächste Partie meldet sich neu
    hush(false);
    S.off = '';
    S.hits.clear();
    S.drops.clear();
    return;
  }
  if (v.game !== 'durak') {
    // Hier zeigt die App den Web-Tisch selbst: Bewegung wie eingestellt
    hush(false);
    const key = `${v.game}|${v.games}`;
    if (S.off !== key) {
      S.off = key;
      off('spiel');
    }
    return;
  }
  S.off = '';
  let b;
  try {
    b = buildDurak(v);
  } catch {
    stop();
    return off('fehler');
  }
  hush(true);
  // Sperre (v1.md a86655a): Die Szene geht trotzdem hinaus, ihr Ende bringt eine neue Szene ohne sperre
  const wait = lockWait(b.hits);
  if (wait > 0) {
    b.szene.sperre = true;
    // Ein Zeitgeber reicht, weitere Auslöser während der Sperre stellen ihn nur neu
    if (S.poll) clearTimeout(S.poll);
    S.poll = setTimeout(schedule, wait);
  }
  // Der Vergleich übergeht seq und die Restzeit der Uhr, Swift zählt selbst herunter
  const u = b.szene.uhr as { restMs: number } | undefined;
  const rest = u?.restMs ?? 0;
  if (u) u.restMs = 0;
  const sig = JSON.stringify(b.szene);
  if (u) u.restMs = rest;
  S.hits = b.hits;
  S.drops = b.drops;
  if (sig === S.sig) return;
  S.seq += 1;
  b.szene.seq = S.seq;
  const text = JSON.stringify({ e: 'szene', szene: b.szene });
  if (new TextEncoder().encode(text).length > MAX_BYTES) {
    stop();
    return off('fehler');
  }
  S.sig = sig;
  S.at = Date.now();
  S.api.post(text);
}

const str = (x: unknown): x is string => typeof x === 'string' && x.length > 0 && x.length <= 64;

/** Befehl der Tischsprache, ungeprüft aus der App */
export function command(x: Record<string, unknown>): void {
  switch (x.t) {
    case 'tisch':
      if (x.an === true) {
        if (x.v !== S.api?.v) return off('fehler');
        S.on = true;
        S.sig = '';
        watch.table = schedule;
        schedule();
      } else if (x.an === false) {
        stop();
        S.hits.clear();
        S.drops.clear();
      }
      return;
    case 'antippen':
      return str(x.id) ? tap(x.id) : undefined;
    case 'knopf':
      return str(x.id) ? tap(x.id) : undefined;
    case 'ablegen':
      return str(x.von) && str(x.nach) ? drop(x.von, x.nach) : undefined;
    case 'daneben':
      return away();
  }
}

function fail(v: View | null, r: Reject | null, code?: string, text?: string): void {
  S.api?.post({
    e: 'error',
    op: 'tisch',
    code: code ?? r?.e ?? 'any.unknown',
    text: text ?? rejectText(r, ctxOfView(v)),
  });
}

/**
 * Sperren wie beim Finger: Antwort auf den letzten Zug steht aus (App.busy, auch für dkTapHand und dkButton), ein
 * Ablauf läuft (SEQ.busy), Zeremonie samt Zeitlupe und verborgenem Verlierer, ein Fenster mit Rückfrage (#modal).
 * Der Finger trifft in diesen Lagen nichts oder wird geschluckt, die App bekommt den Grund.
 */
function locked(): boolean {
  return App.busy || SEQ.busy || ceremonyOn() || ZER.slow || !!App.zerHide || !!$opt('#modal > *');
}

/**
 * Wie lange die Eingabe noch gesperrt ist, 0 ohne Sperre. Der Knopfschutz gilt, sobald ein angebotener Knopf der Leiste
 * einen Tipp schlucken würde, er endet genau nach BAR_GUARD_MS. Die übrigen Sperren haben kein festes Ende.
 */
function lockWait(hits: Map<string, Hit>): number {
  if (locked()) return LOCK_POLL_MS;
  for (const h of hits.values())
    if (h.k === 'btn' && DK_BTNS.includes(h.act) && barGuard(h.act)) return BAR.at + BAR_GUARD_MS - Date.now() + 1;
  return 0;
}

/** Hand, Angriff und Knöpfe. Unbekannte Kennungen fallen still weg (v1.md, App an Web) */
function tap(id: string): void {
  const hit = S.on ? S.hits.get(id) : undefined;
  const v = App.view;
  if (!hit || !v) return;
  if (locked()) return fail(v, null, 'tisch.busy', TISCH.busy);
  const api = S.api;
  switch (hit.k) {
    case 'hand': {
      const i = (dkMine(v) ?? []).indexOf(hit.c);
      if (i < 0) return fail(v, rj('any.cardGone'));
      const r = dkWhyNot(v, App.me, hit.c);
      if (r) return fail(v, r);
      api?.mine('tisch', 'dkdefend');
      return dkTapHand(i);
    }
    case 'pair': {
      const D = v.dk;
      const i = D ? D.table.findIndex((p) => p.a === hit.a) : -1;
      if (!D || i < 0) return fail(v, rj('any.cardGone'));
      if (D.table[i].d) return fail(v, rj('dk.beaten'));
      if (dkRole(v) !== 'defend') return fail(v, rj('dk.notDefender', { p: D.def }));
      api?.mine('tisch', 'dkdefend');
      return dkTapTable(i);
    }
    case 'btn':
      return button(v, hit.act);
  }
}

function button(v: View, act: string): void {
  const api = S.api;
  if (DK_BTNS.includes(act)) {
    const kind = act as DkBtn;
    // Die Knopfzeile hat sich gerade geändert: Der Tipp galt vermutlich dem Knopf, der vorher dort stand
    if (barGuard(kind)) return fail(v, null, 'tisch.guard', TISCH.guard);
    const s = dkBtnState(v, kind);
    if (!s.ok) return fail(v, s.why);
    api?.mine('tisch', TYPE[act]);
    return dkButton(kind);
  }
  const type = Object.hasOwn(TYPE, act) ? TYPE[act] : '';
  if (!type) return;
  api?.mine('tisch', type);
  doAct({ type } as Action);
}

/** Ablegen nur als Paar aus der Tabelle, geprüft gegen die aktuelle Ansicht wie beim Ziehen */
function drop(von: string, nach: string): void {
  const k = dropKey(von, nach);
  const d = S.on ? S.drops.get(k) : undefined;
  const v = App.view;
  if (!d || !v) return;
  if (locked()) return fail(v, null, 'tisch.busy', TISCH.busy);
  const r = dkDropOf(v, App.me, { g: 'durak', cards: d.cards }, d.dst);
  if (!r.ok) return fail(v, r.r);
  const a = r.a;
  S.api?.mine('tisch', a.type);
  if (a.type === 'dkdefend') send(a, [a.i]);
  else if (a.type === 'dkattack' || a.type === 'dktransfer') send(a, a.idx);
}

/** Tipp daneben: Auswahl loslassen wie Escape am Tisch */
function away(): void {
  if (!S.on || App.view?.game !== 'durak') return;
  if (!App.ds.idx.length && App.ds.pair == null) return;
  App.ds = { idx: [], pair: null };
  render();
}
