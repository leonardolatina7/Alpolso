// ============================================================
// AL POLSO - Noleggio orologi di lusso
// Server principale (Express + EJS + SQLite)
// Avvio: node server.js   |   Porta: process.env.PORT o 3000
// ============================================================
'use strict';

require('dotenv').config();

const path = require('path');
const crypto = require('crypto');
const express = require('express');
const cookieSession = require('cookie-session');

const { UPLOADS_DIR, DATA_DIR } = require('./src/db');
const { locals } = require('./src/middleware');
const publicRoutes = require('./src/routes/public');
const adminRoutes = require('./src/routes/admin');

const app = express();
const PORT = process.env.PORT || 3000;
const PROD = process.env.NODE_ENV === 'production' || Boolean(process.env.RENDER);

// Dietro al proxy di Render serve per cookie "secure" e req.ip corretto
app.set('trust proxy', 1);

// Viste
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// Body parser
app.use(express.urlencoded({ extended: false, limit: '200kb' }));

// Sessione admin (cookie firmato, nessun database di sessione)
const secret = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
if (!process.env.SESSION_SECRET) {
  console.warn('[avviso] SESSION_SECRET non impostata: i login admin cadono ad ogni riavvio.');
}
app.use(cookieSession({
  name: 'alpolso.sid',
  keys: [secret],
  maxAge: 12 * 60 * 60 * 1000, // 12 ore
  httpOnly: true,
  sameSite: 'lax',
  secure: PROD
}));

// Header di sicurezza essenziali
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Statici
app.use(express.static(path.join(__dirname, 'public'), { maxAge: PROD ? '7d' : 0 }));
app.use('/uploads', express.static(UPLOADS_DIR, { maxAge: PROD ? '7d' : 0 }));

// Variabili per le viste
app.use(locals);

// Rotte
app.use(publicRoutes);
app.use(adminRoutes);

// 404
app.use((req, res) => {
  res.status(404).render('404', { title: 'Pagina non trovata' });
});

// Errori
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error('[errore]', err);
  if (err && err.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).send('Foto troppo grande: massimo 8 MB per file. <a href="javascript:history.back()">Torna indietro</a>');
  }
  res.status(500).send('Errore interno. Riprova tra poco.');
});

app.listen(PORT, () => {
  console.log('============================================');
  console.log(`  ${process.env.SITE_NAME || 'Al Polso'} avviato sulla porta ${PORT}`);
  console.log(`  Dati salvati in: ${DATA_DIR}`);
  console.log(`  Pannello admin:  /admin`);
  console.log('============================================');
});
