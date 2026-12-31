/* „Auslosen per QR-Code“ mit kleinem Server (server/platz.php): Alle scannen denselben Code, der Server vergibt die Plätze.
   Übertragen wird nur eine zufällige Gerätekennung, kein Name. Der Arbeitsauftrag steht im Link hinter dem „#“ und bleibt auf den Geräten. */
(function (global) {
  'use strict';
  const K = global.Kern, MERKER = 'auslosen-geraet', DAUER = 12 * 3600 * 1000;
  // Relative Adressen gelten ab dem Ordner „gruppen-sitzplan“, auch wenn die iPad-Seite fragt.
  const server = () => { const a = String((global.KONFIG || {}).auslosen || ''); return a && new URL(a, new URL('auslosen.js', skript)).href; };
  const skript = document.currentScript.src;
  const TEXTE = { beendet: 'Diese Auslosung ist beendet. Bitte den aktuellen QR-Code scannen.', voll: 'Der Server ist gerade voll. Bitte später noch einmal versuchen.', ordner: 'Der Server darf nichts speichern. Bitte die Schreibrechte des Ordners prüfen.' };
  // Einzige Stelle mit Serverkontakt. Ein anderer Zähler muss nur diese vier Fragen beantworten:
  // neu { anzahl } → { r, s }, platz { r, g } → { gruppe }, stand { r, s } → { zahl }, ende { r, s } → { ok }
  async function frage(inhalt) {
    let a, d = null;
    // Ohne eigenen Inhaltstyp, dann fragt der Browser nicht erst um Erlaubnis.
    try { a = await fetch(server(), { method: 'POST', body: JSON.stringify(inhalt), credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(10000) }); d = await a.json(); } catch (e) { /* unten gemeldet */ }
    if (a && a.ok && d) return d;
    throw Object.assign(new Error(d && TEXTE[d.fehler] || 'Der Server für die Auslosung antwortet nicht.'), { grund: d && d.fehler });
  }
  const neu = async anzahl => { const d = await frage({ was: 'neu', anzahl }); return { r: d.r, s: d.s, start: Date.now(), zahl: Array(anzahl).fill(0) }; };
  const stand = l => frage({ was: 'stand', r: l.r, s: l.s });
  const ende = l => frage({ was: 'ende', r: l.r, s: l.s });
  const kennung = () => K.b64(crypto.getRandomValues(new Uint8Array(16)));
  // Für alle ohne eigenes Gerät: Die Lehrkraft zieht einen Platz.
  const ziehen = async l => (await frage({ was: 'platz', r: l.r, g: kennung() })).gruppe;
  async function meinPlatz(r) {
    let g = kennung();
    try { const m = JSON.parse(localStorage.getItem(MERKER)); if (m && m.r === r) g = m.g; else localStorage.setItem(MERKER, JSON.stringify({ r, g })); } catch (e) { /* dann ohne Merken */ }
    return (await frage({ was: 'platz', r, g })).gruppe;
  }
  const link = (l, auftrag) => location.origin + location.pathname.replace(/[^/]*$/, '') + 'meine-gruppe/#l.' + l.r + (auftrag ? '.' + K.b64(new TextEncoder().encode(auftrag)) : '');
  function lesen(t) {
    const m = /^l\.([0-9a-f]{12})(?:\.([\w-]{1,700}))?$/.exec(t); if (!m) return null;
    let auftrag = ''; try { if (m[2]) auftrag = K.sauber(new TextDecoder().decode(K.vonB64(m[2]))).slice(0, 160); } catch (e) { /* dann ohne */ }
    return { r: m[1], auftrag };
  }
  global.Auslosen = { moeglich: () => location.protocol.startsWith('http') && !!server(), abgelaufen: l => Date.now() > l.start + DAUER, neu, stand, ende, ziehen, meinPlatz, link, lesen };
})(window);
