// Contenuti di prova (solo modalità demo). Le "opere" sono composizioni astratte generate.
const art = (bg, a, b, c, v) => {
  const shapes = [
    `<circle cx="300" cy="300" r="190" fill="${a}"/><rect x="90" y="400" width="420" height="260" fill="${b}"/><circle cx="410" cy="520" r="90" fill="${c}"/>`,
    `<rect x="70" y="90" width="220" height="620" fill="${a}"/><path d="M290 710 A240 240 0 0 1 530 470 V710Z" fill="${b}"/><circle cx="420" cy="230" r="105" fill="${c}"/>`,
    `<path d="M0 560 C150 380 300 720 600 420 V800 H0Z" fill="${a}"/><path d="M0 650 C200 520 380 800 600 600 V800 H0Z" fill="${b}"/><circle cx="170" cy="200" r="80" fill="${c}"/>`,
  ][v];
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800" viewBox="0 0 600 800"><rect width="600" height="800" fill="${bg}"/>${shapes}</svg>`);
};

export function demoSeed() {
  const p = [
    art('#e9e4da', '#d1492e', '#1d3557', '#e9b44c', 0), art('#f2efe8', '#2f5d50', '#d9a441', '#c8553d', 1),
    art('#dfe5ea', '#27408b', '#0f1b3d', '#e07a5f', 2), art('#efe6dd', '#1b1b1b', '#b5651d', '#6b8f71', 0),
    art('#e8e8e4', '#e4572e', '#29335c', '#a8c686', 1), art('#f4ece1', '#7d4e57', '#3d314a', '#e8c547', 2),
  ];
  const product = (name, category, price, i, extra = {}) => ({
    name, category, price, image: p[i], images: [p[i]], featured: true, order: i, sizes: ['S', 'M', 'L', 'XL'], colors: [],
    desc: 'Prodotto dimostrativo: il testo vero si scrive dal pannello admin.', ...extra,
  });
  const work = (title, price, i, extra = {}) => ({ title, category: 'Stampa', price, image: p[i], images: [p[i]], technique: 'Stampa fine art', dimensions: '50×70 cm', ...extra });
  return {
    settings: { store: {
      storeName: 'MAISON', theme: 'galleria', heroEyebrow: 'Modalità demo', heroTitle: 'Arte da <em>indossare</em>',
      heroSub: 'Opere e capi stampati su richiesta. Questi sono contenuti di prova.', heroImage: p[0], artSectionEnabled: true,
      shippingCost: 5.9, shippingFreeThreshold: 80, announcementText: 'Modalità demo | Nessun pagamento reale',
    } },
    private: { store: { coupons: [{ code: 'DEMO10', type: 'percent', value: 10, active: true }] } },
    products: {
      d1: product('T-shirt Orizzonte', 'Uomo', 32, 2, { badge: 'Novità', mockup: { type: 'tshirt', color: '#f4f4f2', placement: 'front' } }),
      d2: product('Felpa Meriggio', 'Donna', 59, 0, { originalPrice: 69, sale: true, mockup: { type: 'hoodie', color: '#1d1d1f', placement: 'front' } }),
      d3: product('Tote Giardino', 'Accessori', 22, 1, { sizes: [], mockup: { type: 'bag', color: '#e9e1cf', placement: 'front' } }),
      d4: product('Tazza Terra', 'Accessori', 16, 3, { sizes: [], mockup: { type: 'mug', color: '#f6f6f4', placement: 'front' } }),
    },
    art: { a1: work('Composizione n. 1', 120, 4, { stock: 1, limitedEdition: true }), a2: work('Composizione n. 2', 90, 5), a3: work('Composizione n. 3', 90, 1) },
    drafts: {}, orders: {}, newsletter: {}, media: {},
  };
}
