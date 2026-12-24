/*
 * Stück offener Tische (2.16), lädt nach über src/ui/open.ts. Wächter, Umschalten in der Lobby und die drei Bögen.
 */
import { OPEN_TEXT } from '../content/texts/report';
import { App } from '../ui/app';
import { toast } from '../ui/feedback';
import { doAct } from '../net/dispatch';
import { registerGuard } from './guard';
import { openQuick, openReport, openTables } from './sheets';

export { registerGuard };

export type OpenCmd = 'toggle' | 'tables' | 'report' | 'quick';

/** Offener Tisch an oder aus. Der Wächter meldet sich vorher an, sonst lehnt act das Einschalten ab. */
function toggleOpen(): void {
  const v = App.view;
  if (!v) return;
  if (App.role !== 'host') return void toast(OPEN_TEXT.hostOnly);
  registerGuard();
  doAct({ type: 'rules', rules: { open: !v.rules.open } });
  if (!v.rules.open && App.view?.rules.open) toast(OPEN_TEXT.on);
}

export function run(k: OpenCmd): void {
  switch (k) {
    case 'toggle':
      return toggleOpen();
    case 'tables':
      return openTables();
    case 'report':
      return openReport();
    case 'quick':
      return openQuick();
  }
}
