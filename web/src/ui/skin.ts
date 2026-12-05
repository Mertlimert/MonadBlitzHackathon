// Demirci's interface "skin": ornamented frames, rings and textures drawn as inline SVG.
// Each piece becomes a CSS custom property (data URI) on :root, so the stylesheet can
// use it in border-image (9-slice) or background. No outside images are needed; if a
// painted image is dropped into /public/ui later, CSS layers it on top.

const NS = 'xmlns="http://www.w3.org/2000/svg"';
const uri = (svg: string) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;

interface Metal {
  /** frame band, top → bottom */
  band: [string, string, string];
  /** trim metal (corner brackets, hairlines) light → dark */
  trim: [string, string, string];
  edge: string;
}

const IRON: Metal = { band: ['#575b63', '#2b2d32', '#1a1b1e'], trim: ['#f6dc9c', '#c9a35c', '#6e5124'], edge: '#070708' };
const BLOOD: Metal = { band: ['#5a3030', '#2c1516', '#190c0d'], trim: ['#ffb39a', '#c4503a', '#5e1a12'], edge: '#060303' };

/**
 * Window frame, 120×120, slice 40. Iron band with a bevel, brass hairline inside,
 * and an L-shaped brass corner bracket with a rivet and a curled filigree on each corner.
 */
function frame(m: Metal): string {
  const [b0, b1, b2] = m.band;
  const [t0, t1, t2] = m.trim;
  const corner = `
    <g id="c">
      <path d="M1 1H33L28.5 9.5H16Q9.5 9.5 9.5 16V28.5L1 33Z" fill="url(#tr)" stroke="${m.edge}" stroke-width="1.2"/>
      <path d="M3.2 3.2H29.5" stroke="${t0}" stroke-width="1" opacity=".7"/>
      <path d="M3.2 3.2V29.5" stroke="${t0}" stroke-width="1" opacity=".5"/>
      <path d="M33 4.5c4.5-.4 7.2 2.4 5.6 5-1.2 1.9-4 1.4-3.9-.6" fill="none" stroke="${t1}" stroke-width="1.5" stroke-linecap="round"/>
      <path d="M4.5 33c-.4 4.5 2.4 7.2 5 5.6 1.9-1.2 1.4-4-.6-3.9" fill="none" stroke="${t1}" stroke-width="1.5" stroke-linecap="round"/>
      <circle cx="6.2" cy="6.2" r="3.1" fill="url(#rv)" stroke="${m.edge}" stroke-width=".8"/>
      <path d="M16.5 13.3l2.2-2.2 2.2 2.2-2.2 2.2z" fill="${t2}"/>
      <path d="M13.3 16.5l2.2-2.2 2.2 2.2-2.2 2.2z" fill="${t2}" opacity=".8"/>
    </g>`;
  return `<svg ${NS} width="120" height="120" viewBox="0 0 120 120">
  <defs>
    <linearGradient id="bd" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${b0}"/><stop offset=".5" stop-color="${b1}"/><stop offset="1" stop-color="${b2}"/></linearGradient>
    <linearGradient id="tr" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${t0}"/><stop offset=".45" stop-color="${t1}"/><stop offset="1" stop-color="${t2}"/></linearGradient>
    <radialGradient id="rv" cx=".35" cy=".35" r=".7"><stop offset="0" stop-color="#fff6dc"/><stop offset=".4" stop-color="${t1}"/><stop offset="1" stop-color="${t2}"/></radialGradient>
    ${corner}
  </defs>
  <path fill-rule="evenodd" fill="url(#bd)" d="M1.5 1.5h117v117h-117zM16 16v88h88V16z"/>
  <path d="M2.5 2.5h115" stroke="#fff" stroke-opacity=".22"/>
  <path d="M2.5 2.5v115" stroke="#fff" stroke-opacity=".12"/>
  <path d="M117.5 3v114.5H3" stroke="#000" stroke-opacity=".55" fill="none"/>
  <path d="M7 7.5h106M7.5 7v106M112.5 7v106M7 112.5h106" stroke="#000" stroke-opacity=".35" stroke-dasharray="1 3"/>
  <rect x="15.5" y="15.5" width="89" height="89" fill="none" stroke="${m.edge}"/>
  <rect x="17.2" y="17.2" width="85.6" height="85.6" fill="none" stroke="${t1}" stroke-width="1.3"/>
  <rect x="19" y="19" width="82" height="82" fill="none" stroke="#000" stroke-opacity=".6" stroke-width="1.6"/>
  <rect x=".5" y=".5" width="119" height="119" fill="none" stroke="${m.edge}"/>
  <use href="#c"/>
  <use href="#c" transform="matrix(-1 0 0 1 120 0)"/>
  <use href="#c" transform="matrix(1 0 0 -1 0 120)"/>
  <use href="#c" transform="matrix(-1 0 0 -1 120 120)"/>
</svg>`;
}

