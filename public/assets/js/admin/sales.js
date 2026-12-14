// Ordini, clienti, coupon.
import { html, mount, money, dateIt, toast, $ } from '../core/util.js';
import { orderProfit } from '../core/finance.js';

const STATUS = { pending: 'Da evadere', processing: 'In lavorazione', shipped: 'Spedito', delivered: 'Consegnato', refunded: 'Rimborsato', cancelled: 'Annullato' };
const TONE = { pending: 'warn', processing: '', shipped: '', delivered: 'ok', refunded: 'bad', cancelled: 'bad' };
let query = '', status = '';

const profitCell = p => p.known ? html`<b class="${p.profit <= 0 ? 'neg' : 'pos'}">${money(p.profit)}</b>` : html`<span class="muted" title="Manca il costo di qualche articolo">n.d.</span>`;
const sorted = list => [...list].sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

function csv(rows) {
  // il prefisso ' impedisce che un nome inizi come formula nel foglio di calcolo
  const cell = v => { const s = String(v ?? ''); return `"${(/^[=+\-@\t\r]/.test(s) ? "'" + s : s).replace(/"/g, '""')}"`; };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + rows.map(r => r.map(cell).join(';')).join('\n')], { type: 'text/csv' }));
  a.download = 'esportazione.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function orders(el, ctx, actions) {
  actions.innerHTML = '<button class="btn btn-ghost btn-sm">Esporta CSV</button>';
  actions.onclick = () => csv([['Ordine', 'Data', 'Cliente', 'Email', 'Paese', 'Totale', 'Utile stimato', 'Stato', 'Pagamento', 'Tracking'], ...sorted(ctx.state.orders).map(o => { const p = o.paymentStatus === 'paid' ? orderProfit(o, ctx.state.settings) : null; return [o.id, o.createdAt, o.customerName, o.customerEmail, o.country || '', o.total, p?.known ? p.profit : '', STATUS[o.status], o.paymentStatus || 'non verificato', o.tracking || '']; })]);
  mount(el, html`<div>
    <div class="filters">
      <input class="input" id="q" type="search" placeholder="Cliente, email, numero…" value="${query}" aria-label="Cerca">
      <select class="input" id="s" aria-label="Stato"><option value="">Tutti (senza i non pagati)</option>${Object.entries(STATUS).map(([k, v]) => html`<option value="${k}" ${k === status ? 'selected' : ''}>${v}</option>`)}<option value="unpaid" ${status === 'unpaid' ? 'selected' : ''}>Non pagati</option></select>
    </div>
    <div class="card scroll"><table class="table"><thead><tr><th>Ordine</th><th>Cliente</th><th>Totale</th><th>Utile stimato</th><th>Pagamento</th><th>Stato</th><th>Data</th></tr></thead><tbody id="rows"></tbody></table></div>
  </div>`);
  const rows = () => {
    const list = sorted(ctx.state.orders).filter(o =>
      (status === 'unpaid' ? ['unpaid', 'expired'].includes(o.paymentStatus) : !['unpaid', 'expired'].includes(o.paymentStatus) && (!status || o.status === status)) &&
      [o.id, o.customerName, o.customerEmail].join(' ').toLowerCase().includes(query.toLowerCase()));
    mount($('#rows', el), list.length ? list.map(o => html`<tr>
      <td><button class="btn btn-ghost btn-sm" data-id="${o.id}">#${String(o.id).slice(-6)}</button></td>
      <td>${o.customerName || '—'}<br><span class="muted">${o.customerEmail}</span></td><td>${money(o.total)}</td><td>${o.paymentStatus === 'paid' ? profitCell(orderProfit(o, ctx.state.settings)) : '—'}</td>
      <td>${o.paymentStatus === 'paid' ? html`<span class="pill ok">${o.demo ? 'Demo' : 'Pagato'}</span>` : o.paymentStatus === 'unpaid' ? html`<span class="pill">Non pagato</span>` : html`<span class="pill bad">Non verificato</span>`}</td>
      <td><span class="pill ${TONE[o.status]}">${STATUS[o.status] || o.status}</span></td><td>${dateIt(o.createdAt)}</td></tr>`)
      : html`<tr><td colspan="7" class="empty">Nessun ordine.</td></tr>`);
  };
  $('#q', el).oninput = e => { query = e.target.value; rows(); };
  $('#s', el).onchange = e => { status = e.target.value; rows(); };
  el.onclick = e => { const id = e.target.closest('[data-id]')?.dataset.id; if (id) orderDetail(ctx, ctx.state.orders.find(o => o.id === id)); };
  rows();
}

