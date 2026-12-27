/*
 * Nur Prüfzweig: Zwei WebKit-Seiten finden sich auf den Runnern von GitHub nicht (WebRTC ohne echte Adressen). Mit
 * PW_GEGEN=host oder gast spielt diese eine Seite in Chromium, die andere bleibt in WebKit.
 */
import { chromium, type Browser } from '@playwright/test';

let chrome: Browser | null = null;

export async function gegen(browser: Browser, seite: 'host' | 'gast'): Promise<Browser> {
  if (process.env.PW_GEGEN !== seite) return browser;
  return (chrome ??= await chromium.launch({
    args: [
      '--disable-features=WebRtcHideLocalIpsWithMdns',
      '--autoplay-policy=no-user-gesture-required',
      '--no-sandbox',
    ],
  }));
}

export async function closeGegen(): Promise<void> {
  await chrome?.close().catch(() => undefined);
  chrome = null;
}
