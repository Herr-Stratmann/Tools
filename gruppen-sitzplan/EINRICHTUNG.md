# Teams-Import freischalten

Einmalige Einrichtung im Microsoft-365-Mandanten der Schule. Nötig ist eine Person, die Apps registrieren und Berechtigungen für die ganze Organisation freigeben darf, zum Beispiel mit der Rolle „Cloudanwendungsadministrator“.

## Schritte

1. Im [Microsoft Entra Admin Center](https://entra.microsoft.com) „App-Registrierungen“ und „Neue Registrierung“ öffnen.
2. Name: `Gruppen und Sitzplan`. Kontotypen: nur Konten in diesem Organisationsverzeichnis.
3. Umleitungs-URI: Plattform „Single-Page-Anwendung (SPA)“, Adresse genau so:
   `https://herr-stratmann.github.io/Tools/gruppen-sitzplan/`
4. Unter „API-Berechtigungen“ diese **delegierten** Berechtigungen für Microsoft Graph hinzufügen:

   | Berechtigung | Wofür | Freigabe durch Admin |
   |---|---|---|
   | `Team.ReadBasic.All` | eigene Teams auflisten | nein |
   | `TeamMember.Read.All` | Mitglieder dieser Teams lesen | **ja** |
   | `User.ReadBasic.All` | Vor- und Nachname getrennt lesen | nein |

5. „Administratorzustimmung für … erteilen“ anklicken.
6. Empfohlen: Unter „Unternehmensanwendungen“ bei dieser App „Zuweisung erforderlich“ einschalten und nur die Lehrkräfte zuweisen, die sie nutzen.
7. Auf der Übersichtsseite „Anwendungs-ID (Client)“ und „Verzeichnis-ID (Mandant)“ kopieren und in `konfig.js` eintragen. Beide sind keine Geheimnisse. Einen geheimen Clientschlüssel braucht die App nicht.

## Was die App darf

- Sie liest nur und handelt immer im Namen der angemeldeten Person.
- Die Anmeldung läuft auf der Seite von Microsoft. Das Werkzeug sieht kein Passwort.
- Das Zugriffstoken bleibt im Arbeitsspeicher und ist nach dem Schließen oder Neuladen der Seite weg.
- Namen gehen von Microsoft direkt in den Browser der Lehrkraft und werden nur dort gespeichert: Vorname, Nachname, Klasse und Kennnummer. Einen eigenen Server gibt es nicht.
