/* Rechenteil ohne Oberfläche: CSV lesen und schreiben, Klassen abgleichen, Gruppen und Plätze verteilen. */
(function (global) {
  'use strict';
  let zaehler = 0;
  const neueId = p => p + Date.now().toString(36) + (zaehler++).toString(36);
  const sauber = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();

  /* ---------- CSV ---------- */
  const SPALTEN = {
    nach: ['nachname', 'longname', 'familienname', 'lastname', 'name'], // bei WebUntis ist „name“ nur der Kurzname, deshalb zuletzt
    vor: ['vorname', 'forename', 'rufname', 'firstname'],
    klasse: ['klasse', 'klassename', 'kurs', 'class'],
    austritt: ['exitdate', 'austrittsdatum', 'austritt'],
    id: ['untisid', 'id'],
    mail: ['email', 'emailadresse', 'emailaddress', 'addressemail'] // nur zum Erkennen doppelter Zeilen, wird nicht gespeichert
  };
  function zerlegen(text, trenner) {
    const zeilen = []; let zeile = [], feld = '', inQ = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (inQ) {
        if (c === '"') { if (text[i + 1] === '"') { feld += '"'; i++; } else inQ = false; }
        else feld += c;
      } else if (c === '"' && feld === '') inQ = true;
      else if (c === trenner) { zeile.push(feld); feld = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        zeile.push(feld); zeilen.push(zeile); zeile = []; feld = '';
      } else feld += c;
    }
    if (feld !== '' || zeile.length) { zeile.push(feld); zeilen.push(zeile); }
    return zeilen.filter(z => z.some(f => f.trim()));
  }
  function datum(t) {
    t = sauber(t); let m;
    if ((m = /^(\d{4})-?(\d{2})-?(\d{2})$/.exec(t))) return m[1] + m[2] + m[3];
    if ((m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(t))) return m[3] + m[2].padStart(2, '0') + m[1].padStart(2, '0');
    return '';
  }
  const tagHeute = (d = new Date()) => d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');

  // Liefert [{ name, sus: [{ uid?, vor, nach }] }]. Übernommen werden nur Name, Vorname, Klasse und die Untis-Nummer.
  function csvLesen(text, ersatzname, heute = tagHeute()) {
    text = String(text || '').replace(/^\ufeff/, '');
    const erste = text.split(/\r?\n/).find(z => z.trim()) || '';
    const trenner = ['\t', ';', ','].map(t => [erste.split(t).length, t]).sort((a, b) => b[0] - a[0])[0][1];
    const zeilen = zerlegen(text, trenner);
    if (!zeilen.length) return [];
    const kopf = zeilen[0].map(k => k.toLowerCase().replace(/[^a-zäöü]/g, ''));
    const sp = {};
    for (const f in SPALTEN) { const n = SPALTEN[f].find(n => kopf.includes(n)); sp[f] = n ? kopf.indexOf(n) : -1; }
    const mitKopf = sp.vor >= 0 && sp.nach >= 0;
    const klassen = new Map(), gesehen = new Set();
    for (const z of mitKopf ? zeilen.slice(1) : zeilen) {
      const wert = f => sp[f] >= 0 ? sauber(z[sp[f]]) : '';
      let vor, nach, klasse = '', uid = '';
      if (mitKopf) {
        const aus = datum(wert('austritt'));
        if (aus && aus < heute) continue;
        vor = wert('vor'); nach = wert('nach'); klasse = wert('klasse'); uid = wert('id');
      } else if (z.length >= 2) { nach = sauber(z[0]); vor = sauber(z[1]); }        // „Nachname, Vorname“
      else { const t = sauber(z[0]).split(' '); nach = t.length > 1 ? t.pop() : ''; vor = t.join(' '); } // „Vorname Nachname“
      if (!vor && !nach) continue;
      klasse = klasse || ersatzname || 'Neue Klasse';
      // Der Notenexport aus Teams kann dieselbe Person mehrfach nennen, einmal je Aufgabe.
      const mail = mitKopf ? wert('mail').toLowerCase() : '';
      if (mail) { const m = klasse + '\n' + mail; if (gesehen.has(m)) continue; gesehen.add(m); }
      if (!klassen.has(klasse)) klassen.set(klasse, []);
      const s = { vor, nach }; if (uid) s.uid = uid;
      klassen.get(klasse).push(s);
    }
    return [...klassen].map(([name, sus]) => ({ name, sus }));
  }
  function csvSchreiben(klassen) {
    const f = t => /[";\r\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
    const z = [['Klasse', 'Nachname', 'Vorname', 'Untis-ID']];
    for (const k of klassen) for (const s of k.sus) z.push([k.name, s.nach, s.vor, s.uid || '']);
    return '\ufeff' + z.map(r => r.map(x => f(String(x))).join(';')).join('\r\n') + '\r\n';
  }

  /* ---------- Klassen ---------- */
  const sortieren = sus => sus.sort((a, b) => a.nach.localeCompare(b.nach, 'de') || a.vor.localeCompare(b.vor, 'de'));
  const neueKlasse = name => ({
    id: neueId('k'), name, sus: [], fehlt: { tag: '', ids: [] }, regeln: [],
    gruppen: { art: 'zahl', zahl: 6, groesse: 4, ergebnis: [] },
    raum: raumVorlage('zweier', 32), plan: {}, fest: [], blick: 'klasse', gezogen: [], aktuell: ''
  });
  // Neue Liste übernehmen, ohne Sitzplan und Regeln der Gebliebenen zu verlieren.
  function abgleichen(k, neu) {
    const alt = k.sus.slice(), nimm = p => { const i = alt.findIndex(p); return i < 0 ? null : alt.splice(i, 1)[0]; };
    let dazu = 0;
    const gleich = (a, b) => sauber(a.vor).toLowerCase() === sauber(b.vor).toLowerCase() && sauber(a.nach).toLowerCase() === sauber(b.nach).toLowerCase();
    const quelle = u => String(u).startsWith('ms:'); // Microsoft- und Untis-Nummern sind nicht vergleichbar, dann zählt der Name
    // Erst alle Treffer über die Untis-Nummer, dann über den Namen.
    const treffer = neu.map(n => n.uid ? nimm(a => a.uid === String(n.uid)) : null);
    k.sus = sortieren(neu.map((n, i) => {
      const a = treffer[i] || nimm(a => gleich(a, n) && !(a.uid && n.uid && quelle(a.uid) === quelle(n.uid)));
      if (!a) dazu++;
      const s = { id: a ? a.id : neueId('s'), vor: sauber(n.vor), nach: sauber(n.nach) };
      const uid = n.uid ? String(n.uid) : a && a.uid; if (uid) s.uid = uid;
      return s;
    }));
    aufraeumen(k);
    return { dazu, weg: alt.length };
  }
  function aufraeumen(k) {
    const da = new Set(k.sus.map(s => s.id));
    k.regeln = k.regeln.filter(r => da.has(r.a) && da.has(r.b));
    for (const p in k.plan) if (!da.has(k.plan[p])) delete k.plan[p];
    k.fest = k.fest.filter(p => k.plan[p]);
    k.fehlt.ids = k.fehlt.ids.filter(i => da.has(i));
    k.gezogen = k.gezogen.filter(i => da.has(i));
    k.gruppen.ergebnis = k.gruppen.ergebnis.map(g => g.filter(i => da.has(i) || i.startsWith('gast:')));
    if (!da.has(k.aktuell)) k.aktuell = '';
  }
  // Rufname; bei doppelten Vornamen so viel vom Nachnamen wie nötig.
  function anzeigen(sus) {
    const m = {};
    for (const s of sus) {
      const v = s.vor || s.nach, doppelt = sus.filter(o => o !== s && (o.vor || o.nach) === v);
      if (!s.vor || !doppelt.length) { m[s.id] = v; continue; }
      let n = 1;
      while (n < s.nach.length && doppelt.some(o => o.nach.slice(0, n) === s.nach.slice(0, n))) n++;
      m[s.id] = v + ' ' + s.nach.slice(0, n) + (n < s.nach.length ? '.' : '');
    }
    return m;
  }

  /* ---------- Gruppen selbst bilden ---------- */
  const glatt = t => sauber(t).toLowerCase().replace(/[.,]/g, '').trim();
  // Wen meint der eingetippte Text? Nur eindeutige Treffer zählen.
  function finde(sus, text) {
    const t = glatt(text), kurz = anzeigen(sus);
    if (!t) return null;
    const treffer = sus.filter(s => {
      const v = glatt(s.vor), n = glatt(s.nach);
      return [v, `${v} ${n}`, `${n} ${v}`, `${v} ${n.slice(0, 1)}`, glatt(kurz[s.id])].map(x => x.trim()).includes(t);
    });
    return treffer.length === 1 ? treffer[0].id : null;
  }
  // Eintrag eines Geräts übernehmen. Es zählt nur, was sich seit dem letzten Eintrag geändert hat, damit Umbauten der Lehrkraft bleiben.
  function eintragen(k, m) {
    const r = k.runde, g = k.gruppen;
    if (!m || typeof m.g !== 'string' || !/^[\w-]{4,40}$/.test(m.g) || !Number.isInteger(m.v) || !Array.isArray(m.n)) return false;
    const alt = Object.prototype.hasOwnProperty.call(r.stand, m.g) ? r.stand[m.g] : { v: 0, n: [] };
    if (m.v <= alt.v) return false;
    const neu = [...new Set(m.n.filter(x => typeof x === 'string').map(x => sauber(x).slice(0, 40)).filter(Boolean))].slice(0, 12);
    let i = r.herkunft.indexOf(m.g);
    if (i < 0) { if (g.ergebnis.length >= 40) return false; i = g.ergebnis.push([]) - 1; r.herkunft[i] = m.g; }
    const id = t => finde(k.sus, t) || `gast:${m.g}:${t}`;
    for (const t of alt.n) if (!neu.includes(t)) g.ergebnis = g.ergebnis.map((x, j) => finde(k.sus, t) && j !== i ? x : x.filter(y => y !== id(t)));
    r.doppelt = r.doppelt.filter(d => d.g !== m.g || neu.includes(d.t));
    for (const t of neu) if (!alt.n.includes(t)) {
      if (g.ergebnis.some(x => x.includes(id(t)))) { if (!g.ergebnis[i].includes(id(t))) r.doppelt.push({ g: m.g, t }); } else g.ergebnis[i].push(id(t));
    }
    r.stand[m.g] = { v: m.v, n: neu };
    return true;
  }

  /* ---------- Verteilen ---------- */
  const zufall = n => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; };
  function mischen(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = zufall(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  // Belegung aus zufälligen Startlagen durch Tauschen verbessern, bis möglichst keine Regel verletzt ist.
  function optimieren(anfang, frei, kosten) {
    let bestes = null, bestK = Infinity;
    for (let v = 0; v < 25 && bestK > 0; v++) {
      const b = anfang.slice(), inhalt = mischen(frei.map(i => b[i]));
      frei.forEach((i, n) => { b[i] = inhalt[n]; });
      let k = kosten(b);
      for (let i = 0; i < 1200 && k > 0 && frei.length > 1; i++) {
        const x = frei[zufall(frei.length)], y = frei[zufall(frei.length)];
        if (x === y) continue;
        [b[x], b[y]] = [b[y], b[x]];
        const n = kosten(b);
        if (n <= k) k = n; else [b[x], b[y]] = [b[y], b[x]];
      }
      if (k < bestK) { bestK = k; bestes = b; }
    }
    return { belegung: bestes, verletzt: bestK };
  }
  function gruppenBilden(ids, regeln, anzahl) {
    if (!ids.length) return { gruppen: [], verletzt: 0 };
    anzahl = Math.max(1, Math.min(anzahl, ids.length));
    const platz = ids.map((_, i) => i % anzahl);
    const aktiv = regeln.filter(r => ids.includes(r.a) && ids.includes(r.b));
    const r = optimieren(ids, ids.map((_, i) => i), b => {
      const g = {}; b.forEach((id, i) => { g[id] = platz[i]; });
      return aktiv.filter(x => (g[x.a] === g[x.b]) !== (x.art === 'zusammen')).length;
    });
    const gruppen = Array.from({ length: anzahl }, () => []);
    r.belegung.forEach((id, i) => gruppen[platz[i]].push(id));
    return { gruppen, verletzt: r.verletzt };
  }
  const ort = p => p.split(',').map(Number);
  function raumVorlage(art, n) {
    const t = [];
    if (art === 'u') {
      const s = 10, tiefe = Math.max(2, Math.ceil((n - s) / 2) + 1);
      for (let z = 0; z < tiefe - 1; z++) t.push(z + ',0', z + ',' + (s - 1));
      for (let x = 0; x < s; x++) t.push((tiefe - 1) + ',' + x);
      return { z: tiefe, s, tische: t };
    }
    if (art === 'inseln') {
      const inseln = Math.ceil(n / 4), z = Math.ceil(inseln / 4);
      for (let i = 0; i < inseln; i++) { const a = Math.floor(i / 4) * 3, b = (i % 4) * 3; t.push(`${a},${b}`, `${a},${b + 1}`, `${a + 1},${b}`, `${a + 1},${b + 1}`); }
      return { z: z * 3 - 1, s: 11, tische: t };
    }
    const spalten = [0, 1, 3, 4, 6, 7], z = Math.ceil(n / 6); // Zweiertische mit zwei Gängen
    for (let y = 0; y < z; y++) for (const x of spalten) t.push(y + ',' + x);
    return { z, s: 8, tische: t };
  }
  function plaetzeVerteilen(k, ids) {
    const fest = k.fest.filter(p => k.raum.tische.includes(p) && k.plan[p]);
    const gesetzt = new Set(fest.map(p => k.plan[p]));
    const offen = ids.filter(i => !gesetzt.has(i));
    const freie = k.raum.tische.filter(p => !fest.includes(p)).sort((a, b) => ort(a)[0] - ort(b)[0] || ort(a)[1] - ort(b)[1]).slice(0, offen.length);
    const gemischt = mischen(offen), sitzen = gemischt.slice(0, freie.length);
    const orte = fest.concat(freie), anfang = fest.map(p => k.plan[p]).concat(sitzen);
    const drin = new Set(anfang), aktiv = k.regeln.filter(r => drin.has(r.a) && drin.has(r.b));
    const o = orte.map(ort);
    const r = optimieren(anfang, freie.map((_, i) => i + fest.length), b => {
      const wo = {}; b.forEach((id, i) => { wo[id] = o[i]; });
      return aktiv.filter(x => {
        const [z1, s1] = wo[x.a], [z2, s2] = wo[x.b], dz = Math.abs(z1 - z2), ds = Math.abs(s1 - s2);
        return x.art === 'zusammen' ? dz + ds !== 1 : Math.max(dz, ds) <= 1;
      }).length;
    });
    const plan = {}; r.belegung.forEach((id, i) => { plan[orte[i]] = id; });
    return { plan, fest, verletzt: r.verletzt, ohne: offen.length - freie.length };
  }

  global.Kern = { neueId, sauber, csvLesen, csvSchreiben, tagHeute, neueKlasse, abgleichen, aufraeumen, anzeigen, finde, eintragen, mischen, zufall, gruppenBilden, raumVorlage, plaetzeVerteilen, ort };
})(window);
