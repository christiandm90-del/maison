// Conti del negozio: quanto resta davvero in tasca su ogni vendita.
// Tutte le cifre sono in euro; le stime sono dichiarate come tali nel pannello.
import { zoneFor } from './pricing.js';

export const FINANCE_DEFAULTS = {
  vatRate: 22,          // IVA % inclusa nel prezzo di vendita (0 se non sei soggetto a IVA)
  feePct: 1.5,          // commissione carta Stripe, carte europee standard (verifica sul tuo contratto)
  feeFixed: 0.25,
  feePctWorld: 3.25,    // carte extra-europee (indicativo)
  targetMargin: 30,     // margine obiettivo % sul prezzo netto
  fxUsd: 0.92,          // cambio USD→EUR per i listini in dollari
  extraCost: 0,         // imballi e costi extra per ordine
};
export const fin = settings => ({ ...FINANCE_DEFAULTS, ...(settings?.finance || {}) });
const EEA = new Set(['IT', 'SM', 'VA', 'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'NO']);
export const toEur = (amount, currency, settings) => amount == null ? null : currency === 'USD' ? amount * fin(settings).fxUsd : amount;
export const round2 = n => Math.round(n * 100) / 100;

/**
 * Margine di una vendita.
 * price: prezzo di vendita (IVA inclusa) di un pezzo; qty: pezzi nell'ordine;
 * cost: costo di produzione per pezzo; shipPaid: spesa di spedizione pagata al fornitore;
 * shipCharged: spedizione incassata dal cliente.
 */
export function margin({ price, qty = 1, cost = 0, shipPaid = 0, shipCharged = 0, country = 'IT' }, settings) {
  const f = fin(settings);
  const gross = price * qty + shipCharged;
  const vat = f.vatRate ? gross - gross / (1 + f.vatRate / 100) : 0;
  const pct = EEA.has(country) ? f.feePct : f.feePctWorld;
  const fee = gross * pct / 100 + f.feeFixed;
  const costs = cost * qty + shipPaid + f.extraCost;
  const profit = gross - vat - fee - costs;
  const net = gross - vat;
  return { gross: round2(gross), vat: round2(vat), fee: round2(fee), costs: round2(costs), profit: round2(profit), margin: net > 0 ? Math.round(profit / net * 1000) / 10 : 0, perUnit: round2(profit / qty) };
}

/** Prezzo minimo (IVA inclusa) per ottenere il margine obiettivo su un pezzo, ordine di un solo pezzo. */
export function suggestPrice({ cost = 0, shipPaid = 0, shipCharged = 0, country = 'IT', target }, settings) {
  const f = fin(settings);
  const t = (target ?? f.targetMargin) / 100;
  const pct = (EEA.has(country) ? f.feePct : f.feePctWorld) / 100;
  const k = 1 + f.vatRate / 100;
  // profit = (P+S) - (P+S)(1-1/k) - pct(P+S) - fixed - costs  = (P+S)(1/k - pct) - fixed - costs ; margine = profit / ((P+S)/k)
  const needed = (f.feeFixed + cost + shipPaid + f.extraCost) / ((1 / k - pct) - t / k);
  const P = needed - shipCharged;
  return Number.isFinite(P) && P > 0 ? Math.ceil(P * 10) / 10 : null;
}

/** Spedizione incassata dal cliente per un ordine di un solo pezzo verso un paese. */
export function chargedShipping(price, settings, country) {
  const z = zoneFor(settings, country);
  if (!z) return null;
  return z.freeThreshold && price >= z.freeThreshold ? 0 : Number(z.cost) || 0;
}

/** Utile stimato di un ordine già pagato. known=false se per qualche articolo manca il costo. */
export function orderProfit(order, settings) {
  const items = order.items || [];
  const known = items.length > 0 && items.every(i => i.unitCost != null);
  const costs = items.reduce((s, i) => s + (Number(i.unitCost) || 0) * i.qty, 0);
  const shipPaid = Math.max(0, ...items.map(i => Number(i.shipCost) || 0));
  return { ...margin({ price: Number(order.total) || 0, qty: 1, cost: costs, shipPaid, shipCharged: 0, country: order.country || 'IT' }, settings), known };
}
