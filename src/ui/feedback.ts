/*
 * Rückmeldungen: Toasts, große Meldungen, Sprechblasen und kleine Einblendungen am Tisch.
 * Was am Tisch passiert, läuft über `emit` mit einer Stufe aus `cueOf` (src/ui/levels.ts). Die Entscheidungen ohne
 * DOM stehen in src/ui/feedback-rules.ts (Stufe im Schub, Ton) und src/ui/band.ts (Lage im Band, wer weicht, wer
 * wartet). Hier wird gemessen und gesetzt.
 */
import { plain, resetSay, say, sayBatch, sentences } from './a11y/say';
import { App } from './app';
import { $, $opt, esc, type Timer } from './dom';
import { render } from './render/index';
import type { Cue, Level } from './levels';
import type { Reject } from '../game/reject';
import { ctxOfView, rejectText } from '../content/texts';
import { LOBBY_TALK } from '../content/texts/seat';
import { CORE_TEXT } from '../content/texts/ui-core';
import { TABLE } from '../content/texts/table';
import type { Rarity } from '../game/cosmetics';
import type { LogEntry } from '../game/types';
import { myMoveNow } from './helpers';
import { sfx, sfxCalm, type SoundName } from './sound';
import { dragCancel } from './table/drag';
import { type BatchState, type Box, fieldAround, levelInBatch, movedEnough, newBatch, toneOf } from './feedback-rules';
import {
  type BandGeo,
  type BandIn,
  bandGeo,
  FIELD_BIG,
  FIELD_MIN,
  firstFit,
  panelText,
  parkedWaits,
  pillStack,
  slotOf,
  type Rect,
  type Span,
  STAGE_DROP,
  stageRoom,
  stageTop,
  tauntFits,
  waitsForBig,
  yieldToBig,
} from './band';
import { annIcon } from './sign';

const ms = (x: number | undefined, d: number) => x || d;

/** Am PC mit Maus heißt es Klicken, sonst Antippen. Erst beim Aufruf gefragt, damit das Modul auch ohne Browser lädt. */
export function skipHint(): string {
  const mouse = typeof matchMedia === 'function' && matchMedia('(hover: hover) and (pointer: fine)').matches;
  return mouse ? CORE_TEXT.skipMouse : CORE_TEXT.skipTouch;
}

export function toast(msg: string, duration?: number): void {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  $('#toasts').appendChild(el);
  setTimeout(
    () => {
      el.style.transition = 'opacity .3s';
      el.style.opacity = '0';
      setTimeout(() => el.remove(), 320);
    },
    ms(duration, 2600),
  );
}

/** Sichtbares Rechteck oder null (ausgeblendete Elemente liefern ein Rechteck aus Nullen). */
function shown(sel: string): DOMRect | null {
  const r = $opt(sel)?.getBoundingClientRect();
  return r && r.height > 0 && r.width > 0 ? r : null;
}

/** Offenes Reaktionsfenster am Handy, Meldungen sollen es nicht verdecken. */
function emotesBox(): Span | null {
  if (!document.body.classList.contains('emoopen')) return null;
  const r = shown('#emotes');
  return r ? { top: r.top, bottom: r.bottom } : null;
}

const emotesTop = (): number => emotesBox()?.top ?? Infinity;

/** Oberkante des eigenen Platzes samt Uhr, die mittig über seinem Rand sitzt. Meldungen bleiben darüber. */
export function meTop(): number | null {
  const me = shown('#me');
  if (!me) return null;
  const c = shown('#me > .clk.mine');
  // Liegt ein Bogen aus dem eigenen Platz über dem Tisch (Pasch-Block oder fremder Block auf kurzen Handys), zählt
  // seine Oberkante, sonst landen Pillen und Band auf seinem Kopf
  const s = shown('#me.pasheet .pblock, #me.pasheet #papeek');
  return Math.min(c && c.top < me.top ? c.top - 4 : me.top, s?.top ?? Infinity);
}

/**
 * Pasch auf kurzen Handys: Liegt ein Bogen aus dem eigenen Platz über dem Tisch (Block oder fremder Block), bleibt für
 * Meldungen nur der Raum zwischen Gegnern und Bogen. Null ohne Bogen, Kartenspiele haben keinen.
 */
function sheetGap(): Span | null {
  const s = shown('#me.pasheet .pblock, #me.pasheet #papeek');
  return s ? { top: oppsBottom() ?? 0, bottom: s.top } : null;
}

/** Liegt eine gesetzte kleine Meldung neben dem Raum über dem Bogen (auf den Gegnern oder auf dem Bogen)? */
function offSheetGap(el: HTMLElement): boolean {
  const g = sheetGap();
  if (!g || !el.isConnected) return false;
  const r = restBox(el);
  return r.top < g.top - 0.5 || r.bottom > g.bottom + 0.5;
}

/**
 * Grund und Automatisches, die über dem Bogen keinen Platz haben, stehen klein auf dem Kopf des eigenen Platzes
 * (Name und Punkte), so lange sie stehen. Weder Gegner noch Block werden verdeckt.
 */
function pinOnHead(el: HTMLElement): void {
  const head = shown('#me .mehead') ?? shown('#me');
  if (!head) return;
  el.classList.add('slim');
  el.style.top = `${Math.round((head.top + head.bottom) / 2 - el.offsetHeight / 2)}px`;
}

/** Sitzt jemand am Tisch, mit eigenem Platz? Sonst gibt es weder Spielfläche noch Band. */
const atTable = (): boolean => document.body.classList.contains('ingame') && !!$opt('#table') && !!shown('#me');

/**
 * Unterkante der Gegner für Band und kleine Meldungen. Gekippte Kacheln (Sticker) und ihr Wert darunter ragen aus
 * #opps, sie zählen mit, sonst landen Meldungen ein paar Pixel auf ihnen. Die Spielfläche (fieldBox) misst weiter
 * nur #opps.
 */
function oppsBottom(): number | null {
  let bottom = shown('#opps')?.bottom ?? null;
  for (const el of document.querySelectorAll('#opps .opp, #opps .opp > .val')) {
    const r = el.getBoundingClientRect();
    if (r.height > 0) bottom = Math.max(bottom ?? 0, r.bottom);
  }
  return bottom;
}

/**
 * Freie Spielfläche zwischen Gegnern und eigenem Platz, ungeprüft auf ihre Höhe. Meldungen liegen nur dort, damit
 * sie weder die eigenen Karten noch die Gegner verdecken.
 */
export function fieldBox(): Box | null {
  if (!document.body.classList.contains('ingame')) return null;
  const table = $opt('#table');
  const opps = $opt('#opps');
  const me = $opt('#me');
  if (!table || !opps || !me) return null;
  const t = table.getBoundingClientRect();
  const top = Math.max(t.top, opps.getBoundingClientRect().bottom) + 6;
  const bottom = Math.min(t.bottom, meTop() ?? me.getBoundingClientRect().top, emotesTop()) - 6;
  return { left: t.left, top, width: t.width, height: Math.max(0, bottom - top) };
}

/** Die Spielfläche, wenn sie mindestens `min` hoch ist (Standard: dieselbe Schwelle wie für das Band), sonst null. */
function fieldRect(min = FIELD_MIN): Box | null {
  const f = fieldBox();
  return f && f.height >= min ? f : null;
}

/**
 * Unterkante des Inhalts der Mitte (Stapel, Ablage, Regelzeile), soweit er über dem eigenen Platz liegt. Der leere
 * untere Rand der Mitte zählt nicht: Auf hohen Handys wächst sie (fit.css), dort ist Platz für das Band.
 */
function pileBottom(limit: number): number | null {
  let bottom: number | null = null;
  for (const el of document.querySelectorAll<HTMLElement>('#center *')) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && r.bottom <= limit) bottom = Math.max(bottom ?? 0, r.bottom);
  }
  return bottom;
}

