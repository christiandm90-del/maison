// Avvio del negozio: dati, impostazioni, navigazione.
import { html, mount, icon, toast, debounce, $, $$ } from '../core/util.js';
import { initData, DEFAULT_SETTINGS, themeId, isDemo, on } from '../core/data.js';
import { hydrate } from '../core/media.js';
import { createCart } from './cart.js';
import * as views from './views.js';
import { toggleWish, wishCount, onWish, pruneWish, isWished } from './wishlist.js';

const state = { settings: { ...DEFAULT_SETTINGS }, products: [], art: [], loaded: { products: false, art: false, settings: false } };
const app = { state, db: null, cart: null, silent: false };
let view = $('#app');
const forcedTheme = new URLSearchParams(location.search).get('theme');

const revealer = new IntersectionObserver(entries => entries.forEach(e => {
  if (e.isIntersecting) { e.target.classList.add('in'); revealer.unobserve(e.target); }
}), { rootMargin: '0px 0px -40px' });

app.fadeImages = root => $$('.media img', root).forEach(img => {
  const ready = () => { img.classList.add('ready'); img.parentElement.classList.remove('loading'); };
  if (img.complete && img.naturalWidth) ready(); else img.onload = ready;
});
app.afterRender = root => {
  hydrate(app.db, root);
  app.fadeImages(root);
  $$('.noimg', root).forEach(n => n.parentElement.classList.remove('loading'));
  // ridisegni silenziosi (dati aggiornati): niente animazioni d'ingresso né dissolvenze
  $$('.reveal', root).forEach((el, i) => {
    if (app.silent) { el.classList.add('in'); return; }
    el.style.transitionDelay = (i % 4) * 70 + 'ms'; revealer.observe(el);
  });
};

