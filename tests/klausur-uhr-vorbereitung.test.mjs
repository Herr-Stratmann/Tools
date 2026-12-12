// Tests für die Kopie mit Vorbereitungs-Ansicht (klausur-uhr-vorbereitung/).
// Aufruf: node tests/klausur-uhr-vorbereitung.test.mjs   (Bildschirmfotos mit --bilder)
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const { chromium } = createRequire(import.meta.url)('playwright');
const wurzel = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const URL_UHR = pathToFileURL(path.join(wurzel, 'klausur-uhr-vorbereitung/index.html')).href;
const BILDER = process.argv.includes('--bilder');
const bildOrdner = path.join(wurzel, 'tests/bilder/vorbereitung');
const MIN = 60000;
const NEU = 'klausuruhr-vorbereitung', ALT = 'klausuruhr';

let ok = 0, fehl = 0;
async function test(name, fn) {
  try { await fn(); ok++; console.log('  ✓ ' + name); }
  catch (e) { fehl++; console.log('  ✗ ' + name + '\n    ' + (e.stack || e).toString().split('\n').slice(0, 4).join('\n    ')); }
}
async function assertText(loc, erwartet) {
  const t = (await loc.first().innerText()).replace(/\s+/g, ' ').trim();
  assert.ok(t.includes(erwartet), `erwartet „${erwartet}“, gefunden „${t}“`);
}

const browser = await chromium.launch();
const fehlerImBrowser = [];
async function neueSeite(opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1280, height: 720 }, deviceScaleFactor: 1, locale: 'de-DE', timezoneId: 'Europe/Berlin' });
  const page = await ctx.newPage();
  page.on('pageerror', e => fehlerImBrowser.push(e.message));
  page.on('console', m => { if (m.type() === 'error') fehlerImBrowser.push(m.text()); });
  if (opts.zeit) await page.clock.install({ time: opts.zeit });
  // Speicher nur beim ersten Laden setzen, damit Neuladen den Stand behält
  if (opts.speicher || opts.alt || opts.thema) await page.addInitScript(([neu, alt, thema, kN, kA]) => {
    if (sessionStorage.getItem('init')) return;
    if (neu) localStorage.setItem(kN, neu);
    if (alt) localStorage.setItem(kA, alt);
    if (thema) localStorage.setItem('tools-thema', thema);
    sessionStorage.setItem('init', '1');
  }, [opts.speicher ? JSON.stringify(opts.speicher) : null, opts.alt || null, opts.thema || null, NEU, ALT]);
  return { ctx, page };
}
const T0 = new Date('2026-12-12T10:00:00+01:00').getTime();
const lang = n => ('Hinweis ' + n + ' ').padEnd(90, 'abcdefghij klmnopqr stuv wxyz ').slice(0, 90);

