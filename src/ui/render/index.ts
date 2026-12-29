import { loadPics, pics } from '../pics';
import { App } from '../app';
import { loadGuard } from '../open';
import { $, $opt } from '../dom';
import { labelNet, setWait, showScreen } from '../screens';
import { rememberGame } from '../start';
import { renderBetModal } from './bets';
import { renderEmotes } from './emotes';
import { renderLegend } from '../legend';
import { renderLog } from './log';
import { clearSwapGrid } from './shithead';
import { renderTurnNote } from './turnnote';
import { markTosses } from '../toss';
import { fitDesktop } from '../fit';
import { realignFeedback } from '../feedback';
import { GAME_NAME, GAMES } from '../../game/games';
import { successorOf } from '../../game/seats';
import { renderResult } from './result';
import { renderTable } from '../table/index';
import { UI_TEXT } from '../../content/texts/ui-sheets';
import { specFor } from '../table/spec';
import { peelChosen } from '../peel';
import { loadGame, lobbyUI } from '../game-ui';
import { checkWeb } from '../update';
import { CORE_TEXT } from '../../content/texts/ui-core';

const LOBBY_AGAIN_MS = 3000;
let lobbyWait = false;
let lobbyFail = false;
/**
 * Das Stück der Lobby fehlt noch. Der neue Stand gilt trotzdem schon, sonst liefe am alten Tisch das Partieende weiter:
 * Nur das Zeichnen wartet, solange zeigt der Wartebildschirm, was lädt oder dass es am Netz hängt.
 */
function lobbyLater(): void {
  showScreen('wait');
  if (lobbyFail) setWait(CORE_TEXT.loadFail, CORE_TEXT.loadFailSub);
  else setWait(CORE_TEXT.loading(CORE_TEXT.lobby));
  if (lobbyWait) return;
  lobbyWait = true;
  const again = (): void => {
    lobbyWait = false;
    render();
  };
  loadGame('lobby').then(
    () => {
      lobbyFail = false;
      again();
    },
    () => {
      lobbyFail = true;
      checkWeb();
      if (App.view?.phase === 'lobby') setWait(CORE_TEXT.loadFail, CORE_TEXT.loadFailSub);
      setTimeout(again, LOBBY_AGAIN_MS);
    },
  );
}

/** Zeichnet alles neu, was zur aktuellen Ansicht gehört. */
export function render(): void {
  const v = App.view;
  if (!v) return;
  // Bilder der Kosmetik (Wurfdinge, Emotes, Avatare) laden mit dem ersten Zeichnen nach, dann einmal neu
  if (!pics()) void loadPics(render);
  $('#netcode').textContent = App.code;
  labelNet();
  $('#menu-lobby').hidden = !(App.role === 'host' && v.phase !== 'lobby');
  // W27: Aufgelöst wird nur ohne Nachfolger, sonst übernimmt jemand den Tisch
  $('#menu-leave').textContent = App.role === 'host' && !successorOf(v) ? UI_TEXT.menu.close : UI_TEXT.menu.leave;
  // Offener Tisch (2.16): statt des Chatfelds nur Kurzsprüche
  const open = !!v.rules.open;
  $('#chatin').hidden = open;
  $('#chatform [type="submit"]').hidden = open;
  $('#chatquick').hidden = !open;
  // Filter für Blockierte und Kurzsprüche kommen mit dem Stück
  if (open) void loadGuard();
  const spec = specFor(v);
  if (v.phase === 'lobby') {
    const L = lobbyUI();
    if (L) {
      showScreen('lobby');
      L.renderLobby(v);
    } else lobbyLater();
  } else {
    // Von der Lobby an den Tisch: Der gewählte Spiel-Sticker zieht sich ab, solange die Lobby noch zu sehen ist
    if (!$('#scr-lobby').hidden) peelChosen();
    showScreen('game');
    rememberGame(v.game);
    const tbl = $('#table');
    tbl.dataset.game = v.game;
    // Platz für die Leiste der Gegner-Uhr in allen Kacheln, sobald ein anderer Mensch eine Uhr bekommen kann
    tbl.toggleAttribute('data-clock', v.rules.turnSecs > 0 && v.players.some((p) => !p.bot && p.id !== App.me));
    tbl.classList.toggle('swap', v.game === 'shithead' && v.phase === 'swap');
    // Das Raster der Shithead-Tauschrunde gehört nur dorthin, sonst bliebe das Karussell aus
    if (v.game !== 'shithead') clearSwapGrid();
    renderTable(v);
  }
  const brand = $('#brand-name');
  brand.textContent = GAME_NAME[v.game];
  brand.parentElement!.style.setProperty('--nl', String(GAME_NAME[v.game].length));
  $('#brand-badge').hidden = !spec.badge;
  // Spielfarbe --g für den Sticker-Look am Tisch, auch für Fenster und Ergebnisblatt über dem Tisch
  GAMES.forEach((g) => document.body.classList.toggle(`g-${g}`, v.phase !== 'lobby' && g === v.game));
  if (v.phase !== 'lobby') {
    renderLegend(v);
    renderEmotes();
  }
  renderTurnNote();
  // Offenes Tipp-Fenster mitziehen oder schließen, wenn Tippen nicht mehr geht
  if ($opt('#modal .paper.bets')) renderBetModal(v);
  renderLog(v);
  renderResult(v, spec.sheet(v));
  // Beim Ansehen des Tisches nach einer Runde wird nur in der Übersicht reagiert
  document.body.classList.toggle('peeking', App.peek && (v.phase === 'end' || v.phase === 'over'));
  // Das Ergebnisfenster hat ein eigenes Reaktionsfenster
  if (v.phase !== 'lobby') renderEmotes();
  // Würfe kleben an Kacheln und Ergebniszeilen, nach dem Zeichnen wieder anhängen
  markTosses();
  fitDesktop();
  // Meldungen und Hinweise folgen dem neuen Bild, so wie die Uhren an den Plätzen
  realignFeedback();
}