/** Gemessene Kanten des Bands samt seiner Breite (so breit wie der eigene Platz). */
function bandIn(): (BandIn & { left: number; width: number }) | null {
  const v = App.view;
  if (!v || !atTable()) return null;
  const me = shown('#me');
  if (!me) return null;
  const table = shown('#table');
  const swap = v.phase === 'swap';
  const head = shown('#me .swhead');
  // Erster Inhalt im eigenen Platz: Kopf mit Name oder die runden Knöpfe in den Ecken (am Handy)
  const firsts = ['#me .mehead', '#me .swhead', '#emofab', '#logfab']
    .map((q) => shown(q)?.top)
    .filter((x): x is number => x !== undefined);
  // So breit wie der eigene Platz, damit lange Titel nicht in vier Zeilen umbrechen. In der Tauschrunde reicht die
  // Bühne auf den Kopf am Platz, dort bleiben die runden Knöpfe in den Ecken (am Handy) frei
  const fl = swap ? shown('#emofab') : null;
  const fr = swap ? shown('#logfab') : null;
  const x0 = Math.max(me.left, fl ? fl.right + 6 : -Infinity);
  const x1 = Math.min(me.right, fr ? fr.left - 6 : Infinity);
  // Steht die eigene Uhr über dem Rand, hängen kleine Meldungen über ihr
  const top = meTop() ?? me.top;
  return {
    opps: Math.max(table?.top ?? 0, oppsBottom() ?? 0),
    pile: swap || myMoveNow(v) ? pileBottom(top) : null,
    me: top,
    head: Math.min(...firsts, top),
    deep: swap && head ? head.bottom : top,
    emotes: emotesBox(),
    lines: [...document.querySelectorAll<HTMLElement>('#center .cnt')]
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.height > 0 && r.width > 0)
      .map((r) => ({ top: r.top, bottom: r.bottom })),
    left: x0,
    width: x1 - x0,
  };
}

/**
 * Das Band, wenn Meldungen gerade dort stehen: am eigenen Zug, in der Tauschrunde oder ohne genug Spielfläche
 * (src/ui/band.ts). Sonst null, dann gilt die Spielfläche. Mit `min` 0 gibt der Stapel nicht nach (Spruch für sich).
 */
function bandNow(min?: number): { g: BandGeo; left: number; width: number; pile: number | null } | null {
  const v = App.view;
  if (!v || !atTable()) return null;
  const f = fieldBox();
  // Gier und Klingelstreich haben zu acht wenig frei: Die Spielfläche schnitte lange Meldungen ab, das Band lässt den
  // Spruch weg. „Gleichzeitig!“ mit zwei langen Namen braucht bei 320 px Breite rund 180 px. Bei Rausschmiss füllt das
  // Brett die Spielfläche, dort immer das Band
  const low = v.game === 'gier' ? FIELD_BIG : v.game === 'glocke' ? 180 : v.game === 'raus' ? Infinity : 0;
  const flat = !!f && f.height < low;
  const field = f && !flat ? f.height : 0;
  if (slotOf({ swap: v.phase === 'swap', myMove: myMoveNow(v), field }) !== 'band') return null;
  const b = bandIn();
  return b ? { g: bandGeo(b, min), left: b.left, width: b.width, pile: b.pile } : null;
}

/** Rausschmiss: Das Brett füllt die Spielfläche und hat kein Etikett. Alles steht oben, nie auf Becher und Würfel */
const onBoard = (): boolean => App.view?.game === 'raus';

/**
 * Kleine Meldungen (Kurzhinweis, Grund, Automatisches) stehen immer oben am Etikett des Stapels, auch am eigenen Zug,
 * in allen Spielen gleich (User 28.11.2026, Durak 101 und 103). Es steht ohnehin nur eine gleichzeitig (pillTurn).
 * Im Band bleiben Sprüche, in der Tauschrunde und ohne genug Spielfläche auch die kleinen Meldungen.
 */
const hintUp = (): boolean => App.view?.phase !== 'swap' && !!fieldRect();
const bandFor = (el: HTMLElement): ReturnType<typeof bandNow> =>
  (el.classList.contains('fieldlbl') || el.classList.contains('nopelbl')) && hintUp()
    ? null
    : bandNow(soloTaunt(el) ? 0 : undefined);

/** Steht gerade eine große Meldung im Band? Dann warten Hinweise und Sprüche (waitsForBig). */
const bigInBand = (): boolean => !!$opt('#announce.band .ann:not(.out)');

/**
 * Lage einer Meldung nach dem Einblenden. Während der Pop-Animation ist das gemessene Rechteck verschoben und
 * verkleinert, deshalb aus der gesetzten Lage und der Höhe ohne Transform.
 */
function restBox(el: HTMLElement): { top: number; bottom: number } {
  const top = parseFloat(el.style.top) || el.getBoundingClientRect().top;
  return { top, bottom: top + el.offsetHeight };
}

/** Bühne im Band: Sprüche und Hinweis mit Spruch. Alles andere (Hinweis, Grund) ist eine kleine Meldung. */
const onStage = (el: HTMLElement): boolean => el.classList.contains('tauntlbl');
/** Spruch ohne Hinweis darin. Ohne Platz unter dem Stapel bleibt er weg (tauntFits) */
const soloTaunt = (el: HTMLElement): boolean => onStage(el) && !el.classList.contains('combo');
const noRoom = (el: HTMLElement): boolean => {
  const band = soloTaunt(el) ? bandFor(el) : null;
  return !!band && !tauntFits(band.g, band.pile, el.offsetHeight);
};
/** Rang einer kleinen Meldung im Band (src/ui/band.ts, pillStack): Grund, Automatisches (urgent), Hinweis */
const rankOf = (el: HTMLElement): 0 | 1 | 2 =>
  el.classList.contains('nopelbl') ? 2 : el.dataset.urgent === '1' ? 1 : 0;

/** Kleine Meldungen, die gerade im Band stehen (älteste zuerst) */
const bandPills = (but?: HTMLElement): HTMLElement[] =>
  [...document.querySelectorAll<HTMLElement>('#fly .mid.band')].filter(
    (o) => o !== but && !onStage(o) && !o.classList.contains('out') && o.style.top !== '-999px',
  );
/** Dazu die kleinen Meldungen oben (hintUp): Gibt der Stapel nach, weicht ihnen die Bühne wie den kleinen im Band */
const stagePills = (): Span[] =>
  [...bandPills(), ...document.querySelectorAll<HTMLElement>('#fly :is(.fieldlbl, .nopelbl).mid:not(.band):not(.out)')]
    .filter((o) => o.style.top !== '-999px')
    .map(restBox);

type Mode = 'cap' | 'center';
/** Wie lange eine Meldung steht und ob sie zum Schluss ausblendet (sonst blendet ihre Animation selbst aus) */
interface Life {
  ms: number;
  fade: boolean;
}

/**
 * Meldungen, die im Band warten: auf das Ende einer großen Meldung (`big`) oder, als verdrängtes Automatisches, bis
 * kein Grund und nichts anderes Automatisches mehr steht (`room`), oder bis über dem Pasch-Bogen Platz für ihre Höhe
 * `h` ist (`sheet`). Ihre Lebensdauer zählt erst ab dem Zeigen.
 */
const WAIT: { el: HTMLElement; mode: Mode; life: Life; at: number; kind: 'big' | 'room' | 'sheet'; h?: number }[] = [];
/** Länger wartet niemand, danach ist die Meldung überholt */
const WAIT_MAX = 6000;
/** Lebensdauer jeder gezeigten Meldung samt Uhr, damit eine verdrängte später mit voller Dauer wiederkommt */
const LIFE = new WeakMap<HTMLElement, { life: Life; t?: Timer }>();

