/*
 * Gemeinsame Prüfungen für die Pasch-Szene (tisch-pasch.test.ts, tisch-pasch-wache.test.ts): Stimmt sie mit dem Tisch
 * überein, den das Web für dieselbe Lage zeichnet, und mit den Punkten aus dem vollen Stand des Gastgebers?
 */
import { paTotal } from '../../src/game/pasch';
import type { LogEntry, State, View } from '../../src/game/types';
import { PA_UI } from '../../src/content/texts/pasch-say';
import { own, type J } from '../../src/native/tisch/base';
import { App } from '../../src/ui/app';
import { nameOf, seatOrder, turnId } from '../../src/ui/helpers';
import { paFlights } from '../../src/ui/pasch/fx';
import { paSync } from '../../src/ui/pasch/input';
import { paSpent } from '../../src/ui/pasch/logic';
import { paSays } from '../../src/ui/pasch/say';
import { PA, paSpecBase } from '../../src/ui/pasch/table';
import { meClass, meHTML } from '../../src/ui/table/me';
import { centerHTML } from '../../src/ui/table/pile';
import { seatHTML } from '../../src/ui/table/seat';
import { type El, parseHTML, qsa } from './helpers';
import { DOKUMENT, type Knopf, knoepfe, plaetze, type Tap } from './tisch-cabo-hilfe';

export type Wuerfel = {
  id: string;
  augen: number;
  sag: string;
  gehalten?: boolean;
  lage?: { x: number; y: number; r: number };
  tap?: Tap;
  ziehen?: { ziele: { id: string; text: string }[] };
};
export type Blockfeld = {
  id: string;
  name: string;
  zahl?: number;
  moeglich?: number;
  max: number;
  zustand: string;
  angesagt?: boolean;
  vorschlag?: boolean;
  extra?: string;
  tap?: Tap;
};
type Wurf = { id: string; platz?: string; teile: Wuerfel[]; text: string; sag: string; marke?: string };
type PaZone = J & { id: string; teile?: Wuerfel[]; felder?: Wurf[]; gesten?: string[] };

export const zone = (s: J, id: string): PaZone | undefined =>
  ((s.mitte as J).zonen as PaZone[]).find((z) => z.id === id);
export const wuerfel = (s: J): Wuerfel[] => zone(s, 'schale')?.teile ?? [];
export const block = (s: J, pid: string): J | undefined =>
  (plaetze(s).find((p) => p.id === pid)?.zonen as unknown as J[] | undefined)?.find((z) => z.id === `block:${pid}`);
export const blockfelder = (s: J, pid: string): Blockfeld[] =>
  ((block(s, pid)?.gruppen ?? []) as { felder: Blockfeld[] }[]).flatMap((g) => g.felder);

/** Wie im Szenenmodus: ruhig, damit nichts fliegt und jeder Wurf sofort liegt */
export const RUHIG = {
  ...DOKUMENT,
  documentElement: {
    classList: { contains: (c: string) => c === 'calm', add: () => undefined, toggle: () => true },
    dataset: {},
  },
  body: { classList: { contains: () => false, remove: () => undefined }, style: { removeProperty: () => undefined } },
};

/** Alles, was nur dieses Gerät weiß, wie nach dem Laden */
export function leer(): void {
  Object.assign(PA, { open: false, call: false, land: false, shut: false, grip: false });
  PA.pend.clear();
  PA.air.clear();
}

/** Die neue Ansicht kommt an wie in applyView, der Wurf fliegt los und sagt sich an. Braucht gestellte Zeitgeber */
export function wurfKommt(prev: View): LogEntry[] {
  const v = App.view!;
  const seen = Math.max(0, ...prev.log.map((e) => e.n));
  const fresh = v.log.filter((e) => e.n > seen);
  leer();
  paSync(prev, v);
  for (const e of fresh) paSays({ prev, v, fresh, me: v.me, seqd: false }, e);
  paFlights(prev, v, null, fresh);
  return fresh;
}

/** Was die Szene vom letzten Wurf schon nennt, obwohl er noch fliegt. Die Würfel selbst zeigt das Kino */
export function vorschnell(v: View, s: J): string[] {
  const out = blockfelder(s, v.me)
    .filter((f) => f.moeglich !== undefined || f.vorschlag || f.tap?.ok || !/^(frei|ein|gestr)/.test(f.zustand))
    .map((f) => `${f.id} zeigt den Wurf schon`);
  const e = v.log.filter((x) => x.k === 'paroll').at(-1);
  if (e?.k !== 'paroll' || !(e.s || e.o)) return out;
  const zeilen = zone(s, 'middle')?.felder ?? [];
  if (zeilen.some((f) => f.marke === 'becher' && f.platz !== e.p)) out.push('Der Becher ist schon weitergewandert');
  const z = zeilen.filter((f) => f.platz === e.p).at(-1);
  if (z && z.text !== PA_UI.pending) out.push(`Zeile nennt schon ${z.text}`);
  const [wer, summe] = [nameOf(v, e.p), e.d.reduce((a, b) => a + b, 0)];
  const texte = JSON.stringify([s.status, (s.mitte as J).sag, z?.sag]);
  if (texte.includes(`${wer} ${summe}`)) out.push(`Text nennt schon „${wer} ${summe}“`);
  // „Lena führt im Stechen mit 21.“, auch zu mehreren
  if (new RegExp(`${wer}[^."]* führ(t|st|en) [^."]* mit ${summe}\\.`).test(texte))
    out.push(`Text nennt schon „${wer} … mit ${summe}“`);
  return out;
}

