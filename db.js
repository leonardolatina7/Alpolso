// ============================================================
// AL POLSO - Database (SQLite via better-sqlite3)
// Fondamenta dati: orologi, clienti, prenotazioni, impostazioni.
// Schema versionato con PRAGMA user_version per migrazioni future.
// ============================================================
'use strict';

const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

// --- Cartella dati (DB + foto). Su Render con disco: DATA_DIR=/var/data
const DATA_DIR = process.env.DATA_DIR && process.env.DATA_DIR.trim()
  ? process.env.DATA_DIR.trim()
  : path.join(__dirname, '..', 'data');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const DB_PATH = path.join(DATA_DIR, 'alpolso.db');
const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// ------------------------------------------------------------
// MIGRAZIONI - aggiungere nuove voci in coda, mai modificare le vecchie
// ------------------------------------------------------------
const migrations = [
  // v1 - schema iniziale
  `
  CREATE TABLE IF NOT EXISTS watches (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    brand         TEXT NOT NULL,
    model         TEXT NOT NULL,
    reference     TEXT NOT NULL DEFAULT '',
    year          TEXT NOT NULL DEFAULT '',
    description   TEXT NOT NULL DEFAULT '',
    price_day     INTEGER NOT NULL DEFAULT 0,   -- euro interi
    price_weekend INTEGER NOT NULL DEFAULT 0,   -- tariffa flat 2-3 giorni
    price_month   INTEGER NOT NULL DEFAULT 0,
    deposit       INTEGER NOT NULL DEFAULT 0,   -- cauzione
    sale_price    INTEGER,                      -- se valorizzato: "provalo prima di comprarlo"
    value_estimate INTEGER,                     -- valore assicurativo interno
    status        TEXT NOT NULL DEFAULT 'disponibile', -- disponibile|noleggiato|manutenzione|nascosto
    cover_image   TEXT,
    created_at    TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS watch_images (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    watch_id  INTEGER NOT NULL REFERENCES watches(id) ON DELETE CASCADE,
    filename  TEXT NOT NULL,
    position  INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS customers (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    name       TEXT NOT NULL,
    email      TEXT NOT NULL,
    phone      TEXT NOT NULL DEFAULT '',
    doc_type   TEXT NOT NULL DEFAULT '',        -- fase 2: KYC
    doc_number TEXT NOT NULL DEFAULT '',
    kyc_status TEXT NOT NULL DEFAULT 'non_verificato',
    notes      TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_email ON customers(email);

  CREATE TABLE IF NOT EXISTS bookings (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    watch_id       INTEGER NOT NULL REFERENCES watches(id),
    customer_id    INTEGER NOT NULL REFERENCES customers(id),
    start_date     TEXT NOT NULL,               -- YYYY-MM-DD
    end_date       TEXT NOT NULL,
    days           INTEGER NOT NULL,
    occasion       TEXT NOT NULL DEFAULT '',
    message        TEXT NOT NULL DEFAULT '',
    price_quoted   INTEGER NOT NULL,
    deposit_quoted INTEGER NOT NULL,
    status         TEXT NOT NULL DEFAULT 'richiesta',
    -- richiesta -> approvata -> consegnato -> completata
    --          \\-> rifiutata      \\-> annullata
    admin_notes    TEXT NOT NULL DEFAULT '',
    created_at     TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at     TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_bookings_watch ON bookings(watch_id, status);
  CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings(status);

  CREATE TABLE IF NOT EXISTS settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL DEFAULT ''
  );
  `
];

(function migrate() {
  let v = db.pragma('user_version', { simple: true });
  while (v < migrations.length) {
    db.exec('BEGIN');
    try {
      db.exec(migrations[v]);
      v += 1;
      db.pragma(`user_version = ${v}`);
      db.exec('COMMIT');
      console.log(`[db] migrazione applicata: v${v}`);
    } catch (err) {
      db.exec('ROLLBACK');
      console.error('[db] errore migrazione:', err.message);
      throw err;
    }
  }
})();

// ------------------------------------------------------------
// OROLOGI
// ------------------------------------------------------------
const watches = {
  listPublic() {
    return db.prepare(
      `SELECT * FROM watches WHERE status IN ('disponibile','noleggiato')
       ORDER BY status = 'disponibile' DESC, created_at DESC`
    ).all();
  },
  featured(limit = 6) {
    return db.prepare(
      `SELECT * FROM watches WHERE status = 'disponibile'
       ORDER BY created_at DESC LIMIT ?`
    ).all(limit);
  },
  brandsPublic() {
    return db.prepare(
      `SELECT DISTINCT brand FROM watches
       WHERE status IN ('disponibile','noleggiato') ORDER BY brand`
    ).all().map(r => r.brand);
  },
  listAll() {
    return db.prepare(`SELECT * FROM watches ORDER BY created_at DESC`).all();
  },
  get(id) {
    return db.prepare(`SELECT * FROM watches WHERE id = ?`).get(id);
  },
  images(watchId) {
    return db.prepare(
      `SELECT * FROM watch_images WHERE watch_id = ? ORDER BY position, id`
    ).all(watchId);
  },
  create(w) {
    const info = db.prepare(
      `INSERT INTO watches
        (brand, model, reference, year, description,
         price_day, price_weekend, price_month, deposit,
         sale_price, value_estimate, status)
       VALUES (@brand,@model,@reference,@year,@description,
               @price_day,@price_weekend,@price_month,@deposit,
               @sale_price,@value_estimate,@status)`
    ).run(w);
    return info.lastInsertRowid;
  },
  update(id, w) {
    db.prepare(
      `UPDATE watches SET
         brand=@brand, model=@model, reference=@reference, year=@year,
         description=@description, price_day=@price_day,
         price_weekend=@price_weekend, price_month=@price_month,
         deposit=@deposit, sale_price=@sale_price,
         value_estimate=@value_estimate, status=@status
       WHERE id=@id`
    ).run({ ...w, id });
  },
  setStatus(id, status) {
    db.prepare(`UPDATE watches SET status=? WHERE id=?`).run(status, id);
  },
  setCover(id, filename) {
    db.prepare(`UPDATE watches SET cover_image=? WHERE id=?`).run(filename, id);
  },
  addImage(watchId, filename) {
    const pos = db.prepare(
      `SELECT COALESCE(MAX(position),0)+1 AS p FROM watch_images WHERE watch_id=?`
    ).get(watchId).p;
    db.prepare(
      `INSERT INTO watch_images (watch_id, filename, position) VALUES (?,?,?)`
    ).run(watchId, filename, pos);
    return pos;
  },
  getImage(imageId) {
    return db.prepare(`SELECT * FROM watch_images WHERE id=?`).get(imageId);
  },
  deleteImage(imageId) {
    db.prepare(`DELETE FROM watch_images WHERE id=?`).run(imageId);
  },
  hasBlockingBookings(watchId) {
    const r = db.prepare(
      `SELECT COUNT(*) AS n FROM bookings
       WHERE watch_id=? AND status IN ('richiesta','approvata','consegnato')`
    ).get(watchId);
    return r.n > 0;
  },
  remove(id) {
    db.prepare(`DELETE FROM watches WHERE id=?`).run(id);
  }
};

