/* Englischer Zwilling von update.ts (Weg A): gleiche Exporte und Schlüssel, nur der Text ist englisch. */
import type { UpdWho } from './update';

export type { UpdWho };

export const UPD = {
  now: {
    none: 'New version available. Just reload.',
    host: 'New version available. Reload, the table carries on afterwards.',
    guest: 'New version available. Reload, your seat stays yours.',
  } satisfies Record<UpdWho, string>,
  soon: {
    none: 'New version here. The page reloads by itself in a moment.',
    host: 'New version here. The page reloads by itself in a moment, the table carries on afterwards.',
    guest: 'New version here. The page reloads by itself in a moment, your seat stays yours.',
  } satisfies Record<UpdWho, string>,
  held: "New version here. Some things won't open again until this game is over.",
  guestNewer: (name: string): string => `${name} already has a newer version. Reload, the table carries on afterwards.`,
  back: 'Back at your table.',
  hostReload: 'Waiting for the host…',
  hostReloadSub:
    'Their table is still on an older version. It usually reloads after this game at the latest, then you can get back in. If not, their app needs an update.',
  reload: 'Reload',
  close: 'Close',
};
