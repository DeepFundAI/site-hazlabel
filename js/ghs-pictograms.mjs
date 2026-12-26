// Pure-code UN GHS 9 Pictograms (GHS01-GHS09), UNECE Public Domain
// Unified viewBox="0 0 100 100", supports Red (#D91E18) & Thermal Monochrome Black (#111827) frame

export const GHS_FRAME_COLORS = {
  red: '#D91E18',
  black: '#111827'
};

export const GHS_PICTOGRAM_INNER = {
  GHS01: `<g fill="#111827">
    <circle cx="59" cy="56" r="11.5"/>
    <path d="M51 47 L46 42 L51 37 L56 42 Z"/>
    <path d="M47 41 L35 28 L42 39 L26 35 L39 45 L22 49 L38 51 L27 61 L42 56 L36 69 L47 58 Z"/>
    <path d="M54 34 L57 20 L60 35 L68 25 L64 38 L76 34 L67 44 Z"/>
    <polygon points="29,24 33,22 35,26 30,27"/>
    <polygon points="46,21 50,19 50,24 46,25"/>
    <polygon points="20,57 24,55 25,59 21,60"/>
    <polygon points="73,46 78,45 77,49 72,49"/>
  </g>`,

  GHS02: `<g fill="#111827">
    <rect x="28" y="69.5" width="44" height="3.8" rx="1"/>
    <path d="M49 69 C36 69 31 59 33 49 C34 44 37 40 39 36 C40 41 42 44 44 45 C42 36 45 25 53 19 C52 27 56 32 59 38 C61 35 63 32 63 29 C68 37 69 47 66 56 C64 64 58 69 49 69 Z"/>
    <path fill="#FFFFFF" d="M50 67.5 C44 67.5 41 62 43 56 C44 52 47 49 49 45 C52 50 56 54 56 60 C56 64.5 53.5 67.5 50 67.5 Z"/>
  </g>`,

  GHS03: `<g fill="#111827">
    <rect x="29" y="71.5" width="42" height="3.4" rx="1"/>
    <circle cx="50" cy="57" r="12.5" fill="none" stroke="#111827" stroke-width="4.4"/>
    <path d="M41 47 C37 41 38 33 43 27 C43 32 45 34 46 35 C46 27 49 20 55 16 C54 23 57 27 59 32 C61 30 62 27 62 25 C66 32 65 41 59 47 C56 44 53 43 50 43 C47 43 44 44 41 47 Z"/>
  </g>`,

  GHS04: `<g fill="#111827" transform="rotate(-45 50 50)">
    <rect x="24" y="40" width="38" height="20" rx="9"/>
    <rect x="60" y="45.5" width="9" height="9" rx="1.5"/>
    <rect x="68" y="43" width="5.5" height="14" rx="2"/>
    <rect x="73" y="47.5" width="4" height="5" rx="1"/>
  </g>`,

  GHS05: `<g fill="#111827">
    <g transform="rotate(-35 39 34)">
      <rect x="33" y="25" width="16" height="6.5" rx="3.2"/>
    </g>
    <g transform="rotate(35 61 34)">
      <rect x="51" y="25" width="16" height="6.5" rx="3.2"/>
    </g>
    <path d="M35 42 C34 45 33 47 35 48 C37 47 36 45 35 42 Z"/>
    <path d="M64 42 C63 45 62 47 64 48 C66 47 65 45 64 42 Z"/>
    <path d="M23 52 L45 52 L45 59 L23 59 Z"/>
    <circle cx="35" cy="52.5" r="3.6" fill="#FFFFFF"/>
    <path d="M28 49 L31 46 M42 49 L39 46" stroke="#111827" stroke-width="1.6" stroke-linecap="round"/>
    <path d="M53 56 C55 54 60 54 64 55 L75 55 C77 55 78 57 76 58 L67 59 L76 60 C78 60.5 77.5 62.5 75.5 62.5 L66 63 L73 64 C75 64.5 74.5 66.5 72.5 66.5 L57 66 C53 66 51 63 51 60 C51 58 51.8 57 53 56 Z"/>
    <circle cx="64" cy="55" r="3.2" fill="#FFFFFF"/>
    <path d="M58 51 L60 48 M70 51 L68 48" stroke="#111827" stroke-width="1.6" stroke-linecap="round"/>
  </g>`,

  GHS06: `<g fill="#111827">
    <path d="M29 66 L71 42 M29 42 L71 66" stroke="#111827" stroke-width="5.2" stroke-linecap="round"/>
    <circle cx="28" cy="40.5" r="3.2"/><circle cx="26.5" cy="44.2" r="3.0"/>
    <circle cx="72" cy="40.5" r="3.2"/><circle cx="73.5" cy="44.2" r="3.0"/>
    <circle cx="28" cy="67.5" r="3.2"/><circle cx="26.5" cy="63.8" r="3.0"/>
    <circle cx="72" cy="67.5" r="3.2"/><circle cx="73.5" cy="63.8" r="3.0"/>
    <path d="M50 22 C37.5 22 32 30.5 32 40 C32 46.2 35.4 50.6 39 53 L39 59.5 C39 61.5 40.5 63 42.5 63 L57.5 63 C59.5 63 61 61.5 61 59.5 L61 53 C64.6 50.6 68 46.2 68 40 C68 30.5 62.5 22 50 22 Z" fill="#FFFFFF" stroke="#111827" stroke-width="3.2"/>
    <circle cx="42.5" cy="41.5" r="5.0"/>
    <circle cx="57.5" cy="41.5" r="5.0"/>
    <polygon points="50,46.5 47.2,52.2 52.8,52.2"/>
    <rect x="43" y="56.5" width="2.4" height="5.5"/>
    <rect x="48.8" y="56.5" width="2.4" height="5.5"/>
    <rect x="54.6" y="56.5" width="2.4" height="5.5"/>
  </g>`,

  GHS07: `<g fill="#111827">
    <path d="M44.2 26.5 C44.2 23.2 46.8 20.8 50 20.8 C53.2 20.8 55.8 23.2 55.8 26.5 L53.6 56.5 C53.4 58.6 51.9 60 50 60 C48.1 60 46.6 58.6 46.4 56.5 Z"/>
    <circle cx="50" cy="70.5" r="5.6"/>
  </g>`,

  GHS08: `<g fill="#111827">
    <circle cx="50" cy="30" r="7.5"/>
    <path d="M33 70 L35 48 C35.6 42.2 40.2 39.2 46 39.2 L54 39.2 C59.8 39.2 64.4 42.2 65 48 L67 70 Z"/>
    <polygon fill="#FFFFFF" points="50,39.5 52.6,47.5 60.8,44.8 55.2,51.2 62.2,56.5 53.5,56.2 54.6,64.8 50,57.8 45.4,64.8 46.5,56.2 37.8,56.5 44.8,51.2 39.2,44.8 47.4,47.5"/>
  </g>`,

  GHS09: `<g fill="#111827">
    <path d="M26 60 Q40 53 56 57 L74 61" fill="none" stroke="#111827" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M57 57 L57 34 M57 44 L48 35 M57 41 L66 31 M57 36 L52 26 M57 36 L62 25 M48 35 L43 32 M66 31 L71 33" stroke="#111827" stroke-width="2.8" stroke-linecap="round"/>
    <path d="M32 69 C38 63.5 49 63.5 55 68.5 C49 73.5 38 73.5 32 69 Z"/>
    <polygon points="33,69 26,64.5 26,73.5"/>
    <circle cx="49" cy="67.8" r="1.4" fill="#FFFFFF"/>
    <path d="M27 75 Q39 71.5 51 75 Q62 78.5 73 75" fill="none" stroke="#111827" stroke-width="2.1" stroke-linecap="round"/>
  </g>`
};