const unesc = (x = ''): string =>
  x
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
const cls = (el: El): string[] => (el.attrs.class ?? '').split(/\s+/);

const ZUSTAND: Readonly<Record<string, string>> = { free: 'frei', lock: 'gesperrt', can: 'kann' };

/** Unterschiede zwischen Szene und gezeichnetem Web-Tisch */
export function abweichungen(v: View, s: J): string[] {
  const m = paSpecBase.me(v)!;
  const root = parseHTML(
    `<div id="opps">${seatOrder(v)
      .flatMap((p) => paSpecBase.seat(v, p) ?? [])
      .map(seatHTML)
      .join('')}</div>` +
      `<div id="center">${centerHTML(paSpecBase.center(v)!)}</div><div id="me" class="${meClass(m)}">${meHTML(m)}</div>`,
  );
  const out: string[] = [];
  const gleich = (was: string, a: unknown, b: unknown): void => {
    if (a !== b) out.push(`${was}: Szene ${JSON.stringify(a)}, Web ${JSON.stringify(b)}`);
  };
  const tippen = (was: string, tap: Tap | undefined, e: El): void => {
    gleich(`${was} geht`, !!tap?.ok, e.attrs['aria-disabled'] !== 'true');
    gleich(`${was} Grund`, tap?.grund ?? '', unesc(e.attrs['aria-description']));
  };

  const ws = wuerfel(s);
  const web = qsa(root, '[data-act="padie"]');
  const ids = (xs: (string | undefined)[]): string => xs.sort().join();
  gleich('antippbare Würfel', ids(ws.filter((w) => w.tap).map((w) => w.id)), ids(web.map((e) => e.attrs['data-fk'])));
  for (const e of web) {
    const w = ws.find((x) => x.id === e.attrs['data-fk']);
    if (!w) continue;
    tippen(w.id, w.tap, e);
    gleich(`${w.id} Augen`, w.augen, qsa(e, 'i').length);
    gleich(`${w.id} ziehbar`, !!w.ziehen, !!e.attrs['data-drag']);
    // Nach dem letzten Wurf räumt das Web alle in die Bank, die Szene lässt sie liegen, wo sie gefallen sind
    if (paSpent(v, turnId(v))) continue;
    gleich(`${w.id} Name`, w.sag, unesc(e.attrs['aria-label']));
    gleich(`${w.id} gehalten`, !!w.gehalten, cls(e).includes('held'));
  }
  const zeilen = qsa(root, '.pstich');
  gleich(
    'Würfe',
    (zone(s, 'middle')?.felder ?? []).map((f) => f.platz).join(),
    zeilen.map((e) => e.attrs['data-pid']).join(),
  );

  const fs = blockfelder(s, v.me);
  const kacheln = qsa(root, '#me .pf');
  if (v.pa!.P[v.me]) gleich('Block offen', !!block(s, v.me)!.offen, kacheln.length > 0);
  if (kacheln.length) gleich('Felder', fs.map((f) => f.id).join(), kacheln.map((e) => e.attrs['data-fk']).join());
  for (const e of kacheln) {
    const f = fs.find((x) => x.id === e.attrs['data-fk']);
    if (!f) continue;
    const art = cls(e).find((c) => c in ZUSTAND);
    gleich(`${f.id} angesagt`, !!f.angesagt, cls(e).includes('called'));
    // Solange die Würfel fliegen, versteckt das Web nur die Punkte (`pawait`), die Szene zeigt den Block von vorher
    if (PA.land) continue;
    gleich(`${f.id} Zustand`, f.zustand, art ? ZUSTAND[art] : cls(e).includes('struck') ? 'gestrichen' : 'eingetragen');
    gleich(`${f.id} möglich`, f.moeglich !== undefined, art === 'can');
    // Mit „Wenigste Punkte gewinnen“ ist die Null das Ziel, das Web zeigt sie dann nicht blass
    gleich(`${f.id} null`, f.moeglich === 0 && !v.rules.pa.low, cls(e).includes('zero'));
    gleich(`${f.id} mehr`, !!f.extra, unesc(e.attrs['aria-label']).includes('weitere Pasche'));
    tippen(f.id, f.tap, e);
  }
  const picks = PA.land ? [] : qsa(root, '#me .prw.pick');
  if (!kacheln.length && v.phase === 'play')
    gleich(
      'Vorschläge',
      ids(fs.filter((f) => f.vorschlag).map((f) => f.id)),
      ids(picks.map((e) => e.attrs['data-fk'])),
    );

  const btns = qsa(root, '#me .actions button');
  const ks: (Knopf & { sag?: string; an?: boolean })[] = knoepfe(s).filter((k) => !k.ausserReihe);
  const fest = ks.filter((k) => k.id !== 'pacallmode');
  gleich('Knöpfe', fest.map((k) => k.id).join(), btns.map((e) => e.attrs['data-act']).join());
  gleich('Lieber eintragen', ks.length > fest.length, qsa(root, '.pmodex').length > 0);
  btns.forEach((e, i) => {
    tippen(`${fest[i]?.id}`, fest[i], e);
    gleich(`${fest[i]?.id} Name`, fest[i]?.sag, own(unesc(e.attrs['aria-label'])));
  });
  gleich(
    'dran',
    plaetze(s)
      .filter((p) => p.id !== v.me && p.zustaende.includes('dran'))
      .map((p) => p.id)
      .join(),
    qsa(root, '.opp[data-pid]')
      .filter((e) => (e.attrs['data-st'] ?? '').split(' ').includes('turn'))
      .map((e) => e.attrs['data-pid'])
      .join(),
  );
  return out;
}

