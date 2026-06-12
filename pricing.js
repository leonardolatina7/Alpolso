// ============================================================
// AL POLSO - Motore prezzi
// Regole (le stesse mostrate al cliente in "Come funziona"):
//   1 giorno          -> tariffa giornaliera
//   2-3 giorni        -> tariffa weekend flat (se impostata), altrimenti giornaliera x giorni
//   4-27 giorni       -> giornaliera x giorni, MAI piu' della tariffa mensile
//   28+ giorni        -> tariffa mensile pro-rata (mese = 30 giorni)
// ============================================================
'use strict';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseDate(s) {
  if (typeof s !== 'string' || !DATE_RE.test(s)) return null;
  const d = new Date(s + 'T00:00:00Z');
  return Number.isNaN(d.getTime()) ? null : d;
}

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

// giorni inclusivi: 12/07 -> 14/07 = 3 giorni
function calcDays(startStr, endStr) {
  const a = parseDate(startStr);
  const b = parseDate(endStr);
  if (!a || !b) return null;
  const diff = Math.round((b - a) / 86400000) + 1;
  return diff >= 1 ? diff : null;
}

function calcPrice(watch, days) {
  if (!days || days < 1) return null;
  const day = Number(watch.price_day) || 0;
  const weekend = Number(watch.price_weekend) || 0;
  const month = Number(watch.price_month) || 0;

  let price;
  if (days >= 28 && month > 0) {
    price = Math.round(month * (days / 30));
  } else if (days >= 2 && days <= 3 && weekend > 0) {
    price = weekend;
  } else {
    price = day * days;
    if (month > 0 && price > month) price = month; // cap mensile
    if (price === 0 && weekend > 0 && days <= 3) price = weekend;
    if (price === 0 && month > 0) price = month;
  }
  return price > 0 ? price : null;
}

module.exports = { calcDays, calcPrice, parseDate, todayStr };
