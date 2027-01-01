/**
 * WhatsApp Delivery Service (Meta WhatsApp Cloud API + Twilio Sandbox + MOCK_MODE)
 * ---------------------------------------------------------------------------
 * Required contract:
 * - sendAlert(phone, email) -> Promise<{ success: boolean, waMessageId: string | null, error: string | null }>
 */

const DIGITS_PHONE_REGEX = /^[1-9]\d{7,14}$/;

function clean(value, max) {
  const normalized = String(value ?? '').replace(/\s+/g, ' ').trim();
  if (!normalized) {
    return '-';
  }
  return normalized.slice(0, max);
}

function formatTimestampIST(receivedAt) {
  const date = receivedAt ? new Date(receivedAt) : new Date();
  const validDate = Number.isNaN(date.getTime()) ? new Date() : date;

  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short'
  }).format(validDate);
}

function buildTemplateParameters(email) {
  return [
    { type: 'text', text: clean(email.sender, 100) },
    { type: 'text', text: clean(email.subject, 150) },
    { type: 'text', text: clean(email.body, 150) },
    { type: 'text', text: clean(formatTimestampIST(email.receivedAt), 40) }
  ];
}

function formatFixedAlert(email) {
  const sender = clean(email && email.sender, 100);
  const subject = clean(email && email.subject, 150);
  const preview = clean(email && email.body, 150);
  const received = clean(formatTimestampIST(email && email.receivedAt), 40);

  return [
    '*Mail2WhatsApp Alert*',
    `From: ${sender}`,
    `Subject: ${subject}`,
    `Summary: ${preview}`,
    `Received: ${received}`
  ].join('\n');
}

async function sendViaTwilio(toDigits, email) {
  const {
    TWILIO_ACCOUNT_SID,
    TWILIO_AUTH_TOKEN,
    TWILIO_WHATSAPP_FROM,
    TWILIO_CONTENT_SID
  } = process.env;

  if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || !TWILIO_WHATSAPP_FROM) {
    return {
      success: false,
      waMessageId: null,
      error: 'Missing Twilio configuration (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_WHATSAPP_FROM).'
    };
  }

  const fromRaw = String(TWILIO_WHATSAPP_FROM).trim();
  const from = fromRaw.startsWith('whatsapp:') ? fromRaw : `whatsapp:${fromRaw}`;
  const to = `whatsapp:+${toDigits}`;
  const contentSid = String(TWILIO_CONTENT_SID || '').trim();

  const formFields = contentSid
    ? {
        From: from,
        To: to,
        ContentSid: contentSid,
        ContentVariables: JSON.stringify({
          1: clean(email && email.sender, 100),
          2: clean(email && email.subject, 150),
          3: clean(email && email.body, 150),
          4: clean(formatTimestampIST(email && email.receivedAt), 40)
        })
      }
    : {
        From: from,
        To: to,
        Body: formatFixedAlert(email)
      };

  const url = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(
    TWILIO_ACCOUNT_SID
  )}/Messages.json`;

  const auth = Buffer.from(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`, 'utf8').toString('base64');

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: new URLSearchParams(formFields).toString(),
      signal: AbortSignal.timeout(10000)
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      const rawMessage =
        data && data.message ? String(data.message) : `Twilio API error (HTTP ${response.status})`;
      const isContentSidError =
        /content\s*sid|63016|outside the allowed window/i.test(rawMessage) ||
        (data && data.code === 63016);
      return {
        success: false,
        waMessageId: null,
        error: isContentSidError
          ? `${rawMessage} — Reply "hi" (or "join <sandbox-keyword>") to ${fromRaw} on WhatsApp to open the 24-hour Sandbox window, or set TWILIO_CONTENT_SID in backend/.env.`
          : rawMessage
      };
    }

    return {
      success: true,
      waMessageId: data && data.sid ? data.sid : null,
      error: null
    };
  } catch (err) {
    return {
      success: false,
      waMessageId: null,
      error: err && err.message ? err.message : 'Failed to reach Twilio WhatsApp API.'
    };
  }
}

