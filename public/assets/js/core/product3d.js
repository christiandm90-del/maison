// Anteprima 3D del PRODOTTO SOLO (nessun manichino): capo "ghost mannequin" gonfiato, tazza, borsa, poster, quadro, tela.
// Tutto procedurale: sagome disegnate su canvas -> distanza dal bordo -> volume con pieghe -> texture del tessuto.
// Il design arriva già composto sull'INTERA area di stampa del fornitore (sfondo trasparente) e qui viene
// posizionato nel rettangolo giusto del capo (vedi PLACEMENT_RECTS).
const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
let threePromise;
const loadThree = () => threePromise ||= import(THREE_URL).catch(e => { threePromise = null; throw e; });

export const MOCKUP_TYPES = ['tshirt', 'hoodie', 'bag', 'mug', 'poster', 'frame', 'canvas'];
export const MOCKUP_NAMES = { tshirt: 'T-shirt', hoodie: 'Felpa', bag: 'Borsa', mug: 'Tazza', poster: 'Poster', frame: 'Quadro incorniciato', canvas: 'Tela' };

/** Normalizza gli id di posizione dei fornitori in una superficie nota. */
export function surfaceOf(id) {
  const s = String(id ?? '').toLowerCase().replace(/[\s\-]+/g, '_');
  if (/sleeve/.test(s)) return /right/.test(s) ? 'sleeve_right' : 'sleeve_left';
  if (/chest|pocket/.test(s)) return /right/.test(s) ? 'chest_right' : 'chest_left';
  if (/label|tag|neck|inside|hood|collar|cuff|waist/.test(s)) return 'other';
  if (/back|retro|rear/.test(s)) return 'back';
  if (/front|default|wrap|mug|main|print|large|fronte|lato|poster|canvas|frame/.test(s) || s === '') return 'front';
  return 'other';
}

// Coordinate normalizzate (0..1) nel riquadro 1000×1000 in cui è disegnata la sagoma del capo.
// panel: pannello su cui si stampa; cx: centro orizzontale; y: bordo superiore (oppure cy: centro verticale);
// w: larghezza del design; hMax: altezza massima; rot: rotazione in gradi (maniche: segue l'asse della manica).
// "left" è la parte sinistra di CHI INDOSSA il capo, cioè a destra guardando il capo di fronte.
export const PLACEMENT_RECTS = {
  tshirt: {
    front: { panel: 'front', cx: .5, y: .262, w: .33, hMax: .5 },
    back: { panel: 'back', cx: .5, y: .2, w: .35, hMax: .56 },
    chest_left: { panel: 'front', cx: .625, y: .27, w: .115, hMax: .15 },
    chest_right: { panel: 'front', cx: .375, y: .27, w: .115, hMax: .15 },
    sleeve_left: { panel: 'front', cx: .835, cy: .285, w: .085, hMax: .13, rot: -42 },
    sleeve_right: { panel: 'front', cx: .165, cy: .285, w: .085, hMax: .13, rot: 42 },
  },
  hoodie: {
    front: { panel: 'front', cx: .5, y: .335, w: .3, hMax: .5 },
    back: { panel: 'back', cx: .5, y: .3, w: .34, hMax: .55 },
    chest_left: { panel: 'front', cx: .62, y: .34, w: .1, hMax: .13 },
    chest_right: { panel: 'front', cx: .38, y: .34, w: .1, hMax: .13 },
    sleeve_left: { panel: 'front', cx: .79, cy: .45, w: .06, hMax: .3, rot: -7 },
    sleeve_right: { panel: 'front', cx: .21, cy: .45, w: .06, hMax: .3, rot: 7 },
  },
  bag: {
    front: { panel: 'front', cx: .5, cy: .6, w: .46, hMax: .56 },
    back: { panel: 'back', cx: .5, cy: .6, w: .46, hMax: .56 },
  },
};

const S = 1.5;            // lato del riquadro dei capi in unità 3D
const WORK = 1024;        // lato delle texture dei capi
const U = WORK / 1000;    // da unità di disegno (0..1000) a pixel di texture

/* ───────────── colori ───────────── */
function rgbOf(T, color) {
  let c;
  try { c = new T.Color(color || '#f4f4f2'); } catch { c = new T.Color('#f4f4f2'); }
  return [Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255)];
}
const toCss = ([r, g, b], a = 1) => `rgba(${r | 0},${g | 0},${b | 0},${a})`;
const mix = (c, to, k) => c.map((v, i) => v + (to[i] - v) * k);
const lum = ([r, g, b]) => (.2126 * r + .7152 * g + .0722 * b) / 255;
const shade = (c, k) => k < 0 ? mix(c, [0, 0, 0], -k) : mix(c, [255, 255, 255], k);

const makeCanvas = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

/* ───────────── sagome dei capi (riquadro 1000×1000) ───────────── */
function teePath(back) {
  const p = new Path2D();
  p.moveTo(402, 118);
  if (!back) { p.bezierCurveTo(412, 172, 456, 218, 500, 218); p.bezierCurveTo(544, 218, 588, 172, 598, 118); }
  else { p.bezierCurveTo(430, 138, 470, 146, 500, 146); p.bezierCurveTo(530, 146, 570, 138, 598, 118); }
  p.quadraticCurveTo(680, 128, 768, 168);
  p.lineTo(924, 338);
  p.quadraticCurveTo(882, 384, 826, 404);
  p.lineTo(728, 354);
  p.bezierCurveTo(727, 500, 726, 700, 722, 884);
  p.quadraticCurveTo(500, 902, 278, 884);
  p.bezierCurveTo(274, 700, 273, 500, 272, 354);
  p.lineTo(174, 404);
  p.quadraticCurveTo(118, 384, 76, 338);
  p.lineTo(232, 168);
  p.quadraticCurveTo(320, 128, 402, 118);
  p.closePath();
  return p;
}

function hoodiePath() {
  const p = new Path2D();
  p.moveTo(500, 16);
  p.bezierCurveTo(582, 16, 652, 56, 652, 128);
  p.bezierCurveTo(652, 150, 644, 160, 630, 168);
  p.quadraticCurveTo(700, 172, 764, 194);
  p.bezierCurveTo(800, 400, 850, 620, 890, 772);
  p.quadraticCurveTo(836, 802, 774, 806);
  p.bezierCurveTo(748, 690, 716, 540, 702, 426);
  p.bezierCurveTo(708, 600, 714, 760, 710, 906);
  p.quadraticCurveTo(500, 924, 290, 906);
  p.bezierCurveTo(286, 760, 292, 600, 298, 426);
  p.bezierCurveTo(284, 540, 252, 690, 226, 806);
  p.quadraticCurveTo(164, 802, 110, 772);
  p.bezierCurveTo(150, 620, 200, 400, 236, 194);
  p.quadraticCurveTo(300, 172, 370, 168);
  p.bezierCurveTo(356, 160, 348, 150, 348, 128);
  p.bezierCurveTo(348, 56, 418, 16, 500, 16);
  p.closePath();
  return p;
}
const hoodieOpening = () => {
  const p = new Path2D();
  p.moveTo(414, 172);
  p.bezierCurveTo(402, 120, 432, 66, 500, 62);
  p.bezierCurveTo(568, 66, 598, 120, 586, 172);
  p.lineTo(500, 292);
  p.closePath();
  return p;
};

const bagPath = () => {
  const p = new Path2D();
  p.moveTo(200, 250);
  p.lineTo(800, 250);
  p.bezierCurveTo(806, 500, 818, 760, 826, 930);
  p.quadraticCurveTo(500, 952, 174, 930);
  p.bezierCurveTo(182, 760, 194, 500, 200, 250);
  p.closePath();
  return p;
};

// Parametri di volume per tipo di capo: A = spessore (unità 3D), D = distanza dal bordo oltre cui è pieno
const BODY = {
  tshirt: { A: .2, D: .2, n: 2, ridge: .013 },
  hoodie: { A: .24, D: .17, n: 2.2, ridge: .016 },
  bag: { A: .11, D: .13, n: 3, ridge: .01 },
};
const SHAPES = {
  tshirt: { front: () => ({ outer: teePath(false) }), back: () => ({ outer: teePath(true) }) },
  hoodie: { front: () => ({ outer: hoodiePath(), cut: hoodieOpening() }), back: () => ({ outer: hoodiePath() }) },
  bag: { front: () => ({ outer: bagPath() }), back: () => ({ outer: bagPath() }) },
};

function maskCanvas(type, kind, size, dilate = 0) {
  const c = makeCanvas(size), g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, size, size);
  g.save(); g.scale(size / 1000, size / 1000);
  const shape = SHAPES[type][kind]();
  g.fillStyle = '#fff'; g.fill(shape.outer);
  if (dilate) { g.strokeStyle = '#fff'; g.lineWidth = dilate; g.lineJoin = 'round'; g.stroke(shape.outer); }
  if (shape.cut) { g.globalCompositeOperation = 'destination-out'; g.fill(shape.cut); }
  g.restore();
  if (shape.cut) {
    // destination-out ha reso trasparente: si riporta su nero opaco
    const out = makeCanvas(size), o = out.getContext('2d');
    o.fillStyle = '#000'; o.fillRect(0, 0, size, size); o.drawImage(c, 0, 0);
    return out;
  }
  return c;
}

/** Distanza dal bordo (in frazioni del riquadro) con trasformata a due passate, poi ammorbidita. */
function distanceField(mask, N) {
  const small = makeCanvas(N), g = small.getContext('2d', { willReadFrequently: true });
  g.drawImage(mask, 0, 0, N, N);
  const px = g.getImageData(0, 0, N, N).data;
  const d = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) d[i] = px[i * 4] > 127 ? 1e4 : 0;
  const R2 = Math.SQRT2;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x; if (!d[i]) continue;
    let v = d[i];
    if (x > 0) v = Math.min(v, d[i - 1] + 1);
    if (y > 0) { v = Math.min(v, d[i - N] + 1); if (x > 0) v = Math.min(v, d[i - N - 1] + R2); if (x < N - 1) v = Math.min(v, d[i - N + 1] + R2); }
    if (x === 0 || y === 0 || x === N - 1 || y === N - 1) v = Math.min(v, 1);
    d[i] = v;
  }
  for (let y = N - 1; y >= 0; y--) for (let x = N - 1; x >= 0; x--) {
    const i = y * N + x; if (!d[i]) continue;
    let v = d[i];
    if (x < N - 1) v = Math.min(v, d[i + 1] + 1);
    if (y < N - 1) { v = Math.min(v, d[i + N] + 1); if (x < N - 1) v = Math.min(v, d[i + N + 1] + R2); if (x > 0) v = Math.min(v, d[i + N - 1] + R2); }
    d[i] = v;
  }
  for (let i = 0; i < d.length; i++) d[i] /= N;
  // sfocatura per togliere la cresta dell'asse mediano
  const tmp = new Float32Array(d.length);
  for (let pass = 0; pass < 3; pass++) {
    const src = pass % 2 ? tmp : d, dst = pass % 2 ? d : tmp;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let s = 0, c = 0;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= N || yy >= N) continue;
        s += src[yy * N + xx]; c++;
      }
      dst[y * N + x] = src[y * N + x] === 0 ? 0 : s / c;
    }
    if (pass === 2) d.set(dst);
  }
  return { d, N, at(u, v) {
    const x = Math.min(N - 1.001, Math.max(0, u * N - .5)), y = Math.min(N - 1.001, Math.max(0, v * N - .5));
    const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i = y0 * N + x0;
    return d[i] * (1 - fx) * (1 - fy) + d[i + 1] * fx * (1 - fy) + d[i + N] * (1 - fx) * fy + d[i + N + 1] * fx * fy;
  } };
}

/* ───────────── pieghe ───────────── */
const folds = [];
function addFolds(list, x, y, from, to, n, len, w, amp) {
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0 : i / (n - 1);
    list.push({ x, y, ang: from + (to - from) * t, len: len * (.8 + .4 * ((i * 7) % 5) / 5), w: w * (.8 + .5 * ((i * 3) % 4) / 4), amp: amp * (i % 2 ? -1 : 1) * (.7 + .5 * ((i * 5) % 3) / 3) });
  }
}
function foldsFor(type, kind) {
  const l = [];
  if (type === 'tshirt') {
    const k = kind === 'back' ? .55 : 1;
    addFolds(l, .275, .37, 1.0, 1.45, 5, .3, .007, .014 * k);
    addFolds(l, .725, .37, Math.PI - 1.0, Math.PI - 1.45, 5, .3, .007, -.013 * k);
    addFolds(l, .28, .86, -1.9, -1.2, 3, .22, .012, .012 * k);
    addFolds(l, .72, .86, -1.2, -1.9, 3, .22, .012, -.011 * k);
    addFolds(l, .35, .22, 1.9, 2.2, 2, .16, .008, .007 * k);
    addFolds(l, .65, .22, 1.2, .9, 2, .16, .008, -.007 * k);
    addFolds(l, .24, .24, .8, 1.1, 3, .14, .006, .008);   // manica sx
    addFolds(l, .76, .24, 2.3, 2.0, 3, .14, .006, -.008); // manica dx
    addFolds(l, .5, .5, 1.5, 1.7, 2, .3, .025, .005);
  } else if (type === 'hoodie') {
    const k = kind === 'back' ? .55 : 1;
    addFolds(l, .3, .43, 1.0, 1.5, 5, .3, .008, .015 * k);
    addFolds(l, .7, .43, Math.PI - 1.0, Math.PI - 1.5, 5, .3, .008, -.015 * k);
    addFolds(l, .27, .87, -1.7, -1.3, 3, .12, .01, .01);
    addFolds(l, .73, .87, -1.4, -1.8, 3, .12, .01, -.01);
    addFolds(l, .21, .28, 1.45, 1.6, 6, .32, .007, .011); // maniche lunghe: pieghe del gomito
    addFolds(l, .79, .28, 1.65, 1.55, 6, .32, .007, -.011);
    addFolds(l, .5, .45, 1.45, 1.7, 3, .34, .03, .006);
  } else {
    addFolds(l, .3, .3, 1.2, 1.7, 3, .5, .03, .008);
    addFolds(l, .7, .3, 1.9, 1.5, 3, .5, .03, -.008);
  }
  return l;
}
const foldAt = (list, u, v) => {
  let s = 0;
  for (const f of list) {
    const dx = u - f.x, dy = v - f.y, ca = Math.cos(f.ang), sa = Math.sin(f.ang);
    const along = dx * ca + dy * sa; if (along < 0 || along > f.len) continue;
    const perp = -dx * sa + dy * ca; if (Math.abs(perp) > f.w * 3) continue;
    s += f.amp * Math.sin(Math.PI * along / f.len) * Math.exp(-(perp * perp) / (f.w * f.w));
  }
  return s;
};
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Profilo della sezione: pendenza finita sul bordo (così i due pannelli si chiudono senza fessure laterali)
const profile = t => Math.sin(t * Math.PI / 2) * .92 + .08 * (1 - Math.pow(1 - t, 2));