/** small plate frame, 48×48, slice 16: bevelled iron rim, brass hairline, rivets */
function plate(m: Metal): string {
  const [b0, b1, b2] = m.band;
  const [t0, t1, t2] = m.trim;
  const rv = (x: number, y: number) => `<circle cx="${x}" cy="${y}" r="2.2" fill="url(#rv)" stroke="${m.edge}" stroke-width=".6"/>`;
  return `<svg ${NS} width="48" height="48" viewBox="0 0 48 48">
  <defs>
    <linearGradient id="bd" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${b0}"/><stop offset=".5" stop-color="${b1}"/><stop offset="1" stop-color="${b2}"/></linearGradient>
    <radialGradient id="rv" cx=".35" cy=".35" r=".7"><stop offset="0" stop-color="${t0}"/><stop offset=".5" stop-color="${t1}"/><stop offset="1" stop-color="${t2}"/></radialGradient>
  </defs>
  <path fill-rule="evenodd" fill="url(#bd)" d="M4 .8h40L47.2 4v40L44 47.2H4L.8 44V4zM8 8v32h32V8z"/>
  <path d="M4.5 1.8h39" stroke="#fff" stroke-opacity=".28"/>
  <path d="M4 .8h40L47.2 4v40L44 47.2H4L.8 44V4z" fill="none" stroke="${m.edge}" stroke-width="1.2"/>
  <rect x="7.5" y="7.5" width="33" height="33" fill="none" stroke="${m.edge}"/>
  <rect x="8.6" y="8.6" width="30.8" height="30.8" fill="none" stroke="${t1}" stroke-opacity=".85"/>
  ${rv(4.6, 4.6)}${rv(43.4, 4.6)}${rv(4.6, 43.4)}${rv(43.4, 43.4)}
</svg>`;
}

/** title plaque: notched ends with a brass rim and a diamond stud each side. 200×56, slice 0 46 */
function cartouche(m: Metal): string {
  const [b0, b1, b2] = m.band;
  const [t0, t1, t2] = m.trim;
  return `<svg ${NS} width="200" height="56" viewBox="0 0 200 56">
  <defs>
    <linearGradient id="bd" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${b0}"/><stop offset=".48" stop-color="${b1}"/><stop offset="1" stop-color="${b2}"/></linearGradient>
    <linearGradient id="tr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${t0}"/><stop offset=".5" stop-color="${t1}"/><stop offset="1" stop-color="${t2}"/></linearGradient>
  </defs>
  <path d="M26 2H174L186 10 198 28 186 46 174 54H26L14 46 2 28 14 10Z" fill="url(#tr)" stroke="${m.edge}" stroke-width="1.5"/>
  <path d="M29 6H171L181 13 191 28 181 43 171 50H29L19 43 9 28 19 13Z" fill="url(#bd)" stroke="${m.edge}"/>
  <path d="M30 8.5H170" stroke="#fff" stroke-opacity=".2"/>
  <path d="M32 47.5H168" stroke="#000" stroke-opacity=".5"/>
  <path d="M14 28l6-5 6 5-6 5z" fill="url(#tr)" stroke="${m.edge}" stroke-width=".8"/>
  <path d="M186 28l-6-5-6 5 6 5z" fill="url(#tr)" stroke="${m.edge}" stroke-width=".8"/>
</svg>`;
}

/** ribbon banner for the announcement ticker: forked tails. 160×40, slice 0 34 */
function ribbon(): string {
  return `<svg ${NS} width="160" height="40" viewBox="0 0 160 40">
  <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a2617"/><stop offset=".5" stop-color="#1f140c"/><stop offset="1" stop-color="#120b06"/></linearGradient></defs>
  <path d="M1 4H30V36H1L10 20Z" fill="#2a190d" stroke="#070403"/>
  <path d="M159 4H130V36H159L150 20Z" fill="#2a190d" stroke="#070403"/>
  <path d="M30 36l6 3V35zM130 36l-6 3V35z" fill="#0b0604"/>
  <path d="M22 1H138V35H22Z" fill="url(#g)" stroke="#070403"/>
  <path d="M22 3.5H138M22 32.5H138" stroke="#c9a35c" stroke-width="1.4"/>
  <path d="M22 5.5H138" stroke="#fff" stroke-opacity=".08"/>
</svg>`;
}

