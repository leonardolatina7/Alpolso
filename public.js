// ============================================================
// AL POLSO - Rotte pubbliche (vetrina + richiesta di noleggio)
// ============================================================
'use strict';

const express = require('express');
const router = express.Router();

const { watches, customers, bookings } = require('../db');
const { calcDays, calcPrice, parseDate, todayStr } = require('../pricing');
const telegram = require('../telegram');
const { rateLimit } = require('../middleware');

const OCCASIONS = [
  'Matrimonio',
  'Evento / Cerimonia',
  'Prova prima dell\'acquisto',
  'Lavoro / Incontro importante',
  'Regalo / Sorpresa',
  'Altro'
];

// ---------- HOME ----------
router.get('/', (req, res) => {
  res.render('home', {
    title: null,
    featured: watches.featured(6)
  });
});

// ---------- CATALOGO ----------
router.get('/catalogo', (req, res) => {
  const brand = (req.query.marca || '').trim();
  let list = watches.listPublic();
  const brands = watches.brandsPublic();
  if (brand) list = list.filter(w => w.brand === brand);
  res.render('catalogo', {
    title: 'Catalogo',
    list,
    brands,
    activeBrand: brand
  });
});

// ---------- DETTAGLIO OROLOGIO ----------
router.get('/orologio/:id(\\d+)', (req, res) => {
  const w = watches.get(Number(req.params.id));
  if (!w || w.status === 'nascosto') {
    return res.status(404).render('404', { title: 'Non trovato' });
  }
  res.render('orologio', {
    title: `${w.brand} ${w.model}`,
    w,
    images: watches.images(w.id),
    occasions: OCCASIONS,
    minDate: todayStr(),
    errors: [],
    form: {}
  });
});

// ---------- INVIO RICHIESTA ----------
router.post('/orologio/:id(\\d+)/richiedi', rateLimit({ max: 6 }), async (req, res) => {
  const w = watches.get(Number(req.params.id));
  if (!w || w.status === 'nascosto') {
    return res.status(404).render('404', { title: 'Non trovato' });
  }

  const f = {
    name: String(req.body.name || '').trim().slice(0, 120),
    email: String(req.body.email || '').trim().slice(0, 160),
    phone: String(req.body.phone || '').trim().slice(0, 40),
    start_date: String(req.body.start_date || '').trim(),
    end_date: String(req.body.end_date || '').trim(),
    occasion: String(req.body.occasion || '').trim().slice(0, 60),
    message: String(req.body.message || '').trim().slice(0, 1500),
    privacy: req.body.privacy === 'on',
    website: String(req.body.website || '') // honeypot
  };

  // Honeypot: i bot lo compilano, gli umani no -> fingi successo
  if (f.website) {
    return res.redirect('/richiesta-inviata');
  }

  const errors = [];
  if (f.name.length < 2) errors.push('Inserisci il tuo nome e cognome.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) errors.push('Inserisci un\'email valida.');
  if (f.phone.replace(/\D/g, '').length < 8) errors.push('Inserisci un numero di telefono valido.');
  if (!parseDate(f.start_date) || !parseDate(f.end_date)) {
    errors.push('Seleziona le date di inizio e fine noleggio.');
  }
  if (!f.privacy) errors.push('Devi accettare il trattamento dei dati per inviare la richiesta.');

  let days = null;
  let price = null;
  if (errors.length === 0) {
    if (f.start_date < todayStr()) errors.push('La data di inizio non può essere nel passato.');
    days = calcDays(f.start_date, f.end_date);
    if (!days) errors.push('La data di fine deve essere uguale o successiva a quella di inizio.');
    if (days && days > 90) errors.push('Per noleggi oltre 90 giorni contattaci direttamente.');
    if (days) {
      price = calcPrice(w, days);
      if (!price) errors.push('Prezzo non calcolabile per queste date: contattaci direttamente.');
    }
  }

  if (errors.length === 0 && w.status === 'manutenzione') {
    errors.push('Questo orologio è momentaneamente in manutenzione.');
  }
  if (errors.length === 0 && !bookings.isRangeFree(w.id, f.start_date, f.end_date)) {
    errors.push('L\'orologio non è disponibile in queste date: prova un altro periodo.');
  }

  if (errors.length > 0) {
    return res.status(400).render('orologio', {
      title: `${w.brand} ${w.model}`,
      w,
      images: watches.images(w.id),
      occasions: OCCASIONS,
      minDate: todayStr(),
      errors,
      form: f
    });
  }

  const customerId = customers.upsert({ name: f.name, email: f.email, phone: f.phone });
  const bookingId = bookings.create({
    watch_id: w.id,
    customer_id: customerId,
    start_date: f.start_date,
    end_date: f.end_date,
    days,
    occasion: f.occasion,
    message: f.message,
    price_quoted: price,
    deposit_quoted: w.deposit
  });

  // Notifica Telegram (non blocca la risposta se fallisce)
  const full = bookings.get(bookingId);
  telegram.notifyNewBooking(full).catch(() => {});

  res.redirect(`/richiesta-inviata?b=${bookingId}`);
});

// ---------- CONFERMA ----------
router.get('/richiesta-inviata', (req, res) => {
  const id = Number(req.query.b || 0);
  const b = id ? bookings.get(id) : null;
  res.render('richiesta-ok', { title: 'Richiesta inviata', b });
});

// ---------- PAGINE INFO ----------
router.get('/come-funziona', (req, res) => {
  res.render('come-funziona', { title: 'Come funziona' });
});

router.get('/privacy', (req, res) => {
  res.render('privacy', { title: 'Privacy' });
});

// ---------- HEALTH (per Render) ----------
router.get('/health', (req, res) => res.json({ ok: true }));

module.exports = router;
