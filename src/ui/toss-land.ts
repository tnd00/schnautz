/*
 * Landung der Wurfdinge (2.23), nachgeladen aus toss.ts. Zeiten, Kurven, Keyframes und Teilchenzahlen stammen 1:1 aus
 * der Vorlage ~/Developer/schnautz-kosmetik/wahl-5.html (LANDUNG, KLECKS, TEILCHEN, KONFETTI). Die App baut dieselben
 * Landungen nativ, Abweichungen nur nach Absprache mit a0. Einzige Zutat: `k` skaliert Größen und Wege für kleine Ziele,
 * Zeiten bleiben. Der Körper (Klecks, aufgesetzte Krone) hängt als Markierung im Ziel und übersteht so das Neuzeichnen
 * (bodyOf), alles, was das Ziel verlässt, fliegt einmal frei in #fly (burst).
 */
import type { TossItem } from '../game/types';

const PIC = import.meta.glob<string>('../assets/cosmetics/{wurf,aufschlag,rolle}/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
});
const pic = (dir: 'wurf' | 'aufschlag' | 'rolle', item: TossItem): string =>
  PIC[`../assets/cosmetics/${dir}/${item}.webp`] ?? '';

/** Art der Landung je Ding (wahl-5.html, DINGE Spalte 7) */
type Art = 'klecks' | 'aufsetzen' | 'herz' | 'hase' | 'huhn' | 'konfetti';
export const ART: Readonly<Record<TossItem, Art>> = {
  tomato: 'klecks',
  egg: 'klecks',
  poo: 'klecks',
  crown: 'aufsetzen',
  heart: 'herz',
  bunny: 'hase',
  gummihuhn: 'huhn',
  konfetti: 'konfetti',
  wasserbombe: 'klecks',
  torte: 'klecks',
  schneeball: 'klecks',
  pokal: 'aufsetzen',
  melone: 'klecks',
  sternschnuppe: 'klecks',
  kuerbis: 'klecks',
  bombe: 'klecks',
  eselsmuetze: 'aufsetzen',
  becher: 'klecks',
  wolle: 'klecks',
  koffer: 'klecks',
};

/** Klecks: Dauer, Rutschen nach unten, Ende (1 zerläuft, sonst Wachsen beim Versickern oder Zerstäuben). wahl-5.html KLECKS */
const KLECKS: Partial<Record<TossItem, readonly [dur: number, rutsch: number, ende: number]>> = {
  tomato: [2600, 14, 1],
  egg: [3200, 24, 1],
  poo: [3000, 6, 1],
  wasserbombe: [1800, 0, 1.18],
  torte: [3400, 28, 1],
  schneeball: [2000, 0, 1.25],
  // AW3 Runde 3 ohne Vorlage in wahl-5.html: Werte nach diesen Mustern, abgestimmt mit a0 (15.12.2026)
  melone: [3600, 14, 1],
  sternschnuppe: [4200, 0, 1.18],
  kuerbis: [2600, 10, 1],
  // Meister-Items (27.12.2026), Werte aus docs/meister-items.md der App: Bombe und Becher liegen so lange wie ihr Klang
  bombe: [3400, 0, 1.2],
  becher: [3200, 0, 1.1],
  // Meister Mau-Mau (27.12.2026), Werte aus lieferung/wolle/EINBAU.md, in der App gleich
  wolle: [3000, 0, 1.06],
  // Meister Rausschmiss (29.12.2026), Werte aus lieferung/raus/koffer/EINBAU.md, in der App gleich
  koffer: [3000, 0, 1.06],
};
/** Farben der Spritzer und Funken. wahl-5.html TEILCHEN (krone und pokal sind die Funken) */
const TEILCHEN: Partial<Record<TossItem, readonly string[]>> = {
  wasserbombe: ['#4aa8ff', '#8fd0ff', '#2f7fd6'],
  schneeball: ['#ffffff', '#dcecff', '#b9d6f2'],
  tomato: ['#e0362b', '#ff7a66'],
  egg: ['#ffcb2e', '#f8f3e4'],
  torte: ['#fff6e8', '#f3d6b0'],
  poo: ['#7a4a1f', '#9c6b3a'],
  crown: ['#ffd27a', '#fff1c4'],
  pokal: ['#ffd27a', '#fff1c4'],
  melone: ['#e8433a', '#ff7a8a', '#2fa84f'],
  sternschnuppe: ['#ffd27a', '#fff1c4', '#8f6bff'],
  kuerbis: ['#f67b20', '#ffb347', '#f6d36b'],
  bombe: ['#ff7a28', '#ffbe5a', '#4a4a55'],
  eselsmuetze: ['#9a9aa8', '#ffb3c7'],
  becher: ['#9a4a22', '#ffffff', '#f3d9b0'],
  wolle: ['#1c9a98', '#4cc4bd', '#0f6f70'],
  koffer: ['#e96258', '#419988', '#faede2'],
};
/** wahl-5.html KONFETTI */
const KONFETTI = ['#ff5a78', '#3ec7c2', '#7c5cff', '#ff9a3c', '#ffffff'];
/** Größen in px bei k = 1 (wahl-5.html: bild(…, Breite)) */
const SIZE = { klecks: 92, aufsetzen: 56, herz: 52, frei: 54, herzchen: [14, 10] } as const;
/** Krone und Pokal sitzen so weit über der Mitte des Ziels (wahl-5.html: y = b.y - 56) */
const SITZ = 56;
/** Wie lange eine Landung dauert, für die Lebensdauer der Markierung (größte Dauer der Teile) */
export const LAND_MS: Readonly<Record<TossItem, number>> = {
  tomato: 2600,
  egg: 3200,
  poo: 3000,
  crown: 2800,
  heart: 2280,
  bunny: 1900,
  gummihuhn: 1500,
  konfetti: 2600,
  wasserbombe: 1800,
  torte: 3400,
  schneeball: 2000,
  pokal: 2800,
  melone: 3600,
  sternschnuppe: 4200,
  kuerbis: 2600,
  bombe: 3400,
  eselsmuetze: 2800,
  becher: 3200,
  wolle: 3000,
  koffer: 3000,
};

