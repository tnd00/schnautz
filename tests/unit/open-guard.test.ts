/* Wächter offener Tische (2.16): Kurzsprüche, Namen, gesperrte Geräte */
import { afterEach, describe, expect, it } from 'vitest';
import { cosmFix, cosmOf } from '../../src/game/cosmetics';
import { openGuard, setOpenGuard } from '../../src/game/open-guard';
import { addPlayer, newState } from '../../src/game/state';
import { registerGuard } from '../../src/open/guard';

afterEach(() => setOpenGuard(null));

describe('registerGuard', () => {
  it('lässt nur Phrasen in den Chat, die der Platz hat (W63)', () => {
    registerGuard();
    const st = newState('h', 'Tahna');
    const me = st.players[0];
    expect(openGuard()!.chat('Gut gespielt!', me)).toBe(true);
    expect(openGuard()!.chat('du Depp', me)).toBe(false);
    // Die zwölf alten Kurzsprüche bleiben frei (Webseite), Phrasen aus dem Katalog nur aus der eigenen Liste
    expect(openGuard()!.chat('Schneller bitte 😴', me)).toBe(true);
    expect(openGuard()!.chat('Keine Gnade!', me)).toBe(false);
    cosmFix(Object.assign(me, { cosm: cosmOf({ phrase: ['phrase.keinegnade'] }, false) }));
    expect(openGuard()!.chat('Keine Gnade!', me)).toBe(true);
    expect(openGuard()!.chat('Thron besetzt, danke.', me)).toBe(false);
  });

  it('prüft den Beitritt', () => {
    registerGuard();
    registerGuard();
    const st = newState('h', 'Tahna');
    st.ban = ['dh-bad'];
    expect(openGuard()!.hello(st, 'Hassan', 'dh-bad')?.e).toBe('seat.kicked');
    expect(openGuard()!.hello(st, 'Hurensohn', 'dh-ok')?.e).toBe('open.name');
    expect(openGuard()!.hello(st, 'Tahna', 'dh-ok')).toBeNull();
    // Ohne Kennung ließe sich niemand blockieren
    expect(openGuard()!.hello(st, 'Tahna', undefined)?.e).toBe('open.device');
  });

  it('prüft alle Namen am Tisch', () => {
    registerGuard();
    const st = newState('h', 'Tahna');
    addPlayer(st, 'g1', 'Hassan');
    expect(openGuard()!.names(st)).toBe(true);
    addPlayer(st, 'g2', 'Fotze');
    expect(openGuard()!.names(st)).toBe(false);
  });
});
