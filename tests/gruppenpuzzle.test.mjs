// Gruppenpuzzle: Einteilung, Reaktion auf Änderungen, Anzeige auf dem iPad. Alle Namen sind erfunden.
// Aufruf: node tests/gruppenpuzzle.test.mjs   (Screenshots mit --bilder)
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import http from 'node:http'; import path from 'node:path'; import fs from 'node:fs'; import assert from 'node:assert/strict';

const require = createRequire(import.meta.url), { chromium } = require('playwright');
const wurzel = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), BILDER = process.argv.includes('--bilder');
let ok = 0, fehl = 0; const fehler = [], fremd = [];
async function test(name, fn) { try { await fn(); ok++; console.log('  ✓ ' + name); } catch (e) { fehl++; console.log('  ✗ ' + name + '\n    ' + (e.stack || e).toString().split('\n').slice(0, 8).join('\n    ')); } }
const server = http.createServer((q, a) => {
  let p = new URL(q.url, 'http://x').pathname; if (p.endsWith('/')) p += 'index.html';
  const f = path.join(wurzel, p); if (!fs.existsSync(f)) return a.writeHead(404).end();
  a.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(f)] || 'application/octet-stream' }).end(fs.readFileSync(f));
});
await new Promise(r => server.listen(0, '127.0.0.1', r)); const H = 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch();
async function geraet(opt) {
  const c = await browser.newContext({ locale: 'de-DE', ...opt }); c.setDefaultTimeout(8000); const p = await c.newPage();
  p.on('pageerror', e => fehler.push(e.message)); p.on('request', r => { if (!r.url().startsWith(H) && !r.url().startsWith('data:')) fremd.push(r.url()); }); return p;
}
const L = await geraet({ viewport: { width: 1280, height: 900 } }), klick = t => L.getByRole('button', { name: t, exact: true }).click();
const bild = async (p, n, ganz) => { if (BILDER) { fs.mkdirSync(path.join(wurzel, 'tests/bilder'), { recursive: true }); await p.screenshot({ path: path.join(wurzel, 'tests/bilder', n + '.png'), fullPage: !!ganz }); } };
const klasse = () => L.evaluate(() => JSON.parse(localStorage.getItem('gruppen-sitzplan')).klassen[0]);
const VOR = 'Ada Ben Cem Dilara Emil Fatma Greta Hugo Ida Jan Kira Luca Mila Nils'.split(' ');
await L.goto(H + '/gruppen-sitzplan/');

