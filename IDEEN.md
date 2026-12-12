# Geplante Erweiterungen (noch nicht umgesetzt)

Stand: 12.12.2026. Nur gesammelt, nichts davon ist gebaut.

## Startseite

- Den Erläuterungstext unter dem Titel (Lead und „Erstellt von …“) wie die Überschrift fließend an die Seitenbreite anpassen. Bisher ist er fest auf 36rem begrenzt und hat eine feste Schriftgröße.

## Klausur-Uhr: Kachel schließen

- Schreiben mehrere Kurse und ist die Zeit eines Kurses abgelaufen oder haben alle dort abgegeben, soll sich seine Kachel in der Übersicht schließen lassen. Die übrigen Kacheln bekommen dann mehr Platz.

## Klausur-Uhr: Vorbereitungs-Ansicht

Die Idee stammt aus einem anderen Chat mit Claude. Der dort entstandene Prompt muss noch an dieses Projekt angepasst werden.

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
