/*
 * Kosmetik am Tisch (W38): Wurfdinge, Emotes und Klänge aus dem Katalog nimmt der Host nur aus der Ausrüstung des
 * Platzes an. Andere sehen sie seit W59 immer so, wie sie geschickt wurden, auch ohne `vis`. Im Menü stehen
 * sie nur mit eigener Liste (myMenu in src/ui/toss.ts verlässt sich auf menuOf, siehe unten).
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { act } from '../../src/game/actions';
import { EMOTES_ALL, SOUNDS_ALL, TOSS_ALL, TOSS_ITEMS } from '../../src/game/constants';
import { botTossReply } from '../../src/bots/toss';
import { COSM_STD, cosmIds, freeOf, isStd, menuOf, ownsCosm, stdOf, TOSS_FREE } from '../../src/game/cosmetics';
import { addPlayer, newState } from '../../src/game/state';
import type { CosmIn, TossItem } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { rngF } from './helpers';

const ROOT = join(import.meta.dirname, '../..');
const names = (art: 'wurf' | 'emote' | 'klang'): string[] => cosmIds(art).map((id) => id.slice(art.length + 1));

describe('Kosmetik am Tisch', () => {
  it('kennt alles aus dem Katalog in seiner Reihenfolge', () => {
    expect([...TOSS_ALL]).toEqual(names('wurf'));
    expect([...EMOTES_ALL]).toEqual(names('emote'));
    expect([...SOUNDS_ALL]).toEqual(names('klang'));
  });

  it('ohne eigene Liste gibt menuOf die Liste selbst zurück, dann zeigt das Menü nur den Standard', () => {
    expect(menuOf(undefined, 'wurf', TOSS_ALL)).toBe(TOSS_ALL);
    expect(menuOf({ wurf: '6' }, 'wurf', TOSS_ALL)).toEqual(['gummihuhn']);
  });

  it('hat für jedes neue Wurfding ein Bild, für jeden Klang eine Aufnahme mit Quelle', () => {
    for (const it of TOSS_ALL.filter((x) => !TOSS_ITEMS.includes(x)))
      expect(existsSync(join(ROOT, `src/assets/cosmetics/wurf/${it}.webp`)), it).toBe(true);
    expect(existsSync(join(ROOT, 'src/assets/cosmetics/emote/feuerwerk.webp'))).toBe(true);
    expect(existsSync(join(ROOT, 'src/assets/cosmetics/emote/feuerwerk-still.webp'))).toBe(true);
    const quellen = readFileSync(join(ROOT, 'src/assets/sfx/QUELLEN.md'), 'utf8');
    const urls = readFileSync(join(ROOT, 'src/ui/samples-urls.ts'), 'utf8');
    for (const s of SOUNDS_ALL.slice(6)) {
      expect(existsSync(join(ROOT, `src/assets/sfx/klang-${s}.mp3`)), s).toBe(true);
      expect(quellen).toContain(`| klang-${s}.mp3`);
      expect(urls).toContain(`import ${s} from '../assets/sfx/klang-${s}.mp3';`);
    }
    for (const f of ['wuerfel-eis.mp3', 'emote-feuerwerk.mp3']) {
      expect(existsSync(join(ROOT, `src/assets/sfx/${f}`)), f).toBe(true);
      expect(quellen).toContain(`| ${f}`);
    }
    // Prompts vollständig, nie gekürzt
    expect(quellen.slice(quellen.indexOf('### Kosmetik'))).not.toContain('…');
    const bilder = readFileSync(join(ROOT, 'src/assets/cosmetics/QUELLEN.md'), 'utf8');
    for (const f of [...TOSS_ALL.slice(6).map((x) => `wurf/${x}.webp`), 'emote/feuerwerk.webp', 'wuerfel/eis.webp'])
      expect(bilder, f).toContain(`| ${f}`);
    // AW3 Runde 3: Aufschlag-Bild und Landeklang je Wurf, mit Quelle
    for (const it of ['melone', 'sternschnuppe', 'kuerbis', 'bombe', 'eselsmuetze', 'becher', 'wolle', 'koffer']) {
      // Die Mütze setzt sich auf, sie hat keinen Aufschlag
      if (it !== 'eselsmuetze') {
        expect(existsSync(join(ROOT, `src/assets/cosmetics/aufschlag/${it}.webp`)), it).toBe(true);
        expect(bilder, it).toContain(`| aufschlag/${it}.webp`);
      }
      expect(existsSync(join(ROOT, `src/assets/sfx/wurf-${it}.mp3`)), it).toBe(true);
      expect(quellen, it).toContain(`| wurf-${it}.mp3`);
      expect(urls, it).toContain(`import wurf_${it} from '../assets/sfx/wurf-${it}.mp3';`);
    }
  });

  const table = (cosm?: CosmIn, vis = false) => {
    const rng = rngF(3);
    const st = newState('h', 'Host');
    addPlayer(st, 'p1', 'Paul');
    addPlayer(st, 'p2', 'Pia');
    if (cosm) expect(act(st, 'p1', { type: 'cosm', c: cosm, vis })).toBeNull();
    act(st, 'h', { type: 'start' }, rng);
    return st;
  };
  const ALL: CosmIn = { wurf: ['wurf.pokal', 'wurf.gummihuhn'], emote: ['emote.feuerwerk'], klang: ['klang.chor'] };

  it('der Host nimmt Wurf, Emote und Klang der Kosmetik nur aus der Ausrüstung des Platzes an', () => {
    const st = table(ALL);
    expect(act(st, 'p1', { type: 'toss', item: 'pokal', to: 'h' })).toBeNull();
    expect(st.log.at(-1)).toMatchObject({ k: 'toss', item: 'pokal' });
    expect(act(st, 'p1', { type: 'emote', e: 'feuerwerk' })).toBeNull();
    expect(st.log.at(-1)).toMatchObject({ k: 'emote', e: 'feuerwerk' });
    expect(act(st, 'p1', { type: 'sound', s: 'chor' })).toBeNull();
    expect(st.log.at(-1)).toMatchObject({ k: 'sound', s: 'chor' });
    const n = st.log.length;
    // Nicht ausgerüstet, unbekannt oder vom Platz ohne Ausrüstung: still nichts
    act(st, 'p1', { type: 'toss', item: 'torte', to: 'h' });
    act(st, 'p1', { type: 'sound', s: 'tusch' });
    act(st, 'p1', { type: 'emote', e: 'feuerwerk2' });
    act(st, 'p1', { type: 'sound', s: 'klang-chor' });
    act(st, 'p2', { type: 'emote', e: 'feuerwerk' });
    act(st, 'p2', { type: 'toss', item: 'pokal', to: 'h' });
    act(st, 'h', { type: 'sound', s: 'chor' });
    expect(st.log.length).toBe(n);
    // Standard geht immer, auch ohne Ausrüstung
    expect(act(st, 'p2', { type: 'toss', item: 'tomato', to: 'h' })).toBeNull();
    expect(st.log.length).toBe(n + 1);
  });

  it('Weiche TOSS_FREE: Web-Gast wirft die Krone an einem Tisch mit App-Leuten, der Gastgeber nimmt an, alle sehen sie', () => {
    // p1 kommt aus der App mit Gummihuhn, aber ohne Pokal; p2 ist ein Web-Gast ohne Ausrüstung
    const st = table({ wurf: ['wurf.gummihuhn'] });
    const n = st.log.length;
    for (const item of TOSS_FREE) expect(act(st, 'p2', { type: 'toss', item: item as never, to: 'h' })).toBeNull();
    expect(st.log.length).toBe(n + TOSS_FREE.length);
    // App-Platz ohne Pokal in der Ausrüstung: der Gastgeber lehnt still ab, die freien sechs gehen auch von dort
    act(st, 'p1', { type: 'toss', item: 'pokal', to: 'h' });
    expect(st.log.length).toBe(n + TOSS_FREE.length);
    expect(act(st, 'p1', { type: 'toss', item: 'crown', to: 'h' })).toBeNull();
    expect(st.log.at(-1)).toMatchObject({ k: 'toss', p: 'p1', item: 'crown' });
    // Ohne vis bleibt die Krone für alle eine Krone (kein Ersatz durch Tomate), die KI wirft sie so zurück
    const seen = viewFor(st, 'h')
      .log.filter((e) => e.k === 'toss' && e.p === 'p2')
      .map((e) => e.k === 'toss' && e.item);
    // Der Verlauf hält nur die letzten Würfe (capLog), es zählt die Form
    expect(seen.length).toBeGreaterThanOrEqual(4);
    expect(seen).toEqual(TOSS_FREE.slice(TOSS_FREE.length - seen.length));
    expect(seen).toContain('crown');
    expect(stdOf('wurf', 'crown')).toBe('crown');
    expect(stdOf('wurf', 'pokal')).toBe('crown');
  });

  it('stdOf: geerbte Namen (constructor, __proto__, toString) geben den Standard der Art, nie eine Funktion', () => {
    for (const art of ['wurf', 'emote', 'klang', 'phrase'] as const)
      for (const name of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) {
        const std = stdOf(art, name);
        expect(typeof std, `${art} ${name}`).toBe('string');
        expect(cosmIds(art), `${art} ${name}`).toContain(`${art}.${std}`);
      }
  });

  it('ownsCosm: Standard hat jeder Platz, Kosmetik nur aus der eigenen Liste', () => {
    const st = table(ALL);
    const [h, p1] = st.players;
    expect(ownsCosm(h, 'wurf', 'tomato')).toBe(true);
    expect(ownsCosm(h, 'wurf', 'pokal')).toBe(false);
    expect(ownsCosm(p1, 'wurf', 'pokal')).toBe(true);
    expect(ownsCosm(p1, 'wurf', 'torte')).toBe(false);
    expect(ownsCosm(p1, 'emote', '😂')).toBe(true);
    expect(ownsCosm(p1, 'klang', 'nix')).toBe(false);
  });

  it('W59: alle sehen das geschickte Teil, auch ohne vis des Absenders', () => {
    const st = table(ALL);
    act(st, 'p1', { type: 'toss', item: 'pokal', to: 'h' });
    act(st, 'p1', { type: 'toss', item: 'gummihuhn', to: 'p2' });
    act(st, 'p1', { type: 'emote', e: 'feuerwerk' });
    act(st, 'p1', { type: 'sound', s: 'chor' });
    const mine = (id: string) =>
      viewFor(st, id)
        .log.filter((e) => e.p === 'p1' && (e.k === 'toss' || e.k === 'emote' || e.k === 'sound'))
        .map((e) => (e.k === 'toss' ? e.item : e.k === 'emote' ? e.e : e.k === 'sound' ? e.s : ''));
    expect(st.players.find((p) => p.id === 'p1')?.cosm?.vis).toBeUndefined();
    for (const id of ['p1', 'h', 'p2']) expect(mine(id)).toEqual(['pokal', 'gummihuhn', 'feuerwerk', 'chor']);
  });

  it('jedes Teil der Kosmetik hat ein passendes Standardteil', () => {
    for (const art of ['wurf', 'emote', 'klang'] as const)
      for (const name of names(art)) {
        const std = stdOf(art, name);
        // Frei auf der Webseite: alter Standard und TOSS_FREE, auch was KW3 in der App gewöhnlich macht
        const free = (x: string): boolean => freeOf(art, x);
        expect(free(std), `${art}.${name}`).toBe(true);
        if (free(name)) expect(std).toBe(name);
        else expect(COSM_STD[art][name], `${art}.${name}`).toBe(std);
      }
  });

  it('KW3: 15 Teile sind in der App gewöhnlich, auf der Webseite bleiben sie frei, die Stellen bleiben', () => {
    const was = { emote: cosmIds('emote'), wurf: cosmIds('wurf'), klang: cosmIds('klang'), phrase: cosmIds('phrase') };
    const kw3 = {
      emote: ['💩', '🤝', '🤡', '🫵', '😭', '🙏'],
      wurf: ['egg'],
      klang: ['crick', 'ooh', 'roll', 'sad'],
      phrase: ['knapp', 'nawarte', 'respekt', 'tschuess'],
    } as const;
    for (const [art, list] of Object.entries(kw3) as [keyof typeof kw3, readonly string[]][])
      for (const n of list) {
        expect(isStd(art, n), `${art}.${n}`).toBe(false);
        expect(freeOf(art, n), `${art}.${n}`).toBe(true);
        expect(was[art]).toContain(`${art}.${n}`);
      }
    const free = (art: keyof typeof kw3) =>
      cosmIds(art)
        .map((id) => id.slice(art.length + 1))
        .filter((n) => isStd(art, n));
    expect(free('emote')).toEqual(['😂', '🔥', '👏', '🙈']);
    expect(free('wurf')).toEqual(['tomato']);
    expect(free('klang')).toEqual(['horn', 'clap']);
    expect(free('phrase')).toEqual(['hallo', 'gutgespielt', 'glueck', 'revanche']);
    // Ohne Ausrüstung schickt ein Platz sie weiter (Webseite und Gastgeber nehmen sie an)
    const p = { id: 'x', name: 'X', bot: false } as Parameters<typeof ownsCosm>[0];
    expect(ownsCosm(p, 'emote', '💩')).toBe(true);
    expect(ownsCosm(p, 'klang', 'sad')).toBe(true);
  });

  it('die KI wirft nur Standard zurück und nie auf Pokal oder Konfetti', () => {
    const st = table(ALL, true);
    const bot = 'b1';
    st.players.push({ ...st.players[2], id: bot, name: 'Kim', bot: true });
    const v = viewFor(st, bot);
    const e = (item: TossItem) => ({ k: 'toss' as const, n: 1, p: 'p1', to: bot, item });
    expect(botTossReply(v, e('gummihuhn'), 0.1)).toEqual({ item: 'tomato', to: 'p1' });
    expect(botTossReply(v, e('torte'), 0.1)).toEqual({ item: 'egg', to: 'p1' });
    expect(botTossReply(v, e('pokal'), 0.01)).toBeNull();
    expect(botTossReply(v, e('konfetti'), 0.01)).toBeNull();
    // Was die KI zurückwirft, nimmt der Host auch an
    const back = botTossReply(v, e('wasserbombe'), 0.1)!;
    expect(act(st, bot, { type: 'toss', item: back.item, to: back.to, bot: true })).toBeNull();
    expect(st.log.at(-1)).toMatchObject({ k: 'toss', p: bot, item: 'tomato' });
  });
});
