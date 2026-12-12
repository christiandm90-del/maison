// Un unico punto d'ingresso per Netlify e Vercel.
import { HttpError, json, requireAdmin, readJson, siteUrl } from './lib.js';
import { createCheckout, couponPreview, stripeWebhook } from './checkout.js';
import { catalog, product, quote, mockupCreate, mockupStatus, fulfill, serveFile } from './pod.js';

const health = () => json({
  ok: true,
  firebase: !!process.env.FIREBASE_SERVICE_ACCOUNT,
  admins: !!process.env.ADMIN_EMAILS,
  stripe: !!process.env.STRIPE_SECRET_KEY,
  webhook: !!process.env.STRIPE_WEBHOOK_SECRET,
  printful: !!process.env.PRINTFUL_TOKEN,
  printify: !!(process.env.PRINTIFY_TOKEN && process.env.PRINTIFY_SHOP_ID),
  hoplix: !!(process.env.HOPLIX_API_KEY && process.env.HOPLIX_SECRET_KEY),
});

export async function handle(request) {
  const url = new URL(request.url);
  const path = (url.searchParams.get('__path') ?? url.pathname.replace(/^\/api\/?/, '')).replace(/\/$/, '');
  const route = `${request.method} ${path}`;
  try {
    if (route === 'GET health') return health();
    if (route === 'POST checkout') return await createCheckout(request);
    if (route === 'POST coupon') return await couponPreview(request);
    if (route === 'POST stripe-webhook') return await stripeWebhook(request);
    if (request.method === 'GET' && path.startsWith('files/')) return await serveFile(path.slice(6), url.searchParams.get('t'));

    const admin = {
      'GET pod/catalog': () => catalog(url),
      'GET pod/product': () => product(url),
      'GET pod/quote': () => quote(url),
      'POST pod/mockup': () => mockupCreate(request, siteUrl(request)),
      'GET pod/mockup': () => mockupStatus(url),
      'POST orders/fulfill': async () => {
        const { orderId } = await readJson(request);
        if (!/^[\w-]{1,100}$/.test(orderId || '')) throw new HttpError(400, 'Ordine non valido.');
        return json({ fulfillment: await fulfill(orderId, siteUrl(request)) });
      },
    }[route];
    if (!admin) throw new HttpError(404, 'Indirizzo non trovato.');
    await requireAdmin(request);
    return await admin();
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    console.error(e);
    return json({ error: 'Errore interno del server.' }, 500);
  }
}
