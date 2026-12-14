// Guscio del pannello: accesso, dati in tempo reale, navigazione, dashboard.
import { html, mount, money, dateIt, toast, debounce, $, $$ } from '../core/util.js';
import { initData, isDemo, DEFAULT_SETTINGS } from '../core/data.js';
import { hydrate } from '../core/media.js';
import { available, zonesOf } from '../core/pricing.js';
import { orderProfit } from '../core/finance.js';
import { checkProduct, blocking } from '../core/readiness.js';
import * as catalog from './catalog.js';
import * as studio from './studio.js';
import * as sales from './sales.js';
import * as settings from './settings.js';
import * as inventory from './inventory.js';

export const ctx = {
  db: null,
  state: { products: [], art: [], drafts: [], orders: [], newsletter: [], settings: { ...DEFAULT_SETTINGS }, coupons: [], specs: {}, health: null, ready: false },
  async api(path, body) {
    if (isDemo) throw new Error('Non disponibile in modalità demo.');
    const token = await ctx.db.auth.token();
    const r = await fetch('/api/' + path, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: 'Bearer ' + token, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || `Server non raggiungibile (${r.status})`);
    return data;
  },
  /** Esegue un'azione con pulsante in attesa e messaggio d'errore. */
  async run(button, action, success) {
    button?.setAttribute('aria-busy', 'true'); if (button) button.disabled = true;
    try { const out = await action(); if (success) toast(success); return out ?? true; }
    catch (e) { console.error(e); toast(e.code === 'permission-denied' ? 'Permesso negato: controlla le regole Firestore.' : e.message, 'error'); return false; }
    finally { button?.removeAttribute('aria-busy'); if (button) button.disabled = false; }
  },
  go: hash => { if (location.hash === hash) show(); else location.hash = hash; },
};

const paid = o => o.paymentStatus !== 'unpaid' && o.status !== 'refunded';
let period = 30;

