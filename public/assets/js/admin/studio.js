// Studio di creazione Print on Demand.
// Più immagini per ogni area di stampa (fronte, retro, maniche, petto…), ritaglio, conti e controlli di spedibilità.
// Il file di stampa è composto qui con le misure del fornitore: ciò che vedi è ciò che viene stampato.
import { silhouette, guessType } from '../core/silhouettes.js';
import { html, mount, money, icon, toast, uid, debounce, safeColor, $, $$ } from '../core/util.js';
import { isDemo } from '../core/data.js';
import { loadImage, readFile, saveImage, thumbFor, savePrintFile, loadPrintBlob, hydrate } from '../core/media.js';
import { createViewer, surfaceOf } from '../core/product3d.js';
import { zonesOf } from '../core/pricing.js';
import { margin, suggestPrice, chargedShipping, toEur, round2, fin } from '../core/finance.js';
import { checkProduct, blocking } from '../core/readiness.js';
import { cropImage } from './crop.js';

const SIZES = ['XS', 'S', 'M', 'L', 'XL', '2XL'];
const colors = (...list) => list.map(([color, hex]) => ({ color, hex }));
const BASIC = colors(['Bianco', '#f4f4f2'], ['Nero', '#1c1c1e'], ['Blu notte', '#22304f'], ['Grigio', '#9b9ea4'], ['Verde bosco', '#27503b'], ['Sabbia', '#d9cbb0']);
const combine = (cs, ss) => cs.flatMap(c => ss.map(size => ({ ...c, size, id: null, cost: null })));
const P = (id, name, width, height) => ({ id, name, width, height });

// Modelli generici: per disegnare e vendere con spedizione manuale, senza fornitore collegato
const TEMPLATES = [
  { id: 'tshirt', name: 'T-shirt', type: 'tshirt', placements: [P('front', 'Fronte', 1800, 2400), P('back', 'Retro', 1800, 2400), P('sleeve_left', 'Manica sinistra', 600, 600), P('sleeve_right', 'Manica destra', 600, 600), P('chest_left', 'Petto sinistro', 900, 900)], variants: combine(BASIC, SIZES) },
  { id: 'hoodie', name: 'Felpa con cappuccio', type: 'hoodie', placements: [P('front', 'Fronte', 1800, 2400), P('back', 'Retro', 1800, 2400), P('sleeve_left', 'Manica sinistra', 500, 1500), P('sleeve_right', 'Manica destra', 500, 1500), P('chest_left', 'Petto sinistro', 900, 900)], variants: combine(BASIC, SIZES) },
  { id: 'bag', name: 'Tote bag', type: 'bag', placements: [P('front', 'Fronte', 1800, 2000), P('back', 'Retro', 1800, 2000)], variants: combine(colors(['Naturale', '#e9e1cf'], ['Nero', '#1c1c1e']), ['Unica']) },
  { id: 'mug', name: 'Tazza', type: 'mug', placements: [P('front', 'Giro tazza', 2400, 1000)], variants: combine(colors(['Bianco', '#f6f6f4']), ['325 ml']) },
  { id: 'poster', name: 'Poster', type: 'poster', placements: [P('front', 'Stampa', 2500, 3500)], variants: combine(colors(['Bianco', '#ffffff']), ['50×70 cm', '30×40 cm', '21×30 cm']) },
  { id: 'frame', name: 'Quadro incorniciato', type: 'frame', placements: [P('front', 'Stampa', 2500, 3500)], variants: combine(colors(['Nero', '#1c1c1e'], ['Rovere', '#cdb48a'], ['Bianco', '#f4f4f2']), ['50×70 cm', '30×40 cm']) },
  { id: 'canvas', name: 'Tela su telaio', type: 'canvas', placements: [P('front', 'Stampa', 2500, 3500)], variants: combine(colors(['Bianco', '#ffffff']), ['50×70 cm', '30×40 cm']) },
];
const PROVIDERS = [['templates', 'Modelli generici'], ['printful', 'Printful'], ['printify', 'Printify'], ['hoplix', 'Hoplix · Italia']];

const HEX = { white: '#f4f4f2', black: '#1c1c1e', navy: '#22304f', red: '#a8262b', royal: '#2748a8', blue: '#3a6ea5', green: '#2d6a45', forest: '#27503b', grey: '#9b9ea4', gray: '#9b9ea4', heather: '#a8abb0', sand: '#d9cbb0', natural: '#e9e1cf', pink: '#e8a5b8', purple: '#68418c', yellow: '#e6c13c', orange: '#d9742b', maroon: '#6d2233', brown: '#6b4a34', charcoal: '#45474c', bianco: '#f4f4f2', nero: '#1c1c1e', blu: '#2748a8', rosso: '#a8262b', verde: '#2d6a45', grigio: '#9b9ea4' };
const hexFor = name => { const n = name.toLowerCase(); const key = Object.keys(HEX).find(k => n.includes(k)); return HEX[key] || '#b8b8b8'; };

const blankT = () => ({ x: .5, y: .5, scale: .8, rot: 0, flipX: 1, bright: 100, contrast: 100, opacity: 100 });
const blank = () => ({
  id: null, isDraft: true, step: 1, provider: 'templates', product: null, placement: 'front',
  layers: {}, active: null, // layers: { areaId: [layer] }
  chosenColors: [], chosenSizes: [], color: null, photos: [], printed: {},
  ship: {}, quote: {}, // costi di spedizione del fornitore per zona; esito del controllo
  form: { name: '', desc: '', price: '', cost: '', category: 'Uomo', badge: '', featured: true, hidden: false },
});
let S = blank();
let catalogs = {}, filter = '', viewer = null, root, ctx, pending = null, healthCache = null, drag = null;

const health = () => healthCache ||= (isDemo ? Promise.resolve({}) : fetch('/api/health').then(r => r.json()).catch(() => ({})));

export function open(item, isDraft) {
  pending = { item, isDraft };
  if (root?.isConnected) restore();
}

/* ───── Livelli ───── */
const layersOf = id => S.layers[id] ||= [];
const allLayers = () => Object.values(S.layers).flat();
const activeLayer = () => layersOf(S.placement).find(l => l.id === S.active) || null;
const placement = () => S.product?.placements.find(p => p.id === S.placement) || S.product?.placements[0];
const filledAreas = () => (S.product?.placements || []).filter(p => layersOf(p.id).length);

const cropOf = l => l.crop || { x: 0, y: 0, w: 1, h: 1 };
const sourceSize = l => ({ w: Math.max(1, Math.round(l.img.naturalWidth * cropOf(l).w)), h: Math.max(1, Math.round(l.img.naturalHeight * cropOf(l).h)) });

