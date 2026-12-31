/*
 * Einstellungen eines Spiels als Daten für die Swift-App (W25, src/ui/render/gamesettings-doc.ts): dieselben Zeilen
 * wie im Bogen „Spiel und Regeln“, Punkt-Pfade in `rules`, Zurücksetzen nur mit abweichenden Standardwerten, gesperrt
 * während der Partie. Das Beispiel tests/fixtures/bridge/data-gamesettings-*.json entsteht aus demselben Aufbau.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { act } from '../../src/game/actions';
import { DEFAULT_RULES, openTurnSecs, turnDefault } from '../../src/game/constants';
import { GAMES } from '../../src/game/games';
import { addPlayer, newState, sanitizeRules } from '../../src/game/state';
import type { GameKind, Rules, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { gameSettingsDoc, gameSettingsDocFor } from '../../src/ui/render/gamesettings-doc';
import { bodyHTML } from '../../src/ui/render/gamesettings-sheet';
import { rngF } from './helpers';

/** Tisch zu dritt: Mia (Gastgeber), Ben (Gast) und eine KI, Spiel `g`, Regeln `rules` aus der Lobby */
function table(g: GameKind, rules: Record<string, unknown> = {}): State {
  const rng = rngF(7);
  const st = newState('h', 'Mia');
  addPlayer(st, 'a', 'Ben');
  addPlayer(st, 'b', 'Kalle');
  st.players[2]!.bot = true;
  expect(act(st, 'h', { type: 'game', game: g }, rng)).toBeNull();
  if (Object.keys(rules).length)
    expect(act(st, 'h', { type: 'rules', rules: rules as Partial<Rules> }, rng)).toBeNull();
  return st;
}

/** Punkt-Pfade wieder aufklappen, wie es die Brücke für die App tut */
function unfold(flat: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, Record<string, unknown> | unknown> = {};
  for (const [k, val] of Object.entries(flat)) {
    const [a, b] = k.split('.');
    if (b) out[a!] = { ...(out[a!] as object), [b]: val };
    else out[k] = val;
  }
  return out;
}

const at = (r: unknown, key: string): unknown =>
  key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], r);

/** Titel und Untertitel aus dem Bogen im Web, in seiner Reihenfolge */
function sheetRows(r: Rules, g: GameKind): { titles: string[]; texts: string[] } {
  const html = bodyHTML(r, g, true, false);
  return {
    titles: [...html.matchAll(/class="rt">([^<]*)/g)].map((m) => m[1]!),
    texts: [...html.matchAll(/<small[^>]*>([^<]*)<\/small>/g)].map((m) => m[1]!),
  };
}

const KEYS: Record<GameKind, string[]> = {
  schnautz: ['lives', 'feuer', 'dealerChoice', 'knockFirst', 'knockDouble', 'oneSwim', 'low21', 'noPass', 'turnSecs'],
  shithead: [
    'sh.two',
    'sh.ten',
    'sh.seven',
    'sh.three',
    'sh.eight',
    'sh.four',
    'sh.cut',
    'sh.deck5',
    'sh.nine',
    'sh.luck',
    'turnSecs',
  ],
  durak: ['dk.deck', 'dk.transfer', 'dk.near', 'dk.five', 'dk.six', 'dk.cheat', 'turnSecs'],
  cabo: [
    'cb.target',
    'cb.open',
    'cb.snap',
    'cb.kami',
    'cb.minus',
    'cb.king',
    'cb.steal',
    'cb.guard',
    'cb.rounds',
    'cb.among',
    'cb.fifth',
    'turnSecs',
  ],
  pasch: [
    'pa.more',
    'pa.force',
    'pa.hundred',
    'pa.call',
    'pa.order',
    'pa.short',
    'pa.drop',
    'pa.save',
    'pa.served',
    'pa.low',
    'turnSecs',
  ],
  romme: ['ro.rounds', 'ro.first40', 'ro.klopfen', 'ro.late', 'ro.around', 'ro.pure', 'turnSecs'],
  maumau: ['mm.rounds', 'mm.stack', 'mm.jack', 'mm.ace', 'mm.nine', 'mm.eight', 'mm.noplay', 'mm.noend', 'turnSecs'],
  bunt: ['bu.rounds', 'bu.wild', 'bu.stack', 'bu.swap', 'bu.draw', 'bu.catch', 'turnSecs'],
  gier: ['gi.goal', 'gi.plain', 'gi.reihum', 'turnSecs'],
  glocke: ['gl.hauls', 'turnSecs'],
  raus: ['ra.figs', 'ra.zwang', 'ra.haus', 'ra.tor', 'ra.sechs', 'turnSecs'],
  schocken: ['sc.halves', 'sc.jule', 'sc.doof', 'sc.ones', 'sc.nine', 'sc.three', 'sc.hand', 'turnSecs'],
};