/**
 * Wohin mit einer Meldung in der Spielfläche?
 * Kleine Hinweise (`cap`) sitzen genau auf dem Label "Stapel" (bei Schnautz "Mitte"): gleiche Unterkante, es wird
 * überdeckt. Sprüche (`center`) stehen mittig wie die großen Meldungen. Mehrere gleichzeitig reihen sich darunter.
 * Im Band gelten die Regeln aus src/ui/band.ts. `urgent` (Grund, Automatisches) wartet nie auf eine große Meldung.
 * Gibt `false` zurück, wenn kein Tisch zu sehen ist.
 */
function placeMessage(el: HTMLElement, mode: Mode, life: Life, urgent = false): boolean {
  if (!atTable()) return false;
  ensureResize();
  el.classList.add('mid');
  el.dataset.mode = mode;
  if (urgent) el.dataset.urgent = '1';
  if (waitsForBig({ band: !!bandFor(el), bigLive: bigInBand(), urgent })) {
    WAIT.push({ el, mode, life, at: Date.now(), kind: 'big' });
    return true;
  }
  // Ein frischer Grund bleibt stehen (pillTurn), die Pille kommt danach
  if (el.matches('.fieldlbl') && freshReason($opt('#fly .nopelbl:not(.out)'))) {
    park(el);
    return true;
  }
  showMessage(el, mode, life);
  return true;
}

function showMessage(el: HTMLElement, mode: Mode, life: Life, at = Date.now()): void {
  el.style.top = '-999px';
  $('#fly').appendChild(el);
  const own = { life } as { life: Life; t?: Timer };
  LIFE.set(el, own);
  positionMessage(el, mode, true);
  if (noRoom(el)) {
    el.remove();
    return;
  }
  // Schneidet ein Spruch Grund oder Hinweis, weicht er, egal wer zuerst da war. Ohne Platz daneben kommt er danach
  const cut = (t: HTMLElement): boolean => {
    const box = restBox(t);
    return stagePills().some((p) => p.top < box.bottom && p.bottom > box.top);
  };
  for (const t of document.querySelectorAll<HTMLElement>('#fly .tauntlbl.mid:not(.out)')) {
    if (t !== el && cut(t)) positionMessage(t, 'center');
    if (cut(t)) park(t);
  }
  // Schon beim Setzen verdrängt und geparkt: Die Uhr läuft erst, wenn sie wirklich zu sehen ist
  if (!el.isConnected) return;
  // Hinweise und Sprüche, die eine große Meldung schneiden, warten auf ihr Ende, auch in der Spielfläche
  if (rankOf(el) === 0 && yieldToBig(bigRects(), [pillRect(el)]).length) {
    el.remove();
    WAIT.push({ el, mode, life, at, kind: 'big' });
    return;
  }
  // Offener Pasch-Bogen ohne Platz darüber: Hinweise und Sprüche warten, bis er zu ist, Grund und Automatisches
  // stehen klein auf dem Kopf des eigenen Platzes
  if (offSheetGap(el)) {
    if (rankOf(el) === 0) {
      const h = el.offsetHeight;
      el.remove();
      WAIT.push({ el, mode, life, at, kind: 'sheet', h });
      return;
    }
    pinOnHead(el);
  }
  own.t = setTimeout(() => {
    if (!life.fade) {
      el.remove();
      flushWait();
      return;
    }
    el.classList.add('out');
    setTimeout(() => {
      el.remove();
      flushWait();
    }, 320);
  }, life.ms);
}

/** Kleine Meldung kurz ausblenden, dann weg (verdrängt im Band oder unter einer neuen großen Meldung) */
function fade(o: HTMLElement): void {
  o.classList.add('out');
  setTimeout(() => o.remove(), 320);
}

/** Grund und Automatisches, die gerade im Band stehen (verdrängtes Automatisches wartet darauf) */
const urgentLive = (): number => bandPills().filter((o) => rankOf(o) > 0).length;

/**
 * Verdrängtes Automatisches nicht verwerfen, sondern parken: Es kommt mit voller Dauer, sobald kein Grund und nichts
 * anderes Automatisches mehr im Band steht (CLAUDE.md: Was automatisch passiert, wird gemeldet).
 */
function park(el: HTMLElement): void {
  const own = LIFE.get(el);
  clearTimeout(own?.t);
  el.remove();
  el.dataset.parked ??= String(Date.now());
  WAIT.push({
    el,
    mode: el.dataset.mode === 'center' ? 'center' : 'cap',
    life: own?.life ?? { ms: 1800, fade: false },
    at: Number(el.dataset.parked),
    kind: 'room',
  });
}

/**
 * Wartende Meldungen zeigen, sobald die große Meldung im Band vorbei ist (oder das Band nicht mehr gilt), geparktes
 * Automatisches, sobald im Band Platz ist.
 */
function flushWait(): void {
  if (!WAIT.length) return;
  const band = !!bandNow();
  const big = !!$opt('#announce .ann:not(.out)');
  const now = Date.now();
  for (const w of WAIT.splice(0)) {
    if (now - w.at > WAIT_MAX || !atTable()) continue;
    const gap = w.kind === 'sheet' ? sheetGap() : null;
    const waits =
      w.kind === 'room'
        ? parkedWaits({ band, urgentLive: band ? urgentLive() : 0 }) || !!$opt('#fly .nopelbl:not(.out)')
        : w.kind === 'sheet'
          ? !!gap && gap.bottom - gap.top < (w.h ?? 0)
          : big;
    if (waits) WAIT.push(w);
    else showMessage(w.el, w.mode, w.life, w.at);
  }
}

/**
 * Setzt eine Meldung aus placeMessage an ihren Platz (`fresh`: sie erscheint gerade). Auch nach dem Zeichnen über
 * realignFeedback.
 */
