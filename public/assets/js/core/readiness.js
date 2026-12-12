// Controlli prima di vendere: un prodotto che non si riuscirebbe a spedire non va pubblicato.
import { zonesOf, available } from './pricing.js';
import { margin, chargedShipping } from './finance.js';

/**
 * item: scheda prodotto; spec: dati riservati di produzione (podspecs) o null; health: /api/health.
 * Restituisce [{level:'block'|'warn', text}].
 */
export function checkProduct(item, spec, { health = null, settings = {}, demo = false } = {}) {
  const out = [];
  const block = text => out.push({ level: 'block', text });
  const warn = text => out.push({ level: 'warn', text });
  const name = item.name || item.title;
  if (!name) block('Manca il nome.');
  if (!(Number(item.price) > 0)) block('Manca il prezzo di vendita.');
  if (!(item.images?.length || item.image)) block('Serve almeno una foto.');
  if (item.stock === 0) warn('Scorta a zero: risulta esaurito.');

  const zones = zonesOf(settings);
  if (!zones.length) block('Nessuna zona di spedizione impostata.');

  if (spec?.provider) {
    const provider = spec.provider;
    if (!demo && health && !health[provider]) block(`${provider === 'hoplix' ? 'Hoplix' : provider === 'printify' ? 'Printify' : 'Printful'} non è collegato: aggiungi le chiavi nelle variabili d'ambiente (pagina Integrazioni).`);
    if (!demo && health && !health.stripe) warn('Stripe non è configurato: i clienti non potrebbero pagare.');
    const keys = Object.keys(spec.variants || {});
    if (!keys.length) block('Nessuna variante collegata al fornitore.');
    const files = Object.values(spec.placements || {});
    if (!files.length) block('Manca il file di stampa.');
    const blocked = new Set(spec.blockedZones || []);
    const open = zones.filter(z => !blocked.has(z.id));
    if (!open.length) block('Il fornitore non spedisce in nessuna delle tue zone di vendita.');
    else for (const z of zones) if (blocked.has(z.id)) warn(`Il fornitore non spedisce in “${z.name}”: la zona verrà esclusa per questo prodotto.`);
    for (const z of zones) if (!blocked.has(z.id) && spec.shipChecked && spec.shipChecked[z.id] === false) warn(`Spedizione verso “${z.name}” non verificata col fornitore.`);
  } else if (spec) {
    warn('Prodotto a spedizione manuale: dovrai spedirlo tu.');
  }

  // conti
  const cost = spec?.cost;
  if (cost == null && spec?.provider) block('Indica il costo di produzione (lo trovi nel listino del fornitore): senza non so se guadagni.');
  if (cost != null && Number(item.price) > 0) {
    for (const z of zones) {
      if ((spec.blockedZones || []).includes(z.id)) continue;
      const country = z.countries[0];
      const ship = spec.shipCosts?.[z.id] ?? 0;
      const m = margin({ price: item.price, cost, shipPaid: ship, shipCharged: chargedShipping(item.price, settings, country) ?? 0, country }, settings);
      if (m.profit <= 0) block(`In “${z.name}” vendi in perdita (${m.profit.toFixed(2)} € a pezzo). Alza il prezzo.`);
      else if (m.margin < 10) warn(`In “${z.name}” il margine è solo ${m.margin}%.`);
    }
  }
  return out;
}

export const blocking = list => list.filter(i => i.level === 'block');
export const stockLow = item => !Number.isFinite(available(item, item.sizes?.[0])) ? false : available(item, item.sizes?.[0]) <= 1;
