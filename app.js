// ============================================================
// AL POLSO - JS lato client (leggero, nessuna dipendenza)
// 1) Galleria: clic sulla miniatura -> cambia la foto grande
// 2) Stima prezzo live nel form di richiesta
//    (stesse regole di src/pricing.js: il server resta l'autorita')
// ============================================================
(function () {
  'use strict';

  // ---------- 1. Galleria ----------
  var mainImg = document.getElementById('gal-main-img');
  if (mainImg) {
    var thumbs = document.querySelectorAll('.gal-thumb');
    for (var i = 0; i < thumbs.length; i++) {
      thumbs[i].addEventListener('click', function () {
        var src = this.getAttribute('data-src');
        if (src) mainImg.src = src;
      });
    }
  }

  // ---------- 2. Stima prezzo ----------
  var form = document.getElementById('book-form');
  var box = document.getElementById('estimate');
  if (!form || !box) return;

  var priceEl = document.getElementById('estimate-price');
  var daysEl = document.getElementById('estimate-days');
  var startEl = form.querySelector('input[name="start_date"]');
  var endEl = form.querySelector('input[name="end_date"]');
  if (!priceEl || !daysEl || !startEl || !endEl) return;

  var pDay = parseInt(form.getAttribute('data-price-day'), 10) || 0;
  var pWeekend = parseInt(form.getAttribute('data-price-weekend'), 10) || 0;
  var pMonth = parseInt(form.getAttribute('data-price-month'), 10) || 0;

  function calcDays(a, b) {
    var d1 = new Date(a + 'T00:00:00Z');
    var d2 = new Date(b + 'T00:00:00Z');
    if (isNaN(d1) || isNaN(d2)) return null;
    var diff = Math.round((d2 - d1) / 86400000) + 1; // giorni inclusivi
    return diff >= 1 ? diff : null;
  }

  // Stesse regole del server (src/pricing.js)
  function calcPrice(days) {
    if (!days || days < 1) return null;
    var price;
    if (days >= 28 && pMonth > 0) {
      price = Math.round(pMonth * (days / 30));
    } else if (days >= 2 && days <= 3 && pWeekend > 0) {
      price = pWeekend;
    } else {
      price = pDay * days;
      if (pMonth > 0 && price > pMonth) price = pMonth;
      if (price === 0 && pWeekend > 0 && days <= 3) price = pWeekend;
      if (price === 0 && pMonth > 0) price = pMonth;
    }
    return price > 0 ? price : null;
  }

  function fmtEUR(n) {
    return '\u20AC ' + Number(n).toLocaleString('it-IT');
  }

  function update() {
    var s = startEl.value;
    var e = endEl.value;
    if (!s || !e) { box.hidden = true; return; }
    var days = calcDays(s, e);
    var price = days ? calcPrice(days) : null;
    if (!price) { box.hidden = true; return; }
    priceEl.textContent = fmtEUR(price);
    daysEl.textContent = 'per ' + days + (days === 1 ? ' giorno' : ' giorni');
    box.hidden = false;
  }

  startEl.addEventListener('change', function () {
    // UX: se la fine e' vuota o precedente, allineala all'inizio
    if (startEl.value && (!endEl.value || endEl.value < startEl.value)) {
      endEl.value = startEl.value;
    }
    if (startEl.value) endEl.min = startEl.value;
    update();
  });
  endEl.addEventListener('change', update);
  update();
})();
