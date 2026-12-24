import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import blocked from '../../src/content/blocked-names.json' with { type: 'json' };

// Die Migrationen für offene Tische liegen als Dateien vor, hier werden sie als Text geprüft
const FILES = ['20261209120000_offene_tische.sql', '20261209130000_offene_tische_2.sql'];
const load = (f: string): string =>
  // Kommentare raus, damit nur echter Code zählt
  readFileSync(new URL(`../../supabase/migrations/${f}`, import.meta.url), 'utf8').replace(/--.*$/gm, '');

const RPCS: Record<string, string[]> = {
  tisch_melden: [
    'p_code',
    'p_schluessel',
    'p_spiel',
    'p_frei',
    'p_plaetze',
    'p_laeuft',
    'p_gastgeber',
    'p_version',
    'p_kennung',
    'p_leute',
  ],
  tisch_schliessen: ['p_code', 'p_schluessel'],
  offene_tische: ['p_version'],
  meldung: ['p_code', 'p_name', 'p_grund', 'p_melder', 'p_gemeldet'],
};

const argsOf = (code: string, name: string): string[] => {
  const m = code.match(new RegExp(`create or replace function public\\.${name}\\(([^)]*)\\)`, 'i'));
  if (!m) return [];
  return m[1]
    .split(',')
    .map((a) => a.trim().split(/\s+/)[0])
    .filter(Boolean);
};

describe.each(FILES)('Migration %s', (file) => {
  const code = load(file);
  const fns = code.split(/create or replace function/i).slice(1);

  it('gibt anon keine Rechte auf Tabellen', () => {
    for (const line of code.split('\n')) {
      if (/^\s*grant\b/i.test(line)) expect(line).toMatch(/grant execute on function/i);
    }
    expect(code).not.toMatch(/grant[^;]*on\s+(table\s+)?public\.(offene_tische_daten|meldungen|gesperrt)\b/i);
  });

  it('jede Funktion ist security definer mit festem search_path', () => {
    expect(fns.length).toBeGreaterThanOrEqual(7);
    for (const f of fns) {
      const head = f.slice(0, f.indexOf('$$'));
      expect(head).toMatch(/security definer/i);
      expect(head).toMatch(/set search_path = ''/i);
    }
  });

  it('nennt Erweiterungen immer mit Schema', () => {
    expect(code).not.toMatch(/(?<!extensions\.)\bdigest\(/);
    expect(code).not.toMatch(/(?<!net\.)\bhttp_post\(/);
    expect(code).not.toMatch(/(?<!vault\.)\bdecrypted_secrets\b/);
  });

  it('die vier RPCs haben genau die Argumentnamen des Clients', () => {
    for (const [name, args] of Object.entries(RPCS)) expect(argsOf(code, name), name).toEqual(args);
  });

  it('nur die vier RPCs sind für anon freigegeben', () => {
    const granted = [...code.matchAll(/grant execute on function public\.(\w+)\([^)]*\) to anon, authenticated/gi)].map(
      (m) => m[1],
    );
    expect(granted.sort()).toEqual(Object.keys(RPCS).sort());
    for (const f of ['name_ok', 'ip_hash', 'meldung_mail'])
      expect(code).toMatch(
        new RegExp(`revoke all on function public\\.${f}\\([^)]*\\) from public, anon, authenticated`),
      );
  });
});

describe('Migration 20261210160000_einsatz.sql (W37, Nachtrag konten)', () => {
  const code = load('20261210160000_einsatz.sql');
  const head = code.match(/create function public\.tisch_melden\(([^)]*)\)/i)?.[1] ?? '';
  const args = head.split(',').map((a) => a.trim().split(/\s+/));

  it('tisch_melden nimmt p_stake und p_konten mit Standard null, die Rechte passen zur Signatur', () => {
    expect(args.map((a) => a[0])).toEqual([...RPCS.tisch_melden, 'p_stake', 'p_konten']);
    expect(head).toMatch(/p_stake int default null, p_konten uuid\[\] default null$/);
    const types = args.map((a) => a[1]).join(', ');
    const rights = code.match(/(?:grant execute|revoke all) on function public\.tisch_melden\(([^)]*)\)/gi) ?? [];
    expect(rights).toHaveLength(2);
    for (const g of rights) expect(g).toContain(`(${types})`);
  });

  it('konten steht in der Tabelle, wird ersetzt und nie öffentlich ausgeliefert', () => {
    expect(code).toMatch(/add column if not exists konten uuid\[\] not null default '\{\}'/);
    expect(code).toMatch(/konten = v_konten/);
    expect(code).toMatch(/'Zu viele Konten'/);
    const list = code.slice(code.search(/create function public\.offene_tische\(/i));
    expect(list.split(/\$\$/)[0] + list.split(/\$\$/)[1]).not.toMatch(/konten/);
  });
});

describe('Migration 20261225010000_namensfilter.sql (ersetzt den Filter der alten Migrationen)', () => {
  it('trägt genau die Liste aus src/content/blocked-names.json', () => {
    const lists = [...load('20261225010000_namensfilter.sql').matchAll(/array\[([^\]]*)\]/gi)].map((m) =>
      [...m[1].matchAll(/'([^']*)'/g)].map((x) => x[1]),
    );
    expect(lists).toEqual([blocked.stems, blocked.words, blocked.raw]);
  });
});
