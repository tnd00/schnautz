/*
 * Über der Hand haben in der App zwei Zeilen Platz, auf 375 pt passen dort rund 90 Zeichen (a0, 28.12.2026). Hier laufen
 * ganze Partien aller Spiele am vollen Tisch, mit Namen zu 16 Zeichen und gewürfelten Zusatzregeln, und kein Satz, den die
 * App dort zeigt, ist länger: `status.unter`, `hinweis` und jeder `grund`. Englisch prüft `npm run test:en`.
 * Mit SAETZE_OUT=<ordner> schreibt der Test je Spiel die Szene mit dem längsten `unter`.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('../../src/ui/render/index', () => ({ render: () => undefined }));
vi.mock('../../src/ui/sound', async (orig) => ({
  ...(await orig<object>()),
  sfx: () => () => undefined,
  sfxCalm: () => undefined,
}));

import { rejectText } from '../../src/content/texts';
import { waitWho } from '../../src/content/texts/status';
import { paOpenAgain, paOpenSoFar, paStichSoFar, paStichSub } from '../../src/content/texts/status-pasch';
import { loadTaunts } from '../../src/content/taunt-pots';
import { act } from '../../src/game/actions';
import { REJECT_CODES, rj } from '../../src/game/reject';
import { addPlayer, maxSeats, newState } from '../../src/game/state';
import type { GameKind, Rng, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import type { J } from '../../src/native/tisch/base';
import { cabo } from '../../src/native/tisch/cabo';
import { durak } from '../../src/native/tisch/durak';
import { gier } from '../../src/native/tisch/gier';
import { glocke } from '../../src/native/tisch/glocke';
import { maumau } from '../../src/native/tisch/maumau';
import { bunt } from '../../src/native/tisch/bunt';
import { pasch } from '../../src/native/tisch/pasch';
import { raus } from '../../src/native/tisch/raus';
import { romme } from '../../src/native/tisch/romme';
import { schocken } from '../../src/native/tisch/schocken';
import { schnautz } from '../../src/native/tisch/schnautz';
import { shithead } from '../../src/native/tisch/shithead';
import { App } from '../../src/ui/app';
import { playOut, PLAYABLE, REJECT_SAMPLES, rngF } from './helpers';

const SPIEL = { bunt, cabo, durak, gier, glocke, maumau, pasch, raus, romme, schnautz, schocken, shithead };
const MAX = 90;
const NAMEN =
  'Wolfgang-Amadeus Maximiliane-Rosa Friedrich-Wilhel Hannelore-Gerdau Konstantin-Jakob Annemarie-Luisen Leopold-Ferdinan Christiane-Paula';
const LEUTE = NAMEN.split(' ').map((n) => n.slice(0, 16).padEnd(16, 'e'));
const KURZ = {
  schnautz: '',
  shithead: 'sh',
  durak: 'dk',
  cabo: 'cb',
  pasch: 'pa',
  schocken: 'sc',
  romme: 'ro',
  maumau: 'mm',
  bunt: 'bu',
  gier: 'gi',
  glocke: 'gl',
  raus: 'ra',
};

/** Jeder Schalter des Spiels zufällig an oder aus */
function wuerfel(st: State, game: GameKind, rng: Rng): object {
  const k = KURZ[game];
  const r = (k ? st.rules[k as 'sh'] : st.rules) as unknown as Record<string, unknown>;
  const an = Object.fromEntries(
    Object.keys(r)
      .filter((x) => typeof r[x] === 'boolean' && !['fill', 'open', 'fixed'].includes(x))
      .map((x) => [x, rng() < 0.5]),
  );
  return k ? { [k]: an } : an;
}

const lang = new Map<string, Set<string>>();
const best: Partial<Record<GameKind, { n: number; szene: J }>> = {};
function merk(game: GameKind, art: string, text: unknown): number {
  if (typeof text !== 'string') return 0;
  const k = `${game} ${art}`;
  if (!lang.has(k)) lang.set(k, new Set());
  lang.get(k)!.add(text);
  return text.length;
}

