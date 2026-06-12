// ============================================================
// AL POLSO - Pannello admin
// Login con password, gestione orologi (con foto), gestione
// prenotazioni con flusso di stato, backup del database.
// ============================================================
'use strict';

const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const multer = require('multer');

const router = express.Router();
const { watches, bookings, checkpoint, UPLOADS_DIR, DB_PATH } = require('../db');
const { requireAdmin, safeEqual } = require('../middleware');

// ---------- Upload foto ----------
const ALLOWED_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOADS_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const safe = ALLOWED_EXT.has(ext) ? ext : '.jpg';
    cb(null, `w-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${safe}`);
  }
});
const upload = multer({
  storage,
  limits: { fileSize: 8 * 1024 * 1024, files: 8 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    cb(null, ALLOWED_EXT.has(ext));
  }
});

function removeUploadFile(filename) {
  if (!filename) return;
  const p = path.join(UPLOADS_DIR, path.basename(filename));
  fs.promises.unlink(p).catch(() => {});
}

// ---------- Login / Logout ----------
router.get('/admin/login', (req, res) => {
  if (req.session && req.session.admin) return res.redirect('/admin');
  res.render('admin/login', { title: 'Accesso', error: null });
});

router.post('/admin/login', (req, res) => {
  const pass = process.env.ADMIN_PASSWORD || '';
  if (!pass) {
    return res.status(500).render('admin/login', {
      title: 'Accesso',
      error: 'ADMIN_PASSWORD non impostata nelle variabili d\'ambiente.'
    });
  }
  if (safeEqual(req.body.password || '', pass)) {
    req.session.admin = true;
    return res.redirect('/admin');
  }
  res.status(401).render('admin/login', { title: 'Accesso', error: 'Password errata.' });
});

router.post('/admin/logout', requireAdmin, (req, res) => {
  req.session = null;
  res.redirect('/admin/login');
});

// ---------- Dashboard ----------
router.get('/admin', requireAdmin, (req, res) => {
  res.render('admin/dashboard', {
    title: 'Pannello',
    stats: {
      richieste: bookings.countByStatus('richiesta'),
      attivi: bookings.countByStatus('consegnato'),
      approvate: bookings.countByStatus('approvata'),
      orologi: watches.listAll().length
    },
    upcoming: bookings.upcomingDeliveries(5),
    latest: bookings.latest(8)
  });
});

// ---------- Orologi: lista ----------
router.get('/admin/orologi', requireAdmin, (req, res) => {
  res.render('admin/orologi', { title: 'Orologi', list: watches.listAll() });
});

// ---------- Orologi: nuovo ----------
router.get('/admin/orologi/nuovo', requireAdmin, (req, res) => {
  res.render('admin/orologio-form', {
    title: 'Nuovo orologio',
    w: null,
    images: [],
    error: null
  });
});

function readWatchForm(body) {
  const num = v => {
    const n = parseInt(String(v || '').replace(/[^\d]/g, ''), 10);
    return Number.isFinite(n) ? n : 0;
  };
  const opt = v => {
    const n = num(v);
    return n > 0 ? n : null;
  };
  const status = ['disponibile', 'noleggiato', 'manutenzione', 'nascosto']
    .includes(body.status) ? body.status : 'disponibile';
  return {
    brand: String(body.brand || '').trim().slice(0, 80),
    model: String(body.model || '').trim().slice(0, 120),
    reference: String(body.reference || '').trim().slice(0, 60),
    year: String(body.year || '').trim().slice(0, 30),
    description: String(body.description || '').trim().slice(0, 4000),
    price_day: num(body.price_day),
    price_weekend: num(body.price_weekend),
    price_month: num(body.price_month),
    deposit: num(body.deposit),
    sale_price: opt(body.sale_price),
    value_estimate: opt(body.value_estimate),
    status
  };
}

router.post('/admin/orologi/nuovo', requireAdmin, upload.array('photos', 8), (req, res) => {
  const w = readWatchForm(req.body);
  if (!w.brand || !w.model) {
    (req.files || []).forEach(f => removeUploadFile(f.filename));
    return res.status(400).render('admin/orologio-form', {
      title: 'Nuovo orologio', w, images: [],
      error: 'Marca e modello sono obbligatori.'
    });
  }
  const id = watches.create(w);
  (req.files || []).forEach((f, i) => {
    watches.addImage(id, f.filename);
    if (i === 0) watches.setCover(id, f.filename);
  });
  res.redirect('/admin/orologi');
});

// ---------- Orologi: modifica ----------
router.get('/admin/orologi/:id(\\d+)/modifica', requireAdmin, (req, res) => {
  const w = watches.get(Number(req.params.id));
  if (!w) return res.redirect('/admin/orologi');
  res.render('admin/orologio-form', {
    title: 'Modifica orologio',
    w,
    images: watches.images(w.id),
    error: null
  });
});

