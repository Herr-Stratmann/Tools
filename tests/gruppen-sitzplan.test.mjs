// Tests für Gruppen und Sitzplan. Alle Namen sind erfunden.
// Aufruf: node tests/gruppen-sitzplan.test.mjs   (Screenshots mit --bilder)
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const { chromium } = createRequire(import.meta.url)('playwright');
const wurzel = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SEITE = pathToFileURL(path.join(wurzel, 'gruppen-sitzplan/index.html')).href;
const BILDER = process.argv.includes('--bilder');
let ok = 0, fehl = 0; const fehlerImBrowser = [];
async function test(name, fn) {
  try { await fn(); ok++; console.log('  ✓ ' + name); }
  catch (e) { fehl++; console.log('  ✗ ' + name + '\n    ' + (e.stack || e).toString().split('\n').slice(0, 4).join('\n    ')); }
}
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'de-DE' });
const page = await ctx.newPage();
page.on('pageerror', e => fehlerImBrowser.push(e.message));
page.on('request', r => { if (!r.url().startsWith('file:') && !r.url().startsWith('blob:')) fehlerImBrowser.push('Anfrage nach außen: ' + r.url()); });
const klick = t => page.getByRole('button', { name: t, exact: true }).click();
const reiter = t => page.getByRole('tab', { name: t }).click();
const lage = () => page.evaluate(() => { const s = JSON.parse(localStorage.getItem('gruppen-sitzplan')); return s.klassen.find(k => k.id === s.aktiv); });
const bild = async n => { if (BILDER) { fs.mkdirSync(path.join(wurzel, 'tests/bilder'), { recursive: true }); await page.screenshot({ path: path.join(wurzel, 'tests/bilder', n + '.png') }); } };

const VOR = 'Ada Ben Cem Dilara Emil Fatma Greta Hugo Ida Jan Kira Luca Mila Nils Olga Paul Romy Sami Tilda Umut Vera Wim Yara Zoe Ben Lena'.split(' ');
const NACH = 'Adler Birke Celik Demir Eiche Falke Ginster Hafer Igel Jaspis Kiesel Linde Möwe Nelke Otter Pappel Rabe Specht Tanne Ulme Veilchen Weide Ysop Zeder Bach Lärche'.split(' ');
const untis = (n = 26) => 'name\tlongName\tforeName\tgender\tbirthDate\tklasse.name\tentryDate\texitDate\ttext\tid\n' +
  VOR.slice(0, n).map((v, i) => `Kurz${i}\t${NACH[i]}\t${v}\tx\t20130101\t8b\t20260801\t\t\t${100 + i}`).join('\n') + '\nKurzX\tAlt\tWeg\tx\t\t8b\t\t20250731\t\t999\nK\tNeun\tNora\tx\t\t9a\t\t\t\t500\n';
const einlesen = async (text, name = 'export.csv') => { await page.locator('input[aria-label="CSV-Datei"]').setInputFiles({ name, mimeType: 'text/csv', buffer: Buffer.isBuffer(text) ? text : Buffer.from(text) }); await page.getByText('Was soll übernommen werden?').waitFor(); };

