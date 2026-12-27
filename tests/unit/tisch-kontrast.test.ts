/**
 * Kontrast am Tisch, gerechnet aus den CSS-Dateien: je Design (Sticker, Sticker dunkel, Legacy, jedes data-kd) und Spiel
 * die Paare Schrift auf Grund, dazu die Kartenvorderseiten je Deck. Schwelle 4,5 zu 1 für kleine Schrift, 3 zu 1 für
 * große (ab 24 px oder ab 18,66 px fett) und für Zeichen mit Bedeutung. Verläufe zählen mit jedem Farbstopp, durchscheinende
 * Flächen liegen erst auf ihrem Grund. Welche Farbe worauf liegt, steht in den Regeln (look-sticker.css, sticker-*.css
 * und für Legacy table.css, cabo.css, durak.css, feedback.css, shithead-flow.css) und ist hier von Hand übertragen.
 * Farben entscheidet der User: Was heute unter der Schwelle liegt, steht in OFFEN und wird nicht geprüft.
 */
import fs from 'node:fs';
import path from 'node:path';
import postcss from 'postcss';
import { describe, expect, it } from 'vitest';
import CATALOG from '../../src/content/cosmetics.json' with { type: 'json' };

const STYLES = path.resolve(__dirname, '../../src/styles');
type Vars = Map<string, string>;
type Rgba = [number, number, number, number];

// ---------- Werte aus den CSS-Dateien ----------

const roots = new Map<string, postcss.Root>();
/** Alle Custom Properties der Regeln, deren Selektor passt, in Dateireihenfolge. Eine fehlende Regel ist ein Fehler. */
function vars(file: string, hit: (selector: string) => boolean): Vars {
  if (!roots.has(file)) roots.set(file, postcss.parse(fs.readFileSync(path.join(STYLES, file), 'utf8')));
  const out: Vars = new Map();
  roots.get(file)!.walkRules((r) => {
    if (hit(r.selector.replace(/\s+/g, ' '))) r.each((d) => void (d.type === 'decl' && out.set(d.prop, d.value)));
  });
  if (![...out.keys()].some((k) => k.startsWith('--'))) throw new Error(`keine Werte in ${file}`);
  return out;
}
const is = (s: string) => (x: string) => x === s;

const GAME_IS = ":is([class^='g-'], [class*=' g-'])";
const LEGACY = ":root[data-look='legacy']";
const DARK = ":root[data-look='sticker'][data-theme='dark']";
const KD = CATALOG.design.items.map((x) => x.id.slice('design.'.length));
const GAMES = ['schnautz', 'shithead', 'durak', 'cabo', 'pasch', 'maumau', 'gier'];
/** Helle Designs aus der App. Alle anderen bauen auf Sticker dunkel auf (KD in src/ui/look.ts) */
const KD_LIGHT = ['strand'];

const cache = new Map<string, Vars>();
function design(name: string, game: string): Vars {
  const key = `${name} ${game}`;
  if (cache.has(key)) return cache.get(key)!;
  const kd = KD.includes(name);
  const dark = name === 'dunkel' || (kd && !KD_LIGHT.includes(name));
  const layers = [
    vars('base.css', is(':root')),
    vars('games.css', is(':root')),
    vars('table/tokens-sticker.css', is(':root')),
    vars('table/tokens-dice.css', is(':root')),
    new Map([['--g', `var(--st-${game})`]]),
  ];
  if (name === 'legacy') layers.push(vars('table/tokens.css', is(LEGACY)), vars('table/tokens-dice.css', is(LEGACY)));
  else layers.push(vars('table/tokens-sticker.css', (s) => s.startsWith(':root:not(') && s.endsWith(GAME_IS)));
  if (dark) layers.push(vars('table/tokens-dark.css', is(DARK)), vars('table/tokens-dice.css', is(DARK)));
  if (kd) layers.push(vars('looks/kosmetik.css', (s) => s.endsWith(`[data-kd='${name}']`)));
  // Spielfarbe zuletzt: Sie steht an .g-<spiel> und gewinnt dort gegen :root
  if (kd && !dark) layers.push(vars('table/tokens-sticker.css', (s) => s.endsWith(GAME_IS)));
  if (dark) layers.push(vars('table/tokens-dark.css', is(`${DARK} ${GAME_IS}`)));
  const v: Vars = new Map(layers.flatMap((m) => [...m]));
  // Kein Token der Seite: der Grund ohne das, was nur weiter oben liegt (Wasser am Strand, Glanz der Ecke, Horizont)
  v.set('--tb-ground-mitte', groundFrom(30, v)).set('--tb-ground-unten', groundFrom(60, v));
  cache.set(key, v);
  return v;
}