console.log('Hinweise: Migration und Bereinigung');
{
  const { ctx, page } = await neueSeite({ zeit: T0 });
  await page.goto(URL_UHR);
  const B = liste => page.evaluate(l => window.KlausurUhr.hinweiseBereinigen(l), liste);

  await test('Zeichenketten werden zu Objekten (während, in der Uhr)', async () => {
    assert.deepEqual(await B(['Name auf jedes Blatt', '  Handys aus  ']), [
      { text: 'Name auf jedes Blatt', gruppe: 'waehrend', uhr: true },
      { text: 'Handys aus', gruppe: 'waehrend', uhr: true }]);
  });
  await test('Text länger als 90 Zeichen wird gekürzt, leere fallen weg', async () => {
    const r = await B([{ text: 'x'.repeat(120), gruppe: 'vorher', uhr: false }, { text: '   ', gruppe: 'vorher' }, '']);
    assert.equal(r.length, 1);
    assert.equal(r[0].text.length, 90);
  });
  await test('Höchstens 12 Hinweise', async () => {
    const r = await B(Array.from({ length: 15 }, (_, i) => ({ text: 'H' + i, gruppe: 'vorher', uhr: false })));
    assert.equal(r.length, 12);
    assert.equal(r[11].text, 'H11');
  });
  await test('Höchstens 6 mit „In der Uhr“, die ersten behalten das Häkchen', async () => {
    const r = await B(Array.from({ length: 9 }, (_, i) => 'H' + i));
    assert.deepEqual(r.map(h => h.uhr), [true, true, true, true, true, true, false, false, false]);
  });
  await test('Ungültige Gruppe → „während“, ungültige Einträge fallen weg, uhr nur bei true', async () => {
    const r = await B([{ text: 'a', gruppe: 'nachher', uhr: 'ja' }, null, 5, { gruppe: 'vorher' }, { text: 'b', gruppe: 'vorher', uhr: true }]);
    assert.deepEqual(r, [{ text: 'a', gruppe: 'waehrend', uhr: false }, { text: 'b', gruppe: 'vorher', uhr: true }]);
  });
  await test('Neuer Zustand: 12 Standardhinweise, 7 vorher, 4 in der Uhr, alle ≤ 90 Zeichen', async () => {
    const h = await page.evaluate(() => window.KlausurUhr.standard().hinweise);
    assert.equal(h.length, 12);
    assert.equal(h.filter(x => x.gruppe === 'vorher').length, 7);
    assert.deepEqual(h.filter(x => x.uhr).map(x => x.text.split(' ')[0]), ['In', 'Nachträge', 'Möglichst', 'Fragen?']);
    assert.ok(h.every(x => x.text.length <= 90));
    assert.equal(h[0].text, 'Fit und gesund? Dann kann es losgehen. Viel Erfolg!');
  });
  await test('Prüfen: leere Liste bleibt leer, fehlende Liste → Standard, Ansicht „vorbereitung“ bleibt', async () => {
    const r = await page.evaluate(() => {
      const K = window.KlausurUhr;
      return [K.pruefen({ hinweise: [] }).hinweise.length, K.pruefen({}).hinweise.length, K.pruefen({ ansicht: 'vorbereitung' }).ansicht, K.pruefen({ ansicht: 'quatsch' }).ansicht];
    });
    assert.deepEqual(r, [0, 12, 'vorbereitung', 'einrichten']);
  });
  await test('Übergabe-Link trägt die Hinweis-Objekte', async () => {
    const r = await page.evaluate(async () => {
      const K = window.KlausurUhr;
      const s = K.standard(); s.hinweise[0].uhr = true; s.hinweise[11].gruppe = 'vorher';
      const code = await K.uebergabeKodieren(s);
      const neu = await K.uebergabeLesen(code);
      return [neu.hinweise, s.hinweise, K.qr(location.href + '#uebergabe=' + code) !== null];
    });
    assert.deepEqual(r[0], r[1]);
    assert.ok(r[2], 'QR-Code entsteht auch mit 12 Hinweisen');
  });
  await ctx.close();
}

console.log('Speicher: Original nur lesen');
{
  const altStand = JSON.stringify({ titel: 'Klassenarbeit', ansicht: 'uhr', pause: T0 - MIN, wc: null, opt: { ruhig: true, wc: true },
    hinweise: ['Name und Datum auf jedes Blatt', 'Handys aus'],
    kurse: [{ id: 'a', name: '9b Spanisch', beginn: T0, dauer: 45, verl: [10], plus: 0, vplus: 0, zu: false }] });
  const { ctx, page } = await neueSeite({ zeit: T0, alt: altStand });
  await page.goto(URL_UHR);

  await test('Übernimmt Titel, Kurse, Einstellungen und Hinweise; startet in der Einrichtung', async () => {
    assert.equal(await page.inputValue('#f-titel'), 'Klassenarbeit');
    assert.equal(await page.inputValue('#k-name-0'), '9b Spanisch');
    assert.equal(await page.inputValue('#hw-text-1'), 'Handys aus');
    assert.equal(await page.isChecked('#hw-uhr-0'), true);
    assert.equal(await page.inputValue('#hw-gruppe-0'), 'waehrend');
    const neu = await page.evaluate(k => JSON.parse(localStorage.getItem(k)), NEU);
    assert.equal(neu.opt.ruhig, true);
    assert.equal(neu.pause, null);
    assert.equal(neu.ansicht, 'einrichten');
  });
  await test('Alter Schlüssel bleibt Byte für Byte gleich, auch nach Änderungen und Uhrstart', async () => {
    await page.fill('#f-titel', 'Klausur');
    await page.click('#vorbereitung');
    await page.click('#klausur-starten');
    await page.clock.runFor(2000);
    assert.equal(await page.evaluate(k => localStorage.getItem(k), ALT), altStand);
  });
  await test('Danach gilt nur noch der eigene Schlüssel', async () => {
    await page.reload();
    await page.clock.runFor(500);
    assert.equal(await page.locator('.uhr').count(), 1);
    assert.equal(await page.locator('.uhr-kopf h1').innerText(), 'Klausur');
  });
  await ctx.close();
}

