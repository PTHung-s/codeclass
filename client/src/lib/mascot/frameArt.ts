// Exact 12 intricately decorated stationary 2D Avatar Home frame SVG layers.
// Every gradient/clip/mask id is scoped under a unique prefix `p` so multiple
// frames can safely mount side-by-side without SVG id collisions.
// Coordinate contract: rim SVG uses viewBox="-24 -24 148 148" (0..100 maps 1:1
// to .av-frame-root edge; -24..124 gives 24% overhang). Interior uses 0..100.

export interface FrameArt {
  sceneBg: string;
  sceneFg: string;
  rimBack: string;
  rimFront: string;
}

let frameSvgUid = 0;

function svgSpark4(cx: number, cy: number, r: number, fill: string, cls = ""): string {
  const k = r * 0.28;
  return `<path class="${cls}" d="M${cx} ${cy-r} Q${cx+k} ${cy-k} ${cx+r} ${cy} Q${cx+k} ${cy+k} ${cx} ${cy+r} Q${cx-k} ${cy+k} ${cx-r} ${cy} Q${cx-k} ${cy-k} ${cx} ${cy-r}Z" fill="${fill}"/>`;
}
function svgRingTicks(cx: number, cy: number, r1: number, r2: number, n: number, stroke: string, sw = 0.8, op = 0.45, cls = "deco-micro"): string {
  let out = `<g class="${cls}" stroke="${stroke}" stroke-width="${sw}" opacity="${op}" stroke-linecap="round">`;
  for (let i = 0; i < n; i++) {
    const a = (Math.PI * 2 * i) / n;
    const x1 = (cx + Math.cos(a) * r1).toFixed(2), y1 = (cy + Math.sin(a) * r1).toFixed(2);
    const x2 = (cx + Math.cos(a) * r2).toFixed(2), y2 = (cy + Math.sin(a) * r2).toFixed(2);
    out += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
  }
  return out + `</g>`;
}
function svgBlossom(cx: number, cy: number, r: number, rot: number, cOut = "#fbcfe8", cIn = "#f472b6", dot = "#fde047"): string {
  let petals = "";
  for (let i = 0; i < 5; i++) {
    const a = rot + i * 72;
    petals += `<path d="M0 0 C${-r*0.58} ${-r*0.28} ${-r*0.56} ${-r*1.08} 0 ${-r} C${r*0.56} ${-r*1.08} ${r*0.58} ${-r*0.28} 0 0Z" fill="${cOut}" stroke="${cIn}" stroke-width="0.65" transform="rotate(${a})"/>`;
  }
  return `<g transform="translate(${cx},${cy})">${petals}<circle r="${(r*0.24).toFixed(1)}" fill="${cIn}"/><circle r="${(r*0.14).toFixed(1)}" fill="${dot}"/></g>`;
}
function svgSnowflake(cx: number, cy: number, r: number, stroke = "#e0f2fe", sw = 1.05, cls = ""): string {
  let arms = "";
  for (let i = 0; i < 6; i++) {
    const a = i * 60;
    const b = r * 0.58;
    arms += `<g transform="rotate(${a})"><line x1="0" y1="0" x2="0" y2="${-r}"/><path d="M${-r*0.28} ${-b-r*0.2} L0 ${-b} L${r*0.28} ${-b-r*0.2}" fill="none"/></g>`;
  }
  return `<g class="${cls}" transform="translate(${cx},${cy})" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">${arms}</g>`;
}
function svgLeaf(cx: number, cy: number, len: number, wid: number, rot: number, fill: string, vein = "#14532d"): string {
  return `<g transform="translate(${cx},${cy}) rotate(${rot})">
    <path d="M0 0 C${-wid} ${-len*0.32} ${-wid*0.78} ${-len*0.82} 0 ${-len} C${wid*0.78} ${-len*0.82} ${wid} ${-len*0.32} 0 0Z" fill="${fill}" stroke="${vein}" stroke-width="0.65"/>
    <line class="deco-micro" x1="0" y1="${-len*0.1}" x2="0" y2="${-len*0.84}" stroke="${vein}" stroke-width="0.55" opacity="0.65"/>
  </g>`;
}