function positionMessage(el: HTMLElement, mode: Mode, fresh = false): void {
  const band = bandFor(el);
  el.classList.toggle('band', !!band);
  if (band) {
    el.style.left = `${Math.round(band.left + band.width / 2)}px`;
    el.style.setProperty('--bw', `${Math.round(band.width - 8)}px`);
    if (onStage(el)) {
      el.style.removeProperty('min-width');
      const pills = stagePills();
      const h = el.offsetHeight;
      const top = stageTop(band.g, h, stageRoom(band.g, pills, h), pills);
      el.style.top = `${Math.round(top)}px`;
      return;
    }
    // Lange Hinweise (Namen mit 16 Zeichen) etwas kleiner, wenn sie dadurch in eine Zeile passen
    el.classList.remove('slim');
    const line = parseFloat(getComputedStyle(el).lineHeight) || 15;
    if (el.clientHeight > line * 1.5) {
      el.classList.add('slim');
      if (el.clientHeight > line * 1.5) el.classList.remove('slim');
    }
    // Alle kleinen Meldungen im Band zusammen setzen: Ein neuer Grund rückt nach unten, die anderen weichen
    const all = [...bandPills(el), el];
    const stack = pillStack(
      band.g,
      all.map((o) => ({ h: o.offsetHeight, prio: rankOf(o) })),
    );
    all.forEach((o, i) => {
      const top = stack.tops[i];
      if (top !== null) o.style.top = `${top}px`;
    });
    for (const i of stack.evict) {
      const old = all[i];
      // Automatisches wartet und kommt später, Hinweise blenden aus
      if (rankOf(old) === 1) {
        park(old);
        continue;
      }
      fade(old);
    }
    // Die große Meldung im Band weicht der neuen kleinen und lässt dafür eher ihren Spruch weg (bigYields)
    const ann = $opt('#announce.band');
    if (fresh && rankOf(el) > 0) bigYields();
    else if (ann?.querySelector('.ann:not(.out)')) placeStage(ann, band);
    return;
  }
  const area = fieldRect() ?? fieldRect(0);
  if (!area) return;
  el.style.removeProperty('--bw');
  el.style.removeProperty('min-width');
  el.classList.remove('slim');
  el.style.left = `${Math.round(area.left + area.width / 2)}px`;
  let h = el.offsetHeight;
  const cap = shown('#center .cap');
  // Etwas Luft zu den Pillen unter den Gegnern
  const opps = (oppsBottom() ?? area.top) + 3;
  let top =
    mode === 'cap' && (cap || onBoard())
      ? Math.max(opps, (cap?.bottom ?? 0) - h)
      : area.top + Math.max(0, (area.height - h) / 2);
  const taken = [...document.querySelectorAll<HTMLElement>('#fly .mid')]
    .filter((o) => o !== el && !o.classList.contains('out') && o.style.top !== '-999px')
    .map(restBox);
  taken.sort((p, q) => p.top - q.top);
  for (const o of taken) if (top < o.bottom + 4 && top + h > o.top - 4) top = o.bottom + 4;
  // Ist das Reaktionsfenster offen, rückt die Meldung darüber
  const limit = emotesTop() - 6;
  if (top + h > limit) top = Math.max(opps, limit - h);
  el.style.top = `${Math.round(top)}px`;
  // Der Ring des 4er-Fensters rechts oben am Stapel bleibt frei: Reicht die Meldung auf seine Höhe, rückt sie links
  // daneben. Auch ohne Ring, sonst springt sie, wenn das Fenster aufgeht oder schließt
  const ring = shown('#wincd') ?? ringSpot();
  const w = el.offsetWidth;
  const x = area.left + area.width / 2;
  if (ring && top < ring.bottom + 4 && top + h > ring.top - 4 && x + w / 2 > ring.left - 4 && x - w / 2 < ring.right) {
    const nx = Math.max(area.left + w / 2 + 4, ring.left - 4 - w / 2);
    el.style.left = `${Math.round(nx)}px`;
    // Zu breit für den Platz neben dem Ring (langer Grund am kleinen Handy): darüber, dafür etwas kleiner
    if (nx + w / 2 > ring.left - 3) {
      el.classList.add('slim');
      h = el.offsetHeight;
      el.style.top = `${Math.round(Math.max(opps - 1, Math.min(top, ring.top - 3 - h)))}px`;
    }
  }
  if (fresh && rankOf(el) > 0) bigYields();
}

/**
 * Grund und Automatisches liegen über der großen Meldung, sie weicht ihnen aus (src/ui/band.ts): in der Spielfläche
 * über oder unter sie (fieldAround), im Band neben sie. Bleibt dort nicht einmal ihr ganzer Titel, schließt sie (nie
 * die Zeremonie).
 */
function bigYields(): void {
  const ann = $opt('#announce');
  if (!ann?.querySelector('.ann:not(.out)')) return;
  const band = bandNow();
  if (!band) placeInField(ann);
  else if (!placeStage(ann, band) && !ANN.cur?.cls) skipAnnouncement();
}

/**
 * Wo der Ring des 4er-Fensters bei Shithead stünde: 30 px rund, mittig auf der rechten Kante des Stapels, bündig mit
 * seiner Oberkante (shithead-flow.css, .pile .wincd).
 */
function ringSpot(): { left: number; right: number; top: number; bottom: number } | null {
  const p = App.view?.game === 'shithead' ? shown('#center .pile') : null;
  return p && { left: p.right - 15, right: p.right + 15, top: p.top, bottom: p.top + 30 };
}

/** Inline-Maße einer festen Ebene, um die Lage vor und nach dem Zeichnen zu vergleichen. */
const boxOfStyle = (el: HTMLElement): Box => ({
  left: parseFloat(el.style.left) || 0,
  top: parseFloat(el.style.top) || 0,
  width: parseFloat(el.style.width) || 0,
  height: parseFloat(el.style.height) || 0,
});

/**
 * Passt eine große Meldung nicht ins Band, fallen ganze Teile weg (STAGE_DROP: erst der Spruch, dann die
 * Unterzeile, zuletzt die zweite Titelzeile), statt mitten in einer Zeile abgeschnitten zu werden. Gibt die Höhe
 * der gewählten Fassung zurück.
 */
function fitAnn(a: HTMLElement, avail: number): number {
  const drops = STAGE_DROP.filter(Boolean);
  a.classList.remove(...drops);
  const heights: number[] = [];
  for (const c of STAGE_DROP) {
    if (c) a.classList.add(c);
    heights.push(a.offsetHeight);
    if (heights[heights.length - 1] <= avail) break;
  }
  const i = firstFit(heights, avail);
  a.classList.remove(...STAGE_DROP.slice(i + 1).filter(Boolean));
  return heights[i];
}

/**
 * Große Meldung im Band: so breit wie der eigene Platz, Lage nach stageTop, nie über den Stapel hinaus. Gibt zurück,
 * ob sie sauber steht: ganzer Titel (nicht `d-t2`), passt in ihren Platz und liegt unter keiner kleinen Meldung.
 */
function placeStage(el: HTMLElement, band: { g: BandGeo; left: number; width: number }): boolean {
  const { g } = band;
  const prev = boxOfStyle(el);
  Object.assign(el.style, {
    left: `${Math.round(band.left)}px`,
    width: `${Math.round(band.width)}px`,
    right: 'auto',
    bottom: 'auto',
    height: 'auto',
  });
  const anns = [...el.querySelectorAll<HTMLElement>('.ann:not(.out)')];
  const pills = stagePills();
  // Erst die volle Höhe, dann der Platz neben den kleinen Meldungen, dann was davon hineinpasst
  const lay = () => {
    let full = 0;
    for (const a of anns) {
      a.classList.remove(...STAGE_DROP.filter(Boolean));
      full = Math.max(full, a.offsetHeight);
    }
    const room = stageRoom(g, pills, full);
    const avail = Math.max(0, room.bottom - room.top);
    let h = 0;
    for (const a of anns) h = Math.max(h, fitAnn(a, avail));
    return { room, avail, h, top: stageTop(g, h, room, pills) };
  };
  for (const a of anns) a.style.removeProperty('min-width');
  const fit = lay();
  const { room, avail, h } = fit;
  // Ganz oben im Band reicht die geneigte Ecke (Sticker) sonst bis an die Pillen der Gegner: wenn Platz ist, 2 px tiefer
  const top = fit.top > g.zone.top + 0.5 ? fit.top : Math.max(fit.top, Math.min(fit.top + 2, room.bottom - h));
  const whole =
    h <= avail + 1 &&
    !anns.some((a) => a.classList.contains('d-t2')) &&
    !pills.some((p) => p.top < top + h - 1 && p.bottom > top + 1);
  const next = { left: band.left, top, width: band.width, height: Math.min(h, room.bottom - top) };
  // Nur verschieben, wenn sich die Lage spürbar ändert, sonst flackert es bei jedem Zeichnen. Die alte Lage bleibt
  // aber nur, wenn die neue Meldung darunter ganz Platz hat. Die Höhe kommt immer von der neuen Meldung, sonst
  // schneidet die alte Ebene sie unten ab
  const keep = prev.top && !movedEnough(prev, next) && prev.top + h <= room.bottom + 0.5;
  const box = keep ? { ...prev, height: h } : next;
  Object.assign(el.style, {
    left: `${Math.round(box.left)}px`,
    top: `${Math.round(box.top)}px`,
    width: `${Math.round(box.width)}px`,
    height: `${Math.round(box.height)}px`,
  });
  return whole;
}