/** wahl-5.html tf(dx, dy, s, r), Wege mal k */
const tf = (k: number, dx: number, dy: number, s = '1', r = 0): string =>
  `translate(calc(-50% + ${dx * k}px), calc(-50% + ${dy * k}px)) scale(${s}) rotate(${r}deg)`;
/** Bei weniger Bewegung nur ein- und ausblenden (wahl-5.html: ruhe) */
const QUIET: Keyframe[] = [{ opacity: 1 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }];

export interface Body {
  src: string;
  /** Breite in px */
  w: number;
  /** Lage der Mitte relativ zur Mitte des Ziels in px */
  dy: number;
  frames: Keyframe[];
  dur: number;
  easing: string;
  /** Klecks: leichter Schatten aus CSS (Entscheidung des Users) */
  blob: boolean;
}

/** Was im Ziel liegen bleibt: Klecks oder aufgesetzte Krone. Herz, Hase, Huhn und Konfetti haben keinen Körper. */
export function bodyOf(item: TossItem, k: number, quiet: boolean): Body | null {
  const art = ART[item];
  if (art === 'klecks') {
    const [dur, rutsch, ende] = KLECKS[item]!;
    const frames: Keyframe[] = quiet
      ? QUIET
      : [
          { transform: tf(k, 0, 0, '.35', -8), opacity: 0 },
          { transform: tf(k, 0, 0, '1.35,.7', 4), opacity: 1, offset: 0.05 },
          { transform: tf(k, 0, 0, '.92,1.08'), opacity: 1, offset: 0.1 },
          { transform: tf(k, 0, 0), opacity: 1, offset: 0.15 },
          { transform: tf(k, 0, rutsch * 0.3, '1,1.02'), opacity: 0.95, offset: 0.7 },
          { transform: tf(k, 0, rutsch, ende === 1 ? '.97,1.05' : String(ende)), opacity: 0 },
        ];
    return { src: pic('aufschlag', item), w: SIZE.klecks * k, dy: 0, frames, dur, easing: 'ease-out', blob: true };
  }
  if (art === 'aufsetzen') {
    const frames: Keyframe[] = quiet
      ? QUIET
      : [
          { transform: tf(k, 0, -40, '1.1', -20) },
          { transform: tf(k, 0, 4, '1.2,.8', 6), offset: 0.08 },
          { transform: tf(k, 0, -10, '.95,1.05', -4), offset: 0.16 },
          { transform: tf(k, 0, 0, '1', -8), offset: 0.24 },
          { transform: tf(k, 0, 0, '1', -8), offset: 0.85 },
          { transform: tf(k, 0, -6, '1', -8), opacity: 0 },
        ];
    return {
      src: pic('wurf', item),
      w: SIZE.aufsetzen * k,
      dy: -SITZ * k,
      frames,
      dur: 2800,
      easing: 'ease-out',
      blob: false,
    };
  }
  return null;
}

