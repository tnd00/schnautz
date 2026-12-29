/*
 * Wurfgeschosse fliegen im Bogen zu jemandem und landen dort je nach Ding (Landungen im nachgeladenen toss-land.ts).
 * Ein Wurf ist nur ein Logeintrag, alles Sichtbare lebt hier im Browser mit eigenen Timern, nie an CSS-Animationen.
 */
import { EMOTES, EMOTES_ALL, TOSS_ALL, TOSS_GAP_MS, TOSS_ICON, TOSS_ITEMS } from '../game/constants';
import { SEAT } from '../content/texts/seat';
import { TOSS_TEXT, UI_TEXT, type TossText } from '../content/texts/ui-sheets';
import { isStd, menuOf, stdOf, type CosmListArt } from '../game/cosmetics';
import FW from '../assets/cosmetics/emote/feuerwerk.webp';
import FW_STILL from '../assets/cosmetics/emote/feuerwerk-still.webp';
import type { Cosm, LogEntry, Player, TossApp, TossItem, View } from '../game/types';
import { App } from './app';
import { pics, signOf } from './pics';
import { isApp } from './native';
import { burst } from './burst';
import { carouselRelease, carouselShow, offscreen } from './carousel';
import { $, $opt, esc, reduceMotion, type Timer } from './dom';
import { LS } from './storage';
import { haptic } from './a11y/haptic';
import { cosmSay, say } from './a11y/say';
import { emit, shakeEl } from './feedback';
import { cueOf } from './levels';
import { seatOrder } from './helpers';
import { calm } from './prefs';
import { hasSample, wantSample, type SampleName } from './samples';
import { sfx, sfxCalm, type SoundName } from './sound';

type TossStd = Exclude<TossItem, TossApp>;
/** Ein Wurf nur aus der App (AW3): Texte und Farben kommen mit cosm-pics, bis dahin die des Standardteils */
const std = (item: TossItem): TossStd => (Object.hasOwn(TOSS_TEXT, item) ? item : stdOf('wurf', item)) as TossStd;
/** Eintrag einer nachgeladenen Tabelle nur mit eigenem Schlüssel (Projektregel hasOwn) */
const own = <T>(t: Readonly<Record<string, T>> | undefined, k: string): T | undefined =>
  t && Object.hasOwn(t, k) ? t[k] : undefined;
export const tossText = (item: TossItem): TossText => own(pics()?.TOSS_APP_TEXT, item) ?? TOSS_TEXT[std(item)];

export type TossEntry = Extract<LogEntry, { k: 'toss' }>;

/** Landungen (toss-land.ts) laden mit dem ersten Wurf nach, der Flug davor dauert lang genug */
type Land = typeof import('./toss-land');
let LAND: Land | null = null;
let landWait: Promise<Land> | null = null;
const landing = (): Promise<Land> => {
  landWait ??= import('./toss-land').then(
    (m) => (LAND = m),
    (e: unknown) => {
      landWait = null;
      throw e;
    },
  );
  return landWait;
};
/** Lädt das Stück der Landungen gerade? Dann lädt ein Fehler die Seite nicht neu (vite:preloadError in main.ts) */
export const landLoading = (): boolean => !!landWait && !LAND;

interface TossMark {
  item: TossItem;
  by: string;
  at: number;
  until: number;
  t: Timer;
}

export const TOSS = {
  marks: new Map<string, TossMark[]>(),
  /** Zählt bei resetToss hoch: Flüge und Landungen von vorher verfallen (nichts läuft über der Lobby weiter) */
  gen: 0,
  hintAt: 0,
  sfxAt: 0,
  flights: 0,
  /** Eigener Wurf auf eine Kachel am Rand: Flug erst, wenn das Karussell fertig gedreht hat */
  waitUntil: 0,
  back: null as Timer | null,
  /** Für wen die kleine Wurfleiste offen ist */
  pick: null as string | null,
  /** Frame, in dem die Wurfleiste ihrer Kachel im Karussell nachrückt */
  follow: 0,
};

/** W38: eigene Kosmetik aus der Ansicht, fehlt ohne App (dann gilt überall der Standard) */
export const myCosm = (): Cosm | undefined => App.view?.players.find((p) => p.id === App.view?.me)?.cosm;

/**
 * Plätze je Menü (plaetze-app, 15.12.2026): 12 Reaktionen, 8 Würfe, 8 Klänge. Mehr als der Standard (10, 6, 6) gibt
 * es nur mit eigener Liste aus der App, dann stehen sie im Handy-Menü 6x2 bzw. 4x2, unter der Kachel 4x2 und im
 * Ergebnisblatt in zwei Reihen (fit.css, feedback.css, Schwellen per :has(:nth-child)). Die Webseite bleibt bei 10, 6, 6
 */
export const MENU_MAX: Readonly<Record<CosmListArt, number>> = { emote: 12, wurf: 8, klang: 8, phrase: 12 };

