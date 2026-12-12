// Tests für die Klausur-Uhr: Zeitlogik, Warnungen, Pause, Neuladen.
// Aufruf: node tests/klausur-uhr.test.mjs   (Screenshots mit --bilder)
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const { chromium } = createRequire(import.meta.url)('playwright');
const jsqrPfad = (() => { try { return createRequire(import.meta.url).resolve('jsqr'); } catch { return null; } })();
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
    assert.deepEqual(r, [40, 6, 600, [1, 300, 20], 0, [1, 90], { sek: false, warn: false, ton: false, wc: false, ruhig: false }]);
    const leer = await KU(K => K.pruefen(null).opt.wc);
    assert.equal(leer, false);
    assert.equal(await KU(K => K.pruefen({ opt: { wc: true } }).opt.wc), true);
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

  await test('WC-Anzeige ist zunächst aus und lässt sich einschalten', async () => {
    const wc = page.getByLabel('WC-Anzeige (frei / besetzt)');
    assert.equal(await wc.isChecked(), false);
    await wc.check();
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
    const farben = await page.locator('.wc').evaluate(n => { const c = getComputedStyle(n); return [c.backgroundColor, c.color]; });
    assert.deepEqual(farben, ['rgb(0, 107, 153)', 'rgb(255, 255, 255)'], 'besetzt: weiße Schrift auf CJD-Blau');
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

console.log('Mathe: hilfsmittelfreier Teil, +10 min, Abgabezeit');
{
  const { ctx, page } = await neueSeite({ zeit: T0 });
  await page.goto(URL_UHR);
  const KU = (fn, ...a) => page.evaluate(([f, a]) => { const K = window.KlausurUhr; return new Function('K', 'a', 'return (' + f + ')(K, ...a)')(K, a); }, [fn.toString(), a]);
  const kurs = (x = {}) => ({ id: 'm', name: 'Q2 Mathe', beginn: T0, dauer: 255, org: false, hmf: 0, verl: [], plus: 0, vplus: 0, hplus: 0, ...x });

  await test('+10 min verlängert die Schreibzeit nur um 5 min', async () => {
    const r = await KU((K, k) => [K.ende(k) - k.beginn, K.grundEnde(k) - k.beginn], kurs({ dauer: 90, org: true }));
    assert.deepEqual(r, [95 * MIN, 95 * MIN]);
  });

  await test('Abgabezeit statt Dauer, mit und ohne +10 min', async () => {
    const r = await KU((K, k, t) => [
      K.dauerAusAbgabe(k, t + 135 * K.MIN), K.dauerAusAbgabe({ ...k, org: true }, t + 135 * K.MIN),
      K.dauerAusAbgabe(k, t + 2 * K.MIN), K.hmfAusAbgabe(k, t + 70 * K.MIN), K.hmfAusAbgabe(k, t + 252 * K.MIN)
    ], kurs(), T0);
    assert.deepEqual(r, [135, 130, null, 70, null]);
  });

  await test('Zustände mit hilfsmittelfreiem Teil', async () => {
    const r = await KU((K, k, t) => [10, 61, 66, 71, 200].map(m => { const z = K.zustand(k, t + m * K.MIN); return z.phase + ':' + z.art + ':' + Math.round(z.rest / K.MIN); }), kurs({ hmf: 70 }), T0);
    assert.deepEqual(r, ['hmf:laeuft:60', 'hmf:knapp:9', 'hmf:letzte:4', 'haupt:laeuft:184', 'haupt:laeuft:55']);
  });

  await test('Warnungen: hilfsmittelfreier Teil, danach erst das Gesamtende', async () => {
    const r = await KU((K, k) => {
      const g = K.vorbelegen([k], k.beginn), log = [];
      for (let x = k.beginn; x <= k.beginn + 125 * K.MIN; x += 15000)
        K.faellige([k], x, g).forEach(m => log.push(Math.round((x - k.beginn) / K.MIN) + ':' + K.meldungsText(m, 'Q2')));
      return log;
    }, kurs({ dauer: 120, hmf: 70, org: true }));
    assert.deepEqual(r, [
      '40:Q2: noch 30 Minuten für den hilfsmittelfreien Teil',
      '60:Q2: noch 10 Minuten für den hilfsmittelfreien Teil',
      '65:Q2: noch 5 Minuten für den hilfsmittelfreien Teil',
      '70:Q2: Abgabe des hilfsmittelfreien Teils. Jetzt die Hilfsmittel ausgeben.',
      '95:Q2: noch 30 Minuten',
      '115:Q2: noch 10 Minuten',
      '120:Q2: noch 5 Minuten',
      '125:Q2: Die Zeit ist um. Bitte abgeben.'
    ]);
  });

  await test('Pause im hilfsmittelfreien Teil verschiebt beide Abgaben, danach nur das Ende', async () => {
    const r = await KU((K, k) => {
      const a = { ...k, verl: [] }, b = { ...k, id: 'b', verl: [] };
      const S1 = { pause: k.beginn + 30 * K.MIN, kurse: [a] }; K.pauseBeenden(S1, k.beginn + 32 * K.MIN);
      const S2 = { pause: k.beginn + 100 * K.MIN, kurse: [b] }; K.pauseBeenden(S2, k.beginn + 103 * K.MIN);
      return [a.hplus / K.MIN, a.plus / K.MIN, b.hplus / K.MIN, b.plus / K.MIN];
    }, kurs({ hmf: 70 }));
    assert.deepEqual(r, [2, 2, 0, 3]);
  });

  await test('Zeit anpassen: im hilfsmittelfreien Teil beide, danach nur das Ende, nie vor die Abgabe', async () => {
    const r = await KU((K, k) => {
      const a = { ...k }, b = { ...k, id: 'b' };
      const x1 = K.anpassen(a, 5, k.beginn + 10 * K.MIN);
      const x2 = K.anpassen(b, 5, k.beginn + 80 * K.MIN);
      const c = { ...k, id: 'c', dauer: 80 };                         // hmf 70, Ende 80
      const x3 = K.anpassen(c, -5, k.beginn + 75 * K.MIN);            // Ende 75 > 70: geht
      const x4 = K.anpassen(c, -5, k.beginn + 75 * K.MIN);            // Ende 70 = Abgabe hmf: nein
      return [x1, a.hplus / K.MIN, a.plus / K.MIN, x2, b.hplus / K.MIN, b.plus / K.MIN, x3, x4, c.plus / K.MIN];
    }, kurs({ hmf: 70 }));
    assert.deepEqual(r, [true, 5, 5, true, 0, 5, true, false, -5]);
  });
  await ctx.close();
}

console.log('Mathe-Klausur in der Oberfläche');
{
  const { ctx, page } = await neueSeite({ zeit: T0 });
  await page.goto(URL_UHR);

  await test('Abgabezeit eingeben setzt die Dauer, Chips mit neuen Dauern', async () => {
    for (const d of [150, 210, 240, 255, 285, 300, 315]) assert.equal(await page.getByRole('button', { name: d + ' min', exact: true }).count(), 1);
    await page.fill('#k-beginn-0', '08:00'); await page.locator('#k-beginn-0').dispatchEvent('change');
    await page.fill('#k-abgabe-0', '12:15'); await page.locator('#k-abgabe-0').dispatchEvent('change');
    assert.equal(await page.inputValue('#k-dauer-0'), '255');
    assert.equal(await page.getByRole('button', { name: '255 min', exact: true }).getAttribute('aria-pressed'), 'true');
    await page.fill('#k-abgabe-0', '07:30');          // fill löst „change“ bereits aus
    await assertText(page.locator('.feldfehler'), 'mindestens 5 Minuten nach dem Beginn');
    assert.equal(await page.inputValue('#k-dauer-0'), '255');
  });

  await test('+10 min und hilfsmittelfreier Teil in der Vorschau', async () => {
    await page.check('#k-org-0');
    assert.equal(await page.inputValue('#k-abgabe-0'), '12:20');
    await page.check('#k-hmf-an-0');
    await page.fill('#k-hmf-abgabe-0', '09:10'); await page.locator('#k-hmf-abgabe-0').dispatchEvent('change');
    assert.equal(await page.inputValue('#k-hmf-dauer-0'), '70');
    await page.fill('#k-name-0', 'Q2 Mathematik LK');
    await assertText(page.locator('.kurs__vorschau'), 'Abgabe hilfsmittelfreier Teil 09:10 Uhr · Abgabe 12:20 Uhr (inkl. 5 min Pause)');
    if (BILDER) await bild(page, 'einrichten-mathe', true);
  });

  await ctx.close();
}
{
  // eigener Durchlauf mit Uhr ab 08:20
  const T = new Date('2026-12-12T08:20:00+01:00').getTime();
  const start = new Date('2026-12-12T08:00:00+01:00').getTime();
  const { ctx, page } = await neueSeite({ zeit: T, speicher: {
    titel: 'Abiturklausur', ansicht: 'uhr', pause: null, wc: null, hinweise: ['Taschenrechner erst nach der Abgabe des hilfsmittelfreien Teils'], opt: { wc: true },
    kurse: [{ id: 'm', name: 'Q2 Mathematik LK', beginn: start, dauer: 255, org: true, hmf: 70, verl: [30], plus: 0, vplus: 0, hplus: 0 }] } });
  await page.goto(URL_UHR);
  await page.clock.runFor(1000);
  const k = page.locator('.uhr-karte').first();
  await test('Phase 1: Restzeit bis zur Abgabe des hilfsmittelfreien Teils', async () => {
    await assertText(k.locator('.k-abgabe'), 'Abgabe hilfsmittelfreier Teil 09:10 Uhr');
    await assertText(k.locator('.k-abgabe'), 'Abgabe mit Hilfsmitteln 12:20 Uhr');
    await assertText(k.locator('.k-noch'), 'noch für den hilfsmittelfreien Teil');
    await assertText(k.locator('.k-zeit'), '50 min');
    assert.equal(await k.locator('.k-balken .marke').count(), 1);
    if (BILDER) await bild(page, 'uhr-1280x720-mathe-hmf');
  });
  await test('Abgabe hilfsmittelfreier Teil: Meldung und Wechsel zur Gesamtzeit', async () => {
    await page.clock.runFor(50 * MIN);
    await assertText(page.locator('#ansage'), 'Abgabe des hilfsmittelfreien Teils. Jetzt die Hilfsmittel ausgeben.');
    await assertText(k.locator('.k-abgabe'), 'Abgabe 12:20 Uhr');
    await assertText(k.locator('.k-abgabe'), 'Hilfsmittelfreier Teil abgegeben um 09:10 Uhr');
    await assertText(k.locator('.k-zeit'), '3 h 10 min');
    await assertText(k.locator('.k-anpass'), 'Schreibzeit inkl. 5 min Pause');
    if (BILDER) { await page.clock.runFor(13000); await bild(page, 'uhr-1280x720-mathe-teil2'); }
  });

  await test('Knöpfe: Text wird nie durch neue Knoten ersetzt (Klicks gehen nicht verloren)', async () => {
    await page.evaluate(() => {
      window.__ersetzt = 0;
      new MutationObserver(l => l.forEach(m => { window.__ersetzt += m.removedNodes.length; }))
        .observe(document.querySelector('.uhr'), { subtree: true, childList: true });
    });
    await page.keyboard.press('w');                     // WC-Text ändert sich im Minutentakt
    await page.clock.runFor(3 * MIN + 1000);
    const r = await page.evaluate(() => [window.__ersetzt, document.querySelector('.wc').textContent]);
    assert.equal(r[0], 0, 'ersetzte Knoten: ' + r[0]);
    assert.match(r[1], /WC besetzt seit 09:10 \(3 min\)/);
  });

  await test('Klick mit Takt zwischen Drücken und Loslassen kommt an', async () => {
    const box = await page.locator('.wc').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down(); await page.clock.runFor(700); await page.mouse.up();
    await page.clock.runFor(300);
    await assertText(page.locator('.wc'), 'WC frei');
  });

  let link = '';
  await test('Übergeben: Dialog mit Link und QR-Code, QR-Code enthält genau den Link', async () => {
    await page.getByRole('button', { name: 'Übergeben' }).click();
    await page.waitForFunction(() => document.querySelector('#ueb-link').value.includes('#uebergabe='));
    link = await page.inputValue('#ueb-link');
    assert.ok(link.length < 1200, 'Link zu lang: ' + link.length);
    assert.equal(await page.locator('.qr svg').count(), 1);
    const gelesen = await qrLesen(page, '.qr svg');
    assert.equal(gelesen, link);
    if (BILDER) await bild(page, 'uhr-1280x720-uebergabe');
    await page.getByRole('button', { name: 'Schließen' }).click();
  });

  await test('Übernehmen auf einem anderen Gerät: gleicher Stand, Uhr läuft weiter', async () => {
    const vorher = await page.evaluate(() => KlausurUhr.zustandLesen());
    const zweit = await neueSeite({ zeit: await page.evaluate(() => Date.now()) });
    await zweit.page.goto(link);
    await zweit.page.getByRole('button', { name: 'Übernehmen' }).click();
    await zweit.page.clock.runFor(1000);
    const nachher = await zweit.page.evaluate(() => KlausurUhr.zustandLesen());
    for (const f of ['titel', 'hinweise', 'opt', 'wc', 'pause']) assert.deepEqual(nachher[f], vorher[f], f);
    assert.deepEqual(nachher.kurse, vorher.kurse);
    assert.equal(nachher.ansicht, 'uhr');
    assert.equal(await zweit.page.evaluate(() => location.hash), '');
    await assertText(zweit.page.locator('.uhr-karte .k-abgabe'), 'Abgabe 12:20 Uhr');
    await assertText(zweit.page.locator('.uhr-karte .k-abgabe'), 'Hilfsmittelfreier Teil abgegeben um 09:10 Uhr');
    // keine nachträglichen Warnungen für längst vergangene Schwellen
    assert.equal(await zweit.page.locator('#ansage').isHidden(), true);
    await zweit.ctx.close();
  });

  await test('Beschädigter Übergabe-Link wird abgefangen', async () => {
    const zweit = await neueSeite({ zeit: T });
    await zweit.page.goto(URL_UHR + '#uebergabe=1.kaputt');
    await assertText(zweit.page.locator('dialog'), 'Übergabe nicht lesbar');
    await zweit.ctx.close();
  });
  await ctx.close();
}

console.log('QR-Code');
{
  const { ctx, page } = await neueSeite({ zeit: T0 });
  await page.goto(URL_UHR);
  await test('QR-Codes verschiedener Größen lassen sich lesen', async () => {
    for (const n of [10, 60, 150, 400, 900, 1600]) {
      const text = 'https://herr-stratmann.github.io/Tools/klausur-uhr/#uebergabe=1.' + 'aB3_-x'.repeat(Math.ceil(n / 6)).slice(0, n);
      await page.evaluate(t => {
        document.querySelector('#qr-test')?.remove();
        const mod = window.KlausurUhr.qr(t), n = mod.length, r = 4, s = 3;
        const c = document.createElement('canvas'); c.id = 'qr-test'; c.width = c.height = (n + 2 * r) * s;
        const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#000';
        mod.forEach((zeile, y) => zeile.forEach((d, x) => { if (d) g.fillRect((x + r) * s, (y + r) * s, s, s); }));
        document.body.append(c);
      }, text);
      const gelesen = await qrLesen(page, '#qr-test');
      assert.equal(gelesen, text, 'Länge ' + n);
    }
  });
  await ctx.close();
}

console.log('Ruhige Ansicht');
{
  const sp = { titel: 'Klausur', ansicht: 'uhr', pause: null, wc: null, hinweise: [], opt: {},
    kurse: [{ id: 'a', name: 'Q1 Erdkunde GK', beginn: T0 - 82 * MIN, dauer: 90, verl: [20], plus: 0, vplus: 0 }] };
  const { ctx, page } = await neueSeite({ zeit: T0, speicher: sp });
  await page.goto(URL_UHR);
  await page.clock.runFor(1000);

  await test('Standard ist die Restzeit, Knopf schaltet auf die ruhige Ansicht', async () => {
    assert.equal(await page.locator('.gross-uhr').isVisible(), false);
    assert.equal(await page.locator('.k-zeit').isVisible(), true);
    assert.ok(await page.locator('.uhr-karte').evaluate(n => n.classList.contains('knapp')));
    await page.getByRole('button', { name: 'Ruhige Ansicht' }).click();
    await page.clock.runFor(300);
    await assertText(page.locator('.gross-uhr'), '10:00');
    for (const sel of ['.k-zeit', '.k-noch', '.k-balken', '.uhr-kopf .uhrzeit']) assert.equal(await page.locator(sel).isVisible(), false, sel);
    await assertText(page.locator('.k-abgabe'), 'Abgabe 10:08 Uhr');
    await assertText(page.locator('.k-status'), 'Beginn 08:38 Uhr · Dauer 1 h 30 min');
    await assertText(page.locator('.verl'), 'Abgabe 10:28 Uhr');
    const k = await page.locator('.uhr-karte').evaluate(n => n.className);
    assert.ok(!/knapp|letzte/.test(k), 'keine Eskalationsfarbe: ' + k);
    await assertText(page.getByRole('button', { name: 'Restzeit zeigen' }), 'Restzeit zeigen');
  });

  await test('Ruhige Ansicht bleibt nach dem Neuladen, Taste U schaltet zurück', async () => {
    await page.reload();
    await page.clock.runFor(500);
    assert.equal(await page.locator('.gross-uhr').isVisible(), true);
    await page.keyboard.press('u');
    await page.clock.runFor(300);
    assert.equal(await page.locator('.gross-uhr').isVisible(), false);
    assert.equal(await page.locator('.k-zeit').isVisible(), true);
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('klausuruhr')).opt.ruhig), false);
  });

  await test('Warnungen kommen auch in der ruhigen Ansicht', async () => {
    await page.keyboard.press('u');
    await page.clock.runFor(3 * MIN);
    await assertText(page.locator('#ansage'), 'noch 5 Minuten');
  });

  await test('Ende in der ruhigen Ansicht', async () => {
    await page.clock.runFor(6 * MIN);
    await assertText(page.locator('.k-status'), 'Reguläre Zeit ist um. Die Zeitverlängerung läuft.');
    await page.clock.runFor(20 * MIN);
    await assertText(page.locator('.k-status'), 'Die Zeit ist um.');
  });

  await test('Einstellung „Ruhige Ansicht“ in der Einrichtung', async () => {
    await page.getByRole('button', { name: '← Einrichten' }).click();
    const box = page.getByLabel(/Ruhige Ansicht/);
    assert.equal(await box.isChecked(), true);
    await box.uncheck();
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('klausuruhr')).opt.ruhig), false);
    await assertText(page.locator('.entstehung'), 'ko-konstruiert mit Claude');
  });
  await ctx.close();
}