/**
 * Legt die Ebene der großen Meldungen genau über die Spielfläche. Ist es dort eng, wird die Meldung kompakter.
 * Bin ich am Zug oder in der Tauschrunde (oder ist die Spielfläche zu klein), steht sie im Band (placeStage).
 * Wechselt die Lage, während eine Meldung steht, blendet sie sich nicht noch einmal ein (Klasse `still`). Eine neue
 * große Meldung in der Spielfläche blendet kleine aus, die sie schneidet (fadeUnder).
 */
function placeInField(el: HTMLElement | null): void {
  // Blendet die Meldung gerade aus, bleibt sie, wo sie ist (sonst schrumpft die Ebene auf einen Balken)
  if (!el?.querySelector('.ann:not(.out)')) return;
  ensureResize();
  const was = el.classList.contains('band') ? 'band' : el.classList.contains('field') ? 'field' : '';
  // Gerade erst eingehängt (annNext), noch nie gesetzt
  const fresh = [...el.querySelectorAll<HTMLElement>('.ann:not(.out)')].some((a) => !a.dataset.shown);
  const top0 = el.style.top;
  const band = bandNow();
  if (band) {
    const same = was === 'band';
    el.classList.add('band');
    el.classList.remove('field', 'tight');
    if (!same) el.style.top = '';
    placeStage(el, band);
  } else {
    for (const a of el.querySelectorAll<HTMLElement>('.ann')) a.style.removeProperty('min-width');
    const f = fieldRect() ?? (atTable() ? fieldRect(0) : null);
    const put = (r: Box | null): void => {
      const cls = { field: !!r, band: false, tight: !!r && r.height < 220 };
      const same = Object.entries(cls).every(([k, on]) => el.classList.contains(k) === on);
      for (const [k, on] of Object.entries(cls)) el.classList.toggle(k, on);
      if (!r) {
        ['left', 'top', 'width', 'height', 'right', 'bottom'].forEach((k) => el.style.removeProperty(k));
      } else if (!same || !el.style.top || movedEnough(boxOfStyle(el), r)) {
        Object.assign(el.style, {
          left: `${Math.round(r.left)}px`,
          top: `${Math.round(r.top)}px`,
          width: `${Math.round(r.width)}px`,
          height: `${Math.round(r.height)}px`,
          right: 'auto',
          bottom: 'auto',
        });
      }
    };
    // Grund und Automatisches in der Spielfläche liegen obenauf, die große Meldung weicht ihnen aus
    const urgent = [...document.querySelectorAll<HTMLElement>('#fly .mid:not(.band):not(.out)')]
      .filter((o) => rankOf(o) > 0 && o.style.top !== '-999px')
      .map(restBox);
    put(f && fieldAround(f, urgent));
    // Eine neue große Meldung hat Vorrang: Kleine an der Stapelkante, die sie schneidet, blenden aus. Sonst stünde
    // etwa „… wirft eine Bombe ein“ auf ihrem Zeichen. Das gilt auch, wenn sie erst beim nächsten Zeichnen dorthin
    // rückt
    if (fresh || el.style.top !== top0) fadeUnder();
  }
  const now = el.classList.contains('band') ? 'band' : el.classList.contains('field') ? 'field' : '';
  for (const a of el.querySelectorAll<HTMLElement>('.ann')) {
    if (a.dataset.shown && was !== now) a.classList.add('still');
    a.dataset.shown = '1';
  }
}

/**
 * Hinweise (`cap`) und Sprüche (`center`) in der Spielfläche, die eine große Meldung schneidet, blenden aus
 * (src/ui/band.ts, yieldToBig). Die große tritt an ihre Stelle, etwa die Revanche-Forderung über dem Ergebnisblatt.
 * Beide aus der gesetzten Lage ohne Transform, denn beide springen gerade erst auf. Grund und Automatisches bleiben,
 * ihnen weicht die große Meldung (bigYields).
 */
function fadeUnder(): void {
  const pills = [...document.querySelectorAll<HTMLElement>('#fly .mid:not(.band):not(.out)')].filter(
    (o) => o.style.top !== '-999px' && rankOf(o) === 0,
  );
  for (const i of yieldToBig(bigRects(), pills.map(pillRect))) fade(pills[i]);
}

/**
 * Große Meldungen aus der gesetzten Lage ohne Transform, die Ebene schneidet ab. Dazu oben und unten, was ihre
 * Neigung im Sticker-Look (bis 3 Grad) an den Ecken herausragen lässt.
 */
function bigRects(): Rect[] {
  const layer = $opt('#announce');
  if (!layer) return [];
  const box = layer.getBoundingClientRect();
  return [...layer.querySelectorAll<HTMLElement>('.ann:not(.out)')].map((a) => {
    const tilt = a.offsetWidth * 0.027;
    return {
      left: Math.max(box.left, box.left + a.offsetLeft),
      top: Math.max(box.top, box.top + a.offsetTop) - tilt,
      right: Math.min(box.right, box.left + a.offsetLeft + a.offsetWidth),
      bottom: Math.min(box.bottom, box.top + a.offsetTop + a.offsetHeight) + tilt,
    };
  });
}

/** Kleine Meldungen stehen mittig auf ihrer gesetzten Lage (translateX(-50%)) */
function pillRect(o: HTMLElement): Rect {
  const x = parseFloat(o.style.left) || 0;
  return { left: x - o.offsetWidth / 2, right: x + o.offsetWidth / 2, ...restBox(o) };
}

/** Größenwechsel richtet laufende Meldungen neu aus. Erst beim ersten Gebrauch angemeldet, nicht beim Laden. */
let resizeOn = false;
let resizeRaf = 0;
function ensureResize(): void {
  if (resizeOn || typeof window === 'undefined') return;
  resizeOn = true;
  window.addEventListener('resize', () => {
    cancelAnimationFrame(resizeRaf);
    resizeRaf = requestAnimationFrame(realignFeedback);
  });
}

/** Große Meldung in der Tischmitte. `title` und `sub` sind HTML und müssen bereits escaped sein. */
export interface Announcement {
  icon?: string;
  tone?: '' | 'gold' | 'red' | 'wood' | 'sea' | 'brown';
  title: string;
  sub?: string;
  ms?: number;
  /** Zusätzliche Klasse, etwa für die Zeremonie */
  cls?: string;
  /** Satz für den Vorleser, reiner Text. Er kommt erst, wenn die Meldung erscheint, nie früher als der Bildschirm */
  say?: string;
  /** Wenn die Meldung erscheint und wenn sie endet (übersprungen oder abgelaufen) */
  onShow?: () => void;
  onEnd?: (skipped: boolean) => void;
}

export const ANN = {
  q: [] as Announcement[],
  busy: false,
  curEnd: 0,
  el: null as HTMLElement | null,
  t: undefined as Timer | undefined,
  /** Die Meldung, die gerade steht */
  cur: null as Announcement | null,
};

/** Laufende Meldung beenden und ihren Abschluss genau einmal melden. */
function endCur(skipped: boolean): void {
  const o = ANN.cur;
  ANN.cur = null;
  o?.onEnd?.(skipped);
}

/** Nicht mehr am Tisch (Lobby, Startseite): Was ein Zeitgeber noch nachreicht, erscheint nicht mehr (Punkt 82). */
const offGame = (): boolean => !document.body.classList.contains('ingame');

/** Alle Meldungen weg, dazu alles in der Effekt-Ebene #fly (Flüge, Sprechblasen, Hinweise, Konfetti). */
export function resetAnnouncements(): void {
  $opt('#fly')?.replaceChildren();
  ANN.q = [];
  clearTimeout(ANN.t);
  ANN.busy = false;
  ANN.curEnd = 0;
  ANN.el = null;
  WAIT.length = 0;
  endCur(true);
  $('#announce').innerHTML = '';
  resetSay(0);
}