/** Griglia con spessore ricavato dalla distanza dal bordo; sign +1 fronte, -1 retro. */
function inflate(T, type, kind, field, mask) {
  const P = BODY[type], segs = type === 'bag' ? 120 : 190, list = foldsFor(type, kind);
  const sign = kind === 'back' ? -1 : 1;
  const geo = new T.PlaneGeometry(S, S, segs, segs);
  const pos = geo.attributes.position, uv = geo.attributes.uv;
  for (let iy = 0; iy <= segs; iy++) for (let ix = 0; ix <= segs; ix++) {
    const i = iy * (segs + 1) + ix, u = ix / segs, v = iy / segs;
    const d = field.at(u, v);
    let z = 0;
    if (d > 0) {
      const t = Math.min(1, d / P.D);
      let body = P.A * profile(t);
      const ridge = P.ridge * Math.exp(-Math.pow((d - .018) / .011, 2));
      let w = foldAt(list, u, v) * smooth(.01, .06, d);
      w += .0045 * (Math.sin(u * 23 + v * 5 + kind.length) * Math.sin(v * 17 - u * 3)) * smooth(.02, .09, d);
      if (type === 'hoodie') {
        body *= 1 - .22 * smooth(.84, .91, v) * (u > .27 && u < .73 ? 1 : 0);          // fascia elastica più raccolta
        if (kind === 'front' && u > .3 && u < .7 && v > .56 && v < .82) {             // tasca a canguro
          const e = Math.min(u - .33, .67 - u, v - .58, .8 - v);
          w += .03 * smooth(-.02, .025, e) * (kind === 'front' ? 1 : 0);
        }
      }
      if (type === 'bag') w *= .5;
      z = body + ridge + w;
    }
    pos.setZ(i, sign * z);
    uv.setXY(i, kind === 'back' ? 1 - u : u, 1 - v);
  }
  if (sign < 0) { // gira l'ordine dei triangoli perché la normale esterna guardi indietro
    const idx = geo.index.array;
    for (let i = 0; i < idx.length; i += 3) { const a = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = a; }
  }
  geo.computeVertexNormals();
  return geo;
}

/* ───────────── tessuti ───────────── */
function weaveTile(kind) {
  const N = 128, c = makeCanvas(N), g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#808080'; g.fillRect(0, 0, N, N);
  const img = g.getImageData(0, 0, N, N), d = img.data;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = (y * N + x) * 4;
    let v = 128;
    if (kind === 'jersey') { // maglia: colonne di "V"
      const col = (x % 4), row = (y % 3);
      v += (col === 1 || col === 2 ? 38 : -34) * (row === 0 ? 1 : .55) + (Math.sin(x * 1.57 + y * .5) * 14);
    } else if (kind === 'fleece') {
      v += (Math.sin(x * .9) * Math.sin(y * 1.3) * 22) + (Math.random() - .5) * 46;
    } else if (kind === 'ceramic') { v = 128 + (Math.random() - .5) * 4; }
    else { // tela / canvas: ordito e trama
      v += ((x % 6 < 3) !== (y % 6 < 3) ? 30 : -30) + (Math.random() - .5) * 28;
    }
    d[i] = d[i + 1] = d[i + 2] = Math.max(0, Math.min(255, v)); d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}
/** Texture chiara da moltiplicare sul colore: dà grana al tessuto e anche al design stampato. */
function multiplyTile(kind) {
  const c = weaveTile(kind), g = c.getContext('2d', { willReadFrequently: true });
  const img = g.getImageData(0, 0, 128, 128), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const v = 255 - Math.abs(d[i] - 128) * (kind === 'jersey' ? .38 : .3); d[i] = d[i + 1] = d[i + 2] = v; }
  g.putImageData(img, 0, 0);
  return c;
}

const stitch = (g, path, color, width = 2.2, dash = [9, 6]) => {
  g.save(); g.strokeStyle = color; g.lineWidth = width; g.setLineDash(dash); g.lineCap = 'round'; g.stroke(path); g.restore();
};
const line = (...pts) => { const p = new Path2D(); p.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) p.lineTo(pts[i], pts[i + 1]); return p; };
const mirrorX = pts => pts.map((v, i) => i % 2 ? v : 1000 - v);

function placeDesign(g, rect, img, size) {
  if (!rect || !img) return;
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  if (!iw || !ih) return;
  const aspect = iw / ih;
  let w = rect.w * size, h = w / aspect;
  const hMax = (rect.hMax ?? 1) * size;
  if (h > hMax) { h = hMax; w = h * aspect; }
  const cx = rect.cx * size, cy = rect.cy != null ? rect.cy * size : rect.y * size + h / 2;
  g.save();
  g.translate(cx, cy); g.rotate((rect.rot || 0) * Math.PI / 180);
  g.globalAlpha = .97;
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, -w / 2, -h / 2, w, h);
  g.restore();
}

function paintGarment(T, type, kind, rgb, designs, tiles, into) {
  const WK = type === 'bag' ? WORK : GW, UU = WK / 1000;
  const c = into || makeCanvas(WK), g = c.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, WK, WK);
  const dark = lum(rgb) < .3;
  const edge = shade(rgb, dark ? .16 : -.14), hi = shade(rgb, dark ? .22 : .14), stitchCol = toCss(shade(rgb, dark ? .26 : -.22), .5);
  g.fillStyle = toCss(rgb); g.fillRect(0, 0, WK, WK);

  // design
  const rects = PLACEMENT_RECTS[type];
  for (const [surface, img] of Object.entries(designs)) {
    const r = rects?.[surface];
    if (r && r.panel === kind) placeDesign(g, r, img, WK);
  }
  // grana del tessuto sopra tutto (anche sopra la stampa)
  g.save();
  g.globalCompositeOperation = 'multiply';
  g.fillStyle = g.createPattern(tiles.mul, 'repeat');
  const ks = .5 * WK / WORK; g.scale(ks, ks); g.fillRect(0, 0, WK / ks, WK / ks);
  g.restore();

  g.save(); g.scale(UU, UU);
  if (type === 'tshirt') {
    // collo a costine
    const neck = new Path2D();
    if (kind === 'front') { neck.moveTo(402, 118); neck.bezierCurveTo(412, 172, 456, 218, 500, 218); neck.bezierCurveTo(544, 218, 588, 172, 598, 118); }
    else { neck.moveTo(402, 118); neck.bezierCurveTo(430, 138, 470, 146, 500, 146); neck.bezierCurveTo(530, 146, 570, 138, 598, 118); }
    g.save(); g.lineCap = 'butt'; g.lineJoin = 'round';
    g.strokeStyle = toCss(mix(rgb, edge, .9)); g.lineWidth = 30; g.stroke(neck);
    g.strokeStyle = toCss(hi, .28); g.lineWidth = 3; g.setLineDash([2, 4]);
    for (let k = -10; k <= 10; k += 5) { g.save(); g.translate(0, k * (kind === 'front' ? 1 : .8)); g.stroke(neck); g.restore(); }
    g.restore();
    const inner = new Path2D(); inner.addPath(neck, new DOMMatrix().translate(0, 20));
    stitch(g, inner, stitchCol, 2);
    // cuciture: orli e attaccatura manica
    stitch(g, line(278, 861, 500, 877, 722, 861), stitchCol, 2.2);
    stitch(g, line(100, 346, 160, 391), stitchCol, 2.2); stitch(g, line(900, 346, 840, 391), stitchCol, 2.2);
    const sl = new Path2D(); sl.moveTo(232, 172); sl.quadraticCurveTo(262, 270, 272, 352); stitch(g, sl, stitchCol, 2.2, [10, 5]);
    const sr = new Path2D(); sr.moveTo(768, 172); sr.quadraticCurveTo(738, 270, 728, 352); stitch(g, sr, stitchCol, 2.2, [10, 5]);
  } else if (type === 'hoodie') {
    const rib = (poly, vertical) => {
      g.save(); const p = new Path2D(); p.moveTo(poly[0], poly[1]); for (let i = 2; i < poly.length; i += 2) p.lineTo(poly[i], poly[i + 1]); p.closePath();
      g.clip(p); g.fillStyle = toCss(mix(rgb, edge, .75)); g.fill(p);
      g.strokeStyle = toCss(shade(rgb, dark ? .26 : -.28), .55); g.lineWidth = 2.4;
      const [xs, ys] = [poly.filter((_, i) => i % 2 === 0), poly.filter((_, i) => i % 2)];
      for (let t = Math.min(...xs) - 120; t < Math.max(...xs) + 120; t += 8) { g.beginPath(); g.moveTo(t, Math.min(...ys) - 20); g.lineTo(t + (vertical ? 0 : 0), Math.max(...ys) + 20); g.stroke(); }
      g.restore();
    };
    rib([292, 850, 708, 850, 710, 908, 290, 908]);
    // polsini lungo l'asse delle maniche
    const cuff = (a, b, c, d) => { // a-b bordo esterno->interno del polsino; c-d punti più su
      g.save(); const p = new Path2D(); p.moveTo(...a); p.lineTo(...b); p.lineTo(...d); p.lineTo(...c); p.closePath();
      g.clip(p); g.fillStyle = toCss(mix(rgb, edge, .75)); g.fill(p);
      g.strokeStyle = toCss(shade(rgb, dark ? .26 : -.28), .55); g.lineWidth = 2.2;
      const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
      for (let t = 0; t < L; t += 8) { const x = a[0] + dx * t / L, y = a[1] + dy * t / L; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (c[0] - a[0]), y + (c[1] - a[1])); g.stroke(); }
      g.restore();
    };
    cuff([110, 772], [226, 806], [122, 712], [235, 746]); cuff([890, 772], [774, 806], [878, 712], [765, 746]);
    stitch(g, line(122, 712, 235, 746), stitchCol, 2); stitch(g, line(878, 712, 765, 746), stitchCol, 2); stitch(g, line(292, 850, 708, 850), stitchCol, 2);
    // spalle e raglan
    stitch(g, line(236, 198, 298, 426), stitchCol, 2.2, [10, 5]); stitch(g, line(764, 198, 702, 426), stitchCol, 2.2, [10, 5]);
    if (kind === 'front') {
      // tasca a canguro
      const pocket = new Path2D(); pocket.moveTo(372, 560); pocket.lineTo(628, 560); pocket.lineTo(686, 812); pocket.lineTo(314, 812); pocket.closePath();
      g.save(); g.strokeStyle = toCss(shade(rgb, dark ? .25 : -.3), .6); g.lineWidth = 3; g.stroke(pocket); g.restore();
      stitch(g, line(372 + 10, 574, 628 - 10, 574, 676, 798, 324, 798, 372 + 10, 574), stitchCol, 2);
      for (const [x1, y1, x2, y2, side] of [[372, 560, 336, 690, 1], [628, 560, 664, 690, -1]]) {
        const sh = g.createLinearGradient(x1, y1, x1 + side * 38, y1 + 12); sh.addColorStop(0, 'rgba(0,0,0,.34)'); sh.addColorStop(1, 'rgba(0,0,0,0)');
        g.save(); g.fillStyle = sh; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.lineTo(x2 + side * 36, y2); g.lineTo(x1 + side * 36, y1); g.closePath(); g.fill(); g.restore();
      }
      const gr = g.createLinearGradient(0, 548, 0, 600); gr.addColorStop(0, 'rgba(0,0,0,.28)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.save(); g.globalCompositeOperation = 'multiply'; g.fillStyle = gr; g.fillRect(372, 548, 256, 52); g.restore();
    } else {
      stitch(g, line(500, 20, 500, 170), stitchCol, 2, [10, 6]);
    }
  } else if (type === 'bag') {
    stitch(g, line(206, 300, 794, 300), stitchCol, 2.6); stitch(g, line(206, 312, 794, 312), stitchCol, 2.6);
    stitch(g, line(176, 910, 824, 910), stitchCol, 2.2);
    stitch(g, line(214, 320, 186, 910), stitchCol, 2, [7, 5]); stitch(g, line(786, 320, 814, 910), stitchCol, 2, [7, 5]);
    for (const x of [330, 670]) { // attacco dei manici: quadrato cucito con croce
      g.save(); g.strokeStyle = stitchCol; g.lineWidth = 2.2; g.setLineDash([]); g.strokeRect(x - 28, 252, 56, 112); g.beginPath(); g.moveTo(x - 28, 252); g.lineTo(x + 28, 364); g.moveTo(x + 28, 252); g.lineTo(x - 28, 364); g.stroke(); g.restore();
    }
    const gr = g.createLinearGradient(0, 250, 0, 330); gr.addColorStop(0, 'rgba(0,0,0,.2)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.save(); g.globalCompositeOperation = 'multiply'; g.fillStyle = gr; g.fillRect(190, 250, 620, 80); g.restore();
  }
  g.restore();
  return c;
}