router.post('/admin/orologi/:id(\\d+)/modifica', requireAdmin, upload.array('photos', 8), (req, res) => {
  const id = Number(req.params.id);
  const existing = watches.get(id);
  if (!existing) return res.redirect('/admin/orologi');
  const w = readWatchForm(req.body);
  if (!w.brand || !w.model) {
    (req.files || []).forEach(f => removeUploadFile(f.filename));
    return res.status(400).render('admin/orologio-form', {
      title: 'Modifica orologio',
      w: { ...existing, ...w },
      images: watches.images(id),
      error: 'Marca e modello sono obbligatori.'
    });
  }
  watches.update(id, w);
  (req.files || []).forEach(f => {
    watches.addImage(id, f.filename);
    if (!existing.cover_image) {
      watches.setCover(id, f.filename);
      existing.cover_image = f.filename;
    }
  });
  res.redirect('/admin/orologi');
});

// ---------- Foto: copertina / elimina ----------
router.post('/admin/orologi/:id(\\d+)/copertina', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const img = watches.getImage(Number(req.body.image_id || 0));
  if (img && img.watch_id === id) watches.setCover(id, img.filename);
  res.redirect(`/admin/orologi/${id}/modifica`);
});

router.post('/admin/orologi/:id(\\d+)/foto-elimina', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const img = watches.getImage(Number(req.body.image_id || 0));
  if (img && img.watch_id === id) {
    watches.deleteImage(img.id);
    removeUploadFile(img.filename);
    const w = watches.get(id);
    if (w && w.cover_image === img.filename) {
      const rest = watches.images(id);
      watches.setCover(id, rest.length ? rest[0].filename : null);
    }
  }
  res.redirect(`/admin/orologi/${id}/modifica`);
});

// ---------- Orologi: elimina ----------
router.post('/admin/orologi/:id(\\d+)/elimina', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const w = watches.get(id);
  if (!w) return res.redirect('/admin/orologi');
  if (watches.hasBlockingBookings(id)) {
    return res.status(400).send(
      'Impossibile eliminare: ci sono richieste o noleggi attivi su questo orologio. ' +
      'Chiudili prima, oppure imposta lo stato su "nascosto". <a href="/admin/orologi">Torna indietro</a>'
    );
  }
  watches.images(id).forEach(img => removeUploadFile(img.filename));
  watches.remove(id);
  res.redirect('/admin/orologi');
});

// ---------- Prenotazioni ----------
const TRANSITIONS = {
  richiesta: ['approvata', 'rifiutata'],
  approvata: ['consegnato', 'annullata'],
  consegnato: ['completata']
};

router.get('/admin/prenotazioni', requireAdmin, (req, res) => {
  const filter = String(req.query.stato || '').trim();
  const valid = ['richiesta', 'approvata', 'consegnato', 'completata', 'rifiutata', 'annullata'];
  const status = valid.includes(filter) ? filter : null;
  res.render('admin/prenotazioni', {
    title: 'Prenotazioni',
    list: bookings.list(status),
    activeFilter: status,
    transitions: TRANSITIONS
  });
});

router.post('/admin/prenotazioni/:id(\\d+)/stato', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const b = bookings.get(id);
  const target = String(req.body.target || '');
  if (!b || !(TRANSITIONS[b.status] || []).includes(target)) {
    return res.redirect('/admin/prenotazioni');
  }
  // doppio controllo disponibilita' quando si approva
  if (target === 'approvata' &&
      !require('../db').bookings.isRangeFree(b.watch_id, b.start_date, b.end_date, b.id)) {
    return res.status(400).send(
      'Date non più disponibili: esiste già una prenotazione approvata che si sovrappone. ' +
      '<a href="/admin/prenotazioni">Torna indietro</a>'
    );
  }
  bookings.setStatus(id, target);
  if (target === 'consegnato') watches.setStatus(b.watch_id, 'noleggiato');
  if (target === 'completata') watches.setStatus(b.watch_id, 'disponibile');
  res.redirect('/admin/prenotazioni');
});

router.post('/admin/prenotazioni/:id(\\d+)/note', requireAdmin, (req, res) => {
  bookings.setNotes(Number(req.params.id), String(req.body.admin_notes || '').slice(0, 2000));
  res.redirect('/admin/prenotazioni');
});

// ---------- Backup database ----------
router.get('/admin/backup', requireAdmin, (req, res) => {
  checkpoint();
  const stamp = new Date().toISOString().slice(0, 10);
  res.download(DB_PATH, `alpolso-backup-${stamp}.db`);
});

module.exports = router;
