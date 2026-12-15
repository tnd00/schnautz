/*
 * W78 und W79: Durak als Szene der Tischsprache v1 für die App (src/native/tisch). Eine nachgebaute App (Capacitor-
 * Attrappe wie kosmetik.spec, schnautzNative mit tisch [1], Message-Handler schreibt mit) sitzt als Gast am Tisch.
 * Fall 1: Erst eine Partie Shithead (einmal an:false mit grund spiel), dann Durak am selben Tisch ohne neues tisch an,
 * die Szene kommt. Tipp, Knopf und Abwehr mit einem Tipp lösen Züge beim Gastgeber aus, danach kommt eine neue Szene.
 * Nach einem fremden Zug ist die Szene frei (kein Knopfschutz für die App), sperre gilt nur bis zur Antwort. Am
 * Partieende kommt das Blatt mit dem Verlierer ohne Zeremonie.
 * Fall 2: Der Tisch im Web zeichnet mit und ohne das Stück dasselbe HTML. Mit TISCH_OUT=<ordner> schreibt die Spec
 * jede Szene als Datei für pruefe.py und die Messwerte nach messung.json.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { closeAll, desktop, Errors, hostTable, joinTable, myId, phone } from './helpers';

test.afterEach(closeAll);

const LOCAL = ['127.0.0.1', 'localhost'];
type Msg = { t: number; m: unknown };
type Szene = {
  seq: number;
  plaetze: Record<string, unknown>[];
  mitte: { zonen: Record<string, unknown>[] };
  leiste?: { knoepfe: { id: string }[] };
  sperre?: boolean;
  ergebnis?: { schluessel?: string; zeilen?: { platz: string; ton?: string }[] };
};

async function appPage(browser: Browser, errors: Errors): Promise<Page> {
  const ctx = await phone(browser);
  await ctx.addInitScript(() => {
    const w = window as unknown as Record<string, unknown> & { __msgs: Msg[] };
    w.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios' };
    w.schnautzNative = { bridge: [1], tisch: [1] };
    w.__msgs = [];
    w.webkit = {
      messageHandlers: {
        schnautz: { postMessage: (m: unknown) => w.__msgs.push({ t: performance.now(), m }) },
        bridge: { postMessage: () => undefined },
      },
    };
  });
  // Die App würde Spiel-Log und Verzeichnis schreiben: alles Fremde abfangen (wie kosmetik.spec)
  await ctx.route(
    (u) => !LOCAL.includes(u.hostname),
    (r) =>
      r.request().url().includes('/version.json')
        ? r.fulfill({ status: 200, contentType: 'application/json', body: '{}' })
        : r.abort(),
  );
  return errors.watch(await ctx.newPage(), 'app');
}

/** Bewegung reduziert (Klasse calm an html, wie „Ruhig“) */
const calmOn = (p: Page): Promise<boolean> => p.evaluate(() => document.documentElement.classList.contains('calm'));
/** Merkt, ob die Enthüllung (#zer.reveal) auf dieser Seite je zu sehen war, in window.__zer */
const watchZer = (p: Page): Promise<void> =>
  p.evaluate(() => {
    const w = window as unknown as { __zer: boolean };
    w.__zer = false;
    new MutationObserver(() => {
      if (document.querySelector('#zer.reveal')) w.__zer = true;
    }).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['class'] });
  });