/** Immagine ritagliata e con luminosità/contrasto applicati; la si rifà solo se cambia qualcosa. */
function prepared(l) {
  const c = cropOf(l), { bright, contrast } = l.t;
  const key = [c.x, c.y, c.w, c.h, bright, contrast].join('|');
  if (l.cache?.key === key) return l.cache.canvas;
  const { w, h } = sourceSize(l);
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const g = canvas.getContext('2d');
  g.drawImage(l.img, c.x * l.img.naturalWidth, c.y * l.img.naturalHeight, w, h, 0, 0, w, h);
  if (bright !== 100 || contrast !== 100) {
    const data = g.getImageData(0, 0, w, h);
    const lut = new Uint8ClampedArray(256).map((_, v) => (v * bright / 100 - 127.5) * contrast / 100 + 127.5);
    const d = data.data;
    for (let i = 0; i < d.length; i += 4) { d[i] = lut[d[i]]; d[i + 1] = lut[d[i + 1]]; d[i + 2] = lut[d[i + 2]]; }
    g.putImageData(data, 0, 0);
  }
  l.cache = { key, canvas };
  return canvas;
}

const box = (l, w, h) => { const s = sourceSize(l), dw = w * l.t.scale; return { dw, dh: dw * s.h / s.w }; };

function paintLayer(g, l, w, h) {
  const t = l.t, { dw, dh } = box(l, w, h);
  g.save();
  g.globalAlpha = t.opacity / 100;
  g.imageSmoothingQuality = 'high';
  g.translate(t.x * w, t.y * h);
  g.rotate(t.rot * Math.PI / 180);
  g.scale(t.flipX, 1);
  g.drawImage(prepared(l), -dw / 2, -dh / 2, dw, dh);
  g.restore();
}

function compose(areaId, maxSide) {
  const a = S.product.placements.find(p => p.id === areaId);
  const k = Math.min(1, maxSide / Math.max(a.width, a.height));
  const c = document.createElement('canvas');
  c.width = Math.round(a.width * k); c.height = Math.round(a.height * k);
  const g = c.getContext('2d');
  for (const l of layersOf(areaId)) paintLayer(g, l, c.width, c.height);
  return c;
}

async function printBlob(areaId) {
  const a = S.product.placements.find(p => p.id === areaId);
  let side = Math.min(4500, Math.max(a.width, a.height));
  for (;;) {
    const c = compose(areaId, side);
    let blob = await new Promise(r => c.toBlob(r, 'image/png'));
    if (blob && blob.size > 14e6 && ['poster', 'frame', 'canvas'].includes(S.product.type)) blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .93));
    if (blob && blob.size <= 14e6) return blob;
    side = Math.round(side * .85);
  }
}

function quality(l, a = placement()) {
  if (!l || !a) return null;
  const ratio = sourceSize(l).w / (a.width * l.t.scale);
  return ratio >= .9 ? ['ok', 'Risoluzione ottima'] : ratio >= .6 ? ['warn', 'Risoluzione accettabile'] : ['bad', `Bassa risoluzione: servono circa ${Math.round(a.width * l.t.scale)} px di larghezza`];
}

/* ───── Varianti e costi ───── */
const allColors = () => [...new Map((S.product?.variants || []).map(v => [v.color, v.hex])).entries()].map(([color, hex]) => ({ color, hex }));
const allSizes = () => [...new Set((S.product?.variants || []).map(v => v.size).filter(Boolean))];
const combos = () => (S.product?.variants || []).filter(v => S.chosenColors.includes(v.color) && S.chosenSizes.includes(v.size));
const previewColor = () => safeColor(allColors().find(c => c.color === (S.color || S.chosenColors[0]))?.hex || '#f4f4f2');
const variantCost = v => toEur(v.cost, v.currency, ctx.state.settings);
/** Costo di produzione usato per i conti: quello scritto a mano, oppure il più alto tra le varianti scelte (prudenza). */
function unitCost() {
  if (S.form.cost !== '' && S.form.cost != null) return +S.form.cost;
  const known = combos().map(variantCost).filter(c => c != null);
  return known.length ? round2(Math.max(...known)) : null;
}
const homeCountry = z => z.countries.includes('IT') ? 'IT' : z.countries[0];

/* ───── Anteprime ───── */
function paintBoard() {
  const canvas = $('#board', root);
  if (!canvas) return;
  const a = placement();
  canvas.width = 720; canvas.height = Math.round(720 * a.height / a.width);
  const g = canvas.getContext('2d');
  g.fillStyle = previewColor(); g.fillRect(0, 0, canvas.width, canvas.height);
  for (const l of layersOf(a.id)) paintLayer(g, l, canvas.width, canvas.height);
  g.strokeStyle = 'rgba(201,165,106,.9)'; g.setLineDash([8, 6]); g.lineWidth = 1.5;
  const l = activeLayer();
  if (l) {
    if (Math.abs(l.t.x - .5) < .001) { g.beginPath(); g.moveTo(360, 0); g.lineTo(360, canvas.height); g.stroke(); }
    if (Math.abs(l.t.y - .5) < .001) { g.beginPath(); g.moveTo(0, canvas.height / 2); g.lineTo(720, canvas.height / 2); g.stroke(); }
    // riquadro di selezione con maniglia d'angolo
    const { dw, dh } = box(l, canvas.width, canvas.height);
    g.save(); g.translate(l.t.x * canvas.width, l.t.y * canvas.height); g.rotate(l.t.rot * Math.PI / 180);
    g.setLineDash([6, 4]); g.strokeStyle = '#fff'; g.lineWidth = 3; g.strokeRect(-dw / 2, -dh / 2, dw, dh);
    g.strokeStyle = '#2b43d9'; g.lineWidth = 1.5; g.strokeRect(-dw / 2, -dh / 2, dw, dh);
    g.setLineDash([]); g.fillStyle = '#2b43d9'; g.fillRect(dw / 2 - 8, dh / 2 - 8, 16, 16);
    g.restore();
    const q = quality(l), tag = $('#quality', root);
    if (tag && q) { tag.className = 'pill ' + q[0]; tag.textContent = q[1]; }
  }
}

const mockType = () => ['tshirt', 'hoodie', 'bag', 'mug', 'poster', 'frame', 'canvas'].includes(S.product?.type) ? S.product.type : 'poster';
const designs3d = () => Object.fromEntries(filledAreas().map(a => [a.id, compose(a.id, 900)]));