/* ───────────── luce di studio e ombra ───────────── */
function studioEnvironment(T, renderer) {
  const scene = new T.Scene();
  const geo = new T.SphereGeometry(20, 48, 24);
  const col = new Float32Array(geo.attributes.position.count * 3);
  const top = new T.Color('#d8dce4'), bot = new T.Color('#5e5b57'), c = new T.Color();
  for (let i = 0; i < geo.attributes.position.count; i++) { c.copy(bot).lerp(top, (geo.attributes.position.getY(i) / 20 + 1) / 2); col.set([c.r, c.g, c.b], i * 3); }
  geo.setAttribute('color', new T.BufferAttribute(col, 3));
  scene.add(new T.Mesh(geo, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide })));
  const box = (w, h, x, y, z, k) => {
    const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ side: T.DoubleSide, toneMapped: false }));
    m.material.color.setRGB(k, k, k * .98); m.position.set(x, y, z); m.lookAt(0, 0, 0); scene.add(m);
  };
  box(9, 7, -7, 8, 9, 7);      // luce principale in alto a sinistra
  box(6, 9, 10, 2, 7, 3.4);    // riempimento a destra
  box(14, 2.4, 0, 11, -2, 5.5);// striscia in alto
  box(8, 5, 0, 1, -10, 2.2);   // controluce
  box(3, 10, -11, 0, 0, 3.2);  // lama laterale sinistra
  const pm = new T.PMREMGenerator(renderer);
  const tex = pm.fromScene(scene, .035).texture;
  pm.dispose();
  scene.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
  return tex;
}

function shadowTexture(T) {
  const c = makeCanvas(256), g = c.getContext('2d');
  const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(.45, 'rgba(0,0,0,.22)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  const t = new T.CanvasTexture(c); return t;
}

/* ───────────── modelli ───────────── */
const imgSize = el => el ? [el.naturalWidth || el.videoWidth || el.width || 1, el.naturalHeight || el.videoHeight || el.height || 1] : [3, 4];

function normaliseDesigns(designs) {
  const out = {};
  const entries = Object.entries(designs || {}).filter(([, v]) => v);
  // gli id esatti ('front') vincono sugli alias ('default')
  for (const [k, v] of entries.sort(([a], [b]) => (a === surfaceOf(a) ? 1 : 0) - (b === surfaceOf(b) ? 1 : 0))) {
    const s = surfaceOf(k); if (s !== 'other') out[s] = v;
  }
  return out;
}

/* ───────────── capi volumetrici: t-shirt e felpa ─────────────
   Ogni capo è un guscio CAVO (esterno + interno + bordo con spessore) costruito con anelli superellittici:
   corpo, maniche, cappuccio. Aperture vere a orlo, polsini, collo e cappuccio. Le stampe sono proiettate
   dalla sagoma frontale/posteriore (stesse coordinate di PLACEMENT_RECTS), quindi restano identiche al design. */
const WS = S / 1000;      // unità sagoma (0..1000) → unità 3D
const GW = 2048;          // risoluzione texture di stampa dei capi
const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = x => Math.min(1, Math.max(0, x));
const sgnpow = (v, p) => Math.sign(v) * Math.pow(Math.abs(v), p);
const sup = (th, n) => [sgnpow(Math.cos(th), 2 / n), sgnpow(Math.sin(th), 2 / n)];
const GAP = 36 * Math.PI / 180;     // apertura dello scollo davanti dove il cappuccio non è cucito
const AMAX = 44 * Math.PI / 180;

function hash3(x, y, z) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise3(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), fx = x - ix, fy = y - iy, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
  const h = (a, b, c) => hash3(ix + a, iy + b, iz + c);
  const a = lerp(lerp(h(0, 0, 0), h(1, 0, 0), u), lerp(h(0, 1, 0), h(1, 1, 0), u), v);
  const b = lerp(lerp(h(0, 0, 1), h(1, 0, 1), u), lerp(h(0, 1, 1), h(1, 1, 1), u), v);
  return lerp(a, b, w) * 2 - 1;
}
const fbm = (x, y, z) => noise3(x, y, z) * .55 + noise3(x * 2.1 + 7, y * 2.1, z * 2.1) * .3 + noise3(x * 4.3, y * 4.3 + 3, z * 4.3) * .15;

function table(keys) {
  const cr = (a, b, c, d, t) => .5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
  return x => {
    const n = keys.length;
    if (x <= keys[0][0]) return keys[0].slice(1);
    if (x >= keys[n - 1][0]) return keys[n - 1].slice(1);
    let i = 1; while (keys[i][0] < x) i++;
    const k0 = keys[i - 1], k1 = keys[i], p0 = keys[i - 2] || k0, p3 = keys[i + 1] || k1, t = (x - k0[0]) / (k1[0] - k0[0]);
    return k0.slice(1).map((_, c) => cr(p0[c + 1], k0[c + 1], k1[c + 1], p3[c + 1], t));
  };
}
const span = (a, b, n) => Array.from({ length: n + 1 }, (_, k) => a + (b - a) * k / n);

const dipTee = th => { const s = Math.sin(th); return s > 0 ? 100 * Math.pow(s, 2.4) : 28 * Math.pow(-s, 2.2); };
const dipHood = th => { const q = Math.abs(th - Math.PI / 2); return q < GAP ? 40 * Math.pow(Math.cos(Math.PI / 2 * q / GAP), 1.4) : 0; };

const HOOD = { rx: 165, ry: 160, rz: 135, y0: 110, z0: -18, e0: -.3443, e1: .2, e2: .85 };
const hoodRing = e => [HOOD.rx * Math.pow(Math.cos(e), .9), HOOD.rz * Math.cos(e)];
const hoodAlpha = e => {
  if (e >= HOOD.e2) return 0;
  if (e <= HOOD.e1) return GAP + (AMAX - GAP) * smooth(HOOD.e0, HOOD.e1, e);
  const x = (e - HOOD.e1) / (HOOD.e2 - HOOD.e1);
  return AMAX * Math.pow(Math.max(0, 1 - Math.pow(x, 2.4)), .55);
};
const APP = {
  tshirt: {
    top: 118, bottom: 884, th: 4, zc: 0, ex: 2.5, sag: 9, dip: dipTee,
    ys: [118, 122, 128, 135.5, 143, 150, 159, ...span(168, 884, 56)],
    keys: table([[118, 98, 74], [125, 139, 84], [135.5, 178, 92], [150, 206, 100], [168, 226, 106], [200, 236, 114], [260, 236, 120], [354, 228, 122], [500, 226, 122], [700, 224, 118], [884, 222, 112]]),
    armpit: [[272, 360], [728, 360]],
    sleeve: { A: [340, 200], C: [125, 371], cap: 130, ex: 2.2, zf: 52, th: 4, rzk: .8, bend: 0, r: (s, L) => lerp(96, 59, smooth(120, L, s)) },
  },
  hoodie: {
    top: 164, bottom: 906, th: 7, zc: -18, ex: 2.5, sag: 9, dip: dipHood,
    ys: [164, 166, 169, 172, 176, 180, 185, 190, 197, ...span(205, 906, 56)],
    keys: table([[164, hoodRing(HOOD.e0)[0], hoodRing(HOOD.e0)[1]], [172, 176, 122], [180, 194, 124], [190, 206, 126], [205, 214, 128], [240, 222, 132], [340, 216, 134], [426, 205, 134], [600, 207, 134], [780, 210, 132], [850, 206, 126], [906, 198, 118]]),
    armpit: [[298, 430], [702, 430]],
    sleeve: { A: [290, 222], C: [168, 789], cap: 110, ex: 2.15, zf: 62, th: 7, rzk: .92, bend: 8, r: (s, L) => 66 - 8 * smooth(.35 * L, .95 * L, s) - 4 * smooth(L - 80, L - 50, s) },
  },
};
const FOLDS = {};
function wrinkles(type, x, y, z) {
  const f = FOLDS[type] ||= { front: foldsFor(type, 'front'), back: foldsFor(type, 'back') };
  let d = fbm(x * .013, y * .013, z * .013) * (type === 'hoodie' ? 3.6 : 2.6);
  d += foldAt(z >= 0 ? f.front : f.back, x / 1000, y / 1000) / WS * .9;
  return d;
}
function armpitAO(type, x, y) {
  let k = 1;
  for (const [ax, ay] of APP[type].armpit) { const d = Math.hypot(x - ax, y - ay); k -= .34 * Math.exp(-Math.pow(d / 78, 2)); }
  return Math.max(.45, k);
}

