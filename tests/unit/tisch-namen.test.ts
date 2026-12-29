/*
 * Ein Name darf wie ein HTML-Zeichen aussehen („&#9999999;“ geht durch das Namensfeld). Die Szenen und Meldungen der App
 * entstehen aus Klartext und müssen ihn zeigen, wie er ist, statt an ihm zu scheitern.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from '../../src/game/actions';
import { cosmFix } from '../../src/game/cosmetics';
import { nameOk } from '../../src/game/names-filter';
import { addPlayer, newState, sanitizeRules } from '../../src/game/state';
import type { GameKind, State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { SEAT } from '../../src/content/texts/seat';
import { cabo } from '../../src/native/tisch/cabo';
import { durak } from '../../src/native/tisch/durak';
import { gier } from '../../src/native/tisch/gier';
import { meldungOf } from '../../src/native/tisch/meldung';
import { maumau } from '../../src/native/tisch/maumau';
import { bunt } from '../../src/native/tisch/bunt';
import { pasch } from '../../src/native/tisch/pasch';
import { romme } from '../../src/native/tisch/romme';
import { schocken } from '../../src/native/tisch/schocken';
import { schnautz } from '../../src/native/tisch/schnautz';
import { shithead } from '../../src/native/tisch/shithead';
import { cleanName } from '../../src/net/ids';
import { isView } from '../../src/net/protocol';
import { sanitizeView } from '../../src/net/sanitize-view';
import { App } from '../../src/ui/app';
import { playOut, rngF } from './helpers';

const SCENE = { bunt, cabo, durak, gier, maumau, pasch, romme, schnautz, schocken, shithead };

function memStore(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
    key: () => null,
    length: 0,
  };
}

beforeEach(() => {
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('sessionStorage', memStore());
  vi.stubGlobal('localStorage', memStore());
  Object.assign(App, { me: '', role: null, view: null, code: 'ABCDE' });
});

/** Wie über den Draht */
const wire = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
/** Text des Fehlers, leer ohne. `wo`: dazu die Stellen in src, durch die er lief */
const thrown = (f: () => unknown, wo = false): string => {
  try {
    f();
    return '';
  } catch (e) {
    const at = [...String((e as Error).stack).matchAll(/src\/([\w/.-]+:\d+)/g)].map((m) => m[1]);
    return `${e}${wo && at.length ? ` (${at.slice(0, 4).join(' < ')})` : ''}`;
  }
};

function table(game: GameKind, names = ['Leo a', 'Leo b', 'Leo c']): State {
  const st = newState('h', 'Tina');
  act(st, 'h', { type: 'game', game }, rngF(7));
  ['a', 'b', 'c'].forEach((id, i) => addPlayer(st, id, names[i]));
  return st;
}
const start = (st: State): State => {
  expect(act(st, 'h', { type: 'start' }, rngF(7))).toBeNull();
  return st;
};

/** Dieselben Schritte wie beim Empfang (guest.ts, case 'state') */
function receive(v: View): boolean {
  if (!isView(v) || !sanitizeView(v)) return false;
  v.rules = sanitizeRules(v.rules);
  v.players.forEach(cosmFix);
  return true;
}

describe('Namen, die wie ein HTML-Zeichen aussehen', () => {
  // Seit 2.41 fallen & # ; aus Namen (cleanName). Die Szene entsteht hier aus der rohen Ansicht, damit sie es auch ohne aushält
  const NO_CHAR = '&#9999999;';
  const HALF = '&#55357;';

  for (const game of Object.keys(SCENE) as (keyof typeof SCENE)[])
    it(`${game}: Die Szene der App entsteht für alle am Tisch`, () => {
      expect([NO_CHAR, HALF].map(cleanName)).toEqual(['9999999', '55357']);
      const st = start(table(game, [NO_CHAR, HALF, 'Leo c']));
      const found = new Set<string>();
      let built = 0;
      playOut(st, rngF(3), (s) => {
        for (const id of ['h', 'c']) {
          const v = wire(viewFor(s, id));
          expect(receive(wire(v))).toBe(true);
          App.me = v.me;
          const e = thrown(() => {
            const text = JSON.stringify(SCENE[game].build(v).szene);
            // Ein halbes Emoji steht als \ud83d im JSON, die App verwirft dann die ganze Szene (W98)
            if (/\\ud[89a-f]/i.test(text)) throw new Error('halbes Zeichen');
            built++;
          }, true);
          if (e) found.add(e);
        }
        return s.n > 200;
      });
      expect(built).toBeGreaterThan(50);
      expect([...found]).toEqual([]);
    });

  it('Meldungen am Tisch nennen den Namen, wie er ist, statt auszufallen', () => {
    for (const name of [NO_CHAR, HALF]) {
      let text = '';
      expect(thrown(() => (text = meldungOf({ level: 'small', kind: 'join' }, { text: SEAT.join(name) }).text))).toBe(
        '',
      );
      expect(text).toContain(name);
    }
  });

  it('Der Namensfilter lässt sich so nicht umgehen', () => {
    // Der Filter sieht „t ure“, die Meldung der App zeigte das Wort. Am Tisch kommt nur noch „72ure“ an
    const name = '&#72;ure';
    expect(cleanName(name)).toBe('72ure');
    expect(nameOk(name)).toBe(true);
    expect(meldungOf({ level: 'small', kind: 'join' }, { text: SEAT.join(name) }).text).toContain(name);
  });
});