/** portrait medallion: brass ring with ticks and four studs around a dark well. 100×100 */
function medallion(): string {
  let ticks = '';
  for (let i = 0; i < 24; i++) ticks += `<path d="M50 4.6V9" transform="rotate(${i * 15} 50 50)"/>`;
  const stud = (a: number) => `<circle cx="50" cy="6.8" r="4" fill="url(#rv)" stroke="#070708" stroke-width=".8" transform="rotate(${a} 50 50)"/>`;
  return `<svg ${NS} width="100" height="100" viewBox="0 0 100 100">
  <defs>
    <linearGradient id="br" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f6dc9c"/><stop offset=".45" stop-color="#b8904b"/><stop offset="1" stop-color="#5a4019"/></linearGradient>
    <radialGradient id="rv" cx=".35" cy=".35" r=".7"><stop offset="0" stop-color="#fff6dc"/><stop offset=".45" stop-color="#c9a35c"/><stop offset="1" stop-color="#4a3412"/></radialGradient>
    <radialGradient id="w" cx=".5" cy=".35" r=".7"><stop offset="0" stop-color="#3b3e45"/><stop offset=".75" stop-color="#121316"/><stop offset="1" stop-color="#050506"/></radialGradient>
  </defs>
  <circle cx="50" cy="50" r="49" fill="#070708"/>
  <circle cx="50" cy="50" r="46.5" fill="url(#br)"/>
  <g stroke="#3a2a10" stroke-width="1.4" opacity=".7">${ticks}</g>
  <circle cx="50" cy="50" r="38" fill="#070708"/>
  <circle cx="50" cy="50" r="36.5" fill="none" stroke="#5a5f68" stroke-width="1.5"/>
  <circle cx="50" cy="50" r="35" fill="url(#w)"/>
  <path d="M22 38a30 30 0 0 1 56 0" fill="none" stroke="#fff" stroke-opacity=".1" stroke-width="2"/>
  ${stud(0)}${stud(90)}${stud(180)}${stud(270)}
</svg>`;
}

/** the action ring that seats the attack button: notched iron ring with eight brass studs. 140×140 */
function actionRing(): string {
  let notches = '';
  for (let i = 0; i < 8; i++) notches += `<path d="M66 1.5h8l-1 9h-6z" transform="rotate(${i * 45 + 22.5} 70 70)"/>`;
  let studs = '';
  for (let i = 0; i < 8; i++) studs += `<circle cx="70" cy="9.5" r="3.4" fill="url(#rv)" stroke="#070708" stroke-width=".8" transform="rotate(${i * 45} 70 70)"/>`;
  return `<svg ${NS} width="140" height="140" viewBox="0 0 140 140">
  <defs>
    <linearGradient id="ir" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#666b74"/><stop offset=".5" stop-color="#2c2e33"/><stop offset="1" stop-color="#141517"/></linearGradient>
    <radialGradient id="rv" cx=".35" cy=".35" r=".7"><stop offset="0" stop-color="#fff6dc"/><stop offset=".45" stop-color="#c9a35c"/><stop offset="1" stop-color="#4a3412"/></radialGradient>
  </defs>
  <circle cx="70" cy="70" r="68.5" fill="url(#ir)" stroke="#070708" stroke-width="1.5"/>
  <circle cx="70" cy="70" r="66" fill="none" stroke="#fff" stroke-opacity=".12"/>
  <g fill="#0b0b0c" opacity=".85">${notches}</g>
  <circle cx="70" cy="70" r="55" fill="#070708"/>
  <circle cx="70" cy="70" r="53.4" fill="none" stroke="#c9a35c" stroke-width="2"/>
  ${studs}
</svg>`;
}

/** 9-slice button skins, 64×40, slice 12 fill. `down` inverts the bevel for the pressed state. */
function button(top: string, mid: string, low: string, rim: string, hi: string, down = false): string {
  const g = down ? `<stop offset="0" stop-color="${low}"/><stop offset=".55" stop-color="${mid}"/><stop offset="1" stop-color="${top}"/>` : `<stop offset="0" stop-color="${top}"/><stop offset=".48" stop-color="${mid}"/><stop offset=".52" stop-color="${low}"/><stop offset="1" stop-color="${mid}"/>`;
  return `<svg ${NS} width="64" height="40" viewBox="0 0 64 40">
  <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">${g}</linearGradient></defs>
  <path d="M7 .8H57L63.2 7V33L57 39.2H7L.8 33V7Z" fill="#070708"/>
  <path d="M7.5 2.5H56.5L61.5 7.5V32.5L56.5 37.5H7.5L2.5 32.5V7.5Z" fill="${rim}"/>
  <path d="M8.5 4.5H55.5L59.5 8.5V31.5L55.5 35.5H8.5L4.5 31.5V8.5Z" fill="url(#g)" stroke="#000" stroke-opacity=".45"/>
  ${down ? `<path d="M9 6H55" stroke="#000" stroke-opacity=".45" stroke-width="2"/>` : `<path d="M9 5.6H55" stroke="${hi}" stroke-opacity=".75"/><path d="M9 34.3H55" stroke="#000" stroke-opacity=".4" stroke-width="1.4"/>`}
</svg>`;
}

