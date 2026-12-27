/*
 * Fristen der Spielshow (src/game/show.ts) beim Gastgeber: Siegertreppe, Abstimmen und Rad gehen von selbst weiter. Sie
 * kommen nur aus dem Stand (`at` und `dreh`), deshalb laufen sie nach Neuladen und Gastgeberwechsel neu an. Lädt mit
 * der Brücke, der Übergabe (handover.ts) oder beim Fortsetzen (hostResume) und trägt sich in `H.showSync` ein.
 */
import { REJECT_TEXT } from '../content/texts/reject';
import { SHOW_REJECT } from '../content/texts/show';
import { act } from '../game/actions';
import { checkPeople, halt, wheelOf } from '../game/show';
import type { State } from '../game/types';
import { App } from '../ui/app';
import { dlog } from '../ui/devlog';
import type { Timer } from '../ui/dom';
import { loadGame } from '../ui/game-ui';
import { H, hostCommit } from './host';

/** Millisekunden: Siegertreppe, danach abstimmen, Rad bis zum Start. `spin` dreht es, dann darf der Gastgeber neu drehen */
export const SHOW_MS = { stairs: 6000, vote: 15_000, wheel: 9000, spin: 4000 };

/** `stairs`: Ende der Siegertreppe, beim Rad der Start des Spiels */
const T = { st: null as State | null, key: '', stairs: 0, t: null as Timer | null };

function stop(): void {
  if (T.t) clearTimeout(T.t);
  Object.assign(T, { st: null, key: '', t: null });
  H.show = 0;
}

/** Vor jedem Versand (hostCommit): Frist zum Zustand der Show, `H.show` geht als `show` in alle Ansichten */
export function showSync(st: State): void {
  if (st.phase !== 'lobby' || !st.evening?.show) return stop();
  checkPeople(st);
  const s = st.evening.show;
  if (s.at !== 'wahl' && s.at !== 'rad') return stop();
  const now = Date.now();
  const key = `${s.at}|${s.dreh}`;
  if (T.st !== st || T.key !== key) {
    stop();
    Object.assign(T, { st, key, stairs: now + (s.at === 'rad' ? SHOW_MS.wheel : SHOW_MS.stairs) });
    // Das gezogene Spiel gleich holen, bis zum Start ist es meistens da
    if (s.at === 'rad') void loadGame(st.game, true).catch(() => 0);
  }
  let more = 0;
  if (s.at === 'wahl') {
    const here = st.players.filter((p) => !p.bot && p.online && !p.away);
    if (now < T.stairs && here.length && here.every((p) => s.ok?.includes(p.id))) T.stairs = now;
    // Eine Stimme für ein Spiel, das nicht auf dem Rad steht, zählt nicht. Vor dem Ende der Treppe dreht es nie
    const games: unknown[] = wheelOf(st).map(([g]) => g);
    if (!here.length || !here.every((p) => games.includes(st.votes?.[p.id]))) more = SHOW_MS.vote;
  }
  H.show = T.stairs + more;
  if (T.t) clearTimeout(T.t);
  T.t = setTimeout(() => void fire(st, key), H.show - now);
}

/** Frist um: das Rad drehen oder das gezogene Spiel beginnen. Klappt das nicht, entscheidet der Gastgeber (`halt`) */
async function fire(st: State, key: string): Promise<void> {
  const mine = (): boolean => App.role === 'host' && H.st === st && H.live && T.st === st && T.key === key;
  if (!mine()) return;
  if (key.startsWith('rad')) {
    await loadGame(st.game).catch(() => 0);
    if (!mine()) return;
  }
  const e = act(st, st.host, { type: 'start' });
  if (e) {
    dlog('game', `Show hält an: ${e.e}`);
    halt(st);
  }
  hostCommit();
}

Object.assign(REJECT_TEXT, SHOW_REJECT);
H.showSync = showSync;
