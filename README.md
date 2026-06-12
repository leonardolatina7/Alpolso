# Al Polso — Noleggio orologi di lusso

Piattaforma web per il noleggio di orologi di lusso: **matrimoni, eventi, prova prima
dell'acquisto**. Vetrina pubblica + pannello di gestione + notifiche Telegram.
Stesso stack del Watch Price Bot (Node.js su Render), così la manutenzione è una sola.

> Il nome "Al Polso" è provvisorio: si cambia in 10 secondi con la variabile `SITE_NAME`.

---

## Cosa fa la versione 1.0

**Lato cliente (pubblico)**
- Home con vetrina, catalogo con filtro per marca, pagina dettaglio con galleria foto
- Tariffe chiare: giorno / weekend (2–3 gg) / mese + cauzione
- Blocco "Provalo prima di comprarlo": se l'orologio è anche in vendita, il sito
  spiega che il canone si scala dal prezzo d'acquisto
- Form di richiesta con **stima prezzo live**, controllo disponibilità sulle date,
  consenso privacy, protezione anti-spam (honeypot + limite richieste per IP)
- Pagine "Come funziona" (incluso cauzione, documenti, art. 646 c.p.) e Privacy

**Lato tuo (pannello /admin)**
- Login con password
- Dashboard: richieste da gestire, consegne da fare, noleggi in corso
- Gestione orologi: crea/modifica/elimina, fino a 8 foto per volta, scelta copertina
- Gestione prenotazioni con flusso di stato:
  `richiesta → approvata → consegnato → completata` (oppure rifiutata/annullata)
  - Quando segni **consegnato**, l'orologio risulta "noleggiato" sul sito
  - Quando segni **restituito**, torna automaticamente "disponibile"
  - All'approvazione il sistema ricontrolla che le date non si sovrappongano
- Note interne su ogni prenotazione, telefono ed email cliccabili
- **Backup del database** scaricabile con un clic

**Notifiche**
- Ogni nuova richiesta ti arriva su **Telegram** (orologio, date, prezzo, cliente,
  telefono). Puoi riusare il token del Watch Price Bot e il tuo chat_id.

---

## Struttura del progetto

```
alpolso/
├── server.js              ← avvio del server Express
├── package.json
├── .env.example           ← modello delle variabili (copia in .env per test locale)
├── src/
│   ├── db.js              ← database SQLite: schema, migrazioni, query
│   ├── pricing.js         ← regole di calcolo del prezzo (unica fonte di verità)
│   ├── telegram.js        ← notifiche Telegram
│   ├── middleware.js      ← login admin, formattatori, rate limit
│   └── routes/
│       ├── public.js      ← home, catalogo, dettaglio, richiesta noleggio
│       └── admin.js       ← pannello: orologi, prenotazioni, backup
├── views/                 ← pagine EJS (HTML)
│   ├── partials/          ← header, footer, card orologio
│   └── admin/             ← pagine del pannello
└── public/
    ├── css/style.css      ← design "quadrante" (blu sole + gilt)
    ├── js/app.js          ← galleria + stima prezzo live
    └── icon.svg           ← favicon
```

I **dati** (database + foto caricate) vivono fuori dal codice, nella cartella indicata
da `DATA_DIR` (in locale: `./data`, creata da sola al primo avvio).

---

## Messa online su Render — passo per passo

1. **Crea un repository nuovo su GitHub** (es. `alpolso`), carica tutti i file di
   questo ZIP e fai commit. Stessa procedura del Watchbot.

2. Su **Render**: *New → Web Service* → collega il repository.
   - **Build command:** `npm install`
   - **Start command:** `node server.js`
   - Runtime: Node (il file `.node-version` chiede Node 22, Render lo legge da solo)

3. **Environment → aggiungi le variabili** (vedi tabella sotto). Le due obbligatorie
   sono `ADMIN_PASSWORD` e `SESSION_SECRET`.

4. ⚠️ **DISCO PERSISTENTE — PASSO FONDAMENTALE** ⚠️
   Render cancella il filesystem ad ogni deploy/riavvio. Senza disco, **database e
   foto spariscono**. Quindi:
   - Nel servizio: *Disks → Add Disk* → Mount path: `/var/data` → 1 GB basta per iniziare
   - Tra le variabili imposta `DATA_DIR=/var/data`
   - I dischi richiedono un'istanza a pagamento (piano Starter, ~7 $/mese). Per la
     fase di test puoi stare sul piano free **sapendo che i dati si azzerano**;
     prima di mettere orologi e clienti veri, attiva il disco.

