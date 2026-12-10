/*
 * Würfel-Kosmetik (Pasch): Die Würfel eines Platzes tragen seine Würfel (`cosm.wuerfel`, die eigenen immer, fremde nur
 * mit `vis`, das regelt schon die Ansicht). Fläche und Augen kommen als Seite aus einem Streifen
 * (src/assets/cosmetics/wuerfel), Rand und Schatten bleiben die von .pdie im jeweiligen Design (pasch-skin.css). Bis
 * der Streifen geladen ist oder wenn er fehlt, zeigen die Würfel die Augen aus CSS (`data-paw` an html).
 * Nach dem Landen ein Effekt nach Seltenheit, bei allen am Tisch: gewöhnlich nichts, selten ein Lichtstreif über jede
 * Fläche (Leucht glüht pink nach), episch Eis: Kristalle wachsen über die Spielfläche, es funkelt und taut in 3,3 s
 * weg, dazu ein eigener Klang. Ruhig: kein Streif, das Eis steht gleich ganz da, ohne Funken, und taut nur.
 * Der Effekt überlebt neues Zeichnen der Mitte (MutationObserver) und endet bei neuem Wurf, Zugwechsel, Lobby oder
 * Drehen. Nach dem dritten Wurf wartet das Wandern in die Bank, bis er durch ist (skinLanded gibt die Zeit an ./fx.ts).
 */
import '../../styles/table/pasch-skin.css';
import { rarityOf } from '../../game/cosmetics';
import type { View } from '../../game/types';
import { App } from '../app';
import { reduceMotion } from '../dom';
import { pById } from '../helpers';
import { sfx } from '../sound';

/** Würfel mit eigenem Bild, alles andere (auch `standard`) zeichnet der Standard */
const SKINS: readonly string[] = ['holz', 'glas', 'pastell', 'leucht', 'marmor', 'eis'];

/** Die Streifen, dieselben Adressen wie in pasch-skin.css (Vite legt beide auf dieselbe Datei) */
const PIC = import.meta.glob<string>('../../assets/cosmetics/wuerfel/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
});
/** Geladene Streifen. Erst dann tragen die Würfel ihr Bild, vorher und ohne Streifen die Augen aus CSS */
const READY = new Set<string>();
const ASKED = new Set<string>();

/** Streifen einmal laden, danach schaltet `data-paw` an html die Würfel dieser Art auf das Bild */
function ensure(w: string): void {
  if (ASKED.has(w)) return;
  ASKED.add(w);
  const url = PIC[`../../assets/cosmetics/wuerfel/${w}.webp`];
  if (!url || typeof Image === 'undefined') return;
  const img = new Image();
  img.onload = () => {
    READY.add(w);
    document.documentElement.dataset.paw = [...READY].join(' ');
  };
  // Fehlt er (schwaches WLAN), bleibt es bei den Augen aus CSS, das nächste Zeichnen versucht es neu
  img.onerror = () => ASKED.delete(w);
  img.src = url;
}

/** Würfel eines Platzes, leer für den Standard */
export function skinOf(v: View, pid: string | null | undefined): string {
  const w = pById(v, pid)?.cosm?.wuerfel;
  if (!w || !SKINS.includes(w)) return '';
  ensure(w);
  return w;
}

/** Attribute eines Würfels mit `n` Augen (0 heißt noch nicht geworfen, dann Standard) */
export const skinAttr = (w: string, n: number): string => (w && n >= 1 && n <= 6 ? ` data-w="${w}" data-f="${n}"` : '');

/** Eis: wann die Kristalle stehen, ab wann sie tauen und wann alles weg ist (s) */
const GROW = 1.1;
const HOLD = 2.0;
const END = 3.3;
/** Lichtstreif: erster Würfel nach so vielen ms, jeder weitere etwas später, ein Streif dauert GLANZ_MS */
const GLANZ_AT = 220;
const GLANZ_STEP = 90;
const GLANZ_MS = 900;

/** Laufender Effekt: zu welchem Wurf (`key`), wie er sich nach neuem Zeichnen wieder anlegt und wie er endet */
let FX: { key: string; again: () => void; stop: () => void } | null = null;
let watch: MutationObserver | null = null;
/** Eis-Klang: höchstens einer zugleich, ein neuer Frost bricht den alten ab */
let iceSound: (() => void) | null = null;

