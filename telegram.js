// ============================================================
// AL POLSO - Notifiche Telegram
// Riusa il token di un bot esistente (es. Watch Price Bot) e il
// chat_id del proprietario. Se le variabili non sono impostate,
// il sito funziona lo stesso: semplicemente non notifica.
// Richiede Node 18+ (fetch globale).
// ============================================================
'use strict';

const TOKEN = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
const CHAT_ID = (process.env.TELEGRAM_CHAT_ID || '').trim();

const enabled = Boolean(TOKEN && CHAT_ID);

function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

async function send(text) {
  if (!enabled) return false;
  try {
    const res = await fetch(`https://api.telegram.org/bot${TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        chat_id: CHAT_ID,
        text,
        parse_mode: 'HTML',
        disable_web_page_preview: true
      })
    });
    if (!res.ok) {
      console.error('[telegram] risposta non ok:', res.status);
      return false;
    }
    return true;
  } catch (err) {
    console.error('[telegram] errore invio:', err.message);
    return false;
  }
}

function fmtEUR(n) {
  return '€ ' + Number(n || 0).toLocaleString('it-IT');
}

function fmtDateIT(iso) {
  const [y, m, d] = String(iso).split('-');
  return `${d}/${m}/${y}`;
}

// Notifica nuova richiesta di noleggio
function notifyNewBooking(b) {
  const lines = [
    '🔔 <b>NUOVA RICHIESTA NOLEGGIO</b>',
    '',
    `⌚ <b>${escapeHtml(b.brand)} ${escapeHtml(b.model)}</b>` +
      (b.reference ? ` (rif. ${escapeHtml(b.reference)})` : ''),
    `📅 ${fmtDateIT(b.start_date)} → ${fmtDateIT(b.end_date)} (${b.days} gg)`,
    `💰 ${fmtEUR(b.price_quoted)} + cauzione ${fmtEUR(b.deposit_quoted)}`,
    `🎯 ${escapeHtml(b.occasion || 'non indicata')}`,
    '',
    `👤 ${escapeHtml(b.customer_name)}`,
    `📞 ${escapeHtml(b.customer_phone)}`,
    `✉️ ${escapeHtml(b.customer_email)}`
  ];
  if (b.message) lines.push('', `💬 ${escapeHtml(b.message)}`);
  lines.push('', '➡️ Gestiscila dal pannello: /admin/prenotazioni');
  return send(lines.join('\n'));
}

module.exports = { send, notifyNewBooking, enabled };
