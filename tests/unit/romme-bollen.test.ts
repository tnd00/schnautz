/*
 * Eselsbollen: Wer eine Runde verliert, trägt sie bis zum Ende der Partie am Platz. Nur Schmuck, und bis zur Enthüllung
 * steht nirgends etwas davon.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { RO_UI } from '../../src/content/texts/romme-say';
import { RO_UI as EN } from '../../src/content/texts/romme-say.en';
import { DEFAULT_RULES } from '../../src/game/constants';
import { roBollen, roLogic } from '../../src/game/romme';
import type { RoRules } from '../../src/game/romme-typen';
import type { State, View } from '../../src/game/types';
import { sanitizeState, sanitizeView } from '../../src/net/sanitize-view';
import { romme } from '../../src/native/tisch/romme';
import { App } from '../../src/ui/app';
import { rulesDocOf } from '../../src/ui/render/rules-doc';
import { roReset } from '../../src/ui/romme/logic';
import { roSheet } from '../../src/ui/romme/sheet';
import { roMe, roSeat } from '../../src/ui/romme/table';
import { act, lage, ok, ro, sicht, zieh } from './romme-tisch';

vi.mock('../../src/net/dispatch', () => ({ doAct: () => undefined }));
vi.mock('../../src/ui/render/index', () => ({ render: () => undefined }));

/** h legt die letzte Karte ab, die Runde ist vorbei */
function ende(p1: string, p2: string, R: Partial<RoRules> = { rounds: 3 }, vor?: (st: State) => void): State {
  const st = lage({ h: 'S9', p1, p2, open: ['h'] }, R);
  vor?.(st);
  zieh(st, 'D3');
  ro(st).P.h = ['S9'];
  ok(st, { type: 'rodrop', card: 'S9' });
  return st;
}
const letzte = (st: State): void => void (ro(st).r = 3);
const zeige = (v: View, zerHide = ''): View => {
  Object.assign(App, { me: 'h', role: 'host', view: v, zerHide, busy: false });
  return v;
};
beforeEach(roReset);
afterAll(() => void Object.assign(App, { me: '', role: null, view: null, zerHide: '' }));

describe('Wer bekommt einen', () => {
  it('alle mit den meisten Punkten der Runde, bei Gleichstand am ganzen Tisch niemand', () => {
    expect(roBollen({ h: 0, p1: 31, p2: 5 })).toEqual(['p1']);
    expect(roBollen({ h: 0, p1: 20, p2: 20 })).toEqual(['p1', 'p2']);
    expect(roBollen({ h: 7, p1: 7, p2: 7 })).toEqual([]);
  });

  it('zählt über die Runden, auch die letzte, die Summe entscheidet weiter allein', () => {
    const st = ende('HK HD', 'C5');
    expect(ro(st).bollen).toEqual({ p1: 1 });
    expect(act(st, 'h', { type: 'ready' } as never)).toBeNull();
    roLogic.nextRound(st);
    expect(ro(st).bollen).toEqual({ p1: 1 });
    const zwei = ende('C5', 'HK', undefined, (s) => {
      letzte(s);
      Object.assign(ro(s), { sum: { h: 0, p1: 50, p2: 0 }, bollen: { p1: 2 } });
    });
    expect(zwei.phase).toBe('over');
    expect(ro(zwei).bollen).toEqual({ p1: 2, p2: 1 });
    expect(zwei.players.map((p) => p.place)).toEqual([1, 3, 2]);
  });

  it('bei einer einzigen Runde keinen, mit der neuen Partie sind alle weg', () => {
    expect(ro(ende('HK HD', 'C5', { rounds: 1 })).bollen).toBeUndefined();
    const st = ende('HK', 'C5', undefined, letzte);
    expect(ro(st).bollen).toEqual({ p1: 1 });
    expect(roLogic.begin(st, undefined, true)).toBeNull();
    expect(ro(st).bollen).toBeUndefined();
  });
});

describe('Prüfung beim Gast', () => {
  const wire = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
  const mit = (b: unknown): View => {
    const v = wire(sicht(ende('HK HD', 'C5'), 'p1'));
    (v.ro as unknown as { bollen: unknown }).bollen = b;
    return v;
  };

  it('kaputte Zahlen werden eine ganze Zahl von 0 bis 5', () => {
    const v = mit({ h: 'viele', p1: -3, p2: 1e9, x: 1.7, y: null, z: '<b>' });
    expect(sanitizeView(v)).toBe(true);
    expect(v.ro!.bollen).toEqual({ h: 0, p1: 0, p2: 5, x: 1, y: 0, z: 0 });
    // Kennungen, die nicht am Tisch sitzen, zeigt niemand
    zeige(v);
    expect(v.players.map((p) => roSeat(v, p)!.say).join()).toMatch(/5 Bollen/);
    expect(JSON.stringify(romme.build(v).szene.plaetze)).not.toContain('"1 Bollen"');
  });

  it('kein Objekt oder eine unmögliche Kennung: Die Ansicht gilt nicht', () => {
    for (const b of [[1], 'x', 3, { '<img>': 1 }]) expect(sanitizeView(mit(b)), JSON.stringify(b)).toBe(false);
  });

  it('Stände ohne das Feld laufen weiter, auch mitten in der Partie', () => {
    const v = mit(undefined);
    expect(sanitizeView(wire(v))).toBe(true);
    expect(
      zeige(v)
        .players.map((p) => roSeat(v, p)!.say)
        .join(),
    ).not.toContain('Bollen');
    const st = ende('HK HD', 'C5', undefined, (s) => {
      ro(s).r = 2;
      delete ro(s).bollen;
    });
    expect(ro(st).bollen).toEqual({ p1: 1 });
    const ganz = wire(st);
    expect(sanitizeState(ganz)).toBe(true);
    expect(ganz.ro!.bollen).toEqual({ p1: 1 });
  });
});