5. **Deploy.** Quando è verde, apri l'URL del servizio:
   - Sito: `https://tuo-servizio.onrender.com`
   - Pannello: `https://tuo-servizio.onrender.com/admin`
   - Entra con la password e carica il primo orologio. Fine.

Per gli aggiornamenti futuri vale il tuo solito flusso: scarichi lo ZIP nuovo,
sostituisci i file su GitHub, commit, Render rideploya da solo.

---

## Variabili d'ambiente

| Variabile | Obbligatoria | A cosa serve |
|---|---|---|
| `ADMIN_PASSWORD` | ✅ | Password del pannello `/admin`. Scegline una robusta. |
| `SESSION_SECRET` | ✅ | Firma i cookie di login. Stringa lunga casuale (es. 40+ caratteri). |
| `DATA_DIR` | ⚠️ su Render | Dove salvare DB e foto. Su Render col disco: `/var/data`. In locale: lascia vuota. |
| `SITE_NAME` | no | Nome del sito (default: "Al Polso"). |
| `CONTACT_CITY` | no | Città mostrata nel sito (default: Belluno). |
| `CONTACT_EMAIL` | no | Email nei contatti del footer. |
| `CONTACT_PHONE` | no | Telefono nei contatti del footer. |
| `TELEGRAM_BOT_TOKEN` | no | Token del bot per le notifiche (puoi usare quello del Watchbot). |
| `TELEGRAM_CHAT_ID` | no | Il tuo chat_id: le notifiche arrivano lì. |

**Telegram in 1 minuto:** usa il token del Watch Price Bot. Per il chat_id, scrivi
un messaggio al bot e apri `https://api.telegram.org/bot<TOKEN>/getUpdates`: il
numero in `"chat":{"id":...}` è il tuo. Se preferisci tenere separati i due bot,
creane uno nuovo con @BotFather in 2 minuti.

---

## Test in locale (facoltativo)

```bash
npm install
cp .env.example .env     # poi compila almeno ADMIN_PASSWORD e SESSION_SECRET
node server.js           # apri http://localhost:3000
```

---

## Backup

- Dal pannello: link **"Scarica backup database"** in fondo a ogni pagina admin →
  scarica il file `.db` completo (orologi, clienti, prenotazioni).
- Consiglio: scaricalo una volta a settimana e quando carichi molti orologi.
- Le **foto** stanno in `DATA_DIR/uploads`: col disco Render sopravvivono ai deploy.

---

## Come funziona il prezzo (regole fisse)

| Durata | Prezzo |
|---|---|
| 1 giorno | tariffa giornaliera |
| 2–3 giorni | tariffa weekend fissa (se impostata) |
| 4–27 giorni | giornaliera × giorni, **mai oltre la mensile** |
| 28+ giorni | mensile proporzionale (mese = 30 giorni) |

Le regole stanno in `src/pricing.js` (server) e replicate in `public/js/app.js`
(stima live). Se un domani le cambi, cambiale in **entrambi** i file.

---

## Cosa NON c'è ancora (fase 2, su fondamenta già pronte)

Lo schema del database è già predisposto (campi KYC sul cliente, stati, cauzioni):

1. **Pagamenti online** — Stripe: pre-autorizzazione della cauzione sulla carta
   (blocchi i soldi senza prelevarli) + incasso canone.
2. **Verifica identità (KYC)** — Stripe Identity o Veriff: documento verificato
   prima della consegna. È il vero anti-frode del settore.
3. **Contratto digitale** — generazione PDF del contratto di noleggio con firma.
4. **Calendario visuale** delle prenotazioni nel pannello.
5. **Multi-dealer** — altri commercianti caricano i loro orologi, tu prendi la
   commissione (il modello marketplace del piano).

---

## Note di sicurezza già incluse

- Password admin confrontata a tempo costante, sessione firmata, cookie `httpOnly`
- Limite di 6 richieste/ora per IP sul form pubblico + campo honeypot anti-bot
- Upload foto: solo jpg/png/webp, max 8 MB, nomi file rigenerati
- Header di sicurezza (nosniff, frame, referrer) e pannello escluso dai motori di ricerca
- L'eliminazione di un orologio è bloccata se ha richieste o noleggi attivi