let building = null;
async function update3d() {
  const host = $('#viewer', root);
  if (!host || !S.product) return;
  if (building) { building.again = true; return; }
  const options = { type: mockType(), color: previewColor(), designs: designs3d() };
  try {
    if (viewer && host.contains(viewer.canvas)) { await viewer.update(options); return; }
    building = {};
    viewer?.dispose(); viewer = null;
    mount(host, html`<div class="sk" style="height:100%"></div>`);
    const v = await createViewer(host, options);
    host.querySelector('.sk')?.remove();
    viewer = v;
    const again = building.again; building = null;
    if (again) update3d();
  } catch (e) {
    building = null; console.error(e);
    mount(host, html`<p class="viewer-msg">Anteprima 3D non disponibile su questo dispositivo.</p>`);
  }
}
const live3d = debounce(update3d, 160);
const changed = () => { S.printed = {}; paintBoard(); live3d(); };
function showSide(areaId) {
  const s = surfaceOf(areaId);
  viewer?.view(s === 'back' ? 'back' : s.startsWith('sleeve') ? 'three-quarter' : 'front');
}

/* ───── Struttura della pagina ───── */
const issues = () => {
  if (!S.product) return [];
  const f = S.form;
  const spec = buildSpec();
  const item = { name: f.name, price: +f.price, images: S.photos.length ? S.photos : [1], stock: null };
  const list = checkProduct(item, spec, { health: S.health, settings: ctx.state.settings, demo: isDemo });
  for (const a of filledAreas()) {
    const bad = layersOf(a.id).some(l => quality(l, a)?.[0] === 'bad');
    if (bad) list.push({ level: 'warn', text: `Area “${a.name}”: un'immagine ha bassa risoluzione e potrebbe uscire sgranata.` });
  }
  if (!filledAreas().length) list.unshift({ level: 'block', text: 'Aggiungi almeno un design a un\'area di stampa.' });
  if (!combos().length) list.unshift({ level: 'block', text: 'Scegli almeno una variante.' });
  return list;
};

function buildSpec(hexOf = null) {
  const p = S.product, provider = p.provider === 'templates' ? null : p.provider;
  const key = v => `${hexOf ? hexOf.get(v.color) : v.color}|${v.size}`;
  const cost = unitCost();
  const zones = zonesOf(ctx.state.settings);
  return {
    provider, catalogId: p.catalogId, printProviderId: p.printProviderId ?? null,
    placements: Object.fromEntries(filledAreas().map(a => [a.id, S.printed[a.id] ? { fileId: S.printed[a.id].id, fileToken: S.printed[a.id].token } : { fileId: 'pending' }])),
    variants: Object.fromEntries(combos().filter(v => v.id != null || !provider).map(v => [key(v), v.id ?? 'manual'])),
    cost, costs: Object.fromEntries(combos().map(v => [key(v), variantCost(v)]).filter(([, c]) => c != null).map(([k, c]) => [k, round2(c)])),
    shipCosts: Object.fromEntries(zones.map(z => [z.id, S.ship[z.id] === '' || S.ship[z.id] == null ? 0 : +S.ship[z.id]])),
    blockedZones: zones.filter(z => S.quote[z.id]?.ok === false).map(z => z.id),
    shipChecked: Object.fromEntries(zones.map(z => [z.id, S.quote[z.id]?.ok ?? (provider ? null : true)]).map(([k, v]) => [k, v === null ? false : v])),
  };
}

const done = n => [!!S.product, filledAreas().length > 0, combos().length > 0, !blocking(issues()).length][n - 1];

function draw() {
  if (!root?.isConnected) return;
  const steps = ['Prodotto', 'Design', 'Varianti', 'Prezzo e pubblicazione'];
  const keep = viewer?.canvas?.parentElement;
  mount(root, html`<div>
    <div class="steps">${steps.map((s, i) => html`<button data-step="${i + 1}" class="${S.product && done(i + 1) ? 'done' : ''}" ${S.step === i + 1 ? html`aria-current="step"` : ''}>${s}</button>`)}</div>
    <div class="studio">
      <div class="card" id="stepBody"></div>
      <div class="studio-side"><div class="viewer" id="viewer"><p class="viewer-msg">Scegli un prodotto per vedere l'anteprima 3D.</p></div>
        ${S.product ? html`<div class="row" style="margin-top:10px">
          ${[['front', 'Fronte'], ['three-quarter', '3/4'], ['back', 'Retro']].map(([v, l]) => html`<button class="btn btn-ghost btn-sm" data-view="${v}">${l}</button>`)}
          ${allColors().slice(0, 10).map(c => html`<button class="chip" data-preview="${c.color}" title="${c.color}" aria-label="${c.color}"><i style="background:${safeColor(c.hex)}"></i></button>`)}</div>` : ''}
      </div>
    </div></div>`);
  if (keep && S.product) $('#viewer', root).replaceWith(keep);
  [null, stepProduct, stepDesign, stepVariants, stepPublish][S.step]($('#stepBody', root));
  root.onclick = onClick;
  hydrate(ctx.db, root);
  update3d();
}

function go(n) {
  if (n > 1 && !S.product) return toast('Scegli prima un prodotto', 'error');
  if (n > 2 && !filledAreas().length) return toast('Aggiungi prima un design', 'error');
  if (n > 3 && !combos().length) return toast('Scegli almeno una variante', 'error');
  S.step = n; draw();
  if (n === 4) runQuotes(false);
}

