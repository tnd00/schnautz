import { describe, expect, it } from 'vitest';
import CATALOG from '../../src/content/cosmetics.json' with { type: 'json' };
import { act } from '../../src/game/actions';
import { EMOTES, SOUNDS, TOSS_ITEMS } from '../../src/game/constants';
import {
  COSM_ARTS,
  type CosmArt,
  cosmFix,
  cosmIds,
  cosmOf,
  cosmView,
  freeOf,
  menuOf,
  ownsCosm,
  rarityOf,
  TOSS_FREE,
} from '../../src/game/cosmetics';
import { addPlayer, newState } from '../../src/game/state';
import type { Action, Cosm, Player } from '../../src/game/types';
import { fitView, VIEW_MAX_BYTES, viewFor } from '../../src/game/view';
import { rngF } from './helpers';

const bytes = (x: unknown): number => new TextEncoder().encode(JSON.stringify(x)).byteLength;
/** Alles aus dem Katalog, sichtbar für alle */
const FULL: Action = {
  type: 'cosm',
  c: {
    design: 'design.gold',
    karten: 'karten.vinyl-dark',
    wuerfel: 'wuerfel.marmor',
    wurf: cosmIds('wurf'),
    emote: cosmIds('emote'),
    klang: cosmIds('klang'),
    avatar: 'avatar.🌶️',
  },
  vis: true,
};

