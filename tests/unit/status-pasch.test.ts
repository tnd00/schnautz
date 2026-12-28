/*
 * Pasch: Lage am Tisch (paStatus in src/ui/pasch/status.ts) aus echt gespielten Zügen, je Lage ein Fall.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { act } from '../../src/game/actions';
import { registerLogic } from '../../src/game/lazy-games';
import { paLogic } from '../../src/game/pasch';
import { addPlayer, newState } from '../../src/game/state';
import type { PaField, PaRules, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { App } from '../../src/ui/app';
import { ZER } from '../../src/ui/ceremony';
import { paStatus } from '../../src/ui/pasch/status';
import { rngF, paSkipOpen } from './helpers';

registerLogic('pasch', paLogic);

/** Pasch zu dritt: h (Gastgeber), a und b (KI). `open`: Anwürfeln stehen lassen, `pa`: Hausregeln */
function table(seed = 4, open = false, pa: Partial<PaRules> = {}): State {
  const rng = rngF(seed);
  const st = newState('h', 'Hanna');
  addPlayer(st, 'a', 'Anna');
  addPlayer(st, 'b', 'Bodo');
  st.players[2].bot = true;
  act(st, 'h', { type: 'game', game: 'pasch' }, rng);
  if (Object.keys(pa).length) expect(act(st, 'h', { type: 'rules', rules: { pa } }, rng)).toBeNull();
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  if (!open) paSkipOpen(st, rng);
  return st;
}

const nameAt = (st: State): string => {
  const who = st.players[st.turn];
  return `${who.bot ? 'KI ' : ''}${who.name}`;
};

const cur = (st: State): string => st.players[st.turn].id;
const strip = (h: string): string => h.replace(/<[^>]+>/g, '');

function statusFor(st: State, me: string, role: 'host' | 'guest' = 'guest') {
  App.me = me;
  App.role = role;
  const s = paStatus(viewFor(st, me));
  return { s, text: `${strip(s.main)} | ${strip(s.sub)}` };
}

