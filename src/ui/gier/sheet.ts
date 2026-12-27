/*
 * Gier: Ergebnisblatt für renderSheet (src/ui/render/result.ts), kurz nach jeder Runde und am Ende der Partie. Alles
 * steht in `v.gi`, ein eigenes Ergebnis (`v.result`) gibt es nicht. Nach einer Runde ohne Spruch, die Runden sind kurz.
 */
import { giOf, giRules } from '../../game/gier';
import { GI_BRAKE } from '../../game/gier-karten';
import type { GiLog } from '../../game/gier-typen';
import type { View } from '../../game/types';
import { GI_LINE, GI_SAY, GI_SHEET, GI_UI } from '../../content/texts/gier-say';
import { App } from '../app';
import { esc, num } from '../dom';
import { nameOf, pById } from '../helpers';
import type { Sheet, SheetRow } from '../render/result';
import { sign } from '../sign';
import { taunt } from '../taunts';
import { GI } from './logic';

const mark = (): string => sign('🍪', GI_UI.loser);

/** Der Eintrag am Partieende: `p` hat die wenigsten Punkte, `w` gewinnt, bei geteiltem Platz fehlt er */
export function endOf(v: View): Extract<GiLog, { k: 'giend' }> | undefined {
  const all = v.log as unknown as GiLog[];
  return v.phase === 'over' ? (all.filter((e) => e.k === 'giend').pop() as Extract<GiLog, { k: 'giend' }>) : undefined;
}

/** Unter dem Titel nach einer Runde: Was der Person vorn noch fehlt */
function lead(v: View, sum: Readonly<Record<string, number>>): string {
  const { goal } = giRules(v);
  const max = Math.max(...Object.values(sum).map(num));
  const first = Object.keys(sum).filter((id) => num(sum[id]) === max);
  if (max >= goal) return GI_SAY.tied;
  if (first.length > 1) return GI_SHEET.tight;
  return GI_SHEET.need(first[0] === App.me ? null : esc(nameOf(v, first[0])), goal - max);
}

export function giSheet(v: View): Sheet | null {
  const S = giOf(v);
  if (!S?.res || GI.show || (v.phase !== 'over' && v.phase !== 'end')) return null;
  const { res, sum } = S;
  const nm = (id: string): string => esc(nameOf(v, id));
  const ids = v.players.map((p) => p.id).filter((id) => id in sum);
  const over = v.phase === 'over';
  const end = endOf(v);
  const lose = end?.p && end.p in sum ? end.p : null;
  const win = over && v.winner && v.winner in sum ? v.winner : null;
  const place = (id: string): number => 1 + ids.filter((x) => num(sum[x]) > num(sum[id])).length;
  const all = res.all && res.all in sum ? res.all : null;
  const rows = [...ids]
    .sort((a, b) => place(a) - place(b))
    .map((id): SheetRow => ({
      id,
      place: place(id),
      name: nm(id),
      hat: id === lose ? mark() : id === win ? sign('👑') : undefined,
      core: S.P[id]?.s === 'bust' ? GI_SHEET.bust(num(sum[id])) : GI_SHEET.core(num(res.pts[id]), num(sum[id])),
      short: GI_SHEET.short(num(sum[id])),
      tone: id === lose ? 'lose' : id === win || (!over && id === all) ? 'win' : undefined,
    }));
  const shared = { bets: '', rows, cls: 'gisheet' };
  if (!over) {
    const bust = ids.every((id) => S.P[id]?.s === 'bust');
    return {
      ...shared,
      icon: all ? sign('🏆') : '',
      title: all ? GI_SHEET.all(nm(all), all === App.me) : bust ? GI_SHEET.allBust : GI_LINE.roundOver(S.r),
      lead: lead(v, sum),
      key: all,
      taunt: null,
      next: 'round',
    };
  }
  const seed = `gi${v.games}|${S.r}`;
  const stats = pById(v, lose ?? '')?.stats as Record<string, { lost?: number }> | undefined;
  const times = num(stats?.gier?.lost);
  const name = lose ? nameOf(v, lose) : '';
  const pot = lose === App.me ? 'giLoserSelf' : times >= 2 ? 'giLoserAgain' : 'giLoserOther';
  return {
    ...shared,
    icon: lose === App.me ? mark() : win ? sign('🏆') : sign('🤝'),
    title: lose ? GI_SHEET.loser(esc(name), lose === App.me) : GI_SHEET.noLoser,
    lead:
      (S.r >= GI_BRAKE ? `${GI_SAY.brake} ` : '') +
      (win ? GI_SHEET.wins(nm(win), win === App.me, num(sum[win])) : GI_SHEET.tie),
    key: lose,
    taunt:
      win === App.me
        ? { text: taunt('giWinSelf', null, seed), good: true }
        : lose
          ? { text: taunt(pot, { name, n: times }, seed), good: false }
          : win
            ? { text: taunt('giWinOther', { name: nameOf(v, win) }, seed), good: false }
            : null,
    next: 'game',
  };
}
