/*
 * Offener Tisch mit Einsatz aus zwei vorgetäuschten Apps (stake.spec.ts, bereit.spec.ts): Capacitor-Attrappe,
 * `webkit.messageHandlers.schnautz` sammelt alles, was die Brücke schickt. Als App dürften Spiel-Log und Verzeichnis nach
 * Supabase schreiben, deshalb fängt jeder Kontext alle fremden Hosts ab (auch keepalive), `noLeak` prüft es.
 */
import { expect, type Browser, type Page } from '@playwright/test';
import type { View } from '../../src/game/types';
import { desktop, Errors, joinTable, mustView, myId, START, startGame, startReady, view } from './helpers';

export const H_ACC = '3f2b8c1e-6a4d-4e2b-9c1a-7d5e8f0a1b2c';
export const G_ACC = '9a1d4c7e-2b3f-4e5a-8c6d-0f1e2d3c4b5a';
const LOCAL = ['127.0.0.1', 'localhost'];
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };

export type Msg = { e: string; [k: string]: unknown };
export type Result = Msg & {
  abort?: true;
  game: string;
  table: string;
  n: number;
  place: number;
  of: number;
  humans: number;
  bots: number;
  ranking: { id: string; place: number; left?: true; acc?: string }[];
};

/**
 * Fremde Anfragen aller Seiten eines Tests: `seen` alle, die der Browser stellt, `routed` die abgefangenen. `tisch`:
 * Anmeldungen am Tisch wie beim Server, eine Zeile je Konto (2.30). `ohne`: Konten, deren Einsatz nicht ankam, `gefragt`
 * sind die Fragen danach
 */
export type Net = {
  seen: string[];
  routed: string[];
  tisch: Map<string, string>;
  ohne: Set<string>;
  gefragt: { n: number; konten: string[]; end: boolean }[];
};

/**
 * Uhren um den Einsatz (W100) in einem Zehntel der Zeit: Gäste 2 s, Gastgeber in der Lobby 6 s, danach 1 s offen, das
 * Verzeichnis bestätigt nach 0,6 s
 */
export const FAST = '&callms=0.1';
/** Echte Fristen, wenn der Test dazwischen neu lädt */
export const REAL = '&callms=1';

/**
 * Eine Seite als vorgetäuschte App, ihre fremden Anfragen landen in `net`. Mit `acc` nennt sie nach jedem ready ihr
 * Konto wie die echte und meldet es auf `beleg` an (konto_platz, Code aus ihrem eigenen Stand). `mute`: Das Verzeichnis antwortet leer statt mit seiner Liste, das gilt nicht als Bestätigung
 */