function orderDetail(ctx, o) {
  const modal = $('#modal');
  const pod = (o.items || []).some(i => i.pod);
  mount(modal, html`
    <button class="icon-btn modal-x" data-act="close" aria-label="Chiudi">✕</button>
    <h2>Ordine #${String(o.id).slice(-6)}</h2>
    ${!o.paymentStatus ? html`<p class="pill bad">Ordine del vecchio sito: il pagamento non è stato verificato</p>` : ''}
    ${o.oversold ? html`<p class="pill bad">Attenzione: venduto oltre la scorta disponibile</p>` : ''}
    ${o.fulfillmentError ? html`<p class="pill bad">Invio fallito: ${o.fulfillmentError}</p>` : ''}
    <p><b>${o.customerName}</b><br>${o.customerEmail} · ${o.customerPhone}<br>${o.address}, ${o.cap} ${o.city} ${o.province} ${o.country}</p>
    <div class="scroll"><table class="table">${(o.items || []).map(i => html`<tr><td>${i.name}<br><span class="muted">${[i.size, i.colorName, i.pod?.provider].filter(Boolean).join(' · ')}</span></td><td>× ${i.qty}</td><td>${money(i.price * i.qty)}</td></tr>`)}
      ${o.discount ? html`<tr><td>Sconto ${o.coupon}</td><td></td><td>−${money(o.discount)}</td></tr>` : ''}
      ${o.shipping ? html`<tr><td>Spedizione</td><td></td><td>${money(o.shipping)}</td></tr>` : ''}
      <tr><td><b>Totale</b></td><td></td><td><b>${money(o.total)}</b></td></tr></table></div>
    ${o.paymentStatus === 'paid' ? (() => { const p = orderProfit(o, ctx.state.settings); return html`<p class="muted">Incassato ${money(p.gross)} · IVA ${money(p.vat)} · commissioni ${money(p.fee)} · costi ${money(p.costs)} → utile stimato <b class="${p.profit <= 0 ? 'neg' : 'pos'}">${p.known ? money(p.profit) : 'n.d. (costi mancanti)'}</b></p>`; })() : ''}
    ${o.fulfillment ? html`<p>Bozze create dal fornitore: ${Object.entries(o.fulfillment).map(([k, v]) => `${k} #${v}`).join(', ')}. Confermale sul sito del fornitore per avviare la stampa.</p>` : ''}
    <label class="field" style="margin-top:14px">Codice di tracciamento<input id="track" value="${o.tracking || ''}" placeholder="Incollalo quando spedisci"></label>
    <label class="field" style="margin-top:14px">Stato<select id="st">${Object.entries(STATUS).map(([k, v]) => html`<option value="${k}" ${k === o.status ? 'selected' : ''}>${v}</option>`)}</select></label>
    <div class="modal-foot">
      ${o.paymentStatus !== 'paid' ? html`<button class="btn btn-danger left" data-act="delete">Elimina</button>` : ''}
      ${pod && o.paymentStatus === 'paid' ? html`<button class="btn" data-act="fulfill">Crea ordine dal fornitore</button>` : ''}
    </div>`);
  $('#track', modal).onchange = e => ctx.run(null, () => ctx.db.update('orders', o.id, { tracking: e.target.value.trim().slice(0, 80) }), 'Tracking salvato');
  $('#st', modal).onchange = e => ctx.run(null, () => ctx.db.update('orders', o.id, { status: e.target.value }), 'Stato aggiornato');
  modal.onclick = e => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    if (b.dataset.act === 'close') modal.close();
    if (b.dataset.act === 'fulfill') ctx.run(b, async () => { await ctx.api('orders/fulfill', { orderId: o.id }); modal.close(); }, 'Bozza creata dal fornitore');
    if (b.dataset.act === 'delete' && confirm('Eliminare questo ordine?')) ctx.run(b, async () => { await ctx.db.remove('orders', o.id); modal.close(); }, 'Eliminato');
  };
  if (!modal.open) modal.showModal();
}