/** Punkte und Einträge gegen den vollen Stand des Gastgebers */
export function falsch(st: State, s: J): string[] {
  const out: string[] = [];
  for (const p of st.players) {
    const card = st.pa!.P[p.id];
    if (!card) continue;
    const soll = paTotal(card, st.pa!.x[p.id] ?? 0);
    const wert = plaetze(s).find((x) => x.id === p.id)?.wert as { zahl: number } | undefined;
    if (wert?.zahl !== soll) out.push(`${p.id} hat ${soll}, die Szene sagt ${wert?.zahl}`);
    const zahlen = Object.fromEntries(
      blockfelder(s, p.id).flatMap((f) => (f.zahl === undefined ? [] : [[f.id.replace(/^.*[:-]/, ''), f.zahl]])),
    );
    for (const f of new Set([...Object.keys(card), ...Object.keys(zahlen)]))
      if (zahlen[f] !== card[f as keyof typeof card]) out.push(`${p.id} ${f}: Szene ${zahlen[f]}`);
  }
  return out;
}

/**
 * Was die Szene am Partieende vor der Enthüllung schon verrät. Die Punkte liegen bei Pasch ohnehin offen. Nach einem
 * Stechen mit `n` Leuten in der letzten Runde dürfen erst `da` ihrer Zeilen dastehen, `summen` davon mit Summe.
 */
export function verraten(s: J, n = 0, da = 0, summen = da): string[] {
  const out: string[] = [];
  const letzte = n ? (zone(s, 'middle')?.felder ?? []).slice(-n) : [];
  if (letzte.length !== n) out.push('fehlen Zeilen im Stechen');
  letzte.forEach((f, i) => {
    if (f.teile.length !== (i < da ? 5 : 0)) out.push(`steht Stechwurf ${i + 1} mit ${f.teile.length} Würfeln da`);
    if ((f.text !== PA_UI.pending) !== i < summen) out.push(`steht bei Stechwurf ${i + 1} „${f.text}“`);
  });
  // Der Satz für den Vorleser nennt genauso viele offene Würfe wie die Zeilen
  if (n && String((s.mitte as J).sag).split(PA_UI.pending).length - 1 !== n - summen)
    out.push('sagt die Mitte zu viel');
  if (s.ergebnis) out.push('steht das Blatt da');
  for (const p of plaetze(s)) {
    if (p.zeichen) out.push('trägt jemand ein Zeichen');
    if (p.etikett) out.push('trägt jemand ein Etikett');
    const zu = p.zustaende.filter((z) => !['offline', 'weg', 'zuschauer'].includes(z));
    if (zu.length) out.push(`steht ein Platz auf ${zu.join()}`);
    if (p.marken) out.push('trägt jemand eine Marke');
    if (/Krone|Platz \d|gewinnt/.test(p.sag)) out.push(`sagt ein Platz „${p.sag}“`);
  }
  if ((zone(s, 'middle')?.felder ?? []).some((f) => f.marke)) out.push('trägt ein Stechwurf die Krone');
  if (/gewinnst|gewinnt|gewonnen hat/.test(JSON.stringify(s.status))) out.push('nennt der Status, wer gewonnen hat');
  return out;
}