const zerSeen = (p: Page): Promise<boolean> => p.evaluate(() => (window as unknown as { __zer: boolean }).__zer);
/** Schickt `x`, sobald nach `n` Szenen eine Szene mit dem Knopf `id` kommt, ohne Umweg über Playwright */
const sendOnButton = (p: Page, n: number, id: string, x: unknown) =>
  p.evaluate(
    ([n, id, x]) =>
      new Promise<{ tScene: number; tSend: number }>((res) => {
        const w = window as unknown as {
          __msgs: Msg[];
          schnautzFrame: { send(x: unknown): void };
        };
        const tick = (): void => {
          const sz = w.__msgs.filter((m) => typeof m.m === 'string' && m.m.startsWith('{"e":"szene"')).slice(n);
          const hit = sz.find((m) =>
            (
              (JSON.parse(m.m as string) as { szene: { leiste?: { knoepfe: { id: string }[] } } }).szene.leiste
                ?.knoepfe ?? []
            ).some((k) => k.id === id),
          );
          if (!hit) return void setTimeout(tick, 2);
          const tSend = performance.now();
          w.schnautzFrame.send(x);
          res({ tScene: hit.t, tSend });
        };
        tick();
      }),
    [n, id, x] as const,
  );
const msgs = (p: Page): Promise<Msg[]> => p.evaluate(() => (window as unknown as { __msgs: Msg[] }).__msgs);
const send = (p: Page, x: unknown): Promise<number> =>
  p.evaluate((c) => {
    const t = performance.now();
    (window as unknown as { schnautzFrame: { send(x: unknown): void } }).schnautzFrame.send(c);
    return t;
  }, x);
/** Alle Szenen bisher, als Text und gelesen */
async function scenes(p: Page): Promise<{ t: number; text: string; s: Szene }[]> {
  return (await msgs(p))
    .filter((x) => typeof x.m === 'string' && x.m.startsWith('{"e":"szene"'))
    .map((x) => ({ t: x.t, text: x.m as string, s: (JSON.parse(x.m as string) as { szene: Szene }).szene }));
}
const last = async (p: Page) => (await scenes(p)).at(-1);
const hand = (s: Szene) => (s.plaetze[0].zonen as { teile: Record<string, unknown>[] }[])[0]?.teile ?? [];
const field = (s: Szene, id: string) =>
  (
    (s.mitte.zonen.find((z) => z.id === 'table')?.felder ?? []) as { id: string; teile: unknown[]; tap?: unknown }[]
  ).find((f) => f.id === id);

/** Gastgeber setzt den Durak-Stand: wer angreift, wer verteidigt, Hände und Tisch */
async function setDurak(
  host: Page,
  o: {
    att: string;
    def: string;
    hands: Record<string, string[]>;
    table: { a: string; d?: string; by: string }[];
    deck?: string[];
  },
): Promise<void> {
  await host.evaluate((x) => {
    const s = window.__schnautz!;
    const D = s.H.st!.dk!;
    Object.assign(D, { att: x.att, def: x.def, table: x.table, take: false, done: [], limit: 4, finished: [] });
    D.trump = 'D6';
    D.deck = x.deck ?? ['C6', 'D6'];
    D.P = x.hands as never;
    s.hostCommit();
  }, o);
}

const OUT = process.env.TISCH_OUT;
function keep(name: string, all: { text: string }[], extra: Record<string, unknown> = {}): void {
  if (!OUT) return;
  mkdirSync(OUT, { recursive: true });
  all.forEach((x, i) => writeFileSync(join(OUT, `${name}-${String(i + 1).padStart(2, '0')}.json`), x.text));
  writeFileSync(join(OUT, `${name}-messung.json`), JSON.stringify(extra, null, 1));
}