function partie(game: GameKind, seed: number, leute: number): void {
  const rng = rngF(seed);
  const st: State = newState('h', LEUTE[0]);
  act(st, 'h', { type: 'game', game }, rng);
  act(st, 'h', { type: 'rules', rules: { seats: leute, ...wuerfel(st, game, rng) } }, rng);
  for (let i = 1; i < leute; i++) addPlayer(st, `p${i}`, LEUTE[i]);
  expect(act(st, 'h', { type: 'start' }, rng), game).toBeNull();
  // Zwei gingen und spielen als KI weiter, sie behalten ihren Namen
  if (leute > 4) for (const p of st.players.slice(-2)) p.bot = true;
  let seen = -1;
  const schau = (): void => {
    if (st.n === seen) return;
    seen = st.n;
    // Ab und zu ist, wer dran ist, gerade ohne Netz
    const dran = st.players[st.turn];
    if (dran) dran.online = st.n % 7 !== 0;
    // Wer dran ist, wer danach sitzt und der Gastgeber lesen verschiedene Sätze
    for (const id of new Set(['h', st.players[st.turn]?.id, st.players[(st.turn + 1) % leute]?.id])) {
      if (!id) continue;
      Object.assign(App, { me: id, role: id === 'h' ? 'host' : 'guest', view: viewFor(st, id), zerHide: '' });
      const { szene } = SPIEL[game as keyof typeof SPIEL].build(App.view!);
      const n = merk(game, 'unter', (szene.status as J | undefined)?.unter);
      if (n > (best[game]?.n ?? 0)) best[game] = { n, szene: structuredClone(szene) };
      merk(game, 'hinweis', (szene.hinweis as J | undefined)?.text);
      JSON.stringify(szene, (k, y: unknown) => (k === 'grund' && merk(game, 'grund', y), y));
    }
    if (dran) dran.online = true;
  };
  playOut(st, rng, () => (schau(), false));
  schau();
}

beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal('document', { hidden: false, querySelector: () => null, querySelectorAll: () => [] });
  await loadTaunts();
  await Promise.all([import('../../src/ui/shithead/kino'), import('../../src/ui/schnautz/kino')]);
});

const zuLang = (k: string, texte: Iterable<string>): string[] =>
  [...texte].filter((t) => t.length > MAX).map((t) => `${t.length} ${k}: ${t}`);

it.each(PLAYABLE)(
  '%s: kein Satz über der Hand ist länger als 90 Zeichen',
  (game) => {
    for (let s = 1; s <= 8; s++) partie(game, s, s % 4 ? maxSeats(game) : 2 + (s % 3));
    const meine = [...lang].filter(([k]) => k.startsWith(`${game} `));
    // Ohne einen einzigen Satz hätte der Test nichts geprüft
    expect(lang.get(`${game} unter`)?.size).toBeGreaterThan(2);
    if (process.env.SAETZE_OUT) {
      mkdirSync(process.env.SAETZE_OUT, { recursive: true });
      writeFileSync(`${process.env.SAETZE_OUT}/${game}.json`, JSON.stringify(best[game]!.szene, null, 2));
    }
    expect(meine.flatMap(([k, t]) => zuLang(k, t))).toEqual([]);
  },
  60_000,
);

it('Pasch: auch nicht, wenn drei oder mehr gleichauf liegen', () => {
  for (const n of [3, 8]) {
    const namen = waitWho(LEUTE.slice(0, n));
    const texte = [paStichSub(namen, false), paOpenAgain(namen, false)];
    texte.push(...[paStichSoFar, paOpenSoFar].map((f) => f(namen, n, false, 30)));
    expect(zuLang(`${n} Leute`, texte)).toEqual([]);
  }
});

it('auch keine Begründung zu einem Zug', () => {
  const name = (): string => LEUTE[0];
  // Was Fenster und Lobby zeigen, hat dort mehr Platz
  const amTisch = REJECT_CODES.filter((e) => !/^(seat|net|stake|open|show|vote)\./.test(e));
  expect(amTisch.length).toBeGreaterThan(150);
  const texte = amTisch.flatMap((e) => ['h', 'x'].map((me) => rejectText(rj(e, REJECT_SAMPLES[e]), { me, name })));
  expect(zuLang('Grund', new Set(texte.map((t) => t.replace(/<[^>]+>/g, ''))))).toEqual([]);
});
