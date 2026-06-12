// ============================================================
// AL POLSO - Middleware condivisi
// ============================================================
'use strict';

const crypto = require('crypto');

// --- Confronto password a tempo costante
function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

// --- Protezione pannello admin
function requireAdmin(req, res, next) {
  if (req.session && req.session.admin === true) return next();
  return res.redirect('/admin/login');
}

// --- Variabili disponibili in tutte le viste EJS
function locals(req, res, next) {
  res.locals.siteName = process.env.SITE_NAME || 'Al Polso';
  res.locals.contactCity = process.env.CONTACT_CITY || '';
  res.locals.contactEmail = process.env.CONTACT_EMAIL || '';
  res.locals.contactPhone = process.env.CONTACT_PHONE || '';
  res.locals.path = req.path;
  res.locals.fmt = n => '€ ' + Number(n || 0).toLocaleString('it-IT');
  res.locals.fmtDate = iso => {
    if (!iso) return '';
    const [y, m, d] = String(iso).slice(0, 10).split('-');
    return `${d}/${m}/${y}`;
  };
  res.locals.statusLabel = s => ({
    richiesta: 'Da gestire',
    approvata: 'Approvata',
    consegnato: 'Al polso del cliente',
    completata: 'Completata',
    rifiutata: 'Rifiutata',
    annullata: 'Annullata',
    disponibile: 'Disponibile',
    noleggiato: 'Noleggiato',
    manutenzione: 'In manutenzione',
    nascosto: 'Nascosto'
  }[s] || s);
  next();
}

// --- Rate limit minimale in memoria (per i form pubblici)
const hits = new Map(); // ip -> [timestamps]
function rateLimit({ windowMs = 60 * 60 * 1000, max = 6 } = {}) {
  return (req, res, next) => {
    const ip = req.ip || 'unknown';
    const now = Date.now();
    const arr = (hits.get(ip) || []).filter(t => now - t < windowMs);
    if (arr.length >= max) {
      return res.status(429).send(
        'Troppe richieste da questo indirizzo. Riprova tra un\'ora oppure contattaci direttamente.'
      );
    }
    arr.push(now);
    hits.set(ip, arr);
    // pulizia periodica grossolana
    if (hits.size > 5000) hits.clear();
    next();
  };
}

module.exports = { requireAdmin, locals, rateLimit, safeEqual };