/** Guscio cavo da una griglia di punti (unità sagoma). Restituisce geometrie esterna, interna e bordo. */
function buildShell(T, o) {
  const { nr, nc, closed, point, thickness, surf, aoOut, aoIn, disp, ribOf, rim = {} } = o;
  const W = nc + 1, N = nr * W;
  const P = new Float64Array(N * 3);
  for (let i = 0; i < nr; i++) for (let j = 0; j <= nc; j++) P.set(point(i, j), (i * W + j) * 3);
  const jw = j => closed ? ((j % nc) + nc) % nc : Math.min(nc, Math.max(0, j));
  let cx = 0, cy = 0, cz = 0;
  for (let k = 0; k < N; k++) { cx += P[k * 3]; cy += P[k * 3 + 1]; cz += P[k * 3 + 2]; }
  cx /= N; cy /= N; cz /= N;
  const Nn = new Float64Array(N * 3);
  let vote = 0;
  for (let i = 0; i < nr; i++) for (let j = 0; j <= nc; j++) {
    const i0 = Math.max(0, i - 1), i1 = Math.min(nr - 1, i + 1), jj = jw(j), ja = jw(j - 1), jb = jw(j + 1);
    const a = (i1 * W + jj) * 3, b = (i0 * W + jj) * 3, c = (i * W + jb) * 3, d = (i * W + ja) * 3;
    const ux = P[a] - P[b], uy = P[a + 1] - P[b + 1], uz = P[a + 2] - P[b + 2], vx = P[c] - P[d], vy = P[c + 1] - P[d + 1], vz = P[c + 2] - P[d + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz), k = (i * W + j) * 3;
    if (l > 1e-9) { nx /= l; ny /= l; nz /= l; vote += nx * (P[k] - cx) + ny * (P[k + 1] - cy) + nz * (P[k + 2] - cz); }
    else nx = ny = nz = 0;
    Nn[k] = nx; Nn[k + 1] = ny; Nn[k + 2] = nz;
  }
  const sgn = vote >= 0 ? -1 : 1;
  for (let k = 0; k < N; k++) {
    let nx = Nn[k * 3] * sgn, ny = Nn[k * 3 + 1] * sgn, nz = Nn[k * 3 + 2] * sgn;
    if (!nx && !ny && !nz) { nx = P[k * 3] - cx; ny = P[k * 3 + 1] - cy; nz = P[k * 3 + 2] - cz; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; }
    Nn[k * 3] = nx; Nn[k * 3 + 1] = ny; Nn[k * 3 + 2] = nz;
  }
  if (disp) for (let i = 0; i < nr; i++) for (let j = 0; j <= nc; j++) {
    const k = (i * W + j) * 3, d = disp(i, j, [P[k], P[k + 1], P[k + 2]], [Nn[k], Nn[k + 1], Nn[k + 2]]);
    P[k] += Nn[k] * d; P[k + 1] += Nn[k + 1] * d; P[k + 2] += Nn[k + 2] * d;
  }
  const pos = new Float32Array(N * 3), uv = new Float32Array(N * 2), uv1 = new Float32Array(N * 2), col = new Float32Array(N * 3), colIn = new Float32Array(N * 3);
  const aoO = new Float32Array(N), aoI = new Float32Array(N), ribW = new Float32Array(N);
  for (let i = 0; i < nr; i++) for (let j = 0; j <= nc; j++) {
    const v = i * W + j, k = v * 3, p = [P[k], P[k + 1], P[k + 2]];
    pos[k] = (p[0] - 500) * WS; pos[k + 1] = (500 - p[1]) * WS; pos[k + 2] = p[2] * WS;
    uv[v * 2] = p[0] / 1000; uv[v * 2 + 1] = 1 - p[1] / 1000;
    const s = surf(i, j, p); uv1[v * 2] = s[0]; uv1[v * 2 + 1] = s[1];
    ribW[v] = ribOf ? ribOf(i, j, p) : 0;
    aoO[v] = aoOut ? aoOut(i, j, p) : 1; aoI[v] = aoIn ? aoIn(i, j, p) : .5;
    col.fill(aoO[v], k, k + 3); colIn.fill(aoI[v], k, k + 3);
  }
  const idx = [];
  for (let i = 0; i < nr - 1; i++) for (let j = 0; j < nc; j++) {
    const a = i * W + j, b = (i + 1) * W + j, c = a + 1, d = b + 1;
    if (sgn > 0) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
  }
  const outer = new T.BufferGeometry();
  outer.setAttribute('position', new T.BufferAttribute(pos, 3)); outer.setAttribute('uv', new T.BufferAttribute(uv, 2)); outer.setAttribute('uv1', new T.BufferAttribute(uv1, 2)); outer.setAttribute('color', new T.BufferAttribute(col, 3)); outer.setAttribute('rib', new T.BufferAttribute(ribW, 1));
  outer.setIndex(idx); outer.computeVertexNormals();
  const nrm = outer.attributes.normal;
  for (let k = 0; k < N; k++) { const l = Math.hypot(nrm.array[k * 3], nrm.array[k * 3 + 1], nrm.array[k * 3 + 2]); if (l < 1e-6) nrm.setXYZ(k, 0, 1, 0); }
  if (closed) for (let i = 0; i < nr; i++) {
    const a = i * W, b = i * W + nc;
    const x = nrm.getX(a) + nrm.getX(b), y = nrm.getY(a) + nrm.getY(b), z = nrm.getZ(a) + nrm.getZ(b), l = Math.hypot(x, y, z) || 1;
    nrm.setXYZ(a, x / l, y / l, z / l); nrm.setXYZ(b, x / l, y / l, z / l);
  }
  const th = thickness * WS;
  const ipos = new Float32Array(N * 3), inrm = new Float32Array(N * 3);
  for (let k = 0; k < N; k++) {
    const nx = nrm.getX(k), ny = nrm.getY(k), nz = nrm.getZ(k);
    ipos[k * 3] = pos[k * 3] - nx * th; ipos[k * 3 + 1] = pos[k * 3 + 1] - ny * th; ipos[k * 3 + 2] = pos[k * 3 + 2] - nz * th;
    inrm[k * 3] = -nx; inrm[k * 3 + 1] = -ny; inrm[k * 3 + 2] = -nz;
  }
  const iidx = []; for (let t = 0; t < idx.length; t += 3) iidx.push(idx[t], idx[t + 2], idx[t + 1]);
  const inner = new T.BufferGeometry();
  inner.setAttribute('position', new T.BufferAttribute(ipos, 3)); inner.setAttribute('normal', new T.BufferAttribute(inrm, 3)); inner.setAttribute('uv1', new T.BufferAttribute(uv1, 2)); inner.setAttribute('uv', new T.BufferAttribute(uv, 2)); inner.setAttribute('color', new T.BufferAttribute(colIn, 3)); inner.setAttribute('rib', new T.BufferAttribute(ribW, 1));
  inner.setIndex(iidx);

  // bordo: tre file di vertici (esterno, labbro arrotondato, interno) lungo i lati aperti
  const rv = [], rn = [], ru = [], ru1 = [], rc = [], ri = [], rr = [];
  const edge = (name, list, nbList) => {
    const base = rv.length / 3;
    list.forEach(([i, j], m) => {
      const v = i * W + j, [ni, nj] = nbList[m], w = ni * W + nj;
      let ex = pos[v * 3] - pos[w * 3], ey = pos[v * 3 + 1] - pos[w * 3 + 1], ez = pos[v * 3 + 2] - pos[w * 3 + 2]; const l = Math.hypot(ex, ey, ez) || 1; ex /= l; ey /= l; ez /= l;
      const nx = nrm.getX(v), ny = nrm.getY(v), nz = nrm.getZ(v);
      const pts = [[pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]], [pos[v * 3] + ex * th * .7 - nx * th * .5, pos[v * 3 + 1] + ey * th * .7 - ny * th * .5, pos[v * 3 + 2] + ez * th * .7 - nz * th * .5], [ipos[v * 3], ipos[v * 3 + 1], ipos[v * 3 + 2]]];
      const ns = [[nx, ny, nz], [ex, ey, ez], [-nx, -ny, -nz]], cs = [aoO[v], (aoO[v] + aoI[v]) / 2, aoI[v]];
      for (let q = 0; q < 3; q++) { rv.push(...pts[q]); rn.push(...ns[q]); ru.push(uv[v * 2], uv[v * 2 + 1]); ru1.push(uv1[v * 2], uv1[v * 2 + 1]); rc.push(cs[q], cs[q], cs[q]); rr.push(ribW[v]); }
    });
    for (let m = 0; m < list.length - 1; m++) {
      if (rim.skip?.(name, m) || rim.skip?.(name, m + 1)) continue;
      for (let q = 0; q < 2; q++) {
        const a = base + m * 3 + q, b = base + (m + 1) * 3 + q;
        ri.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  };
  const row = (i, ni) => [Array.from({ length: W }, (_, j) => [i, j]), Array.from({ length: W }, (_, j) => [ni, j])];
  const colm = (j, nj) => [Array.from({ length: nr }, (_, i) => [i, j]), Array.from({ length: nr }, (_, i) => [i, nj])];
  if (rim.top) edge('top', ...row(0, 1));
  if (rim.bottom) edge('bottom', ...row(nr - 1, nr - 2));
  if (rim.sides) { edge('left', ...colm(0, 1)); edge('right', ...colm(nc, nc - 1)); }
  const rimGeo = new T.BufferGeometry();
  if (ri.length) {
    rimGeo.setAttribute('position', new T.Float32BufferAttribute(rv, 3)); rimGeo.setAttribute('normal', new T.Float32BufferAttribute(rn, 3));
    rimGeo.setAttribute('uv', new T.Float32BufferAttribute(ru, 2)); rimGeo.setAttribute('uv1', new T.Float32BufferAttribute(ru1, 2)); rimGeo.setAttribute('color', new T.Float32BufferAttribute(rc, 3)); rimGeo.setAttribute('rib', new T.Float32BufferAttribute(rr, 1)); rimGeo.setIndex(ri);
  }
  const at = (i, j) => new T.Vector3(pos[(i * W + j) * 3], pos[(i * W + j) * 3 + 1], pos[(i * W + j) * 3 + 2]);
  const nat = (i, j) => new T.Vector3(nrm.getX(i * W + j), nrm.getY(i * W + j), nrm.getZ(i * W + j));
  return { outer, inner, rim: ri.length ? rimGeo : null, at, nat, pos, nrm, N };
}

function tubeMesh(T, pts, radius, mat, closed, segs, disposables) {
  const curve = new T.CatmullRomCurve3(pts, closed, 'centripetal');
  const geo = new T.TubeGeometry(curve, segs, radius, 10, closed);
  disposables.push(geo);
  return new T.Mesh(geo, mat);
}

/* campi impliciti (distanza approssimata) per raccordare maniche e corpo con un'unione morbida */
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
function torsoField(type) {
  const P = APP[type];
  return p => {
    const Y = Math.min(P.bottom, Math.max(P.top, p[1])), [a, b] = P.keys(Y);
    const ax = Math.abs(p[0] - 500) / a, az = Math.abs(p[2] - P.zc) / b;
    return (Math.pow(Math.pow(ax, P.ex) + Math.pow(az, P.ex), 1 / P.ex) - 1) * (a + b) * .45;
  };
}
function sleeveField(type, mirror) {
  const sp = APP[type].sleeve, L = Math.hypot(sp.C[0] - sp.A[0], sp.C[1] - sp.A[1]);
  const dir = [(sp.C[0] - sp.A[0]) / L, (sp.C[1] - sp.A[1]) / L], nrm = [-dir[1], dir[0]];
  return p => {
    const x = mirror ? 1000 - p[0] : p[0], vx = x - sp.A[0], vy = p[1] - sp.A[1];
    const s = vx * dir[0] + vy * dir[1], u = vx * nrm[0] + vy * nrm[1];
    const sc = Math.min(L, Math.max(0, s)), z = p[2] - sp.zf * Math.pow(sc / L, 1.4);
    if (s < 0) return Math.hypot(s, u, z);
    const cap = sc < sp.cap ? Math.sqrt(1 - Math.pow(1 - sc / sp.cap, 2)) : 1, r = Math.max(2, sp.r(sc, L) * cap);
    const q = Math.pow(Math.pow(Math.abs(u) / r, sp.ex) + Math.pow(Math.abs(z) / (r * sp.rzk), sp.ex), 1 / sp.ex);
    return (q - 1) * r * .9 + (s > L ? s - L : 0);
  };
}
/** Spostamento lungo la normale che porta il vertice sulla superficie dell'unione morbida con l'altro corpo. */
function unionOffset(p, n, other, k) {
  const h = Math.max(k - Math.abs(other(p)), 0) / k;
  return h * h * h * k * .3;
}

function buildApparel(T, type, ctx) {
  const hood = type === 'hoodie', P = APP[type];
  const group = new T.Group(), disposables = [], textures = [];
  const fabric = hood ? 'fleece' : 'jersey';
  const tiles = { mul: multiplyTile(fabric) };
  const mkBump = ch => { const t = new T.CanvasTexture(weaveTile(fabric)); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = ctx.aniso; t.channel = ch; textures.push(t); return t; };
  const bump = mkBump(1); bump.repeat.set(11, 11);
  const bumpTube = mkBump(0); bumpTube.repeat.set(36, 2);
  const mkMap = () => { const m = new T.CanvasTexture(makeCanvas(GW)); m.colorSpace = T.SRGBColorSpace; m.anisotropy = ctx.aniso; textures.push(m); return m; };
  const frontMap = mkMap(), backMap = mkMap(), uni = { value: backMap };
  const canvases = { front: makeCanvas(GW), back: makeCanvas(GW) };
  const bumpScale = hood ? 1.1 : .55;
  const mkOuter = side => {
    const m = new T.MeshPhysicalMaterial({ map: frontMap, vertexColors: true, side, roughness: .93, metalness: 0, sheen: .55, sheenRoughness: .55, sheenColor: new T.Color('#fff'), bumpMap: bump, bumpScale, envMapIntensity: .8 });
    m.onBeforeCompile = sh => {
      sh.uniforms.mapBack = uni;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vNz;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvNz = normal.z;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vNz;\nuniform sampler2D mapBack;')
        .replace('#include <map_fragment>', `vec4 sampledDiffuseColor = texture2D( map, vMapUv );
        vec4 sampledBack = texture2D( mapBack, vec2( 1.0 - vMapUv.x, vMapUv.y ) );
        sampledDiffuseColor = mix( sampledDiffuseColor, sampledBack, ( 1.0 - smoothstep( -0.12, 0.12, vNz ) ) );
        diffuseColor *= sampledDiffuseColor;`);
    };
    return m;
  };
  const outerMat = mkOuter(T.FrontSide), rimMat = mkOuter(T.DoubleSide);
  const innerMat = new T.MeshPhysicalMaterial({ vertexColors: true, roughness: .96, sheen: .3, sheenRoughness: .7, bumpMap: bump, bumpScale: bumpScale * .6, envMapIntensity: .45 });
  const trimMat = new T.MeshPhysicalMaterial({ roughness: .9, sheen: .6, sheenRoughness: .5, bumpMap: bumpTube, bumpScale: 1.2, envMapIntensity: .7 });
  const cordMat = new T.MeshPhysicalMaterial({ roughness: .8, sheen: .8, envMapIntensity: .7 });
  const aglet = new T.MeshStandardMaterial({ roughness: .35, metalness: .75, color: '#3a3a3c' });

  const addShell = sh => {
    const o = new T.Mesh(sh.outer, outerMat), i = new T.Mesh(sh.inner, innerMat);
    group.add(o, i); disposables.push(sh.outer, sh.inner);
    if (sh.rim) { group.add(new T.Mesh(sh.rim, rimMat)); disposables.push(sh.rim); }
  };

  /* corpo */
  const nc = 160, nr = P.ys.length;
  const kU = hood ? 100 : 75, fT = torsoField(type), fSL = sleeveField(type, false), fSR = sleeveField(type, true), fS = p => Math.min(fSL(p), fSR(p));
  const rhoOf = y => clamp01((y - P.top) / (P.bottom - P.top));
  const torso = buildShell(T, {
    nr, nc, closed: true, thickness: P.th,
    point(i, j) {
      const Y = P.ys[i], [a, b] = P.keys(Y), th = 2 * Math.PI * j / nc, [cx, cz] = sup(th, P.ex), rho = (Y - P.top) / (P.bottom - P.top);
      const rim = P.top + P.dip(th), bot = P.bottom + P.sag * Math.sin(th) ** 2;
      return [500 + a * cx, rim + (bot - rim) * rho, P.zc + b * cz * (cz > 0 ? 1.04 : .94)];
    },
    surf: (i, j, p) => [j / nc * 1.2, p[1] / 1000],
    ribOf: (i, j, p) => hood ? smooth(846, 856, p[1]) : 0,
    aoOut: (i, j, p) => armpitAO(type, p[0], p[1]),
    aoIn: (i) => { const r = i / (nr - 1); return .28 + .72 * (1 - smooth(0, .55, Math.min(r, 1 - r))); },
    disp(i, j, p, n) {
      const th = 2 * Math.PI * (j % nc) / nc, rho = rhoOf(p[1]);
      let d = wrinkles(type, p[0], p[1], p[2]) + unionOffset(p, n, fS, kU);
      d += (hood ? 2.6 : 3.2) * Math.sin(th * 7 + 2.3 * fbm(p[0] * .01, p[1] * .01, 1)) * smooth(.55, 1, rho);
      if (hood && p[2] > 0 && n[2] > .2) {            // tasca a canguro
        const xl = 372 - 58 * (p[1] - 560) / 252, xr = 1000 - xl;
        const e = Math.min(p[0] - xl, xr - p[0], p[1] - 560, 812 - p[1]);
        d += 11 * smooth(-4, 12, e) + 2.5 * Math.exp(-Math.pow((e - 2) / 4, 2));
      }
      return d * smooth(0, .015, i / (nr - 1)) * smooth(0, .01, 1 - i / (nr - 1));
    },
    rim: { top: true, bottom: true, skip: (name, k) => hood && name === 'top' && Math.abs(2 * Math.PI * k / nc - Math.PI / 2) > GAP + 1e-6 },
  });
  addShell(torso);

  /* maniche */
  const sp = P.sleeve, L = Math.hypot(sp.C[0] - sp.A[0], sp.C[1] - sp.A[1]);
  const dir = [(sp.C[0] - sp.A[0]) / L, (sp.C[1] - sp.A[1]) / L], nrm2 = [-dir[1], dir[0]];
  const snr = 64, snc = 80;
  const sleeveAt = i => {
    const t = i / (snr - 1), s = L * (1 - Math.pow(1 - t, 1.35));
    const cap = s < sp.cap ? Math.sqrt(1 - Math.pow(1 - s / sp.cap, 2)) : 1;
    return { s, r: sp.r(s, L) * cap };
  };
  for (const mirror of [false, true]) {
    const sleeve = buildShell(T, {
      nr: snr, nc: snc, closed: true, thickness: sp.th,
      point(i, j) {
        const { s, r } = sleeveAt(i), th = 2 * Math.PI * j / snc, [cx, cz] = sup(th, sp.ex), bend = sp.bend * Math.sin(Math.PI * s / L);
        let x = sp.A[0] + dir[0] * s + nrm2[0] * (bend + r * cx), y = sp.A[1] + dir[1] * s + nrm2[1] * (bend + r * cx);
        const z = sp.zf * Math.pow(s / L, 1.4) + r * sp.rzk * cz;
        return [mirror ? 1000 - x : x, y, z];
      },
      surf: (i, j) => [j / snc * 2 * Math.PI * Math.max(8, sleeveAt(i).r) / 1000, sleeveAt(i).s / 1000],
      aoOut: (i, j, p) => armpitAO(type, p[0], p[1]),
      aoIn: i => .3 + .7 * Math.pow(i / (snr - 1), 1.3),
      disp(i, j, p, n) {
        const { s, r } = sleeveAt(i), th = 2 * Math.PI * (j % snc) / snc;
        let d = wrinkles(type, p[0], p[1], p[2]) * .8 + (s < L * .5 ? unionOffset(p, n, fT, kU) : 0);
        d += (hood ? 3.2 : 1.6) * Math.sin(s * (hood ? .075 : .09) + 3 * fbm(th, s * .02, 4)) * smooth(.2, .8, s / L) * smooth(0, 25, r);
        d += (hood ? 2.2 : 0) * Math.sin(th * 3 + s * .03) * smooth(.4, 1, s / L);
        return d;
      },
      ribOf: i => hood ? smooth(L - 66, L - 58, sleeveAt(i).s) : 0,
      rim: { bottom: true },
    });
    addShell(sleeve);
  }

  /* cappuccio, colletto, cordini */
  let trims = [];
  if (hood) {
    const hnr = 84, hnc = 110;
    const eOf = i => HOOD.e0 + (Math.PI / 2 - HOOD.e0) * i / (hnr - 1);
    const hoodShell = buildShell(T, {
      nr: hnr, nc: hnc, closed: false, thickness: 9,
      point(i, j) {
        const e = eOf(i), al = hoodAlpha(e), thh = al + (j / hnc) * (2 * Math.PI - 2 * al), tt = Math.PI / 2 - thh;
        const ce = Math.cos(e), [cx, cz] = sup(tt, lerp(2, 2.5, clamp01(1 - e / (Math.PI / 2))));
        const [ra, rb] = hoodRing(e);
        return [500 + ra * cx, HOOD.y0 - HOOD.ry * Math.sin(e), HOOD.z0 + (cz > 0 ? 1.04 : .94 + .2 * smooth(HOOD.e0, .35, e)) * rb * cz];
      },
      surf: (i, j) => [j / hnc * .9, (eOf(i) - HOOD.e0) * .22],
      aoOut: () => 1,
      aoIn: (i, j) => { const c = Math.abs(j / hnc - .5) * 2; return .36 + .64 * Math.pow(c, 1.4); },
      disp(i, j, p) { return wrinkles(type, p[0], p[1], p[2]) * 1.1 * smooth(0, .05, i / (hnr - 1)); },
      rim: { sides: true, skip: (name, k) => (name === 'left' || name === 'right') && hoodAlpha(eOf(k)) < .05 },
    });
    addShell(hoodShell);
    // bordo del cappuccio + scollo a V: un unico anello arrotondato
    const loop = [];
    const jA = Math.round((Math.PI / 2 - GAP) / (2 * Math.PI / nc)), jB = Math.round((Math.PI / 2 + GAP) / (2 * Math.PI / nc));
    const lift = (sh, i, j) => sh.at(i, j).addScaledVector(sh.nat(i, j), .004);
    for (let j = jA; j <= jB; j++) loop.push(lift(torso, 0, j));
    for (let i = 0; i < hnr; i += 1) { if (hoodAlpha(eOf(i)) < .05 && i > 0) break; loop.push(lift(hoodShell, i, hnc)); }
    const topI = Math.min(hnr - 1, (() => { let k = 0; while (k < hnr && hoodAlpha(eOf(k)) >= .05) k++; return k; })());
    const right = []; for (let i = 0; i < topI; i++) right.push(lift(hoodShell, i, 0));
    loop.push(...right.reverse());
    const uniq = loop.filter((p, i) => !i || p.distanceTo(loop[i - 1]) > 1e-4);
    const rimTube = tubeMesh(T, uniq, .0125, trimMat, true, 260, disposables);
    group.add(rimTube); trims.push(rimTube);
    // cordini
    const frontZ = (x, y) => { let best = 1e9, z = 0; const a = torso.pos; for (let k = 0; k < torso.N; k++) { if (torso.nrm.getZ(k) < .35) continue; const d = (a[k * 3] - x) ** 2 + (a[k * 3 + 1] - y) ** 2; if (d < best) { best = d; z = a[k * 3 + 2]; } } return z; };
    const toW = (X, Y) => { const x = (X - 500) * WS, y = (500 - Y) * WS; return new T.Vector3(x, y, frontZ(x, y) + .009); };
    for (const s of [-1, 1]) {
      const path = [[92, 190], [88, 240], [74, 330], [62, 420], [60, 500 + (s > 0 ? 20 : 0)], [58, 520 + (s > 0 ? 24 : 0)]].map(([dx, y]) => toW(500 + s * dx, y));
      const cord = tubeMesh(T, path, .0062, cordMat, false, 80, disposables); group.add(cord); trims.push(cord); cord.userData.cord = true;
      const end = path[path.length - 1], dirv = end.clone().sub(path[path.length - 2]).normalize();
      const ag = new T.Mesh(new T.CylinderGeometry(.0078, .0078, .05, 14), aglet); disposables.push(ag.geometry);
      ag.position.copy(end).addScaledVector(dirv, .02); ag.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), dirv); group.add(ag);
      const eye = new T.Mesh(new T.TorusGeometry(.009, .0028, 8, 18), aglet); disposables.push(eye.geometry);
      eye.position.copy(path[0]).add(new T.Vector3(0, 0, .004)); group.add(eye);
    }
  } else {
    const pts = []; for (let j = 0; j < nc; j++) pts.push(torso.at(0, j).addScaledVector(torso.nat(0, j), .0035));
    const collar = tubeMesh(T, pts, .0105, trimMat, true, 240, disposables); group.add(collar); trims.push(collar);
  }

  return { group, textures, disposables, tiles, repaint(rgb, designs) {
    for (const [kind, map] of [['front', frontMap], ['back', backMap]]) { paintGarment(T, type, kind, rgb, designs, tiles, canvases[kind]); map.image = canvases[kind]; map.needsUpdate = true; }
    const edge = lum(rgb) < .3 ? shade(rgb, .12) : shade(rgb, -.1);
    outerMat.color.set('#ffffff'); rimMat.color.set('#ffffff');
    for (const m of [outerMat, rimMat]) m.sheenColor.setRGB(...rgb.map(v => Math.min(1, v / 255 * 1.1 + .15)));
    innerMat.color.setRGB(...rgb.map(v => v / 255 * (hood ? .7 : .82)));
    trimMat.color.setRGB(...edge.map(v => v / 255));
    cordMat.color.setRGB(...(lum(rgb) > .7 ? [235, 233, 226] : mix(rgb, [255, 255, 255], .55)).map(v => v / 255));
  } };
}

