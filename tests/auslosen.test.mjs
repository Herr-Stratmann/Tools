// „Auslosen per QR-Code“ mit Server: ganze Klasse scannt gleichzeitig, ohne Namen. Braucht PHP auf dem Rechner.
// Aufruf: node tests/auslosen.test.mjs   (Screenshots mit --bilder)
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path'; import fs from 'node:fs'; import os from 'node:os'; import net from 'node:net'; import assert from 'node:assert/strict';

if (spawnSync('php', ['-v']).status !== 0) { console.log('  PHP fehlt, Test übersprungen'); process.exit(0); }
const require = createRequire(import.meta.url), { chromium } = require('playwright');
const wurzel = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), BILDER = process.argv.includes('--bilder');
let ok = 0, fehl = 0; const fehler = [], gesendet = [];
async function test(name, fn) { try { await fn(); ok++; console.log('  ✓ ' + name); } catch (e) { fehl++; console.log('  ✗ ' + name + '\n    ' + (e.stack || e).toString().split('\n').slice(0, 8).join('\n    ')); } }
const port = await new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const daten = fs.mkdtempSync(path.join(os.tmpdir(), 'auslosen-')), H = 'http://127.0.0.1:' + port, API = H + '/gruppen-sitzplan/server/platz.php';
const php = spawn('php', ['-S', '127.0.0.1:' + port, '-t', wurzel], { env: { ...process.env, AUSLOSEN_ORDNER: daten, PHP_CLI_SERVER_WORKERS: '8' }, stdio: 'ignore', detached: true });
const zu = () => { try { process.kill(-php.pid); } catch (e) { /* schon weg */ } fs.rmSync(daten, { recursive: true, force: true }); };
process.on('exit', zu);
for (let i = 0; i < 50; i++) { try { await fetch(H + '/README.md'); break; } catch (e) { await new Promise(r => setTimeout(r, 100)); } }
const frage = async (d, kopf = {}) => { const a = await fetch(API, { method: 'POST', body: JSON.stringify(d), headers: kopf }); return { code: a.status, erlaubt: a.headers.get('access-control-allow-origin'), ...(await a.json()) }; };
const geraet = n => 'geraet-nummer-' + String(n).padStart(6, '0');

await test('Server: 32 Geräte gleichzeitig, Gruppen gleich groß, kein Platz geht verloren', async () => {
  for (const [n, anzahl] of [[32, 8], [29, 6], [30, 7]]) {
    const { r, s } = await frage({ was: 'neu', anzahl }), a = await Promise.all(Array.from({ length: n }, (_, i) => frage({ was: 'platz', r, g: geraet(i) }))), z = Array(anzahl).fill(0); a.forEach(x => z[x.gruppe]++);
    assert.ok(Math.max(...z) - Math.min(...z) <= 1, String(z)); assert.deepEqual((await frage({ was: 'stand', r, s })).zahl, z);
    const b = await Promise.all(Array.from({ length: n }, (_, i) => frage({ was: 'platz', r, g: geraet(i) }))); assert.deepEqual(b.map(x => x.gruppe), a.map(x => x.gruppe)); assert.deepEqual((await frage({ was: 'stand', r, s })).zahl, z);
  }
});
await test('Server: zufällig, nicht der Reihe nach', async () => {
  const folgen = new Set(); for (let i = 0; i < 6; i++) { const { r } = await frage({ was: 'neu', anzahl: 6 }), f = []; for (let j = 0; j < 6; j++) f.push((await frage({ was: 'platz', r, g: geraet(j) })).gruppe); assert.equal(new Set(f).size, 6); folgen.add(f.join()); }
  assert.ok(folgen.size >= 4);
});
await test('Server: nur die Lehrkraft sieht den Stand und beendet, Unsinn wird abgelehnt, fremde Seiten bleiben draußen', async () => {
  const { r, s } = await frage({ was: 'neu', anzahl: 3 });
  assert.equal((await frage({ was: 'stand', r, s: 'falsch' })).code, 403); assert.equal((await frage({ was: 'ende', r })).code, 403);
  for (const d of [{ was: 'neu', anzahl: 0 }, { was: 'neu', anzahl: '5' }, { was: 'neu', anzahl: 999 }, { was: 'platz', r: '../../x', g: geraet(1) }, { was: 'platz', r, g: 'x' }, { was: 'platz', r, g: ['a'] }, { was: 'quatsch', r }, 7]) assert.equal((await frage(d)).code, 400, JSON.stringify(d));
  assert.equal((await fetch(API)).status, 405);
  assert.equal((await frage({ was: 'neu', anzahl: 2 }, { origin: 'https://herr-stratmann.github.io' })).erlaubt, 'https://herr-stratmann.github.io'); assert.equal((await frage({ was: 'neu', anzahl: 2 }, { origin: 'https://boese.example' })).erlaubt, null);
  assert.equal((await frage({ was: 'ende', r, s })).ok, true); assert.equal((await frage({ was: 'platz', r, g: geraet(1) })).fehler, 'beendet');
  assert.ok(!fs.readdirSync(daten).some(f => f.startsWith(r)));
});
await test('Server: alte Auslosungen werden gelöscht', async () => {
  const { r } = await frage({ was: 'neu', anzahl: 2 }), f = path.join(daten, r + '.json'), alt = new Date(Date.now() - 13 * 3600e3); fs.utimesSync(f, alt, alt); await frage({ was: 'neu', anzahl: 2 }); assert.ok(!fs.existsSync(f));
});

