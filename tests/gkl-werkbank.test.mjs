// Tests für „Die Werkbank“: Rechen- und Regelgrundlage, danach die Oberfläche.
// Aufruf: node tests/gkl-werkbank.test.mjs
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
import '../allgemein/gkl-werkbank/modell.js';
import '../allgemein/gkl-werkbank/ideen.js';

const W = globalThis.Werk, wurzel = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let ok = 0, fehl = 0;
async function test(name, fn) { try { await fn(); ok++; console.log('  ✓ ' + name); } catch (e) { fehl++; console.log('  ✗ ' + name + '\n    ' + e.message); } }

await test('Zeitrechnung von Hand: 8 Personen, Startwerte', () => {
  const v = W.neu('gkl');
  assert.equal(W.summe(W.zeit(v), 'schreibtisch'), 120 + 64 + 80 + 96); assert.equal(W.summe(W.zeit(v), 'stunde'), 96); assert.equal(W.deckel(v), 240);
});
await test('Angezeigte Ersparnis stimmt mit der wirklichen Änderung überein', () => {
  for (const art of ['gkl', 'pjk']) for (const n of [1, 5, 8, 19]) for (const k of W.KNIFFE) {
    const v = W.neu(art); v.n = n; if (k.geht && !k.geht(v)) continue; k.weg(v); v.namen = null;
    const vor = W.summe(W.zeit(v), 'schreibtisch'), sagt = W.wirkung(v, k); k.tu(v); v.namen = null;
    assert.equal(vor - W.summe(W.zeit(v), 'schreibtisch'), sagt, `${art} ${n} ${k.k}`);
  }
});
await test('Jede Einheit bekommt genau einen Termin, keine Stunde ist überfüllt', () => {
  for (let n = 1; n <= 32; n++) for (let g = 1; g <= 5; g++) {
    const v = Object.assign(W.neu('gkl'), { n, g }), s = W.stunden(v), t = W.teile(v);
    assert.deepEqual(s.flat(), t.map((_, i) => i)); assert.equal(t.flat().length, n);
    for (const x of s) assert(x.length === 1 || x.reduce((a, u) => a + W.dauerFuer(v, t[u].length) + 2, 0) <= 40);
  }
});
await test('Gruppen ohne Einzelleistung oder ohne Gruppenleistung werden gemeldet (§ 14 Abs. 6)', () => {
  const v = W.neu('gkl'); v.g = 2; const f = () => W.pruefe(v).some(r => r.art === 'fehler');
  assert(!f()); v.krit.forEach(c => c.e = false); assert(f()); v.krit.forEach(c => c.e = true); assert(f());
});
await test('Projektkurs: Inhalt und Vorstellung müssen beide vorkommen (§ 14 Abs. 6)', () => {
  const v = W.neu('pjk'), f = () => W.pruefe(v).some(r => r.art === 'fehler'); assert(!f());
  v.krit = v.krit.filter(c => W.KRIT[c.k].b === 'inhalt'); assert(f());
});
await test('Alle Formate sind vollständig und erfüllen die Prüfung', () => {
  for (const [id, f] of Object.entries(W.FORMATE)) for (const g of [1, 3]) {
    const v = W.mitFormat(W.neu(f.f === 'pjk' ? 'pjk' : 'gkl'), id); v.g = g; v.fach = f.f === 'pjk' ? 'geo' : f.f;
    assert(v.krit.every(c => W.KRIT[c.k].t.length === 3)); assert.equal(v.auftrag.length, 3);
    assert(!W.pruefe(v).some(r => r.art === 'fehler'), id + g);
  }
});
await test('Rechenhilfe: Gewicht, Gruppen- und Einzelwerte, Notenstufe in der EF', () => {
  const v = W.neu('gkl'); v.krit = [{ k: 'fach', w: 3, e: false }, { k: 'gespraech', w: 1, e: true }]; v.noten[0] = { g: { fach: 1 }, p: { 0: { gespraech: 3 } } };
  assert.equal(W.rechne(v, 0, 0).wert, (33 + 5) / 4); assert.equal(W.note(v, 9.5), '10 Punkte'); v.hj = 0; assert.equal(W.note(v, 9.5), 'gut'); assert.equal(W.rechne(v, 0, 1).offen, 1);
});
await test('Halbjahresplan: lückenlos, alle sieben Elemente in Q2.1 (VV 7.2)', () => {
  for (const hj of [4, 5]) for (let w = 8; w <= 24; w++) for (const [n, g] of [[18, 3], [20, 1], [12, 4]]) {
    const v = Object.assign(W.neu('pjk'), { hj, wochen: w, n, g }), p = W.halbjahr(v); let k = 1;
    for (const r of p) { assert.equal(r.von, k); assert(r.bis >= r.von); k = r.bis + 1; } assert.equal(k - 1, w, `hj ${hj} w ${w} n ${n}`);
    assert.deepEqual(p.flatMap(r => r.t), hj === 4 ? [0, 1, 2, 3, 4, 5, 6] : [4, 5, 6]);
  }
});
await test('Alle Ideen: vollständig, Format aus dem Kernlehrplan, zulässiges Halbjahr, Prüfung ohne Fehler', () => {
  assert.equal(Object.keys(W.FAECHER).length, 20);
  for (const [k, f] of Object.entries(W.FAECHER)) { assert(f.ideen.length >= 2, k); assert.match(f.url, /^https:/);
    f.formate.forEach((_, i) => assert.equal(W.FORMATE[W.formatId(k, i)].n, f.formate[i][1]));
    assert.match(f.s, /^S\. \d/); f.land.forEach(x => { assert.equal(x.length, 5, x[0]); assert(x.every(Boolean), 'leer: ' + x[0]); assert.match(x[4], /^gost_[\w]+\.(pdf|docx|pptx|zip)$/); });
    f.ideen.forEach((x, i) => { const v = W.ausIdee(k, i); assert(x.h >= 0 && x.h <= 4 && x.l && x.p && x.w && x.b.length, x.t); assert.equal(v.auftrag.length, 3); assert.equal(W.FORMATE[v.format].n, f.formate[x.f][1]); assert(!W.pruefe(v).some(r => r.art === 'fehler'), x.t); assert.equal(v.krit.some(c => c.k === 'sprache'), !!f.fs); }); }
});

