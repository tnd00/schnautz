/* Englischer Zwilling von update.ts (Weg A): gleiche Exporte und Schlüssel, nur der Text ist englisch. */
import type { UpdWho } from './update';

export type { UpdWho };

export const UPD = {
  now: {
    none: 'New version available. Reload quickly.',
    host: 'New version available. Reload, the table carries on afterwards.',
    guest: 'New version available. Reload, your seat stays yours.',
  } satisfies Record<UpdWho, string>,
  soon: {
    none: 'New version here. The page reloads by itself in a moment.',
    host: 'New version here. The page reloads by itself in a moment, the table carries on afterwards.',
    guest: 'New version here. The page reloads by itself in a moment, your seat stays yours.',
  } satisfies Record<UpdWho, string>,
  guestNewer: (name: string): string => `${name} already has a newer version. Reload, the table carries on afterwards.`,
  back: 'Back at your table.',
  hostReload: 'The host is reloading…',
  hostReloadSub: "Their table is still on an older version. Once they've reloaded, you're back in automatically.",
  reload: 'Reload',
  close: 'Close',
};
