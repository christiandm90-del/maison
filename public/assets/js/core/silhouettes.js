// Miniature vettoriali dei prodotti: servono dove non c'è ancora una foto
// (modelli dello Studio, schede senza copertina). Nessuna immagine da caricare.
import { raw, safeColor } from './util.js';

function shade(hex, k) {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return hex;
  let h = m[1]; if (h.length === 3) h = [...h].map(c => c + c).join('');
  const n = parseInt(h, 16);
  const f = v => Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k)));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

const SHAPES = {
  tshirt: (c, d, l) => `
    <path d="M74 34c8 10 18 15 26 15s18-5 26-15l36 12 26 38-26 18-14-14v92H52V88L38 102 12 84l26-38 36-12Z" fill="${c}" stroke="${d}" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M74 34c8 10 18 15 26 15s18-5 26-15" fill="none" stroke="${d}" stroke-width="3" stroke-linecap="round"/>
    <path d="M52 88c10 5 14 14 14 24M148 88c-10 5-14 14-14 24" fill="none" stroke="${d}" stroke-width="1.2" opacity=".6"/>
    <path d="M60 180h80" stroke="${l}" stroke-width="3" opacity=".5"/>`,
  hoodie: (c, d, l) => `
    <path d="M66 40c4-20 22-30 34-30s30 10 34 30l36 12 20 52-24 12-10-16v90H44V100l-10 16-24-12 20-52 36-12Z" fill="${c}" stroke="${d}" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M70 42c6 14 16 22 30 22s24-8 30-22c-4 22-16 36-30 36S74 64 70 42Z" fill="${d}" opacity=".55"/>
    <path d="M44 168h112v14H44z" fill="${l}" opacity=".22"/>
    <path d="M86 70v32M114 70v32" stroke="${l}" stroke-width="2.2" stroke-linecap="round" opacity=".8"/>
    <path d="M70 128h60l8 28H62Z" fill="none" stroke="${d}" stroke-width="1.2" opacity=".6"/>`,
  bag: (c, d, l) => `
    <path d="M70 62V46a30 30 0 0 1 60 0v16" fill="none" stroke="${d}" stroke-width="5" stroke-linecap="round"/>
    <path d="M44 62h112l10 128H34Z" fill="${c}" stroke="${d}" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M44 62h112" stroke="${l}" stroke-width="2" opacity=".5"/>`,
  mug: (c, d, l) => `
    <path d="M148 70c28-4 34 34 4 44l-12 3" fill="none" stroke="${d}" stroke-width="9" stroke-linecap="round"/>
    <path d="M48 52h96l-6 112c0 10-8 16-18 16H72c-10 0-18-6-18-16Z" fill="${c}" stroke="${d}" stroke-width="1.6" stroke-linejoin="round"/>
    <ellipse cx="96" cy="52" rx="48" ry="9" fill="${l}" stroke="${d}" stroke-width="1.4" opacity=".9"/>`,
  poster: (c, d) => `
    <rect x="46" y="22" width="108" height="156" fill="${c}" stroke="${d}" stroke-width="1.6"/>
    <rect x="58" y="34" width="84" height="116" fill="${d}" opacity=".16"/>
    <path d="M58 150l26-34 20 22 14-14 24 26Z" fill="${d}" opacity=".28"/><circle cx="118" cy="62" r="10" fill="${d}" opacity=".28"/>`,
  frame: (c, d, l) => `
    <rect x="38" y="22" width="124" height="156" fill="${c}" stroke="${d}" stroke-width="1.6"/>
    <rect x="50" y="34" width="100" height="132" fill="#f7f6f2" stroke="${d}" stroke-width="1"/>
    <rect x="62" y="46" width="76" height="108" fill="${d}" opacity=".16"/>
    <path d="M62 154l22-28 16 18 12-12 26 22Z" fill="${d}" opacity=".3"/><circle cx="118" cy="72" r="9" fill="${d}" opacity=".3"/>
    <path d="M38 22l12 12M162 22l-12 12M38 178l12-12M162 178l-12-12" stroke="${l}" opacity=".5"/>`,
  canvas: (c, d) => `
    <path d="M44 26h108v148H44Z" fill="${c}" stroke="${d}" stroke-width="1.6"/>
    <path d="M152 26l10-6v148l-10 6Z" fill="${d}" opacity=".35"/>
    <rect x="56" y="40" width="84" height="120" fill="${d}" opacity=".14"/>
    <path d="M56 160l26-36 18 20 14-14 26 30Z" fill="${d}" opacity=".26"/>`,
};

/** SVG pronto da inserire: `html\`${silhouette('hoodie', '#1d1d1f')}\``. */
export function silhouette(type, color = '#e6e6e2', label = '') {
  const body = SHAPES[type] || SHAPES.poster;
  const c = safeColor(color);
  const dark = shade(c, -.28), light = shade(c, .45);
  return raw(`<svg class="sil" viewBox="0 0 200 200" role="img" aria-label="${label.replace(/[<>"&]/g, '')}" xmlns="http://www.w3.org/2000/svg">${body(c, dark, light)}</svg>`);
}

/** Tipo di silhouette più adatto a un nome (per i cataloghi dei fornitori senza immagine). */
export function guessType(name = '') {
  const n = name.toLowerCase();
  if (/hood|felpa|sweat/.test(n)) return 'hoodie';
  if (/tee|shirt|maglia|polo|tank|top/.test(n)) return 'tshirt';
  if (/tote|bag|borsa|zain|backpack/.test(n)) return 'bag';
  if (/mug|tazza|cup/.test(n)) return 'mug';
  if (/frame|cornic|quadro/.test(n)) return 'frame';
  if (/canvas|tela/.test(n)) return 'canvas';
  return 'poster';
}
