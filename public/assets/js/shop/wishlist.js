// Preferiti e “visti di recente”: restano nel browser del cliente, non servono account.
const WISH = 'maison_wish', RECENT = 'maison_recent';
const read = key => { try { const v = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(v) ? v.filter(x => typeof x === 'string') : []; } catch { return []; } };
const write = (key, v) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* spazio finito o navigazione privata */ } };

let wish = read(WISH);
const listeners = new Set();

export const wishKey = (type, id) => `${type}:${id}`;
export const isWished = key => wish.includes(key);
export const wishCount = () => wish.length;
export const wishList = () => [...wish];
export const onWish = fn => { listeners.add(fn); return () => listeners.delete(fn); };
export function toggleWish(key) {
  wish = wish.includes(key) ? wish.filter(k => k !== key) : [key, ...wish].slice(0, 200);
  write(WISH, wish);
  listeners.forEach(fn => fn(wish));
  return wish.includes(key);
}
export const pruneWish = valid => { const next = wish.filter(k => valid.has(k)); if (next.length !== wish.length) { wish = next; write(WISH, wish); listeners.forEach(fn => fn(wish)); } };

export const recentList = () => read(RECENT);
export function seen(key) { write(RECENT, [key, ...read(RECENT).filter(k => k !== key)].slice(0, 12)); }