await test('Rechnen: jede Klassengröße geht auf, Themen ausgewogen, Parallelgruppen nicht zu groß', async () => {
  const f = await L.evaluate(() => {
    const f = [];
    for (let anzahl = 2; anzahl <= 8; anzahl++) for (const rest of ['mehr', 'weniger']) for (let n = 2; n <= 34; n++) {
      const p = Object.assign(Puzzle.neu(), { anzahl, rest }), da = Array.from({ length: n }, (_, i) => 'p' + i); Puzzle.verteilen(p, da, [], {});
      const l = Puzzle.lage(p, da), wo = `${n}/${anzahl}/${rest}`, je = l.experten.map(e => e.flat().length);
      if (l.stamm.flat().length !== n || l.experten.flat(2).length !== n) f.push(wo + ' Personen');
      if (rest === 'mehr' && n >= anzahl && l.fehlt.flat().length) f.push(wo + ' Lücke');
      if (Math.max(...je) - Math.min(...je) > 1) f.push(wo + ' unausgewogen ' + je);
      if (l.experten.flat().some(g => g.length > 5)) f.push(wo + ' zu groß');
      const s = Puzzle.plan(p, da, []).schritte; if (rest === 'mehr' && n >= 2 * anzahl && s.some(v => v.art !== 'zusammenlegen')) f.push(wo + ' Vorschlag ohne Anlass ' + s.map(v => v.art));
    }
    return f;
  });
  assert.deepEqual(f, []);
});
await test('Rechnen: nach zufälligem Kommen und Gehen schließen die Vorschläge jede Lücke, in jeder Phase', async () => {
  const f = await L.evaluate(() => {
    const f = []; const z = Kern.zufall;
    for (let lauf = 0; lauf < 1200; lauf++) {
      const n = 4 + z(30), p = Object.assign(Puzzle.neu(), { anzahl: 2 + z(5), rest: z(2) ? 'mehr' : 'weniger' }), alle = Array.from({ length: n + 3 }, (_, i) => 'p' + i);
      let da = alle.slice(0, n); Puzzle.verteilen(p, da, [], {}); let q = p;
      for (let schritt = 0; schritt < 4; schritt++) {
        q.phase = Math.min(2, schritt); const vorher = JSON.parse(JSON.stringify(q.leute));
        da = alle.filter(i => z(5) ? da.includes(i) : !da.includes(i)); if (!da.length) da = ['p0'];
        const r = Puzzle.plan(q, da, []), l = Puzzle.lage(r.danach, da), wo = `Lauf ${lauf} n=${n} T=${p.anzahl} Phase ${q.phase}`;
        if (r.schritte.length >= 200) f.push(wo + ' endlos');
        if (l.frei.length || l.fehlt.flat().length) f.push(wo + ' Lücke bleibt');
        if (l.stamm.flat().length !== da.length) f.push(wo + ' Person verloren');
        if (q.phase === 2 && da.some(i => vorher[i] && vorher[i].t !== r.danach.leute[i].t)) f.push(wo + ' neues Thema im Austausch');
        if (q.phase === 2 && da.some(i => !vorher[i] && r.danach.leute[i].t >= 0)) f.push(wo + ' Neuer als Experte im Austausch');
        if (Puzzle.plan(r.danach, da, []).schritte.length) f.push(wo + ' nicht stabil');
        q = r.danach;
      }
    }
    return f.slice(0, 5);
  });
  assert.deepEqual(f, []);
});
await test('Rechnen: Sperren gelten in Stamm- und Expertengruppen, auch bei Vorschlägen', async () => {
  const f = await L.evaluate(() => {
    const da = Array.from({ length: 24 }, (_, i) => 'p' + i), regeln = [['p0', 'p1'], ['p0', 'p2'], ['p3', 'p4'], ['p5', 'p6']].map(([a, b]) => ({ art: 'getrennt', a, b })); let schlecht = 0, spaeter = 0;
    for (let i = 0; i < 60; i++) {
      const p = Puzzle.neu(); schlecht += Puzzle.verteilen(p, da, regeln, {}); p.phase = i % 2;
      const r = Puzzle.plan(p, da.filter(x => x !== 'p10' && x !== 'p11'), regeln); spaeter += Puzzle.bruch(r.danach, da.filter(x => x !== 'p10' && x !== 'p11'), regeln);
    }
    return [schlecht, spaeter];
  });
  assert.deepEqual(f, [0, 0]);
});

