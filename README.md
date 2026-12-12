# Werkzeuge für den Unterricht

Kleine Browser-Werkzeuge für Unterricht und Beamer, gestaltet nach dem CJD Corporate Design. Alles läuft clientseitig: kein Server, kein Konto, keine externen Anfragen (Schrift und Logo liegen im Repository).

| Kategorie | Werkzeug | Pfad |
|---|---|---|
| Allgemein | Klausur-Uhr (Beta) | `klausur-uhr/` |
| Erdkunde | – | |
| Spanisch | – | |

## Aufbau

- `index.html` – Startseite mit den Kategorien
- `assets/cjd.css` – gemeinsame Basis: Farben, Schrift, Kopfleiste, Knöpfe
- `assets/logo-cjd-blau.svg` – CJD-Logo aus dem Designsystem
- `assets/fonts/` – Open Sans (SIL Open Font License, siehe `OFL.txt`)
- `klausur-uhr/` – Klausur-Uhr, `SPEC.md` beschreibt Verhalten und Abweichungen von der Vorlage
- `tests/` – Tests mit Playwright

## Neues Werkzeug ergänzen

1. Ordner anlegen, z. B. `erdkunde/klimadiagramm/index.html`, und `../../assets/cjd.css` einbinden.
2. Auf der Startseite einen `<li class="werkzeug">` in die Liste des Fachs kopieren und die Zählung in der Sprungleiste anpassen.

## Tests

```bash
node tests/klausur-uhr.test.mjs
```

Mit `--bilder` werden zusätzlich Bildschirmfotos in `tests/bilder/` gespeichert.
