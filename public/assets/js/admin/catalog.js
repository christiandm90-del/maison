// Catalogo: prodotti, opere, bozze, ordine in homepage.
import { html, mount, money, icon, toast, uid, safeColor, $, $$ } from '../core/util.js';
import { saveImage, thumbFor, hydrate } from '../core/media.js';
import { MOCKUP_TYPES, MOCKUP_NAMES } from '../core/product3d.js';
import { checkProduct, blocking } from '../core/readiness.js';

let tab = 'products', query = '', status = '', picked = new Set();
const colOf = kind => kind === 'art' ? 'art' : 'products';
const problems = (ctx, item, kind) => checkProduct({ ...item, price: item.price }, ctx.state.specs?.[item.id] || null, { health: ctx.state.health, settings: ctx.state.settings, demo: !ctx.state.health });

export function render(el, ctx, actions) {
  const { products, art, drafts } = ctx.state;
  actions.innerHTML = String(html`<button class="btn btn-ghost  btn-sm" data-new="art">Nuova opera</button><button class="btn btn-ghost btn-sm" data-new="product">Nuovo prodotto</button><a class="btn btn-sm" href="#studio">Crea Print on Demand</a>`);
  actions.onclick = e => { const k = e.target.closest('[data-new]')?.dataset.new; if (k) editor(ctx, k); };

  const lists = { products, art, drafts };
  mount(el, html`<div>
    <div class="tabs">${[['products', 'Prodotti'], ['art', 'Opere'], ['drafts', 'Bozze'], ['order', 'Ordine in homepage']].map(([k, l]) => html`<button data-tab="${k}" aria-pressed="${k === tab}">${l}${lists[k] ? ` (${lists[k].length})` : ''}</button>`)}</div>
    <div id="body"></div>
  </div>`);
  const body = $('#body', el);

  const grid = () => {
    const items = (lists[tab] || []).filter(x => (x.name || x.title || '').toLowerCase().includes(query.toLowerCase()))
      .filter(x => !status || (status === 'hidden' ? x.hidden : status === 'visible' ? !x.hidden : blocking(problems(ctx, x)).length > 0));
    mount($('#grid', body), items.length ? items.map(x => {
      const bad = tab !== 'drafts' ? blocking(problems(ctx, x)) : [];
      return html`
      <div class="item ${x.hidden ? 'is-hidden' : ''}" data-id="${x.id}" tabindex="0" role="button" aria-label="Modifica ${x.name || x.title || ''}">
        <label class="pick" title="Seleziona"><input type="checkbox" data-pick="${x.id}" ${picked.has(x.id) ? 'checked' : ''} aria-label="Seleziona"></label>
        <div class="media">${x.image ? html`<img data-media="${x.image}" alt="">` : ''}</div>
        <div class="info"><div class="name">${x.name || x.title || 'Senza nome'}</div><div class="row"><span>${money(x.price)}</span>
          ${tab === 'drafts' ? html`<span class="pill warn">Bozza</span>` : ''}${x.hidden ? html`<span class="pill">Nascosto</span>` : ''}${x.studio || x.podProvider ? html`<span class="pill">PoD${x.podProvider ? ' · ' + x.podProvider : ''}</span>` : ''}${x.featured ? html`<span class="pill ok">Home</span>` : ''}
          ${bad.length ? html`<span class="pill bad" title="${bad.map(b => b.text).join(' · ')}">Non vendibile</span>` : ''}</div>
          ${tab !== 'drafts' ? html`<div class="quick"><button class="btn btn-ghost btn-sm" data-quick="toggle" data-id="${x.id}">${x.hidden ? 'Mostra nel negozio' : 'Nascondi'}</button><button class="btn btn-ghost btn-sm" data-quick="dup" data-id="${x.id}">Duplica</button></div>` : ''}</div>
      </div>`;
    }) : html`<p class="empty">Nessun elemento.</p>`);
    hydrate(ctx.db, body);
    bulk();
  };
  const bulk = () => {
    const bar = $('#bulk', body);
    if (!bar) return;
    bar.hidden = !picked.size;
    $('#bulkCount', bar).textContent = picked.size + (picked.size === 1 ? ' selezionato' : ' selezionati');
  };

  if (tab === 'order') reorder(body, ctx);
  else {
    mount(body, html`<div class="filters"><input class="input" id="q" type="search" placeholder="Cerca…" value="${query}" aria-label="Cerca">
      <select class="input" id="st" aria-label="Filtra">${[['', 'Tutti'], ['visible', 'Visibili nel negozio'], ['hidden', 'Nascosti'], ['problems', 'Con problemi']].map(([v, l]) => html`<option value="${v}" ${v === status ? 'selected' : ''}>${l}</option>`)}</select></div>
      <div class="bulkbar" id="bulk" hidden><b id="bulkCount"></b>
        ${tab !== 'drafts' ? html`<button class="btn btn-ghost btn-sm" data-bulk="show">Mostra</button><button class="btn btn-ghost btn-sm" data-bulk="hide">Nascondi</button>` : ''}
        <button class="btn btn-danger btn-sm" data-bulk="delete">Elimina</button><button class="btn btn-ghost btn-sm" data-bulk="clear">Annulla selezione</button></div>
      <div class="items" id="grid"></div>`);
    $('#q', body).oninput = e => { query = e.target.value; grid(); };
    $('#st', body).onchange = e => { status = e.target.value; grid(); };
    grid();
  }

  const run = (button, action, msg) => ctx.run(button, action, msg);
  el.onchange = e => { const id = e.target.dataset.pick; if (id) { e.target.checked ? picked.add(id) : picked.delete(id); bulk(); } };
  el.onclick = e => {
    const t = e.target.closest('[data-tab]');
    if (t) { tab = t.dataset.tab; query = ''; status = ''; picked.clear(); actions.replaceChildren(); return render(el, ctx, actions); }
    const bulkAct = e.target.closest('[data-bulk]')?.dataset.bulk;
    if (bulkAct) {
      const col = tab === 'drafts' ? 'drafts' : tab === 'art' ? 'art' : 'products';
      if (bulkAct === 'clear') { picked.clear(); return grid(); }
      if (bulkAct === 'delete' && !confirm(`Eliminare definitivamente ${picked.size} elementi?`)) return;
      return run(e.target, async () => {
        for (const id of picked) {
          if (bulkAct === 'delete') { await ctx.db.remove(col, id); await ctx.db.remove('podspecs', id); await ctx.db.remove('private', 'studio_' + id); }
          else await ctx.db.update(col, id, { hidden: bulkAct === 'hide' });
        }
        picked.clear();
      }, 'Fatto');
    }
    const quick = e.target.closest('[data-quick]');
    if (quick) {
      e.stopPropagation();
      const col = tab === 'art' ? 'art' : 'products', x = lists[tab].find(i => i.id === quick.dataset.id);
      if (quick.dataset.quick === 'toggle') return run(quick, () => ctx.db.update(col, x.id, { hidden: !x.hidden }), x.hidden ? 'Ora è visibile nel negozio' : 'Nascosto: non compare più nel negozio');
      return run(quick, async () => {
        const id = uid(), { id: _drop, ...copy } = x;
        const spec = ctx.state.specs?.[x.id];
        await ctx.db.set('drafts', id, { ...copy, name: copy.name ? copy.name + ' (copia)' : undefined, title: copy.title ? copy.title + ' (copia)' : undefined, hidden: false, kind: tab === 'art' ? 'art' : 'product' });
        if (spec) await ctx.db.set('podspecs', id, spec);
        const st = await ctx.db.get('private', 'studio_' + x.id);
        if (st) await ctx.db.set('private', 'studio_' + id, st);
      }, 'Copia salvata nelle bozze');
    }
    if (e.target.closest('.pick')) return;
    const card = e.target.closest('.item');
    if (!card) return;
    const x = lists[tab].find(i => i.id === card.dataset.id);
    const kind = tab === 'drafts' ? x.kind : tab === 'art' ? 'art' : 'product';
    if (x.studio) return import('./studio.js').then(m => { m.open(x, tab === 'drafts'); ctx.go('#studio'); });
    editor(ctx, kind, x, tab === 'drafts');
  };
}

