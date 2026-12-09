/*
 * Vorschau offener Tische auf der Startseite (Hub, Variante C), eigenes Stück, lädt nach über initStart. Spricht mit
 * dem Verzeichnis nur über src/core/api.ts. Gefragt wird alle 25 Sekunden, nur solange Startseite und Dokument
 * sichtbar sind und das Verzeichnis hier erlaubt ist. Blockierte und nicht angebotene Spiele fehlen wie im Bogen.
 */
import '../styles/preview.css';
import { openTables, openTablesAllowed, type OpenRow } from '../core/api';
import { GAME_NAME } from '../game/games';
import { isBlocked } from '../open/blocked';
import { visibleTables } from '../open/visible';
import { offeredGames } from '../ui/app-games';
import { $, $opt, esc } from '../ui/dom';
import { isApp } from '../ui/native';
import { askJoin, syncCode } from '../ui/start';
import { SS } from '../ui/storage';

const EVERY_MS = 25_000;
/** Nach dem Zurückkehren auf die Startseite höchstens so alt */
const FRESH_MS = 10_000;
/** Mehr Zeilen zeigt die Startseite nie, wie viele passen, regelt preview.css je Höhe */
const SHOW = 3;

const CHEVRON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" ' +
  'stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';

let rows: OpenRow[] | null = null;
let at = 0;
let busy = false;
let drawn = '';

const freeText = (r: OpenRow): string => (r.laeuft ? `läuft · ${r.frei} frei` : `${r.frei} frei`);

const rowHTML = (r: OpenRow): string =>
  `<li><button type="button" class="ojoin" data-code="${esc(r.code)}">` +
  `<span class="ogame g-${r.spiel}">${GAME_NAME[r.spiel]}</span>` +
  `<span class="rl"><span class="oname">${esc(r.gastgeber)}</span><small>${freeText(r)}</small></span>` +
  `${CHEVRON}</button></li>`;

function draw(): void {
  if (!rows) return;
  const list = visibleTables(rows, offeredGames(), isBlocked);
  const n = list.length;
  const html =
    n > 0
      ? list.slice(0, SHOW).map(rowHTML).join('')
      : '<li class="wg-empty">Gerade ist kein Tisch offen. Mach doch selbst einen auf!</li>';
  // Gleiche Lage: nichts neu zeichnen, sonst springt der Fokus
  if (html + n === drawn) return;
  drawn = html + n;
  const live = $('#wg-live');
  live.innerHTML = `<i class="wg-dot" aria-hidden="true"></i>${n} offen`;
  live.setAttribute('aria-label', n === 1 ? 'Ein Tisch offen' : `${n} Tische offen`);
  live.hidden = false;
  const all = $('#btn-open-list');
  all.innerHTML = `${n === 1 ? 'Zur Liste' : `Alle ${n} ansehen`}${CHEVRON}`;
  all.hidden = n === 0;
  $('#st-open').dataset.n = String(n);
  $('#wg-rows').innerHTML = html;
}

const onStart = (): boolean => !$('#scr-start').hidden && document.visibilityState === 'visible';

function refresh(maxAge: number): void {
  if (busy || !onStart() || Date.now() - at < maxAge) return;
  busy = true;
  at = Date.now();
  void openTables()
    .then((r) => {
      rows = r;
      draw();
    })
    .finally(() => {
      busy = false;
    });
}

/** Tipp auf einen Tisch: Beitritt wie aus dem Bogen. Ohne Namen fragt der Bogen danach. */
function join(code: string): void {
  SS.set('otcode', code);
  $<HTMLInputElement>('#joincode').value = code;
  syncCode();
  if (!$<HTMLInputElement>('#name').value.trim()) return askJoin();
  $('#btn-join').click();
}

export function initPreview(): void {
  $('#wg-rows').addEventListener('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest<HTMLElement>('.ojoin') : null;
    if (b?.dataset.code) join(b.dataset.code);
  });
  // In der App fragt Swift das Verzeichnis selbst, die versteckte Web-Startseite soll nicht doppelt fragen
  if (!openTablesAllowed() || isApp()) {
    // Ohne Verzeichnis (lokal, Vorschauen) steht der Leerzustand, gefragt wird nie
    rows = [];
    return draw();
  }
  setInterval(() => refresh(EVERY_MS - 1000), EVERY_MS);
  document.addEventListener('visibilitychange', () => refresh(FRESH_MS));
  new MutationObserver(() => refresh(FRESH_MS)).observe($('#scr-start'), {
    attributes: true,
    attributeFilter: ['hidden'],
  });
  // Im Bogen blockiert: Der Tisch verschwindet auch hier, ohne auf die nächste Abfrage zu warten
  const modal = $opt('#modal');
  if (modal) new MutationObserver(draw).observe(modal, { childList: true });
  refresh(0);
}
