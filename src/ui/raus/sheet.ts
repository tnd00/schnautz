/* Rausschmiss: Ergebnisblatt für renderSheet (src/ui/render/result.ts), nur am Ende der Partie, Runden gibt es keine */
import { raDaheim, raStand } from '../../game/raus';
import type { View } from '../../game/types';
import { RA_SHEET, RA_UI } from '../../content/texts/raus-say';
import { App } from '../app';
import { esc, num } from '../dom';
import { nameOf, pById } from '../helpers';
import { type Sheet, type SheetRow, winHead } from '../render/result';
import { sign } from '../sign';
import { taunt } from '../taunts';
import { raOfView } from './table';

export function raSheet(v: View): Sheet | null {
  const S = raOfView(v);
  if (!S || v.phase !== 'over') return null;
  const stand = Object.fromEntries(S.ids.map((id) => [id, raStand(S, id)]));
  const place = (id: string): number => 1 + S.ids.filter((x) => stand[x] > stand[id]).length;
  const nm = (id: string): string => esc(nameOf(v, id));
  const end = v.log.filter((e) => e.k === 'raend').at(-1);
  const lose = end?.k === 'raend' && end.last && end.last in stand ? end.last : null;
  const win = v.winner && v.winner in stand ? v.winner : null;
  const rows = v.players
    .map((p) => p.id)
    .filter((id) => id in stand)
    .sort((a, b) => place(a) - place(b))
    .map((id): SheetRow => {
      const core = RA_UI.homes(raDaheim(S, id), S.P[id].length);
      return {
        ...{ id, place: place(id), name: nm(id), core, short: `${raDaheim(S, id)}/${S.P[id].length}` },
        hat: id === lose ? sign('🛋️', RA_UI.loser) : id === win ? sign('👑') : undefined,
        tone: id === lose ? 'lose' : id === win ? 'win' : undefined,
      };
    });
  const seed = `ra${v.games}|${S.t}`;
  const times = num(pById(v, lose ?? '')?.stats?.raus?.lost);
  const name = lose ? nameOf(v, lose) : '';
  const pot = lose === App.me ? 'raLoserSelf' : times >= 2 ? 'raLoserAgain' : 'raLoserOther';
  return {
    ...{ bets: '', rows, cls: 'rasheet' },
    ...winHead(v, win, lose ? RA_SHEET.loser(esc(name), lose === App.me) : ''),
    taunt:
      win === App.me
        ? { text: taunt('raWinSelf', null, seed), good: true }
        : lose
          ? { text: taunt(pot, { name, n: times }, seed), good: false }
          : win
            ? { text: taunt('raWinOther', { name: nameOf(v, win) }, seed), good: false }
            : null,
    next: 'game',
  };
}
