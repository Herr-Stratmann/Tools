# Klausur-Uhr: Spezifikation für den Nachbau

Stand: 12.12.2026. Diese Datei fasst zusammen, was an der Vorlage `sal1ke.de/tools/k/<CODE>/klausur/` (Beta) ermittelt wurde. Sie ist als Startkontext für Claude Code gedacht.

**Herkunft der Angaben**
- **[Quelltext]** gelesen in `klausur.js` (397 Zeilen) und `klausur.css` (156 Zeilen), beide vom Nutzer als Dateien bereitgestellt.
- **[beobachtet]** am laufenden Seitenaufbau im Browser gesehen.
- **[nicht geprüft]** weder gelesen noch beobachtet.

Referenzdateien, die neben diese Datei gelegt werden sollen: `klausur.js`, `klausur.css`.

## 0. Zweck und Rahmen

- Beamer-Uhr für Klausuren. Pro Kurs eine Karte mit Abgabezeit, Restzeit und Fortschrittsbalken. Zeitverlängerungen erscheinen ohne Namen (Nachteilsausgleich bleibt anonym). Dazu Hinweise an der Tafel, Warn-Einblendungen, optionale WC-Anzeige, Pause und Vollbild.
- Rein clientseitig, keine Server-Kommunikation, Speicherung nur in `localStorage`. Der Datenschutztext der Vorlage verspricht das ausdrücklich und fordert dazu auf, keine Schülernamen einzutragen.
- **Nachbau-Hinweis:** Eigene Implementierung schreiben und den Quelltext der Vorlage nicht 1:1 übernehmen. Falls das Ergebnis veröffentlicht oder weitergegeben wird, vorher Lizenz bzw. Urheber klären. Für die Nutzung an der eigenen Schule genügt ein eigener Nachbau.
- Die Seitenhülle der Vorlage (Kopfleiste mit „Zurück“, „Alle Tools“, „Beta“-Marke, QR-Knopf, Hell/Dunkel) kommt aus gemeinsamen Skripten der Plattform (`kopfleiste.js`, `zurueck.js`, `qr-knopf.js`, `knopfstil.js`). Diese wurden **nicht gelesen** und müssen im Nachbau ersetzt werden.

## 1. Architektur [Quelltext]

- Eine IIFE, Vanilla-JS, kein Framework, kein Build. Zwei Ansichten, die `#app` jeweils komplett ersetzen: `einrichten()` und `uhrZeigen()`.
- Ein Helfer `el(tag, attrs, ...kinder)` baut DOM-Knoten. Attribute: `text` setzt textContent, `on…` hängt Event-Listener an, `false` und `null` werden übersprungen, `true` wird zu einem leeren Attribut.
- Globaler Zustand `S`, geladen über `pruefen(JSON.parse(localStorage))`, gespeichert über `sichern()` (setzt `geaendert`).
- Takt: `setInterval(tick, 250)` nur in der Uhr-Ansicht. `tick()` schreibt Texte, setzt Klassen und prüft Warnungen.
- Seitenelemente, die das HTML vorgeben muss: `#app`, `#ansage` (Einblendung), `#n-hell` (Hell/Dunkel-Knopf). Das HTML selbst (`index.html`) wurde nicht gelesen [nicht geprüft].
- Wiederherstellung: Steht `S.ansicht === 'uhr'`, startet die Seite direkt in der Uhr. So läuft sie nach einem Neuladen weiter, weil `beginn` ein absoluter Zeitstempel ist.

## 2. Datenmodell [Quelltext]

`localStorage['klausuruhr']` enthält:

```
{ titel, kurse[], hinweise[], opt{sek,warn,ton,wc}, ansicht:'einrichten'|'uhr',
  wc: Zeitstempel|null, pause: Zeitstempel|null, geaendert }
Kurs = { id, name, beginn(ms), dauer(min), verl[](min), plus(ms), vplus(ms) }
```

Zusätzlich: `tools-thema` ('light' oder 'dark') für das Theme. Ein weiterer Schlüssel der Plattform ist vorhanden, Inhalt unbekannt.

Grenzen und Standardwerte:

