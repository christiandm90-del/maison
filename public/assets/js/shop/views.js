// Le pagine del negozio.
import { html, mount, money, icon, titleHtml, safeColor, toast, $, $$ } from '../core/util.js';
import { available, soldOut } from '../core/pricing.js';
import { resolveImage, loadImage } from '../core/media.js';
import { createViewer } from '../core/product3d.js';
import { on } from '../core/data.js';
import { silhouette } from '../core/silhouettes.js';
import { isWished, wishKey, wishList, seen, recentList } from './wishlist.js';

/** Impostazioni di interfaccia che le schede devono conoscere (le imposta main.js). */
export const ui = { wish: true };

const media = (src, alt, item) => html`<div class="media loading">${src ? html`<img data-media="${src}" alt="${alt}" loading="lazy">`
  : html`<span class="noimg">${item?.mockup?.type ? html`<span class="sil-wrap">${silhouette(item.mockup.type, item.mockup.color || item.colors?.[0], alt)}</span>` : icon('image', 32)}</span>`}</div>`;

const heart = (type, id, cls = 'heart') => html`<button type="button" class="${cls}" data-wish="${wishKey(type, id)}" aria-pressed="${isWished(wishKey(type, id))}" aria-label="Salva nei preferiti">${icon('heart', 20)}</button>`;

const price = item => html`<span class="price">${item.originalPrice > item.price ? html`<s>${money(item.originalPrice)}</s>` : ''}${money(item.price)}</span>`;

export function card(item, type) {
  const name = item.name || item.title;
  const off = item.originalPrice > item.price ? Math.round((1 - item.price / item.originalPrice) * 100) : 0;
  const meta = type === 'art' ? [item.technique, item.dimensions].filter(Boolean).join(' · ') : item.category;
  return html`<div class="cardw reveal">
    <a class="card" href="#/${type === 'art' ? 'a' : 'p'}/${encodeURIComponent(item.id)}">
      <div style="position:relative">
        <div class="card-tags">
          ${soldOut(item) ? html`<span class="tag">Esaurito</span>` : ''}
          ${off ? html`<span class="tag accent">−${off}%</span>` : ''}
          ${item.badge ? html`<span class="tag">${item.badge}</span>` : ''}
          ${item.limitedEdition ? html`<span class="tag">Edizione limitata</span>` : ''}
        </div>
        ${media(item.image, name, item)}
      </div>
      <div class="card-body"><div><div class="card-name">${name}</div><div class="card-meta">${meta}</div></div>${price(item)}</div>
    </a>
    ${ui.wish ? heart(type, item.id) : ''}
  </div>`;
}

const skeletons = n => Array.from({ length: n }, () => html`<div class="sk sk-card"></div>`);
const grid = (items, type, loaded, emptyText) => html`<div class="grid">${!loaded ? skeletons(4) : items.length ? items.map(i => card(i, type)) : html`<p class="empty">${emptyText}</p>`}</div>`;

const byOrder = (a, b) => (a.order ?? 1e9) - (b.order ?? 1e9) || String(b.createdAt || '').localeCompare(String(a.createdAt || ''));

export const categoriesOf = products => [...new Set(products.map(p => p.category).filter(Boolean))];