describe('gameSettingsDoc', () => {
  describe.each(GAMES)('%s', (g) => {
    it('Gastgeber: dieselben Zeilen wie der Bogen, Punkt-Pfade, änderbar, nichts zurückzusetzen', () => {
      const st = table(g);
      const doc = gameSettingsDoc(viewFor(st, 'h'));
      expect(doc).toMatchObject({ game: g, editable: true, host: 'Mia', reset: {} });
      expect(doc.items.map((i) => i.key)).toEqual(KEYS[g]);
      const { titles, texts } = sheetRows(st.rules, g);
      expect(doc.items.map((i) => i.title)).toEqual(titles);
      expect(doc.items.map((i) => i.text)).toEqual(texts);
      for (const it of doc.items) {
        expect(it.locked, it.key).toBeUndefined();
        // Jeder Schlüssel zeigt auf einen Wert in `rules` mit derselben Art
        expect(it.value, it.key).toBe(at(st.rules, it.key));
        expect(typeof at(DEFAULT_RULES, it.key), it.key).toBe(typeof it.value);
        if (it.kind === 'choice') expect(it.options?.map((o) => o.value)).toContain(it.value);
      }
    });

    it('Gast: dieselben Zeilen, nicht änderbar, ohne Sperrgrund in der Lobby', () => {
      const st = table(g);
      const host = gameSettingsDoc(viewFor(st, 'h'));
      const guest = gameSettingsDoc(viewFor(st, 'a'));
      expect(guest).toEqual({ ...host, editable: false });
    });

    it('läuft die Partie, ist alles gesperrt, mit Grund', () => {
      const st = table(g);
      expect(act(st, 'h', { type: 'start' }, rngF(3))).toBeNull();
      for (const me of ['h', 'a']) {
        const doc = gameSettingsDoc(viewFor(st, me));
        expect(doc.items.length).toBe(KEYS[g].length);
        for (const it of doc.items) expect(it.locked, `${me} ${it.key}`).toBe('Das geht nur vor dem Start.');
      }
    });
  });

  it.each(GAMES)('%s: KI auffüllen und offener Tisch stehen nur in der Lobby, nie im Bogen (W39)', (g) => {
    const st = table(g, { fill: !DEFAULT_RULES.fill });
    st.rules.open = true;
    const doc = gameSettingsDoc(viewFor(st, 'h'));
    const keys = [...doc.items.map((i) => i.key), ...Object.keys(doc.reset)];
    expect(keys).not.toContain('fill');
    expect(keys).not.toContain('open');
    expect(doc.items.map((i) => i.title)).not.toContain('Freie Plätze mit KI füllen');
    expect(doc.items.map((i) => i.title)).not.toContain('Offen für alle');
  });

  it('Zurücksetzen nennt nur abweichende Standardwerte und bringt per act alles zurück', () => {
    const st = table('cabo', { turnSecs: 0, cb: { target: 50, snap: !DEFAULT_RULES.cb.snap } });
    const doc = gameSettingsDoc(viewFor(st, 'h'));
    expect(doc.reset).toEqual({ turnSecs: DEFAULT_RULES.turnSecs, 'cb.target': 100, 'cb.snap': DEFAULT_RULES.cb.snap });
    expect(doc.items.find((i) => i.key === 'cb.target')).toMatchObject({
      kind: 'choice',
      value: 50,
      options: [
        { value: 50, label: '50' },
        { value: 100, label: '100' },
      ],
    });
    expect(act(st, 'h', { type: 'rules', rules: unfold(doc.reset) as Partial<Rules> }, rngF(1))).toBeNull();
    expect(gameSettingsDoc(viewFor(st, 'h')).reset).toEqual({});
    expect(st.rules.cb).toEqual(DEFAULT_RULES.cb);
  });

  it('Schnautz: Leben als Zahlenschritte, Zeit als Auswahl mit Wörtern wie im Bogen', () => {
    const st = table('schnautz', { lives: 5, feuer: !DEFAULT_RULES.feuer });
    const doc = gameSettingsDoc(viewFor(st, 'h'));
    expect(doc.items[0]).toEqual({
      key: 'lives',
      title: 'Leben pro Person',
      text: 'Wer das letzte verliert, schwimmt und darf weiterspielen',
      kind: 'stepper',
      value: 5,
      min: 1,
      max: 6,
      step: 1,
    });
    expect(doc.reset).toEqual({ lives: DEFAULT_RULES.lives, feuer: DEFAULT_RULES.feuer });
    const time = doc.items.at(-1)!;
    expect(time.options?.[0]).toEqual({ value: 0, label: 'aus' });
    expect(time.options).toContainEqual({ value: 20, label: '20 s' });
  });

  it('Pasch: verdeckte Schalter fehlen wie im Bogen, Zurücksetzen nimmt sie trotzdem mit', () => {
    const st = table('pasch', { pa: { hundred: true, short: true } });
    const doc = gameSettingsDoc(viewFor(st, 'h'));
    expect(doc.items.map((i) => i.key)).toEqual([
      'pa.call',
      'pa.order',
      'pa.short',
      'pa.drop',
      'pa.save',
      'pa.low',
      'turnSecs',
    ]);
    expect(doc.items.map((i) => i.title)).toEqual(sheetRows(st.rules, 'pasch').titles);
    expect(doc.reset).toEqual({ 'pa.hundred': DEFAULT_RULES.pa.hundred, 'pa.short': DEFAULT_RULES.pa.short });
  });

  it('die Beispiele der Brücke entstehen aus demselben Aufbau', () => {
    // Neu schreiben mit `RULES_FIXTURES=1` wie in rules-doc.test.ts
    const gleich = (f: string, me: string) => {
      const url = new URL(`../fixtures/bridge/${f}`, import.meta.url);
      const msg = { e: 'data', what: 'gamesettings', game: 'cabo', data: gameSettingsDoc(viewFor(st, me)) };
      if (process.env.RULES_FIXTURES) writeFileSync(url, `${JSON.stringify(msg, null, 2)}\n`);
      expect(JSON.parse(readFileSync(url, 'utf8'))).toEqual(msg);
    };
    const st = table('cabo', { turnSecs: 30, cb: { target: 50, snap: false } });
    gleich('data-gamesettings-host.json', 'h');
    expect(act(st, 'h', { type: 'start' }, rngF(3))).toBeNull();
    gleich('data-gamesettings-guest.json', 'a');
  });
});