| Größe | Wert |
|---|---|
| Kurse maximal | 6 |
| Zeitverlängerungen je Kurs | 3 (Wert 1–300 min) |
| Hinweise | 6, je max. 90 Zeichen |
| Titel / Kursname | je max. 40 Zeichen |
| Dauer | 5–600 min, Standard 90 |
| plus | ±600 min, vplus 0–600 min |
| Dauer-Chips | 45, 60, 90, 135, 180, 225, 270 min |
| Titel-Chips | Klausur, Klassenarbeit, Test, Lernstandserhebung, Nachschreibtermin |
| Warnschwellen | 30, 10, 5 min vor Ende, dazu 0 |
| Standard-Hinweise | die ersten zwei der sechs Vorlagen-Hinweise |

Die sechs Vorlagen-Hinweise: Name und Datum auf jedes Blatt · Handys aus und in die Tasche · Nur die zugelassenen Hilfsmittel auf dem Tisch · Zur Toilette nur einzeln und mit Abmeldung · Rand lassen und sauber schreiben · Wer fertig ist, bleibt leise sitzen.

Neuer Kurs: `beginn` auf 5 Minuten gerundet, Dauer 90, in der Einrichtung bei „Weiterer Kurs“ mit dem Beginn von Kurs 1 vorbelegt.

## 3. Zeit- und Zustandslogik [Quelltext]

**Formeln**
- `ende = beginn + dauer·60000 + plus`
- `verlEnde(v) = ende + v·60000 + vplus`
- `letztesEnde = max(verlEnde)` über alle Verlängerungen, sonst `ende`
- Bezugszeit `t = S.pause ‖ Date.now()`. Während einer Pause bleibt die Karte stehen, nur die Kopfuhr läuft weiter.

**Kartenzustände** (CSS-Klassen auf `.uhr-karte`)
- `wartet`: `t < beginn`. Zeigt „Beginn hh:mm“ und „in X · Dauer Y“.
- `laeuft`: Restzeit > 10 min.
- `knapp`: Rest ≤ 10 min. `knapp letzte`: Rest ≤ 5 min.
- `um mit-verl`: reguläre Zeit um, aber mindestens eine Verlängerung läuft noch. Text: „Reguläre Zeit ist um.“
- `um`: alles vorbei. Text: „Die Zeit ist um.“ / „Bitte abgeben.“

**Restzeit-Text:** ab 2 Minuten ohne „Sekunden immer zeigen“ gerundet auf ganze Minuten („2 h 49 min“), unter 2 Minuten oder mit Option als `m:ss` bzw. `h:mm:ss`. Sekunden werden aufgerundet (`ceil`).

**Zeitverlängerungs-Zeilen:** je eine Zeile pro Verlängerung. `aktiv`, sobald die reguläre Zeit um ist und die Verlängerung noch läuft. `knapp` bei ≤ 10 min Rest. `um` nach Ende. Vor dem Beginn steht die Gesamtdauer.

**Warnungen**
- Pro Kurs und pro Ende (regulär und je Verlängerung) bei 30, 10, 5 min sowie bei 0. Ein Set `gemeldet` mit Schlüssel `kursId|verl|schwelle` verhindert Wiederholungen.
- Beim Start der Uhr, beim Neuladen und nach dem Schließen von „Zeit anpassen“ werden bereits überschrittene Schwellen vorbelegt (`meldungenVorbelegen`), damit sie nicht nachträglich auslösen.
- Anzeige: Einblendung in `#ansage`, 12 s sichtbar oder per Klick weg, Text mit großem Anfangsbuchstaben, z. B. „Q1 …: noch 10 Minuten“. Mehrere gleichzeitige Meldungen erscheinen als mehrere Zeilen.
- Ton optional: zwei Sinustöne (660 Hz, dann 880 Hz nach 0,28 s) über Web Audio, leise (Gain 0,12).
- Während einer Pause werden keine Warnungen geprüft.

**Pause** (Taste P oder Knopf)
- Start: `S.pause = jetzt`. Weiter: Dauer wird auf volle Minuten aufgerundet (mindestens 1 min) und angehängt: bei Kursen, die schon begonnen haben und deren reguläres Ende noch nicht vorbei war, auf `plus`. Bei Kursen, die nur noch in der Verlängerung laufen, auf `vplus`. Noch nicht begonnene Kurse bleiben unberührt.
- Banner: „Unterbrochen seit hh:mm Uhr. Die Zeit steht, danach wird sie angehängt.“