console.log('Kachel schließen');
{
  const sp = { titel: 'Klausur', ansicht: 'uhr', pause: null, wc: null, hinweise: ['Name und Datum auf jedes Blatt'], opt: {},
    kurse: [
      { id: 'a', name: 'Q1 Erdkunde GK', beginn: T0 - 50 * MIN, dauer: 45, verl: [], plus: 0, vplus: 0 },          // um
      { id: 'b', name: 'Q2 Erdkunde LK', beginn: T0 - 60 * MIN, dauer: 135, verl: [], plus: 0, vplus: 0 },         // läuft
      { id: 'c', name: '9b Spanisch', beginn: T0 - 30 * MIN, dauer: 45, verl: [], plus: 0, vplus: 0 },             // noch 15 min
      { id: 'd', name: 'EF Spanisch', beginn: T0 - 10 * MIN, dauer: 90, verl: [], plus: 0, vplus: 0 }
    ] };
  const { ctx, page } = await neueSeite({ zeit: T0, speicher: sp });
  await page.goto(URL_UHR);
  await page.clock.runFor(1000);
  const breite = () => page.locator('.uhr-karte').first().evaluate(n => n.getBoundingClientRect().width);

  await test('Abgelaufener Kurs schließt ohne Rückfrage, die übrigen werden größer', async () => {
    assert.equal(await page.locator('.uhr-karte').count(), 4);
    assert.ok(await page.locator('.karten').evaluate(n => n.classList.contains('viele')));
    const vorher = await breite();
    await page.getByRole('button', { name: 'Q1 Erdkunde GK schließen' }).click();
    assert.equal(await page.locator('dialog[open]').count(), 0);
    assert.equal(await page.locator('.uhr-karte').count(), 3);
    assert.ok(!(await page.locator('.karten').evaluate(n => n.classList.contains('viele'))));
    assert.ok(await breite() > vorher * 1.2, 'Karten breiter');
    await assertText(page.getByRole('button', { name: /Geschlossene Kurse/ }), 'Geschlossene Kurse (1)');
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('klausuruhr')).kurse.map(k => k.zu)), [true, false, false, false]);
  });

  await test('Laufender Kurs: Rückfrage, Abbrechen lässt die Kachel stehen', async () => {
    await page.getByRole('button', { name: 'Q2 Erdkunde LK schließen' }).click();
    await assertText(page.locator('dialog[open]'), 'Die Zeit dieses Kurses läuft noch (Abgabe 11:15 Uhr)');
    await page.locator('dialog[open]').getByRole('button', { name: 'Abbrechen' }).click();
    assert.equal(await page.locator('.uhr-karte').count(), 3);
    await page.getByRole('button', { name: 'Q2 Erdkunde LK schließen' }).click();
    await page.locator('dialog[open]').getByRole('button', { name: 'Schließen', exact: true }).click();
    assert.equal(await page.locator('.uhr-karte').count(), 2);
    await assertText(page.getByRole('button', { name: /Geschlossene Kurse/ }), 'Geschlossene Kurse (2)');
  });

  await test('Geschlossene Kurse melden keine Warnungen', async () => {
    await page.getByRole('button', { name: '9b Spanisch schließen' }).click();
    await page.locator('dialog[open]').getByRole('button', { name: 'Schließen', exact: true }).click();
    assert.equal(await page.locator('.uhr-karte').count(), 1);
    assert.ok(await page.locator('.karten').evaluate(n => n.classList.contains('einzeln')));
    await assertText(page.locator('.k-name'), 'EF Spanisch');
    assert.equal(await page.locator('.k-schliessen').count(), 0, 'letzte Kachel lässt sich nicht schließen');
    await page.clock.runFor(5 * MIN + 1000);   // 9b Spanisch: noch 10 Minuten
    assert.equal(await page.locator('#ansage').isVisible(), false);
  });

  await test('Nach dem Neuladen bleiben Kacheln geschlossen; „Wieder zeigen“', async () => {
    await page.reload();
    await page.clock.runFor(500);
    assert.equal(await page.locator('.uhr-karte').count(), 1);
    await page.getByRole('button', { name: /Geschlossene Kurse/ }).click();
    await page.getByRole('button', { name: 'Q2 Erdkunde LK wieder zeigen' }).click();
    assert.equal(await page.locator('.uhr-karte').count(), 2);
    await assertText(page.locator('.uhr-karte').nth(0).locator('.k-name'), 'Q2 Erdkunde LK');
  });

  await test('Einrichten zeigt geschlossene Kurse und öffnet sie wieder', async () => {
    await page.getByRole('button', { name: '← Einrichten' }).click();
    assert.equal(await page.locator('.kurs__zu').count(), 2);
    await page.locator('.kurs').nth(0).getByRole('button', { name: 'Wieder zeigen' }).click();
    assert.equal(await page.locator('.kurs__zu').count(), 1);
    await page.click('#starten');
    await page.clock.runFor(500);
    assert.equal(await page.locator('.uhr-karte').count(), 3);
  });

  await test('Prüfen: ein Kurs oder alle geschlossen → alle offen; Übergabe trägt „zu“', async () => {
    const r = await page.evaluate(async () => {
      const K = window.KlausurUhr;
      const eins = K.pruefen({ kurse: [{ id: 'a', beginn: 0, dauer: 90, zu: true }] }).kurse.map(k => k.zu);
      const alle = K.pruefen({ kurse: [{ id: 'a', zu: true }, { id: 'b', zu: true }] }).kurse.map(k => k.zu);
      const teil = K.pruefen({ kurse: [{ id: 'a', zu: true }, { id: 'b', zu: 'ja' }] }).kurse.map(k => k.zu);
      const ueb = await K.uebergabeLesen(await K.uebergabeKodieren(K.zustandLesen()));
      return [eins, alle, teil, ueb.kurse.map(k => k.zu)];
    });
    assert.deepEqual(r, [[false], [false, false], [true, false], [false, false, true, false]]);
  });

  await test('Tageswechsel öffnet alle Kacheln wieder', async () => {
    const r = await page.evaluate(t => {
      const K = window.KlausurUhr;
      const S = { kurse: [{ id: 'a', beginn: t - 86400000, dauer: 90, verl: [], plus: 0, vplus: 0, hplus: 0, zu: true },
                          { id: 'b', beginn: t - 86400000, dauer: 90, verl: [], plus: 0, vplus: 0, hplus: 0, zu: false }] };
      K.tageswechsel(S, t);
      return S.kurse.map(k => k.zu);
    }, T0);
    assert.deepEqual(r, [false, false]);
  });
  if (BILDER) {
    await page.getByRole('button', { name: '9b Spanisch schließen' }).click().catch(() => {});
    await page.clock.runFor(500);
    await bild(page, 'uhr-1280x720-kachel-geschlossen');
  }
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
    ['ruhig-1920x1080-ein-kurs', { width: 1920, height: 1080 }, { ...eins, opt: { ruhig: true } }],
    ['ruhig-1920x1080-ein-kurs-dunkel', { width: 1920, height: 1080 }, { ...eins, opt: { ruhig: true } }, 'dark'],
    ['ruhig-1280x720-vier-kurse', { width: 1280, height: 720 }, { ...viele, opt: { wc: true, ruhig: true } }],
    ['ruhig-1280x720-mathe', { width: 1280, height: 720 }, { ...viele, opt: { ruhig: true }, hinweise: ['Taschenrechner erst nach der Abgabe des hilfsmittelfreien Teils'],
      kurse: [{ id: 'm', name: 'Q2 Mathematik LK', beginn: T0 - 20 * MIN, dauer: 255, org: true, hmf: 70, verl: [30], plus: 0, vplus: 0 }] }],
    ['ruhig-390-vier-kurse', { width: 390, height: 844 }, { ...viele, opt: { ruhig: true } }],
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
async function qrLesen(page, sel) {
  if (!jsqrPfad) throw new Error('jsqr fehlt – einmal „npm install“ ausführen');
  await page.addScriptTag({ path: jsqrPfad });
  return page.evaluate(async sel => {
    const n = document.querySelector(sel);
    let c = n;
    if (n.tagName.toLowerCase() !== 'canvas') {
      const img = new Image();
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(n));
      await img.decode();
      c = document.createElement('canvas'); c.width = c.height = 640;
      const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(img, 0, 0, 640, 640);
    }
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height);
    const r = window.jsQR(d.data, d.width, d.height);
    return r ? r.data : null;
  }, sel);
}
async function bild(page, name, ganz = false) {
  fs.mkdirSync(bildOrdner, { recursive: true });
  await page.screenshot({ path: path.join(bildOrdner, name + '.png'), fullPage: ganz });
}
