// Magazzino: scorte di tutti i prodotti e le opere in un'unica tabella, modificabili sul posto.
import { html, mount, money, toast, debounce, $ } from '../core/util.js';
import { available } from '../core/pricing.js';
import { hydrate } from '../core/media.js';
import { silhouette } from '../core/silhouettes.js';

let query = '', filter = '';
const lowOf = ctx => Math.max(0, Number(ctx.state.settings.lowStock ?? 3));
const colOf = x => x._kind === 'art' ? 'art' : 'products';

/** Stato di un articolo: 'out' esaurito, 'low' scorta bassa, 'ok', 'free' = scorta non gestita. */
export function stockState(item, low) {
  const sizes = item.sizes || [];
  const bySize = item.stockBySize && Object.keys(item.stockBySize).length;
  const levels = bySize ? sizes.map(s => available(item, s)) : [available(item)];
  if (levels.every(n => n === Infinity)) return 'free';
  const finite = levels.filter(Number.isFinite);
  if (finite.length && finite.every(n => n === 0)) return 'out';
  if (finite.some(n => n <= low)) return 'low';
  return 'ok';
}
const PILL = { out: ['bad', 'Esaurito'], low: ['warn', 'Scorta bassa'], ok: ['ok', 'Disponibile'], free: ['', 'Non gestita'] };

