/* Namen aus WebUntis: Ein Lesezeichen läuft auf der WebUntis-Seite, auf der die Lehrkraft schon angemeldet ist, und öffnet dieses Werkzeug.
   Es kann nur zwei Seiten lesen, die das eigene Konto ohnehin sieht: „Mein Unterricht“ und „Schüler*innen im Unterricht“. Passwort und Sitzung
   bleiben bei WebUntis, übergeben werden nur Tabellentexte, direkt von Tab zu Tab. Es ändert in WebUntis nichts. */
(function (global) {
  'use strict';
  const K = global.Kern, SEITE = location.origin + location.pathname.replace(/[^/]*$/, '');
  // Läuft als Lesezeichen auf WebUntis und darf deshalb nichts von dieser Seite benutzen. Nach Änderungen muss das Lesezeichen neu angelegt werden.
  function bruecke(seite) {
    if (!/\.webuntis\.com$/.test(location.hostname)) { alert('Bitte erst WebUntis öffnen und anmelden, dann das Lesezeichen anklicken.'); return; }
    const ziel = new URL(seite).origin, w = window.open(seite + '#untis', 'gruppen-sitzplan');
    if (!w) { alert('Der Browser hat das neue Fenster blockiert. Bitte für WebUntis erlauben und noch einmal anklicken.'); return; }
    const tabelle = async (pfad, id) => {
      const a = await fetch('/WebUntis/' + pfad, { credentials: 'same-origin' }), t = a.ok && new DOMParser().parseFromString(await a.text(), 'text/html').getElementById(id);
      if (!t) return null;
      const text = n => n.textContent.replace(/\s+/g, ' ').trim();
      return { kopf: [...t.querySelectorAll('th')].map(text), zeilen: [...t.querySelectorAll('tbody tr')].map(z => {
        const v = /lessonstudentlist\?lsid=(\d+)&(?:amp;)?startDate=(\d+)/.exec(z.innerHTML); z.querySelectorAll('script, tooltip').forEach(s => s.remove());
        return { id: v ? [v[1], v[2]] : null, zellen: [...z.children].map(c => text(c) || (c.querySelector('[title]') || {}).title || '') };
      }) };
    };
    if (window.gruppenSitzplan) removeEventListener('message', window.gruppenSitzplan);
    window.gruppenSitzplan = async e => {
      if (e.source !== w || e.origin !== ziel || !e.data) return;
      const d = e.data, zahl = /^\d{1,12}$/; let t = null;
      try {
        if (d.untis === 'liste') t = await tabelle('lessonlist.do?my=true', 'lessonListForm.lessons');
        else if (d.untis === 'schueler' && zahl.test(d.id) && zahl.test(d.tag)) t = await tabelle('lessonstudentlist.do?lsid=' + d.id + '&startDate=' + d.tag, 'lessonStudentListForm.assignedStudents');
        else return;
      } catch (x) { /* t bleibt leer */ }
      w.postMessage({ untis: 'antwort', nr: d.nr, tabelle: t }, ziel);
    };
    addEventListener('message', window.gruppenSitzplan); w.focus();
  }
  const lesezeichen = () => 'javascript:' + encodeURIComponent('(' + bruecke + ')(' + JSON.stringify(SEITE) + ')');

  const VON = /^https:\/\/[\w-]+\.webuntis\.com$/; let nr = 0;
  const gerufen = () => location.hash === '#untis' && !!global.opener;
  function frage(inhalt) {
    return new Promise((ja, nein) => {
      const n = ++nr, fertig = f => { clearInterval(takt); clearTimeout(ende); removeEventListener('message', hoer); f(); };
      const hoer = e => { if (e.source !== global.opener || !(VON.test(e.origin)) || !e.data || e.data.untis !== 'antwort' || e.data.nr !== n) return; fertig(() => e.data.tabelle ? ja(e.data.tabelle) : nein(new Error('WebUntis hat keine Liste geliefert. Bist du dort noch angemeldet? Melde dich neu an und klicke noch einmal auf das Lesezeichen.'))); };
      // Die Frage enthält nichts Vertrauliches, deshalb darf sie an jede Adresse gehen. Antworten zählen nur von WebUntis.
      const senden = () => { try { global.opener.postMessage({ ...inhalt, nr: n }, '*'); } catch (e) { /* Zeitablauf meldet es */ } };
      const takt = setInterval(() => { if (!global.opener || global.opener.closed) fertig(() => nein(new Error('Der WebUntis-Tab ist geschlossen. Öffne ihn wieder und klicke noch einmal auf das Lesezeichen.'))); }, 500);
      const ende = setTimeout(() => fertig(() => nein(new Error('WebUntis antwortet nicht. Klicke dort noch einmal auf das Lesezeichen.'))), 20000);
      addEventListener('message', hoer); senden();
    });
  }
  const spalte = (t, name, sonst) => { const i = t.kopf.indexOf(name); return i < 0 ? sonst : i; };
  const eng = t => t.toLowerCase().replace(/[\s_.-]/g, '');
  const text = x => K.sauber(typeof x === 'string' ? x : '').slice(0, 80);
  function unterricht(t) {
    const s = { klasse: spalte(t, 'Klasse', 3), gruppe: spalte(t, 'Schülergruppe', 4), fach: spalte(t, 'Fach', 5) };
    const l = t.zeilen.filter(z => z.id).map(z => {
      const klassen = text(z.zellen[s.klasse]), gruppe = text(z.zellen[s.gruppe]), fach = text(z.zellen[s.fach]), vorn = gruppe || klassen;
      return { id: z.id[0], tag: z.id[1], klassen, name: !fach || eng(vorn).includes(eng(fach)) ? vorn || fach : vorn + ' ' + fach };
    });
    // Derselbe Kurs kann mehrmals im Plan stehen, auch als „Name_1“ neben „Name“. Einmal genügt.
    const grund = a => { const n = a.name.replace(/_\d{1,2}$/, ''); return l.some(b => b.name === n && b.klassen === a.klassen) ? n : a.name; };
    return l.filter((a, i) => a.name && a.name === grund(a) && l.findIndex(b => b.name === a.name && b.klassen === a.klassen) === i).sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true }));
  }
  function schueler(t, mitGeschlecht, heute = new Date()) {
    const s = { nach: spalte(t, 'Familienname', 2), vor: spalte(t, 'Vorname', 3), g: spalte(t, 'Geschlecht', 4), aus: spalte(t, 'Austrittsdatum', 7) };
    const weg = d => { const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(d || ''); return !!m && new Date(+m[3], m[2] - 1, +m[1] + 1) <= heute; };
    return t.zeilen.filter(z => z.zellen.length > s.aus && !weg(z.zellen[s.aus])).map(z => ({ vor: text(z.zellen[s.vor]), nach: text(z.zellen[s.nach]), ...(mitGeschlecht ? { g: text(z.zellen[s.g]) } : {}) })).filter(x => x.vor || x.nach);
  }
  const liste = async () => unterricht(await frage({ untis: 'liste' }));
  const holen = async (u, mitGeschlecht) => ({ name: u.name, sus: schueler(await frage({ untis: 'schueler', id: u.id, tag: u.tag }), mitGeschlecht) });
  global.Untis = { lesezeichen, gerufen, liste, holen, unterricht, schueler };
})(window);
