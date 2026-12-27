/*
 * Wächter für die Szene der App (src/native/tisch/durak.ts): In vielen zufälligen Durak-Partien bekommt jeder Platz,
 * auf den die Partie wartet (dkWaiting, dort läuft auch die Uhr), mindestens eine Eingabe mit ok. Jede angebotene
 * Eingabe wird beim Ausführen angenommen: Knöpfe ohne und mit gewählter Karte, Ziehen zu jedem Ziel der Szene.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { botDecide } from '../../src/bots/index';
import { act } from '../../src/game/actions';
import { dropOf } from '../../src/game/drop';
import { dkWaiting } from '../../src/game/durak';
import { addPlayer, newState } from '../../src/game/state';
import { DK_DECKS } from '../../src/game/constants';
import type { Action, DkRules, State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import type { Drop, J } from '../../src/native/tisch/base';
import { durak } from '../../src/native/tisch/durak';
import { App } from '../../src/ui/app';
import { dkBeatPair, dkSelected } from '../../src/ui/render/durak';
import { endFindings, rngF } from './helpers';

const IDS = ['h', 'a', 'b', 'c', 'd', 'e'];

function game(n: number, seed: number, dk: Partial<DkRules>): { st: State; rng: () => number } {
  const rng = rngF(seed);
  const st = newState('h', 'Mia');
  act(st, 'h', { type: 'game', game: 'durak' }, rng);
  act(st, 'h', { type: 'rules', rules: { seats: Math.max(4, n), dk } }, rng);
  for (let i = 1; i < n; i++) addPlayer(st, IDS[i], `P${i}`);
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  return { st, rng };
}

type Btn = { id: string; ok?: boolean };
type Teil = { id: string; tap?: { ok?: boolean }; ziehen?: { ziele?: string[] } };

function scene(st: State, pid: string, idx: number[]): { v: View; s: J; drops: Map<string, Drop> } {
  App.me = pid;
  App.role = 'host';
  App.zerHide = '';
  App.ds = { idx, pair: null };
  const v = viewFor(st, pid);
  const b = durak.build(v);
  return { v, s: b.szene, drops: b.drops };
}

const buttons = (s: J): Btn[] => ((s.leiste as J | undefined)?.knoepfe as Btn[] | undefined) ?? [];
const handOf = (s: J): Teil[] => {
  const me = (s.plaetze as J[])[0];
  return ((me.zonen as { teile?: Teil[] }[] | undefined)?.[0]?.teile ?? []) as Teil[];
};
const fieldsOk = (s: J): number =>
  ((s.mitte as J).zonen as { felder?: { tap?: { ok?: boolean } }[] }[]).reduce(
    (n, z) => n + (z.felder ?? []).filter((f) => f.tap?.ok).length,
    0,
  );

/** Der Zug, den der Web-Tisch zu diesem Knopf schickt (src/ui/durak/input.ts dkButton) */
function actionOf(v: View, id: string): Action | null {
  const sel = dkSelected(v);
  switch (id) {
    case 'dkgo':
      return { type: 'dkattack', idx: sel.idx, cards: sel.cards };
    case 'dktransfer':
      return { type: 'dktransfer', idx: sel.idx, cards: sel.cards };
    case 'dkbeat': {
      const pair = dkBeatPair(v);
      if (pair == null) return null;
      return { type: 'dkdefend', a: pair, i: sel.idx[0], ac: v.dk!.table[pair].a, c: sel.cards[0] };
    }
    case 'dktake':
      return { type: 'dktake' };
    case 'dkpass':
    case 'dkshow':
      return { type: id };
  }
  return null;
}

// Volle Hände laden die Stapelhand nach (src/ui/table/hand.ts). Der Test läuft ohne Pause durch und wäre sonst vor ihr
// fertig, dann endet der Lauf mit einem Fehler, obwohl alle Tests grün sind
beforeAll(async () => void (await import('../../src/ui/shithead/kino')));

