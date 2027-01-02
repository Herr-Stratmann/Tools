/* Oberfläche. Alle Daten liegen nur im localStorage dieses Browsers. */
(function () {
  'use strict';
  const K = window.Kern, Z = window.Zeichen, SCHLUESSEL = 'gruppen-sitzplan', THEMA = 'tools-thema';
  const app = document.getElementById('app');
  const REITER = [['klasse', 'Klasse'], ['gruppen', 'Gruppen'], ['puzzle', 'Gruppenpuzzle'], ['sitzplan', 'Sitzplan'], ['auswahl', 'Zufallsauswahl']];

  function el(tag, attrs, ...kinder) {
    const n = document.createElement(tag);
    for (const a in attrs || {}) {
      const w = attrs[a];
      if (w === false || w == null) continue;
      if (a === 'text') n.textContent = w;
      else if (a === 'wert') n.value = w;
      else if (a.startsWith('on')) n.addEventListener(a.slice(2), w);
      else n.setAttribute(a, w === true ? '' : w);
    }
    n.append(...kinder.flat().filter(k => k != null && k !== false));
    return n;
  }
  const knopf = (text, onclick, art = '', mehr = {}) => el('button', { type: 'button', class: 'knopf ' + art, onclick, ...mehr }, text);

  /* ---------- Zustand ---------- */
  let S = { klassen: [], aktiv: '', reiter: 'klasse' };
  let wahl = null, raumBearbeiten = false, meldung = '', vorschau = null, teams = null, untis = null, laedt = false, regelnOffen = false, geschlechtOffen = false, fehltOffen = false, teilen = null, speicherFehler = false;
  try { const g = JSON.parse(localStorage.getItem(SCHLUESSEL)); if (g && Array.isArray(g.klassen)) S = g; } catch (e) { /* leer anfangen */ }
  function sichern() {
    try { localStorage.setItem(SCHLUESSEL, JSON.stringify(S)); speicherFehler = false; } catch (e) { speicherFehler = true; }
  }
  const klasse = () => S.klassen.find(k => k.id === S.aktiv) || S.klassen[0];
  const fehlend = k => k.fehlt.tag === K.tagHeute() ? k.fehlt.ids : [];
  const anwesend = k => { const f = fehlend(k); return k.sus.filter(s => !f.includes(s.id)).map(s => s.id); };
  function tu(fn) { return (...a) => { meldung = ''; fn(...a); sichern(); zeichnen(); }; }
  // Eingabefelder nur merken: Neu zeichnen würde dem nächsten Feld den Fokus und dem nächsten Knopf den Klick nehmen.
  const merke = fn => e => { fn(e.target); sichern(); };
  const zahl = (n, min, max) => { const w = Math.max(min, Math.min(max, parseInt(n.value, 10) || min)); n.value = w; return w; };
  // Bewusst ohne Einzelheiten, weil die Klasse mitlesen könnte.
  const regelHinweis = (k, n) => { k.regelbruch = n; return n ? 'Bitte bei Gelegenheit unter „Klasse“ nachsehen.' : ''; };

  /* ---------- Einlesen ---------- */
  function uebernehmen(liste) {
    const texte = [];
    for (const neu of liste) {
      let k = S.klassen.find(x => x.name === neu.name);
      const frisch = !k;
      if (!k) { k = K.neueKlasse(neu.name); S.klassen.push(k); }
      const r = K.abgleichen(k, neu.sus);
      if (frisch) k.raum = K.raumVorlage('zweier', k.sus.length);
      if (neu.extra) K.extraUebernehmen(k, neu);
      k.stand = new Date().toLocaleDateString('de-DE');
      texte.push(frisch ? `${k.name}: ${k.sus.length} Namen` : `${k.name}: ${r.dazu} neu, ${r.weg} entfernt`);
      S.aktiv = k.id;
    }
    S.klassen.sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true }));
    vorschau = null; S.reiter = 'klasse'; wahl = null;
    meldung = 'Übernommen. ' + texte.join(' · ');
    sichern(); zeichnen();
  }
  function pruefen(liste) {
    liste = liste.filter(k => k.sus.length);
    if (!liste.length) { meldung = 'Darin habe ich keine Namen gefunden.'; vorschau = null; }
    else { vorschau = liste; meldung = ''; }
    zeichnen();
  }
  async function dateiLesen(datei) {
    const b = await datei.arrayBuffer();
    let t;
    try { t = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch (e) { t = new TextDecoder('windows-1252').decode(b); }
    pruefen(K.csvLesen(t, datei.name.replace(/\.[^.]+$/, '')));
  }
  function herunterladen(name, inhalt, typ) {
    const u = URL.createObjectURL(new Blob([inhalt], { type: typ }));
    const a = el('a', { href: u, download: name }); document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 5000);
  }

  /* ---------- Teams ---------- */
  async function mitTeams(fn) {
    laedt = true; meldung = ''; zeichnen();
    try { await fn(); } catch (e) { meldung = e instanceof TypeError ? 'Microsoft ist gerade nicht erreichbar.' : e.message; }
    laedt = false; zeichnen();
  }
  const teamsHolen = () => mitTeams(async () => { if (Teams.angemeldet()) teams = await Teams.liste(); else await Teams.anmelden(); });
  function teamsBlock() {
    if (laedt) return el('section', { class: 'block', role: 'status' }, el('h2', { text: 'Teams werden abgefragt …' }));
    const jahr = Teams.schuljahr(), aktuell = teams.filter(t => t.jahr === jahr), rest = teams.filter(t => t.jahr !== jahr);
    const kaesten = new Map(teams.map(t => [t, el('input', { type: 'checkbox' })]));
    const ul = l => el('ul', { class: 'liste' }, l.map(t => el('li', {}, el('label', {}, kaesten.get(t), (t.jahr && t.jahr !== jahr ? t.jahr + ' ' : '') + t.name))));
    return el('section', { class: 'block' }, el('h2', { text: 'Welche Teams sollen übernommen werden?' }),
      el('p', { class: 'hilfe', text: 'Besitzer der Teams, also Lehrkräfte, werden nicht übernommen. Gibt es die Klasse schon, wird nur die Namensliste erneuert.' }),
      aktuell.length ? ul(aktuell) : null,
      rest.length ? el('details', { open: !aktuell.length }, el('summary', { text: `Weitere Teams (${rest.length})` }), ul(rest)) : null,
      el('div', { class: 'zeile' },
        knopf('Übernehmen', () => {
          const l = teams.filter(t => kaesten.get(t).checked); if (!l.length) return;
          mitTeams(async () => {
            const klassen = []; for (const t of l) klassen.push(await Teams.mitglieder(t));
            const voll = klassen.filter(k => k.sus.length);
            if (!voll.length) throw new Error('In diesen Teams sind keine Schülerinnen und Schüler.');
            teams = null; uebernehmen(voll);
          });
        }, 'knopf--primaer'),
        knopf('Abbrechen', () => { teams = null; zeichnen(); })));
  }

  /* ---------- WebUntis ---------- */
  function untisLesen() {
    const h = location.hash; if (!h.startsWith('#untis')) return;
    history.replaceState(null, '', location.pathname + location.search);
    let roh = ''; try { roh = decodeURIComponent(h.slice(7)); } catch (e) { /* unten gemeldet */ }
    untis = Untis.lesen(roh); teams = null; vorschau = null; S.reiter = 'klasse';
    meldung = h === '#untis' ? 'Dieses Lesezeichen ist veraltet. Bitte lösche es und lege es unten neu an.' : !untis ? 'Die Namen sind nicht vollständig angekommen. Bitte tippe in WebUntis noch einmal auf das Lesezeichen.' : untis.length ? '' : 'In „Mein Unterricht“ stehen bei WebUntis keine Kurse mit Namen.';
    if (untis && !untis.length) untis = null;
    zeichnen(); scrollTo(0, 0);
  }
  function untisBlock() {
    const kaesten = untis.map(u => el('input', { type: 'checkbox', checked: S.klassen.some(k => k.name === u.name) }));
    const g = el('input', { type: 'checkbox' });
    return el('section', { class: 'block' }, el('h2', { text: 'Welche Kurse sollen übernommen werden?' }),
      el('p', { class: 'hilfe', text: 'Das ist dein Unterricht aus WebUntis. Gespeichert wird nur, was du übernimmst. Gibt es den Kurs schon, wird nur die Namensliste erneuert, Sitzplan und Regeln bleiben.' }),
      el('ul', { class: 'liste' }, untis.map((u, i) => el('li', {}, el('label', {}, kaesten[i], u.name + (u.klassen && !u.name.startsWith(u.klassen) ? ` (${u.klassen})` : '') + `: ${u.sus.length} Namen`)))),
      el('ul', { class: 'liste', style: 'columns:auto;margin-top:1rem' }, el('li', {}, el('label', {}, g, 'Auch das Geschlecht aus WebUntis übernehmen, für gemischte Gruppen'))),
      el('div', { class: 'zeile' },
        knopf('Übernehmen', () => {
          const l = untis.filter((_, i) => kaesten[i].checked); if (!l.length) return;
          untis = null; uebernehmen(l.map(u => ({ name: u.name, sus: u.sus.map(s => ({ vor: s.vor, nach: s.nach, ...(g.checked ? { g: s.g } : {}) })) })));
        }, 'knopf--primaer'),
        knopf('Abbrechen', () => { untis = null; meldung = ''; zeichnen(); })));
  }

  const tablet = matchMedia('(pointer: coarse)').matches;
  function importBlock() {
    if (untis) return untisBlock();
    if (laedt || teams) return teamsBlock();
    if (vorschau) {
      const kaesten = vorschau.map(k => el('input', { type: 'checkbox', checked: true }));
      return el('section', { class: 'block' }, el('h2', { text: 'Was soll übernommen werden?' }),
        el('p', { class: 'hilfe', text: 'Gibt es die Klasse schon, wird nur die Namensliste erneuert. Sitzplan und Regeln bleiben erhalten.' + (vorschau.some(k => k.extra && (k.extra.sitzplan || k.extra.regeln)) ? ' Diese Lerngruppe bringt eigene mit, sie ersetzen dann deine.' : '') }),
        el('ul', { class: 'liste' }, vorschau.map((k, i) => el('li', {}, el('label', {}, kaesten[i], `${k.name} (${k.sus.length})`)))),
        el('div', { class: 'zeile' },
          knopf('Übernehmen', () => { const l = vorschau.filter((_, i) => kaesten[i].checked); if (l.length) uebernehmen(l); }, 'knopf--primaer'),
          knopf('Abbrechen', () => { vorschau = null; zeichnen(); })));
    }
    const datei = el('input', { type: 'file', accept: '.csv,.txt,text/csv,text/plain', hidden: true, 'aria-label': 'CSV-Datei', onchange: e => e.target.files[0] && dateiLesen(e.target.files[0]) });
    const name = el('input', { type: 'text', id: 'neu-name', placeholder: 'z. B. 8b Erdkunde' });
    const namen = el('textarea', { id: 'neu-liste', placeholder: 'Ein Name pro Zeile' });
    return el('section', { class: 'block' }, el('h2', { text: 'Namen einlesen' }),
      Teams.bereit() ? el('div', { class: 'zeile' }, knopf('Aus Teams holen', teamsHolen, 'knopf--primaer')) : null,
      el('h3', { text: 'Aus WebUntis', style: 'margin-top:1.5rem' }),
      el('p', { class: 'hilfe', text: 'Einmal ein Lesezeichen anlegen, danach genügt es, in WebUntis darauf zu tippen. Das geht mit dem Browser, nicht in der Untis-App.' }),
      el('details', { open: tablet }, el('summary', { text: 'Auf dem iPad einrichten' }),
        el('ol', { class: 'schritte' },
          el('li', {}, 'Diese Seite in Safari öffnen und hier tippen: ', knopf('Code kopieren', async () => { try { await navigator.clipboard.writeText(Untis.lesezeichen()); meldung = 'Code kopiert. Jetzt das Lesezeichen anlegen.'; } catch (e) { meldung = 'Kopieren hat der Browser nicht erlaubt.'; } zeichnen(); }, 'knopf--klein')),
          el('li', { text: 'In Safari auf „Teilen“ und „Lesezeichen hinzufügen“ tippen. Als Namen „Namen aus Untis“ eintragen, als Ort „Favoriten“ wählen und sichern.' }),
          el('li', { text: 'Die Lesezeichen öffnen, den Eintrag gedrückt halten und „Bearbeiten“ wählen. Die Adresse löschen, den Code einsetzen und sichern.' }),
          el('li', { text: 'WebUntis in Safari öffnen, anmelden und in den Lesezeichen auf „Namen aus Untis“ tippen. Dann wählst du hier deine Kurse.' }))),
      el('details', { open: !tablet }, el('summary', { text: 'Am Computer einrichten' }),
        el('ol', { class: 'schritte' },
          el('li', { text: 'Lesezeichenleiste einblenden: Am Mac Umschalt, Befehl und B, unter Windows Umschalt, Strg und B.' }),
          el('li', {}, 'Diesen Knopf mit der Maus in die Leiste ziehen: ', el('a', { class: 'knopf knopf--klein', href: Untis.lesezeichen(), onclick: e => { e.preventDefault(); meldung = 'Nicht klicken, sondern mit der Maus in die Lesezeichenleiste ziehen.'; zeichnen(); } }, 'Namen aus Untis')),
          el('li', { text: 'In WebUntis anmelden und dort auf „Namen aus Untis“ klicken. Dann wählst du hier deine Kurse.' }))),
      el('p', { class: 'hilfe', text: 'Das Lesezeichen liest nur die Namenslisten deines eigenen Unterrichts und gibt sie direkt an diese Seite weiter. Passwort und Anmeldung bleiben bei WebUntis, dort wird nichts geändert.' }),
      el('details', {}, el('summary', { text: 'Stattdessen eine CSV-Datei verwenden' }),
      el('ol', { class: 'schritte' },
        el('li', { text: 'In WebUntis im Browser „Stammdaten“ und dann „Schüler*innen“ öffnen.' }),
        el('li', { text: 'Klasse und „Aktuelles Schuljahr“ wählen, dann unten „Berichte“ und „CSV“.' }),
        el('li', { text: 'Die gespeicherte Datei hier auswählen. Der Export aus „Noten“ in einem Kursteam geht auch, als CSV.' })),
      el('p', { class: 'hilfe', text: 'Ob dieser Menüpunkt erscheint, hängt von den Rechten ab, die deine Schule vergeben hat. Übernommen werden nur Name, Klasse, Untis-Nummer und, falls vorhanden, das Geschlecht.' }),
      el('div', { class: 'zeile' }, datei, knopf('CSV-Datei auswählen', () => datei.click()))),
      el('details', {}, el('summary', { text: 'Namen eintippen oder einfügen' }),
        el('label', { for: 'neu-name', text: 'Klasse' }), name,
        el('label', { for: 'neu-liste', text: 'Namen', style: 'margin-top:1rem' }), namen,
        el('div', { class: 'zeile' }, knopf('Liste prüfen', () => pruefen(K.csvLesen(namen.value, K.sauber(name.value) || 'Neue Klasse'))))));
  }

  /* ---------- Klasse ---------- */
  function klasseAnsicht(k, namen) {
    const f = fehlend(k), art = el('select', { 'aria-label': 'Art der Regel' }, el('option', { value: 'getrennt', text: 'nicht zusammen mit' }), el('option', { value: 'zusammen', text: 'zusammen mit' }));
    const auswahl = l => el('select', { 'aria-label': l }, k.sus.map(s => el('option', { value: s.id, text: namen[s.id] })));
    const a = auswahl('Erste Person'), b = auswahl('Zweite Person'); if (k.sus[1]) b.value = k.sus[1].id;
    return [
      el('section', { class: 'block' }, el('div', { class: 'zeile', style: 'float:right;margin:0' }, knopf(geschlechtOffen ? 'Fertig' : 'Geschlecht angeben', tu(() => { geschlechtOffen = !geschlechtOffen; }), 'knopf--klein')), el('h2', { text: `${k.name}: ${f.length ? `${k.sus.length - f.length} von ${k.sus.length}` : k.sus.length} da` }),
        el('p', { class: 'hilfe', text: 'Häkchen entfernen, wenn heute jemand fehlt. Morgen sind wieder alle angehakt.' + (k.stand ? ' Liste vom ' + k.stand + '.' : '') }),
        el('ul', { class: 'liste' }, k.sus.map(s => el('li', {},
          el('label', { class: f.includes(s.id) ? 'fehlt' : '' },
            el('input', { type: 'checkbox', checked: !f.includes(s.id), onchange: tu(e => K.setzeFehlt(k, s.id, !e.target.checked)) }),
            K.sauber(s.nach + (s.nach && s.vor ? ', ' : '') + s.vor)),
          geschlechtOffen ? [['w', 'weiblich'], ['m', 'männlich'], ['d', 'divers']].map(([g, t]) => el('button', { type: 'button', class: 'wahl', 'aria-pressed': String(s.g === g), 'aria-label': `${s.vor} ${s.nach}: ${t}`, onclick: tu(() => { if (s.g === g) delete s.g; else s.g = g; }) }, g)) :
          el('button', { type: 'button', class: 'weg', 'aria-label': `${s.vor} ${s.nach} aus der Liste entfernen`, onclick: tu(() => { k.sus = k.sus.filter(x => x !== s); K.aufraeumen(k); }) }, '×'))))),
      el('section', { class: 'block' }, el('details', { open: regelnOffen, ontoggle: e => { regelnOffen = e.target.open; } }, el('summary', { text: 'Weitere Einstellungen' }),
        el('h3', { text: 'Wer nicht zusammen soll' }),
        el('p', { class: 'hilfe', text: 'Dieser Bereich ist beim Öffnen der Seite immer zugeklappt, und nirgends sonst steht, dass es Regeln gibt. Im Sitzplan heißt „nicht zusammen“: nicht direkt nebeneinander, voreinander oder schräg.' }),
        k.regelbruch ? el('p', { class: 'meldung', text: `Bei der letzten Einteilung ${k.regelbruch === 1 ? 'ließ sich eine Regel' : `ließen sich ${k.regelbruch} Regeln`} nicht einhalten.` }) : null,
        el('ul', { class: 'regeln' }, k.regeln.map(r => el('li', {}, `${namen[r.a]} ${r.art === 'zusammen' ? 'zusammen mit' : 'nicht zusammen mit'} ${namen[r.b]}`,
          el('button', { type: 'button', class: 'weg', 'aria-label': 'Regel löschen', onclick: tu(() => { k.regeln = k.regeln.filter(x => x !== r); }) }, '×')))),
        el('div', { class: 'zeile' }, el('div', {}, a), el('div', {}, art), el('div', {}, b), knopf('Regel hinzufügen', tu(() => {
          if (a.value === b.value) { meldung = 'Bitte zwei verschiedene Personen wählen.'; return; }
          k.regeln = k.regeln.filter(r => !([r.a, r.b].includes(a.value) && [r.a, r.b].includes(b.value)));
          k.regeln.push({ art: art.value, a: a.value, b: b.value });
        }))))),
      teilenBlock(k), importBlock(),
      el('section', { class: 'block' }, el('h2', { text: 'Daten auf diesem Gerät' }),
        el('p', { class: 'hilfe', text: 'Mit der Sicherung nimmst du Klassen, Sitzpläne und Regeln auf ein anderes Gerät mit. Die Dateien enthalten Namen, also bitte entsprechend aufbewahren.' }),
        el('div', { class: 'zeile' },
          knopf('Namen als CSV', () => herunterladen('klassen.csv', K.csvSchreiben(S.klassen), 'text/csv')),
          knopf('Sicherung speichern', () => herunterladen('gruppen-sitzplan-sicherung.json', JSON.stringify(S, (n, w) => n === 'runde' ? undefined : w), 'application/json')),
          sicherungLaden(),
          loeschKnopf(`${k.name} löschen`, () => { if (k.runde) rundeAbschliessen(k); S.klassen = S.klassen.filter(x => x !== k); S.aktiv = ''; }),
          loeschKnopf('Alles löschen', () => { if (rundeKlasse()) rundeAbschliessen(rundeKlasse()); S = { klassen: [], aktiv: '', reiter: 'klasse' }; })))
    ];
  }
  function teilenBlock(k) {
    if (!teilen) teilen = { sitzplan: false, geschlecht: false, regeln: false };
    const haken = (n, t) => el('li', {}, el('label', {}, el('input', { type: 'checkbox', checked: teilen[n], onchange: e => { teilen[n] = e.target.checked; } }), t));
    return el('section', { class: 'block' }, el('h2', { text: 'Lerngruppe weitergeben' }),
      el('p', { class: 'hilfe', text: 'Für dein zweites Gerät oder eine Vertretung. Die Namen stecken im Link selbst: Wer ihn hat, kann sie lesen. Bitte nur über dienstliche Wege verschicken.' }),
      el('ul', { class: 'liste' }, haken('sitzplan', 'mit Sitzplan'), haken('geschlecht', 'mit Geschlecht'), haken('regeln', 'mit Regeln, wer nicht zusammen soll')),
      el('div', { class: 'zeile' },
        knopf('Link kopieren', async () => {
          const u = location.href.split('#')[0] + '#lerngruppe=' + await K.packen(K.lerngruppe(k, teilen));
          try { await navigator.clipboard.writeText(u); meldung = 'Link kopiert. Beim Öffnen fragt die Seite, ob die Lerngruppe übernommen werden soll.'; } catch (e) { meldung = 'Kopieren hat der Browser nicht erlaubt.'; }
          zeichnen();
        }, 'knopf--primaer', { disabled: !k.sus.length }),
        knopf('Als Datei speichern', () => herunterladen(`lerngruppe-${k.name.replace(/[^\wäöüÄÖÜß-]+/g, '-')}.json`, JSON.stringify(K.lerngruppe(k, teilen)), 'application/json'), '', { disabled: !k.sus.length })));
  }
  async function linkLesen() {
    const p = new URLSearchParams(location.hash.slice(1)).get('lerngruppe'); if (!p) return;
    history.replaceState(null, '', location.pathname + location.search);
    let l = null; try { l = K.lerngruppeLesen(await K.auspacken(p)); } catch (e) { /* unten gemeldet */ }
    S.reiter = 'klasse'; if (l) pruefen([l]); else { meldung = 'Der Link zur Lerngruppe ist unvollständig oder beschädigt.'; zeichnen(); }
    if (l) scrollTo(0, 0);
  }
  addEventListener('hashchange', () => { linkLesen(); untisLesen(); });
  // Ein zweiter Tab hat gespeichert: dessen Stand übernehmen, statt ihn später zu überschreiben.
  addEventListener('storage', e => { if (e.key !== SCHLUESSEL || !e.newValue) return; try { const g = JSON.parse(e.newValue); if (Array.isArray(g.klassen)) { S = { ...g, aktiv: g.klassen.some(k => k.id === S.aktiv) ? S.aktiv : g.aktiv, reiter: S.reiter }; wahl = null; liveZeichnen(); } } catch (x) { /* eigener Stand bleibt */ } });
  function loeschKnopf(text, fn) {
    let scharf = false;
    return knopf(text, function () { if (!scharf) { scharf = true; this.textContent = 'Wirklich löschen?'; return; } tu(fn)(); });
  }
  function sicherungLaden() {
    const d = el('input', { type: 'file', accept: '.json,application/json', hidden: true, 'aria-label': 'Sicherung oder Lerngruppe', onchange: async e => {
      try {
        const g = JSON.parse(await e.target.files[0].text()), l = K.lerngruppeLesen(g);
        if (l) { pruefen([l]); return; }
        if (!Array.isArray(g.klassen) || !g.klassen.every(k => k.id && Array.isArray(k.sus) && k.raum && Array.isArray(k.raum.tische))) throw 0;
        if (rundeKlasse()) rundeAbschliessen(rundeKlasse());
        // Klassen aus der Sicherung ersetzen gleichnamige, alle anderen bleiben.
        S.klassen = S.klassen.filter(k => !g.klassen.some(n => n.name === k.name || n.id === k.id))
          .concat(g.klassen.map(n => Object.assign(K.neueKlasse(n.name), n)));
        S.aktiv = g.aktiv; meldung = 'Sicherung geladen.'; sichern();
      } catch (x) { meldung = 'Das ist keine Sicherung und keine Lerngruppe aus diesem Werkzeug.'; }
      zeichnen();
    } });
    return el('span', {}, d, knopf('Datei laden', () => d.click()));
  }

  /* ---------- Gruppen selbst bilden ---------- */
  let trennen = null, verbunden = false;
  const rundeKlasse = () => S.klassen.find(k => k.runde);
  // Während jemand tippt oder ein Auswahlfeld offen ist, kurz warten. Danach neu zeichnen und Feld samt Eingabe wiederherstellen.
  let getippt = 0, warten = 0;
  app.addEventListener('input', () => { getippt = Date.now(); });
  function liveZeichnen() {
    clearTimeout(warten);
    const a = document.activeElement, feld = a && a.id && app.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) ? a : null;
    if (feld && (Date.now() - getippt < 1500 || feld.tagName === 'SELECT')) { warten = setTimeout(liveZeichnen, 500); return; }
    zeichnen();
    const neu = feld && document.getElementById(feld.id);
    if (neu) { neu.value = feld.value; neu.focus({ preventScroll: true }); if (neu.type === 'text') neu.setSelectionRange(feld.selectionStart, feld.selectionEnd); }
  }
  async function verbinden() {
    const k = rundeKlasse(); if (!k || trennen) return;
    if (!Runde.moeglich() || Runde.abgelaufen(k.runde)) { rundeAbschliessen(k); sichern(); zeichnen(); return; }
    if (!Runde.live()) return;
    const r = k.runde; trennen = () => {};
    const zu = await Runde.hoeren(r, m => { if (k.runde === r && K.eintragen(k, m)) { sichern(); liveZeichnen(); } }, an => { if (verbunden !== an) { verbunden = an; liveZeichnen(); } });
    if (k.runde === r) trennen = zu; else zu();
  }
  /* Kamera: läuft außerhalb von #app, damit sie beim Neuzeichnen nicht stehen bleibt. */
  const scanner = document.getElementById('scanner'), scanBild = document.getElementById('scan-bild'), scanText = document.getElementById('scan-text');
  let kamera = null, scanLauf = 0;
  const jsqrLaden = () => window.jsQR ? Promise.resolve() : new Promise((ja, nein) => { document.head.append(el('script', { src: '../assets/jsQR.js', onload: ja, onerror: nein })); });
  function scanAus() { scanLauf++; if (kamera) kamera.getTracks().forEach(t => t.stop()); kamera = null; scanBild.srcObject = null; scanner.hidden = true; }
  document.getElementById('scan-aus').addEventListener('click', scanAus);
  async function scanAn(k) {
    scanAus(); const lauf = scanLauf, r = k.runde; scanner.hidden = false; scanText.textContent = 'Kamera wird gestartet …';
    try {
      await jsqrLaden();
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } } });
      if (lauf !== scanLauf) { s.getTracks().forEach(t => t.stop()); return; }
      kamera = s; scanBild.srcObject = s; await scanBild.play();
    } catch (e) { if (lauf === scanLauf) scanText.textContent = e && e.name === 'NotAllowedError' ? 'Die Kamera ist nicht erlaubt. Bitte in den Einstellungen des Browsers für diese Seite freigeben.' : 'Es wurde keine Kamera gefunden.'; return; }
    scanText.textContent = 'Handy mit dem Code der Gruppe vor die Kamera halten.';
    const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true }); let zuletzt = '';
    const schritt = () => {
      if (lauf !== scanLauf) return; if (k.runde !== r) { scanAus(); return; }
      if (scanBild.videoWidth) {
        const f = Math.min(1, 900 / scanBild.videoWidth); c.width = Math.round(scanBild.videoWidth * f); c.height = Math.round(scanBild.videoHeight * f); g.drawImage(scanBild, 0, 0, c.width, c.height);
        const q = window.jsQR(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
        if (q && q.data && q.data !== zuletzt) {
          zuletzt = q.data; const m = Runde.ausCode(r, q.data);
          if (!m) scanText.textContent = 'Das ist kein Gruppencode.';
          else if (m.fremd) scanText.textContent = 'Dieser Code gehört zu einer anderen Runde. Bitte den aktuellen QR-Code scannen.';
          else if (K.eintragen(k, m)) { scanText.textContent = `Gruppe ${r.herkunft.indexOf(m.g) + 1} eingelesen. Nächste bitte.`; sichern(); liveZeichnen(); }
          else scanText.textContent = 'Diese Gruppe ist schon eingelesen.';
        }
      }
      setTimeout(schritt, 120);
    };
    schritt();
  }
  function rundeAbschliessen(k) {
    scanAus();
    if (trennen) trennen(); trennen = null; verbunden = false;
    delete k.runde; k.gruppen.ergebnis = k.gruppen.ergebnis.filter(g => g.length); wahl = null;
  }
  async function rundeStarten(k) {
    const r = await Runde.neu(); k.runde = r; const g = k.gruppen, heute = K.tagHeute();
    if (g.tag !== heute && g.ergebnis.some(x => x.length)) g.letzte = g.ergebnis; g.tag = heute; g.timerEnde = 0; g.ergebnis = []; wahl = null; meldung = ''; sichern(); zeichnen(); verbinden();
  }
  function rundeBlock(k, da, zugeteilt) {
    const g = k.gruppen, r = k.runde, voll = g.ergebnis.filter(x => x.length).length, drin = da.filter(i => zugeteilt.includes(i)).length;
    return el('section', { class: 'runde' }, el('div', {}, QR.svg(Runde.link(r, g.wunsch, g.einladung))),
      el('div', {}, el('h2', { text: 'Findet euch in Gruppen' }),
        g.einladung ? el('p', { text: g.einladung }) : null,
        el('p', { text: (g.wunsch ? `${g.wunsch} Personen je Gruppe. ` : '') + 'Eine Person je Gruppe scannt den Code und trägt alle ein.' }),
        el('p', { class: 'runde__stand', role: 'status', text: `${voll === 1 ? '1 Gruppe' : voll + ' Gruppen'}, ${drin} von ${da.length} eingetragen` }),
        el('div', { class: 'steuer' },
          el('p', { class: 'hilfe', text: !Runde.live() ? 'Wenn eine Gruppe fertig ist, zeigt ihr Handy einen Code. Lies ihn mit der Kamera dieses Geräts ein.' : verbunden ? 'Verbunden. Neue Einträge erscheinen von selbst.' : 'Verbindung wird aufgebaut …' }),
          r.doppelt.length ? el('p', { class: 'hilfe', text: 'Mehrfach eingetragen, bleibt in der ersten Gruppe: ' + [...new Set(r.doppelt.map(d => d.t))].join(', ') }) : null,
          el('div', { class: 'zeile', style: 'margin-top:1rem' }, Runde.live() ? null : knopf('Codes einlesen', () => scanAn(k), 'knopf--primaer'), knopf('Runde beenden', () => { if (Runde.live()) Runde.senden(r, { ende: r.ende }).catch(() => {}); tu(() => rundeAbschliessen(k))(); }, Runde.live() ? 'knopf--primaer' : ''), knopf('Beamer', beamer)))));
  }

  /* ---------- Meine Gruppe: QR-Code für die Geräte der Klasse ---------- */
  let codeFuer = '', listeOffen = false;
  function codeBlock(k, namen) {
    const g = k.gruppen, u = location.origin + location.pathname.replace(/[^/]*$/, '') + 'meine-gruppe/#' + K.einteilungPacken(k.name, new Date().toLocaleDateString('de-DE'), g.auftrag, g.ergebnis.map(x => x.map(id => namen[id])));
    return el('section', { class: 'runde' }, el('div', { id: 'gruppen-code' }, QR.svg(u) || el('p', { text: 'Für einen QR-Code ist die Einteilung zu lang. Bitte den Arbeitsauftrag kürzen.' })),
      el('div', {}, el('h2', { text: 'In welcher Gruppe bin ich?' }), el('p', { text: 'Scannt den Code und tippt auf euren Namen.' }),
        el('div', { class: 'steuer' }, el('p', { class: 'hilfe', text: 'Alle scannen denselben Code, tippen auf ihren Namen und sehen ihre ausgeloste Gruppe. Sperren und andere Vorgaben sind schon berücksichtigt. Die Namen stecken nur im Code, verschickt wird nichts. Nach einer Änderung muss die Klasse neu scannen.' }),
          el('div', { class: 'zeile', style: 'margin-top:1rem' }, knopf('Beamer', beamer, 'knopf--primaer'), knopf('Code ausblenden', tu(() => { codeFuer = ''; }))))));
  }

  /* ---------- Auftrag und Timer ---------- */
  const restText = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  function zeitText(g) { return !g.timerEnde ? restText((g.minuten || 10) * 60000) : g.timerEnde <= Date.now() ? 'Zeit ist um' : restText(g.timerEnde - Date.now()); }
  setInterval(() => { const n = document.getElementById('zeit'), k = klasse(); if (n && k) { const t = zeitText(S.reiter === 'puzzle' ? puzzle.phase(k) : k.gruppen); if (n.textContent !== t) n.textContent = t; } }, 250);
  const arbeitZeile = (g, mehr) => el('div', { class: 'arbeit' }, el('div', { class: 'arbeit__text', id: 'arbeit-text', text: g.auftrag || '' }),
    el('div', { class: 'arbeit__zeit' }, el('strong', { id: 'zeit', role: 'timer', text: zeitText(g) }),
      knopf(g.timerEnde ? 'Zurücksetzen' : 'Timer starten', tu(() => { g.timerEnde = g.timerEnde ? 0 : Date.now() + (g.minuten || 10) * 60000; }), 'knopf--klein'), mehr));

  /* ---------- Gruppen ---------- */
  // Solange der Code zu sehen ist, bleibt die Liste zu, damit die Auslosung auf den iPads spannend bleibt.
  const gruppenListe = (code, l) => { const d = el('div', { class: 'gruppen' }, l); return code ? el('details', { class: 'nicht-am-beamer', open: listeOffen, ontoggle: e => { listeOffen = e.target.open; } }, el('summary', { text: 'Gruppen ansehen und ändern' }), d) : d; };
  function gruppenAnsicht(k, namen) {
    const g = k.gruppen, da = anwesend(k), feld = { zahl: 'zahl', groesse: 'groesse', selbst: 'wunsch' }[g.art], selbst = g.art === 'selbst', min = selbst ? 0 : 1;
    const zugeteilt = g.ergebnis.flat(), ohne = zugeteilt.length || k.runde ? da.filter(i => !zugeteilt.includes(i)) : [];
    namen = { ...namen }; for (const id of zugeteilt) if (id.startsWith('gast:')) namen[id] = id.split(':').slice(2).join(':');
    // Als Funktion, weil das Feld „Wert“ nur gemerkt wird: Ein Klick direkt nach dem Tippen muss den neuen Wert nehmen.
    const wieViele = () => selbst ? 0 : g.art === 'zahl' ? Math.min(g.zahl, da.length) : K.anzahlGruppen(da.length, g.groesse, g.rest), anzahl = wieViele();
    const ohneAngabe = k.sus.filter(s => !s.g).length;
    const ergibt = () => { const kl = Math.floor(da.length / anzahl), gr = da.length % anzahl, t = (n, p) => `${n} ${n === 1 ? 'Gruppe' : 'Gruppen'} mit ${p} ${p === 1 ? 'Person' : 'Personen'}`; return `${da.length} sind da. Das ergibt ${[anzahl - gr ? t(anzahl - gr, kl) : '', gr ? t(gr, kl + 1) : ''].filter(Boolean).join(' und ')}.`; };
    const code = codeFuer === k.id && !k.runde && zugeteilt.length > 0;
    const bilden = mitCode => tu(() => {
      if (mitCode) { codeFuer = k.id; listeOffen = false; }
      // „Letztes Mal“ sind die Gruppen des letzten früheren Tages. Beim Neumischen am selben Tag werden auch die gerade gezeigten Paare vermieden.
      const heute = K.tagHeute(); if (g.tag !== heute && g.ergebnis.some(x => x.length)) g.letzte = g.ergebnis;
      const r = K.gruppenBilden(da, k.regeln, wieViele(), { geschlecht: g.gemischt ? Object.fromEntries(k.sus.map(s => [s.id, s.g])) : null, frueher: g.andere !== false ? [{ gruppen: g.letzte || [], gewicht: 3 }, { gruppen: g.ergebnis, gewicht: 1 }] : [] });
      g.ergebnis = r.gruppen; g.tag = heute; g.timerEnde = 0; wahl = null;
      meldung = [r.wieder ? (r.wieder === 1 ? 'Ein Paar war' : r.wieder + ' Paare waren') + ' zuletzt schon zusammen, anders ging es nicht auf.' : '', regelHinweis(k, r.verletzt)].filter(Boolean).join(' ');
    });
    const raus = id => { g.ergebnis = g.ergebnis.map(x => x.filter(y => y !== id)); };
    const antippen = (gi, id) => tu(() => {
      if (!wahl) { if (id) wahl = { id }; return; }
      if (id !== wahl.id) {
        const von = g.ergebnis.findIndex(x => x.includes(wahl.id)), nach = g.ergebnis[gi];
        if (id) { const i = von < 0 ? -1 : g.ergebnis[von].indexOf(wahl.id), j = nach.indexOf(id); if (i >= 0) g.ergebnis[von][i] = id; nach[j] = wahl.id; }
        else { raus(wahl.id); g.ergebnis[gi].push(wahl.id); }
      }
      wahl = null;
    });
    const nameKnopf = (id, fn) => el('button', { type: 'button', class: 'name' + (wahl && wahl.id === id ? ' gewaehlt' : ''), 'aria-pressed': String(!!wahl && wahl.id === id), onclick: fn }, namen[id]);
    const text = (id, label, wert, setze, platz) => el('div', { style: 'flex:1 1 16rem' }, el('label', { for: id, text: label }), el('input', { id, type: 'text', maxlength: 120, value: wert || '', placeholder: platz, onchange: merke(n => setze(K.sauber(n.value))) }));
    const extra = el('input', { id: 'g-extra', type: 'text', maxlength: 40, 'aria-label': 'Weiterer Name', placeholder: 'Weiterer Name' });
    return [
      k.runde ? rundeBlock(k, da, zugeteilt) : el('div', { class: 'steuer' }, el('div', { class: 'zeile' },
        el('div', {}, el('label', { for: 'g-art', text: 'Aufteilen nach' }), el('select', { id: 'g-art', onchange: tu(e => { g.art = e.target.value; }) },
          [['zahl', 'Anzahl der Gruppen'], ['groesse', 'Personen pro Gruppe'], ['selbst', 'Klasse findet sich selbst']].map(([w, t]) => el('option', { value: w, text: t, selected: g.art === w })))),
        el('div', {}, el('label', { for: 'g-n', text: selbst ? 'Wunschgröße (0 = egal)' : 'Wert' }), el('input', { id: 'g-n', type: 'number', min, max: selbst ? 12 : 40, value: g[feld] || min, onchange: merke(n => { g[feld] = zahl(n, min, selbst ? 12 : 40); if (!selbst) setTimeout(liveZeichnen, 300); }) })),
        g.art === 'groesse' ? el('div', {}, el('label', { for: 'g-rest', text: 'Wenn es nicht aufgeht' }), el('select', { id: 'g-rest', onchange: tu(e => { g.rest = e.target.value; }) }, el('option', { value: 'mehr', text: 'lieber eine Person mehr', selected: g.rest !== 'weniger' }), el('option', { value: 'weniger', text: 'lieber eine Person weniger', selected: g.rest === 'weniger' }))) : null,
        selbst ? text('g-einladung', 'Auftrag auf den Handys (freiwillig)', g.einladung, w => { g.einladung = w; }, 'z. B. Findet euch zu viert für die Präsentation') : null,
        selbst ? knopf('QR-Code zeigen', () => rundeStarten(k), 'knopf--primaer', { disabled: !Runde.moeglich() || !!rundeKlasse() })
          : knopf(zugeteilt.length ? 'Neu mischen' : 'Gruppen bilden', bilden(false), 'knopf--primaer', { disabled: !da.length }),
        selbst ? null : knopf('Auslosen per QR-Code', bilden(true), '', { disabled: !da.length || !location.protocol.startsWith('http') })),
      selbst ? null : el('ul', { class: 'optionen' },
        el('li', {}, el('label', {}, el('input', { type: 'checkbox', checked: g.andere !== false, onchange: tu(e => { g.andere = e.target.checked; }) }), 'Andere Partner als beim letzten Mal')),
        el('li', {}, el('label', {}, el('input', { type: 'checkbox', checked: !!g.gemischt, onchange: tu(e => { g.gemischt = e.target.checked; }) }), 'Nach Geschlecht gemischt'))),
      !selbst && g.gemischt && ohneAngabe ? el('p', { class: 'hilfe', text: `Bei ${ohneAngabe} fehlt die Angabe. Sie werden frei verteilt. Eintragen kannst du sie unter „Klasse“.` }) : null,
      !selbst && da.length ? el('p', { class: 'hilfe', text: ergibt() }) : null,
      el('details', { open: fehltOffen, ontoggle: e => { fehltOffen = e.target.open; } }, el('summary', { text: `Fehlt heute (${fehlend(k).length})` }),
        el('div', {}, k.sus.map(s => el('button', { type: 'button', class: 'wahl', 'aria-pressed': String(fehlend(k).includes(s.id)), onclick: tu(() => K.setzeFehlt(k, s.id, !fehlend(k).includes(s.id))) }, namen[s.id])))),
      selbst ? el('p', { class: 'hilfe', text: !Runde.moeglich() ? 'Das geht nur auf der veröffentlichten Seite.' : rundeKlasse() ? `In ${rundeKlasse().name} läuft noch eine Runde.`
        : `Eine Person je Gruppe scannt den Code und tippt die Namen ein. ${Runde.live() ? `Die Namen laufen verschlüsselt über ${Runde.dienst()}, dort sind nur die IP-Adressen der Handys sichtbar.` : 'Danach zeigt das Handy einen Code, den du mit der Kamera dieses Geräts einliest. Es werden keine Namen verschickt.'} Vorhandene Gruppen werden ersetzt.` }) : null),
      zugeteilt.length ? el('div', { class: 'steuer' }, el('div', { class: 'zeile' },
        text('g-auftrag', 'Arbeitsauftrag für den Beamer', g.auftrag, w => { g.auftrag = w; const z = document.getElementById('arbeit-text'); if (z) z.textContent = w; if (codeFuer) setTimeout(liveZeichnen, 300); }, 'z. B. Bearbeitet M1 und M2'),
        el('div', {}, el('label', { for: 'g-min', text: 'Minuten' }), el('input', { id: 'g-min', type: 'number', min: 1, max: 180, value: g.minuten || 10, onchange: merke(n => { g.minuten = zahl(n, 1, 180); }) })),
        k.runde || code ? null : knopf('Beamer', beamer), k.runde || code ? null : knopf('QR-Code für die iPads', tu(() => { codeFuer = k.id; }), '', { disabled: !location.protocol.startsWith('http') }), knopf('Drucken', () => print()), knopf('Als Text kopieren', async () => {
          const t = g.ergebnis.map((x, i) => `Gruppe ${i + 1} (${Z.farbe(i).name}): ${x.map(id => namen[id]).join(', ')}`).join('\n');
          try { await navigator.clipboard.writeText(t); meldung = 'Kopiert.'; } catch (e) { meldung = 'Kopieren hat der Browser nicht erlaubt.'; } zeichnen();
        })),
      el('div', { class: 'zeile', style: 'margin-top:1rem' },
        el('div', {}, extra), knopf('Name ergänzen', tu(() => {
          const t = K.sauber(extra.value); if (!t) return;
          const id = K.finde(k.sus, t) || `gast:hand${K.neueId('')}:${t}`;
          if (zugeteilt.includes(id)) { meldung = t + ' ist schon in einer Gruppe.'; return; }
          const kleinste = g.ergebnis.reduce((a, b) => b.length < a.length ? b : a); kleinste.push(id); wahl = { id };
        })),
        wahl ? knopf('Aus Gruppe streichen', tu(() => { raus(wahl.id); wahl = null; }), 'knopf--akzent') : null),
      el('p', { class: 'hilfe', text: 'Zum Tauschen zwei Namen nacheinander antippen. Zum Verschieben erst den Namen, dann die Überschrift der Gruppe.' })) : null,
      ohne.length ? el('div', { class: 'rest', style: 'margin-bottom:1rem' }, el('h3', { text: `Noch in keiner Gruppe (${ohne.length})` }), ohne.map(id => nameKnopf(id, tu(() => { wahl = wahl && wahl.id === id ? null : { id }; })))) : null,
      code ? codeBlock(k, namen) : null,
      zugeteilt.length && !k.runde ? arbeitZeile(g) : null,
      gruppenListe(code, g.ergebnis.map((x, i) => el('section', { class: 'gruppe', style: 'border-top-color:' + Z.farbe(i).flaeche },
        el('h2', {}, Z.gruppe(i), el('button', { type: 'button', class: 'name', style: 'color:inherit', onclick: antippen(i, null) }, `Gruppe ${i + 1}`), el('span', { class: 'farbname', text: Z.farbe(i).name })),
        el('ul', {}, x.map(id => el('li', {}, nameKnopf(id, antippen(i, id))))))))
    ];
  }

  /* ---------- Sitzplan ---------- */
  function sitzplanAnsicht(k, namen) {
    const r = k.raum, tische = new Set(r.tische), da = anwesend(k), sitzt = new Set(Object.values(k.plan)), ohne = k.sus.filter(s => !sitzt.has(s.id));
    const setzen = tu(() => {
      const e = K.plaetzeVerteilen(k, k.sus.map(s => s.id)); k.plan = e.plan; k.fest = e.fest; wahl = null;
      meldung = [e.ohne ? `Es fehlen ${e.ohne} Plätze.` : '', regelHinweis(k, e.verletzt)].filter(Boolean).join(' ');
    });
    const tippen = p => tu(() => {
      if (raumBearbeiten) {
        if (tische.has(p)) { r.tische = r.tische.filter(x => x !== p); delete k.plan[p]; k.fest = k.fest.filter(x => x !== p); } else r.tische.push(p);
        return;
      }
      if (!wahl) { if (k.plan[p]) wahl = { p, id: k.plan[p] }; return; }
      if (wahl.p !== p) {
        const hier = k.plan[p]; k.plan[p] = wahl.id;
        if (wahl.p) { if (hier) k.plan[wahl.p] = hier; else delete k.plan[wahl.p]; }
        k.fest = k.fest.filter(x => k.plan[x]);
      }
      wahl = null;
    });
    const groesse = (dz, ds) => tu(() => {
      r.z = Math.max(1, Math.min(14, r.z + dz)); r.s = Math.max(1, Math.min(16, r.s + ds));
      const drin = p => { const [z, s] = K.ort(p); return z < r.z && s < r.s; };
      r.tische = r.tische.filter(drin); for (const p in k.plan) if (!drin(p)) delete k.plan[p]; k.fest = k.fest.filter(drin);
    });
    const dreh = k.blick === 'lehrkraft', zellen = [];
    for (let z = 0; z < r.z; z++) for (let s = 0; s < r.s; s++) {
      const p = z + ',' + s, id = k.plan[p], fest = k.fest.includes(p);
      zellen.push(el('div', { class: 'platz' }, !tische.has(p) ? (raumBearbeiten ? el('button', { type: 'button', class: 'tisch luecke', 'aria-label': `Reihe ${z + 1}, Platz ${s + 1}: Tisch hinzufügen`, onclick: tippen(p) }, '+') : null)
        : el('button', { type: 'button', class: 'tisch' + (id ? '' : ' leer') + (fest ? ' fest' : '') + (wahl && wahl.p === p ? ' gewaehlt' : ''), 'data-platz': p,
            'aria-label': `Reihe ${z + 1}, Platz ${s + 1}: ${id ? namen[id] + (fest ? ', fest' : '') : 'frei'}`, onclick: tippen(p) }, id ? namen[id] : '')));
    }
    if (dreh) zellen.reverse();
    const tafel = el('div', { class: 'tafel ' + (dreh ? 'unten-t' : 'oben-t'), text: 'Tafel' });
    const vorlage = art => tu(() => { k.raum = K.raumVorlage(art, k.sus.length); k.plan = {}; k.fest = []; wahl = null; });
    return [
      el('div', { class: 'steuer' }, el('div', { class: 'zeile' },
        knopf(sitzt.size ? 'Neu mischen' : 'Plätze verteilen', setzen, 'knopf--primaer', { disabled: !k.sus.length }),
        knopf(dreh ? 'Blick zur Tafel' : 'Blick vom Pult', tu(() => { k.blick = dreh ? 'klasse' : 'lehrkraft'; })),
        knopf(raumBearbeiten ? 'Raum fertig' : 'Raum ändern', tu(() => { raumBearbeiten = !raumBearbeiten; wahl = null; })),
        sitzt.size ? [knopf('Beamer', beamer), knopf('Drucken', () => print())] : null,
        wahl && wahl.p ? [knopf(k.fest.includes(wahl.p) ? 'Platz lösen' : 'Platz festhalten', tu(() => { k.fest = k.fest.includes(wahl.p) ? k.fest.filter(x => x !== wahl.p) : k.fest.concat(wahl.p); wahl = null; }), 'knopf--akzent'),
          knopf('Vom Platz nehmen', tu(() => { delete k.plan[wahl.p]; k.fest = k.fest.filter(x => x !== wahl.p); wahl = null; }))] : null),
      raumBearbeiten ? el('div', { class: 'zeile', style: 'margin-top:1rem' },
        knopf('Zweiertische', vorlage('zweier'), 'knopf--klein'), knopf('U-Form', vorlage('u'), 'knopf--klein'), knopf('Gruppentische', vorlage('inseln'), 'knopf--klein'),
        knopf('Reihe +', groesse(1, 0), 'knopf--klein'), knopf('Reihe −', groesse(-1, 0), 'knopf--klein'), knopf('Spalte +', groesse(0, 1), 'knopf--klein'), knopf('Spalte −', groesse(0, -1), 'knopf--klein')) : null,
      el('p', { class: 'hilfe', text: raumBearbeiten ? `Felder antippen, um Tische hinzuzufügen oder zu entfernen. ${r.tische.length} Plätze für ${k.sus.length} Personen. Eine Vorlage leert den Plan.`
        : 'Zwei Plätze nacheinander antippen, um zu tauschen. Einen Namen antippen, um ihn festzuhalten: Er bleibt beim Mischen sitzen.' })),
      el('div', { class: 'raum' }, dreh ? null : tafel, el('div', { class: 'raster', style: `grid-template-columns:repeat(${r.s},minmax(0,1fr))` }, zellen), dreh ? tafel : null),
      ohne.length && sitzt.size ? el('div', { class: 'rest' }, el('h3', { text: 'Ohne Platz' }), ohne.map(s => el('button', { type: 'button', class: 'name' + (wahl && wahl.id === s.id ? ' gewaehlt' : ''), onclick: tu(() => { wahl = { p: null, id: s.id }; }) }, namen[s.id]))) : null
    ];
  }

  /* ---------- Zufallsauswahl ---------- */
  function auswahlAnsicht(k, namen) {
    const da = anwesend(k), offen = da.filter(i => !k.gezogen.includes(i));
    const ziehen = tu(() => {
      let topf = offen;
      if (!topf.length) { k.gezogen = []; topf = da.length > 1 ? da.filter(i => i !== k.aktuell) : da; }
      k.aktuell = topf[K.zufall(topf.length)]; k.gezogen.push(k.aktuell);
    });
    return [
      el('div', { class: 'ziehung', 'aria-live': 'polite' }, el('strong', { text: k.aktuell ? namen[k.aktuell] : '?' })),
      el('div', { class: 'zeile', style: 'margin-top:1rem' }, knopf('Name ziehen', ziehen, 'knopf--primaer', { disabled: !da.length }),
        el('span', { class: 'steuer zeile', style: 'margin:0' }, knopf('Von vorn', tu(() => { k.gezogen = []; k.aktuell = ''; })), knopf('Beamer', beamer))),
      el('p', { class: 'hilfe steuer', text: offen.length ? `Noch ${offen.length} von ${da.length} im Topf. Niemand kommt doppelt dran, bevor alle dran waren.` : 'Alle waren dran. Beim nächsten Ziehen beginnt eine neue Runde.' })
    ];
  }

  /* ---------- Gruppenpuzzle ---------- */
  const puzzle = window.PuzzleAnsicht({ el, knopf, tu, merke, zahl, liveZeichnen, beamer: () => beamer(), anwesend, fehlend, regelHinweis, arbeitZeile, melde: t => { meldung = t; } });

  /* ---------- Rahmen ---------- */
  function beamer() {
    wahl = null; meldung = ''; zeichnen(); document.body.classList.add('beamer');
    if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
  }
  function beamerAus() { document.body.classList.remove('beamer'); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); }
  document.getElementById('beamer-aus').addEventListener('click', beamerAus);
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) beamerAus(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (document.body.classList.contains('beamer')) beamerAus(); else if (wahl || puzzle.abwaehlen()) { wahl = null; zeichnen(); } } });

  function zeichnen() {
    const k = klasse(); if (k) S.aktiv = k.id;
    const hinweis = speicherFehler ? 'Der Browser speichert nicht. Beim Schließen der Seite gehen die Änderungen verloren.' : meldung;
    const teile = [el('div', { class: 'oben' },
      el('div', {}, el('h1', { text: 'Gruppen und Sitzplan' }), el('p', { class: 'hilfe', text: 'Die Klassenlisten bleiben in diesem Browser.' })),
      S.klassen.length ? el('div', { class: 'oben__klasse' }, el('div', {}, el('label', { for: 'klasse', text: 'Klasse oder Kurs' }),
        el('select', { id: 'klasse', onchange: tu(e => { S.aktiv = e.target.value; scanAus(); puzzle.vergessen(); wahl = null; raumBearbeiten = false; }) }, S.klassen.map(x => el('option', { value: x.id, text: x.name, selected: x === k }))))) : null)];
    if (k && (vorschau || untis)) { if (hinweis) teile.push(el('p', { class: 'meldung', role: 'status', text: hinweis })); teile.push(importBlock()); app.replaceChildren(...teile); return; }
    if (k) teile.push(el('div', { class: 'reiter', role: 'tablist' }, REITER.map(([id, t]) => el('button', { type: 'button', role: 'tab', 'aria-selected': String(S.reiter === id), onclick: tu(() => { S.reiter = id; wahl = null; puzzle.vergessen(); raumBearbeiten = false; regelnOffen = false; geschlechtOffen = false; fehltOffen = false; }) }, t))));
    if (hinweis) teile.push(el('p', { class: 'meldung', role: 'status', text: hinweis }));
    if (!k) teile.push(el('div', { style: 'margin-top:2rem' }, importBlock(), el('div', { class: 'zeile', style: 'margin-top:1rem' }, sicherungLaden())));
    else {
      const namen = K.anzeigen(k.sus);
      teile.push(el('p', { class: 'druckkopf', text: `${k.name}, ${new Date().toLocaleDateString('de-DE')}` }));
      teile.push(...{ klasse: klasseAnsicht, gruppen: gruppenAnsicht, puzzle: puzzle.ansicht, sitzplan: sitzplanAnsicht, auswahl: auswahlAnsicht }[S.reiter](k, namen).filter(Boolean));
    }
    const y = scrollY; app.replaceChildren(...teile); scrollTo(0, y);
  }

  const themaKnopf = document.getElementById('n-hell');
  const dunkel = () => document.documentElement.dataset.theme === 'dark';
  const themaText = () => { themaKnopf.textContent = dunkel() ? 'Hell' : 'Dunkel'; };
  themaKnopf.addEventListener('click', () => { const t = dunkel() ? 'light' : 'dark'; document.documentElement.dataset.theme = t; try { localStorage.setItem(THEMA, t); } catch (e) { /* egal */ } themaText(); });
  themaText(); zeichnen(); verbinden(); linkLesen(); untisLesen();
  if (Teams.bereit() && location.hash.includes('state=')) {
    S.reiter = 'klasse';
    mitTeams(async () => { if (await Teams.rueckkehr()) teams = await Teams.liste(); });
  }
})();
