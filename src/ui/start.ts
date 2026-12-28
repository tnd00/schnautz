/*
 * Startbildschirm (Hub, Variante C): Leiste der Spiele nach Kategorie, darunter drei Wege an einen Tisch: offene
 * Tische (Vorschau lädt nach, src/frame/preview.ts), mit Freunden per Code und „Tisch aufmachen“. Name, Fortsetzen und
 * Fehler stehen im Bogen (am PC im weißen Sticker rechts). Kommt jemand über einen Einladungslink (#CODE), wird der
 * Bogen zur Einladung an genau diesen Tisch.
 */
import { CATEGORY_NAME, GAME_INFO, GAME_NAME, isGame, isNewGame } from '../game/games';
import { nameOk } from '../game/names-filter';
import { rj } from '../game/reject';
import { ctxOfView, rejectText } from '../content/texts';
import { START_TEXT } from '../content/texts/ui-core';
import { offeredGames } from './app-games';
import type { GameKind } from '../game/types';
import { APP_VERSION } from '../content/version';
import { cleanCode, cleanName } from '../net/ids';
import { asSavedGuest, asSavedHost, GUEST_RESUME_MS, HOST_RESUME_MS } from '../net/protocol';
import { $, esc, num } from './dom';
import { shakeEl, toast } from './feedback';
import { LS } from './storage';
import { App, watch } from './app';
import { AKA, MARK } from './gamestickers';
import { loadSymbols, sym } from './symbols';
import { hostLockElsewhere } from '../net/tablock';
import { clearBackMark, peekBackMark } from './update';

/** Tischcode aus dem Einladungslink, leer ohne Einladung. */
let inviteCode = '';

export function showStartError(msg: string, code?: string): void {
  const e = $('#start-err');
  e.textContent = msg;
  e.hidden = !msg;
  // Wer mit Meldung auf der Startseite landet (verdrängt, Tisch zu, Fehler), geht nach dem Neuladen nicht zurück
  if (msg) clearBackMark();
  if (msg) watch.err?.(msg, code);
  // Eine Fehlermeldung steht im Formular, also muss es am Handy offen sein
  if (msg) document.body.classList.add('startform');
}

/**
 * Leiste der Spiele: kleine Sticker mit Zeichen, je Kategorie eine Gruppe. Namen der Kategorien nur, wenn es mehr als
 * eine gibt, sonst sieht die Leiste aus wie zu viert. Antippen öffnet die Regeln dieses Spiels.
 */
function gameStrip(pic: (e: string) => string): string {
  const games = offeredGames();
  const cats = [...new Set(games.map((g) => GAME_INFO[g].category))];
  // Zahl aller Spiele und der längsten Gruppe, danach richtet sich die Größe der Sticker (start.css)
  const longest = Math.max(...cats.map((c) => games.filter((g) => GAME_INFO[g].category === c).length));
  const css = $('#st-games').style;
  css.setProperty('--n', String(games.length));
  css.setProperty('--k', String(longest));
  return cats
    .map((c) => {
      const items = games
        .filter((g) => GAME_INFO[g].category === c)
        .map((g) => {
          const name = GAME_NAME[g];
          const isNew = isNewGame(g, APP_VERSION);
          const neu = isNew ? '<span class="st-tag st-r4" aria-hidden="true">Neu</span>' : '';
          return (
            `<li><button class="st st-lift st-game g-${g}" data-act="rulestab" data-g="${g}" title="${name}" ` +
            `aria-label="${name}${isNew ? ', neu' : ''}. ${AKA[g]}. Regeln ansehen">` +
            `<span class="st-mark" aria-hidden="true">${pic(MARK[g])}</span>${neu}</button></li>`
          );
        })
        .join('');
      const label = cats.length > 1 ? `<span class="st-cat-l" aria-hidden="true">${CATEGORY_NAME[c]}</span>` : '';
      return `<div class="st-cat" role="group" aria-label="${CATEGORY_NAME[c]}">${label}<ul>${items}</ul></div>`;
    })
    .join('');
}

/** Zählt jedes Zeichnen der Karten, damit eine späte Antwort der Sperre keine neuere Fassung überschreibt. */
let resumeDraw = 0;

/**
 * Hält ein anderer Tab dieses Browsers den Tisch, fragt die Karte, ob er hierher soll. Ohne Sperren (unsicherer
 * Kontext, alte Browser) bleibt sie wie sie ist, „Fortsetzen“ übernimmt den Tisch dann trotzdem sauber.
 */