// ---------- Farben rechnen ----------

const COLOR = /#[0-9a-f]{3,8}\b|rgba?\([^()]*\)|\btransparent\b/gi;
const MIX = new RegExp(
  `color-mix\\(\\s*in srgb,\\s*(${COLOR.source})\\s*([\\d.]+)%\\s*,\\s*(${COLOR.source})\\s*\\)`,
  'i',
);

function rgba(s: string): Rgba {
  if (s === 'transparent') return [0, 0, 0, 0];
  if (s[0] === '#') {
    const h = s.length < 6 ? [...s.slice(1)].map((c) => c + c).join('') : s.slice(1);
    const n = [0, 2, 4, 6].map((i) => parseInt(h.slice(i, i + 2) || 'ff', 16));
    return [n[0]!, n[1]!, n[2]!, n[3]! / 255];
  }
  const n = [...s.matchAll(/([\d.]+)(%?)/g)].map((m) => (m[2] ? +m[1]! / 100 : +m[1]!));
  return [n[0]!, n[1]!, n[2]!, n[3] ?? 1];
}
const over = (f: Rgba, b: Rgba): Rgba => {
  const mix = (i: 0 | 1 | 2) => f[i] * f[3] + b[i] * (1 - f[3]);
  return [mix(0), mix(1), mix(2), 1];
};

/** Löst var() und color-mix() auf, bis nur noch Farben da stehen */
function flat(value: string, v: Vars): string {
  let s = value;
  for (let i = 0; i < 200; i++) {
    const next = s
      .replace(/var\((--[\w-]+)(?:,\s*([^()]*))?\)/, (_, n: string, alt?: string) => {
        const x = v.get(n) ?? alt;
        if (x === undefined) throw new Error(`${n} hat keinen Wert`);
        return x;
      })
      .replace(MIX, (_, a: string, p: string, b: string) => {
        const [x, y, t] = [rgba(a), rgba(b), +p / 100];
        const al = x[3] * t + y[3] * (1 - t);
        const c = [0, 1, 2].map((k) => (al ? (x[k]! * x[3] * t + y[k]! * y[3] * (1 - t)) / al : 0));
        return `rgba(${c.map((z) => z.toFixed(3)).join(', ')}, ${al.toFixed(4)})`;
      });
    if (next === s) return s;
    s = next;
  }
  throw new Error(`nicht aufgelöst: ${value}`);
}

/** Ebenen eines Hintergrunds, oberste zuerst */
function layersOf(value: string, v: Vars): string[] {
  let depth = 0;
  return [...flat(value, v)]
    .map((c) => {
      depth += c === '(' ? 1 : c === ')' ? -1 : 0;
      return c === ',' && !depth ? '\n' : c;
    })
    .join('')
    .split('\n')
    .map((l) => l.trim());
}

/**
 * Der Grund unterhalb von y % der Höhe: Farbstopps, deren Stelle ganz darüber liegt, fallen weg. Durchsichtig werden sie
 * nur in den Ebenen darüber, im untersten Verlauf zählten sie sonst als Schwarz
 */
function groundFrom(y: number, v: Vars): string {
  return layersOf('var(--tb-ground)', v)
    .map((l) => {
      const at = /[\d.]+% ([\d.]+)% at [-\d.]+% ([-\d.]+)%/.exec(l);
      if (!at && !l.startsWith('linear-gradient(180deg')) return l;
      const [ry, cy] = at ? [+at[1]!, +at[2]!] : [100, 0];
      return l.replace(new RegExp(`(?:${COLOR.source})((?: [\\d.]+%?)+)`, 'gi'), (all, pos: string) =>
        cy + (ry * Math.max(...pos.match(/[\d.]+/g)!.map(Number))) / 100 < y ? (at ? 'transparent' : '') : all,
      );
    })
    .join(', ');
}

