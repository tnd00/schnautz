/* Einstiegspunkt: Schriften, Styles, Ereignisse und Startbildschirm. */
import '@fontsource-variable/fraunces/opsz.css';
import '@fontsource-variable/fraunces/opsz-italic.css';
import '@fontsource-variable/bricolage-grotesque/opsz.css';
// Weiche Fraunces (SOFT) unter eigenem Namen, nur für den Rahmen
import './styles/fraunces-soft.css';
import './styles/index.css';

import { act } from './game/actions';
import { botDecide } from './bots/index';
import { viewFor } from './game/view';
import { BOTS } from './net/pace';
import { G } from './net/guest';
import { H, hostCommit, initHostTabs, statsLoading } from './net/host';
import { peerLoading } from './net/peerlib';
import { gameLoading } from './ui/game-ui';
import { tauntsLoading } from './content/taunt-pots';
import { picsLoading } from './ui/pics';
import { landLoading } from './ui/toss';
import { symbolsLoading } from './ui/symbols';
import { signPicsLoading } from './ui/sign';
import { legendLoading } from './ui/legend';
import { loadIce } from './net/ice';
import { cleanCode } from './net/ids';
import { isApp } from './ui/native';
import { App } from './ui/app';
import { freeAnimations } from './ui/animations';
import { applyView } from './ui/apply';
import { $ } from './ui/dom';
import { initEvents, resumeBack } from './ui/events';
import { lazyQuiet } from './ui/lazy';
import { showScreen } from './ui/screens';
import { SEQ } from './ui/shithead/sequence';
import { renderSoundBtn } from './ui/sound';
import { initStart } from './ui/start';
import {
  heldMissing,
  hostMissing,
  initBackMark,
  initUpdateCheck,
  reloadApp,
  showUpdate,
  takeBackMark,
  updateText,
} from './ui/update';
import { LS, SS } from './ui/storage';
import { initDevLog } from './ui/devlog';
import { bootStart, cssReady } from './ui/loading';
import { applyLook, lookLoading, setCosmLook } from './ui/look';
import { applyCalm } from './ui/prefs';
import './ui/dialog'; // Fenster: Rolle, Fokus und Rückweg, richtet sich beim Laden selbst ein

declare global {
  interface Window {
    /** Zugriff für die Ende-zu-Ende-Tests. */
    __schnautz?: {
      App: typeof App;
      H: typeof H;
      G: typeof G;
      SEQ: typeof SEQ;
      applyView: typeof applyView;
      hostCommit: typeof hostCommit;
      act: typeof act;
      BOTS: typeof BOTS;
      botDecide: typeof botDecide;
      viewFor: typeof viewFor;
    };
  }
}

// Zuerst, damit auch Fehler beim Start im Dev-Menü landen
initDevLog();
freeAnimations();
// Look, Thema und Ruhig an html, bevor irgendetwas gezeichnet wird
applyLook();
applyCalm();
// Nur beim Entwickeln: Kosmetik wie aus der App, etwa ?kosm=gold,holo (leer heißt Standard)
if (import.meta.env.DEV) {
  const k = new URLSearchParams(location.search).get('kosm')?.split(',');
  if (k) setCosmLook(`design.${k[0] || 'sticker'}`, `karten.${k[1] || 'vinyl'}`);
}

/*
 * Ein nachgeladenes Stück fehlt, meist weil inzwischen eine neue Version online ist und die alten Dateien weg sind.
 * Einmal neu laden (es geht danach an den Tisch zurück), beim zweiten Mal binnen einer Minute nur den Hinweis zeigen.
 */
window.addEventListener('vite:preloadError', (e) => {
  // Nur stilles Vorladen von Regeln oder Updates: nichts tun, beim Öffnen wird neu versucht (src/ui/lazy.ts). Das
  // Legacy- und das dunkle Design melden ihren Fehler selbst und bleiben beim alten Stand (src/ui/look.ts), das
  // Spiel-Log schweigt (src/net/host.ts), PeerJS lädt beim Tisch aufmachen oder Beitreten neu (src/net/peerlib.ts),
  // die Spruchtöpfe beim nächsten Spruch (src/content/taunt-pots.ts), die Symbole beim nächsten Bild (src/ui/symbols.ts),
  // Bilder der Kosmetik nach 30 s (src/ui/pics.ts), Landungen der Wurfdinge beim nächsten Wurf (src/ui/toss.ts)
  if (
    lazyQuiet() ||
    lookLoading() ||
    statsLoading() ||
    peerLoading() ||
    gameLoading() ||
    tauntsLoading() ||
    symbolsLoading() ||
    signPicsLoading() ||
    legendLoading() ||
    picsLoading() ||
    landLoading()
  )
    return;
  // In der App liegt alles im Bündel, umgeschaltet wird nur auf ihr Wort (W102). Ein Gast lädt nicht mitten in der Partie
  // neu, wer das Stück wollte, kommt ohne aus
  if (isApp() || heldMissing()) return;
  const again = (): boolean => Date.now() - SS.get<number>('preloadAt', 0) < 60_000;
  const reload = (): void => {
    if (again()) return showUpdate(updateText(), true);
    SS.set('preloadAt', Date.now());
    reloadApp();
  };
  // Der Gastgeber trägt den Tisch: In der Partie lädt er nur neu, wenn der Server wirklich einen anderen Stand hat
  if (hostMissing(reload)) return;
  if (!again()) e.preventDefault();
  reload();
});

// Das Haupt-CSS lädt ohne zu blockieren, gezeichnet und vermessen wird erst mit ihm (src/ui/loading.ts). Kein
// await auf oberster Ebene, das zerlegt das Einstiegsstück in viele kleine
void cssReady().then(() => {
  initEvents();
  // TURN-Zugang im Hintergrund holen, bevor jemand einen Tisch aufmacht oder beitritt
  loadIce();
  initHostTabs();
  initBackMark();
  renderSoundBtn();
  initStart();
  showScreen('start');
  initUpdateCheck();
  // Nach dem Neuladen am Tisch (auch wegen einer neuen Version) ohne Tippen zurück
  const back = takeBackMark();
  const booted = () => {
    bootStart();
    // Die Swift-Hülle steuert über die Brücke, sobald der erste Bildschirm feststeht (src/native/bridge.ts)
    if (isApp()) void import('./native/bridge').then((b) => b.initBridge());
  };
  if (back) void resumeBack(back).finally(booted);
  else booted();
  if (cleanCode(location.hash.slice(1)) && LS.get('name', '')) $('#btn-join').focus();
  // Ein zweiter Einladungslink im offenen Tab ändert nur den Hash, die Startseite übernimmt den neuen Code
  addEventListener('hashchange', () => !$('#scr-start').hidden && initStart());
  // Zugang für die Ende-zu-Ende-Tests, nur beim Entwickeln oder mit lokalem PeerServer (Testparameter)
  if (import.meta.env.DEV || new URLSearchParams(location.search).has('peerhost')) {
    window.__schnautz = { App, H, G, SEQ, applyView, hostCommit, act, BOTS, botDecide, viewFor };
    // In den Tests läuft die Wache an jedem Tisch mit (closeAll in helpers.ts), in der App startet sie die Brücke
    void import('./native/klemmt').then((k) => k.wache(() => undefined));
  }
});