await page.goto(SEITE);
await test('Untis-CSV: Klassen getrennt, Ausgetretene weg, keine weiteren Daten', async () => {
  await einlesen(untis());
  await page.getByLabel('9a (1)').uncheck();
  await klick('Übernehmen');
  const k = await lage();
  assert.equal(k.name, '8b'); assert.equal(k.sus.length, 26);
  assert.deepEqual(Object.keys(k.sus[0]).sort(), ['id', 'nach', 'uid', 'vor']);
  assert.ok(!k.sus.some(s => s.vor === 'Weg'));
});
await test('CSV: Anführungszeichen, Windows-Zeichensatz, ohne Kopfzeile, eigene Ausgabe wieder lesbar', async () => {
  const r = await page.evaluate(() => {
    const K = Kern, a = K.csvLesen('Nachname;Vorname;Klasse\n"Müller; von";"An""na";7a');
    return { a, b: K.csvLesen('Max Mustermann\nLi', 'X'), c: K.csvLesen('Beispiel, Eva', 'X'), d: K.csvLesen(K.csvSchreiben(a)) };
  });
  assert.deepEqual(r.a, [{ name: '7a', sus: [{ vor: 'An"na', nach: 'Müller; von' }] }]);
  assert.deepEqual(r.d, r.a);
  assert.deepEqual(r.b[0].sus, [{ vor: 'Max', nach: 'Mustermann' }, { vor: 'Li', nach: '' }]);
  assert.deepEqual(r.c[0].sus, [{ vor: 'Eva', nach: 'Beispiel' }]);
  await einlesen(Buffer.from('Nachname;Vorname\nGrün;Jörg', 'latin1'), '10c.csv');
  await page.getByText('10c (1)').waitFor(); await klick('Abbrechen');
});
await test('Notenexport aus Teams: jede Person nur einmal, Namensvettern bleiben, keine E-Mail gespeichert', async () => {
  const r = await page.evaluate(() => Kern.csvLesen('First Name,Last Name,Email Address,Assignment,Points\nEva,Beispiel,e1@x.test,A,1\nEva,Beispiel,E1@x.test,B,2\nEva,Beispiel,e2@x.test,A,3', '8m'));
  assert.deepEqual(r, [{ name: '8m', sus: [{ vor: 'Eva', nach: 'Beispiel' }, { vor: 'Eva', nach: 'Beispiel' }] }]);
});
await test('Doppelte Vornamen werden unterscheidbar', async () => {
  const n = await page.evaluate(() => Object.values(Kern.anzeigen([{ id: 1, vor: 'Ben', nach: 'Birke' }, { id: 2, vor: 'Ben', nach: 'Bach' }, { id: 3, vor: 'Ida', nach: 'Igel' }])));
  assert.deepEqual(n, ['Ben Bi.', 'Ben Ba.', 'Ida']);
});
await test('Gruppen: alle genau einmal, Größen ausgeglichen, Regeln eingehalten (200-mal)', async () => {
  const r = await page.evaluate(() => {
    const ids = Array.from({ length: 26 }, (_, i) => 's' + i), regeln = [['getrennt', 0, 1], ['getrennt', 1, 2], ['getrennt', 0, 2], ['zusammen', 3, 4], ['zusammen', 4, 5]].map(([art, a, b]) => ({ art, a: 's' + a, b: 's' + b }));
    for (let i = 0; i < 200; i++) {
      const { gruppen: g, verletzt } = Kern.gruppenBilden(ids, regeln, 6);
      const wo = x => g.findIndex(y => y.includes(x)), l = g.map(x => x.length);
      if (verletzt || new Set(g.flat()).size !== 26 || g.flat().length !== 26 || Math.max(...l) - Math.min(...l) > 1) return 'Aufteilung';
      if (regeln.some(q => (wo(q.a) === wo(q.b)) !== (q.art === 'zusammen'))) return 'Regel';
    }
    return Kern.gruppenBilden(['a', 'b'], [{ art: 'getrennt', a: 'a', b: 'b' }], 1).verletzt;
  });
  assert.equal(r, 1);
});
await test('Sitzplan: feste Plätze bleiben, Nachbarschaftsregel hält (100-mal)', async () => {
  const r = await page.evaluate(() => {
    const k = Kern.neueKlasse('x'); k.sus = Array.from({ length: 26 }, (_, i) => ({ id: 's' + i })); k.raum = Kern.raumVorlage('zweier', 26);
    k.plan = { '4,7': 's9' }; k.fest = ['4,7']; k.regeln = [{ art: 'getrennt', a: 's0', b: 's1' }, { art: 'zusammen', a: 's2', b: 's3' }];
    for (let i = 0; i < 100; i++) {
      const e = Kern.plaetzeVerteilen(k, k.sus.map(s => s.id)); k.plan = e.plan;
      if (e.verletzt || e.ohne || e.plan['4,7'] !== 's9' || new Set(Object.values(e.plan)).size !== 26) return i;
    }
    return ['zweier', 'u', 'inseln'].every(a => [1, 7, 20, 33].every(n => { const t = Kern.raumVorlage(a, n); return new Set(t.tische).size === t.tische.length && t.tische.length >= n && t.tische.every(p => { const [z, s] = Kern.ort(p); return z < t.z && s < t.s; }); })) ? 'gut' : 'Vorlage';
  });
  assert.equal(r, 'gut');
});
await test('Fehlende landen in keiner Gruppe, Tauschen und Verschieben', async () => {
  await page.getByLabel('Adler, Ada').uncheck(); await bild('gs-klasse');
  await reiter('Gruppen'); await klick('Gruppen bilden');
  let k = await lage(); const ada = k.sus.find(s => s.vor === 'Ada').id;
  assert.equal(k.gruppen.ergebnis.flat().length, 25); assert.ok(!k.gruppen.ergebnis.flat().includes(ada));
  const [a, b] = [k.gruppen.ergebnis[0][0], k.gruppen.ergebnis[1][0]];
  await page.locator('.gruppe').nth(0).locator('li button').first().click(); await page.locator('.gruppe').nth(1).locator('li button').first().click();
  k = await lage(); assert.equal(k.gruppen.ergebnis[0][0], b); assert.equal(k.gruppen.ergebnis[1][0], a);
  await page.locator('.gruppe').nth(0).locator('li button').first().click(); await klick('Gruppe 6');
  k = await lage(); assert.ok(k.gruppen.ergebnis[5].includes(b)); await bild('gs-gruppen');
});
await test('Sitzplan: verteilen, tauschen, festhalten, drehen, Beamer', async () => {
  await reiter('Sitzplan'); await klick('Plätze verteilen');
  let k = await lage(); assert.equal(Object.keys(k.plan).length, 26); const a = k.plan['0,0'], b = k.plan['0,1'];
  const t = p => page.locator(`[data-platz="${p}"]`).click();
  await t('0,0'); await t('0,1'); k = await lage(); assert.equal(k.plan['0,1'], a); assert.equal(k.plan['0,0'], b);
  await t('0,0'); await klick('Platz festhalten'); await klick('Neu mischen'); assert.equal((await lage()).plan['0,0'], b);
  await bild('gs-sitzplan'); await klick('Blick vom Pult');
  const [x, y] = [await page.locator('[data-platz="0,0"]').boundingBox(), await page.locator('[data-platz="1,1"]').boundingBox()]; assert.ok(x.x > y.x && x.y > y.y);
  await klick('Beamer'); await page.getByRole('tab', { name: 'Klasse' }).waitFor({ state: 'hidden' }); await bild('gs-beamer'); await klick('Beamer-Ansicht beenden'); await page.getByRole('tab', { name: 'Klasse' }).waitFor();
});
await test('Erneutes Einlesen behält Sitzplan und Regeln', async () => {
  const vorher = await lage(); await reiter('Klasse'); await einlesen(untis(25)); await page.getByLabel('9a (1)').uncheck(); await klick('Übernehmen');
  const k = await lage(), lena = vorher.sus.find(s => s.vor === 'Lena').id;
  assert.equal(k.sus.length, 25); assert.equal(Object.keys(k.plan).length, 25);
  for (const p in vorher.plan) if (vorher.plan[p] !== lena) assert.equal(k.plan[p], vorher.plan[p]);
});
await test('Zufallsauswahl: niemand doppelt vor Ende der Runde', async () => {
  await reiter('Zufallsauswahl'); for (let i = 0; i < 24; i++) await klick('Name ziehen');
  const k = await lage(); assert.equal(new Set(k.gezogen).size, 24); await klick('Name ziehen'); assert.equal((await lage()).gezogen.length, 1);
});
await test('Neuladen behält alles, schmal kein Querscrollen der Seite', async () => {
  await page.reload(); assert.equal((await lage()).sus.length, 25);
  await page.setViewportSize({ width: 390, height: 844 });
  for (const r of ['Klasse', 'Gruppen', 'Sitzplan', 'Zufallsauswahl']) { await reiter(r); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), r); await bild('gs-mobil-' + r); }
});
await test('Keine Skriptfehler und keine Anfragen nach außen', async () => assert.deepEqual(fehlerImBrowser, []));
await browser.close();
console.log(`\n${ok} bestanden, ${fehl} fehlgeschlagen`);
process.exit(fehl ? 1 : 0);
