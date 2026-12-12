// Aspetto, contenuti, anteprima e integrazioni.
import { html, mount, safeColor, toast, $, $$ } from '../core/util.js';
import { THEMES, themeId, isDemo, SHOW, on } from '../core/data.js';
import { COUNTRIES, DEFAULT_ZONES } from '../core/pricing.js';
import { fin } from '../core/finance.js';
import { saveImage, thumbFor, hydrate } from '../core/media.js';

const FIELDS = {
  'Identità e copertina': [['storeName', 'Nome del negozio'], ['heroEyebrow', 'Riga sopra il titolo'], ['heroTitle', 'Titolo (<em>parola</em> per colorarla)'], ['heroSub', 'Sottotitolo', 'area'], ['heroBtnText', 'Testo del pulsante'], ['footerDesc', 'Descrizione a fondo pagina', 'area'], ['newsletterSub', 'Invito alla newsletter'], ['announcementText', 'Barra annunci (messaggi separati da |)']],
  'Pagine informative (compaiono solo se compilate)': [['shippingInfo', 'Spedizioni e resi', 'area'], ['aboutInfo', 'Chi siamo', 'area'], ['supportInfo', 'Assistenza e contatti', 'area'], ['careInfo', 'Cura dei prodotti', 'area'], ['privacyInfo', 'Informativa privacy', 'area'], ['termsInfo', 'Condizioni di vendita e recesso', 'area']],
};
const FIN = [['vatRate', 'IVA inclusa nei prezzi (%)', 'Metti 0 se non applichi IVA.'], ['feePct', 'Commissione carta UE (%)', 'Stripe, carte europee standard: verifica sul tuo contratto.'], ['feeFixed', 'Commissione fissa (€)', ''], ['feePctWorld', 'Commissione carte extra-UE (%)', ''], ['targetMargin', 'Margine obiettivo (%)', 'Usato per suggerire i prezzi nello Studio.'], ['fxUsd', 'Cambio dollaro → euro', 'Per i listini Printful in dollari.'], ['extraCost', 'Costi extra per ordine (€)', 'Imballi, materiali, ecc.']];
const TABS = [['stile', 'Stile e testi'], ['visibilita', 'Mostra / nascondi'], ['spedizione', 'Spedizioni e conti']];
let tabNow = 'stile';

const switchRow = (name, label, on, hint = '') => html`<label class="switch"><input type="checkbox" name="${name}" ${on ? 'checked' : ''}><i></i><span>${label}${hint ? html`<small class="muted"> ${hint}</small>` : ''}</span></label>`;

