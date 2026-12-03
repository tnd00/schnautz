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
import { musicSync, renderSoundBtn, setSbVolume, sfx } from '../sound';
import { pick, segRow } from './prefs';

const pct = (v: number): number => Math.round(v * 100);

function switchRow(act: 'sound' | 'sbtoggle', label: string, sub: string, on: boolean): string {
  return (
    `<label class="rrow"><span class="rl"><span class="rt">${label}</span><small>${sub}</small></span>` +
    `<input type="checkbox" class="switch" data-act="${act}"${on ? ' checked' : ''}></label>`
  );
}

/** Regler in Prozent, für Lautstärke und Musiklautstärke */
const rangeRow = (pref: 'volume', label: string, v: number): string =>
  `<div class="rrow rtime"><span class="rt">${label}</span>` +
  `<input type="range" class="range" min="0" max="100" step="10" value="${v}" data-pref="${pref}" ` +
  `aria-label="${label}" aria-valuetext="${T.volumeText(v)}">` +
  `<b class="st-num tval">${v} %</b></div>`;

/**
 * Musik in einer Zeile: Regler für die Lautstärke und Schalter, damit der Bogen am Handy ohne Scrollen passt (2.14,
 * je ein Regler für Lobby und Tisch). Die Prozentzahl nennt nur der Vorleser.
 */
const musicRow = (
  pref: 'music' | 'musicTable',
  vol: 'musicVol' | 'tableVol',
  label: string,
  on: boolean,
  v: number,
): string =>
  `<div class="rrow rtime"><span class="rt">${label}</span>` +
  `<input type="range" class="range" min="0" max="100" step="10" value="${v}" data-pref="${vol}" ` +
  `aria-label="${T.volOf(label)}" aria-valuetext="${T.volumeText(v)}">` +
  `<input type="checkbox" class="switch" data-pref="${pref}" aria-label="${label}"${on ? ' checked' : ''}></div>`;

function bodyHTML(): string {
  const p = prefs();
  return (
    `<p class="lead">${T.lead}</p><div class="rlist">` +
    switchRow('sound', T.sound, T.soundSub, !App.muted) +
    rangeRow('volume', T.volume, pct(p.volume)) +
    segRow('turnTone', T.turnTone, T.turnToneSub, T.turnToneOpts, p.turnTone) +
    switchRow('sbtoggle', T.sb, T.sbSub, !App.sbOff) +
    musicRow('music', 'musicVol', T.music, p.music, pct(p.musicVol)) +
    musicRow('musicTable', 'tableVol', T.musicTable, p.musicTable, pct(p.tableVol)) +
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
    const k = t instanceof HTMLInputElement ? t.dataset.pref : '';
    if (!(t instanceof HTMLInputElement) || (k !== 'volume' && k !== 'musicVol' && k !== 'tableVol')) return;
    const n = Number(t.value);
    setPref(k, n / 100);
    // setSbVolume führt auch die Musik nach (musicSync)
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
    const k = t.dataset.pref;
    if (k === 'music' || k === 'musicTable') {
      setPref(k, t.checked);
      musicSync();
      // Der Lautsprecher oben in der Lobby zeigt die Lobby-Musik
      renderSoundBtn();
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
