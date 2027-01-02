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
const GRUPPE = [['Adler', 'Ada', 'weiblich', ''], ['Birke', 'Ben', 'männlich', '']], SUS = { 2: GRUPPE, 5: [['Eiche', 'Emil', 'männlich', '']], 1: [['Adler', 'Ada', 'weiblich', ''], ['Birke', 'Ben', 'männlich', '']], 3: [['Celik', 'Cem', 'männlich', ''], ['Demir', 'Dilara', 'weiblich', ''], ['Alt', 'Weg', 'männlich', '31.07.2025'], ['Später', 'Sami', 'divers', '31.07.2099']], 4: [['<img src=x onerror=alert(1)>', 'Eva', 'weiblich', '']] };
const esc = t => t.replace(/</g, '&lt;');
const liste = () => `<table id="lessonListForm.lessons"><thead><tr>${['', 'Unterricht', 'Art', 'Klasse', 'Schülergruppe', 'Fach', 'Lehrkraft'].map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>` +
  KURSE.map(([i, k, g, f]) => `<tr><td></td><td>${i}</td><td></td><td><span><tooltip>${k}</tooltip> ${k} </span></td><td>${g}</td><td><span><tooltip>Langname</tooltip> ${f} </span></td><td><button></button><script>grupet.commands.loadContent('lessonstudentlist?lsid=${i}&startDate=20261228');</script></td></tr>`).join('') + '</tbody></table>';
const namen = i => `<table id="lessonStudentListForm.assignedStudents"><thead><tr>${['', '', 'Familienname', 'Vorname', 'Geschlecht', 'Klasse', 'Eintrittsdatum', 'Austrittsdatum', 'Noten'].map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>` +
  SUS[i].map(([n, v, g, a], j) => `<tr><td>${j + 1}</td><td></td><td>${esc(n)}</td><td>${v}</td><td><div class="icon" title="${g}"></div></td><td>8m</td><td></td><td>${a}</td><td></td></tr>`).join('') + '</tbody></table>';

const browser = await chromium.launch();
async function start({ abgemeldet = () => false, geraet = {} } = {}) {
  const c = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'de-DE', ...geraet }); c.setDefaultTimeout(8000); const anfragen = [];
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
  const lz = await t.locator('a[href^="javascript:"]').getAttribute('href');
  const u = await c.newPage(); await u.goto(UNTIS + '/my-lessons');
  // So führt der Browser ein Lesezeichen aus: entschlüsseln und auf der offenen Seite laufen lassen. Ein neues Fenster ist verboten.
  await c.addInitScript(() => { window.open = () => { throw new Error('neues Fenster'); }; });
  const klick = async () => { if (!u.url().startsWith(UNTIS)) await u.goto(UNTIS + '/my-lessons'); await u.evaluate(code => { (0, eval)(code); }, decodeURIComponent(lz.slice('javascript:'.length))); return u; };
  const daten = p => p.evaluate(() => JSON.parse(localStorage.getItem('gruppen-sitzplan')));
  return { c, t, u, lz, klick, daten, anfragen };
}
const bild = async (p, n) => { if (process.argv.includes('--bilder')) { fs.mkdirSync(path.join(wurzel, 'tests/bilder'), { recursive: true }); await p.screenshot({ path: path.join(wurzel, 'tests/bilder', n + '.png') }); } };

