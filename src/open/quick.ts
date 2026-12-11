/* Bogen „Kurzsprüche“ (2.16): An offenen Tischen gibt es im Chat nur diese Sprüche, ein Tipp schickt und schließt */
import '../styles/open.css';
import { QUICK } from '../content/texts/quick';
import { doAct } from '../net/dispatch';
import { sheetHTML } from '../ui/dialog';
import { $opt, esc } from '../ui/dom';
import { symText } from '../ui/symbols';

export function openQuick(): void {
  const box = $opt('#modal');
  if (!box) return;
  const body = `<div class="oquick">${QUICK.map((t, i) => `<button type="button" class="ob" data-i="${i}">${symText(esc(t))}</button>`).join('')}</div>`;
  box.innerHTML = sheetHTML({ kind: 'gset open oquicks', title: 'Kurzsprüche', body });
  $opt('#modal .paper.oquicks')?.addEventListener('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest<HTMLElement>('button[data-i]') : null;
    const text = b ? QUICK[Number(b.dataset.i)] : undefined;
    if (!text) return;
    box.innerHTML = '';
    doAct({ type: 'chat', text });
  });
}
