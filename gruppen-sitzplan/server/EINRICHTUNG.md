# Auslosen per QR-Code ohne Namen

Alle scannen denselben QR-Code und sehen sofort ihre Gruppe. Damit die Gruppen gleich groß werden, muss eine gemeinsame Stelle mitzählen. Das macht `platz.php`. Ohne diese Einrichtung bleibt der bisherige Weg: Die Einteilung steckt im QR-Code, und jede Person tippt auf ihren Namen.

## Voraussetzung

Ein Webspace mit PHP ab 7.4 und HTTPS. Eine Datenbank ist nicht nötig.

## Schritte

1. Den Ordner `server` auf den Webspace laden. `platz.php` legt darin beim ersten Auslosen den Ordner `daten` an und braucht dafür Schreibrechte.
2. In `gruppen-sitzplan/konfig.js` bei `auslosen` die Adresse eintragen, zum Beispiel `'https://example.org/server/platz.php'`. Liegt die ganze Seite auf dem Webspace, reicht `'server/platz.php'`.
3. Liegt das Werkzeug auf einer anderen Adresse als `https://herr-stratmann.github.io`, diese oben in `platz.php` bei `ERLAUBT` ergänzen.

## Was der Server speichert

- Je Auslosung: Zahl der Plätze je Gruppe und eine Prüfsumme der zufälligen Kennung jedes Geräts. Keine Namen, keine Klasse, kein Arbeitsauftrag.
- Beim Beenden wird die Auslosung gelöscht, sonst beim nächsten Auslosen nach 12 Stunden.
- Wie bei jeder Webseite kann der Anbieter IP-Adressen in seinen Protokollen speichern. Das gehört in die Prüfung durch die Schule.

## Grenzen

- „Nicht zusammen“, „gemischt“ und „andere Partner“ gelten hier nicht, weil der Server niemanden kennt.
- Wer in einem privaten Fenster oder mit einem zweiten Gerät scannt, bekommt einen weiteren Platz. Die Seite zeigt an, wenn mehr Plätze vergeben sind, als Personen da sind.
