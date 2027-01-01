# Werkzeuge für den Unterricht

Kleine Browser-Werkzeuge für Unterricht und Beamer von Herrn Stratmann (Lehrkraft und Digitalisierungsbeauftragter an der CJD Christophorusschule Gymnasium Versmold). Das Design ist an den [CJD Designguide](https://www.cjd-designguide.de) angelehnt. Seite und Werkzeuge wurden mit Claude, einem KI-Modell von Anthropic, ko-konstruiert. Alles läuft clientseitig: kein Server, kein Konto, keine externen Anfragen (die Schrift liegt im Repository). Ausnahmen gibt es nur in „Gruppen und Sitzplan“: der Abruf aus WebUntis über ein Lesezeichen in der eigenen Anmeldung und, nur wenn in `konfig.js` eingerichtet, der Teams-Import über Microsoft und eine Live-Übertragung für „Klasse findet sich selbst“ über einen eigenen ntfy-Server.

| Kategorie | Werkzeug | Pfad |
|---|---|---|
| Allgemein | Klausur-Uhr (Beta) | `klausur-uhr/` |
| Allgemein | Gruppen und Sitzplan (Beta) | `gruppen-sitzplan/` |
| Allgemein | Oberstufenreform NRW: Orientierung für das Kollegium (Entwurf) | `allgemein/oberstufenreform-nrw/` |
| Erdkunde | – | |
| Spanisch | – | |

## Aufbau

- `index.html` – Startseite mit den Kategorien
- `assets/cjd.css` – gemeinsame Basis: Farben, Schrift, Kopfleiste, Knöpfe
- `assets/fonts/` – Open Sans (SIL Open Font License, siehe `OFL.txt`)
- `klausur-uhr/` – Klausur-Uhr, `SPEC.md` beschreibt Verhalten und Abweichungen von der Vorlage
- `assets/jsQR.js` – QR-Codes lesen (jsQR 1.4.0, Apache-2.0, siehe `jsQR-LICENSE.txt`)
- `gruppen-sitzplan/` – `kern.js` rechnet (CSV, Verteilen), `app.js` zeichnet, `untis.js` holt Kurse und Namen über ein Lesezeichen aus WebUntis, `teams.js` holt auf Wunsch Namen aus Microsoft Teams (Einrichtung: `EINRICHTUNG.md`, Werte in `konfig.js`), `runde.js` und `eintragen/` gehören zu „Klasse findet sich selbst“, `zeichen.js` gibt Gruppen Farbe und Symbol, `puzzle.js` (rechnet) und `puzzle-ansicht.js` (zeichnet) sind das Gruppenpuzzle, `meine-gruppe/` zeigt nach dem Scannen die eigene Gruppe. Keine echten Namen ins Repository legen, die Tests nutzen erfundene.
- `tests/` – Tests mit Playwright

## Neues Werkzeug ergänzen

1. Ordner anlegen, z. B. `erdkunde/klimadiagramm/index.html`, und `../../assets/cjd.css` einbinden.
2. Auf der Startseite einen `<li class="werkzeug">` in die Liste des Fachs kopieren und die Zählung in der Sprungleiste anpassen.

## Tests

```bash
npm install
```

```bash
npm test
```

`npm install` holt nur jsQR, mit dem die Tests den QR-Code der Übergabe zurücklesen. Playwright muss vorhanden sein.

Mit `--bilder` werden zusätzlich Bildschirmfotos in `tests/bilder/` gespeichert.