/**
 * Eigenes Menü einer Art: die eigene Liste aus allem, was es gibt, ohne Liste nur der Standard, nie mehr als Plätze.
 * In der App: ohne Liste nur das Freie des Katalogs (isStd, seit KW3 auch für Emotes und Klänge), auf der Webseite
 * die freien (TOSS_FREE, PHRASE_FREE, der ganze alte Standard)
 */
export function myMenu<T extends string>(art: CosmListArt, std: readonly T[], all: readonly T[]): readonly T[] {
  const m = menuOf(myCosm(), art, all);
  const base = isApp() ? std.filter((x) => isStd(art, x)) : std;
  // Ohne eigene Liste gibt menuOf `all` selbst zurück (tests/unit/cosm-fx.test.ts). Dev-Menü „Kosmetik an“ (Merker
  // allcosm, src/dev/cosm-all.ts): die ganze Liste ohne Grenze
  return (m === all ? base : m).slice(0, LS.get('allcosm', false) ? undefined : MENU_MAX[art]);
}

/** Wurfdinge als Bild (cosm-pics.ts, sobald nachgeladen), bis dahin als Zeichen */
const picOf = (item: TossItem): string | undefined => pics()?.wurfPic(item);
const img = (src: string): string => `<img class="ti" src="${src}" alt="" draggable="false">`;
/** Inhalt eines Wurfdings als HTML */
export const tossFace = (item: TossItem): string => {
  const u = picOf(item);
  return u ? img(u) : TOSS_ICON[item];
};
/** Inhalt eines Emotes als HTML, das Feuerwerk ruht im Menü als Standbild */
export const emoteFace = (e: string): string => {
  const u = pics()?.emoteStill(e) ?? (e === 'feuerwerk' ? FW_STILL : undefined);
  return u ? img(u) : signOf(e);
};
/** Klang beim Aufschlag: Tomate, Ei, Herz und Hase wie bisher, die anderen ihre eigene Aufnahme (lädt beim Abwurf) */
const SFX_OF: Readonly<Record<TossItem, SoundName>> = {
  tomato: 'splat',
  egg: 'crack',
  poo: 'wurf_kackhaufen',
  crown: 'wurf_krone',
  heart: 'love',
  bunny: 'smack',
  gummihuhn: 'wurf_gummihuhn',
  konfetti: 'wurf_konfetti',
  wasserbombe: 'wurf_wasserbombe',
  torte: 'wurf_torte',
  schneeball: 'wurf_schneeball',
  pokal: 'wurf_pokal',
  melone: 'wurf_melone',
  sternschnuppe: 'wurf_sternschnuppe',
  kuerbis: 'wurf_kuerbis',
  bombe: 'wurf_bombe',
  eselsmuetze: 'wurf_eselsmuetze',
  becher: 'wurf_becher',
  wolle: 'wurf_wolle',
  koffer: 'wurf_koffer',
};
/** Bis die eigene Aufnahme geladen ist (erster Wurf, weniger Bewegung ohne Flug), spielt der Klang von früher */
const SFX_FALLBACK: Readonly<Partial<Record<TossItem, SoundName>>> = {
  poo: 'plop',
  crown: 'crown',
  gummihuhn: 'smack',
  konfetti: 'love',
  wasserbombe: 'splat',
  torte: 'splat',
  schneeball: 'plop',
  pokal: 'crown',
  melone: 'splat',
  sternschnuppe: 'crown',
  kuerbis: 'splat',
  bombe: 'splat',
  eselsmuetze: 'plop',
  becher: 'plop',
  wolle: 'plop',
  koffer: 'plop',
};
const sfxOf = (item: TossItem): SoundName => {
  const s = SFX_OF[item];
  return s.startsWith('wurf_') && !hasSample(s as SampleName) ? (SFX_FALLBACK[item] ?? s) : s;
};
const FLY_MS = 650;
const MAX_MARKS = 3;
const MAX_FLIGHTS = 8;

const nameOf = (pid: string): string =>
  pid === App.me ? UI_TEXT.toss.me : (App.view?.players.find((p) => p.id === pid)?.name ?? '');

/** Wo steht diese Person gerade? Ergebniszeile, eigener Platz oder Gegnerkachel. `edge`: nicht ganz zu sehen. */
export function tossAnchor(pid: string): { el: HTMLElement; edge: boolean; mark: boolean } | null {
  // Lobby (W28): der Platz-Sticker, solange er zu sehen ist (am Handy steht sonst der Reiter Spiel)
  if (!inGame()) {
    const seat = $opt(`#seats .lseat[data-pid="${CSS.escape(pid)}"]`);
    return seat?.getClientRects().length ? { el: seat, edge: false, mark: true } : null;
  }
  const modal = $opt('#overlay .modal');
  if (modal) {
    const row = modal.querySelector<HTMLElement>(`[data-pid="${CSS.escape(pid)}"]`);
    if (row) return { el: row, edge: false, mark: true };
    const h = modal.querySelector<HTMLElement>('h2');
    return h ? { el: h, edge: true, mark: false } : null;
  }
  if (pid === App.me) {
    const el = $opt('#me .mehead .nm') ?? $opt('#me .swhead b') ?? $opt('#me');
    return el ? { el, edge: false, mark: true } : null;
  }
  const box = $opt(`#opps .opp[data-pid="${CSS.escape(pid)}"]`);
  return box ? { el: box, edge: offscreen(box), mark: true } : null;
}

