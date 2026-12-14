/* Zeichen vor dem Namen: Krone der letzten Partie oder des Cabo-Königs, amtierender Shithead oder Durak und KI. Am Handy teilen sie sich ein Feld. */
import type { GameKind, Player, View } from '../../game/types';
import { App } from '../app';
import { esc, num } from '../dom';
import { LOSER_MARK, LOSER_NAME, reignOf, unreachable } from '../../game/games';
import { MARKS } from '../../content/texts/ui-docs';

/** Krone der Wertung als Zeichen in Tinte (currentColor, im Dunkeln hell), kein buntes Emoji (KW1, Wahl des Users) */
const CROWN =
  '<svg class="crown" viewBox="0 0 24 20" aria-hidden="true"><path fill="currentColor" d="M2 5l5.5 5L12 1l4.5 9L22 5l-2.5 12h-15zM4.5 18.5h15V20h-15z"/></svg>';

export function reignHTML(v: View, id: string): string {
  const rg = reignOf(v);
  const mark = LOSER_MARK[v.game];
  // Am Partieende trägt das Etikett dasselbe Zeichen („💩 Shithead“, „👑 Cabo-König“), dann kein zweiter Aufkleber
  if (v.phase === 'over' && labeled(v, id)) return '';
  if (mark && rg?.lose === id && App.zerHide !== id)
    return `<span class="reign" title="${MARKS.reigning(LOSER_NAME[v.game])}">${mark}</span>`;
  // Bei Cabo ist der neue König bis zur Enthüllung noch geheim
  if (rg?.win === id && App.zerHide !== id)
    return `<span class="reign" role="img" aria-label="${crownTitle(v.game)}" title="${crownTitle(v.game)}">${CROWN}</span>`;
  return '';
}

/** Steht am Partieende im Etikett der Titel samt Zeichen? Verlierer bei Shithead und Durak, König bei Cabo. */
function labeled(v: View, id: string): boolean {
  switch (v.game) {
    case 'shithead':
      return v.sh?.shithead === id;
    case 'durak':
      return v.dk?.durak === id;
    case 'cabo':
      return v.winner === id;
    case 'schnautz':
    case 'pasch':
      return false;
    default:
      return unreachable(v.game);
  }
}

/** Wofür die Krone steht: Bei Cabo ist es ein Titel, der bleibt, bis jemand anderes gewinnt. */
export function crownTitle(game: GameKind): string {
  switch (game) {
    case 'cabo':
      return MARKS.caboKing;
    case 'shithead':
    case 'durak':
    case 'schnautz':
    case 'pasch':
      return MARKS.lastWin;
    default:
      return unreachable(game);
  }
}

/** Wie oft jemand in diesem Spiel schon Verlierer war (Shithead oder Durak). Schnautz und Cabo kennen keinen Titel. */
export function loserCount(game: GameKind, p: Pick<Player, 'shc' | 'dkc'>): number {
  switch (game) {
    case 'shithead':
      return num(p.shc);
    case 'durak':
      return num(p.dkc);
    case 'schnautz':
    case 'cabo':
    case 'pasch':
      return 0;
    default:
      return unreachable(game);
  }
}

/** Wie oft jemand schon Durak war. Das Mal der gerade beendeten Partie zählt erst nach der Enthüllung. */
export function dkcHTML(p: Pick<Player, 'dkc' | 'id'>): string {
  const n = num(p.dkc) - (App.zerHide === p.id ? 1 : 0);
  return n > 0 ? `<span class="shc" title="${MARKS.dkc}">${LOSER_MARK.durak} ${n}</span>` : '';
}

/** KI-Zeichen als kleines Quadrat, so groß wie Krone oder 💩. */
const BOT_SQ = `<i class="botb sq" title="${MARKS.botTitle}">${MARKS.bot}</i>`;

/**
 * Alle Zeichen eines Gegners in einem Feld vor dem Namen. Sind es zwei, wechseln sie sich am Handy ab,
 * damit der Name nicht abgeschnitten wird. Am Desktop stehen sie nebeneinander.
 */
export function marksHTML(v: View, p: Player): string {
  const items = [reignHTML(v, p.id), p.bot ? BOT_SQ : ''].filter(Boolean);
  if (!items.length) return '';
  return `<span class="marks${items.length > 1 ? ' two' : ''}">${items.join('')}</span>`;
}

/** Ziel für Würfe: Ein Tipp auf Kachel oder Ergebniszeile öffnet die kleine Wurfleiste. */
export function aimAttrs(p: Player | null | undefined, row = false): string {
  const v = App.view;
  if (!p || !v || p.id === App.me || !v.players.some((q) => q.id === App.me)) return '';
  const name = esc(p.name);
  // Als Zeile heißt der Knopf wie sein sichtbarer Text (WCAG 2.5.3), was er tut, sagt die Beschreibung
  return ` data-act="aim"${row ? ` role="button" tabindex="0" aria-description="${MARKS.aim(name)}"` : ` title="${MARKS.aim(name)}"`}`;
}