const gewaehlt = async (p, ...n) => { for (const x of n) await p.getByLabel(x).check(); await p.getByRole('button', { name: 'Übernehmen' }).click(); };
await test('Lesezeichen: Kurse wählen, Namen übernehmen, Ausgetretene weg', async () => {
  const s = await start(); await bild(s.t, 'untis-einrichten'); const p = await s.klick();
  await p.getByText('Welche Kurse sollen übernommen werden?').waitFor(); await bild(p, 'untis-auswahl');
  assert.deepEqual(await p.locator('.liste label').allTextContents(), ['5k RE: 1 Namen', '8m EK: 3 Namen', 'Kurs_2 (9m): 1 Namen', 'WPS9_Jgst10 (10a, 10b): 2 Namen', 'Auch das Geschlecht aus WebUntis übernehmen, für gemischte Gruppen']);
  assert.equal(new URL(p.url()).hash, ''); assert.ok(!(await s.daten(p))?.klassen?.length, 'nichts ohne Übernehmen gespeichert');
  await gewaehlt(p, /^8m EK/); await p.getByText('8m EK: 3 Namen').waitFor();
  const k = (await s.daten(p)).klassen; assert.equal(k.length, 1); assert.deepEqual(k[0].sus.map(x => x.vor).sort(), ['Cem', 'Dilara', 'Sami']); assert.ok(k[0].sus.every(x => !x.g));
  assert.ok(s.anfragen.every(a => a.startsWith('GET '))); await s.c.close();
});
await test('Zweiter Abruf erneuert nur die Namen, Geschlecht auf Wunsch', async () => {
  const s = await start(), p = await s.klick(); await gewaehlt(p, /^8m EK/); await p.getByText('8m EK: 3 Namen').waitFor();
  const vorher = (await s.daten(p)).klassen[0]; SUS[3].push(['Neu', 'Nora', 'weiblich', '']);
  await s.klick(); assert.ok(await p.getByLabel(/^8m EK/).isChecked()); await gewaehlt(p, /Auch das Geschlecht/); await p.getByText('8m EK: 1 neu, 0 entfernt').waitFor();
  const nach = (await s.daten(p)).klassen[0]; for (const x of vorher.sus) assert.ok(nach.sus.some(y => y.id === x.id));
  assert.deepEqual(Object.fromEntries(nach.sus.map(x => [x.vor, x.g])), { Cem: 'm', Dilara: 'w', Sami: 'd', Nora: 'w' }); await s.c.close();
});
await test('iPad: Anleitung offen, kopierter Code ist das Lesezeichen, Abruf im selben Tab', async () => {
  const s = await start({ geraet: { viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true, permissions: ['clipboard-read', 'clipboard-write'] } });
  await s.t.bringToFront(); assert.ok(await s.t.getByText('WebUntis in Safari öffnen').isVisible()); await bild(s.t, 'untis-ipad');
  await s.t.getByRole('button', { name: 'Code kopieren' }).tap(); await s.t.getByText('Code kopiert').waitFor();
  const code = await s.t.evaluate(() => navigator.clipboard.readText()); assert.equal(code, s.lz); assert.ok(!/\s/.test(code));
  const n = s.c.pages().length, p = await s.klick(); await gewaehlt(p, /^WPS9/); await p.getByText('WPS9_Jgst10: 2 Namen').waitFor(); assert.equal(s.c.pages().length, n); await s.c.close();
});
await test('Gleicher Name mit anderen Personen bleibt getrennt', async () => {
  SUS[2] = [['Falke', 'Fatma', 'weiblich', '']]; const s = await start(), p = await s.klick(); await p.getByText('WPS9_Jgst10_1 (10a, 10b): 1 Namen').waitFor(); SUS[2] = GRUPPE; await s.c.close();
});
await test('Namen mit Sonderzeichen bleiben Text, auch in untergeschobenen Links', async () => {
  const s = await start(), p = await s.klick(); await gewaehlt(p, /^5k RE/); await p.getByText('5k RE: 1 Namen').waitFor(); assert.equal(await p.locator('img[src="x"]').count(), 0);
  for (const h of ['#untis=%E0%A4%A', '#untis=abc', '#untis={}', '#untis=[[1,2,3,[[1]]],null,7]', '#untis']) { await p.goto('about:blank'); await p.goto(TOOL + h); await p.locator('.meldung').first().waitFor(); assert.equal((await s.daten(p)).klassen.length, 1); assert.equal(new URL(p.url()).hash, ''); }
  await s.c.close();
});
await test('Abgemeldet oder falsche Seite: klare Meldung, kein Wechsel', async () => {
  const s = await start({ abgemeldet: () => true }); let m = ''; s.u.on('dialog', d => { m = d.message(); d.accept(); }); await s.klick(); await s.u.waitForFunction(() => !document.getElementById('gruppen-sitzplan'));
  assert.match(m, /noch angemeldet/); assert.ok(s.u.url().startsWith(UNTIS));
  await s.t.evaluate(() => { window.alert = x => { window.gesagt = x; }; }); await s.t.evaluate(c => { (0, eval)(c); }, decodeURIComponent(s.lz.slice(11))); assert.match(await s.t.evaluate(() => window.gesagt), /erst WebUntis/); await s.c.close();
});
await test('Keine Skriptfehler, keine fremden Anfragen', async () => assert.deepEqual(fehler, []));
await browser.close();
console.log(`\n${ok} bestanden, ${fehl} fehlgeschlagen`);
process.exit(fehl ? 1 : 0);
