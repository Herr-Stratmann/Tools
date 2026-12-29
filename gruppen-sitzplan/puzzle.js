/* Gruppenpuzzle: rechnet nur, zeichnet nichts.
   Jede Person hat einen Platz { s: Stammgruppe, t: Thema, x: Expertengruppe zum Thema }. t = -1 heißt „hört zu“.
   Wer fehlt, behält den Platz. Es zählt immer nur, wer gerade da ist, deshalb stimmt nach der Rückkehr wieder alles. */
(function (global) {
  'use strict';
  const K = global.Kern, BUCHSTABE = 'ABCDEFGH';
  const neu = () => ({
    anzahl: 4, rest: 'mehr', hoechstens: 5, gemischt: false, themen: [], lehrkraft: [], phase: 0, tag: '',
    phasen: [['Lies das Material zu deinem Thema.', 10], ['Klärt offene Fragen und überlegt, wie ihr euer Thema erklärt.', 15], ['Erklärt euch reihum eure Themen.', 20]].map(([auftrag, minuten]) => ({ auftrag, minuten, timerEnde: 0 })),
    n: 0, stamm: 0, leute: {}, helfer: [], extra: []
  });
  const von = k => k.puzzle || (k.puzzle = neu());
  const gibtEs = p => Object.keys(p.leute).length > 0;
  const stammZahl = (p, n) => Math.max(1, p.rest === 'weniger' ? Math.ceil(n / p.anzahl) : Math.floor(n / p.anzahl));

  // Wer sitzt gerade wo? Stammgruppen behalten ihre Nummer, auch wenn eine leer wird.
  function lage(p, da) {
    const drin = da.filter(i => p.leute[i]), stamm = Array.from({ length: p.stamm }, () => []), experten = Array.from({ length: p.n }, () => []);
    for (const i of drin) { const { s, t, x } = p.leute[i]; stamm[s].push(i); if (t >= 0) (experten[t][x] ||= []).push(i); }
    for (const g of stamm) g.sort((a, b) => (p.leute[a].t < 0) - (p.leute[b].t < 0) || p.leute[a].t - p.leute[b].t);
    const kann = (s, t) => stamm[s].filter(i => p.leute[i].t === t);
    // Aushilfen zählen nur, solange das Thema in der Gruppe wirklich fehlt.
    const helfer = stamm.map((g, s) => g.length ? p.helfer.filter(h => h.s === s && drin.includes(h.id) && p.leute[h.id].s !== s && p.leute[h.id].t >= 0 && !kann(s, p.leute[h.id].t).length).map(h => h.id) : []);
    const fehlt = stamm.map((g, s) => g.length ? experten.map((_, t) => t).filter(t => !p.lehrkraft.includes(t) && !kann(s, t).length && !helfer[s].some(i => p.leute[i].t === t)) : []);
    return { stamm, experten, helfer, fehlt, kann, frei: da.filter(i => !p.leute[i]) };
  }
  function bruch(p, da, regeln) {
    const hier = new Set(da.filter(i => p.leute[i]));
    return regeln.filter(r => {
      if (!hier.has(r.a) || !hier.has(r.b)) return false;
      const a = p.leute[r.a], b = p.leute[r.b];
      return r.art === 'zusammen' ? a.s !== b.s : a.s === b.s || (a.t >= 0 && a.t === b.t && a.x === b.x);
    }).length;
  }

  function verteilen(p, da, regeln, geschlecht) {
    const vorher = lage(p, da).stamm;
    p.n = p.anzahl; p.helfer = []; p.leute = {}; p.phase = 0; p.tag = K.tagHeute(); p.phasen.forEach(f => { f.timerEnde = 0; });
    p.lehrkraft = []; p.extra = p.extra.filter(i => da.includes(i));
    const g = K.gruppenBilden(da, regeln, stammZahl(p, da.length), { geschlecht: p.gemischt ? geschlecht : null, frueher: [{ gruppen: vorher, gewicht: 1 }] }).gruppen;
    p.stamm = g.length;
    const zaehler = Array(p.n).fill(0);
    g.forEach((leute, s) => {
      const hier = Array(p.n).fill(0), reihe = K.mischen([...Array(p.n).keys()]);
      for (const id of K.mischen(leute)) {
        const t = reihe.reduce((a, b) => (hier[b] - hier[a] || zaehler[b] - zaehler[a]) < 0 ? b : a);
        hier[t]++; zaehler[t]++; p.leute[id] = { s, t, x: 0 };
      }
    });
    for (let t = 0; t < p.n; t++) { const l = da.filter(i => p.leute[i].t === t), z = Math.ceil(l.length / p.hoechstens); K.mischen(l).forEach((i, n) => { p.leute[i].x = n % z; }); }
    // Sperren gelten auch in den Expertengruppen: Themen innerhalb der Stammgruppe oder Parallelgruppen desselben Themas tauschen.
    let b = bruch(p, da, regeln);
    for (let i = 0; i < 4000 && b > 0 && da.length > 1; i++) {
      const u = p.leute[da[K.zufall(da.length)]], v = p.leute[da[K.zufall(da.length)]];
      if (u === v || (u.s !== v.s && u.t !== v.t)) continue;
      const tausch = () => { [u.t, v.t] = [v.t, u.t]; [u.x, v.x] = [v.x, u.x]; };
      tausch(); const n = bruch(p, da, regeln); if (n <= b) b = n; else tausch();
    }
    return b;
  }

  /* ---------- Reagieren ---------- */
  const klein = a => a.reduce((m, g, i) => g && g.length && (m < 0 || g.length < a[m].length) ? i : m, -1);
  const freiesX = (l, t) => Math.max(0, klein(l.experten[t]));
  function setzen(p, da, id, ziel) {
    const alt = p.leute[id] || { s: 0, t: -1, x: 0 }, l = lage(p, da), n = { ...alt, ...ziel };
    if (n.t !== alt.t && ziel.x == null) n.x = n.t < 0 ? 0 : freiesX(l, n.t);
    p.leute[id] = n; p.stamm = Math.max(p.stamm, n.s + 1);
  }
  // Bester Platz unter allen erlaubten: Sperren zuerst, dann Lücken füllen, dann kleine Gruppen.
  function besterPlatz(p, da, regeln, id, gruppen, themen) {
    const l = lage(p, da.filter(i => i !== id)), alt = p.leute[id]; let best = null, wert = Infinity;
    for (const s of gruppen) for (const t of themen) {
      const x = t < 0 ? 0 : alt && alt.t === t ? alt.x : freiesX(l, t);
      p.leute[id] = { s, t, x };
      const w = 1000 * bruch(p, da, regeln) - (l.fehlt[s].includes(t) ? 200 : 0) + 10 * l.stamm[s].length + (t < 0 ? 0 : 3 * l.kann(s, t).length + (l.experten[t][x] || []).length);
      if (w < wert) { wert = w; best = { s, t, x }; }
    }
    if (alt) p.leute[id] = alt; else delete p.leute[id];
    return best;
  }
  // Der nächste sinnvolle Schritt. In der letzten Phase lernt niemand mehr ein neues Thema.
  function naechster(p, da, regeln) {
    const l = lage(p, da), aktiv = l.stamm.map((g, s) => s).filter(s => l.stamm[s].length), lernt = p.phase < 2, alle = [...Array(p.n).keys()];
    if (l.frei.length) {
      const id = l.frei[0], platz = besterPlatz(p, da, regeln, id, aktiv.length ? aktiv : [0], lernt ? alle.filter(t => !p.lehrkraft.includes(t)).concat(p.lehrkraft.length >= p.n ? [-1] : []) : [-1]);
      return { art: 'neu', id, ...platz };
    }
    if (aktiv.length > 1) {
      const s = aktiv.filter(s => l.stamm[s].length === 1 || l.stamm[s].length * 2 < p.n).sort((a, b) => l.stamm[a].length - l.stamm[b].length)[0];
      if (s != null) {
        const q = JSON.parse(JSON.stringify(p)), rest = aktiv.filter(x => x !== s);
        const ziele = l.stamm[s].map(id => { q.leute[id] = besterPlatz(q, da, regeln, id, rest, [q.leute[id].t]); return { id, s: q.leute[id].s }; });
        return { art: 'aufloesen', s, ziele };
      }
    }
    const probe = (id, ziel) => { const alt = p.leute[id]; p.leute[id] = { ...alt, ...ziel }; const b = bruch(p, da, regeln); p.leute[id] = alt; return b; };
    const beste = c => c.sort((a, b) => a.w - b.w)[0];
    for (const s of aktiv) for (const t of l.fehlt[s]) {
      const um = !lernt ? [] : l.stamm[s].filter(i => p.leute[i].t < 0 || l.kann(s, p.leute[i].t).length > 1 || p.lehrkraft.includes(p.leute[i].t)).map(id => ({ art: 'umlernen', id, s, t, x: freiesX(l, t), w: 1000 * probe(id, { t, x: freiesX(l, t) }) + (p.phase ? 50 : 0) }));
      const wo = aktiv.filter(a => a !== s).flatMap(a => l.kann(a, t).map(id => ({ id, a, doppelt: l.kann(a, t).length > 1 })));
      const hin = wo.filter(o => o.doppelt).map(o => ({ art: 'wechsel', id: o.id, von: o.a, s, t, w: 1000 * probe(o.id, { s }) + 10 }));
      // Lieber eine Aushilfe als eine Sperre brechen.
      const hilft = wo.map(o => ({ art: 'helfer', id: o.id, von: o.a, s, t, w: 1000 * bruch(p, da, regeln) + 1000 * regeln.filter(r => r.art === 'getrennt' && ((r.a === o.id && l.stamm[s].includes(r.b)) || (r.b === o.id && l.stamm[s].includes(r.a)))).length + 100 + 10 * p.helfer.filter(h => h.id === o.id).length }));
      return beste([...um, ...hin, ...hilft]) || { art: 'lehrkraft', t };
    }
    if (p.phase < 2) for (const t of alle) {
      const g = l.experten[t], voll = g.map((_, x) => x).filter(x => g[x]), x = voll.find(x => g[x].length === 1);
      if (x == null || voll.length < 2) continue;
      const id = g[x][0], ziel = voll.filter(y => y !== x).sort((a, b) => probe(id, { x: a }) - probe(id, { x: b }) || g[a].length - g[b].length)[0];
      if (probe(id, { x: ziel }) <= bruch(p, da, regeln)) return { art: 'zusammenlegen', t, id, x: ziel }; // sonst lieber allein als mit einer Sperre
    }
    return null;
  }
  function anwenden(p, v) {
    if (v.art === 'neu') p.leute[v.id] = { s: v.s, t: v.t, x: v.x };
    else if (v.art === 'aufloesen') for (const z of v.ziele) p.leute[z.id].s = z.s;
    else if (v.art === 'umlernen') Object.assign(p.leute[v.id], { t: v.t, x: v.x });
    else if (v.art === 'wechsel') p.leute[v.id].s = v.s;
    else if (v.art === 'helfer') p.helfer.push({ id: v.id, s: v.s });
    else if (v.art === 'lehrkraft') p.lehrkraft.push(v.t);
    else p.leute[v.id].x = v.x;
  }
  // Alle Schritte der Reihe nach, auf einer Kopie durchgespielt.
  function plan(p, da, regeln) {
    const q = JSON.parse(JSON.stringify(p)), schritte = [];
    if (gibtEs(p)) for (let v; schritte.length < 200 && (v = naechster(q, da, regeln));) { anwenden(q, v); schritte.push(v); }
    return { schritte, danach: q };
  }
  // Zwei Personen tauschen. Vor dem Start den ganzen Platz, später behält in den Stammgruppen jede Person ihr Thema.
  function tauschen(p, a, b, inExperten) {
    const u = p.leute[a], v = p.leute[b], nur = inExperten || u.s === v.s ? ['t', 'x'] : p.phase ? ['s'] : ['s', 't', 'x'];
    for (const f of nur) [u[f], v[f]] = [v[f], u[f]];
  }

  /* ---------- QR-Code ---------- */
  // „p.“ am Anfang unterscheidet das Puzzle von einer einfachen Einteilung. Je Person: Thema, Parallelgruppe, Name. „+“ steht für Aushilfe, „-“ für „hört zu“.
  const name = (p, l, t, x) => BUCHSTABE[t] + (l.experten[t].filter(Boolean).length > 1 || x > 0 ? x + 1 : '');
  function packen(kurs, tag, p, da, namen) {
    const l = lage(p, da), kurz = i => name(p, l, p.leute[i].t, p.leute[i].x);
    const wer = (i, plus) => plus + (p.leute[i].t < 0 ? '-0' : kurz(i).padEnd(2, '0')) + K.sauber(namen[i]);
    const kopf = [kurs, tag, p.lehrkraft.map(t => BUCHSTABE[t]).join(''), ...Array.from({ length: p.n }, (_, t) => (p.themen[t] || '').slice(0, 40))].map(K.sauber);
    return 'p.' + K.b64(new TextEncoder().encode([kopf, ...l.stamm.map((g, s) => [...g.map(i => wer(i, '')), ...l.helfer[s].map(i => wer(i, '+'))])].map(z => z.join('\t')).join('\n')));
  }
  function lesen(t) {
    try {
      if (!t.startsWith('p.') || t.length > 6000) return null;
      const [kopf, ...z] = new TextDecoder('utf-8', { fatal: true }).decode(K.vonB64(t.slice(2))).split('\n'), [kurs, tag, lehrkraft, ...themen] = kopf.split('\t');
      const gruppen = z.slice(0, 60).map(x => x.split('\t').map(y => /^(\+?)([A-H-])(\d)(.+)$/.exec(y)).filter(Boolean).map(m => ({ hilft: !!m[1], t: BUCHSTABE.indexOf(m[2]), x: +m[3], n: K.sauber(m[4]).slice(0, 60) })));
      return tag && themen.length <= 8 && gruppen.flat().length ? { kurs: K.sauber(kurs).slice(0, 60), tag: K.sauber(tag).slice(0, 20), lehrkraft: [...lehrkraft].map(b => BUCHSTABE.indexOf(b)).filter(i => i >= 0), themen: themen.map(x => K.sauber(x).slice(0, 40)), gruppen } : null;
    } catch (e) { return null; }
  }
  global.Puzzle = { anwenden,  BUCHSTABE, neu, von, gibtEs, stammZahl, lage, bruch, verteilen, setzen, plan, tauschen, name, packen, lesen };
})(window);
