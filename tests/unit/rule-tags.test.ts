import { describe, expect, it } from 'vitest';
import { cloneRules, DEFAULT_RULES, turnDefault } from '../../src/game/constants';
import { GAMES, ruleTags, RULE_TAGS_MAX } from '../../src/game/games';
import { ruleDefs } from '../../src/ui/render/gamesettings';

describe('W57 ruleTags', () => {
  it('Standard ergibt nichts', () => {
    for (const g of GAMES) expect(ruleTags({ ...cloneRules(DEFAULT_RULES), turnSecs: turnDefault(g) }, g)).toEqual([]);
  });

  it('nennt Abweichungen als Punkt-Pfade mit Wert', () => {
    const r = cloneRules(DEFAULT_RULES);
    r.lives = DEFAULT_RULES.lives === 5 ? 4 : 5;
    r.turnSecs = 0;
    expect(ruleTags(r, 'schnautz')).toEqual(expect.arrayContaining([`lives=${r.lives}`, 'turnSecs=0']));
    // Kein Teil bleibt geteilt, sonst änderte ein Tisch die Vorgabe für alle
    for (const [k, x] of Object.entries(DEFAULT_RULES))
      if (x && typeof x === 'object') expect(r[k as keyof typeof r], k).not.toBe(x);
    const s = cloneRules(DEFAULT_RULES);
    const key = Object.keys(s.sh)[0] as keyof typeof s.sh;
    (s.sh as unknown as Record<string, unknown>)[key] = !s.sh[key];
    const t = ruleTags(s, 'shithead');
    expect(t).toHaveLength(1);
    expect(t[0]).toMatch(new RegExp(`^sh\\.${String(key)}(=0)?$`));
  });

  // Hier ist kein Spiel nachgeladen, wie in der App ohne Tisch: Bei Pasch fehlten so alle Kürzel außer der Uhr
  it('kennt jeden Schalter, auch bevor das Spiel nachgeladen ist', () => {
    for (const g of GAMES)
      for (const d of ruleDefs(DEFAULT_RULES, g)) {
        const r = cloneRules(DEFAULT_RULES);
        r.turnSecs = turnDefault(g);
        const box = (d.attr === 'rule' ? r : r[d.attr.slice(0, 2) as 'ro']) as unknown as Record<string, boolean>;
        box[d.key] = !box[d.key];
        expect(ruleTags(r, g), `${g} ${d.key}`).toEqual([expect.stringMatching(new RegExp(`(^|\\.)${d.key}(=0)?$`))]);
      }
  });

  it('nur erlaubte Zeichen und höchstens 16 Einträge', () => {
    const r = cloneRules(DEFAULT_RULES);
    (r as unknown as Record<string, unknown>).turnSecs = '<b>';
    const t = ruleTags(r, 'pasch');
    expect(t.every((x) => /^[A-Za-z0-9_.=]{1,24}$/.test(x))).toBe(true);
    expect(t.length).toBeLessThanOrEqual(RULE_TAGS_MAX);
  });
});
