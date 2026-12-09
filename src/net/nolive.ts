/**
 * Testmodus ohne Schreiben (web-wuensche.md W19): Ein Build mit VITE_NO_LIVE=1 schreibt nichts Echtes, also kein
 * Spiel-Log, keinen Eintrag im Verzeichnis und keine Meldung. Lesen (listTables) bleibt erlaubt. Zur Laufzeit gelesen,
 * damit Tests es per vi.stubEnv schalten können, im Build ersetzt Vite den Wert fest.
 */
export const noLive = (): boolean => import.meta.env.VITE_NO_LIVE === '1';
