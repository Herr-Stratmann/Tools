// Tests für die Klausur-Uhr: Zeitlogik, Warnungen, Pause, Neuladen.
// Aufruf: node tests/klausur-uhr.test.mjs   (Screenshots mit --bilder)
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const { chromium } = createRequire(import.meta.url)('playwright');
const wurzel = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const URL_UHR = pathToFileURL(path.join(wurzel, 'klausur-uhr/index.html')).href;
const URL_START = pathToFileURL(path.join(wurzel, 'index.html')).href;
const BILDER = process.argv.includes('--bilder');
const bildOrdner = path.join(wurzel, 'tests/bilder');
const MIN = 60000;

let ok = 0, fehl = 0;
async function test(name, fn) {
  try { await fn(); ok++; console.log('  ✓ ' + name); }
  catch (e) { fehl++; console.log('  ✗ ' + name + '\n    ' + (e.stack || e).toString().split('\n').slice(0, 4).join('\n    ')); }
}

const browser = await chromium.launch();
const fehlerImBrowser = [];

async function neueSeite(opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1280, height: 720 }, deviceScaleFactor: 1, locale: 'de-DE', timezoneId: 'Europe/Berlin' });
  const page = await ctx.newPage();
  page.on('pageerror', e => fehlerImBrowser.push(e.message));
  page.on('console', m => { if (m.type() === 'error') fehlerImBrowser.push(m.text()); });
  if (opts.zeit) await page.clock.install({ time: opts.zeit });
  if (opts.speicher) await page.addInitScript(s => { if (!sessionStorage.getItem('init')) { localStorage.setItem('klausuruhr', s); sessionStorage.setItem('init', '1'); } }, JSON.stringify(opts.speicher));
  return { ctx, page };
}

// 12.12.2026, 10:00 Uhr Berliner Zeit
const T0 = new Date('2026-12-12T10:00:00+01:00').getTime();