export function renderFrameArt(themeId: string, uid?: string): FrameArt {
  const p = uid ? `fr${uid.replace(/[^a-zA-Z0-9_-]/g, "")}` : `fr${++frameSvgUid}`;
  const wrapRim = (body: string) => body ? `<svg width="148" height="148" viewBox="-24 -24 148 148" xmlns="http://www.w3.org/2000/svg">${body}</svg>` : "";
  const wrapScene = (body: string) => body ? `<svg width="100" height="100" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">${body}</svg>` : "";

  switch (themeId) {
    case "study": {
      const sceneBg = `
        <defs>
          <radialGradient id="${p}-bg" cx="50%" cy="52%" r="65%"><stop offset="0%" stop-color="#415887"/><stop offset="65%" stop-color="#2c3d61"/><stop offset="100%" stop-color="#1f2c47"/></radialGradient>
          <radialGradient id="${p}-lamp" cx="22%" cy="52%" r="50%"><stop offset="0%" stop-color="#fde68a" stop-opacity="0.46"/><stop offset="58%" stop-color="#fbbf24" stop-opacity="0.16"/><stop offset="100%" stop-color="#f59e0b" stop-opacity="0"/></radialGradient>
          <radialGradient id="${p}-mon" cx="76%" cy="52%" r="38%"><stop offset="0%" stop-color="#7dd3fc" stop-opacity="0.44"/><stop offset="100%" stop-color="#38bdf8" stop-opacity="0"/></radialGradient>
        </defs>
        <rect width="100" height="100" fill="url(#${p}-bg)"/>
        <!-- Tiny wall shelf + books + succulent -->
        <rect x="20" y="25" width="38" height="2.6" rx="1.2" fill="#64748b"/>
        <rect x="24" y="16" width="4.2" height="9" rx="0.7" fill="#60a5fa" opacity="0.95"/>
        <rect x="29" y="17.8" width="3.8" height="7.2" rx="0.7" fill="#818cf8" opacity="0.92"/>
        <rect x="33.5" y="15.2" width="4.4" height="9.8" rx="0.7" fill="#fbbf24" opacity="0.95"/>
        <rect x="46" y="20.6" width="6.2" height="4.4" rx="1" fill="#d97706"/>
        <ellipse cx="49.1" cy="19.2" rx="3.4" ry="2.2" fill="#4ade80" opacity="0.95"/>
        <ellipse cx="49.1" cy="18.2" rx="1.7" ry="1.8" fill="#86efac" opacity="0.95"/>
        <!-- Small twilight window -->
        <rect x="64" y="18" width="18" height="15" rx="2" fill="#1e3a5f" stroke="#94a3b8" stroke-width="1"/>
        <line x1="73" y1="18" x2="73" y2="33" stroke="#94a3b8" stroke-width="0.75"/>
        <line x1="64" y1="25.5" x2="82" y2="25.5" stroke="#94a3b8" stroke-width="0.75"/>
        <circle cx="69" cy="22" r="1" fill="#fef08a" class="deco-twinkle"/>
        <circle cx="78" cy="23" r="0.85" fill="#f0f9ff"/>
        <!-- Soft monitor & desk-lamp light pools -->
        <rect width="100" height="100" fill="url(#${p}-lamp)"/>
        <rect width="100" height="100" fill="url(#${p}-mon)"/>
        <!-- Miniature desk & glowing monitor -->
        <rect x="0" y="70" width="100" height="30" fill="#2c3a52"/>
        <rect x="0" y="69" width="100" height="2.2" fill="#64748b"/>
        <rect x="65" y="45" width="23" height="16" rx="2" fill="#1e293b" stroke="#94a3b8" stroke-width="1.2"/>
        <rect x="67" y="47" width="19" height="12" rx="1" fill="#0f172a"/>
        <rect x="69" y="49.5" width="8" height="1.4" rx="0.6" fill="#38bdf8" opacity="0.96"/>
        <rect x="69" y="52.3" width="13" height="1.4" rx="0.6" fill="#4ade80" opacity="0.95"/>
        <rect x="71" y="55.1" width="10" height="1.4" rx="0.6" fill="#d8b4fe" opacity="0.95"/>
        <rect x="74.5" y="61" width="4" height="8" fill="#64748b"/>
        <rect x="71" y="67.5" width="11" height="1.8" rx="0.8" fill="#94a3b8"/>
        <!-- Warm mini desk lamp on left -->
        <path d="M16 69 L16 53 L23 47" fill="none" stroke="#94a3b8" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M19 45 L28 49 L25 53 L17 49Z" fill="#64748b"/>
        <ellipse cx="22.8" cy="50.8" rx="3.6" ry="1.3" fill="#fef08a" opacity="0.98"/>
        <!-- Subtle desk mat -->
        <ellipse cx="50" cy="84" rx="34" ry="9" fill="#41526e" opacity="0.9"/>
      `;
      const rimFront = `
        <defs>
          <linearGradient id="${p}-r" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#64748b"/><stop offset="35%" stop-color="#1e293b"/><stop offset="70%" stop-color="#0f172a"/><stop offset="100%" stop-color="#475569"/>
          </linearGradient>
          <linearGradient id="${p}-acc" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stop-color="#38bdf8"/><stop offset="100%" stop-color="#6366f1"/>
          </linearGradient>
        </defs>
        <circle cx="50" cy="50" r="52.2" fill="none" stroke="url(#${p}-r)" stroke-width="6.2"/>
        <circle cx="50" cy="50" r="49.1" fill="none" stroke="rgba(148,163,184,0.4)" stroke-width="0.9"/>
        <circle cx="50" cy="50" r="55.2" fill="none" stroke="rgba(15,23,42,0.55)" stroke-width="0.9"/>
        ${svgRingTicks(50, 50, 50.6, 53.8, 24, "#94a3b8", 0.65, 0.3)}
        <!-- Accent glowing top-left & bottom-right arc bars -->
        <path d="M12 15 A52 52 0 0 1 46 -2" fill="none" stroke="url(#${p}-acc)" stroke-width="2" stroke-linecap="round"/>
        <path d="M88 85 A52 52 0 0 1 56 102" fill="none" stroke="#38bdf8" stroke-width="1.6" stroke-linecap="round" opacity="0.85"/>
        <!-- Top hardware capsule with 3 tiny status LEDs -->
        <rect x="33" y="-7.5" width="34" height="10" rx="5" fill="#0f172a" stroke="#64748b" stroke-width="1.3"/>
        <circle cx="42" cy="-2.5" r="2.1" fill="#f87171"/>
        <circle cx="50" cy="-2.5" r="2.1" fill="#fbbf24"/>
        <circle cx="58" cy="-2.5" r="2.1" fill="#4ade80" class="deco-twinkle"/>
        <!-- Left & right machined clamp tabs -->
        <rect x="-8" y="42" width="6.5" height="16" rx="3" fill="#1e293b" stroke="#64748b" stroke-width="1.1"/>
        <line x1="-4.8" y1="46" x2="-4.8" y2="54" stroke="#38bdf8" stroke-width="1.3" stroke-linecap="round"/>
        <rect x="101.5" y="42" width="6.5" height="16" rx="3" fill="#1e293b" stroke="#64748b" stroke-width="1.1"/>
        <line x1="104.8" y1="46" x2="104.8" y2="54" stroke="#38bdf8" stroke-width="1.3" stroke-linecap="round"/>
        <!-- Bottom-left tiny code chevron badge -->
        <g transform="translate(10,87)">
          <circle r="7.5" fill="#0f172a" stroke="#38bdf8" stroke-width="1.4"/>
          <path d="M-2.8 -2.3 L-5.2 0 L-2.8 2.3 M2.8 -2.3 L5.2 0 L2.8 2.3 M1 -3 L-1 3" fill="none" stroke="#bae6fd" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/>
        </g>
      `;
      return { sceneBg: wrapScene(sceneBg), sceneFg: "", rimBack: "", rimFront: wrapRim(rimFront) };
    }

    case "sakura": {
      const sceneBg = `
        <defs>
          <linearGradient id="${p}-sky" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#5e3d7d"/><stop offset="52%" stop-color="#8f5186"/><stop offset="100%" stop-color="#b36c92"/>
          </linearGradient>
          <radialGradient id="${p}-mg" cx="28%" cy="28%" r="40%"><stop offset="0%" stop-color="#fef9c3" stop-opacity="0.52"/><stop offset="100%" stop-color="#fef3c7" stop-opacity="0"/></radialGradient>
        </defs>
        <rect width="100" height="100" fill="url(#${p}-sky)"/>
        <rect width="100" height="100" fill="url(#${p}-mg)"/>
        <!-- Soft crescent moon -->
        <path d="M27 16 A9 9 0 1 0 36 28 A7.2 7.2 0 1 1 27 16Z" fill="#fef9c3" opacity="0.96"/>
        <!-- Twinkling twilight stars -->
        <circle cx="58" cy="18" r="1.1" fill="#fdf2f8" class="deco-twinkle"/>
        <circle cx="72" cy="26" r="0.9" fill="#fef9c3" class="deco-twinkle-d1"/>
        <circle cx="44" cy="24" r="0.8" fill="#fbcfe8"/>
        <circle cx="19" cy="40" r="0.9" fill="#fdf2f8" class="deco-twinkle-d2"/>
        <!-- Distant pagoda/roof silhouette -->
        <path d="M0 78 Q26 68 50 75 Q74 82 100 72 L100 100 L0 100Z" fill="#4f295e"/>
        <path class="deco-hi" d="M62 72 Q73 66 86 64 L82 68 L84 74 L65 74Z" fill="#633370"/>
        <!-- Inner soft falling sakura petals -->
        <ellipse cx="22" cy="56" rx="2.3" ry="1.2" fill="#fbcfe8" opacity="0.92" transform="rotate(-28 22 56)"/>
        <ellipse cx="77" cy="44" rx="2.2" ry="1.1" fill="#fce7f3" opacity="0.9" transform="rotate(32 77 44)"/>
        <ellipse cx="32" cy="70" rx="1.9" ry="1" fill="#f9a8d4" opacity="0.88" transform="rotate(18 32 70)"/>
        <ellipse cx="66" cy="58" rx="1.8" ry="0.9" fill="#fce7f3" opacity="0.86" transform="rotate(-40 66 58)"/>
        <!-- Soft warm wooden sill floor -->
        <ellipse cx="50" cy="95" rx="40" ry="11" fill="#6e3556"/>
        <path d="M12 88 Q50 84 88 88" fill="none" stroke="rgba(253,242,248,0.42)" stroke-width="1"/>
      `;
      const rimBack = `
        <path d="M2 30 C-10 10 8 -10 34 -4" fill="none" stroke="#4a2518" stroke-width="3.2" stroke-linecap="round"/>
        <path d="M98 70 C108 86 92 106 70 102" fill="none" stroke="#4a2518" stroke-width="2.8" stroke-linecap="round"/>
        ${svgLeaf(-6, 18, 12, 4.2, -55, "#86efac", "#166534")}
        ${svgLeaf(28, -8, 11, 3.8, 18, "#4ade80", "#166534")}
        ${svgLeaf(103, 76, 11, 3.8, 130, "#86efac", "#166534")}
      `;
      const rimFront = `
        <defs>
          <linearGradient id="${p}-r" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#83324c"/><stop offset="50%" stop-color="#4c1d31"/><stop offset="100%" stop-color="#9d3c5c"/>
          </linearGradient>
        </defs>
        <circle cx="50" cy="50" r="52" fill="none" stroke="url(#${p}-r)" stroke-width="5.6"/>
        <circle cx="50" cy="50" r="49.2" fill="none" stroke="#fbcfe8" stroke-width="1" opacity="0.6"/>
        <circle cx="50" cy="50" r="54.8" fill="none" stroke="#f9a8d4" stroke-width="0.9" opacity="0.5"/>
        <!-- Delicate curved dark branch across top-left -->
        <path d="M-2 38 C-4 14 14 -6 44 -4 C34 -8 24 -12 16 -10" fill="none" stroke="#5c2d1d" stroke-width="2.6" stroke-linecap="round"/>
        <path d="M100 62 C102 82 88 99 66 102" fill="none" stroke="#5c2d1d" stroke-width="2.3" stroke-linecap="round"/>
        <!-- Layered 5-petal sakura blossoms -->
        ${svgBlossom(12, 10, 10.5, 14, "#fce7f3", "#ec4899", "#fde047")}
        ${svgBlossom(0, 26, 7.6, -18, "#fbcfe8", "#db2777", "#fde047")}
        ${svgBlossom(28, -2, 7.4, 28, "#fce7f3", "#f472b6", "#fde047")}
        ${svgBlossom(90, 88, 9.2, 8, "#fce7f3", "#ec4899", "#fde047")}
        ${svgBlossom(77, 98, 6.4, -22, "#fbcfe8", "#db2777", "#fde047")}
        <!-- Tiny floating buds & petals -->
        <circle cx="43" cy="-4" r="3" fill="#f9a8d4" stroke="#db2777" stroke-width="0.7"/>
        <circle cx="99" cy="74" r="2.7" fill="#fbcfe8" stroke="#db2777" stroke-width="0.7"/>
        <ellipse cx="-10" cy="48" rx="3.4" ry="1.8" fill="#fbcfe8" stroke="#f472b6" stroke-width="0.6" transform="rotate(-35 -10 48)"/>
        <ellipse cx="107" cy="54" rx="3" ry="1.6" fill="#fce7f3" stroke="#f472b6" stroke-width="0.6" transform="rotate(28 107 54)"/>
      `;
      return { sceneBg: wrapScene(sceneBg), sceneFg: "", rimBack: wrapRim(rimBack), rimFront: wrapRim(rimFront) };
    }

    case "neko": {
      const sceneBg = `
        <defs>
          <radialGradient id="${p}-bg" cx="50%" cy="52%" r="64%"><stop offset="0%" stop-color="#8c6042"/><stop offset="68%" stop-color="#6b452d"/><stop offset="100%" stop-color="#4f311f"/></radialGradient>
          <radialGradient id="${p}-w" cx="35%" cy="66%" r="52%"><stop offset="0%" stop-color="#fde68a" stop-opacity="0.38"/><stop offset="100%" stop-color="#fbbf24" stop-opacity="0"/></radialGradient>
        </defs>
        <rect width="100" height="100" fill="url(#${p}-bg)"/>
        <!-- Cozy honey-oak woodplank lines -->
        <g class="deco-micro" stroke="#a87654" stroke-width="0.8" opacity="0.55">
          <line x1="0" y1="22" x2="100" y2="22"/><line x1="0" y1="44" x2="100" y2="44"/><line x1="0" y1="66" x2="100" y2="66"/>
        </g>
        <!-- Tiny framed fish-bone wall art -->
        <rect class="deco-hi" x="18" y="25" width="16" height="12" rx="1.6" fill="#52321e" stroke="#f59e0b" stroke-width="1.1"/>
        <path class="deco-micro" d="M22 31 L29 31 M29 31 L31.5 29 L31.5 33Z M24 29 L24 33 M26.5 29.3 L26.5 32.7" stroke="#fef3c7" stroke-width="0.85" fill="#fef3c7" opacity="0.92"/>
        <!-- Dangling yarn ball top-right -->
        <line x1="74" y1="0" x2="74" y2="24" stroke="#fcd34d" stroke-width="0.95" opacity="0.92"/>
        <circle cx="74" cy="27.5" r="4.8" fill="#fb7185" opacity="0.96"/>
        <path class="deco-micro" d="M70.5 26 Q74 29 77.5 25.5 M71.2 30 Q74.5 27 77.5 29.5" fill="none" stroke="#fff1f2" stroke-width="0.75" opacity="0.88"/>
        <rect width="100" height="100" fill="url(#${p}-w)"/>
        <!-- Plush striped knit cushion -->
        <ellipse cx="50" cy="88" rx="41" ry="15" fill="#c2410c"/>
        <ellipse cx="50" cy="86" rx="38" ry="12" fill="#ea580c"/>
        <path class="deco-hi" d="M20 84 Q50 78 80 84" fill="none" stroke="#ffedd5" stroke-width="1.25" opacity="0.78" stroke-dasharray="4 3"/>
      `;
      const rimBack = `
        <!-- Sculpted twin cat ears behind rim (clear of top-right badge) -->
        <path d="M12 24 L9 -12 C9 -15 13 -16 16 -14 L42 2Z" fill="#b45309" stroke="#78350f" stroke-width="1.8" stroke-linejoin="round"/>
        <path d="M16 19 L14 -6 L34 3Z" fill="#fda4af"/>
        <path d="M88 24 L91 -12 C91 -15 87 -16 84 -14 L58 2Z" fill="#b45309" stroke="#78350f" stroke-width="1.8" stroke-linejoin="round"/>
        <path d="M84 19 L86 -6 L66 3Z" fill="#fda4af"/>
      `;
      const rimFront = `
        <defs>
          <linearGradient id="${p}-r" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#f59e0b"/><stop offset="50%" stop-color="#92400e"/><stop offset="100%" stop-color="#d97706"/>
          </linearGradient>
        </defs>
        <circle cx="50" cy="50" r="52.2" fill="none" stroke="url(#${p}-r)" stroke-width="6.2"/>
        <circle cx="50" cy="50" r="49.1" fill="none" stroke="#fef3c7" stroke-width="1.1" opacity="0.7"/>
        <circle cx="50" cy="50" r="55.3" fill="none" stroke="#451a03" stroke-width="0.9" opacity="0.5"/>
        <!-- Cozy stitched inner accent -->
        <circle class="deco-micro" cx="50" cy="50" r="52.2" fill="none" stroke="#fef3c7" stroke-width="0.8" stroke-dasharray="3.5 4.5" opacity="0.55"/>
        <!-- Cute left & right whisker ticks -->
        <g stroke="#92400e" stroke-width="1.4" stroke-linecap="round" opacity="0.75">
          <line x1="-11" y1="45" x2="-4" y2="47"/><line x1="-12" y1="51" x2="-4" y2="51"/>
          <line x1="111" y1="45" x2="104" y2="47"/><line x1="112" y1="51" x2="104" y2="51"/>
        </g>
        <!-- Tiny golden collar bell at bottom-left -->
        <g transform="translate(13,89)">
          <circle r="6.8" fill="#facc15" stroke="#a16207" stroke-width="1.3"/>
          <path d="M-5.5 0 Q0 2.6 5.5 0" fill="none" stroke="#a16207" stroke-width="1.2"/>
          <circle cx="0" cy="3" r="1.4" fill="#713f12"/>
          <ellipse cx="-2.2" cy="-2.6" rx="1.8" ry="1" fill="#fef9c3" transform="rotate(-25 -2.2 -2.6)"/>
        </g>
        <!-- Tiny paw charm at bottom-right -->
        <g transform="translate(88,88)" fill="#fef3c7" stroke="#92400e" stroke-width="0.9">
          <circle r="5.4"/>
          <circle cx="0" cy="1.2" r="1.7" fill="#fb7185" stroke="none"/>
          <circle cx="-2.1" cy="-1.2" r="0.9" fill="#fb7185" stroke="none"/>
          <circle cx="0" cy="-2" r="0.9" fill="#fb7185" stroke="none"/>
          <circle cx="2.1" cy="-1.2" r="0.9" fill="#fb7185" stroke="none"/>
        </g>
      `;
      return { sceneBg: wrapScene(sceneBg), sceneFg: "", rimBack: wrapRim(rimBack), rimFront: wrapRim(rimFront) };
    }

    case "cyber": {
      const sceneBg = `
        <defs>
          <radialGradient id="${p}-bg" cx="50%" cy="46%" r="64%"><stop offset="0%" stop-color="#1e5975"/><stop offset="65%" stop-color="#143c57"/><stop offset="100%" stop-color="#0d283d"/></radialGradient>
        </defs>
        <rect width="100" height="100" fill="url(#${p}-bg)"/>
        <!-- Perspective synth/terminal floor grid -->
        <g stroke="#22d3ee" stroke-width="0.7" opacity="0.48">
          <line x1="0" y1="68" x2="100" y2="68"/><line x1="0" y1="76" x2="100" y2="76"/>
          <line x1="0" y1="86" x2="100" y2="86"/><line x1="0" y1="96" x2="100" y2="96"/>
          <line x1="50" y1="68" x2="50" y2="100"/><line x1="36" y1="68" x2="14" y2="100"/>
          <line x1="64" y1="68" x2="86" y2="100"/><line x1="22" y1="68" x2="-10" y2="100"/>
          <line x1="78" y1="68" x2="110" y2="100"/>
        </g>
        <!-- Radar circle & side telemetry bars -->
        <circle class="deco-hi" cx="50" cy="48" r="24" fill="none" stroke="#67e8f9" stroke-width="0.7" stroke-dasharray="3 4" opacity="0.42"/>
        <g class="deco-micro" fill="#67e8f9" opacity="0.78">
          <rect x="13" y="34" width="6" height="1.6" rx="0.6"/><rect x="13" y="37.5" width="10" height="1.6" rx="0.6"/>
          <rect x="13" y="41" width="4" height="1.6" rx="0.6" fill="#a5b4fc"/>
          <rect x="81" y="34" width="7" height="1.6" rx="0.6"/><rect x="77" y="37.5" width="11" height="1.6" rx="0.6"/>
          <rect x="83" y="41" width="5" height="1.6" rx="0.6" fill="#a5b4fc"/>
        </g>
        <!-- Subtle glowing scanline -->
        <rect x="0" y="66.5" width="100" height="1.6" fill="#67e8f9" opacity="0.62" class="deco-breathe"/>
      `;
      const rimBack = `
        <polygon points="50,-11 94,14 94,86 50,111 6,86 6,14" fill="none" stroke="#0891b2" stroke-width="1.4" opacity="0.45"/>
      `;
      const rimFront = `
        <defs>
          <linearGradient id="${p}-r" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#334155"/><stop offset="50%" stop-color="#0f172a"/><stop offset="100%" stop-color="#1e293b"/>
          </linearGradient>
          <linearGradient id="${p}-c" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#22d3ee"/><stop offset="50%" stop-color="#3b82f6"/><stop offset="100%" stop-color="#a855f7"/>
          </linearGradient>
        </defs>
        <circle cx="50" cy="50" r="52.4" fill="none" stroke="url(#${p}-r)" stroke-width="6.4"/>
        <circle cx="50" cy="50" r="49.2" fill="none" stroke="#22d3ee" stroke-width="1.2" opacity="0.85"/>
        <circle cx="50" cy="50" r="55.6" fill="none" stroke="url(#${p}-c)" stroke-width="1.4" stroke-dasharray="28 10 12 10"/>
        ${svgRingTicks(50, 50, 50.8, 54.2, 36, "#22d3ee", 0.6, 0.42)}
        <!-- 4 precision HUD corner targeting brackets -->
        <g fill="none" stroke="#22d3ee" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
          <path d="M2 22 L2 8 L16 8"/>
          <path d="M98 22 L98 8 L84 8" stroke="#818cf8"/>
          <path d="M2 78 L2 92 L16 92" stroke="#818cf8"/>
          <path d="M98 78 L98 92 L84 92"/>
        </g>
        <!-- Top segmented bar & side nodes -->
        <g fill="#22d3ee">
          <rect x="40" y="-7.5" width="5.5" height="3.2" rx="1"/>
          <rect x="47.2" y="-7.5" width="5.5" height="3.2" rx="1" class="deco-twinkle"/>
          <rect x="54.5" y="-7.5" width="5.5" height="3.2" rx="1" fill="#818cf8"/>
          <circle cx="-6" cy="50" r="2.6"/><circle cx="106" cy="50" r="2.6" fill="#818cf8"/>
        </g>
      `;
      return { sceneBg: wrapScene(sceneBg), sceneFg: "", rimBack: wrapRim(rimBack), rimFront: wrapRim(rimFront) };
    }

    case "wizard": {
      const sceneBg = `
        <defs>
          <radialGradient id="${p}-bg" cx="50%" cy="46%" r="64%"><stop offset="0%" stop-color="#6c4bb8"/><stop offset="60%" stop-color="#4a3087"/><stop offset="100%" stop-color="#321f61"/></radialGradient>
          <radialGradient id="${p}-neb" cx="62%" cy="32%" r="44%"><stop offset="0%" stop-color="#d8b4fe" stop-opacity="0.42"/><stop offset="60%" stop-color="#818cf8" stop-opacity="0.16"/><stop offset="100%" stop-color="#6366f1" stop-opacity="0"/></radialGradient>
          <radialGradient id="${p}-cnd" cx="22%" cy="74%" r="30%"><stop offset="0%" stop-color="#fef08a" stop-opacity="0.54"/><stop offset="100%" stop-color="#fde047" stop-opacity="0"/></radialGradient>
        </defs>
        <rect width="100" height="100" fill="url(#${p}-bg)"/>
        <rect width="100" height="100" fill="url(#${p}-neb)"/>
        <!-- Constellation lines -->
        <path class="deco-hi" d="M22 26 L36 18 L52 24 L68 17 L78 29" fill="none" stroke="#e9d5ff" stroke-width="0.7" opacity="0.72"/>
        <circle cx="22" cy="26" r="1.25" fill="#fef08a" class="deco-twinkle"/>
        <circle cx="36" cy="18" r="1.05" fill="#f5f3ff"/>
        <circle cx="52" cy="24" r="1.35" fill="#fde047" class="deco-twinkle-d1"/>
        <circle cx="68" cy="17" r="1.15" fill="#f5f3ff"/>
        <circle cx="78" cy="29" r="1.25" fill="#fef08a" class="deco-twinkle-d2"/>
        ${svgSpark4(20, 44, 3.2, "#fef08a", "deco-twinkle-d1")}
        ${svgSpark4(80, 46, 2.8, "#f3e8ff", "deco-twinkle")}
        <!-- Arched observatory sill & tiny candle + spellbooks -->
        <rect width="100" height="100" fill="url(#${p}-cnd)"/>
        <rect x="20" y="72" width="4.4" height="10" rx="1" fill="#fefce8" opacity="0.96"/>
        <path d="M22.2 66.5 C24.4 69.5 23.8 72 22.2 72 C20.6 72 20 69.5 22.2 66.5Z" fill="#fde047" class="deco-breathe"/>
        <rect x="68" y="75" width="15" height="4.2" rx="1" fill="#7e22ce" stroke="#e9d5ff" stroke-width="0.65"/>
        <rect x="70" y="71" width="12" height="4" rx="1" fill="#4338ca" stroke="#fef08a" stroke-width="0.65"/>
        <ellipse cx="50" cy="92" rx="42" ry="12" fill="#3b2370"/>
      `;
      const rimBack = `
        <circle cx="50" cy="50" r="61" fill="none" stroke="#eab308" stroke-width="0.85" stroke-dasharray="2 5" opacity="0.55" class="deco-micro"/>
      `;
      const rimFront = `
        <defs>
          <linearGradient id="${p}-g" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#fef08a"/><stop offset="40%" stop-color="#ca8a04"/><stop offset="75%" stop-color="#713f12"/><stop offset="100%" stop-color="#facc15"/>
          </linearGradient>
        </defs>
        <circle cx="50" cy="50" r="52.2" fill="none" stroke="#3b0764" stroke-width="6.4"/>
        <circle cx="50" cy="50" r="49" fill="none" stroke="url(#${p}-g)" stroke-width="1.6"/>
        <circle cx="50" cy="50" r="55.4" fill="none" stroke="url(#${p}-g)" stroke-width="1.8"/>
        ${svgRingTicks(50, 50, 50.6, 53.9, 32, "#fde047", 0.65, 0.55)}
        <!-- Crescent moon crest at top-left -->
        <g transform="translate(11,11)">
          <circle r="10.2" fill="#2e1065" stroke="url(#${p}-g)" stroke-width="1.6"/>
          <path d="M2 -6 A6.2 6.2 0 1 0 5.5 4.2 A5 5 0 1 1 2 -6Z" fill="#fde047"/>
        </g>
        <!-- Top diamond jewel -->
        <polygon points="50,-11 54.5,-4.5 50,2 45.5,-4.5" fill="#a855f7" stroke="#fef08a" stroke-width="1.3"/>
        <!-- Hanging tiny gold star charm bottom-right -->
        <line x1="89" y1="87" x2="94" y2="96" stroke="#facc15" stroke-width="1.1"/>
        ${svgSpark4(95, 99, 6.2, "#fde047", "deco-twinkle")}
        <!-- Accent sparkles -->
        ${svgSpark4(-4, 52, 5.2, "#fef08a", "deco-twinkle-d1")}
        ${svgSpark4(105, 50, 4.6, "#c4b5fd", "deco-twinkle-d2")}
        ${svgSpark4(13, 89, 5, "#fde047", "deco-twinkle")}
      `;
      return { sceneBg: wrapScene(sceneBg), sceneFg: "", rimBack: wrapRim(rimBack), rimFront: wrapRim(rimFront) };
    }

    case "matcha": {
      const sceneBg = `
        <defs>
          <radialGradient id="${p}-bg" cx="50%" cy="46%" r="64%"><stop offset="0%" stop-color="#45805f"/><stop offset="65%" stop-color="#306146"/><stop offset="100%" stop-color="#224733"/></radialGradient>
          <radialGradient id="${p}-shoji" cx="50%" cy="38%" r="44%"><stop offset="0%" stop-color="#fefce8" stop-opacity="0.34"/><stop offset="100%" stop-color="#fef9c3" stop-opacity="0"/></radialGradient>
        </defs>
        <rect width="100" height="100" fill="url(#${p}-bg)"/>
        <rect width="100" height="100" fill="url(#${p}-shoji)"/>
        <!-- Soft Japanese shoji lattice -->
        <g class="deco-micro" stroke="#dcfce7" stroke-width="0.65" opacity="0.38">
          <line x1="25" y1="0" x2="25" y2="74"/><line x1="50" y1="0" x2="50" y2="74"/><line x1="75" y1="0" x2="75" y2="74"/>
          <line x1="0" y1="24" x2="100" y2="24"/><line x1="0" y1="48" x2="100" y2="48"/>
        </g>
        <!-- Slender bamboo silhouettes -->
        <g stroke="#166534" stroke-width="2.6" opacity="0.92">
          <line x1="17" y1="0" x2="21" y2="88"/><line x1="81" y1="0" x2="77" y2="88"/>
        </g>
        ${svgLeaf(20, 32, 13, 3.2, 42, "#4ade80", "#14532d")}
        ${svgLeaf(78, 28, 12, 3, -46, "#86efac", "#14532d")}
        <!-- Firefly specks -->
        <circle cx="32" cy="36" r="1.45" fill="#ecfccb" class="deco-twinkle"/>
        <circle cx="69" cy="48" r="1.25" fill="#fef08a" class="deco-twinkle-d2"/>
        <!-- Tatami floor + tiny steaming ceramic teacup -->
        <ellipse cx="50" cy="92" rx="44" ry="14" fill="#346642"/>
        <path d="M10 86 Q50 82 90 86" fill="none" stroke="#bbf7d0" stroke-width="0.9" opacity="0.52"/>
        <path d="M70 76 L80 76 L78.5 83 Q75 84.5 71.5 83Z" fill="#f5f5f4" opacity="0.96"/>
        <path d="M71.2 76.8 L78.8 76.8" stroke="#4ade80" stroke-width="1.35"/>
        <path class="deco-breathe" d="M73.5 73 Q72 70 74 68 M76.5 73 Q75 70 77 68" fill="none" stroke="#fefce8" stroke-width="0.85" opacity="0.8" stroke-linecap="round"/>
      `;
      const rimFront = `
        <defs>
          <linearGradient id="${p}-b" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#84cc16"/><stop offset="45%" stop-color="#3f6212"/><stop offset="100%" stop-color="#65a30d"/>
          </linearGradient>
        </defs>
        <circle cx="50" cy="50" r="52.2" fill="none" stroke="url(#${p}-b)" stroke-width="6.2"/>
        <circle cx="50" cy="50" r="49.2" fill="none" stroke="#d9f99d" stroke-width="1.1" opacity="0.55"/>
        <circle cx="50" cy="50" r="55.3" fill="none" stroke="#1a2e05" stroke-width="0.9" opacity="0.55"/>
        <!-- Bamboo node rings + warm twine wraps -->
        <g stroke="#d9f99d" stroke-width="1.4" opacity="0.7" stroke-linecap="round">
          <line x1="50" y1="-5.2" x2="50" y2="1"/>
          <line x1="-5.2" y1="50" x2="1" y2="50"/>
          <line x1="99" y1="50" x2="105.2" y2="50"/>
        </g>
        <g stroke="#d6d3d1" stroke-width="1.3" stroke-linecap="round" opacity="0.8">
          <line x1="12" y1="10" x2="18" y2="16"/><line x1="15" y1="8" x2="20" y2="14"/>
          <line x1="82" y1="84" x2="88" y2="90"/><line x1="84" y1="82" x2="90" y2="88"/>
        </g>
        <!-- Overlapping fresh matcha leaves -->
        ${svgLeaf(13, 12, 18, 6.2, -48, "#4ade80", "#166534")}
        ${svgLeaf(15, 11, 15, 5.2, -12, "#86efac", "#166534")}
        ${svgLeaf(4, 24, 14, 4.8, -82, "#22c55e", "#14532d")}
        ${svgLeaf(87, 88, 17, 5.8, 132, "#4ade80", "#166534")}
        ${svgLeaf(85, 90, 14, 4.8, 168, "#86efac", "#166534")}
        ${svgLeaf(13, 88, 13, 4.4, -140, "#4ade80", "#166534")}
        <!-- Tiny white tea blossoms -->
        ${svgBlossom(16, 13, 5.6, 10, "#ffffff", "#d9f99d", "#facc15")}
        ${svgBlossom(88, 88, 4.8, -16, "#ffffff", "#d9f99d", "#facc15")}
      `;
      return { sceneBg: wrapScene(sceneBg), sceneFg: "", rimBack: "", rimFront: wrapRim(rimFront) };
    }

    case "astro": {
      const sceneBg = `
        <defs>
          <radialGradient id="${p}-sp" cx="50%" cy="42%" r="68%"><stop offset="0%" stop-color="#2e4a87"/><stop offset="65%" stop-color="#1e3261"/><stop offset="100%" stop-color="#132245"/></radialGradient>
          <radialGradient id="${p}-ea" cx="50%" cy="116%" r="60%"><stop offset="0%" stop-color="#7dd3fc" stop-opacity="0.75"/><stop offset="45%" stop-color="#3b82f6" stop-opacity="0.38"/><stop offset="100%" stop-color="#2563eb" stop-opacity="0"/></radialGradient>
        </defs>
        <rect width="100" height="100" fill="url(#${p}-sp)"/>
        <!-- Pinhole stars -->
        <g fill="#f8fafc">
          <circle cx="18" cy="24" r="1.1"/><circle cx="34" cy="14" r="0.85"/><circle cx="52" cy="16" r="1.25" class="deco-twinkle"/>
          <circle cx="72" cy="14" r="0.8"/><circle cx="84" cy="28" r="1.1" class="deco-twinkle-d1"/><circle cx="14" cy="52" r="0.9"/>
          <circle cx="86" cy="56" r="1.15" class="deco-twinkle-d2"/><circle cx="28" cy="64" r="0.8"/><circle cx="70" cy="64" r="0.9"/>
        </g>
        <!-- Miniature ringed Saturn -->
        <g transform="translate(26,31) rotate(-20)">
          <circle r="6.8" fill="#fcd34d" opacity="0.96"/>
          <ellipse cx="0" cy="0" rx="12.5" ry="3" fill="none" stroke="#fef3c7" stroke-width="1.6" opacity="0.9"/>
        </g>
        <!-- Tiny pastel crater moon -->
        <circle cx="76" cy="34" r="3.6" fill="#e2e8f0" opacity="0.92"/>
        <!-- Glowing Earth horizon curve at bottom -->
        <rect width="100" height="100" fill="url(#${p}-ea)"/>
        <path d="M4 90 Q50 74 96 90 L96 104 L4 104Z" fill="#2563eb" opacity="0.78"/>
        <path d="M6 89 Q50 73 94 89" fill="none" stroke="#bae6fd" stroke-width="1.9" opacity="0.92"/>
      `;
      const sceneFg = `
        <path d="M18 22 A42 42 0 0 1 42 10" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" opacity="0.14"/>
      `;
      let rivets = "";
      for (let i = 0; i < 8; i++) {
        const a = (Math.PI * 2 * i) / 8 + Math.PI / 8;
        const rx = (50 + Math.cos(a) * 53.5).toFixed(1), ry = (50 + Math.sin(a) * 53.5).toFixed(1);
        rivets += `<circle cx="${rx}" cy="${ry}" r="1.9" fill="#64748b" stroke="#f8fafc" stroke-width="0.6"/>`;
      }
      const rimFront = `
        <defs>
          <linearGradient id="${p}-ti" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#f8fafc"/><stop offset="45%" stop-color="#cbd5e1"/><stop offset="100%" stop-color="#64748b"/>
          </linearGradient>
        </defs>
        <circle cx="50" cy="50" r="53.2" fill="none" stroke="url(#${p}-ti)" stroke-width="7.8"/>
        <circle cx="50" cy="50" r="49.2" fill="none" stroke="#334155" stroke-width="1.4"/>
        <circle cx="50" cy="50" r="57.1" fill="none" stroke="#475569" stroke-width="1.2"/>
        ${rivets}
        <!-- Orange NASA-style mission accent stripes -->
        <path d="M-3 36 A54 54 0 0 1 4 22" fill="none" stroke="#f97316" stroke-width="2.6" stroke-linecap="round"/>
        <path d="M103 64 A54 54 0 0 1 96 78" fill="none" stroke="#f97316" stroke-width="2.6" stroke-linecap="round"/>
        <!-- Top hatch sensor clasp -->
        <rect x="42" y="-10" width="16" height="7" rx="2.5" fill="#e2e8f0" stroke="#475569" stroke-width="1.3"/>
        <circle cx="50" cy="-6.5" r="1.8" fill="#f97316" class="deco-twinkle"/>
        <!-- Left hinge block -->
        <rect x="-9.5" y="43" width="6" height="14" rx="2" fill="#cbd5e1" stroke="#475569" stroke-width="1.2"/>
      `;
      return { sceneBg: wrapScene(sceneBg), sceneFg: wrapScene(sceneFg), rimBack: "", rimFront: wrapRim(rimFront) };
    }

    case "knight": {
      const sceneBg = `
        <defs>
          <radialGradient id="${p}-bg" cx="50%" cy="50%" r="64%"><stop offset="0%" stop-color="#70535c"/><stop offset="65%" stop-color="#4f3941"/><stop offset="100%" stop-color="#38272e"/></radialGradient>
          <radialGradient id="${p}-tl" cx="18%" cy="46%" r="32%"><stop offset="0%" stop-color="#fed7aa" stop-opacity="0.48"/><stop offset="100%" stop-color="#fb923c" stop-opacity="0"/></radialGradient>
          <radialGradient id="${p}-tr" cx="82%" cy="46%" r="32%"><stop offset="0%" stop-color="#fed7aa" stop-opacity="0.48"/><stop offset="100%" stop-color="#fb923c" stop-opacity="0"/></radialGradient>
        </defs>
        <rect width="100" height="100" fill="url(#${p}-bg)"/>
        <!-- Stone-brick courses -->
        <g class="deco-micro" stroke="#947880" stroke-width="0.75" opacity="0.55">
          <line x1="0" y1="20" x2="100" y2="20"/><line x1="0" y1="36" x2="100" y2="36"/><line x1="0" y1="52" x2="100" y2="52"/><line x1="0" y1="68" x2="100" y2="68"/>
          <line x1="28" y1="20" x2="28" y2="36"/><line x1="72" y1="20" x2="72" y2="36"/><line x1="50" y1="36" x2="50" y2="52"/>
        </g>
        <!-- Pointed Gothic arch line -->
        <path class="deco-hi" d="M22 90 L22 46 Q22 18 50 10 Q78 18 78 46 L78 90" fill="none" stroke="#d6c2c6" stroke-width="1.25" opacity="0.58"/>
        <rect width="100" height="100" fill="url(#${p}-tl)" class="deco-breathe"/>
        <rect width="100" height="100" fill="url(#${p}-tr)" class="deco-breathe"/>
        <!-- Twin miniature wall torches -->
        <rect x="17" y="48" width="2.4" height="10" fill="#92400e"/><path d="M18.2 42 C20.5 45 20 48 18.2 48 C16.4 48 15.9 45 18.2 42Z" fill="#fbbf24"/>
        <rect x="80.6" y="48" width="2.4" height="10" fill="#92400e"/><path d="M81.8 42 C84.1 45 83.6 48 81.8 48 C80 48 79.5 45 81.8 42Z" fill="#fbbf24"/>
        <!-- Crimson carpet runner -->
        <ellipse cx="50" cy="92" rx="40" ry="12" fill="#991b1b"/>
        <path d="M28 84 L72 84 L80 100 L20 100Z" fill="#dc2626" opacity="0.72"/>
      `;
      const sceneFg = `
        <!-- Crimson velvet curtain drapes tucked gently at upper edges -->
        <path d="M0 0 L22 0 Q14 24 3 40 L0 40Z" fill="#991b1b" opacity="0.58"/>
        <path d="M100 0 L78 0 Q86 24 97 40 L100 40Z" fill="#991b1b" opacity="0.58"/>
        <path d="M20.5 0 Q12.5 24 2.5 39 M79.5 0 Q87.5 24 97.5 39" fill="none" stroke="#fde047" stroke-width="0.9" opacity="0.72"/>
      `;
      const rimFront = `
        <defs>
          <linearGradient id="${p}-g" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#fef08a"/><stop offset="40%" stop-color="#eab308"/><stop offset="75%" stop-color="#854d0e"/><stop offset="100%" stop-color="#fde047"/>
          </linearGradient>
        </defs>
        <circle cx="50" cy="50" r="52.4" fill="none" stroke="url(#${p}-g)" stroke-width="6.4"/>
        <circle cx="50" cy="50" r="49.2" fill="none" stroke="#422006" stroke-width="1.2"/>
        <circle cx="50" cy="50" r="55.6" fill="none" stroke="#713f12" stroke-width="1.2"/>
        <circle class="deco-micro" cx="50" cy="50" r="52.4" fill="none" stroke="#fef9c3" stroke-width="0.8" stroke-dasharray="2 3" opacity="0.65"/>
        <!-- Royal miniature crown finial at top -->
        <path d="M35 -4 L32 -16 L43 -9 L50 -20 L57 -9 L68 -16 L65 -4Z" fill="url(#${p}-g)" stroke="#713f12" stroke-width="1.4" stroke-linejoin="round"/>
        <circle cx="50" cy="-9.5" r="2.6" fill="#dc2626" stroke="#fef08a" stroke-width="0.7"/>
        <circle cx="40.5" cy="-7.2" r="1.6" fill="#2563eb"/><circle cx="59.5" cy="-7.2" r="1.6" fill="#2563eb"/>
        <!-- Golden laurel sprigs along lower sides -->
        ${svgLeaf(3, 66, 11, 3.6, -18, "#facc15", "#854d0e")}
        ${svgLeaf(8, 78, 11, 3.6, -38, "#fde047", "#854d0e")}
        ${svgLeaf(16, 88, 10, 3.4, -56, "#facc15", "#854d0e")}
        ${svgLeaf(97, 66, 11, 3.6, 18, "#facc15", "#854d0e")}
        ${svgLeaf(92, 78, 11, 3.6, 38, "#fde047", "#854d0e")}
        ${svgLeaf(84, 88, 10, 3.4, 56, "#facc15", "#854d0e")}
        <!-- Left & right cabochon ruby studs -->
        <circle cx="-4" cy="50" r="4.2" fill="#dc2626" stroke="#fef08a" stroke-width="1.3"/>
        <circle cx="104" cy="50" r="4.2" fill="#dc2626" stroke="#fef08a" stroke-width="1.3"/>
      `;
      return { sceneBg: wrapScene(sceneBg), sceneFg: wrapScene(sceneFg), rimBack: "", rimFront: wrapRim(rimFront) };
    }

    case "library": {
      const colors = ["#b91c1c","#2563eb","#15803d","#d97706","#6d28d9","#c2410c","#0f766e","#475569"];
      let books = "";
      [14, 34, 54].forEach((y, row) => {
        books += `<rect x="0" y="${y+13}" width="100" height="2.4" fill="#854d27"/>`;
        let x = 6;
        let k = row * 3;
        while (x < 94) {
          const bw = 4.2 + ((k * 3) % 3) * 1.1;
          const bh = 10 + ((k * 5) % 4) * 0.8;
          books += `<rect x="${x.toFixed(1)}" y="${(y+13-bh).toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="0.5" fill="${colors[k % colors.length]}" opacity="0.86"/>`;
          x += bw + 1; k++;
        }
      });
      const sceneBg = `
        <defs>
          <radialGradient id="${p}-lp" cx="76%" cy="72%" r="42%"><stop offset="0%" stop-color="#6ee7b7" stop-opacity="0.42"/><stop offset="55%" stop-color="#fde68a" stop-opacity="0.22"/><stop offset="100%" stop-color="#fbbf24" stop-opacity="0"/></radialGradient>
        </defs>
        <rect width="100" height="100" fill="#5c3922"/>
        ${books}
        <!-- Light warm tint so bookshelf stays readable while gently receding behind mascot -->
        <rect width="100" height="100" fill="rgba(42,24,12,0.14)"/>
        <rect width="100" height="100" fill="url(#${p}-lp)"/>
        <!-- Desk & tiny green-shade brass banker's lamp -->
        <rect x="0" y="76" width="100" height="24" fill="#633c22"/>
        <rect x="0" y="75" width="100" height="2" fill="#b45309"/>
        <rect x="75" y="68" width="2" height="7" fill="#f59e0b"/>
        <rect x="72" y="73.5" width="8" height="2" rx="0.8" fill="#d97706"/>
        <path d="M70 68 C70 63.5 82 63.5 82 68Z" fill="#10b981" stroke="#fef3c7" stroke-width="0.65"/>
      `;
      const rimFront = `
        <defs>
          <linearGradient id="${p}-m" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#92400e"/><stop offset="50%" stop-color="#451a03"/><stop offset="100%" stop-color="#78350f"/>
          </linearGradient>
          <linearGradient id="${p}-br" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#fde68a"/><stop offset="50%" stop-color="#b45309"/><stop offset="100%" stop-color="#f59e0b"/>
          </linearGradient>
        </defs>
        <circle cx="50" cy="50" r="52.4" fill="none" stroke="url(#${p}-m)" stroke-width="6.8"/>
        <circle cx="50" cy="50" r="49" fill="none" stroke="url(#${p}-br)" stroke-width="1.7"/>
        <circle cx="50" cy="50" r="55.8" fill="none" stroke="url(#${p}-br)" stroke-width="1.6"/>
        ${svgRingTicks(50, 50, 50.8, 54, 28, "#fde68a", 0.55, 0.35)}
        <!-- Crimson bookmark ribbon tucked at top-left -->
        <path d="M18 2 L25 -3 L21 -16 L15 -12 L14 -16 L10 -12Z" fill="#991b1b" stroke="#fde68a" stroke-width="0.9"/>
        <!-- Tiny open-book brass emblem at bottom-left -->
        <g transform="translate(12,88)">
          <circle r="8.2" fill="#451a03" stroke="url(#${p}-br)" stroke-width="1.5"/>
          <path d="M-5 -2.2 Q-2.5 -3.8 0 -1.8 Q2.5 -3.8 5 -2.2 L5 3 Q2.5 1.4 0 3.2 Q-2.5 1.4 -5 3Z" fill="#fef3c7" stroke="#78350f" stroke-width="0.8"/>
          <line x1="0" y1="-1.8" x2="0" y2="3.2" stroke="#78350f" stroke-width="0.7"/>
        </g>
        <!-- Brass top flourish stud -->
        <circle cx="50" cy="-5.2" r="3.4" fill="#fde68a" stroke="#78350f" stroke-width="1.1"/>
      `;
      return { sceneBg: wrapScene(sceneBg), sceneFg: "", rimBack: "", rimFront: wrapRim(rimFront) };
    }

    case "ocean": {
      const sceneBg = `
        <defs>
          <linearGradient id="${p}-sea" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#208ea8"/><stop offset="55%" stop-color="#15667d"/><stop offset="100%" stop-color="#0f475c"/>
          </linearGradient>
          <linearGradient id="${p}-ray" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#a5f3fc" stop-opacity="0.40"/><stop offset="100%" stop-color="#67e8f9" stop-opacity="0"/>
          </linearGradient>
        </defs>
        <rect width="100" height="100" fill="url(#${p}-sea)"/>
        <!-- Soft diagonal volumetric light rays -->
        <polygon points="18,0 32,0 16,66 4,66" fill="url(#${p}-ray)"/>
        <polygon points="48,0 64,0 44,72 30,72" fill="url(#${p}-ray)"/>
        <polygon points="76,0 86,0 74,56 64,56" fill="url(#${p}-ray)"/>
        <!-- Swaying kelp silhouettes -->
        <path d="M16 96 Q11 76 17 60 Q21 48 16 38" fill="none" stroke="#14b8a6" stroke-width="3.2" stroke-linecap="round" opacity="0.88"/>
        <path d="M84 96 Q89 78 82 62 Q78 52 84 42" fill="none" stroke="#0d9488" stroke-width="3" stroke-linecap="round" opacity="0.88"/>
        <!-- Rising translucent bubbles -->
        <g fill="none" stroke="#e0f2fe" stroke-width="0.95" opacity="0.86">
          <circle cx="24" cy="34" r="2.4"/><circle cx="20" cy="48" r="1.4"/><circle cx="76" cy="28" r="2"/><circle cx="80" cy="42" r="1.3"/><circle cx="72" cy="52" r="1.6"/>
        </g>
        <!-- Sunlit sandy ocean floor -->
        <ellipse cx="50" cy="95" rx="44" ry="13" fill="#2c7a88"/>
      `;
      const rimBack = `
        <!-- Delicate coral branches behind rim -->
        <path d="M4 34 C-6 26 -8 16 -4 10 M-5 24 C-12 22 -14 18 -13 14 M0 20 C-1 12 2 8 6 6" fill="none" stroke="#fb7185" stroke-width="2.8" stroke-linecap="round"/>
        <path d="M96 68 C106 62 108 54 105 46 M103 60 C110 60 113 56 112 52" fill="none" stroke="#2dd4bf" stroke-width="2.6" stroke-linecap="round"/>
      `;
      const rimFront = `
        <defs>
          <linearGradient id="${p}-r" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#5eead4"/><stop offset="45%" stop-color="#0f766e"/><stop offset="100%" stop-color="#38bdf8"/>
          </linearGradient>
        </defs>
        <circle cx="50" cy="50" r="52.2" fill="none" stroke="url(#${p}-r)" stroke-width="6"/>
        <circle cx="50" cy="50" r="49.2" fill="none" stroke="#ccfbf1" stroke-width="1.1" opacity="0.7"/>
        <circle cx="50" cy="50" r="55.2" fill="none" stroke="#134e4a" stroke-width="0.9" opacity="0.5"/>
        <!-- Tiny pearl beads at intervals -->
        <g fill="#f8fafc" stroke="#99f6e4" stroke-width="0.7">
          <circle cx="50" cy="-3.5" r="2.4"/><circle cx="28" cy="1" r="2"/><circle cx="72" cy="1" r="2"/>
          <circle cx="-3.5" cy="50" r="2.4"/><circle cx="103.5" cy="50" r="2.4"/>
        </g>
        <!-- Scalloped seashell bottom-left -->
        <g transform="translate(12,88) rotate(-25)">
          <path d="M-8 0 A8 8 0 0 1 8 0 L3 5 L-3 5Z" fill="#fed7aa" stroke="#ea580c" stroke-width="1"/>
          <line x1="0" y1="5" x2="0" y2="-7.5" stroke="#ea580c" stroke-width="0.7"/>
          <line x1="-1.5" y1="5" x2="-4.5" y2="-6" stroke="#ea580c" stroke-width="0.7"/>
          <line x1="1.5" y1="5" x2="4.5" y2="-6" stroke="#ea580c" stroke-width="0.7"/>
        </g>
        <!-- Cute coral starfish bottom-right -->
        <g transform="translate(88,88) rotate(12)">
          <polygon points="0,-7.5 2.1,-2.2 7.5,-2 3.2,1.5 4.6,6.8 0,3.6 -4.6,6.8 -3.2,1.5 -7.5,-2 -2.1,-2.2" fill="#fb7185" stroke="#be123c" stroke-width="0.9" stroke-linejoin="round"/>
        </g>
        <!-- Outer translucent bubbles -->
        <circle cx="10" cy="12" r="4.2" fill="rgba(186,230,253,0.45)" stroke="#e0f2fe" stroke-width="1"/>
        <circle cx="17" cy="4" r="2.4" fill="rgba(186,230,253,0.45)" stroke="#e0f2fe" stroke-width="0.8"/>
      `;
      return { sceneBg: wrapScene(sceneBg), sceneFg: "", rimBack: wrapRim(rimBack), rimFront: wrapRim(rimFront) };
    }

    case "winter": {
      const sceneBg = `
        <defs>
          <linearGradient id="${p}-sky" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#2b528c"/><stop offset="60%" stop-color="#3566ab"/><stop offset="100%" stop-color="#234578"/>
          </linearGradient>
          <linearGradient id="${p}-au" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stop-color="#6ee7b7" stop-opacity="0"/><stop offset="35%" stop-color="#6ee7b7" stop-opacity="0.48"/><stop offset="70%" stop-color="#a5b4fc" stop-opacity="0.44"/><stop offset="100%" stop-color="#818cf8" stop-opacity="0"/>
          </linearGradient>
        </defs>
        <rect width="100" height="100" fill="url(#${p}-sky)"/>
        <!-- Soft aurora ribbon -->
        <path class="deco-breathe" d="M2 30 Q28 14 54 26 T98 18 L98 34 Q72 42 48 34 T2 40Z" fill="url(#${p}-au)"/>
        <!-- Snowy distant pine silhouettes -->
        <polygon points="10,82 18,54 26,82" fill="#1d4f6e"/>
        <polygon points="74,82 82,52 90,82" fill="#1d4f6e"/>
        <polygon points="22,82 28,62 34,82" fill="#256382"/>
        <!-- Tiny warm glowing cottage window -->
        <rect x="66" y="72" width="7" height="6" fill="#1e3a5f"/>
        <rect x="68.5" y="74" width="2.2" height="2.4" fill="#fef08a" opacity="0.98"/>
        <!-- Gentle falling snow dots -->
        <g fill="#f0f9ff" opacity="0.92">
          <circle cx="22" cy="24" r="1.25"/><circle cx="42" cy="18" r="1.05"/><circle cx="66" cy="22" r="1.35" class="deco-twinkle"/>
          <circle cx="78" cy="38" r="1.15"/><circle cx="28" cy="46" r="0.95"/><circle cx="62" cy="44" r="1.05"/>
        </g>
        <!-- Crisp twilight snow bank -->
        <ellipse cx="50" cy="94" rx="46" ry="15" fill="#4f82b8"/>
        <path d="M8 85 Q50 78 92 85" fill="none" stroke="#e0f2fe" stroke-width="1.4" opacity="0.78"/>
      `;
      const sceneFg = `
        <path d="M20 20 A40 40 0 0 1 44 10" fill="none" stroke="#e0f2fe" stroke-width="1.8" stroke-linecap="round" opacity="0.16"/>
      `;
      const rimFront = `
        <defs>
          <linearGradient id="${p}-ice" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#f0f9ff"/><stop offset="40%" stop-color="#7dd3fc"/><stop offset="80%" stop-color="#3b82f6"/><stop offset="100%" stop-color="#e0f2fe"/>
          </linearGradient>
        </defs>
        <circle cx="50" cy="50" r="52.2" fill="none" stroke="url(#${p}-ice)" stroke-width="6.2"/>
        <circle cx="50" cy="50" r="49.1" fill="none" stroke="#ffffff" stroke-width="1.2" opacity="0.85"/>
        <circle cx="50" cy="50" r="55.3" fill="none" stroke="#1e3a8a" stroke-width="0.9" opacity="0.4"/>
        <!-- Pine sprig + crimson holly berries at top-left -->
        ${svgLeaf(13, 12, 16, 4.8, -50, "#15803d", "#052e16")}
        ${svgLeaf(15, 11, 14, 4.4, -10, "#16a34a", "#052e16")}
        ${svgLeaf(6, 22, 13, 4.2, -88, "#15803d", "#052e16")}
        <circle cx="14" cy="12" r="2.7" fill="#dc2626" stroke="#7f1d1d" stroke-width="0.6"/>
        <circle cx="18.2" cy="14.5" r="2.3" fill="#ef4444" stroke="#7f1d1d" stroke-width="0.6"/>
        <circle cx="11.2" cy="15.8" r="2.2" fill="#dc2626" stroke="#7f1d1d" stroke-width="0.6"/>
        <!-- Crisp geometric snowflakes around the rim -->
        ${svgSnowflake(50, -5, 6.2, "#0284c7", 1.5)}
        ${svgSnowflake(50, -5, 6.2, "#f0f9ff", 0.9)}
        ${svgSnowflake(90, 88, 7.2, "#0284c7", 1.6, "deco-twinkle")}
        ${svgSnowflake(90, 88, 7.2, "#ffffff", 0.95, "deco-twinkle")}
        ${svgSnowflake(-5, 56, 5.4, "#0284c7", 1.4, "deco-twinkle-d1")}
        ${svgSnowflake(-5, 56, 5.4, "#f0f9ff", 0.85, "deco-twinkle-d1")}
        ${svgSnowflake(105, 48, 4.8, "#0284c7", 1.3, "deco-twinkle-d2")}
        ${svgSnowflake(105, 48, 4.8, "#f0f9ff", 0.8, "deco-twinkle-d2")}
      `;
      return { sceneBg: wrapScene(sceneBg), sceneFg: wrapScene(sceneFg), rimBack: "", rimFront: wrapRim(rimFront) };
    }

    case "classic":
    default: {
      const sceneBg = `
        <defs>
          <radialGradient id="${p}-bg" cx="50%" cy="50%" r="64%"><stop offset="0%" stop-color="#475982"/><stop offset="62%" stop-color="#313f60"/><stop offset="100%" stop-color="#232d47"/></radialGradient>
          <radialGradient id="${p}-gl" cx="30%" cy="72%" r="54%"><stop offset="0%" stop-color="#fde68a" stop-opacity="0.32"/><stop offset="55%" stop-color="#fbbf24" stop-opacity="0.12"/><stop offset="100%" stop-color="#f59e0b" stop-opacity="0"/></radialGradient>
        </defs>
        <rect width="100" height="100" fill="url(#${p}-bg)"/>
        <rect width="100" height="100" fill="url(#${p}-gl)"/>
        <ellipse cx="50" cy="95" rx="42" ry="12" fill="#4f4570"/>
        <path d="M14 91 Q50 86 86 91" fill="none" stroke="rgba(255,255,255,0.32)" stroke-width="0.95" stroke-dasharray="3 3"/>
      `;
      return { sceneBg: wrapScene(sceneBg), sceneFg: "", rimBack: "", rimFront: "" };
    }
  }
}

