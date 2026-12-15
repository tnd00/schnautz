/*
 * Sprechblasen am Tisch. Ein eigenes Stück, das beim ersten Chat nachlädt (feedback.ts, chatBubble), denn das
 * Einstiegsstück ist ausgeschöpft.
 */
import { say } from './a11y/say';
import { App } from './app';
import { SAY_TEXT } from '../content/texts/a11y';
import { $ } from './dom';
import { meTop, panelFor } from './feedback';
import type { Rarity } from '../game/cosmetics';
import { BUBBLE_FADE, BUBBLE_STAND, BUBBLE_WAIT_MAX, releaseAt, sideSpot } from './bubble-spot';

/**
 * Sprechblase an einem Platz, am Tisch oder an einem Platz-Sticker der Lobby. Sie liegt in der festen Effekt-Ebene, damit der Tischrand sie nicht abschneidet
 * und das nächste Rendern sie nicht löscht. Gegner sitzen oben, ihre Blase hängt deshalb unter dem Platz.
 */
/** `tier`: Kurzspruch mit Seltenheit, die Blase am Tisch trägt dann ihre Farbe (table/phrase.css) */
export function chatBubble(pid: string | undefined, text: string, tier?: Rarity): void {
  const el = panelFor(pid);
  // Nur an Plätzen, die zu sehen sind: am Tisch oder in der Lobby (W28), nach dem Gehen nicht mehr
  if (!el || !pid || !el.getClientRects().length) return;
  // Ein neuer Satz vom selben Platz ersetzt den alten, auch einen, der noch wartet
  clearTimeout(WAIT.get(pid));
  WAIT.delete(pid);
  for (const old of document.querySelectorAll<HTMLElement>('#fly .bubble')) if (old.dataset.pid === pid) old.remove();
  const name = App.view?.players.find((p) => p.id === pid)?.name ?? '';
  say(SAY_TEXT.chat(name, text), 'info');
  if (el.classList.contains('lseat')) {
    const b = newBubble(pid, text);
    onSeat(el, b, name);
    return fadeLater(b);
  }
  place(pid, text, tier, performance.now() + BUBBLE_WAIT_MAX);
}

/** Blase links am Rand gemessen und mit fester Breite, sonst bricht sie an ihrer Stelle anders um und ragt aus dem Bild */
function newBubble(pid: string, text: string): HTMLElement {
  const b = document.createElement('div');
  b.className = 'bubble';
  b.dataset.pid = pid;
  b.textContent = text;
  b.style.left = '0px';
  $('#fly').appendChild(b);
  fixWidth(b);
  return b;
}

/** offsetWidth ohne die Skalierung der Einblendung, ein Pixel mehr gegen Rundung */
function fixWidth(b: HTMLElement): void {
  b.style.width = '';
  b.style.width = `${b.offsetWidth + 1}px`;
}

/**
 * Blase am Tisch. Reden mehrere gleichzeitig, weicht die neue nur seitlich in ihrer Höhe aus, der Zipfel zeigt weiter
 * auf den Platz. Ist dort kein Platz, wartet sie, bis die Blase im Weg weg ist, und verfällt nach `deadline`.
 */
function place(pid: string, text: string, tier: Rarity | undefined, deadline: number): void {
  const el = panelFor(pid);
  // Nach dem Warten: Platz weg oder schon zurück in der Lobby, dann bleibt die Blase weg
  if (!el || !el.getClientRects().length || el.classList.contains('lseat')) return;
  const r = el.getBoundingClientRect();
  // Spielfläche ohne Seitenleiste (PC), der Zipfel zielt auf den sichtbaren Teil der Kachel (Randkachel im Karussell)
  const t = $('#table').getBoundingClientRect();
  const area = { left: Math.max(0, t.left), right: Math.min(innerWidth, t.right) };
  const clip = el.closest('#opps')?.getBoundingClientRect();
  const seenL = Math.max(r.left, clip?.left ?? -Infinity, area.left);
  const seenR = Math.min(r.right, clip?.right ?? Infinity, area.right);
  if (seenR - seenL < 1) return;
  const b = newBubble(pid, text);
  if (tier) b.dataset.r = tier;
  const below = el.classList.contains('opp');
  b.classList.toggle('down', below);
  // Unter Gegnern auch unter Wert und Eckaufkleber auf der Unterkante, der Zipfel (8,5 px) berührt sie nicht
  let low = r.bottom;
  if (below)
    for (const k of el.querySelectorAll(':scope > .val')) low = Math.max(low, k.getBoundingClientRect().bottom);
  let top = below ? low + 12 : r.top - 8;
  // Unter Gegnern bleibt die Tischmitte frei (Etikett, Regelzeile, Stapel): Reicht der Platz nicht, wird die Blase
  // breiter und damit flacher und rückt hoch, bis sie 2 px über der Mitte endet. Am PC liegt sie dann kurz auf dem
  // unteren Rand der eigenen Kachel, der Zipfel zeigt auf den Namen (a0, 15.12.)
  const mid = below ? centerTop() - 2 : Infinity;
  if (top + b.offsetHeight > mid) {
    b.style.maxWidth = `${area.right - area.left - 16}px`;
    fixWidth(b);
    top = Math.max(r.top, Math.min(top, mid - b.offsetHeight));
  }
  const w = b.offsetWidth;
  const h = b.offsetHeight;
  // Im Bild und über dem eigenen Platz samt Uhr bleiben: Ist darunter zu wenig Platz (Tauschrunde, kurze Handys),
  // rückt sie auf die eigene Kachel statt auf Uhr, Kopf und runde Knöpfe
  top = below ? Math.min(top, (meTop() ?? innerHeight - 8) - h) : Math.max(top, h + 8);
  // Seitlich im Bild halten, der Zipfel zeigt trotzdem auf den Platz
  const cx = (seenL + seenR) / 2;
  const half = w / 2;
  const y0 = below ? top : top - h;
  const held = [...document.querySelectorAll<HTMLElement>('#fly .bubble:not(.out)')]
    .filter((o) => o !== b)
    .map((o) => {
      // Endlage statt Rahmen: Eine Blase aus demselben Schub fliegt noch verkleinert ein (bubIn) und wäre zu klein
      const q = BOX.get(o) ?? o.getBoundingClientRect();
      return { left: q.left, top: q.top, right: q.right, bottom: q.bottom, end: END.get(o) ?? deadline };
    });
  const want = Math.min(Math.max(cx, area.left + 8 + half), area.right - 8 - half);
  const spot = sideSpot(want, cx, w, y0, h, held, area);
  if ('until' in spot) {
    b.remove();
    const t = releaseAt(spot.until, lastRelease, deadline);
    if (t === null) return;
    // Mehrere Wartende kommen einzeln nach, nie als Schub
    lastRelease = t;
    WAIT.set(
      pid,
      setTimeout(() => {
        WAIT.delete(pid);
        place(pid, text, tier, deadline);
      }, t - performance.now()),
    );
    return;
  }
  const x = spot.x;
  b.style.left = `${Math.round(x)}px`;
  b.style.top = `${Math.round(top)}px`;
  // Der Zipfel bleibt in der Blase, auch an einer Kachel am Rand
  b.style.setProperty('--ax', `${Math.round(Math.max(14 - half, Math.min(half - 14, cx - x)))}px`);
  BOX.set(b, new DOMRect(x - half, y0, w, h));
  fadeLater(b);
}