console.log('Zeitlogik');
{
  const { ctx, page } = await neueSeite({ zeit: T0 });
  await page.goto(URL_UHR);
  const KU = (fn, ...a) => page.evaluate(([f, a]) => { const K = window.KlausurUhr; return new Function('K', 'a', 'return (' + f + ')(K, ...a)')(K, a); }, [fn.toString(), a]);

  await test('Formeln: Ende, Verlängerungsende, letztes Ende', async () => {
    const r = await KU((K, t) => {
      const k = { id: 'a', beginn: t, dauer: 90, verl: [10, 30], plus: 2 * K.MIN, vplus: 1 * K.MIN };
      return [K.ende(k) - t, K.verlEnde(k, 10) - t, K.letztesEnde(k) - t];
    }, T0);
    assert.deepEqual(r, [92 * MIN, 103 * MIN, 123 * MIN]);
  });

  await test('Restzeit-Text', async () => {
    const r = await KU(K => [
      K.restText(169 * K.MIN, false), K.restText(49 * K.MIN + 1, false), K.restText(2 * K.MIN, false),
      K.restText(119999, false), K.restText(61000, false), K.restText(3725000, true), K.restText(0, false), K.restText(60 * K.MIN, false)
    ]);
    assert.deepEqual(r, ['2 h 49 min', '50 min', '2 min', '2:00', '1:01', '1:02:05', '0:00', '1 h']);
  });

  await test('Kartenzustände', async () => {
    const r = await KU((K, t) => {
      const k = { id: 'a', beginn: t, dauer: 60, verl: [15], plus: 0, vplus: 0 };
      return [t - 1, t + 30 * K.MIN, t + 50 * K.MIN, t + 56 * K.MIN, t + 61 * K.MIN, t + 76 * K.MIN].map(x => K.zustand(k, x).art);
    }, T0);
    assert.deepEqual(r, ['wartet', 'laeuft', 'knapp', 'letzte', 'verl', 'um']);
  });

  await test('Pause: aufrunden, plus bzw. vplus, noch nicht begonnene unberührt', async () => {
    const r = await KU((K, t) => {
      const S = { pause: t + 30 * K.MIN, kurse: [
        { id: 'a', beginn: t, dauer: 60, verl: [], plus: 0, vplus: 0 },                  // läuft regulär
        { id: 'b', beginn: t - 30 * K.MIN, dauer: 45, verl: [20], plus: 0, vplus: 0 },   // nur noch Verlängerung
        { id: 'c', beginn: t + 40 * K.MIN, dauer: 45, verl: [], plus: 0, vplus: 0 },     // noch nicht begonnen
        { id: 'd', beginn: t - 90 * K.MIN, dauer: 45, verl: [], plus: 0, vplus: 0 }      // schon vorbei
      ] };
      const d = K.pauseBeenden(S, t + 30 * K.MIN + 61000);
      return [d, S.pause, S.kurse.map(k => [k.plus, k.vplus])];
    }, T0);
    assert.deepEqual(r, [2 * MIN, null, [[2 * MIN, 0], [0, 2 * MIN], [0, 0], [0, 0]]]);
  });

  await test('Pause unter einer Minute zählt als 1 min', async () => {
    const r = await KU((K, t) => { const S = { pause: t, kurse: [{ id: 'a', beginn: t - K.MIN, dauer: 60, verl: [], plus: 0, vplus: 0 }] }; return K.pauseBeenden(S, t + 5000); }, T0);
    assert.equal(r, MIN);
  });

  await test('Zeit anpassen: verweigert, wenn Ende vor Beginn', async () => {
    const r = await KU((K, t) => {
      const k = { id: 'a', beginn: t, dauer: 5, verl: [], plus: 0, vplus: 0 };
      return [K.anpassen(k, -1), k.plus / K.MIN, K.anpassen(k, -5), k.plus / K.MIN, K.anpassen(k, 10), k.plus / K.MIN];
    }, T0);
    assert.deepEqual(r, [true, -1, false, -1, true, 9]);
  });

  await test('Tageswechsel legt alles auf heute und setzt zurück', async () => {
    const r = await KU((K, t) => {
      const S = K.standard(); S.ansicht = 'uhr'; S.pause = t - 86400000; S.wc = t - 86400000;
      S.kurse[0].beginn = t - 86400000 + 30 * K.MIN; S.kurse[0].plus = 5 * K.MIN;
      const w = K.tageswechsel(S, t);
      return [w, S.kurse[0].beginn - t, S.kurse[0].plus, S.pause, S.wc, S.ansicht, K.tageswechsel(S, t)];
    }, T0);
    assert.deepEqual(r, [true, 30 * MIN, 0, null, null, 'einrichten', false]);
  });

  await test('Prüfen begrenzt Werte und setzt Standards', async () => {
    const r = await KU(K => {
      const s = K.pruefen({ titel: 'x'.repeat(80), kurse: [{ dauer: 9999, verl: [0, 500, 20, 30, 40], plus: 'a' }, null, {}, {}, {}, {}, {}],
        hinweise: ['  a  ', '', 3, 'b'.repeat(200)], opt: { sek: 1, warn: false } });
      return [s.titel.length, s.kurse.length, s.kurse[0].dauer, s.kurse[0].verl, s.kurse[0].plus, s.hinweise.map(h => h.length), s.opt];
    });
    assert.deepEqual(r, [40, 6, 600, [1, 300, 20], 0, [1, 90], { sek: false, warn: false, ton: false, wc: true }]);
    const leer = await KU(K => K.pruefen(null).opt.wc);
    assert.equal(leer, true);
  });

  await test('Warnungen: 30, 10, 5, 0 genau einmal, Verlängerung erst nach regulärem Ende', async () => {
    const r = await KU((K, t) => {
      const k = { id: 'a', beginn: t, dauer: 60, verl: [15], plus: 0, vplus: 0 };
      const g = K.vorbelegen([k], t);
      const log = [];
      for (let x = t; x <= t + 80 * K.MIN; x += 15000) {
        K.faellige([k], x, g).forEach(m => log.push(Math.round((x - t) / K.MIN) + ':' + K.meldungsText(m, 'Q1')));
      }
      return log;
    }, T0);
    assert.deepEqual(r, [
      '30:Q1: noch 30 Minuten',
      '50:Q1: noch 10 Minuten',
      '55:Q1: noch 5 Minuten',
      '60:Q1: Die reguläre Zeit ist um. Die Zeitverlängerung läuft weiter.',
      '65:Q1, Zeitverlängerung +15 min: noch 10 Minuten',
      '70:Q1, Zeitverlängerung +15 min: noch 5 Minuten',
      '75:Q1, Zeitverlängerung +15 min: Die Zeit ist um. Bitte abgeben.'
    ]);
  });

  await test('Warnungen: Vorbelegen verhindert nachträgliches Auslösen, verspätete nur jüngste', async () => {
    const r = await KU((K, t) => {
      const k = { id: 'a', beginn: t, dauer: 60, verl: [], plus: 0, vplus: 0 };
      const g1 = K.vorbelegen([k], t + 52 * K.MIN);
      const a = K.faellige([k], t + 52 * K.MIN, g1).length;
      const g2 = K.vorbelegen([k], t);
      const b = K.faellige([k], t + 56 * K.MIN, g2).map(m => m.s); // Tab schlief: 30, 10, 5 fällig → nur 5
      const c = K.faellige([k], t + 56 * K.MIN, g2).length;
      const kurz = { id: 'b', beginn: t, dauer: 20, verl: [], plus: 0, vplus: 0 };
      const d = K.faellige([kurz], t + 1000, K.vorbelegen([kurz], t)).length; // keine „noch 30“ bei 20-min-Test
      return [a, b, c, d];
    }, T0);
    assert.deepEqual(r, [0, [5], 0, 0]);
  });
  await ctx.close();
}

