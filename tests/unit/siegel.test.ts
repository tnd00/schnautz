/*
 * W101: Nach einem Absturz des Gastgebers gibt der Nachfolger einen Platz an Tischen mit Einsatz nur gegen den Beweis
 * zum Siegel zurück. Platz-ID, Name, Gerätekennung und Siegel stehen in jeder Ansicht und reichen nicht.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, goStake } from '../../src/game/actions';
import { lobbyFromView } from '../../src/game/flow';
import { setOpenGuard } from '../../src/game/open-guard';
import { seatGuest, takeSeat } from '../../src/game/seats';
import { addBot, newState } from '../../src/game/state';
import type { State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { adoptOk } from '../../src/net/host';
import { sanitizeView } from '../../src/net/sanitize-view';
import { begin, codeOf, rngF } from './helpers';

const guard = { chat: () => true, phrase: () => undefined, names: () => true, hello: () => null };
const ANNA = 'p-00000000000a';
const BEN = 'p-00000000000b';
const [S_H, S_A, S_B] = ['1', 'a', 'b'].map((c) => c.repeat(32));
const DH = 'ab'.repeat(8);

/** Ein eigenes Gerät: frisches Modul mit eigenem Speicher */
async function device(store = new Map<string, string>(), app = true) {
  vi.resetModules();
  vi.stubGlobal('Capacitor', { isNativePlatform: () => app });
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
  const m = await import('../../src/net/siegel');
  // Gleich laden, solange der Speicher dieses Geräts steht
  return { ...m, sl: await m.ownSeal(), store };
}

beforeEach(() => setOpenGuard(guard));
afterEach(() => {
  setOpenGuard(null);
  vi.unstubAllGlobals();
});

describe('Beweis zum Siegel', () => {
  it('gilt nur für diesen Einmalwert, Tisch und Platz', async () => {
    const d = await device();
    expect(d.sl).toMatch(/^[0-9a-f]{32}$/);
    const p = (await d.sealProof('n-1', 'ABCDE', 'h-1'))!;
    expect(await d.provenSeal(p.pk, p.sg, 'n-1', 'ABCDE', 'h-1')).toBe(d.sl);
    // Weitergereicht an den echten Nachfolger, der einen anderen Einmalwert geschickt hat
    expect(await d.provenSeal(p.pk, p.sg, 'n-2', 'ABCDE', 'h-1')).toBe('');
    expect(await d.provenSeal(p.pk, p.sg, 'n-1', 'ABCDF', 'h-1')).toBe('');
    expect(await d.provenSeal(p.pk, p.sg, 'n-1', 'ABCDE', 'h-2')).toBe('');
    // Ohne Einmalwert gilt auch eine passende Unterschrift nicht, sie ließe sich sonst immer wieder verwenden
    const none = (await d.sealProof('', 'ABCDE', 'h-1'))!;
    expect(await d.provenSeal(none.pk, none.sg, '', 'ABCDE', 'h-1')).toBe('');
  });

  it('Ein anderes Gerät beweist nur sein eigenes Siegel, Kaputtes gar nichts', async () => {
    const a = await device();
    const b = await device();
    expect(b.sl).not.toBe(a.sl);
    const [pa, pb] = [(await a.sealProof('n', 'C', 'h'))!, (await b.sealProof('n', 'C', 'h'))!];
    expect(await b.provenSeal(pb.pk, pb.sg, 'n', 'C', 'h')).toBe(b.sl);
    // Fremder öffentlicher Teil mit eigener Unterschrift
    expect(await b.provenSeal(pa.pk, pb.sg, 'n', 'C', 'h')).toBe('');
    for (const bad of [undefined, null, 7, '', 'x', `${'A'.repeat(43)}.${'A'.repeat(43)}`, {}]) {
      expect(await b.provenSeal(bad, pb.sg, 'n', 'C', 'h')).toBe('');
      expect(await b.provenSeal(pb.pk, bad, 'n', 'C', 'h')).toBe('');
    }
  });

  it('bleibt nach einem Neustart dasselbe, ein kaputter Speicher gibt ein neues Paar', async () => {
    const a = await device();
    const again = await device(a.store);
    expect(again.sl).toBe(a.sl);
    const p = (await again.sealProof('n', 'C', 'h'))!;
    expect(await again.provenSeal(p.pk, p.sg, 'n', 'C', 'h')).toBe(a.sl);
    const broken = await device(new Map([['schnautz:siegel', '{"kty":"EC","crv":"P-256","x":"x","y":"y"}']]));
    expect(broken.sl).toMatch(/^[0-9a-f]{32}$/);
    expect(broken.sl).not.toBe(a.sl);
  });

  it.each([true, false])('ein Schlüssel, der nur so aussieht, gibt ein neues Paar (geheimer Teil: %s)', async (has) => {
    const [x, y, d] = ['A', 'B', 'C'].map((c) => c.repeat(43));
    const bad = JSON.stringify({ kty: 'EC', crv: 'P-256', x, y, ...(has && { d }) });
    const b = await device(new Map([['schnautz:siegel', bad]]));
    expect(b.sl).toMatch(/^[0-9a-f]{32}$/);
    expect(b.store.get('schnautz:siegel')).not.toBe(bad);
  });

  it('hakt das Gerät beim Laden, bleibt das Siegel gespeichert, und derselbe Lauf holt es beim nächsten Mal', async () => {
    const { sl, store } = await device();
    const was = store.get('schnautz:siegel');
    const digest = vi.spyOn(crypto.subtle, 'digest').mockRejectedValueOnce(new Error('Gerät gesperrt'));
    const d = await device(store);
    digest.mockRestore();
    expect(d.sl).toBe('');
    expect(store.get('schnautz:siegel')).toBe(was);
    expect(await d.ownSeal()).toBe(sl);
  });

  it('im Browser entsteht kein Schlüssel und nichts wird gespeichert', async () => {
    const web = await device(undefined, false);
    expect(web.sl).toBe('');
    expect(await web.sealProof('n', 'C', 'h')).toBeNull();
    expect([...web.store]).toEqual([]);
  });

  it('ohne crypto.subtle gibt es kein Siegel', async () => {
    vi.stubGlobal('crypto', {});
    expect((await device()).sl).toBe('');
  });
});