describe('Szene Durak: Wer dran ist, hat immer einen Zug, und jeder angebotene Zug gilt', () => {
  /** Ein Drittel nur mit oder ohne Weiterschieben, sonst dazu die Zusatzregeln in allen Mischungen */
  const regeln = (g: number): Partial<DkRules> => {
    const bit = (k: number): boolean => ((g >> k) & 1) === 1;
    const transfer = !bit(0);
    if (g % 3 === 0) return { transfer };
    return {
      transfer,
      show: !bit(1),
      near: bit(2),
      five: bit(3),
      six: !bit(4),
      deck: DK_DECKS[g % 4],
      cheat: g % 3 === 1,
    };
  };

  it('150 Zufallspartien mit 2 bis 6 Plätzen, mit und ohne Weiterschieben und Zusatzregeln', () => {
    const found = new Map<string, string>();
    const note = (k: string, detail: string): void => void (found.has(k) || found.set(k, detail));
    let lagen = 0;
    let zuege = 0;
    let enden = 0;
    let gezeigt = 0;
    let getauscht = 0;
    for (let g = 0; g < 150; g++) {
      const n = 2 + (g % 5);
      const { st, rng } = game(n, 9100 + g, regeln(g));
      let guard = 0;
      while (st.phase === 'play' && guard++ < 3000) {
        const D = st.dk!;
        if (D.end) {
          expect(act(st, 'h', { type: 'dkunlock', id: D.end.id }, rng)).toBeNull();
          continue;
        }
        // Kleinster Trumpf: Der Stapel ist genau dann antippbar, wenn der Gastgeber den Tausch annimmt, auch ohne Zug
        for (const p of st.players) {
          const deck = ((scene(st, p.id, []).s.mitte as J).zonen as J[])[0];
          const geht = !act(structuredClone(st), p.id, { type: 'dksix' }, rng);
          if (geht) getauscht++;
          if (geht !== !!(deck?.tap as { ok?: boolean } | undefined)?.ok)
            note(`Stapel tippen ${geht ? 'fehlt' : 'zu viel'}`, `${p.id} ${JSON.stringify(D.P[p.id])} ${D.trump}`);
        }
        for (const pid of dkWaiting(st)) {
          lagen++;
          const role = `${D.table.length ? (D.take ? 'take' : 'tisch') : 'leer'}|${pid === D.def ? 'def' : pid === D.att ? 'att' : 'mit'}`;
          const lage = `${role} n=${n} Tisch=${JSON.stringify(D.table)} Hand=${JSON.stringify(D.P[pid])} done=${JSON.stringify(D.done)} dk=${JSON.stringify(st.rules.dk)}`;
          const base = scene(st, pid, []);
          const hand = handOf(base.s);
          const okHand = hand.filter((t) => t.tap?.ok);
          const okBtns = buttons(base.s).filter((k) => k.ok);
          if (okBtns.some((k) => k.id === 'dkshow')) gezeigt++;
          if (!okHand.length && !okBtns.length && !fieldsOk(base.s)) note(`ohne Eingabe ${role}`, lage);
          // Woran die App den eigenen Zug erkennt: der eigene Platz trägt „dran“, die Uhr nennt ihn, wenn sie läuft
          const me = (base.s.plaetze as J[])[0];
          if (!((me.zustaende as string[] | undefined) ?? []).includes('dran'))
            note(`nicht dran markiert ${role}`, lage);
          // Knöpfe ohne Auswahl
          for (const k of okBtns) {
            const a = actionOf(base.v, k.id);
            const r = a ? act(structuredClone(st), pid, a, rng) : null;
            zuege++;
            if (!a || r) note(`Knopf ${k.id} ohne Auswahl abgelehnt ${role}`, `${lage} -> ${JSON.stringify(r)}`);
          }
          // Jede antippbare Karte wählen: Knöpfe und Ziehen
          const mine = D.P[pid];
          for (const t of okHand) {
            const c = t.id.slice('hand:'.length);
            const i = mine.indexOf(c as never);
            const sel = scene(st, pid, [i]);
            for (const k of buttons(sel.s).filter((x) => x.ok)) {
              const a = actionOf(sel.v, k.id);
              const r = a ? act(structuredClone(st), pid, a, rng) : null;
              zuege++;
              if (!a || r) note(`Knopf ${k.id} mit ${c} abgelehnt ${role}`, `${lage} -> ${JSON.stringify(r)}`);
            }
            for (const [key, d] of sel.drops) {
              const r = dropOf(sel.v, pid, d.key, d.dst);
              zuege++;
              if (!r.ok) {
                note(`Ziehen ${key.replace('\u0000', ' nach ')} angeboten, Regel lehnt ab ${role}`, lage);
                continue;
              }
              const rr = act(structuredClone(st), pid, r.a, rng);
              if (rr)
                note(`Ziehen ${key.replace('\u0000', ' nach ')} abgelehnt ${role}`, `${lage} -> ${JSON.stringify(rr)}`);
            }
          }
        }
        // Weiter wie die KI
        let moved = false;
        for (const p of st.players) {
          const a = botDecide(viewFor(st, p.id), rng, 'normal');
          if (!a) continue;
          expect(act(st, p.id, a, rng)).toBeNull();
          moved = true;
          break;
        }
        expect(moved).toBe(true);
      }
      expect(st.phase).toBe('over');
      const D = st.dk!;
      const place = (id: string | undefined): number | undefined => st.players.find((p) => p.id === id)?.place;
      const late = D.finished.filter((id) => place(id) === place(D.finished.at(-1)));
      for (const p of st.players)
        for (const hide of D.durak ? [D.durak, ''] : ['']) {
          Object.assign(App, { me: p.id, zerHide: hide });
          const s = durak.build(viewFor(st, p.id)).szene;
          if (hide) enden++;
          endFindings(s, st.winner, !!hide, late).forEach((x) =>
            note(x.replace(/ [a-eh](?= |$)/, ''), `${x} für ${p.id} n=${n} g=${g}`),
          );
        }
      App.zerHide = '';
    }
    App.me = '';
    App.role = null;
    App.ds = { idx: [], pair: null };
    console.log('tisch-wache', JSON.stringify({ lagen, zuege, enden, gezeigt, getauscht, funde: found.size }));
    for (const [k, v] of found) console.log(`FUND ${k}\n  ${v}`);
    expect([...found.keys()]).toEqual([]);
    expect(enden).toBeGreaterThan(100);
    expect(gezeigt).toBeGreaterThan(10);
    expect(getauscht).toBeGreaterThan(10);
  });
});
