import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLines, priceOrder } from '../server/order.js';
import { totals, available, couponValid, zoneFor, DEFAULT_ZONES } from '../public/assets/js/core/pricing.js';
import { handle } from '../server/router.js';
import { margin, suggestPrice } from '../public/assets/js/core/finance.js';
import { checkProduct, blocking } from '../public/assets/js/core/readiness.js';
import { html, esc, titleHtml, safeSrc } from '../public/assets/js/core/util.js';

const cat = new Map([
  ['product:p1', { item: { name: 'Tee', price: 30, sizes: ['S', 'M'], colors: ['#fff'], stockBySize: { S: 1, M: 5 } }, spec: { provider: 'printful', variants: { '#fff|M': 77 }, fileId: 'f', fileToken: 't', catalogId: 71 } }],
  ['art:a1', { item: { title: 'Opera', price: 80 }, spec: null }],
]);

test('il prezzo non arriva mai dal browser', () => {
  const [l] = buildLines([{ id: 'p1', type: 'product', size: 'M', color: '#fff', qty: 2, price: 0.01 }], cat);
  assert.equal(l.unitCents, 3000);
  assert.equal(l.pod.variantId, 77);
});
test('taglia, quantità e scorta vengono controllate', () => {
  assert.throws(() => buildLines([{ id: 'p1', type: 'product', size: 'XL', color: '#fff', qty: 1 }], cat), /taglia/i);
  assert.throws(() => buildLines([{ id: 'p1', type: 'product', size: 'S', color: '#fff', qty: 2 }], cat), /disponibile/);
  assert.throws(() => buildLines([{ id: 'p1', type: 'product', size: 'M', color: '#fff', qty: 0 }], cat), /Quantità/);
  assert.throws(() => buildLines([{ id: 'zz', type: 'product', qty: 1 }], cat), /disponibile/);
  assert.throws(() => buildLines([], cat));
});
test('totali, spedizione gratuita e coupon', () => {
  const s = { shippingCost: 5.9, shippingFreeThreshold: 80 };
  assert.deepEqual(totals([{ unitCents: 3000, qty: 1 }], s), { subtotal: 3000, discount: 0, shipping: 590, total: 3590, zone: 'all' });
  assert.equal(totals([{ unitCents: 8000, qty: 1 }], s).shipping, 0);
  const c = { code: 'X', type: 'percent', value: 10, active: true };
  assert.equal(totals([{ unitCents: 3000, qty: 1 }], s, c).discount, 300);
  assert.equal(couponValid({ ...c, expiry: '2000-01-01' }), false);
  assert.throws(() => priceOrder([{ unitCents: 100, qty: 1 }], s, [c], 'NOPE'), /Codice/);
  assert.equal(priceOrder([{ unitCents: 3000, qty: 1 }], s, [c], ' x ').discount, 300);
});
test('scorte', () => {
  assert.equal(available({ stock: 3 }), 3);
  assert.equal(available({}), Infinity);
  assert.equal(available({ stockBySize: { S: 2 } }, 'S'), 2);
});
test('router: percorsi sconosciuti e rotte admin senza token', async () => {
  assert.equal((await handle(new Request('http://x/api/nope'))).status, 404);
  const r = await handle(new Request('http://x/api/orders/fulfill', { method: 'POST', body: '{}' }));
  assert.equal(r.status, 401);
  assert.equal((await handle(new Request('http://x/api/health'))).status, 200);
});
test('escape HTML', () => {
  const evil = '<img src=x onerror=alert(1)>';
  assert.ok(!html`<p>${evil}</p>`.toString().includes('<img'));
  assert.equal(esc('"&'), '&quot;&amp;');
  assert.ok(!String(titleHtml('<script>x</script><em>ok</em>')).includes('<script'));
  assert.equal(safeSrc('javascript:alert(1)'), '');
});

test('spedizione per zona e paese non servito', () => {
  const s = { shippingZones: DEFAULT_ZONES };
  assert.equal(totals([{ unitCents: 3000, qty: 1 }], s, null, 'IT').shipping, 490);
  assert.equal(totals([{ unitCents: 9000, qty: 1 }], s, null, 'IT').shipping, 0);
  assert.equal(totals([{ unitCents: 3000, qty: 1 }], s, null, 'DE').shipping, 790);
  assert.equal(zoneFor(s, 'JP'), null);
});
test('i prodotti nascosti o in zona bloccata non si comprano', () => {
  const c = new Map([['product:p1', { item: { name: 'T', price: 30, hidden: true }, spec: null }], ['product:p2', { item: { name: 'U', price: 30 }, spec: { provider: 'hoplix', variants: { '|': 1 }, placements: { front: { fileId: 'f' } }, blockedZones: ['world'] } }]]);
  assert.throws(() => buildLines([{ id: 'p1', type: 'product', qty: 1 }], c), /vendita/);
  assert.throws(() => buildLines([{ id: 'p2', type: 'product', qty: 1 }], c, { zoneId: 'world' }), /spedibile/);
  assert.throws(() => buildLines([{ id: 'p2', type: 'product', qty: 1 }], c, { zoneId: 'it', providers: { hoplix: false } }), /produzione/);
  assert.equal(buildLines([{ id: 'p2', type: 'product', qty: 1 }], c, { zoneId: 'it', providers: { hoplix: true } })[0].pod.provider, 'hoplix');
});
test('margine e controllo di pubblicazione', () => {
  const m = margin({ price: 29, cost: 12.5, shipPaid: 4.95, shipCharged: 4.9 }, {});
  assert.equal(m.profit, 9.58);
  const p = suggestPrice({ cost: 12.5, shipPaid: 4.95, shipCharged: 4.9, target: 30 }, {});
  assert.ok(margin({ price: p, cost: 12.5, shipPaid: 4.95, shipCharged: 4.9 }, {}).margin >= 30);
  const spec = { provider: 'printful', variants: { 'a|M': 1 }, placements: { front: { fileId: 'x' } }, cost: 25, shipCosts: { all: 5 } };
  const item = { name: 'T', price: 20, images: ['x'] };
  assert.ok(blocking(checkProduct(item, spec, { health: { printful: true }, settings: {} })).some(i => /perdita/.test(i.text)));
  assert.ok(blocking(checkProduct({ ...item, price: 60 }, spec, { health: { printful: false }, settings: {} })).some(i => /non è collegato/.test(i.text)));
  assert.equal(blocking(checkProduct({ ...item, price: 60 }, spec, { health: { printful: true }, settings: {} })).length, 0);
});