export function store(el, ctx) {
  const s = ctx.state.settings;
  let hero = s.heroImage;
  let trust = structuredClone(s.trustItems?.length ? s.trustItems : [{ title: '', subtitle: '' }]);
  let stats = structuredClone(s.heroStats?.length ? s.heroStats : [{ number: '', label: '' }]);
  let zones = structuredClone(s.shippingZones?.length ? s.shippingZones : [{ ...DEFAULT_ZONES[0], cost: Number(s.shippingCost) || DEFAULT_ZONES[0].cost, freeThreshold: Number(s.shippingFreeThreshold) || DEFAULT_ZONES[0].freeThreshold }, ...DEFAULT_ZONES.slice(1)]);
  const f = fin(s);
  const save = async patch => {
    const next = { ...ctx.state.settings, ...patch };
    await ctx.db.set('settings', 'store', next);
    ctx.state.settings = next;
  };
  mount(el, html`<div>
    <div class="tabs">${TABS.map(([k, l]) => html`<button type="button" data-stab="${k}" aria-pressed="${k === tabNow}">${l}</button>`)}</div>
    <form id="form">
    <section data-sec="stile" ${tabNow === 'stile' ? '' : 'hidden'}>
      <div class="card"><h3>Stile del negozio</h3><div class="themes">${THEMES.map(t => html`<button type="button" class="theme" data-theme-id="${t.id}" aria-pressed="${themeId(s.theme) === t.id}">
        <div class="sw">${t.cols.map(c => html`<i style="background:${safeColor(c)}"></i>`)}</div><div><b>${t.name}</b><br><span class="muted">${t.desc}</span></div></button>`)}</div>
        <p class="muted" style="margin-top:10px">Prova senza applicare: ${THEMES.map(t => html`<a style="text-decoration:underline;margin-right:12px" target="_blank" href="index.html?theme=${t.id}">${t.name}</a>`)}</p></div>
      <div class="cols">
        ${Object.entries(FIELDS).map(([title, fields]) => html`<div class="card"><h3>${title}</h3>${fields.map(([key, label, kind]) => html`<label class="field">${label}
          ${kind === 'area' ? html`<textarea name="${key}">${s[key]}</textarea>` : html`<input name="${key}" value="${s[key]}">`}</label>`)}</div>`)}
        <div class="card"><h3>Immagine di copertina</h3><div class="photos" id="hero"></div><label class="btn btn-ghost btn-sm">Scegli immagine<input type="file" id="heroFile" accept="image/*" hidden></label> <button type="button" class="btn btn-ghost btn-sm" id="heroRemove">Rimuovi</button></div>
        <div class="card"><h3>Punti di fiducia (solo informazioni vere)</h3><div id="trust"></div><button type="button" class="btn btn-ghost btn-sm" data-add="trust">Aggiungi</button>
          <h3 style="margin-top:20px">Numeri in copertina</h3><div id="stats"></div><button type="button" class="btn btn-ghost btn-sm" data-add="stats">Aggiungi</button></div>
      </div>
    </section>

    <section data-sec="visibilita" ${tabNow === 'visibilita' ? '' : 'hidden'}>
      <p class="muted" style="margin-bottom:12px">Ogni elemento si può mostrare o nascondere senza cancellare nulla: i contenuti restano salvati. Per nascondere un prodotto usa l'occhio nel Catalogo.</p>
      <div class="cols">
        <div class="card"><h3>Sezioni principali</h3>${switchRow('artSectionEnabled', 'Galleria di opere (pagina, menu e homepage)', s.artSectionEnabled !== false)}</div>
        ${SHOW.map(([title, items]) => html`<div class="card"><h3>${title}</h3>${items.map(([k, label]) => switchRow('show_' + k, label, on(s, k)))}</div>`)}
      </div>
    </section>

    <section data-sec="spedizione" ${tabNow === 'spedizione' ? '' : 'hidden'}>
      <div class="card"><h3>Zone di spedizione</h3>
        <p class="muted" style="margin-bottom:10px">Il cliente sceglie il paese nel carrello e paga la tariffa della sua zona. Un paese non incluso in nessuna zona non può ordinare.</p>
        <div id="zones"></div>
        <button type="button" class="btn btn-ghost btn-sm" data-add="zone">Aggiungi zona</button></div>
      <div class="card"><h3>Conti: imposte e commissioni</h3><p class="muted" style="margin-bottom:10px">Servono per calcolare quanto guadagni davvero su ogni vendita.</p>
        <div class="two">${FIN.map(([k, label, hint]) => html`<label class="field">${label}<input name="fin_${k}" type="number" step="0.01" min="0" value="${f[k]}">${hint ? html`<small class="muted">${hint}</small>` : ''}</label>`)}</div></div>
    </section>
    <button class="btn" id="saveAll" style="position:sticky;bottom:16px">Salva e pubblica le modifiche</button></form>
  </div>`);

  const rows = () => {
    for (const [id, list, a, b, pa, pb] of [['trust', trust, 'title', 'subtitle', 'Titolo', 'Dettaglio'], ['stats', stats, 'number', 'label', 'Numero', 'Descrizione']]) {
      mount($('#' + id, el), list.map((row, i) => html`<div class="row" style="margin-bottom:8px">
        <input class="input grow" data-list="${id}" data-i="${i}" data-k="${a}" value="${row[a]}" placeholder="${pa}" aria-label="${pa}">
        <input class="input grow" data-list="${id}" data-i="${i}" data-k="${b}" value="${row[b]}" placeholder="${pb}" aria-label="${pb}"></div>`));
    }
  };
  const zoneRows = () => mount($('#zones', el), zones.map((z, i) => html`<div class="zone">
    <div class="two"><label class="field">Nome<input data-z="${i}" data-k="name" value="${z.name}"></label>
      <label class="field">Tempi indicativi<input data-z="${i}" data-k="days" value="${z.days || ''}" placeholder="es. 3-5 giorni"></label>
      <label class="field">Spedizione (€)<input data-z="${i}" data-k="cost" type="number" min="0" step="0.01" value="${z.cost}"></label>
      <label class="field">Gratuita sopra (€, 0 = mai)<input data-z="${i}" data-k="freeThreshold" type="number" min="0" step="0.01" value="${z.freeThreshold}"></label></div>
    <details><summary>Paesi (${z.countries.length})</summary><div class="chips">${Object.entries(COUNTRIES).map(([code, name]) => html`<label class="chip"><input type="checkbox" data-zc="${i}" value="${code}" ${z.countries.includes(code) ? 'checked' : ''}> ${name}</label>`)}</div></details>
    ${zones.length > 1 ? html`<button type="button" class="btn btn-danger btn-sm" data-delzone="${i}">Elimina zona</button>` : ''}</div>`));
  const heroPreview = () => { mount($('#hero', el), hero ? html`<div class="photo" style="width:160px"><div class="media"><img data-media="${hero}" alt=""></div></div>` : html`<span class="muted">Se vuota, si usa la prima opera.</span>`); hydrate(ctx.db, el); };
  rows(); zoneRows(); heroPreview();

  const form = $('#form', el);
  form.addEventListener('input', e => {
    const d = e.target.dataset;
    if (d.list) (d.list === 'trust' ? trust : stats)[d.i][d.k] = e.target.value;
    if (d.z !== undefined && d.k) zones[d.z][d.k] = ['cost', 'freeThreshold'].includes(d.k) ? Number(e.target.value) || 0 : e.target.value;
  });
  form.addEventListener('change', e => {
    const i = e.target.dataset.zc;
    if (i === undefined) return;
    const z = zones[i];
    z.countries = e.target.checked ? [...new Set([...z.countries, e.target.value])] : z.countries.filter(c => c !== e.target.value);
    e.target.closest('details').querySelector('summary').textContent = `Paesi (${z.countries.length})`;
  });
  $('#heroFile', el).onchange = e => ctx.run(null, async () => { hero = (await saveImage(ctx.db, e.target.files[0])).ref; heroPreview(); });
  $('#heroRemove', el).onclick = () => { hero = ''; heroPreview(); };
  el.onclick = e => {
    const tabBtn = e.target.closest('[data-stab]');
    if (tabBtn) { tabNow = tabBtn.dataset.stab; $$('[data-sec]', el).forEach(x => x.hidden = x.dataset.sec !== tabNow); $$('[data-stab]', el).forEach(b => b.setAttribute('aria-pressed', b === tabBtn)); return; }
    const theme = e.target.closest('[data-theme-id]')?.dataset.themeId;
    if (theme) ctx.run(null, async () => { await save({ theme }); $$('.theme', el).forEach(b => b.setAttribute('aria-pressed', b.dataset.themeId === theme)); }, 'Stile applicato');
    const add = e.target.closest('[data-add]')?.dataset.add;
    if (add === 'trust') { trust.push({ title: '', subtitle: '' }); rows(); }
    if (add === 'stats') { stats.push({ number: '', label: '' }); rows(); }
    if (add === 'zone') { zones.push({ id: 'z' + Date.now().toString(36), name: 'Nuova zona', countries: [], cost: 0, freeThreshold: 0, days: '' }); zoneRows(); }
    const del = e.target.closest('[data-delzone]')?.dataset.delzone;
    if (del !== undefined) { zones.splice(+del, 1); zoneRows(); }
  };
  form.onsubmit = e => {
    e.preventDefault();
    const el2 = form.elements;
    const patch = { heroImage: hero, trustItems: trust.filter(t => t.title.trim()), heroStats: stats.filter(x => x.number && x.label), artSectionEnabled: el2.artSectionEnabled.checked };
    for (const [key, , kind] of Object.values(FIELDS).flat()) patch[key] = el2[key].value;
    patch.show = Object.fromEntries(SHOW.flatMap(([, items]) => items).map(([k]) => [k, el2['show_' + k].checked]));
    patch.finance = Object.fromEntries(FIN.map(([k]) => [k, Number(el2['fin_' + k].value) || 0]));
    const clean = zones.filter(z => z.countries.length && z.name.trim());
    if (!clean.length) return toast('Serve almeno una zona di spedizione con dei paesi', 'error');
    patch.shippingZones = clean.map(z => ({ ...z, name: z.name.trim() }));
    ctx.run($('#saveAll', el), () => save(patch), 'Modifiche pubblicate');
  };
}