/**
 * Das Ziel wackelt beim Aufschlag (wahl-5.html wackeln, 300 ms). Mit `add` auf seine Lage obendrauf: Im Karussell steckt
 * die Position der Kachel im transform, sonst spränge sie so lange an den linken Rand
 */
export function wobble(el: Element | null): void {
  el?.animate(
    [
      { transform: 'none' },
      { transform: 'translate(-4px,2px) rotate(-3deg)' },
      { transform: 'translate(3px,-1px) rotate(2deg)' },
      { transform: 'none' },
    ],
    { duration: 300, composite: 'add' },
  );
}

/**
 * Das Wollknäuel rollt auf gerader Linie zum Ziel, statt zu fliegen, und zieht einen Faden hinter sich her (Zahlen aus
 * lieferung/wolle/EINBAU.md, in der App gleich). Das Bild dreht sich allein, der Schatten bleibt darunter liegen.
 */
export function roll(el: HTMLElement, dx: number, dy: number, fade: boolean, ms: number): Animation {
  const weg = Math.hypot(dx, dy);
  const t: KeyframeAnimationOptions = { duration: ms, easing: 'cubic-bezier(.25,.1,.7,.9)', fill: 'forwards' };
  const teil = (tag: 'i' | 'img', css: string, von: Keyframe, bis: Keyframe): HTMLElement => {
    const x = document.createElement(tag);
    x.style.cssText = `position:absolute;left:50%;top:50%;${css}`;
    el.append(x);
    x.animate([von, bis], t);
    return x;
  };
  el.replaceChildren();
  // Der Faden hängt am Knäuel, wächst also rückwärts bis zu seinem Anfang
  teil(
    'i',
    `width:${weg}px;height:3px;margin-top:14.5px;border-radius:2px;background:#1c9a98;transform-origin:0 50%;rotate:${Math.atan2(-dy, -dx)}rad`,
    { scale: '0 1' },
    { scale: '1 1' },
  );
  const da: Keyframe = { opacity: 1 };
  teil('i', 'width:36px;height:12px;margin:14px 0 0 -18px;border-radius:50%;background:rgb(0 0 0/.4)', da, da);
  const bild = teil(
    'img',
    'width:44px;height:44px;margin:-22px 0 0 -22px',
    { rotate: '0deg' },
    { rotate: `${(dx < 0 ? -1 : 1) * Math.min(weg * 2.65, 1080)}deg` },
  ) as HTMLImageElement;
  bild.src = pic('rolle', 'wolle');
  bild.alt = '';
  return el.animate(
    [
      { transform: 'translate(0, 0)', opacity: 1 },
      { transform: `translate(${dx}px, ${dy}px)`, opacity: fade ? 0 : 1 },
    ],
    t,
  );
}

/** Zählt bei cancel hoch: verzögerte Teilchen (Funken, Herzchen) von vorher kommen nicht mehr */
let gen = 0;
/** Neuer Tisch oder zurück in die Lobby (resetToss): Was noch verzögert kommen sollte, bleibt weg */
export function cancel(): void {
  gen++;
}