test('W78/W79: App-Gast bekommt nach Shithead am selben Tisch Durak als Szene, Tipps lösen Züge aus', async ({
  browser,
}) => {
  test.setTimeout(4 * 60_000);
  const errors = new Errors();
  const host = errors.watch(await (await desktop(browser)).newPage(), 'host');
  const app = await appPage(browser, errors);
  const code = await hostTable(host, 'Tina');
  await host.evaluate(() => {
    const s = window.__schnautz!;
    s.act(s.H.st!, s.App.me, { type: 'game', game: 'shithead' });
    s.hostCommit();
  });
  await joinTable(app, code, 'Kalle-App');
  const ready = (await msgs(app)).find((x) => (x.m as { e?: string }).e === 'ready')?.m as { tisch?: number };
  expect(ready?.tisch).toBe(1);
  await send(app, { t: 'tisch', an: true, v: 1 });
  // In der Lobby schickt das Web nichts
  await app.waitForTimeout(400);
  expect(await scenes(app)).toHaveLength(0);
  const offs = async () => (await msgs(app)).filter((x) => (x.m as { e?: string }).e === 'tisch').map((x) => x.m);

  // Partie 1 Shithead: einmal an:false mit grund spiel
  await host.click('[data-act=start]');
  await expect(app.locator('#scr-game')).toBeVisible();
  await expect.poll(offs).toEqual([{ e: 'tisch', an: false, grund: 'spiel' }]);
  // Den Shithead-Tisch zeigt die App selbst: Bewegung wie eingestellt
  expect(await calmOn(app)).toBe(false);

  // Zurück in die Lobby, Durak am selben Tisch: die Szene kommt ohne neues tisch an
  await host.evaluate(() => {
    const s = window.__schnautz!;
    s.act(s.H.st!, s.App.me, { type: 'tolobby' });
    s.act(s.H.st!, s.App.me, { type: 'game', game: 'durak' });
    s.act(s.H.st!, s.App.me, { type: 'rules', rules: { dk: { transfer: false } } });
    s.hostCommit();
  });
  await expect.poll(() => app.evaluate(() => window.__schnautz?.App.view?.phase)).toBe('lobby');
  await host.click('[data-act=start]');
  await expect.poll(() => app.evaluate(() => window.__schnautz?.App.view?.game)).toBe('durak');
  await expect.poll(async () => (await scenes(app)).length).toBeGreaterThan(0);
  expect(await offs()).toHaveLength(1);
  // Durak sieht nur die App: Flüge und Zeremonie kurz
  await expect.poll(() => calmOn(app)).toBe(true);

  const [hid, aid] = [await myId(host), await myId(app)];
  // Lage A: Die App greift an, Tipp wählt, der Knopf greift an
  await setDurak(host, {
    att: aid,
    def: hid,
    table: [],
    hands: { [aid]: ['C9', 'S9', 'H8'], [hid]: ['H10', 'HK', 'D7'] },
  });
  await expect.poll(async () => hand((await last(app))!.s).map((t) => t.id)).toEqual(['hand:C9', 'hand:S9', 'hand:H8']);
  const s1 = (await last(app))!.s;
  expect(s1.plaetze[0].id).toBe(aid);
  expect(s1.leiste?.knoepfe.map((k) => k.id)).toEqual(['dkgo']);
  // Unbekanntes fällt still weg: keine Nachricht. Vorher endet die Sperre der neuen Knopfleiste mit ihrer eigenen Szene
  await expect.poll(async () => (await last(app))!.s.sperre).toBeUndefined();
  const n0 = (await msgs(app)).length;
  await send(app, { t: 'antippen', id: 'hand:XX' });
  await send(app, { t: 'knopf', id: 'dkpass' });
  await app.waitForTimeout(300);
  expect((await msgs(app)).length).toBe(n0);

  const tTap = await send(app, { t: 'antippen', id: 'hand:C9' });
  await expect.poll(async () => hand((await last(app))!.s).find((t) => t.id === 'hand:C9')?.wahl).toBe(true);
  const sel = (await last(app))!;
  // Die Knopfzeile hat sich gerade geändert (barGuard): erst die Szene ohne sperre abwarten
  await expect.poll(async () => (await last(app))!.s.sperre).toBeUndefined();
  const tGo = await send(app, { t: 'knopf', id: 'dkgo' });
  await expect.poll(() => host.evaluate(() => window.__schnautz!.H.st!.dk!.table.map((p) => p.a))).toEqual(['C9']);
  await expect.poll(async () => !!field((await last(app))!.s, 'pair:C9')).toBe(true);
  const attacked = (await last(app))!;

  // Lage B: Die App verteidigt, eine Karte schlägt den einzigen Angriff: ein Tipp reicht
  await setDurak(host, {
    att: hid,
    def: aid,
    table: [{ a: 'H9', by: hid }],
    hands: { [aid]: ['H10', 'C8'], [hid]: ['S7', 'C7', 'HK'] },
  });
  await expect.poll(async () => !!field((await last(app))!.s, 'pair:H9')?.tap).toBe(true);
  // Eine Karte mit Grund: error mit op tisch, nie still
  const nErr = (await msgs(app)).length;
  await send(app, { t: 'antippen', id: 'hand:C8' });
  await expect
    .poll(async () =>
      (await msgs(app))
        .slice(nErr)
        .some((x) => (x.m as { e?: string; op?: string }).e === 'error' && (x.m as { op?: string }).op === 'tisch'),
    )
    .toBe(true);
  const tDef = await send(app, { t: 'antippen', id: 'hand:H10' });
  await expect.poll(() => host.evaluate(() => window.__schnautz!.H.st!.dk!.table[0]?.d)).toBe('H10');
  await expect.poll(async () => field((await last(app))!.s, 'pair:H9')?.teile.length).toBe(2);
  const beaten = (await last(app))!;

  // Lage C: Ein fremder Zug (der Gastgeber greift über act an, bei der App kommt er an wie ein KI-Zug) wechselt die
  // Knopfleiste. Ohne Knopfschutz für die App (a0, offen.md 12) bleibt die Szene frei, der erste Tipp zählt. sperre
  // gilt nur, bis der Gastgeber auf den eigenen Tipp antwortet
  await setDurak(host, {
    att: hid,
    def: aid,
    table: [],
    hands: { [aid]: ['H10', 'C8'], [hid]: ['H9', 'S7', 'C7'] },
  });
  await expect
    .poll(async () => {
      const s = (await last(app))!.s;
      return [hand(s).length, s.leiste?.knoepfe.length ?? 0, s.sperre ?? false];
    })
    .toEqual([2, 0, false]);
  const nKi = (await scenes(app)).length;
  await host.evaluate(() => {
    const s = window.__schnautz!;
    const r = s.act(s.H.st!, s.App.me, { type: 'dkattack', idx: [0], cards: ['H9'] });
    if (r) throw new Error(JSON.stringify(r));
    s.hostCommit();
  });
  await expect.poll(async () => !!field((await last(app))!.s, 'pair:H9')).toBe(true);
  expect((await scenes(app)).slice(nKi).filter((x) => x.s.sperre)).toEqual([]);
  const nTap = (await msgs(app)).length;
  const nTapS = (await scenes(app)).length;
  await send(app, { t: 'antippen', id: 'hand:H10' });
  await expect.poll(() => host.evaluate(() => window.__schnautz!.H.st!.dk!.table[0]?.d)).toBe('H10');
  await expect.poll(async () => field((await last(app))!.s, 'pair:H9')?.teile.length).toBe(2);
  const errs = (await msgs(app)).slice(nTap).filter((x) => (x.m as { e?: string }).e === 'error');
  expect(errs).toEqual([]);
  const afterTap = (await scenes(app)).slice(nTapS);
  const locked = afterTap.filter((x) => x.s.sperre);
  const free = afterTap.at(-1)!;
  expect(free.s.sperre).toBeUndefined();
  const sperreMs = locked.length ? Math.round(free.t - locked[0].t) : 0;

  // Lage C2: Knopf im Fenster des Knopfschutzes. Der fremde Angriff bringt Aufnehmen und Schlagen in die Leiste, die
  // App tippt Aufnehmen sofort: Er zählt, kein error (a0, offen.md 12)
  await setDurak(host, {
    att: hid,
    def: aid,
    table: [],
    hands: { [aid]: ['H10', 'C8'], [hid]: ['H9', 'S7', 'C7'] },
  });
  await expect
    .poll(async () => {
      const s = (await last(app))!.s;
      return [hand(s).length, s.leiste?.knoepfe.length ?? 0, s.sperre ?? false];
    })
    .toEqual([2, 0, false]);
  const nC2 = (await msgs(app)).length;
  const armed = sendOnButton(app, (await scenes(app)).length, 'dktake', { t: 'knopf', id: 'dktake' });
  await host.evaluate(() => {
    const s = window.__schnautz!;
    const r = s.act(s.H.st!, s.App.me, { type: 'dkattack', idx: [0], cards: ['H9'] });
    if (r) throw new Error(JSON.stringify(r));
    s.hostCommit();
  });
  const fast = await armed;
  // Im Fenster: weniger als BAR_GUARD_MS (400) nach dem Wechsel der Leiste
  expect(fast.tSend - fast.tScene).toBeLessThan(300);
  await expect.poll(() => host.evaluate(() => window.__schnautz!.H.st!.dk!.take)).toBe(true);
  expect((await msgs(app)).slice(nC2).filter((x) => (x.m as { e?: string }).e === 'error')).toEqual([]);

  // Lage D: Partieende. Der Gastgeber greift mit seiner letzten Karte an, der Stapel ist leer, die App schlägt: Der
  // Gastgeber ist fertig, die App ist Durak. Unter tisch an gibt es keine Zeremonie (a0, offen.md 13), das Blatt
  // mit dem Verlierer kommt gleich und ohne sperre
  await setDurak(host, {
    att: hid,
    def: aid,
    table: [{ a: 'H9', by: hid }],
    hands: { [aid]: ['H10', 'C8', 'S7'], [hid]: [] },
    deck: [],
  });
  await expect.poll(async () => !!field((await last(app))!.s, 'pair:H9')?.tap).toBe(true);
  await watchZer(app);
  await watchZer(host);
  const tEnd = await send(app, { t: 'antippen', id: 'hand:H10' });
  await expect.poll(() => host.evaluate(() => window.__schnautz!.H.st!.phase)).toBe('over');
  await expect
    .poll(async () => {
      const s = (await last(app))!.s;
      return [s.ergebnis?.schluessel ?? '', s.sperre ?? false];
    })
    .toEqual([aid, false]);
  const ende = (await scenes(app)).find((x) => x.t >= tEnd && x.s.ergebnis?.schluessel === aid && !x.s.sperre)!;
  expect(ende.s.ergebnis?.zeilen?.find((z) => z.platz === aid)?.ton).toBe('schlecht');
  const endeMs = Math.round(ende.t - tEnd);
  // Statt rund 6 bis 8 s Zeremonie: das Blatt kurz nach dem Ende
  expect(endeMs).toBeLessThan(2500);
  expect(await app.evaluate(() => window.__schnautz!.App.zerHide)).toBe('');
  // Der Web-Tisch des Gastgebers (ohne tisch an) zeigt die Enthüllung wie heute, die App nie
  await expect.poll(() => zerSeen(host), { timeout: 15_000 }).toBe(true);
  expect(await zerSeen(app)).toBe(false);
  // Die Knöpfe des Blatts gehen sofort
  const sheetBtns = ((ende.s.ergebnis as { leiste?: { knoepfe: { id: string }[] } }).leiste?.knoepfe ?? []).map(
    (k) => k.id,
  );
  const readyBtn = sheetBtns.includes('ready') ? 'ready' : 'rematch';
  expect(sheetBtns).toContain(readyBtn);
  const nSheet = (await msgs(app)).length;
  await send(app, { t: 'knopf', id: readyBtn });
  await expect
    .poll(() => host.evaluate((id) => !!window.__schnautz!.H.st!.players.find((p) => p.id === id)?.ready, aid))
    .toBe(true);
  expect((await msgs(app)).slice(nSheet).filter((x) => (x.m as { e?: string }).e === 'error')).toEqual([]);

  // tisch an:false: Bewegung wieder wie eingestellt
  await send(app, { t: 'tisch', an: false });
  await expect.poll(() => calmOn(app)).toBe(false);

  const all = await scenes(app);
  const seqs = all.map((x) => x.s.seq);
  expect(seqs).toEqual([...seqs].sort((a, b) => a - b));
  expect(new Set(seqs).size).toBe(seqs.length);
  const bytes = Math.max(...all.map((x) => new TextEncoder().encode(x.text).length));
  const m = {
    szenen: all.length,
    groessteBytes: bytes,
    tippBisAuswahlMs: Math.round(sel.t - tTap),
    knopfBisAngriffMs: Math.round(attacked.t - tGo),
    tippBisAbwehrMs: Math.round(beaten.t - tDef),
    sperreBisAntwortMs: sperreMs,
    tippBisBlattMs: endeMs,
    knopfImSchutzfensterMs: Math.round(fast.tSend - fast.tScene),
  };
  console.log('tisch-messung', JSON.stringify(m));
  keep('e2e', all, m);
  expect(bytes).toBeLessThan(524288);
  expect(errors.list).toEqual([]);
});