/** Offener Tisch: Gastgeber h, Anna und Ben, alle mit Siegel */
function table(stake?: number): State {
  const st = newState('h', 'Host');
  expect(act(st, 'h', { type: 'rules', rules: { open: true, fill: false, ...(stake ? { stake } : {}) } })).toBeNull();
  for (const [id, name] of [
    [ANNA, 'Anna'],
    [BEN, 'Ben'],
  ])
    expect(seatGuest(st, id, name)).toEqual({ id });
  [S_H, S_A, S_B].forEach((sl, i) => Object.assign(st.players[i], { sl, dh: DH, online: true }));
  return st;
}
const seat = (st: { players: State['players'] }, id: string) => st.players.find((p) => p.id === id)!;

describe('Platz nach einem Absturz', () => {
  it('Der Nachfolger kennt die Siegel aus seiner Ansicht und gibt den Platz nur dagegen heraus', () => {
    const st = table(400);
    st.game = 'schnautz';
    expect(begin(st, rngF(1))).toBeNull();
    const v = JSON.parse(JSON.stringify(viewFor(st, ANNA))) as View;
    expect(sanitizeView(v)).toBe(true);
    const next = lobbyFromView(v, ANNA);
    expect(next.players.map((p) => p.sl)).toEqual([S_H, S_A, S_B]);
    for (const [id, name, sl] of [
      ['h', 'Host', S_H],
      [BEN, 'Ben', S_B],
    ]) {
      expect(adoptOk(next, id, name, ANNA, sl)).toBe(true);
      expect(adoptOk(next, id, name, ANNA)).toBe(false);
      expect(adoptOk(next, id, name, ANNA, '')).toBe(false);
      expect(adoptOk(next, id, name, ANNA, S_A)).toBe(false);
      // Fehlt das Siegel am Platz, bekommt ihn niemand, auch nicht mit Name und Kennung
      delete seat(next, id).sl;
      expect(adoptOk(next, id, name, ANNA)).toBe(false);
      expect(adoptOk(next, id, name, ANNA, sl)).toBe(false);
    }
    // Name und Gerät allein: ein neuer Platz
    expect(seatGuest(next, 'p-0000000000ff', 'Ben', DH)).toEqual({ id: 'p-0000000000ff' });
    // Den eigenen Platz des neuen Gastgebers bekommt niemand
    expect(adoptOk(next, ANNA, 'Anna', ANNA, S_A)).toBe(false);
  });

  it('Ohne Einsatz bleibt es wie bisher, die Siegel verlassen den Gastgeber nicht', () => {
    const st = table();
    expect(viewFor(st, ANNA).players.map((p) => p.sl)).toEqual([undefined, undefined, undefined]);
    expect(st.players.map((p) => p.sl)).toEqual([S_H, S_A, S_B]);
    expect(adoptOk(st, BEN, 'Ben', ANNA)).toBe(true);
    expect(adoptOk(st, BEN, 'Kalle', ANNA)).toBe(false);
    seat(st, BEN).online = false;
    expect(seatGuest(st, 'p-0000000000ff', 'Ben', DH)).toEqual({ id: BEN });
  });

  it('Mit Einsatz beginnt die Partie erst, wenn jeder ein Siegel hat, auch nach privat mit Einsatz geöffnet', () => {
    const st = newState('h', 'Host');
    expect(seatGuest(st, ANNA, 'Anna')).toEqual({ id: ANNA });
    seat(st, ANNA).online = true;
    seat(st, ANNA).sl = S_A;
    expect(act(st, 'h', { type: 'rules', rules: { open: true, stake: 400 } })).toBeNull();
    st.players.forEach((p, i) => Object.assign(p, { ready: true, acc: `0000000${i}-aaaa-4bbb-8ccc-dddddddddddd` }));
    expect(codeOf(goStake(st))).toBe('stake.wait');
    seat(st, 'h').sl = S_H;
    expect(viewFor(st, ANNA).players.map((p) => p.sl)).toEqual([S_H, S_A]);
    // Die KI braucht keins
    expect(addBot(st)).toBeNull();
    expect(goStake(st, rngF(1))).toBeNull();
    expect(st.phase).not.toBe('lobby');
  });

  it('Wer einen Platz übernimmt, erbt das Siegel nicht', () => {
    const st = table(400);
    takeSeat(st, BEN, 'Neu');
    expect(seat(st, BEN).sl).toBeUndefined();
  });

  it('Ein krummes Siegel in der Ansicht fällt weg', () => {
    const v = JSON.parse(JSON.stringify(viewFor(table(400), ANNA))) as View;
    seat(v, 'h').sl = '<img src=x>';
    seat(v, BEN).sl = 7 as never;
    expect(sanitizeView(v)).toBe(true);
    expect(v.players.map((p) => p.sl)).toEqual([undefined, S_A, undefined]);
  });
});
