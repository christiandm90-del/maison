// Printful, Printify e Hoplix: catalogo, costi, spedizioni, mockup e invio ordini.
// Gli ordini vengono creati come BOZZE: la produzione si conferma sul sito del fornitore.
import { timingSafeEqual } from 'node:crypto';
import { db, HttpError, json, readJson } from './lib.js';
import * as hx from './hoplix.js';

async function call(base, path, token, options = {}, extra = {}) {
  const r = await fetch(base + path, {
    ...options,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'maison-store', ...extra },
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new HttpError(502, `Fornitore: ${data.error?.message || data.errors?.reason || data.message || r.status}`);
  return data;
}

function printful(path, options) {
  const token = process.env.PRINTFUL_TOKEN;
  if (!token) throw new HttpError(503, 'Printful non configurato (PRINTFUL_TOKEN).');
  const store = process.env.PRINTFUL_STORE_ID;
  return call('https://api.printful.com', path, token, options, store ? { 'X-PF-Store-Id': store } : {}).then(d => d.result);
}
function printify(path, options) {
  const token = process.env.PRINTIFY_TOKEN;
  if (!token) throw new HttpError(503, 'Printify non configurato (PRINTIFY_TOKEN).');
  return call('https://api.printify.com/v1', path, token, options);
}

export const guessType = name => {
  const n = String(name).toLowerCase();
  if (/hoodie|felpa|sweatshirt/.test(n)) return 'hoodie';
  if (/t-?shirt|\btee\b|magliett/.test(n)) return 'tshirt';
  if (/mug|tazza/.test(n)) return 'mug';
  if (/tote|bag|borsa/.test(n)) return 'bag';
  if (/poster|canvas|print|stampa/.test(n)) return 'poster';
  return 'other';
};
const id = v => { if (!/^\d{1,10}$/.test(v || '')) throw new HttpError(400, 'Identificativo non valido.'); return v; };

export async function catalog(url) {
  if (url.searchParams.get('provider') === 'hoplix') return json((await hx.catalog()).map(p => ({ ...p, type: guessType(p.name) })));
  if (url.searchParams.get('provider') === 'printify') {
    const list = await printify('/catalog/blueprints.json');
    return json(list.map(b => ({ id: b.id, name: `${b.title} · ${b.brand || ''} ${b.model || ''}`.trim(), image: b.images?.[0] || '', type: guessType(b.title) })));
  }
  const list = await printful('/products');
  return json(list.filter(p => !p.is_discontinued).map(p => ({ id: p.id, name: p.title || p.model, image: p.image || '', type: guessType(p.title || p.type_name) })));
}

export async function product(url) {
  if (url.searchParams.get('provider') === 'hoplix') return json(await hx.product(String(url.searchParams.get('id') || '').slice(0, 80)));
  const productId = id(url.searchParams.get('id'));
  if (url.searchParams.get('provider') === 'printify') {
    const providers = await printify(`/catalog/blueprints/${productId}/print_providers.json`);
    const chosen = providers.find(p => String(p.id) === url.searchParams.get('printProvider')) || providers[0];
    if (!chosen) throw new HttpError(404, 'Nessun fornitore di stampa per questo prodotto.');
    const data = await printify(`/catalog/blueprints/${productId}/print_providers/${chosen.id}/variants.json`);
    const areas = new Map();
    for (const v of data.variants || []) for (const p of v.placeholders || []) {
      const old = areas.get(p.position);
      if (!old || p.width > old.width) areas.set(p.position, { id: p.position, width: p.width, height: p.height });
    }
    return json({
      printProviders: providers.map(p => ({ id: p.id, name: p.title })), printProviderId: chosen.id,
      placements: [...areas.values()],
      variants: (data.variants || []).map(v => ({ id: v.id, color: v.options?.color || '', hex: '', size: v.options?.size || '', cost: null })),
    });
  }
  const data = await printful(`/products/${productId}`);
  const files = await printful(`/mockup-generator/printfiles/${productId}`).catch(() => null);
  const placements = [];
  if (files) {
    const sizes = new Map(files.printfiles.map(f => [f.printfile_id, f]));
    for (const [placement, fileId] of Object.entries(files.variant_printfiles?.[0]?.placements || {})) {
      const f = sizes.get(fileId);
      if (f) placements.push({ id: placement, name: files.available_placements?.[placement] || placement, width: f.width, height: f.height });
    }
  }
  return json({
    placements,
    variants: data.variants.map(v => ({ id: v.id, color: v.color || '', hex: v.color_code || '', size: v.size || '', cost: Number(v.price) || null, currency: data.product.currency || 'USD' })),
  });
}


/** Costo di spedizione del fornitore verso un paese, per un pezzo. ok:null = non verificabile. */
export async function quote(url) {
  const provider = url.searchParams.get('provider');
  const country = (url.searchParams.get('country') || 'IT').toUpperCase().slice(0, 2);
  const variant = url.searchParams.get('variant') || '';
  try {
    if (provider === 'printful') {
      const rates = await printful('/shipping/rates', { method: 'POST', body: JSON.stringify({ recipient: { country_code: country }, items: [{ variant_id: Number(id(variant)), quantity: 1 }], currency: 'EUR' }) });
      const best = (rates || []).map(r => ({ cost: Number(r.rate), days: r.minDeliveryDays ? `${r.minDeliveryDays}-${r.maxDeliveryDays}` : '', currency: r.currency || 'EUR' })).sort((a, b) => a.cost - b.cost)[0];
      return json(best ? { ok: true, ...best } : { ok: false, reason: 'Nessuna tariffa per questo paese.' });
    }
    if (provider === 'printify') {
      const data = await printify(`/catalog/blueprints/${id(url.searchParams.get('id'))}/print_providers/${id(url.searchParams.get('printProvider'))}/shipping.json`);
      const profiles = (data.profiles || []).filter(p => !p.variant_ids?.length || p.variant_ids.includes(Number(variant)));
      const p = profiles.find(x => x.countries?.includes(country)) || profiles.find(x => x.countries?.includes('REST_OF_THE_WORLD'));
      return json(p ? { ok: true, cost: (p.first_item?.cost || 0) / 100, currency: p.first_item?.currency || 'EUR', days: data.handling_time ? `lavorazione ${data.handling_time.value || ''} ${data.handling_time.unit || ''}`.trim() : '' } : { ok: false, reason: 'Il fornitore non spedisce in questo paese.' });
    }
    if (provider === 'hoplix') return json({ ok: null, reason: 'Hoplix: tariffe non verificabili automaticamente; inserisci il costo dal tuo listino.' });
  } catch (e) { return json({ ok: false, reason: e.message }); }
  throw new HttpError(400, 'Fornitore non valido.');
}

async function fileUrl(base, fileId) {
  const snap = await db().collection('printfiles').doc(fileId).get();
  if (!snap.exists) throw new HttpError(404, 'File di stampa mancante.');
  return `${base}/api/files/${fileId}?t=${snap.data().token}`;
}

/** Mockup fotografico di Printful: crea il lavoro, poi si controlla con GET. */
export async function mockupCreate(request, base) {
  const b = await readJson(request);
  const task = await printful(`/mockup-generator/create-task/${id(String(b.productId))}`, {
    method: 'POST',
    body: JSON.stringify({ variant_ids: (b.variantIds || []).slice(0, 4), format: 'jpg', files: await Promise.all((b.files || [{ placement: b.placement, fileId: b.fileId }]).slice(0, 6).map(async f => ({ placement: String(f.placement), image_url: await fileUrl(base, String(f.fileId)) }))) }),
  });
  return json({ task: task.task_key });
}

export async function mockupStatus(url) {
  const key = url.searchParams.get('task') || '';
  if (!/^[\w-]{5,80}$/.test(key)) throw new HttpError(400, 'Lavoro non valido.');
  const task = await printful(`/mockup-generator/task?task_key=${key}`);
  if (task.status === 'pending') return json({ status: 'pending' });
  if (task.status !== 'completed') throw new HttpError(502, task.error || 'Mockup non riuscito.');
  const images = [];
  for (const m of (task.mockups || []).slice(0, 3)) {
    const u = new URL(m.mockup_url);
    if (u.protocol !== 'https:') continue;
    const r = await fetch(u);
    const type = r.headers.get('content-type') || 'image/jpeg';
    if (r.ok && type.startsWith('image/')) images.push(`data:${type};base64,${Buffer.from(await r.arrayBuffer()).toString('base64')}`);
  }
  return json({ status: 'done', images: images.slice(0, 2) });
}

const COUNTRY = o => (o.country || 'IT').toUpperCase().slice(0, 2);

export async function fulfill(orderId, base) {
  const ref = db().collection('orders').doc(orderId);
  // Blocco per evitare due invii contemporanei dello stesso ordine
  const order = await db().runTransaction(async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpError(404, 'Ordine non trovato.');
    const o = snap.data();
    if (o.paymentStatus !== 'paid') throw new HttpError(409, 'Ordine non pagato: non viene inviato in produzione.');
    if (o.fulfillmentLock && Date.now() - o.fulfillmentLock < 120_000) throw new HttpError(409, 'Invio già in corso.');
    tx.update(ref, { fulfillmentLock: Date.now() });
    return o;
  });
  const fulfillment = { ...(order.fulfillment || {}) };
  try {
    const groups = { printful: [], printify: [], hoplix: [] };
    for (const item of order.items) if (item.pod) groups[item.pod.provider]?.push(item);
    if (!groups.printful.length && !groups.printify.length && !groups.hoplix.length) throw new HttpError(400, 'Nessun articolo Print on Demand: spedizione manuale.');
    const filesOf = item => item.pod.placements || { [item.pod.placement || 'front']: { fileId: item.pod.fileId } };
    const link = f => fileUrl(base, f.fileId);

    if (groups.printful.length && !fulfillment.printful) {
      const items = [];
      for (const i of groups.printful) {
        const files = [];
        for (const [placement, f] of Object.entries(filesOf(i))) files.push({ type: placement === 'front' ? 'default' : placement, url: await link(f) });
        items.push({ variant_id: i.pod.variantId, quantity: i.qty, retail_price: i.price.toFixed(2), files });
      }
      const created = await printful('/orders', {
        method: 'POST',
        body: JSON.stringify({
          external_id: orderId.slice(0, 32),
          recipient: { name: order.customerName, email: order.customerEmail, phone: order.customerPhone, address1: order.address, city: order.city, zip: order.cap, state_code: order.province || undefined, country_code: COUNTRY(order) },
          items,
        }),
      });
      fulfillment.printful = created.id;
      await ref.update({ fulfillment });
    }
    if (groups.printify.length && !fulfillment.printify) {
      const shop = process.env.PRINTIFY_SHOP_ID;
      if (!shop) throw new HttpError(503, 'Manca PRINTIFY_SHOP_ID.');
      const lines = [];
      for (const i of groups.printify) {
        const print_areas = {};
        for (const [placement, f] of Object.entries(filesOf(i))) print_areas[placement] = await link(f);
        lines.push({ blueprint_id: Number(i.pod.blueprintId), print_provider_id: Number(i.pod.printProviderId), variant_id: i.pod.variantId, quantity: i.qty, print_areas });
      }
      const [first, ...rest] = (order.customerName || 'Cliente').split(' ');
      const created = await printify(`/shops/${shop}/orders.json`, {
        method: 'POST',
        body: JSON.stringify({
          external_id: orderId, line_items: lines, shipping_method: 1, send_shipping_notification: false,
          address_to: { first_name: first, last_name: rest.join(' ') || first, email: order.customerEmail, phone: order.customerPhone || '', country: COUNTRY(order), region: order.province || '', address1: order.address, city: order.city, zip: order.cap },
        }),
      });
      fulfillment.printify = created.id;
      await ref.update({ fulfillment });
    }
    if (groups.hoplix.length && !fulfillment.hoplix) {
      const items = groups.hoplix.map(i => ({ ...i, pod: { ...i.pod, placements: filesOf(i), catalogId: i.pod.blueprintId } }));
      const args = { orderId, order, items, fileUrl: fileId => fileUrl(base, fileId) };
      await hx.createOrder({ ...args, test: true }); // prova a secco: se i dati sono sbagliati l'errore compare qui e nulla viene prodotto
      const created = await hx.createOrder(args);
      fulfillment.hoplix = created.order_id || created.id || created.order?.id || created.reference || 'inviato';
    }
    await ref.update({ fulfillment, fulfillmentError: null, fulfillmentLock: null, status: 'processing' });
    return fulfillment;
  } catch (e) {
    await ref.update({ fulfillment, fulfillmentError: e.message, fulfillmentLock: null });
    throw e;
  }
}

/** Serve il file di stampa al fornitore, solo con il codice segreto corretto. */
export async function serveFile(fileId, token) {
  if (!/^[a-z0-9]{10,60}$/i.test(fileId)) throw new HttpError(404, 'File non trovato.');
  const snap = await db().collection('printfiles').doc(fileId).get();
  const meta = snap.data();
  const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };
  if (!meta || !token || !same(meta.token, token)) throw new HttpError(404, 'File non trovato.');
  let i = 0;
  const stream = new ReadableStream({
    async pull(controller) {
      if (i >= meta.chunks) return controller.close();
      const chunk = await db().collection('printchunks').doc(`${fileId}_${i++}`).get();
      // ogni blocco è base64 con lunghezza multipla di 4: si decodifica da solo
      controller.enqueue(new Uint8Array(Buffer.from(chunk.data().data, 'base64')));
    },
  });
  return new Response(stream, { headers: { 'Content-Type': meta.mime === 'image/png' ? 'image/png' : 'image/jpeg', 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff' } });
}