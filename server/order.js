// Ricostruzione dell'ordine dai dati veri e conferma del pagamento (logica senza rete).
import { totals, toCents, available, couponValid } from '../public/assets/js/core/pricing.js';
import { HttpError } from './lib.js';

/** `catalog`: Map "tipo:id" -> {item, spec}. I prezzi del browser non vengono mai letti. */
export function buildLines(requested, catalog, { zoneId = null, providers = null } = {}) {
  if (!Array.isArray(requested) || !requested.length || requested.length > 30) throw new HttpError(400, 'Carrello non valido.');
  const wanted = new Map();
  return requested.map(r => {
    const type = r.type === 'art' ? 'art' : 'product';
    const found = catalog.get(type + ':' + r.id);
    if (!found) throw new HttpError(409, 'Un articolo non è più disponibile: aggiorna il carrello.');
    const { item, spec } = found;
    const name = item.name || item.title;
    if (item.hidden) throw new HttpError(409, `${name} non è al momento in vendita.`);
    const qty = Number(r.qty);
    if (!Number.isInteger(qty) || qty < 1 || qty > 20) throw new HttpError(400, 'Quantità non valida.');
    const size = item.sizes?.length ? r.size : null;
    if (item.sizes?.length && !item.sizes.includes(size)) throw new HttpError(400, `Scegli una taglia per ${name}.`);
    const color = item.colors?.length ? r.color : null;
    if (item.colors?.length && !item.colors.includes(color)) throw new HttpError(400, `Scegli un colore per ${name}.`);
    const stockKey = `${type}:${r.id}:${size || ''}`;
    wanted.set(stockKey, (wanted.get(stockKey) || 0) + qty);
    if (wanted.get(stockKey) > available(item, size)) throw new HttpError(409, `${name}: quantità non disponibile.`);
    const unitCents = toCents(item.price);
    if (unitCents < 1) throw new HttpError(409, `${name} non è acquistabile.`);

    let pod = null;
    if (spec?.provider) {
      if (providers && !providers[spec.provider]) throw new HttpError(409, `${name}: la produzione non è al momento disponibile.`);
      if (zoneId && (spec.blockedZones || []).includes(zoneId)) throw new HttpError(409, `${name} non è spedibile verso il paese scelto.`);
      const variantId = spec.variants?.[`${color || ''}|${size || ''}`];
      if (!variantId) throw new HttpError(409, `${name}: variante non disponibile.`);
      const placements = spec.placements || (spec.fileId ? { [spec.placement || 'front']: { fileId: spec.fileId, fileToken: spec.fileToken } } : {});
      if (!Object.keys(placements).length) throw new HttpError(409, `${name}: file di stampa mancante.`);
      pod = { provider: spec.provider, variantId, placements, blueprintId: spec.catalogId ?? null, printProviderId: spec.printProviderId ?? null };
    }
    const unitCost = spec ? (spec.costs?.[`${color || ''}|${size || ''}`] ?? spec.cost ?? null) : null;
    return { id: r.id, type, name, qty, size, color, colorName: item.colorNames?.[color] || null, unitCents, price: unitCents / 100, unitCost, shipCost: spec?.shipCosts?.[zoneId] ?? null, pod };
  });
}

export function priceOrder(lines, settings, coupons, code, country = 'IT') {
  let coupon = null;
  if (code) {
    coupon = (coupons || []).find(c => c.code === String(code).trim().toUpperCase());
    if (!couponValid(coupon)) throw new HttpError(400, 'Codice sconto non valido o scaduto.');
  }
  return { ...totals(lines, settings, coupon, country), coupon };
}

/** Segna l'ordine pagato e scala le scorte, una sola volta anche se Stripe ripete l'avviso. */
export async function markPaid(firestore, orderId, patch) {
  const ref = firestore.collection('orders').doc(orderId);
  return firestore.runTransaction(async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists) return null;
    const order = snap.data();
    if (order.paymentStatus === 'paid') return null;

    const refs = new Map();
    for (const l of order.items) refs.set(`${l.type}/${l.id}`, firestore.collection(l.type === 'art' ? 'art' : 'products').doc(l.id));
    const docs = new Map();
    for (const [key, r] of refs) docs.set(key, (await tx.get(r)).data());

    let oversold = false;
    const updates = new Map();
    for (const l of order.items) {
      const key = `${l.type}/${l.id}`;
      const item = docs.get(key);
      if (!item) continue;
      const left = available(item, l.size);
      if (!Number.isFinite(left)) continue;
      if (left < l.qty) oversold = true;
      const next = Math.max(0, left - l.qty);
      if (l.size && item.stockBySize && Object.keys(item.stockBySize).length) item.stockBySize = { ...item.stockBySize, [l.size]: next };
      else item.stock = next;
      updates.set(key, item);
    }
    for (const [key, item] of updates) {
      const change = {};
      if (item.stockBySize) change.stockBySize = item.stockBySize;
      if (item.stock !== undefined) change.stock = item.stock;
      tx.update(refs.get(key), change);
    }
    const mismatch = patch.amountPaid != null && Math.abs(patch.amountPaid - order.total) > 0.011;
    tx.update(ref, { ...patch, paymentStatus: 'paid', paidAt: new Date().toISOString(), oversold, ...(mismatch ? { amountMismatch: true } : {}) });
    return { ...order, ...patch };
  });
}

/** Sessione di pagamento scaduta: l'ordine non pagato viene chiuso (non tocca mai ordini già pagati). */
export async function expireOrder(firestore, orderId) {
  const ref = firestore.collection('orders').doc(orderId);
  return firestore.runTransaction(async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists || snap.data().paymentStatus !== 'unpaid') return false;
    tx.update(ref, { paymentStatus: 'expired', status: 'cancelled', cancelledAt: new Date().toISOString() });
    return true;
  });
}

/** Rimborso totale: stato "rimborsato" e merce rimessa a magazzino (una sola volta). Un rimborso parziale è solo segnalato. */
export async function refundOrder(firestore, orderId, { full = true, amount = 0 } = {}) {
  const ref = firestore.collection('orders').doc(orderId);
  return firestore.runTransaction(async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists) return false;
    const order = snap.data();
    if (order.paymentStatus !== 'paid' && order.paymentStatus !== 'partially_refunded') return false;
    if (!full) { tx.update(ref, { paymentStatus: 'partially_refunded', refundedAmount: amount, refundedAt: new Date().toISOString() }); return true; }
    const refs = new Map(), docs = new Map();
    for (const l of order.items) { const k = `${l.type}/${l.id}`; if (!refs.has(k)) refs.set(k, firestore.collection(l.type === 'art' ? 'art' : 'products').doc(l.id)); }
    for (const [k, r] of refs) docs.set(k, (await tx.get(r)).data());
    const changed = new Set();
    for (const l of order.items) {
      const k = `${l.type}/${l.id}`, item = docs.get(k);
      if (!item) continue;
      if (l.size && item.stockBySize && Object.keys(item.stockBySize).length && Number.isFinite(item.stockBySize[l.size])) item.stockBySize = { ...item.stockBySize, [l.size]: item.stockBySize[l.size] + l.qty };
      else if (Number.isFinite(item.stock)) item.stock += l.qty;
      else continue;
      changed.add(k);
    }
    for (const k of changed) { const it = docs.get(k), c = {}; if (it.stockBySize) c.stockBySize = it.stockBySize; if (Number.isFinite(it.stock)) c.stock = it.stock; tx.update(refs.get(k), c); }
    tx.update(ref, { paymentStatus: 'refunded', status: 'refunded', refundedAmount: order.total, refundedAt: new Date().toISOString() });
    return true;
  });
}