// Inline SVG icons drawn for Demirci: filled, "engraved" silhouettes on a 24 grid.
// They inherit colour from `currentColor`, so CSS decides tint per context.

const P: Record<string, string> = {
  // straight arming sword, point up
  sword:
    '<path d="M12 1.5 14 5v10h-4V5z"/><path d="M6 15.2h12v2H6z"/><path d="M11 17.2h2v3.6h-2z"/><circle cx="12" cy="22" r="1.5"/>',
  // cut crystal = cevher
  gem: '<path d="M7 3h10l4 6-9 12L3 9z" opacity=".55"/><path d="M7 3h10l4 6H3zM12 21 8.2 9h7.6z"/>',
  // anvil
  anvil:
    '<path d="M3 6h13c2.8 0 5 1.6 5 3.5h-5c-1 1.6-2.4 2.6-4 3h0v3h3v2.5H6V15.5h3v-3C6 12 3.8 10 3 6z"/><path d="M5 19.5h13V22H5z"/>',
  // hammer
  hammer: '<path d="M4 4.5 9.5 2l3 2.5-1.5 1.8 1.2 1.2-2 2-1.2-1.2L7.5 10z"/><path d="m10.4 9.6 2-2 9 9.1a1.4 1.4 0 0 1-2 2z"/>',
  // podium / ranking
  rank: '<path d="M9 8h6v14H9z"/><path d="M2 13h6v9H2zM16 11h6v11h-6z" opacity=".7"/><path d="m12 1.2 1.3 2.7 2.9.4-2.1 2 .5 2.9L12 7.8 9.4 9.2l.5-2.9-2.1-2 2.9-.4z"/>',
  // enter fullscreen: four corner brackets
  fsOn: '<path d="M3 3h7v3H6v4H3zM21 3v7h-3V6h-4V3zM3 21v-7h3v4h4v3zM21 21h-7v-3h4v-4h3z"/>',
  fsOff: '<path d="M7 3h3v7H3V7h4zM14 3h3v4h4v3h-7zM3 14h7v7H7v-4H3zM14 14h7v3h-4v4h-3z"/>',
  close: '<path d="m5 3 7 7 7-7 2 2-7 7 7 7-2 2-7-7-7 7-2-2 7-7-7-7z"/>',
  flame: '<path d="M12 1.5c1 3.5 6.5 6.5 6.5 12.2A6.5 6.5 0 0 1 12 22a6.5 6.5 0 0 1-6.5-8.3c.6-2.5 2.6-3.6 2.9-6.2 1.6 1.2 2.1 3 2 4.6C12.6 10 13.4 6.6 12 1.5z"/><path d="M12 22a3.3 3.3 0 0 1-3.3-3.3c0-2.2 2.2-3.2 2.6-5.2 1.9 1.2 4 3 4 5.2A3.3 3.3 0 0 1 12 22z" opacity=".45"/>',
  // crossed swords = duel
  duel: '<path d="m3 2 9.2 9.2-1.8 1.8L1.2 3.8 1.5 2zM21 2l.3 1.8-9.2 9.2-1.8-1.8L19.5 2z" opacity=".95"/><path d="m5.3 14.8 3.9 3.9-1.4 1.4-1.2-1.2-2.4 2.4-1.4-1.4 2.4-2.4-1.2-1.2zM18.7 14.8l1.3 1.4-1.2 1.2 2.4 2.4-1.4 1.4-2.4-2.4-1.2 1.2-1.4-1.4z"/>',
  // two arrows = trade
  trade: '<path d="M3 7h13V3.5L22 9l-6 5.5V11H3z"/><path d="M21 17H8v3.5L2 15l6-5.5V13h13z" opacity=".6"/>',
  // wax seal
  seal: '<path d="M12 2.5l2 1.6 2.5-.4 1 2.3 2.3 1-.4 2.5 1.6 2-1.6 2 .4 2.5-2.3 1-1 2.3-2.5-.4-2 1.6-2-1.6-2.5.4-1-2.3-2.3-1 .4-2.5L2.5 12l1.6-2-.4-2.5 2.3-1 1-2.3 2.5.4z"/>',
  check: '<path d="m3 12.5 2.2-2.2L9.5 14.6 18.8 5.3 21 7.5 9.5 19z"/>',
  chain: '<path d="M9.2 14.8a4 4 0 0 1 0-5.6l3-3a4 4 0 0 1 5.6 5.6l-1.2 1.2-2.1-2.1 1.2-1.2a1 1 0 0 0-1.4-1.4l-3 3a1 1 0 0 0 0 1.4z"/><path d="M14.8 9.2a4 4 0 0 1 0 5.6l-3 3a4 4 0 0 1-5.6-5.6l1.2-1.2 2.1 2.1-1.2 1.2a1 1 0 0 0 1.4 1.4l3-3a1 1 0 0 0 0-1.4z" opacity=".7"/>',
  // horn-mouthed speaker with sound waves / struck through
  soundOn: '<path d="M3 9h4l5-4.5v15L7 15H3z"/><path d="M15 8.2a5 5 0 0 1 0 7.6l-1.4-1.4a3 3 0 0 0 0-4.8zM17.8 5.4a9 9 0 0 1 0 13.2l-1.4-1.4a7 7 0 0 0 0-10.4z"/>',
  soundOff: '<path d="M3 9h4l5-4.5v15L7 15H3z"/><path d="m14.6 9.4 1.4-1.4 2.3 2.3 2.3-2.3 1.4 1.4-2.3 2.3 2.3 2.3-1.4 1.4-2.3-2.3-2.3 2.3-1.4-1.4 2.3-2.3z"/>',
  // compass arrow, pointing up
  arrow: '<path d="M12 1.5 20 13h-5v9.5H9V13H4z"/>',
  talk:'<path d="M3 4h18v12h-9l-5 4.5V16H3z"/>',
};

export type IconName = keyof typeof P;

export function icon(name: IconName, cls = ''): SVGSVGElement {
  const t = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  t.setAttribute('viewBox', '0 0 24 24');
  t.setAttribute('aria-hidden', 'true');
  t.setAttribute('class', `ico ${cls}`.trim());
  t.innerHTML = P[name];
  return t;
}