test('W78: Der Tisch im Web zeichnet mit und ohne Stück dasselbe HTML', async ({ browser }) => {
  test.setTimeout(3 * 60_000);
  const errors = new Errors();
  const host = errors.watch(await (await desktop(browser)).newPage(), 'host');
  const app = await appPage(browser, errors);
  const code = await hostTable(host, 'Tina');
  await host.evaluate(() => {
    const s = window.__schnautz!;
    s.act(s.H.st!, s.App.me, { type: 'game', game: 'durak' });
    s.hostCommit();
  });
  await joinTable(app, code, 'Kalle-App');
  await host.click('[data-act=start]');
  await expect(app.locator('#scr-game')).toBeVisible();
  const [hid, aid] = [await myId(host), await myId(app)];
  await setDurak(host, {
    att: aid,
    def: hid,
    table: [],
    hands: { [aid]: ['C9', 'S9', 'H8'], [hid]: ['H10', 'HK', 'D7'] },
  });
  await expect(app.locator('#me [data-act="dkh"]')).toHaveCount(3);
  // Zweimal dieselbe Karte antippen: wählen und wieder lösen, beide Male zeichnet der Tisch neu
  const redraw = async () => {
    for (let i = 0; i < 2; i++) {
      await app.locator('#me [data-act="dkh"][data-i="0"]').click();
      await app.waitForTimeout(250);
    }
    return app.evaluate(() => ['#opps', '#center', '#me'].map((q) => document.querySelector(q)!.innerHTML).join('\n'));
  };
  const loaded = () =>
    app.evaluate(() => performance.getEntriesByType('resource').some((e) => /\/tisch-[^/]*\.js$/.test(e.name)));
  const before = await redraw();
  expect(await loaded()).toBe(false);
  await send(app, { t: 'tisch', an: true, v: 1 });
  await expect.poll(async () => (await scenes(app)).length).toBeGreaterThan(0);
  expect(await loaded()).toBe(true);
  const after = await redraw();
  expect(after).toBe(before);
  expect(errors.list).toEqual([]);
});