function buildBag(T, type, ctx) {
  const group = new T.Group();
  const tiles = { mul: multiplyTile(type === 'hoodie' ? 'fleece' : type === 'bag' ? 'canvas' : 'jersey') };
  const bump = new T.CanvasTexture(weaveTile(type === 'hoodie' ? 'fleece' : type === 'bag' ? 'canvas' : 'jersey'));
  bump.wrapS = bump.wrapT = T.RepeatWrapping; bump.repeat.set(type === 'bag' ? 16 : 22, type === 'bag' ? 16 : 22);
  bump.anisotropy = ctx.aniso;
  const parts = {}, textures = [bump], disposables = [];
  const mkMat = (map, alpha, side, extra = {}) => new T.MeshPhysicalMaterial({
    map, alphaMap: alpha, alphaTest: .5, alphaToCoverage: true, side, roughness: type === 'bag' ? .88 : .92, metalness: 0,
    sheen: .45, sheenRoughness: .6, sheenColor: new T.Color('#ffffff'), bumpMap: bump, bumpScale: type === 'hoodie' ? 1.0 : .45,
    envMapIntensity: .75, ...extra,
  });
  for (const kind of ['front', 'back']) {
    const mask = maskCanvas(type, kind, WORK);
    const field = distanceField(mask, 256);
    const geo = inflate(T, type, kind, field, mask);
    const alpha = new T.CanvasTexture(maskCanvas(type, kind, WORK, 5)); alpha.anisotropy = ctx.aniso;
    const map = new T.CanvasTexture(makeCanvas(WORK)); map.colorSpace = T.SRGBColorSpace; map.anisotropy = ctx.aniso;
    const outer = new T.Mesh(geo, mkMat(map, alpha, T.FrontSide));
    outer.castShadow = false;
    group.add(outer);
    if (kind === 'back') {
      // l'interno del retro è visibile dal collo/cappuccio: stesso tessuto, più scuro
      const innerMat = mkMat(null, alpha, T.BackSide, { color: new T.Color('#999'), bumpScale: .3 });
      const inner = new T.Mesh(geo, innerMat); inner.renderOrder = 0; group.add(inner);
      parts.inner = innerMat;
    }
    parts[kind] = { map, mat: outer.material };
    textures.push(alpha, map); disposables.push(geo);
  }
  if (type === 'bag') { // manici a nastro piatto, appoggiati al tessuto
    const P = BODY.bag, field = distanceField(maskCanvas('bag', 'front', WORK), 256);
    const bodyZ = (x, y) => { const d = field.at(x / S + .5, .5 - y / S); return d > 0 ? P.A * profile(Math.min(1, d / P.D)) : 0; };
    const strapMat = new T.MeshPhysicalMaterial({ roughness: .9, sheen: .6, sheenRoughness: .6, bumpMap: bump, bumpScale: .5, envMapIntensity: .7, side: T.DoubleSide });
    parts.strap = strapMat;
    const top = (.5 - .25) * S;
    for (const sg of [1, -1]) {
      const pts = [];
      const X = .255, W = .05;
      const add = (x, y, lift) => pts.push(new T.Vector3(x, y, sg * (bodyZ(x, y) + .004 + lift)));
      for (let i = 0; i <= 8; i++) add(-X, top - .15 + i * .0225, 0);                 // tratto cucito sul tessuto
      for (let i = 1; i <= 24; i++) { const a = Math.PI * i / 24; add(-X * Math.cos(a), top + .03 + Math.sin(a) * .5, Math.sin(a) * .05); }
      for (let i = 1; i <= 8; i++) add(X, top + .03 - i * .0225, 0);
      const curve = new T.CatmullRomCurve3(pts, false, 'centripetal');
      const N = 160, pos = [], idx = [], uvs = [];
      for (let i = 0; i <= N; i++) {
        const p = curve.getPoint(i / N), tg = curve.getTangent(i / N);
        const side = new T.Vector3(0, 0, 1).cross(tg).normalize().multiplyScalar(W / 2);
        pos.push(p.x + side.x, p.y + side.y, p.z + side.z, p.x - side.x, p.y - side.y, p.z - side.z); uvs.push(0, i / N * 6, 1, i / N * 6);
        if (i < N) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
      }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2)); g.setIndex(idx); g.computeVertexNormals();
      group.add(new T.Mesh(g, strapMat)); disposables.push(g);
    }
  }
  return { group, parts, textures, disposables, tiles, repaint(rgb, designs) {
    for (const kind of ['front', 'back']) {
      const canvas = paintGarment(T, type, kind, rgb, designs, tiles);
      const map = parts[kind].map; map.image = canvas; map.needsUpdate = true;
      parts[kind].mat.color.set('#ffffff');
      parts[kind].mat.sheenColor.setRGB(...rgb.map(v => Math.min(1, v / 255 * 1.1 + .15)));
    }
    parts.inner.color.setRGB(...rgb.map(v => v / 255 * (type === 'hoodie' ? .68 : .8)));
    if (parts.strap) parts.strap.color.setRGB(...rgb.map(v => v / 255 * .95));
  } };
}

/* ───────────── modelli 3D reali (.glb) per maglia e felpa ─────────────
   Se in public/assets/models/ esiste tshirt.glb / hoodie.glb il capo viene caricato da lì: stessa geometria,
   pieghe e cuciture del modello; la stampa del cliente viene proiettata sopra (fronte, retro, maniche, petto).
   Se i file mancano si usa il capo generato da codice. Il parser legge direttamente il formato GLB (nessuna libreria extra). */
