/*
 * Look am Tisch (Plan 2.8 Abschnitt 8, legacy.md 8 und 9): Sticker oder Legacy-Design als `data-look` an `html`, das
 * Kartendeck (Vinyl oder Klassisch) getrennt davon als `data-deck`. Dazu das Thema als `data-theme`, aber nur unter
 * Sticker. Das dunkle Thema dimmt Vinyl (table/cards-vinyl.css), sonst färbt kein Design ein Deck um. Ein neues Deck braucht nur seinen Wert,
 * einen Texteintrag und eine CSS-Datei (Anleitung in table/cards-vinyl.css). Render-Code verzweigt nie nach Look oder
 * Deck, Ausnahmen stehen nur hier (Paletten, theme-color, Nachladen der Stücke).
 *
 * Sticker und alle Decks stehen im Haupt-CSS. Legacy (Tokens und Filz-Dekor, styles/looks/legacy.css) und das
 * dunkle Thema kommen per import() erst, wenn jemand sie wählt. Bis das Legacy-Stück da ist, hält die Wache in
 * base.css den Tisch unsichtbar (Klasse `look-ready`, spätestens nach 3 Sekunden), damit nichts aufblitzt.
 */
import { PREFS_DEFAULT, type Prefs } from '../net/protocol';
import { relayoutOpps } from './carousel';
import { dlog } from './devlog';
import { isApp } from './native';
import { prefs, setPref } from './prefs';
import { render } from './render/index';
import { LS } from './storage';

export type Look = Prefs['look'];
export type Deck = Prefs['deck'];
/** Wahl im Bogen „Design“: Sticker hell, Sticker dunkel oder Legacy */
export type Design = Look | 'dark';

/** Die Wahl im Bogen zu einem Stand der Vorlieben. Das Thema zählt nur unter Sticker. */
export const designOf = (p: Pick<Prefs, 'look' | 'theme'>): Design =>
  p.look === 'sticker' && p.theme === 'dark' ? 'dark' : p.look;

/** Sticker. Der Wert steht in PREFS_DEFAULT, damit asPrefs denselben nimmt. */
export const DEFAULT_LOOK: Look = PREFS_DEFAULT.look;
/** Vinyl, in jedem Design */
export const DEFAULT_DECK: Deck = PREFS_DEFAULT.deck;

/** Paletten für Konfetti und Zeremonien nach Namen */
export type PaletteName = 'gold' | 'brown' | 'jester' | 'party';

/** So lange wartet der Tisch höchstens auf das Legacy-Stück */
const LEGACY_WAIT_MS = 3000;

let legacy: Promise<boolean> | null = null;
let legacyOk = false;
/** Neueste Wahl im Bogen: Eine ältere, deren Stück erst später ankommt, gilt nicht mehr */
let pick = 0;

let darkBusy = false;
let kosm: Promise<unknown> | null = null;
let kosmBusy = false;

/** Lädt das Legacy-, das dunkle oder das Kosmetik-Stück gerade? Dann lädt ein Fehler die Seite nicht neu (vite:preloadError in main.ts) */
export const lookLoading = (): boolean => (!!legacy && !legacyOk) || darkBusy || kosmBusy;

/**
 * Kosmetik Stufe 3: Designs aus der App (design.<name>) als data-kd mit ihrem Thema, Kartenrücken (karten.<name>) als
 * data-kr über Vinyl. Gemerkt pro Gerät unter `kd` und `kr`, nie im Netz. CSS in styles/looks/kosmetik.css.
 */
