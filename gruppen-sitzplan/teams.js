/* Namen aus Kursteams holen. Anmeldung direkt bei Microsoft (OAuth mit PKCE), das Zugriffstoken bleibt nur im Arbeitsspeicher. */
(function (global) {
  'use strict';
  const GRAPH = 'https://graph.microsoft.com/v1.0', MERKER = 'gruppen-sitzplan-anmeldung';
  const RECHTE = ['Team.ReadBasic.All', 'TeamMember.Read.All', 'User.ReadBasic.All'].map(r => 'https://graph.microsoft.com/' + r).join(' ');
  const konfig = () => global.KONFIG || {};
  const basis = () => 'https://login.microsoftonline.com/' + encodeURIComponent(konfig().tenant) + '/oauth2/v2.0/';
  const zurueck = () => location.origin + location.pathname.replace(/index\.html$/, '');
  const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const zufallstext = () => b64(crypto.getRandomValues(new Uint8Array(32)));
  let token = '';

  const bereit = () => !!(konfig().clientId && konfig().tenant && location.protocol.startsWith('http'));
  async function anmelden() {
    const m = { state: zufallstext(), pruefer: zufallstext() };
    sessionStorage.setItem(MERKER, JSON.stringify(m));
    const probe = b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(m.pruefer)));
    location.assign(basis() + 'authorize?' + new URLSearchParams({ client_id: konfig().clientId, response_type: 'code', redirect_uri: zurueck(), response_mode: 'fragment', scope: RECHTE, state: m.state, code_challenge: probe, code_challenge_method: 'S256' }));
  }
  function fehlertext(t) {
    if (/AADSTS(65001|90094|90095|650\d\d)|consent_required/.test(t)) return 'Für den Teams-Import fehlt noch die Freigabe durch die Administration eurer Schule.';
    if (/access_denied/.test(t)) return 'Die Anmeldung bei Microsoft wurde abgebrochen oder nicht erlaubt.';
    return 'Die Anmeldung bei Microsoft hat nicht geklappt. Bitte noch einmal versuchen.';
  }
  // Nach der Rückkehr von Microsoft: true, wenn angemeldet; false, wenn es keine Rückkehr war.
  async function rueckkehr() {
    const p = new URLSearchParams(location.hash.slice(1));
    if (!p.has('state') || !(p.has('code') || p.has('error'))) return false;
    history.replaceState(null, '', location.pathname + location.search);
    let m = null; try { m = JSON.parse(sessionStorage.getItem(MERKER)); } catch (e) { /* unten geprüft */ }
    sessionStorage.removeItem(MERKER);
    if (!m || m.state !== p.get('state')) throw new Error(fehlertext(''));
    if (p.has('error')) throw new Error(fehlertext(p.get('error') + ' ' + p.get('error_description')));
    const a = await fetch(basis() + 'token', { method: 'POST', body: new URLSearchParams({ client_id: konfig().clientId, grant_type: 'authorization_code', code: p.get('code'), redirect_uri: zurueck(), code_verifier: m.pruefer, scope: RECHTE }) });
    const j = await a.json();
    if (!a.ok || !j.access_token) throw new Error(fehlertext(j.error + ' ' + j.error_description));
    token = j.access_token; return true;
  }
  async function graph(url, opt = {}) {
    if (!url.startsWith(GRAPH + '/')) throw new Error('Unerwartete Adresse.');
    const a = await fetch(url, { ...opt, headers: { Authorization: 'Bearer ' + token, ...(opt.body ? { 'Content-Type': 'application/json' } : {}) } });
    if (a.status === 401) { token = ''; throw new Error('Die Anmeldung ist abgelaufen. Bitte noch einmal auf „Aus Teams holen“ tippen.'); }
    if (a.status === 403) throw new Error('Microsoft hat den Zugriff auf die Mitglieder nicht erlaubt.');
    if (a.status === 429) throw new Error('Microsoft bremst gerade zu viele Anfragen. Bitte in einer Minute noch einmal versuchen.');
    if (!a.ok) throw new Error('Microsoft hat nicht wie erwartet geantwortet (' + a.status + ').');
    return a.json();
  }
  async function alle(url) { const l = []; while (url) { const j = await graph(url); l.push(...j.value); url = j['@odata.nextLink']; } return l; }

  // „26-27_8m_Erdkunde“ -> { jahr: '26-27', name: '8m Erdkunde' }
  function teamName(t) {
    const m = /^(\d\d-\d\d)[_\s]+(.+)$/.exec(t);
    return { jahr: m ? m[1] : '', name: (m ? m[2] : t).replace(/[_\s]+/g, ' ').trim() };
  }
  function schuljahr(d = new Date()) { const j = d.getFullYear() % 100 - (d.getMonth() < 7 ? 1 : 0); return String(j).padStart(2, '0') + '-' + String(j + 1).padStart(2, '0'); }
  async function liste() {
    return (await alle(GRAPH + '/me/joinedTeams')).map(t => ({ id: t.id, ...teamName(t.displayName) }))
      .sort((a, b) => b.jahr.localeCompare(a.jahr) || a.name.localeCompare(b.name, 'de', { numeric: true }));
  }
  function ausAnzeige(t) {
    t = String(t || '').trim(); const k = t.indexOf(',');
    if (k > 0) return { nach: t.slice(0, k).trim(), vor: t.slice(k + 1).trim() };
    const l = t.split(/\s+/), nach = l.length > 1 ? l.pop() : ''; return { vor: l.join(' '), nach };
  }
  // Besitzer sind Lehrkräfte und bleiben draußen.
  async function mitglieder(team) {
    const m = (await alle(`${GRAPH}/teams/${encodeURIComponent(team.id)}/members`)).filter(x => !(x.roles || []).includes('owner') && x.userId);
    const genau = {};
    for (let i = 0; i < m.length; i += 20) {
      const r = await graph(GRAPH + '/$batch', { method: 'POST', body: JSON.stringify({ requests: m.slice(i, i + 20).map((x, n) => ({ id: String(n), method: 'GET', url: `/users/${x.userId}?$select=id,givenName,surname` })) }) });
      for (const a of r.responses) if (a.status === 200 && a.body.givenName && a.body.surname) genau[a.body.id] = { vor: a.body.givenName, nach: a.body.surname };
    }
    return { name: team.name, sus: m.map(x => ({ ...(genau[x.userId] || ausAnzeige(x.displayName)), uid: 'ms:' + x.userId })) };
  }
  global.Teams = { bereit, anmelden, rueckkehr, liste, mitglieder, teamName, schuljahr, ausAnzeige, angemeldet: () => !!token };
})(window);
