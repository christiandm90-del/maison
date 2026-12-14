import { db, stripe, siteUrl, json, readJson, HttpError } from './lib.js';
import { buildLines, priceOrder, markPaid, expireOrder, refundOrder } from './order.js';
import { fulfill } from './pod.js';
import { COUNTRIES as COUNTRY_NAMES, zoneFor } from '../public/assets/js/core/pricing.js';
import { configured as hoplixOn } from './hoplix.js';

const providersOn = () => ({
  printful: !!process.env.PRINTFUL_TOKEN, printify: !!(process.env.PRINTIFY_TOKEN && process.env.PRINTIFY_SHOP_ID), hoplix: hoplixOn(),
});
function destination(settings, requested) {
  const country = String(requested || 'IT').toUpperCase();
  const zone = COUNTRY_NAMES[country] ? zoneFor(settings, country) : null;
  if (!zone) throw new HttpError(400, 'Non spediamo verso questo paese.');
  return { country, zone };
}

async function load(items) {
  const firestore = db();
  const catalog = new Map();
  for (const r of Array.isArray(items) ? items.slice(0, 30) : []) {
    const type = r?.type === 'art' ? 'art' : 'product';
    if (typeof r?.id !== 'string' || !/^[\w-]{1,100}$/.test(r.id) || catalog.has(type + ':' + r.id)) continue;
    const [item, spec] = await Promise.all([
      firestore.collection(type === 'art' ? 'art' : 'products').doc(r.id).get(),
      firestore.collection('podspecs').doc(r.id).get(),
    ]);
    if (item.exists) catalog.set(type + ':' + r.id, { item: item.data(), spec: spec.data() || null });
  }
  const [settings, secret] = await Promise.all([
    firestore.collection('settings').doc('store').get(),
    firestore.collection('private').doc('store').get(),
  ]);
  return { catalog, settings: settings.data() || {}, coupons: secret.data()?.coupons || [] };
}

export async function couponPreview(request) {
  const body = await readJson(request);
  const { catalog, settings, coupons } = await load(body.items);
  const { country, zone } = destination(settings, body.country);
  const { discount } = priceOrder(buildLines(body.items, catalog, { zoneId: zone.id }), settings, coupons, body.code, country);
  return json({ discount });
}

export async function createCheckout(request) {
  const body = await readJson(request);
  const client = stripe();
  const { catalog, settings, coupons } = await load(body.items);
  const { country, zone } = destination(settings, body.country);
  const lines = buildLines(body.items, catalog, { zoneId: zone.id, providers: providersOn() });
  const sum = priceOrder(lines, settings, coupons, body.coupon, country);
  if (sum.total < 50) throw new HttpError(400, 'Il totale deve essere di almeno 0,50 €.');

  const ref = db().collection('orders').doc();
  const base = siteUrl(request);
  const orderDoc = {
    createdAt: new Date().toISOString(), status: 'pending', paymentStatus: 'unpaid',
    items: lines, country, zone: zone.id, coupon: sum.coupon?.code || null, subtotal: sum.subtotal / 100, discount: sum.discount / 100, shipping: sum.shipping / 100, total: sum.total / 100,
  };
  await ref.set(orderDoc); // prima l'ordine, poi il pagamento: il webhook trova sempre l'ordine
  let session;
  try {
    const discounts = [];
    if (sum.discount) {
      const c = await client.coupons.create({ amount_off: sum.discount, currency: 'eur', duration: 'once', max_redemptions: 1, name: sum.coupon.code });
      discounts.push({ coupon: c.id });
    }
    session = await client.checkout.sessions.create({
      mode: 'payment',
      locale: 'it',
      line_items: lines.map(l => ({
        quantity: l.qty,
        price_data: { currency: 'eur', unit_amount: l.unitCents, product_data: { name: [l.name, l.size, l.colorName].filter(Boolean).join(' · ') } },
      })),
      ...(discounts.length ? { discounts } : {}),
      shipping_address_collection: { allowed_countries: [country] },
      phone_number_collection: { enabled: true },
      shipping_options: [{ shipping_rate_data: { type: 'fixed_amount', display_name: `${sum.shipping ? 'Spedizione' : 'Spedizione gratuita'} · ${zone.name}`, fixed_amount: { amount: sum.shipping, currency: 'eur' } } }],
      metadata: { orderId: ref.id },
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      success_url: `${base}/?paid=${ref.id}`,
      cancel_url: `${base}/#/shop`,
    });
  } catch (e) { await ref.delete().catch(() => {}); throw e; }
  await ref.update({ stripeSession: session.id });
  return json({ url: session.url });
}

export async function stripeWebhook(request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) throw new HttpError(503, 'Webhook non configurato.');
  const raw = await request.text();
  let event;
  try { event = await stripe().webhooks.constructEventAsync(raw, request.headers.get('stripe-signature') || '', secret); }
  catch { throw new HttpError(400, 'Firma non valida.'); }

  const session = event.data.object;
  if (event.type === 'checkout.session.expired' && session.metadata?.orderId) await expireOrder(db(), session.metadata.orderId);
  if (event.type === 'charge.refunded' || event.type === 'charge.dispute.created') {
    const charge = event.data.object, pi = charge.payment_intent || charge.id;
    const found = await db().collection('orders').where('paymentIntent', '==', pi).limit(1).get();
    if (!found.empty) {
      const full = event.type === 'charge.dispute.created' || (charge.amount_refunded || 0) >= (charge.amount || 0);
      await refundOrder(db(), found.docs[0].id, { full, amount: (charge.amount_refunded || 0) / 100 });
    }
    return json({ received: true });
  }
  const paid = (event.type === 'checkout.session.completed' && session.payment_status === 'paid') || event.type === 'checkout.session.async_payment_succeeded';
  if (paid && session.metadata?.orderId) {
    const shipping = session.collected_information?.shipping_details || session.shipping_details || session.customer_details || {};
    const a = shipping.address || {};
    const order = await markPaid(db(), session.metadata.orderId, {
      paymentIntent: typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id || null,
      amountPaid: (session.amount_total ?? 0) / 100,
      customerName: shipping.name || session.customer_details?.name || '',
      customerEmail: session.customer_details?.email || '',
      customerPhone: session.customer_details?.phone || '',
      address: [a.line1, a.line2].filter(Boolean).join(', '), city: a.city || '', cap: a.postal_code || '', province: a.state || '', country: a.country || '',
    });
    // Invio automatico (opzionale). Un errore qui non fa fallire il webhook: si può ritentare dal pannello.
    if (order && process.env.AUTO_FULFILL === 'true') {
      await fulfill(session.metadata.orderId, siteUrl(request)).catch(e => console.error('Evasione automatica fallita:', e.message));
    }
  }
  return json({ received: true });
}