const KD: Record<string, Prefs['theme']> = {
  neon: 'dark',
  kreide: 'dark',
  strand: 'light',
  weltall: 'dark',
  arcade: 'dark',
  abendstrand: 'dark',
  gold: 'dark',
};
/** Browserleiste am Tisch je Design: --sn-ground der dunklen, bei strand das Meer oben im Verlauf (kosmetik.css) */
export const KD_BAR: Record<string, string> = {
  neon: '#0d0a1f',
  kreide: '#2b4a3e',
  strand: '#1f8fb0',
  weltall: '#0a0d24',
  arcade: '#0f0b1c',
  abendstrand: '#261d45',
  gold: '#15110b',
};
const KR = [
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
/** Name des Kosmetik-Designs zu einer Kennung (`design.neon` gibt `neon`), sonst null */
export const kdOf = (id: unknown): string | null =>
  typeof id === 'string' && id.startsWith('design.') && Object.hasOwn(KD, id.slice(7)) ? id.slice(7) : null;
/** Name des Kosmetik-Rückens zu einer Kennung (`karten.holo` gibt `holo`), sonst null */
export const krOf = (id: unknown): string | null =>
  typeof id === 'string' && id.startsWith('karten.') && KR.includes(id.slice(7)) ? id.slice(7) : null;
/** Gemerkte Kosmetik, aus dem Speicher geprüft */
const kosmOf = (): { kd: string | null; kr: string | null } => ({
  kd: kdOf(`design.${LS.get('kd', '')}`),
  kr: krOf(`karten.${LS.get('kr', '')}`),
});
const keepKosm = (k: 'kd' | 'kr', v: string | null): void => (v ? LS.set(k, v) : LS.del(k));
/**
 * W76: Legacy ist in der App ein legendäres Design (Katalog `aufgabe`) und gilt dort nur, wenn der letzte Befehl
 * `cosmetics` es ausgerüstet hat (gemerkt pro Gerät unter `kl`, setCosmLook). Die Webseite außerhalb der App bleibt frei.
 * Grenze (a0, 14.12.2026): Wer Legacy besitzt, aber nicht ausgerüstet hat, sieht es im Bogen nicht und wählt es in der
 * App in der Sammlung. Ein Feld für freigeschaltete Aufgaben-Teile kommt erst mit weiteren Aufgaben-Items (G3).
 */
export const legacyFree = (): boolean => !isApp() || LS.get<unknown>('kl', false) === true;

/** Kosmetik-Stück höchstens einmal laden, ein Fehler landet im Protokoll und der nächste Versuch lädt neu */
function loadKosm(): Promise<unknown> {
  kosmBusy = true;
  kosm ??= Promise.all([import('../styles/looks/kosmetik.css')]).then(
    () => (kosmOk = true),
    (e: unknown) => {
      kosm = null;
      dlog('warn', `Kosmetik nicht geladen: ${String(e)}`);
    },
  );
  return kosm.finally(() => (kosmBusy = false));
}
let kosmOk = false;

/** Deck und Rücken zu einer Karten-Kennung (`karten.holo`): Rücken liegen über Vinyl, Unbekanntes ist der Standard */
export function deckOf(karten: unknown): { deck: Deck; kr: string | null } {
  const kr = krOf(karten);
  return { deck: kr ? 'vinyl' : (DECKS.find((x) => `karten.${x}` === karten) ?? DEFAULT_DECK), kr };
}

/**
 * W59: Deck eines Platzes (`cosm.karten`, Name ohne Art) für seine Kachel, Zeile oder fliegende Karte. Vinyl und die
 * Rücken hängen per @scope am nächsten data-deck und data-kr, ein leeres data-kr zeigt den Standardrücken. Ohne
 * Karten-Kosmetik (KI, Webseite) gilt das Grunddeck des Geräts ohne Rücken. Kommt das Gerätedeck aus der Kosmetik der
 * App (Merker `kk`), gilt das Standarddeck Vinyl (im dunklen Thema von selbst dunkel), sonst trügen alle anderen die eigenen
 * Karten (karten-sitz, Entscheidung web-main 15.12.2026). Der eigene Platz und die Mitte rufen das nicht auf. Ein fremder Rücken lädt das Kosmetik-Stück, bis dahin hält die Wache in base.css den Tisch
 * verdeckt (kosm-wait).
 */
export function seatDeck(karten: unknown): { deck: Deck; kr: string } {
  if (typeof karten !== 'string') {
    // Ohne DOM (Unit-Tests der Tischbausteine) gilt der Standard
    const h: DOMStringMap = typeof document === 'undefined' ? {} : document.documentElement.dataset;
    const own = DECKS.find((x) => x === h.deck) ?? DEFAULT_DECK;
    return { deck: LS.get<unknown>('kk', false) !== true ? own : 'vinyl', kr: '' };
  }
  const { deck, kr } = deckOf(`karten.${karten}`);
  if (kr) waitKosm();
  return { deck, kr: kr ?? '' };
}

/** Fremde Kosmetik: Stück laden und den Tisch bis dahin verdecken (Wache kosm-wait in base.css), einmal je Seite */
let kosmWaited = false;
function waitKosm(): void {
  if (kosmOk || kosmWaited || typeof document === 'undefined') return;
  kosmWaited = true;
  const h = document.documentElement.classList;
  const done = (): void => h.remove('kosm-wait');
  h.add('kosm-wait');
  setTimeout(done, LEGACY_WAIT_MS);
  void loadKosm().then(done);
}

/** W59: Kosmetik-Design des Gastgebers, das am Tisch statt der Wahl des Geräts gilt (nie gemerkt) */
let shared: string | null = null;

/**
 * W59 (Entscheidung des Users 14.12.2026): Am Tisch sehen alle das Kosmetik-Design des Gastgebers, wenn er es teilt
 * (`design` steht nur mit `vis` in der Ansicht, cosmView). Standard-Designs teilt niemand, dann gilt die eigene Wahl.
 * `design` ist der Name ohne Art, null hebt es auf (Lobby, Startseite).
 */
export function hostLook(design: unknown): void {
  const kd = kdOf(`design.${String(design)}`);
  if (kd === shared) return;
  shared = kd;
  if (kd) waitKosm();
  applyLook();
}

/** seatDeck als Attribute im HTML, sonst leer */
export function seatDeckAttrs(karten: unknown): string {
  const d = seatDeck(karten);
  return ` data-deck="${d.deck}" data-kr="${d.kr}"`;
}

/**
 * Dunkles Stück laden. Ein Fehler landet im Protokoll und ergibt false, der nächste Versuch lädt neu. Promise.all
 * steht mit Absicht dazwischen: Ein direkt an import() gehängtes then zieht Vite in die Ladefunktion, dann erreicht der
 * Ladefehler den Fehlerzweig nie.
 */
function loadDark(): Promise<boolean> {
  darkBusy = true;
  return Promise.all([import('../styles/looks/dark.css')])
    .then(
      () => true,
      (e: unknown) => {
        dlog('warn', `Dunkles Design nicht geladen: ${String(e)}`);
        return false;
      },
    )
    .finally(() => (darkBusy = false));
}

/**
 * Legacy-Stück höchstens einmal laden, samt kursiver Fraunces (höchstens 300 ms, sonst springen die Namen kurz in
 * Georgia). import() einer CSS-Datei ist erst erfüllt, wenn das Stylesheet geladen ist. Ein Fehler setzt zurück,
 * damit der nächste Versuch neu lädt, landet im Protokoll und ergibt false.
 */
function loadLegacy(): Promise<boolean> {
  legacy ??= Promise.all([
    import('../styles/looks/legacy.css'),
    // Scheitert nur die Schrift, gilt Legacy trotzdem (Georgia als Ersatz)
    Promise.race([
      document.fonts?.load('italic 700 16px "Fraunces Variable"').catch(() => undefined),
      new Promise((r) => setTimeout(r, 300)),
    ]),
  ]).then(
    () => (legacyOk = true),
    (e: unknown) => {
      legacy = null;
      dlog('warn', `Legacy-Design nicht geladen: ${String(e)}`);
      return false;
    },
  );
  return legacy;
}

/**
 * Früh in main.ts: setzt data-look, data-deck und data-theme (nur unter Sticker) und lädt Legacy oder das dunkle
 * Thema nach.
 */
export function applyLook(): void {
  // W76: In der App fällt eine alte Wahl Legacy ohne Ausrüstung auf Sticker
  if (prefs().look === 'legacy' && !legacyFree()) setPref('look', 'sticker');
  // Das geteilte Design des Gastgebers bringt sein Thema mit, Deck und Rücken bleiben die eigenen
  const own = prefs();
  const p: Prefs = shared ? { ...own, look: 'sticker', theme: KD[shared] } : own;
  const h = document.documentElement;
  const ready = (): void => h.classList.add('look-ready');
  h.dataset.look = p.look;
  h.dataset.deck = p.deck;
  // Kosmetik gilt nur unter Sticker, Rücken nur über Vinyl. Bis ihr Stück da ist, hält die Wache den Tisch verdeckt
  const k = shared ? { ...kosmOf(), kd: shared } : kosmOf();
  for (const a of ['kd', 'kr'] as const)
    if (k[a]) h.dataset[a] = k[a];
    else delete h.dataset[a];
  if ((k.kd && p.look === 'sticker') || k.kr) {
    setTimeout(ready, LEGACY_WAIT_MS);
    void Promise.all([loadKosm(), p.look === 'sticker' && p.theme === 'dark' && loadDark()]).then(ready);
  }
  if (p.look === 'sticker') {
    h.dataset.theme = p.theme;
    // Fehlt das dunkle Stück, steht der Tisch in dieser Sitzung hell statt halb dunkel
    if (p.theme === 'dark') void loadDark().then((ok) => ok || (h.dataset.theme = 'light'));
  } else {
    delete h.dataset.theme;
    setTimeout(ready, LEGACY_WAIT_MS);
    // Fehlt das Stück, steht der Tisch in dieser Sitzung in Sticker statt ohne Farben
    void loadLegacy().then((ok) => {
      if (!ok) Object.assign(h.dataset, { look: 'sticker', theme: 'light' });
      ready();
    });
  }
}

/** Nach einer Wahl: anwenden, Browserleiste umfärben und den Tisch neu zeichnen (das Karussell misst neu aus). */
function redraw(): void {
  applyLook();
  const game = document.body.classList.contains('ingame') ? 'game' : 'start';
  const p = prefs();
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', themeColorOf(p.look, game, p.theme === 'dark', document.documentElement.dataset.kd));
  render();
  if (document.getElementById('opps')) relayoutOpps();
}

/**
 * Speichert die Wahl aus dem Bogen. Legacy gilt und wird gespeichert, erst wenn sein Stück da ist, so springt der Tisch
 * nur einmal. Lädt es nicht, bleibt alles beim Alten und das Ergebnis ist false (der Bogen meldet es). Sticker dunkel
 * ebenso mit seinem Stück. Sticker und Sticker dunkel setzen auch das Thema. Ein Kosmetik-Design kommt nur aus
 * setCosmLook (kd). Jede andere Wahl beendet es, außer sie passt zu ihm (dunkles Design und Sticker dunkel, strand und
 * Sticker, Automatisch passend zum Gerät): Dann bleibt es samt festem Thema, auch wenn die App prefs schickt.
 */
export async function setLook(d: Design | 'auto', kd?: string | null): Promise<boolean> {
  // W76: In der App ohne Ausrüstung wird aus Legacy Sticker (auch über den Befehl prefs)
  if (d === 'legacy' && !legacyFree()) d = 'sticker';
  const n = ++pick;
  // Automatisch: das dunkle Stück nur laden, wenn das Gerät gerade dunkel steht
  const dark = d === 'dark' || (d === 'auto' && !!window.matchMedia?.('(prefers-color-scheme: dark)').matches);
  if (kd === undefined) {
    const cur = kosmOf().kd;
    kd = cur && d !== 'legacy' && (KD[cur] === 'dark') === dark ? cur : null;
    if (kd) d = dark ? 'dark' : 'sticker';
  }
  const ok = d === 'legacy' ? await loadLegacy() : dark ? await loadDark() : true;
  if (ok && n === pick) keepKosm('kd', kd);
  if (ok && n === pick && d === 'auto') {
    setPref('auto', true);
    redraw();
  } else if (ok && n === pick) {
    // Eine eigene Wahl beendet „Automatisch“, das Deck bleibt so, wie es gerade aussieht
    const deck = prefs().deck;
    setPref('auto', false);
    setPref('deck', deck);
    setPref('look', d === 'legacy' ? 'legacy' : 'sticker');
    if (d !== 'legacy') setPref('theme', d === 'dark' ? 'dark' : 'light');
    redraw();
  }
  return ok;
}

/**
 * Speichert das Kartendeck und wendet es an. Karten haben in allen Decks dieselben Maße. Ein Rücken (kr) und `kk` nur
 * aus setCosmLook. Neu gezeichnet wird, weil die Kacheln der anderen ihr Deck als Attribut tragen (seatDeck).
 */
export function setDeck(d: Deck, kr: string | null = null, kk = false): void {
  // Auch hier endet „Automatisch“, das Design bleibt so, wie es gerade aussieht
  const p = prefs();
  if (p.auto) {
    setPref('auto', false);
    setPref('look', p.look);
    setPref('theme', p.theme);
  }
  setPref('deck', d);
  // Eine eigene Wahl (Bogen, Einstellungen der App) zeigt Plätze ohne Karten wieder im Gerätedeck
  LS.set('kk', kk);
  keepKosm('kr', kr);
  redraw();
}

const DECKS: readonly Deck[] = ['vinyl', 'classic'];

/**
 * Design und Deck zur Ausrüstung: Kosmetik-Designs bringen ihr Thema mit, Rücken liegen über Vinyl, `design.legacy`
 * ist Legacy, sonst Sticker mit dem Thema des Geräts. Unbekanntes oder noch nicht Gebautes wird zum Standard.
 */
export function cosmLookOf(
  p: Pick<Prefs, 'theme'>,
  design: unknown,
  karten: unknown,
): { design: Design; kd: string | null; deck: Deck; kr: string | null } {
  const kd = kdOf(design);
  const { deck, kr } = deckOf(karten);
  return {
    design: kd
      ? KD[kd] === 'dark'
        ? 'dark'
        : 'sticker'
      : design === 'design.legacy'
        ? 'legacy'
        : designOf({ look: 'sticker', theme: p.theme }),
    kd,
    deck,
    kr,
  };
}

/**
 * W38: Die eigene Kosmetik aus der App (volle Kennungen, `design.legacy`, `karten.classic`) setzt den Look wie der
 * Bogen „Design“. Fehlt ein Teil, bleibt die Wahl des Geräts. Steht der Look schon so, passiert nichts (auch
 * „Automatisch“ bleibt). In der App merkt es sich auch, ob Legacy ausgerüstet ist (W76).
 */
export function setCosmLook(design?: string, karten?: string): void {
  // W76: Jeder Befehl sagt neu, ob Legacy ausgerüstet ist. Ohne fällt ein laufendes Legacy auf Sticker (applyLook)
  LS.set('kl', design === 'design.legacy');
  const p = prefs();
  const k = kosmOf();
  const c = cosmLookOf(p, design, karten);
  if (design !== undefined && (c.design !== designOf(p) || c.kd !== k.kd)) void setLook(c.design, c.kd);
  else if (p.look === 'legacy' && !legacyFree()) redraw();
  if (karten === undefined) return;
  // karten-sitz: Das Gerätedeck kommt jetzt aus der Kosmetik, Plätze ohne Karten zeigen das Standarddeck (seatDeck)
  if (c.deck !== p.deck || c.kr !== k.kr) setDeck(c.deck, c.kr, true);
  else if (LS.get<unknown>('kk', false) !== true) {
    LS.set('kk', true);
    redraw();
  }
}

// Automatisch folgt dem Gerät auch, wenn es umschaltet (etwa abends von selbst)
if (typeof window !== 'undefined')
  window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', () => {
    if (prefs().auto) redraw();
  });

