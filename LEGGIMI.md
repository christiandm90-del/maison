# MAISON — negozio di arte e Print on Demand

Negozio statico (cartella `public/`) + piccolo server (`server/`) che gira come funzione su **Netlify** o **Vercel**.
Pagamenti con **Stripe**, database **Firebase**, produzione con **Printful** o **Printify** (opzionali).

## Prova subito, senza configurare nulla
Servi la cartella `public/` con un server qualsiasi (non aprire i file con doppio clic: i moduli JavaScript richiedono http):

    npx serve public

- Negozio: `http://localhost:3000/?demo=1`
- Pannello: `http://localhost:3000/admin.html?demo=1`

La modalità demo salva tutto nel browser, con opere di esempio e ordine simulato. Gli stili si provano con `?theme=galleria`, `editoriale` o `street` e si scelgono da *Aspetto e contenuti*.

## Messa online (Netlify o Vercel)
1. Carica **l'intera cartella** su un repository GitHub e collegalo a Netlify o Vercel (il file `netlify.toml` / `vercel.json` è già pronto; cartella pubblica = `public`).
2. In *Environment variables* del sito inserisci (mai in chat o nel codice):

| Variabile | Cosa è |
|---|---|
| `FIREBASE_SERVICE_ACCOUNT` | JSON della chiave account di servizio Firebase (anche in base64) |
| `ADMIN_EMAILS` | le tue email admin, separate da virgola |
| `STRIPE_SECRET_KEY` | chiave segreta Stripe |
| `STRIPE_WEBHOOK_SECRET` | segreto del webhook (vedi sotto) |
| `PRINTFUL_TOKEN`, `PRINTFUL_STORE_ID` (facoltativo) | se usi Printful |
| `PRINTIFY_TOKEN`, `PRINTIFY_SHOP_ID` | se usi Printify |
| `HOPLIX_API_KEY`, `HOPLIX_SECRET_KEY` | se usi Hoplix (Impostazioni → Api Key sul loro sito) |
| `AUTO_FULFILL` = `true` | (facoltativo) crea da solo la bozza d'ordine al fornitore dopo il pagamento |
| `SITE_URL` | (facoltativo) indirizzo del sito, se diverso da quello rilevato |

3. **Stripe**: Sviluppatori → Webhook → aggiungi `https://IL-TUO-SITO/api/stripe-webhook` con gli eventi `checkout.session.completed` e `checkout.session.async_payment_succeeded`; copia il segreto in `STRIPE_WEBHOOK_SECRET`.
4. **Regole Firestore**: apri `firestore.rules`, sostituisci `TUA-EMAIL@esempio.it` con la tua email e pubblica le regole dalla console Firebase.
5. **Firebase Auth**: attiva Email/Password, crea il tuo utente e poi *disattiva* la registrazione di nuovi utenti.
6. Apri `/admin.html`, accedi e controlla *Integrazioni*: ogni voce deve risultare verde.

## Novità di questa versione
- **Studio**: più immagini per ogni area di stampa (fronte, retro, maniche, petto), ritaglio con proporzioni, maniglia per ridimensionare, livelli (avanti/indietro, duplica, copia su un'altra area). Un file di stampa per area, alla risoluzione del fornitore.
- **Anteprima 3D nuova**: solo il prodotto che fluttua (magliette, felpe, borse, tazze, poster, quadri incorniciati, tele), senza manichino; foto prodotto generate in automatico (fronte, tre quarti, retro).
- **Conti**: per ogni zona di vendita vedi incasso, costo di produzione, spedizione pagata al fornitore, IVA, commissioni e quanto resta. Suggerisce il prezzo per il margine obiettivo. Gli ordini mostrano l'utile stimato.
- **Spedizioni per zona**: il cliente sceglie il paese nel carrello. Un paese senza zona non può ordinare.
- **Controlli prima di vendere**: non si pubblica un prodotto se il fornitore non è collegato, mancano varianti o file di stampa, il costo non è indicato, la zona non è spedibile o si venderebbe in perdita. Gli stessi controlli valgono anche al momento dell'acquisto.
- **Mostra / nascondi**: prodotti (occhio nel Catalogo, senza cancellarli) e ogni elemento opzionale del negozio (*Aspetto e contenuti → Mostra / nascondi*).
- **Catalogo**: duplica, selezione multipla, filtri, campi per Google.
- **Hoplix** (produzione dall'Italia): vedi sotto.

## Come si lavora
- **Catalogo**: opere, prodotti, bozze, riordino con trascinamento, scorte per taglia.
- **Studio di creazione**: scegli il prodotto → carica il design → posizionalo sul manichino 3D → varianti → prezzo e pubblicazione. Con Printful/Printify il file di stampa viene composto alla risoluzione del fornitore.
- **Ordini**: i prezzi sono sempre ricalcolati dal server; l'ordine compare solo dopo il pagamento.
- Compila tu i testi legali (privacy, termini e recesso) in *Aspetto e contenuti → pagine informative*.

## Novità di sicurezza rispetto alla versione precedente
Nomi/email dei clienti non possono più eseguire codice nel pannello; i prezzi non arrivano dal browser; gli ordini non si creano senza pagamento; i coupon non sono più leggibili da tutti; le chiavi dei fornitori restano sul server; le immagini non sono più dentro i documenti dei prodotti.

## Hoplix: da verificare prima di usarlo
L'indirizzo, l'autenticazione (chiavi nel corpo della richiesta) e i nomi delle chiamate (`product-list`, `product-info`, `create-order`) sono quelli documentati da Hoplix. **Non ho potuto leggere la pagina con i nomi esatti dei campi**, quindi catalogo, varianti e ordine sono costruiti in modo tollerante e vanno provati con il tuo account. Gli ordini Hoplix partono prima in modalità di prova (`test`): se un campo è sbagliato l'errore compare nell'ordine e nulla viene prodotto. Per correggere basta il blocco `FIELDS` in `server/hoplix.js`; mandami il testo della documentazione (https://hoplix.com/api/v1/documentation, la apri tu dal browser) e lo sistemo. Le tariffe di spedizione Hoplix non si leggono dall'API: si scrivono a mano nello Studio.

## Da sapere (limiti onesti)
- Il codice è stato provato in browser in modalità demo e con test automatici sulla logica ordini/prezzi. **Non è stato provato con account reali** Stripe, Printful, Printify: fai un ordine di prova in modalità test di Stripe e controlla la bozza al fornitore prima di aprire al pubblico. Il formato dell'ordine Printify va verificato.
- I prodotti POD creati con il vecchio server Render non hanno i dati di produzione: si gestiscono a mano o vanno ricreati nello Studio. I vecchi ordini appaiono come "Non verificato". Il vecchio server Render non serve più.
- La scorta si scala al pagamento, non è riservata durante il checkout.
- Test: `npm install` poi `npm test`.
