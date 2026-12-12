// Hoplix (produzione e spedizione dall'Italia). API REST v1: ogni chiamata è una POST JSON con chiavi nel corpo.
// ATTENZIONE: i nomi degli endpoint e l'autenticazione sono confermati; i nomi dei campi di prodotti e ordini
// sono ricostruiti in modo tollerante perché la documentazione ufficiale non era consultabile.
// Se Hoplix risponde con un errore di campo, si corregge SOLO la sezione FIELDS qui sotto.
import { HttpError } from './lib.js';

const BASE = 'https://api.hoplix.com/v1/';

export const FIELDS = {
  orderRef: 'order_reference',
  shipping: 'shipping_info',
  items: 'products',
  // chiave del prodotto/variante nell'ordine e dei file di stampa
  itemVariant: 'variant_id', itemProduct: 'product_id', itemQty: 'quantity', itemFiles: 'files',
};

export const configured = () => !!(process.env.HOPLIX_API_KEY && process.env.HOPLIX_SECRET_KEY);

export async function hoplix(endpoint, body = {}) {
  if (!configured()) throw new HttpError(503, 'Hoplix non configurato (HOPLIX_API_KEY e HOPLIX_SECRET_KEY).');
  let r;
  try {
    r = await fetch(BASE + endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': 'maison-store' },
      body: JSON.stringify({ api: process.env.HOPLIX_API_KEY, secret: process.env.HOPLIX_SECRET_KEY, ...body }),
      signal: AbortSignal.timeout(20_000),
    });
  } catch { throw new HttpError(502, 'Hoplix non raggiungibile.'); }
  const data = await r.json().catch(() => ({}));
  const failed = !r.ok || data.error || data.success === false || data.status === 'error';
  if (failed) throw new HttpError(502, `Hoplix: ${data.message || data.error?.message || data.error || data.errors || r.status}`.slice(0, 300));
  return data;
}

const firstArray = v => {
  if (Array.isArray(v)) return v;
  if (v && typeof v === 'object') for (const x of Object.values(v)) { const a = firstArray(x); if (a) return a; }
  return null;
};
const pick = (o, ...keys) => { for (const k of keys) if (o?.[k] !== undefined && o[k] !== null && o[k] !== '') return o[k]; return undefined; };
const num = v => { const n = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : null; };

export async function catalog() {
  const data = await hoplix('product-list');
  return (firstArray(data) || []).map(p => ({
    id: String(pick(p, 'id', 'product_id', 'sku', 'code') ?? ''), name: String(pick(p, 'name', 'title', 'product_name') ?? ''),
    image: pick(p, 'image', 'thumbnail', 'img', 'photo') || '', category: pick(p, 'category', 'type') || '',
  })).filter(p => p.id && p.name);
}

export async function product(id) {
  const data = await hoplix('product-info', { product_id: id, id });
  const root = data.product || data.data || data;
  const variants = [], seen = new Set();
  const list = firstArray(root.variants || root.combinations || root.options || root.skus || root) || [];
  for (const v of list) {
    if (!v || typeof v !== 'object') continue;
    const size = String(pick(v, 'size', 'taglia', 'size_name') ?? '');
    const color = String(pick(v, 'color', 'colour', 'colore', 'color_name') ?? '');
    const vid = pick(v, 'id', 'variant_id', 'sku', 'code');
    if (vid === undefined || (!size && !color)) continue;
    const key = String(vid);
    if (seen.has(key)) continue; seen.add(key);
    variants.push({ id: key, color, hex: String(pick(v, 'color_hex', 'hex', 'color_code') ?? ''), size, cost: num(pick(v, 'price', 'cost', 'base_price', 'prezzo')), currency: 'EUR' });
  }
  const areaList = firstArray(root.print_areas || root.printAreas || root.areas || root.placements || []) || [];
  const placements = areaList.map(a => ({
    id: String(pick(a, 'id', 'name', 'position', 'code') ?? 'front').toLowerCase(),
    name: String(pick(a, 'label', 'name', 'title') ?? pick(a, 'id', 'position') ?? 'Fronte'),
    width: num(pick(a, 'width', 'w', 'px_width')) || 4500, height: num(pick(a, 'height', 'h', 'px_height')) || 5400,
  }));
  if (!placements.length) placements.push({ id: 'front', name: 'Fronte', width: 4500, height: 5400 });
  return { placements, variants, raw: variants.length ? undefined : Object.keys(root).slice(0, 20) };
}

/** Crea l'ordine. `test` verifica e calcola il prezzo senza produrre né spedire. */
export async function createOrder({ orderId, order, items, fileUrl, test = false }) {
  const products = [];
  for (const i of items) {
    const files = {};
    for (const [placement, f] of Object.entries(i.pod.placements)) files[placement] = await fileUrl(f.fileId);
    products.push({ [FIELDS.itemProduct]: i.pod.catalogId, [FIELDS.itemVariant]: i.pod.variantId, [FIELDS.itemQty]: i.qty, [FIELDS.itemFiles]: files });
  }
  const [first, ...rest] = String(order.customerName || 'Cliente').split(' ');
  return hoplix('create-order', {
    [FIELDS.orderRef]: orderId,
    test,
    [FIELDS.shipping]: {
      name: order.customerName, first_name: first, last_name: rest.join(' ') || first, email: order.customerEmail, phone: order.customerPhone || '',
      address: order.address, city: order.city, zip: order.cap, state: order.province || '', country: (order.country || 'IT').toUpperCase(),
    },
    [FIELDS.items]: products,
  });
}