console.log('Ablauf: Einrichten → Vorbereitung → Uhr');
{
  const { ctx, page } = await neueSeite({ zeit: T0 });
  await page.goto(URL_UHR);

  await test('Einrichten: Listeneditor mit Standardhinweisen, Zähler und Grenze', async () => {
    assert.equal(await page.locator('.hw').count(), 12);
    await assertText(page.locator('#hw-status'), '12 von 12 Hinweisen · 4 von 6 in der Uhr');
    assert.equal(await page.locator('text=+ Hinweis').isDisabled(), true);
    await assertText(page.locator('#hw-zahl-0'), '51/90');
    await page.fill('#hw-text-0', 'x'.repeat(85));
    await assertText(page.locator('#hw-zahl-0'), '85/90');
    assert.ok(await page.locator('#hw-zahl-0').evaluate(n => n.classList.contains('voll')));
    await page.fill('#hw-text-0', 'y'.repeat(100));
    assert.equal((await page.inputValue('#hw-text-0')).length, 90, 'maxlength 90');
    await page.check('#hw-uhr-0');
    await page.check('#hw-uhr-1');
    await assertText(page.locator('#hw-status'), '6 von 6 in der Uhr');
    assert.equal(await page.isDisabled('#hw-uhr-2'), true);
    assert.equal(await page.isDisabled('#hw-uhr-0'), false);
    await page.uncheck('#hw-uhr-1');
    assert.equal(await page.isDisabled('#hw-uhr-2'), false);
    await assertText(page.locator('.datenschutz'), 'Bitte keine Namen von Schülerinnen und Schülern eintragen, auch nicht in Hinweise.');
  });

  await test('Entfernen, + Hinweis, Gruppe wechseln', async () => {
    await page.getByRole('button', { name: 'Hinweis 12 entfernen' }).click();
    assert.equal(await page.locator('.hw').count(), 11);
    await page.getByRole('button', { name: '+ Hinweis' }).click();
    assert.equal(await page.evaluate(() => document.activeElement.id), 'hw-text-11');
    await page.keyboard.type('Neuer Hinweis');
    await page.selectOption('#hw-gruppe-11', 'vorher');
    const h = await page.evaluate(k => JSON.parse(localStorage.getItem(k)).hinweise[11], NEU);
    assert.deepEqual(h, { text: 'Neuer Hinweis', gruppe: 'vorher', uhr: false });
  });

  await test('Standardhinweise laden: eigener Dialog, Abbrechen ändert nichts', async () => {
    await page.getByRole('button', { name: 'Standardhinweise laden' }).click();
    await page.locator('dialog[open]').getByRole('button', { name: 'Abbrechen' }).click();
    assert.equal(await page.inputValue('#hw-text-11'), 'Neuer Hinweis');
    await page.getByRole('button', { name: 'Standardhinweise laden' }).click();
    await page.locator('dialog[open]').getByRole('button', { name: 'Laden' }).click();
    assert.equal(await page.inputValue('#hw-text-0'), 'Fit und gesund? Dann kann es losgehen. Viel Erfolg!');
    await assertText(page.locator('#hw-status'), '4 von 6 in der Uhr');
  });

  let beginnVorher;
  await test('Vorbereitung: Kopf ohne Kursdaten, zwei Spalten, Beginnzeile bei gleichem Beginn', async () => {
    await page.fill('#k-name-0', 'Q1 Erdkunde GK');
    await page.fill('#k-beginn-0', '10:15'); await page.locator('#k-beginn-0').dispatchEvent('change');
    beginnVorher = await page.evaluate(k => JSON.parse(localStorage.getItem(k)).kurse[0].beginn, NEU);
    await page.click('#vorbereitung');
    assert.equal(await page.locator('.vb-spalte').count(), 2);
    await assertText(page.locator('.vb-spalte.vorher h2'), 'Vor dem Start');
    await assertText(page.locator('.vb-spalte.waehrend h2'), 'Während der Arbeit');
    assert.equal(await page.locator('.vb-spalte.vorher li').count(), 7);
    assert.equal(await page.locator('.vb-spalte.waehrend li').count(), 5);
    const kopf = await page.locator('.vb-kopf').innerText();
    assert.ok(!kopf.includes('Q1 Erdkunde'), 'kein Kursname im Kopf');
    assert.ok(!/Abgabe/.test(await page.locator('.vb').innerText()), 'keine Abgabezeit');
    await assertText(page.locator('.vb-kopf__beginn'), 'Beginn 10:15 Uhr');
    await assertText(page.locator('.vb-kopf .uhrzeit'), '10:00');
  });

  await test('Vorbereitung bleibt nach dem Neuladen; Taste P wirkt dort nicht', async () => {
    await page.reload();
    assert.equal(await page.locator('.vb').count(), 1);
    await page.keyboard.press('p');
    assert.equal(await page.evaluate(k => JSON.parse(localStorage.getItem(k)).pause, NEU), null);
  });

  await test('„Klausur starten“ ändert den Beginn nicht; Uhr zeigt nur Hinweise mit „In der Uhr“', async () => {
    await page.click('#klausur-starten');
    await page.clock.runFor(1000);
    assert.equal(await page.evaluate(k => JSON.parse(localStorage.getItem(k)).kurse[0].beginn, NEU), beginnVorher);
    await assertText(page.locator('.uhr-karte .k-zeit'), '10:15');
    const li = await page.locator('.hinweise li').allInnerTexts();
    assert.equal(li.length, 4);
    assert.ok(li[0].startsWith('In die Lücken'));
    assert.ok(li[3].startsWith('Fragen?'));
  });

  await test('Uhr → ← Vorbereitung → Klausur starten, Neuladen in der Uhr', async () => {
    await page.getByRole('button', { name: '← Vorbereitung' }).click();
    assert.equal(await page.locator('.vb').count(), 1);
    await page.click('#klausur-starten');
    await page.reload();
    await page.clock.runFor(500);
    assert.equal(await page.locator('.uhr').count(), 1);
  });

  await test('Zweiter Kurs mit anderem Beginn: keine Beginnzeile; ← Einrichten', async () => {
    await page.getByRole('button', { name: '← Einrichten' }).click();
    await page.getByRole('button', { name: '+ Weiterer Kurs im Raum' }).click();
    await page.fill('#k-beginn-1', '10:30'); await page.locator('#k-beginn-1').dispatchEvent('change');
    await page.click('#vorbereitung');
    assert.equal(await page.locator('.vb-kopf__beginn').count(), 0);
    await page.getByRole('button', { name: '← Einrichten' }).click();
    assert.equal(await page.locator('.einrichten').count(), 1);
    await page.reload();
    assert.equal(await page.locator('.einrichten').count(), 1);
  });

  await test('Nur eine Gruppe: eine Spalte über die volle Breite', async () => {
    for (let i = 0; i < 7; i++) await page.getByRole('button', { name: 'Hinweis 1 entfernen' }).click();
    await page.click('#vorbereitung');
    assert.equal(await page.locator('.vb-spalte').count(), 1);
    const [b, w] = await page.evaluate(() => [document.querySelector('.vb-spalte').getBoundingClientRect().width, document.querySelector('.vb-inhalt').clientWidth]);
    assert.ok(Math.abs(b - w) < 2, b + ' vs ' + w);
  });
  await ctx.close();
}