/** Wartende Meldungen einer Art verwerfen, die laufende davon schließen. */
export function dropAnnouncements(cls: string): void {
  ANN.q = ANN.q.filter((o) => o.cls !== cls);
  if (ANN.cur?.cls === cls) skipAnnouncement();
}

export function announce(o: Announcement): void {
  if (offGame()) return;
  ANN.q.push(o);
  if (!ANN.busy) annNext();
}

/** Wie lange laufen die Meldungen noch (aktuelle plus Warteschlange)? */
export function annLeft(): number {
  return ANN.q.reduce((t, o) => t + ms(o.ms, 1700) + 260, Math.max(0, ANN.curEnd - Date.now()));
}

/** Ergebnisfenster erst zeigen, wenn alle Meldungen durch sind. */
export function holdForAnnouncements(extra = 250): void {
  App.holdUntil = Math.max(App.holdUntil, Date.now() + annLeft() + extra);
}

/**
 * Nach einer kleinen Meldung am Rundenende: Das Blatt wartet, bis sie weg ist (ohne Spruch 1,7 s). Sie erscheint erst
 * nach dem Zeichnen (emit), das dauert auf langsamen Geräten, deshalb zählt die Zeit ab da noch einmal.
 */
export function holdForSmall(): void {
  const wait = (): void => void (App.holdUntil = Math.max(App.holdUntil, Date.now() + 1900));
  wait();
  setTimeout(wait, 60);
}

function annNext(): void {
  const o = ANN.q.shift();
  if (!o) {
    ANN.busy = false;
    ANN.curEnd = 0;
    ANN.el = null;
    // Was im Band auf das Ende gewartet hat, kommt jetzt
    flushWait();
    return;
  }
  ANN.busy = true;
  ANN.curEnd = Date.now() + ms(o.ms, 1700) + 240;
  const el = document.createElement('div');
  el.className = `ann ${o.tone ?? ''} ${o.cls ?? ''}`.trim();
  el.innerHTML =
    (o.icon ? `<div class="ann-ic">${annIcon(o.icon)}</div>` : '') +
    `<div class="ann-t">${o.title}</div>` +
    (o.sub ? `<div class="ann-s">${o.sub}</div>` : '');
  el.title = skipHint();
  el.addEventListener('click', skipAnnouncement);
  // Erst einhängen, dann setzen: Im Band hängt die Lage von der Höhe der Meldung ab
  $('#announce').appendChild(el);
  placeInField($('#announce'));
  ANN.el = el;
  ANN.cur = o;
  ANN.t = setTimeout(() => annClose(false), ms(o.ms, 1700));
  if (o.cls !== 'zer') sfxCalm('msg', 500);
  o.onShow?.();
  // Nach onShow: Die Zeremonie gibt dort erst den Verlierer frei (App.zerHide)
  if (o.say) say(o.say, 'big');
}

function annClose(skipped = false): void {
  const el = ANN.el;
  if (!el) return;
  ANN.el = null;
  endCur(skipped);
  el.classList.add('out');
  setTimeout(() => {
    el.remove();
    annNext();
  }, 240);
}

/** Laufende Meldung überspringen (Antippen, Klicken, Esc). */
export function skipAnnouncement(): void {
  clearTimeout(ANN.t);
  ANN.curEnd = Date.now();
  annClose(true);
  if (App.holdUntil > Date.now()) {
    App.holdUntil = Date.now() + annLeft() + 300;
    if (App.holdT) clearTimeout(App.holdT);
    App.holdT = setTimeout(render, App.holdUntil - Date.now() + 30);
  }
}

/** Hält das Ergebnisfenster zurück, solange noch Animationen oder Meldungen laufen. */
export function holdOverlay(): boolean {
  const left = App.holdUntil - Date.now();
  if (left <= 0) return false;
  $('#overlay').innerHTML = '';
  if (App.holdT) clearTimeout(App.holdT);
  App.holdT = setTimeout(() => {
    App.holdT = null;
    render();
  }, left + 30);
  return true;
}

/** Bereich eines Spielers am Tisch (eigener Platz oder Gegner), in der Lobby sein Platz-Sticker (W28). */
export const panelFor = (pid: string | null | undefined): HTMLElement | null =>
  offGame()
    ? $opt(`#seats .lseat[data-pid="${CSS.escape(pid ?? '')}"]`)
    : pid === App.me
      ? $opt('#me')
      : $opt(`.opp[data-pid="${CSS.escape(pid ?? '')}"]`);

export function shakeEl(el: HTMLElement): void {
  el.classList.remove('shake');
  void el.offsetWidth;
  el.classList.add('shake');
}

export function shakePanel(pid: string | undefined): void {
  const el = panelFor(pid);
  if (el) shakeEl(el);
}

function addTemp(parent: HTMLElement, tag: string, cls: string, text: string, life: number): HTMLElement {
  const el = document.createElement(tag);
  el.className = cls;
  el.textContent = text;
  parent.appendChild(el);
  setTimeout(() => el.remove(), life);
  return el;
}

/**
 * Sprechblase an einem Platz (src/ui/bubble.ts, lädt beim ersten Mal nach). In der Lobby am Platz-Sticker, ist der
 * gerade nicht zu sehen (Handy, Reiter Spiel), als Toast mit Namen.
 */
export function chatBubble(pid: string | undefined, text: string, tier?: Rarity): void {
  if (offGame() && !panelFor(pid)?.getClientRects().length) {
    const name = App.view?.players.find((p) => p.id === pid)?.name;
    if (name && !$('#scr-lobby').hidden) toast(LOBBY_TALK.toast(name, text));
    return;
  }
  // Das Stück lädt nach: Ist der Bildschirm bis dahin gewechselt (Tisch und Lobby), bleibt die Blase weg
  const off = offGame();
  import('./bubble').then(
    (m) => {
      if (offGame() === off) m.chatBubble(pid, text, tier);
    },
    () => undefined,
  );
}

/** Name vor dem Satz wie am Tisch üblich: „Lena nimmt 5 Karten“, für einen selbst „Du nimmst 5 Karten“. */
export function labelText(pid: string | undefined, text: string, mineText?: string): string {
  const me = !!pid && pid === App.me;
  const name = !pid ? '' : me ? TABLE.meTile.me : (App.view?.players.find((p) => p.id === pid)?.name ?? '');
  return `${name} ${me && mineText ? mineText : text}`.trim();
}

/** Ein Grund zum eigenen Tipp, der noch keine 1,2 s steht, war noch nicht zu lesen */
const freshReason = (o: HTMLElement | null): boolean =>
  !!o?.matches('.nopelbl') && Date.now() - Number(o.dataset.at) < 1200;

/** Pillen-Meldungen: immer nur eine, danach 2 s Pause. Was in die Pause fällt, entfällt (User 28.11.2026). */
export const PILL_GAP_MS = 2000;
const PILL = { at: 0 };
const PILLS = '#fly :is(.fieldlbl, .nopelbl):not(.out)';

/**
 * Darf jetzt eine Pille kommen? Gezählt werden nur Meldungen zum Spielgeschehen, Automatisches kommt immer. Die neue
 * ersetzt, was gerade steht, auch einen Grund zum eigenen Tipp.
 */
function pillTurn(force: boolean): boolean {
  const busy = Date.now() - PILL.at < PILL_GAP_MS || !!document.querySelector('#fly .fieldlbl:not(.out)');
  if (!force && busy) return false;
  document.querySelectorAll<HTMLElement>(PILLS).forEach((o) => freshReason(o) || o.remove());
  PILL.at = Date.now();
  return true;
}