export function preview(el) {
  mount(el, html`<div><div class="tabs">${[['100%', 'Computer'], ['768px', 'Tablet'], ['390px', 'Telefono']].map(([w, l], i) => html`<button data-w="${w}" aria-pressed="${!i}">${l}</button>`)}</div>
    <div class="frame-wrap"><iframe class="frame" src="index.html" title="Anteprima del negozio"></iframe></div></div>`);
  el.onclick = e => {
    const b = e.target.closest('[data-w]');
    if (!b) return;
    $('.frame', el).style.width = b.dataset.w;
    $$('[data-w]', el).forEach(x => x.setAttribute('aria-pressed', x === b));
  };
}

export function integrations(el, ctx) {
  const heavy = [...ctx.state.products.map(p => ['products', p]), ...ctx.state.art.map(p => ['art', p])]
    .filter(([, p]) => [p.image, ...(p.images || [])].some(s => s?.startsWith('data:') && s.length > 100_000));
  mount(el, html`<div class="cols">
    <div class="card"><h3>Server e collegamenti</h3><div id="health"><div class="sk" style="height:160px"></div></div>
      <p class="muted" style="margin-top:10px">Le chiavi si inseriscono nelle variabili d'ambiente di Netlify o Vercel (vedi LEGGIMI.md), mai qui.</p></div>
    <div class="card"><h3>Foto dei vecchi prodotti</h3><p class="muted" style="margin-bottom:10px">${heavy.length ? `${heavy.length} schede hanno ancora foto pesanti incorporate e rallentano il negozio.` : 'Tutte le schede sono leggere.'}</p>
      ${heavy.length ? html`<button class="btn" id="optimize">Ottimizza ora</button>` : ''}</div>
  </div>`);
  const box = $('#health', el);
  const LABELS = { firebase: 'Database dal server', admins: 'Elenco amministratori', stripe: 'Pagamenti Stripe', webhook: 'Conferma pagamenti (webhook)', printful: 'Printful', printify: 'Printify', hoplix: 'Hoplix' };
  (isDemo ? Promise.reject(new Error('Modalità demo: il server non viene contattato.')) : fetch('/api/health').then(r => { if (!r.ok) throw new Error('Server non trovato: pubblica il progetto completo.'); return r.json(); }))
    .then(h => mount(box, html`<table class="table">${Object.entries(LABELS).map(([k, l]) => html`<tr><td>${l}</td><td><span class="pill ${h[k] ? 'ok' : 'warn'}">${h[k] ? 'Configurato' : 'Mancante'}</span></td></tr>`)}</table>`))
    .catch(e => mount(box, html`<p class="muted">${e.message}</p>`));
  const button = $('#optimize', el);
  if (button) button.onclick = () => ctx.run(button, async () => {
    for (const [col, p] of heavy) {
      const images = [];
      for (const src of p.images?.length ? p.images : [p.image]) images.push(src.startsWith('data:') ? (await saveImage(ctx.db, src)).ref : src);
      await ctx.db.update(col, p.id, { images, image: await thumbFor(ctx.db, images[0]) });
    }
    button.remove();
  }, 'Foto ottimizzate');
}