export function customers(el, ctx, actions) {
  const map = new Map();
  for (const o of sorted(ctx.state.orders).filter(o => o.paymentStatus !== 'unpaid' && o.customerEmail)) {
    const c = map.get(o.customerEmail) || { name: o.customerName, email: o.customerEmail, city: o.city, n: 0, total: 0, last: o.createdAt };
    c.n++; c.total += Number(o.total) || 0; map.set(o.customerEmail, c);
  }
  const news = ctx.state.newsletter;
  actions.innerHTML = '<button class="btn btn-ghost btn-sm">Esporta newsletter</button>';
  actions.onclick = () => csv([['Email', 'Data'], ...news.map(n => [n.email, n.subscribedAt])]);
  mount(el, html`<div class="card scroll"><table class="table"><thead><tr><th>Cliente</th><th>Città</th><th>Ordini</th><th>Speso</th><th>Ultimo</th></tr></thead><tbody>
    ${map.size ? [...map.values()].map(c => html`<tr><td>${c.name}<br><span class="muted">${c.email}</span></td><td>${c.city}</td><td>${c.n}</td><td>${money(c.total)}</td><td>${dateIt(c.last)}</td></tr>`) : html`<tr><td colspan="5" class="empty">Nessun cliente.</td></tr>`}
  </tbody></table></div>`);
}

export function coupons(el, ctx) {
  const list = ctx.state.coupons;
  const save = next => ctx.db.set('private', 'store', { coupons: next }, true);
  mount(el, html`<div class="cols">
    <form class="card" id="new"><h3>Nuovo codice</h3>
      <label class="field">Codice<input name="code" required pattern="[A-Za-z0-9_\\-]{3,30}" style="text-transform:uppercase"></label>
      <div class="two"><label class="field">Tipo<select name="type"><option value="percent">Percentuale</option><option value="fixed">Importo in €</option></select></label>
      <label class="field">Valore<input name="value" type="number" min="0.01" step="0.01" required></label></div>
      <label class="field">Scadenza (facoltativa)<input name="expiry" type="date"></label>
      <button class="btn btn-block">Crea</button></form>
    <div class="card scroll"><table class="table">${list.length ? list.map((c, i) => html`<tr><td><b>${c.code}</b><br><span class="muted">${c.type === 'percent' ? c.value + '%' : money(c.value)}${c.expiry ? ' · fino al ' + dateIt(c.expiry) : ''}</span></td>
      <td><button class="btn btn-ghost btn-sm" data-toggle="${i}">${c.active ? 'Attivo' : 'Spento'}</button> <button class="btn btn-danger btn-sm" data-del="${i}">Elimina</button></td></tr>`) : html`<tr><td class="empty">Nessun codice.</td></tr>`}</table></div>
  </div>`);
  $('#new', el).onsubmit = e => {
    e.preventDefault();
    const f = e.target.elements, code = f.code.value.trim().toUpperCase(), value = +f.value.value;
    if (list.some(c => c.code === code)) return toast('Codice già esistente', 'error');
    if (f.type.value === 'percent' && value > 100) return toast('La percentuale non può superare 100', 'error');
    document.activeElement.blur();
    ctx.run(null, () => save([...list, { code, type: f.type.value, value, expiry: f.expiry.value || null, active: true }]), 'Codice creato');
  };
  el.onclick = e => {
    const d = e.target.closest('button')?.dataset || {};
    if (d.toggle) ctx.run(null, () => save(list.map((c, i) => i === +d.toggle ? { ...c, active: !c.active } : c)));
    if (d.del && confirm('Eliminare il codice?')) ctx.run(null, () => save(list.filter((_, i) => i !== +d.del)));
  };
}