console.log('Oberfläche mit simulierter Uhr');
{
  const { ctx, page } = await neueSeite({ zeit: T0 });
  await page.goto(URL_UHR);

  await test('Einrichten: Kurs anlegen, Vorschau stimmt', async () => {
    await page.fill('#f-titel', 'Klausur');
    await page.fill('#k-name-0', 'Q1 Erdkunde GK');
    await page.fill('#k-beginn-0', '10:00'); await page.locator('#k-beginn-0').dispatchEvent('change');
    await page.getByRole('button', { name: '90 min' }).first().click();
    await page.getByRole('button', { name: '+ Zeitverlängerung' }).click();
    const v = page.locator('.verl-feld input').first();
    await v.fill('20'); await v.dispatchEvent('change');
    await assertText(page.locator('.kurs__vorschau'), 'Abgabe 11:30 Uhr · mit Zeitverlängerung (+20 min) 11:50 Uhr');
    await page.getByRole('button', { name: '+ Weiterer Kurs im Raum' }).click();
    await page.fill('#k-name-1', 'Q2 Erdkunde LK');
    await page.getByRole('button', { name: '135 min' }).nth(1).click();
  });

  await test('Uhr starten: Karten zeigen Abgabe und Restzeit', async () => {
    await page.click('#starten');
    await page.clock.runFor(1000);
    const karten = page.locator('.uhr-karte');
    assert.equal(await karten.count(), 2);
    await assertText(karten.nth(0).locator('.k-abgabe'), 'Abgabe 11:30 Uhr');
    await assertText(karten.nth(0).locator('.k-zeit'), '1 h 30 min');
    await assertText(karten.nth(1).locator('.k-zeit'), '2 h 15 min');
    await assertText(karten.nth(0).locator('.verl'), 'Zeitverlängerung +20 min');
    assert.match(await page.locator('.uhrzeit').innerText(), /10:00\s*Uhr/);
    assert.ok(!/null|undefined|NaN/.test(await page.locator('.uhr').innerText()), 'kein null/undefined/NaN in der Anzeige');
    if (BILDER) await bild(page, 'uhr-1280x720-laeuft');
  });

  await test('10-Minuten-Warnung erscheint und verschwindet nach 12 s', async () => {
    await page.clock.runFor(80 * MIN);
    await assertText(page.locator('#ansage'), 'Q1 Erdkunde GK: noch 10 Minuten');
    assert.ok(await page.locator('.uhr-karte').nth(0).evaluate(n => n.classList.contains('knapp')));
    if (BILDER) await bild(page, 'uhr-1280x720-warnung');
    await page.clock.runFor(13000);
    assert.equal(await page.locator('#ansage').isHidden(), true);
  });

  await test('Pause per Taste P: Zeit steht, danach +2 min', async () => {
    const vorher = await page.locator('.uhr-karte').nth(0).locator('.k-zeit').innerText();
    await page.keyboard.press('p');
    await assertText(page.locator('.pause-banner'), 'Unterbrochen seit');
    await page.clock.runFor(90000);
    assert.equal(await page.locator('.uhr-karte').nth(0).locator('.k-zeit').innerText(), vorher);
    if (BILDER) await bild(page, 'uhr-1280x720-pause');
    await page.keyboard.press('p');
    await page.clock.runFor(500);
    assert.equal(await page.locator('.pause-banner').isHidden(), true);
    await assertText(page.locator('.uhr-karte').nth(0).locator('.k-anpass'), 'Zeit angepasst: +2 min');
    await assertText(page.locator('.uhr-karte').nth(0).locator('.k-abgabe'), 'Abgabe 11:32 Uhr');
  });

  await test('Zeit anpassen: +5 min, Zurücksetzen', async () => {
    await page.getByRole('button', { name: 'Zeit anpassen' }).click();
    await page.getByRole('button', { name: '+5 min' }).click();
    await assertText(page.locator('.anpassen__stand'), 'Abgabe 11:37 Uhr (+7 min)');
    await page.getByRole('button', { name: 'Zurücksetzen' }).click();
    await assertText(page.locator('.anpassen__stand'), 'Abgabe 11:30 Uhr');
    await page.getByRole('button', { name: '+1 min' }).click();
    await page.getByRole('button', { name: 'Fertig' }).click();
    await assertText(page.locator('.uhr-karte').nth(0).locator('.k-abgabe'), 'Abgabe 11:31 Uhr');
  });

  await test('WC per Taste W', async () => {
    await page.keyboard.press('w');
    await page.clock.runFor(300);
    await assertText(page.locator('.wc'), 'WC besetzt seit');
    await page.keyboard.press('w');
    await page.clock.runFor(300);
    await assertText(page.locator('.wc'), 'WC frei');
  });

  await test('Reguläre Zeit um, Verlängerung läuft', async () => {
    await page.clock.runFor(12 * MIN);
    const k = page.locator('.uhr-karte').nth(0);
    assert.ok(await k.evaluate(n => n.classList.contains('mit-verl')));
    await assertText(k.locator('.k-zeit'), 'Reguläre Zeit ist um.');
    assert.ok(await k.locator('.verl').evaluate(n => n.classList.contains('aktiv')));
    if (BILDER) await bild(page, 'uhr-1280x720-verlaengerung');
  });

  await test('Neuladen: Uhr läuft weiter, keine alten Warnungen', async () => {
    await page.reload();
    await page.clock.runFor(1000);
    assert.equal(await page.locator('.uhr-karte').count(), 2);
    assert.equal(await page.locator('#ansage').isHidden(), true);
  });

  await test('Zurück zur Einrichtung und Alles zurücksetzen mit eigenem Dialog', async () => {
    await page.getByRole('button', { name: '← Einrichten' }).click();
    await page.getByRole('button', { name: 'Alles zurücksetzen' }).click();
    await page.locator('dialog').getByRole('button', { name: 'Zurücksetzen' }).click();
    assert.equal(await page.locator('.kurs').count(), 1);
    assert.equal(await page.inputValue('#k-name-0'), '');
  });
  await ctx.close();
}

