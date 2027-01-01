const deliveryLogStore = require('../services/deliveryLogStore');
const whatsappService = require('../services/whatsappService');
const whatsappWebService = require('../services/whatsappWebService');
const userRepository = require('../repositories/userRepository');
const { AppError } = require('../middleware/errorHandler');

function isTwilioConfigured() {
  const provider = String(process.env.WHATSAPP_PROVIDER || 'meta').trim().toLowerCase();
  if (process.env.MOCK_MODE === 'true') {
    return true;
  }
  if (provider === 'twilio') {
    return Boolean(
      process.env.TWILIO_ACCOUNT_SID &&
        process.env.TWILIO_AUTH_TOKEN &&
        process.env.TWILIO_WHATSAPP_FROM
    );
  }
  return Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
}

async function getWhatsAppStatus(req, res) {
  const userId = req.user ? req.user.id : null;
  const mode =
    process.env.TWILIO_CONTENT_SID && String(process.env.TWILIO_CONTENT_SID).trim()
      ? 'template_mode'
      : 'sandbox_body';

  res.status(200).json({
    success: true,
    data: {
      mode,
      configured: isTwilioConfigured(),
      lastSentAt: deliveryLogStore.getLastSentAt({ userId })
    }
  });
}

async function getWhatsAppLogs(req, res) {
  const userId = req.user ? req.user.id : null;
  const logs = deliveryLogStore.listDeliveryLogs({ userId });
  res.status(200).json({
    success: true,
    data: { logs }
  });
}

async function retryWhatsAppDelivery(req, res) {
  const userId = req.user ? req.user.id : null;
  const logId = String(req.params.id || '').trim();
  if (!logId) {
    throw new AppError('Delivery log ID is required.', 400);
  }

  const existing = deliveryLogStore.findDeliveryLogById(logId, { userId });
  if (!existing) {
    throw new AppError('Delivery log entry not found.', 404);
  }

  const user = await userRepository.findById(userId);
  const recipient = existing.recipient || (user && user.whatsappNumber) || '';
  if (!recipient) {
    throw new AppError('WhatsApp number is not configured for this account.', 400);
  }

  const outboundEmail = {
    sender: existing.sender,
    subject: existing.emailSubject,
    body: existing.priority
      ? `[${existing.priority}] ${existing.summary || existing.emailSubject}`
      : existing.summary || existing.emailSubject,
    receivedAt: new Date().toISOString()
  };

  let delivery;
  try {
    if (userId && whatsappWebService.isConnected(userId)) {
      delivery = await whatsappWebService.sendPersonalAlert(userId, outboundEmail);
    }
    if (!delivery || !delivery.success) {
      delivery = await whatsappService.sendAlert(recipient, outboundEmail);
    }
  } catch (err) {
    delivery = {
      success: false,
      waMessageId: null,
      error: err && err.message ? err.message : 'WhatsApp delivery error'
    };
  }

  const updated = deliveryLogStore.updateDeliveryLog(
    logId,
    {
      status: delivery.success ? 'sent' : 'failed',
      twilioSid: delivery.success ? delivery.waMessageId || existing.twilioSid : existing.twilioSid,
      errorMessage: delivery.success ? null : delivery.error || 'Delivery retry failed',
      timestamp: new Date().toISOString()
    },
    { userId }
  );

  res.status(200).json({
    success: true,
    data: { log: updated }
  });
}

async function getConnectStatus(req, res) {
  const status = whatsappWebService.getStatus(req.user.id);
  res.status(200).json({
    success: true,
    data: status
  });
}

async function startQrConnect(req, res) {
  const status = await whatsappWebService.startQrSession(req.user.id);
  res.status(200).json({
    success: true,
    data: status
  });
}

async function requestPairingCode(req, res) {
  const { phone } = req.body || {};
  if (!phone || !String(phone).trim()) {
    throw new AppError('Phone number in E.164 format (e.g. +91XXXXXXXXXX) is required.', 400);
  }
  try {
    const status = await whatsappWebService.requestPairingCode(req.user.id, String(phone).trim());
    res.status(200).json({
      success: true,
      data: status
    });
  } catch (err) {
    throw new AppError(err.message || 'Failed to generate pairing code.', err.statusCode || 400);
  }
}

async function disconnectPersonalWhatsApp(req, res) {
  const status = await whatsappWebService.disconnect(req.user.id);
  res.status(200).json({
    success: true,
    data: status
  });
}

module.exports = {
  getWhatsAppStatus,
  getWhatsAppLogs,
  retryWhatsAppDelivery,
  getConnectStatus,
  startQrConnect,
  requestPairingCode,
  disconnectPersonalWhatsApp
};