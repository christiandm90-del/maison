import test from 'node:test';
import assert from 'node:assert/strict';
import { markPaid, expireOrder, refundOrder } from '../server/order.js';

// Firestore finto, quanto basta per le transazioni.
function fake(data) {
  const ref = (col, id) => ({ col, id });
  const get = r => data[r.col + '/' + r.id];
  return {
    data,
    collection: col => ({ doc: id => ref(col, id) }),
    runTransaction: async fn => fn({
      get: async r => ({ exists: !!get(r), data: () => get(r) && structuredClone(get(r)) }),
      update: (r, c) => { data[r.col + '/' + r.id] = { ...get(r), ...c }; },
    }),
  };
}
const order = (extra = {}) => ({ paymentStatus: 'unpaid', total: 30, items: [{ type: 'product', id: 'p1', size: 'M', qty: 2 }], ...extra });
const stock = () => ({ 'products/p1': { stockBySize: { S: 1, M: 5 } } });

test('pagamento: scorta scalata una sola volta (webhook ripetuto)', async () => {
  const f = fake({ 'orders/o1': order(), ...stock() });
  assert.ok(await markPaid(f, 'o1', { amountPaid: 30 }));
  assert.equal(await markPaid(f, 'o1', {}), null);
  assert.equal(f.data['products/p1'].stockBySize.M, 3);
  assert.equal(f.data['orders/o1'].amountMismatch, undefined);
});
test('importo pagato diverso dal totale viene segnalato; venduto oltre scorta pure', async () => {
  const f = fake({ 'orders/o1': order({ items: [{ type: 'product', id: 'p1', size: 'S', qty: 2 }] }), ...stock() });
  await markPaid(f, 'o1', { amountPaid: 10 });
  assert.equal(f.data['orders/o1'].amountMismatch, true);
  assert.equal(f.data['orders/o1'].oversold, true);
  assert.equal(f.data['products/p1'].stockBySize.S, 0);
});
test('sessione scaduta: chiude solo ordini non pagati', async () => {
  const f = fake({ 'orders/a': order(), 'orders/b': order({ paymentStatus: 'paid' }) });
  assert.equal(await expireOrder(f, 'a'), true);
  assert.equal(f.data['orders/a'].status, 'cancelled');
  assert.equal(await expireOrder(f, 'b'), false);
  assert.equal(f.data['orders/b'].paymentStatus, 'paid');
});
test('rimborso totale: scorta ripristinata una volta sola', async () => {
  const f = fake({ 'orders/o1': order(), ...stock() });
  await markPaid(f, 'o1', {});
  assert.equal(await refundOrder(f, 'o1'), true);
  assert.equal(f.data['products/p1'].stockBySize.M, 5);
  assert.equal(f.data['orders/o1'].status, 'refunded');
  assert.equal(await refundOrder(f, 'o1'), false);
  assert.equal(f.data['products/p1'].stockBySize.M, 5);
});
test('rimborso parziale: solo segnalato, scorta invariata; ordine non pagato ignorato', async () => {
  const f = fake({ 'orders/o1': order(), 'orders/o2': order(), ...stock() });
  await markPaid(f, 'o1', {});
  await refundOrder(f, 'o1', { full: false, amount: 5 });
  assert.equal(f.data['orders/o1'].paymentStatus, 'partially_refunded');
  assert.equal(f.data['products/p1'].stockBySize.M, 3);
  assert.equal(await refundOrder(f, 'o2'), false);
});
