/* Rausschmiss: Ergebnisblatt für renderSheet (src/ui/render/result.ts), nur am Ende der Partie, Runden gibt es keine */
import { RA_BRAKE } from '../../game/constants';
import { raDaheim, raOf, raStand } from '../../game/raus';
import type { View } from '../../game/types';
import { RA_SHEET, RA_UI } from '../../content/texts/raus-say';
import { App } from '../app';
import { esc, num } from '../dom';
import { nameOf, pById } from '../helpers';
import { type Sheet, type SheetRow, winHead } from '../render/result';
import { sign } from '../sign';
import { taunt } from '../taunts';
import { stubenhocker } from './logic';

export function raSheet(v: View): Sheet | null {
  const S = raOf(v);
  if (!S || v.phase !== 'over') return null;
  const stand = Object.fromEntries(S.ids.map((id) => [id, raStand(S, id)]));
  const place = (id: string): number => 1 + S.ids.filter((x) => stand[x] > stand[id]).length;
  const nm = (id: string): string => esc(nameOf(v, id));
  const last = stubenhocker(v);
  const lose = last && last in stand ? last : null;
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
  const head = winHead(v, win, lose ? RA_SHEET.loser(esc(name), lose === App.me) : '');
  const why = S.z >= RA_BRAKE * S.ids.length ? RA_SHEET.why(RA_BRAKE) : '';
  return {
    ...{ bets: '', rows, cls: 'rasheet' },
    ...head,
    lead: [why, head.lead].filter(Boolean).join(' '),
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
