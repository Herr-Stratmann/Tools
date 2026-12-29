// „Gruppen selbst bilden“ mit einem Lehrkraft-Gerät und mehreren Handys. Alle Namen sind erfunden.
// Ohne Angabe läuft eine kleine Nachbildung der Vermittlung mit. Gegen einen echten ntfy-Server: NTFY=http://127.0.0.1:8099 node tests/…
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import http from 'node:http'; import path from 'node:path'; import fs from 'node:fs'; import assert from 'node:assert/strict';

const require = createRequire(import.meta.url), { chromium } = require('playwright');
const wurzel = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), BILDER = process.argv.includes('--bilder');
let ok = 0, fehl = 0; const fehlerImBrowser = [], gesendet = [];
async function test(name, fn) { try { await fn(); ok++; console.log('  ✓ ' + name); } catch (e) { fehl++; console.log('  ✗ ' + name + '\n    ' + (e.stack || e).toString().split('\n').slice(0, 6).join('\n    ')); } }
const lauschen = fn => new Promise(r => { const s = http.createServer(fn).listen(0, '127.0.0.1', () => r([s, 'http://127.0.0.1:' + s.address().port])); });

const kanaele = {}, offen = {};
const [relais, relaisUrl] = await lauschen((q, a) => {
  const u = new URL(q.url, 'http://x'), [, t, art] = u.pathname.split('/'); kanaele[t] ||= [];
  const kopf = { 'access-control-allow-origin': '*' };
  if (q.method === 'POST') { let b = ''; q.on('data', d => { b += d; }); q.on('end', () => { const m = { id: 'm' + kanaele[t].length, time: 1, event: 'message', message: b }; kanaele[t].push(m); for (const o of offen[t] || []) o.write('data: ' + JSON.stringify(m) + '\n\n'); a.writeHead(200, kopf).end('{}'); }); return; }
  if (art === 'json') return a.writeHead(200, kopf).end(kanaele[t].map(m => JSON.stringify(m)).join('\n') + '\n');
  a.writeHead(200, { ...kopf, 'content-type': 'text/event-stream' }); a.write('event: open\ndata: {"event":"open"}\n\n'); for (const m of kanaele[t]) a.write('data: ' + JSON.stringify(m) + '\n\n'); (offen[t] ||= new Set()).add(a); q.on('close', () => offen[t].delete(a));
});
let ohneServer = false;
const live = process.env.NTFY || relaisUrl;
const [seite, H] = await lauschen((q, a) => {
  let p = new URL(q.url, 'http://x').pathname; if (p.endsWith('/')) p += 'index.html';
  if (p.endsWith('/konfig.js')) return a.writeHead(200, { 'content-type': 'text/javascript' }).end(`window.KONFIG={live:${JSON.stringify(ohneServer ? '' : live)}}`);
  const f = path.join(wurzel, p); if (!fs.existsSync(f)) return a.writeHead(404).end();
  a.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(f)] || 'application/octet-stream' }).end(fs.readFileSync(f));
});
const browser = await chromium.launch();
async function geraet(opt) {
  const c = await browser.newContext({ locale: 'de-DE', ...opt }); c.setDefaultTimeout(8000); const p = await c.newPage();
  p.on('pageerror', e => fehlerImBrowser.push(e.message)); p.on('request', r => { gesendet.push(r.url() + ' ' + (r.postData() || '')); }); return p;
}
const L = await geraet({ viewport: { width: 1280, height: 800 } }), klick = t => L.getByRole('button', { name: t, exact: true }).click();
const lage = () => L.evaluate(() => JSON.parse(localStorage.getItem('gruppen-sitzplan')).klassen[0]);
const bis = async (fn, was) => { for (let i = 0; i < 60; i++) { if (await fn()) return; await new Promise(r => setTimeout(r, 100)); } throw new Error('Nicht eingetreten: ' + was); };
const namen = async () => { const k = await lage(), m = Object.fromEntries(k.sus.map(s => [s.id, s.vor + ' ' + s.nach])); return k.gruppen.ergebnis.map(g => g.map(i => m[i] || i.split(':').slice(2).join(':'))); };
const bild = async (p, n) => { if (BILDER) { fs.mkdirSync(path.join(wurzel, 'tests/bilder'), { recursive: true }); await p.screenshot({ path: path.join(wurzel, 'tests/bilder', n + '.png') }); } };
const handy = async url => { const p = await geraet({ viewport: { width: 390, height: 844 } }); await p.goto(url); return p; };
const eintragen = async (p, l) => { while (await p.locator('#felder input').count() < l.length) await p.getByRole('button', { name: 'Weitere Person' }).click(); for (let i = 0; i < await p.locator('#felder input').count(); i++) await p.locator('#p' + (i + 1)).fill(l[i] || ''); await p.locator('#senden').click(); };
let url, a, b;