const { chromium } = createRequire(import.meta.url)('playwright');
const b = await chromium.launch();
await Promise.all([[1180, 820], [820, 1180], [1440, 900]].map(([w, h]) => test(`Oberfläche ${w} × ${h}: planen, begleiten, bewerten, Blätter, sichern`, async () => {
  const c = await b.newContext({ viewport: { width: w, height: h } }), p = await c.newPage(), fehler = []; p.on('pageerror', e => fehler.push(e.message));
  p.setDefaultTimeout(8000); await p.goto(pathToFileURL(path.join(wurzel, 'allgemein/gkl-werkbank/index.html')).href);
  const quer = async wo => assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'quer: ' + wo);
  const roh = /undefined|NaN|null|\[object/;
  for (const k of Object.keys(W.FAECHER)) { await p.click(`[data-fach=${k}]`); await quer(k);
    for (const x of await p.locator('[data-idee]').all()) { const t = (await x.innerText()).split('\n')[0]; await x.click(); assert.equal(await p.textContent('#idee h2'), t); assert.doesNotMatch(await p.innerText('#idee'), roh, k); const o = await p.locator('#idee').boundingBox(); assert(o.y < h - 200, 'Idee nicht sichtbar: ' + t); } }
  await p.click('[data-fach=e]'); await p.click('[data-idee=i1]'); await p.click('[data-nimm]'); assert.equal(await p.textContent('#kopfthema'), W.FAECHER.e.ideen[1].t); assert.equal(await p.locator('#wahl option').count(), 1);
  assert.equal(await p.inputValue('#a0'), W.FAECHER.e.ideen[1].a[0]); await p.selectOption('#f-fach', 'ge'); await p.selectOption('#f-format', 'ge-1'); assert.equal(await p.inputValue('#a0'), W.FAECHER.e.ideen[1].a[0]);
  await p.click('.kopf [data-neu=gkl]'); await p.click('[data-fach=geo]'); await p.click('[data-idee=i0]'); await p.click('[data-nimm]'); await quer('planen'); assert.equal(await p.locator('#wahl option').count(), 2);
  await p.click('[data-det=zeit] summary'); assert.match(await p.textContent('#aufwandkopf'), /2 Std. mehr/);
  for (const k of ['live', 'dabei', 'beratung', 'gruppe']) await p.click(`[data-kniff=${k}]`);
  assert.match(await p.textContent('#aufwandkopf'), /unter der Korrektur/);
  await p.click('[data-det=krit] summary'); await quer('offen');
  await p.fill('#f-thema', '<b>Test & "Ruhr"</b>'); await p.click('[data-tab=begleiten]'); await quer('begleiten');
  await p.fill('#nam0', 'Ab, Cd'); await p.click('[data-stand=hakt][data-u="0"]'); await p.click('[data-schritt="Umfang kürzen"][data-u="0"]'); await p.fill('[data-notiz="0"]', 'Karte fehlt');
  await p.click('[data-tab=bewerten]'); await quer('bewerten'); await p.click('[data-uhr]');
  for (const d of await p.locator('.stufe').all()) await d.locator('button').nth(1).click();
  assert.match(await p.textContent('.erg'), /Rechenhilfe: gut/); await p.fill('#note0', '11'); await p.fill('#bemerkung', 'Gute Karte.');
  await p.click('.leiste [data-tab=blaetter]');
  for (const k of ['steckbrief', 'uebersicht', 'auftrag', 'eigen', 'bogen', 'protokoll', 'rueck']) { await p.click(`[data-blatt=${k}]`); await quer(k); assert.doesNotMatch(await p.innerText('#blatt'), /undefined|NaN|null/); assert.equal(await p.locator('#blatt b:text-is("Test & \\"Ruhr\\"")').count(), 0); }
  assert.equal(await p.locator('#blatt .seite').count(), 2); assert.match(await p.innerText('#blatt'), /Rückmeldung für Ab[\s\S]*Gute Karte/);
  await p.click('[data-dialog=sichern]'); const s = await p.inputValue('#sicherung'); await p.fill('#sicherung', '{"v":[{}]}'); await p.click('[data-sichern=laden]'); assert.match(await p.textContent('#meldung'), /nichts geändert/);
  await p.click('#sichern [data-zu]'); await p.click('[data-neu=pjk]'); await quer('pjk'); await p.click('[data-tab=begleiten]'); await quer('pjk begleiten'); assert.match(await p.innerText('main'), /Einführung in Kriterien der Präsentationsprüfung/);
  await p.click('[data-dialog=sichern]'); await p.fill('#sicherung', s); await p.click('[data-sichern=laden]'); assert.equal(await p.locator('#wahl option').count(), 2);
  await p.reload(); await p.click('[data-tab=bewerten]'); assert.equal(await p.inputValue('#note0'), '11');
  assert.deepEqual(fehler, []); await c.close();
})));
await b.close();
console.log(`${ok} bestanden, ${fehl} fehlgeschlagen`);
process.exit(fehl ? 1 : 0);