/* ───── 1. Prodotto ───── */
function stepProduct(el) {
  mount(el, html`
    <div class="tabs">${PROVIDERS.map(([k, l]) => html`<button data-provider="${k}" aria-pressed="${S.provider === k}">${l}${k !== 'templates' && S.health && !S.health[k] ? html` <span class="pill warn">non collegato</span>` : ''}</button>`)}</div>
    ${S.provider === 'templates' ? html`<p class="muted" style="margin-bottom:10px">Per prove e produzione tua: gli ordini di questi prodotti si spediscono a mano.</p>`
      : S.health && !S.health[S.provider] ? html`<p class="empty">Questo fornitore non è collegato. Inserisci le chiavi nelle variabili d'ambiente del sito (vedi pagina Integrazioni).</p>`
      : html`<input class="input" id="search" type="search" placeholder="Cerca nel catalogo…" value="${filter}" style="width:100%;margin-bottom:10px" aria-label="Cerca nel catalogo">`}
    <div class="catalog" id="list"></div>
    <div class="modal-foot" style="position:static"><button class="btn" data-step="2" ${S.product ? '' : 'disabled'}>Avanti</button></div>`);
  const list = $('#list', el);
  const show = () => {
    const items = S.provider === 'templates' ? TEMPLATES : catalogs[S.provider];
    if (S.provider !== 'templates' && S.health && !S.health[S.provider]) return;
    if (!items) return mount(list, Array.from({ length: 8 }, () => html`<div class="sk" style="height:160px"></div>`));
    if (items.error) return mount(list, html`<p class="empty">${items.error}</p>`);
    mount(list, items.filter(p => p.name.toLowerCase().includes(filter.toLowerCase())).slice(0, 120).map(p => html`
      <button data-product="${p.id}" aria-pressed="${S.product?.catalogId === p.id && S.product?.provider === S.provider}">
        <div class="media">${p.image ? html`<img src="${p.image}" alt="" loading="lazy">` : html`<span class="sil-wrap">${silhouette(p.type || guessType(p.name), p.variants?.[0]?.hex || '#e6e6e2', p.name)}</span>`}</div>${p.name}</button>`));
  };
  if (S.provider !== 'templates' && (!S.health || S.health[S.provider])) {
    $('#search', el).oninput = e => { filter = e.target.value; show(); };
    if (!catalogs[S.provider] || catalogs[S.provider].error) {
      const provider = S.provider;
      delete catalogs[provider];
      ctx.api('pod/catalog?provider=' + provider).then(d => { catalogs[provider] = d; }, e => { catalogs[provider] = { error: e.message + ' Controlla la pagina Integrazioni.' }; })
        .then(() => { if (S.step === 1 && S.provider === provider && list.isConnected) show(); });
    }
  }
  show();
}

async function chooseProduct(catalogId, printProvider) {
  const list = S.provider === 'templates' ? TEMPLATES : catalogs[S.provider];
  const base = list.find(p => String(p.id) === String(catalogId));
  let detail = base;
  if (S.provider !== 'templates') {
    toast('Carico varianti, costi e misure di stampa…');
    detail = await ctx.api(`pod/product?provider=${S.provider}&id=${encodeURIComponent(base.id)}${printProvider ? '&printProvider=' + printProvider : ''}`);
    detail.variants = detail.variants.map(v => ({ ...v, color: v.color || 'Unico', hex: v.hex || hexFor(v.color || 'white'), size: v.size || 'Unica' }));
    if (!detail.variants.length) throw new Error('Il fornitore non ha restituito varianti per questo prodotto.');
    if (!detail.placements?.length) throw new Error('Il fornitore non indica le misure di stampa di questo prodotto.');
    const names = { front: 'Fronte', back: 'Retro', default: 'Fronte', sleeve_left: 'Manica sinistra', sleeve_right: 'Manica destra', left_sleeve: 'Manica sinistra', right_sleeve: 'Manica destra', chest_left: 'Petto sinistro', left_chest: 'Petto sinistro' };
    detail.placements = detail.placements.map(p => ({ ...p, name: names[p.id] || p.name || p.id }));
  }
  const changedProduct = S.product && String(S.product.catalogId) !== String(base.id);
  S.product = { ...detail, catalogId: base.id, name: base.name, type: base.type, provider: S.provider };
  if (changedProduct || !S.product.placements.some(p => p.id === S.placement)) { S.layers = {}; S.active = null; }
  S.placement = (S.product.placements.find(p => p.id === 'front' || p.id === 'default') || S.product.placements[0]).id;
  if (!S.chosenColors.length || changedProduct) { S.chosenColors = allColors().slice(0, 1).map(c => c.color); S.chosenSizes = allSizes(); }
  S.color = null; S.printed = {}; S.quote = {}; S.ship = {};
  S.form.cost = '';
  S.form.name ||= base.name.split(' · ')[0];
  S.form.category = ['bag', 'mug'].includes(base.type) ? 'Accessori' : ['poster', 'frame', 'canvas'].includes(base.type) ? 'Arte' : S.form.category;
  draw();
}

/* ───── 2. Design ───── */
async function addFiles(files) {
  for (const file of files) {
    await ctx.run(null, async () => {
      if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) throw new Error('Usa un file PNG, JPG o WebP.');
      if (file.size > 14e6) throw new Error('Il file supera 14 MB.');
      const img = await loadImage(await readFile(file));
      const a = placement();
      const l = { id: uid(), name: file.name.replace(/\.[^.]+$/, '').slice(0, 40), file, src: null, img, crop: null, t: blankT() };
      const r = img.naturalHeight / img.naturalWidth, ar = a.height / a.width;
      l.t.scale = Math.min(.8, ar * .8 / r);
      layersOf(a.id).push(l); S.active = l.id; changed();
    });
  }
  draw();
}

function stepDesign(el) {
  const a = placement(), layers = layersOf(a.id), l = activeLayer();
  const slider = (label, key, min, max, unit, value = l?.t[key]) => html`<label>${label} <b data-out="${key}">${Math.round(value)}${unit}</b><input type="range" data-t="${key}" data-unit="${unit}" min="${min}" max="${max}" value="${value}"></label>`;
  mount(el, html`
    <div class="chips">${S.product.placements.map(p => html`<button class="chip" data-placement="${p.id}" aria-pressed="${p.id === a.id}">${p.name}${layersOf(p.id).length ? html` <b>${layersOf(p.id).length}</b>` : ''}</button>`)}</div>
    <p class="muted">Ogni area ha la sua stampa. Puoi mettere più immagini nella stessa area e tenere più aree (fronte, retro, maniche, petto).</p>
    <div class="board"><canvas id="board" aria-label="Area di stampa: trascina le immagini"></canvas></div>
    <div class="row"><span class="muted">Area di stampa ${a.width}×${a.height} px</span><span id="quality" class="pill" ${l ? '' : 'hidden'}></span></div>
    <div class="layers">${layers.slice().reverse().map(x => html`<div class="layer" aria-current="${x.id === S.active}"><button data-layer="${x.id}" class="layer-name">${x.name || 'Immagine'}</button>
      <button class="icon-btn" data-lmove="up" data-id="${x.id}" aria-label="Porta avanti">${icon('up', 16)}</button><button class="icon-btn" data-lmove="down" data-id="${x.id}" aria-label="Porta indietro">${icon('down', 16)}</button>
      <button class="icon-btn" data-ldup="${x.id}" aria-label="Duplica">⧉</button><button class="icon-btn" data-ldel="${x.id}" aria-label="Elimina">${icon('trash', 16)}</button></div>`)}
      <label class="drop small" id="drop">${icon('upload', 22)}<span>${layers.length ? 'Aggiungi un’altra immagine' : 'Trascina qui il design'}</span><input type="file" id="file" accept="image/png,image/jpeg,image/webp" multiple></label></div>
    ${l ? html`
      <div class="sliders">
        ${slider('Dimensione', 'scale', 3, 200, '%', l.t.scale * 100)}
        ${slider('Rotazione', 'rot', -180, 180, '°')}
        ${slider('Luminosità', 'bright', 30, 180, '%')}
        ${slider('Contrasto', 'contrast', 30, 180, '%')}
        ${slider('Opacità', 'opacity', 10, 100, '%')}
      </div>
      <div class="row">
        ${[['crop', 'Ritaglia'], ['center', 'Centra'], ['fit', 'Adatta'], ['fill', 'Riempi'], ['flip', 'Specchia'], ['reset', 'Azzera']].map(([k, n]) => html`<button class="btn btn-ghost btn-sm" data-tool="${k}">${n}</button>`)}
        ${S.product.placements.length > 1 ? html`<label class="btn btn-ghost btn-sm">Copia su<select data-copy>
          <option value="">…</option>${S.product.placements.filter(p => p.id !== a.id).map(p => html`<option value="${p.id}">${p.name}</option>`)}</select></label>` : ''}
      </div>` : ''}
    <div class="modal-foot" style="position:static"><button class="btn btn-ghost left" data-step="1">Indietro</button><button class="btn" data-step="3" ${filledAreas().length ? '' : 'disabled'}>Avanti</button></div>`);

  const input = $('#file', el);
  input.onchange = e => { addFiles([...e.target.files]); };
  const drop = $('#drop', el);
  drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); addFiles([...e.dataTransfer.files]); };
  $$('[data-t]', el).forEach(i => i.oninput = () => {
    const key = i.dataset.t;
    l.t[key] = key === 'scale' ? i.value / 100 : +i.value;
    $(`[data-out="${key}"]`, el).textContent = i.value + i.dataset.unit;
    changed();
  });
  const copy = $('[data-copy]', el);
  if (copy) copy.onchange = () => {
    if (!copy.value) return;
    const target = S.product.placements.find(p => p.id === copy.value);
    layersOf(target.id).push({ ...l, id: uid(), t: { ...l.t }, cache: null });
    toast(`Copiata su “${target.name}”`); S.printed = {}; draw();
  };

  const canvas = $('#board', el);
  const toLocal = (e, layer) => { // punto del mouse nel riferimento dell'immagine (ruotata e centrata)
    const r = canvas.getBoundingClientRect(), k = canvas.width / r.width;
    const px = (e.clientX - r.left) * k - layer.t.x * canvas.width, py = (e.clientY - r.top) * k - layer.t.y * canvas.height;
    const rad = -layer.t.rot * Math.PI / 180;
    return [px * Math.cos(rad) - py * Math.sin(rad), px * Math.sin(rad) + py * Math.cos(rad), k];
  };
  canvas.onpointerdown = e => {
    const act = activeLayer();
    if (act) { // maniglia d'angolo: ridimensiona
      const { dw, dh } = box(act, canvas.width, canvas.height), [x, y] = toLocal(e, act);
      if (Math.abs(x - dw / 2) < 16 && Math.abs(y - dh / 2) < 16) { drag = { mode: 'scale', layer: act, d0: Math.hypot(x, y), s0: act.t.scale }; canvas.setPointerCapture(e.pointerId); return; }
    }
    const hit = [...layersOf(a.id)].reverse().find(x => { const { dw, dh } = box(x, canvas.width, canvas.height), [lx, ly] = toLocal(e, x); return Math.abs(lx) <= dw / 2 && Math.abs(ly) <= dh / 2; });
    if (!hit) { S.active = null; draw(); return; }
    if (hit.id !== S.active) { S.active = hit.id; draw(); return startDrag(e, hit); }
    startDrag(e, hit);
  };
  const startDrag = (e, layer) => { const c = $('#board', root); drag = { mode: 'move', layer, x: e.clientX, y: e.clientY, tx: layer.t.x, ty: layer.t.y }; c.setPointerCapture(e.pointerId); };
  canvas.onpointermove = e => {
    if (!drag) return;
    const layer = drag.layer;
    if (drag.mode === 'scale') {
      const [x, y] = toLocal(e, layer);
      layer.t.scale = Math.max(.03, Math.min(2, drag.s0 * Math.hypot(x, y) / Math.max(1, drag.d0)));
      const out = $('[data-out="scale"]', el), rng = $('[data-t="scale"]', el);
      if (out) out.textContent = Math.round(layer.t.scale * 100) + '%'; if (rng) rng.value = layer.t.scale * 100;
    } else {
      const r = canvas.getBoundingClientRect(), snap = v => Math.abs(v - .5) < .015 ? .5 : v;
      layer.t.x = snap(drag.tx + (e.clientX - drag.x) / r.width);
      layer.t.y = snap(drag.ty + (e.clientY - drag.y) / r.height);
    }
    changed();
  };
  canvas.onpointerup = canvas.onpointercancel = () => { drag = null; };
  paintBoard();
}

async function tool(name) {
  const a = placement(), l = activeLayer();
  if (!l) return;
  const s = sourceSize(l), r = s.h / s.w, areaR = a.height / a.width;
  if (name === 'crop') {
    const c = await cropImage(l.img, cropOf(l));
    if (c) { l.crop = c.w > .999 && c.h > .999 ? null : c; l.cache = null; }
  }
  if (name === 'center') Object.assign(l.t, { x: .5, y: .5 });
  if (name === 'fit') Object.assign(l.t, { x: .5, y: .5, rot: 0, scale: Math.min(1, areaR / r) });
  if (name === 'fill') Object.assign(l.t, { x: .5, y: .5, rot: 0, scale: Math.max(1, areaR / r) });
  if (name === 'flip') l.t.flipX *= -1;
  if (name === 'reset') { l.t = blankT(); l.crop = null; l.cache = null; }
  S.printed = {}; draw();
}

/* ───── 3. Varianti ───── */
function stepVariants(el) {
  const total = S.chosenColors.length * S.chosenSizes.length;
  const costs = combos().map(variantCost).filter(c => c != null);
  mount(el, html`
    ${S.product.printProviders ? html`<label class="field">Stampatore<select id="pp">${S.product.printProviders.map(p => html`<option value="${p.id}" ${p.id === S.product.printProviderId ? 'selected' : ''}>${p.name}</option>`)}</select></label>` : ''}
    <h3>Colori <button class="btn btn-ghost btn-sm" data-all="colors">Tutti</button></h3>
    <div class="chips">${allColors().map(c => html`<button class="chip" data-color="${c.color}" aria-pressed="${S.chosenColors.includes(c.color)}"><i style="background:${safeColor(c.hex)}"></i>${c.color}</button>`)}</div>
    <h3>Taglie e formati <button class="btn btn-ghost btn-sm" data-all="sizes">Tutti</button></h3>
    <div class="chips">${allSizes().map(z => {
      const v = (S.product.variants || []).find(x => x.size === z && x.cost != null);
      return html`<button class="chip" data-size="${z}" aria-pressed="${S.chosenSizes.includes(z)}">${z}${v ? html` <small class="muted">${money(variantCost(v))}</small>` : ''}</button>`;
    })}</div>
    <p class="muted">${combos().length} varianti in vendita${combos().length < total ? ` (${total - combos().length} combinazioni non esistono dal fornitore)` : ''}.
      ${costs.length ? `Costo di produzione: da ${money(Math.min(...costs))} a ${money(Math.max(...costs))}.` : S.product.provider === 'templates' ? '' : 'Il fornitore non comunica i costi: li inserisci nel passaggio successivo.'}</p>
    <div class="modal-foot" style="position:static"><button class="btn btn-ghost left" data-step="2">Indietro</button><button class="btn" data-step="4">Avanti</button></div>`);
  const pp = $('#pp', el);
  if (pp) pp.onchange = () => ctx.run(null, () => chooseProduct(S.product.catalogId, pp.value));
}

/* ───── 4. Prezzo, conti e controlli ───── */
async function runQuotes(force = true) {
  const provider = S.product?.provider;
  if (!provider || provider === 'templates' || isDemo) return;
  const v = combos()[0];
  if (!v) return;
  const zones = zonesOf(ctx.state.settings);
  if (!force && zones.every(z => S.quote[z.id])) return;
  await Promise.all(zones.map(async z => {
    const q = new URLSearchParams({ provider, country: homeCountry(z), variant: v.id, id: S.product.catalogId, printProvider: S.product.printProviderId ?? '' });
    try {
      const r = await ctx.api('pod/quote?' + q);
      S.quote[z.id] = r;
      if (r.ok && r.cost != null && (S.ship[z.id] === undefined || force)) S.ship[z.id] = String(round2(toEur(r.cost, r.currency, ctx.state.settings)));
    } catch (e) { S.quote[z.id] = { ok: false, reason: e.message }; }
  }));
  if (S.step === 4 && root?.isConnected) draw();
}

function financeRows() {
  const settings = ctx.state.settings, cost = unitCost(), price = +S.form.price || 0;
  return zonesOf(settings).map(z => {
    const country = homeCountry(z), blocked = S.quote[z.id]?.ok === false;
    const shipPaid = +S.ship[z.id] || 0, shipCharged = chargedShipping(price, settings, country) ?? 0;
    const m = cost != null && price ? margin({ price, cost, shipPaid, shipCharged, country }, settings) : null;
    return { z, blocked, q: S.quote[z.id], shipPaid, shipCharged, m, country };
  });
}

function stepPublish(el) {
  const f = S.form, settings = ctx.state.settings, F = fin(settings);
  const input = (label, key, attrs, hint = '') => html`<label class="field">${label}<input data-f="${key}" value="${f[key]}" ${attrs === 'num' ? html`type="number" step="0.01" min="0"` : ''}>${hint ? html`<small class="muted">${hint}</small>` : ''}</label>`;
  const known = combos().map(variantCost).filter(c => c != null);
  const auto = known.length ? round2(Math.max(...known)) : null;
  mount(el, html`
    ${input('Nome prodotto *', 'name')}
    <label class="field">Descrizione<textarea data-f="desc">${f.desc}</textarea></label>
    <div class="two">
      ${input('Prezzo di vendita (€, IVA inclusa) *', 'price', 'num')}
      <label class="field">Costo di produzione per pezzo (€)<input data-f="cost" type="number" step="0.01" min="0" value="${f.cost}" placeholder="${auto ?? ''}">
        <small class="muted">${auto != null ? `Dal listino del fornitore: ${money(auto)} (il più alto tra le varianti scelte). Scrivi un valore per cambiarlo.` : 'Il fornitore non comunica il costo: leggilo sul suo listino e scrivilo qui.'}</small></label>
      <label class="field">Categoria<input data-f="category" value="${f.category}"></label>
      <label class="field">Etichetta<select data-f="badge"><option value="">Nessuna</option><option ${f.badge === 'Novità' ? 'selected' : ''}>Novità</option></select></label>
    </div>
    <h3 style="margin-top:6px">Quanto resta per ogni zona di vendita</h3>
    <div id="finance"></div>
    <div class="row"><button class="btn btn-ghost btn-sm" data-act="suggest">Imposta il prezzo per il margine obiettivo (${F.targetMargin}%)</button>
      ${S.product.provider !== 'templates' && !isDemo ? html`<button class="btn btn-ghost btn-sm" data-act="quote">Ricalcola le spedizioni del fornitore</button>` : ''}</div>
    <p class="muted" style="margin-top:6px">Stime: dal prezzo si tolgono IVA ${F.vatRate}%, commissione carta ${F.feePct}% + ${F.feeFixed.toFixed(2)} €, costo di produzione e spedizione del fornitore. Puoi cambiare le percentuali in Aspetto e contenuti → Conti e spedizioni.</p>
    <label class="check"><input type="checkbox" data-f="featured" ${f.featured ? 'checked' : ''}> In evidenza in homepage</label>
    <label class="check"><input type="checkbox" data-f="hidden" ${f.hidden ? 'checked' : ''}> Nascosto nel negozio (resta nel catalogo)</label>
    <h3 style="margin-top:14px">Foto prodotto <small class="muted">la prima è la copertina</small></h3>
    <div class="photos" id="photoList"></div>
    <div class="row">
      <button class="btn btn-ghost btn-sm" data-act="snapshot">Genera foto dal 3D (fronte, 3/4, retro)</button>
      ${S.product.provider === 'printful' ? html`<button class="btn btn-ghost btn-sm" data-act="mockup">Mockup fotografico Printful</button>` : ''}
      <label class="btn btn-ghost btn-sm">Carica foto<input type="file" id="photoFile" accept="image/*" multiple hidden></label>
    </div>
    <h3 style="margin-top:14px">Controlli prima di vendere</h3>
    <ul class="checklist" id="checks"></ul>
    <div class="modal-foot" style="position:static">
      <button class="btn btn-ghost left" data-step="3">Indietro</button>
      <button class="btn btn-ghost" data-act="draft">${S.isDraft ? 'Salva bozza' : 'Ritira in bozza'}</button>
      <button class="btn" data-act="publish" id="publishBtn">${S.isDraft ? 'Pubblica' : 'Aggiorna nel negozio'}</button>
    </div>`);

  const photos = () => {
    mount($('#photoList', el), S.photos.map((p, i) => html`<div class="photo"><div class="media"><img data-media="${p}" alt=""></div><div class="tools">
      <button data-pleft="${i}" aria-label="Sposta a sinistra">←</button><button data-unphoto="${i}" aria-label="Rimuovi">✕</button></div></div>`));
    hydrate(ctx.db, el);
  };
  const status = () => {
    const rows = financeRows();
    mount($('#finance', el), html`<table class="table finance"><thead><tr><th>Zona</th><th>Incassi</th><th>Costo</th><th>Spediz. fornitore</th><th>Commissioni+IVA</th><th>Resta</th></tr></thead><tbody>
      ${rows.map(r => html`<tr class="${r.blocked ? 'off' : ''}"><td><b>${r.z.name}</b><br><small class="muted">${r.blocked ? 'non spedibile' : r.q?.ok === true ? 'spedizione verificata' : r.q?.ok === null ? 'non verificabile' : ''}</small></td>
        <td>${money(r.m?.gross ?? ((+f.price || 0) + r.shipCharged))}<br><small class="muted">di cui spedizione ${money(r.shipCharged)}</small></td>
        <td>${unitCost() == null ? '—' : money(unitCost())}</td>
        <td>${r.blocked ? '—' : html`<input class="input mini" type="number" step="0.01" min="0" data-ship="${r.z.id}" value="${S.ship[r.z.id] ?? ''}" aria-label="Spedizione fornitore ${r.z.name}">`}</td>
        <td>${r.m ? money(r.m.fee + r.m.vat) : '—'}</td>
        <td>${r.blocked ? '—' : r.m ? html`<b class="${r.m.profit <= 0 ? 'neg' : r.m.margin < 15 ? 'low' : 'pos'}">${money(r.m.profit)}</b><br><small class="muted">${r.m.margin}% del netto</small>` : '—'}</td></tr>`)}</tbody></table>`);
    const list = issues();
    mount($('#checks', el), list.length ? list.map(i => html`<li class="${i.level === 'block' ? 'bad' : 'warn'}">${i.text}</li>`) : html`<li class="ok">Tutto in ordine: il prodotto si può spedire e il margine è positivo.</li>`);
    const btn = $('#publishBtn', el), stop = blocking(list);
    btn.disabled = stop.length > 0; btn.title = stop.length ? 'Risolvi i punti in rosso per pubblicare' : '';
  };
  $$('[data-f]', el).forEach(i => i.oninput = () => { f[i.dataset.f] = i.type === 'checkbox' ? i.checked : i.value; status(); });
  el.addEventListener('input', e => { const z = e.target.dataset.ship; if (z) { S.ship[z] = e.target.value; status(); } });
  $('#photoFile', el).onchange = async e => {
    for (const file of e.target.files) await ctx.run(null, async () => { S.photos.push((await saveImage(ctx.db, file)).ref); });
    draw();
  };
  photos(); status();
}

function suggest() {
  const settings = ctx.state.settings;
  const cost = unitCost();
  if (cost == null) return toast('Indica prima il costo di produzione', 'error');
  const open = financeRows().filter(r => !r.blocked);
  const prices = open.map(r => suggestPrice({ cost, shipPaid: r.shipPaid, shipCharged: r.shipCharged, country: r.country }, settings)).filter(Boolean);
  if (!prices.length) return toast('Non riesco a calcolare il prezzo', 'error');
  // si copre la zona più cara, così non si vende in perdita da nessuna parte
  S.form.price = String(Math.max(...prices));
  draw();
}

/* ───── Foto, mockup, salvataggio ───── */
async function snapshot() {
  if (!viewer) throw new Error('L\'anteprima 3D non è disponibile: carica le foto a mano.');
  await update3d();
  const shots = viewer.snapshots(1200, 1500);
  for (const c of shots) S.photos.push((await saveImage(ctx.db, c)).ref);
}

async function printFiles() {
  for (const a of filledAreas()) {
    if (S.printed[a.id]) continue;
    S.printed[a.id] = await savePrintFile(ctx.db, await printBlob(a.id));
  }
  return S.printed;
}

async function providerMockup() {
  const files = await printFiles();
  const variant = combos()[0];
  const { task } = await ctx.api('pod/mockup', { productId: S.product.catalogId, variantIds: [variant.id], files: Object.entries(files).map(([placement, f]) => ({ placement, fileId: f.id })) });
  toast('Printful sta preparando il mockup…');
  for (let i = 0; i < 20; i++) {
    await new Promise(r => setTimeout(r, 3000));
    const res = await ctx.api('pod/mockup?task=' + encodeURIComponent(task));
    if (res.status === 'done') { for (const img of res.images) S.photos.push((await saveImage(ctx.db, img)).ref); return; }
  }
  throw new Error('Il mockup sta impiegando troppo: riprova.');
}

async function save(publish) {
  const f = S.form, p = S.product;
  if (!f.name.trim()) throw new Error('Scrivi il nome.');
  if (publish) {
    const stop = blocking(issues());
    if (stop.length) throw new Error(stop[0].text);
  }
  S.id ||= uid();
  if (!S.photos.length) await snapshot();

  // colori: il negozio li distingue dal codice, quindi due colori non possono averne uno identico
  const used = new Set(), hexOf = new Map();
  for (const c of allColors().filter(c => S.chosenColors.includes(c.color))) {
    let n = parseInt(safeColor(c.hex).slice(1), 16) || 0;
    let hex = '#' + n.toString(16).padStart(6, '0');
    while (used.has(hex)) hex = '#' + (++n).toString(16).padStart(6, '0');
    used.add(hex); hexOf.set(c.color, hex);
  }
  // immagini originali (per riaprire la bozza) e anteprime dei design per il 3D del negozio
  for (const l of allLayers()) if (!l.src) l.src = await savePrintFile(ctx.db, l.file);
  const designs = {};
  for (const a of filledAreas()) designs[a.id] = (await saveImage(ctx.db, compose(a.id, 1000))).ref;
  const firstArea = filledAreas()[0];

  const state = {
    provider: S.provider, product: p, placement: S.placement, chosenColors: S.chosenColors, chosenSizes: S.chosenSizes, form: S.form, ship: S.ship, quote: S.quote,
    layers: Object.fromEntries(Object.entries(S.layers).map(([k, v]) => [k, v.map(l => ({ id: l.id, name: l.name, src: l.src, crop: l.crop, t: l.t }))])),
  };
  const previous = [...ctx.state.products, ...ctx.state.drafts].find(x => x.id === S.id) || {};
  const data = {
    ...previous,
    name: f.name.trim(), desc: f.desc, price: +f.price || 0, category: f.category.trim(), badge: f.badge || null, featured: !!f.featured, hidden: !!f.hidden,
    colors: [...hexOf.values()], colorNames: Object.fromEntries([...hexOf].map(([name, hex]) => [hex, name])),
    sizes: allSizes().filter(s => S.chosenSizes.includes(s)),
    images: S.photos, image: await thumbFor(ctx.db, S.photos[0]), designs, design: designs[firstArea.id],
    mockup: { type: mockType(), color: [...hexOf.values()][0] || '#f4f4f2' },
    podProvider: p.provider === 'templates' ? null : p.provider,
    createdAt: previous.createdAt || new Date().toISOString(),
  };
  delete data.id; delete data.kind; delete data.studio;

  const privateState = { state: JSON.stringify(state), source: null };
  if (publish) {
    const files = await printFiles();
    const spec = buildSpec(hexOf);
    spec.placements = Object.fromEntries(Object.entries(files).map(([k, v]) => [k, { fileId: v.id, fileToken: v.token }]));
    await ctx.db.set('podspecs', S.id, spec);
    await ctx.db.set('private', 'studio_' + S.id, privateState);
    await ctx.db.set('products', S.id, { ...data, studio: true });
    await ctx.db.remove('drafts', S.id);
  } else {
    await ctx.db.set('private', 'studio_' + S.id, privateState);
    await ctx.db.set('drafts', S.id, { ...data, studio: true, kind: 'product' });
    await ctx.db.remove('products', S.id);
  }
  S.isDraft = !publish;
}

async function restore() {
  const { item, isDraft } = pending; pending = null;
  await ctx.run(null, async () => {
    const st = await ctx.db.get('private', 'studio_' + item.id);
    if (!st) throw new Error('Dati dello studio non trovati per questo prodotto.');
    const saved = JSON.parse(st.state);
    S = { ...blank(), ...saved, id: item.id, isDraft, step: 2, photos: item.images || [], layers: {}, printed: {}, ship: saved.ship || {}, quote: saved.quote || {} };
    S.form = { ...blank().form, ...saved.form, name: item.name, desc: item.desc || '', price: item.price || '', category: item.category, badge: item.badge || '', featured: !!item.featured, hidden: !!item.hidden };
    // formato precedente: un solo design
    const legacy = saved.t && st.source ? { [saved.placement || 'front']: [{ id: uid(), name: 'Design', src: st.source, crop: null, t: { ...blankT(), ...saved.t } }] } : null;
    for (const [area, list] of Object.entries(saved.layers || legacy || {})) {
      S.layers[area] = [];
      for (const l of list) {
        const blob = await loadPrintBlob(ctx.db, l.src.id);
        if (!blob) throw new Error('Un design originale non è stato trovato: ricaricalo.');
        S.layers[area].push({ ...l, t: { ...blankT(), ...l.t }, file: blob, img: await loadImage(await readFile(blob)) });
      }
    }
    S.health = await health();
    S.active = layersOf(S.placement)[0]?.id || null;
    draw();
  });
}

export function render(el, context, actions) {
  root = el; ctx = context;
  actions.innerHTML = String(html`<button class="btn btn-ghost btn-sm" id="restart">Ricomincia</button>`);
  actions.onclick = () => { if (confirm('Ricominciare da capo? Le modifiche non salvate si perdono.')) { S = blank(); draw(); health().then(h => { S.health = h; if (S.step === 1) draw(); }); } };
  viewer = null;
  health().then(h => { S.health = h; if (!isDemo && S.step === 1 && root?.isConnected && !pending) draw(); });
  if (pending) restore(); else draw();
}

function onClick(e) {
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  const toggle = (list, v) => list.includes(v) ? list.filter(x => x !== v) : [...list, v];
  if (d.step) go(+d.step);
  else if (d.provider) { S.provider = d.provider; filter = ''; draw(); }
  else if (d.product) ctx.run(b, () => chooseProduct(d.product));
  else if (d.placement) { S.placement = d.placement; S.active = layersOf(d.placement)[0]?.id || null; draw(); showSide(d.placement); }
  else if (d.layer) { S.active = d.layer; draw(); }
  else if (d.lmove) { const list = layersOf(S.placement), i = list.findIndex(x => x.id === d.id), j = i + (d.lmove === 'up' ? 1 : -1); if (j >= 0 && j < list.length) { [list[i], list[j]] = [list[j], list[i]]; changed(); draw(); } }
  else if (d.ldup) { const list = layersOf(S.placement), l = list.find(x => x.id === d.ldup); const copy = { ...l, id: uid(), name: l.name + ' copia', t: { ...l.t, x: Math.min(.9, l.t.x + .05), y: Math.min(.9, l.t.y + .05) }, cache: null }; list.push(copy); S.active = copy.id; changed(); draw(); }
  else if (d.ldel) { S.layers[S.placement] = layersOf(S.placement).filter(x => x.id !== d.ldel); if (S.active === d.ldel) S.active = null; changed(); draw(); }
  else if (d.tool) tool(d.tool);
  else if (d.view) viewer?.view(d.view);
  else if (d.preview) { S.color = d.preview; paintBoard(); update3d(); }
  else if (d.color) { S.chosenColors = toggle(S.chosenColors, d.color); S.color = d.color; S.form.cost = ''; draw(); }
  else if (d.size) { S.chosenSizes = toggle(S.chosenSizes, d.size); draw(); }
  else if (d.all) { if (d.all === 'colors') S.chosenColors = allColors().map(c => c.color); else S.chosenSizes = allSizes(); draw(); }
  else if (d.unphoto) { S.photos.splice(+d.unphoto, 1); draw(); }
  else if (d.pleft) { const i = +d.pleft; if (i > 0) { [S.photos[i - 1], S.photos[i]] = [S.photos[i], S.photos[i - 1]]; draw(); } }
  else if (d.act === 'suggest') suggest();
  else if (d.act === 'quote') ctx.run(b, () => runQuotes(true), 'Spedizioni aggiornate');
  else if (d.act === 'snapshot') ctx.run(b, snapshot, 'Foto aggiunte').then(draw);
  else if (d.act === 'mockup') ctx.run(b, providerMockup, 'Mockup aggiunti').then(draw);
  else if (d.act === 'draft') ctx.run(b, () => save(false), 'Bozza salvata nel Catalogo').then(draw);
  else if (d.act === 'publish') ctx.run(b, () => save(true), isDemo ? 'Pubblicato nel negozio demo' : 'Pubblicato nel negozio').then(ok => {
    if (ok) { S = blank(); ctx.go('#catalogo'); }
  });
}