export function home(el, app) {
  const { settings: s, products, art, loaded } = app.state;
  const featured = products.filter(p => p.featured).sort(byOrder);
  const showArt = s.artSectionEnabled !== false;
  const heroImg = on(s, 'heroImage') ? s.heroImage || art[0]?.image || featured[0]?.image : null;
  const trust = on(s, 'trust') ? (s.trustItems || []).filter(t => t.title) : [];
  const cats = categoriesOf(products);
  mount(el, html`<div class="container">
    <section class="hero ${heroImg ? '' : 'hero--text'}">
      <div>
        ${s.heroEyebrow && on(s, 'heroEyebrow') ? html`<p class="hero-eyebrow">${s.heroEyebrow}</p>` : ''}
        <h1>${titleHtml(s.heroTitle)}</h1>
        ${s.heroSub ? html`<p class="hero-sub">${s.heroSub}</p>` : ''}
        <div class="hero-actions">
          <a class="btn" href="#/shop">${s.heroBtnText || 'Scopri la collezione'} ${icon('arrow', 18)}</a>
          ${showArt && on(s, 'heroArtButton') ? html`<a class="btn btn-ghost" href="#/art">Le opere</a>` : ''}
        </div>
        ${(s.heroStats || []).length && on(s, 'heroStats') ? html`<div class="hero-stats">${s.heroStats.map(x => html`<div><b>${x.number}</b><span>${x.label}</span></div>`)}</div>` : ''}
      </div>
      ${heroImg ? html`<div class="hero-art" id="heroArt">${media(heroImg, '')}</div>` : ''}
    </section>
    ${trust.length ? html`<div class="trust">${trust.map(t => html`<div><b>${t.title}</b><span>${t.subtitle}</span></div>`)}</div>` : ''}
    ${showArt && on(s, 'artHome') && (art.length || !loaded.art) ? html`<section class="section">
      <div class="section-head"><h2>Le <em>opere</em></h2><a class="link" href="#/art">Tutte le opere ${icon('arrow', 16)}</a></div>
      ${grid([...art].sort(byOrder).slice(0, 4), 'art', loaded.art, '')}
    </section>` : ''}
    ${on(s, 'featured') ? html`<section class="section">
      <div class="section-head"><h2>In <em>evidenza</em></h2><a class="link" href="#/shop">Tutta la collezione ${icon('arrow', 16)}</a></div>
      ${grid(featured.slice(0, 8), 'product', loaded.products, 'La collezione è in preparazione.')}
    </section>` : ''}
    ${on(s, 'categories') && cats.length > 1 ? html`<section class="section"><div class="cats">${cats.slice(0, 4).map(c => html`
      <a class="cat reveal" href="#/shop/${encodeURIComponent(c)}">${media(products.find(p => p.category === c && p.image)?.image, '')}<b>${c}</b></a>`)}</div></section>` : ''}
  </div>`);

  const art3d = $('#heroArt', el);
  if (art3d) art3d.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const r = art3d.getBoundingClientRect();
    art3d.style.transform = `perspective(900px) rotateY(${((e.clientX - r.left) / r.width - .5) * 8}deg) rotateX(${-((e.clientY - r.top) / r.height - .5) * 8}deg)`;
  });
  if (art3d) art3d.addEventListener('pointerleave', () => { art3d.style.transform = ''; });
}

let sort = '';
const filt = { avail: false, min: '', max: '' };
const filtersActive = () => filt.avail || filt.min !== '' || filt.max !== '';
export function shop(el, app, filter = 'Tutti') {
  const { products, loaded } = app.state;
  const filters = ['Tutti', ...categoriesOf(products)];
  if (products.some(p => p.badge === 'Novità')) filters.push('Novità');
  if (products.some(p => p.sale)) filters.push('Saldi');
  const lo = filt.min === '' ? -Infinity : Number(filt.min), hi = filt.max === '' ? Infinity : Number(filt.max);
  const items = products.filter(p => filter === 'Tutti' || (filter === 'Saldi' ? p.sale : filter === 'Novità' ? p.badge === 'Novità' : p.category === filter))
    .filter(p => (!filt.avail || !soldOut(p)) && p.price >= lo && p.price <= hi).sort(byOrder);
  if (sort === 'asc') items.sort((a, b) => a.price - b.price);
  if (sort === 'desc') items.sort((a, b) => b.price - a.price);
  if (sort === 'name') items.sort((a, b) => a.name.localeCompare(b.name));
  if (sort === 'new') items.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  const showFilters = on(app.state.settings, 'priceFilter');
  mount(el, html`<div class="container section">
    <div class="section-head"><h1>${filter === 'Tutti' ? 'La collezione' : filter}</h1><span class="muted">${loaded.products ? items.length + (items.length === 1 ? ' articolo' : ' articoli') : ''}</span></div>
    ${on(app.state.settings, 'sortBar') ? html`<div class="toolbar">
      ${filters.map(f => html`<a class="chip" href="#/shop/${encodeURIComponent(f)}" aria-pressed="${f === filter}">${f}</a>`)}
      <select id="sort" aria-label="Ordina">
        ${[['', 'In evidenza'], ['new', 'Novità'], ['asc', 'Prezzo crescente'], ['desc', 'Prezzo decrescente'], ['name', 'Nome A–Z']].map(([v, l]) => html`<option value="${v}" ${v === sort ? 'selected' : ''}>${l}</option>`)}
      </select>
    </div>` : ''}
    ${showFilters ? html`<div class="filterbar">
      <label class="check"><input type="checkbox" id="fAvail" ${filt.avail ? 'checked' : ''}> Solo disponibili</label>
      <label class="range">Da <input type="number" id="fMin" min="0" inputmode="decimal" placeholder="€" value="${filt.min}" aria-label="Prezzo minimo"></label>
      <label class="range">a <input type="number" id="fMax" min="0" inputmode="decimal" placeholder="€" value="${filt.max}" aria-label="Prezzo massimo"></label>
      ${filtersActive() ? html`<button class="link" id="fReset">Azzera filtri</button>` : ''}
    </div>` : ''}
    ${grid(items, 'product', loaded.products, filtersActive() ? 'Nessun articolo con questi filtri.' : 'Nessun articolo in questa selezione.')}
  </div>`);
  const redraw = () => { shop(el, app, filter); app.afterRender(el); };
  if ($('#sort', el)) $('#sort', el).onchange = e => { sort = e.target.value; redraw(); };
  if ($('#fAvail', el)) $('#fAvail', el).onchange = e => { filt.avail = e.target.checked; redraw(); };
  for (const [id, key] of [['#fMin', 'min'], ['#fMax', 'max']]) if ($(id, el)) $(id, el).onchange = e => { filt[key] = e.target.value; redraw(); };
  if ($('#fReset', el)) $('#fReset', el).onclick = () => { Object.assign(filt, { avail: false, min: '', max: '' }); redraw(); };
}