export function renderPictogramGroup(code, x, y, size, frameMode = 'red') {
  const inner = GHS_PICTOGRAM_INNER[code];
  if (!inner) return '';
  const strokeColor = frameMode === 'black' ? GHS_FRAME_COLORS.black : GHS_FRAME_COLORS.red;
  const scale = size / 100;
  return `<g transform="translate(${x.toFixed(2)}, ${y.toFixed(2)}) scale(${scale.toFixed(5)})" data-ghs="${code}">
    <polygon points="50,4.5 95.5,50 50,95.5 4.5,50" fill="#FFFFFF" stroke="${strokeColor}" stroke-width="7.4" stroke-linejoin="miter"/>
    ${inner}
  </g>`;
}

export function renderStandalonePictogramSvg(code, { sizePx = 64, frameMode = 'red', title = '' } = {}) {
  const inner = GHS_PICTOGRAM_INNER[code];
  if (!inner) return '';
  const strokeColor = frameMode === 'black' ? GHS_FRAME_COLORS.black : GHS_FRAME_COLORS.red;
  const aria = title ? ` aria-label="${title}"` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${sizePx}" height="${sizePx}" viewBox="0 0 100 100" role="img"${aria}><polygon points="50,4.5 95.5,50 50,95.5 4.5,50" fill="#FFFFFF" stroke="${strokeColor}" stroke-width="7.4" stroke-linejoin="miter"/>${inner}</svg>`;
}