// ------------------------------------------------------------
// CLIENTI
// ------------------------------------------------------------
const customers = {
  upsert({ name, email, phone }) {
    const e = email.trim().toLowerCase();
    const existing = db.prepare(`SELECT * FROM customers WHERE email=?`).get(e);
    if (existing) {
      db.prepare(`UPDATE customers SET name=?, phone=? WHERE id=?`)
        .run(name, phone, existing.id);
      return existing.id;
    }
    return db.prepare(
      `INSERT INTO customers (name, email, phone) VALUES (?,?,?)`
    ).run(name, e, phone).lastInsertRowid;
  },
  get(id) {
    return db.prepare(`SELECT * FROM customers WHERE id=?`).get(id);
  }
};

// ------------------------------------------------------------
// PRENOTAZIONI
// ------------------------------------------------------------
const bookings = {
  // sovrapposizione con prenotazioni che bloccano il calendario
  isRangeFree(watchId, start, end, excludeId = 0) {
    const r = db.prepare(
      `SELECT COUNT(*) AS n FROM bookings
       WHERE watch_id = ?
         AND id != ?
         AND status IN ('approvata','consegnato')
         AND NOT (end_date < ? OR start_date > ?)`
    ).get(watchId, excludeId, start, end);
    return r.n === 0;
  },
  create(b) {
    return db.prepare(
      `INSERT INTO bookings
        (watch_id, customer_id, start_date, end_date, days, occasion,
         message, price_quoted, deposit_quoted)
       VALUES (@watch_id,@customer_id,@start_date,@end_date,@days,@occasion,
               @message,@price_quoted,@deposit_quoted)`
    ).run(b).lastInsertRowid;
  },
  get(id) {
    return db.prepare(
      `SELECT b.*, w.brand, w.model, w.reference, w.cover_image,
              c.name AS customer_name, c.email AS customer_email,
              c.phone AS customer_phone
       FROM bookings b
       JOIN watches w ON w.id = b.watch_id
       JOIN customers c ON c.id = b.customer_id
       WHERE b.id = ?`
    ).get(id);
  },
  list(status = null) {
    const base =
      `SELECT b.*, w.brand, w.model, w.reference,
              c.name AS customer_name, c.email AS customer_email,
              c.phone AS customer_phone
       FROM bookings b
       JOIN watches w ON w.id = b.watch_id
       JOIN customers c ON c.id = b.customer_id`;
    if (status) {
      return db.prepare(base + ` WHERE b.status=? ORDER BY b.created_at DESC`)
        .all(status);
    }
    return db.prepare(base + ` ORDER BY b.created_at DESC LIMIT 200`).all();
  },
  setStatus(id, status) {
    db.prepare(
      `UPDATE bookings SET status=?, updated_at=datetime('now') WHERE id=?`
    ).run(status, id);
  },
  setNotes(id, notes) {
    db.prepare(
      `UPDATE bookings SET admin_notes=?, updated_at=datetime('now') WHERE id=?`
    ).run(notes, id);
  },
  countByStatus(status) {
    return db.prepare(`SELECT COUNT(*) AS n FROM bookings WHERE status=?`)
      .get(status).n;
  },
  upcomingDeliveries(limit = 5) {
    return db.prepare(
      `SELECT b.*, w.brand, w.model, c.name AS customer_name, c.phone AS customer_phone
       FROM bookings b
       JOIN watches w ON w.id = b.watch_id
       JOIN customers c ON c.id = b.customer_id
       WHERE b.status = 'approvata' AND b.start_date >= date('now','-1 day')
       ORDER BY b.start_date ASC LIMIT ?`
    ).all(limit);
  },
  latest(limit = 8) {
    return db.prepare(
      `SELECT b.*, w.brand, w.model, c.name AS customer_name
       FROM bookings b
       JOIN watches w ON w.id = b.watch_id
       JOIN customers c ON c.id = b.customer_id
       ORDER BY b.created_at DESC LIMIT ?`
    ).all(limit);
  }
};

// Checkpoint WAL prima di un backup del file .db
function checkpoint() {
  db.pragma('wal_checkpoint(TRUNCATE)');
}

module.exports = { db, watches, customers, bookings, checkpoint, DATA_DIR, UPLOADS_DIR, DB_PATH };