/** Wartende Blase je Platz */
const WAIT = new Map<string, ReturnType<typeof setTimeout>>();
/** Letzter vergebener Termin einer wartenden Blase */
let lastRelease = -Infinity;

/** Endlage jeder Blase am Tisch, für das Ausweichen der nächsten */
const BOX = new WeakMap<HTMLElement, DOMRect>();

/** Wann jede Blase weg ist, für das Warten der nächsten */
const END = new WeakMap<HTMLElement, number>();

function fadeLater(b: HTMLElement): void {
  END.set(b, performance.now() + BUBBLE_WAIT_MAX);
  setTimeout(() => {
    b.classList.add('out');
    setTimeout(() => b.remove(), BUBBLE_FADE);
  }, BUBBLE_STAND);
}

/**
 * Lobby (W28): Die Blase liegt auf dem Platz-Sticker der Person, die redet. Darüber säße sie auf dem Nachbarn, der
 * Platzzahl oder dem Kopf. Mindestens 160 px breit, damit lange Sätze flach bleiben, und innerhalb der Plätze über
 * der Chatzeile. Sie verdeckt den Namen auf dem Platz, deshalb steht er klein in ihrer ersten Zeile.
 */
function onSeat(el: HTMLElement, b: HTMLElement, name: string): void {
  const r = el.getBoundingClientRect();
  const box = (el.parentElement ?? el).getBoundingClientRect();
  b.classList.add('onseat');
  const who = document.createElement('b');
  who.className = 'bwho';
  who.textContent = name;
  b.prepend(who);
  const w = Math.min(Math.max(r.width, 160), box.width, 240);
  b.style.maxWidth = 'none';
  b.style.width = `${Math.round(w)}px`;
  const h = b.offsetHeight;
  const floor = Math.min(box.bottom, document.querySelector('#lchat')?.getBoundingClientRect().top ?? Infinity) - 4;
  const x = Math.min(Math.max(r.left + r.width / 2 - w / 2, box.left), box.right - w);
  const fits = (t: number): boolean => t >= box.top && t + h <= floor;
  let y = Math.max(box.top, Math.min(r.top + r.height / 2 - h / 2, floor - h));
  // Reden Nachbarn gerade, rückt die neue Blase an die nächste freie Stelle unter oder über ihren. Gibt es keine,
  // gehen die alten früher
  const others = [...document.querySelectorAll<HTMLElement>('#fly .bubble.onseat:not(.out)')].filter((o) => o !== b);
  const rects = others.map((o) => o.getBoundingClientRect());
  const hits = (t: number): boolean[] =>
    rects.map((q) => x < q.right + 4 && x + w > q.left - 4 && t < q.bottom + 4 && t + h > q.top - 4);
  const free = [y, ...rects.flatMap((q) => [q.bottom + 4, q.top - 4 - h])]
    .filter((t) => fits(t) && !hits(t).includes(true))
    .sort((a, c) => Math.abs(a - y) - Math.abs(c - y))[0];
  if (free === undefined) hits(y).forEach((hit, i) => hit && others[i].remove());
  else y = free;
  b.style.left = `${Math.round(x)}px`;
  b.style.top = `${Math.round(y)}px`;
}

/** Oberkante des Inhalts der Tischmitte (Etikett, Stapel, Regelzeile) */
function centerTop(): number {
  let t = Infinity;
  for (const el of document.querySelectorAll('#center *')) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) t = Math.min(t, r.top);
  }
  return t;
}
