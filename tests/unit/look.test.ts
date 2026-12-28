/*
 * Look am Tisch (src/ui/look.ts): Standard Sticker mit Vinyl, das Deck gilt in beiden Looks, data-theme nie unter
 * Legacy, unter Legacy lädt das Stück nach und setzt danach look-ready. Paletten und Farbe der Browserleiste je Look.
 */
import fs from 'node:fs';
import path from 'node:path';
import postcss, { type AtRule, type Rule } from 'postcss';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PREFS_DEFAULT } from '../../src/net/protocol';
import {
  applyLook,
  cosmLookOf,
  DEFAULT_DECK,
  DEFAULT_LOOK,
  designOf,
  hostLook,
  KD_BAR,
  legacyFree,
  paletteOf,
  seatDeckAttrs,
  setCosmLook,
  setDeck,
  setLook,
  sparkOf,
  tableDesign,
  themeColorOf,
} from '../../src/ui/look';
import { prefs, setPref } from '../../src/ui/prefs';
import { designHTML } from '../../src/ui/render/design';
import CATALOG from '../../src/content/cosmetics.json' with { type: 'json' };

afterEach(() => vi.unstubAllGlobals());

/** Warten auf nachgeladene Stücke: unter Last dauert schon das Laden länger als die üblichen 1 s */
const SLOW = { timeout: 30_000 };

/** Kleines html mit dataset und Klassen, Speicher aus einer Map, dazu die Browserleiste für setLook */
function fakeDom(store: Record<string, string>) {
  const cls = new Set<string>();
  const html = {
    dataset: {} as Record<string, string>,
    classList: { add: (c: string) => void cls.add(c), remove: (c: string) => void cls.delete(c) },
  };
  const bar: Record<string, string> = {};
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => (store[k] = v),
      removeItem: (k: string) => delete store[k],
    },
  });
  vi.stubGlobal('document', {
    documentElement: html,
    body: { classList: { contains: (c: string) => c === 'ingame' } },
    querySelector: (q: string) =>
      q === 'meta[name="theme-color"]' ? { setAttribute: (k: string, v: string) => (bar[k] = v) } : null,
    getElementById: () => null,
  });
  return { html, cls, bar };
}

const PALETTE_NAMES = ['gold', 'brown', 'jester', 'party'] as const;

