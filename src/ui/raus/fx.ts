/*
 * Rausschmiss: was sich am Web-Tisch bewegt. Der neue Stand steht nach dem Zeichnen schon da, solange der Ablauf läuft
 * (`RF`), bleiben seine Figuren aber unsichtbar und Geister laufen den Weg. Danach zeichnet der Tisch einmal neu.
 */
import type { LogEntry, View } from '../../game/types';
import { RA_SHOW } from '../../game/constants';
import { raOf } from '../../game/raus';
import { ffwdInLog } from '../../net/pace';
import { App, watch } from '../app';
import { reduceMotion } from '../dom';
import { turnId } from '../helpers';
import { layer } from '../pasch/cup';
import { pipsHTML } from '../pasch/dice3d';
import { render } from '../render/index';
import { dragLanded } from '../table/drag';
import { ablauf, figId, type Halt, RA_MAX_MS, RF, wegOf, zugOf } from './logic';

let uhren: ReturnType<typeof setTimeout>[] = [];
let geister: HTMLElement[] = [];
const nach = (ms: number, los: () => void): void => void uhren.push(setTimeout(los, ms));

/** Alles anhalten und wegräumen, ohne zu zeichnen */
export function raReset(): void {
  uhren.forEach(clearTimeout);
  uhren = [];
  geister.forEach((g) => g.remove());
  geister = [];
  RF.luft.clear();
  RF.bis = 0;
  RF.plan = null;
}

/** Vor dem Zeichnen (GameUI.sync): Bringt diese Ansicht Bewegung, bleibt der Ausgang bis zum Ende verborgen */
export function raSync(prev: View | null, v: View, fresh: LogEntry[]): void {
  // Zeichnet die App den Tisch, zeigt sie den Ablauf selbst (Kino in src/native/tisch/raus.ts)
  if (watch.scene?.('raus')) return;
  const alt = prev && raOf(prev);
  const neu = raOf(v);
  if (!prev || !alt || !neu || prev.games !== v.games || alt.ids.join() !== neu.ids.join()) return raReset();
  const plan = ablauf(alt, fresh);
  if (!plan.ms) return;
  raReset();
  if (reduceMotion() || ffwdInLog(v.log) || plan.ms > RA_MAX_MS) return;
  // Selbst gezogen: Meine Figur liegt schon dort, wo der Finger sie losließ
  const d = dragLanded()?.key;
  if (d?.g === 'raus') plan.wege.delete(figId(App.me, d.i));
  RF.plan = plan;
  RF.bis = Date.now() + plan.ms;
  RF.augen = alt.d;
  RF.wer = turnId(prev);
  RF.vor = alt.P;
  for (const f of plan.wege.keys()) RF.luft.add(f);
}

interface Stelle {
  x: number;
  y: number;
  /** Durchmesser einer Figur dort */
  d: number;
}
/** Mitte eines Orts auf dem Bildschirm */
function stelle(ort: string, brett: number): Stelle | null {
  const el = document.querySelector<HTMLElement>(`#table [data-o="${CSS.escape(ort)}"]`);
  const r = el?.getBoundingClientRect();
  return r?.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2, d: el!.dataset.drop ? brett : r.width } : null;
}