function dashboard(el) {
  const { orders, products, art, drafts, newsletter, settings, specs, health } = ctx.state;
  const allSold = orders.filter(paid);
  const since = Date.now() - period * 864e5, before = since - period * 864e5;
  const at = o => new Date(o.createdAt || 0).getTime();
  const sold = allSold.filter(o => at(o) >= since);
  const prev = allSold.filter(o => at(o) >= before && at(o) < since);
  const prevRev = prev.reduce((s, o) => s + (Number(o.total) || 0), 0);
  const revenue = sold.reduce((s, o) => s + (Number(o.total) || 0), 0);
  const profits = sold.map(o => orderProfit(o, settings)).filter(p => p.known);
  const profit = profits.reduce((s, p) => s + p.profit, 0);
  const span = Math.min(period, 30), step = period / span;
  const days = Array.from({ length: span }, (_, i) => { const d = new Date(Date.now() - (span - 1 - i) * step * 864e5); const from = d.getTime() - step * 864e5 / 2, to = from + step * 864e5; return { label: span > 14 && i % 5 ? '' : d.getDate(), value: allSold.filter(o => at(o) >= from && at(o) < to).reduce((s, o) => s + (Number(o.total) || 0), 0) }; });
  const max = Math.max(1, ...days.map(d => d.value));
  const threshold = Math.max(0, Number(settings.lowStock ?? 3));
  const low = [...products, ...art].filter(p => inventory.stockState(p, threshold) === 'low' || inventory.stockState(p, threshold) === 'out');
  const ranking = new Map();
  for (const o of sold) for (const l of o.items || []) { const r = ranking.get(l.name) || { name: l.name, qty: 0, total: 0 }; r.qty += Number(l.qty) || 0; r.total += (Number(l.unitCents) || 0) * (Number(l.qty) || 0) / 100; ranking.set(l.name, r); }
  const top = [...ranking.values()].sort((a, b) => b.qty - a.qty || b.total - a.total).slice(0, 5);
  const topMax = Math.max(1, ...top.map(t => t.qty));
  const delta = prevRev > 0 ? Math.round((revenue - prevRev) / prevRev * 100) : null;
  const toShip = sold.filter(o => o.status === 'pending');
  const broken = products.filter(p => !p.hidden).map(p => [p, blocking(checkProduct(p, specs[p.id] || null, { health, settings, demo: !health }))]).filter(([, b]) => b.length);
  const hidden = [...products, ...art].filter(p => p.hidden).length;
  const info = ['aboutInfo', 'privacyInfo', 'termsInfo', 'shippingInfo'].filter(k => !settings[k]);
  const setup = [
    [!health || health.stripe, 'Collega Stripe per incassare', '#integrazioni'],
    [!health || health.firebase && health.admins, 'Server e elenco amministratori', '#integrazioni'],
    [!health || health.printful || health.printify || health.hoplix, 'Collega un fornitore Print on Demand', '#integrazioni'],
    [products.length + art.length > 0, 'Pubblica il primo prodotto', '#studio'],
    [!info.includes('privacyInfo') && !info.includes('termsInfo'), 'Scrivi privacy e condizioni di vendita (obbligatorie)', '#negozio'],
    [(settings.shippingZones || []).length > 0, 'Imposta le zone e i costi di spedizione', '#negozio'],
  ].filter(([ok]) => !ok);
  mount(el, html`<div>
    <div class="stats">
      ${[['Incassato (' + period + ' gg)', html`${money(revenue)}${delta === null ? '' : html`<em class="delta ${delta >= 0 ? 'up' : 'down'}">${delta >= 0 ? '+' : ''}${delta}%</em>`}`], ['Utile stimato', profits.length ? money(profit) : 'n.d.'], ['Ordini pagati', sold.length], ['Scontrino medio', money(sold.length ? revenue / sold.length : 0)], ['Da evadere', toShip.length], ['In vendita', products.filter(p => !p.hidden).length + art.filter(p => !p.hidden).length], ['Nascosti', hidden], ['Bozze', drafts.length], ['Newsletter', newsletter.length]]
        .map(([k, v]) => html`<div class="stat"><span>${k}</span><b>${v}</b></div>`)}
    </div>
    ${setup.length ? html`<div class="card" style="margin-bottom:16px"><h3>Per aprire al pubblico</h3>${setup.map(([, text, href]) => html`<p><span class="pill warn">Da fare</span> <a href="${href}">${text}</a></p>`)}</div>` : ''}
    <div class="cols">
      <div class="card"><div class="card-head"><h3>Vendite</h3><div class="seg" id="period">${[7, 30, 90].map(n => html`<button data-p="${n}" aria-pressed="${n === period}">${n} giorni</button>`)}</div></div><div class="bars">${days.map(d => html`<div class="bar" title="${money(d.value)}"><i style="height:${d.value / max * 100}%"></i>${d.label}</div>`)}</div></div>
      <div class="card"><h3>Da fare</h3>
        ${toShip.slice(0, 5).map(o => html`<p><a href="#ordini">${o.customerName || o.id}</a> · ${money(o.total)} · <span class="muted">${dateIt(o.createdAt)}</span></p>`)}
        ${broken.slice(0, 5).map(([p, b]) => html`<p><span class="pill bad">Non vendibile</span> <a href="#catalogo">${p.name}</a><br><span class="muted">${b[0].text}</span></p>`)}
        ${low.slice(0, 5).map(p => html`<p><span class="pill ${inventory.stockState(p, threshold) === 'out' ? 'bad' : 'warn'}">${inventory.stockState(p, threshold) === 'out' ? 'Esaurito' : 'Scorta bassa'}</span> <a href="#magazzino">${p.name || p.title}</a></p>`)}
        ${!toShip.length && !low.length && !broken.length ? html`<p class="muted">Niente in sospeso.</p>` : ''}
      </div>
      <div class="card"><h3>Più venduti (${period} giorni)</h3>${top.length ? html`<div class="rank">${top.map((t, i) => html`<div class="rank-row"><b>${i + 1}</b><div>${t.name}<i style="width:${t.qty / topMax * 100}%"></i></div><span class="muted">${t.qty} pz · ${money(t.total)}</span></div>`)}</div>` : html`<p class="muted">Nessuna vendita in questo periodo.</p>`}</div>
    </div>
  </div>`);
  $('#period', el)?.addEventListener('click', e => { const n = Number(e.target.closest('[data-p]')?.dataset.p); if (n) { period = n; dashboard(el); } });
}

// live: si ridisegna quando cambiano i dati; le pagine con moduli no, per non perdere ciò che si scrive
const PANELS = {
  dashboard: { title: 'Panoramica', render: dashboard, live: true },
  catalogo: { title: 'Catalogo', render: catalog.render, live: true },
  magazzino: { title: 'Magazzino', render: inventory.render, live: true },
  studio: { title: 'Studio di creazione', render: studio.render },
  ordini: { title: 'Ordini', render: sales.orders, live: true },
  clienti: { title: 'Clienti', render: sales.customers, live: true },
  coupon: { title: 'Coupon', render: sales.coupons, live: true },
  negozio: { title: 'Aspetto e contenuti', render: settings.store },
  anteprima: { title: 'Anteprima', render: settings.preview },
  integrazioni: { title: 'Integrazioni', render: settings.integrations },
};
const current = () => PANELS[location.hash.slice(1)] ? location.hash.slice(1) : 'dashboard';