describe('nachgeladen', () => {
  it('nur der Bogen im Web importiert die Daten statisch, die Brücke lädt sie per import()', () => {
    const SRC = join(import.meta.dirname, '../../src');
    const files = (d: string): string[] =>
      readdirSync(d, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? files(join(d, e.name)) : /(?<!\.en)\.ts$/.test(e.name) ? [join(d, e.name)] : [],
      );
    const hits: string[] = [];
    for (const f of files(SRC)) {
      const text = readFileSync(f, 'utf8');
      for (const m of text.matchAll(/^import\s+(?!type\b)[^;]*?from\s+'([^']+)'/gms))
        if (/(gamesettings|board)-doc$/.test(m[1]!)) hits.push(`${f.slice(SRC.length + 1)} ${m[1]}`);
    }
    expect(hits).toEqual(['ui/render/board.ts ./board-doc', 'ui/render/gamesettings-sheet.ts ./gamesettings-doc']);
  });
});

describe('gameSettingsDocFor (W67, ohne Tisch)', () => {
  it('liefert für jedes Spiel die Standardregeln in derselben Form wie am Tisch', () => {
    for (const g of GAMES) {
      const st = newState('h', 'Tahna');
      st.game = g;
      // Wie beim Spielwechsel in der Lobby: die Uhr folgt dem Standard des Spiels (W61, Pasch 30 s)
      st.rules.turnSecs = turnDefault(g);
      const atTable = gameSettingsDoc(viewFor(st, 'h'));
      const doc = gameSettingsDocFor(g);
      expect(doc.game).toBe(g);
      // Rausschmiss: drei Regeln gibt es nur am privaten Tisch
      const privat = ['ra.haus', 'ra.tor', 'ra.sechs'];
      expect(doc.items.map((it) => it.key)).toEqual(
        atTable.items.map((it) => it.key).filter((k) => !privat.includes(k)),
      );
      expect(doc.reset).toEqual(atTable.reset);
      expect(doc.items.every((it) => !it.locked)).toBe(true);
      // Nur für offene Tische: die drei Stufen der Zugzeit
      const turn = doc.items.find((it) => it.key === 'turnSecs');
      expect(turn?.options?.map((o) => o.value)).toEqual([...openTurnSecs(g)]);
    }
  });
});