describe('Am Tisch', () => {
  /** Alles, was Web-Tisch, Blatt und Szene gerade sagen */
  const alles = (v: View): string =>
    JSON.stringify([v.players.map((p) => roSeat(v, p)), roMe(v), roSheet(v), romme.build(v).szene]);

  it('Zahl an Kachel, eigenem Platz, Blatt und in der Szene, vor dem Titelzähler', () => {
    const st = ende('HK HD', 'C5', undefined, (s) => {
      ro(s).bollen = { h: 2, p1: 1 };
      s.players[1].stats = { romme: { lost: 4 } } as never;
    });
    const v = zeige(sicht(st, 'h'));
    const p1 = v.players.find((p) => p.id === 'p1')!;
    expect(roSeat(v, p1)).toMatchObject({ say: expect.stringContaining('2 Karten, 20 Punkte, 2 Bollen') as string });
    expect(roSeat(v, p1)!.value).toMatch(/ · <i class="sg"[^>]*>.+<\/i>2/);
    expect(roMe(v)).toMatchObject({
      head: {
        pill: expect.stringMatching(/title="[^"]*2 Bollen"><span>.+ · <i class="sg"[^>]*>.+<\/i>2<\/span></) as string,
      },
    });
    expect(roSheet(v)!.rows.map((r) => [r.id, /\d Bollen/.exec(r.core)?.[0]])).toEqual([
      ['h', '2 Bollen'],
      ['p2', undefined],
      ['p1', '2 Bollen'],
    ]);
    const plaetze = romme.build(v).szene.plaetze as { id: string; marken?: unknown; sag: string }[];
    expect(plaetze.map((p) => [p.id, p.marken])).toEqual([
      ['h', [{ symbol: 'bollen', zahl: 2, text: '2 Bollen, Runden verloren' }]],
      [
        'p1',
        [
          { symbol: 'bollen', zahl: 2, text: '2 Bollen, Runden verloren' },
          { symbol: 'esel', zahl: 4, text: '4-mal Packesel' },
        ],
      ],
      ['p2', undefined],
    ]);
    expect(plaetze[1].sag).toContain('2 Bollen');
  });

  it('Regeln und Legende erklären sie nur bei mehreren Runden', () => {
    const texte = (rounds: number): string => {
      const rules = { ...DEFAULT_RULES, ro: { ...DEFAULT_RULES.ro, rounds } };
      return JSON.stringify(rulesDocOf('romme', rules, true));
    };
    expect(texte(3).match(/Eselsbollen/g)).toHaveLength(2);
    expect(texte(1)).not.toMatch(/ollen/);
  });

  it('die Marke in der App sagt, wofür sie steht, in beiden Sprachen', () => {
    expect([1, 2].map(RO_UI.bollenWhy)).toEqual(['1 Bollen, Runde verloren', '2 Bollen, Runden verloren']);
    expect([1, 2].map(EN.bollenWhy)).toEqual(['1 dropping, round lost', '2 droppings, rounds lost']);
  });

  it('in der ersten Runde steht am eigenen Platz auch am Handy „Karten“ dabei, die Kurzform gibt es erst mit Punkten', () => {
    const pille = (runde: number): unknown => {
      const st = lage({ h: 'HK HD' }, { rounds: 3 });
      ro(st).r = runde;
      return (roMe(zeige(sicht(st, 'h'))) as { head: { pill: string } }).head.pill;
    };
    expect(pille(1)).toMatch(/">2 Karten<\/span>$/);
    expect(pille(2)).toMatch(/class="rolong">2 Karten, 0 Punkte<.*class="roshort">2 · 0</);
  });

  it('bis zur Enthüllung steht nirgends etwas davon, danach schon', () => {
    const st = ende('HK HD', 'C5', undefined, (s) => {
      letzte(s);
      ro(s).bollen = { h: 1, p1: 1 };
    });
    expect(st.phase).toBe('over');
    const v = sicht(st, 'h');
    // Das Blatt kommt im Web erst nach der Zeremonie, die Szene lässt es selbst weg
    const vorher = JSON.stringify([v.players.map((p) => roSeat(zeige(v, 'p1'), p)), roMe(v), romme.build(v).szene]);
    expect(vorher).not.toMatch(/ollen|🟤|class=..sg/);
    zeige(v);
    expect(alles(v)).toMatch(/<\/i>2.*2 Bollen/);
    // Auch der Verlauf nennt sie nie
    expect(JSON.stringify(st.log)).not.toMatch(/ollen/);
  });
});
