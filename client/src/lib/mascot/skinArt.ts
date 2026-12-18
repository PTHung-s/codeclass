// Crisp 2D vector accessories for the 12 minimalist borderless Mochi skins.

export interface SkinAccessories {
  back?: string;
  front?: string;
  extra?: string;
}

export function skinAccessories(skin: string): SkinAccessories {
  switch (skin) {
    case "coder":
      return {
        back: `<svg viewBox="-12 -14 64 56" style="position:absolute;left:-12px;top:-14px;width:64px;height:56px;overflow:visible">
          <path d="M 0 21 C 0 -8, 40 -8, 40 21" fill="none" stroke="#1d4ed8" stroke-width="4.6" stroke-linecap="round"/>
          <path d="M 0 21 C 0 -8, 40 -8, 40 21" fill="none" stroke="#60a5fa" stroke-width="1.5" stroke-linecap="round"/>
          <rect x="-4.5" y="13.5" width="7" height="13.5" rx="3.5" fill="#1e3a8a"/>
          <rect x="37.5" y="13.5" width="7" height="13.5" rx="3.5" fill="#1e3a8a"/>
          <rect x="-2.4" y="16.2" width="2" height="8" rx="1" fill="#38bdf8"/>
          <rect x="40.4" y="16.2" width="2" height="8" rx="1" fill="#38bdf8"/>
        </svg>`,
        front: `<svg viewBox="0 0 40 40" style="position:absolute;inset:0;width:40px;height:40px;overflow:visible">
          <circle cx="13.5" cy="19.5" r="5.9" fill="rgba(147,197,253,0.14)" stroke="#1e293b" stroke-width="1.65"/>
          <circle cx="26.5" cy="19.5" r="5.9" fill="rgba(147,197,253,0.14)" stroke="#1e293b" stroke-width="1.65"/>
          <line x1="19.4" y1="19.5" x2="20.6" y2="19.5" stroke="#1e293b" stroke-width="1.65"/>
        </svg>`,
      };
    case "matcha":
      return {
        back: `<svg viewBox="0 -16 40 22" style="position:absolute;left:0;top:-16px;width:40px;height:22px;overflow:visible">
          <path d="M 20 3 L 20 -9" stroke="#15803d" stroke-width="2.4" stroke-linecap="round"/>
          <path d="M 20 -7 C 13 -14, 7 -9, 13 -4 C 16 -2, 19 -5, 20 -7 Z" fill="#22c55e" stroke="#15803d" stroke-width="1"/>
          <path d="M 20 -9 C 26 -17, 34 -12, 28 -6 C 25 -4, 21 -6, 20 -9 Z" fill="#4ade80" stroke="#15803d" stroke-width="1"/>
        </svg>`,
      };
    case "neko":
      return {
        back: `<svg viewBox="-10 -12 64 56" style="position:absolute;left:-10px;top:-12px;width:64px;height:56px;overflow:visible">
          <path d="M 6 12 L 3 -2 L 17 6 Z" fill="#fde68a" stroke="#d97706" stroke-width="1.2" stroke-linejoin="round"/>
          <path d="M 7.5 10 L 6 2 L 13.5 6.8 Z" fill="#fda4af"/>
          <path d="M 34 12 L 37 -2 L 23 6 Z" fill="#fde68a" stroke="#d97706" stroke-width="1.2" stroke-linejoin="round"/>
          <path d="M 32.5 10 L 34 2 L 26.5 6.8 Z" fill="#fda4af"/>
          <path d="M 4 33 C -6 33, -9 20, -4 16" fill="none" stroke="#f59e0b" stroke-width="3.6" stroke-linecap="round"/>
        </svg>`,
        front: `<svg viewBox="-6 0 52 40" style="position:absolute;left:-6px;top:0;width:52px;height:40px;overflow:visible">
          <line x1="20" y1="2.5" x2="20" y2="7" stroke="#d97706" stroke-width="1.8" stroke-linecap="round"/>
          <line x1="16" y1="3.5" x2="17" y2="7" stroke="#d97706" stroke-width="1.6" stroke-linecap="round"/>
          <line x1="24" y1="3.5" x2="23" y2="7" stroke="#d97706" stroke-width="1.6" stroke-linecap="round"/>
        </svg>`,
      };
    case "sakura":
      return {
        front: `<svg viewBox="0 -10 46 30" style="position:absolute;left:0;top:-10px;width:46px;height:30px;overflow:visible">
          <g transform="translate(31, 6) rotate(12)">
            <ellipse cx="0" cy="-5" rx="3.2" ry="4.8" fill="#fb7185"/>
            <ellipse cx="4.7" cy="-1.5" rx="3.2" ry="4.8" fill="#f43f5e" transform="rotate(72)"/>
            <ellipse cx="2.9" cy="4" rx="3.2" ry="4.8" fill="#fb7185" transform="rotate(144)"/>
            <ellipse cx="-2.9" cy="4" rx="3.2" ry="4.8" fill="#f43f5e" transform="rotate(216)"/>
            <ellipse cx="-4.7" cy="-1.5" rx="3.2" ry="4.8" fill="#fb7185" transform="rotate(288)"/>
            <circle cx="0" cy="0" r="2.2" fill="#fde047"/>
          </g>
        </svg>`,
      };
    case "cyber":
      return {
        back: `<svg viewBox="-6 -16 52 56" style="position:absolute;left:-6px;top:-16px;width:52px;height:56px;overflow:visible">
          <line x1="20" y1="2" x2="20" y2="-8" stroke="#475569" stroke-width="2.4" stroke-linecap="round"/>
          <circle cx="20" cy="-10" r="3.4" fill="#22d3ee"/>
          <rect x="-3" y="15" width="4.2" height="10" rx="2" fill="#64748b"/>
          <rect x="38.8" y="15" width="4.2" height="10" rx="2" fill="#64748b"/>
        </svg>`,
        extra: `<div class="mochi-visor"></div>`,
      };
    case "wizard":
      return {
        front: `<svg viewBox="-12 -24 64 36" style="position:absolute;left:-12px;top:-24px;width:64px;height:36px;overflow:visible">
          <g transform="rotate(-7 20 5)">
            <ellipse cx="20" cy="5.5" rx="22.5" ry="4.8" fill="#312e81" stroke="#1e1b4b" stroke-width="1.2"/>
            <path d="M 6.5 4.5 L 19 -18 L 33.5 4.5 Z" fill="#4338ca" stroke="#1e1b4b" stroke-width="1.2" stroke-linejoin="round"/>
            <path d="M 9 1 Q 20 4.5 31 1" fill="none" stroke="#facc15" stroke-width="2.5" stroke-linecap="round"/>
            <circle cx="22" cy="-6.5" r="1.4" fill="#fde047"/>
          </g>
        </svg>`,
      };
    case "ghost":
      return {
        back: `<svg viewBox="0 0 40 48" style="position:absolute;inset:0;width:40px;height:48px;overflow:visible">
          <circle cx="7" cy="39" r="5.5" fill="#bae6fd"/><circle cx="15.5" cy="40.5" r="5.5" fill="#bae6fd"/>
          <circle cx="24.5" cy="40.5" r="5.5" fill="#bae6fd"/><circle cx="33" cy="39" r="5.5" fill="#bae6fd"/>
        </svg>`,
      };
    case "astro":
      return {
        back: `<svg viewBox="-6 -6 52 52" style="position:absolute;left:-6px;top:-6px;width:52px;height:52px;overflow:visible">
          <rect x="6" y="34" width="28" height="7" rx="3.5" fill="#f97316"/>
        </svg>`,
        front: `<svg viewBox="-5 -5 50 50" style="position:absolute;left:-5px;top:-5px;width:50px;height:50px;overflow:visible">
          <circle cx="20" cy="20" r="22.5" fill="rgba(186,230,253,0.12)" stroke="rgba(148,163,184,0.85)" stroke-width="1.7"/>
          <path d="M 5 11 A 17 17 0 0 1 17 2" fill="none" stroke="rgba(255,255,255,0.85)" stroke-width="2.3" stroke-linecap="round"/>
        </svg>`,
      };
    case "citrus":
      return {
        back: `<svg viewBox="0 -14 40 20" style="position:absolute;left:0;top:-14px;width:40px;height:20px;overflow:visible">
          <line x1="20" y1="3" x2="20" y2="-4" stroke="#78350f" stroke-width="2.6" stroke-linecap="round"/>
          <ellipse cx="26" cy="-4" rx="6.5" ry="3.4" fill="#16a34a" transform="rotate(-24 26 -4)"/>
        </svg>`,
      };
    case "knight":
      return {
        back: `<svg viewBox="-10 0 60 52" style="position:absolute;left:-10px;top:0;width:60px;height:52px;overflow:visible">
          <path d="M 6 29 L -2 45 Q 20 50 42 45 L 34 29 Z" fill="#dc2626" stroke="#991b1b" stroke-width="1"/>
        </svg>`,
        front: `<svg viewBox="0 -16 40 22" style="position:absolute;left:0;top:-16px;width:40px;height:22px;overflow:visible">
          <path d="M 10 3 L 8 -7 L 15 -2 L 20 -10 L 25 -2 L 32 -7 L 30 3 Z" fill="#facc15" stroke="#a16207" stroke-width="1.2" stroke-linejoin="round"/>
          <circle cx="20" cy="-1.5" r="1.8" fill="#ef4444"/>
        </svg>`,
      };
    case "midnight":
      return {
        front: `<svg viewBox="0 -14 44 26" style="position:absolute;left:0;top:-14px;width:44px;height:26px;overflow:visible">
          <path d="M 21 3 A 4.8 4.8 0 1 1 25 10 A 3.6 3.6 0 1 0 21 3 Z" fill="#fde047" transform="translate(8,-8) rotate(-18)"/>
          <circle cx="11" cy="7" r="1" fill="#fef08a"/>
        </svg>`,
      };
    default:
      return {};
  }
}
