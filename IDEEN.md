# Geplante Erweiterungen (noch nicht umgesetzt)

Stand: 12.12.2026. Nur gesammelt. Was schon gebaut ist, steht beim jeweiligen Punkt.

## Klausur-Uhr: Vorbereitungs-Ansicht

**Stand:** Als Testkopie in `klausur-uhr-vorbereitung/` umgesetzt (Details in deren `SPEC.md`, Abschnitt 10; Tests in `tests/klausur-uhr-vorbereitung.test.mjs`). Noch nicht ins Original übernommen und nicht auf der Startseite verlinkt.

Die Idee stammt aus einem anderen Chat mit Claude. Der ursprüngliche Auftrag:

- Umsetzung in einer KOPIE der aktuellen Version (Name + „-vorbereitung“), das Original bleibt unverändert. Eigener localStorage-Schlüssel `klausuruhr-vorbereitung`, den alten Schlüssel `klausuruhr` nur lesen.
- Ablauf: `ansicht = 'einrichten' | 'vorbereitung' | 'uhr'`. Eigener Schritt: Einrichten → „Vorbereitung zeigen“ → „Klausur starten“ → Uhr. Die Uhr-Leiste bekommt „← Vorbereitung“. „Klausur starten“ setzt den Beginn NICHT auf „jetzt“.
- Hinweise: statt `string[]` künftig `[{ text (max. 90 Zeichen), gruppe: 'vorher' | 'waehrend', uhr: boolean }]`, höchstens 12, davon höchstens 6 mit `uhr: true`. Alte Zeichenketten migrieren (gruppe `'waehrend'`, `uhr: true`).
- Einrichten: Listeneditor mit Zeichenzähler, Gruppe, „In der Uhr zeigen“, Entfernen und „Standardhinweise laden“ (eigener Dialog, kein `confirm()`).
- Vorbereitung: Der Kopf zeigt nur Titel und Uhrzeit, KEINE Kursdaten (bei mehreren Kursen unübersichtlich). Zwei Spalten „Vor dem Start“ und „Während der Arbeit“, große Schrift, ohne Scrollen bei 1920×1080 und 1280×720.
- Die Uhr zeigt nur Hinweise mit `uhr: true` (Standard: Korrekturrand, Nachträge, Toilette, Fragen).
- Prüfen:
  - Tests für Migration und Bereinigung.
  - Bildschirmfotos hell und dunkel bei 1920×1080, 1280×720 und 390 px, jeweils mit 1 und 4 Kursen.
  - Am Ende per `diff` bestätigen, dass das Original unverändert ist.
  - Nicht committen.
- Beim Anpassen bedenken, was seitdem dazugekommen ist: hilfsmittelfreier Teil, +10 min, ruhige Ansicht, Übergabe per Link/QR (das Übergabeformat muss die neuen Hinweis-Objekte tragen), WC standardmäßig aus.

## Klausur-Uhr: Am Vortag vorbereiten

**Ausgangslage** (geprüft am 12.12.2026):
- Alle Eingaben stehen sofort im `localStorage`. Entlädt Safari auf dem iPad einen Hintergrund-Tab und lädt ihn beim Zurückkehren neu, ist nichts weg. Eine laufende Uhr rechnet nach dem Neuladen richtig weiter (Beginn ist ein fester Zeitstempel). Warnungen, die in die entladene Zeit fielen, kommen nicht nach.
- Vorbereiten am Vortag geht schon: Am Klausurtag verschiebt der Tageswechsel die Beginnzeiten auf heute (gleiche Uhrzeit). Titel, Kurse, Dauer, Zeitverlängerungen, Hinweise und Einstellungen bleiben. Zurückgesetzt werden nur Zeitanpassungen, Pause, WC und geschlossene Kacheln; die Uhr öffnet in der Einrichtung.
- Grenzen:
  - Der Speicher gilt nur für dieses Gerät und diesen Browser. Am Laptop vorbereitet heißt: nichts davon auf dem iPad im Raum.
  - Es gibt nur einen Stand, mehrere Klausuren an verschiedenen Tagen lassen sich nicht nebeneinander vorbereiten.
  - Privates Surfen löscht den Speicher beim Schließen des Tabs.
  - Safari löscht Website-Daten nach 7 Tagen Safari-Nutzung ohne Besuch der Seite. Als Web-App auf dem Home-Bildschirm gilt diese Frist nach bisherigem Wissen nicht (nicht geprüft).
  - Beginn, Dauer und Zeitverlängerung werden erst beim Verlassen des Feldes gespeichert. Wird der Tab genau dann entladen, fehlt dieser eine Wert.

**Vorschläge:**
1. **„Als Link sichern“ in der Einrichtung:** Die Übergabe-Technik (Link mit dem Stand im Fragment, QR-Code) auch vor dem Start anbieten. Den Link kann man als Lesezeichen speichern, mailen, in Teams ablegen oder ausdrucken.
   - Unabhängig vom Gerät, mehrere Klausuren als mehrere Links, übersteht gelöschten Browserspeicher.
   - Anders als bei der Übergabe öffnet so ein Link in der Einrichtung (Zeiten auf heute), nicht direkt in der laufenden Uhr.
2. **Hinweis in der Einrichtung**, z. B. „Am Vortag vorbereitet? Am Klausurtag einfach wieder öffnen, die Zeiten gelten dann für heute.“
3. **Zeitfelder schon beim Tippen speichern** (`input` statt nur `change`), damit kein Wert verloren geht.
4. *Optional, größer:* Datumsfeld „Klausur am“, damit die Uhr am Vortag schon „Beginn morgen 10:15“ zeigt. Mit Punkt 1 vermutlich unnötig.

Offen: im Original oder zuerst in der Testkopie `klausur-uhr-vorbereitung/` umsetzen.