const glbCache = {};
function loadGlb(type) {
  return glbCache[type] ||= (async () => {
    const res = await fetch(new URL(`../../models/${type === 'hoodie' ? 'hoodie' : 'tshirt'}.glb`, import.meta.url));
    if (!res.ok) throw new Error('modello non trovato');
    return parseGlb(await res.arrayBuffer());
  })().catch(e => { delete glbCache[type]; throw e; });
}
function parseGlb(buf) {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x46546C67) throw new Error('GLB non valido');
  let off = 12, json = null, bin = null;
  while (off + 8 <= buf.byteLength) {
    const len = dv.getUint32(off, true), typ = dv.getUint32(off + 4, true), data = buf.slice(off + 8, off + 8 + len);
    if (typ === 0x4E4F534A) json = JSON.parse(new TextDecoder().decode(data)); else if (typ === 0x004E4942) bin = data;
    off += 8 + len;
  }
  if (!json || !bin) throw new Error('GLB incompleto');
  const read = i => {
    const a = json.accessors[i], bv = json.bufferViews[a.bufferView];
    const n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
    const C = { 5126: Float32Array, 5123: Uint16Array, 5125: Uint32Array, 5121: Uint8Array, 5122: Int16Array, 5120: Int8Array }[a.componentType];
    const base = (bv.byteOffset || 0) + (a.byteOffset || 0), stride = bv.byteStride || n * C.BYTES_PER_ELEMENT;
    const src = new DataView(bin), norm = !!a.normalized && a.componentType !== 5126;
    const out = norm || stride !== n * C.BYTES_PER_ELEMENT ? new (norm ? Float32Array : C)(a.count * n) : null;
    if (!out) return new C(bin.slice(base, base + a.count * n * C.BYTES_PER_ELEMENT));
    for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) {
      const o = base + k * stride + c * C.BYTES_PER_ELEMENT;
      let v = a.componentType === 5126 ? src.getFloat32(o, true) : a.componentType === 5125 ? src.getUint32(o, true) : a.componentType === 5123 ? src.getUint16(o, true) : a.componentType === 5122 ? src.getInt16(o, true) : a.componentType === 5120 ? src.getInt8(o) : src.getUint8(o);
      if (norm) v = a.componentType === 5122 ? Math.max(v / 32767, -1) : a.componentType === 5120 ? Math.max(v / 127, -1) : a.componentType === 5123 ? v / 65535 : v / 255;
      out[k * n + c] = v;
    }
    return out;
  };
  const parts = [];
  for (const node of json.nodes) {
    if (node.mesh == null || /decal|logo|print/i.test(node.name || '')) continue;
    for (const p of json.meshes[node.mesh].primitives) {
      if (p.attributes.POSITION == null) continue;
      const mat = json.materials?.[p.material] || {};
      parts.push({
        name: node.name || '', rib: /rib|cuff|collar/i.test((mat.name || '') + ' ' + (node.name || '')),
        col: p.attributes.COLOR_0 != null ? read(p.attributes.COLOR_0) : null, ribW: p.attributes._RIB != null ? read(p.attributes._RIB) : null, ribA: p.attributes._RIBA != null ? read(p.attributes._RIBA) : null,
        pos: read(p.attributes.POSITION), nrm: p.attributes.NORMAL != null ? read(p.attributes.NORMAL) : null,
        uv: p.attributes.TEXCOORD_0 != null ? read(p.attributes.TEXCOORD_0) : null, index: p.indices != null ? read(p.indices) : null,
      });
    }
  }
  if (!parts.length) throw new Error('GLB senza mesh');
  return parts;
}

// I modelli originali di MAISON sono esportati nello stesso riquadro 1000x1000 della sagoma: i punti di stampa coincidono.
const GLB_BOX = { x0: -.6, y1: 1.05, span: 1.2 };
const ROUND_GLB_SHOULDERS = false; // i modelli MAISON hanno già le spalle arrotondate
function glbRect(type, surface) { return PLACEMENT_RECTS[type]?.[surface] || null; }

/** Gonfia con dolcezza spalle e parte alta del braccio, così il profilo diventa tondo invece che spigoloso. */
function roundShoulders(p, S) {
  const pos = p.pos, nrm = p.nrm, k = -2 / (S.s * S.s);
  for (let i = 0; i < pos.length; i += 3) {
    const ax = Math.abs(pos[i]), x = ax - S.x, y = pos[i + 1] - S.y, z = pos[i + 2] * .7;
    const w = Math.exp((x * x + y * y + z * z) * k * .5);
    if (w < .01 || ax < .13) continue;
    const sx = Math.sign(pos[i]), nx = nrm[i], ny = nrm[i + 1], nz = nrm[i + 2];
    pos[i] += nx * S.a * w; pos[i + 1] += ny * S.a * w; pos[i + 2] += nz * S.a * w;
    const gx = w * k * x * sx, gy = w * k * y, gz = w * k * z * .7, dn = gx * nx + gy * ny + gz * nz;
    let ux = nx - S.a * (gx - nx * dn), uy = ny - S.a * (gy - ny * dn), uz = nz - S.a * (gz - nz * dn); const l = Math.hypot(ux, uy, uz) || 1;
    nrm[i] = ux / l; nrm[i + 1] = uy / l; nrm[i + 2] = uz / l;
  }
}

function buildGlbModel(T, type, parts, ctx) {
  const group = new T.Group(), holder = new T.Group(); group.add(holder);
  const textures = [], disposables = [];
  const canvases = { front: makeCanvas(GW), back: makeCanvas(GW) };
  const mkTex = k => { const t = new T.CanvasTexture(canvases[k]); t.colorSpace = T.SRGBColorSpace; t.anisotropy = ctx.aniso; textures.push(t); return t; };
  const tF = mkTex('front'), tB = mkTex('back');
  const dyn = { uSwing: { value: 0 }, uPhase: { value: 0 }, uAmp: { value: .0015 } };
  const knit = new T.CanvasTexture(weaveTile(type === 'hoodie' ? 'fleece' : 'jersey')); knit.wrapS = knit.wrapT = T.RepeatWrapping; knit.anisotropy = ctx.aniso; textures.push(knit);
  const mk = (rib, kind = 'fabric') => {
    const FREQ = (rib ? 34 : type === 'hoodie' ? 26 : 30).toFixed(1);
    const m = new T.MeshPhysicalMaterial({ color: '#ffffff', roughness: rib ? .95 : .88, metalness: 0, sheen: .7, sheenRoughness: .45, envMapIntensity: .85, vertexColors: false, side: T.DoubleSide });
    if (kind === 'cord') { m.sheen = .9; m.roughness = .8; }
    m.onBeforeCompile = sh => {
      sh.uniforms.tFront = { value: tF }; sh.uniforms.tBack = { value: tB }; sh.uniforms.tKnit = { value: knit };
      Object.assign(sh.uniforms, dyn);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
        varying vec3 vMP; varying vec3 vMN; varying float vRib; varying vec2 vSU; attribute vec2 aRib; attribute float aRA; varying vec2 vRA; uniform float uSwing; uniform float uPhase; uniform float uAmp;
        float clothD( vec3 p, out vec2 g ) {
          float wl = clamp( ( 0.75 - p.y ) / 0.75, 0.0, 1.0 ); float k = 0.3 + wl;
          float ang = atan( p.z, p.x ); float r = max( 0.08, length( p.xz ) );
          float g1 = ang * 13.0 + p.y * 7.0 + uPhase, g2 = p.y * 31.0 + ang * 5.0 - uPhase * 0.7;
          float d = ( sin( g1 ) * 0.6 + sin( g2 ) * 0.4 ) * uAmp * k;
          float da = ( cos( g1 ) * 13.0 * 0.6 + cos( g2 ) * 5.0 * 0.4 ) * uAmp * k / r;
          float dy = ( cos( g1 ) * 7.0 * 0.6 + cos( g2 ) * 31.0 * 0.4 ) * uAmp * k;
          g = vec2( da, dy ); return d;
        }`)
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        vec2 cg; float cd = clothD( position, cg );
        { vec3 ta = normalize( vec3( -position.z, 0.0, position.x ) ); vec3 G = ta * cg.x + vec3( 0.0, cg.y, 0.0 );
          objectNormal = normalize( objectNormal - ( G - objectNormal * dot( G, objectNormal ) ) ); }
        vMN = normal; vRib = aRib.x; vSU = uv; vRA = vec2( aRA, aRib.y * 256.0 );`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
        vMP = position;
        { float wl = clamp( ( 0.75 - position.y ) / 0.75, 0.0, 1.0 );
          vec3 radial = normalize( vec3( position.x, 0.0, position.z ) + 1e-4 ), tang = vec3( radial.z, 0.0, -radial.x );
          transformed += normal * cd;
          transformed += tang * ( -uSwing * 0.55 * wl * wl ) * length( position.xz ) ;
          transformed += radial * ( abs( uSwing ) * 0.18 * wl * wl );
          transformed.y += abs( uSwing ) * 0.05 * wl * wl; }`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vMP; varying vec3 vMN; varying float vRib; varying vec2 vSU; varying vec2 vRA; uniform sampler2D tFront; uniform sampler2D tBack; uniform sampler2D tKnit;`)
        .replace('#include <color_fragment>', `#include <color_fragment>
        { vec2 q = vec2( ( vMP.x - (${GLB_BOX.x0.toFixed(3)}) ) / ${GLB_BOX.span.toFixed(3)}, ( vMP.y + 0.15 ) / ${GLB_BOX.span.toFixed(3)} );
          vec4 pf = texture2D( tFront, q ); vec4 pb = texture2D( tBack, vec2( 1.0 - q.x, q.y ) );
          vec4 p = mix( pf, pb, 1.0 - smoothstep( -0.25, 0.25, vMN.z ) );
          p.a *= smoothstep( 0.12, 0.45, abs( vMN.z ) ) * PRINT * ( 1.0 - smoothstep( 0.3, 0.6, vSU.y ) );
#ifdef USE_COLOR
          p.rgb *= vColor.rgb;
#endif
          diffuseColor.rgb = mix( diffuseColor.rgb, p.rgb, p.a );
          vec3 an = abs( normalize( vMN ) ); an /= ( an.x + an.y + an.z );
          float kn = texture2D( tKnit, vMP.xy * KF ).r * an.z + texture2D( tKnit, vMP.zy * KF ).r * an.x + texture2D( tKnit, vMP.xz * KF ).r * an.y;
          diffuseColor.rgb *= 0.86 + 0.28 * kn;
          float rx = vRA.x * vRA.y; float fw = fwidth( rx ); float rs = 0.5 + 0.5 * sin( rx );
          diffuseColor.rgb *= vSU.x;
          diffuseColor.rgb *= 1.0 - vRib * ( 1.0 - smoothstep( 1.2, 3.0, fw ) ) * 0.2 * rs; }`.replace(/KF/g, FREQ).replace('PRINT', kind === 'fabric' ? '1.0' : '0.0'));
    };
    return m;
  };
  const fabric = mk(false), ribMat = mk(true), lining = mk(false, 'lining'), cordMat = mk(false, 'cord');
  const metal = new T.MeshStandardMaterial({ color: '#3a3a3c', roughness: .35, metalness: .75 });
  const box = new T.Box3();
  const SH = type === 'hoodie' ? { x: .30, y: .64, a: .018, s: .11 } : { x: .26, y: .66, a: .015, s: .10 };
  for (const p of parts) {
    if (ROUND_GLB_SHOULDERS && /body/i.test(p.name) && p.nrm) roundShoulders(p, SH);
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(p.pos, 3));
    if (p.nrm) g.setAttribute('normal', new T.BufferAttribute(p.nrm, 3));
    if (p.uv) g.setAttribute('uv', new T.BufferAttribute(p.uv, 2));
    if (p.col) g.setAttribute('color', new T.BufferAttribute(p.col, 3));
    g.setAttribute('aRib', new T.BufferAttribute(p.ribW && p.ribW.length === (p.pos.length / 3) * 2 ? p.ribW : new Float32Array(p.pos.length / 3 * 2), 2));
    g.setAttribute('aRA', new T.BufferAttribute(p.ribA && p.ribA.length === p.pos.length / 3 ? p.ribA : new Float32Array(p.pos.length / 3), 1));
    if (p.index) g.setIndex(new T.BufferAttribute(p.index, 1));
    if (!p.nrm) g.computeVertexNormals();
    g.computeBoundingBox(); box.union(g.boundingBox); disposables.push(g);
    const nm = p.name; holder.add(new T.Mesh(g, /aglet|eyelet|metal/i.test(nm) ? metal : /cord/i.test(nm) ? cordMat : /lining/i.test(nm) ? lining : p.rib ? ribMat : fabric));
  }
  const size = box.getSize(new T.Vector3()), c = box.getCenter(new T.Vector3());
  const sc = Math.min((type === 'hoodie' ? 1.5 : 1.3) / size.y, (type === 'hoodie' ? 1.4 : 1.45) / size.x);
  holder.scale.setScalar(sc); holder.position.set(-c.x * sc, -c.y * sc, -c.z * sc);
  const bounds = [size.x * sc * 1.08, size.y * sc * 1.12];
  const rects = {};
  return { group, textures, disposables, bounds, glb: true, dyn(swing, phase) { dyn.uSwing.value = swing; dyn.uPhase.value = phase; dyn.uAmp.value = .0008 + Math.min(.0045, Math.abs(swing) * .03); }, repaint(rgb, designs) {
    for (const kind of ['front', 'back']) {
      const g = canvases[kind].getContext('2d');
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, GW, GW);
      for (const [surface, img] of Object.entries(designs)) {
        const r = rects[surface] ||= glbRect(type, surface);
        if (r && r.panel === kind) placeDesign(g, r, img, GW);
      }
      (kind === 'front' ? tF : tB).needsUpdate = true;
    }
    fabric.color.setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, T.SRGBColorSpace);
    const d = lum(rgb) < .3 ? 1.18 : .93;
    ribMat.color.setRGB(Math.min(1, rgb[0] / 255 * d), Math.min(1, rgb[1] / 255 * d), Math.min(1, rgb[2] / 255 * d), T.SRGBColorSpace);
    lining.color.setRGB(rgb[0] / 255 * .85, rgb[1] / 255 * .85, rgb[2] / 255 * .85, T.SRGBColorSpace);
    cordMat.color.setRGB(...(lum(rgb) > .7 ? [235, 233, 226] : mix(rgb, [255, 255, 255], .55)).map(v => v / 255), T.SRGBColorSpace);
    for (const m of [fabric, ribMat, lining]) m.sheenColor.setRGB(Math.min(1, rgb[0] / 255 * 1.2 + .1), Math.min(1, rgb[1] / 255 * 1.2 + .1), Math.min(1, rgb[2] / 255 * 1.2 + .1), T.SRGBColorSpace);
  } };
}

