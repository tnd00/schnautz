/*
 * Bogen „Offene Tische“ (2.16) in #modal: die Liste aus dem Verzeichnis (src/net/directory.ts), alle 10 Sekunden
 * neu, solange der Bogen offen ist. Ein Tipp auf die Zeile tritt bei wie „Beitreten“ mit Code.
 */
import '../styles/open.css';
import { GAME_NAME } from '../game/games';
import { listTables, report, type OpenRow } from '../net/directory';
import { G } from '../net/guest';
import { offeredGames } from '../ui/app-games';
import { sheetHTML } from '../ui/dialog';
import { $, $opt, esc } from '../ui/dom';
import { isBlocked } from './blocked';
import { reportHTML, reportTap } from './report';
import { visibleTables } from './visible';

const EVERY_MS = 10_000;
const MAX_ROWS = 30;
const SEL = '#modal .paper.otables';

let timer: ReturnType<typeof setInterval> | undefined;
let shown: OpenRow[] = [];

const freeText = (r: OpenRow): string => (r.laeuft ? `läuft · ${r.frei} frei` : `${r.frei} frei`);

const rowHTML = (r: OpenRow): string =>
  `<div class="rrow orow" data-code="${esc(r.code)}">` +
  `<button type="button" class="ojoin" data-o="join">` +
  `<span class="ogame g-${r.spiel}">${GAME_NAME[r.spiel]}</span>` +
  `<span class="rl"><span class="rt oname">${esc(r.gastgeber)}</span><small>${freeText(r)}</small></span></button>` +
  `<span class="oacts">${reportHTML(r.gastgeber)}</span></div>`;

function fill(rows: OpenRow[]): void {
  const list = $opt(`${SEL} .olist`);
  if (!list) return;
  const next = visibleTables(rows, offeredGames(), isBlocked).slice(0, MAX_ROWS);
  // Gleiche Liste oder offene Auswahl beim Melden: nichts neu zeichnen, sonst springt Fokus und Auswahl
  if (JSON.stringify(next) === JSON.stringify(shown) && list.dataset.ok) return;
  if (list.querySelector('.owhy:not([hidden])')) return;
  shown = next;
  list.dataset.ok = '1';
  list.innerHTML = next.length
    ? next.map(rowHTML).join('')
    : '<p class="oempty">Gerade ist kein Tisch offen. Mach doch selbst einen auf!</p>';
}

function poll(): void {
  if (!$opt(SEL)) {
    clearInterval(timer);
    timer = undefined;
    return;
  }
  void listTables().then(fill, () => {
    const list = $opt(`${SEL} .olist`);
    if (list && !list.dataset.ok) list.innerHTML = '<p class="oempty">Die Liste lädt gerade nicht. Gleich nochmal.</p>';
  });
}

function join(code: string): void {
  $('#modal').innerHTML = '';
  const name = $opt<HTMLInputElement>('#name');
  // Ohne Namen zeigt das Handy das Formular, damit man das Namensfeld wackeln sieht
  if (name && !name.value.trim()) document.body.classList.add('startform');
  $<HTMLInputElement>('#joincode').value = code;
  G.otNext = true;
  $('#btn-join').click();
  G.otNext = false;
}

export function openTables(): void {
  const box = $opt('#modal');
  if (!box) return;
  shown = [];
  box.innerHTML = sheetHTML({
    kind: 'gset open otables',
    title: 'Offene Tische',
    body: '<div class="rlist olist" aria-live="polite"><p class="oempty">Einen Moment…</p></div>',
  });
  $opt(SEL)?.addEventListener('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest<HTMLElement>('button') : null;
    const row = b?.closest<HTMLElement>('.orow');
    const r = shown.find((x) => x.code === row?.dataset.code);
    if (!b || !r) return;
    if (b.dataset.o === 'join') return join(r.code);
    reportTap(b, (_row, g) => report(r.code, r.gastgeber, g, r.kennung));
  });
  clearInterval(timer);
  timer = setInterval(poll, EVERY_MS);
  poll();
}
