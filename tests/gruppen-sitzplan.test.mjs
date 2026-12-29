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
const page = await ctx.newPage(); ctx.setDefaultTimeout(8000);
page.on('pageerror', e => fehlerImBrowser.push(e.message));
page.on('request', r => { if (!r.url().startsWith('file:') && !r.url().startsWith('blob:')) fehlerImBrowser.push('Anfrage nach außen: ' + r.url()); });
const klick = t => page.getByRole('button', { name: t, exact: true }).click();
const reiter = t => page.getByRole('tab', { name: t, exact: true }).click();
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
await test('Rest: eine mehr oder eine weniger', async () => {
  const r = await page.evaluate(() => [['mehr', 26], ['weniger', 26], ['mehr', 24], ['weniger', 3]].map(([w, n]) => Kern.gruppenBilden(Array.from({ length: n }, (_, i) => 's' + i), [], Kern.anzahlGruppen(n, 4, w)).gruppen.map(g => g.length).sort().join('')));
  assert.deepEqual(r, ['444455', '3344444', '444444', '3']);
});
await test('Gemischt, andere Partner und Sperren zugleich (30-mal, zügig)', async () => {
  const r = await page.evaluate(() => {
    const ids = Array.from({ length: 26 }, (_, i) => 's' + i), geschlecht = Object.fromEntries(ids.map((s, i) => [s, i < 11 ? 'w' : i < 24 ? 'm' : 'd'])), regeln = [{ art: 'getrennt', a: 's0', b: 's12' }, { art: 'getrennt', a: 's13', b: 's14' }];
    let letzte = Kern.gruppenBilden(ids, regeln, 6).gruppen, t = 0, wieder = 0;
    for (let i = 0; i < 30; i++) {
      const s = performance.now(), e = Kern.gruppenBilden(ids, regeln, 6, { geschlecht, frueher: [{ gruppen: letzte, gewicht: 3 }] }); t = Math.max(t, performance.now() - s); wieder += e.wieder;
      if (e.verletzt) return 'Sperre'; if (new Set(e.gruppen.flat()).size !== 26) return 'Anzahl';
      for (const g of e.gruppen) { const w = g.filter(x => geschlecht[x] === 'w').length; if (w < 1 || w > 3) return 'Mischung ' + w; }
      letzte = e.gruppen;
    }
    return { schnell: t < 1500, wieder };
  });
  assert.deepEqual(r, { schnell: true, wieder: 0 });
});
await test('Oberfläche: Geschlecht, fehlt heute, gemischt, letztes Mal, Regeln bleiben verborgen', async () => {
  await page.setViewportSize({ width: 1280, height: 900 }); await reiter('Klasse'); await klick('Geschlecht angeben'); await klick('Ben Bach: männlich'); await klick('Cem Celik: männlich'); await klick('Dilara Demir: weiblich'); await bild('gs-geschlecht'); await klick('Fertig');
  await page.getByText('Weitere Einstellungen').click(); await page.getByLabel('Erste Person').selectOption({ label: 'Cem' }); await page.getByLabel('Zweite Person').selectOption({ label: 'Dilara' }); await klick('Regel hinzufügen'); assert.equal((await lage()).regeln.length, 1);
  await reiter('Gruppen'); assert.ok(!/regel|sperre|nicht zusammen/i.test(await page.locator('#app').innerText()));
  await page.getByLabel('Aufteilen nach').selectOption('groesse'); await page.getByLabel('Wenn es nicht aufgeht').selectOption('weniger'); await page.getByLabel('Nach Geschlecht gemischt').check();
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('gruppen-sitzplan')); s.klassen.find(k => k.id === s.aktiv).gruppen.tag = '20200101'; localStorage.setItem('gruppen-sitzplan', JSON.stringify(s)); }); await page.reload();
  const vorher = (await lage()).gruppen.ergebnis; await klick('Neu mischen'); let k = await lage();
  assert.deepEqual(k.gruppen.letzte, vorher); assert.equal(k.gruppen.ergebnis.length, 6);
  await page.getByText('Fehlt heute (1)').click(); await page.locator('details').getByRole('button', { name: 'Cem', exact: true }).click(); k = await lage();
  assert.ok(!k.gruppen.ergebnis.flat().includes(k.sus.find(s => s.vor === 'Cem').id)); await page.getByText('Fehlt heute (2)').waitFor(); await bild('gs-einteilung');
});
await test('Lerngruppe als Link: Standard nur Namen, auf Wunsch alles, Beschädigtes wird abgelehnt', async () => {
  await reiter('Klasse'); const c = await browser.newContext({ locale: 'de-DE' }), p = await c.newPage(); p.on('pageerror', e => fehlerImBrowser.push(e.message));
  const link = mit => page.evaluate(async m => { const s = JSON.parse(localStorage.getItem('gruppen-sitzplan')); return Kern.packen(Kern.lerngruppe(s.klassen.find(k => k.id === s.aktiv), m)); }, mit);
  const klar = await page.evaluate(async t => JSON.stringify(await Kern.auspacken(t)), await link({})); assert.ok(!/"r"|"z"|"w"|"m"|"\d{3}"/.test(klar));
  const voll = await link({ sitzplan: true, geschlecht: true, regeln: true }); console.log('    Länge des Links: ' + voll.length);
  await p.goto(SEITE + '#lerngruppe=' + voll); await p.getByRole('button', { name: 'Übernehmen' }).click(); assert.ok(!p.url().includes('lerngruppe'));
  const da = async q => q.evaluate(() => { const s = JSON.parse(localStorage.getItem('gruppen-sitzplan')), k = s.klassen.find(k => k.id === s.aktiv), n = Object.fromEntries(k.sus.map(s => [s.id, s.vor + s.nach])); return { n: k.name, s: k.sus.map(s => [s.vor, s.nach, s.g || '']), r: k.regeln.map(r => [r.art, n[r.a], n[r.b]]), p: Object.entries(k.plan).map(([a, b]) => a + n[b]).sort(), f: k.fest, raum: k.raum }; });
  assert.deepEqual(await da(p), await da(page));
  await p.evaluate(() => { location.hash = 'lerngruppe=1.kaputt'; }); await p.getByText('unvollständig oder beschädigt').waitFor(); assert.equal((await da(p)).s.length, 25);
  assert.equal(await p.evaluate(() => Kern.lerngruppeLesen({ v: 1, s: [[1, 2]] })), null); await c.close();
});
await test('Teams: Anmeldung, Auswahl, Übernahme ohne Lehrkräfte, Sitzplan bleibt, kein Token gespeichert', async () => {
  const c = await browser.newContext({ locale: 'de-DE' }), p = (c.setDefaultTimeout(8000), await c.newPage()), H = 'https://werkzeug.test', fremd = [];
  p.on('pageerror', e => fehlerImBrowser.push(e.message));
  const jahr = (d => { const j = d.getFullYear() % 100 - (d.getMonth() < 7 ? 1 : 0); return `${j}-${j + 1}`; })(new Date());
  const kopf = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  let probe = '', verboten = false;
  await c.route('**/*', async r => {
    const u = new URL(r.request().url()), json = (j, status = 200) => r.fulfill({ status, headers: kopf, json: j });
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: kopf });
    if (u.origin === H) {
      if (u.pathname.endsWith('/konfig.js')) return r.fulfill({ contentType: 'text/javascript', body: "window.KONFIG={clientId:'app',tenant:'schule'}" });
      const f = path.join(wurzel, u.pathname.endsWith('/') ? u.pathname + 'index.html' : u.pathname);
      return fs.existsSync(f) ? r.fulfill({ path: f }) : r.fulfill({ status: 404 });
    }
    if (u.host === 'login.microsoftonline.com' && u.pathname === '/schule/oauth2/v2.0/authorize') {
      probe = u.searchParams.get('code_challenge');
      // Umleitung per Skript, weil Playwright nach einer 302 nicht mehr abfängt
      return r.fulfill({ contentType: 'text/html', body: '<script>location.replace(' + JSON.stringify(u.searchParams.get('redirect_uri') + '#' + (verboten ? 'error=access_denied&error_description=AADSTS65001' : 'code=c1') + '&state=' + u.searchParams.get('state')) + ')</script>' });
    }
    if (u.host === 'login.microsoftonline.com') {
      const v = new URLSearchParams(r.request().postData()).get('code_verifier');
      const { createHash } = await import('node:crypto');
      return createHash('sha256').update(v).digest('base64url') === probe ? json({ access_token: 'GEHEIM' }) : json({ error: 'invalid_grant' }, 400);
    }
    if (u.host !== 'graph.microsoft.com') { fremd.push(u.href); return r.abort(); }
    if (u.pathname === '/v1.0/me/joinedTeams') return json({ value: [{ id: 't1', displayName: jahr + '_8m_Erdkunde' }, { id: 't2', displayName: '19-20_EF_Spanisch-GK' }] });
    if (u.pathname === '/v1.0/teams/t1/members') return u.searchParams.has('s2') ? json({ value: [{ userId: 'u3', displayName: 'Igel, Ida', roles: [] }] })
      : json({ value: [{ userId: 'u1', displayName: 'Lehr Kraft', roles: ['owner'] }, { userId: 'u2', displayName: 'Ana Maria Demir', roles: [] }], '@odata.nextLink': 'https://graph.microsoft.com/v1.0/teams/t1/members?s2=1' });
    if (u.pathname === '/v1.0/$batch') return json({ responses: [{ id: '0', status: 200, body: { id: 'u2', givenName: 'Ana', surname: 'Maria Demir' } }, { id: '1', status: 404, body: {} }] });
    fremd.push(u.href); return json({}, 404);
  });
  const k = async () => p.evaluate(() => JSON.parse(localStorage.getItem('gruppen-sitzplan')).klassen[0]);
  const holen = async () => { await p.getByRole('button', { name: 'Aus Teams holen' }).click(); };
  await p.goto(H + '/gruppen-sitzplan/'); await holen(); await p.getByLabel('8m Erdkunde').check(); await p.getByRole('button', { name: 'Übernehmen' }).click();
  await p.getByText('8m Erdkunde: 2 Namen').waitFor();
  assert.deepEqual((await k()).sus.map(s => [s.vor, s.nach]), [['Ida', 'Igel'], ['Ana', 'Maria Demir']]);
  assert.ok(!p.url().includes('code='));
  assert.ok(!(await p.evaluate(() => JSON.stringify(localStorage) + JSON.stringify(sessionStorage))).includes('GEHEIM'));
  await p.getByRole('tab', { name: 'Sitzplan' }).click(); await p.getByRole('button', { name: 'Plätze verteilen' }).click(); const plan = (await k()).plan;
  await p.getByRole('tab', { name: 'Klasse' }).click();
  await p.locator('input[aria-label="CSV-Datei"]').setInputFiles({ name: 'u.csv', mimeType: 'text/csv', buffer: Buffer.from('longName;foreName;klasse.name;id\nIgel;Ida;8m Erdkunde;7\nMaria Demir;Ana;8m Erdkunde;8') });
  await p.getByRole('button', { name: 'Übernehmen' }).click(); assert.deepEqual((await k()).plan, plan);
  verboten = true; await p.reload(); await holen(); await p.getByText('fehlt noch die Freigabe').waitFor();
  assert.deepEqual(fremd, []); await c.close();
});
await test('Keine Skriptfehler und keine Anfragen nach außen', async () => assert.deepEqual(fehlerImBrowser, []));
await browser.close();
console.log(`\n${ok} bestanden, ${fehl} fehlgeschlagen`);
process.exit(fehl ? 1 : 0);