function buildMug(T, ctx) {
  const group = new T.Group();
  const R = .42, H = .98, textures = [], disposables = [];
  const W = 2048, Hc = Math.round(W * H / (2 * Math.PI * R));
  const wrap = new T.CanvasTexture(makeCanvas(W, Hc)); wrap.colorSpace = T.SRGBColorSpace; wrap.anisotropy = ctx.aniso; textures.push(wrap);
  const ceramic = (map) => new T.MeshPhysicalMaterial({ map, roughness: .16, metalness: 0, clearcoat: 1, clearcoatRoughness: .06, envMapIntensity: 1.25, sheen: 0 });
  const wallMat = ceramic(wrap);
  const wallGeo = new T.CylinderGeometry(R, R * .955, H, 128, 1, true, Math.PI);
  group.add(new T.Mesh(wallGeo, wallMat));
  const pts = [new T.Vector2(0, -H / 2 + .004), new T.Vector2(R * .93, -H / 2 + .004), new T.Vector2(R * .955, -H / 2 + .03), new T.Vector2(R * .955, -H / 2 + .045)];
  const bottom = new T.Mesh(new T.LatheGeometry(pts, 96), ceramic(null)); group.add(bottom);
  const rimPts = [];
  for (let i = 0; i <= 10; i++) { const a = Math.PI * i / 10; rimPts.push(new T.Vector2(R * .93 + Math.cos(a) * .025, H / 2 - .02 + Math.sin(a) * .02)); }
  rimPts.push(new T.Vector2(R * .9, H / 2 - .02), new T.Vector2(R * .89, -H / 2 + .09), new T.Vector2(R * .8, -H / 2 + .05), new T.Vector2(0, -H / 2 + .045));
  const innerMat = ceramic(null); innerMat.side = T.DoubleSide;
  const rim = new T.Mesh(new T.LatheGeometry(rimPts, 96), innerMat); group.add(rim);
  const curve = new T.CatmullRomCurve3([new T.Vector3(R * .96, .3, 0), new T.Vector3(R + .2, .33, 0), new T.Vector3(R + .3, .02, 0), new T.Vector3(R + .2, -.3, 0), new T.Vector3(R * .96, -.28, 0)]);
  const handleGeo = new T.TubeGeometry(curve, 48, .045, 16, false);
  const handle = new T.Mesh(handleGeo, ceramic(null)); handle.scale.z = .8; group.add(handle);
  disposables.push(wallGeo, bottom.geometry, rim.geometry, handleGeo);
  return { group, textures, disposables, mats: [wallMat, bottom.material, innerMat, handle.material], wrapW: W, wrapH: Hc, R, H,
    repaint(rgb, designs) {
      const c = wrap.image, g = c.getContext('2d');
      g.fillStyle = toCss(rgb); g.fillRect(0, 0, c.width, c.height);
      const img = designs.front;
      if (img) {
        const [iw, ih] = imgSize(img);
        const arcW = c.width * 200 / 360; let w = arcW, h = w * ih / iw;
        if (h > c.height * .94) { h = c.height * .94; w = h * iw / ih; }
        g.drawImage(img, c.width / 2 - w / 2, c.height / 2 - h / 2, w, h);
      }
      wrap.needsUpdate = true;
      for (const m of this.mats) m.color.set('#ffffff');
      bottom.material.color.setRGB(...rgb.map(v => v / 255)); innerMat.color.setRGB(...rgb.map(v => v / 255)); handle.material.color.setRGB(...rgb.map(v => v / 255));
    } };
}

function woodTexture(T, rgb, aniso) {
  const c = makeCanvas(512, 128), g = c.getContext('2d');
  g.fillStyle = toCss(rgb); g.fillRect(0, 0, 512, 128);
  for (let i = 0; i < 90; i++) { g.strokeStyle = `rgba(${lum(rgb) > .5 ? '0,0,0' : '255,255,255'},${.02 + Math.random() * .05})`; g.lineWidth = 1 + Math.random() * 2; const y = Math.random() * 128; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(170, y + (Math.random() - .5) * 8, 340, y + (Math.random() - .5) * 8, 512, y); g.stroke(); }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = aniso; return t;
}

function buildFlat(T, type, ctx, aspect) {
  const group = new T.Group(), textures = [], disposables = [];
  const ph = 1.0, pw = Math.max(.45, Math.min(1.9, ph * aspect));
  const bump = new T.CanvasTexture(weaveTile(type === 'canvas' ? 'canvas' : 'ceramic')); bump.wrapS = bump.wrapT = T.RepeatWrapping; bump.repeat.set(14, 14); textures.push(bump);
  const front = new T.CanvasTexture(makeCanvas(2, 2)); front.colorSpace = T.SRGBColorSpace; front.anisotropy = ctx.aniso; textures.push(front);
  const api = { group, textures, disposables, aspect, pw, ph };
  if (type === 'poster') {
    const w = pw * 1.08, h = ph * 1.08;
    const geo = new T.BoxGeometry(w, h, .006, 28, 38, 1);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i) / w, y = p.getY(i) / h; p.setZ(i, p.getZ(i) + .05 * (x * x) - .018 * y * y + .012 * Math.sin(y * 3.2 + x)); }
    geo.computeVertexNormals();
    const paper = new T.MeshPhysicalMaterial({ color: '#f4f2ee', roughness: .85, sheen: .3 });
    const face = new T.MeshPhysicalMaterial({ map: front, roughness: .62, clearcoat: .12, clearcoatRoughness: .5, envMapIntensity: .55, bumpMap: bump, bumpScale: .12 });
    group.add(new T.Mesh(geo, [paper, paper, paper, paper, face, paper]));
    disposables.push(geo, paper, face);
    api.paint = (rgb, img) => {
      const c = front.image; const W = 1400, Hh = Math.round(W * h / w);
      if (c.width !== W) { c.width = W; c.height = Hh; }
      const g = c.getContext('2d'); g.fillStyle = '#f6f4f0'; g.fillRect(0, 0, W, Hh);
      const m = W * (.04 / 1.08);
      if (img) g.drawImage(img, m, m * (Hh / W) * (w / h), W - 2 * m, Hh - 2 * m * (Hh / W) * (w / h)); else { g.fillStyle = '#e3e1dc'; g.fillRect(m, m, W - 2 * m, Hh - 2 * m); }
      front.needsUpdate = true;
    };
    api.bounds = [w * 1.05, h * 1.05];
  } else if (type === 'canvas') {
    const D = .05;
    const geo = new T.BoxGeometry(pw, ph, D);
    const mats = [0, 1, 2, 3].map(() => { const t = new T.CanvasTexture(makeCanvas(2, 2)); t.colorSpace = T.SRGBColorSpace; textures.push(t); return new T.MeshPhysicalMaterial({ map: t, roughness: .9, bumpMap: bump, bumpScale: .5, envMapIntensity: .5 }); });
    const face = new T.MeshPhysicalMaterial({ map: front, roughness: .86, bumpMap: bump, bumpScale: .7, envMapIntensity: .55 });
    const back = new T.MeshStandardMaterial({ color: '#d8d1c3', roughness: 1 });
    group.add(new T.Mesh(geo, [mats[0], mats[1], mats[2], mats[3], face, back]));
    disposables.push(geo, face, back, ...mats);
    api.paint = (rgb, img) => {
      const W = 1400, Hh = Math.round(W / pw * ph);
      const c = front.image; if (c.width !== W) { c.width = W; c.height = Hh; }
      const g = c.getContext('2d'); g.fillStyle = '#eceae5'; g.fillRect(0, 0, W, Hh); if (img) g.drawImage(img, 0, 0, W, Hh);
      front.needsUpdate = true;
      // lati: strisce dal bordo dell'immagine, come in una tela con avvolgimento
      const strips = [[[W - 16, 0, 16, Hh], 256, 64], [[0, 0, 16, Hh], 256, 64], [[0, 0, W, 16], 256, 64], [[0, Hh - 16, W, 16], 256, 64]];
      mats.forEach((m, i) => {
        const [sx, sy, sw, sh] = strips[i][0]; const tc = m.map.image; tc.width = i < 2 ? 64 : 256; tc.height = i < 2 ? 256 : 64;
        const tg = tc.getContext('2d'); tg.fillStyle = '#eceae5'; tg.fillRect(0, 0, tc.width, tc.height);
        if (img) { const iw = imgSize(img)[0], ih = imgSize(img)[1], kx = iw / W, ky = ih / Hh; tg.drawImage(img, sx * kx, sy * ky, sw * kx, sh * ky, 0, 0, tc.width, tc.height); }
        m.map.needsUpdate = true;
      });
    };
    api.bounds = [pw * 1.05, ph * 1.05];
  } else { // frame
    const mat = .1, fw = .075, depth = .075;
    const iw = pw + mat * 2, ih = ph + mat * 2, ow = iw + fw * 2, oh = ih + fw * 2;
    const shape = new T.Shape(); shape.moveTo(-ow / 2, -oh / 2); shape.lineTo(ow / 2, -oh / 2); shape.lineTo(ow / 2, oh / 2); shape.lineTo(-ow / 2, oh / 2); shape.closePath();
    const hole = new T.Path(); hole.moveTo(-iw / 2, -ih / 2); hole.lineTo(-iw / 2, ih / 2); hole.lineTo(iw / 2, ih / 2); hole.lineTo(iw / 2, -ih / 2); hole.closePath(); shape.holes.push(hole);
    const fgeo = new T.ExtrudeGeometry(shape, { depth: depth - .02, bevelEnabled: true, bevelThickness: .012, bevelSize: .016, bevelSegments: 3, curveSegments: 1 });
    fgeo.translate(0, 0, -depth / 2 + .01);
    const frameMat = new T.MeshPhysicalMaterial({ roughness: .5, metalness: .08, clearcoat: .5, clearcoatRoughness: .35, envMapIntensity: 1 });
    group.add(new T.Mesh(fgeo, frameMat));
    const lip = new T.Mesh(new T.PlaneGeometry(iw, ih), new T.MeshStandardMaterial({ color: '#f3f1ec', roughness: .95 }));
    lip.position.z = -depth / 2 + .03; group.add(lip);
    const artMat = new T.MeshPhysicalMaterial({ map: front, roughness: .7, envMapIntensity: .3 });
    const art = new T.Mesh(new T.PlaneGeometry(iw, ih), artMat); art.position.z = -depth / 2 + .035; group.add(art);
    const glass = new T.Mesh(new T.PlaneGeometry(iw, ih), new T.MeshPhysicalMaterial({ color: '#ffffff', roughness: .02, metalness: 0, transparent: true, opacity: .1, envMapIntensity: 3.4, clearcoat: 1, depthWrite: false }));
    glass.position.z = depth / 2 - .045; glass.renderOrder = 3; group.add(glass);
    const back = new T.Mesh(new T.PlaneGeometry(ow, oh), new T.MeshStandardMaterial({ color: '#2a2724', roughness: 1, side: T.BackSide })); back.position.z = -depth / 2; group.add(back);
    disposables.push(fgeo, frameMat, lip.geometry, lip.material, artMat, art.geometry, glass.geometry, glass.material, back.geometry, back.material);
    api.frameMat = frameMat;
    api.paint = (rgb, img, frameRgb) => {
      const W = 1400, Hh = Math.round(W * ih / iw);
      const c = front.image; if (c.width !== W) { c.width = W; c.height = Hh; }
      const g = c.getContext('2d'); g.fillStyle = '#f5f3ee'; g.fillRect(0, 0, W, Hh);
      const px = W * pw / iw, py = Hh * ph / ih, x0 = (W - px) / 2, y0 = (Hh - py) / 2;
      g.save(); g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 14; g.shadowOffsetY = 4; g.fillStyle = '#ddd'; g.fillRect(x0, y0, px, py); g.restore();
      if (img) g.drawImage(img, x0, y0, px, py);
      front.needsUpdate = true;
      const fr = frameRgb || rgb;
      frameMat.map?.dispose(); frameMat.map = woodTexture(T, fr, ctx.aniso); frameMat.color.set('#ffffff'); frameMat.needsUpdate = true;
    };
    api.bounds = [ow * 1.06, oh * 1.06];
  }
  return api;
}

/* ───────────── visore ───────────── */
const VIEWS = { front: 0, 'three-quarter': .55, back: Math.PI, left: -Math.PI / 2, right: Math.PI / 2 };

