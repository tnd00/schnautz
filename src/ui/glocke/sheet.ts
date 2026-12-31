/* Klingelstreich: Ergebnisblatt für renderSheet (src/ui/render/result.ts), nur am Ende der Partie, Runden gibt es keine */
import { GL_BRAKE, glPlaces } from '../../game/glocke';
import type { View } from '../../game/types';
import { GL_SHEET, GL_UI } from '../../content/texts/glocke-say';
import { App } from '../app';
import { esc, num } from '../dom';
import { nameOf, pById } from '../helpers';
import { type Sheet, type SheetRow, winHead } from '../render/result';
import { sign } from '../sign';
import { taunt } from '../taunts';
import { cardsOf, endOf, glOf, isOut } from './logic';

const mark = (): string => sign('🚪', GL_UI.loser);

export function glSheet(v: View): Sheet | null {
  const S = glOf(v);
  if (!S || v.phase !== 'over') return null;
  const place = glPlaces(S);
  const ids = v.players.map((p) => p.id).filter((id) => id in place);
  const nm = (id: string): string => esc(nameOf(v, id));
  const end = endOf(v);
  const lose = end?.p && end.p in place ? end.p : null;
  const win = v.winner && v.winner in place ? v.winner : null;
  const rows = [...ids]
    .sort((a, b) => place[a] - place[b])
    .map((id): SheetRow => ({
      id,
      place: place[id],
      name: nm(id),
      hat: id === lose ? mark() : id === win ? sign('👑') : undefined,
      core: isOut(v, id) ? GL_SHEET.out : GL_SHEET.core(cardsOf(v, id)),
      short: isOut(v, id) ? GL_SHEET.out : GL_SHEET.short(cardsOf(v, id)),
      tone: id === lose ? 'lose' : id === win ? 'win' : undefined,
    }));
  const seed = `gl${v.games}|${S.t}`;
  const times = num(pById(v, lose ?? '')?.stats?.glocke?.lost);
  const name = lose ? nameOf(v, lose) : '';
  const pot = lose === App.me ? 'glLoserSelf' : times >= 2 ? 'glLoserAgain' : 'glLoserOther';
  const head = winHead(v, win, lose ? GL_SHEET.loser(esc(name), lose === App.me) : '');
  const why = S.cnt >= GL_BRAKE ? GL_SHEET.why(S.cnt) : '';
  return {
    ...{ bets: '', rows, cls: 'glsheet' },
    ...head,
    lead: [why, head.lead].filter(Boolean).join(' '),
    taunt:
      win === App.me
        ? { text: taunt('glWinSelf', null, seed), good: true }
        : lose
          ? { text: taunt(pot, { name, n: times }, seed), good: false }
          : win
            ? { text: taunt('glWinOther', { name: nameOf(v, win) }, seed), good: false }
            : null,
    next: 'game',
  };
}