/** Element in #fly an x, y (Mitte), nach den Keyframes weg (wahl-5.html bild, T und weg) */
function put(
  fly: HTMLElement,
  x: number,
  y: number,
  make: Make,
  frames: Keyframe[],
  dur: number,
  easing = 'ease-out',
  delay = 0,
): void {
  const run = (): void => {
    const el = document.createElement(make.tag);
    el.className = 'landfx';
    el.setAttribute('aria-hidden', 'true');
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    make.apply(el);
    fly.appendChild(el);
    const an = el.animate(frames, { duration: dur, easing, fill: 'forwards' });
    an.onfinish = () => el.remove();
    // Falls die Seite im Hintergrund war und kein onfinish kommt
    setTimeout(() => el.remove(), dur + 1000);
  };
  const g = gen;
  if (delay) setTimeout(() => g === gen && run(), delay);
  else run();
}
/** Bild (Wurfding, Klecks) oder Teilchen (Spritzer, Funke, Papier) */
interface Make {
  tag: 'img' | 'i';
  apply: (el: HTMLElement) => void;
}
const image = (src: string, w: number): Make => ({
  tag: 'img',
  apply: (el) => {
    (el as HTMLImageElement).src = src;
    (el as HTMLImageElement).alt = '';
    el.style.width = `${w}px`;
  },
});
const chip = (css: string): Make => ({ tag: 'i', apply: (el) => void (el.style.cssText += css) });

/** wahl-5.html spritzer(x, y, farben, n, weit) */
function splash(fly: HTMLElement, x: number, y: number, k: number, colors: readonly string[], n: number, far: number) {
  for (let i = 0; i < n; i++) {
    const s = (5 + Math.random() * 8) * k;
    const a = Math.random() * Math.PI * 2;
    const d = far * (0.5 + Math.random() * 0.6);
    put(
      fly,
      x,
      y,
      chip(`width:${s}px;height:${s}px;border-radius:50%;background:${colors[i % colors.length]}`),
      [{ transform: tf(k, 0, 0) }, { transform: tf(k, Math.cos(a) * d, Math.sin(a) * d + 18, '.4'), opacity: 0 }],
      520 + Math.random() * 260,
      'cubic-bezier(.2,.7,.4,1)',
    );
  }
}

/**
 * Was beim Aufschlag frei fliegt: Spritzer, Funken, Herzchen, Hase, Huhn, Konfetti. x, y ist die Mitte des Ziels im
 * Fenster, `tile` wackelt. Bei weniger Bewegung bleiben nur die ein- und ausgeblendeten Dinge ohne Teilchen.
 */
