/*
 * Nachgebaute App für die Tischsprache (tisch*.spec.ts): Capacitor-Attrappe wie in kosmetik.spec, schnautzNative mit
 * tisch [1], der Message-Handler schreibt jede Nachricht mit Zeit mit.
 */
import type { Browser, Page } from '@playwright/test';
import { BRIDGE_VERSION } from '../../src/native/bridge-version';
import { type Errors, phone } from './helpers';

export const LOCAL = ['127.0.0.1', 'localhost'];
export type Msg = { t: number; m: unknown };
export type Szene = {
  seq: number;
  spiel: string;
  plaetze: Record<string, unknown>[];
  mitte: { zonen: Record<string, unknown>[] };
  leiste?: { knoepfe: { id: string }[] };
  sperre?: boolean;
  kino?: { dauerMs: number; schritte: { art: string; vorlage?: string; zeitlupe?: boolean }[] };
  ergebnis?: {
    schluessel?: string;
    zeilen?: { platz: string; ton?: string }[];
  };
};

export async function appPage(browser: Browser, errors: Errors): Promise<Page> {
  const ctx = await phone(browser);
  await ctx.addInitScript((bridge) => {
    const w = window as unknown as Record<string, unknown> & { __msgs: Msg[] };
    w.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios' };
    w.schnautzNative = { bridge: [bridge], tisch: [1] };
    w.__msgs = [];
    w.webkit = {
      messageHandlers: {
        schnautz: {
          postMessage: (m: unknown) => w.__msgs.push({ t: performance.now(), m }),
        },
        bridge: { postMessage: () => undefined },
      },
    };
  }, BRIDGE_VERSION);
  // Die App würde Spiel-Log und Verzeichnis schreiben: alles Fremde abfangen (wie kosmetik.spec)
  await ctx.route(
    (u) => !LOCAL.includes(u.hostname),
    (r) =>
      r.request().url().includes('/version.json')
        ? r.fulfill({
            status: 200,
            contentType: 'application/json',
            body: '{}',
          })
        : r.abort(),
  );
  return errors.watch(await ctx.newPage(), 'app');
}

/** Bewegung reduziert (Klasse calm an html, wie „Ruhig“) */
export const calmOn = (p: Page): Promise<boolean> =>
  p.evaluate(() => document.documentElement.classList.contains('calm'));
/** Merkt, ob die Enthüllung (#zer.reveal) auf dieser Seite je zu sehen war, in window.__zer */
export const watchZer = (p: Page): Promise<void> =>
  p.evaluate(() => {
    const w = window as unknown as { __zer: boolean };
    w.__zer = false;
    new MutationObserver(() => {
      if (document.querySelector('#zer.reveal')) w.__zer = true;
    }).observe(document.documentElement, {
      subtree: true,
      attributes: true,
      attributeFilter: ['class'],
    });
  });
export const zerSeen = (p: Page): Promise<boolean> => p.evaluate(() => (window as unknown as { __zer: boolean }).__zer);
/** Schickt `x`, sobald nach `n` Szenen eine Szene mit dem Knopf `id` kommt, ohne Umweg über Playwright */
export const sendOnButton = (p: Page, n: number, id: string, x: unknown) =>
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
              (
                JSON.parse(m.m as string) as {
                  szene: { leiste?: { knoepfe: { id: string }[] } };
                }
              ).szene.leiste?.knoepfe ?? []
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
export const msgs = (p: Page): Promise<Msg[]> => p.evaluate(() => (window as unknown as { __msgs: Msg[] }).__msgs);
export const send = (p: Page, x: unknown): Promise<number> =>
  p.evaluate((c) => {
    const t = performance.now();
    (window as unknown as { schnautzFrame: { send(x: unknown): void } }).schnautzFrame.send(c);
    return t;
  }, x);
/** Alle Szenen bisher, als Text und gelesen */
export async function scenes(p: Page): Promise<{ t: number; text: string; s: Szene }[]> {
  return (await msgs(p))
    .filter((x) => typeof x.m === 'string' && x.m.startsWith('{"e":"szene"'))
    .map((x) => ({
      t: x.t,
      text: x.m as string,
      s: (JSON.parse(x.m as string) as { szene: Szene }).szene,
    }));
}
export const last = async (p: Page) => (await scenes(p)).at(-1);
