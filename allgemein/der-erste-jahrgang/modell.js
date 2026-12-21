/* Der erste Jahrgang – Rechenmodell (ohne Oberfläche)
   Erzeugt einen erfundenen Jahrgang nach APO-GOSt (2027), verteilt Leistungsnachweise nach den
   Festlegungen der Schule und prüft jede Laufbahn gegen die Verordnung.
   Regeln tragen ihre Fundstelle. Alles, was nicht in der Verordnung steht, ist als ANNAHME markiert. */
(function (root) {
  "use strict";

  // Halbjahre: 0 EF.1 · 1 EF.2 · 2 Q1.1 · 3 Q1.2 · 4 Q2.1 · 5 Q2.2
  const HJ = ["EF.1", "EF.2", "Q1.1", "Q1.2", "Q2.1", "Q2.2"];

  // Aufgabenfelder nach § 7 Abs. 1. Religionslehre und Sport gehören zu keinem Aufgabenfeld.
  const FAECHER = {
    D: { name: "Deutsch", af: 1 },
    E: { name: "Englisch", af: 1, fs: true, modern: true },
    F: { name: "Französisch", af: 1, fs: true, modern: true },
    L: { name: "Latein", af: 1, fs: true },
    KU: { name: "Kunst", af: 1 },
    MU: { name: "Musik", af: 1 },
    GE: { name: "Geschichte", af: 2 },
    EK: { name: "Geographie", af: 2 },
    SW: { name: "Sozialwissenschaften", af: 2 },
    PA: { name: "Erziehungswissenschaft", af: 2 },
    PL: { name: "Philosophie", af: 2 },
    M: { name: "Mathematik", af: 3 },
    BI: { name: "Biologie", af: 3, nw: true },
    CH: { name: "Chemie", af: 3, nw: true },
    PH: { name: "Physik", af: 3, nw: true },
    IF: { name: "Informatik", af: 3 },
    RE: { name: "Religionslehre", af: 0 },
    SP: { name: "Sport", af: 0 }
  };

  // ANNAHMEN: Angebot und Beliebtheit an einer erfundenen Schule
  const LK_ANGEBOT = { D: 14, E: 22, M: 16, GE: 14, EK: 14, PA: 14, SW: 12, BI: 20, CH: 6, PH: 8 };
  const GEW = {
    kunst: { KU: 62, MU: 38 },
    gw: { GE: 22, EK: 24, SW: 22, PA: 24, PL: 8 },
    nw: { BI: 60, CH: 20, PH: 20 },
    neunt: { F: 16, L: 12, IF: 30, BI: 14, CH: 14, PH: 14 },
    wahl: { GE: 14, EK: 14, SW: 14, PA: 16, PL: 8, BI: 10, CH: 6, PH: 6, IF: 8, KU: 8, MU: 6, F: 4 },
    fuenft: { D: 5, E: 5, M: 3, F: 3, L: 2, KU: 12, MU: 8, GE: 13, EK: 15, SW: 13, PA: 14, PL: 7, RE: 9, BI: 14, CH: 6, PH: 6, IF: 10 },
    abi: { D: 16, E: 18, M: 14, F: 4, L: 3, KU: 7, MU: 4, GE: 13, EK: 15, SW: 13, PA: 14, PL: 7, RE: 8, BI: 15, CH: 6, PH: 6, IF: 7 }
  };

  const STANDARD = {
    n: 96, seed: 2030,
    // Zeitliche Verortung der GKL je Aufgabenfeld (Schulleitung, VV 14.2.2 und 14.3.3)
    ef: { 1: [0, 1], 2: [0, 1], 3: [0, 1] },
    q: { 1: [2, 3, 4], 2: [2, 3, 4], 3: [2, 3, 4] },
    // Zahl der Nachweise je Halbjahr in der EF (Fachkonferenz, § 14 Abs. 2, VV 14.2.2)
    nGW: 2, nNW: 2,
    // Mündliche Kommunikationsprüfung (Schule, § 14 Abs. 4)
    mkpEF: null, mkpQ: 3,
    // Referenzfächer der Projektkurse
    ref: ["EK", "BI", "KU", "GE", "D"]
  };

  function zufall(seed) { // mulberry32
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function mische(a, b) {
    let h = Math.imul(a ^ 0x9E3779B9, 0x85EBCA6B) ^ Math.imul(b + 1, 0xC2B2AE35);
    h ^= h >>> 13; h = Math.imul(h, 0x27D4EB2F); return (h ^ (h >>> 15)) >>> 0;
  }
  function ziehe(r, gew, ohne) {
    const k = Object.keys(gew).filter(f => !ohne.includes(f));
    let x = r() * k.reduce((s, f) => s + gew[f], 0);
    for (const f of k) { x -= gew[f]; if (x <= 0) return f; }
    return k[k.length - 1];
  }
  // Persönliche Rangfolge: beliebte Fächer liegen häufiger vorn
  function vorliebe(r, gew) {
    const o = {};
    for (const f of Object.keys(gew)) o[f] = Math.log(gew[f]) - Math.log(-Math.log(r() * 0.999998 + 1e-6));
    return o;
  }

  /* ---------- Belegung ---------- */

  const summe = b => Object.values(b.gk).reduce((s, x) => s + (x[0] ? 2 : 0) + (x[1] ? 2 : 0), 0)
    + b.zusatz.length * 2 + 2; // + zwei Halbjahreskurse Projektkurs (§ 11 Abs. 2)

  // Pflichtbelegung der Q-Phase; Wert je Fach: [erstes Jahr, zweites Jahr]
  function belege(p, lk, abi, weg, ref) {
    const gk = {};
    const plus = (f, a, b) => { const x = gk[f] || [false, false]; gk[f] = [x[0] || a, x[1] || b]; };
    [p.gw, p.nw, p.neunt, p.fs, "D", "M", "SP"].forEach(f => plus(f, true, true)); // § 11 Abs. 3 Nr. 1, 2; Abs. 4 Nr. 1; Abs. 5, 6, 8
    plus(p.kunst, true, false);               // § 11 Abs. 3 Nr. 4: zwei Kurse
    plus(p.re, true, false);                  // § 11 Abs. 7: zwei Kurse
    lk.forEach(f => plus(f, true, true));
    plus(abi[0], true, true); plus(abi[1], true, true);
    if (weg === "PK") plus(abi[2], true, false);   // § 26 Abs. 2: zwei Kurse Referenzfach + zwei Projektkurs
    else if (weg === "GK") plus(abi[2], true, true);
    plus(ref, true, false);                   // § 11 Abs. 9: im ersten Jahr mit schriftlichen Arbeiten
    const b = { gk, zusatz: [] };
    const zus = () => { b.zusatz = ["GE", "SW"].filter(f => !(gk[f] && gk[f][0])); }; // § 11 Abs. 4 Nr. 2–5
    zus();
    if (summe(b) > 40) return null;
    // Auffüllen auf genau 40 Kurse (§ 11 Abs. 2, § 26 Abs. 1), nur als Folgekurse
    for (const f of p.auffuellen) {
      for (const jahr of [0, 1]) {
        if (summe(b) >= 40) break;
        const x = gk[f] || [false, false];
        if (x[jahr] || (jahr === 1 && !x[0])) continue;
        x[jahr] = true; gk[f] = x; zus();
      }
    }
    return summe(b) === 40 ? b : null;
  }

  const abdeckt = {
    1: f => f === "D" || FAECHER[f].fs,                    // § 12 Abs. 1 Satz 2
    2: f => FAECHER[f].af === 2 || f === "RE",             // § 12 Abs. 6
    3: f => FAECHER[f].af === 3
  };
  function abiGueltig(fs) {
    if (new Set(fs).size !== 5) return false;
    if (![1, 2, 3].every(a => fs.some(abdeckt[a]))) return false;
    const kern = (fs.includes("D") ? 1 : 0) + (fs.includes("M") ? 1 : 0) + (fs.some(f => FAECHER[f].fs) ? 1 : 0);
    return kern >= 2;                                      // § 12 Abs. 2
  }

  function person(seed, i, angebot) {
    const r = zufall(mische(seed, i));
    const p = { i };
    p.nameIdx = r();
    p.fs = r() < 0.95 ? "E" : "F";
    p.kunst = ziehe(r, GEW.kunst, []);
    p.re = r() < 0.8 ? "RE" : "PL";                        // § 8 Abs. 4
    p.gw = ziehe(r, GEW.gw, p.re === "PL" ? ["PL"] : []);
    p.nw = ziehe(r, GEW.nw, []);
    p.neunt = ziehe(r, GEW.neunt, [p.fs, p.nw]);           // § 8 Abs. 2 Satz 2
    const pflicht = ["D", "M", p.fs, p.kunst, p.gw, p.nw, p.re, "SP", p.neunt];
    p.wahl = ziehe(r, GEW.wahl, pflicht);                  // § 8 Abs. 5
    p.ef = pflicht.concat(p.wahl);
    const lkV = vorliebe(r, LK_ANGEBOT), abiV = vorliebe(r, GEW.abi), refV = vorliebe(r, GEW.fuenft);
    p.gklV = vorliebe(r, Object.fromEntries(Object.keys(FAECHER).map(f => [f, 1])));
    p.hjV = [0, 1, 2, 3].map(() => HJ.map(() => r()));
    const w = r();
    const wege = w < 0.60 ? ["PK", "GK"] : w < 0.97 ? ["GK", "PK"] : ["BLL", "GK", "PK"];
    p.auffuellen = r() < 0.5 ? [p.re, p.kunst, p.wahl] : [p.wahl, p.re, p.kunst];
    p.efZusatz = p.ef.filter(f => FAECHER[f].af >= 2 && f !== p.gw && f !== p.nw && f !== "M" && r() < 0.3);

    const lks = p.ef.filter(f => f in LK_ANGEBOT);
    const paare = [];
    lks.forEach((a, x) => lks.slice(x + 1).forEach(b => {
      if ([a, b].some(f => f === "D" || f === "M" || f === p.fs || FAECHER[f].nw)) // § 12 Abs. 5
        paare.push({ f: [a, b], s: lkV[a] + lkV[b] });
    }));
    paare.sort((a, b) => b.s - a.s);
    for (const paar of paare) {
      const rest = p.ef.filter(f => !paar.f.includes(f) && f !== "SP");
      const tripel = [];
      rest.forEach((a, x) => rest.slice(x + 1).forEach(b => rest.forEach(c => {
        if (c === a || c === b) return;
        const alle = [...paar.f, a, b, c];
        if (abiGueltig(alle)) tripel.push({ f: abiV[a] > abiV[b] ? [a, b, c] : [b, a, c], s: abiV[a] + abiV[b] + refV[c] });
      })));
      tripel.sort((a, b) => b.s - a.s);
      for (const weg of wege) for (const t of tripel) {
        let refs;
        if (weg === "PK") refs = angebot.includes(t.f[2]) ? [t.f[2]] : [];
        else refs = angebot.filter(f => p.ef.includes(f) && f !== t.f[2]) // eigener Weg: Projektkurs in einem anderen Fach
          .sort((a, b) => refV[b] - refV[a]);
        for (const ref of refs) {
          const b = belege(p, paar.f, t.f, weg, ref);
          if (!b) continue;
          Object.assign(p, { lk: paar.f, abi: [...paar.f, ...t.f], weg, ref, gk: b.gk, zusatz: b.zusatz, dazu: [] });
          // § 14 Abs. 3 Nr. 2: mindestens drei Grundkursfächer mit schriftlichen Arbeiten, auch in Q2.1
          const zahl = () => Object.keys(p.gk).filter(f => !p.lk.includes(f) && schriftlich(p, f, 4)).length;
          for (const f of [p.nw, p.gw]) if (zahl() < 3 && !p.lk.includes(f) && !schriftlich(p, f, 4)) p.dazu.push(f);
          return p;
        }
      }
    }
    p.ohneRef = true; // kein passendes Referenzfach im Angebot
    return p;
  }

  /* ---------- Schriftlichkeit ---------- */

  function schriftlich(p, f, hj) {
    if (hj < 2) { // § 14 Abs. 2
      return f === "D" || f === "M" || f === p.gw || f === p.nw || (FAECHER[f].fs && p.ef.includes(f)) || p.efZusatz.includes(f);
    }
    if (p.ohneRef || !p.gk[f] || !p.gk[f][hj < 4 ? 0 : 1]) return false;
    if (p.lk.includes(f)) return true;
    const pflicht = ["D", "M", p.fs, p.neunt, p.abi[2], p.abi[3]];        // § 14 Abs. 3 Satz 2
    if (p.weg === "GK") pflicht.push(p.abi[4]);
    if (pflicht.includes(f) || p.dazu.includes(f)) return true;
    return hj < 4 && f === p.ref;                                          // § 14 Abs. 3: Referenzfach in Q1.1 und Q1.2
  }

  /* ---------- Leistungsnachweise ---------- */

  const nw = (k, g, m) => ({ k, g, m });

  function nachweise(p, s) {
    const N = HJ.map(() => ({}));
    p.gkl = []; p.ausgewichen = 0; p.ohnePlatz = []; p.keinFeld = []; p.extra = 0;
    // Einführungsphase
    for (const hj of [0, 1]) for (const f of p.ef) {
      if (!schriftlich(p, f, hj)) continue;
      const kern = f === "D" || f === "M" || FAECHER[f].fs;
      const anz = kern ? 2 : (FAECHER[f].af === 3 ? s.nNW : s.nGW);
      const m = FAECHER[f].modern && s.mkpEF === hj ? 1 : 0;
      N[hj][f] = nw(anz - m, 0, m);
    }
    const waehle = (af, fenster, faecher, efPhase) => {
      if (!faecher.length) { if (!efPhase) p.keinFeld.push(af); return; } // VV 14.3.3 Satz 4
      const rang = faecher.slice().sort((a, b) => wert(b) - wert(a));
      let erste = true;
      for (const f of rang) {
        const frei = fenster.filter(h => N[h][f] && N[h][f].k > 0
          && (efPhase || !N[h][f].m))   // Q-Phase: GKL + MKP ließe keine Klausur übrig (§ 14 Abs. 4 Satz 4)
          .sort((a, b) => p.hjV[af][a] - p.hjV[af][b]);
        if (frei.length) {
          const h = frei[0], x = N[h][f];
          if (efPhase && x.m) x.m = 0;                   // VV 14.4.2: GKL tritt an die Stelle der MKP
          else if (x.k > 1) x.k--;                       // GKL ist einer der beiden Nachweise
          else p.extra++;                                // VV 14.2.2: Klausur bleibt, GKL kommt hinzu
          x.g = 1;
          p.gkl.push({ af, f, hj: h });
          if (!erste) p.ausgewichen++;
          return;
        }
        erste = false;
      }
      p.ohnePlatz.push({ af, ef: efPhase });
    };
    const wert = f => p.gklV[f] + (p.weg === "GK" && p.abi[4] === f ? 8 : 0); // ANNAHME: 5. Fach zuerst
    const imFeld = (f, af) => FAECHER[f].af === af || (af === 2 && f === "RE"); // § 14 Abs. 2 Satz 6, Abs. 3
    for (const af of [1, 2, 3])
      waehle(af, s.ef[af], p.ef.filter(f => imFeld(f, af) && schriftlich(p, f, 0)), true);
    if (p.ohneRef) return (p.N = N);
    // Qualifikationsphase
    for (const hj of [2, 3, 4]) for (const f of Object.keys(p.gk)) {
      if (!schriftlich(p, f, hj)) continue;
      const m = FAECHER[f].modern && s.mkpQ === hj ? 1 : 0;  // § 14 Abs. 4 Satz 3
      N[hj][f] = nw(2 - m, 0, m);                            // § 14 Abs. 3
    }
    for (const af of [1, 2, 3])
      waehle(af, s.q[af], Object.keys(p.gk).filter(f => imFeld(f, af) && !p.lk.includes(f)
        && [2, 3, 4].some(h => schriftlich(p, f, h))), false);
    for (const f of p.abi.slice(0, 3)) N[5][f] = nw(1, 0, 0); // § 14 Abs. 3 letzter Satz
    return (p.N = N);
  }

  /* ---------- Prüfung jeder Laufbahn ---------- */

  function pruefe(p, s) {
    const z = [];
    const t = (text, stelle, ok) => z.push({ text, stelle, ok: !!ok });
    const ef = p.ef, hat = f => ef.includes(f);
    t("Neun Pflichtfächer und ein Wahlfach in der EF", "§ 8 Abs. 2, 5", new Set(ef).size === 10 && hat("D") && hat("M") && hat("SP")
      && ef.some(f => FAECHER[f].fs) && (hat("KU") || hat("MU")) && ef.some(f => FAECHER[f].af === 2) && ef.some(f => FAECHER[f].nw) && (hat("RE") || hat("PL")));
    if (p.ohneRef) { t("Referenzfach für den Projektkurs belegt", "§ 11 Abs. 9", false); return z; }
    const jahre = f => (p.gk[f] ? (p.gk[f][0] ? 2 : 0) + (p.gk[f][1] ? 2 : 0) : 0);
    const kurse = Object.keys(p.gk).reduce((a, f) => a + jahre(f), 0) + p.zusatz.length * 2 + 2;
    t("Genau 40 Kurse, davon acht Leistungskurse und zwei Projektkurs-Halbjahre", "§ 11 Abs. 2", kurse === 40 && p.lk.every(f => jahre(f) === 4) && p.lk.length === 2);
    t("Alle Fächer aus der EF fortgeführt, keine Lücke", "§ 11 Abs. 2", Object.keys(p.gk).every(f => hat(f) && p.gk[f][0]));
    t("Deutsch, Mathematik, Fremdsprache, Naturwissenschaft und Sport bis Q2.2", "§ 11 Abs. 3, 5, 8", ["D", "M", p.fs, p.nw, "SP"].every(f => jahre(f) === 4));
    t("Gesellschaftswissenschaft bis Q2.2, dazu Geschichte und Sozialwissenschaften", "§ 11 Abs. 4", jahre(p.gw) === 4 && ["GE", "SW"].every(f => jahre(f) >= 2 || p.zusatz.includes(f)));
    t("Neuntes Pflichtfach bis Q2.2", "§ 11 Abs. 6", jahre(p.neunt) === 4);
    t("Kunst oder Musik und Religionslehre oder Philosophie mit mindestens zwei Kursen", "§ 11 Abs. 3 Nr. 4, Abs. 7", jahre(p.kunst) >= 2 && jahre(p.re) >= 2);
    t("Fünf verschiedene Abiturfächer aus allen drei Aufgabenfeldern", "§ 12 Abs. 1, 6", new Set(p.abi).size === 5 && [1, 2, 3].every(a => p.abi.some(abdeckt[a])));
    t("Zwei der Fächer Deutsch, Mathematik, Fremdsprache im Abitur", "§ 12 Abs. 2", abiGueltig(p.abi));
    t("Mindestens ein Leistungskurs aus Deutsch, Mathematik, fortgeführter Fremdsprache oder Naturwissenschaft", "§ 12 Abs. 5", p.lk.some(f => f === "D" || f === "M" || f === p.fs || FAECHER[f].nw));
    const schr = p.weg === "BLL" ? p.abi.slice(0, 4) : p.abi;
    t("Abiturfächer in der EF belegt und in Q1 mit schriftlichen Arbeiten", "§ 12 Abs. 4", schr.every(f => hat(f) && schriftlich(p, f, 2) && schriftlich(p, f, 3)));
    t("Referenzfach in der EF belegt und in Q1 mit schriftlichen Arbeiten", "§ 11 Abs. 9", hat(p.ref) && schriftlich(p, p.ref, 2) && schriftlich(p, p.ref, 3));
    t("Projektkurs im Leistungskursfach führt nicht zum 5. Abiturfach", "§ 12 Abs. 1; VV 11.9", p.weg !== "PK" || (p.abi[4] === p.ref && !p.lk.includes(p.ref)));
    t("Mindestens drei Grundkursfächer mit schriftlichen Arbeiten", "§ 14 Abs. 3", [2, 3, 4].every(h => Object.keys(p.gk).filter(f => !p.lk.includes(f) && schriftlich(p, f, h)).length >= 3));
    const efG = p.gkl.filter(g => g.hj < 2), qG = p.gkl.filter(g => g.hj >= 2);
    t("EF: je Aufgabenfeld ein GKL", "§ 14 Abs. 2", [1, 2, 3].every(a => efG.filter(g => g.af === a).length === 1));
    t("Q1.1 bis Q2.1: je Aufgabenfeld ein GKL, sofern dort ein schriftlicher Grundkurs belegt ist", "§ 14 Abs. 3; VV 14.3.3",
      [1, 2, 3].every(a => p.keinFeld.includes(a) || qG.filter(g => g.af === a).length === 1) && qG.every(g => !p.lk.includes(g.f)));
    t("Neben jedem GKL mindestens eine Klausur im selben Fach und Halbjahr", "§ 14 Abs. 2, 4", p.gkl.every(g => p.N[g.hj][g.f].k >= 1));
    return z;
  }

  /* ---------- Jahrgang ---------- */

  const speicher = new Map();
  function jahrgang(s) {
    const angebot = s.ref.slice().sort();
    const key = s.seed + "|" + angebot.join();
    let basis = speicher.get(key);
    if (!basis) { if (speicher.size > 900) speicher.clear(); speicher.set(key, basis = []); }
    while (basis.length < s.n) basis.push(person(s.seed, basis.length, angebot));
    return basis.slice(0, s.n).map(b => { const p = Object.assign({}, b); nachweise(p, s); return p; });
  }

  // Wer sitzt im Kurs? art: "GK" oder "LK"
  const imKurs = (p, f, art, hj) => {
    if (hj < 2) return art === "GK" && p.ef.includes(f);
    if (p.ohneRef || !p.gk[f] || !p.gk[f][hj < 4 ? 0 : 1]) return false;
    return p.lk.includes(f) === (art === "LK");
  };
  // ANNAHME: Kurszahl nach dem Richtwert 19,5 (Handreichung Projektkurse S. 15 nennt ihn als Orientierung)
  const kursZahl = n => (n ? Math.max(1, Math.round(n / 19.5)) : 0);

  function fachLast(j, f, art) {
    return HJ.map((_, hj) => {
      const o = { sitzen: 0, k: 0, g: 0, m: 0, prod: 0 };
      for (const p of j) {
        if (hj >= 4 && !p.ohneRef && art === "GK" && p.ref === f) o.prod++;
        if (!imKurs(p, f, art, hj)) continue;
        o.sitzen++;
        const x = p.N[hj][f];
        if (x) { o.k += x.k; o.g += x.g; o.m += x.m; }
      }
      o.kurse = kursZahl(o.sitzen);
      return o;
    });
  }

  function kennzahlen(j) {
    const proHJ = HJ.map((_, h) => j.reduce((a, p) => a + p.gkl.filter(g => g.hj === h).length, 0));
    const drei = j.filter(p => HJ.some((_, h) => p.gkl.filter(g => g.hj === h).length === 3)).length;
    const doppel = j.filter(p => [2, 3, 4].some(h => p.gkl.filter(g => g.hj === h).length >= 2)).length; // nur Q-Phase
    let spitze = { wert: 0 };
    for (const f of Object.keys(FAECHER)) fachLast(j, f, "GK").forEach((o, hj) => {
      if (!o.kurse) return;
      const w = o.g / o.kurse; if (w > spitze.wert) spitze = { wert: w, f, hj };
    });
    return {
      proHJ, max: Math.max(...proHJ), gkl: proHJ.reduce((a, b) => a + b, 0), drei, doppel, spitze,
      extra: j.reduce((a, p) => a + p.extra, 0),
      ausgewichen: j.filter(p => p.ausgewichen).length,
      ohnePlatz: j.filter(p => p.ohnePlatz.length).length,
      ohneRef: j.filter(p => p.ohneRef).length,
      q21: j.filter(p => p.gkl.some(g => g.hj === 4)).length
    };
  }

  // Bandbreite: dieselbe Festlegung, viele erfundene Jahrgänge. Werte je Kurs.
  function bandbreite(s, f, laeufe) {
    const w = HJ.map(() => []);
    for (let i = 0; i < laeufe; i++) {
      const l = fachLast(jahrgang(Object.assign({}, s, { seed: 50000 + i })), f, "GK");
      l.forEach((o, h) => w[h].push(o.kurse ? o.g / o.kurse : 0));
    }
    return w.map(a => { a.sort((x, y) => x - y); const q = t => Math.round(a[Math.min(a.length - 1, Math.floor(t * a.length))]); return [q(0.1), q(0.9)]; });
  }

  root.Modell = { HJ, FAECHER, LK_ANGEBOT, STANDARD, jahrgang, pruefe, kennzahlen, fachLast, bandbreite, imKurs, kursZahl, schriftlich, abiGueltig };
})(typeof globalThis !== "undefined" ? globalThis : this);
