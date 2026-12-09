/*
 * Sprechblasen am Tisch. Ein eigenes Stück, das beim ersten Chat nachlädt (feedback.ts, chatBubble), denn das
 * Einstiegsstück ist ausgeschöpft.
 */
import { say } from './a11y/say';
import { App } from './app';
import { SAY_TEXT } from '../content/texts/a11y';
import { $ } from './dom';
import { meTop, panelFor } from './feedback';

/**
 * Sprechblase an einem Platz, am Tisch oder an einem Platz-Sticker der Lobby. Sie liegt in der festen Effekt-Ebene, damit der Tischrand sie nicht abschneidet
 * und das nächste Rendern sie nicht löscht. Gegner sitzen oben, ihre Blase hängt deshalb unter dem Platz.
 */
export function chatBubble(pid: string | undefined, text: string): void {
  const el = panelFor(pid);
  // Nur an Plätzen, die zu sehen sind: am Tisch oder in der Lobby (W28), nach dem Gehen nicht mehr
  if (!el || !pid || !el.getClientRects().length) return;
  for (const old of document.querySelectorAll<HTMLElement>('#fly .bubble')) if (old.dataset.pid === pid) old.remove();
  const r = el.getBoundingClientRect();
  const b = document.createElement('div');
  b.className = 'bubble';
  b.dataset.pid = pid;
  b.textContent = text;
  // Links am Rand gemessen und die Breite festgehalten, sonst bricht sie an ihrer Stelle anders um und ragt aus dem Bild
  b.style.left = '0px';
  $('#fly').appendChild(b);
  // offsetWidth ohne die Skalierung der Einblendung, ein Pixel mehr gegen Rundung
  const fix = () => {
    b.style.width = '';
    b.style.width = `${b.offsetWidth + 1}px`;
  };
  fix();
  say(SAY_TEXT.chat(App.view?.players.find((p) => p.id === pid)?.name ?? '', text), 'info');
  const below = el.classList.contains('opp');
  b.classList.toggle('down', below);
  // Unter Gegnern auch unter Wert und Eckaufkleber auf der Unterkante, der Zipfel (8,5 px) berührt sie nicht
  let low = r.bottom;
  if (below)
    for (const k of el.querySelectorAll(':scope > .val')) low = Math.max(low, k.getBoundingClientRect().bottom);
  let top = below ? low + 12 : r.top - 8;
  // Unter Gegnern bleibt die Tischmitte frei (Etikett, Regelzeile, Stapel): Reicht der Platz nicht, wird die Blase
  // breiter und damit flacher und rückt notfalls näher an den Platz, ohne dass der Zipfel ihn berührt
  const mid = below ? centerTop() - 2 : Infinity;
  if (top + b.offsetHeight > mid) {
    b.style.maxWidth = `${innerWidth - 16}px`;
    fix();
    top = Math.max(low + 11, Math.min(top, mid - b.offsetHeight));
  }
  const w = b.offsetWidth;
  const h = b.offsetHeight;
  // Seitlich im Bild halten, der Zipfel zeigt trotzdem auf den Platz
  const cx = r.left + r.width / 2;
  const half = w / 2;
  const x = Math.min(Math.max(cx, 8 + half), innerWidth - 8 - half);
  // Reden mehrere gleichzeitig, rückt die neue Blase unter (oder über) die schon sichtbaren
  let stacked = false;
  const others = [...document.querySelectorAll<HTMLElement>('#fly .bubble:not(.out)')].filter((o) => o !== b);
  for (let k = 0; k < others.length; k++) {
    let moved = false;
    for (const o of others) {
      const q = o.getBoundingClientRect();
      const y0 = below ? top : top - h;
      if (x - half < q.right + 4 && x - half + w > q.left - 4 && y0 < q.bottom + 4 && y0 + h > q.top - 4) {
        top = below ? q.bottom + 6 : q.top - 6;
        moved = stacked = true;
      }
    }
    if (!moved) break;
  }
  if (stacked) b.classList.add('stacked');
  // Im Bild und über dem eigenen Platz samt Uhr bleiben: Ist darunter zu wenig Platz (Tauschrunde, kurze Handys),
  // rückt sie auf die eigene Kachel statt auf Uhr, Kopf und runde Knöpfe
  top = below ? Math.min(top, (meTop() ?? innerHeight - 8) - h) : Math.max(top, h + 8);
  b.style.left = `${Math.round(x)}px`;
  b.style.top = `${Math.round(top)}px`;
  b.style.setProperty('--ax', `${Math.round(cx - x)}px`);
  setTimeout(() => {
    b.classList.add('out');
    setTimeout(() => b.remove(), 300);
  }, 2800);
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