**Zeit anpassen** (Dialog pro Kurs): −5, −1, +1, +5, +10 min (verändert `plus`, verweigert, wenn das Ende vor den Beginn rutschen würde), „Beginn jetzt“ (Beginn auf die aktuelle Minute, Dauer bleibt, plus und vplus werden 0), „Zurücksetzen“ (nur sichtbar, wenn plus oder vplus ≠ 0). Die Karte zeigt „Zeit angepasst: +X“ bzw. „Zeitverlängerung nach Unterbrechung: +X“.

**WC-Anzeige** (Option): Knopf „WC frei“ bzw. „WC besetzt seit hh:mm (n min)“. Umschalten per Knopf oder Taste W. Nur Status, keine Namen.

**Weitere**
- Vollbild per Taste F oder Knopf. Wake-Lock hält den Bildschirm wach und wird beim Zurückkehren in den Tab neu angefordert.
- Der Beginn in der Einrichtung ist immer „heute um hh:mm“.
- Tageswechsel: Liegt der Beginn irgendeines Kurses nicht auf dem heutigen Tag, werden alle Beginnzeiten auf heute gelegt, plus, vplus, Pause und WC zurückgesetzt und die Ansicht springt zur Einrichtung.
- Tastenkürzel gelten nur in der Uhr-Ansicht, nicht in Eingabefeldern, nicht bei geöffnetem Dialog.
- „Alles zurücksetzen“ nutzt `confirm()`.

## 4. Oberflächen [Quelltext + beobachtet]

**Einrichten** (eine Spalte, max. 60rem): Titel mit Chips → je Kurs eine Karte (Name, Beginn mit „Jetzt“, Dauer mit Chips, Zeitverlängerungen mit „+ Zeitverlängerung“, Vorschau „Abgabe 15:40 Uhr · mit Zeitverlängerung (+10 min) 15:50 Uhr“) → „+ Weiterer Kurs im Raum“ → Hinweise (Textarea, eine Zeile je Hinweis, plus an/aus-Chips) → Einstellungen (4 Häkchen) → „Uhr starten“, „Alles zurücksetzen“ → Datenschutztext.

**Uhr** (volle Breite): Kopf mit Titel links, optional WC-Knopf und Uhrzeit „hh:mm Uhr“ rechts → Pause-Banner → Mitte: Kartenraster, rechts daneben (ab 1100 px) die Hinweise → Leiste unten: „← Einrichten“, „Zeit anpassen“, „Unterbrechen/Weiter“, „Vollbild“.
- Eine Karte: Kursname (bei einem Kurs ohne Namen entfällt der Titel, bei mehreren heißt er „Kurs n“), „Abgabe hh:mm Uhr“, „noch“ plus große Restzeit, Balken, Statuszeile, Zeitverlängerungs-Zeilen, graue Anpassungszeile.
- Klassen am Container: `.einzeln` bei 1 Kurs, `.viele` ab 4 Kursen (dann kompaktere Karten, 3 Spalten ab 1000 px, Hinweise als Zeile unter den Karten), `n1`…`n4` werden gesetzt, haben aber im gelesenen CSS keine Regeln. Die Spalten ergeben sich aus `repeat(auto-fit, minmax(min(100%, 22rem), 1fr))`.
- Die untere Leiste ist halbtransparent (55 %) und wird bei Hover oder Fokus voll sichtbar.

**Beobachtet am laufenden System** (1084×710)
- Zwei Karten nebeneinander mit „noch 2 h 49 min“ und „noch 2 h 9 min“, darunter ein Balken mit Verlaufsfüllung, die Zeitverlängerungs-Zeile gestrichelt umrandet.
- Pause: Warnband oben, Restzeiten blieben stehen, nach „Weiter“ hatten beide Kurse +1 min und die Zeile „Zeit angepasst“.
- „Zeit anpassen“: Dialog wie beschrieben, +5 min wirkte sofort (Abgabe 15:46, +6 min).
- Dunkelmodus: dunkelblauer Hintergrund, cyanfarbene Restzeit.

## 5. Design-System [Quelltext CSS]

**Tokens (hell):** `--bg #f3f7fb`, `--surface #fff`, `--fg #0e1a29`, `--muted #566779`, `--line #d6e0ea`, `--akz #1673B8`, `--akz-fg #fff`, `--akz-soft #e2f0fa`, `--warm #b26a00`, `--warm-soft #fff3dc`, `--verlauf linear-gradient(135deg,#2187ff,#45beda 55%,#60eac7)`.
**Tokens (dunkel):** `--bg #0a111d`, `--surface #111b2b`, `--fg #e7eef7`, `--muted #93a5b9`, `--line #22324a`, `--akz #45beda`, `--akz-fg #06222e`, `--akz-soft #13324a`, `--warm #ffc247`, `--warm-soft #3a2c10`.
Dunkel greift per `prefers-color-scheme`, solange `data-theme` nicht `light` ist. `data-theme` auf `<html>` überschreibt das, gespeichert in `tools-thema`.