const inGame = (): boolean => document.body.classList.contains('ingame');

/** Punkt am nächsten Rand der Gegnerleiste, für Kacheln, die gerade nicht im Bild sind. */
export function clampToOpps(r: DOMRect): { x: number; y: number } {
  const o = $('#opps').getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const x = Math.min(Math.max(cx, o.left + 8, 8), Math.min(o.right - 8, window.innerWidth - 8));
  return { x, y: Math.min(Math.max(r.top + r.height / 2, o.top + 10), o.bottom - 10) };
}

function centerOf(a: { el: HTMLElement; edge: boolean }): { x: number; y: number } {
  const r = a.el.getBoundingClientRect();
  if (a.edge && a.el.matches('.opp')) return clampToOpps(r);
  return { x: r.left + r.width / 2, y: r.top + Math.min(r.height / 2, 60) };
}

/** Wer ein Ziel hat, steht in der Auswahl, in Sitzreihenfolge. */
export function tossTargets(v: View | null): Player[] {
  if (!v) return [];
  return seatOrder(v).filter((p) => p.id !== App.me && !!tossAnchor(p.id));
}

/** Neuer Wurf aus dem Verlauf: fliegen lassen und am Ziel festkleben. */
export function playToss(e: TossEntry): void {
  const to = tossAnchor(e.to);
  if (!to) return;
  void landing().catch(() => undefined);
  const snd = SFX_OF[e.item];
  if (snd.startsWith('wurf_')) void wantSample(snd as SampleName);
  const mine = e.p === App.me;
  const gen = TOSS.gen;
  const start = (): void => {
    // Während der Wurf aufs Karussell wartete, ging es in die Lobby oder vom Tisch
    if (gen !== TOSS.gen) return;
    // W96: Ruhig nur, weil die App den nativen Tisch zeigt (hush in src/native/tisch)? Dort fliegt das Ding, der
    // Aufschlag samt Klang wartet so lange
    if (reduceMotion() && !calm()) {
      setTimeout(() => gen === TOSS.gen && land(e), FLY_MS);
      return;
    }
    const goal = tossAnchor(e.to);
    if (reduceMotion() || TOSS.flights >= MAX_FLIGHTS) {
      // Auch ohne Flug: Ist das Ziel nicht im Bild, sagt nur das Schild, wen es traf
      if (goal?.edge) edgeLabel(centerOf(goal), e);
      land(e);
      return;
    }
    const fromA = e.p ? tossAnchor(e.p) : null;
    if (!goal) return;
    const a = fromA ? centerOf(fromA) : { x: window.innerWidth / 2, y: window.innerHeight };
    const b = centerOf(goal);
    fly(a, b, e.item, goal.edge, () => {
      if (goal.edge) edgeLabel(b, e);
      land(e);
    });
  };
  const wait = mine ? TOSS.waitUntil - Date.now() : 0;
  if (wait > 0) setTimeout(start, wait);
  // Das Rollen steht im Stück der Landungen, beim allerersten Wurf ist es noch unterwegs
  else if (e.item === 'wolle' && !LAND) void landing().then(start, start);
  else start();
}