function nav() {
  const pending = ctx.state.orders.filter(o => paid(o) && o.status === 'pending').length;
  mount($('#nav'), Object.entries(PANELS).map(([id, p]) => html`<a href="#${id}" ${id === current() ? html`aria-current="page"` : ''}>${p.title}${id === 'ordini' && pending ? html`<b>${pending}</b>` : ''}</a>`));
}

function show() {
  const panel = PANELS[current()];
  const old = $('#content');
  const el = old.cloneNode(false);
  old.replaceWith(el);
  $('#title').textContent = panel.title;
  $('#actions').replaceChildren();
  nav();
  if (!ctx.state.ready) return mount(el, html`<div class="items">${Array.from({ length: 6 }, () => html`<div class="sk" style="height:220px"></div>`)}</div>`);
  panel.render(el, ctx, $('#actions'));
  hydrate(ctx.db, el);
}

const refresh = debounce(() => {
  nav();
  const panel = PANELS[current()];
  if (!panel.live) return;
  const el = $('#content');
  // non interrompe chi sta scrivendo in un filtro
  if (el.contains(document.activeElement) && /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
  $('#actions').replaceChildren();
  panel.render(el, ctx, $('#actions'));
  hydrate(ctx.db, el);
}, 120);

let unsubscribe = [];
function subscribe() {
  const waiting = new Set(['products', 'art', 'drafts', 'orders', 'newsletter', 'settings']);
  if (!isDemo && !ctx.state.health) fetch('/api/health').then(r => r.json()).then(h => { ctx.state.health = h; if (ctx.state.ready) refresh(); }).catch(() => {});
  const arrived = key => {
    const first = waiting.delete(key);
    if (first && !waiting.size) { ctx.state.ready = true; migrateCoupons(); show(); } else if (ctx.state.ready) refresh();
  };
  const fail = key => e => { console.error(key, e); toast('Lettura negata o fallita: controlla le regole Firestore.', 'error'); arrived(key); };
  unsubscribe = ['products', 'art', 'drafts', 'orders', 'newsletter'].map(col => ctx.db.watch(col, rows => { ctx.state[col] = rows; arrived(col); }, fail(col)));
  unsubscribe.push(ctx.db.watchDoc('settings', 'store', d => { ctx.state.settings = { ...DEFAULT_SETTINGS, ...d }; arrived('settings'); }, fail('settings')));
  unsubscribe.push(ctx.db.watch('podspecs', rows => { ctx.state.specs = Object.fromEntries(rows.map(r => [r.id, r])); if (ctx.state.ready) refresh(); }, () => {}));
  unsubscribe.push(ctx.db.watchDoc('private', 'store', d => { ctx.state.coupons = d?.coupons || []; if (ctx.state.ready) refresh(); }, () => {}));
}

/** I coupon erano leggibili da chiunque: vengono spostati in un'area riservata. */
async function migrateCoupons() {
  const old = ctx.state.settings.coupons;
  if (!old) return;
  try {
    const existing = (await ctx.db.get('private', 'store'))?.coupons || [];
    await ctx.db.set('private', 'store', { coupons: [...existing, ...old.filter(c => !existing.some(x => x.code === c.code))] }, true);
    const { coupons, ...clean } = ctx.state.settings;
    await ctx.db.set('settings', 'store', clean);
    ctx.state.settings = clean;
  } catch (e) { console.error(e); }
}

async function start() {
  try { ctx.db = await initData({ withAuth: true }); }
  catch (e) { console.error(e); $('#login').hidden = false; $('#loginErr').textContent = 'Firebase non raggiungibile: controlla la connessione.'; return; }
  $('#mode').textContent = isDemo ? 'modalità demo' : '';
  ctx.db.auth.onChange(user => {
    unsubscribe.forEach(u => u()); unsubscribe = []; ctx.state.ready = false;
    $('#login').hidden = !!user; $('#shell').hidden = !user;
    if (user) { $('#who').textContent = user.email; show(); subscribe(); }
  });
  $('#loginForm').onsubmit = async e => {
    e.preventDefault();
    const f = e.target.elements;
    $('#loginErr').textContent = '';
    try { await ctx.db.auth.signIn(f.email.value.trim(), f.password.value); f.password.value = ''; }
    catch { $('#loginErr').textContent = 'Email o password non corretti.'; }
  };
  $('#logout').onclick = () => ctx.db.auth.signOut();
  addEventListener('hashchange', () => { $$('dialog[open]').forEach(d => d.close()); show(); });
  // vecchi segreti del proxy: non servono più, si cancellano dal browser
  localStorage.removeItem('pod_admin_secret'); localStorage.removeItem('pod_proxy_url');
}
start();