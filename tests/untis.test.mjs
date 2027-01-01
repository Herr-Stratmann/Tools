// Tests für den Abruf aus WebUntis mit nachgestellten Seiten. Alle Namen sind erfunden.
// Aufruf: node tests/untis.test.mjs   (Screenshots mit --bilder)
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const { chromium } = createRequire(import.meta.url)('playwright');
const wurzel = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TOOL = 'https://herr-stratmann.github.io/Tools/gruppen-sitzplan/', UNTIS = 'https://schule.webuntis.com';
const ART = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
let ok = 0, fehl = 0; const fehler = [];
async function test(name, fn) {
  try { await fn(); ok++; console.log('  ✓ ' + name); }
  catch (e) { fehl++; console.log('  ✗ ' + name + '\n    ' + (e.stack || e).toString().split('\n').slice(0, 4).join('\n    ')); }
}
const KURSE = [[1, '10a, 10b', 'WPS9_Jgst10', 'WPS9'], [2, '10a, 10b', 'WPS9_Jgst10_1', 'WPS9'], [5, '9m', 'Kurs_2', 'Kurs'], [3, '8m', '', 'EK'], [4, '5k', '', 'RE']];
const SUS = { 1: [['Adler', 'Ada', 'weiblich', ''], ['Birke', 'Ben', 'männlich', '']], 3: [['Celik', 'Cem', 'männlich', ''], ['Demir', 'Dilara', 'weiblich', ''], ['Alt', 'Weg', 'männlich', '31.07.2025'], ['Später', 'Sami', 'divers', '31.07.2099']], 4: [['<img src=x onerror=alert(1)>', 'Eva', 'weiblich', '']] };
const esc = t => t.replace(/</g, '&lt;');
const liste = () => `<table id="lessonListForm.lessons"><thead><tr>${['', 'Unterricht', 'Art', 'Klasse', 'Schülergruppe', 'Fach', 'Lehrkraft'].map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>` +
  KURSE.map(([i, k, g, f]) => `<tr><td></td><td>${i}</td><td></td><td><span><tooltip>${k}</tooltip> ${k} </span></td><td>${g}</td><td><span><tooltip>Langname</tooltip> ${f} </span></td><td><button></button><script>grupet.commands.loadContent('lessonstudentlist?lsid=${i}&startDate=20261228');</script></td></tr>`).join('') + '</tbody></table>';
const namen = i => `<table id="lessonStudentListForm.assignedStudents"><thead><tr>${['', '', 'Familienname', 'Vorname', 'Geschlecht', 'Klasse', 'Eintrittsdatum', 'Austrittsdatum', 'Noten'].map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>` +
  SUS[i].map(([n, v, g, a], j) => `<tr><td>${j + 1}</td><td></td><td>${esc(n)}</td><td>${v}</td><td><div class="icon" title="${g}"></div></td><td>8m</td><td></td><td>${a}</td><td></td></tr>`).join('') + '</tbody></table>';

