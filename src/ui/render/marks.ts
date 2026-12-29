/* Zeichen vor dem Namen: Krone der letzten Partie oder des Cabo-Königs, amtierender Shithead oder Durak und KI. Am Handy teilen sie sich ein Feld. */
import type { GameKind, Player, View } from '../../game/types';
import { App } from '../app';
import { esc, num } from '../dom';
import { LOSER_MARK, LOSER_NAME, reignOf, unreachable } from '../../game/games';
import { MARKS } from '../../content/texts/ui-docs';
import { sign } from '../sign';

export function reignHTML(v: View, id: string): string {
  const rg = reignOf(v);
  const mark = LOSER_MARK[v.game];
  // Am Partieende trägt das Etikett dasselbe Zeichen („💩 Shithead“, „👑 Cabo-König“), dann kein zweiter Aufkleber
  // und bis zur Enthüllung gar keiner. Der Stand vor dem letzten Zug (shSeat) behält seinen, sonst verriete er es
  if (v.phase === 'over' && (labeled(v, id) || App.zerHide === id || lateOut(v, id))) return '';
  if (mark && rg?.lose === id)
    return `<span class="reign" title="${MARKS.reigning(LOSER_NAME[v.game])}">${sign(mark, MARKS.reigning(LOSER_NAME[v.game]))}</span>`;
  if (rg?.win === id)
    return `<span class="reign" title="${crownTitle(v.game)}">${sign('👑', crownTitle(v.game))}</span>`;
  return '';
}

/**
 * Shithead und Durak: Wer erst mit dem letzten Zug fertig wurde, bekommt Platz und Krone mit der Enthüllung. Sonst
 * stünde fest, wer übrig bleibt, bevor es aufgedeckt ist.
 */
export function lateOut(v: View, id: string): boolean {
  const F = v.sh?.finished ?? v.dk?.finished ?? [];
  const place = (x: string | undefined): number => num(v.players.find((p) => p.id === x)?.place);
  return !!App.zerHide && v.phase === 'over' && F.includes(id) && place(id) === place(F.at(-1));
}

/** Schocken, Rommé, Mau-Mau, Gier und Klingelstreich: Wer die Partie verloren hat, steht am Ende allein auf dem letzten Platz */
const loserOf = (v: View): string | undefined =>
  v.phase === 'over'
    ? v.players.find(
        (p) => p.place === Object.keys((v.bu ?? v.ra ?? v.gl ?? v.gi ?? v.mm ?? v.ro ?? v.sc)?.P ?? {}).length,
      )?.id
    : undefined;

/** Steht am Partieende im Etikett der Titel samt Zeichen? Verlierer bei Shithead und Durak, König bei Cabo. */
export function labeled(v: View, id: string): boolean {
  switch (v.game) {
    case 'shithead':
      return v.sh?.shithead === id;
    case 'durak':
      return v.dk?.durak === id;
    case 'cabo':
      return v.winner === id;
    case 'schocken':
    case 'romme':
    case 'maumau':
    case 'bunt':
    case 'gier':
    case 'glocke':
    case 'raus':
      return loserOf(v) === id;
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
    case 'schocken':
    case 'romme':
    case 'maumau':
    case 'bunt':
    case 'gier':
    case 'glocke':
    case 'raus':
      return MARKS.lastWin;
    default:
      return unreachable(game);
  }
}

/** Wie oft jemand in diesem Spiel schon den Titel fürs Verlieren trug. Schnautz, Cabo und Pasch kennen keinen. */
export function loserCount(game: GameKind, p: Pick<Player, 'shc' | 'dkc' | 'stats'>): number {
  switch (game) {
    case 'shithead':
      return num(p.shc);
    case 'durak':
      return num(p.dkc);
    case 'schocken':
      return num(p.stats?.schocken?.lost);
    case 'romme':
      return num(p.stats?.romme?.lost);
    case 'maumau':
      return num(p.stats?.maumau?.lost);
    case 'bunt':
      return num(p.stats?.bunt?.lost);
    case 'gier':
      return num(p.stats?.gier?.lost);
    case 'glocke':
      return num(p.stats?.glocke?.lost);
    case 'raus':
      return num(p.stats?.raus?.lost);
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
  return n > 0 ? `<span class="shc" title="${MARKS.dkc}">${sign(LOSER_MARK.durak, LOSER_NAME.durak)} ${n}</span>` : '';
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
