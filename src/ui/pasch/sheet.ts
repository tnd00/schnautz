/*
 * Pasch-Ergebnisblatt (Plan Hub Stufe 3) für renderSheet (src/ui/render/result.ts). Pasch kennt nur das Partieende,
 * die Punkte stehen offen in `v.pa`, ein eigenes Ergebnis (`v.result`) gibt es nicht. Wer das Stechen verliert, steht
 * auf Platz 2 (src/game/pasch.ts), das Urteil des Stechens steht unter der Siegerzeile.
 */
import { PA_BONUS, PA_BONUS_AT } from '../../game/constants';
import { paTotal, paUpper } from '../../game/pasch';
import type { LogEntry, View } from '../../game/types';
import { App } from '../app';
import { esc, listJoin, num } from '../dom';
import { nameOf } from '../helpers';
import type { Sheet, SheetRow } from '../render/result';
import paschTaunts from '../../content/taunts/pasch.json' with { type: 'json' };
import { LAZY_SCREEN, taunt } from '../taunts';
import { PA_UI, paStichNote } from '../../content/texts/pasch-say';
import { paRules } from './logic';
import { sign } from '../sign';

// Pasch-Töpfe für Blatt, Zeremonie und Effekte: kommen mit dem Pasch-Stück, nicht ins Einstiegsstück
Object.assign(LAZY_SCREEN, paschTaunts.screen);

/** Bis zu dieser Länge passt „Name gewinnt!“ auch bei 360 px in eine Zeile (wie bei Schnautz) */
const TITLE_NAME_MAX = 10;

type Stich = Extract<LogEntry, { k: 'pastich' }>;

/** Die Runden Stechen dieser Partie (nach dem letzten `game`, vor dem letzten `paend`), älteste zuerst. Dazwischen
 * stehen die Würfe der Stechenden (paroll mit `s`) und Chat, deshalb zählt jedes `pastich` im Abschnitt. */
export function paStiche(v: View): Stich[] {
  let end = v.log.length - 1;
  while (end >= 0 && v.log[end].k !== 'paend') end--;
  const out: Stich[] = [];
  for (let i = end - 1; i >= 0; i--) {
    const e = v.log[i];
    if (e.k === 'game' || e.k === 'paend') break;
    if (e.k === 'pastich') out.unshift(e);
  }
  return out;
}

const dsum = (d: unknown): number => (Array.isArray(d) ? d.reduce((a: number, b) => a + num(b), 0) : 0);

/** Satz unter der Siegerzeile: Gleichstand und wie das Stechen ausging */
function stichNote(v: View, stiche: Stich[], win: string, total: number): string {
  const last = stiche.at(-1)?.d ?? {};
  const mine = win === App.me;
  const others = Object.keys(last)
    .filter((id) => id !== win)
    .map((id) => String(dsum(last[id])));
  return paStichNote(stiche.length, esc(nameOf(v, win)), mine, total, dsum(last[win]), listJoin(others));
}

/** Endstand mit Punkten je Platz, Krone beim Sieger. `null` außerhalb des Partieendes. */
export function paSheet(v: View): Sheet | null {
  const P = v.pa;
  if (v.phase !== 'over' || !P) return null;
  const ids = v.players.map((p) => p.id).filter((id) => P.P[id]);
  const tot = (id: string): number => num(paTotal(P.P[id], num(P.x[id])));
  // Wenigste Punkte gewinnen: Bonus und weitere Pasche schaden, sie stehen dann rot da
  const { low } = paRules(v);
  const ahead = (a: string, b: string): number => (low ? tot(b) - tot(a) : tot(a) - tot(b));
  const plus = `<span class="conseq${low ? '' : ' good'}">`;
  const win = v.winner && ids.includes(v.winner) ? v.winner : null;
  const stiche = paStiche(v);
  const lostStich = new Set(Object.keys(stiche[0]?.d ?? {}).filter((id) => id !== win));
  const place = (id: string): number =>
    num(v.players.find((p) => p.id === id)?.place) || 1 + ids.filter((x) => ahead(x, id) > 0).length;
  const order = [...ids].sort((a, b) => place(a) - place(b) || ahead(b, a));
  const rows = order.map((id): SheetRow => {
    const up = num(paUpper(P.P[id]));
    const bonus = up >= PA_BONUS_AT;
    const x = num(P.x[id]);
    const lost = lostStich.has(id);
    return {
      id,
      place: place(id),
      name: esc(nameOf(v, id)),
      hat: id === win ? sign('👑') : undefined,
      core: [
        bonus ? `${plus}Bonus +${PA_BONUS}</span>` : PA_UI.upOf(up, PA_BONUS_AT),
        x ? `${plus}${PA_UI.yachts} +${x}</span>` : '',
        lost ? PA_UI.stichLost : '',
      ]
        .filter(Boolean)
        .join(' · '),
      // Kurz: nur was zählt, Bonus und Zusatzbonus, ohne beides bleibt die Zeile leer
      short: [bonus ? `Bonus` : '', x ? `+${x}` : '', lost ? PA_UI.stich : ''].filter(Boolean).join(' · '),
      val: String(tot(id)),
      tone: id === win ? 'win' : undefined,
    };
  });
  const name = win ? nameOf(v, win) : '';
  const title = !win
    ? PA_UI.tie
    : win === App.me
      ? PA_UI.winMe
      : name.length <= TITLE_NAME_MAX
        ? PA_UI.wins(esc(name))
        : PA_UI.decided;
  const seed = `pa${v.games}`;
  return {
    icon: sign(win ? '👑' : '🤝'),
    title,
    lead: '',
    key: win,
    keyNote: win && stiche.length ? stichNote(v, stiche, win, tot(win)) : undefined,
    taunt: !win
      ? null
      : win === App.me
        ? { text: taunt('paWinSelf', null, seed), good: true }
        : { text: taunt('paWinOther', { name }, seed), good: false },
    bets: '',
    rows,
    next: 'game',
    cls: 'pasheet',
  };
}