async function sendViaMeta(toDigits, email) {
  const {
    WHATSAPP_TOKEN,
    WHATSAPP_PHONE_NUMBER_ID,
    WHATSAPP_API_VERSION = 'v21.0',
    WHATSAPP_TEMPLATE_NAME = 'mail2whatsapp_alert',
    WHATSAPP_TEMPLATE_LANG = 'en'
  } = process.env;

  if (!WHATSAPP_TOKEN || !WHATSAPP_PHONE_NUMBER_ID) {
    return {
      success: false,
      waMessageId: null,
      error: 'Missing WHATSAPP_TOKEN or WHATSAPP_PHONE_NUMBER_ID configuration.'
    };
  }

  const parameters = buildTemplateParameters(email);
  const url = `https://graph.facebook.com/${WHATSAPP_API_VERSION}/${WHATSAPP_PHONE_NUMBER_ID}/messages`;
  const payload = {
    messaging_product: 'whatsapp',
    to: toDigits,
    type: 'template',
    template: {
      name: WHATSAPP_TEMPLATE_NAME,
      language: {
        code: WHATSAPP_TEMPLATE_LANG
      },
      components: [
        {
          type: 'body',
          parameters
        }
      ]
    }
  };

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${WHATSAPP_TOKEN}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000)
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      const apiError =
        data && data.error && data.error.message
          ? data.error.message
          : `Meta API error (HTTP ${response.status})`;
      return {
        success: false,
        waMessageId: null,
        error: apiError
      };
    }

    const waMessageId =
      data && Array.isArray(data.messages) && data.messages[0] && data.messages[0].id
        ? data.messages[0].id
        : null;

    return {
      success: true,
      waMessageId,
      error: null
    };
  } catch (err) {
    return {
      success: false,
      waMessageId: null,
      error: err && err.message ? err.message : 'Failed to reach Meta WhatsApp Cloud API.'
    };
  }
}

async function sendAlert(phone, email) {
  const to = String(phone || '').replace(/\D/g, '');
  if (!DIGITS_PHONE_REGEX.test(to)) {
    return {
      success: false,
      waMessageId: null,
      error: 'Invalid WhatsApp phone number. Expected 8-15 digits with country code.'
    };
  }

  if (!email || !email.sender || !email.subject) {
    return {
      success: false,
      waMessageId: null,
      error: 'Email sender and subject are required.'
    };
  }

  if (process.env.MOCK_MODE === 'true') {
    return {
      success: true,
      waMessageId: 'mock-' + Date.now(),
      error: null
    };
  }

  const provider = String(process.env.WHATSAPP_PROVIDER || 'meta').trim().toLowerCase();
  if (provider === 'twilio') {
    return sendViaTwilio(to, email);
  }

  return sendViaMeta(to, email);
}

async function fetchTwilioMessageStatus(messageSid) {
  if (!messageSid || process.env.MOCK_MODE === 'true') {
    return { status: null, error: null };
  }

  const provider = String(process.env.WHATSAPP_PROVIDER || 'meta').trim().toLowerCase();
  if (provider !== 'twilio') {
    return { status: null, error: null };
  }

  const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN } = process.env;
  if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN) {
    return { status: null, error: 'Missing Twilio credentials for status check.' };
  }

  const url = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(
    TWILIO_ACCOUNT_SID
  )}/Messages/${encodeURIComponent(messageSid)}.json`;
  const auth = Buffer.from(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`, 'utf8').toString('base64');

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: { Authorization: `Basic ${auth}` },
      signal: AbortSignal.timeout(10000)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return {
        status: null,
        error: data && data.message ? data.message : `Twilio status HTTP ${response.status}`
      };
    }
    return {
      status: data && data.status ? String(data.status).toLowerCase() : null,
      error: data && data.error_message ? String(data.error_message) : null
    };
  } catch {
    return { status: null, error: 'Failed to check Twilio message status.' };
  }
}

module.exports = {
  clean,
  formatTimestampIST,
  buildTemplateParameters,
  formatFixedAlert,
  sendAlert,
  fetchTwilioMessageStatus
};
