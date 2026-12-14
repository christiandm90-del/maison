// Accesso ai dati: Firestore in produzione, localStorage in modalità demo (?demo=1).
import { firebaseConfig } from '../config.js';
import { uid } from './util.js';
import { demoSeed } from './demo.js';

const params = new URLSearchParams(location.search);
if (params.has('demo')) sessionStorage.setItem('maison_demo', params.get('demo') === '0' ? '' : '1');
export const isDemo = !!sessionStorage.getItem('maison_demo') || !firebaseConfig.apiKey;

const SDK = 'https://www.gstatic.com/firebasejs/10.12.0/';

async function firebaseBackend({ withAuth }) {
  const [{ initializeApp }, fs] = await Promise.all([
    import(SDK + 'firebase-app.js'),
    import(SDK + 'firebase-firestore.js'),
  ]);
  const app = initializeApp(firebaseConfig);
  const db = fs.getFirestore(app);
  const ref = (col, id) => fs.doc(db, col, id);
  const rows = snap => snap.docs.map(d => ({ ...d.data(), id: d.id }));
  const api = {
    watch: (col, cb, onError) => fs.onSnapshot(fs.collection(db, col), s => cb(rows(s)), onError || console.error),
    watchDoc: (col, id, cb, onError) => fs.onSnapshot(ref(col, id), s => cb(s.exists() ? s.data() : null), onError || console.error),
    get: async (col, id) => { const s = await fs.getDoc(ref(col, id)); return s.exists() ? s.data() : null; },
    set: (col, id, data, merge = false) => fs.setDoc(ref(col, id), data, { merge }),
    add: async (col, data) => (await fs.addDoc(fs.collection(db, col), data)).id,
    update: (col, id, data) => fs.updateDoc(ref(col, id), data),
    remove: (col, id) => fs.deleteDoc(ref(col, id)),
  };
  if (withAuth) {
    const au = await import(SDK + 'firebase-auth.js');
    const auth = au.getAuth(app);
    api.auth = {
      onChange: cb => au.onAuthStateChanged(auth, u => cb(u ? { email: u.email } : null)),
      signIn: (email, pass) => au.signInWithEmailAndPassword(auth, email, pass),
      signOut: () => au.signOut(auth),
      token: () => auth.currentUser?.getIdToken(),
    };
  }
  return api;
}

function demoBackend() {
  const KEY = 'maison_demo_v2';
  const memory = {}; // i file di stampa restano in memoria: sono troppo grandi per localStorage
  const volatile = col => col.startsWith('print');
  let data = JSON.parse(localStorage.getItem(KEY) || 'null') || demoSeed();
  const listeners = new Set();
  const table = col => (volatile(col) ? memory : data)[col] ||= {};
  const emit = () => listeners.forEach(fn => fn());
  const save = () => {
    try { localStorage.setItem(KEY, JSON.stringify(data)); }
    catch { throw new Error('Spazio del browser esaurito: la modalità demo contiene poche immagini.'); }
    emit();
  };
  addEventListener('storage', e => { if (e.key === KEY) { data = JSON.parse(e.newValue || 'null') || demoSeed(); emit(); } });
  const watcher = fn => { listeners.add(fn); setTimeout(fn, 250); return () => listeners.delete(fn); };
  let user = { email: 'demo@locale' };
  let authCb = () => {};
  return {
    watch: (col, cb) => watcher(() => cb(Object.entries(table(col)).map(([id, d]) => ({ ...structuredClone(d), id })))),
    watchDoc: (col, id, cb) => watcher(() => cb(table(col)[id] ? structuredClone(table(col)[id]) : null)),
    get: async (col, id) => table(col)[id] ? structuredClone(table(col)[id]) : null,
    set: async (col, id, d, merge) => { table(col)[id] = structuredClone(merge ? { ...table(col)[id], ...d } : d); save(); },
    add: async (col, d) => { const id = uid(); table(col)[id] = structuredClone(d); save(); return id; },
    update: async (col, id, d) => { Object.assign(table(col)[id] ||= {}, structuredClone(d)); save(); },
    remove: async (col, id) => { delete table(col)[id]; save(); },
    auth: {
      onChange: cb => { authCb = cb; setTimeout(() => cb(user)); },
      signIn: async () => { user = { email: 'demo@locale' }; authCb(user); },
      signOut: async () => { user = null; authCb(null); },
      token: async () => null,
    },
  };
}

