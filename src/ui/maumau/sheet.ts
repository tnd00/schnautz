/*
 * Mau-Mau: Ergebnisblatt für renderSheet (src/ui/render/result.ts), nach jeder Runde und am Ende der Partie. Alles steht
 * in `v.mm`, ein eigenes Ergebnis (`v.result`) gibt es nicht. Oben steht nach einer Runde, wer fertig war, am Ende der
 * Hamster.
 */
import { LOSER_MARK, LOSER_NAME } from '../../game/games';
import { mmRules } from '../../game/maumau';
import type { View } from '../../game/types';
import { MM_SHEET } from '../../content/texts/maumau-say';
import { App } from '../app';
import { esc, num } from '../dom';
import { nameOf, pById } from '../helpers';
import type { Sheet, SheetRow } from '../render/result';
import { sign } from '../sign';
import { taunt } from '../taunts';

const mark = (): string => sign(LOSER_MARK.maumau, LOSER_NAME.maumau);

export function mmSheet(v: View): Sheet | null {
  const S = v.mm;
  if (!S?.res || (v.phase !== 'over' && v.phase !== 'end')) return null;
  const { res, sum } = S;
  const nm = (id: string): string => esc(nameOf(v, id));
  const ids = v.players.map((p) => p.id).filter((id) => id in sum);
  const rounds = mmRules(v).rounds;
  const over = v.phase === 'over';
  // Der Eintrag am Ende nennt beide, bei geteiltem Platz fehlt er
  const end = over ? v.log.filter((e) => e.k === 'mmend').pop() : undefined;
  const lose = end?.k === 'mmend' && end.p && end.p in sum ? end.p : null;
  const win = over && v.winner && v.winner in sum ? v.winner : null;
  // Am Ende gilt der Platz des Gastgebers: Bei einer Runde trennt auch die Zahl der Karten
  const place = (id: string): number =>
    (over && num(pById(v, id)?.place)) || 1 + ids.filter((x) => num(sum[x]) < num(sum[id])).length;
  const by = res.by && res.by in sum ? res.by : null;
  const rows = [...ids]
    .sort((a, b) => place(a) - place(b))
    .map((id): SheetRow => ({
      id,
      place: place(id),
      name: nm(id),
      hat: id === lose ? mark() : id === win ? sign('👑') : undefined,
      core: MM_SHEET.core(num(res.pts[id]), num(sum[id]), rounds > 1),
      short: MM_SHEET.short(num(sum[id])),
      tone: id === lose ? 'lose' : id === win || (!over && id === by) ? 'win' : undefined,
    }));
  const seed = `mm${v.games}|${S.r}`;
  const shared = { bets: '', rows, cls: 'mmsheet' };
  if (!over) {
    const mine = by === App.me;
    const out = v.log.filter((e) => e.k === 'mmout').pop();
    const pot = out?.k === 'mmout' && out.p === by && out.jack ? 'mmOutJack' : 'mmOut';
    return {
      ...shared,
      icon: by ? sign('🏆') : sign('🤝'),
      title: MM_SHEET.out(by && nm(by), mine),
      lead: MM_SHEET.next(Math.max(1, rounds - S.r)),
      key: by,
      taunt: by
        ? {
            text: mine ? taunt(`${pot}Self`, null, seed) : taunt(`${pot}Other`, { name: nameOf(v, by) }, seed),
            good: mine,
          }
        : null,
      next: 'round',
    };
  }
  const times = num(pById(v, lose ?? '')?.stats?.maumau?.lost);
  const name = lose ? nameOf(v, lose) : '';
  const pot = lose === App.me ? 'mmLoserSelf' : times >= 2 ? 'mmLoserAgain' : 'mmLoserOther';
  return {
    ...shared,
    icon: lose === App.me ? mark() : lose ? sign('🏆') : sign('🤝'),
    title: lose ? MM_SHEET.loser(esc(name), lose === App.me) : MM_SHEET.tied,
    lead: win ? MM_SHEET.wins(nm(win), win === App.me, num(sum[win])) : MM_SHEET.tie,
    key: lose,
    taunt:
      win === App.me
        ? { text: taunt('mmWinSelf', null, seed), good: true }
        : lose
          ? { text: taunt(pot, { name, n: times }, seed), good: false }
          : win
            ? { text: taunt('mmWinOther', { name: nameOf(v, win) }, seed), good: false }
            : null,
    next: 'game',
  };
}