await L.goto(H + '/gruppen-sitzplan/');
await L.locator('input[aria-label="CSV-Datei"]').setInputFiles({ name: 'x.csv', mimeType: 'text/csv', buffer: Buffer.from('Nachname;Vorname;Klasse\nAdler;Ada;8b\nBirke;Ben;8b\nBach;Ben;8b\nCelik;Cem;8b\nDemir;Dilara;8b\nEiche;Emil;8b\nFalke;Fatma;8b') });
await klick('Übernehmen'); await L.getByRole('tab', { name: 'Gruppen', exact: true }).click();
await test('Runde starten: QR-Code führt zur Eintragsseite mit Auftrag und Wunschgröße', async () => {
  await L.getByLabel('Aufteilen nach').selectOption('selbst'); await L.getByLabel('Wunschgröße').fill('4'); await L.getByLabel('Auftrag auf den Handys').fill('Findet euch für die Präsentation über Städte'); await klick('QR-Code zeigen');
  await L.getByText('Verbunden.').waitFor();
  await L.addScriptTag({ path: require.resolve('jsqr') });
  url = await L.evaluate(async () => { const i = new Image(); i.src = 'data:image/svg+xml,' + encodeURIComponent(new XMLSerializer().serializeToString(document.querySelector('.runde svg'))); await i.decode(); const c = document.createElement('canvas'); c.width = c.height = 800; const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(i, 0, 0, 800, 800); return jsQR(g.getImageData(0, 0, 800, 800).data, 800, 800).data; });
  assert.ok(url.startsWith(H + '/gruppen-sitzplan/eintragen/#')); assert.ok(!url.includes((await lage()).runde.ende));
  a = await handy(url); await a.getByText('Findet euch für die Präsentation').waitFor(); assert.equal(await a.locator('#felder input').count(), 4); await bild(a, 'gsb-handy');
});
await test('Einträge erscheinen live, eindeutige Namen werden der Liste zugeordnet', async () => {
  await eintragen(a, ['ada', 'Ben Bi', 'Ben', 'Gast Gina']); await a.getByText('Angekommen.').waitFor();
  await bis(async () => (await namen()).length === 1, 'erste Gruppe'); assert.deepEqual(await namen(), [['Ada Adler', 'Ben Birke', 'Ben', 'Gast Gina']]);
  await L.getByText('1 Gruppe, 2 von 7 eingetragen').waitFor(); await L.getByText('Noch in keiner Gruppe (5)').waitFor(); await bild(L, 'gsb-runde');
});
await test('Zweite Gruppe, Doppelte bleiben in der ersten', async () => {
  b = await handy(url); await eintragen(b, ['Cem', 'Demir, Dilara', 'Ada']); await bis(async () => (await namen()).length === 2, 'zweite Gruppe');
  assert.deepEqual((await namen())[1], ['Cem Celik', 'Dilara Demir']); await L.getByText('Mehrfach eingetragen').waitFor();
});
await test('Lehrkraft baut um, spätere Änderung vom Handy macht das nicht rückgängig', async () => {
  await L.getByRole('button', { name: 'Ada', exact: true }).click(); await klick('Gruppe 2');
  await L.getByRole('button', { name: 'Ben Ba.', exact: true }).click(); await L.locator('.gruppe').first().getByRole('button', { name: 'Ben', exact: true }).click();
  await L.getByRole('button', { name: 'Gast Gina', exact: true }).click(); await klick('Aus Gruppe streichen');
  await eintragen(a, ['ada', 'Ben Bi', 'Ben', 'Gast Gina', 'Emil']); await bis(async () => (await namen())[0].includes('Emil Eiche'), 'Emil');
  assert.deepEqual(await namen(), [['Ben Birke', 'Ben Bach', 'Emil Eiche'], ['Cem Celik', 'Dilara Demir', 'Ada Adler']]);
});
await test('Tippen auf dem Lehrkraft-Gerät wird von neuen Einträgen nicht unterbrochen', async () => {
  const f = L.getByLabel('Arbeitsauftrag für den Beamer'); await f.pressSequentially('Bearbeitet M1');
  await eintragen(b, ['Cem', 'Demir, Dilara', 'Ada', 'Kim']); await bis(async () => (await namen())[1].includes('Kim'), 'Kim');
  await f.pressSequentially(' und M2'); assert.equal(await f.inputValue(), 'Bearbeitet M1 und M2'); 
  await bis(async () => await L.locator('.gruppe').getByText('Kim').count(), 'Kim sichtbar'); assert.equal(await f.inputValue(), 'Bearbeitet M1 und M2'); await f.pressSequentially('.'); await f.press('Backspace'); await f.press('Tab'); assert.equal((await lage()).gruppen.auftrag, 'Bearbeitet M1 und M2');
});
await test('Neuladen setzt die Runde fort, Fremdes auf dem Kanal schadet nicht', async () => {
  const vorher = await namen(); await L.reload(); await L.getByText('Verbunden.').waitFor();
  await b.evaluate(async () => { const r = Runde.ausLink(location.hash), t = 'gs' + (await crypto.subtle.digest('SHA-256', new TextEncoder().encode('kanal' + r.k)).then(h => btoa(String.fromCharCode(...new Uint8Array(h))).replace(/\+/g, '-').replace(/\//g, '_'))).slice(0, 30); await fetch(KONFIG.live + '/' + t, { method: 'POST', body: 'Unsinn' }); await Runde.senden(r, { ende: 'falsch' }); await Runde.senden(r, { g: '__proto__', v: 1, n: [7, '<img src=x onerror=alert(1)>'] }); });
  await bis(async () => (await namen()).length === 3, 'dritte Gruppe'); assert.deepEqual((await namen()).slice(0, 2), vorher); assert.equal(await L.locator('main img').count(), 0);
  assert.equal(await b.evaluate(() => Runde.beendet(Runde.ausLink(location.hash))), false);
});
await test('Beamer: Auftrag und Timer sichtbar, Bedienung nicht', async () => {
  await L.locator('.gruppe').nth(2).locator('li button').click(); await klick('Aus Gruppe streichen'); await klick('Runde beenden'); assert.equal((await namen()).length, 2); assert.equal((await lage()).runde, undefined);
  await klick('Beamer'); await L.getByText('Bearbeitet M1 und M2').waitFor(); await klick('Timer starten'); await bis(async () => (await L.locator('#zeit').innerText()).startsWith('9:5'), 'Timer läuft'); assert.ok(!(await L.getByLabel('Arbeitsauftrag').isVisible())); await bild(L, 'gsb-beamer');
});
await test('Nach dem Ende nimmt die Eintragsseite nichts mehr an', async () => {
  await b.locator('#senden').click(); await b.getByText('Diese Runde ist beendet.').waitFor();
  const c = await handy(url); await c.getByText('Diese Runde ist beendet.').waitFor(); assert.ok(!(await c.locator('#formular').isVisible()));
  const d = await handy(H + '/gruppen-sitzplan/eintragen/#k=kaputt'); await d.getByText('Dieser Link ist unvollständig').waitFor();
});
await test('Ohne Server: Handy zeigt Code, Kamera liest ihn, nichts geht nach außen', async () => {
  ohneServer = true; const ab = gesendet.length; await L.reload();
  // Kamera nachstellen: ein Bild, auf dem jeweils der Code eines Handys zu sehen ist, verkleinert und leicht gedreht
  await L.evaluate(() => { const c = document.createElement('canvas'); c.width = 1280; c.height = 960; const g = c.getContext('2d'); let bild = null; setInterval(() => { g.fillStyle = '#777'; g.fillRect(0, 0, 1280, 960); if (bild) { g.save(); g.translate(660, 470); g.rotate(.12); g.drawImage(bild, -240, -240, 480, 480); g.restore(); } }, 40);
    navigator.mediaDevices.getUserMedia = async () => c.captureStream(25); window.vorhalten = async s => { const i = new Image(); i.src = 'data:image/svg+xml,' + encodeURIComponent(s); await i.decode(); bild = i; }; });
  await klick('QR-Code zeigen'); const r = await L.evaluate(() => { const s = JSON.parse(localStorage.getItem('gruppen-sitzplan')).klassen[0]; return { ...s.runde }; });
  const u = H + '/gruppen-sitzplan/eintragen/#' + new URLSearchParams({ k: r.k, e: r.e, s: r.start, n: 3 }), code = async (p, l) => { await p.goto('about:blank'); await p.goto(u); await eintragen(p, l); await p.getByText('Haltet diesen Code').waitFor(); return p.evaluate(() => new XMLSerializer().serializeToString(document.querySelector('#code svg'))); };
  const c = await geraet({ viewport: { width: 390, height: 844 } }), d = await geraet({ viewport: { width: 390, height: 844 } }), eins = await code(c, ['Ada', 'Ben Bi', 'Jörg-Çem']), zwei = await code(d, ['Cem', 'Dilara']); await bild(c, 'gsb-code');
  await klick('Codes einlesen'); await L.evaluate(s => vorhalten(s), eins); await L.getByText('Gruppe 1 eingelesen').waitFor(); await L.evaluate(s => vorhalten(s), zwei); await L.getByText('Gruppe 2 eingelesen').waitFor(); await bild(L, 'gsb-kamera');
  assert.deepEqual(await namen(), [['Ada Adler', 'Ben Birke', 'Jörg-Çem'], ['Cem Celik', 'Dilara Demir']]);
  await L.evaluate(s => vorhalten(s), eins); await L.getByText('schon eingelesen').waitFor();
  await eintragen(c, ['Ada', 'Ben Bi', 'Emil']); await L.evaluate(s => vorhalten(s), await c.evaluate(() => new XMLSerializer().serializeToString(document.querySelector('#code svg')))); await bis(async () => (await namen())[0].includes('Emil Eiche'), 'Änderung'); assert.deepEqual((await namen())[0], ['Ada Adler', 'Ben Birke', 'Emil Eiche']);
  await klick('Runde beenden'); assert.ok(!(await L.locator('#scanner').isVisible())); assert.deepEqual(gesendet.slice(ab).filter(g => !g.startsWith(H) && !g.startsWith('data:')), []);
});
await test('Meine Gruppe: Code am Beamer, eigene Gruppe auf dem iPad, nichts geht nach außen', async () => {
  const ab = gesendet.length; await klick('QR-Code für die iPads'); await klick('Beamer'); assert.equal(await L.locator('.gruppe').first().isVisible(), false); await bild(L, 'gsb-meine-beamer');
  await L.addScriptTag({ path: require.resolve('jsqr') });
  const lies = () => L.evaluate(async () => { const i = new Image(); i.src = 'data:image/svg+xml,' + encodeURIComponent(new XMLSerializer().serializeToString(document.querySelector('#gruppen-code svg'))); await i.decode(); const c = document.createElement('canvas'); c.width = c.height = 900; const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(i, 0, 0, 900, 900); return jsQR(g.getImageData(0, 0, 900, 900).data, 900, 900).data; });
  const u = await lies(), p = await geraet({ viewport: { width: 810, height: 1080 } }); await p.goto(u); assert.ok(!p.url().includes('#')); await bild(p, 'gsb-meine-wahl');
  await p.getByRole('button', { name: 'Dilara', exact: true }).click(); await p.getByRole('heading', { name: 'Gruppe 2' }).waitFor(); await p.getByText('Dilara (du)').waitFor(); await p.getByText('Bearbeitet M1 und M2').waitFor(); assert.equal(await p.getByText('Emil').count(), 0); await bild(p, 'gsb-meine-ipad');
  await p.reload(); await p.getByText('Dilara (du)').waitFor(); await p.getByRole('button', { name: 'Ich bin nicht Dilara' }).click(); await p.getByRole('button', { name: 'Emil', exact: true }).click(); await p.getByRole('heading', { name: 'Gruppe 1' }).waitFor();
  await klick('Beamer-Ansicht beenden'); await L.getByText('Gruppen ansehen und ändern').click(); await L.locator('.gruppe').getByRole('button', { name: 'Emil', exact: true }).click(); await klick('Gruppe 2'); await p.goto(await lies()); await p.getByRole('heading', { name: 'Gruppe 2' }).waitFor();
  // Auslosen: ganze Klasse, jedes Gerät zeigt genau die Gruppe, die auch die Lehrkraft hat
  await klick('Code ausblenden'); await L.getByLabel('Aufteilen nach').selectOption('zahl'); await L.getByLabel('Wert').fill('3'); await L.getByLabel('Wert').press('Tab'); await klick('Auslosen per QR-Code'); assert.equal(await L.locator('.gruppe').first().isVisible(), false); await bild(L, 'gsb-auslosen');
  const los = await lies(), soll = await L.evaluate(() => { const k = JSON.parse(localStorage.getItem('gruppen-sitzplan')).klassen[0], n = Kern.anzeigen(k.sus); return k.gruppen.ergebnis.map(g => g.map(i => n[i])); });
  assert.deepEqual(soll.map(g => g.length).sort(), [2, 2, 3]); await p.goto(los); await p.getByText('Emil (du)').waitFor();
  for (const [i, g] of soll.entries()) for (const n of g) { await p.getByRole('button', { name: /Ich bin nicht/ }).click(); await p.getByRole('button', { name: n, exact: true }).click(); await p.getByRole('heading', { name: 'Gruppe ' + (i + 1) }).waitFor(); assert.deepEqual((await p.locator('.gruppe li').allInnerTexts()).map(t => t.replace(' (du)', '')), g); }
  const x = await geraet({}); await x.goto(H + '/gruppen-sitzplan/meine-gruppe/#kaputt'); await x.getByText('noch einmal').waitFor();
  assert.deepEqual(gesendet.slice(ab).filter(g => !g.startsWith(H) && !g.startsWith('data:')), []);
  // Ganzer Kurs mit 32 Personen: Code bleibt lesbar grob
  const n = await L.evaluate(() => QR.kodieren('https://herr-stratmann.github.io/Tools/gruppen-sitzplan/meine-gruppe/#' + Kern.einteilungPacken('8m Erdkunde', '25.12.2026', 'Bearbeitet M1 bis M3 und bereitet eine kurze Präsentation vor', Array.from({ length: 8 }, () => ['Maximilian', 'Charlotte B.', 'Ben', 'Friederike']))).length); console.log('    Module bei 32 Personen: ' + n); assert.ok(n <= 105);
});
await test('Namen und Schlüssel verlassen kein Gerät im Klartext, keine Skriptfehler', async () => {
  const k = new URLSearchParams(new URL(url).hash.slice(1)).get('k');
  for (const g of gesendet.filter(g => !g.startsWith(H) && !g.startsWith('data:'))) for (const w of ['Ada', 'ada', 'Dilara', 'Gina', 'Emil', k]) assert.ok(!g.includes(w), w);
  assert.ok(gesendet.some(g => g.startsWith(live))); assert.deepEqual(fehlerImBrowser, []);
});
await browser.close(); seite.close(); relais.close();
console.log(`\n${ok} bestanden, ${fehl} fehlgeschlagen`); process.exit(fehl ? 1 : 0);
