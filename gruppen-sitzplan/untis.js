/* Namen aus WebUntis: Ein Lesezeichen läuft auf der WebUntis-Seite, auf der die Lehrkraft schon angemeldet ist, und wechselt dann im selben Tab
   zu diesem Werkzeug. Das geht auch in Safari auf dem iPad, weil weder ein neues Fenster noch ein Tab im Hintergrund nötig ist.
   Gelesen werden nur „Mein Unterricht“ und „Schüler*innen im Unterricht“. Passwort und Sitzung bleiben bei WebUntis, dort wird nichts geändert.
   Die Namen stehen im Teil der Adresse hinter dem #. Den schickt der Browser an keinen Server, und die Seite entfernt ihn sofort. */
(function (global) {
  'use strict';
  const K = global.Kern, SEITE = location.origin + location.pathname.replace(/[^/]*$/, '');
  // Läuft auf WebUntis und darf nichts von dieser Seite benutzen. Nach Änderungen muss das Lesezeichen neu angelegt werden.
  async function bruecke(seite) {
    if (!/\.webuntis\.com$/.test(location.hostname)) { alert('Bitte erst WebUntis im Browser öffnen und anmelden, dann das Lesezeichen antippen.'); return; }
    if (document.getElementById('gruppen-sitzplan')) return;
    const info = document.createElement('div'); info.id = 'gruppen-sitzplan'; info.setAttribute('role', 'status');
    info.style.cssText = 'position:fixed;top:30%;left:50%;transform:translateX(-50%);z-index:2147483647;background:#fff;color:#111;border:3px solid #006b9a;padding:24px;font:18px sans-serif';
    info.textContent = 'Kurse werden gelesen …'; document.body.append(info);
    const text = n => n ? n.textContent.replace(/\s+/g, ' ').trim() || (n.querySelector('[title]') || {}).title || '' : '';
    const tabelle = async (pfad, id, namen) => {
      const a = await fetch('/WebUntis/' + pfad, { credentials: 'same-origin' }), t = a.ok && new DOMParser().parseFromString(await a.text(), 'text/html').getElementById(id);
      if (!t) throw 0;
      const html = [...t.querySelectorAll('tbody tr')].map(z => z.innerHTML); t.querySelectorAll('script, tooltip').forEach(s => s.remove());
      const kopf = [...t.querySelectorAll('th')].map(text), sp = namen.map(n => kopf.indexOf(n));
      if (sp[0] < 0) throw 0;
      return [...t.querySelectorAll('tbody tr')].map((z, i) => ({ html: html[i], w: sp.map(s => text(z.children[s])) }));
    };
    try {
      const l = (await tabelle('lessonlist.do?my=true', 'lessonListForm.lessons', ['Klasse', 'Schülergruppe', 'Fach'])).map(z => ({ w: z.w, v: /lessonstudentlist\?lsid=(\d+)&(?:amp;)?startDate=(\d+)/.exec(z.html) })).filter(z => z.v), aus = [];
      for (const z of l) {
        info.textContent = 'Kurs ' + (aus.length + 1) + ' von ' + l.length + ' wird gelesen …';
        aus.push([...z.w, (await tabelle('lessonstudentlist.do?lsid=' + z.v[1] + '&startDate=' + z.v[2], 'lessonStudentListForm.assignedStudents', ['Familienname', 'Vorname', 'Geschlecht', 'Austrittsdatum'])).map(s => s.w)]);
      }
      location.href = seite + '#untis=' + encodeURIComponent(JSON.stringify(aus));
    } catch (e) { alert('WebUntis hat keine Liste geliefert. Bist du noch angemeldet? Öffne „Unterricht“ und versuche es noch einmal.'); }
    info.remove();
  }
  const lesezeichen = () => 'javascript:' + encodeURIComponent('void(' + bruecke + ')(' + JSON.stringify(SEITE) + ')');

  const eng = t => t.toLowerCase().replace(/[\s_.-]/g, '');
  const text = x => K.sauber(typeof x === 'string' ? x : '').slice(0, 80);
  const weg = (d, heute) => { const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(d || ''); return !!m && new Date(+m[3], m[2] - 1, +m[1] + 1) <= heute; };
  // Liest den Teil hinter dem #. Ergebnis: [{ name, klassen, sus: [{ vor, nach, g }] }] oder null, wenn er beschädigt ist.
  function lesen(roh, heute = new Date()) {
    let d; try { d = JSON.parse(roh); } catch (e) { return null; }
    if (!Array.isArray(d)) return null;
    const l = d.slice(0, 100).filter(z => Array.isArray(z) && Array.isArray(z[3])).map(z => {
      const klassen = text(z[0]), gruppe = text(z[1]), fach = text(z[2]), vorn = gruppe || klassen;
      return { klassen, name: !fach || eng(vorn).includes(eng(fach)) ? vorn || fach : vorn + ' ' + fach,
        sus: z[3].slice(0, 200).filter(s => Array.isArray(s) && !weg(s[3], heute)).map(s => ({ nach: text(s[0]), vor: text(s[1]), g: text(s[2]) })).filter(s => s.vor || s.nach) };
    }).filter(u => u.name && u.sus.length);
    // Derselbe Kurs kann mehrmals im Plan stehen, auch als „Name_1“ neben „Name“. Einmal genügt, wenn dieselben Personen darin sind.
    const wer = u => u.sus.map(s => s.nach + '|' + s.vor).sort().join(), gleich = (a, b) => a.klassen === b.klassen && wer(a) === wer(b);
    const doppelt = (u, i) => l.some((b, j) => gleich(u, b) && ((b.name === u.name && j < i) || (b.name !== u.name && b.name === u.name.replace(/_\d{1,2}$/, ''))));
    return l.filter((u, i) => !doppelt(u, i)).sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true }));
  }
  global.Untis = { lesezeichen, lesen };
})(window);
