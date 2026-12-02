/*
 * Bogen „Ton“ in #modal (Punkt 83): Ton an und aus, Lautstärke, Ton bei deinem Zug und das Soundboard der anderen.
 * Lädt nach (openSound in src/ui/prefs.ts) und nutzt Zeilen und Auswahl des Bogens „Bedienung“. Die zwei Schalter
 * tragen data-act wie früher im Menü, events.ts schaltet sie (toggleSound, sbtoggle), renderSoundBtn hält sie aktuell.
 */
import '../../styles/prefs.css';
import { SOUND_TEXT as T } from '../../content/texts/sound';
import { App } from '../app';
import { sheetHTML } from '../dialog';
import { $opt } from '../dom';
import { prefs, setPref } from '../prefs';
import { musicSync, setSbVolume, sfx } from '../sound';
import { pick, segRow } from './prefs';

const pct = (v: number): number => Math.round(v * 100);

function switchRow(act: 'sound' | 'sbtoggle', label: string, sub: string, on: boolean): string {
  return (
    `<label class="rrow"><span class="rl"><span class="rt">${label}</span><small>${sub}</small></span>` +
    `<input type="checkbox" class="switch" data-act="${act}"${on ? ' checked' : ''}></label>`
  );
}

function bodyHTML(): string {
  const p = prefs();
  const v = pct(p.volume);
  return (
    `<p class="lead">${T.lead}</p><div class="rlist">` +
    switchRow('sound', T.sound, T.soundSub, !App.muted) +
    `<div class="rrow rtime"><span class="rt">${T.volume}</span>` +
    `<input type="range" class="range" min="0" max="100" step="10" value="${v}" data-pref="volume" ` +
    `aria-label="${T.volume}" aria-valuetext="${T.volumeText(v)}">` +
    `<b class="st-num tval">${v} %</b></div>` +
    segRow('turnTone', T.turnTone, T.turnToneSub, T.turnToneOpts, p.turnTone) +
    switchRow('sbtoggle', T.sb, T.sbSub, !App.sbOff) +
    `<label class="rrow"><span class="rl"><span class="rt">${T.music}</span><small>${T.musicSub}</small></span>` +
    `<input type="checkbox" class="switch" data-pref="music"${p.music ? ' checked' : ''}></label>` +
    '</div>'
  );
}

function wire(paper: HTMLElement): void {
  paper.addEventListener('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest<HTMLElement>('.seg[data-pref]') : null;
    if (b) pick(b);
  });
  paper.addEventListener('input', (e) => {
    const t = e.target;
    if (!(t instanceof HTMLInputElement) || t.dataset.pref !== 'volume') return;
    const n = Number(t.value);
    setPref('volume', n / 100);
    setSbVolume();
    t.setAttribute('aria-valuetext', T.volumeText(n));
    const out = t.parentElement?.querySelector('.tval');
    if (out) out.textContent = `${n} %`;
  });
  // Zum Hören, wie laut es jetzt ist
  paper.addEventListener('change', (e) => {
    const t = e.target;
    if (!(t instanceof HTMLInputElement)) return;
    if (t.dataset.pref === 'volume') void sfx('pop');
    if (t.dataset.pref === 'music') {
      setPref('music', t.checked);
      musicSync();
    }
  });
}

/** Öffnet den Bogen. Das Menü ⋯ schließt events.ts nach dem Tipp selbst. */
export function renderSound(): void {
  const box = $opt('#modal');
  if (!box) return;
  box.innerHTML = sheetHTML({ kind: 'gset prefs sound', title: T.title, body: bodyHTML() });
  const paper = $opt('#modal .paper.sound');
  if (paper) wire(paper);
}