**Schriften:** Text `Inter, "Segoe UI", system-ui…`, Überschriften und Zahlen `"Avenir Next", "Segoe UI", system-ui…` (Gewicht 700–800, `tabular-nums`). Keine Webfont-Dateien erkennbar [nicht geprüft].

**Skalierung:** Basisgröße `html{font-size:clamp(16px, .5vw + 12px, 20px)}`. Alles Weitere in `rem` bzw. `clamp()`. Die große Restzeit nutzt Container-Query-Einheiten (`.uhr-karte{container-type:inline-size}`, Zeichengröße `clamp(2.2rem, 24cqi, 10rem)`, bei langem Text 14cqi). Das ist der Kern der Beamer-Lesbarkeit.

**Zustandsfarben:** `knapp` färbt Rahmen und Restzeit mit `--warm`. `letzte` (≤ 5 min) hinterlegt die Karte mit `--warm-soft`. `um` wird grau, bei fertig ohne Verlängerung zusätzlich 72 % Deckkraft. `wartet` zeigt die Restzeit in `--fg` und den Balken mit 40 %.

**Balken:** Ein `span` mit `transform:scaleX(var(--anteil))` und 0,9 s linearer Transition, bei `prefers-reduced-motion` ohne Animation.

**Sonstiges:** Knöpfe 2,6 rem hoch (klein 2,2 rem), Hauptknopf mit Verlaufsfüllung. Fokusring 3 px `--akz`. `[hidden]` erzwingt `display:none`. Druckansicht blendet Leisten und Einblendung aus. Einblendung `#ansage` ist unten mittig fixiert, 2 px `--warm`-Rahmen, Schrift bis 2,6 rem. Dialog `dialog.anpassen` mit Abdunklung `rgba(5,10,20,.5)`. Mobil unter 520 px wird die Zweier-Reihe einspaltig.

## 6. Auffälligkeiten und Entscheidungen für den Nachbau

1. **Kürzel-Konflikt [beobachtet]:** Die Taste `p` löste die Pause aus und öffnete zusätzlich den QR-Dialog der Plattform. Ursache nicht untersucht. Im Nachbau entfällt der QR-Dialog oder bekommt ein anderes Kürzel.
2. **Zeitquelle:** Es zählt nur `Date.now()` des Geräts, keine Synchronisation. Wer Genauigkeit braucht, sollte das beachten.
3. **Tageswechsel löscht Anpassungen:** Ein Neuladen am Folgetag setzt Pause, plus und vplus zurück. Das ist gewollt, sollte aber bewusst übernommen werden.
4. **Klausur über Mitternacht** ist nicht vorgesehen, weil der Beginn immer „heute“ ist [Quelltext].
5. **`confirm()`** beim Zurücksetzen blockiert Automatisierung und Tests. Besser ein eigener Dialog.
6. **Standard `opt.wc`:** `standard()` setzt true, `pruefen()` wertet gespeicherte Werte mit „außer false“ aus. Bei fehlendem Wert ist WC also an. Der Speicherstand des Testers hatte WC aus.
7. **Barrierefreiheit:** Die Einblendung wird per `hidden` ein- und ausgeblendet. Ob `#ansage` im HTML ein `aria-live` trägt, ist [nicht geprüft]. Im Nachbau ergänzen.
8. **Ab 4 Kursen** schaltet `.viele` auf das kompakte Layout um. Die Klassen `n1`…`n4` sind im CSS ungenutzt und können im Nachbau entfallen.

## 7. Nicht geprüft

- Die Warn-Einblendung samt Ton, die WC-Anzeige und das Vollbild wurden **nicht zur Laufzeit gesehen**, nur im Quelltext gelesen.
- `index.html`, `kopfleiste.js`, `zurueck.js`, `qr-knopf.js`, `knopfstil.js` nicht gelesen. Die Gestaltung von Kopfleiste und QR-Dialog ist nur aus Screenshots bekannt.
- Verhalten bei Tageswechsel, mehreren Browser-Tabs gleichzeitig (kein `storage`-Listener im Quelltext) und auf Tablets.