/** Bringt die Partie mit gleichem Stand für alle ans Ende: Stechen ist sicher. */
function tieEnd(st: State): void {
  const P = st.pa!;
  const last: PaField = 'chance';
  for (const id of Object.keys(P.P))
    for (const f of ['n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'k3', 'k4', 'full', 'small', 'large', 'pasch'] as const)
      P.P[id][f] = 0;
  // Alle tragen in Chance dieselbe Summe ein
  for (let i = 0; i < 3; i++) {
    const id = cur(st);
    P.roll = 1;
    P.dice = [2, 2, 3, 3, 4];
    expect(act(st, id, { type: 'pascore', f: last })).toBeNull();
  }
}

/** Stechen bis zum Ende: Jede Person aus pa.s würfelt selbst */
function stichOut(st: State): void {
  const rng = rngF(9);
  for (let i = 0; i < 60 && st.phase === 'play' && st.pa?.s; i++)
    expect(act(st, cur(st), { type: 'paroll' }, rng)).toBeNull();
}

afterEach(() => {
  App.me = '';
  App.role = null;
  App.zerHide = '';
  ZER.on = false;
});

describe('Statuszeile Pasch', () => {
  it('eigener Zug vor dem ersten Wurf: werfen', () => {
    const st = table();
    const { s, text } = statusFor(st, cur(st));
    expect(text).toBe('Du bist dran. | Wirf die Würfel.');
    expect(s.tone).toBe('turn');
  });

  it('eigener Zug nach dem ersten und zweiten Wurf: halten oder eintragen', () => {
    const st = table();
    const me = cur(st);
    expect(act(st, me, { type: 'paroll' }, rngF(1))).toBeNull();
    expect(statusFor(st, me).text).toBe(
      'Wurf 1 von 3 | Halte, was dir gefällt. Dann wirf nochmal oder trag gleich ein Feld ein.',
    );
    expect(act(st, me, { type: 'paroll', keep: [0] }, rngF(2))).toBeNull();
    expect(strip(statusFor(st, me).s.main)).toBe('Wurf 2 von 3');
  });

  it('eigener Zug nach dem dritten Wurf: eintragen oder streichen', () => {
    const st = table();
    const me = cur(st);
    for (let i = 0; i < 3; i++) expect(act(st, me, { type: 'paroll' }, rngF(i + 1))).toBeNull();
    const { s, text } = statusFor(st, me);
    expect(text).toBe('Keine Würfe mehr. | Trag ein Feld ein. Passt nichts, streichst du eins.');
    expect(s.tone).toBe('alert');
  });

  it('jemand anderes ist dran: erst die Runde, nach dem Wurf die Zahl der Würfe', () => {
    const st = table();
    const other = st.players.find((p) => p.id !== cur(st) && !p.bot)!.id;
    const who = st.players[st.turn];
    const name = (who.bot ? 'KI ' : '') + who.name;
    expect(statusFor(st, other).text).toBe(`${name} ist dran. | Runde 1 von 13`);
    expect(act(st, who.id, { type: 'paroll' }, rngF(1))).toBeNull();
    const { s, text } = statusFor(st, other);
    expect(text).toBe(`${name} ist dran. | ${who.name} hat 1 von 3 Würfen.`);
    expect(s.tone).toBe('calm');
  });

  it('kurze Partie zählt nur ihre Felder als Runden', () => {
    const rng = rngF(4);
    const st = newState('h', 'Hanna');
    addPlayer(st, 'a', 'Anna');
    act(st, 'h', { type: 'game', game: 'pasch' }, rng);
    act(st, 'h', { type: 'rules', rules: { pa: { short: true } } }, rng);
    act(st, 'h', { type: 'start' }, rng);
    paSkipOpen(st, rng);
    const other = st.players.find((p) => p.id !== cur(st))!.id;
    expect(statusFor(st, other).text).toMatch(/\| Runde 1 von 7$/);
  });

  it('offline am Zug: Gastgeber kann für die Person spielen, Gäste warten', () => {
    const st = table();
    // Anna ist dran und offline
    st.turn = st.players.findIndex((p) => p.id === 'a');
    st.players[st.turn].online = false;
    const host = statusFor(st, 'h', 'host');
    expect(strip(host.s.main)).toBe('Anna ist gerade offline.');
    expect(host.s.quick).toContain('data-act="skip"');
    expect(strip(host.s.quick ?? '')).toBe('Für Anna spielen');
    st.players.push({ ...st.players[0], id: 'g', name: 'Gast', online: true });
    st.pa!.P.g = {};
    const guest = statusFor(st, 'g');
    expect(guest.text).toBe('Anna ist dran. | Anna ist gerade offline. Das Spiel wartet.');
    expect(guest.s.quick).toBeUndefined();
  });

  it('offline im Anwürfeln und Stechen: Gastgeber kann für die Person spielen', () => {
    const stich = table();
    tieEnd(stich);
    for (const st of [table(4, true), stich]) {
      expect(st.pa!.s).toBeTruthy();
      st.turn = st.players.findIndex((p) => p.id === 'a');
      st.players[st.turn].online = false;
      const host = statusFor(st, 'h', 'host');
      expect(strip(host.s.main)).toBe('Anna ist gerade offline.');
      expect(strip(host.s.quick ?? '')).toBe('Für Anna spielen');
      expect(statusFor(st, 'b').s.sub).toContain('Anna ist gerade offline. Das Spiel wartet.');
    }
  });

  it('wer erst später kam, schaut zu', () => {
    const st = table();
    st.players.push({ ...st.players[0], id: 'z', name: 'Zoe', online: true });
    const { text } = statusFor(st, 'z');
    expect(text).toMatch(/ist dran\. \| Du spielst ab der nächsten Partie mit\.$/);
  });

  it('Anwürfeln: wer dran ist, wirft alle fünf an, die anderen sehen, wer anwirft', () => {
    const st = table(4, true);
    expect(st.pa!.s?.k).toBe('open');
    const first = cur(st);
    const me = statusFor(st, first);
    expect(me.text).toBe('Du wirfst an. Wirf alle fünf. | Wer die meisten Augen wirft, fängt an.');
    expect(me.s.tone).toBe('turn');
    const other = ['h', 'a'].find((id) => id !== first)!;
    expect(statusFor(st, other).text).toBe(`${nameAt(st)} wirft an. | Wer die meisten Augen wirft, fängt an.`);
  });

  it('Anwürfeln: nach dem ersten Wurf steht der höchste bisher', () => {
    const st = table(4, true);
    const first = st.players[st.turn];
    expect(act(st, first.id, { type: 'paroll' }, rngF(3))).toBeNull();
    const sum = st.pa!.s!.d[first.id].reduce((a, b) => a + b, 0);
    const watcher = ['h', 'a'].find((id) => id !== cur(st))!;
    const name = watcher === first.id ? 'Du' : `${first.bot ? 'KI ' : ''}${first.name}`;
    expect(strip(statusFor(st, watcher).s.sub)).toBe(
      `${name} ${name === 'Du' ? 'führst' : 'führt'} beim Anwürfeln mit ${sum}.`,
    );
  });

  it('Anwürfeln gleichauf: nur die Besten werfen nochmal', () => {
    const st = table(4, true);
    // Zwei von dreien lagen vorn gleichauf (so setzt es src/game/pasch.ts nach dem Anwürfeln)
    const S = st.pa!.s!;
    const [x, y] = S.ids;
    st.pa!.s = { ...S, ids: [x, y], d: {} };
    st.turn = st.players.findIndex((p) => p.id === x);
    const watcher = [x, y].find((id) => id === 'h' || id === 'a') ?? 'h';
    const nm = (id: string): string => {
      const p = st.players.find((q) => q.id === id)!;
      return id === watcher ? 'Du' : `${p.bot ? 'KI ' : ''}${p.name}`;
    };
    const names = [watcher, ...[x, y].filter((id) => id !== watcher)].filter((id) => [x, y].includes(id));
    const verb = [x, y].includes(watcher) ? 'werft' : 'werfen';
    expect(strip(statusFor(st, watcher).s.sub)).toBe(`Gleichstand! ${names.map(nm).join(' und ')} ${verb} nochmal.`);
  });

  it('Mit Ansage: nach dem ersten Wurf erst ansagen, danach steht das Feld da', () => {
    const st = table(4, false, { call: true });
    const me = cur(st);
    expect(act(st, me, { type: 'paroll' }, rngF(1))).toBeNull();
    expect(statusFor(st, me).text).toBe(
      'Wurf 1 von 3 | Sag erst ein Feld an, dann darfst du weiterwürfeln. Oder trag gleich ein.',
    );
    expect(act(st, me, { type: 'pacall', f: 'chance' })).toBeNull();
    expect(statusFor(st, me).text).toBe('Wurf 1 von 3 | Angesagt ist Chance. Halte, wirf nochmal oder trag ein.');
    const other = st.players.find((p) => p.id !== me && !p.bot)!.id;
    const who = st.players[st.turn];
    expect(statusFor(st, other).text).toBe(
      `${nameAt(st)} ist dran. | ${who.name} hat 1 von 3 Würfen. ${who.name} hat Chance angesagt.`,
    );
  });

  it('Von oben nach unten: das oberste freie Feld ist dran', () => {
    const st = table(4, false, { order: true });
    const me = cur(st);
    expect(statusFor(st, me).text).toBe('Du bist dran. | Wirf die Würfel. Dran ist das Feld Einer.');
    const other = st.players.find((p) => p.id !== me && !p.bot)!.id;
    expect(statusFor(st, other).text).toBe(`${nameAt(st)} ist dran. | Runde 1 von 13. Dran ist das Feld Einer.`);
  });

  it('Partieende ohne Stechen: erst Aufdecken, dann vorbei', () => {
    const st = table();
    st.phase = 'over';
    st.turn = -1;
    ZER.on = true;
    expect(statusFor(st, 'h').text).toBe('Aufdecken … | Gleich kommt das Ergebnis.');
    ZER.on = false;
    const { s, text } = statusFor(st, 'h');
    expect(text).toBe('Partie vorbei. | ');
    expect(s.tone).toBe('over');
  });

  it('Stechen: wer dran ist, würfelt selbst alle fünf, die anderen sehen, wer sticht', () => {
    const st = table();
    tieEnd(st);
    expect(st.phase).toBe('play');
    expect(st.pa!.s?.ids).toHaveLength(3);
    const first = cur(st);
    const me = statusFor(st, first);
    expect(me.text).toBe('Du stichst. Wirf alle fünf. | Gleichstand bei 14 Punkten, die Würfel entscheiden.');
    expect(me.s.tone).toBe('turn');
    const other = ['h', 'a'].find((id) => id !== first)!;
    const who = st.players[st.turn];
    expect(statusFor(st, other).text).toBe(
      `${who.bot ? 'KI ' : ''}${who.name} sticht. | Gleichstand bei 14 Punkten, die Würfel entscheiden.`,
    );
  });

  it('Stechen: nach dem ersten Wurf steht der höchste bisher', () => {
    const st = table();
    tieEnd(st);
    const first = st.players[st.turn];
    expect(act(st, first.id, { type: 'paroll' }, rngF(3))).toBeNull();
    const sum = st.pa!.s!.d[first.id].reduce((a, b) => a + b, 0);
    const watcher = ['h', 'a'].find((id) => id !== cur(st))!;
    const name = watcher === first.id ? 'Du' : `${first.bot ? 'KI ' : ''}${first.name}`;
    expect(statusFor(st, watcher).s.sub).toContain(`${name}</b> ${name === 'Du' ? 'führst' : 'führt'} im Stechen`);
    expect(strip(statusFor(st, watcher).s.sub)).toBe(
      `${name} ${name === 'Du' ? 'führst' : 'führt'} im Stechen mit ${sum}.`,
    );
  });

  it('Stechen vorbei: während der Enthüllung alle Gleichen, danach der Sieger', () => {
    const st = table();
    tieEnd(st);
    stichOut(st);
    expect(st.phase).toBe('over');
    expect(st.log.some((e) => e.k === 'pastich')).toBe(true);
    App.zerHide = st.winner!;
    const during = statusFor(st, 'h');
    expect(strip(during.s.main)).toBe('Stechen!');
    expect(strip(during.s.sub)).toBe('Gleichstand! Du, Anna und KI Bodo stecht.');
    App.zerHide = '';
    const after = statusFor(st, st.winner!);
    expect(after.text).toBe('Partie vorbei. | Du gewinnst das Stechen.');
    const loser = st.players.find((p) => p.id !== st.winner && !p.bot)!.id;
    const w = st.players.find((p) => p.id === st.winner)!;
    expect(statusFor(st, loser).text).toBe(`Partie vorbei. | ${w.bot ? 'KI ' : ''}${w.name} gewinnt das Stechen.`);
  });
});
