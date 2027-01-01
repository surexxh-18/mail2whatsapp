/**
 * Telegram Bot Fallback Delivery Service
 * --------------------------------------
 * Used ONLY when WhatsApp delivery fails (and user enabled fallback + set chat ID).
 * Supports MOCK_TELEGRAM=true for testing without network calls.
 * Never logs bot tokens or email bodies.
 */

function clean(value, max) {
  const normalized = String(value ?? '').replace(/\s+/g, ' ').trim();
  if (!normalized) return '-';
  return normalized.slice(0, max);
}

function formatTelegramAlert(email) {
  const sender = clean(email && email.sender, 100);
  const subject = clean(email && email.subject, 150);
  const preview = clean(email && email.body, 300);

  return [
    'Mail2WhatsApp Fallback Alert',
    `From: ${sender}`,
    `Subject: ${subject}`,
    `Summary: ${preview}`
  ].join('\n');
}

async function sendAlert(chatId, email) {
  const cleanChatId = String(chatId ?? '').trim();
  if (!/^-?\d{5,20}$/.test(cleanChatId)) {
    return {
      success: false,
      messageId: null,
      error: 'Invalid Telegram chat ID.'
    };
  }

  if (!email || !email.sender || !email.subject) {
    return {
      success: false,
      messageId: null,
      error: 'Email sender and subject are required.'
    };
  }

  if (process.env.MOCK_TELEGRAM === 'true') {
    return {
      success: true,
      messageId: `tg-mock-${Date.now()}`,
      error: null
    };
  }

  const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  if (!token) {
    return {
      success: false,
      messageId: null,
      error: 'TELEGRAM_BOT_TOKEN is not configured.'
    };
  }

  const url = `https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`;
  const text = formatTelegramAlert(email);

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        chat_id: cleanChatId,
        text
      }),
      signal: AbortSignal.timeout(10000)
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.ok === false) {
      return {
        success: false,
        messageId: null,
        error:
          (data && data.description) ||
          `Telegram API error (HTTP ${response.status})`
      };
    }

    const msgId =
      data && data.result && data.result.message_id !== undefined
        ? String(data.result.message_id)
        : null;

    return {
      success: true,
      messageId: msgId,
      error: null
    };
  } catch (err) {
    return {
      success: false,
      messageId: null,
      error: err && err.message ? 'Telegram request failed or timed out.' : 'Telegram request failed.'
    };
  }
}

module.exports = {
  formatTelegramAlert,
  sendAlert
};