/** Jede Farbe, die dieser Hintergrund (oberste Ebene zuerst) an irgendeiner Stelle zeigen kann */
function grounds(value: string, v: Vars): Rgba[] {
  const layers = layersOf(value, v)
    // Rauschen (url) und die 1 bis 2 px großen Sterne tragen keine Schrift
    .filter((l) => !/url\(|[\d.]px [\d.]+px at/.test(l));
  let out: Rgba[] | undefined;
  for (const l of layers.reverse()) {
    const stops = (l.match(COLOR) ?? []).map(rgba);
    if (!out && stops.some((s) => s[3] < 1)) throw new Error(`unterste Ebene nicht deckend: ${value}`);
    if (stops.length) out = out ? out.flatMap((b) => stops.map((s) => over(s, b))) : stops;
  }
  if (!out) throw new Error(`kein Grund: ${value}`);
  return out;
}

const lum = (c: Rgba): number => {
  const [r, g, b] = c
    .slice(0, 3)
    .map((x) => (x / 255 <= 0.03928 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
/** Schlechtester Wert über alle Stellen des Grunds, op ist die Deckkraft der Schrift */
function contrast(fg: string, bg: string, v: Vars, op = 1): number {
  const f = flat(fg, v).match(COLOR)!.map(rgba);
  return Math.min(
    ...grounds(bg, v).flatMap((b) =>
      f.map((c) => {
        const [hi, lo] = [lum(over([c[0], c[1], c[2], c[3] * op], b)), lum(b)].sort((p, q) => q - p);
        return (hi! + 0.05) / (lo! + 0.05);
      }),
    ),
  );
}

// ---------- Paare ----------

/** Name, Schrift, Grund (oberste Ebene zuerst), Schwelle, Deckkraft. Kürzel: §x ist var(--tb-x) */
type Pair = [name: string, fg: string, bg: string, min: 3 | 4.5, op?: number];
const tb = (s: string) => s.replace(/§([\w-]+)/g, 'var(--tb-$1)');

const BOTH: Pair[] = [
  ['Kachel Name', '§seat-text', '§gloss, §seat-bg, §ground', 4.5],
  ['Kachel offline', '§offline-text', '§gloss, §seat-bg, §ground', 4.5],
  ['Wert', '§val-text', '§val-bg', 4.5],
  ['Etikett am Zug', '§tag-turn-text', '§tag-turn-bg', 4.5],
  ['Etikett klopft', '§tag-knock-text', '§tag-knock-bg', 4.5],
  ['Etikett raus', '§tag-alert-text', '§tag-alert-bg, §seat-bg, §ground', 4.5],
  ['Sprechblase', '§bubble-text', '§bubble-bg', 4.5],
  ['Sprechblase, wer spricht', 'color-mix(in srgb, §bubble-text 62%, transparent)', '§bubble-bg', 4.5],
  ['Meldung Titel', '§fx-ann-title', '§fx-ann-bg', 3],
  ['Meldung Unterzeile', '§fx-ann-soft', '§fx-ann-bg', 4.5],
  ['Meldung geklopft Unterzeile', '§fx-wood-soft', '§fx-wood-bg', 4.5],
  ['Meldung Schwimmen Titel', '§fx-sea-title', '§fx-sea-bg', 3],
  ['Meldung braun', '§fx-brown-text', '§fx-brown-bg', 4.5],
  ['Etikett am Finger', '§fx-label-text', '§fx-label-bg, §ground', 4.5],
  ['Zahl am Finger', '§num-ink-text', '§num-ink-bg', 4.5],
  ['Seitenleiste Text', '§side-text', '§side-bg, §ground', 4.5],
  ['Seitenleiste leise', '§side-soft', '§side-bg, §ground', 4.5],
  ['Reaktionen Reiter', '§fx-emotes-soft', '§fx-emotes-well, §fx-emotes-bg', 4.5],
  ['Leiste Verbindung', '§on-accent', '§net-bg', 4.5],
  ['Karte in der Legende', 'var(--st-ink)', '§card-face', 4.5],
  ['Spicker Wertmarke', '§mark-text', '§mark-bg, #fff', 4.5],
  ['Spicker Stempel „Daneben“', '§light', '§solid-ink', 3],
  ['Spicker Etikett an der gezeigten Karte', '§solid-ink', '§light', 4.5],
  ['Fokus auf dem Grund', '§focus', '§ground', 3],
  ['Fokus auf der Kachel', '§focus', '§gloss, §seat-bg, §ground', 3],
  ['Fokus am Hauptknopf', '§focus-on-dark', '§ground-unten', 3],
  ['Würfelaugen', '§die-pip', '§die-face', 3],
  ['Block letzter Eintrag', '§score-text', '§score-bg, §ground', 4.5, 0.75],
  // .pf small steht mit 0,6 im Wert: „/50“ hinter den Punkten
  ['Block wählbar', '§on-accent', '§accent', 4.5],
  ['Block wählbar, Höchstwert', '§on-accent', '§accent', 4.5, 0.6],
  ['Block frei, Name', '§score-text', '§score-bg, §ground-unten', 4.5],
  ['Block frei, Höchstwert', '§score-text', '§score-bg, §ground-unten', 4.5, 0.55 * 0.6],
  ['Block eingetragen', '§text', '§ground-unten', 4.5, 0.6],
  ['Block eingetragen, im Bogen', '§fx-emotes-text', '§fx-emotes-bg', 4.5, 0.6],
  ['Pasch Beschriftung', '§text', '§zone-bg, §ground-mitte', 4.5, 0.8],
];

const STICKER: Pair[] = [
  ['Hinweis über den Knöpfen', '§text', '§ground-unten', 4.5],
  ['Kachel „Du“ im Karussell', '§text', '§ground', 4.5],
  ['Tauschrunde Beschriftung', '§text', '§swap-bg, §ground-unten', 4.5],
  ['Schrift auf der Mitte', '§text', '§zone-bg, §ground-mitte', 4.5],
  ['Leerer Platz', '§text', 'color-mix(in srgb, §shade 30%, transparent), §zone-bg, §ground-mitte', 4.5],
  ['Meldung geklopft Titel', '§fx-ann-title', '§fx-wood-bg', 3],
  ['Zugrahmen gegen Grund', '§accent', '§ground', 3],
  ['Zugrahmen gegen Kachel', '§accent', '§seat-bg, §ground', 3],
  ['Zugrahmen am eigenen Platz', '§accent', '§ground-unten', 3],
  ['Uhr am Gegner', '§accent', '§gloss, §seat-bg, §ground', 3],
  ['Uhr am Gegner knapp', '§clk-low', '§gloss, §seat-bg, §ground', 3],
  ['Etikett', '§tag-text', '§tag-bg', 4.5],
  ['Etikett verteidigt', '§tag-def-text', '§seat-bg, §ground', 4.5],
  ['Etikett passt', '§text-soft', '§seat-bg, §ground', 4.5],
  ['KI-Schild', '§bot-text', '§bot-bg', 4.5],
  ['Beschriftung Mitte', '§cap-text', '§cap-bg', 4.5],
  ['Trumpf rot in der Beschriftung', '§suit-red', '§cap-bg', 3],
  ['Rot in der Legende', '§lg-red', '§card-face', 4.5],
  ['Zahl unter dem Stapel', '§cnt-text', '§cnt-bg', 4.5],
  ['Zahl am Stapel', '§num-ink-text', '§num-ink-bg', 4.5],
  // Die Pille der großen Hand liegt auf Rücken, der hellste (Punkte) hat Weiß
  ['Zahl der Handkarten', '§val-text', '§hand-pill-bg, #fff', 4.5],
  ['Kopfzeile', '§head-text', '§gloss, §head-bg', 4.5],
  ['Wortmarke', '§brand-text', '§brand-bg', 4.5],
  ['Hauptknopf', '§btn-go-text', '§btn-go-gloss, §btn-go-bg', 4.5],
  ['Nebenknopf', '§btn-alt-text', '§gloss, §btn-alt-bg', 4.5],
  [
    'Aufnehmen, halb durchsichtig',
    '§btn-alt-text',
    'color-mix(in srgb, §btn-alt-bg 50%, transparent), §ground-unten',
    4.5,
  ],
  ['Weiterschieben', '§sea-text', '§gloss, §btn-alt-bg', 4.5],
  ['Klopfen, Schnappen', '§btn-take-text', '§gloss, §btn-take-bg', 4.5],
  ['4er reinwerfen', '§btn-alt-text', '§gloss, §btn-throw-bg', 4.5],
  ['Bombe', '§tag-turn-text', '§gloss, §accent', 4.5],
  ['Revanche', '§btn-rv-text', '§gloss, §btn-rv-bg', 4.5],
  ['Meldung Schwimmen Unterzeile', '§text-soft', '§fx-sea-bg', 4.5],
  ['Meldung Sieg Spruch', '§fx-gold-soft', '§gloss, §accent', 4.5],
  ['Ablehnung', '§reject-text', '§reject-bg', 4.5],
  ['Reaktion gewählt', '§fx-emote-on-text', '§fx-emote-on', 4.5],
  ['Reaktion', '§fx-emotes-text', '§fx-emote-bg', 4.5],
  ['Tausch-Vorschau', 'var(--st-paper)', '§deep', 4.5],
  ['Tausch-Vorschau neuer Wert', '§accent', '§deep', 4.5],
  ['Spicker Wertmarke null', '§on-accent', '§mark-zero', 4.5],
  ['Blatt Text', '§sheet-ink', '§sheet-gloss, §sheet-bg', 4.5],
  ['Blatt leise', '§sheet-soft', '§sheet-gloss, §sheet-bg', 4.5],
  ['Blatt Zeile', '§sheet-ink', '§sheet-row', 4.5],
  ['Blatt Zeile leise', '§sheet-soft', '§sheet-row', 4.5],
  ['Blatt Zeile Sieg', '§sheet-win-text', '§sheet-win-bg', 4.5],
  ['Blatt Zeile Sieg leise', '§sheet-soft', '§sheet-win-bg', 4.5],
  ['Blatt Zeile Verlust', '§sheet-lose-text', '§sheet-lose-bg', 4.5],
  ['Blatt schwimmt', '§sea-text', '§sheet-row', 4.5],
  ['Verlauf Eingabe', '§side-soft', '§field-bg', 4.5],
];

const LEGACY_ONLY: Pair[] = [
  ['Hinweis über den Knöpfen', '§muted', '§ground-unten', 4.5],
  ['Schrift auf der Mitte', '§muted', '§zone-bg, §ground-mitte', 4.5],
  ['Meldung geklopft Titel', '§tag-knock-text', '§fx-wood-bg', 3],
  ['Text auf dem Grund', '§text', '§ground', 4.5],
  ['Zugrahmen gegen Grund', '§turn-line', '§ground', 3],
  ['Zugrahmen gegen Kachel', '§turn-line', '§seat-bg, §ground', 3],
  ['Uhr am Gegner', '§accent', '§seat-bg, §ground', 3],
  ['Uhr am Gegner knapp', '§clk-low', '§seat-bg, §ground', 3],
  ['Etikett', '§muted', '§tag-bg, §seat-bg, §ground', 4.5],
  ['Etikett verteidigt', '§tag-def-text', 'color-mix(in srgb, §lose 20%, transparent), §seat-bg, §ground', 4.5],
  ['Etikett greift an', '§accent', 'color-mix(in srgb, §accent 16%, transparent), §seat-bg, §ground', 4.5],
  ['Etikett passt', '§sea', 'color-mix(in srgb, §sea 14%, transparent), §seat-bg, §ground', 4.5],
  ['Etikett 4er', 'var(--brass-hi)', 'color-mix(in srgb, §accent 18%, transparent), §seat-bg, §ground', 4.5],
  ['Etikett Tipp', '§bet-text', 'color-mix(in srgb, §bet 22%, transparent), §seat-bg, §ground', 4.5],
  ['Etikett Spick', '§tag-knock-text', '§alert', 4.5],
  ['Etikett König', '§accent', 'color-mix(in srgb, §accent 22%, transparent), §seat-bg, §ground', 4.5],
  ['KI-Schild', 'var(--sea)', 'color-mix(in srgb, §sea 18%, transparent), §seat-bg, §ground', 4.5],
  ['Beschriftung Mitte', '§muted', 'var(--felt)', 4.5],
  ['Trumpf rot in der Beschriftung', '§lose', 'var(--felt)', 3],
  ['Zahl unter dem Stapel', '§muted', '§cnt-bg, §zone-bg, §ground-mitte', 4.5],
  ['Zahl am Stapel', '§num-text', '§num-bg', 4.5],
  ['Hauptknopf', '§btn-go-text', '§btn-go-bg', 4.5],
  ['Nebenknopf', 'var(--cream)', '§btn-alt-bg, §ground', 4.5],
  ['Klopfen, Schnappen', '§btn-take-text', '§btn-take-bg', 4.5],
  ['4er reinwerfen', '§on-accent', '§btn-throw-bg', 4.5],
  ['Bombe', '§light', '§btn-bomb-bg', 4.5],
  ['Revanche', '§btn-rv-text', '§btn-rv-bg', 4.5],
  ['Meldung Spruch', '§fx-taunt', '§fx-ann-bg', 4.5],
  ['Meldung Sieg Spruch', '§fx-gold-soft', '§fx-gold-bg', 4.5],
  ['Ablehnung', '§light', 'var(--red)', 4.5],
  ['Spicker Wertmarke null', '§light', '§mark-zero', 4.5],
  ['Blatt Text', 'var(--cream)', '§board-bg', 4.5],
  ['Blatt leise', '§muted', '§board-bg', 4.5],
  ['Blatt Kernzeile', '§sheet-core', '§board-bg', 4.5],
  ['Blatt Spruch', '§lose-text', '§board-bg', 4.5],
  ['Blatt Sieg', 'var(--brass-hi)', 'color-mix(in srgb, §accent 13%, transparent), §board-bg', 4.5],
  ['Blatt schwimmt', 'var(--sea)', '§board-bg', 4.5],
  ['Kurzmeldung', '§sheet-ink', '§sheet-bg', 4.5],
  ['Verlauf', '§log-text', '§side-bg, §ground', 4.5],
];

/** Heute unter der Schwelle, wartet auf eine Entscheidung des Users. Schlüssel „Design: Paar“ (mit Spiel, wo es zählt) */
const OFFEN: string[] = [
  'sticker: Block wählbar, Höchstwert (pasch)', // 3.61
  'sticker: Block frei, Höchstwert (pasch)', // 2.09
  'sticker: Block eingetragen (pasch)', // 2.49
  'sticker: Block eingetragen, im Bogen (pasch)', // 4.41
  'sticker: Pasch Beschriftung (pasch)', // 2.64
  'sticker: Hinweis über den Knöpfen', // 4.13
  'sticker: Kachel „Du“ im Karussell', // 2.73
  'sticker: Tauschrunde Beschriftung', // 3.24
  'sticker: Schrift auf der Mitte', // 3.24
  'sticker: Zugrahmen gegen Grund (schnautz)', // 1.29
  'sticker: Zugrahmen gegen Grund (shithead)', // 1.16
  'sticker: Zugrahmen gegen Grund (durak)', // 1.76
  'sticker: Zugrahmen gegen Grund (cabo)', // 2.12
  'sticker: Zugrahmen gegen Grund (pasch)', // 1.46
  'sticker: Zugrahmen gegen Kachel (schnautz)', // 2.11
  'sticker: Zugrahmen gegen Kachel (shithead)', // 2.36
  'sticker: Zugrahmen gegen Kachel (durak)', // 1.55
  'sticker: Zugrahmen gegen Kachel (cabo)', // 1.29
  'sticker: Zugrahmen gegen Kachel (pasch)', // 1.87
  'sticker: Zugrahmen am eigenen Platz (schnautz)', // 1.96
  'sticker: Zugrahmen am eigenen Platz (shithead)', // 1.75
  'sticker: Zugrahmen am eigenen Platz (durak)', // 2.67
  'sticker: Zugrahmen am eigenen Platz (pasch)', // 2.22
  'sticker: Uhr am Gegner (schnautz)', // 2.11
  'sticker: Uhr am Gegner (shithead)', // 2.36
  'sticker: Uhr am Gegner (durak)', // 1.55
  'sticker: Uhr am Gegner (cabo)', // 1.29
  'sticker: Uhr am Gegner (pasch)', // 1.87
  'dunkel: Block wählbar, Höchstwert (pasch)', // 3.61
  'dunkel: Block frei, Höchstwert (pasch)', // 2.41
  'dunkel: Weiterschieben', // 4.19
  'legacy: Sprechblase, wer spricht', // 4.31
  'legacy: Meldung geklopft Unterzeile', // 3.96
  'legacy: Block wählbar, Höchstwert (pasch)', // 3.83
  'legacy: Block frei, Höchstwert (pasch)', // 2.34
  'legacy: Block eingetragen (pasch)', // 3.87
  'legacy: Hinweis über den Knöpfen', // 4.12
  'legacy: Schrift auf der Mitte', // 3.60
  'legacy: Etikett König', // 4.16
  'legacy: KI-Schild', // 4.16
  'legacy: Bombe (shithead)', // 3.59
  'legacy: Revanche', // 4.09
  'legacy: Spicker Wertmarke null (cabo)', // 4.25
  'legacy: Blatt leise', // 4.46
  'neon: Block wählbar, Höchstwert (pasch)', // 3.61
  'neon: Block frei, Höchstwert (pasch)', // 2.80
  'kreide: Kachel offline', // 3.66
  'kreide: Sprechblase, wer spricht', // 3.82
  'kreide: Block letzter Eintrag (pasch)', // 3.43
  'kreide: Block wählbar, Höchstwert (pasch)', // 3.61
  'kreide: Block frei, Höchstwert (pasch)', // 1.82
  'kreide: Block eingetragen (pasch)', // 2.99
  'kreide: Block eingetragen, im Bogen (pasch)', // 4.49
  'kreide: Pasch Beschriftung (pasch)', // 4.02
  'kreide: Zugrahmen gegen Grund (schnautz)', // 2.83
  'kreide: Zugrahmen gegen Grund (shithead)', // 2.54
  'kreide: Zugrahmen gegen Kachel (schnautz)', // 2.55
  'kreide: Zugrahmen gegen Kachel (shithead)', // 2.29
  'kreide: Zugrahmen gegen Kachel (pasch)', // 2.89
  'kreide: Zugrahmen am eigenen Platz (schnautz)', // 2.83
  'kreide: Zugrahmen am eigenen Platz (shithead)', // 2.54
  'kreide: Uhr am Gegner (schnautz)', // 2.55
  'kreide: Uhr am Gegner (shithead)', // 2.29
  'kreide: Uhr am Gegner (pasch)', // 2.89
  'kreide: Etikett passt', // 3.66
  'kreide: Weiterschieben', // 4.45
  'kreide: Blatt Zeile Sieg leise (schnautz)', // 4.43
  'kreide: Blatt Zeile Sieg leise (durak)', // 3.99
  'kreide: Blatt Zeile Sieg leise (cabo)', // 3.83
  'kreide: Blatt Zeile Sieg leise (pasch)', // 4.17
  'kreide: Blatt schwimmt', // 4.45
  'strand: Block wählbar, Höchstwert (pasch)', // 3.61
  'strand: Block frei, Höchstwert (pasch)', // 2.09
  'strand: Block eingetragen (pasch)', // 3.87
  'strand: Block eingetragen, im Bogen (pasch)', // 4.46
  'strand: Uhr am Gegner (schnautz)', // 2.11
  'strand: Uhr am Gegner (shithead)', // 2.36
  'strand: Uhr am Gegner (durak)', // 1.55
  'strand: Uhr am Gegner (cabo)', // 1.29
  'strand: Uhr am Gegner (pasch)', // 1.87
  'strand: Tausch-Vorschau neuer Wert (schnautz)', // 3.51
  'weltall: Block wählbar, Höchstwert (pasch)', // 3.61
  'weltall: Block frei, Höchstwert (pasch)', // 2.76
  'weltall: Block eingetragen (pasch)', // 4.17
  'arcade: Block wählbar, Höchstwert (pasch)', // 3.61
  'arcade: Block frei, Höchstwert (pasch)', // 2.77
  'gold: Block wählbar, Höchstwert (pasch)', // 3.61
  'gold: Block frei, Höchstwert (pasch)', // 2.79
  'abendstrand: Fokus auf dem Grund', // 2.50
  'abendstrand: Block wählbar, Höchstwert (pasch)', // 3.61
  'abendstrand: Block frei, Höchstwert (pasch)', // 2.50
  'abendstrand: Block eingetragen (pasch)', // 2.66
  'abendstrand: Pasch Beschriftung (pasch)', // 2.01
  'abendstrand: Hinweis über den Knöpfen', // 4.48
  'abendstrand: Kachel „Du“ im Karussell', // 2.50
  'abendstrand: Tauschrunde Beschriftung', // 4.06
  'abendstrand: Schrift auf der Mitte', // 2.37
  'abendstrand: Leerer Platz', // 4.41
  'abendstrand: Zugrahmen gegen Grund (schnautz)', // 1.30
  'abendstrand: Zugrahmen gegen Grund (shithead)', // 1.17
  'abendstrand: Zugrahmen gegen Grund (durak)', // 1.78
  'abendstrand: Zugrahmen gegen Grund (cabo)', // 2.14
  'abendstrand: Zugrahmen gegen Grund (pasch)', // 1.48
  'abendstrand: Zugrahmen am eigenen Platz (schnautz)', // 2.34
  'abendstrand: Zugrahmen am eigenen Platz (shithead)', // 2.10
  'abendstrand: Zugrahmen am eigenen Platz (pasch)', // 2.65
  'abendstrand: Weiterschieben', // 4.36
  'sticker: Zugrahmen gegen Grund (maumau)', // 1.09
  'sticker: Zugrahmen gegen Kachel (maumau)', // 2.51
  'sticker: Zugrahmen am eigenen Platz (maumau)', // 1.65
  'sticker: Uhr am Gegner (maumau)', // 2.51
  'kreide: Zugrahmen gegen Grund (maumau)', // 2.38
  'kreide: Zugrahmen gegen Kachel (maumau)', // 2.15
  'kreide: Zugrahmen am eigenen Platz (maumau)', // 2.38
  'kreide: Uhr am Gegner (maumau)', // 2.15
  'kreide: Blatt Zeile Sieg leise (maumau)', // 4.45
  'strand: Uhr am Gegner (maumau)', // 2.51
  'abendstrand: Zugrahmen gegen Grund (maumau)', // 1.10
  'abendstrand: Zugrahmen am eigenen Platz (maumau)', // 1.97
  // Gier: Grün #2fb563, Wahl des Users vom 27.12.2026. Nur Rahmen und Uhr, jede Schrift hält ihre Schwelle
  'sticker: Zugrahmen gegen Grund (gier)', // 1.03
  'sticker: Zugrahmen gegen Kachel (gier)', // 2.65
  'sticker: Zugrahmen am eigenen Platz (gier)', // 1.56
  'sticker: Uhr am Gegner (gier)', // 2.65
  'dunkel: Uhr am Gegner (gier)', // 2.85
  'kreide: Zugrahmen gegen Grund (gier)', // 2.25
  'kreide: Zugrahmen gegen Kachel (gier)', // 2.03
  'kreide: Zugrahmen am eigenen Platz (gier)', // 2.25
  'kreide: Uhr am Gegner (gier)', // 2.03
  'strand: Uhr am Gegner (gier)', // 2.65
  'abendstrand: Zugrahmen gegen Grund (gier)', // 1.04
  'abendstrand: Zugrahmen am eigenen Platz (gier)', // 1.86
  'abendstrand: Uhr am Gegner (gier)', // 2.96
];

const DESIGNS = ['sticker', 'dunkel', 'legacy', ...KD];
/** Paare, die es nur in einem Spiel gibt, am ersten Wort des Namens */
const ONLY: Record<string, string> = {
  Block: 'pasch',
  Pasch: 'pasch',
  Tausch: 'schnautz',
  Spicker: 'cabo',
  Bombe: 'shithead',
};
/** Paare ohne Spielfarbe rechnen nur einmal */
const usesGame = (p: Pair, name: string) => {
  const g = (game: string) => flat(tb(`${p[1]} | ${p[2]}`), design(name, game));
  return g('durak') !== g('cabo');
};

/** Strand legt um den Zugrahmen noch eine Kante in Tinte (kosmetik.css), sie trägt dort den Kontrast */
const edged = (name: string, p: Pair) => name === 'strand' && p[0].startsWith('Zugrahmen');

function measure(name: string): [key: string, value: number, min: number][] {
  const games = (p: Pair) => {
    const only = ONLY[p[0].split(/[ -]/)[0]!];
    return only ? [only] : usesGame(p, name) ? GAMES : [''];
  };
  return [...BOTH, ...(name === 'legacy' ? LEGACY_ONLY : STICKER)].flatMap((p) =>
    games(p).map((g): [string, number, number] => [
      `${name}: ${p[0]}${g && ` (${g})`}`,
      contrast(tb(edged(name, p) ? '§turn-line' : p[1]), tb(p[2]), design(name, g || 'durak'), p[4]),
      p[3],
    ]),
  );
}

const classic = vars('cards.css', is('.card'));
const vinyl = vars('table/cards-vinyl.css', is(':scope'));
const vinylDark = vars('table/cards-vinyl.css', (s) => s.startsWith(":scope:is([data-theme='dark']"));
/** Name, eigene Werte, Vorderseite, Schwarz, Schrift auf den Bildern */
const DECKS: [name: string, own: Vars, face: string, black: string, onSuit?: string][] = [
  ['Vinyl', vinyl, 'var(--card-face)', 'var(--card-black)', 'var(--card-on-suit)'],
  ['Vinyl dunkel', new Map([...vinyl, ...vinylDark]), 'var(--card-face)', 'var(--card-black)', 'var(--card-on-suit)'],
  [
    'Klassisch',
    vars('cards.css', (s) => s === ":root, [data-deck='classic']"),
    classic.get('background')!,
    classic.get('color')!,
  ],
];

type Row = [key: string, value: number, min: number];
const show = (rows: Row[]) => rows.map(([k, x, min]) => `${k}: ${x.toFixed(2)} statt ${min}`);
const low = (rows: Row[]) => show(rows.filter(([, x, min]) => x < min));

describe('Kontrast am Tisch', () => {
  const all = new Map(DESIGNS.map((name) => [name, measure(name)]));

  it.each(DESIGNS)('%s: jede Schrift und jedes Zeichen über der Schwelle', (name) => {
    expect(low(all.get(name)!.filter(([k]) => !OFFEN.includes(k)))).toEqual([]);
  });

  it('OFFEN nennt nur Paare, die wirklich zu schwach sind', () => {
    const keys = [...all.values()].flatMap((rows) => rows.filter(([, x, min]) => x < min).map(([k]) => k));
    expect(OFFEN.filter((k) => !keys.includes(k))).toEqual([]);
  });

  it.each(DECKS)('Karten %s: Wert und Farbzeichen vorn, Schrift auf den Bildern', (_, own, face, black, on) => {
    const v = new Map([...design('sticker', 'durak'), ...own]);
    const rows = [black, 'var(--card-red)'].flatMap((c): Row[] => [
      [`${c} auf der Karte`, contrast(c, face, v), 4.5],
      ...(on ? [[`Schrift auf dem Bild in ${c}`, contrast(on, c, v), 3] as Row] : []),
    ]);
    if (process.env.KONTRAST_OUT) fs.appendFileSync(process.env.KONTRAST_OUT, `${show(rows).join(' | ')}\n`);
    expect(low(rows)).toEqual([]);
  });

  // Nur zum Nachmessen: alle Werte in eine Datei
  if (process.env.KONTRAST_OUT)
    fs.writeFileSync(
      process.env.KONTRAST_OUT,
      [...all.values()]
        .map((rows) => rows.map(([k, x, m]) => `${x < m ? 'ROT' : 'ok '} ${x.toFixed(2)} ${m} ${k}\n`).join(''))
        .join(''),
    );
});
