/*
 * Rommé: Ergebnisblatt für renderSheet (src/ui/render/result.ts), nach jeder Runde und am Ende der Partie. Alles steht in
 * `v.ro`, ein eigenes Ergebnis (`v.result`) gibt es nicht. Oben steht nach einer Runde, wer ausgemacht hat, am Ende der
 * Packesel.
 */
import { LOSER_MARK, LOSER_NAME } from '../../game/games';
import type { View } from '../../game/types';
import { RO_SHEET, RO_UI } from '../../content/texts/romme-say';
import { App } from '../app';
import { esc, num } from '../dom';
import { nameOf } from '../helpers';
import type { Sheet, SheetRow } from '../render/result';
import { sign } from '../sign';
import { taunt } from '../taunts';
import { bollen } from './logic';

const mark = (): string => sign(LOSER_MARK.romme, LOSER_NAME.romme);

export function roSheet(v: View): Sheet | null {
  const S = v.ro;
  if (!S?.res || (v.phase !== 'over' && v.phase !== 'end')) return null;
  const { res, sum } = S;
  const nm = (id: string): string => esc(nameOf(v, id));
  const ids = v.players.map((p) => p.id).filter((id) => id in sum);
  const many = v.rules.ro.rounds > 1;
  const over = v.phase === 'over';
  // Der Eintrag am Ende nennt beide, bei geteiltem Platz fehlt er
  const end = over ? v.log.filter((e) => e.k === 'roend').pop() : undefined;
  const lose = end?.p && end.p in sum ? end.p : null;
  const win = over && v.winner && v.winner in sum ? v.winner : null;
  const place = (id: string): number => 1 + ids.filter((x) => num(sum[x]) < num(sum[id])).length;
  const by = res.by && res.by in sum ? res.by : null;
  /** Eselsbollen stehen auch in der Kurzform, sonst fehlten sie bei langen Namen */
  const dung = (id: string): string => (bollen(v, id) ? ` · ${RO_UI.bollen(bollen(v, id))}` : '');
  const rows = [...ids]
    .sort((a, b) => num(sum[a]) - num(sum[b]))
    .map((id): SheetRow => ({
      id,
      place: over || many ? place(id) : null,
      name: nm(id),
      hat: id === lose ? mark() : id === win ? sign('👑') : undefined,
      core: RO_SHEET.core(num(res.pts[id]), num(sum[id]), many) + dung(id),
      short: RO_SHEET.short(num(sum[id])) + dung(id),
      tone: id === lose ? 'lose' : id === win || (!over && id === by) ? 'win' : undefined,
    }));
  const seed = `ro${v.games}|${S.r}`;
  if (!over) {
    const mine = by === App.me;
    const pot = `ro${res.hand ? 'Hand' : 'Out'}`;
    return {
      icon: sign('🏆'),
      title: RO_SHEET.out(by && nm(by), mine, !!res.hand),
      lead: RO_SHEET.next(Math.max(1, v.rules.ro.rounds - S.r)),
      key: by,
      taunt: by
        ? {
            text: mine ? taunt(`${pot}Self`, null, seed) : taunt(`${pot}Other`, { name: nameOf(v, by) }, seed),
            good: mine,
          }
        : null,
      bets: '',
      rows,
      next: 'round',
      cls: 'rosheet',
    };
  }
  const times = num(v.players.find((p) => p.id === lose)?.stats?.romme?.lost);
  const name = lose ? nameOf(v, lose) : '';
  const pot = lose === App.me ? 'roLoserSelf' : times >= 2 ? 'roLoserAgain' : 'roLoserOther';
  return {
    icon: lose === App.me ? mark() : lose ? sign('🏆') : sign('🤝'),
    title: lose ? RO_SHEET.loser(esc(name), lose === App.me) : RO_SHEET.tied,
    lead: win ? RO_SHEET.wins(nm(win), win === App.me, num(sum[win])) : RO_SHEET.tie,
    key: lose,
    taunt:
      win === App.me
        ? { text: taunt('roWinSelf', null, seed), good: true }
        : lose
          ? { text: taunt(pot, { name, n: times }, seed), good: false }
          : win
            ? { text: taunt('roWinOther', { name: nameOf(v, win) }, seed), good: false }
            : null,
    bets: '',
    rows,
    next: 'game',
    cls: 'rosheet',
  };
}