export async function appPage(
  browser: Browser,
  errors: Errors,
  label: string,
  net: Net,
  { acc = '', mute = false } = {},
) {
  const ctx = await desktop(browser);
  ctx.on('request', (r) => {
    if (!LOCAL.includes(new URL(r.url()).hostname)) net.seen.push(r.url());
  });
  await ctx.addInitScript((id) => {
    // Wie die echte App (Capacitor iOS): Bis @capacitor/core mit dem Updater-Stück nachlädt, gilt die Attrappe, danach
    // rechnet core aus dem Handler `bridge` selbst „ios“, isApp() bleibt also wahr
    (window as unknown as { Capacitor: unknown }).Capacitor = {
      isNativePlatform: () => true,
      getPlatform: () => 'ios',
    };
    let code = '';
    const msgs: unknown[] = ((window as unknown as { __msgs: unknown[] }).__msgs = []);
    (window as unknown as { webkit: unknown }).webkit = {
      messageHandlers: {
        schnautz: {
          postMessage: (m: { e?: string; beleg?: string; state?: { code: string } }) => {
            msgs.push(JSON.parse(JSON.stringify(m)));
            const frame = window as unknown as { schnautzFrame: { send(x: unknown): void } };
            if (id && m.e === 'ready') setTimeout(() => frame.schnautzFrame.send({ t: 'account', id }));
            code = m.state?.code ?? code;
            if (m.e === 'beleg')
              void fetch('https://qmaepdlgaqsdhfbeowih.supabase.co/rest/v1/rpc/konto_platz', {
                method: 'POST',
                body: JSON.stringify({ p_code: code, p_beleg: m.beleg }),
              }).then((r) => frame.schnautzFrame.send({ t: 'beleg', beleg: m.beleg, ok: r.ok }));
          },
        },
        bridge: { postMessage: () => undefined },
      },
    };
  }, acc);
  await ctx.route(
    (u) => !LOCAL.includes(u.hostname),
    (route) => {
      const req = route.request();
      net.routed.push(req.url());
      // Supabase (Spiel-Log) und version.json (Updater, nach jedem ready) bekommen eine leere Antwort, das Verzeichnis
      // seine leere Sperrliste, alles andere bricht ab
      if (req.url().includes('/version.json')) return route.fulfill({ json: {}, headers: CORS });
      if (!mute && req.url().endsWith('/rpc/tisch_melden'))
        return route.fulfill({ json: { gesperrt: [] }, headers: CORS });
      // Das Konto kennt der echte Server aus der Anmeldung, hier ist es das dieser Seite
      if (req.url().endsWith('/rpc/konto_platz') && req.method() === 'POST') {
        const b = req.postDataJSON() as { p_code: string; p_beleg: string };
        net.tisch.set(acc, `${b.p_code}|${b.p_beleg}`);
        return route.fulfill({ json: { gemeldet: true, grund: null }, headers: CORS });
      }
      if (req.url().endsWith('/rpc/tisch_belege') && req.method() === 'POST') {
        const b = req.postDataJSON() as {
          p_code: string;
          p_konten: string[];
          p_belege: string[];
          p_n?: number;
          p_endgueltig?: boolean;
        };
        if (b.p_n !== undefined) {
          net.gefragt.push({ n: b.p_n, konten: b.p_konten, end: !!b.p_endgueltig });
          const gesetzt = b.p_konten.map((k) => !net.ohne.has(k));
          return route.fulfill({ json: { belegt: null, gesetzt }, headers: CORS });
        }
        const belegt = b.p_konten.map((k, i) => net.tisch.get(k) === `${b.p_code}|${b.p_belege[i]}`);
        return route.fulfill({ json: { belegt, gesetzt: null }, headers: CORS });
      }
      if (new URL(req.url()).hostname.endsWith('supabase.co')) return route.fulfill({ status: 204, headers: CORS });
      return route.abort();
    },
  );
  const page = errors.watch(await ctx.newPage(), label);
  return page;
}

/**
 * Keine fremde Anfrage ging an der Route vorbei ins echte Netz, und als App gingen Spiel-Log oder Verzeichnis
 * wirklich an die Route (sonst prüfte das nichts)
 */
export function noLeak(net: Net): void {
  expect(net.seen.filter((u) => !net.routed.includes(u))).toEqual([]);
  expect(net.routed.some((u) => new URL(u).hostname.endsWith('supabase.co'))).toBe(true);
}

