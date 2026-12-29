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
    g: ['geschlecht', 'gender'],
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
  const geschlecht = t => ({ w: 'w', f: 'w', weiblich: 'w', female: 'w', m: 'm', männlich: 'm', male: 'm', d: 'd', divers: 'd' })[sauber(t).toLowerCase()] || '';
  function datum(t) {
    t = sauber(t); let m;
    if ((m = /^(\d{4})-?(\d{2})-?(\d{2})$/.exec(t))) return m[1] + m[2] + m[3];
    if ((m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(t))) return m[3] + m[2].padStart(2, '0') + m[1].padStart(2, '0');
    return '';
  }
  const tagHeute = (d = new Date()) => d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');

  // Liefert [{ name, sus: [{ uid?, vor, nach }] }]. Übernommen werden nur Name, Vorname, Klasse, Geschlecht und die Untis-Nummer.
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
      let vor, nach, klasse = '', uid = '', g = '';
      if (mitKopf) {
        const aus = datum(wert('austritt'));
        if (aus && aus < heute) continue;
        vor = wert('vor'); nach = wert('nach'); klasse = wert('klasse'); uid = wert('id'); g = geschlecht(wert('g'));
      } else if (z.length >= 2) { nach = sauber(z[0]); vor = sauber(z[1]); }        // „Nachname, Vorname“
      else { const t = sauber(z[0]).split(' '); nach = t.length > 1 ? t.pop() : ''; vor = t.join(' '); } // „Vorname Nachname“
      if (!vor && !nach) continue;
      klasse = klasse || ersatzname || 'Neue Klasse';
      // Der Notenexport aus Teams kann dieselbe Person mehrfach nennen, einmal je Aufgabe.
      const mail = mitKopf ? wert('mail').toLowerCase() : '';
      if (mail) { const m = klasse + '\n' + mail; if (gesehen.has(m)) continue; gesehen.add(m); }
      if (!klassen.has(klasse)) klassen.set(klasse, []);
      const s = { vor, nach }; if (uid) s.uid = uid; if (g) s.g = g;
      klassen.get(klasse).push(s);
    }
    return [...klassen].map(([name, sus]) => ({ name, sus }));
  }
  function csvSchreiben(klassen) {
    const f = t => /[";\r\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
    const z = [['Klasse', 'Nachname', 'Vorname', 'Untis-ID', 'Geschlecht']];
    for (const k of klassen) for (const s of k.sus) z.push([k.name, s.nach, s.vor, s.uid || '', s.g || '']);
    return '\ufeff' + z.map(r => r.map(x => f(String(x))).join(';')).join('\r\n') + '\r\n';
  }

  /* ---------- Klassen ---------- */
  const sortieren = sus => sus.sort((a, b) => a.nach.localeCompare(b.nach, 'de') || a.vor.localeCompare(b.vor, 'de'));
  const neueKlasse = name => ({
    id: neueId('k'), name, sus: [], fehlt: { tag: '', ids: [] }, regeln: [],
    gruppen: { art: 'zahl', zahl: 6, groesse: 4, ergebnis: [], rest: 'mehr', gemischt: false, andere: true, tag: '', letzte: [] },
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
      const g = geschlecht(n.g) || (a && a.g); if (g) s.g = g;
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
    k.gruppen.letzte = (k.gruppen.letzte || []).map(g => g.filter(i => da.has(i)));
    k.gruppen.ergebnis = k.gruppen.ergebnis.map(g => g.filter(i => da.has(i) || i.startsWith('gast:')));
    if (!da.has(k.aktuell)) k.aktuell = '';
    if (k.puzzle) for (const i in k.puzzle.leute) if (!da.has(i) && !i.startsWith('gast:')) delete k.puzzle.leute[i];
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
  // Gruppengröße k: Geht es nicht auf, haben einige Gruppen eine Person mehr oder eine weniger.
  const anzahlGruppen = (n, k, rest) => Math.max(1, rest === 'weniger' ? Math.ceil(n / k) : Math.floor(n / k));
  // opt.geschlecht: { id: 'w' | 'm' | 'd' } für gemischte Gruppen, opt.frueher: [{ gruppen, gewicht }], deren Paare möglichst nicht wieder zusammenkommen.
  function gruppenBilden(ids, regeln, anzahl, opt = {}) {
    if (!ids.length) return { gruppen: [], verletzt: 0, wieder: 0 };
    anzahl = Math.max(1, Math.min(anzahl, ids.length));
    const platz = ids.map((_, i) => i % anzahl), groesse = Array(anzahl).fill(0); platz.forEach(p => { groesse[p]++; });
    const nr = new Map(ids.map((id, i) => [id, i]));
    const aktiv = regeln.filter(r => nr.has(r.a) && nr.has(r.b));
    const paare = new Map();
    for (const f of opt.frueher || []) for (const g of f.gruppen) for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) if (nr.has(g[i]) && nr.has(g[j])) {
      const s = [g[i], g[j]].sort().join('|'), alt = paare.get(s); paare.set(s, { a: g[i], b: g[j], w: Math.max(f.gewicht, alt ? alt.w : 0) });
    }
    const fruehere = [...paare.values()], arten = [];
    for (const a of ['w', 'm']) {
      const drin = opt.geschlecht ? ids.filter(i => opt.geschlecht[i] === a) : [];
      if (drin.length) arten.push({ drin, soll: groesse.map(s => drin.length * s / ids.length) });
    }
    const regelbruch = g => aktiv.filter(x => (g[x.a] === g[x.b]) !== (x.art === 'zusammen')).length;
    const lage = b => { const g = {}; b.forEach((id, i) => { g[id] = platz[i]; }); return g; };
    const e = optimieren(ids, ids.map((_, i) => i), b => {
      const g = lage(b); let k = 1000 * regelbruch(g);
      for (const a of arten) { const z = Array(anzahl).fill(0); for (const i of a.drin) z[g[i]]++; z.forEach((n, i) => { k += 20 * Math.max(0, Math.floor(a.soll[i]) - n, n - Math.ceil(a.soll[i])); }); }
      for (const p of fruehere) if (g[p.a] === g[p.b]) k += p.w;
      return k;
    });
    const gruppen = Array.from({ length: anzahl }, () => []), g = lage(e.belegung);
    e.belegung.forEach((id, i) => gruppen[platz[i]].push(id));
    return { gruppen, verletzt: regelbruch(g), wieder: fruehere.filter(p => g[p.a] === g[p.b]).length };
  }
  function setzeFehlt(k, id, weg) {
    const heute = tagHeute(), ids = (k.fehlt.tag === heute ? k.fehlt.ids : []).filter(i => i !== id);
    if (weg) { ids.push(id); k.gruppen.ergebnis = k.gruppen.ergebnis.map(g => g.filter(i => i !== id)); }
    k.fehlt = { tag: heute, ids };
  }

  /* ---------- Lerngruppe weitergeben ---------- */
  const b64 = b => { let s = ''; for (const x of new Uint8Array(b)) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const vonB64 = t => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const strom = async (b, s) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(s)).arrayBuffer());
  function lerngruppe(k, mit) {
    const nr = Object.fromEntries(k.sus.map((s, i) => [s.id, i])), d = { v: 1, n: k.name, s: k.sus.map(s => mit.geschlecht && s.g ? [s.vor, s.nach, s.g] : [s.vor, s.nach]) };
    if (mit.sitzplan) d.z = { r: k.raum, p: Object.entries(k.plan).map(([p, i]) => [p, nr[i]]), f: k.fest };
    if (mit.regeln) d.r = k.regeln.map(r => [r.art, nr[r.a], nr[r.b]]);
    return d;
  }
  async function packen(d) {
    const roh = new TextEncoder().encode(JSON.stringify(d));
    return global.CompressionStream ? '1.' + b64(await strom(roh, new CompressionStream('deflate'))) : '0.' + b64(roh);
  }
  async function auspacken(t) {
    if (t.length > 20000) throw new Error('zu lang');
    let b = vonB64(t.slice(2)); if (t.startsWith('1.')) b = await strom(b, new DecompressionStream('deflate'));
    return JSON.parse(new TextDecoder().decode(b));
  }
  // Einteilung für den QR-Code am Beamer. Knapp gehalten, damit der Code grob bleibt und sich aus der letzten Reihe scannen lässt.
  // Erste Zeile: Kurs, Tag, Auftrag. Danach je Gruppe eine Zeile, getrennt durch Tabulatoren. Leere Gruppen bleiben, damit die Nummern stimmen.
  const einteilungPacken = (kurs, tag, auftrag, gruppen) => b64(new TextEncoder().encode([[kurs, tag, auftrag || ''], ...gruppen].map(z => z.map(sauber).join('\t')).join('\n')));
  function einteilungLesen(t) {
    try {
      if (!t || t.length > 6000) return null;
      const [kopf, ...z] = new TextDecoder('utf-8', { fatal: true }).decode(vonB64(t)).split('\n'), [kurs, tag, auftrag] = kopf.split('\t');
      const gruppen = z.slice(0, 60).map(x => x.split('\t').map(n => sauber(n).slice(0, 60)).filter(Boolean));
      return tag && gruppen.flat().length ? { kurs: sauber(kurs).slice(0, 60), tag: sauber(tag).slice(0, 20), auftrag: sauber(auftrag).slice(0, 160), gruppen } : null;
    } catch (e) { return null; }
  }
  // Fremde Daten streng prüfen. Ergebnis hat die Form der CSV-Vorschau, „extra“ kommt nach dem Abgleich dazu.
  function lerngruppeLesen(d) {
    if (!d || d.v !== 1 || !Array.isArray(d.s) || !d.s.length || d.s.length > 200) return null;
    const kurz = (x, n = 60) => typeof x === 'string' ? sauber(x).slice(0, n) : '';
    const sus = d.s.map(x => { const s = Array.isArray(x) ? { vor: kurz(x[0]), nach: kurz(x[1]) } : {}, g = Array.isArray(x) ? geschlecht(kurz(x[2])) : ''; if (g) s.g = g; return s; });
    if (sus.some(s => !s.vor && !s.nach)) return null;
    const nr = i => Number.isInteger(i) && i >= 0 && i < sus.length, extra = {};
    if (Array.isArray(d.r)) extra.regeln = d.r.filter(r => Array.isArray(r) && ['getrennt', 'zusammen'].includes(r[0]) && nr(r[1]) && nr(r[2]) && r[1] !== r[2]);
    const z = d.z;
    if (z && z.r && Number.isInteger(z.r.z) && Number.isInteger(z.r.s) && z.r.z > 0 && z.r.z <= 40 && z.r.s > 0 && z.r.s <= 16 && Array.isArray(z.r.tische) && Array.isArray(z.p) && Array.isArray(z.f)) {
      const da = p => typeof p === 'string' && /^\d{1,2},\d{1,2}$/.test(p) && ort(p)[0] < z.r.z && ort(p)[1] < z.r.s, tische = [...new Set(z.r.tische.filter(da))], belegt = new Set();
      const p = z.p.filter(x => Array.isArray(x) && tische.includes(x[0]) && nr(x[1]) && !belegt.has(x[1]) && belegt.add(x[1]));
      extra.sitzplan = { raum: { z: z.r.z, s: z.r.s, tische }, p, fest: z.f.filter(x => p.some(y => y[0] === x)) };
    }
    return { name: kurz(d.n) || 'Lerngruppe', sus, extra };
  }
  function extraUebernehmen(k, neu) {
    // Reihenfolge der Datei auf die Kennungen der Klasse abbilden, auch bei gleichen Namen.
    const frei = k.sus.slice(), id = neu.sus.map(n => { const i = frei.findIndex(s => s.vor === n.vor && s.nach === n.nach); return i < 0 ? null : frei.splice(i, 1)[0].id; });
    const e = neu.extra || {};
    if (e.regeln) k.regeln = e.regeln.map(([art, a, b]) => ({ art, a: id[a], b: id[b] })).filter(r => r.a && r.b);
    if (e.sitzplan) { k.raum = e.sitzplan.raum; k.plan = {}; for (const [p, i] of e.sitzplan.p) if (id[i]) k.plan[p] = id[i]; k.fest = e.sitzplan.fest.filter(p => k.plan[p]); }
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

  global.Kern = { neueId, sauber, csvLesen, csvSchreiben, tagHeute, neueKlasse, abgleichen, aufraeumen, anzeigen, finde, eintragen, mischen, zufall, gruppenBilden, anzahlGruppen, setzeFehlt, lerngruppe, einteilungPacken, einteilungLesen, b64, vonB64, packen, auspacken, lerngruppeLesen, extraUebernehmen, raumVorlage, plaetzeVerteilen, ort };
})(window);
