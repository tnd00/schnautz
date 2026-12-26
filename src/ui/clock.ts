/*
 * Zeitlimit anzeigen: Bei Gegnern eine Leiste unter dem Namen, die abläuft, am eigenen Platz eine kleine Uhr mit
 * Sekunden.
 * Die Restzeit kommt mit jeder Ansicht vom Host, dazwischen zählt die Anzeige selbst weiter.
 */
import type { View } from '../game/types';
import { say } from './a11y/say';
import { App, watch } from './app';
import { SAY_TEXT } from '../content/texts/a11y';
import { CORE_TEXT } from '../content/texts/ui-core';
import { $opt, num } from './dom';
import { panelFor } from './feedback';
import { frameOpen } from './frame-pause';
import { musicDuck, sfx } from './sound';

export const CLK = {
  end: 0,
  total: 0,
  ids: [] as string[],
  iv: null as ReturnType<typeof setInterval> | null,
  /** Zuletzt getickte Sekunde, damit jede Sekunde nur einmal tickt */
  tickS: 0,
};

/** In den letzten Sekunden tickt die eigene Uhr hörbar. */
const TICK_S = 5;

/** Ab so vielen Sekunden wird die Anzeige rot. */
const LOW_S = 10;

/**
 * Wie dringend es am eigenen Platz ist: 0 ruhig, ab der Hälfte 1, ab einem Viertel 2, die letzten 10 Prozent 3.
 * Der Rand pulsiert dann heller und schneller, höchstens so hell wie bei Gegnern am Zug.
 */
function urgency(p: number): number {
  if (p > 0.5) return 0;
  if (p > 0.25) return 1;
  return p > 0.1 ? 2 : 3;
}

function setUrgency(level: number | null): void {
  const me = $opt('#me');
  if (!me) return;
  const want = level ? String(level) : null;
  if ((me.dataset.urg ?? null) === want) return;
  if (want) me.dataset.urg = want;
  else delete me.dataset.urg;
}

function stop(): void {
  if (CLK.iv) clearInterval(CLK.iv);
  CLK.iv = null;
}

/** Übernimmt die Uhr aus der Ansicht. Kleine Abweichungen durch die Übertragung werden ignoriert. */
export function syncClock(v: View | null): void {
  const c = v?.clock;
  if (!c?.ids.length) {
    CLK.ids = [];
    stop();
    return;
  }
  const end = c.at ? num(c.at) : Date.now() + num(c.left);
  if (!CLK.ids.length || c.total !== CLK.total || Math.abs(end - CLK.end) > 700) CLK.end = end;
  CLK.total = num(c.total);
  CLK.ids = c.ids.slice();
  CLK.iv ??= setInterval(tick, 250);
}

export function resetClockUI(): void {
  CLK.ids = [];
  stop();
  document.querySelectorAll('.clk').forEach((e) => e.remove());
  setUrgency(null);
}

const left = (): number => Math.max(0, CLK.end - Date.now());

/** Nach jedem Zeichnen: Uhren an die Plätze hängen, die gerade dran sind, mit `on` falsch nur abnehmen. */
export function markClocks(on = true): void {
  document.querySelectorAll('.clk').forEach((e) => e.remove());
  if (!on || !CLK.ids.length || App.view?.phase === 'lobby') {
    setUrgency(null);
    return;
  }
  CLK.ids.forEach((id) => {
    const el = panelFor(id);
    if (!el) return;
    const c = document.createElement('span');
    c.className = id === App.me ? 'clk mine' : 'clk';
    c.setAttribute('aria-label', CORE_TEXT.clock);
    // Die Uhr selbst sagt nichts an, der Vorleser meldet einmal die letzten 5 Sekunden
    c.setAttribute('role', 'timer');
    // Bei Gegnern als Leiste direkt unter dem Namen, nicht mehr in der Pille (User 28.11.2026)
    const meta = id === App.me ? null : el.querySelector(':scope > .ometa');
    c.innerHTML = id === App.me ? '<i></i><b></b>' : '<i></i>';
    if (meta) meta.after(c);
    else el.appendChild(c);
  });
  tick();
}

function tick(): void {
  if (!CLK.ids.length) {
    stop();
    setUrgency(null);
    return;
  }
  // Während Ablauf und 4er-Sperre liegt das Ende weiter weg als das Limit: Die Anzeige bleibt so lange voll stehen
  const l = CLK.total ? Math.min(left(), CLK.total) : left();
  const p = CLK.total ? l / CLK.total : 0;
  setUrgency(CLK.ids.includes(App.me) ? urgency(p) : null);
  const s = Math.ceil(l / 1000);
  // Rahmen der App offen (W11): die Uhr läuft weiter, nur das Ticken schweigt
  if (CLK.ids.includes(App.me) && s >= 1 && s <= TICK_S && !document.hidden && !frameOpen()) {
    if (s !== CLK.tickS) {
      if (s === TICK_S) say(SAY_TEXT.clock5, 'turn');
      CLK.tickS = s;
      // Lauter als früher und die Musik wird im eigenen Countdown leiser, sonst geht das Ticken unter
      sfx('tick', 1.6);
      musicDuck(1.2, true);
    }
  } else CLK.tickS = 0;
  // Unter dem nativen Tisch sieht die Uhr niemand, die App zeichnet ihre eigene. Ticken und Ansage kommen von hier
  if (App.view && watch.scene?.(App.view.game)) return;
  document.querySelectorAll<HTMLElement>('.clk').forEach((c) => {
    // Nur am Bogen, der ihn liest: Vererbt bekämen Kinder der Uhr mit jedem Tick neue Stile, die WebKit nie wegräumt
    c.querySelector('i')?.style.setProperty('--p', p.toFixed(2));
    c.classList.toggle('low', s <= LOW_S);
    const b = c.querySelector('b');
    if (b) b.textContent = `${s} s`;
  });
  // Die eigene Uhr soll auch im offenen Chat sichtbar bleiben
  const note = $opt('#turnnote .clkn');
  if (note) note.textContent = `${s} s`;
}