## 8. Vorschlag für den Start in Claude Code

1. Neues Verzeichnis anlegen, diese Datei als `SPEC.md` hineinlegen, die beiden Referenzdateien in `reference/` ablegen.
2. Zuerst die gewünschten Änderungen klären und unten eintragen (zum Beispiel andere Warnschwellen, mehr als 6 Kurse, Pause nur für einzelne Kurse, anderes Design, Schulfarben, Logo, eigene Hinweise).
3. Ziel: eine einzelne `index.html` mit eingebettetem CSS und JS, offline lauffähig, ohne externe Anfragen.
4. Abnahme: Zeitlogik (Formeln, Pause, Anpassungen, Tageswechsel) mit Tests absichern, Warnungen und Pause per simulierter Uhr prüfen, Layout bei 1280×720, 1920×1080 und 390 px Breite ansehen.

### Gewünschte Anpassungen (vom Nutzer auszufüllen)

- …

## 9. Umsetzung im Nachbau (Stand 12.12.2026)

Eigene Implementierung in `klausur-uhr/index.html` (CSS und JS eingebettet). Die Referenzdateien `klausur.js` und `klausur.css` lagen nicht vor; gebaut wurde allein nach dieser Spezifikation.

**Design:** CJD Corporate Design statt des Vorlagen-Designs. Gemeinsame Basis in `assets/cjd.css` (Tokens, Open Sans lokal, Kopfleiste, Knöpfe), damit weitere Werkzeuge dieselbe Hülle nutzen. Keine Verläufe: Balken und Hauptknopf sind flächig. Die Eskalation läuft über Blau statt Orange (CJD hat keine Warnfarbe): `knapp` = Karte in Blau 10 % mit blauem Rahmen, `letzte` = Karte vollflächig CJD-Blau mit weißer Schrift. Aktive Zeitverlängerung grün umrandet. Die Warn-Einblendung ist als Infofahne gestaltet.

**Abweichungen von der Vorlage**
1. Gleiche Zeitverlängerungen eines Kurses werden nur einmal angezeigt (weniger Rückschluss auf einzelne Personen).
2. Warnungen der Zeitverlängerung kommen erst, wenn die reguläre Zeit um ist (sonst gleichzeitig „noch 10“ und „noch 30“). Schwellen, die vor dem Beginn lägen (z. B. „noch 30 min“ bei einem 20-Minuten-Test), entfallen.
3. Schläft der Tab und mehrere Schwellen sind auf einmal fällig, erscheint nur die jüngste; verspätete Meldungen (Ende schon vorbei) werden still verbucht.
4. Nach Pause und „Zeit anpassen“ werden die Meldungen neu vorbelegt: Schwellen, die durch mehr Zeit wieder in der Zukunft liegen, melden sich erneut.
5. Beginn in der Einrichtung ändern setzt `plus` und `vplus` dieses Kurses zurück.
6. „Alles zurücksetzen“ nutzt einen eigenen Dialog statt `confirm()`.
7. `#ansage` trägt `role="status"` und `aria-live="assertive"`. Kein QR-Dialog, daher kein Konflikt mit Taste P.
8. `storage`-Listener: Änderungen aus einem zweiten Tab werden übernommen.
9. Hinweise stehen rechts nur bei einem Kurs (ab 1100 px) oder zwei bis drei Kursen (ab 1600 px), sonst als Zeile unter den Karten, damit am Beamer alles auf eine Seite passt. Bei einem Kurs füllt die Karte die ganze Höhe.
10. Klassen `n1`…`n4` werden für diese Layout-Regel genutzt.

### Erweiterungen (Wünsche vom 12.12.2026)