/** Wurf, zu dem die Würfel in der Mitte gehören, leer außerhalb einer laufenden Pasch-Partie */
const keyOf = (v: View | null): string =>
  v?.game === 'pasch' && v.phase === 'play' && v.pa ? `${v.games}:${v.pa.t}:${v.pa.roll}` : '';

/** Neues Zeichnen der Mitte: Effekt an die neuen Würfel, außer es ist ein anderer Wurf oder keiner mehr */
function onDraw(): void {
  if (!FX) return;
  if (keyOf(App.view) !== FX.key) skinStop();
  else FX.again();
}

/** Effekt beenden, etwa bei Zugwechsel, Lobby oder Drehen (auch aus ./index.ts beim Zurücksetzen) */
export function skinStop(): void {
  const f = FX;
  FX = null;
  watch?.disconnect();
  watch = null;
  window.removeEventListener('resize', skinStop);
  f?.stop();
}

/** Nach jeder Ansicht (./fx.ts): Ein anderer Wurf, Zugwechsel oder die Lobby beenden den Effekt */
export function skinCheck(v: View): void {
  if (FX && keyOf(v) !== FX.key) skinStop();
}

/** Effekt anmelden: legt ihn an, hält ihn über neues Zeichnen und endet von selbst nach `ms` */
function run(key: string, ms: number, again: () => void, stop: () => void): void {
  skinStop();
  const t = setTimeout(skinStop, ms);
  FX = {
    key,
    again,
    stop: () => {
      clearTimeout(t);
      stop();
    },
  };
  const c = document.getElementById('center');
  if (c) {
    watch = new MutationObserver(onDraw);
    watch.observe(c, { childList: true });
  }
  window.addEventListener('resize', skinStop);
  again();
}

/**
 * Die Würfel von `pid` liegen: Effekt nach Seltenheit über den Würfeln der Wurfzone. Gibt zurück, wie lange die
 * Würfel nach dem dritten Wurf noch liegen bleiben sollen, damit man den Effekt sieht (ms, 0 ohne Effekt).
 */
export function skinLanded(v: View, pid: string | undefined): number {
  const w = skinOf(v, pid);
  const key = keyOf(v);
  if (!w || !key) return 0;
  const r = rarityOf(`wuerfel.${w}`);
  const calm = reduceMotion();
  const tray = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('#center .ptray .pdie[data-w]')];
  if (r === 'episch' && w === 'eis') return freeze(key, tray(), calm, pid === App.me);
  if (r !== 'selten' || calm) return 0;
  const n = tray().length;
  if (!n) return 0;
  const t0 = performance.now();
  const ms = GLANZ_AT + n * GLANZ_STEP + GLANZ_MS;
  run(
    key,
    ms,
    // Nach neuem Zeichnen läuft der Streif dort weiter, wo er war (negative Verzögerung)
    () =>
      tray().forEach((d, i) => {
        d.style.setProperty('--gd', `${Math.round(GLANZ_AT + i * GLANZ_STEP - (performance.now() - t0))}ms`);
        d.classList.add('glanz');
      }),
    () => document.querySelectorAll('#center .pdie.glanz').forEach((d) => d.classList.remove('glanz')),
  );
  return ms;
}

/** Farbe des Reifs aus --tb-die-frost (Hex), als „r,g,b“ für die Leinwand */
function frostRGB(): string {
  const h = getComputedStyle(document.documentElement).getPropertyValue('--tb-die-frost').trim().replace('#', '');
  const x = h.length === 3 ? [...h].map((c) => c + c).join('') : h;
  const n = /^[0-9a-f]{6}$/i.test(x) ? parseInt(x, 16) : 0xbfeaff;
  return `${n >> 16},${(n >> 8) & 255},${n & 255}`;
}