function reorder(body, ctx) {
  let items = ctx.state.products.filter(p => p.featured).sort((a, b) => (a.order ?? 1e9) - (b.order ?? 1e9));
  let from = null;
  const draw = () => {
    mount(body, html`<p class="muted" style="margin-bottom:12px">Trascina le schede o usa le frecce. È l'ordine della sezione “In evidenza” in homepage.</p>
      <div class="items">${items.length ? items.map((p, i) => html`<div class="item" draggable="true" data-i="${i}">
        <div class="media">${p.image ? html`<img data-media="${p.image}" alt="">` : ''}</div>
        <div class="info"><div class="name">${i + 1}. ${p.name}</div><button class="icon-btn" data-move="-1" aria-label="Sposta prima">${icon('up')}</button><button class="icon-btn" data-move="1" aria-label="Sposta dopo">${icon('down')}</button></div></div>`) : html`<p class="empty">Nessun prodotto in evidenza.</p>`}</div>`);
    hydrate(ctx.db, body);
  };
  const move = async (a, b) => {
    if (b < 0 || b >= items.length || a === b) return;
    items.splice(b, 0, items.splice(a, 1)[0]);
    draw();
    await ctx.run(null, () => Promise.all(items.map((p, i) => ctx.db.update('products', p.id, { order: i }))), 'Ordine salvato');
  };
  body.onclick = e => { const b = e.target.closest('[data-move]'); if (b) { const i = +b.closest('[data-i]').dataset.i; move(i, i + +b.dataset.move); } };
  body.ondragstart = e => { from = +e.target.closest('[data-i]')?.dataset.i; };
  body.ondragover = e => e.preventDefault();
  body.ondrop = e => { e.preventDefault(); const to = e.target.closest('[data-i]'); if (to && from !== null) move(from, +to.dataset.i); from = null; };
  draw();
}