export function wishlist(el, app) {
  const { products, art, loaded } = app.state;
  const items = wishList().map(k => { const [t, ...r] = k.split(':'); const id = r.join(':'); const item = (t === 'art' ? art : products).find(x => x.id === id); return item ? [item, t] : null; }).filter(Boolean);
  const ready = loaded.products && loaded.art;
  mount(el, html`<div class="container section">
    <div class="section-head"><h1>I tuoi <em>preferiti</em></h1><span class="muted">${ready ? items.length + (items.length === 1 ? ' articolo' : ' articoli') : ''}</span></div>
    <div class="grid">${!ready ? skeletons(4) : items.length ? items.map(([i, t]) => card(i, t)) : html`<div class="empty-state"><p class="empty">Non hai ancora salvato nulla.</p><a class="btn" href="#/shop">Sfoglia la collezione</a></div>`}</div>
  </div>`);
}

export function gallery(el, app) {
  const { art, loaded } = app.state;
  mount(el, html`<div class="container section">
    <div class="section-head"><h1>La <em>galleria</em></h1></div>
    ${grid([...art].sort(byOrder), 'art', loaded.art, 'Nessuna opera pubblicata al momento.')}
  </div>`);
}

export function detail(el, app, type, id) {
  const { settings: s, loaded } = app.state;
  const list = type === 'art' ? app.state.art : app.state.products;
  const item = list.find(x => x.id === id);
  if (!item) {
    const ready = type === 'art' ? loaded.art : loaded.products;
    return mount(el, ready ? html`<div class="container done"><h1>Non disponibile</h1><a class="btn" href="#/shop">Torna alla collezione</a></div>`
      : html`<div class="container pdp"><div class="sk stage"></div><div><div class="sk" style="height:60px;margin-bottom:16px"></div><div class="sk" style="height:200px"></div></div></div>`);
  }
  const name = item.name || item.title;
  const images = item.images?.length ? item.images : item.image ? [item.image] : [];
  const has3d = on(s, 'viewer3d') && !!item.mockup?.type;
  document.title = (item.seoTitle || `${name} · ${s.storeName || ''}`).slice(0, 70);
  document.querySelector('meta[name=description]')?.setAttribute('content', (item.seoDesc || item.desc || '').slice(0, 160));
  const sizes = item.sizes || [];
  const colors = item.colors || [];
  const choice = { size: sizes.length === 1 ? sizes[0] : null, color: colors[0] || item.mockup?.color || null };
  const out = soldOut(item);
  const specs = [['Materiale', item.material], ['Tecnica', item.technique], ['Dimensioni', item.dimensions], ['Anno', item.year], ['Edizione', item.limitedEdition && 'Limitata'], ['Codice', item.sku]].filter(([, v]) => v);
  const related = list.filter(x => x.id !== id && (type === 'art' || x.category === item.category)).slice(0, 4);
  const me = wishKey(type, id);
  const recent = on(s, 'recent') ? recentList().filter(k => k !== me).map(k => { const [t, ...r] = k.split(':'); const x = (t === 'art' ? app.state.art : app.state.products).find(y => y.id === r.join(':')); return x ? [x, t] : null; }).filter(Boolean).slice(0, 4) : [];
  if (!app.silent) seen(me);

  mount(el, html`<div class="container">
    <div class="pdp">
      <div>
        <div class="stage" id="stage"></div>
        ${images.length + has3d > 1 ? html`<div class="thumbs">
          ${images.map((src, i) => html`<button class="thumb" data-img="${i}" aria-pressed="${i === 0}" aria-label="Foto ${i + 1}">${media(src, '')}</button>`)}
          ${has3d ? html`<button class="thumb" data-img="3d" aria-pressed="false">${icon('cube', 24)}<small>3D</small></button>` : ''}
        </div>` : ''}
      </div>
      <div class="buy">
        <nav class="crumbs"><a href="#/">Home</a> / <a href="#/${type === 'art' ? 'art' : 'shop'}">${type === 'art' ? 'Galleria' : 'Collezione'}</a></nav>
        <h1>${name}</h1>
        ${price(item)}
        <p class="desc">${item.desc}</p>
        ${colors.length ? html`<div class="opt"><div class="opt-label"><span>Colore: <b id="colorName">${item.colorNames?.[choice.color] || ''}</b></span></div><div class="opt-values">
          ${colors.map((c, i) => html`<button class="swatch" data-color="${c}" style="background:${safeColor(c)}" aria-pressed="${i === 0}" aria-label="${item.colorNames?.[c] || 'Colore ' + (i + 1)}"></button>`)}</div></div>` : ''}
        ${sizes.length ? html`<div class="opt"><div class="opt-label"><span>Taglia</span>${on(s, 'sizeGuide') ? html`<button class="link" id="guide">Guida alle taglie</button>` : ''}</div><div class="opt-values" id="sizes">
          ${sizes.map(z => html`<button class="size" data-size="${z}" aria-pressed="${z === choice.size}" ${available(item, z) === 0 ? 'disabled' : ''}>${z}</button>`)}</div></div>` : ''}
        <button class="btn btn-block" id="addBtn" ${out ? 'disabled' : ''}>${out ? 'Esaurito' : 'Aggiungi al carrello'}</button>
        ${ui.wish || on(s, 'share') ? html`<div class="pdp-tools">
          ${ui.wish ? html`<button type="button" class="tool" data-wish="${me}" aria-pressed="${isWished(me)}">${icon('heart', 18)}<span class="on-off"></span></button>` : ''}
          ${on(s, 'share') ? html`<button type="button" class="tool" id="shareBtn">${icon('share', 18)} Condividi</button>` : ''}
        </div>` : ''}
        ${on(s, 'stockCount') && Number.isFinite(available(item)) && !out && available(item) <= 3 ? html`<p class="fine">Disponibili: ${available(item)}</p>` : ''}
        ${on(s, 'specs') ? html`<dl class="specs">${specs.map(([k, v]) => html`<div><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>` : ''}
        ${[['Spedizioni e resi', on(s, 'infoShipping') && s.shippingInfo], ['Cura del prodotto', type !== 'art' && on(s, 'infoCare') && s.careInfo], ['Assistenza', on(s, 'infoSupport') && s.supportInfo]].filter(([, v]) => v)
          .map(([k, v]) => html`<details><summary>${k}</summary><p>${v}</p></details>`)}
      </div>
    </div>
    ${related.length && on(s, 'related') ? html`<section class="section"><div class="section-head"><h2>Ti potrebbe <em>piacere</em></h2></div><div class="grid">${related.map(x => card(x, type))}</div></section>` : ''}
    ${recent.length ? html`<section class="section"><div class="section-head"><h2>Visti di <em>recente</em></h2></div><div class="grid">${recent.map(([x, t]) => card(x, t))}</div></section>` : ''}
    <div class="sticky-buy" id="stickyBuy"><div><b>${name}</b><br>${money(item.price)}</div><button class="btn" ${out ? 'disabled' : ''}>Aggiungi</button></div>
  </div>`);

  const stage = $('#stage', el);
  let viewer = null, shown = 0;
  async function show(which) {
    shown = which;
    viewer?.dispose(); viewer = null;
    $$('[data-img]', el).forEach(b => b.setAttribute('aria-pressed', b.dataset.img === String(which)));
    if (which === '3d') {
      mount(stage, html`<div class="viewer"><div class="sk" style="height:100%"></div></div>`);
      const box = stage.firstElementChild;
      try {
        const refs = item.designs && Object.keys(item.designs).length ? item.designs : { front: item.design || images[0] };
        const designs = {};
        for (const [area, ref] of Object.entries(refs)) designs[area] = await loadImage(await resolveImage(app.db, ref));
        const v = await createViewer(box, { type: item.mockup.type, color: safeColor(choice.color || item.mockup.color), designs });
        if (shown !== '3d' || !box.isConnected) v.dispose(); else viewer = v;
      } catch { mount(box, html`<p class="viewer-msg">L’anteprima 3D non è disponibile su questo dispositivo.</p>`); }
    } else {
      mount(stage, media(images[which], name, item));
      app.afterRender(stage);
      const box = stage.firstElementChild;
      box.onclick = () => box.classList.toggle('zoom');
      box.onpointermove = e => { const r = box.getBoundingClientRect(); const img = $('img', box); if (img) img.style.transformOrigin = `${(e.clientX - r.left) / r.width * 100}% ${(e.clientY - r.top) / r.height * 100}%`; };
      box.onpointerleave = () => box.classList.remove('zoom');
    }
  }
  show(images.length ? 0 : has3d ? '3d' : 0);

  function addToCart(origin) {
    if (sizes.length && !choice.size) {
      const box = $('#sizes', el);
      box.classList.remove('shake'); void box.offsetWidth; box.classList.add('shake');
      box.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return toast('Scegli una taglia', 'error');
    }
    if (app.cart.add(item, { type, size: choice.size, color: colors.length ? choice.color : null })) {
      app.flyToCart($('img', stage), origin);
      setTimeout(() => app.cart.open(), 550);
    }
  }

  el.onclick = e => {
    const t = e.target.closest('button');
    if (!t || !el.contains(t)) return;
    if (t.dataset.img !== undefined) show(t.dataset.img === '3d' ? '3d' : Number(t.dataset.img));
    else if (t.dataset.size) { choice.size = t.dataset.size; $$('[data-size]', el).forEach(b => b.setAttribute('aria-pressed', b === t)); }
    else if (t.dataset.color) {
      choice.color = t.dataset.color;
      $$('[data-color]', el).forEach(b => b.setAttribute('aria-pressed', b === t));
      $('#colorName', el).textContent = item.colorNames?.[choice.color] || '';
      if (viewer) viewer.update({ color: safeColor(choice.color) }); else if (has3d) show('3d');
    } else if (t.id === 'guide') $('#sizeGuide').showModal();
    else if (t.id === 'shareBtn') {
      const data = { title: name, text: item.desc || name, url: location.href };
      if (navigator.share) navigator.share(data).catch(() => {});
      else navigator.clipboard?.writeText(location.href).then(() => toast('Link copiato'), () => toast('Copia il link dalla barra del browser', 'error'));
    }
    else if (t.id === 'addBtn' || t.closest('#stickyBuy')) addToCart(t);
  };

  const sticky = $('#stickyBuy', el);
  new IntersectionObserver(([entry]) => sticky.classList.toggle('on', !entry.isIntersecting && entry.boundingClientRect.top < 0)).observe($('#addBtn', el));
}

const PAGES = { spedizioni: ['Spedizioni e resi', 'shippingInfo'], assistenza: ['Assistenza', 'supportInfo'], chi: ['Chi siamo', 'aboutInfo'], privacy: ['Privacy', 'privacyInfo'], condizioni: ['Condizioni di vendita', 'termsInfo'] };
export const infoPages = s => Object.entries(PAGES).filter(([, [, key]]) => s[key]).map(([slug, [label]]) => ({ slug, label }));

export function info(el, app, slug) {
  const [title, key] = PAGES[slug] || ['Pagina non trovata', ''];
  mount(el, html`<div class="container prose"><h1>${title}</h1><p>${app.state.settings[key] || 'Contenuto non ancora disponibile.'}</p></div>`);
}

export function done(el, app, ref) {
  mount(el, html`<div class="container done">
    <div class="ring">${icon('check', 40)}</div>
    <h1>Grazie!</h1>
    <p class="muted">Abbiamo ricevuto il tuo ordine${ref && ref !== 'stripe' ? html`: <b>${ref}</b>` : ''}.</p>
    <a class="btn" href="#/shop">Continua a esplorare</a>
  </div>`);
}