export async function initData(options = {}) {
  return isDemo ? demoBackend() : firebaseBackend(options);
}

export const DEFAULT_SETTINGS = {
  storeName: 'MAISON', theme: 'galleria',
  heroEyebrow: '', heroTitle: 'Il tuo <em>negozio</em>', heroSub: '', heroBtnText: 'Scopri la collezione', heroImage: '',
  heroStats: [], footerDesc: '', newsletterSub: '', artSectionEnabled: true, announcementText: '', trustItems: [],
  shippingFreeThreshold: 0, shippingCost: 0, shippingInfo: '', careInfo: '', supportInfo: '', aboutInfo: '', privacyInfo: '', termsInfo: '',
  stripeEnabled: false,
  shippingZones: [], finance: {}, show: {}, lowStock: 3,
};

/** Elementi opzionali del negozio: ognuno si può mostrare o nascondere senza cancellare nulla. */
export const SHOW = [
  ['Barra e copertina', [['announcement', 'Barra annunci in alto'], ['heroEyebrow', 'Riga sopra il titolo'], ['heroImage', 'Immagine di copertina'], ['heroStats', 'Numeri in copertina'], ['heroArtButton', 'Pulsante “Le opere” in copertina']]],
  ['Homepage', [['trust', 'Punti di fiducia'], ['artHome', 'Sezione opere'], ['featured', 'Sezione “In evidenza”'], ['categories', 'Riquadri delle categorie']]],
  ['Negozio', [['search', 'Ricerca'], ['sortBar', 'Filtri e ordinamento'], ['discountBadges', 'Etichette sconto, novità, esaurito'], ['newsletter', 'Iscrizione alla newsletter'], ['wishlist', 'Preferiti (cuore sulle schede)'], ['priceFilter', 'Filtri prezzo e disponibilità'], ['footerInfo', 'Link informativi a fondo pagina']]],
  ['Scheda prodotto', [['viewer3d', 'Anteprima 3D'], ['sizeGuide', 'Guida alle taglie'], ['related', 'Prodotti consigliati'], ['stockCount', 'Avviso “ultimi pezzi”'], ['infoShipping', 'Riquadro spedizioni e resi'], ['infoCare', 'Riquadro cura del prodotto'], ['infoSupport', 'Riquadro assistenza'], ['specs', 'Tabella dei dettagli'], ['share', 'Pulsante condividi'], ['recent', 'Visti di recente']]],
];
export const on = (settings, key) => settings?.show?.[key] !== false;

export const THEMES = [
  { id: 'galleria', name: 'Galleria', desc: 'Bianco, spazio, le opere al centro', cols: ['#ffffff', '#f1f1ee', '#141414', '#2b43d9'] },
  { id: 'editoriale', name: 'Lusso editoriale', desc: 'Avorio, nero caldo e oro', cols: ['#faf7f1', '#e9e1d2', '#1b1410', '#a47e45'] },
  { id: 'street', name: 'Streetwear', desc: 'Nero, giallo acido, titoli enormi', cols: ['#0d0d0d', '#1c1c1c', '#f4f4f0', '#d8ff3e'] },
];
const LEGACY_THEMES = { 'black-gold': 'editoriale', 'rose-gold': 'editoriale', 'minimal-white': 'galleria', 'blue-white': 'galleria', 'forest-green': 'galleria' };
export const themeId = t => THEMES.some(x => x.id === t) ? t : LEGACY_THEMES[t] || 'galleria';