app.flyToCart = (img, origin) => {
  if (!img?.src || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const from = (origin || img).getBoundingClientRect();
  const to = $('#cartBtn').getBoundingClientRect();
  const ghost = img.cloneNode();
  ghost.className = 'fly';
  Object.assign(ghost.style, { left: from.left + from.width / 2 - 40 + 'px', top: from.top - 50 + 'px', width: '80px', height: '100px' });
  document.body.appendChild(ghost);
  ghost.animate([
    { transform: 'translate(0,0) scale(1)', opacity: 1 },
    { transform: `translate(${to.left - from.left - from.width / 2 + 20}px, ${to.top - from.top + 50}px) scale(.12)`, opacity: .4 },
  ], { duration: 650, easing: 'cubic-bezier(.5,-.1,.7,1)' }).onfinish = () => ghost.remove();
};

function route() {
  const [page = '', ...rest] = location.hash.replace(/^#\/?/, '').split('/');
  let param = '';
  try { param = decodeURIComponent(rest.join('/')); } catch { /* indirizzo malformato */ }
  return { page, param };
}

function render() {
  const { page, param } = route();
  // un contenitore nuovo a ogni pagina evita ascoltatori residui
  const next = view.cloneNode(false);
  next.classList.toggle('instant', app.silent);
  view.replaceWith(next);
  view = next;
  if (page === 'shop') views.shop(view, app, param || 'Tutti');
  else if (page === 'art') views.gallery(view, app);
  else if (page === 'p') views.detail(view, app, 'product', param);
  else if (page === 'a') views.detail(view, app, 'art', param);
  else if (page === 'wishlist') views.wishlist(view, app);
  else if (page === 'info') views.info(view, app, param);
  else if (page === 'ok') views.done(view, app, param);
  else views.home(view, app);
  app.afterRender(view);
  $$('#nav a').forEach(a => a.toggleAttribute('aria-current', a.getAttribute('href') === location.hash));
}

function chrome() {
  const s = state.settings;
  document.body.dataset.theme = themeId(forcedTheme || s.theme);
  document.title = s.storeName || 'MAISON';
  $('#logo').textContent = s.storeName || 'MAISON';

  const links = [['#/shop', 'Collezione'], ...views.categoriesOf(state.products).slice(0, 3).map(c => ['#/shop/' + encodeURIComponent(c), c]), ...(s.artSectionEnabled !== false ? [['#/art', 'Arte']] : [])];
  document.body.classList.toggle('no-badges', !on(s, 'discountBadges'));
  views.ui.wish = on(s, 'wishlist');
  $('#wishBtn').hidden = !views.ui.wish;
  wishBadge();
  $('#searchBtn').hidden = !on(s, 'search');
  const nav = links.map(([href, label]) => html`<a href="${href}">${label}</a>`);
  mount($('#nav'), nav);
  mount($('#menu'), html`<button class="icon-btn" data-close aria-label="Chiudi">${icon('close')}</button><nav>${nav}</nav>`);

  const items = on(s, 'announcement') ? (s.announcementText || '').split('|').map(x => x.trim()).filter(Boolean) : [];
  $('#announce').hidden = !items.length;
  mount($('#announceTrack'), [...items, ...items, ...items, ...items].map(x => html`<span>${x}</span>`));

  mount($('#footer'), html`
    <div class="footer-grid">
      <div>
        <div class="logo">${s.storeName}</div>
        <p class="muted">${s.footerDesc}</p>
        ${on(s, 'newsletter') ? html`${s.newsletterSub ? html`<p class="muted" style="margin-top:1rem">${s.newsletterSub}</p>` : ''}
        <form class="news" id="news"><input class="input" type="email" name="email" required placeholder="La tua email" aria-label="La tua email"><button class="btn">Iscriviti</button></form>` : ''}
      </div>
      <div><h3>Negozio</h3><ul>${links.map(([href, label]) => html`<li><a href="${href}">${label}</a></li>`)}</ul></div>
      ${on(s, 'footerInfo') && views.infoPages(s).length ? html`<div><h3>Informazioni</h3><ul>${views.infoPages(s).map(p => html`<li><a href="#/info/${p.slug}">${p.label}</a></li>`)}</ul></div>` : ''}
    </div>
    <p class="legal">© ${new Date().getFullYear()} ${s.storeName}${isDemo ? ' · modalità demo' : ''}</p>`);
  if ($('#news')) $('#news').onsubmit = async e => {
    e.preventDefault();
    const form = e.target;
    try {
      await app.db.add('newsletter', { email: form.elements.email.value.trim(), subscribedAt: new Date().toISOString() });
      toast('Iscrizione registrata'); form.reset();
    } catch { toast('Iscrizione non riuscita, riprova', 'error'); }
  };
}

// Aggiornamento dati in tempo reale. Il negozio si disegna una volta sola quando i dati sono arrivati,
// poi si ridisegna solo se qualcosa è davvero cambiato, senza animazioni e mantenendo la posizione.
const sigOf = rows => rows.map(r => JSON.stringify(r, (k, v) => typeof v === 'string' && v.length > 400 ? v.length + v.slice(-16) : v)).join('|');
let last = null, booted = false;
function wishBadge() {
  const n = wishCount(), b = $('#wishCount');
  b.hidden = !n; b.textContent = n;
}
const refresh = debounce(() => {
  if (!booted) {
    if (!Object.values(state.loaded).every(Boolean)) return;
    booted = true;
  }
  const cur = { settings: sigOf([state.settings]), products: sigOf(state.products), art: sigOf(state.art) };
  const diff = last ? Object.keys(cur).filter(k => cur[k] !== last[k]) : ['settings', 'products', 'art'];
  last = cur;
  if (!diff.length) return;
  chrome();
  const { page, param } = route();
  const onDetail = (page === 'p' || page === 'a') && view.querySelector('#addBtn') && (page === 'p' ? state.products : state.art).some(x => x.id === param);
  if (!onDetail && (diff.length === 3 || diff.includes('settings') || page !== 'info')) {
    const y = scrollY;
    app.silent = !!view.querySelector('.reveal.in, .section, .hero') && view.dataset.painted === '1';
    render();
    app.silent = false;
    scrollTo(0, y);
  }
  view.dataset.painted = '1';
  pruneWish(new Set([...state.products.map(p => 'product:' + p.id), ...state.art.map(a => 'art:' + a.id)]));
  app.cart.refresh();
}, 60);

function openDialog(el) { if (!el.open) el.showModal(); }

async function start() {
  $('#menuBtn').append(document.createRange().createContextualFragment(String(icon('menu'))));
  $('#searchBtn').append(document.createRange().createContextualFragment(String(icon('search'))));
  $('#searchClose').append(document.createRange().createContextualFragment(String(icon('close'))));
  $('#cartBtn').prepend(document.createRange().createContextualFragment(String(icon('bag'))));

  try { app.db = await initData(); }
  catch (e) {
    console.error(e);
    mount(view, html`<div class="container done"><h1>Negozio non raggiungibile</h1><p class="muted">Controlla la connessione e ricarica la pagina.</p></div>`);
    return;
  }
  app.cart = createCart(app);

  const listen = (key, col) => app.db.watch(col, rows => { state[key] = rows.filter(r => !r.hidden); state.loaded[key] = true; refresh(); },
    e => { console.error(e); state.loaded[key] = true; refresh(); });
  setTimeout(() => { if (!booted) { Object.keys(state.loaded).forEach(k => state.loaded[k] = true); refresh(); } }, 2500);
  listen('products', 'products');
  listen('art', 'art');
  app.db.watchDoc('settings', 'store', data => { state.settings = { ...DEFAULT_SETTINGS, ...data }; state.loaded.settings = true; refresh(); });

  addEventListener('hashchange', () => {
    $$('dialog[open]').forEach(d => d.close());
    const go = () => { render(); scrollTo(0, 0); };
    if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(go); else go();
  });

  $('#wishBtn').append(document.createRange().createContextualFragment(String(icon('heart'))));
  $('#wishBtn').onclick = () => { location.hash = '#/wishlist'; };
  onWish(() => { wishBadge(); const b = $('#wishCount'); b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump'); });
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-wish]');
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const key = b.dataset.wish, saved = toggleWish(key);
    $$('[data-wish]').forEach(x => { if (x.dataset.wish === key) x.setAttribute('aria-pressed', saved); });
    if (route().page === 'wishlist' && !saved) render();
    toast(saved ? 'Aggiunto ai preferiti' : 'Rimosso dai preferiti');
  }, true);
  $('#cartBtn').onclick = () => app.cart.open();
  $('#searchBtn').onclick = () => { openDialog($('#search')); $('#searchInput').focus(); };
  $('#menuBtn').onclick = () => openDialog($('#menu'));
  $('#menu').onclick = e => { if (e.target === e.currentTarget || e.target.closest('a,[data-close]')) $('#menu').close(); };
  $('#searchResults').onclick = e => { if (e.target.closest('a')) $('#search').close(); };
  $('#searchInput').oninput = e => {
    const q = e.target.value.trim().toLowerCase();
    const found = q.length < 2 ? [] : [
      ...state.products.map(x => [x, 'product']), ...state.art.map(x => [x, 'art']),
    ].filter(([x]) => [x.name, x.title, x.category, x.technique, x.desc].join(' ').toLowerCase().includes(q)).slice(0, 12);
    mount($('#searchResults'), q.length >= 2 && !found.length ? html`<p class="empty">Nessun risultato per “${q}”.</p>` : found.map(([x, t]) => views.card(x, t)));
    app.afterRender($('#searchResults'));
  };

  let lastY = 0;
  addEventListener('scroll', () => {
    const h = $('#header');
    h.classList.toggle('scrolled', scrollY > 10);
    h.classList.toggle('away', scrollY > lastY && scrollY > 300);
    lastY = scrollY;
  }, { passive: true });

  // Ritorno da Stripe
  const q = new URLSearchParams(location.search);
  if (q.get('paid')) {
    app.cart.clear();
    history.replaceState(null, '', location.pathname + '#/ok/' + encodeURIComponent(q.get('paid')));
    render();
  }
}
start();