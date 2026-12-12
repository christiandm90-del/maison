// Immagini fuori dalle schede prodotto: ogni foto è un documento a sé in `media`,
// compresso sotto il limite di Firestore. La scheda tiene solo una miniatura leggera.
import { safeSrc, uid } from './util.js';

export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (/^https:/.test(src)) img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Immagine non leggibile'));
    img.src = src;
  });
}

export const readFile = file => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(r.result);
  r.onerror = () => reject(new Error('File non leggibile'));
  r.readAsDataURL(file);
});

export function compress(img, maxSide = 1600, maxChars = 800_000) {
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  let side = maxSide, quality = 0.86;
  for (;;) {
    const k = Math.min(1, side / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    let out = c.toDataURL('image/webp', quality);
    // Safari non sempre produce WebP: in quel caso PNG se piccolo, altrimenti JPEG su bianco
    if (!out.startsWith('data:image/webp') && out.length > maxChars) {
      const g = c.getContext('2d');
      g.globalCompositeOperation = 'destination-over';
      g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
      out = c.toDataURL('image/jpeg', quality);
    }
    if (out.length <= maxChars || side < 200) return out;
    if (quality > 0.6) quality -= 0.12; else side = Math.round(side * 0.8);
  }
}

/** Salva una foto e restituisce {ref, thumb}. */
export async function saveImage(db, source) {
  const img = typeof source === 'string' ? await loadImage(source)
    : source instanceof Blob ? await loadImage(await readFile(source)) : source;
  const ref = await db.add('media', { data: compress(img), createdAt: new Date().toISOString() });
  return { ref: 'media:' + ref, thumb: compress(img, 640, 70_000) };
}

export const thumbFor = async (db, src) => compress(await loadImage(await resolveImage(db, src)), 640, 70_000);

const cache = new Map();
export function resolveImage(db, src) {
  if (!src?.startsWith('media:')) return Promise.resolve(safeSrc(src));
  if (!cache.has(src)) cache.set(src, db.get('media', src.slice(6)).then(d => safeSrc(d?.data)));
  return cache.get(src);
}

/** Carica le immagini marcate con data-media quando entrano nel DOM. */
export function hydrate(db, root = document) {
  root.querySelectorAll('img[data-media]').forEach(async el => {
    const src = el.dataset.media;
    el.removeAttribute('data-media');
    const url = await resolveImage(db, src);
    if (url) el.src = url;
  });
}

/** File di stampa ad alta risoluzione, divisi in blocchi; il server li ricompone. */
export async function savePrintFile(db, blob) {
  if (blob.size > 15 * 1024 * 1024) throw new Error('File di stampa oltre 15 MB: riduci il design.');
  const base64 = (await readFile(blob)).split(',')[1];
  const id = uid() + uid();
  const token = crypto.randomUUID().replace(/-/g, '');
  const SIZE = 700_000;
  const chunks = Math.ceil(base64.length / SIZE);
  for (let i = 0; i < chunks; i++) await db.set('printchunks', `${id}_${i}`, { data: base64.slice(i * SIZE, (i + 1) * SIZE) });
  await db.set('printfiles', id, { mime: blob.type, size: blob.size, chunks, token, createdAt: new Date().toISOString() });
  return { id, token };
}

export async function loadPrintBlob(db, id) {
  const meta = await db.get('printfiles', id);
  if (!meta) return null;
  let base64 = '';
  for (let i = 0; i < meta.chunks; i++) base64 += (await db.get('printchunks', `${id}_${i}`))?.data || '';
  const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
  return new Blob([bytes], { type: meta.mime });
}
