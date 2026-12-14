/* Bogen „Kurzsprüche“ (2.16): An offenen Tischen gibt es im Chat nur diese Sprüche, ein Tipp schickt und schließt */
import '../styles/open.css';
import { PHRASE_FREE, PHRASES } from '../content/texts/quick';
import { doAct } from '../net/dispatch';
import { sheetHTML } from '../ui/dialog';
import { $opt, esc } from '../ui/dom';
import { symText } from '../ui/symbols';
import { myMenu } from '../ui/toss';

export function openQuick(): void {
  const box = $opt('#modal');
  if (!box) return;
  // W63: die eigene Liste aus der App, sonst die freien
  const list = myMenu('phrase', PHRASE_FREE, Object.keys(PHRASES));
  const body = `<div class="oquick">${list.map((n, i) => `<button type="button" class="ob" data-i="${i}">${symText(esc(PHRASES[n]))}</button>`).join('')}</div>`;
  box.innerHTML = sheetHTML({ kind: 'gset open oquicks', title: 'Kurzsprüche', body });
  $opt('#modal .paper.oquicks')?.addEventListener('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest<HTMLElement>('button[data-i]') : null;
    const phrase = b ? list[Number(b.dataset.i)] : undefined;
    if (!phrase) return;
    box.innerHTML = '';
    // Englisch am Tisch: der Name reist mit, jedes Gerät zeigt den Spruch in seiner Sprache
    doAct({ type: 'chat', text: PHRASES[phrase], phrase });
  });
}