describe('look', () => {
  it('ist Sticker mit Vinyl', () => {
    expect(DEFAULT_LOOK).toBe('sticker');
    expect(DEFAULT_LOOK).toBe(PREFS_DEFAULT.look);
    expect(DEFAULT_DECK).toBe('vinyl');
    expect(DEFAULT_DECK).toBe(PREFS_DEFAULT.deck);
  });

  it('liefert Paletten und Browserleiste je Look', () => {
    expect(themeColorOf('legacy', 'game')).toBe('#123326');
    expect(themeColorOf('legacy', 'start')).toBe('#6f6cf0');
    expect(themeColorOf('sticker', 'game')).toBe('#6f6cf0');
    expect(themeColorOf('sticker', 'game', true)).toBe('#1b194e');
    expect(themeColorOf('sticker', 'start', true)).toBe('#6f6cf0');
    // Nur eigene Schlüssel von KD_BAR, nichts aus dem Prototyp
    expect(themeColorOf('sticker', 'game', true, 'constructor')).toBe('#1b194e');
    expect(themeColorOf('sticker', 'game', false, '')).toBe('#6f6cf0');
    expect(themeColorOf('legacy', 'game', true)).toBe('#123326');
    expect(paletteOf('legacy', 'gold')[0]).toBe('#f3cd7d');
    for (const l of ['legacy', 'sticker'] as const) {
      for (const n of PALETTE_NAMES) {
        expect(paletteOf(l, n).length).toBeGreaterThan(3);
        for (const c of paletteOf(l, n)) expect(c).toMatch(/^#[0-9a-f]{6}$/);
      }
    }
    // Sticker: kein Sonnengelb (gehört dem Logo), Limette nur in der Cabo-Krone
    const sticker = PALETTE_NAMES.flatMap((n) => paletteOf('sticker', n));
    expect(sticker).not.toContain('#ffd84d');
    for (const n of PALETTE_NAMES) if (n !== 'gold') expect(paletteOf('sticker', n)).not.toContain('#c8f25c');
  });

  it('setzt unter Legacy kein Thema, lädt nach und meldet look-ready', async () => {
    const { html, cls } = fakeDom({ 'schnautz:design': '"legacy"', 'schnautz:theme': '"dark"' });
    applyLook();
    expect(html.dataset).toEqual({ look: 'legacy', deck: 'vinyl' });
    await vi.waitFor(() => expect(cls.has('look-ready')).toBe(true), SLOW);
  });

  it('setzt unter Sticker Look, Deck und Thema', () => {
    const { html } = fakeDom({ 'schnautz:theme': '"dark"' });
    applyLook();
    expect(html.dataset).toEqual({ look: 'sticker', deck: 'vinyl', theme: 'dark' });
  });

  it('nimmt das Deck in jedem Design, das Thema ändert es nicht', () => {
    const { html } = fakeDom({ 'schnautz:deck': '"classic"' });
    applyLook();
    expect(html.dataset).toEqual({ look: 'sticker', deck: 'classic', theme: 'light' });
    // vinyl-ein-deck: Gespeichertes Vinyl dunkel ist jetzt Vinyl, unter Legacy hell (kein data-theme)
    const legacy = fakeDom({ 'schnautz:design': '"legacy"', 'schnautz:deck': '"vinyl-dark"' });
    applyLook();
    expect(legacy.html.dataset).toEqual({ look: 'legacy', deck: 'vinyl' });
    const dark = fakeDom({ 'schnautz:theme': '"dark"', 'schnautz:deck': '"vinyl"' });
    applyLook();
    expect(dark.html.dataset).toEqual({ look: 'sticker', deck: 'vinyl', theme: 'dark' });
  });

  it('merkt die Wahl aus dem Bogen „Design“ und setzt sie an html', async () => {
    const store: Record<string, string> = {};
    const { html, bar } = fakeDom(store);
    setDeck('classic');
    expect(store['schnautz:deck']).toBe('"classic"');
    expect(html.dataset).toEqual({ look: 'sticker', deck: 'classic', theme: 'light' });
    const legacy = setLook('legacy');
    // Legacy gilt und wird gespeichert, erst wenn sein Stück geladen ist, dann auch die Browserleiste am Tisch
    expect(html.dataset.look).toBe('sticker');
    // Die Deckwahl hat Automatisch beendet und das Design als Sticker festgehalten, Legacy steht noch nicht da
    expect(store['schnautz:design']).toBe('"sticker"');
    expect(await legacy).toBe(true);
    expect(store['schnautz:design']).toBe('"legacy"');
    expect(html.dataset).toEqual({ look: 'legacy', deck: 'classic' });
    expect(bar.content).toBe('#123326');
    expect(await setLook('dark')).toBe(true);
    expect(store['schnautz:design']).toBe('"sticker"');
    expect(store['schnautz:theme']).toBe('"dark"');
    expect(html.dataset).toEqual({ look: 'sticker', deck: 'classic', theme: 'dark' });
    expect(bar.content).toBe('#1b194e');
    expect(designOf(prefs())).toBe('dark');
    void setLook('sticker');
    expect(store['schnautz:design']).toBe('"sticker"');
    expect(store['schnautz:theme']).toBe('"light"');
    expect(html.dataset).toEqual({ look: 'sticker', deck: 'classic', theme: 'light' });
    expect(bar.content).toBe('#6f6cf0');
    expect(prefs()).toMatchObject({ look: 'sticker', deck: 'classic' });
  });

  it('ordnet die Ausrüstung aus der App Design, Thema, Deck und Rücken zu (Kosmetik Stufe 3)', () => {
    const light = { theme: 'light' } as const;
    const dark = { theme: 'dark' } as const;
    const D: Record<string, [string, string | null]> = {
      'design.neon': ['dark', 'neon'],
      'design.kreide': ['dark', 'kreide'],
      'design.strand': ['sticker', 'strand'],
      'design.weltall': ['dark', 'weltall'],
      'design.arcade': ['dark', 'arcade'],
      'design.abendstrand': ['dark', 'abendstrand'],
      'design.gold': ['dark', 'gold'],
      'design.legacy': ['legacy', null],
      'design.sticker': ['sticker', null],
      'design.nix': ['sticker', null],
      neon: ['sticker', null],
    };
    for (const [id, [design, kd]] of Object.entries(D))
      expect(cosmLookOf(light, id, undefined), id).toMatchObject({ design, kd });
    // Jedes Design färbt die Browserleiste am Tisch, nur dort, und Legacy bleibt Filz
    const kds = Object.values(D).flatMap(([, kd]) => (kd ? [kd] : []));
    expect(new Set(kds).size).toBe(Object.keys(KD_BAR).length);
    for (const kd of kds) {
      expect(themeColorOf('sticker', 'game', kd !== 'strand', kd), kd).toMatch(/^#[0-9a-f]{6}$/);
      expect(themeColorOf('sticker', 'game', kd !== 'strand', kd), kd).toBe(KD_BAR[kd]);
      expect(themeColorOf('sticker', 'lobby', true, kd)).toBe('#6f6cf0');
      expect(themeColorOf('legacy', 'game', false, kd)).toBe('#123326');
    }
    // Hell im Gerät dunkel: strand bringt sein helles Thema mit, Sticker behält das Thema des Geräts
    expect(cosmLookOf(dark, 'design.strand', undefined).design).toBe('sticker');
    expect(cosmLookOf(dark, 'design.sticker', undefined).design).toBe('dark');
    const R = [
      'streifen',
      'punkte',
      'wellen',
      'raster',
      'picknick',
      'glitzer',
      'rosegold',
      'karo',
      'folie',
      'holo',
      'spicker',
    ];
    for (const r of R) expect(cosmLookOf(light, undefined, `karten.${r}`)).toMatchObject({ deck: 'vinyl', kr: r });
    expect(cosmLookOf(light, undefined, 'karten.classic')).toMatchObject({ deck: 'classic', kr: null });
    // vinyl-ein-deck: karten.vinyl-dark bleibt im Katalog nur als andere Kennung für Vinyl
    expect(cosmLookOf(light, undefined, 'karten.vinyl-dark')).toMatchObject({ deck: 'vinyl', kr: null });
    expect(cosmLookOf(light, undefined, 'karten.__proto__')).toMatchObject({ deck: 'vinyl', kr: null });
    expect(cosmLookOf(light, 'design.constructor', 'karten.toString')).toMatchObject({ kd: null, kr: null });
  });

  it('W59: Deck eines Platzes als Attribute, Rücken über Vinyl, ohne Kosmetik das Grund- oder Standarddeck', () => {
    const store: Record<string, string> = {};
    const { html } = fakeDom(store);
    // karten-sitz: Webseite und KI tragen das Grunddeck des Geräts, nie einen Rücken
    html.dataset.deck = 'classic';
    expect(seatDeckAttrs(undefined)).toBe(' data-deck="classic" data-kr=""');
    // Kommt das Gerätedeck aus der Kosmetik der App, gilt der Standard Vinyl, im dunklen Thema dimmt es die CSS
    store['schnautz:kk'] = 'true';
    expect(seatDeckAttrs(undefined)).toBe(' data-deck="vinyl" data-kr=""');
    html.dataset.theme = 'dark';
    expect(seatDeckAttrs(undefined)).toBe(' data-deck="vinyl" data-kr=""');
    delete html.dataset.theme;
    // Eine eigene Wahl beendet das, die Kosmetik setzt es wieder
    setDeck('classic');
    expect(store['schnautz:kk']).toBe('false');
    expect(seatDeckAttrs(undefined)).toBe(' data-deck="classic" data-kr=""');
    setCosmLook(undefined, 'karten.classic');
    expect(store['schnautz:kk']).toBe('true');
    expect(seatDeckAttrs(undefined)).toBe(' data-deck="vinyl" data-kr=""');
    setCosmLook(undefined, 'karten.holo');
    expect(seatDeckAttrs(undefined)).toBe(' data-deck="vinyl" data-kr=""');
    expect(seatDeckAttrs('holo')).toBe(' data-deck="vinyl" data-kr="holo"');
    expect(seatDeckAttrs('classic')).toBe(' data-deck="classic" data-kr=""');
    // Ein Gast mit karten.vinyl-dark aus einer älteren App sitzt mit Vinyl am Tisch
    expect(seatDeckAttrs('vinyl-dark')).toBe(' data-deck="vinyl" data-kr=""');
    // Unbekanntes aus dem Netz wird Standard und landet nie roh im HTML
    expect(seatDeckAttrs('"><img src=x>')).toBe(' data-deck="vinyl" data-kr=""');
    expect(seatDeckAttrs('__proto__')).toBe(' data-deck="vinyl" data-kr=""');
  });

  it('W59: das geteilte Design des Gastgebers gilt am Tisch, wird nie gemerkt und weicht danach der eigenen Wahl', async () => {
    const store: Record<string, string> = {};
    const { html } = fakeDom(store);
    applyLook();
    expect(html.dataset).toMatchObject({ look: 'sticker', theme: 'light' });
    hostLook('gold');
    await vi.waitFor(() => expect(html.dataset).toMatchObject({ look: 'sticker', theme: 'dark', kd: 'gold' }), SLOW);
    expect(store['schnautz:kd']).toBeUndefined();
    // Standard-Designs teilt niemand
    hostLook('legacy');
    expect(html.dataset.kd).toBeUndefined();
    expect(html.dataset.theme).toBe('light');
    hostLook('strand');
    expect(html.dataset.kd).toBe('strand');
    hostLook(null);
    expect(html.dataset).toEqual({ look: 'sticker', deck: DEFAULT_DECK, theme: 'light' });
  });

  it('W106: nennt das Design, das am Tisch gerade gilt: geteilt vor eigen, sonst Sticker oder Legacy', () => {
    const store: Record<string, string> = {};
    fakeDom(store);
    expect(tableDesign()).toBe('design.sticker');
    store['schnautz:kd'] = JSON.stringify('neon');
    expect(tableDesign()).toBe('design.neon');
    hostLook('gold');
    expect(tableDesign()).toBe('design.gold');
    // Erfundenes vom Gastgeber kommt nie in die Szene
    hostLook('__proto__');
    expect(tableDesign()).toBe('design.neon');
    // Unter Legacy gilt kein eigenes Kosmetik-Design, ein geteiltes schon
    setPref('look', 'legacy');
    expect(tableDesign()).toBe('design.legacy');
    hostLook('strand');
    expect(tableDesign()).toBe('design.strand');
    hostLook(null);
    setPref('look', 'sticker');
  });

  it('setzt Kosmetik aus der App an html, merkt sie pro Gerät, und eine Wahl im Bogen beendet sie', async () => {
    const store: Record<string, string> = {};
    const { html, cls } = fakeDom(store);
    setCosmLook('design.gold', 'karten.holo');
    // Rücken sofort, das Design nach seinem dunklen Stück
    expect(store['schnautz:kr']).toBe('"holo"');
    expect(html.dataset).toMatchObject({ deck: 'vinyl', kr: 'holo' });
    await vi.waitFor(() => expect(html.dataset).toMatchObject({ look: 'sticker', theme: 'dark', kd: 'gold' }), SLOW);
    expect(store['schnautz:kd']).toBe('"gold"');
    await vi.waitFor(() => expect(cls.has('look-ready')).toBe(true), SLOW);
    // Neu laden: der Speicher reicht
    html.dataset = {};
    applyLook();
    expect(html.dataset).toEqual({ look: 'sticker', deck: 'vinyl', theme: 'dark', kd: 'gold', kr: 'holo' });
    // Kaputtes im Speicher gilt nicht
    store['schnautz:kd'] = '"__proto__"';
    applyLook();
    expect(html.dataset.kd).toBeUndefined();
    store['schnautz:kd'] = '"gold"';
    // Bogen: eigenes Deck beendet den Rücken, eigenes Design das Kosmetik-Design
    setDeck('classic');
    expect(store['schnautz:kr']).toBeUndefined();
    expect(html.dataset.kr).toBeUndefined();
    // Ein Look, der zum Design passt (etwa prefs aus der App), lässt es stehen, ein anderer beendet es
    expect(await setLook('dark')).toBe(true);
    expect(store['schnautz:kd']).toBe('"gold"');
    expect(await setLook('auto')).toBe(true);
    expect(store['schnautz:kd']).toBeUndefined();
    expect(html.dataset).toEqual({ look: 'sticker', deck: 'vinyl', theme: 'light' });
    // Standard aus der App räumt ebenso ab, strand ist hell
    setCosmLook('design.strand');
    await vi.waitFor(() => expect(html.dataset).toMatchObject({ theme: 'light', kd: 'strand' }), SLOW);
    expect(await setLook('sticker')).toBe(true);
    expect(html.dataset.kd).toBe('strand');
    expect(await setLook('dark')).toBe(true);
    expect(html.dataset.kd).toBeUndefined();
    setCosmLook('design.strand');
    await vi.waitFor(() => expect(html.dataset.kd).toBe('strand'), SLOW);
    expect(await setLook('legacy')).toBe(true);
    expect(html.dataset.kd).toBeUndefined();
    setCosmLook('design.strand');
    await vi.waitFor(() => expect(html.dataset.kd).toBe('strand'), SLOW);
    setCosmLook('design.sticker');
    await vi.waitFor(() => expect(html.dataset.kd).toBeUndefined(), SLOW);
    expect(html.dataset.theme).toBe('light');
  });

  it('Automatisch aus der App lässt ein dunkles Kosmetik-Design stehen, wenn das Gerät dunkel steht', async () => {
    const store: Record<string, string> = {};
    const { html } = fakeDom(store);
    const win = window as unknown as Record<string, unknown>;
    win.matchMedia = () => ({ matches: true, addEventListener: () => undefined });
    setCosmLook('design.neon');
    await vi.waitFor(() => expect(html.dataset.kd).toBe('neon'), SLOW);
    expect(await setLook('auto')).toBe(true);
    // Das Design hält sein Thema fest, Automatisch bleibt aus
    expect(html.dataset).toMatchObject({ kd: 'neon', theme: 'dark' });
    expect(prefs().auto).toBe(false);
    win.matchMedia = () => ({ matches: false, addEventListener: () => undefined });
    expect(await setLook('auto')).toBe(true);
    expect(html.dataset.kd).toBeUndefined();
  });

  it('bleibt bei Sticker, wenn das Legacy-Stück nicht lädt', async () => {
    vi.resetModules();
    vi.doMock('../../src/styles/looks/legacy.css', () => {
      throw new Error('offline');
    });
    const look = await import('../../src/ui/look');
    const store: Record<string, string> = {};
    const { html } = fakeDom(store);
    expect(await look.setLook('legacy')).toBe(false);
    expect(store['schnautz:design']).toBeUndefined();
    expect(look.lookLoading()).toBe(false);
    // Auch beim Start mit gespeichertem Legacy steht der Tisch dann in Sticker statt ohne Farben
    store['schnautz:design'] = '"legacy"';
    look.applyLook();
    await vi.waitFor(() => expect(html.dataset).toMatchObject({ look: 'sticker', theme: 'light' }), SLOW);
    vi.doUnmock('../../src/styles/looks/legacy.css');
  });

  it('lädt Legacy auch, wenn die Schrift Fraunces nicht lädt', async () => {
    vi.resetModules();
    const look = await import('../../src/ui/look');
    const store: Record<string, string> = {};
    const { html } = fakeDom(store);
    (document as unknown as { fonts: unknown }).fonts = { load: () => Promise.reject(new Error('Schrift offline')) };
    expect(await look.setLook('legacy')).toBe(true);
    expect(html.dataset.look).toBe('legacy');
  }, 30_000);

  it('bleibt hell, wenn das dunkle Stück nicht lädt', async () => {
    vi.resetModules();
    vi.doMock('../../src/styles/looks/dark.css', () => {
      throw new Error('offline');
    });
    const look = await import('../../src/ui/look');
    const store: Record<string, string> = {};
    const { html } = fakeDom(store);
    expect(await look.setLook('dark')).toBe(false);
    expect(store['schnautz:theme']).toBeUndefined();
    expect(look.lookLoading()).toBe(false);
    store['schnautz:theme'] = '"dark"';
    look.applyLook();
    await vi.waitFor(() => expect(html.dataset).toMatchObject({ look: 'sticker', theme: 'light' }), SLOW);
    vi.doUnmock('../../src/styles/looks/dark.css');
  });

  it('gibt Limette als Funken nur der Cabo-Krone', () => {
    expect(sparkOf('sticker', true)).toBe('#c8f25c');
    expect(sparkOf('sticker', false)).toBe('#ffffff');
    expect(sparkOf('legacy', false)).toBe(paletteOf('legacy', 'gold')[0]);
  });

  it('zeigt Sticker dunkel als eigene Wahl, das Thema zählt nur unter Sticker', () => {
    expect(designOf({ look: 'sticker', theme: 'dark' })).toBe('dark');
    expect(designOf({ look: 'legacy', theme: 'dark' })).toBe('legacy');
    const html = designHTML({ ...PREFS_DEFAULT, auto: false, theme: 'dark' });
    expect([...html.matchAll(/data-dsg="look" data-v="(\w+)"/g)].map((m) => m[1])).toEqual([
      'auto',
      'sticker',
      'dark',
      'legacy',
    ]);
    expect(html).toContain('aria-checked="true" tabindex="0" data-dsg="look" data-v="dark"');
  });

  it('zeigt im Bogen zwei Radiogruppen mit der aktuellen Wahl', () => {
    const html = designHTML({ ...PREFS_DEFAULT, auto: false, look: 'legacy', deck: 'vinyl' });
    // Mit Automatisch steht die Wahl auf „Automatisch“
    expect(designHTML(PREFS_DEFAULT)).toContain('aria-checked="true" tabindex="0" data-dsg="look" data-v="auto"');
    expect(html.match(/role="radiogroup"/g)).toHaveLength(2);
    const checked = [...html.matchAll(/data-dsg="(\w+)" data-v="([\w-]+)"/g)].filter((m) =>
      html.includes(`aria-checked="true" tabindex="0" data-dsg="${m[1]}" data-v="${m[2]}"`),
    );
    expect(checked.map((m) => `${m[1]}:${m[2]}`)).toEqual(['look:legacy', 'deck:vinyl']);
    // Jedes Deck zeigt seine Karten unter eigenem data-deck, unabhängig vom Deck an html
    expect(html).toContain('data-deck="vinyl"');
    expect(html).not.toContain('vinyl-dark');
    expect(html).toContain('data-deck="classic"');
    // Name kurz, Erklärsatz als Beschreibung
    expect(html).toContain('aria-labelledby="dsg-legacy" aria-describedby="dsg-legacy-d"');
    expect(html).toMatch(/<span class="rt" id="dsg-legacy">Legacy<\/span><small id="dsg-legacy-d">/);
  });
});

/*
 * Wächter aus legacy.md 13.1. Speicherwert (1) prüft tests/unit/asprefs.test.ts, Token-Parität und Literal-Verbot
 * (3, 4) tests/unit/look-css.test.ts.
 */
const ROOT = path.resolve(__dirname, '../..');
const STYLES = path.join(ROOT, 'src/styles');
const css = (f: string): string => fs.readFileSync(path.join(STYLES, f), 'utf8');
const cssFiles = (dir: string): string[] =>
  fs
    .readdirSync(path.join(STYLES, dir))
    .filter((f) => f.endsWith('.css'))
    .map((f) => (dir ? `${dir}/${f}` : f));
const STICKER_FILES = cssFiles('table').filter((f) => /\/(?:look-sticker|sticker-[\w-]+)\.css$/.test(f));

/** Alle Regeln einer Datei als [Selektor, Deklarationen], ohne @keyframes, Selektorlisten einzeln */
function rules(f: string): { sel: string; decls: string[] }[] {
  const out: { sel: string; decls: string[] }[] = [];
  postcss.parse(css(f)).walkRules((r) => {
    if (r.parent?.type === 'atrule' && /keyframes$/.test((r.parent as AtRule).name)) return;
    const decls = r.nodes.flatMap((n) => (n.type === 'decl' ? [n.prop] : []));
    for (const s of r.selectors) out.push({ sel: s.replace(/\s+/g, ' ').trim(), decls });
  });
  return out;
}

/** Tischzonen aus legacy.md 7.2 nach dem Look-Präfix */
const ZONES = [
  /^body\.ingame(?:::(?:before|after))?$/,
  /^body\.ingame(?: \.top|(?: :is\((?:\.toasts|\.netbar|#updbar)(?:, (?:\.toasts|\.netbar|#updbar))*\)))(?=$| |:|\.)/,
  /^(?:#scr-game|#overlay|#announce|#banner|#zer|#fly|#modal \.betm)(?=$| |:|\.|\[)/,
];
/** Sticker-Formen: am Tisch (body.ingame, body.emoopen) oder in einer Tischebene */
const STICKER_ZONE =
  /^(?:body\.(?:ingame|emoopen)|#(?:scr-game|table|overlay|announce|banner|zer|fly)|#modal \.betm)(?=$| |:|\.|\[)/;
/** Klassen, die der Code zusammensetzt (status.ts schreibt tone-<x>) */
const BUILT = /^tone-/;
/** Rahmen: in keinem Look umgefärbt */
const FRAME = /#menu\b|\.menudim\b|#modal(?! \.betm)|\.st-peel\b|#dev\b|\.dev\b/;

describe('W76: Legacy in der App nur mit Ausrüstung', () => {
  const app = () => vi.stubGlobal('Capacitor', { isNativePlatform: () => true });
  const offersLegacy = () => designHTML(prefs()).includes('data-v="legacy"');

  it('steht im Katalog als Aufgabe und behält Stelle 1 im Standard', () => {
    expect(CATALOG.design.aufgabe).toEqual(['design.legacy']);
    expect(CATALOG.design.standard).toEqual(['design.sticker', 'design.legacy']);
  });

  it('bleibt auf der Webseite frei: Bogen zeigt es, eine gespeicherte Wahl bleibt', async () => {
    const store: Record<string, string> = { 'schnautz:design': '"legacy"' };
    const { html } = fakeDom(store);
    expect(legacyFree()).toBe(true);
    applyLook();
    expect(html.dataset.look).toBe('legacy');
    expect(store['schnautz:design']).toBe('"legacy"');
    expect(offersLegacy()).toBe(true);
    expect(await setLook('legacy')).toBe(true);
  });

  it('fällt in der App ohne Ausrüstung auf Sticker, der Bogen bietet es nicht an, setLook wählt Sticker', async () => {
    app();
    const store: Record<string, string> = { 'schnautz:design': '"legacy"', 'schnautz:kl': '"ja"' };
    const { html } = fakeDom(store);
    // Nur ein echtes true im Speicher zählt
    expect(legacyFree()).toBe(false);
    applyLook();
    expect(html.dataset.look).toBe('sticker');
    expect(store['schnautz:design']).toBe('"sticker"');
    expect(offersLegacy()).toBe(false);
    // Auch aus Automatisch heraus (Befehl prefs mit look legacy): Sticker als eigene Wahl
    setPref('auto', true);
    expect(prefs().auto).toBe(true);
    expect(await setLook('legacy')).toBe(true);
    expect(html.dataset.look).toBe('sticker');
    expect(prefs()).toMatchObject({ look: 'sticker', auto: false });
  });

  it('gilt in der App, solange cosmetics es ausrüstet, und endet mit dem nächsten Befehl ohne', async () => {
    app();
    const store: Record<string, string> = {};
    const { html } = fakeDom(store);
    setCosmLook('design.legacy', 'karten.classic');
    expect(store['schnautz:kl']).toBe('true');
    await vi.waitFor(() => expect(html.dataset.look).toBe('legacy'), SLOW);
    expect(offersLegacy()).toBe(true);
    // Neu laden: gemerkt pro Gerät, kein Umweg über Sticker
    html.dataset = {};
    applyLook();
    expect(html.dataset.look).toBe('legacy');
    // Ausrüstung ohne Design (Standard): Legacy endet
    setCosmLook(undefined, 'karten.classic');
    expect(store['schnautz:kl']).toBe('false');
    expect(html.dataset.look).toBe('sticker');
    expect(store['schnautz:design']).toBe('"sticker"');
    expect(offersLegacy()).toBe(false);
  });
});

describe('Wächter Legacy-Design', () => {
  it('2: der Tisch steht in index.html statisch versteckt', () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    expect(html).toMatch(/<section\b[^>]*\bid="scr-game"[^>]*\bhidden\b[^>]*>/);
  });

  it('5: Legacy-Regeln tragen Präfix und Tischzone, Sticker-Regeln ihr Präfix und treffen nie den Rahmen', () => {
    const LEG = ":root[data-look='legacy']";
    const legacyBad = rules('looks/legacy.css')
      .filter(({ sel, decls }) => {
        if (!sel.startsWith(LEG)) return true;
        const rest = sel.slice(LEG.length).trim();
        if (!rest) return !decls.every((d) => d.startsWith('--'));
        return !ZONES.some((z) => z.test(rest)) || FRAME.test(rest);
      })
      .map((r) => r.sel);
    expect(legacyBad).toEqual([]);
    // Die Wache in base.css ist die eine Legacy-Regel im Haupt-CSS
    const guard = rules('base.css').filter((r) => r.sel.includes("data-look='legacy'"));
    expect(guard.map((r) => r.decls)).toEqual([['visibility']]);

    const STK = /^:root\[data-look='sticker'\](?:\[data-theme='dark'\])?/;
    const stickerBad = STICKER_FILES.flatMap((f) =>
      rules(f)
        .filter(({ sel, decls }) => {
          const m = STK.exec(sel);
          if (!m) return true;
          const rest = sel.slice(m[0].length).trim();
          if (!rest) return !decls.every((d) => d.startsWith('--'));
          return !STICKER_ZONE.test(rest) || FRAME.test(rest);
        })
        .map((r) => `${f}: ${r.sel}`),
    );
    expect(stickerBad).toEqual([]);
  });

  it('Decks hängen an data-deck, nur Vinyl folgt dem dunklen Thema (vinyl-ein-deck), kein Design färbt sie um', () => {
    const DARK = ":scope:is([data-theme='dark'], [data-theme='dark'] *)";
    for (const f of ['table/cards-vinyl.css', 'cards.css', 'table/tokens-dark.css']) {
      const bad = rules(f).filter(
        (r) =>
          r.decls.some((d) => d.startsWith('--card-')) &&
          /data-(?:theme|look)/.test(r.sel) &&
          !(f === 'table/cards-vinyl.css' && r.sel === DARK),
      );
      expect(bad.map((r) => `${f}: ${r.sel}`)).toEqual([]);
    }
    // Die dunklen Werte stehen genau einmal da, am Thema statt an einem eigenen Deck
    expect(
      rules('table/cards-vinyl.css')
        .filter((r) => r.sel.includes('data-theme'))
        .map((r) => r.sel),
    ).toEqual([DARK]);
    expect(css('table/cards-vinyl.css')).not.toContain('vinyl-dark');
    // Ein Scope für beide Vinyl-Decks, er endet vor jedem anderen Deck
    expect(css('table/cards-vinyl.css')).toContain(
      "@scope ([data-deck^='vinyl']) to ([data-deck]:not([data-deck^='vinyl']))",
    );
  });

  it('6: der Rahmen liest keine Tisch-Tokens', () => {
    const frameFiles = [
      'sticker.css',
      'start.css',
      'lobby.css',
      'sheets.css',
      'dev.css',
      'design.css',
      'prefs.css',
      'updates.css',
    ];
    const FRAME_SEL = /#modal(?! \.betm)|#menu\b|#scr-start\b|#scr-lobby\b|body:not\(\.ingame\)/;
    const bad: string[] = [];
    for (const f of cssFiles('')) {
      const whole = frameFiles.includes(f);
      postcss.parse(css(f)).walkDecls((d) => {
        if (!d.value.includes('var(--tb-')) return;
        const r = d.parent as Rule;
        if (whole || (r.type === 'rule' && r.selectors.some((s) => FRAME_SEL.test(s))))
          bad.push(`${f}: ${r.type === 'rule' ? r.selector : '?'} { ${d.prop} }`);
      });
    }
    expect(bad).toEqual([]);
  });

  it('7: jede Klasse in den Look-Dateien gibt es noch im Markup', () => {
    const src = (dir: string): string[] =>
      fs
        .readdirSync(dir, { withFileTypes: true })
        .flatMap((d) =>
          d.isDirectory() ? src(path.join(dir, d.name)) : d.name.endsWith('.ts') ? [path.join(dir, d.name)] : [],
        );
    const code = [...src(path.join(ROOT, 'src')), path.join(ROOT, 'index.html')]
      .map((f) => fs.readFileSync(f, 'utf8'))
      .join('\n');
    const dead = new Set<string>();
    for (const f of ['looks/legacy.css', 'looks/dark.css', ...STICKER_FILES]) {
      for (const { sel } of rules(f)) {
        for (const [, c] of sel.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)) {
          if (!BUILT.test(c) && !new RegExp(`(?<![\\w-])${c.replace(/-/g, '\\-')}(?![\\w-])`).test(code))
            dead.add(`${f}: .${c}`);
        }
      }
    }
    expect([...dead]).toEqual([]);
  });
});

describe('Konfetti je Kosmetik-Design', () => {
  it('nimmt Party und Narr aus --kd-fx, die Spicker-Krone und der Haufen bleiben', () => {
    const gold = paletteOf('sticker', 'gold');
    const brown = paletteOf('sticker', 'brown');
    const party = paletteOf('sticker', 'party');
    vi.stubGlobal('document', { documentElement: {} });
    vi.stubGlobal('getComputedStyle', () => ({
      getPropertyValue: (p: string) => (p === '--kd-fx' ? ' #111111, #222222 ' : ''),
    }));
    expect(paletteOf('sticker', 'party')).toEqual(['#111111', '#222222']);
    expect(paletteOf('sticker', 'jester')).toEqual(['#111111', '#222222']);
    expect(paletteOf('sticker', 'gold')).toEqual(gold);
    expect(paletteOf('sticker', 'brown')).toEqual(brown);
    // Ohne Design (Variable leer) wie bisher
    vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '' }));
    expect(paletteOf('sticker', 'party')).toEqual(party);
  });

  it('jedes Design in kosmetik.css hat eine Palette aus mindestens vier Hexfarben', () => {
    const fx = new Map<string, string>();
    postcss.parse(css('looks/kosmetik.css')).walkDecls('--kd-fx', (d) => {
      const kd = /data-kd='(\w+)'/.exec((d.parent as Rule).selector)?.[1];
      if (kd) fx.set(kd, d.value);
    });
    expect([...fx.keys()].sort()).toEqual(Object.keys(KD_BAR).sort());
    for (const [kd, v] of fx) expect(v, kd).toMatch(/^#[0-9a-f]{6}(, #[0-9a-f]{6}){3,}$/);
  });
});
