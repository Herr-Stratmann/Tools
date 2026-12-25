(function () {
  /* ------------------------------------------------------------------
     QR-Code (Byte-Modus, Fehlerkorrektur M, bei langen Links L), ohne Fremdbibliothek. Gleicher Code wie in klausur-uhr/index.html.
     Verfahren nach ISO/IEC 18004, Aufbau wie in der Referenz von Project Nayuki.
     ------------------------------------------------------------------ */
  window.QR = (function () {
    var STUFEN = {
      M: { bits: 0,
        len: [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
        bloecke: [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49] },
      L: { bits: 1,
        len: [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
        bloecke: [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25] }
    };
    function rohModule(v) {
      var r = (16 * v + 128) * v + 64;
      if (v >= 2) { var n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v >= 7) r -= 36; }
      return r;
    }
    function datenWorte(v, st) { return Math.floor(rohModule(v) / 8) - st.len[v] * st.bloecke[v]; }
    function gfMul(x, y) {
      var z = 0;
      for (var i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; }
      return z;
    }
    function rsTeiler(grad) {
      var r = [], i, j, w = 1;
      for (i = 0; i < grad - 1; i++) r.push(0);
      r.push(1);
      for (i = 0; i < grad; i++) {
        for (j = 0; j < r.length; j++) { r[j] = gfMul(r[j], w); if (j + 1 < r.length) r[j] ^= r[j + 1]; }
        w = gfMul(w, 0x02);
      }
      return r;
    }
    function rsRest(daten, teiler) {
      var r = teiler.map(function () { return 0; });
      daten.forEach(function (b) {
        var f = b ^ r.shift(); r.push(0);
        teiler.forEach(function (c, i) { r[i] ^= gfMul(c, f); });
      });
      return r;
    }
    function ausrichtung(v, n) {
      if (v === 1) return [];
      var anz = Math.floor(v / 7) + 2, schritt = Math.floor((v * 8 + anz * 3 + 5) / (anz * 4 - 4)) * 2, r = [6];
      for (var p = n - 7; r.length < anz; p -= schritt) r.splice(1, 0, p);
      return r;
    }

    function kodieren(text) {
      var bytes = Array.from(new TextEncoder().encode(text)), v = 0, st = null;
      function passt(s) {
        for (var x = 1; x <= 40; x++) {
          if (4 + (x <= 9 ? 8 : 16) + 8 * bytes.length <= datenWorte(x, s) * 8) return x;
        }
        return 0;
      }
      v = passt(STUFEN.M); st = STUFEN.M;
      if (!v || v > 25) { var vl = passt(STUFEN.L); if (vl && (!v || vl < v)) { v = vl; st = STUFEN.L; } }
      if (!v) return null;

      var bits = [], i, j;
      function dazu(wert, n) { for (var b = n - 1; b >= 0; b--) bits.push((wert >>> b) & 1); }
      dazu(4, 4); dazu(bytes.length, v <= 9 ? 8 : 16); bytes.forEach(function (b) { dazu(b, 8); });
      var kap = datenWorte(v, st) * 8;
      dazu(0, Math.min(4, kap - bits.length));
      dazu(0, (8 - bits.length % 8) % 8);
      for (var fuell = 0xec; bits.length < kap; fuell ^= 0xec ^ 0x11) dazu(fuell, 8);
      var daten = [];
      for (i = 0; i < bits.length; i += 8) { var w = 0; for (j = 0; j < 8; j++) w = (w << 1) | bits[i + j]; daten.push(w); }

      var nb = st.bloecke[v], el2 = st.len[v], roh = Math.floor(rohModule(v) / 8);
      var kurz = nb - roh % nb, kurzLen = Math.floor(roh / nb), teiler = rsTeiler(el2), bloecke = [], pos = 0;
      for (i = 0; i < nb; i++) {
        var d = daten.slice(pos, pos + kurzLen - el2 + (i < kurz ? 0 : 1));
        pos += d.length;
        var ecc = rsRest(d, teiler);
        if (i < kurz) d.push(0);
        bloecke.push(d.concat(ecc));
      }
      var worte = [];
      for (i = 0; i < bloecke[0].length; i++) for (j = 0; j < nb; j++) if (i !== kurzLen - el2 || j >= kurz) worte.push(bloecke[j][i]);

      var n = v * 4 + 17, mod = [], fn = [];
      for (i = 0; i < n; i++) { mod.push(new Array(n).fill(false)); fn.push(new Array(n).fill(false)); }
      function setz(x, y, dunkel) { mod[y][x] = dunkel; fn[y][x] = true; }
      for (i = 0; i < n; i++) { setz(6, i, i % 2 === 0); setz(i, 6, i % 2 === 0); }
      [[3, 3], [n - 4, 3], [3, n - 4]].forEach(function (p) {
        for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) {
          var x = p[0] + dx, y = p[1] + dy;
          if (x >= 0 && x < n && y >= 0 && y < n) { var ab = Math.max(Math.abs(dx), Math.abs(dy)); setz(x, y, ab !== 2 && ab !== 4); }
        }
      });
      var ap = ausrichtung(v, n);
      for (i = 0; i < ap.length; i++) for (j = 0; j < ap.length; j++) {
        if ((i === 0 && j === 0) || (i === 0 && j === ap.length - 1) || (i === ap.length - 1 && j === 0)) continue;
        for (var ay = -2; ay <= 2; ay++) for (var ax = -2; ax <= 2; ax++) setz(ap[i] + ax, ap[j] + ay, Math.max(Math.abs(ax), Math.abs(ay)) !== 1);
      }
      function format(maske) {
        var dat = (st.bits << 3) | maske, rest = dat, q;
        for (q = 0; q < 10; q++) rest = (rest << 1) ^ ((rest >>> 9) * 0x537);
        var b = ((dat << 10) | rest) ^ 0x5412;
        function bit(x) { return ((b >>> x) & 1) !== 0; }
        for (q = 0; q <= 5; q++) setz(8, q, bit(q));
        setz(8, 7, bit(6)); setz(8, 8, bit(7)); setz(7, 8, bit(8));
        for (q = 9; q < 15; q++) setz(14 - q, 8, bit(q));
        for (q = 0; q < 8; q++) setz(n - 1 - q, 8, bit(q));
        for (q = 8; q < 15; q++) setz(8, n - 15 + q, bit(q));
        setz(8, n - 8, true);
      }
      format(0);
      if (v >= 7) {
        var rv = v, q;
        for (q = 0; q < 12; q++) rv = (rv << 1) ^ ((rv >>> 11) * 0x1f25);
        var vb = (v << 12) | rv;
        for (q = 0; q < 18; q++) { var bt = ((vb >>> q) & 1) !== 0, a = n - 11 + q % 3, c = Math.floor(q / 3); setz(a, c, bt); setz(c, a, bt); }
      }
      var idx = 0;
      for (var rechts = n - 1; rechts >= 1; rechts -= 2) {
        if (rechts === 6) rechts = 5;
        for (var vert = 0; vert < n; vert++) for (j = 0; j < 2; j++) {
          var x = rechts - j, hoch = ((rechts + 1) & 2) === 0, y = hoch ? n - 1 - vert : vert;
          if (!fn[y][x] && idx < worte.length * 8) { mod[y][x] = ((worte[idx >>> 3] >>> (7 - (idx & 7))) & 1) === 1; idx++; }
        }
      }
      var MASKEN = [
        function (x, y) { return (x + y) % 2 === 0; }, function (x, y) { return y % 2 === 0; },
        function (x) { return x % 3 === 0; }, function (x, y) { return (x + y) % 3 === 0; },
        function (x, y) { return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; },
        function (x, y) { return x * y % 2 + x * y % 3 === 0; },
        function (x, y) { return (x * y % 2 + x * y % 3) % 2 === 0; },
        function (x, y) { return ((x + y) % 2 + x * y % 3) % 2 === 0; }
      ];
      function maskieren(m) {
        for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) if (!fn[y][x] && MASKEN[m](x, y)) mod[y][x] = !mod[y][x];
      }
      function linie(get) {
        var p = 0, lauf = 1, q;
        for (q = 1; q <= n; q++) {
          if (q < n && get(q) === get(q - 1)) lauf++;
          else { if (lauf >= 5) p += lauf - 2; lauf = 1; }
        }
        for (q = 0; q + 7 <= n; q++) {
          if (get(q) && !get(q + 1) && get(q + 2) && get(q + 3) && get(q + 4) && !get(q + 5) && get(q + 6)) {
            var vor = true, nach = true;
            for (var s = 1; s <= 4; s++) { if (q - s >= 0 && get(q - s)) vor = false; if (q + 6 + s < n && get(q + 6 + s)) nach = false; }
            if (vor || nach) p += 40;
          }
        }
        return p;
      }
      function strafe() {
        var p = 0, dunkel = 0, x, y;
        for (y = 0; y < n; y++) p += linie(function (q) { return mod[y][q]; });
        for (x = 0; x < n; x++) p += linie(function (q) { return mod[q][x]; });
        for (y = 0; y < n - 1; y++) for (x = 0; x < n - 1; x++) {
          var c = mod[y][x];
          if (c === mod[y][x + 1] && c === mod[y + 1][x] && c === mod[y + 1][x + 1]) p += 3;
        }
        for (y = 0; y < n; y++) for (x = 0; x < n; x++) if (mod[y][x]) dunkel++;
        p += Math.max(0, Math.ceil(Math.abs(dunkel * 20 - n * n * 10) / (n * n)) - 1) * 10;
        return p;
      }
      var beste = 0, besteP = Infinity;
      for (var m = 0; m < 8; m++) {
        maskieren(m); format(m);
        var p = strafe();
        if (p < besteP) { besteP = p; beste = m; }
        maskieren(m);
      }
      maskieren(beste); format(beste);
      return mod;
    }

    function svg(text) {
      var mod = kodieren(text);
      if (!mod) return null;
      var n = mod.length, rand = 4, groesse = n + 2 * rand, d = '';
      for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) if (mod[y][x]) d += 'M' + (x + rand) + ' ' + (y + rand) + 'h1v1h-1z';
      var NS = 'http://www.w3.org/2000/svg';
      var s = document.createElementNS(NS, 'svg');
      s.setAttribute('viewBox', '0 0 ' + groesse + ' ' + groesse);
      s.setAttribute('shape-rendering', 'crispEdges');
      s.setAttribute('role', 'img');
      s.setAttribute('aria-label', 'QR-Code mit dem Link');
      var hg = document.createElementNS(NS, 'rect');
      hg.setAttribute('width', groesse); hg.setAttribute('height', groesse); hg.setAttribute('fill', '#fff');
      var pfad = document.createElementNS(NS, 'path');
      pfad.setAttribute('d', d); pfad.setAttribute('fill', '#000');
      s.append(hg, pfad);
      return s;
    }
    return { kodieren: kodieren, svg: svg };
  })();
})();