**Hilfsmittelfreier Teil (Mathematik):** Pro Kurs zuschaltbar. Eingabe als Dauer (`hmf` in Minuten, 5 bis Gesamtdauer − 5) oder als Abgabezeit. Daraus `hmfEnde = beginn + hmf + hplus`. Bis dahin zählt die Karte die Restzeit bis zur Abgabe des hilfsmittelfreien Teils („noch für den hilfsmittelfreien Teil“, darunter klein „Abgabe mit Hilfsmitteln hh:mm Uhr“). Danach wechselt sie auf die Gesamtzeit und zeigt „Hilfsmittelfreier Teil abgegeben um hh:mm Uhr“. Der Balken trägt eine Marke an der Abgabe des ersten Teils. Warnungen: 30, 10 und 5 Minuten vor der Abgabe des hilfsmittelfreien Teils (soweit nach dem Beginn) sowie bei der Abgabe selbst („Jetzt die Hilfsmittel ausgeben.“). Schwellen der Gesamtzeit, die vor dieser Abgabe lägen, entfallen.
- Pause im ersten Teil verschiebt beide Abgaben (`hplus` und `plus`), danach nur noch das Ende. „Zeit anpassen“ ebenso. Die Abgabe des ersten Teils darf nie an oder hinter das Gesamtende rutschen.
- Zeitverlängerungen (Nachteilsausgleich) gelten nur für das Gesamtende, nicht für den hilfsmittelfreien Teil (so vom Nutzer bestätigt).

**+10 min (5 min Organisationszeit, 5 min Pause):** Häkchen pro Kurs (`org`). Die Schreibzeit endet nur 5 Minuten später: `grundEnde = beginn + dauer + 5`. Die Karte vermerkt „Schreibzeit inkl. 5 min Pause“.

**Abgabezeit statt Dauer:** Neben der Dauer steht „oder Abgabe um“. Die Eingabe wird in eine Dauer umgerechnet (bei +10 min abzüglich 5 Minuten). Vorgegebene Dauern: 45, 60, 90, 135, 150, 180, 210, 225, 240, 255, 285, 300, 315 min.

**Übergabe an die nächste Aufsicht:** Knopf „Übergeben“ in der Uhr. Der vollständige Stand (Kurse, Beginn, Anpassungen, Pause, Zeitverlängerungen, Hinweise, Einstellungen, WC) steckt komprimiert im Fragment des Links: `#uebergabe=1.<base64url(deflate-raw(JSON))>` (Rückfall ohne Kompression: `0.<base64url(JSON)>`). Das Fragment geht an keinen Server. Der Dialog zeigt den Link und einen QR-Code (eigener Encoder, Byte-Modus, Fehlerkorrektur M bzw. L bei langen Links). Das empfangende Gerät fragt nach („Übernehmen?“), entfernt das Fragment aus der Adresszeile und startet die Uhr. Es ist eine Momentaufnahme: Spätere Änderungen auf dem alten Gerät werden nicht übertragen. Beide Geräte brauchen die richtige Uhrzeit.

**WC-Anzeige:** Standardmäßig aus (`opt.wc` nur bei gespeichertem `true` an). Der besetzte Zustand war unlesbar (weiße Schrift auf weißem Grund, weil die allgemeine Knopf-Regel stärker war). Behoben.

**Zuverlässige Klicks:** Der Sekundentakt ersetzte bisher die Textknoten in Knöpfen (WC, Unterbrechen). Safari und Firefox verwerfen einen Klick, wenn der gedrückte Knoten zwischen Drücken und Loslassen ersetzt wird. Jetzt wird nur der Text des vorhandenen Knotens geändert. Das Abblenden der unteren Leiste gilt nur noch bei Geräten mit Maus (`hover: hover`).

**Ruhige Ansicht** (`opt.ruhig`, Standard aus): Um den Countdown-Druck zu senken, steht die aktuelle Uhrzeit groß in der Mitte. Die Karten zeigen nur Abgabezeiten und als Information „Beginn hh:mm Uhr · Dauer …“ (bei hilfsmittelfreiem Teil „davon … hilfsmittelfrei“), Zeitverlängerungen mit ihrer Abgabezeit. Keine Restzeit, kein Balken, keine Eskalationsfarben. Warn-Einblendungen bleiben (abschaltbar über „Warnungen einblenden“). Umschalten in der Uhr per Knopf „Ruhige Ansicht“ / „Restzeit zeigen“ oder Taste U, voreinstellbar in der Einrichtung. Die Wahl wird gespeichert und bei der Übergabe mitgegeben.

**Kachel schließen:** Bei mehreren Kursen trägt jede Kachel oben rechts „Schließen“ (für Kurse, deren Zeit um ist oder in denen alle abgegeben haben). Ist die Zeit um, schließt sie sofort, sonst erst nach Rückfrage. Die übrigen Kacheln rücken zusammen und werden größer (Layout richtet sich nach der Zahl der offenen Kacheln). Die letzte offene Kachel lässt sich nicht schließen. Geschlossene Kurse (`zu: true` am Kurs) melden keine Warnungen mehr, werden bei Pause und Anpassung aber weiter mitgeführt. Zurückholen über den Knopf „Geschlossene Kurse (n)“ in der Leiste oder in der Einrichtung („Wieder zeigen“). Der Zustand wird gespeichert, bei der Übergabe mitgegeben und beim Tageswechsel zurückgesetzt.

