/*
 * Jemand ohne Netz hält den Tisch auf. Mit Zugzeit zieht nach Ablauf die KI, also darf der Satz nicht „Das Spiel wartet.“
 * sagen, ohne Zugzeit stimmt er (Party-Abend 29.12.2026, Punkt 8). Hier laufen ganze Partien aller Spiele, wer aufhält,
 * ist immer wieder ohne Netz, und jeder Satz am Web-Tisch und am Tisch der App muss zur Uhr des Gastgebers passen.
 */
import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('../../src/ui/render/index', () => ({ render: () => undefined }));
vi.mock('../../src/ui/sound', async (orig) => ({
  ...(await orig<object>()),
  sfx: () => () => undefined,
  sfxCalm: () => undefined,
}));

import { offlineWait } from '../../src/content/texts/status';
import { loadTaunts } from '../../src/content/taunt-pots';
import { act } from '../../src/game/actions';
import { cbWaiting } from '../../src/game/cabo';
import { clockTurn } from '../../src/game/clock';
import { dkWaiting } from '../../src/game/durak';
import { addPlayer, newState } from '../../src/game/state';
import type { GameKind, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import type { J } from '../../src/native/tisch/base';
import { bunt } from '../../src/native/tisch/bunt';
import { cabo } from '../../src/native/tisch/cabo';
import { durak } from '../../src/native/tisch/durak';
import { gier } from '../../src/native/tisch/gier';
import { glocke } from '../../src/native/tisch/glocke';
import { maumau } from '../../src/native/tisch/maumau';
import { pasch } from '../../src/native/tisch/pasch';
import { raus } from '../../src/native/tisch/raus';
import { romme } from '../../src/native/tisch/romme';
import { schnautz } from '../../src/native/tisch/schnautz';
import { schocken } from '../../src/native/tisch/schocken';
import { shithead } from '../../src/native/tisch/shithead';
import { App } from '../../src/ui/app';
import { statusOf } from '../../src/ui/status';
import { playOut, PLAYABLE, rngF } from './helpers';

const SPIEL = { bunt, cabo, durak, gier, glocke, maumau, pasch, raus, romme, schnautz, schocken, shithead };
const NAMEN = ['Jo', 'Jonas', 'Mia', 'Ben'];

/** Auf wen die Partie gerade wartet, unabhängig von der Uhr */
function haelt(st: State): string[] {
  if (st.phase === 'swap') return st.players.filter((p) => !p.ready).map((p) => p.id);
  if (st.game === 'durak') return dkWaiting(st);
  if (st.game === 'cabo') return cbWaiting(st);
  const i = st.phase === 'choose' ? st.dealer : st.phase === 'play' ? st.turn : -1;
  return st.players[i] ? [st.players[i].id] : [];
}

/** Wie oft der Satz stand, je Phase, dazu wie oft bei Durak mehrere zugleich aufhielten */
type Zahl = Record<string, number>;

function partie(game: GameKind, seed: number, secs: number, n: Zahl): void {
  const rng = rngF(seed);
  const st = newState('h', NAMEN[0]);
  act(st, 'h', { type: 'game', game }, rng);
  act(st, 'h', { type: 'rules', rules: { seats: 4, turnSecs: secs } }, rng);
  for (let i = 1; i < 4; i++) addPlayer(st, `p${i}`, NAMEN[i]);
  expect(act(st, 'h', { type: 'start' }, rng), game).toBeNull();
  let seen = -1;
  const schau = (): void => {
    // Tauschen und Ansehen dauern nur wenige Einträge, dort jeden Stand
    if (st.n === seen || (st.phase === 'play' && st.n % 3)) return;
    seen = st.n;
    const wartet = haelt(st);
    const weg = st.players.find((p) => p.id === wartet[0]);
    if (!weg) return;
    weg.online = false;
    for (const p of st.players) {
      if (p.id === weg.id) continue;
      Object.assign(App, { me: p.id, role: p.id === 'h' ? 'host' : 'guest', view: viewFor(st, p.id), zerHide: '' });
      const wo = `${game} ${st.phase} ${p.name} wartet auf ${weg.name}`;
      const s = statusOf(App.view!);
      const web = `${s.main} ${s.sub}`.replace(/<[^>]+>/g, '');
      const hinweis = String((SPIEL[game].build(App.view!).szene.hinweis as J | undefined)?.text ?? '');
      const satz = offlineWait(weg.name, secs);
      const zaehl = (k: string): void => void (n[k] = (n[k] ?? 0) + 1);
      if (web.includes(satz)) zaehl(`web ${st.phase}`);
      if (hinweis === satz) zaehl(`app ${st.phase}`);
      if (hinweis === satz && wartet.length > 1) zaehl('app mehrere');
      expect(web + hinweis, wo).not.toContain(offlineWait(weg.name, secs ? 0 : 20));
      // Nur wo wirklich eine Uhr für die Person läuft, darf die KI versprochen werden
      if (secs && (web + hinweis).includes(satz)) expect(clockTurn(st).ids, wo).toContain(weg.id);
    }
    weg.online = true;
  };
  playOut(st, rng, () => (schau(), false));
}

beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal('document', { hidden: false, querySelector: () => null, querySelectorAll: () => [] });
  await loadTaunts();
  await Promise.all([import('../../src/ui/shithead/kino'), import('../../src/ui/schnautz/kino')]);
});

it('beide Sprachen: mit Zugzeit die KI, ohne das Warten', () => {
  expect(offlineWait('Mia', 20)).toMatch(
    /^Mia (ist offline\. Gleich spielt die KI|is offline\. The AI is about to play)\.$/,
  );
  expect(offlineWait('Mia', 0)).toMatch(/^Mia .+ (Das Spiel wartet|The game is waiting)\.$/);
});

/** Phasen, in denen der Satz stehen muss. Beim Tauschen warten alle auf alle, dort nennt ihn niemand */
const PHASEN: Partial<Record<GameKind, string[]>> = {
  cabo: ['peek', 'play'],
  schnautz: ['choose', 'play'],
  durak: ['play', 'mehrere'],
};

it.each(PLAYABLE)(
  '%s: mit Zugzeit spielt gleich die KI, ohne wartet das Spiel',
  (game) => {
    for (const secs of [20, 0]) {
      const n: Zahl = {};
      for (let seed = 1; seed <= 4; seed++) partie(game, seed, secs, n);
      if (process.env.ZAEHLUNG) console.log(game, secs, JSON.stringify(n));
      // Ohne einen einzigen Satz hätte der Test nichts geprüft
      expect(n['web play'], `Web, ${secs} s`).toBeGreaterThan(2);
      for (const p of PHASEN[game] ?? ['play']) expect(n[`app ${p}`], `App, ${p}, ${secs} s`).toBeGreaterThan(2);
    }
  },
  60_000,
);