const browser = await chromium.launch(); let adresse = 'server/platz.php';
async function kontext(opt) {
  const c = await browser.newContext({ locale: 'de-DE', ...opt }); c.setDefaultTimeout(8000);
  await c.route('**/konfig.js*', x => x.fulfill({ contentType: 'text/javascript', body: `window.KONFIG={auslosen:${JSON.stringify(adresse)}}` }));
  c.on('request', r => { if (r.method() === 'POST') gesendet.push(r.postData()); if (!r.url().startsWith(H) && !r.url().startsWith('data:')) fehler.push('nach außen: ' + r.url()); }); const p = await c.newPage(); p.on('pageerror', e => fehler.push(e.message)); return p;
}
const bild = async (p, n) => { if (BILDER) { fs.mkdirSync(path.join(wurzel, 'tests/bilder'), { recursive: true }); await p.screenshot({ path: path.join(wurzel, 'tests/bilder', n + '.png') }); } };
const L = await kontext({ viewport: { width: 1280, height: 900 } }), klick = t => L.getByRole('button', { name: t, exact: true }).click(), klasse = () => L.evaluate(() => JSON.parse(localStorage.getItem('gruppen-sitzplan')).klassen[0]);
const lies = async () => { await L.addScriptTag({ path: require.resolve('jsqr') }); return L.evaluate(async () => { const i = new Image(); i.src = 'data:image/svg+xml,' + encodeURIComponent(new XMLSerializer().serializeToString(document.querySelector('#gruppen-code svg'))); await i.decode(); const c = document.createElement('canvas'); c.width = c.height = 900; const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(i, 0, 0, 900, 900); return jsQR(g.getImageData(0, 0, 900, 900).data, 900, 900).data; }); };
await L.goto(H + '/gruppen-sitzplan/index.html');
await L.locator('input[aria-label="CSV-Datei"]').setInputFiles({ name: 'x.csv', mimeType: 'text/csv', buffer: Buffer.from('Nachname;Vorname;Klasse\n' + Array.from({ length: 12 }, (_, i) => `Geheim${i};Vor${i};8b`).join('\n')) });
await klick('Übernehmen'); await L.getByRole('tab', { name: 'Gruppen', exact: true }).click(); let url; const pads = [];
await test('Alle scannen denselben Code und sehen ohne Eingabe ihre Gruppe, der Beamer zählt mit', async () => {
  await L.getByLabel('Wert').fill('4'); await klick('Auslosen per QR-Code'); await L.getByText('0 von 12 zugeteilt').waitFor(); await L.getByLabel('Arbeitsauftrag für').fill('Bearbeitet M1 – für „alle“'); await L.getByLabel('Minuten').click(); await L.locator('#arbeit-text', { hasText: 'Bearbeitet M1' }).waitFor();
  url = await lies(); assert.ok(url.includes('#l.'));
  for (let i = 0; i < 11; i++) pads.push(await kontext({ viewport: { width: 810, height: 1080 } }));
  await Promise.all(pads.map(p => p.goto(url))); const z = [0, 0, 0, 0];
  for (const p of pads) { await p.getByText('Bearbeitet M1 – für „alle“').waitFor(); assert.equal(await p.getByRole('button').count(), 0); assert.ok(!p.url().includes('#')); z[parseInt((await p.locator('h1').innerText()).slice(7), 10) - 1]++; }
  assert.deepEqual(z.sort(), [2, 3, 3, 3]); await L.getByText('11 von 12 zugeteilt').waitFor(); await bild(pads[0], 'gl-ipad'); await klick('Beamer'); await bild(L, 'gl-beamer'); await klick('Beamer-Ansicht beenden');
});
await test('Noch einmal scannen oder neu laden: gleiche Gruppe, niemand zählt doppelt', async () => {
  const vor = await pads[0].locator('h1').innerText(); await pads[0].reload(); await pads[0].getByRole('heading', { name: vor }).waitFor(); await pads[0].goto(url + ''); await pads[0].getByRole('heading', { name: vor }).waitFor();
  await L.reload(); await L.getByText('11 von 12 zugeteilt').waitFor(); await new Promise(r => setTimeout(r, 2500)); await L.getByText('11 von 12 zugeteilt').waitFor();
});
await test('Ohne iPad: Platz ziehen. Danach sind alle Gruppen gleich groß', async () => {
  await klick('Platz ohne iPad ziehen'); await L.getByText(/Ohne iPad: Gruppe \d/).waitFor(); await L.getByText('12 von 12 zugeteilt').waitFor(); assert.deepEqual((await klasse()).los.zahl, [3, 3, 3, 3]);
});
await test('Beenden: alter Code sagt Bescheid, normales Mischen geht wieder', async () => {
  await klick('Auslosung beenden'); await klick('Wirklich beenden?'); await L.getByRole('button', { name: 'Gruppen bilden' }).waitFor(); assert.equal((await klasse()).los, undefined);
  const x = await kontext({}); await new Promise(r => setTimeout(r, 300)); await x.goto(url); await x.getByText('Diese Auslosung ist beendet').waitFor();
  await klick('Gruppen bilden'); assert.equal(await L.locator('.gruppe').count(), 4);
});
await test('Server weg: klare Meldung statt Absturz', async () => {
  adresse = 'http://127.0.0.1:1/platz.php'; fehler.length = 0; await L.reload(); await klick('Auslosen per QR-Code'); await L.getByText('antwortet nicht').waitFor(); assert.equal(fehler.filter(f => !f.startsWith('nach außen: http://127.0.0.1:1/')).length, 0); fehler.length = 0;
});
await test('Ohne Serveradresse bleibt der bisherige Weg mit Namen', async () => {
  adresse = ''; await L.reload(); await klick('Auslosen per QR-Code'); await L.getByText('tippt auf euren Namen').waitFor();
});
await test('An den Server gehen keine Namen und kein Auftrag, keine Skriptfehler', async () => {
  assert.ok(gesendet.length > 12); for (const t of gesendet) {
    assert.ok(!/Geheim|Vor\d|Bearbeitet/.test(t), t); const d = JSON.parse(t), muster = { was: /^(neu|platz|stand|ende)$/, anzahl: /^\d+$/, r: /^[0-9a-f]{12}$/, s: /^[0-9a-f]{32}$/, g: /^[\w-]{22}$/ };
    for (const [n, w] of Object.entries(d)) assert.ok(muster[n] && muster[n].test(String(w)), t);
  } assert.deepEqual(fehler, []);
});
await browser.close();
console.log(`\n${ok} bestanden, ${fehl} fehlgeschlagen`);
process.exit(fehl ? 1 : 0);