const browser = await chromium.launch();
async function start({ abgemeldet = () => false } = {}) {
  const c = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'de-DE' }); c.setDefaultTimeout(8000); const anfragen = [];
  await c.route('**/*', r => {
    const u = new URL(r.request().url());
    if (u.origin === UNTIS) {
      anfragen.push(r.request().method() + ' ' + u.pathname);
      const body = abgemeldet() ? '<form>Anmeldung</form>' : u.pathname.endsWith('/lessonlist.do') ? liste() : u.pathname.endsWith('/lessonstudentlist.do') ? namen(u.searchParams.get('lsid')) : '<h1>WebUntis</h1>';
      return r.fulfill({ contentType: 'text/html; charset=utf-8', body });
    }
    if (u.href.startsWith('https://herr-stratmann.github.io/Tools/')) {
      let d = path.join(wurzel, decodeURIComponent(u.pathname.slice('/Tools/'.length))); if (d.endsWith('/') || u.pathname.endsWith('/')) d = path.join(d, 'index.html');
      return fs.existsSync(d) ? r.fulfill({ contentType: (ART[path.extname(d)] || 'application/octet-stream') + (ART[path.extname(d)] ? '; charset=utf-8' : ''), body: fs.readFileSync(d) }) : r.fulfill({ status: 404, body: '' });
    }
    fehler.push('fremde Anfrage: ' + u.href); return r.abort();
  });
  c.on('page', p => p.on('pageerror', e => fehler.push(e.message)));
  const t = await c.newPage(); await t.goto(TOOL);
  const lz = await t.getByRole('link', { name: 'Namen aus Untis' }).getAttribute('href');
  const u = await c.newPage(); await u.goto(UNTIS + '/my-lessons');
  // So führt der Browser ein Lesezeichen aus: entschlüsseln und auf der offenen Seite laufen lassen.
  const klick = async () => { const neu = c.waitForEvent('page'); await u.evaluate(code => { (0, eval)(code); }, decodeURIComponent(lz.slice('javascript:'.length))); const p = await neu; await p.waitForLoadState(); return p; };
  const daten = p => p.evaluate(() => JSON.parse(localStorage.getItem('gruppen-sitzplan')));
  return { c, t, u, lz, klick, daten, anfragen };
}
const bild = async (p, n) => { if (process.argv.includes('--bilder')) { fs.mkdirSync(path.join(wurzel, 'tests/bilder'), { recursive: true }); await p.screenshot({ path: path.join(wurzel, 'tests/bilder', n + '.png') }); } };