function fly(
  a: { x: number; y: number },
  b: { x: number; y: number },
  item: TossItem,
  fade: boolean,
  onLand: () => void,
) {
  const el = document.createElement('div');
  el.className = `tossfly ${item}`;
  // Schmuck: Den Wurf sagt der Vorleser an (playToss)
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = tossFace(item);
  el.style.left = `${a.x}px`;
  el.style.top = `${a.y}px`;
  $('#fly').appendChild(el);
  TOSS.flights++;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const arc =
    item === 'poo' || item === 'bunny' || item === 'bombe' || item === 'koffer'
      ? 150
      : item === 'crown' || item === 'heart' || item === 'pokal'
        ? 40
        : 70;
  const spin =
    item === 'tomato' || item === 'egg'
      ? 540
      : item === 'gummihuhn' || item === 'schneeball' || item === 'becher' || item === 'koffer'
        ? 360
        : item === 'poo' || item === 'wasserbombe'
          ? 200
          : item === 'bombe'
            ? 270
            : 0;
  const frames: Keyframe[] = [
    { transform: 'translate(-50%, -50%) scale(.7) rotate(0deg)', opacity: 0.9 },
    {
      transform: `translate(calc(-50% + ${dx / 2}px), calc(-50% + ${dy / 2 - arc}px)) scale(1.15) rotate(${spin / 2}deg)`,
      opacity: 1,
      offset: 0.5,
    },
    {
      transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(${item === 'poo' ? '1.2, .8' : '1'}) rotate(${spin}deg)`,
      opacity: fade ? 0 : 1,
    },
  ];
  let done = false;
  const gen = TOSS.gen;
  const finish = (): void => {
    if (done) return;
    done = true;
    TOSS.flights = Math.max(0, TOSS.flights - 1);
    el.remove();
    if (gen === TOSS.gen) onLand();
  };
  const an =
    item === 'wolle' && LAND
      ? LAND.roll(el, dx, dy, fade, FLY_MS)
      : el.animate(frames, { duration: FLY_MS, easing: 'cubic-bezier(.3,.1,.5,1)', fill: 'forwards' });
  an.onfinish = finish;
  setTimeout(finish, FLY_MS + 400);
}

/** Ziel ist nicht im Bild: kleines Schild am Rand, wen es getroffen hat. */
function edgeLabel(p: { x: number; y: number }, e: TossEntry): void {
  const l = document.createElement('div');
  l.className = 'tosslbl';
  l.setAttribute('aria-hidden', 'true');
  l.innerHTML = `${tossFace(e.item)} ${esc(nameOf(e.to))}`;
  l.style.left = `${Math.min(Math.max(p.x, 50), window.innerWidth - 50)}px`;
  l.style.top = `${p.y}px`;
  $('#fly').appendChild(l);
  setTimeout(() => l.remove(), 1200);
}

function land(e: TossEntry): void {
  const now = Date.now();
  const gen = TOSS.gen;
  void landing()
    .then((L) => {
      if (gen !== TOSS.gen) return;
      const a = tossAnchor(e.to);
      // Was die Kachel verlässt (Spritzer, Funken, Hase …) fliegt frei, das Ziel wackelt, nicht in Fenstern
      if (a) {
        const b = centerOf(a);
        const modal = !!$opt('#overlay .modal');
        const k = scaleOf(a.el);
        const sit = L.bodyOf(e.item, k, true)?.dy ?? 0;
        L.burst(
          $('#fly'),
          e.item,
          b.x,
          b.y,
          k,
          reduceMotion(),
          modal ? null : a.el,
          sit < 0 ? sitIn(a.el, sit, 56 * k) : undefined,
        );
      }
      // Der Körper (Klecks, Krone) bleibt als Markierung, so lange wie seine Landung
      const life = L.LAND_MS[e.item];
      const list = (TOSS.marks.get(e.to) ?? []).filter((m) => m.until > now);
      while (list.length >= MAX_MARKS) clearTimeout(list.shift()!.t);
      const mark: TossMark = {
        item: e.item,
        by: e.p ?? '',
        at: now,
        until: now + life,
        t: setTimeout(() => expire(e.to, mark), life),
      };
      list.push(mark);
      TOSS.marks.set(e.to, list);
      markTosses();
    })
    // Fehlt das Stück, landet nichts sichtbar, Klang und Ansage kommen trotzdem
    .catch(() => undefined);
  const mine = e.p === App.me;
  const hitMe = e.to === App.me;
  if (now - TOSS.sfxAt >= 400) {
    TOSS.sfxAt = now;
    sfx(sfxOf(e.item), mine || hitMe ? 1 : 0.5);
  }
  if (hitMe) hitMeFx(e.item);
  // Würfe zwischen anderen leise ansagen, wie den Chat (Treffer auf mich sagt der Block danach)
  cosmSay((m) => m.sayToss(e));
  if (hitMe && e.p && now - TOSS.hintAt >= 1500) {
    TOSS.hintAt = now;
    // emit sagt nur Eigenes vor, der Wurf kommt von jemand anderem, betrifft aber mich
    say(`${nameOf(e.p)} ${tossText(e.item).hit}`, 'mine');
    const v = App.view;
    if (v)
      emit(cueOf(e, { prev: v, v, fresh: [e], me: App.me, seqd: false }), {
        pid: e.p,
        text: tossText(e.item).hit,
        delay: 0,
      });
  }
  if (mine) {
    if (TOSS.back) clearTimeout(TOSS.back);
    TOSS.back = setTimeout(() => {
      TOSS.back = null;
      carouselRelease();
    }, 1500);
  }
}

/** Farben der Spritzer, wenn es mich trifft */
const HIT_COLORS: Readonly<Record<TossStd, readonly string[]>> = {
  tomato: ['#e0362b', '#ff7a66', '#b21c16'],
  egg: ['#ffcb2e', '#f8f3e4', '#f6a91d'],
  poo: ['#7a4a1f', '#9c6b3a', '#5e3714'],
  crown: ['#f3cd7d', '#ffe9a8', '#d6a24a'],
  heart: ['#ff5a78', '#ff9db0', '#e0365a'],
  bunny: ['#f6efdf', '#ffd1dc', '#e8dccb'],
  gummihuhn: ['#f6b23e', '#ff8a3d', '#ffe3a8'],
  konfetti: ['#ff5a78', '#3ec7c2', '#7c5cff', '#ff9a3c'],
  wasserbombe: ['#4aa8ff', '#8fd0ff', '#2f7fd6'],
  torte: ['#fff6e8', '#f3d6b0', '#e0364f'],
  schneeball: ['#ffffff', '#dcecff', '#b9d6f2'],
  pokal: ['#f3cd7d', '#ffe9a8', '#d6a24a'],
};
const hitColors = (item: TossItem): readonly string[] => own(pics()?.HIT_APP, item) ?? HIT_COLORS[std(item)];

/**
 * Volltreffer auf mich: Das Ding klatscht groß auf den eigenen Platz, der Rand färbt sich, es spritzt und wackelt.
 * Bei weniger Bewegung bleibt nur der farbige Rand.
 */
function hitMeFx(item: TossItem): void {
  const flash = document.createElement('div');
  flash.className = `hitflash ${item}`;
  // Nur die Kosmetik hat keine eigene Regel in feedback.css (die sechs freien schon), ihr Rand nimmt die erste Spritzerfarbe
  if (!TOSS_ITEMS.includes(item))
    flash.style.setProperty('--hit', `color-mix(in srgb, ${hitColors(item)[0]} 70%, transparent)`);
  $('#fly').appendChild(flash);
  setTimeout(() => flash.remove(), 1000);
  haptic('big');
  if (reduceMotion()) return;
  const modal = $opt('#overlay .modal');
  const anchor = modal || !inGame() ? tossAnchor(App.me)?.el : $opt('#me');
  if (!anchor) return;
  if (!modal) shakeEl(anchor);
  const r = anchor.getBoundingClientRect();
  const x = r.left + r.width / 2;
  const y = r.top + Math.min(r.height / 2, 110);
  const big = document.createElement('div');
  big.className = `hitbig ${item}`;
  big.innerHTML = tossFace(item);
  big.style.left = `${x}px`;
  big.style.top = `${y}px`;
  $('#fly').appendChild(big);
  big.animate(
    [
      { transform: 'translate(-50%, -50%) scale(2.8) rotate(-14deg)', opacity: 0 },
      { transform: 'translate(-50%, -50%) scale(1.3) rotate(6deg)', opacity: 1, offset: 0.16 },
      { transform: 'translate(-50%, -50%) scale(1.45, .8)', opacity: 1, offset: 0.24 },
      { transform: 'translate(-50%, -50%) scale(1)', opacity: 1, offset: 0.4 },
      { transform: 'translate(-50%, calc(-50% + 30px)) scale(.96)', opacity: 0 },
    ],
    { duration: 1500, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'forwards' },
  ).onfinish = () => big.remove();
  setTimeout(() => big.remove(), 1900);
  const colors = hitColors(item);
  for (let i = 0; i < 16; i++) {
    const d = document.createElement('i');
    d.className = 'hitdrop';
    const size = 6 + Math.random() * 10;
    d.style.cssText = `left:${x}px; top:${y}px; width:${size}px; height:${size}px; background:${colors[i % colors.length]}`;
    $('#fly').appendChild(d);
    const ang = (Math.PI * 2 * i) / 16 + Math.random() * 0.4;
    const dist = 50 + Math.random() * 90;
    d.animate(
      [
        { transform: 'translate(-50%, -50%) scale(.4)', opacity: 0 },
        { transform: 'translate(-50%, -50%) scale(1)', opacity: 1, offset: 0.12 },
        {
          transform: `translate(calc(-50% + ${Math.cos(ang) * dist}px), calc(-50% + ${Math.sin(ang) * dist + 24}px)) scale(.6)`,
          opacity: 0,
        },
      ],
      { duration: 800 + Math.random() * 300, delay: 160, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'forwards' },
    ).onfinish = () => d.remove();
    setTimeout(() => d.remove(), 1600);
  }
}

function expire(pid: string, mark: TossMark): void {
  const list = TOSS.marks.get(pid);
  if (!list) return;
  const rest = list.filter((m) => m !== mark);
  if (rest.length) TOSS.marks.set(pid, rest);
  else TOSS.marks.delete(pid);
  markTosses();
}

/**
 * Größe der Landung: Die Vorlage misst an einer Kachel mit 96 px Höhe, kleinere Ziele (eigener Name, Lobby-Platz,
 * Zeile im Fenster) bekommen alles kleiner, Zeiten bleiben (Abstimmung mit a0)
 */
const scaleOf = (el: Element): number => Math.min(1, Math.max(0.4, el.getBoundingClientRect().height / 96));

/**
 * Krone und Pokal sitzen über dem Ziel (dy < 0). Fehlt oben der Platz, rücken sie nach unten, bis die Oberkante im
 * nächsten Vorfahren steht, der abschneidet (Abweichung von wahl-5.html, Absprache mit a0). Sonst gilt die Vorlage.
 */
function sitIn(el: HTMLElement, dy: number, h: number): number {
  const r = el.getBoundingClientRect();
  let clip = 0;
  for (let p: HTMLElement | null = el; p; p = p.parentElement)
    if (getComputedStyle(p).overflowY !== 'visible') {
      clip = Math.max(0, p.getBoundingClientRect().top);
      break;
    }
  // Die Krone liegt um 8 Grad schräg (wahl-5.html), gedreht ist das Quadrat etwa 13 % höher
  const top = r.top + Math.min(r.height / 2, 60) + dy - (h * 1.14) / 2;
  return top < clip ? dy + (clip - top) : dy;
}

/** Hängt alle lebenden Körper an ihre Ziele. Läuft nach jedem Zeichnen, die Landung läuft an ihrer Stelle weiter. */
export function markTosses(): void {
  document.querySelectorAll('.tossmark').forEach((x) => x.remove());
  if (!TOSS.marks.size || !LAND) return;
  const now = Date.now();
  const quiet = reduceMotion();
  TOSS.marks.forEach((list, pid) => {
    const a = tossAnchor(pid);
    if (!a?.mark) return;
    const k = scaleOf(a.el);
    list.forEach((m) => {
      const body = m.until > now ? LAND!.bodyOf(m.item, k, quiet) : null;
      if (!body) return;
      const s = document.createElement('img');
      s.className = `tossmark ${m.item}${body.blob ? ' blob' : ''}`;
      s.src = body.src;
      s.alt = '';
      s.draggable = false;
      // „Tomate von dir“, nie „von Du“
      s.title = `${tossText(m.item).title} ${m.by === App.me ? UI_TEXT.toss.byMe : nameOf(m.by)}`;
      s.style.width = `${body.w}px`;
      s.style.marginTop = `${body.dy < 0 ? sitIn(a.el, body.dy, body.w) : body.dy}px`;
      a.el.appendChild(s);
      s.animate(body.frames, { duration: body.dur, easing: body.easing, fill: 'forwards' }).currentTime = now - m.at;
    });
  });
}

/** Eigener Wurf. Danach kurz gesperrt, damit niemand Dauerfeuer gibt. */
export function sendToss(item: TossItem, to: string, send: (item: TossItem, to: string) => void, redraw: () => void) {
  if (App.tossBlock || !TOSS_ALL.includes(item) || to === App.me) return;
  const r = burst('toss', TOSS_GAP_MS);
  if (!r.ok) return;
  if (r.cool) {
    App.tossBlock = true;
    App.coolUntil.toss = Date.now() + r.cool;
    redraw();
    setTimeout(() => {
      App.tossBlock = false;
      redraw();
    }, r.cool);
  }
  if (!$opt('#overlay .modal') && inGame()) {
    const turn = carouselShow(to);
    TOSS.waitUntil = Date.now() + turn;
    // Kommt der Wurf nie an (Verbindung weg, Sperre beim Host), gibt das Karussell sich trotzdem wieder frei
    if (turn) {
      if (TOSS.back) clearTimeout(TOSS.back);
      TOSS.back = setTimeout(() => {
        TOSS.back = null;
        carouselRelease();
      }, turn + 5000);
    }
  }
  send(item, to);
}

/** Eine Reihe Würfe unter einer Kachel oder Ergebniszeile, ein Tipp wirft sofort. */
export function openPick(pid: string): void {
  const a = tossAnchor(pid);
  // Der eigene Platz hat nur in der Lobby eine Reihe, dort mit Reaktionen (W28)
  const own = pid === App.me;
  if (!a || (own && inGame())) {
    closePick();
    return;
  }
  TOSS.pick = pid;
  let el = $opt('#tosspick');
  if (!el) {
    el = document.createElement('div');
    el.id = 'tosspick';
    el.tabIndex = -1;
    document.body.appendChild(el);
  }
  const name = nameOf(pid);
  el.setAttribute('aria-label', own ? UI_TEXT.toss.own : UI_TEXT.toss.at(name));
  el.classList.toggle('own', own);
  el.innerHTML = own
    ? myMenu('emote', EMOTES, EMOTES_ALL)
        .map(
          (e) =>
            `<button type="button" data-act="emote" data-e="${e}" aria-label="${UI_TEXT.toss.emote(emoteName(e))}"${App.emoBlock ? ' disabled' : ''}>${emoteFace(e)}</button>`,
        )
        .join('')
    : myMenu('wurf', TOSS_ITEMS, TOSS_ALL)
        .map(
          (it) =>
            `<button type="button" data-act="toss" data-item="${it}" data-to="${esc(pid)}" aria-label="${esc(`${tossText(it).on} ${name}`)}"${App.tossBlock ? ' disabled' : ''}>${tossFace(it)}</button>`,
        )
        .join('') + hostBtn(pid);
  // Hat der Auslöser den Fokus (Tastatur, Vorleser), geht er mit. Ohne aria-modal läge die Reihe für den Vorleser
  // hinter dem Ergebnisblatt. Tab bleibt darin (dialog.ts), closePick bringt den Fokus zurück
  const keys = a.el.contains(document.activeElement);
  el.setAttribute('role', keys ? 'dialog' : 'group');
  if (keys) el.setAttribute('aria-modal', 'true');
  else el.removeAttribute('aria-modal');
  placePick();
  if (keys) (el.querySelector<HTMLElement>('button:not([disabled])') ?? el).focus({ preventScroll: true });
}

/**
 * Platzmenü des Gastgebers (W27): Unter den Würfen auf einen Menschen, der verbunden am Tisch sitzt, steht
 * „Gastgeber weitergeben“. Die Rückfrage stellt events.ts.
 */
function hostBtn(pid: string): string {
  const p = App.view?.players.find((q) => q.id === pid);
  if (App.role !== 'host' || !p || p.bot || !p.online) return '';
  return `<button type="button" class="pkhost" data-act="hosthand" data-id="${esc(pid)}">${SEAT.handBtn}</button>`;
}

/** Reihe unter ihrem Ziel halten (ohne Platz darunter darüber), am Bildschirmrand eingeklemmt. */
export function placePick(): void {
  const el = $opt('#tosspick');
  if (!el || !TOSS.pick) return;
  const a = tossAnchor(TOSS.pick);
  if (!a || !a.el.isConnected) {
    closePick();
    return;
  }
  el.querySelectorAll<HTMLButtonElement>('[data-act="toss"]').forEach((b) => (b.disabled = App.tossBlock));
  el.querySelectorAll<HTMLButtonElement>('[data-act="emote"]').forEach((b) => (b.disabled = App.emoBlock));
  // Direkt unter der Kachel oder Ergebniszeile, so bleibt die nächste Kachel daneben frei zum Weitertippen
  const r = a.el.getBoundingClientRect();
  const w = el.offsetWidth || 190;
  const h = el.offsetHeight || 48;
  const x = Math.min(Math.max(r.left + r.width / 2 - w / 2, 8), window.innerWidth - w - 8);
  // Unter allem, was an der Kachel hängt (die Pille mit der Handkartenzahl ragt unten heraus), nicht nur unter dem Rand
  let bottom = r.bottom;
  for (const c of a.el.querySelectorAll<HTMLElement>('*:not(.tossmark)'))
    bottom = Math.max(bottom, c.getBoundingClientRect().bottom);
  let y = bottom + 6;
  // In der Lobby bleibt die Startleiste frei, die Reihe klappt dann über den Platz
  const foot = inGame() ? null : $opt('#scr-lobby .lfoot')?.getBoundingClientRect();
  const floor = Math.min(window.innerHeight, foot?.height ? foot.top : Infinity) - 8;
  if (y + h > floor) y = Math.max(8, r.top - h - 6);
  // Klingelstreich: Die Klingel bleibt frei, dort zählt jeder Moment
  const k = $opt('#glbell')?.getBoundingClientRect();
  if (k && x < k.right && x + w > k.left && y < k.bottom && y + h > k.top) y = Math.max(8, r.top - h - 6);
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  // Im Karussell gleitet die Kachel beim Zugwechsel oder Wischen weg, die Reihe folgt ihr bis zum Schließen
  if (a.el.closest('.opps.car') && !TOSS.follow)
    TOSS.follow = requestAnimationFrame(() => {
      TOSS.follow = 0;
      placePick();
    });
}

export function closePick(): void {
  const el = $opt('#tosspick');
  const back = TOSS.pick && el?.contains(document.activeElement) ? tossAnchor(TOSS.pick)?.el : null;
  TOSS.pick = null;
  cancelAnimationFrame(TOSS.follow);
  TOSS.follow = 0;
  el?.remove();
  // Die Ergebniszeile ist selbst der Knopf, in der Lobby der Kreis im Platz
  (back?.matches('[tabindex]') ? back : back?.querySelector('button'))?.focus({ preventScroll: true });
}

/** Neuer Tisch oder neu geladen: alles weg. */
export function resetToss(): void {
  TOSS.gen++;
  LAND?.cancel();
  TOSS.marks.forEach((l) => l.forEach((m) => clearTimeout(m.t)));
  TOSS.marks.clear();
  if (TOSS.back) clearTimeout(TOSS.back);
  TOSS.back = null;
  TOSS.waitUntil = 0;
  TOSS.flights = 0;
  closePick();
  document.querySelectorAll('.tossmark, .tossfly, .tosslbl, .landfx').forEach((x) => x.remove());
}

/** In der Lobby gibt es keine Kacheln, alte Zeichen verschwinden. */
export function clearTossMarks(): void {
  // Landungen vom Tisch enden mit (auch was noch verzögert kommen sollte)
  TOSS.gen++;
  LAND?.cancel();
  document.querySelectorAll('.landfx').forEach((x) => x.remove());
  if (!TOSS.marks.size) return;
  TOSS.marks.forEach((l) => l.forEach((m) => clearTimeout(m.t)));
  TOSS.marks.clear();
  markTosses();
}

/** Vorgelesener Name eines Emotes auf seinem Knopf: Emojis liest VoiceOver selbst, Feuerwerk, Asse und Joker sind Bilder */
export const emoteName = (e: string): string => UI_TEXT.toss.pic[e] ?? e;

/** Feuerwerk, einmal geladen. Jede Vorführung bekommt eine eigene Blob-Adresse, sonst zeigt der Browser die schon
 * abgelaufene Animation weiter (ein neues img mit derselben Adresse teilt sie) */
let fwBlob: Promise<Blob | null> | null = null;
/** Länger wartet das Feuerwerk nicht auf seinen Klang (ms), dann startet das Bild allein */
const FW_SOUND_WAIT_MS = 1500;
/** Das Bild läuft 2,2 s und endet auf der Blüte (dem Standbild), die steht noch, solange es knistert, und blendet bis
 * FW_MS aus (ms) */
const FW_MS = 3300;
const FW_FADE_AT = 2600;

/**
 * Emote Feuerwerk (Kosmetik W38): spielt einmal über dem Platz der Person, 96 bis 128 px. Bild und Klang starten
 * gemeinsam, sobald das Bild geladen ist (der Klang lädt beim ersten Mal mit). Bei weniger Bewegung steht kurz das
 * Standbild da, mit kurzem Plopp.
 */
export function fireworks(pid: string | undefined): void {
  const a = pid ? tossAnchor(pid) : null;
  const src = a?.el ?? $opt('#center');
  if (!src) return;
  const r = src.getBoundingClientRect();
  const p =
    a?.edge && a.el.matches('.opp')
      ? clampToOpps(r)
      : { x: r.left + r.width / 2, y: r.top + Math.min(r.height / 2, 70) };
  const still = reduceMotion();
  const gen = TOSS.gen;
  const make = (url: string): HTMLImageElement => {
    const el = document.createElement('img');
    el.className = 'fw';
    el.alt = '';
    el.src = url;
    el.style.left = `${p.x}px`;
    el.style.top = `${p.y}px`;
    return el;
  };
  const put = (el: HTMLImageElement, ms: number): void => {
    $('#fly').appendChild(el);
    setTimeout(() => {
      el.remove();
      if (el.src.startsWith('blob:')) URL.revokeObjectURL(el.src);
    }, ms);
  };
  const load = (): Promise<boolean> =>
    Promise.race([
      wantSample('emote_feuerwerk'),
      new Promise<boolean>((ok) => setTimeout(() => ok(false), FW_SOUND_WAIT_MS)),
    ]);
  const play = (heard: boolean): void => {
    if (heard) sfx('emote_feuerwerk');
    else sfxCalm('pop', 120);
  };
  if (still) {
    // W129: Ruhig nur, weil die App den nativen Tisch zeigt (wie W96)? Dort bewegt sich das Bild, also auch der ganze Klang
    if (calm()) play(false);
    else void load().then((heard) => gen === TOSS.gen && play(heard));
    const el = make(FW_STILL);
    put(el, 1900);
    el.animate([{ opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }], {
      duration: 1600,
      fill: 'forwards',
    });
    return;
  }
  fwBlob ??= fetch(FW)
    .then((res) => (res.ok ? res.blob() : null))
    .catch(() => null);
  const pic = fwBlob;
  void Promise.all([pic, load()]).then(([b, heard]) => {
    if (!b) fwBlob = null;
    // Erst das Bild dekodieren, dann Bild und Klang im selben Augenblick starten
    const el = make(b ? URL.createObjectURL(b) : FW);
    void el
      .decode()
      .catch(() => undefined)
      .then(() => {
        // Beim Laden vom Tisch gegangen oder zurück in der Lobby: kein Bild und kein Klang mehr
        if (gen !== TOSS.gen) return URL.revokeObjectURL(el.src);
        put(el, FW_MS);
        el.animate([{ opacity: 1 }, { opacity: 1, offset: FW_FADE_AT / FW_MS }, { opacity: 0 }], {
          duration: FW_MS,
          fill: 'forwards',
        });
        play(heard);
      });
  });
}