console.log('Tageswechsel beim Laden');
{
  const gestern = T0 - 86400000;
  const { ctx, page } = await neueSeite({ zeit: T0, speicher: {
    titel: 'Klausur', ansicht: 'uhr', pause: gestern + 5 * MIN, wc: null, hinweise: [], opt: {},
    kurse: [{ id: 'x', name: '', beginn: gestern + 15 * MIN, dauer: 90, verl: [], plus: 3 * MIN, vplus: 0 }] } });
  await page.goto(URL_UHR);
  await test('Gestern gespeicherter Stand landet in der Einrichtung, heute 10:15', async () => {
    assert.equal(await page.locator('.einrichten').count(), 1);
    assert.equal(await page.inputValue('#k-beginn-0'), '10:15');
    const s = await page.evaluate(() => window.KlausurUhr.zustandLesen());
    assert.deepEqual([s.pause, s.kurse[0].plus, s.ansicht], [null, 0, 'einrichten']);
  });
  await ctx.close();
}

if (BILDER) {
  console.log('Bildschirmfotos');
  fs.mkdirSync(bildOrdner, { recursive: true });
  const viele = {
    titel: 'Klausur', ansicht: 'uhr', pause: null, wc: null, opt: { wc: true },
    hinweise: ['Name und Datum auf jedes Blatt', 'Handys aus und in die Tasche', 'Nur die zugelassenen Hilfsmittel auf dem Tisch'],
    kurse: [
      { id: 'a', name: 'Q1 Erdkunde GK', beginn: T0 - 20 * MIN, dauer: 135, verl: [20], plus: 0, vplus: 0 },
      { id: 'b', name: 'Q2 Erdkunde LK', beginn: T0 - 60 * MIN, dauer: 225, verl: [], plus: 0, vplus: 0 },
      { id: 'c', name: '9b Spanisch', beginn: T0 - 41 * MIN, dauer: 45, verl: [], plus: 0, vplus: 0 },
      { id: 'd', name: 'EF Spanisch', beginn: T0 + 10 * MIN, dauer: 90, verl: [15], plus: 0, vplus: 0 }
    ] };
  const eins = { ...viele, kurse: [{ id: 'a', name: '', beginn: T0 - 37 * MIN, dauer: 90, verl: [15], plus: 0, vplus: 0 }], titel: 'Klassenarbeit 9b' };
  for (const [name, vp, sp, thema] of [
    ['uhr-1920x1080-vier-kurse', { width: 1920, height: 1080 }, viele],
    ['uhr-1920x1080-ein-kurs', { width: 1920, height: 1080 }, eins],
    ['uhr-1920x1080-ein-kurs-dunkel', { width: 1920, height: 1080 }, eins, 'dark'],
    ['uhr-1280x720-vier-kurse', { width: 1280, height: 720 }, viele],
    ['uhr-390-vier-kurse', { width: 390, height: 844 }, viele],
  ]) {
    const { ctx, page } = await neueSeite({ zeit: T0, viewport: vp, speicher: sp });
    if (thema) await page.addInitScript(t => localStorage.setItem('tools-thema', t), thema);
    await page.goto(URL_UHR);
    await page.clock.runFor(1500);
    await bild(page, name, true);
    await ctx.close();
  }
  for (const [name, vp] of [['einrichten-1280', { width: 1280, height: 720 }], ['einrichten-390', { width: 390, height: 844 }]]) {
    const { ctx, page } = await neueSeite({ zeit: T0, viewport: vp });
    await page.goto(URL_UHR);
    await bild(page, name, true);
    await ctx.close();
  }
  for (const [name, vp] of [['start-1280', { width: 1280, height: 720 }], ['start-1920', { width: 1920, height: 1080 }], ['start-390', { width: 390, height: 844 }]]) {
    const { ctx, page } = await neueSeite({ viewport: vp });
    await page.goto(URL_START);
    await bild(page, name, true);
    await ctx.close();
  }
}

await test('Keine Fehler in der Browser-Konsole', async () => { assert.deepEqual(fehlerImBrowser, []); });

await browser.close();
console.log(`\n${ok} bestanden, ${fehl} fehlgeschlagen`);
process.exit(fehl ? 1 : 0);

async function assertText(loc, erwartet) {
  const t = (await loc.first().innerText()).replace(/\s+/g, ' ').trim();
  assert.ok(t.includes(erwartet), `erwartet „${erwartet}“, gefunden „${t}“`);
}
async function bild(page, name, ganz = false) {
  fs.mkdirSync(bildOrdner, { recursive: true });
  await page.screenshot({ path: path.join(bildOrdner, name + '.png'), fullPage: ganz });
}