/** Bogen „Design“ (Menü ⋯) in #modal, lädt beim ersten Öffnen nach wie „Bedienung“. */
export function openDesign(): void {
  void import('./render/design').then((m) => m.renderDesign());
}

/*
 * Legacy: Messing, Creme und Filz wie bis 2.7. Sticker: Spielfarben, Tinte, Weiß und Periwinkle, ohne Sonnengelb
 * (gehört dem Logo), Limette nur für die Krone bei Cabo. Braun ist der Haufen und bleibt in beiden Looks.
 */
const PALETTES: Record<Look, Record<PaletteName, readonly string[]>> = {
  legacy: {
    gold: ['#f3cd7d', '#e8b64c', '#fff1c7', '#c9962e', '#f6efdf'],
    brown: ['#9c6b3a', '#b07a42', '#c08a50', '#d9a96b', '#e8c9a0'],
    jester: ['#e0362b', '#f3cd7d', '#2e8b57', '#4a6fd1', '#f6efdf', '#b3312a'],
    party: ['#f3cd7d', '#d6a24a', '#f6efdf', '#b3312a', '#8fd3e8', '#7fe3a3'],
  },
  sticker: {
    gold: ['#c8f25c', '#ffffff', '#1a1830', '#8f8cf7', '#e4f9a8'],
    brown: ['#9c6b3a', '#b07a42', '#c08a50', '#d9a96b', '#e8c9a0'],
    jester: ['#5ee6c2', '#ff7eb6', '#ff9a3c', '#8f8cf7', '#ffffff', '#1a1830'],
    party: ['#ff9a3c', '#ff7eb6', '#5ee6c2', '#8f8cf7', '#ffffff', '#1a1830'],
  },
};