console.log('Tageswechsel');
{
  const sp = { titel: 'Klausur', ansicht: 'vorbereitung', opt: {}, hinweise: ['A'],
    kurse: [{ id: 'a', name: '', beginn: T0 - 24 * 60 * MIN, dauer: 90, verl: [], plus: 0, vplus: 0 }] };
  const { ctx, page } = await neueSeite({ zeit: T0, speicher: sp });
  await page.goto(URL_UHR);
  await test('Vorbereitung vom Vortag → Einrichten, Beginn heute', async () => {
    assert.equal(await page.locator('.einrichten').count(), 1);
    const k = await page.evaluate(k => JSON.parse(localStorage.getItem(k)).kurse[0].beginn, NEU);
    assert.equal(new Date(k).toDateString(), new Date(T0).toDateString());
  });
  await ctx.close();
}

console.log('Kein Scrollen in der Vorbereitung');
const zwoelfLang = Array.from({ length: 12 }, (_, i) => ({ text: lang(i + 1), gruppe: i < 6 ? 'vorher' : 'waehrend', uhr: i >= 8 }));
const einseitig = Array.from({ length: 12 }, (_, i) => ({ text: lang(i + 1), gruppe: i < 10 ? 'vorher' : 'waehrend', uhr: false }));
for (const vp of [{ width: 1920, height: 1080 }, { width: 1280, height: 720 }, { width: 1024, height: 768 }]) {
  for (const [name, liste] of [['6/6', zwoelfLang], ['10/2', einseitig]]) {
    const sp = { titel: 'Lernstandserhebung', ansicht: 'vorbereitung', opt: {}, hinweise: liste,
      kurse: [{ id: 'a', name: '', beginn: T0, dauer: 90, verl: [], plus: 0, vplus: 0 }] };
    const { ctx, page } = await neueSeite({ zeit: T0, speicher: sp, viewport: vp });
    await page.goto(URL_UHR);
    await page.evaluate(() => document.fonts.ready);
    await test(`${vp.width}×${vp.height}, 12 × 90 Zeichen (${name}): alles sichtbar, lesbare Größe`, async () => {
      const r = await page.evaluate(() => {
        const box = document.querySelector('.vb-inhalt').getBoundingClientRect();
        const leiste = document.querySelector('.leiste').getBoundingClientRect();
        const li = [...document.querySelectorAll('.vb-spalte li')];
        return {
          seite: document.documentElement.scrollHeight - innerHeight,
          unten: Math.max(...li.map(l => l.getBoundingClientRect().bottom)), box: box.bottom, leiste: leiste.bottom,
          px: parseFloat(getComputedStyle(li[0]).fontSize), n: li.length
        };
      });
      assert.equal(r.n, 12);
      assert.ok(r.seite <= 0, 'Seite scrollt um ' + r.seite + ' px');
      assert.ok(r.unten <= r.box + 1, 'Text abgeschnitten: ' + r.unten + ' > ' + r.box);
      assert.ok(r.leiste <= vp.height, 'Leiste außerhalb');
      assert.ok(r.px >= (vp.width >= 1900 ? 24 : 17), 'Schrift zu klein: ' + r.px + ' px');
      console.log('    Schriftgröße ' + r.px.toFixed(1) + ' px');
    });
    await ctx.close();
  }
}