await L.locator('input[aria-label="CSV-Datei"]').setInputFiles({ name: 'x.csv', mimeType: 'text/csv', buffer: Buffer.from('Nachname;Vorname;Klasse\n' + VOR.map((v, i) => `Nach${i};${v};8b`).join('\n')) });
await klick('Übernehmen'); await L.getByRole('tab', { name: 'Gruppenpuzzle' }).click();
await test('Oberfläche: verteilen, Themen benennen, Phasen und Timer', async () => {
  await L.getByText('14 sind da. Das ergibt 3 Stammgruppen mit 4 bis 5 Personen.').waitFor(); await bild(L, 'gp-start');
  for (const [i, t] of ['Klima', 'Boden', 'Wasser', 'Verkehr'].entries()) await L.getByLabel('Thema ' + 'ABCD'[i]).fill(t);
  await klick('Puzzle verteilen'); assert.equal(await L.locator('.gruppen').first().locator('.gruppe').count(), 3); assert.equal(await L.locator('.handeln').count(), 0);
  await L.locator('.legende').getByText('Verkehr').waitFor(); await L.locator('.gruppen').first().scrollIntoViewIfNeeded(); await bild(L, 'gp-stamm', true);
  await klick('Timer starten'); await L.getByText(/^9:5\d$/).waitFor();
  await klick('2. Expertengruppen'); await L.getByRole('heading', { name: 'Experten A' }).waitFor(); await L.locator('#zeit', { hasText: '15:00' }).waitFor(); await L.locator('#arbeit-text', { hasText: 'Klärt offene Fragen' }).waitFor();
  await klick('Beamer'); assert.equal(await L.locator('.phasen').isVisible(), false); await bild(L, 'gp-experten'); await klick('Weiter: Zurück in die Stammgruppen'); await L.locator('#arbeit-text', { hasText: 'Erklärt euch' }).waitFor();
  await klick('Beamer-Ansicht beenden'); await klick('1. Stammgruppen');
});
const nurDa = async () => { const k = await klasse(), da = k.sus.map(s => s.id).filter(i => !k.fehlt.ids.includes(i)).concat(k.puzzle.extra); return L.evaluate(([p, da]) => { const l = Puzzle.lage(p, da); return { fehlt: l.fehlt.flat().length, frei: l.frei.length, stamm: l.stamm.map(g => g.length) }; }, [k.puzzle, da]); };
await test('Jemand geht früher: Vorschlag, Übernehmen, Rückgängig', async () => {
  const k = await klasse(), vor = Object.fromEntries(k.sus.map(s => [s.id, s.vor])), je = {}; for (const [i, o] of Object.entries(k.puzzle.leute)) (je[o.s + ',' + o.t] ||= []).push(i);
  const einzeln = Object.values(je).find(l => l.length === 1)[0], karte = L.locator('.gruppen').first();
  await klick('2. Expertengruppen'); await karte.getByRole('button', { name: vor[einzeln], exact: true }).click(); await bild(L, 'gp-umsetzen', true); await klick('Fehlt ab jetzt');
  await L.getByText('Das Puzzle geht gerade nicht auf').waitFor(); assert.ok((await nurDa()).fehlt); await bild(L, 'gp-vorschlag', true);
  await L.getByRole('button', { name: /Vorschl.* übernehmen/ }).click(); assert.equal(await L.getByText('geht gerade nicht auf').count(), 0); assert.equal((await nurDa()).fehlt, 0);
  await klick('Rückgängig'); await L.getByText('geht gerade nicht auf').waitFor(); await klick('Rückgängig'); assert.equal(await L.getByText('geht gerade nicht auf').count(), 0);
  assert.deepEqual((await klasse()).puzzle.leute, k.puzzle.leute); assert.deepEqual((await klasse()).fehlt.ids, []);
});
await test('Im Austausch dazugekommen: hört zu. Früher dazugekommen: übernimmt ein Thema', async () => {
  await klick('3. Zurück in die Stammgruppen'); await L.getByLabel('Weiterer Name').fill('Gast Gina'); await klick('Name ergänzen'); await L.getByText(/Gast Gina kommt in Stammgruppe \d und hört dort zu/).waitFor();
  await klick('1. Stammgruppen'); await L.getByText(/Gast Gina kommt in Stammgruppe \d und übernimmt Thema/).waitFor(); await klick('Vorschlag übernehmen'); assert.equal((await nurDa()).frei, 0);
});
await test('Umsetzen und Tauschen von Hand, Lehrkraft übernimmt ein Thema', async () => {
  const karten = L.locator('.gruppen').first().locator('.gruppe'), erster = i => karten.nth(i).locator('.name').first(), a = await erster(0).innerText(), b = await erster(1).innerText();
  await erster(0).click(); await erster(1).click(); assert.equal(await karten.nth(1).getByRole('button', { name: a, exact: true }).count(), 1); assert.equal(await karten.nth(0).getByRole('button', { name: b, exact: true }).count(), 1);
  await erster(0).click(); await L.getByLabel('Stammgruppe', { exact: true }).selectOption({ label: 'Neue Stammgruppe' }); await L.getByText(/Stammgruppe 4 ist zu klein und wird aufgelöst/).waitFor(); await klick('Fertig'); await klick('Rückgängig');
  await L.getByText('Themen und Einteilung').click(); await L.getByLabel('erkläre ich selbst').nth(3).check(); assert.deepEqual((await klasse()).puzzle.lehrkraft, [3]); await L.getByLabel('erkläre ich selbst').nth(3).uncheck(); await L.getByText('Themen und Einteilung').click();
});
await test('Nächste Stunde: Einteilung bleibt, Fehlende von damals werden eingeordnet', async () => {
  await L.evaluate(() => { const s = JSON.parse(localStorage.getItem('gruppen-sitzplan')), k = s.klassen[0], i = k.sus[0].id; delete k.puzzle.leute[i]; k.puzzle.tag = '2026-01-01'; k.fehlt = { tag: '2026-01-01', ids: [i] }; localStorage.setItem('gruppen-sitzplan', JSON.stringify(s)); });
  await L.reload(); await L.getByText('von einem früheren Tag').waitFor(); await L.getByText(/Ada kommt in Stammgruppe/).waitFor(); await L.getByRole('button', { name: /Vorschl.* übernehmen/ }).click(); assert.equal((await nurDa()).frei, 0);
});
await test('QR-Code: jedes iPad zeigt Stammgruppe, Thema und Expertengruppe wie bei der Lehrkraft', async () => {
  await klick('QR-Code für die iPads'); await klick('Beamer'); assert.equal(await L.locator('.gruppe').first().isVisible(), false); await bild(L, 'gp-code'); await klick('Beamer-Ansicht beenden');
  await L.addScriptTag({ path: require.resolve('jsqr') });
  const u = await L.evaluate(async () => { const i = new Image(); i.src = 'data:image/svg+xml,' + encodeURIComponent(new XMLSerializer().serializeToString(document.querySelector('#gruppen-code svg'))); await i.decode(); const c = document.createElement('canvas'); c.width = c.height = 1000; const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(i, 0, 0, 1000, 1000); return jsQR(g.getImageData(0, 0, 1000, 1000).data, 1000, 1000).data; });
  const k = await klasse(), p = await geraet({ viewport: { width: 810, height: 1080 } }); await p.goto(u); assert.ok(!p.url().includes('#'));
  for (const s of k.sus) {
    const o = k.puzzle.leute[s.id]; await p.getByRole('button', { name: s.vor, exact: true }).click(); await p.getByRole('heading', { name: 'Stammgruppe ' + (o.s + 1) }).waitFor(); await p.getByText('Dein Thema: ' + 'ABCD'[o.t] + ' ' + k.puzzle.themen[o.t]).waitFor(); await p.getByRole('heading', { name: 'Expertengruppe ' + 'ABCD'[o.t] }).waitFor();
    if (s === k.sus[3]) for (const width of [810, 360]) { await p.setViewportSize({ width, height: 1080 }); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'zu breit bei ' + width); }
    if (s === k.sus[3]) await p.setViewportSize({ width: 810, height: 1080 }), await bild(p, 'gp-ipad'); await p.getByRole('button', { name: 'Ich bin nicht ' + s.vor }).click();
  }
  const x = await geraet({}); await x.goto(H + '/gruppen-sitzplan/meine-gruppe/#p.kaputt'); await x.getByText('noch einmal').waitFor();
  const m = await L.evaluate(() => { const p = Object.assign(Puzzle.neu(), { themen: ['Klimawandel und Folgen', 'Bodenerosion', 'Wasserknappheit', 'Verkehr der Zukunft'] }), da = Array.from({ length: 32 }, (_, i) => 'p' + i), n = Object.fromEntries(da.map((i, j) => [i, ['Maximilian', 'Charlotte B.', 'Ben', 'Friederike'][j % 4]])); Puzzle.verteilen(p, da, [], {}); return QR.kodieren('https://herr-stratmann.github.io/Tools/gruppen-sitzplan/meine-gruppe/#' + Puzzle.packen('8m Erdkunde', '25.12.2026', p, da, n)).length; });
  console.log('    Module bei 32 Personen: ' + m); assert.ok(m <= 117);
});
await test('Farben und Symbole: Schrift lesbar, 40 Gruppen verschieden, Karte und iPad gleich', async () => {
  const r = await L.evaluate(() => {
    const hell = h => { const v = (h.length === 4 ? h.replace(/[0-9a-f]/g, '$&$&') : h).slice(1).match(/../g).map(x => parseInt(x, 16) / 255).map(c => c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; };
    return { kontrast: Zeichen.FARBEN.map(([n, a, b]) => { const [x, y] = [hell(a), hell(b)].sort((p, q) => q - p); return [n, (x + .05) / (y + .05)]; }).filter(x => x[1] < 4.5), namen: new Set(Array.from({ length: 40 }, (_, i) => Zeichen.farbe(i).name)).size, themen: new Set(Array.from({ length: 8 }, (_, t) => Zeichen.FORMEN[t])).size };
  });
  assert.deepEqual(r, { kontrast: [], namen: 40, themen: 8 });
  const p = await geraet({ viewport: { width: 810, height: 1080 } }), h = await L.evaluate(() => Kern.einteilungPacken('8b', '1.1.2027', 'Bearbeitet M1', Array.from({ length: 10 }, (_, i) => ['Ada' + i, 'Ben' + i])));
  await p.goto(H + '/gruppen-sitzplan/meine-gruppe/#' + h); await p.getByRole('button', { name: 'Ada1', exact: true }).click(); await p.locator('.farbe', { hasText: 'Gelb' }).waitFor(); assert.equal(await p.locator('.farbe').evaluate(n => getComputedStyle(n).backgroundColor), 'rgb(255, 213, 0)');
  await p.getByRole('button', { name: 'Ich bin nicht Ada1' }).click(); await p.getByRole('button', { name: 'Ada9', exact: true }).click(); await p.locator('.farbe', { hasText: 'Gelb, Blitz' }).waitFor(); await bild(p, 'gf-ipad');
  await L.getByRole('tab', { name: 'Gruppen', exact: true }).click(); await L.getByLabel('Wert').fill('10'); await L.getByLabel('Wert').press('Tab'); await klick('Gruppen bilden'); assert.equal(await L.locator('.gruppe .farbname').nth(9).innerText(), 'Gelb, Blitz'); await klick('Beamer'); await bild(L, 'gf-gruppen'); await klick('Beamer-Ansicht beenden');
  await L.getByRole('tab', { name: 'Gruppenpuzzle' }).click(); await klick('QR-Code für die iPads');
});
await test('Schmaler Bildschirm: nichts ragt seitlich heraus', async () => {
  await klick('Code ausblenden'); await L.setViewportSize({ width: 390, height: 844 }); assert.deepEqual(await L.evaluate(() => [...document.querySelectorAll('main *')].filter(n => n.getBoundingClientRect().right > innerWidth + 1).map(n => n.tagName + ' ' + (n.id || n.textContent.slice(0, 40)))), []); await bild(L, 'gp-handy', true);
});
await test('Keine Skriptfehler, keine Anfragen nach außen', async () => { assert.deepEqual(fehler, []); assert.deepEqual(fremd, []); });
await browser.close(); server.close();
console.log(`\n${ok} bestanden, ${fehl} fehlgeschlagen`);
process.exit(fehl ? 1 : 0);