/** Der Look, der gerade gilt (am Tisch auch das geteilte Design des Gastgebers, W59), nicht die eigene Wahl */
export const lookNow = (): Look => (document.documentElement.dataset.look === 'legacy' ? 'legacy' : 'sticker');

/** W106: Kennung des Designs, das am Tisch gerade gilt, das geteilte des Gastgebers vor der eigenen Wahl (applyLook) */
export function tableDesign(): string {
  const { look } = prefs();
  return `design.${shared ?? (look === 'sticker' ? kosmOf().kd : null) ?? look}`;
}

/** Farben einer Palette im Moment des Auslösens */
export function paletteOf(l: Look, name: PaletteName): readonly string[] {
  // Kosmetik-Design: Party und Narr aus --kd-fx im nachgeladenen kosmetik.css, Gold (Limette der Krone) und Haufen bleiben
  const kd =
    name === 'party' || name === 'jester'
      ? globalThis.getComputedStyle?.(document.documentElement).getPropertyValue('--kd-fx').trim()
      : '';
  return kd ? kd.split(/\s*,\s*/) : PALETTES[l][name];
}

/** Extra-Funken für den ersten Titel: Legacy und die Cabo-Krone in der ersten Goldfarbe, sonst Weiß (Limette nur bei Cabo) */
export function sparkOf(l: Look, crown: boolean): string {
  return l === 'legacy' || crown ? PALETTES[l].gold[0] : '#ffffff';
}

/** Farbe der Browserleiste je Bildschirm: am Tisch Filz (Legacy), Kosmetik-Design oder Nachtblau (Sticker dunkel), sonst Periwinkle */
export function themeColorOf(l: Look, screen: string, dark = false, kd?: string): string {
  if (screen !== 'game') return '#6f6cf0';
  return l === 'legacy' ? '#123326' : kd && Object.hasOwn(KD_BAR, kd) ? KD_BAR[kd] : dark ? '#1b194e' : '#6f6cf0';
}