for (const vp of [{ width: 1920, height: 1080 }, { width: 1280, height: 720 }]) {
  const sp = { titel: 'Klausur', ansicht: 'vorbereitung', opt: {}, kurse: [{ id: 'a', name: '', beginn: T0, dauer: 90, verl: [], plus: 0, vplus: 0 }] };
  const { ctx, page } = await neueSeite({ zeit: T0, speicher: sp, viewport: vp });
  await page.goto(URL_UHR);
  await page.evaluate(() => document.fonts.ready);
  await test(`${vp.width}×${vp.height}, Standardhinweise: kein Scrollen, große Schrift`, async () => {
    const r = await page.evaluate(() => [document.documentElement.scrollHeight - innerHeight,
      parseFloat(getComputedStyle(document.querySelector('.vb-spalte li')).fontSize),
      parseFloat(getComputedStyle(document.querySelector('.vb-spalte li')).fontSize) > 0]);
    assert.ok(r[0] <= 0, 'scrollt');
    assert.ok(r[1] >= (vp.width >= 1900 ? 30 : 20), 'Schrift ' + r[1]);
    console.log('    Schriftgröße ' + r[1].toFixed(1) + ' px');
  });
  await ctx.close();
}

if (BILDER) {
  console.log('Bildschirmfotos');
  fs.mkdirSync(bildOrdner, { recursive: true });
  const std = await (async () => { const { ctx, page } = await neueSeite(); await page.goto(URL_UHR); const h = await page.evaluate(() => window.KlausurUhr.standardHinweise()); await ctx.close(); return h; })();
  const vier = [
    { id: 'a', name: 'Q1 Erdkunde GK', beginn: T0 - 20 * MIN, dauer: 135, verl: [20], plus: 0, vplus: 0 },
    { id: 'b', name: 'Q2 Erdkunde LK', beginn: T0 - 60 * MIN, dauer: 225, verl: [], plus: 0, vplus: 0 },
    { id: 'c', name: '9b Spanisch', beginn: T0 - 41 * MIN, dauer: 45, verl: [], plus: 0, vplus: 0 },
    { id: 'd', name: 'EF Spanisch', beginn: T0 + 10 * MIN, dauer: 90, verl: [15], plus: 0, vplus: 0 }];
  const eins = [{ id: 'a', name: '', beginn: T0 + 5 * MIN, dauer: 90, verl: [15], plus: 0, vplus: 0 }];
  for (const [vpName, vp] of [['1920x1080', { width: 1920, height: 1080 }], ['1280x720', { width: 1280, height: 720 }], ['390', { width: 390, height: 844 }]]) {
    for (const [kName, kurse] of [['1-kurs', eins], ['4-kurse', vier]]) {
      for (const thema of ['light', 'dark']) {
        for (const ansicht of ['vorbereitung', 'uhr']) {
          const sp = { titel: kurse.length > 1 ? 'Klausur' : 'Klassenarbeit 9b', ansicht, opt: {}, hinweise: std, kurse };
          const { ctx, page } = await neueSeite({ zeit: T0, viewport: vp, speicher: sp, thema });
          await page.goto(URL_UHR);
          await page.clock.runFor(1500);
          await page.screenshot({ path: path.join(bildOrdner, `${ansicht}-${vpName}-${kName}-${thema === 'dark' ? 'dunkel' : 'hell'}.png`), fullPage: true });
          await ctx.close();
        }
      }
    }
  }
  for (const [name, vp] of [['einrichten-1280', { width: 1280, height: 720 }], ['einrichten-390', { width: 390, height: 844 }]]) {
    const { ctx, page } = await neueSeite({ zeit: T0, viewport: vp });
    await page.goto(URL_UHR);
    await page.locator('#h-hinweise').scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(bildOrdner, name + '-hinweise.png') });
    await ctx.close();
  }
}

await test('Keine Fehler in der Browser-Konsole', async () => { assert.deepEqual(fehlerImBrowser, []); });
await browser.close();
console.log(`\n${ok} bestanden, ${fehl} fehlgeschlagen`);
process.exit(fehl ? 1 : 0);
