/* Merkmale neben der Nummer. Gruppen und Stammgruppen haben Farbe und Symbol, Expertengruppen eine Form ohne Farbe.
   So hat beim Gruppenpuzzle niemand zwei Farben oder zwei Symbole. Nummer oder Buchstabe steht immer dabei. */
(function (global) {
  'use strict';
  // Name, Fläche, Schrift darauf (Kontrast mindestens 4,5 : 1)
  const FARBEN = [['Blau', '#0069a8', '#fff'], ['Gelb', '#ffd500', '#000'], ['Rot', '#c81e2c', '#fff'], ['Grün', '#2e7d1e', '#fff'], ['Orange', '#f58a07', '#000'], ['Lila', '#7a3a9e', '#fff'], ['Türkis', '#45d0cf', '#000'], ['Rosa', '#f79ac8', '#000']];
  // Schlichte Symbole für Gruppen, damit es auch bei Farbsehschwäche und im Schwarz-Weiß-Druck klappt
  const SYMBOLE = [
    ['Stern', '<path d="M12 1l3.2 7.3 7.9.7-6 5.2 1.8 7.8-6.9-4.1L5.1 22l1.8-7.8-6-5.2 7.9-.7z"/>'],
    ['Herz', '<path d="M12 22C5 16.5 1 12.5 1 8a5.7 5.7 0 0 1 11-2.2A5.7 5.7 0 0 1 23 8c0 4.5-4 8.5-11 14z"/>'],
    ['Blitz', '<path d="M14 1L4 14h6l-2 9 12-14h-7z"/>'],
    ['Mond', '<path d="M15.5 1.5a11 11 0 1 0 7 14.5A9.5 9.5 0 0 1 15.5 1.5z"/>'],
    ['Haus', '<path d="M12 1.5L1 11.5h3V22h6v-7h4v7h6V11.5h3z"/>'],
    ['Tropfen', '<path d="M12 1c4 6 7.5 9.5 7.5 14a7.5 7.5 0 0 1-15 0C4.5 10.5 8 7 12 1z"/>'],
    ['Krone', '<path d="M1 5l5.5 5L12 3l5.5 7L23 5l-2.5 15h-17z"/>'],
    ['Pfeil', '<path d="M12 1l10 11h-6v11H8V12H2z"/>']
  ];
  const FORMEN = [
    '<circle cx="12" cy="12" r="10"/>', '<path d="M3 3h18v18H3z"/>', '<path d="M12 2l11 20H1z"/>', '<path d="M12 0l12 12-12 12L0 12z"/>',
    '<path d="M8 2h8v6h6v8h-6v6H8v-6H2V8h6z"/>', '<path d="M6 1.6h12L24 12l-6 10.4H6L0 12z"/>', '<path d="M1 18a11 11 0 0 1 22 0z"/>', '<path d="M2 1h20v13l-10 9-10-9z"/>'
  ];
  // Jede Farbe hat ihr festes Symbol. Ab der neunten Gruppe wiederholen sich die Farben, dann mit einem anderen Symbol.
  const symbol = i => SYMBOLE[(i + Math.floor(i / 8)) % 8];
  const farbe = i => { const [name, flaeche, schrift] = FARBEN[i % 8]; return { name: `${name}, ${symbol(i)[0]}`, flaeche, schrift }; };
  function svg(inhalt, klasse) {
    const n = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    n.setAttribute('viewBox', '0 0 24 24'); n.setAttribute('class', klasse); n.setAttribute('aria-hidden', 'true'); n.innerHTML = inhalt; return n;
  }
  const gruppe = i => { const f = farbe(i); return svg(`<rect width="24" height="24" rx="4" fill="${f.flaeche}"/><g fill="${f.schrift}" transform="translate(4 4) scale(.6667)">${symbol(i)[1]}</g>`, 'zeichen'); };
  // Nur das Symbol in der Schriftfarbe, für Flächen, die schon farbig sind
  const nurSymbol = i => svg(symbol(i)[1], 'zeichen zeichen--klein');
  const thema = t => svg(FORMEN[t % 8], 'zeichen zeichen--klein');
  global.Zeichen = { FARBEN, FORMEN, farbe, gruppe, nurSymbol, thema };
})(window);