describe('Katalog der Kosmetik (W38)', () => {
  it('hat genau die sieben Arten und Kennungen der Form <art>.<name>, jede einmal', () => {
    expect(Object.keys(CATALOG).sort()).toEqual([...COSM_ARTS].sort());
    for (const art of COSM_ARTS) {
      const ids = cosmIds(art);
      expect(ids.length).toBeGreaterThan(0);
      expect(new Set(ids).size).toBe(ids.length);
      for (const id of ids) expect(id).toMatch(new RegExp(`^${art}\\.[^.\\s]+$`));
      // Listen am Platz speichern je Teil ein Zeichen zur Basis 36, Einzelteile (Avatar, W73) wandern als Kennung
      if (['wurf', 'emote', 'klang', 'phrase'].includes(art)) expect(ids.length).toBeLessThanOrEqual(36);
    }
  });

  it('neue Kennungen kommen nur hinten dazu, die Stellen sind gespeichert', () => {
    const FIXED: Record<(typeof COSM_ARTS)[number], number> = {
      design: 8,
      karten: 9,
      wuerfel: 7,
      wurf: 12,
      emote: 21,
      klang: 12,
      avatar: 56,
      phrase: 36,
    };
    const SEEN = {
      wurf: 'tomato egg poo crown heart bunny gummihuhn konfetti wasserbombe torte schneeball pokal',
      emote: '😂 🫵 🤡 💩 🔥 😭 👏 🙈 🤝 🙏 🥳 😎 🫠 🤯 🦄 feuerwerk',
      klang: 'horn roll ooh clap sad crick tusch kuhglocke trommelwirbel trompete buh chor',
    };
    for (const art of COSM_ARTS) expect(cosmIds(art).length).toBeGreaterThanOrEqual(FIXED[art]);
    for (const [art, names] of Object.entries(SEEN))
      expect(cosmIds(art as 'wurf').slice(0, 12 + (art === 'emote' ? 4 : 0))).toEqual(
        names.split(' ').map((n) => `${art}.${n}`),
      );
  });

  it('Würfe: jede Kennung behält ihre Stelle, auch nachdem Kackhaufen, Krone, Herz und Hase Kosmetik der App wurden', () => {
    // Die Stelle in cosmIds ist die Kennung in den Listen am Platz und in der App. Neue Items nur hinten anhängen, nie
    // umstellen, nie etwas vom Standard nach vorn ziehen. Das gilt für alle Arten (Test darüber für die übrigen)
    expect(cosmIds('wurf')).toEqual(
      'tomato egg poo crown heart bunny gummihuhn konfetti wasserbombe torte schneeball pokal melone sternschnuppe kuerbis bombe eselsmuetze becher wolle koffer'
        .split(' ')
        .map((n) => `wurf.${n}`),
    );
  });

  it('AW3 Runde 3: die Kennungen hinten, Byte für Byte wie in Migration 41 und 46 des Servers', () => {
    // Die App und konto.items hängen an diesen Bytes. emote.🫢 ist genau U+1FAE2, ohne Variantenwähler
    const hex = (id: string): string => [...id].map((c) => c.codePointAt(0)!.toString(16)).join(' ');
    expect(hex(cosmIds('emote')[21])).toBe('65 6d 6f 74 65 2e 1fae2');
    expect(cosmIds('wurf').slice(12, 15)).toEqual(['wurf.melone', 'wurf.sternschnuppe', 'wurf.kuerbis']);
    expect(cosmIds('klang').at(-1)).toBe('klang.gong');
    expect(['wurf.melone', 'wurf.sternschnuppe', 'wurf.kuerbis', 'emote.🫢', 'klang.gong'].map(rarityOf)).toEqual([
      'episch',
      'legendaer',
      'selten',
      'selten',
      'episch',
    ]);
    // Migration 47: Thron ist legendär (Wahl des Users 15.12.2026), die Stelle bleibt
    expect(rarityOf('avatar.thron')).toBe('legendaer');
  });

  it('Meister-Items und Laden (27.12.2026): Kennung, Stelle und Seltenheit', () => {
    const NEU = {
      'wurf.bombe': [15, 'episch'],
      'wurf.eselsmuetze': [16, 'selten'],
      'wurf.becher': [17, 'episch'],
      'wurf.wolle': [18, 'episch'],
      'wurf.koffer': [19, 'episch'],
      'emote.asse': [22, 'episch'],
      'emote.joker': [23, 'episch'],
      'avatar.narr': [56, 'episch'],
      'avatar.naerrin': [57, 'episch'],
      'wuerfel.weltall': [7, 'episch'],
      'karten.spicker': [13, 'episch'],
    } as const;
    for (const [id, [at, r]] of Object.entries(NEU)) {
      expect(cosmIds(id.split('.')[0] as CosmArt)[at]).toBe(id);
      expect(rarityOf(id), id).toBe(r);
    }
  });

  it('der Koffer fliegt nur für Plätze, die ihn in ihrer Liste haben', () => {
    const platz = (wurf?: string) => ({ id: 'a', name: 'A', cosm: wurf ? { wurf } : undefined }) as unknown as Player;
    expect(freeOf('wurf', 'koffer')).toBe(false);
    expect([platz(), platz('01i'), platz('01j')].map((p) => ownsCosm(p, 'wurf', 'koffer'))).toEqual([
      false,
      false,
      true,
    ]);
  });

  it('der Standard ist, was es heute gibt', () => {
    const names = (art: (typeof COSM_ARTS)[number]): string[] =>
      CATALOG[art].standard.map((id) => id.slice(art.length + 1));
    expect(names('design')).toEqual(['sticker', 'legacy']);
    expect(names('karten')).toEqual(['vinyl', 'vinyl-dark', 'classic']);
    // Würfe: In der App sind nur Tomate und Ei Standard, auf der Webseite bleiben die sechs frei (TOSS_FREE)
    expect(names('wurf')).toEqual(['tomato', 'egg']);
    expect([...TOSS_FREE]).toEqual([...TOSS_ITEMS]);
    expect(names('emote')).toEqual([...EMOTES]);
    expect(names('klang')).toEqual([...SOUNDS]);
  });
});