test('W78/W79: App als Gastgeber mit tisch an, der Web-Gast sieht Enthüllung, Flüge und KI-Taktung wie heute', async ({
  browser,
}) => {
  test.setTimeout(3 * 60_000);
  const errors = new Errors();
  const app = await appPage(browser, errors);
  const guest = errors.watch(await (await desktop(browser)).newPage(), 'gast');
  // Als Gastgeber fragt die App mehr nach außen (alles abgefangen, appPage): erlaubt, solange nichts Lokales scheitert
  const failed: string[] = [];
  app.on('requestfailed', (r) => failed.push(new URL(r.url()).hostname));
  const code = await hostTable(app, 'Kalle-App');
  await app.evaluate(() => {
    const s = window.__schnautz!;
    s.act(s.H.st!, s.App.me, { type: 'game', game: 'durak' });
    s.act(s.H.st!, s.App.me, { type: 'addbot' });
    s.hostCommit();
  });
  await joinTable(guest, code, 'Tina');
  await send(app, { t: 'tisch', an: true, v: 1 });
  // In der App ist der Startknopf der Web-Lobby verborgen (die App startet über die Brücke)
  await app.evaluate(() => {
    const s = window.__schnautz!;
    const r = s.act(s.H.st!, s.App.me, { type: 'start' });
    if (r) throw new Error(JSON.stringify(r));
    s.hostCommit();
  });
  await expect(guest.locator('#scr-game')).toBeVisible();
  await expect.poll(async () => (await scenes(app)).length).toBeGreaterThan(0);
  // calm nur am Gerät mit tisch an
  await expect.poll(() => calmOn(app)).toBe(true);
  expect(await calmOn(guest)).toBe(false);
  const [hid, gid] = [await myId(app), await myId(guest)];
  const bid = await app.evaluate(() => window.__schnautz!.H.st!.players.find((p) => p.bot)!.id);
  // Der Gastgeber greift mit seiner letzten Karte an, die KI hat keine mehr, der Stapel ist leer. Schlägt der Gast,
  // sind Gastgeber und KI fertig und der Gast ist Durak
  await setDurak(app, {
    att: hid,
    def: gid,
    table: [{ a: 'H9', by: hid }],
    hands: { [hid]: [], [gid]: ['H10', 'C8'], [bid]: [] },
    deck: [],
  });
  await expect.poll(() => guest.evaluate(() => window.__schnautz?.App.view?.dk?.table.length)).toBe(1);
  await watchZer(app);
  await watchZer(guest);
  const t0 = await app.evaluate((g) => {
    const s = window.__schnautz!;
    const r = s.act(s.H.st!, g, { type: 'dkdefend', a: 0, i: 0, ac: 'H9', c: 'H10' });
    if (r) throw new Error(JSON.stringify(r));
    s.hostCommit();
    return Date.now();
  }, gid);
  await expect.poll(() => app.evaluate(() => window.__schnautz!.H.st!.phase)).toBe('over');
  // Die App bekommt das Blatt mit dem Verlierer gleich, der Gast sieht die Enthüllung wie heute
  await expect.poll(async () => (await last(app))!.s.ergebnis?.schluessel).toBe(gid);
  await expect.poll(() => zerSeen(guest), { timeout: 15_000 }).toBe(true);
  expect(await zerSeen(app)).toBe(false);
  expect(await calmOn(guest)).toBe(false);
  // KI-Taktung am Ende: Die Reaktionen rechnen nur mit dem Verlauf (revealDelayOf), die Revanche-Forderung der KI
  // wartet auf App.holdUntil des Gastgebers. Ohne Show hält die App so lange wie der Gast mit seiner Zeremonie
  const hold = (p: Page) => p.evaluate(() => window.__schnautz!.App.holdUntil);
  const [hostHold, guestHold] = [await hold(app), await hold(guest)];
  console.log('tisch-gastgeber', JSON.stringify({ haltGastgeberMs: hostHold - t0, haltGastMs: guestHold - t0 }));
  expect(hostHold - t0).toBeGreaterThan(4000);
  expect(Math.abs(hostHold - guestHold)).toBeLessThan(2500);
  const blocked = '[app] console: Failed to load resource: net::ERR_FAILED';
  expect(failed.filter((h) => LOCAL.includes(h))).toEqual([]);
  expect(errors.list.filter((e) => e === blocked).length).toBeLessThanOrEqual(failed.length);
  expect(errors.list.filter((e) => e !== blocked)).toEqual([]);
  console.log('tisch-gastgeber-aussen', JSON.stringify([...new Set(failed)]));
});