export async function createViewer(container, options = {}) {
  const T = await loadThree();
  const canvas = document.createElement('canvas');
  let renderer;
  try { renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' }); }
  catch (e) { throw new Error('WebGL non disponibile su questo dispositivo: impossibile mostrare l’anteprima 3D.'); }
  if (!renderer.getContext()) throw new Error('WebGL non disponibile su questo dispositivo: impossibile mostrare l’anteprima 3D.');
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = .95;
  renderer.setClearColor(0x000000, 0);
  Object.assign(canvas.style, { width: '100%', height: '100%', display: 'block', touchAction: 'pan-y', cursor: 'grab', opacity: '0', transition: 'opacity .6s ease, transform .7s cubic-bezier(.2,.7,.2,1)', transform: 'scale(.94)', outline: 'none' });
  canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', 'Anteprima 3D del prodotto: trascina per ruotarlo');
  container.replaceChildren(canvas);

  const ctx = { aniso: renderer.capabilities.getMaxAnisotropy() };
  const scene = new T.Scene();
  scene.environment = studioEnvironment(T, renderer);
  const key = new T.DirectionalLight(0xffffff, 1.5); key.position.set(-2.4, 3.2, 4); scene.add(key);
  const fill = new T.DirectionalLight(0xdfe8ff, .45); fill.position.set(3, 1, 3); scene.add(fill);
  const rimLight = new T.DirectionalLight(0xffffff, .7); rimLight.position.set(0, 2, -4); scene.add(rimLight);
  const camera = new T.PerspectiveCamera(28, 1, .1, 60);

  const shadowTex = shadowTexture(T);
  const shadow = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: .8 }));
  shadow.rotation.x = -Math.PI / 2; shadow.renderOrder = -1; scene.add(shadow);
  const pivot = new T.Group(); scene.add(pivot);

  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const state = { type: MOCKUP_TYPES.includes(options.type) ? options.type : 'tshirt', color: options.color || '#f4f4f2', designs: normaliseDesigns(options.designs), autoRotate: options.autoRotate !== false && !still };
  let model = null, bounds = [1.4, 1.3], floorY = -.7, wallArt = false, centre = 0, sweep = .5;
  let yaw = still ? .45 : .3, target = null, velocity = 0, dragging = false, lastX = 0, resumeAt = 0, alive = true, visible = true, t0 = performance.now(), frame = 0, needsRender = true, ready = false;

  const disposeModel = () => {
    if (!model) return;
    pivot.remove(model.group);
    model.textures?.forEach(t => t.dispose());
    model.disposables?.forEach(d => d.dispose?.());
    model.group.traverse(o => { if (o.isMesh) { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach(m => { m.map?.dispose?.(); m.dispose(); }); o.geometry?.dispose(); } });
    model = null;
  };

  const baseTilt = () => wallArt || state.type === 'mug' ? 0 : state.type === 'bag' ? .02 : -.1;
  function aspectOf() { const d = state.designs.front || Object.values(state.designs)[0]; const [w, h] = imgSize(d); return state.designs.front || d ? w / h : (state.type === 'frame' ? .8 : .72); }

  let buildToken = 0;
  async function build() {
    const token = ++buildToken, type = state.type;
    let parts = null;
    if (type === 'tshirt' || type === 'hoodie') { try { parts = await loadGlb(type); } catch { parts = null; } }
    if (token !== buildToken || !alive) return;
    if (parts) {
      disposeModel(); wallArt = false;
      model = buildGlbModel(T, type, parts, ctx);
      bounds = model.bounds; floorY = -bounds[1] / 2 - .1; centre = .3; sweep = .55;
      pivot.add(model.group); paint();
      shadow.scale.set(bounds[0] * .8 + .001, bounds[0] * .18, 1); shadow.visible = true;
      fitCamera(); needsRender = true;
    } else buildProcedural();
  }
  function buildProcedural() {
    disposeModel();
    const type = state.type;
    wallArt = false;
    if (type === 'tshirt' || type === 'hoodie' || type === 'bag') {
      model = type === 'bag' ? buildBag(T, type, ctx) : buildApparel(T, type, ctx);
      const off = type === 'hoodie' ? .03 : type === 'bag' ? -.03 : 0;
      model.group.position.set(0, off * S + (type === 'bag' ? -.1 : 0), 0);
      bounds = type === 'hoodie' ? [1.5, 1.62] : type === 'bag' ? [1.3, 1.55] : [1.45, 1.3];
      floorY = type === 'bag' ? -.78 : -.8; centre = .3; sweep = .55;
      if (type === 'bag') model.group.position.y = -.1;
      if (type === 'hoodie') model.group.position.y = -.03;
      if (type === 'tshirt') model.group.position.y = 0;
    } else if (type === 'mug') {
      model = buildMug(T, ctx); bounds = [1.55, 1.25]; floorY = -.58; centre = .45; sweep = .5;
    } else {
      model = buildFlat(T, type, ctx, aspectOf()); bounds = model.bounds; floorY = -bounds[1] / 2 - .1; wallArt = true; centre = .2; sweep = .3;
    }
    // il gruppo "model.group" viene ruotato da "pivot"; il contenuto è già centrato
    pivot.add(model.group);
    paint();
    const s = bounds;
    shadow.scale.set(s[0] * (wallArt ? 0 : 1) * .8 + .001, s[0] * .18, 1);
    shadow.visible = !wallArt;
    fitCamera(); needsRender = true;
  }

  function paint() {
    const rgb = rgbOf(T, state.color);
    if (state.type === 'tshirt' || state.type === 'hoodie' || state.type === 'bag') model.repaint(rgb, state.designs);
    else if (state.type === 'mug') model.repaint(rgb, state.designs);
    else model.paint(rgb, state.designs.front || Object.values(state.designs)[0] || null, rgb);
    needsRender = true;
  }

  function fitCamera(aspect = camera.aspect) {
    const fov = camera.fov * Math.PI / 180, [bw, bh] = bounds;
    const dist = Math.max(bh / 2 / Math.tan(fov / 2), bw / 2 / (Math.tan(fov / 2) * aspect)) * 1.12;
    camera.position.set(0, .12 + (wallArt ? 0 : bh * .05), dist); camera.lookAt(0, -.02, 0);
    camera.updateProjectionMatrix();
    shadow.position.set(0, floorY, 0);
    camera.far = dist * 4;
  }

  const resize = () => {
    const w = container.clientWidth || 400, h = container.clientHeight || 500;
    renderer.setSize(w, h, false); camera.aspect = w / h; fitCamera(); needsRender = true;
  };
  const ro = new ResizeObserver(resize); ro.observe(container);
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) needsRender = true; }); io.observe(container);

  const el = canvas;
  el.addEventListener('pointerdown', e => { dragging = true; target = null; velocity = 0; lastX = e.clientX; el.setPointerCapture(e.pointerId); el.style.cursor = 'grabbing'; });
  el.addEventListener('pointermove', e => { if (!dragging) return; const dx = e.clientX - lastX; lastX = e.clientX; yaw += dx * .01; velocity = dx * .01; needsRender = true; });
  const up = () => { if (!dragging) return; dragging = false; el.style.cursor = 'grab'; resumeAt = performance.now() + 3500; };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);

  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  let swing = 0, swingV = 0, lastNow = 0;
  function tick(now) {
    if (!alive) return;
    if (!container.isConnected) return dispose();
    frame = requestAnimationFrame(tick);
    if (!visible || document.hidden || !model) return;
    const t = (now - t0) / 1000;
    const yaw0 = yaw;
    if (target !== null) { const d = wrap(target - yaw); yaw += d * .1; if (Math.abs(d) < .004) { yaw = target; target = null; } needsRender = true; }
    else if (!dragging && Math.abs(velocity) > .0005) { yaw += velocity; velocity *= .93; needsRender = true; }
    else if (!dragging && state.autoRotate && now > resumeAt && !still) {
      if (Math.abs(yaw) > Math.PI) yaw = wrap(yaw);
      const goal = centre + Math.sin(t * .5) * sweep; yaw += (goal - yaw) * .02; needsRender = true;
    }
    if (model?.dyn) {
      const dt = Math.max(.008, Math.min(.1, (now - lastNow) / 1000)), om = wrap(yaw - yaw0) / dt; lastNow = now;
      swingV += (Math.max(-.12, Math.min(.12, om * .016)) - swing) * .12; swingV *= .86; swing += swingV; swing = Math.max(-.12, Math.min(.12, swing));
      model.dyn(swing, t * 2 + yaw * 3); if (Math.abs(swing) > .0003 || Math.abs(swingV) > .0003) needsRender = true;
    }
    if (!still) needsRender = true; // fluttuazione
    if (!needsRender) return;
    needsRender = false;
    const bob = still ? 0 : Math.sin(t * 1.25) * .022;
    pivot.rotation.y = yaw;
    pivot.position.y = bob;
    pivot.rotation.x = (state.type === 'mug' ? .3 : 0) + (still ? 0 : Math.sin(t * .8) * .012) + baseTilt();
    pivot.rotation.z = still ? 0 : Math.sin(t * .6) * .006;
    const k = 1 - bob * 2.5; shadow.scale.x = bounds[0] * .8 * k * (1 - Math.min(.35, Math.abs(Math.sin(yaw)) * .45)); shadow.scale.y = bounds[0] * .18 * k;
    shadow.material.opacity = .75 * k;
    renderer.render(scene, camera);
    if (!ready) { ready = true; canvas.style.opacity = '1'; canvas.style.transform = 'scale(1)'; }
  }

  function dispose() {
    if (!alive) return; alive = false; cancelAnimationFrame(frame); ro.disconnect(); io.disconnect();
    disposeModel(); shadowTex.dispose(); shadow.geometry.dispose(); shadow.material.dispose(); scene.environment?.dispose();
    renderer.dispose(); renderer.forceContextLoss(); canvas.remove();
  }

  await build();
  resize();
  frame = requestAnimationFrame(tick);

  function photo(w, h, yawValue, opts = {}) {
    const size = renderer.getSize(new T.Vector2()), ratio = renderer.getPixelRatio();
    const prev = { yaw: pivot.rotation.y, py: pivot.position.y, rx: pivot.rotation.x, rz: pivot.rotation.z, aspect: camera.aspect, shadowVisible: shadow.visible };
    renderer.setPixelRatio(1); renderer.setSize(w, h, false); camera.aspect = w / h; fitCamera(w / h);
    pivot.rotation.set(state.type === 'mug' ? .3 : baseTilt(), yawValue, 0); pivot.position.y = 0; shadow.visible = false;
    renderer.render(scene, camera);
    const out = makeCanvas(w, h), g = out.getContext('2d');
    const bg = g.createRadialGradient(w / 2, h * .42, h * .08, w / 2, h * .55, h * .95);
    bg.addColorStop(0, '#f7f6f3'); bg.addColorStop(1, '#dcdad4');
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    if (!wallArt) {
      // ombra a terra sotto il prodotto
      const gr = g.createRadialGradient(w / 2, h * .905, 0, w / 2, h * .905, w * .3);
      gr.addColorStop(0, 'rgba(0,0,0,.30)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.save(); g.translate(0, h * .905); g.scale(1, .13); g.translate(0, -h * .905); g.fillStyle = gr; g.fillRect(0, h * .905 - w * .3, w, w * .6); g.restore();
    } else { g.save(); g.shadowColor = 'rgba(0,0,0,.28)'; g.shadowBlur = w * .04; g.shadowOffsetY = w * .02; }
    g.drawImage(renderer.domElement, 0, 0, w, h);
    if (wallArt) g.restore();
    renderer.setPixelRatio(ratio); renderer.setSize(size.x, size.y, false);
    camera.aspect = prev.aspect; fitCamera(); pivot.rotation.set(prev.rx, prev.yaw, prev.rz); pivot.position.y = prev.py; shadow.visible = prev.shadowVisible; needsRender = true;
    return out;
  }

  return {
    canvas,
    update(patch = {}) {
      let rebuild = false, repaint = false;
      if ('type' in patch && patch.type !== state.type && MOCKUP_TYPES.includes(patch.type)) { state.type = patch.type; rebuild = true; }
      if ('color' in patch && patch.color !== state.color) { state.color = patch.color || '#f4f4f2'; repaint = true; }
      if ('designs' in patch) {
        const before = aspectOf(); state.designs = normaliseDesigns(patch.designs); repaint = true;
        if (['poster', 'frame', 'canvas'].includes(state.type) && Math.abs(aspectOf() - before) > .005) rebuild = true;
      }
      if (rebuild) build(); else if (repaint && model) paint();
      needsRender = true;
    },
    view(name) {
      if (!(name in VIEWS)) return;
      state.autoRotate = false; velocity = 0; target = VIEWS[name]; needsRender = true;
      if (still) { yaw = target; target = null; }
    },
    snapshot(w = 1200, h = 1500) { return photo(w, h, wallArt ? 0 : .06); },
    snapshots(w = 1200, h = 1500) {
      const list = [photo(w, h, wallArt ? 0 : .02), photo(w, h, wallArt ? .3 : .55)];
      const wearable = ['tshirt', 'hoodie', 'bag'].includes(state.type);
      if (wearable && (state.designs.back || state.type !== 'bag')) list.push(photo(w, h, Math.PI));
      if (wearable) for (const s of ['sleeve_left', 'sleeve_right']) if (state.designs[s]) list.push(photo(w, h, s === 'sleeve_left' ? -.9 : .9));
      if (state.type === 'mug') list.push(photo(w, h, -.9));
      return list;
    },
    dispose,
  };
}