function lauf(fid: string, halte: Halt[], ms: number, brett: number, eng: boolean): void {
  const da = document.querySelector<HTMLElement>(`#table [data-fig="${CSS.escape(fid)}"]`);
  const orte = halte.map((h) => stelle(h.ort, brett));
  if (!da || orte.some((o) => !o)) return void RF.luft.delete(fid);
  const g = document.createElement('div');
  g.className = `rafig rageist${eng ? ' eng' : ''}`;
  g.dataset.f = da.dataset.f;
  g.innerHTML = da.innerHTML;
  g.style.width = g.style.height = `${brett}px`;
  layer().append(g);
  geister.push(g);
  const auf = (o: Stelle, hoch = 0, mehr = ''): string =>
    `translate(${(o.x - brett / 2).toFixed(1)}px, ${(o.y - brett / 2 - hoch).toFixed(1)}px) scale(${(o.d / brett).toFixed(3)})${mehr}`;
  const bilder: Keyframe[] = [];
  halte.forEach((h, k) => {
    const o = orte[k]!;
    const vor = halte[k - 1];
    const von = orte[k - 1];
    if (vor && von && h.ort !== vor.ort) {
      // Zwischen zwei Halten hüpft sie, wer rausfliegt, dreht sich im hohen Bogen
      const mitte = { x: (von.x + o.x) / 2, y: (von.y + o.y) / 2, d: h.flug ? brett * 1.5 : brett * 1.08 };
      const hoch = h.flug ? 60 + Math.abs(von.y - o.y) * 0.15 : brett * 0.4;
      bilder.push({
        offset: (vor.t + h.t) / 2 / ms,
        transform: auf(mitte, hoch, h.flug ? ' rotate(360deg)' : ' rotate(0deg)'),
      });
    }
    bilder.push({ offset: h.t / ms, transform: auf(o, 0, h.flug ? ' rotate(720deg)' : ' rotate(0deg)') });
  });
  // Vorher und nachher steht sie still
  bilder.unshift({ ...bilder[0], offset: 0 });
  bilder.push({ ...bilder.at(-1)!, offset: 1 });
  g.animate(bilder, { duration: ms, fill: 'both' });
}

/** Augen wechseln, solange der Würfel rollt */
const TAKT_MS = 90;
function rolle(x: number): void {
  const t0 = Date.now();
  const zeig = (n: number): void => {
    RF.augen = n;
    const w = document.querySelector<HTMLElement>('#center .rawurf');
    if (!w) return;
    w.classList.remove('blank');
    w.dataset.n = String(n);
    w.innerHTML = pipsHTML(n);
  };
  document
    .querySelector('#center .rawurf')
    ?.animate(
      [
        { transform: 'translate(-70%, -40%) rotate(-540deg) scale(.5)' },
        { transform: 'translate(8%, 12%) rotate(-60deg) scale(1.1)', offset: 0.6 },
        { transform: 'none' },
      ],
      { duration: RA_SHOW.roll - 200, easing: 'cubic-bezier(.2,.7,.3,1)' },
    );
  const tick = (k: number): void => {
    if (Date.now() - t0 >= RA_SHOW.roll - 350) return zeig(x);
    zeig(((x + k * 2) % 6) + 1);
    nach(TAKT_MS, () => tick(k + 1));
  };
  tick(1);
}

/** Nach dem Zeichnen (GameUI.flights) */
export function raFlights(v: View): void {
  const { plan } = RF;
  if (!plan) return;
  RF.plan = null;
  const el = document.querySelector<HTMLElement>('#center .rabrett');
  // Genau so groß wie die stehende Figur, die sie ablöst
  const brett = el ? parseFloat(getComputedStyle(el).getPropertyValue('--figur')) : 0;
  if (el && brett) for (const [fid, halte] of plan.wege) lauf(fid, halte, plan.ms, brett, el.classList.contains('eng'));
  for (const w of plan.wuerfe) nach(w.t, () => rolle(w.x));
  nach(plan.ms, () => {
    raReset();
    if (App.view?.game === 'raus' && App.view.games === v.games) render();
  });
}

/** Jemand schüttelt: Der Becher auf dem Brett wackelt bei allen */
export function raWackeln(): void {
  if (reduceMotion()) return;
  const becher = (): Element | null => document.querySelector('#center .rabecher');
  becher()?.classList.add('wig');
  setTimeout(() => becher()?.classList.remove('wig'), 900);
}

/** Wer eine Figur anfasst oder mit der Maus darauf zeigt, sieht ihren ganzen Weg */
export function initWeg(): void {
  if (typeof document === 'undefined') return;
  document.addEventListener('pointerover', (e) => {
    const f = e.target instanceof Element ? e.target.closest<HTMLElement>('#table .rafig.kann') : null;
    const v = App.view;
    const S = v && raOf(v);
    const m = f && v && zugOf(v, Number(f.dataset.i));
    if (!S || !m) return;
    for (const ort of wegOf(S, App.me, m))
      document.querySelector(`#center .rafeld[data-o="${CSS.escape(ort)}"]`)?.classList.add('weg');
  });
  document.addEventListener('pointerout', (e) => {
    if (e.target instanceof Element && e.target.closest('#table .rafig.kann'))
      document.querySelectorAll('#center .rafeld.weg').forEach((x) => x.classList.remove('weg'));
  });
}