function editor(ctx, kind, original = null, isDraft = false) {
  const isArt = kind === 'art';
  const x = original || {};
  const id = x.id || uid();
  let images = [...(x.images?.length ? x.images : x.image ? [x.image] : [])];
  let colors = [...(x.colors || [])];
  const modal = $('#modal');
  const field = (label, name, value, attrs = '') => html`<label class="field">${label}<input name="${name}" value="${value ?? ''}" ${attrs === 'num' ? html`type="number" step="0.01" min="0"` : ''}></label>`;
  const categories = [...new Set([...(isArt ? ['Stampa', 'Poster', 'Quadro', 'Fotografia', 'Scultura'] : ['Donna', 'Uomo', 'Accessori']), ...(isArt ? ctx.state.art : ctx.state.products).map(i => i.category).filter(Boolean)])];
  const stockText = Object.entries(x.stockBySize || {}).map(([k, v]) => `${k}:${v}`).join(', ');

  mount(modal, html`
    <button class="icon-btn modal-x" data-act="close" aria-label="Chiudi">${icon('close')}</button>
    <h2>${original ? 'Modifica' : 'Nuovo'}: ${isArt ? 'opera' : 'prodotto'}</h2>
    <form id="ed">
      <div class="two">
        ${field(isArt ? 'Titolo *' : 'Nome *', 'name', x.name || x.title)}
        <label class="field">Categoria<input name="category" list="cats" value="${x.category || categories[0]}"><datalist id="cats">${categories.map(c => html`<option value="${c}">`)}</datalist></label>
        ${field('Prezzo (€) *', 'price', x.price, 'num')}
        ${field('Prezzo pieno, se in sconto', 'originalPrice', x.originalPrice, 'num')}
        ${isArt ? [field('Tecnica', 'technique', x.technique), field('Dimensioni', 'dimensions', x.dimensions), field('Anno', 'year', x.year)]
          : [field('Materiale', 'material', x.material), field('Codice (SKU)', 'sku', x.sku), field('Taglie, separate da virgola', 'sizes', (x.sizes || []).join(', '))]}
        ${field('Pezzi disponibili (vuoto = illimitati)', 'stock', x.stock)}
        ${!isArt ? field('Scorta per taglia (es. S:3, M:5)', 'stockBySize', stockText) : ''}
      </div>
      <label class="field">Descrizione<textarea name="desc">${x.desc || ''}</textarea></label>
      ${!isArt ? html`<div class="field">Colori<div class="row"><input type="color" id="picker" value="#222222" aria-label="Scegli colore"><button type="button" class="btn btn-ghost btn-sm" data-act="color">Aggiungi</button><div class="chips" id="colors" style="margin:0"></div></div></div>` : ''}
      <div class="field">Foto (la prima è la copertina)
        <label class="drop">${icon('upload')}<span>Trascina o scegli le immagini</span><input type="file" accept="image/*" multiple id="files"></label>
        <div class="photos" id="photos"></div>
      </div>
      <div class="two">
        <label class="field">Etichetta<select name="badge"><option value="">Nessuna</option><option ${x.badge === 'Novità' ? 'selected' : ''}>Novità</option></select></label>
        <label class="field">Anteprima 3D (usa la copertina come stampa)<select name="mockup"><option value="">No</option>${MOCKUP_TYPES.map(t => html`<option value="${t}" ${x.mockup?.type === t ? 'selected' : ''}>${MOCKUP_NAMES[t]}</option>`)}</select></label>
      </div>
      <label class="check"><input type="checkbox" name="featured" ${x.featured ? 'checked' : ''}> In evidenza in homepage</label>
      <label class="check"><input type="checkbox" name="hidden" ${x.hidden ? 'checked' : ''}> Nascosto nel negozio (resta nel catalogo)</label>
      <details class="seo"><summary>Ricerca su Google (facoltativo)</summary>
        ${field('Titolo per Google', 'seoTitle', x.seoTitle)}<label class="field">Descrizione per Google<textarea name="seoDesc" maxlength="160">${x.seoDesc || ''}</textarea></label></details>
      ${isArt ? html`<label class="check"><input type="checkbox" name="limitedEdition" ${x.limitedEdition ? 'checked' : ''}> Edizione limitata</label>` : ''}
      <div class="modal-foot">
        ${original ? html`<button type="button" class="btn btn-danger left" data-act="delete">Elimina</button>` : ''}
        <button type="button" class="btn btn-ghost" data-act="draft">${original && !isDraft ? 'Ritira in bozza' : 'Salva bozza'}</button>
        <button type="button" class="btn" data-act="publish">${original && !isDraft ? 'Salva modifiche' : 'Pubblica'}</button>
      </div>
    </form>`);

  const photos = () => {
    mount($('#photos', modal), images.map((src, i) => html`<div class="photo"><div class="media"><img data-media="${src}" alt=""></div><div class="tools">
      <button type="button" data-act="left" data-i="${i}" aria-label="Sposta a sinistra">←</button><button type="button" data-act="remove" data-i="${i}" aria-label="Rimuovi">✕</button></div></div>`));
    hydrate(ctx.db, modal);
  };
  const chips = () => { if (!isArt) mount($('#colors', modal), colors.map((c, i) => html`<button type="button" class="chip" data-act="uncolor" data-i="${i}"><i style="background:${safeColor(c)}"></i>✕</button>`)); };
  photos(); chips();

  let uploading = 0;
  $('#files', modal).onchange = async e => {
    for (const file of e.target.files) {
      uploading++;
      await ctx.run(null, async () => { images.push((await saveImage(ctx.db, file)).ref); photos(); });
      uploading--;
    }
    e.target.value = '';
  };

  async function save(publish, button) {
    const f = $('#ed', modal).elements;
    const val = n => f[n]?.value.trim() ?? '';
    const num = n => val(n) === '' ? null : Number(val(n).replace(',', '.'));
    if (uploading) throw new Error('Attendi il caricamento delle foto.');
    if (!val('name')) throw new Error('Scrivi un nome.');
    if (publish && !(num('price') > 0)) throw new Error('Per pubblicare serve un prezzo.');

    // foto ancora incorporate (vecchi prodotti): spostale fuori dalla scheda
    for (let i = 0; i < images.length; i++) if (images[i].startsWith('data:') && images[i].length > 100_000) images[i] = (await saveImage(ctx.db, images[i])).ref;
    const coverChanged = images[0] !== (x.images?.[0] || x.image) || (x.image?.length || 0) > 100_000;
    const thumb = !images[0] ? null : coverChanged ? await thumbFor(ctx.db, images[0]) : x.image;

    // si riparte dalla versione più recente: le scorte possono essere cambiate nel frattempo
    const latest = ctx.state[isDraft ? 'drafts' : colOf(kind)].find(i => i.id === id) || x;
    const data = {
      ...latest,
      category: val('category'), price: num('price') || 0, originalPrice: num('originalPrice'), desc: val('desc'),
      sale: num('originalPrice') > num('price'), badge: val('badge') || null, featured: f.featured.checked, hidden: f.hidden.checked, seoTitle: val('seoTitle'), seoDesc: val('seoDesc'),
      images, image: thumb, mockup: val('mockup') ? { placement: 'front', color: colors[0] || '#f4f4f2', ...x.mockup, type: val('mockup') } : null,
      createdAt: x.createdAt || new Date().toISOString(),
    };
    delete data.id; delete data.kind;
    if (!x.stock && x.stock !== 0 || val('stock') !== String(x.stock ?? '')) data.stock = num('stock') === null ? null : Math.max(0, Math.floor(num('stock')) || 0);
    if (isArt) Object.assign(data, { title: val('name'), technique: val('technique'), dimensions: val('dimensions'), year: val('year'), limitedEdition: f.limitedEdition.checked });
    else {
      Object.assign(data, { name: val('name'), material: val('material'), sku: val('sku'), colors, sizes: val('sizes').split(',').map(s => s.trim()).filter(Boolean) });
      if (val('stockBySize') !== stockText) data.stockBySize = Object.fromEntries(val('stockBySize').split(',').map(p => p.split(':').map(s => s.trim())).filter(([k, v]) => k && v !== undefined && v !== '').map(([k, v]) => [k, Math.max(0, parseInt(v) || 0)]));
    }

    if (publish) {
      const stop = blocking(checkProduct(data, ctx.state.specs?.[id] || null, { health: ctx.state.health, settings: ctx.state.settings, demo: !ctx.state.health }));
      if (stop.length) throw new Error(stop[0].text);
      await ctx.db.set(colOf(kind), id, data);
      if (isDraft) await ctx.db.remove('drafts', id);
    } else {
      await ctx.db.set('drafts', id, { ...data, kind });
      if (original && !isDraft) await ctx.db.remove(colOf(kind), id);
    }
    modal.close();
    toast(publish ? 'Pubblicato nel negozio' : 'Salvato come bozza');
  }

  modal.onclick = async e => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const i = +b.dataset.i;
    const act = b.dataset.act;
    if (act === 'close') modal.close();
    else if (act === 'color') { const c = $('#picker', modal).value; if (!colors.includes(c)) colors.push(c); chips(); }
    else if (act === 'uncolor') { colors.splice(i, 1); chips(); }
    else if (act === 'remove') { images.splice(i, 1); photos(); }
    else if (act === 'left' && i > 0) { [images[i - 1], images[i]] = [images[i], images[i - 1]]; photos(); }
    else if (act === 'publish' || act === 'draft') ctx.run(b, () => save(act === 'publish', b));
    else if (act === 'delete' && confirm('Eliminare definitivamente?')) ctx.run(b, async () => {
      await ctx.db.remove(isDraft ? 'drafts' : colOf(kind), id);
      await ctx.db.remove('podspecs', id);
      await ctx.db.remove('private', 'studio_' + id);
      modal.close();
    }, 'Eliminato');
  };
  $('#ed', modal).onsubmit = e => e.preventDefault();
  if (!modal.open) modal.showModal();
}