export interface FrameArtUrls {
  sceneBg: string;
  sceneFg: string;
  rimBack: string;
  rimFront: string;
}

const EMPTY_ART_URLS: FrameArtUrls = { sceneBg: "", sceneFg: "", rimBack: "", rimFront: "" };
const MINI_SVG_STYLE = "<style>.deco-micro{display:none}.deco-hi{opacity:.35}</style>";
const frameUrlCache = new Map<string, FrameArtUrls>();

function svgToUrl(svg: string, isMini: boolean): string {
  if (!svg) return "";
  const content = isMini ? svg.replace(">", `>${MINI_SVG_STYLE}`) : svg;
  if (typeof URL !== "undefined" && typeof URL.createObjectURL === "function" && typeof Blob !== "undefined") {
    return URL.createObjectURL(new Blob([content], { type: "image/svg+xml;charset=utf-8" }));
  }
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(content)}`;
}

/**
 * Returns singleton cached Blob URLs for the 4 SVG layers of a static frame.
 * At most 12 * 2 = 24 entries are ever created for the lifetime of the page,
 * letting dozens of leaderboard/catalog avatars share one decoded image per frame
 * instead of mounting thousands of duplicate inline SVG DOM nodes.
 */
export function getFrameArtUrls(themeId: string, isMini: boolean): FrameArtUrls {
  if (!themeId) return EMPTY_ART_URLS;
  const key = `${themeId}:${isMini ? "m" : "f"}`;
  const cached = frameUrlCache.get(key);
  if (cached) return cached;
  // Constant prefix "f" is safe because every <img> isolates its own SVG document scope.
  const art = renderFrameArt(themeId, "f");
  const urls: FrameArtUrls = {
    sceneBg: svgToUrl(art.sceneBg, isMini),
    sceneFg: svgToUrl(art.sceneFg, isMini),
    rimBack: svgToUrl(art.rimBack, isMini),
    rimFront: svgToUrl(art.rimFront, isMini),
  };
  frameUrlCache.set(key, urls);
  return urls;
}
