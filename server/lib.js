// Strumenti comuni del server. Le chiavi arrivano solo dalle variabili d'ambiente.
import { initializeApp, cert, getApps } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import Stripe from 'stripe';

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export const json = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

let database;
export function db() {
  if (database) return database;
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) throw new HttpError(503, 'Server non configurato (Firebase).');
  const account = JSON.parse(raw.trim().startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8'));
  if (!getApps().length) initializeApp({ credential: cert(account) });
  database = getFirestore();
  return database;
}

export function stripe() {
  if (!process.env.STRIPE_SECRET_KEY) throw new HttpError(503, 'I pagamenti non sono ancora attivi.');
  return new Stripe(process.env.STRIPE_SECRET_KEY);
}

export const siteUrl = request => (process.env.SITE_URL || new URL(request.url).origin).replace(/\/$/, '');

/** Solo gli indirizzi elencati in ADMIN_EMAILS, con un token Firebase valido. */
export async function requireAdmin(request) {
  const token = (request.headers.get('authorization') || '').replace(/^Bearer /, '');
  if (!token) throw new HttpError(401, 'Accesso richiesto.');
  db();
  let user;
  try { user = await getAuth().verifyIdToken(token); } catch { throw new HttpError(401, 'Sessione scaduta: accedi di nuovo.'); }
  const allowed = (process.env.ADMIN_EMAILS || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
  if (!allowed.includes((user.email || '').toLowerCase())) throw new HttpError(403, 'Account non autorizzato. Controlla ADMIN_EMAILS.');
  return user;
}

export async function readJson(request) {
  const text = await request.text();
  if (text.length > 100_000) throw new HttpError(413, 'Richiesta troppo grande.');
  try { return JSON.parse(text || '{}'); } catch { throw new HttpError(400, 'Richiesta non valida.'); }
}