await test('Lesezeichen: Kurse wählen, Namen übernehmen, Ausgetretene weg', async () => {
  const s = await start(); await bild(s.t, 'untis-einrichten'); const p = await s.klick();
  await p.getByText('Welche Kurse sollen übernommen werden?').waitFor(); await bild(p, 'untis-auswahl');
  const kurse = await p.locator('.liste label').allTextContents();
  assert.deepEqual(kurse, ['5k RE', '8m EK', 'Kurs_2 (9m)', 'WPS9_Jgst10 (10a, 10b)', 'Auch das Geschlecht aus WebUntis übernehmen, für gemischte Gruppen']);
  assert.ok(!s.anfragen.some(a => a.includes('studentlist')), 'Namen erst nach Auswahl');
  assert.equal(new URL(p.url()).hash, '');
  await p.getByLabel('8m EK').check(); await p.getByRole('button', { name: 'Übernehmen' }).click(); await p.getByText('8m EK: 3 Namen').waitFor();
  const k = (await s.daten(p)).klassen; assert.equal(k.length, 1); assert.deepEqual(k[0].sus.map(x => x.vor).sort(), ['Cem', 'Dilara', 'Sami']); assert.ok(k[0].sus.every(x => !x.g));
  assert.ok(s.anfragen.every(a => a.startsWith('GET ')));
  await s.c.close();
});
await test('Zweiter Abruf erneuert nur die Namen, Geschlecht auf Wunsch', async () => {
  const s = await start(); let p = await s.klick();
  await p.getByLabel('8m EK').check(); await p.getByRole('button', { name: 'Übernehmen' }).click(); await p.getByText('8m EK: 3 Namen').waitFor();
  const vorher = (await s.daten(p)).klassen[0]; await p.close(); await s.u.waitForTimeout(700); /* Browser räumt den Tab auf */ SUS[3].push(['Neu', 'Nora', 'weiblich', '']);
  p = await s.klick(); assert.ok(await p.getByLabel('8m EK').isChecked()); await p.getByLabel(/Auch das Geschlecht/).check();
  await p.getByRole('button', { name: 'Übernehmen' }).click(); await p.getByText('8m EK: 1 neu, 0 entfernt').waitFor();
  const nach = (await s.daten(p)).klassen[0]; for (const x of vorher.sus) assert.ok(nach.sus.some(y => y.id === x.id));
  assert.deepEqual(Object.fromEntries(nach.sus.map(x => [x.vor, x.g])), { Cem: 'm', Dilara: 'w', Sami: 'd', Nora: 'w' });
  // Der andere offene Tab hat den neuen Stand und überschreibt ihn nicht.
  await s.t.getByRole('tab', { name: 'Klasse', exact: true }).waitFor(); await s.c.close();
});
await test('Zweiter Klick, während das Werkzeug noch offen ist: derselbe Tab fragt neu', async () => {
  const s = await start(), p = await s.klick(); await p.getByRole('button', { name: 'Abbrechen' }).click(); await p.getByText('Welche Kurse').waitFor({ state: 'detached' });
  const n = s.c.pages().length; await s.u.evaluate(code => { (0, eval)(code); }, decodeURIComponent(s.lz.slice('javascript:'.length)));
  await p.getByText('Welche Kurse').waitFor(); assert.equal(s.c.pages().length, n);
  await p.getByLabel('8m EK').check(); await p.getByRole('button', { name: 'Übernehmen' }).click(); await p.getByText(/8m EK: \d Namen/).waitFor(); await s.c.close();
});
await test('Namen mit Sonderzeichen bleiben Text', async () => {
  const s = await start(), p = await s.klick(); await p.getByLabel('5k RE').check(); await p.getByRole('button', { name: 'Übernehmen' }).click(); await p.getByText('5k RE: 1 Namen').waitFor();
  assert.equal(await p.locator('img[src="x"]').count(), 0); await s.c.close();
});
await test('Abgemeldet und geschlossener WebUntis-Tab: klare Meldung, Daten bleiben', async () => {
  let ab = true; const s = await start({ abgemeldet: () => ab }); let p = await s.klick(); await p.getByText('Bist du dort noch angemeldet?').waitFor(); await p.close(); await s.u.waitForTimeout(700);
  ab = false; p = await s.klick(); await p.getByLabel('8m EK').check(); await s.u.close(); await p.getByRole('button', { name: 'Übernehmen' }).click();
  await p.getByText('Der WebUntis-Tab ist geschlossen').waitFor(); assert.ok(await p.getByLabel('8m EK').isVisible()); await s.c.close();
});
await test('Fremde Seiten bekommen nichts und können nichts unterschieben', async () => {
  const s = await start(); const p = await s.klick(); await p.getByText('Welche Kurse').waitFor();
  const vorher = s.anfragen.length;
  await s.u.evaluate(() => { window.postMessage({ untis: 'liste', nr: 1 }, '*'); }); await p.evaluate(() => opener.postMessage({ untis: 'schueler', id: '1&x=2', tag: '1', nr: 9 }, '*')); await s.u.waitForTimeout(300);
  assert.equal(s.anfragen.length, vorher);
  // Eine Seite, die nicht WebUntis ist, öffnet das Werkzeug und antwortet mit einer falschen Liste.
  const b = await s.c.newPage(); await b.goto('https://herr-stratmann.github.io/Tools/gibtsnicht'); const neu = s.c.waitForEvent('page');
  await b.evaluate(t => { const w = window.open(t + '#untis'); addEventListener('message', e => w.postMessage({ untis: 'antwort', nr: e.data.nr, tabelle: { kopf: [], zeilen: [{ id: ['1', '1'], zellen: ['', '', '', 'Falsch', '', 'X'] }] } }, '*')); }, TOOL);
  const f = await neu; await f.getByText('WebUntis wird gelesen').waitFor(); await f.waitForTimeout(500); assert.equal(await f.getByText('Falsch').count(), 0); await s.c.close();
});
await test('Keine Skriptfehler, keine fremden Anfragen', async () => assert.deepEqual(fehler, []));
await browser.close();
console.log(`\n${ok} bestanden, ${fehl} fehlgeschlagen`);
process.exit(fehl ? 1 : 0);
