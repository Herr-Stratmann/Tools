/* „Gruppen selbst bilden“: Nachrichten zwischen den Handys der Klasse und dem Gerät der Lehrkraft.
   Ohne eigenen Server zeigt das Handy einen QR-Code, den die Lehrkraft mit der Kamera einliest. Mit Server (konfig.js) kommen Einträge live an:
   Alles ist mit AES-GCM verschlüsselt. Der Schlüssel steht nur im QR-Code hinter dem „#“ und wird nie an einen Server geschickt. */
(function (global) {
  'use strict';
  const DAUER = 12 * 3600, enc = new TextEncoder(), dec = new TextDecoder();
  const server = () => String((global.KONFIG || {}).live || '').replace(/\/+$/, '');
  const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const roh = t => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const zufallstext = n => b64(crypto.getRandomValues(new Uint8Array(n)));
  const hash = async t => b64(await crypto.subtle.digest('SHA-256', enc.encode(t)));
  const jetzt = () => Math.floor(Date.now() / 1000);

  // Das Schluss-Geheimnis kennt nur die Lehrkraft, im QR-Code steht sein Hash. So kann niemand aus der Klasse die Runde beenden.
  async function neu() { const ende = zufallstext(16); return { k: zufallstext(16), ende, e: (await hash(ende)).slice(0, 16), start: jetzt(), stand: {}, herkunft: [], doppelt: [] }; }
  function link(r, groesse, text) {
    const p = new URLSearchParams({ k: r.k, e: r.e, s: r.start }); if (groesse) p.set('n', groesse); if (text) p.set('a', text);
    return location.origin + location.pathname.replace(/[^/]*$/, '') + 'eintragen/#' + p;
  }
  function ausLink(h) {
    const p = new URLSearchParams(h.replace(/^#/, '')), r = { k: p.get('k') || '', e: p.get('e') || '', start: parseInt(p.get('s'), 10), n: Math.min(12, parseInt(p.get('n'), 10) || 0), a: (p.get('a') || '').slice(0, 160) };
    return /^[\w-]{22}$/.test(r.k) && /^[\w-]{16}$/.test(r.e) && r.start > 0 ? r : null;
  }
  const abgelaufen = r => jetzt() > r.start + DAUER;
  const kanal = async r => server() + '/gs' + (await hash('kanal' + r.k)).slice(0, 30);
  const schluessel = r => crypto.subtle.importKey('raw', roh(r.k), 'AES-GCM', false, ['encrypt', 'decrypt']);
  async function senden(r, inhalt) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await schluessel(r), enc.encode(JSON.stringify(inhalt))));
    const alles = new Uint8Array(12 + c.length); alles.set(iv); alles.set(c, 12);
    const a = await fetch(await kanal(r), { method: 'POST', body: b64(alles), credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!a.ok) throw new Error(a.status === 429 ? 'Gerade tragen sich viele ein. Bitte kurz warten und noch einmal senden.' : 'Das Senden hat nicht geklappt. Bitte noch einmal versuchen.');
  }
  async function lesen(r, text) {
    try { const b = roh(text); return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, await schluessel(r), b.slice(12)))); } catch (e) { return null; } // Fremdes überlesen
  }
  async function beendet(r) {
    if (abgelaufen(r)) return true;
    if (!live()) return false;
    const a = await fetch(await kanal(r) + '/json?poll=1&since=' + (r.start - 60), { credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!a.ok) return false;
    for (const z of (await a.text()).split('\n')) {
      let m = null; try { m = JSON.parse(z); } catch (e) { continue; }
      if (m.event !== 'message') continue;
      const i = await lesen(r, m.message); if (i && typeof i.ende === 'string' && (await hash(i.ende)).slice(0, 16) === r.e) return true;
    }
    return false;
  }
  // Liefert eine Funktion zum Trennen. Die Nachrichten werden in der Reihenfolge ihres Eintreffens verarbeitet.
  async function hoeren(r, beiNachricht, beiStatus) {
    const q = new EventSource(await kanal(r) + '/sse?since=' + (r.start - 60)); let kette = Promise.resolve();
    q.onopen = () => beiStatus(true); q.onerror = () => beiStatus(false);
    q.onmessage = e => { kette = kette.then(async () => { let m = null; try { m = JSON.parse(e.data); } catch (x) { return; } if (m.event && m.event !== 'message') return; const i = await lesen(r, String(m.message || '')); if (i) beiNachricht(i); }); };
    return () => q.close();
  }
  const live = () => !!server();
  // Rückweg ohne Server: Inhalt des QR-Codes, den das Handy zeigt
  const code = (r, m) => 'GS1' + JSON.stringify([r.e, m.g, m.v, m.n]);
  function ausCode(r, t) { try { const [e, g, v, n] = JSON.parse(t.slice(3)); return t.startsWith('GS1') ? { fremd: e !== r.e, g, v, n } : null; } catch (x) { return null; } }
  const moeglich = () => location.protocol.startsWith('http') && !!(global.crypto && crypto.subtle);
  global.Runde = { neu, link, ausLink, abgelaufen, senden, lesen, beendet, hoeren, live, code, ausCode, moeglich, zufallstext, dienst: () => { try { return new URL(server()).host; } catch (e) { return ''; } } };
})(window);