describe('Seltenheit (r wie im Katalog der App)', () => {
  it('je Art drei gewöhnliche, zwei seltene und ein episches Teil (Designs, Rücken und Würfe anders), der Standard ist gewöhnlich', () => {
    // Kosmetik Stufe 3: Abendstrand (selten), Raster und Picknick (gewöhnlich), Roségold und Folie (selten)
    // Würfe (2.23, Wahl des Users): Herz, Gummihuhn, Konfetti, Wasserbombe gewöhnlich; Hase, Torte, Schneeball selten;
    // Kackhaufen und Pokal episch; die Krone legendär. AW3 Runde 3: Kürbis selten, Melone episch, Sternschnuppe legendär
    // Avatare (W73, Wahl des Users): 20 schlichte Figuren frei, Emoji-Figuren 16 selten, 9 episch, 3 legendär, dazu Thron
    // (legendär seit 15.12.) und AW3 (6 gewöhnlich, Löwe legendär). Emotes AW3: Schrei und Ups selten, Gespenst, Popcorn,
    // Teufelchen episch, Ziege legendär. Klänge: dazu der Gong episch
    const extra: Partial<Record<CosmArt, number[]>> = {
      design: [3, 3, 1, 0],
      karten: [5, 4, 2, 0],
      // Meister und Laden (27.12.2026): Bombe, Becher, Wollknäuel, Asse, Joker, Narr, Närrin, Weltall episch, Eselsmütze selten
      wuerfel: [3, 2, 2, 0],
      // Dazu der Koffer (29.12.2026), episch
      wurf: [4, 5, 7, 2],
      avatar: [6, 16, 11, 5],
      emote: [3, 4, 6, 1],
      klang: [3, 2, 2, 0],
      // Phrasen (W63, wirtschaft-0-9.md): 8 frei, 14 gewöhnlich, 8 selten, 4 episch, 2 legendär
      phrase: [14, 8, 4, 2],
    };
    for (const art of COSM_ARTS) {
      const rs = CATALOG[art].items.map((x) => x.r);
      const n = (r: string): number => rs.filter((x) => x === r).length;
      expect([n('gewoehnlich'), n('selten'), n('episch'), n('legendaer')], art).toEqual(extra[art] ?? [3, 2, 1, 0]);
      for (const id of CATALOG[art].standard) expect(rarityOf(id)).toBe('gewoehnlich');
    }
    expect(['holz', 'leucht', 'marmor', 'eis'].map((n) => rarityOf(`wuerfel.${n}`))).toEqual([
      'gewoehnlich',
      'selten',
      'selten',
      'episch',
    ]);
    expect(rarityOf('wuerfel.nix')).toBe('gewoehnlich');
    expect(rarityOf('__proto__.x')).toBe('gewoehnlich');
  });
});

describe('cosmOf', () => {
  it('nimmt nur bekannte Kennungen der richtigen Art, jede einmal, und speichert die Namen', () => {
    const c = cosmOf(
      {
        design: 'design.legacy',
        karten: 'karten.nix',
        wuerfel: 'emote.😂',
        wurf: ['wurf.egg', 'wurf.egg', 'wurf.torte', 'klang.horn', 42, null],
        emote: ['emote.🥳', '🥳', 'emote.__proto__'],
        klang: 'klang.horn',
      },
      true,
    );
    expect(c).toEqual({ design: 'legacy', wurf: '19', emote: 'a', vis: true });
  });

  it('Listen bleiben höchstens so lang wie der Katalog der Art', () => {
    const many = Array.from({ length: 500 }, (_, i) => cosmIds('klang')[i % cosmIds('klang').length]);
    expect(cosmOf({ klang: many }, false)?.klang).toBe('0123456789abc');
  });

  it('ohne ein Teil bleibt nur vis (Premium, W62), vis nur bei true', () => {
    expect(cosmOf(null, true)).toBeUndefined();
    expect(cosmOf('design.sticker', true)).toBeUndefined();
    expect(cosmOf({ design: 'design.x' }, true)).toEqual({ vis: true });
    expect(cosmOf({ design: 'design.x', wurf: 'wurf.egg' }, false)).toBeUndefined();
    expect(cosmOf({ design: 'design.sticker' }, 'true')).toEqual({ design: 'sticker' });
  });

  it('W75: eine leere Liste bleibt leer, auch wenn nur Unbekanntes kam, nur eine fehlende Art heißt Standard', () => {
    expect(cosmOf({ wurf: [] }, false)).toEqual({ wurf: '' });
    expect(cosmOf({ design: 'design.x', wurf: [] }, true)).toEqual({ wurf: '', vis: true });
    expect(cosmOf({ emote: ['emote.gibtsnicht', 7] }, false)).toEqual({ emote: '' });
    expect(cosmOf({ wurf: [], emote: [], klang: [], phrase: [] }, false)).toEqual({
      wurf: '',
      emote: '',
      klang: '',
      phrase: '',
    });
    const p = { id: 'a', cosm: { wurf: '', klang: 'zz' } } as unknown as Player;
    cosmFix(p);
    expect(p.cosm).toEqual({ wurf: '', klang: '' });
    expect(menuOf({ wurf: '' }, 'wurf', TOSS_ITEMS)).toEqual([]);
    expect(menuOf({ wurf: '' }, 'emote', EMOTES)).toBe(EMOTES);
  });

  it('W69: das Abzeichen zählt nur bei true, auch ohne vis und ohne Teile', () => {
    expect(cosmOf({ badge: true }, false)).toEqual({ badge: true });
    expect(cosmOf({ badge: 'true' }, false)).toBeUndefined();
    expect(cosmOf({ badge: 1, karten: 'karten.holo' }, false)).toEqual({ karten: 'holo' });
  });
});

