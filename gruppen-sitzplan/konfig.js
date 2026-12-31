/* Anmeldung bei Microsoft. Beide Werte sind keine Geheimnisse und dürfen öffentlich sein.
   clientId: „Anwendungs-ID (Client)“ der App-Registrierung, tenant: „Verzeichnis-ID (Mandant)“ der Schule.
   Solange clientId leer ist, blendet die Seite den Teams-Import aus. */
window.KONFIG = { clientId: '', tenant: '',
  // „Gruppen selbst bilden“ läuft ohne Server: Das Handy zeigt am Ende einen QR-Code, die Lehrkraft liest ihn mit der Kamera ein.
  // Steht hier die Adresse eines eigenen ntfy-Servers der Schule, kommen die Einträge stattdessen von selbst an.
  // Er bekommt nur verschlüsselte Nachrichten, sieht aber IP-Adressen. Das öffentliche ntfy.sh lehnt das Senden ab (geprüft am 25.12.2026).
  live: '',
  // „Auslosen per QR-Code“ ohne Namen: Adresse von server/platz.php auf einem Webspace mit PHP (siehe server/EINRICHTUNG.md).
  // Liegt die ganze Seite dort, reicht 'server/platz.php'. Ohne Angabe steckt die Einteilung im QR-Code, und alle tippen auf ihren Namen.
  auslosen: '' };