/** Offener Tisch, wie ihn der Kern nach sanitizeRules kennt. Den Wächter für Namen braucht es hier nicht */
function offen(g: GameKind, stake: number): ReturnType<typeof viewFor> {
  const st = table(g);
  st.rules = sanitizeRules({ open: true, ...(stake ? { stake } : {}) }, st.rules, g);
  return viewFor(st, 'h');
}

/** Zieh Vier nahm um Coins drei Runden an und stellte sie still auf eine zurück (design, 31.12.2026) */
describe.each(GAMES)('%s: Was sich antippen lässt, bleibt auch stehen', (g) => {
  it.each([0, 100])('offener Tisch, Einsatz %i', (stake) => {
    const v = offen(g, stake);
    expect(v.rules.stake ?? 0).toBe(stake);
    let n = 0;
    for (const it of gameSettingsDoc(v).items) {
      if (it.locked || it.kind === 'stepper') continue;
      for (const value of it.kind === 'toggle' ? [!it.value] : it.options!.map((o) => o.value)) {
        const r = sanitizeRules(unfold({ [it.key]: value }), v.rules, g) as unknown as Record<string, unknown>;
        const [a, b] = it.key.split('.');
        const now = b ? (r[a] as Record<string, unknown>)[b] : r[a];
        expect(now, `${it.key} auf ${value}`).toBe(value);
        n++;
      }
      if (it.kind === 'choice') expect(it.options!.map((o) => o.value)).toContain(it.value);
    }
    expect(n).toBeGreaterThan(2);
  });
});

it('Zieh Vier um Coins: Die Runden sind gesperrt, in der App und am Web-Tisch', () => {
  const v = offen('bunt', 100);
  const runden = gameSettingsDoc(v).items.find((i) => i.key === 'bu.rounds');
  expect(runden).toMatchObject({ value: 1, locked: 'Um Coins gibt es das nicht.' });
  expect(bodyHTML(v.rules, 'bunt', true, false).match(/data-act="burounds"[^>]*disabled/g)).toHaveLength(2);
});