describe('Aktion cosm und Ansicht', () => {
  function table() {
    const st = newState('h', 'Hanna');
    expect(addPlayer(st, 'g', 'Gast')).toBeNull();
    return st;
  }

  it('setzt die eigene Ausrüstung, Unsinn räumt sie, KI-Plätze bleiben ohne', () => {
    const st = table();
    expect(act(st, 'g', FULL)).toBeNull();
    expect(st.players[1].cosm?.design).toBe('gold');
    expect(act(st, 'g', { type: 'cosm', c: { design: 'design.unbekannt' }, vis: true })).toBeNull();
    // Premium ohne Ausrüstung bleibt Premium (Sonderregeln an offenen Tischen, W62)
    expect(st.players[1].cosm).toEqual({ vis: true });
    expect(act(st, 'g', { type: 'cosm', c: { design: 'design.unbekannt' }, vis: false })).toBeNull();
    expect(st.players[1].cosm).toBeUndefined();
    act(st, 'h', { type: 'addbot' }, rngF(1));
    const bot = st.players.find((p) => p.bot)!;
    expect(act(st, bot.id, FULL)).toBeNull();
    expect(bot.cosm).toBeUndefined();
  });

  it('W59: die eigene immer ganz, fremde am Tisch ohne Listen und vis, Design nur vom Gastgeber mit vis, in der Lobby nur der Avatar', () => {
    const st = table();
    act(st, 'g', FULL);
    act(st, 'h', { ...FULL, vis: false } as Action);
    // In der Lobby von Fremden nur der Avatar, mit und ohne vis (W58, W59)
    expect(viewFor(st, 'h').players[1].cosm).toEqual({ avatar: '🌶️' });
    expect(viewFor(st, 'g').players[0].cosm).toEqual({ avatar: '🌶️' });
    expect(act(st, 'h', { type: 'start' }, rngF(1))).toBeNull();
    const own = viewFor(st, 'g').players;
    expect(own[1].cosm).toEqual(st.players[1].cosm);
    // Ohne vis: Deck, Würfel und Avatar, das Design nicht (Tischdesign teilen nur mit Premium)
    expect(own[0].cosm).toEqual({ karten: 'vinyl-dark', wuerfel: 'marmor', avatar: '🌶️' });
    const other = viewFor(st, 'h').players;
    expect(other[0].cosm?.klang).toBe('0123456789abc');
    // Ein Gast mit vis teilt kein Design, und vis selbst sieht niemand sonst
    expect(other[1].cosm).toEqual({ karten: 'vinyl-dark', wuerfel: 'marmor', avatar: '🌶️' });
    // Nur der Gastgeber mit vis teilt sein Design
    act(st, 'h', FULL);
    expect(viewFor(st, 'g').players[0].cosm).toEqual({
      design: 'gold',
      karten: 'vinyl-dark',
      wuerfel: 'marmor',
      avatar: '🌶️',
    });
    // Der Zustand beim Gastgeber bleibt unberührt
    expect(st.players[1].cosm?.wurf).toBe('0123456789abcdefghij');
  });

  it('8 Plätze mit voller Ausrüstung passen in die Ansicht, in der Lobby die eigene und fremde Avatare', () => {
    const rng = rngF(7);
    const st = newState('h', 'Hostmensch Langer');
    act(st, 'h', { type: 'game', game: 'cabo' }, rng);
    act(st, 'h', { type: 'rules', rules: { seats: 8 } }, rng);
    for (let i = 1; i < 8; i++)
      expect(addPlayer(st, 'g-' + String(i).padStart(10, 'x'), `Spielerin Nr ${i} äöü`.slice(0, 16))).toBeNull();
    const lobby = bytes(viewFor(st, 'h'));
    st.players.forEach((p) => act(st, p.id, FULL));
    // Eigene Ausrüstung ganz (etwa 160), dazu sieben fremde Avatare zu je etwa 29 Byte (W58)
    expect(bytes(viewFor(st, 'h')) - lobby).toBeLessThan(400);
    expect(bytes({ t: 'state', s: fitView(viewFor(st, 'h')) })).toBeLessThanOrEqual(VIEW_MAX_BYTES + 20);
    act(st, 'h', { type: 'start' }, rng);
    const v = viewFor(st, 'h');
    const before = bytes({ ...v, log: [], players: v.players.map(({ cosm: _, ...p }) => p) });
    // Eigene Listen einmal, sieben Fremde je vier kurze Teile (mit Avatar, W58)
    expect(bytes({ ...v, log: [] }) - before).toBeLessThan(900);
    expect(bytes({ ...v, log: [] })).toBeLessThan(6000);
    expect(bytes({ t: 'state', s: fitView(v) })).toBeLessThanOrEqual(VIEW_MAX_BYTES + 20);
  });
});