function csv(rows, name) {
  const cell = v => { const s = String(v ?? ''); return `"${(/^[=+\-@\t\r]/.test(s) ? "'" + s : s).replace(/"/g, '""')}"`; };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + rows.map(r => r.map(cell).join(';')).join('\n')], { type: 'text/csv' }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function render(el, ctx, actions) {
  const all = () => [...ctx.state.products.map(p => ({ ...p, _kind: 'product' })), ...ctx.state.art.map(p => ({ ...p, _kind: 'art' }))];
  const counts = () => { const low = lowOf(ctx), c = { out: 0, low: 0, ok: 0, free: 0 }; all().forEach(x => c[stockState(x, low)]++); return c; };
  actions.innerHTML = '<button class="btn btn-ghost btn-sm" id="exp">Esporta CSV</button>';
  $('#exp', actions).onclick = () => csv([['Tipo', 'Nome', 'Codice', 'Taglia', 'Scorta', 'Prezzo'], ...all().flatMap(x => {
    const sizes = x.sizes?.length && x.stockBySize && Object.keys(x.stockBySize).length ? x.sizes : [''];
    return sizes.map(s => [x._kind === 'art' ? 'Opera' : 'Prodotto', x.name || x.title, x.sku || '', s, Number.isFinite(available(x, s)) ? available(x, s) : 'non gestita', x.price]);
  })], 'magazzino.csv');

  const c = counts();
  mount(el, html`<div>
    <div class="stats">
      ${[['Esauriti', c.out, 'out'], ['Scorta bassa', c.low, 'low'], ['Disponibili', c.ok, 'ok'], ['Non gestiti', c.free, 'free']].map(([l, n, k]) => html`<button class="stat stat-btn" data-f="${k}" aria-pressed="${filter === k}"><span>${l}</span><b>${n}</b></button>`)}
    </div>
    <div class="filters">
      <input class="input" id="q" type="search" placeholder="Cerca per nome o codice…" value="${query}" aria-label="Cerca">
      <label class="inline-field">Avvisa sotto <input class="input" id="low" type="number" min="0" step="1" value="${lowOf(ctx)}" style="width:80px" aria-label="Soglia scorta bassa"> pezzi</label>
      ${filter ? html`<button class="btn btn-ghost btn-sm" data-f="">Mostra tutto</button>` : ''}
    </div>
    <div class="card scroll"><table class="table inv"><thead><tr><th></th><th>Articolo</th><th>Stato</th><th>Scorta</th><th>Prezzo</th></tr></thead><tbody id="rows"></tbody></table></div>
    <p class="muted">Lascia il campo vuoto per non gestire la scorta (sempre disponibile). Le modifiche si salvano appena esci dal campo; la scorta scende da sola a ogni ordine pagato.</p>
  </div>`);

  const rows = () => {
    const low = lowOf(ctx);
    const list = all().filter(x => [x.name, x.title, x.sku].join(' ').toLowerCase().includes(query.toLowerCase()) && (!filter || stockState(x, low) === filter))
      .sort((a, b) => ['out', 'low', 'ok', 'free'].indexOf(stockState(a, low)) - ['out', 'low', 'ok', 'free'].indexOf(stockState(b, low)));
    mount($('#rows', el), list.length ? list.map(x => {
      const st = stockState(x, low), bySize = x.sizes?.length && x.stockBySize && Object.keys(x.stockBySize).length;
      const field = (size, val) => html`<label class="sz">${size ? html`<span>${size}</span>` : ''}<input class="input" type="number" min="0" step="1" inputmode="numeric" data-id="${x.id}" data-kind="${x._kind}" data-size="${size}" value="${Number.isFinite(val) ? val : ''}" placeholder="∞" aria-label="Scorta ${x.name || x.title} ${size}"></label>`;
      return html`<tr>
        <td class="thumbcell"><div class="media">${x.image ? html`<img data-media="${x.image}" alt="">` : x.mockup?.type ? html`<span class="sil-wrap">${silhouette(x.mockup.type, x.mockup.color)}</span>` : ''}</div></td>
        <td><b>${x.name || x.title}</b><br><span class="muted">${x._kind === 'art' ? 'Opera' : x.category || 'Prodotto'}${x.sku ? ' · ' + x.sku : ''}${x.hidden ? ' · nascosto' : ''}</span></td>
        <td><span class="pill ${PILL[st][0]}">${PILL[st][1]}</span></td>
        <td><div class="sizes">${bySize ? x.sizes.map(s => field(s, available(x, s))) : field('', available(x))}</div>
          ${x.sizes?.length && !bySize ? html`<button class="link" data-split="${x.id}" data-kind="${x._kind}">Gestisci per taglia</button>` : ''}</td>
        <td>${money(x.price)}</td></tr>`;
    }) : html`<tr><td colspan="5" class="empty">Nessun articolo.</td></tr>`);
    hydrate(ctx.db, el);
  };

  $('#q', el).oninput = debounce(e => { query = e.target.value; rows(); }, 150);
  $('#low', el).onchange = e => ctx.run(null, async () => {
    const n = Math.max(0, Math.round(Number(e.target.value) || 0));
    const next = { ...ctx.state.settings, lowStock: n };
    await ctx.db.set('settings', 'store', next); ctx.state.settings = next;
  }, 'Soglia aggiornata');
  el.addEventListener('click', e => {
    const f = e.target.closest('[data-f]');
    if (f) { filter = filter === f.dataset.f ? '' : f.dataset.f; render(el, ctx, actions); return; }
    const split = e.target.closest('[data-split]');
    if (split) {
      const item = all().find(x => x.id === split.dataset.split);
      const base = Number.isFinite(available(item)) ? available(item) : 0;
      ctx.run(null, () => ctx.db.update(colOf(item), item.id, { stockBySize: Object.fromEntries(item.sizes.map(s => [s, base])), stock: null }), 'Scorta divisa per taglia');
    }
  });
  el.addEventListener('change', e => {
    const i = e.target.closest('input[data-id]');
    if (!i) return;
    const item = all().find(x => x.id === i.dataset.id && x._kind === i.dataset.kind);
    if (!item) return;
    const raw = i.value.trim(), n = raw === '' ? null : Math.max(0, Math.round(Number(raw)));
    if (n !== null && !Number.isFinite(n)) return toast('Numero non valido', 'error');
    const patch = i.dataset.size ? { stockBySize: { ...(item.stockBySize || {}), [i.dataset.size]: n ?? 0 } } : { stock: n };
    ctx.run(null, () => ctx.db.update(colOf(item), item.id, patch), 'Scorta salvata');
  });
  rows();
}