/** fine grain for metal surfaces (dark speckle) */
function grain(alpha: number, freq = 0.85): string {
  return `<svg ${NS} width="180" height="180"><filter id="n" x="0" y="0"><feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 ${alpha} 0"/></filter><rect width="180" height="180" filter="url(#n)"/></svg>`;
}

/** parchment fibres: long brown streaks */
function fibres(): string {
  return `<svg ${NS} width="220" height="220"><filter id="n" x="0" y="0"><feTurbulence type="fractalNoise" baseFrequency=".012 .22" numOctaves="3" seed="4" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 .36  0 0 0 0 .23  0 0 0 0 .08  0 0 0 -.9 .62"/></filter><rect width="220" height="220" filter="url(#n)"/></svg>`;
}

let applied = false;
export function applySkin(): void {
  if (applied) return;
  applied = true;
  const vars: Record<string, string> = {
    '--sk-frame': frame(IRON),
    '--sk-frame-blood': frame(BLOOD),
    '--sk-plate': plate(IRON),
    '--sk-plate-blood': plate(BLOOD),
    '--sk-cartouche': cartouche(IRON),
    '--sk-cartouche-blood': cartouche(BLOOD),
    '--sk-ribbon': ribbon(),
    '--sk-medallion': medallion(),
    '--sk-ring': actionRing(),
    '--sk-btn-brass': button('#f8e2a6', '#d3a24e', '#a06e22', '#6e5124', '#fff8e0'),
    '--sk-btn-brass-down': button('#f8e2a6', '#c08d3c', '#7d5418', '#6e5124', '#fff8e0', true),
    '--sk-btn-iron': button('#555962', '#2e3035', '#202226', '#75592a', '#c9cdd4'),
    '--sk-btn-iron-down': button('#3a3d43', '#25272b', '#151618', '#75592a', '#c9cdd4', true),
    '--sk-btn-ember': button('#ffbe6a', '#ec6a26', '#b23a10', '#5a1a06', '#fff0d0'),
    '--sk-btn-ember-down': button('#ffbe6a', '#c9521b', '#86280a', '#5a1a06', '#fff0d0', true),
    '--sk-btn-blood': button('#4a2a2a', '#2a1718', '#1c0f10', '#7a2d24', '#ffb39a'),
    '--sk-btn-blood-down': button('#3a1c1c', '#241314', '#140a0b', '#7a2d24', '#ffb39a', true),
    '--sk-grain': grain(0.5),
    '--sk-grain-soft': grain(0.28, 0.7),
    '--sk-fibres': fibres(),
  };
  const st = document.documentElement.style;
  for (const [k, v] of Object.entries(vars)) st.setProperty(k, uri(v));
  upgradeWithPaintings(st);
}

/**
 * Optional painted art (see public/ui/PROMPTS.md). If a file exists it replaces the SVG
 * for that piece; if it is missing nothing happens and the SVG stays. Slices in the CSS are
 * percentages, so any image size with the same proportions works.
 */
const PAINTED: Array<[string, string]> = [
  ['--sk-frame', 'frame.webp'],
  ['--sk-medallion', 'medallion.webp'],
  ['--sk-ring', 'ring.webp'],
  ['--sk-fibres', 'parchment.webp'],
];
function upgradeWithPaintings(st: CSSStyleDeclaration): void {
  const base = `${import.meta.env.BASE_URL}ui/`;
  for (const [k, file] of PAINTED) {
    // absolute: with base './' a relative url() inside a custom property resolves against the
    // stylesheet that uses it (/assets/…) in the build, not against the page
    const abs = new URL(base + file, document.baseURI).href;
    const img = new Image();
    img.onload = () => {
      if (img.naturalWidth > 0) st.setProperty(k, `url("${abs}")`);
    };
    img.src = abs;
  }
}