/**
 * Kurzer Hinweis, wer gerade was getan hat ("Heinzi nimmt 5 Karten"). Er erscheint in der Spielfläche,
 * damit er keinen Gegner verdeckt, bin ich am Zug im Band über dem eigenen Platz. Es steht immer nur einer da
 * (pillTurn). `mineText` ist die Form für einen selbst ("Du nimmst 5 Karten"). Still, den Ton entscheidet `emit`.
 * `urgent` (Automatisches) wartet nicht auf eine große Meldung im Band und liegt über ihr.
 */
export function floatLabel(pid: string | undefined, text: string, mineText?: string, urgent = false): void {
  if (offGame() || !pillTurn(urgent)) return;
  const f = document.createElement('div');
  f.className = 'fieldlbl';
  f.textContent = labelText(pid, text, mineText);
  if (placeMessage(f, 'cap', { ms: 1800, fade: false }, urgent)) return;
  // Ohne Spielfläche direkt am Platz, für einen selbst in der Du-Form
  const el = panelFor(pid);
  if (el) addTemp(el, 'span', 'floatlbl', panelText(!!pid && pid === App.me, text, mineText), 1600);
}

/**
 * Gründe früherer Ablehnungen ausblenden (src/ui/band.ts: ein Grund weicht sonst nie). Ein frischer Grund bleibt, bis
 * er zu lesen war: Er kann zu einem Tipp während des Ablaufs gehören, dessen eigener Zug erst danach gemeldet wird.
 */
function dropReasons(): void {
  for (const o of document.querySelectorAll<HTMLElement>('#fly .nopelbl:not(.out)')) {
    if (freshReason(o)) continue;
    o.classList.add('out');
    setTimeout(() => {
      o.remove();
      // Geparktes Automatisches hat jetzt Platz
      flushWait();
    }, 320);
  }
}

/** Eine Meldung dieser Art ersetzt die vorige, auch eine, die noch wartet. */
function dropLabel(cls: string): void {
  document.querySelector(`#fly .${cls}`)?.remove();
  for (let i = WAIT.length - 1; i >= 0; i--) if (WAIT[i].el.classList.contains(cls)) WAIT.splice(i, 1);
}

/** Einblendung über einem Element, die nicht beim nächsten Rendern verschwindet. Still, den Ton entscheidet `emit`. */
export function fixedLabel(cls: string, text: string, anchor: Element | null, duration = 2400, dy = 10): void {
  if (!anchor || !text || offGame()) return;
  dropLabel(cls);
  // Ein Grund zum eigenen Tipp kommt immer und ersetzt die Pille, die gerade steht, ohne eine Pause auszulösen.
  // Automatisches wartet, bis der Grund weg ist
  if (cls === 'nopelbl')
    document
      .querySelectorAll<HTMLElement>('#fly .fieldlbl:not(.out)')
      .forEach((o) => (rankOf(o) ? park(o) : o.remove()));
  const f = document.createElement('div');
  f.className = cls;
  f.textContent = text;
  f.dataset.at = String(Date.now());
  // Sprüche und Hinweise stehen in der Spielfläche oder im Band wie die anderen Meldungen, nie über Gegnern.
  // Der Grund einer Ablehnung kommt sofort und liegt oben
  if (placeMessage(f, cls === 'tauntlbl' ? 'center' : 'cap', { ms: duration, fade: true }, cls === 'nopelbl')) return;
  const r = anchor.getBoundingClientRect();
  f.style.left = `${r.left + r.width / 2}px`;
  f.style.top = `${r.top - dy}px`;
  $('#fly').appendChild(f);
  setTimeout(() => {
    f.classList.add('out');
    setTimeout(() => f.remove(), 320);
  }, duration);
}

export const tauntLabel = (text: string, duration = 2800): void =>
  fixedLabel('tauntlbl', text, $opt('#center') ?? $opt('#me'), duration, 12);

/**
 * Hinweis und Spruch als eine Meldung (im Band): oben fett, wer was getan hat, darunter der Spruch. So kann keins von
 * beiden dem anderen weichen.
 */
function comboLabel(hint: string, taunt: string, duration = 2800): void {
  dropLabel('tauntlbl');
  const f = document.createElement('div');
  f.className = 'tauntlbl combo';
  const a = document.createElement('b');
  a.className = 'hint';
  a.textContent = hint;
  const b = document.createElement('span');
  b.className = 'tt';
  b.textContent = taunt;
  f.append(a, b);
  placeMessage(f, 'center', { ms: duration, fade: true });
}

export function boomFx(ch: string, el: Element | null): void {
  if (!el || offGame()) return;
  const r = el.getBoundingClientRect();
  const f = document.createElement('div');
  f.className = 'fxboom';
  f.textContent = ch;
  f.style.left = `${r.left + r.width / 2}px`;
  f.style.top = `${r.top + r.height / 2}px`;
  $('#fly').appendChild(f);
  setTimeout(() => f.remove(), 1100);
}

/**
 * Eine Rückmeldung für `emit`. `text` ist der Satz für andere ohne Namen („nimmt 7 Karten“), der Name kommt davor.
 * Ohne `pid` steht `text` allein. Große Meldungen brauchen ihn auch, wird eine davon zu mittel, steht er klein da.
 */
export interface Msg {
  pid?: string;
  text: string;
  /** Form für einen selbst („nimmst 7 Karten“) */
  mine?: string;
  /** Wen es trifft. Bin ich das, sagt es auch der Vorleser, sonst sähe es nur, wer den Tisch sieht */
  to?: string;
  /** Nur groß */
  icon?: string;
  tone?: Announcement['tone'];
  /** Nur groß, HTML und bereits maskiert. Ohne Titel steht der Satz da */
  title?: string;
  /** Nur groß, HTML und bereits maskiert */
  sub?: string;
  ms?: number;
  /** Spruch dazu, wenn die Stufe einen vorsieht (`cue.taunt`). Groß steht er in der Meldung, sonst daneben */
  taunt?: string;
  /** Klang des Ereignisses. Er ersetzt bei klein und mittel den leisen Meldeton */
  sfx?: SoundName;
  /** So viele ms später klingt er, etwa das Urteil nach der Klingel */
  sfxIn?: number;
  /** Nur groß: Ergebnisfenster zurückhalten, bis die Meldungen durch sind (Zusatz in ms) */
  hold?: number;
  /** Kleine und mittlere Meldungen erscheinen nach dem Zeichnen (Standard 60 ms) */
  delay?: number;
  /** Klein und mittel als Toast statt am Tisch, etwa solange das Ergebnisblatt offen ist */
  toast?: boolean;
  /** Hilft nur bis zum eigenen Zug („Zieh vom Stapel“). Die App lässt ihn danach fallen, statt ihn nachzureichen (W112) */
  now?: true;
  /** Es geht um mich, für die App, wenn kein `pid` dabei steht (Uhr abgelaufen) */
  me?: true;
  /** Danebengegriffen, für die App: der Platz wackelt (W131) */
  miss?: true;
}

/** Merkt sich, ob in diesem Schub schon ein großer Moment lief und ob Kürzen erlaubt ist. */
let BATCH: BatchState = newBatch();

/**
 * Neuer Schub von Logeinträgen (effects und der Shithead-Ablauf rufen das vorne auf): Der große Moment ist wieder
 * frei. Steht ein Ende im Schub, wird nichts gekürzt (feedback-rules.ts).
 */
export function beginBatch(fresh: readonly LogEntry[] = []): void {
  BATCH = newBatch(fresh);
  sayBatch(fresh.reduce((mx, e) => Math.max(mx, e.n), 0));
}

/** Der Shithead-Ablauf hat sein Großes (Verbrennen, Bombe) schon gezeigt: Es zählt für den Zug mit. */
export function noteBig(): void {
  BATCH.big = true;
}