function markHostElsewhere(code: string): void {
  const draw = resumeDraw;
  void hostLockElsewhere().then((other) => {
    if (!other || draw !== resumeDraw) return;
    const card = document.querySelector<HTMLElement>('#resume .resume-host');
    if (!card) return;
    const p = card.querySelector('p');
    if (p) p.innerHTML = `Dein Tisch <b class="st-num">${esc(code)}</b> ist in einem anderen Tab offen. Hierher holen?`;
    const b = card.querySelector('[data-act=resumehost]');
    if (b) b.textContent = 'Hierher holen';
    card.classList.add('elsewhere');
  });
}

/** Bietet an, einen gespeicherten Tisch fortzusetzen oder an einen Tisch zurückzukehren. Jede Karte hat eine Hauptaktion. */
export function renderResume(): void {
  resumeDraw++;
  const box = $('#resume');
  const now = Date.now();
  const hs = asSavedHost(LS.get<unknown>('host', null));
  const gs = asSavedGuest(LS.get<unknown>('guest', null));
  let h = '';
  // In der Einladung zählt nur der Weg an diesen Tisch: Karten für andere Tische bleiben weg, die für diesen Tisch
  // bleibt. „An den Tisch“ findet den eigenen Platz nur bei gleichem Namen, die Karte auch mit anderem Namen
  const here = (code: string) => !inviteCode || code === inviteCode;
  if (here(hs?.code ?? '') && hs && now - hs.ts < HOST_RESUME_MS) {
    const n = hs.st.players.length;
    const game = isGame(hs.st.game) ? hs.st.game : 'schnautz';
    const state =
      hs.st.phase === 'lobby'
        ? ' wartet noch.'
        : game === 'schnautz'
          ? ` läuft noch (Runde ${num(hs.st.round)}).`
          : ` läuft noch (${GAME_NAME[game]}).`;
    h +=
      `<div class="resume resume-host st st-l1 g-${game}"><p>Dein Tisch <b class="st-num">${esc(hs.code)}</b> mit ${n} ${n === 1 ? 'Person' : 'Leuten'}${state}</p>` +
      '<div class="resume-acts"><button class="st-btn st-primary" data-act="resumehost">Fortsetzen</button>' +
      '<button class="st-link" data-act="dropresume" data-k="host">Verwerfen</button></div></div>';
  }
  if (here(gs?.code ?? '') && gs && now - gs.ts < GUEST_RESUME_MS) {
    h +=
      `<div class="resume st st-r1"><p>Zurück an Tisch <b class="st-num">${esc(gs.code)}</b> als ${esc(gs.name)}?</p>` +
      '<div class="resume-acts"><button class="st-btn st-primary" data-act="resumeguest">Zurück an den Tisch</button>' +
      '<button class="st-link" data-act="dropresume" data-k="guest">Nein</button></div></div>';
  }
  box.innerHTML = h;
  box.hidden = !h;
  if (hs && box.querySelector('.resume-host')) markHostElsewhere(hs.code);
}

/** Hinweis beim Aufmachen oder Beitreten, die App bekommt ihn als Fehler mit */
export function startToast(msg: string, code: string): void {
  toast(msg);
  watch.err?.(msg, code);
}

export function readName(): string | null {
  const inp = $<HTMLInputElement>('#name');
  const n = cleanName(inp.value);
  // W88: Auch wer aufmacht, braucht einen Namen, der durch den Filter geht. Fortsetzen läuft nicht hierüber
  if (!n || !nameOk(n)) {
    inp.focus();
    shakeEl(inp);
    if (n) startToast(rejectText(rj('open.name'), ctxOfView(App.view)), 'open.name');
    else startToast(START_TEXT.name, 'start.name');
    return null;
  }
  LS.set('name', n);
  // Name und Platzschlüssel sollen bleiben, auch wenn das Handy knapp an Speicher ist
  void navigator.storage?.persist?.().catch(() => false);
  return n;
}

/** Einladung an einen Tisch: nur Name und „An den Tisch“, ohne Code-Feld. Leer schaltet sie aus. */
function setInvite(code: string): void {
  inviteCode = code;
  // „invited“, denn .invite gehört dem Einladungsfenster (shithead-flow.css)
  document.body.classList.toggle('invited', !!code);
  $('#invite').hidden = !code;
  $('#invite-code').textContent = code;
  // Am Handy öffnet der große Knopf den Bogen, in der Einladung also die Einladung
  $('.wg-host-t').textContent = code ? 'An den Tisch' : 'Tisch aufmachen';
  if (code) $<HTMLInputElement>('#joincode').value = code;
  syncCode();
}

