// Tests für „Der erste Jahrgang“: Rechenmodell gegen die APO-GOSt (2027), danach die Oberfläche.
// Aufruf: node tests/der-erste-jahrgang.test.mjs
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
import '../allgemein/der-erste-jahrgang/modell.js';

const M = globalThis.Modell, S = () => structuredClone(M.STANDARD);
const wurzel = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let ok = 0, fehl = 0;
async function test(name, fn) {
  try { await fn(); ok++; console.log('  ✓ ' + name); }
  catch (e) { fehl++; console.log('  ✗ ' + name + '\n    ' + e.message); }
}

await test('Jede Laufbahn erfüllt alle geprüften Regeln (60 Jahrgänge, 5760 Personen)', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const s = { ...S(), seed };
    for (const p of M.jahrgang(s)) for (const r of M.pruefe(p, s)) assert(r.ok, `Seed ${seed}, Person ${p.i}: ${r.text}`);
  }
});
await test('Eigenständig gezählt: 40 Kurse, 8 LK, fünf Abiturfächer, 2 Nachweise je Halbjahr (§§ 11, 12, 14)', () => {
  for (const p of M.jahrgang(S())) {
    let n = 2 + 2 * p.zusatz.length; for (const x of Object.values(p.gk)) n += 2 * x.filter(Boolean).length;
    assert.equal(n, 40); assert.equal(new Set(p.abi).size, 5); assert(!p.lk.some(f => !p.gk[f][1]));
    for (const h of [2, 3, 4]) for (const x of Object.values(p.N[h])) assert.equal(x.k + x.g + x.m, 2);
    assert.deepEqual(Object.keys(p.N[5]).sort(), p.abi.slice(0, 3).sort());
  }
});
await test('Kein GKL im Leistungskurs, keines in Q2.2, neben jedem eine Klausur (VV 14.3.3, § 14)', () => {
  for (const q of [[2], [3], [4], [2, 3], [2, 3, 4]]) for (const mkpQ of [2, 3, 4]) {
    const s = { ...S(), q: { 1: q, 2: q, 3: q }, mkpQ };
    for (const p of M.jahrgang(s)) for (const g of p.gkl) {
      assert(g.hj <= 4); assert(p.N[g.hj][g.f].k >= 1);
      if (g.hj >= 2) { assert(!p.lk.includes(g.f)); assert(q.includes(g.hj)); assert(p.N[g.hj][g.f].m === 0); }
    }
  }
});
await test('EF mit einem Nachweis: Klausur bleibt, GKL kommt hinzu (VV 14.2.2)', () => {
  const j = M.jahrgang({ ...S(), nGW: 1, nNW: 1 });
  let extra = 0;
  for (const p of j) for (const g of p.gkl.filter(g => g.hj < 2 && !['D', 'M', 'E', 'F', 'L'].includes(g.f))) {
    assert.deepEqual([p.N[g.hj][g.f].k, p.N[g.hj][g.f].g], [1, 1]); extra++;
  }
  assert.equal(M.kennzahlen(j).extra, extra);
});
await test('EF: GKL ersetzt die mündliche Kommunikationsprüfung (VV 14.4.2)', () => {
  const s = { ...S(), mkpEF: 0 };
  for (const p of M.jahrgang(s)) for (const g of p.gkl.filter(g => g.hj === 0 && ['E', 'F'].includes(g.f)))
    assert.deepEqual(p.N[0][g.f], { k: 1, g: 1, m: 0 });
});
await test('EF: jede Person hat mindestens ein Halbjahr mit zwei GKL', () => {
  for (const p of M.jahrgang(S())) assert([0, 1].some(h => p.gkl.filter(g => g.hj === h).length >= 2));
});
await test('Andere Projektkurse: Laufbahnen bleiben gültig oder werden als offen ausgewiesen', () => {
  for (const ref of [['EK', 'BI'], ['MU', 'PH'], ['D', 'M', 'E'], Object.keys(M.FAECHER).filter(f => f !== 'SP')]) {
    const s = { ...S(), ref };
    for (const p of M.jahrgang(s)) if (!p.ohneRef) { assert(ref.includes(p.ref)); assert(M.pruefe(p, s).every(r => r.ok)); }
  }
});

const { chromium } = createRequire(import.meta.url)('playwright');
const b = await chromium.launch();
for (const [w, h] of [[1180, 820], [820, 1180], [1440, 900]]) await test(`Oberfläche ${w} × ${h}: alle Halbjahre, Ansichten und Fundstellen ohne Fehler`, async () => {
  const p = await b.newPage({ viewport: { width: w, height: h } }), fehler = [];
  p.on('pageerror', e => fehler.push(e.message));
  await p.goto(pathToFileURL(path.join(wurzel, 'allgemein/der-erste-jahrgang/index.html')).href);
  const passt = async wo => {
    const r = await p.evaluate(() => { const f = document.querySelector('#feld').getBoundingClientRect();
      const raus = [...document.querySelectorAll('.p:not([hidden])')].filter(e => { const m = new DOMMatrix(e.style.transform); return m.f + e.offsetHeight > f.height + 2 || m.e + e.offsetWidth > f.width + 2; }).length;
      return { raus, quer: document.documentElement.scrollWidth > innerWidth }; });
    assert.deepEqual(r, { raus: 0, quer: false }, wo);
  };
  for (const sicht of ['jahrgang', 'kurs']) {
    await p.click(`[data-sicht=${sicht}]`);
    for (let i = 0; i < 8; i++) { await p.click(`[data-st="${i}"]`); await passt(sicht + i);
      for (const o of await p.locator('[data-ordnen]').all()) { await o.click(); await passt(sicht + i + ' umgestellt'); } }
  }
  await p.click('[data-tab=wenn]'); 
  await p.click('[data-tab=fund]');
  for (let i = 0; i < 7; i++) { await p.click(`[data-fund="${i}"]`); await passt('Fund ' + i); }
  await p.click('[data-tab=wenn]');
  await p.click('[data-merken]');
  assert.deepEqual(JSON.parse(await p.evaluate(() => localStorage.getItem('erster_jahrgang_v1'))).s, S(), 'Beispiele verändern eigene Festlegungen'); await p.click('[data-vorein="2"]'); await p.click('[data-merken]'); await p.click('[data-vergleich]');
  assert.equal(await p.locator('#vergleich thead th').count(), 3);
  assert.deepEqual(fehler, []); await p.close();
});
await b.close();
console.log(`${ok} bestanden, ${fehl} fehlgeschlagen`);
process.exit(fehl ? 1 : 0);
