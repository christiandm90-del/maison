// Carrello e passaggio al pagamento. Il browser invia solo codici e quantità:
// i prezzi veri li ricalcola il server.
import { html, mount, money, icon, toast, $, uid, safeSrc } from '../core/util.js';
import { totals, toCents, available, couponValid, zonesOf, zoneFor, COUNTRIES } from '../core/pricing.js';
import { isDemo } from '../core/data.js';
import { hydrate } from '../core/media.js';

const KEY = 'maison_cart_v2';
const readCart = () => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } };

export function createCart(app) {
  let lines = readCart();
  let code = '', demoCoupon = null, serverDiscount = null, busy = false;
  let country = (() => { try { return localStorage.getItem('maison_country') || 'IT'; } catch { return 'IT'; } })();
  const shipTo = () => [...new Set(zonesOf(app.state.settings).flatMap(z => z.countries))];
  const currentCountry = () => shipTo().includes(country) ? country : shipTo().includes('IT') ? 'IT' : shipTo()[0];
  const dialog = $('#cart');

  const find = l => (l.type === 'art' ? app.state.art : app.state.products).find(x => x.id === l.id);
  const detailed = () => lines.map(l => ({ ...l, item: find(l) })).filter(l => l.item)
    .map(l => ({ ...l, unitCents: toCents(l.item.price), name: l.item.name || l.item.title }));
  const save = () => { localStorage.setItem(KEY, JSON.stringify(lines)); serverDiscount = null; badge(); if (dialog.open) render(); };

  function badge() {
    const el = $('#cartCount');
    const n = lines.reduce((s, l) => s + l.qty, 0);
    el.hidden = !n; el.textContent = n;
  }

  function add(item, { type = 'product', size = null, color = null, qty = 1 } = {}) {
    const key = [type, item.id, size, color].join('|');
    const existing = lines.find(l => l.key === key);
    const inCart = lines.filter(l => l.id === item.id && l.size === size).reduce((s, l) => s + l.qty, 0);
    if (inCart + qty > available(item, size)) { toast('Hai già nel carrello tutti i pezzi disponibili', 'error'); return false; }
    if (existing) existing.qty += qty;
    else lines.push({ key, id: item.id, type, size, color, qty });
    save();
    const el = $('#cartCount'); el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump');
    return true;
  }

  function render() {
    const rows = detailed();
    const s = app.state.settings;
    const ctry = currentCountry();
    const t = totals(rows, s, demoCoupon, ctry);
    const discount = serverDiscount ?? t.discount;
    const zone = zoneFor(s, ctry);
    const threshold = toCents(zone?.freeThreshold);
    mount(dialog, html`
      <div class="drawer-head"><h2>Carrello</h2><button class="icon-btn" data-act="close" aria-label="Chiudi">${icon('close')}</button></div>
      <div class="drawer-body">
        ${!rows.length ? html`<div class="empty">${icon('bag', 40)}<p>Il carrello è vuoto.</p><p><a class="link" href="#/shop" data-act="close">Guarda la collezione</a></p></div>` : rows.map(l => html`
          <div class="line">
            <div class="media loading">${l.item.image ? html`<img data-media="${l.item.image}" alt="">` : html`<span class="noimg">${icon('image')}</span>`}</div>
            <div>
              <div class="card-name">${l.name}</div>
              <div class="card-meta">${[l.size && 'Taglia ' + l.size, l.color && 'Colore ' + (l.item.colorNames?.[l.color] || l.color)].filter(Boolean).join(' · ')}</div>
              <div class="line-foot">
                <div class="qty"><button data-act="dec" data-key="${l.key}" aria-label="Meno">−</button><span>${l.qty}</span><button data-act="inc" data-key="${l.key}" aria-label="Più">+</button></div>
                <span class="price">${money(l.unitCents * l.qty / 100)}</span>
              </div>
              <button class="link muted" data-act="del" data-key="${l.key}">Rimuovi</button>
            </div>
          </div>`)}
      </div>
      ${rows.length ? html`<div class="drawer-foot">
        ${threshold ? html`<div class="card-meta">${t.subtotal >= threshold ? 'Hai la spedizione gratuita' : `Ti mancano ${money((threshold - t.subtotal) / 100)} per la spedizione gratuita`}</div><div class="meter"><i style="width:${Math.min(100, t.subtotal / threshold * 100)}%"></i></div>` : ''}
        <form class="coupon" data-form="coupon"><input class="input" name="code" placeholder="Codice sconto" value="${code}" aria-label="Codice sconto"><button class="btn btn-ghost">Applica</button></form>
        <label class="field ship-to">Spedisci in<select data-country>${shipTo().map(k => html`<option value="${k}" ${k === ctry ? 'selected' : ''}>${COUNTRIES[k] || k}</option>`)}</select></label>
        <div class="sum"><span>Subtotale</span><span>${money(t.subtotal / 100)}</span></div>
        ${discount ? html`<div class="sum"><span>Sconto ${code}</span><span>−${money(discount / 100)}</span></div>` : ''}
        <div class="sum"><span>Spedizione${zone?.days ? html` <small class="muted">· ${zone.days}</small>` : ''}</span><span>${t.shipping ? money(t.shipping / 100) : 'Gratuita'}</span></div>
        <div class="sum total"><span>Totale</span><span>${money((t.subtotal - discount + t.shipping) / 100)}</span></div>
        <button class="btn btn-block" data-act="checkout" aria-busy="${busy}" ${busy ? 'disabled' : ''}>${isDemo ? 'Simula l’ordine (demo)' : 'Vai al pagamento'}</button>
        <p class="fine">${isDemo ? 'Modalità demo: non viene addebitato nulla.' : 'Indirizzo e carta si inseriscono nella pagina sicura di Stripe.'}</p>
      </div>` : ''}`);
    hydrate(app.db, dialog);
    app.fadeImages(dialog);
  }

  async function applyCoupon(value) {
    code = value.trim().toUpperCase(); demoCoupon = null; serverDiscount = null;
    if (!code) return render();
    try {
      if (isDemo) {
        const c = (await app.db.get('private', 'store'))?.coupons?.find(x => x.code === code);
        if (!couponValid(c)) throw new Error('Codice non valido');
        demoCoupon = c;
      } else {
        const res = await api('coupon', { code, items: payload(), country: currentCountry() });
        serverDiscount = res.discount;
      }
      toast('Codice applicato');
    } catch (e) { code = ''; toast(e.message, 'error'); }
    render();
  }

  const payload = () => lines.map(({ id, type, size, color, qty }) => ({ id, type, size, color, qty }));

  async function api(path, body) {
    const r = await fetch('/api/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || 'I pagamenti non sono ancora disponibili. Riprova più tardi.');
    return data;
  }

  async function checkout() {
    busy = true; render();
    try {
      if (isDemo) {
        const rows = detailed();
        const t = totals(rows, app.state.settings, demoCoupon, currentCountry());
        const id = 'DEMO-' + uid().slice(-6).toUpperCase();
        await app.db.set('orders', id, {
          createdAt: new Date().toISOString(), status: 'pending', paymentStatus: 'paid', demo: true, total: t.total / 100,
          customerName: 'Cliente di prova', customerEmail: 'prova@example.com', country: currentCountry(),
          items: rows.map(l => ({ id: l.id, type: l.type, name: l.name, qty: l.qty, price: l.unitCents / 100, size: l.size })),
        });
        lines = []; save(); dialog.close(); location.hash = '#/ok/' + id;
      } else {
        const { url } = await api('checkout', { items: payload(), coupon: code || null, country: currentCountry() });
        if (!/^https:\/\/checkout\.stripe\.com\//.test(url)) throw new Error('Indirizzo di pagamento non valido');
        location.href = url;
      }
    } catch (e) { toast(e.message, 'error'); }
    busy = false; if (dialog.open) render();
  }

  dialog.addEventListener('click', e => {
    if (e.target === dialog) return dialog.close();
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const line = lines.find(l => l.key === b.dataset.key);
    if (b.dataset.act === 'close') dialog.close();
    else if (b.dataset.act === 'checkout') checkout();
    else if (line) {
      if (b.dataset.act === 'del') lines = lines.filter(l => l !== line);
      else if (b.dataset.act === 'dec') line.qty = Math.max(1, line.qty - 1);
      else if (find(line) && line.qty + 1 > available(find(line), line.size)) return toast('Non ci sono altri pezzi', 'error');
      else line.qty++;
      save();
    }
  });
  dialog.addEventListener('change', e => {
    if (!e.target.matches('[data-country]')) return;
    country = e.target.value; serverDiscount = null;
    try { localStorage.setItem('maison_country', country); } catch { /* facoltativo */ }
    if (code && !isDemo) applyCoupon(code); else render();
  });
  dialog.addEventListener('submit', e => { e.preventDefault(); applyCoupon(e.target.elements.code.value); });

  badge();
  return {
    add,
    open() { render(); if (!dialog.open) dialog.showModal(); },
    refresh() { if (dialog.open) render(); },
    clear() { lines = []; save(); },
  };
}