/** Eine Meldung am Tisch für den Rahmen der App (W10): Stufe nach „ein Großes pro Schub“, Logart oder `hint` */
export interface CueEvent {
  level: Level;
  kind: string;
}

type CueFn = (c: CueEvent, m: Msg) => void;
const cueFns = new Set<CueFn>();

/** Hörer für jede Meldung über `emit` (Brücke, Haptik und Klang am Rahmen, W81: Text für den Tisch der App). Gibt das Abmelden zurück. */
export function onCue(fn: CueFn): () => void {
  cueFns.add(fn);
  return () => cueFns.delete(fn);
}

/**
 * Zeigt eine Rückmeldung in ihrer Stufe. Groß ist `announce`, mittel und klein sind Hinweise in der Spielfläche.
 * Ein zweites großes Ereignis im selben Schub, das kein Takt ist, wird mittel. Den Ton entscheidet die Stufe:
 * klein still (außer `cue.sound` oder eigener Klang), mittel mit Klang, groß mit Meldeton.
 */
/** Meldung nur an die Hörer (App). Für Sätze, die am Web-Tisch ein eigenes Label haben und nicht über emit laufen */
export function tellCue(c: CueEvent, m: Msg): void {
  for (const fn of cueFns)
    try {
      fn(c, m);
    } catch {
      // Ein Hörer der Brücke darf die Meldung am Tisch nicht verhindern
    }
}

/** Kleiner Satz ohne Anlass im Verlauf: Label am Web-Tisch, Meldung in der App */
export function tellSmall(text: string, label = tauntLabel): void {
  tellCue({ level: 'small', kind: 'hint' }, { text });
  label(text);
}

export function emit(cue: Cue | null, m: Msg): void {
  if (!cue) return;
  // Etwas Eigenes ist passiert (ein Zug hat geklappt, die Uhr hat für mich gezogen): Der Grund einer früheren
  // Ablehnung ist erledigt und macht im Band Platz
  if (m.pid && m.pid === App.me) dropReasons();
  const level = levelInBatch(cue, BATCH);
  const taunt = cue.taunt && m.taunt ? m.taunt : '';
  // Ohne den Spruch, den diese Stufe nicht zeigt, sonst sagt die App ihn trotzdem (W81)
  tellCue({ level, kind: cue.kind ?? 'hint' }, { ...m, taunt });
  const tone = toneOf(cue, level, m.sfx);
  if (tone.sfx && m.sfxIn) setTimeout(sfx, m.sfxIn, tone.sfx);
  else if (tone.sfx) sfx(tone.sfx);
  else if (tone.calm) sfxCalm('msg', 500, 0.7);
  if (level === 'big') {
    const sub = (m.sub ?? '') + (taunt ? `<span class="tt">${esc(taunt)}</span>` : '');
    const title = m.title ?? esc(labelText(m.pid, m.text, m.mine));
    // Der Vorleser sagt Große zuerst und Eigenes, sonst nur der Bildschirm. Große erst, wenn sie erscheinen (annNext)
    announce({
      icon: m.icon,
      tone: m.tone,
      title,
      sub: sub || undefined,
      ms: m.ms,
      say: sentences(plain(title), plain(m.sub ?? '')),
    });
    if (m.hold !== undefined) holdForAnnouncements(m.hold);
    return;
  }
  if (App.me && (m.pid === App.me || m.to === App.me)) say(labelText(m.pid, m.text, m.mine), 'mine');
  setTimeout(() => smallMsg(m, taunt, !!cue.sound), m.delay ?? 60);
}

/**
 * Mittel und klein: der Hinweis, im Band mit dem Spruch als eine Meldung. Steht der Hinweis oben (hintUp, auch am
 * eigenen Zug), kommt der Spruch für sich, in der Spielfläche mittig, im Band auf der Bühne. Automatisches (`urgent`)
 * wartet nicht auf eine große Meldung im Band.
 */
function smallMsg(m: Msg, taunt: string, urgent: boolean): void {
  if (m.toast) {
    toast(labelText(m.pid, m.text, m.mine));
    return;
  }
  if (taunt && bandNow() && (!hintUp() || onBoard())) {
    comboLabel(labelText(m.pid, m.text, m.mine), taunt);
    return;
  }
  // Anleitungen ohne Platz (Cabo-Hinweise, Notizen) und eigene Meldungen warten nicht auf die 2-s-Pause
  floatLabel(m.pid, m.text, m.mine, urgent || !m.pid || m.pid === App.me);
  if (taunt) tauntLabel(taunt);
}

/**
 * Laufende Ansagen und Hinweise nach dem Zeichnen neu an die Spielfläche setzen, so wie `markClocks` die Uhren
 * nachzieht. Läuft am Ende von `render()` und bei Größenwechsel. Verschoben wird nur, was sich um mehr als ein
 * paar Pixel bewegt hat oder zwischen Band und Spielfläche wechselt.
 */
export function realignFeedback(): void {
  const ann = $opt('#announce');
  if (ann?.firstElementChild) placeInField(ann);
  flushWait();
  const live = [...document.querySelectorAll<HTMLElement>('#fly .mid:not(.out)')].filter(
    (el) => el.dataset.mode === 'cap' || el.dataset.mode === 'center',
  );
  if (!live.length) return;
  const was = live.map((el) => ({ box: boxOfStyle(el), band: el.classList.contains('band') }));
  // Der Reihe nach neu setzen, älteste zuerst, damit die Stapel dieselbe Ordnung behalten
  for (const el of live) el.style.top = '-999px';
  live.forEach((el, i) => {
    // Unterwegs geparkt oder verdrängt (positionMessage im Band)
    if (!el.isConnected || el.classList.contains('out')) return;
    positionMessage(el, el.dataset.mode as 'cap' | 'center');
    if (noRoom(el)) {
      // Dort ausblenden, wo er stand, sonst springt er noch auf den Stapel
      Object.assign(el.style, { left: `${was[i].box.left}px`, top: `${was[i].box.top}px` });
      fade(el);
      return;
    }
    // Geht der Pasch-Bogen auf und darüber ist kein Platz: Hinweise und Sprüche blenden aus, Grund und Automatisches
    // rücken klein auf den Kopf des eigenen Platzes
    if (offSheetGap(el)) {
      if (rankOf(el) === 0) fade(el);
      else pinOnHead(el);
      return;
    }
    const now = boxOfStyle(el);
    const old = was[i];
    if (old.band === el.classList.contains('band') && !movedEnough(old.box, now)) {
      el.style.left = `${old.box.left}px`;
      el.style.top = `${old.box.top}px`;
    }
  });
}

/** Zuletzt angetippte Karten oder Knöpfe je Aktion, damit eine Ablehnung das Richtige wackeln lässt. */
export const TAP = { act: '', sel: [] as string[], at: 0 };

/** Merkt sich, was zur Aktion gehört (Selektoren, weil das nächste Zeichnen die Elemente ersetzt). */
export function noteTap(act: string, sel: readonly string[]): void {
  TAP.act = act;
  TAP.sel = [...sel];
  TAP.at = Date.now();
}

/**
 * Grund am Tisch (src/ui/reject-show.ts, lädt beim ersten Mal nach). `act` ist der Typ der abgelehnten Aktion.
 * Gehört die Ablehnung zum abgelegten Geist (Ziehen), fliegt er sofort zurück, statt 2,5 Sekunden zu warten.
 */
export function showReject(r: Reject, act?: string | null, fallback?: string): void {
  dragCancel('reject', act);
  // Fehlt das Stück (offline, neue Version online), kommt der Grund wenigstens als Toast
  void import('./reject-show')
    .then((m) => m.showReject(r, act, fallback))
    .catch(() => toast(rejectText(r, ctxOfView(App.view), fallback)));
}