**Kopfleiste:** ohne Logo, Absender „Werkzeuge für den Unterricht“ (ohne Schulnamen).

**Tests:** `npm install`, dann `npm test` (Zeitlogik, Warnungen, Pause, Anpassen, WC, Neuladen, Tageswechsel, hilfsmittelfreier Teil, +10 min, Kachel schließen, Übergabe-Link, QR-Code gelesen mit jsQR; simulierte Uhr über Playwright). Mit `--bilder` entstehen Bildschirmfotos in `tests/bilder/` (1280×720, 1920×1080, 390 px).

## 10. Kopie mit Vorbereitungs-Ansicht (`klausur-uhr-vorbereitung/`, Stand 12.12.2026)

Kopie von `klausur-uhr/` zum Vergleich, das Original bleibt unverändert.

**Speicher:** eigener Schlüssel `klausuruhr-vorbereitung`. Fehlt er, werden einmalig Titel, Kurse, Einstellungen und Hinweise aus `klausuruhr` gelesen (Ansicht, Pause und WC nicht). In `klausuruhr` wird nie geschrieben.

**Ablauf:** `ansicht = 'einrichten' | 'vorbereitung' | 'uhr'`, gespeichert und nach dem Neuladen wiederhergestellt. Einrichten → „Vorbereitung zeigen“ → „Klausur starten“ → Uhr; „Uhr starten“ geht weiterhin direkt zur Uhr. Die Uhr-Leiste hat „← Vorbereitung“. Keiner der Wechsel verändert Zeiten. Tageswechsel führt zu „Einrichten“. In der Vorbereitung gilt nur Taste F.

**Hinweise:** `[{ text (≤ 90), gruppe: 'vorher' | 'waehrend', uhr: boolean }]`, höchstens 12, davon höchstens 6 mit `uhr: true` (überzählige verlieren beim Laden das Häkchen, die ersten behalten es). Alte Zeichenketten werden zu `{ text, gruppe: 'waehrend', uhr: true }`. Ungültige Gruppe → `'waehrend'`, leere oder ungültige Einträge fallen weg. Neuer Zustand: zwölf Standardhinweise (7 „Vor dem Start“, 5 „Während der Arbeit“, 4 davon in der Uhr). Die Übergabe per Link/QR trägt die Objekte mit.

**Einrichten:** Listeneditor statt Textfeld: Text mit Zähler (ab 80 Zeichen rot), Gruppe, „In der Uhr zeigen“ (bei 6 gesperrt, mit Hinweis), „Entfernen“, „+ Hinweis“, „Standardhinweise laden“ (eigener Dialog).

**Vorbereitung:** Kopf nur mit Titel und Uhrzeit, bei gleichem Beginn aller Kurse zusätzlich „Beginn hh:mm Uhr“. Keine Kursnamen, keine Abgabezeiten. Zwei Spalten „Vor dem Start“ / „Während der Arbeit“; fehlt eine Gruppe, nutzt die andere die volle Breite. Ab 900 px Breite sucht `vorbereitungEinpassen()` die größte Schrift, bei der nichts abgeschnitten wird, und dazu das Spaltenverhältnis (30–70 %), das die größte Schrift erlaubt. Erneut bei Größenänderung, Vollbild und nach dem Laden der Schrift. Unter 900 px untereinander, die Seite darf scrollen. Gemessen: Standardhinweise 38,6 px (1920×1080) bzw. 24,3 px (1280×720); 12 × 90 Zeichen 6/6 33,7 bzw. 22,1 px, 10/2 27,6 bzw. 18,1 px.

**Uhr:** zeigt nur Hinweise mit `uhr: true`, sonst unverändert. Warnungen werden nur in der Uhr geprüft: Schwellen, die während der Vorbereitung überschritten werden, meldet die Uhr danach nicht nach.

**Tests:** `node tests/klausur-uhr-vorbereitung.test.mjs` (mit `--bilder` Bildschirmfotos in `tests/bilder/vorbereitung/`).
