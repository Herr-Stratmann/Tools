/* Rechen- und Textgrundlage der Werkbank. Keine Oberfläche, keine Speicherung.
   Regeln stehen mit Fundstelle dabei. Minuten sind Annahmen und in der Oberfläche änderbar. */
(function (welt) {
  "use strict";
  const HJ = ["EF.1", "EF.2", "Q1.1", "Q1.2", "Q2.1", "Q2.2"];

  /* Kriterien: Vorschläge dieser Seite. bereich: bei Produkten im Projektkurs zählen nur
     fachlich-inhaltliche Qualität und Vorstellung (APO-GOSt § 14 Abs. 6 Satz 3). */
  const KRIT = {
    fach: { n: "Fachliche Richtigkeit und Tiefe", b: "inhalt", t: ["Die Fachinhalte sind richtig, vollständig und in ihren Zusammenhängen erklärt.", "Die Fachinhalte sind überwiegend richtig. Einzelne Zusammenhänge bleiben unerklärt.", "Wichtige Fachinhalte fehlen oder sind falsch dargestellt."] },
    raum: { n: "Raumbezug und Maßstab", b: "inhalt", t: ["Der Raum ist genau verortet und auf passenden Maßstabsebenen untersucht.", "Der Raum ist verortet. Die Maßstabsebenen werden nur teilweise genutzt.", "Der Bezug zum konkreten Raum bleibt unklar."] },
    frage: { n: "Fragestellung und roter Faden", b: "inhalt", t: ["Eine klare Fragestellung führt durch die ganze Arbeit und wird beantwortet.", "Die Fragestellung ist erkennbar, wird aber nicht durchgehend verfolgt.", "Eine leitende Fragestellung fehlt oder wird nicht beantwortet."] },
    beleg: { n: "Material und Belege", b: "inhalt", t: ["Das Material ist passend ausgewählt, ausgewertet und durchgehend belegt.", "Das Material passt. Auswertung oder Belege haben Lücken.", "Aussagen stehen überwiegend ohne ausgewertetes Material oder Beleg."] },
    methode: { n: "Methodisches Vorgehen", b: "inhalt", t: ["Das Vorgehen passt zur Fragestellung und wird mit seinen Grenzen begründet.", "Das Vorgehen ist nachvollziehbar. Seine Grenzen werden kaum bedacht.", "Das Vorgehen passt nicht zur Fragestellung oder ist nicht nachvollziehbar."] },
    urteil: { n: "Urteil und Reflexion", b: "inhalt", t: ["Das Urteil ist nach Kriterien begründet und berücksichtigt andere Positionen.", "Ein Urteil liegt vor. Kriterien oder Gegenpositionen sind nur angedeutet.", "Ein begründetes Urteil fehlt."] },
    ki: { n: "Umgang mit Quellen und KI", b: "inhalt", t: ["Quellen und KI-Nutzung sind offengelegt, die Ergebnisse geprüft und eingeordnet.", "Quellen und KI-Nutzung sind genannt, die Prüfung der Ergebnisse bleibt knapp.", "Quellen oder KI-Nutzung sind nicht nachvollziehbar offengelegt."] },
    sprache: { n: "Sprachliche Leistung in der Zielsprache", b: "inhalt", e: 1, t: ["Die Zielsprache wird sicher, variabel und weitgehend korrekt verwendet.", "Die Zielsprache wird verständlich verwendet. Fehler stören stellenweise.", "Sprachliche Mängel erschweren das Verständnis deutlich."] },
    produkt: { n: "Gestaltung des Produkts", b: "inhalt", t: ["Die Gestaltung macht den Inhalt schneller verständlich und passt zur Zielgruppe.", "Die Gestaltung ist zweckmäßig, lenkt aber stellenweise vom Inhalt ab.", "Die Gestaltung erschwert das Verständnis."] },
    vortrag: { n: "Vorstellung", b: "vorstellung", e: 1, t: ["Die Vorstellung ist frei, klar gegliedert und fachsprachlich sicher.", "Die Vorstellung ist verständlich. Fachsprache oder freies Sprechen sind noch unsicher.", "Die Vorstellung ist schwer nachvollziehbar oder überwiegend abgelesen."] },
    gespraech: { n: "Fachgespräch", b: "vorstellung", e: 1, t: ["Rückfragen werden sicher beantwortet und in größere Zusammenhänge gestellt.", "Rückfragen zum eigenen Thema werden beantwortet. Bei Zusammenhängen ist Hilfe nötig.", "Rückfragen zur eigenen Arbeit können kaum beantwortet werden."] }
  };
  const FRAGEN = [
    "An welcher Stelle haben Sie Ihren Plan geändert, und warum?",
    "Welche Aussage in Ihrer Arbeit ist am schwächsten belegt?",
    "Wer würde Ihrem Ergebnis widersprechen, und mit welchem Argument?",
    "Was würde sich ändern, wenn Sie einen anderen Fall untersucht hätten?",
    "Welches Ergebnis einer Quelle oder einer KI haben Sie verworfen, und weshalb?",
    "Mit welchem Thema aus dem Unterricht hängt Ihr Ergebnis zusammen?"
  ];
  const std = (g, d, s, k, e) => ({ grenze: g, dauer: d, sicht: s, krit: k, auftrag: e });
  /* Formate. Geographie nach KLP Geographie Kap. 3, S. 40. Projektkurs: Beispiele nach Handreichung Projektkurse S. 23.
     Aufträge, Umfangsgrenzen und Minuten sind Vorschläge dieser Seite. */
  const FORMATE = {
    karte: { f: "geo", v: "praktisch", n: "Erstellung und Präsentation einer digitalen Karte", ...std("Eine Karte mit höchstens sechs Einträgen, je Eintrag höchstens 60 Wörter und eine Quelle.", 10, 10, ["fach", "raum", "beleg", "urteil", "vortrag", "gespraech"], ["Stellen Sie die naturräumlichen und die vom Menschen geschaffenen Merkmale des Raumes in einer digitalen Karte dar.", "Erläutern Sie an den Einträgen, wie diese Merkmale zusammenwirken.", "Beurteilen Sie bei der Präsentation eine Maßnahme oder Nutzung im Raum nach selbst gewählten fachlichen Kriterien."]) },
    disputation: { f: "geo", v: "mündlich", n: "Präsentation und Disputation", ...std("Eine Folie oder ein Plakat als Stütze, dazu eine These in einem Satz.", 12, 3, ["fach", "frage", "urteil", "vortrag", "gespraech"], ["Stellen Sie den raumbezogenen Konflikt und die beteiligten Positionen dar.", "Erläutern Sie die Ursachen und Folgen des Konflikts mit ausgewähltem Material.", "Vertreten Sie Ihre These und setzen Sie sich in der Disputation mit Gegenargumenten auseinander."]) },
    fachgespraech: { f: "geo", v: "mündlich", n: "Materialbasiertes Fachgespräch", ...std("Drei Materialien und eine Stichwortkarte.", 12, 0, ["fach", "raum", "beleg", "urteil", "gespraech"], ["Beschreiben Sie die Kernaussagen der Materialien.", "Erklären Sie die dargestellten Zusammenhänge mit Ihrem Wissen aus dem Unterricht.", "Nehmen Sie zu der Problemstellung begründet Stellung."]) },
    exkursion: { f: "geo", v: "praktisch", n: "Planung und Durchführung einer Exkursion", ...std("Ein Standort je Person, je Standort eine Seite Planung mit Karte und Leitfrage.", 12, 10, ["fach", "raum", "methode", "urteil", "vortrag", "gespraech"], ["Stellen Sie die Lage und die Merkmale Ihres Standorts dar.", "Erläutern Sie vor Ort an Beobachtungen, welche Prozesse den Raum prägen.", "Beurteilen Sie, wie weit der Standort die Leitfrage der Exkursion beantwortet."]) },
    befragung: { f: "geo", v: "praktisch", n: "Durchführung und Aufbereitung einer Expertenbefragung", ...std("Höchstens acht Fragen, Ergebnis auf höchstens einer Seite.", 10, 12, ["fach", "methode", "beleg", "urteil", "ki", "gespraech"], ["Stellen Sie das Problem und die Auswahl der befragten Person dar.", "Werten Sie die Aussagen aus und vergleichen Sie sie mit einer weiteren Quelle.", "Beurteilen Sie, wie aussagekräftig die Befragung für Ihre Fragestellung ist."]) },
    ausarbeitung: { f: "geo", v: "schriftlich", n: "Schriftliche Ausarbeitung zu einer räumlich begrenzten Fragestellung", ...std("Höchstens 600 Wörter, eine Karte oder Grafik, höchstens fünf Quellen.", 6, 15, ["fach", "raum", "frage", "beleg", "urteil", "gespraech"], ["Stellen Sie den Raum und das Problem dar.", "Analysieren Sie die Ursachen mit ausgewähltem Material.", "Beurteilen Sie eine mögliche Lösung für diesen Raum."]) },
    m: { f: "anders", v: "mündlich", n: "Mündliches Format", ...std("Eine Folie als Stütze.", 12, 3, ["fach", "frage", "urteil", "vortrag", "gespraech"], ["Stellen Sie den Sachverhalt dar.", "Erläutern Sie die Zusammenhänge mit ausgewähltem Material.", "Beurteilen Sie die Problemstellung nach fachlichen Kriterien."]) },
    p: { f: "anders", v: "praktisch", n: "Praktisches Format", ...std("Ein Produkt mit einer Seite Erläuterung.", 10, 10, ["fach", "methode", "produkt", "urteil", "vortrag", "gespraech"], ["Stellen Sie die Aufgabe und Ihren Lösungsweg dar.", "Erläutern Sie Ihre fachlichen Entscheidungen.", "Beurteilen Sie Ihr Ergebnis nach fachlichen Kriterien."]) },
    s: { f: "anders", v: "schriftlich", n: "Schriftliches Format", ...std("Höchstens 600 Wörter und fünf Quellen.", 6, 15, ["fach", "frage", "beleg", "urteil", "ki", "gespraech"], ["Stellen Sie den Sachverhalt dar.", "Analysieren Sie ihn mit ausgewähltem Material.", "Beurteilen Sie die Problemstellung nach fachlichen Kriterien."]) },
    video: { f: "pjk", v: "Produkt", n: "Erklärvideo", ...std("Höchstens fünf Minuten, dazu ein Quellenblatt.", 12, 10, ["fach", "frage", "beleg", "urteil", "produkt", "vortrag", "gespraech"], ["Stellen Sie die Fragestellung Ihres Teilprojekts dar.", "Erläutern Sie die fachlichen Zusammenhänge, die zu Ihrem Ergebnis führen.", "Beurteilen Sie Ihr Ergebnis und nennen Sie seine Grenzen."]) },
    podcast: { f: "pjk", v: "Produkt", n: "Podcast", ...std("Höchstens acht Minuten, dazu ein Quellenblatt.", 12, 12, ["fach", "frage", "beleg", "urteil", "produkt", "vortrag", "gespraech"], ["Stellen Sie die Fragestellung Ihres Teilprojekts dar.", "Erläutern Sie die fachlichen Zusammenhänge und verschiedene Sichtweisen.", "Beurteilen Sie Ihr Ergebnis und nennen Sie seine Grenzen."]) },
    website: { f: "pjk", v: "Produkt", n: "Website", ...std("Höchstens drei Seiten mit zusammen 900 Wörtern.", 12, 15, ["fach", "frage", "beleg", "urteil", "produkt", "vortrag", "gespraech"], ["Stellen Sie die Fragestellung Ihres Teilprojekts dar.", "Erläutern Sie Ihre Ergebnisse mit Material und Belegen.", "Beurteilen Sie Ihr Ergebnis und nennen Sie seine Grenzen."]) },
    podium: { f: "pjk", v: "Produkt", n: "Podiumsdiskussion", ...std("Eine Rolle je Person, dazu eine Seite Positionspapier.", 20, 4, ["fach", "beleg", "urteil", "vortrag", "gespraech"], ["Stellen Sie die Positionen zum Thema dar.", "Erläutern Sie die Interessen und Argumente hinter Ihrer Position.", "Beurteilen Sie nach der Diskussion, welche Argumente tragen."]) },
    ausstellung: { f: "pjk", v: "Produkt", n: "Schülerausstellung", ...std("Eine Station je Gruppe mit höchstens 200 Wörtern Text.", 12, 8, ["fach", "frage", "beleg", "urteil", "produkt", "vortrag", "gespraech"], ["Stellen Sie die Fragestellung Ihrer Station dar.", "Erläutern Sie Ihre Exponate und Materialien.", "Beurteilen Sie Ihr Ergebnis und nennen Sie seine Grenzen."]) }
  };
  const STUFEN = [["sehr gut", 14], ["gut", 11], ["befriedigend", 8], ["ausreichend", 5], ["mangelhaft", 2], ["ungenügend", 0]];

  /* Strukturobligatorik der Projektkurse, VV 7.2 */
  const ELEMENTE = ["Einführung in Ziele, Inhalte und Leistungskriterien", "Einführung in Kriterien der Präsentationsprüfung", "Entwicklung wissenschaftspropädeutischer Kompetenzen", "Entwicklung von Kompetenzen zum Projektkursrahmenthema mit Referenzfachbezügen", "Findung der Individual- beziehungsweise Gruppenthemen", "Erarbeitung der Individual- und Gruppenprodukte", "Vorstellung der Individual- und Gruppenprodukte"];

  function neu(art) {
    const pjk = art === "pjk", id = pjk ? "video" : "karte";
    return mitFormat({ art, hj: pjk ? 4 : 2, fach: "geo", thema: pjk ? "Klimaanpassung in unserer Region" : "Natur- und Kulturraum Ahrtal", n: pjk ? 18 : 8, g: pjk ? 3 : 1, nachweise: 2,
      korr: 30, vorb: pjk ? 180 : 120, teilen: 1, runden: 1, berMin: 8, berOrt: "aussen", abOrt: "stunde", sichtWann: "vorher", bew: "danach", bewMin: 12, wochen: pjk ? 18 : 3,
      leit: "", mat: "", abl: "", erw: "", uv: "", hinweis: "", abnahme: "", namen: null, ber: {}, noten: {}, eigen: "" }, id);
  }
  function mitFormat(v, id) {
    const f = FORMATE[id];
    return Object.assign(v, { format: id, grenze: f.grenze, dauer: f.dauer, sicht: f.sicht, auftrag: f.auftrag.slice(), krit: f.krit.map(k => ({ k, w: 1, e: !!KRIT[k].e })) });
  }
  const einheiten = v => Math.ceil(v.n / v.g);
  /* Zusätzliche Zeit je weiterer Person: Annahme. Bei Gruppen muss auch die Einzelleistung sichtbar werden (§ 14 Abs. 6 Satz 2). */
  const dauerFuer = (v, personen) => v.dauer + (personen - 1) * 4;
  function teile(v) {
    if (v.namen) return v.namen;
    const r = []; for (let i = 0; i < v.n; i++) { const u = Math.floor(i / v.g); (r[u] = r[u] || []).push("P" + (i + 1)); } return r;
  }
  /* Minuten der Lehrkraft. ort: schreibtisch = außerhalb des Unterrichts, stunde = im Unterricht. */
  function zeit(v) {
    const u = teile(v), n = u.length, ab = u.reduce((s, x) => s + dauerFuer(v, x.length) + 2, 0);
    const beraten = v.art === "pjk" ? 0 : v.runden * v.berMin * n;
    return [
      { k: "vorb", n: "Aufgabe vorbereiten", m: Math.round(v.vorb / v.teilen), ort: "schreibtisch" },
      { k: "ber", n: "Beraten", m: beraten, ort: v.berOrt === "stunde" ? "stunde" : "schreibtisch" },
      { k: "sicht", n: "Produkte ansehen", m: v.sichtWann === "dabei" ? 0 : v.sicht * n, ort: "schreibtisch" },
      { k: "ab", n: "Vorstellung und Gespräch", m: ab, ort: v.abOrt === "stunde" ? "stunde" : "schreibtisch" },
      { k: "bew", n: "Bewertung schreiben", m: (v.bew === "live" ? 2 : v.bewMin) * v.n, ort: "schreibtisch" }
    ];
  }
  const summe = (z, ort) => z.filter(x => x.ort === ort).reduce((s, x) => s + x.m, 0);
  const deckel = v => v.n * v.korr;
  /* Termine zur Vorstellung: ganze Gruppen je 45-Minuten-Stunde, 5 Minuten für Beginn und Schluss. */
  function stunden(v) {
    const r = []; let frei = -1;
    teile(v).forEach((x, i) => { const d = dauerFuer(v, x.length) + 2; if (frei < d) { r.push([]); frei = 40; } r[r.length - 1].push(i); frei -= d; });
    return r;
  }
  /* Was ändert die Zeit am Schreibtisch? Jeder Kniff wird einzeln am aktuellen Plan gerechnet. */
  const KNIFFE = [
    { k: "live", n: "Während des Gesprächs bewerten", w: "Sie tippen die Stufen beim Zuhören an. Die Rückmeldung entsteht dabei. Dazu dient der Reiter „Bewerten“.", an: v => v.bew === "live", tu: v => { v.bew = "live"; }, weg: v => { v.bew = "danach"; } },
    { k: "dabei", n: "Produkt erst in der Vorstellung ansehen", w: "Die Umfangsgrenze sorgt dafür, dass die Zeit reicht. Bei langen Texten passt das nicht.", an: v => v.sichtWann === "dabei", tu: v => { v.sichtWann = "dabei"; }, weg: v => { v.sichtWann = "vorher"; }, geht: v => v.sicht > 0 },
    { k: "beratung", n: "In der Stunde beraten", w: "Während alle arbeiten, gehen Sie reihum. Der Reiter „Begleiten“ zeigt, wer dran ist.", an: v => v.berOrt === "stunde", tu: v => { v.berOrt = "stunde"; }, weg: v => { v.berOrt = "aussen"; }, geht: v => v.art === "gkl" },
    { k: "teilen", n: "Aufgabe zu zweit entwickeln", w: "Eine Kollegin oder ein Kollege nutzt dieselbe Aufgabe. Bewertet wird weiter von der jeweiligen Kurslehrkraft (VV 14.1).", an: v => v.teilen > 1, tu: v => { v.teilen = 2; }, weg: v => { v.teilen = 1; } },
    { k: "gruppe", n: "In Zweiergruppen arbeiten", w: "Halb so viele Produkte. Neben der Gruppenleistung muss die Einzelleistung in die Bewertung eingehen (§ 14 Abs. 6).", an: v => v.g > 1, tu: v => { v.g = 2; }, weg: v => { v.g = 1; }, geht: v => v.art === "gkl", teilung: 1 },
    { k: "stunde", n: "In der Stunde vorstellen", w: "Das kostet Unterrichtszeit statt Ihrer freien Zeit. Der Kurs hört zu und fragt mit.", an: v => v.abOrt === "stunde", tu: v => { v.abOrt = "stunde"; }, weg: v => { v.abOrt = "aussen"; } }
  ];
  function wirkung(v, k) {
    const a = JSON.parse(JSON.stringify(v)), b = JSON.parse(JSON.stringify(v));
    k.weg(a); k.tu(b); if (k.teilung) { a.namen = b.namen = null; if (k.an(v)) b.g = v.g; }
    return summe(zeit(a), "schreibtisch") - summe(zeit(b), "schreibtisch");
  }
  function pruefe(v) {
    const r = [], add = (art, t, q) => r.push({ art, t, q });
    const einzeln = v.krit.some(c => c.e), gruppe = v.krit.some(c => !c.e);
    if (v.g > 1 && !(einzeln && gruppe)) add("fehler", "Bei Gruppen müssen Gruppen- und Einzelleistung zählen. Legen Sie mindestens ein Kriterium für die Gruppe und eines einzeln fest.", "APO-GOSt § 14 Abs. 6");
    else if (v.g > 1) add("ok", "Gruppen- und Einzelleistung fließen beide ein.", "APO-GOSt § 14 Abs. 6");
    if (v.art === "gkl") {
      if (v.nachweise === 1) add("hinweis", "Bei nur einem Nachweis im Halbjahr bleibt die Klausur Pflicht. Das GKL kommt hinzu, es fällt also keine Korrektur weg.", "VV 14.2.2");
      else add("ok", "Neben dem GKL steht im selben Halbjahr mindestens eine Klausur.", v.hj < 2 ? "APO-GOSt § 14 Abs. 2" : "APO-GOSt § 14 Abs. 4; VV 14.3.3 zu Grundkursen");
      const F = (welt.Werk.FAECHER || {})[v.fach];
      if (F && !v.eigen.trim()) add("ok", "Dieses Format ist im Kernlehrplan des Fachs vorgesehen.", F.s ? `KLP ${F.n} ${F.s}` : "Beispiel des Landes für Französisch");
      if (F && F.regel) add("hinweis", F.regel[0], F.regel[1]);
      if (F && F.fs) add("hinweis", "Produkt mit Präsentation und Vertiefungsgespräch zählen gleich viel, die Sprache wiegt mehr als der Inhalt. Maßgeblich ist das Bewertungsraster des Landes. Präsentation und Gespräch dauern zusammen in der Regel höchstens 15 Minuten.", "Hinweise zu GKL in den modernen Fremdsprachen, 28.10.2026, S. 2 bis 4");
      if (v.fach === "anders") add("hinweis", "Welche Formate Ihr Fach zulässt, steht im Kernlehrplan Ihres Faches im Kapitel zur Leistungsbewertung.", "APO-GOSt § 14 Abs. 1");
      if (v.eigen.trim()) add("hinweis", "Ein eigenes Format braucht Beratung in der Lehrerkonferenz, einen Beschluss der Fachkonferenz und die Zustimmung der Schulleitung. Es gehört in den schulinternen Lehrplan und ist der Fachaufsicht anzuzeigen.", F ? `KLP ${F.n}, Abschnitt zu GKL${F.s ? ", " + F.s : ""}` : "Bitte im Kernlehrplan des Fachs prüfen.");
      if (v.hj >= 2) add("hinweis", "Das Ergebnis kann später Grundlage der Präsentationsprüfung sein. Lassen Sie Produkt und Quellen aufbewahren.", "Zum Beispiel KLP Geographie Kap. 4, S. 47");
    } else {
      add(v.krit.some(c => KRIT[c.k].b === "vorstellung") && v.krit.some(c => KRIT[c.k].b === "inhalt") ? "ok" : "fehler", "Beim Produkt zählen die fachlich-inhaltliche Qualität und die Vorstellung. Beides muss vorkommen. Mitarbeit und Arbeitsprozess gehören zur Sonstigen Mitarbeit.", "APO-GOSt § 14 Abs. 6; Handreichung Projektkurse S. 17");
      add("hinweis", "Das Produkt muss sich grundsätzlich als Grundlage einer Prüfung im fünften Abiturfach eignen.", "VV 14.3.4");
    }
    if (!v.abnahme) add("hinweis", "Der Termin fehlt noch. Termine sind vorher anzukündigen.", "APO-GOSt § 14 Abs. 5");
    return r;
  }
  /* Rechenhilfe: gewichtetes Mittel der angetippten Stufen. Keine Vorgabe der APO-GOSt. */
  function rechne(v, unit, person) {
    const n = v.noten[unit] || {}; let s = 0, w = 0, offen = 0;
    v.krit.forEach(c => { const x = c.e ? ((n.p || {})[person] || {})[c.k] : (n.g || {})[c.k]; if (x == null) offen++; else { s += STUFEN[x][1] * c.w; w += c.w; } });
    return { wert: w ? s / w : null, offen };
  }
  const stufeZu = p => p >= 13 ? 0 : p >= 10 ? 1 : p >= 7 ? 2 : p >= 4 ? 3 : p >= 1 ? 4 : 5;
  function note(v, wert) { const p = Math.round(wert); return v.hj < 2 ? STUFEN[stufeZu(p)][0] : p + (p === 1 ? " Punkt" : " Punkte"); }
  const satz = (k, i) => KRIT[k].t[i < 2 ? 0 : i < 4 ? 1 : 2];
  /* Halbjahresplan Projektkurs. Anteil der Elemente I–IV in Q2.1: 10 von 40 Stunden wie im Umsetzungsbeispiel der Handreichung (S. 21–23). */
  function halbjahr(v) {
    const W = v.wochen, vor = Math.max(1, Math.ceil(stunden(v).length / 3)), r = [];
    let w = 1; const nimm = (n, t) => { if (n > 0) { r.push({ von: w, bis: w + n - 1, t }); w += n; } };
    if (v.hj === 4) nimm(Math.max(1, Math.round(W * .25)), [0, 1, 2, 3]);
    nimm(v.hj === 4 && W >= 12 ? 2 : 1, [4]); nimm(Math.max(1, W - vor - w + 1), [5]); nimm(vor, [6]);
    return r;
  }
  const takt = v => { const jeWoche = Math.max(1, Math.floor(45 / (v.berMin + 1))); return { jeWoche, alle: Math.ceil(teile(v).length / jeWoche) }; };

  welt.Werk = { HJ, KRIT, FRAGEN, FORMATE, STUFEN, ELEMENTE, KNIFFE, neu, mitFormat, einheiten, dauerFuer, teile, zeit, summe, deckel, stunden, wirkung, pruefe, rechne, note, satz, halbjahr, takt };
})(typeof window === "undefined" ? globalThis : window);