/**
 * Der Knopf zum Beitreten steht im Bogen: in der Einladung und nach „Beitreten“ als Hauptaktion, sonst nur, solange
 * oben ein ganzer Code steht. Er nennt den Tisch, außer in der Einladung, die ihn schon groß zeigt.
 */
export function syncCode(): void {
  const code = cleanCode($<HTMLInputElement>('#joincode').value);
  const full = code.length === 5;
  document.body.classList.toggle('hascode', full);
  if (!full) document.body.classList.remove('joining');
  $('#btn-join').textContent = inviteCode || !full ? 'An den Tisch' : `An Tisch ${code}`;
}

/** „Beitreten“ mit Code: Der Bogen fragt nur noch nach dem Namen. */
export function askJoin(): void {
  document.body.classList.add('startform', 'joining');
  $('#name').focus();
}

/** „Lieber eigenen Tisch aufmachen“: Einladung verwerfen, das normale Formular bleibt offen. */
export function leaveInvite(): void {
  history.replaceState(null, '', location.pathname + location.search);
  $<HTMLInputElement>('#joincode').value = '';
  setInvite('');
  showStartError('');
  renderResume();
  $('#name').focus();
}

/**
 * Einladung beenden, weil der Tisch nicht zu erreichen ist (aufgelöst, nicht gefunden, abgewiesen). Code-Feld und
 * „Tisch aufmachen“ kommen zurück, der Code bleibt im Feld, damit man einen Tippfehler verbessern kann.
 */
export function endInvite(): void {
  history.replaceState(null, '', location.pathname + location.search);
  setInvite('');
  renderResume();
}

let seenGame: GameKind | null = null;

/** Merkt sich das zuletzt gespielte Spiel, damit „Gegen die KI spielen“ den Tisch damit aufmacht. */
export function rememberGame(g: GameKind): void {
  if (seenGame === g) return;
  seenGame = g;
  LS.set('lastGame', g);
}

/** Zuletzt gespieltes Spiel, sonst Shithead. */
export function lastGame(): GameKind {
  const g = LS.get<unknown>('lastGame', null);
  return isGame(g) ? g : 'shithead';
}

/**
 * Neu geladen wegen einer neuen Version (Merker in update.ts), aber der Link zeigt auf einen anderen Tisch als den
 * gespeicherten: Dann zählt der eigene Tisch, sonst blendet die Einladung den Knopf zum Fortsetzen aus. Nach einem
 * gewöhnlichen Neuladen gewinnt dagegen die Einladung (resumeBack in events.ts geht dann nicht zurück).
 */
function resumingElsewhere(code: string): boolean {
  const m = peekBackMark();
  if (!m || m.why !== 'update') return false;
  if (m.code) return m.code !== code;
  const saved =
    m.role === 'host' ? asSavedHost(LS.get<unknown>('host', null)) : asSavedGuest(LS.get<unknown>('guest', null));
  return !!saved && saved.code !== code;
}

/** Stück für die Vorschau offener Tische, einmal geladen */
let preview: Promise<void> | undefined;

export function initStart(): void {
  // Was schon getippt ist (schnell beim Laden oder vor einem neuen Einladungslink), bleibt stehen
  const nm = $<HTMLInputElement>('#name');
  nm.value ||= cleanName(LS.get('name', ''));
  let code = cleanCode(location.hash.slice(1));
  if (code && resumingElsewhere(code)) {
    history.replaceState(null, '', location.pathname + location.search);
    code = '';
  }
  setInvite(code.length === 5 ? code : '');
  if (code) $<HTMLInputElement>('#joincode').value = code;
  syncCode();
  if (location.protocol === 'file:') $('#filenote').hidden = false;
  $('#st-games').innerHTML = gameStrip((e) => e);
  // Spielzeichen mit eigenem Bild erst nach dem Laden der Seite, bis dahin steht das Emoji
  const pics = (): void =>
    void loadSymbols().then(
      () => ($('#st-games').innerHTML = gameStrip(sym)),
      () => {},
    );
  if (document.readyState === 'complete') pics();
  else window.addEventListener('load', pics, { once: true });
  renderResume();
  // Einladungslink oder ein Tisch zum Fortsetzen: Das Formular gleich öffnen, darum geht es ja
  document.body.classList.toggle('startform', !!code || !$('#resume').hidden);
  // Vorschau offener Tische als eigenes Stück, bis dahin steht nur die Überschrift
  preview ??= import('../frame/preview').then(
    (m) => m.initPreview(),
    () => {},
  );
}
