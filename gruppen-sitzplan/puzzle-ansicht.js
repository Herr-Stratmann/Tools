/* Oberfläche für das Gruppenpuzzle. Die Helfer kommen aus app.js. */
(function (global) {
  'use strict';
  const K = global.Kern, P = global.Puzzle, Z = global.Zeichen, PHASEN = ['Stammgruppen', 'Expertengruppen', 'Zurück in die Stammgruppen'];
  global.PuzzleAnsicht = function ({ el, knopf, tu, merke, zahl, liveZeichnen, beamer, anwesend, fehlend, regelHinweis, arbeitZeile, melde }) {
    let wahl = '', andere = false, codeAn = false, themenOffen = false, fehltOffen = false, zurueck = [];
    const phase = k => { const p = P.von(k); return p.phasen[p.phase]; };
    const vergessen = () => { wahl = ''; andere = false; codeAn = false; fehltOffen = false; zurueck = []; };
    const abwaehlen = () => { const war = wahl; wahl = ''; return !!war; };
    const spaeter = () => setTimeout(liveZeichnen, 300);

    function ansicht(k, namen) {
      const p = P.von(k), da = [...anwesend(k), ...p.extra], fertig = P.gibtEs(p), l = P.lage(p, da), inExperten = p.phase === 1 ? !andere : andere;
      namen = { ...namen }; for (const id of p.extra) namen[id] = id.split(':').slice(2).join(':');
      const marke = i => p.leute[i].t < 0 ? 'hört zu' : P.name(p, l, p.leute[i].t, p.leute[i].x), thema = t => P.BUCHSTABE[t] + (p.themen[t] ? ' ' + p.themen[t] : '');
      // Jede Änderung lässt sich zurücknehmen, auch „fehlt“.
      const stand = () => JSON.stringify({ p: k.puzzle, f: k.fehlt, g: k.gruppen.ergebnis });
      const aendern = fn => tu((...a) => { const vorher = stand(), r = fn(...a); if (stand() !== vorher) zurueck = [...zurueck.slice(-19), vorher]; return r; });
      const pruefen = () => { const q = k.puzzle, m = regelHinweis(k, P.bruch(q, [...anwesend(k), ...q.extra], k.regeln)); if (m) melde(m); };
      const verteilen = aendern(() => {
        const g = Object.fromEntries(k.sus.map(s => [s.id, s.g])); melde(regelHinweis(k, P.verteilen(p, da, k.regeln, g))); wahl = ''; andere = false; themenOffen = false;
      });

      /* ---------- Einstellungen ---------- */
      const n = da.length;
      const ergibt = () => { const h = P.stammZahl(p, n), kl = Math.floor(n / h), rest = n % h; return `${n} sind da. Das ergibt ${h} ${h === 1 ? 'Stammgruppe' : 'Stammgruppen'} mit ${rest ? `${kl} bis ${kl + 1}` : kl} Personen.` + (n < 2 * p.anzahl ? ' Für dieses Puzzle sind das wenige, weil manche ihr Thema allein vorbereiten. Mit weniger Themen klappt es besser.' : kl < p.anzahl ? ' In manchen Gruppen fehlt dann ein Thema. Die Seite schlägt vor, wer es dort zusätzlich erklärt.' : rest || n % p.anzahl ? ' Überzählige teilen sich ein Thema zu zweit.' : ''); };
      const auswahl = (id, label, wert, liste, fn) => el('div', {}, el('label', { for: id, text: label }), el('select', { id, onchange: fn }, liste.map(([w, t]) => el('option', { value: w, text: t, selected: String(w) === String(wert) }))));
      const einstellungen = el('div', {}, el('div', { class: 'zeile' },
        auswahl('pz-n', 'Themen', p.anzahl, [2, 3, 4, 5, 6, 7, 8].map(x => [x, x]), tu(e => { p.anzahl = +e.target.value; })),
        auswahl('pz-rest', 'Wenn es nicht aufgeht', p.rest, [['mehr', 'lieber ein Thema doppelt'], ['weniger', 'lieber kleinere Gruppen']], tu(e => { p.rest = e.target.value; })),
        auswahl('pz-max', 'Expertengruppen höchstens', p.hoechstens, [3, 4, 5, 6, 7, 8].map(x => [x, x + ' Personen']), tu(e => { p.hoechstens = +e.target.value; })),
        knopf(fertig ? 'Neu verteilen' : 'Puzzle verteilen', verteilen, fertig ? '' : 'knopf--primaer', { disabled: n < 2 })),
        el('ul', { class: 'optionen' }, el('li', {}, el('label', {}, el('input', { type: 'checkbox', checked: p.gemischt, onchange: tu(e => { p.gemischt = e.target.checked; }) }), 'Stammgruppen nach Geschlecht gemischt'))),
        n ? el('p', { class: 'hilfe', text: ergibt() }) : null,
        el('div', { class: 'themen' }, Array.from({ length: fertig ? Math.max(p.n, p.anzahl) : p.anzahl }, (_, t) => el('div', {}, el('label', { for: 'pz-t' + t, text: 'Thema ' + P.BUCHSTABE[t] }),
          el('input', { id: 'pz-t' + t, type: 'text', maxlength: 40, value: p.themen[t] || '', placeholder: 'freiwillig', onchange: merke(x => { p.themen[t] = K.sauber(x.value); if (fertig) spaeter(); }) }),
          fertig && t < p.n ? el('div', { class: 'optionen' }, el('label', {}, el('input', { type: 'checkbox', checked: p.lehrkraft.includes(t), onchange: aendern(e => { p.lehrkraft = p.lehrkraft.filter(x => x !== t).concat(e.target.checked ? t : []); }) }), 'erkläre ich selbst')) : null))));

      const fehltListe = el('details', { open: fehltOffen, ontoggle: e => { fehltOffen = e.target.open; } }, el('summary', { text: `Fehlt heute (${fehlend(k).length})` }),
        el('div', {}, k.sus.map(s => el('button', { type: 'button', class: 'wahl', 'aria-pressed': String(fehlend(k).includes(s.id)), onclick: aendern(() => { K.setzeFehlt(k, s.id, !fehlend(k).includes(s.id)); if (wahl === s.id) wahl = ''; pruefen(); }) }, namen[s.id]))));
      const gast = el('input', { id: 'pz-gast', type: 'text', maxlength: 40, 'aria-label': 'Weiterer Name', placeholder: 'Weiterer Name' });
      const gastZeile = el('div', { class: 'zeile', style: 'margin-top:.5rem' }, el('div', {}, gast), knopf('Name ergänzen', aendern(() => {
        const t = K.sauber(gast.value); if (!t) return;
        const id = K.finde(k.sus, t); if (id) { if (fehlend(k).includes(id)) K.setzeFehlt(k, id, false); else melde(t + ' ist schon dabei.'); return; }
        p.extra.push(`gast:hand${K.neueId('')}:${t}`);
      })));
      if (!fertig) return [el('div', { class: 'steuer' }, el('p', { class: 'hilfe', style: 'margin-bottom:1rem', text: 'In jeder Stammgruppe übernimmt jede Person ein Thema. Alle mit demselben Thema treffen sich in Expertengruppen und erklären es danach in ihrer Stammgruppe.' }), einstellungen, fehltListe, gastZeile)];

      /* ---------- Vorschläge ---------- */
      const { schritte, danach } = P.plan(p, da, k.regeln), S = s => 'Stammgruppe ' + (s + 1);
      const satz = v => ({
        neu: () => `${namen[v.id]} kommt in ${S(v.s)} ${v.t < 0 ? 'und hört dort zu' : `und übernimmt Thema ${thema(v.t)}`}.`,
        aufloesen: () => `${S(v.s)} ist zu klein und wird aufgelöst: ${v.ziele.map(z => `${namen[z.id]} in ${S(z.s)}`).join(', ')}.`,
        umlernen: () => `In ${S(v.s)} fehlt Thema ${thema(v.t)}: ${namen[v.id]} übernimmt es.`,
        wechsel: () => `In ${S(v.s)} fehlt Thema ${thema(v.t)}: ${namen[v.id]} wechselt aus ${S(v.von)} dorthin, weil es dort doppelt besetzt ist.`,
        helfer: () => `In ${S(v.s)} fehlt Thema ${thema(v.t)}: ${namen[v.id]} aus ${S(v.von)} erklärt es dort zusätzlich.`,
        lehrkraft: () => `Für Thema ${thema(v.t)} ist niemand da: Du erklärst es selbst.`,
        zusammenlegen: () => `${namen[v.id]} wäre bei Thema ${thema(v.t)} allein und geht in die andere Expertengruppe dazu.`
      })[v.art]();
      const allein = p.phase < 2 ? l.experten.flatMap((g, t) => { return p.lehrkraft.includes(t) ? [] : g.filter(z => z && z.length === 1).map(z => `${namen[z[0]]} bereitet Thema ${thema(t)} allein vor.`); }) : [];
      const handeln = schritte.length || allein.length ? el('section', { class: 'handeln steuer', role: 'status' }, el('h2', { text: schritte.length ? 'Das Puzzle geht gerade nicht auf' : 'Gut zu wissen' }),
        el('ul', {}, schritte.map(v => el('li', { text: satz(v) })), schritte.length ? null : allein.map(t => el('li', { text: t }))),
        schritte.length ? el('div', { class: 'zeile' }, knopf(schritte.length === 1 ? 'Vorschlag übernehmen' : 'Alle Vorschläge übernehmen', aendern(() => { k.puzzle = danach; wahl = ''; pruefen(); }), 'knopf--primaer')) : null,
        schritte.length ? el('p', { class: 'hilfe', text: 'Oder löse es selbst: Namen antippen und umsetzen.' }) : null) : null;

      /* ---------- Umsetzen ---------- */
      const tippen = id => aendern(() => {
        if (!wahl) { wahl = id; return; }
        if (wahl !== id) { P.tauschen(p, wahl, id, inExperten); pruefen(); } wahl = '';
      });
      if (wahl && !da.includes(wahl)) wahl = '';
      const platz = wahl && p.leute[wahl], xNeu = t => { let x = 0; while (l.experten[t][x]) x++; return x; };
      const expertenWahl = Array.from({ length: p.n }, (_, t) => t).flatMap(t => {
        const g = l.experten[t].map((_, x) => x).filter(x => l.experten[t][x]);
        return [...g.map(x => [`${t},${x}`, P.name(p, l, t, x) + (p.themen[t] ? ' ' + p.themen[t] : '')]), [`${t},${xNeu(t)}`, `${thema(t)}, neue Expertengruppe`]];
      });
      const umsetzen = platz ? el('section', { class: 'handeln steuer' }, el('h2', { text: namen[wahl] }), el('div', { class: 'zeile' },
        auswahl('pz-s', 'Stammgruppe', platz.s, [...l.stamm.map((_, s) => s).filter(s => l.stamm[s].length).map(s => [s, S(s)]), [l.stamm.findIndex(g => !g.length) < 0 ? p.stamm : l.stamm.findIndex(g => !g.length), 'Neue Stammgruppe']], aendern(e => { P.setzen(p, da, wahl, { s: +e.target.value }); pruefen(); })),
        auswahl('pz-x', 'Thema und Expertengruppe', platz.t < 0 ? '-1,0' : `${platz.t},${platz.x}`, [...expertenWahl, ['-1,0', 'hört nur zu']], aendern(e => { const [t, x] = e.target.value.split(',').map(Number); P.setzen(p, da, wahl, { t, x }); pruefen(); })),
        knopf('Fehlt ab jetzt', aendern(() => { if (p.extra.includes(wahl)) { p.extra = p.extra.filter(i => i !== wahl); delete p.leute[wahl]; } else K.setzeFehlt(k, wahl, true); wahl = ''; }), 'knopf--akzent'),
        knopf('Fertig', tu(() => { wahl = ''; }))),
        el('p', { class: 'hilfe', text: 'Oder einen zweiten Namen antippen, um zu tauschen.' + (p.phase && !inExperten ? ' Das Thema bleibt dabei bei der Person, außer beide sind in derselben Gruppe.' : '') })) : null;

      /* ---------- Karten ---------- */
      const nameKnopf = id => el('button', { type: 'button', class: 'name' + (wahl === id ? ' gewaehlt' : ''), 'aria-pressed': String(wahl === id), onclick: tippen(id) }, namen[id]);
      const themaMarke = (t, text) => el('span', { class: 'marke' }, t < 0 ? null : [Z.thema(t), ' '], text);
      const stammKarten = () => el('div', { class: 'gruppen' }, l.stamm.map((g, s) => g.length ? el('section', { class: 'gruppe', style: 'border-top-color:' + Z.farbe(s).flaeche }, el('h2', {}, Z.gruppe(s), el('span', { text: S(s) }), el('span', { class: 'farbname', text: Z.farbe(s).name })), el('ul', {},
        g.map(id => el('li', { class: 'person' }, nameKnopf(id), themaMarke(p.leute[id].t, marke(id)))),
        l.helfer[s].map(id => el('li', { class: 'person' }, el('span', { class: 'zusatz', style: 'flex:1', text: `${namen[id]} aus ${p.leute[id].s + 1} hilft aus` }), themaMarke(p.leute[id].t, marke(id)))),
        p.lehrkraft.filter(t => !l.kann(s, t).length).map(t => el('li', { class: 'person' }, el('span', { class: 'zusatz', style: 'flex:1', text: 'Lehrkraft erklärt' }), themaMarke(t, P.BUCHSTABE[t]))),
        l.fehlt[s].length ? el('li', { class: 'zusatz steuer', style: 'margin:0', text: `Es fehlt: ${l.fehlt[s].map(t => P.BUCHSTABE[t]).join(', ')}` }) : null)) : null));
      const expertenKarten = () => el('div', { class: 'gruppen' }, l.experten.flatMap((e, t) => e.map((g, x) => el('section', { class: 'gruppe' }, el('h2', {}, Z.thema(t), el('span', { text: 'Experten ' + P.name(p, l, t, x) })), p.themen[t] ? el('p', { class: 'thema', text: p.themen[t] }) : null,
        el('ul', {}, g.map(id => el('li', { class: 'person' }, nameKnopf(id), el('span', { class: 'marke marke--stamm', style: `background:${Z.farbe(p.leute[id].s).flaeche};color:${Z.farbe(p.leute[id].s).schrift}` }, Z.nurSymbol(p.leute[id].s), ' Stamm ' + (p.leute[id].s + 1))))))).filter(Boolean)));
      const legende = p.themen.slice(0, p.n).some(Boolean) ? el('ul', { class: 'legende' }, Array.from({ length: p.n }, (_, t) => el('li', {}, Z.thema(t), ' ', el('strong', { text: P.BUCHSTABE[t] }), p.themen[t] ? ' ' + p.themen[t] : ''))) : null;

      const url = () => location.origin + location.pathname.replace(/[^/]*$/, '') + 'meine-gruppe/#' + P.packen(k.name, new Date().toLocaleDateString('de-DE'), p, da, namen);
      const code = codeAn ? el('section', { class: 'runde' }, el('div', { id: 'gruppen-code' }, QR.svg(url()) || el('p', { text: 'Für einen QR-Code ist das Puzzle zu groß. Bitte die Themen kürzer benennen.' })),
        el('div', {}, el('h2', { text: 'Wo gehöre ich hin?' }), el('p', { text: 'Scannt den Code und tippt auf euren Namen. Ihr seht eure Stammgruppe, euer Thema und eure Expertengruppe.' }),
          el('div', { class: 'steuer' }, el('p', { class: 'hilfe', text: 'Der Code gilt für alle drei Phasen. Nach einer Änderung müssen die Betroffenen neu scannen. Die Namen stecken nur im Code, verschickt wird nichts.' }),
            el('div', { class: 'zeile', style: 'margin-top:1rem' }, knopf('Beamer', beamer, 'knopf--primaer'), knopf('Code ausblenden', tu(() => { codeAn = false; })))))) : null;

      const f = p.phasen[p.phase], zuPhase = i => aendern(() => { p.phasen.forEach(x => { x.timerEnde = 0; }); p.phase = i; andere = false; wahl = ''; });
      const heute = K.tagHeute(), alt = p.tag && p.tag !== heute;
      const karten = el('div', { class: codeAn ? 'nicht-am-beamer' : '' }, inExperten ? expertenKarten() : stammKarten());
      return [
        el('div', { class: 'steuer' },
          el('details', { open: themenOffen, ontoggle: e => { themenOffen = e.target.open; } }, el('summary', { text: 'Themen und Einteilung' }), einstellungen),
          fehltListe, gastZeile,
          el('div', { class: 'phasen', role: 'group', 'aria-label': 'Phase' }, PHASEN.map((t, i) => el('button', { type: 'button', 'aria-pressed': String(p.phase === i), onclick: zuPhase(i) }, `${i + 1}. ${t}`))),
          alt ? el('p', { class: 'hilfe', text: 'Diese Einteilung ist von einem früheren Tag. Hake unter „Fehlt heute“ ab, wer jetzt nicht da ist, dann geht es damit weiter.' }) : null,
          el('div', { class: 'zeile' },
            el('div', { style: 'flex:1 1 16rem' }, el('label', { for: 'pz-auftrag', text: 'Arbeitsauftrag für diese Phase' }), el('input', { id: 'pz-auftrag', type: 'text', maxlength: 120, value: f.auftrag, onchange: merke(x => { f.auftrag = K.sauber(x.value); const z = document.getElementById('arbeit-text'); if (z) z.textContent = f.auftrag; }) })),
            el('div', {}, el('label', { for: 'pz-min', text: 'Minuten' }), el('input', { id: 'pz-min', type: 'number', min: 1, max: 180, value: f.minuten, onchange: merke(x => { f.minuten = zahl(x, 1, 180); }) })),
            codeAn ? null : knopf('Beamer', beamer), codeAn ? null : knopf('QR-Code für die iPads', tu(() => { codeAn = true; }), '', { disabled: !location.protocol.startsWith('http') }),
            knopf('Drucken', () => print()), knopf(inExperten ? 'Stammgruppen ansehen' : 'Expertengruppen ansehen', tu(() => { andere = !andere; wahl = ''; })),
            knopf('Rückgängig', tu(() => { const v = JSON.parse(zurueck.pop()); k.puzzle = v.p; k.fehlt = v.f; k.gruppen.ergebnis = v.g; wahl = ''; }), '', { disabled: !zurueck.length })),
          el('p', { class: 'hilfe', text: 'Namen antippen, um jemanden zu tauschen, umzusetzen oder abzumelden.' })),
        handeln, umsetzen, code, legende,
        arbeitZeile(f, p.phase < 2 ? knopf('Weiter: ' + PHASEN[p.phase + 1], zuPhase(p.phase + 1), 'knopf--klein') : null),
        karten,
        el('div', { class: 'nur-druck' }, inExperten ? stammKarten() : expertenKarten())
      ];
    }
    return { ansicht, phase, vergessen, abwaehlen };
  };
})(window);