export function burst(
  fly: HTMLElement,
  item: TossItem,
  x: number,
  y: number,
  k: number,
  quiet: boolean,
  tile: Element | null,
  /** Lage der aufgesetzten Krone über der Mitte, wenn sie wegen des Rands tiefer sitzt (sitIn in toss.ts) */
  sit?: number,
): void {
  const art = ART[item];
  if (!quiet) wobble(tile);
  if (art === 'klecks') {
    const c = TEILCHEN[item];
    if (c && !quiet)
      splash(
        fly,
        x,
        y,
        k,
        c,
        ['wasserbombe', 'schneeball', 'melone', 'sternschnuppe', 'bombe', 'becher'].includes(item) ? 14 : 7,
        70,
      );
    return;
  }
  if (art === 'aufsetzen') {
    if (quiet) return;
    const c = TEILCHEN[item]!;
    const sy = y + (sit ?? -SITZ * k) - 6 * k;
    // Funken 220 ms nach dem Aufsetzen, das Ziel wackelt dann noch einmal
    setTimeout(() => wobble(tile), 220);
    for (let i = 0; i < 8; i++) {
      const a = -Math.PI * (i / 7);
      const s = (6 + Math.random() * 4) * k;
      put(
        fly,
        x,
        sy,
        chip(
          `width:${s}px;height:${s}px;background:${c[i % 2]};clip-path:polygon(50% 0,62% 38%,100% 50%,62% 62%,50% 100%,38% 62%,0 50%,38% 38%)`,
        ),
        [
          { transform: tf(k, 0, 0, '.3') },
          { transform: tf(k, Math.cos(a) * 48, Math.sin(a) * 40, '1.2'), opacity: 1, offset: 0.5 },
          { transform: tf(k, Math.cos(a) * 56, Math.sin(a) * 46, '.4'), opacity: 0 },
        ],
        700,
        'ease-out',
        220,
      );
    }
    return;
  }
  if (art === 'herz') {
    const src = pic('wurf', item);
    if (quiet) {
      put(fly, x, y, image(src, SIZE.herz * k), QUIET, 1500);
      return;
    }
    put(
      fly,
      x,
      y,
      image(src, SIZE.herz * k),
      [
        { transform: tf(k, 0, 0, '1') },
        { transform: tf(k, 0, 0, '1.45'), offset: 0.45 },
        { transform: tf(k, 0, 0, '1.6'), opacity: 0 },
      ],
      420,
    );
    for (let i = 0; i < 7; i++) {
      const a = -Math.PI / 2 + (i - 3) * 0.42;
      const d = 50 + Math.random() * 30;
      put(
        fly,
        x,
        y,
        image(src, (SIZE.herzchen[0] + Math.random() * SIZE.herzchen[1]) * k),
        [
          { transform: tf(k, 0, 0, '.4') },
          { transform: tf(k, Math.cos(a) * d, Math.sin(a) * d - 20, '1', (i - 3) * 8), opacity: 1, offset: 0.5 },
          { transform: tf(k, Math.cos(a) * d * 1.1, Math.sin(a) * d - 60, '.8', (i - 3) * 12), opacity: 0 },
        ],
        1500 + Math.random() * 400,
        'ease-out',
        380,
      );
    }
    return;
  }
  if (art === 'hase') {
    const f: Keyframe[] = [{ transform: tf(k, 0, 0, '1.2,.8') }];
    for (let i = 1; i <= 3; i++) {
      f.push({ transform: tf(k, i * 42 - 21, -46, '.95,1.08'), offset: (i - 0.5) / 3.3 });
      f.push({ transform: tf(k, i * 42, 0, '1.15,.85'), offset: i / 3.3 });
    }
    f.push({ transform: tf(k, 150, -20, '1'), opacity: 0 });
    put(
      fly,
      x,
      y,
      image(pic('wurf', item), SIZE.frei * k),
      quiet ? [{ opacity: 1 }, { opacity: 0 }] : f,
      1900,
      'linear',
    );
    return;
  }
  if (art === 'huhn') {
    put(
      fly,
      x,
      y,
      image(pic('wurf', item), SIZE.frei * k),
      quiet
        ? [{ opacity: 1 }, { opacity: 0 }]
        : [
            { transform: tf(k, 0, 0, '1.45,.6', 10) },
            { transform: tf(k, 30, -70, '.9,1.15', -200), offset: 0.35 },
            { transform: tf(k, 55, 20, '1.25,.75', -340), offset: 0.6 },
            { transform: tf(k, 64, -12, '1', -360), offset: 0.75 },
            { transform: tf(k, 68, 24, '1', -360), opacity: 1, offset: 0.9 },
            { transform: tf(k, 70, 30, '1', -360), opacity: 0 },
          ],
      1500,
    );
    return;
  }
  // konfetti
  const src = pic('wurf', item);
  if (quiet) {
    put(fly, x, y, image(src, SIZE.frei * k), QUIET, 1500);
    return;
  }
  put(
    fly,
    x,
    y,
    image(src, SIZE.frei * k),
    [{ transform: tf(k, 0, 0, '1') }, { transform: tf(k, 0, 0, '1.5'), opacity: 0 }],
    260,
  );
  for (let i = 0; i < 28; i++) {
    const w = (5 + Math.random() * 5) * k;
    const h = (8 + Math.random() * 6) * k;
    const dx = (Math.random() - 0.5) * 150;
    const up = -30 - Math.random() * 60;
    put(
      fly,
      x,
      y,
      chip(`width:${w}px;height:${h}px;border-radius:2px;background:${KONFETTI[i % KONFETTI.length]}`),
      [
        { transform: tf(k, 0, 0, '.5') },
        { transform: tf(k, dx * 0.6, up, '1', Math.random() * 180), offset: 0.25 },
        { transform: tf(k, dx, 160 + Math.random() * 60, '1', 360 + Math.random() * 540), opacity: 0 },
      ],
      1800 + Math.random() * 800,
      'cubic-bezier(.25,.6,.5,1)',
    );
  }
}