/** Läuft die Seite bis zum Ende als App? (src/ui/native.ts isApp) */
export const stillApp = (p: Page): Promise<boolean> =>
  p.evaluate(
    () =>
      (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.() ===
      true,
  );

export const msgs = (p: Page): Promise<Msg[]> => p.evaluate(() => (window as unknown as { __msgs: Msg[] }).__msgs);
export const results = async (p: Page): Promise<Result[]> =>
  (await msgs(p)).filter((m): m is Result => m.e === 'result');
/** Schlüssel der laufenden Partie aus dem letzten Stand, den die Brücke geschickt hat */
export const lastMatch = async (p: Page) =>
  (await msgs(p))
    .filter((m) => m.e === 'state' || m.e === 'ready')
    .map(
      (m) => (m.state as { match?: { table: string; n: number; own?: boolean; solo?: true; stakers?: number } }).match,
    )
    .filter((x) => !!x)
    .at(-1);
export const frameSend = (p: Page, cmd: unknown) =>
  p.evaluate((c) => (window as unknown as { schnautzFrame: { send(x: unknown): void } }).schnautzFrame.send(c), cmd);
export const accOf = (v: View, id: string) => v.players.find((p) => p.id === id)?.acc;

/** Gastgeber und Gast in der Lobby eines offenen Tisches mit Einsatz 400, beide mit Konto, noch niemand bereit */
export async function stakeLobby(browser: Browser, query = '', mute = false) {
  const speed = query === REAL ? '' : FAST;
  const errors = new Errors();
  const net: Net = { seen: [], routed: [], tisch: new Map(), ohne: new Set(), gefragt: [] };
  const host = await appPage(browser, errors, 'host', net, { acc: H_ACC, mute });
  const guest = await appPage(browser, errors, 'gast', net, { acc: G_ACC });
  // Aufmachen wie die App: host mit open und Einsatz (lädt den Wächter vorher, sonst open.names)
  await host.goto(START + speed + query);
  await startReady(host);
  await expect.poll(async () => (await msgs(host)).some((m) => m.e === 'ready')).toBe(true);
  await frameSend(host, { t: 'host', name: 'Tina', game: 'shithead', open: true, stake: 400 });
  await expect(host.locator('#scr-lobby')).toBeVisible();
  await expect.poll(async () => (await view(host))?.rules.stake).toBe(400);
  const code = await host.evaluate(() => window.__schnautz!.App.code);
  // Ohne Auffüllen wie in hostTable, der Einsatz steht nicht im Payload und bleibt. Ohne Zeitlimit geht am offenen
  // Tisch nicht (W62), also die längste Stufe
  await host.evaluate(() => {
    const s = window.__schnautz!;
    const e = s.act(s.H.st!, s.App.me, { type: 'rules', rules: { turnSecs: 30, fill: false } });
    if (e) throw new Error(JSON.stringify(e));
    s.hostCommit();
  });
  await expect.poll(async () => (await mustView(host)).rules.fill).toBe(false);
  expect((await mustView(host)).rules).toMatchObject({ open: true, stake: 400, turnSecs: 30 });
  await joinTable(guest, code, 'Kalle', speed + query);
  await expect.poll(async () => (await mustView(host)).players.length).toBe(2);
  const [hid, gid] = [await myId(host), await myId(guest)];
  // Beim Gastgeber im Stand, denn in der Lobby zeigt auch seine Ansicht fremde Konten nicht
  const stAcc = (id: string) => host.evaluate((i) => window.__schnautz?.H.st?.players.find((p) => p.id === i)?.acc, id);
  await expect.poll(() => stAcc(gid)).toBe(G_ACC);
  await expect.poll(() => stAcc(hid)).toBe(H_ACC);
  // In der Lobby sieht der Gast nur sein eigenes Konto
  await expect.poll(async () => accOf(await mustView(guest), gid)).toBe(G_ACC);
  expect(accOf(await mustView(guest), hid)).toBeUndefined();
  return { errors, host, guest, hid, gid, net, code };
}

/**
 * Derselbe Tisch, beide sind bereit und Shithead läuft (Tauschrunde). Zurück kommt erst, wenn beide Brücken einen Stand
 * mit `match` geschickt haben, sonst gliche der erste Stand nur ab. W124: Fehlen Einsätze (`ohne`), ist noch nichts gegeben
 */
export async function stakeTable(browser: Browser, query = '', ohne: string[] = []) {
  const { errors, host, guest, hid, gid, net } = await stakeLobby(browser, query);
  ohne.forEach((a) => net.ohne.add(a));
  await frameSend(guest, { t: 'act', a: { type: 'ready' } });
  await startGame(host);
  await expect.poll(async () => (await mustView(guest)).phase).toBe(ohne.length ? 'pot' : 'swap');
  // Mit Einsatz stehen die Konten aller Plätze während der Partie in der Ansicht des Gasts
  await expect.poll(async () => accOf(await mustView(guest), hid)).toBe(H_ACC);
  expect(accOf(await mustView(guest), gid)).toBe(G_ACC);
  for (const p of [host, guest]) await expect.poll(() => lastMatch(p)).toBeTruthy();
  // Q36, 8.3: Wie viele gesetzt haben, erfahren beide und erst, wenn alle Einsätze da sind
  const paid = ohne.length ? undefined : 2;
  for (const p of [host, guest]) await expect.poll(async () => (await lastMatch(p))?.stakers).toBe(paid);
  // Beide haben selbst zugesagt (W100), nur dann setzt die App. `result` trägt beide Felder nicht
  const { own, stakers, ...match } = (await lastMatch(host))!;
  expect({ own, stakers }).toEqual({ own: true, stakers: paid });
  expect(await lastMatch(guest)).toEqual({ ...match, own, stakers: paid });
  expect(match.n).toBeGreaterThan(0);
  expect(await results(host)).toEqual([]);
  expect(await results(guest)).toEqual([]);
  return { errors, host, guest, hid, gid, match, net };
}
