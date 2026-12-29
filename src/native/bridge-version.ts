/**
 * W35: Nummer der Brücke, steigt bei jeder nicht rückwärts verträglichen Änderung. `ready` trägt sie als `bridge`,
 * version.json ebenso (vite.config.ts), damit eine ältere App den neuen Stand gar nicht erst lädt.
 * 2 seit 2.29.0 (W100): Eine App ohne die Uhr um den Einsatz würfe Leute hinaus, die sie nicht kommen sehen.
 * 3 seit 2.30.0: Um Coins meldet die App ihr Konto auf `beleg` beim Server an, sonst kommt es nie an den Platz.
 * 4 seit 2.41.0: Apps vor 0.27.0 kennen das Brett von Rausschmiss nicht und sollen den Stand nicht nachladen.
 * 5 seit 2.44.0: Apps vor 0.30.0 kennen Bunt nicht, sonst wie bei 4.
 */
export const BRIDGE_VERSION = 5;