/** Eis: Kristalle wachsen verzweigt von jedem Würfel aus über die Spielfläche (je Gerät etwas anders) */
function freeze(key: string, dice: HTMLElement[], calm: boolean, mine: boolean): number {
  // Die Spielfläche ist die Mitte (#center), der Reif liegt darin und hält sich an ihre Rundung
  const field = document.getElementById('center');
  if (!field || !dice.length) return 0;
  iceSound?.();
  iceSound = sfx('wuerfel_eis', mine ? 1 : 0.7);
  const box = field.getBoundingClientRect();
  const el = document.createElement('div');
  el.className = 'pafrost';
  el.setAttribute('aria-hidden', 'true');
  const cv = document.createElement('canvas');
  const k = window.devicePixelRatio || 1;
  const W = (cv.width = Math.round(box.width * k));
  const H = (cv.height = Math.round(box.height * k));
  el.append(cv);
  const g = cv.getContext('2d');
  const rgb = frostRGB();
  const arms: { x: number; y: number; w: number; l: number; d: number; s: number }[] = [];
  const arm = (x: number, y: number, w: number, l: number, d: number, s: number): void => {
    arms.push({ x, y, w, l, d, s });
    if (d >= 2) return;
    for (let j = 1; j <= 3; j++) {
      const p = j / 4;
      for (const sg of [1, -1])
        arm(
          x + Math.cos(w) * l * p,
          y + Math.sin(w) * l * p,
          w + sg * (0.9 + Math.random() * 0.3),
          l * (0.32 - 0.08 * d) * (1 - p * 0.4),
          d + 1,
          s + p * 0.5 + 0.1 * d,
        );
    }
  };
  // Die Kristalle reichen so weit wie in der Probe, auf kleinen Tischen etwas kürzer
  const reach = Math.min(1, box.width / 640);
  const spots = dice.map((d) => {
    const b = d.getBoundingClientRect();
    return { x: b.left - box.left, y: b.top - box.top, w: b.width, h: b.height };
  });
  spots.forEach((b) => {
    const x = (b.x + b.w / 2) * k;
    const y = (b.y + b.h / 2) * k;
    for (let i = 0; i < 5; i++) arm(x, y, Math.random() * Math.PI * 2, (90 + Math.random() * 110) * k * reach, 0, 0);
  });
  const sparks = calm
    ? []
    : Array.from({ length: 10 }, (_, i) =>
        setTimeout(
          () => {
            const d = spots[Math.floor(Math.random() * spots.length)];
            const f = document.createElement('i');
            f.className = 'pafunke';
            f.style.left = `${d.x + Math.random() * d.w - 5}px`;
            f.style.top = `${d.y + Math.random() * d.h - 5}px`;
            el.append(f);
            setTimeout(() => f.remove(), 1000);
          },
          300 + i * 170,
        ),
      );
  const t0 = performance.now();
  let raf = 0;
  const draw = (): void => {
    const t = (performance.now() - t0) / 1000;
    if (!g || t >= END) return;
    g.clearRect(0, 0, W, H);
    const a = t < HOLD ? 1 : Math.max(0, 1 - (t - HOLD) / (END - HOLD));
    // Reif am Rand des Feldes
    const rim = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.25, W / 2, H / 2, Math.max(W, H) * 0.7);
    rim.addColorStop(0, `rgba(${rgb},0)`);
    rim.addColorStop(1, `rgba(${rgb},${0.55 * a * (calm ? 1 : Math.min(1, t / GROW))})`);
    g.fillStyle = rim;
    g.fillRect(0, 0, W, H);
    g.lineCap = 'round';
    g.shadowColor = `rgba(${rgb},.9)`;
    g.shadowBlur = 6 * k;
    for (const o of arms) {
      const p = calm ? 1 : Math.min(1, Math.max(0, (t / GROW - o.s) / (1 - o.s * 0.6)));
      if (p <= 0) continue;
      g.strokeStyle = `rgba(${rgb},${(0.95 - 0.2 * o.d) * a})`;
      g.lineWidth = (2.6 - o.d * 0.8) * k;
      g.beginPath();
      g.moveTo(o.x, o.y);
      g.lineTo(o.x + Math.cos(o.w) * o.l * p, o.y + Math.sin(o.w) * o.l * p);
      g.stroke();
    }
    raf = requestAnimationFrame(draw);
  };
  run(
    key,
    END * 1000,
    // In die Spielfläche (neues Zeichnen leert sie, dann wieder hinein) und Reif an alle Würfel dieses Wurfs
    () => {
      if (el.parentElement !== field) field.append(el);
      document.querySelectorAll('#center .pdie[data-w]').forEach((d) => d.classList.add('reif'));
    },
    () => {
      cancelAnimationFrame(raf);
      sparks.forEach(clearTimeout);
      el.remove();
      document.querySelectorAll('#center .pdie.reif').forEach((d) => d.classList.remove('reif'));
    },
  );
  draw();
  return END * 1000;
}
