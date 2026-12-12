// Regole di prezzo, usate sia dal negozio (per mostrare) sia dal server (per addebitare).
// I conti sono in centesimi per evitare errori di arrotondamento.
export const toCents = n => Math.round((Number(n) || 0) * 100);

export function couponValid(c, now = new Date()) {
  if (!c || !c.active || !(Number(c.value) > 0)) return false;
  if (c.expiry && now > new Date(c.expiry + 'T23:59:59')) return false;
  return true;
}

export const COUNTRIES = {
  IT: 'Italia', SM: 'San Marino', VA: 'Città del Vaticano', AT: 'Austria', BE: 'Belgio', BG: 'Bulgaria', HR: 'Croazia', CY: 'Cipro', CZ: 'Cechia', DK: 'Danimarca', EE: 'Estonia', FI: 'Finlandia',
  FR: 'Francia', DE: 'Germania', GR: 'Grecia', HU: 'Ungheria', IE: 'Irlanda', LV: 'Lettonia', LT: 'Lituania', LU: 'Lussemburgo', MT: 'Malta', NL: 'Paesi Bassi', PL: 'Polonia', PT: 'Portogallo',
  RO: 'Romania', SK: 'Slovacchia', SI: 'Slovenia', ES: 'Spagna', SE: 'Svezia', CH: 'Svizzera', GB: 'Regno Unito', NO: 'Norvegia', US: 'Stati Uniti',
};
const EU = ['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE'];

/** Zone di spedizione: se non ne esiste nessuna, la vecchia tariffa unica vale per tutti i paesi. */
export function zonesOf(settings = {}) {
  const zones = (settings.shippingZones || []).filter(z => z?.id && z.countries?.length);
  if (zones.length) return zones;
  return [{ id: 'all', name: 'Tutti i paesi', countries: Object.keys(COUNTRIES), cost: Number(settings.shippingCost) || 0, freeThreshold: Number(settings.shippingFreeThreshold) || 0 }];
}
export const DEFAULT_ZONES = [
  { id: 'it', name: 'Italia', countries: ['IT', 'SM', 'VA'], cost: 4.9, freeThreshold: 80, days: '2-4 giorni' },
  { id: 'eu', name: 'Unione Europea', countries: EU, cost: 7.9, freeThreshold: 120, days: '4-8 giorni' },
  { id: 'world', name: 'Resto del mondo', countries: ['CH', 'GB', 'NO', 'US'], cost: 14.9, freeThreshold: 0, days: '7-15 giorni' },
];
export const zoneFor = (settings, country = 'IT') => zonesOf(settings).find(z => z.countries.includes(String(country).toUpperCase())) || null;
export const shipsTo = settings => zonesOf(settings).flatMap(z => z.countries);

/** lines: [{unitCents, qty}] */
export function totals(lines, settings = {}, coupon = null, country = 'IT') {
  const subtotal = lines.reduce((s, l) => s + l.unitCents * l.qty, 0);
  let discount = 0;
  if (couponValid(coupon)) {
    discount = coupon.type === 'percent'
      ? Math.round(subtotal * Math.min(coupon.value, 100) / 100)
      : Math.min(toCents(coupon.value), subtotal);
  }
  const zone = zoneFor(settings, country) || zonesOf(settings)[0];
  const threshold = toCents(zone.freeThreshold);
  const shipping = !lines.length || (threshold && subtotal - discount >= threshold) ? 0 : toCents(zone.cost);
  return { subtotal, discount, shipping, total: subtotal - discount + shipping, zone: zone.id };
}

/** Pezzi disponibili per un articolo; Infinity se la scorta non è gestita. */
export function available(item, size) {
  const bySize = item?.stockBySize;
  if (size && bySize && Object.keys(bySize).length) return Math.max(0, Number(bySize[size]) || 0);
  if (item?.stock === 0 || Number(item?.stock) > 0) return Number(item.stock);
  return Infinity;
}

export function soldOut(item) {
  const sizes = item?.sizes || [];
  return sizes.length && item?.stockBySize && Object.keys(item.stockBySize).length
    ? sizes.every(s => available(item, s) === 0)
    : available(item) === 0;
}
