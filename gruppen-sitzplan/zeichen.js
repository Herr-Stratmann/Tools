/* Merkmale neben der Nummer. Gruppen und Stammgruppen haben Farbe und Symbol, Expertengruppen nur ihren Buchstaben.
   So hat beim Gruppenpuzzle niemand zwei Farben oder zwei Symbole. Nummer oder Buchstabe steht immer dabei. */
(function (global) {
  'use strict';
  // Farbe, Fläche, Schrift darauf (Kontrast mindestens 4,5 : 1), Symbol. Bewusst nur ganz einfache Symbole.
  const FARBEN = [
    ['Blau', '#0069a8', '#fff', 'Kreis', '<circle cx="12" cy="12" r="10.5"/>'],
    ['Rot', '#c81e2c', '#fff', 'Quadrat', '<path d="M2.5 2.5h19v19h-19z"/>'],
    ['Grün', '#2e7d1e', '#fff', 'Dreieck', '<path d="M12 2l11 20H1z"/>'],
    ['Gelb', '#ffd500', '#000', 'Stern', '<path d="M12 1l3.2 7.3 7.9.7-6 5.2 1.8 7.8-6.9-4.1L5.1 22l1.8-7.8-6-5.2 7.9-.7z"/>'],
    ['Rosa', '#f79ac8', '#000', 'Herz', '<path d="M12 22C5 16.5 1 12.5 1 8a5.7 5.7 0 0 1 11-2.2A5.7 5.7 0 0 1 23 8c0 4.5-4 8.5-11 14z"/>'],
    ['Lila', '#7a3a9e', '#fff', 'Kreuz', '<path d="M8 2h8v6h6v8h-6v6H8v-6H2V8h6z"/>'],
    ['Orange', '#f58a07', '#000', 'Raute', '<path d="M12 0l12 12-12 12L0 12z"/>'],
    ['Türkis', '#45d0cf', '#000', 'Pfeil', '<path d="M12 1l10 11h-6v11H8V12H2z"/>']
  ];
  // Jede Farbe hat ihr festes Symbol. Ab der neunten Gruppe wiederholen sich die Farben, dann mit einem anderen Symbol.
  const symbol = i => FARBEN[(i + Math.floor(i / 8)) % 8].slice(3);
  const farbe = i => { const [name, flaeche, schrift] = FARBEN[i % 8]; return { name: `${name}, ${symbol(i)[0]}`, flaeche, schrift }; };
  function svg(inhalt, klasse) {
    const n = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    n.setAttribute('viewBox', '0 0 24 24'); n.setAttribute('class', klasse); n.setAttribute('aria-hidden', 'true'); n.innerHTML = inhalt; return n;
  }
  const gruppe = i => { const f = farbe(i); return svg(`<rect width="24" height="24" rx="4" fill="${f.flaeche}"/><g fill="${f.schrift}" transform="translate(4 4) scale(.6667)">${symbol(i)[1]}</g>`, 'zeichen'); };
  // Nur das Symbol in der Schriftfarbe, für Flächen, die schon farbig sind
  const nurSymbol = i => svg(symbol(i)[1], 'zeichen zeichen--klein');
  global.Zeichen = { FARBEN, farbe, gruppe, nurSymbol };
})(window);
