/* Anmeldung bei Microsoft. Beide Werte sind keine Geheimnisse und dürfen öffentlich sein.
   clientId: „Anwendungs-ID (Client)“ der App-Registrierung, tenant: „Verzeichnis-ID (Mandant)“ der Schule.
   Solange clientId leer ist, blendet die Seite den Teams-Import aus. */
window.KONFIG = { clientId: '', tenant: '',
  // Vermittlung für „Gruppen selbst bilden“: ein ntfy-Server. Er bekommt nur verschlüsselte Nachrichten, sieht aber IP-Adressen.
  // Für einen eigenen Server der Schule hier dessen Adresse eintragen.
  live: 'https://ntfy.sh' };