describe('menuOf', () => {
  it('zeigt die eigene Liste, soweit gebaut, sonst den Standard', () => {
    expect(menuOf(undefined, 'emote', EMOTES)).toEqual(EMOTES);
    const c = (ids: string[]): Cosm => cosmOf({ emote: ids, klang: ids, wurf: ids }, false)!;
    // W75: Eine Liste gilt, auch wenn davon nichts gebaut ist, dann bleibt das Menü leer
    expect(menuOf(c(['emote.🥳', 'emote.feuerwerk']), 'emote', EMOTES)).toEqual([]);
    expect(menuOf(c(['emote.🔥', 'emote.🥳', 'emote.😂']), 'emote', EMOTES)).toEqual(['🔥', '😂']);
    expect(menuOf(c(['klang.tusch', 'klang.sad']), 'klang', SOUNDS)).toEqual(['sad']);
    expect(menuOf(c(['wurf.egg']), 'wurf', TOSS_ITEMS)).toEqual(['egg']);
    // Kaputte Stellen (alter Stand, Unsinn) fallen weg, die Liste bleibt eine Liste (W75)
    expect(menuOf({ emote: 'z!' }, 'emote', EMOTES)).toEqual([]);
    expect(menuOf({ emote: 5 } as never, 'emote', EMOTES)).toBe(EMOTES);
  });
});

describe('Abnahme W38: krumme Ausrüstung', () => {
  it('menuOf wirft nie, bei falscher Form gilt der Standard', () => {
    for (const c of [{ emote: 5 }, { emote: ['0'] }, { emote: null }, 'abc', 7, null, [], { emote: { length: 2 } }])
      expect(menuOf(c as unknown as Cosm, 'emote', EMOTES)).toEqual(EMOTES);
    expect(menuOf({ wurf: '1!0' }, 'wurf', TOSS_ITEMS)).toEqual(['egg', 'tomato']);
  });

  it('cosmFix lässt eine gültige kurze Form, wie cosmOf sie baut, unverändert', () => {
    const st = newState('h', 'Host');
    act(st, 'h', FULL);
    const before = structuredClone(st.players[0].cosm);
    cosmFix(st.players[0]);
    expect(st.players[0].cosm).toEqual(before);
    expect(JSON.stringify(st.players[0].cosm)).toBe(JSON.stringify(before));
  });

  it('cosmFix behält vis ohne Teile und räumt vis: false weg', () => {
    const st = newState('h', 'Host');
    const p = st.players[0];
    p.cosm = { vis: true };
    cosmFix(p);
    expect(p.cosm).toEqual({ vis: true });
    p.cosm = { vis: false } as never;
    cosmFix(p);
    expect(p.cosm).toBeUndefined();
  });

  it('W69: cosmFix behält badge nur bei true, cosmView zeigt es allen am Tisch und in der Lobby', () => {
    const st = newState('h', 'Host');
    const p = st.players[0];
    p.cosm = { badge: 'ja' } as never;
    cosmFix(p);
    expect(p.cosm).toBeUndefined();
    p.cosm = { badge: true, karten: 'holo', wurf: '1' };
    cosmFix(p);
    expect(p.cosm).toEqual({ badge: true, karten: 'holo', wurf: '1' });
    const lobby = { ...p, cosm: { ...p.cosm } };
    cosmView(lobby, 'g', true, 'x');
    expect(lobby.cosm).toEqual({ badge: true });
    const table = { ...p, cosm: { ...p.cosm } };
    cosmView(table, 'g', false, 'x');
    expect(table.cosm).toEqual({ badge: true, karten: 'holo' });
  });
});
