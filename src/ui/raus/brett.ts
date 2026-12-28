/*
 * Rausschmiss: wo auf dem Brett was liegt, ohne DOM. Der Ring läuft als Rechteck mit runden Ecken am Rand der Matte
 * entlang, `ring:0` liegt unten in der Mitte, von dort geht es im Uhrzeigersinn, also nach links (Entwurf A von design,
 * laufspiel/entwurf/bau.py). Die Zielfelder gehen von ihrem Ringfeld aus nach innen.
 */
export interface Pt {
  x: number;
  y: number;
}
export interface Brett {
  /** Durchmesser eines Felds und einer Figur in px */
  feld: number;
  figur: number;
  /** Durchmesser der Fläche zum Tippen um eine Figur, die ziehen darf */
  tipp: number;
  ring: Pt[];
  /** Zielfelder je Person in der Reihenfolge von `ein`, das erste liegt am Ring */
  ziele: Pt[][];
  /** Größter freier Kreis, dort stehen Becher und Würfel */
  frei: Pt & { r: number };
}

/** Punkt auf dem Ring nach `t` px und die Richtung nach innen */
function rechteck(
  w: number,
  h: number,
  rand: number,
  r: number,
): { U: number; at(t: number): Pt & { nx: number; ny: number } } {
  const [cx, cy] = [w / 2, h / 2];
  const [bw, bh] = [w - 2 * rand, h - 2 * rand];
  const [g, v, b] = [bw - 2 * r, bh - 2 * r, (Math.PI * r) / 2];
  const U = 2 * g + 2 * v + 4 * b;
  const ecke = (x: number, y: number, grad: number) => {
    const [c, s] = [Math.cos((grad * Math.PI) / 180), Math.sin((grad * Math.PI) / 180)];
    return { x: x + r * c, y: y + r * s, nx: -c, ny: -s };
  };
  const teile: [number, (s: number) => Pt & { nx: number; ny: number }][] = [
    [g / 2, (s) => ({ x: cx - s, y: cy + bh / 2, nx: 0, ny: -1 })],
    [b, (s) => ecke(cx - g / 2, cy + v / 2, 90 + (90 * s) / b)],
    [v, (s) => ({ x: cx - bw / 2, y: cy + v / 2 - s, nx: 1, ny: 0 })],
    [b, (s) => ecke(cx - g / 2, cy - v / 2, 180 + (90 * s) / b)],
    [g, (s) => ({ x: cx - g / 2 + s, y: cy - bh / 2, nx: 0, ny: 1 })],
    [b, (s) => ecke(cx + g / 2, cy - v / 2, 270 + (90 * s) / b)],
    [v, (s) => ({ x: cx + bw / 2, y: cy - v / 2 + s, nx: -1, ny: 0 })],
    [b, (s) => ecke(cx + g / 2, cy + v / 2, (90 * s) / b)],
    [g / 2, (s) => ({ x: cx + g / 2 - s, y: cy + bh / 2, nx: 0, ny: -1 })],
  ];
  return {
    U,
    at(t) {
      let rest = t % U;
      for (const [lang, f] of teile) {
        if (rest <= lang) return f(rest);
        rest -= lang;
      }
      return teile[0][1](0);
    },
  };
}

const abstand = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);
const naechster = (p: Pt, alle: readonly Pt[]): number => alle.reduce((d, q) => Math.min(d, abstand(p, q)), Infinity);

/**
 * Ab so vielen Leuten sind die Figuren kleiner als ihr Feldabstand und Umriss und Ring liegen innen (`eng` in raus.css),
 * sonst decken sie ihre Nachbarn zu (Wahl des Users 28.12.2026). Darunter bleibt alles, wie er es abgenommen hat
 */
export const ENG_AB = 7;
const normal = (s: number): number => Math.min(s + 1.5, 36);
/** 2 px Luft, auf ganz kleinen Flächen 1. Am Handy höchstens 27 px wie in der App, auf einem großen Brett bis 36 */
const klein = (s: number): number => Math.min(Math.max(s - 2, Math.min(s - 1, 20)), Math.max(27, 1.5 * s - 37.5), 36);

/** `ein`: hinter welchem Ringfeld die Zielfelder jeder Person liegen, `je`: wie viele es sind */
export function brettPlan(ring: number, ein: readonly number[], je: number, w: number, h: number): Brett {
  // Der Rand hält Figur und Zeichen auf der Matte. Wie groß eine Figur ist, hängt selbst am Rand, zweimal rechnen reicht
  const bahn = (rand: number) => rechteck(w, h, rand, Math.max(8, Math.min(74, (Math.min(w, h) - 2 * rand) * 0.24)));
  const eng = ein.length >= ENG_AB;
  const mass = eng ? klein : normal;
  const rand = mass(bahn(20).U / ring) / 2 + 5;
  const { U, at } = bahn(rand);
  const s = U / ring;
  const figur = mass(s);
  const feld = Math.min(s - 3, 32, eng ? figur - 1 : 32);
  const felder: Pt[] = Array.from({ length: ring }, (_, i) => at(i * s));
  // Auf einem großen Brett rücken die Zielfelder zusammen, sonst reichten sie bis zur Mitte
  const schritt = Math.min(eng ? s : s - 0.5, figur + 2);
  // Das erste Zielfeld liegt immer gerade vor seinem Ringfeld, so sieht man, wohin die Reihe gehört. Nur der Rest dreht sich
  const reihe = (e: number, grad: number): Pt[] => {
    const p = at(e * s);
    const [c, n] = [Math.cos((grad * Math.PI) / 180), Math.sin((grad * Math.PI) / 180)];
    const vor = Math.max(s - 0.5, schritt) + 1.5;
    return Array.from({ length: je }, (_, k) => ({
      x: p.x + p.nx * vor + (p.nx * c - p.ny * n) * k * schritt,
      y: p.y + p.ny * vor + (p.nx * n + p.ny * c) * k * schritt,
    }));
  };
  const ziele = ein.map((e) => reihe(e, 0));
  // An den Ecken laufen Reihen aufeinander zu und sähen aus wie eine. Eine Reihe dreht sich weg, bis ein Feld dazwischen
  // Platz hätte, rückt dafür aber nie näher an den Ring als zwei Nachbarn dort
  for (let runde = 0; runde < 2; runde++)
    ein.forEach((e, q) => {
      const andere = ziele.flatMap((z, i) => (i === q ? [] : z));
      const luft = (z: Pt[]): number =>
        20 * Math.min(0, ...z.map((p) => naechster(p, felder) - schritt)) +
        Math.min(2 * schritt, ...z.map((p) => naechster(p, andere)));
      let best = luft(ziele[q]);
      for (let grad = 4; grad <= 60; grad += 4)
        for (const g of [grad, -grad]) {
          const z = reihe(e, g);
          const l = luft(z);
          if (l > best + 0.5) [ziele[q], best] = [z, l];
        }
    });
  const alle = [...felder, ...ziele.flat()];
  let frei = { x: w / 2, y: h / 2, r: 0 };
  for (let x = rand; x <= w - rand; x += 6)
    for (let y = rand; y <= h - rand; y += 6) {
      const p = { x, y };
      const r = naechster(p, alle) - figur / 2;
      // Nah an der Mitte ist ein Platz ein paar px weniger wert
      if (r - abstand(p, { x: w / 2, y: h / 2 }) * 0.15 > frei.r - abstand(frei, { x: w / 2, y: h / 2 }) * 0.15)
        frei = { ...p, r };
    }
  return { feld, figur, tipp: normal(s) + 14, ring: felder, ziele, frei };
}
