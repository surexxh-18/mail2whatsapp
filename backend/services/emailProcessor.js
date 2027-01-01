const userRepository = require('../repositories/userRepository');
const preferenceRepository = require('../repositories/preferenceRepository');
const notificationRepository = require('../repositories/notificationRepository');
const gmailTokenRepository = require('../repositories/gmailTokenRepository');
const userSettingsRepository = require('../repositories/userSettingsRepository');
const gmailService = require('./gmailService');
const spamFilter = require('./spamFilter');
const whatsappService = require('./whatsappService');
const whatsappWebService = require('./whatsappWebService');
const telegramService = require('./telegramService');
const summaryService = require('./summaryService');
const quietHoursService = require('./quietHoursService');
const whitelistStore = require('./whitelistStore');
const deliveryLogStore = require('./deliveryLogStore');
const priorityTagger = require('./priorityTagger');
const processedEmailStore = require('./processedEmailStore');
const replySuggester = require('./replySuggester');
const routingRepository = require('../repositories/routingRepository');
const routingService = require('./routingService');
const { AppError } = require('../middleware/errorHandler');

const DEFAULT_SEND_DELAY_MS = 1500;
const AUTOMATED_SENDER_REGEX =
  /^(?:no-?reply|do-?not-?reply|noreply|donotreply|billing|news(?:letter)?|digest|promo(?:tions?)?|marketing|automated|mailer-daemon|bounce|bulk)@|\b(?:no-?reply|do-?not-?reply|mailer-daemon|newsletter)\b/i;
const AUTOMATED_CONTENT_REGEX =
  /\b(?:unsubscribe|opt[- ]?out|view in browser|manage preferences|weekly (?:roundup|digest|newsletter)|monthly (?:roundup|digest|newsletter)|daily digest)\b/i;
let pollTimer = null;
let isPollingInProgress = false;

function isAutomatedOrPromotional(email) {
  const sender = String(email?.sender || '').toLowerCase();
  const angleMatch = sender.match(/<([^>]+)>/);
  const senderEmail = angleMatch ? angleMatch[1].trim() : sender.trim();
  const content = `${String(email?.subject || '')} ${String(email?.body || '')}`;
  return AUTOMATED_SENDER_REGEX.test(senderEmail) || AUTOMATED_SENDER_REGEX.test(sender) || AUTOMATED_CONTENT_REGEX.test(content);
}

function hasExplicitRoutingRuleMatch(email, priority, roles, rules, router) {
  if (!router || typeof router.ruleMatchesEmail !== 'function') return false;
  if (!Array.isArray(rules) || rules.length === 0) return false;
  const enabledRoleIds = new Set(
    (Array.isArray(roles) ? roles : [])
      .filter((r) => r && r.enabled && r.whatsappNumber)
      .map((r) => r.id)
  );
  return rules.some(
    (rule) =>
      rule &&
      rule.enabled &&
      enabledRoleIds.has(rule.roleId) &&
      router.ruleMatchesEmail(rule, email, priority)
  );
}

function waitMs(ms) {
  if (!ms || ms <= 0) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    if (typeof timer.unref === 'function') timer.unref();
  });
}

async function deliverAlertWithFallback({
  userId = null,
  phone,
  outboundEmail,
  userSettings,
  whatsappWeb = whatsappWebService,
  whatsapp = whatsappService,
  telegram = telegramService
}) {
  if (
    userId !== null &&
    userId !== undefined &&
    whatsappWeb &&
    typeof whatsappWeb.isConnected === 'function' &&
    whatsappWeb.isConnected(userId)
  ) {
    const personalResult = await whatsappWeb.sendPersonalAlert(userId, outboundEmail);
    if (personalResult && personalResult.success) {
      return {
        success: true,
        deliveryChannel: 'whatsapp',
        waMessageId: personalResult.waMessageId || null,
        fallbackError: null,
        error: null
      };
    }
  }

  const delivery = await whatsapp.sendAlert(phone, outboundEmail);
  let waSucceeded = Boolean(delivery && delivery.success);
  let waError = (delivery && delivery.error) || 'WhatsApp delivery failed';

  if (
    waSucceeded &&
    delivery.waMessageId &&
    typeof whatsapp.fetchTwilioMessageStatus === 'function'
  ) {
    const statusCheck = await whatsapp.fetchTwilioMessageStatus(delivery.waMessageId);
    if (
      statusCheck &&
      (statusCheck.status === 'failed' || statusCheck.status === 'undelivered')
    ) {
      waSucceeded = false;
      waError =
        statusCheck.error || `Twilio delivery ${statusCheck.status} (${delivery.waMessageId})`;
    }
  }

  if (waSucceeded) {
    return {
      success: true,
      deliveryChannel: 'whatsapp',
      waMessageId: delivery.waMessageId || null,
      fallbackError: null,
      error: null
    };
  }

  if (userSettings && userSettings.fallbackEnabled && userSettings.telegramChatId) {
    const tgResult = await telegram.sendAlert(userSettings.telegramChatId, outboundEmail);
    if (tgResult && tgResult.success) {
      return {
        success: true,
        deliveryChannel: 'telegram',
        waMessageId: tgResult.messageId || null,
        fallbackError: waError,
        error: null
      };
    }
    const tgErr = (tgResult && tgResult.error) || 'Telegram fallback failed';
    return {
      success: false,
      deliveryChannel: null,
      waMessageId: null,
      fallbackError: waError,
      error: `WhatsApp: ${waError}; Telegram: ${tgErr}`.slice(0, 255)
    };
  }

  return {
    success: false,
    deliveryChannel: null,
    waMessageId: null,
    fallbackError: null,
    error: String(waError).slice(0, 255)
  };
}

/**
 * Check new Gmail messages for one user:
 * 1. Verify user, connected Gmail token, and WhatsApp number.
 * 2. Fetch emails via gmailService.fetchNewEmails(user).
 * 3. Save each email as 'pending' first to guarantee deduplication.
 * 4. Classify via spamFilter.classify(email, preferences).
 * 5. Send ONLY if preferred AND not spam; mark spam and non-preferred as 'skipped'.
 * Never logs refresh tokens or email bodies.
 */
async function checkUserEmails(userId, deps = {}) {
  const users = deps.userRepository || userRepository;
  const prefs = deps.preferenceRepository || preferenceRepository;
  const notifications = deps.notificationRepository || notificationRepository;
  const tokens = deps.gmailTokenRepository || gmailTokenRepository;
  const settingsRepo = deps.userSettingsRepository || userSettingsRepository;
  const gmail = deps.gmailService || gmailService;
  const spam = deps.spamFilter || spamFilter;
  const whatsapp = deps.whatsappService || whatsappService;
  const whatsappWeb = deps.whatsappWebService || whatsappWebService;
  const telegram = deps.telegramService || telegramService;
  const summarizer = deps.summaryService || summaryService;
  const quietHours = deps.quietHoursService || quietHoursService;
  const whitelist = deps.whitelistStore || whitelistStore;
  const deliveryLogs = deps.deliveryLogStore || deliveryLogStore;
  const tagger = deps.priorityTagger || priorityTagger;
  const processedStore = deps.processedEmailStore || processedEmailStore;
  const suggester = deps.replySuggester || replySuggester;
  const routingRepo = deps.routingRepository || (!deps.userRepository ? routingRepository : null);
  const router = deps.routingService || routingService;
  const sendDelayMs =
    typeof deps.sendDelayMs === 'number'
      ? deps.sendDelayMs
      : process.env.NODE_ENV === 'test'
      ? 0
      : DEFAULT_SEND_DELAY_MS;
  const now = typeof deps.now === 'function' ? deps.now() : deps.now || new Date();

  const user = await users.findById(userId);
  if (!user) {
    throw new AppError('User not found.', 404);
  }

  const tokenRecord = await tokens.findByUserId(userId);
  if (!tokenRecord || !tokenRecord.refreshToken) {
    throw new AppError('Gmail account is not connected. Connect Gmail first.', 400);
  }

  if (!user.whatsappNumber) {
    throw new AppError('WhatsApp number is not configured for this account.', 400);
  }

  const preferences = await prefs.findByUserId(userId);
  let userSettings = { aiSummaryEnabled: false };
  if (
    (!deps.userRepository || deps.userSettingsRepository) &&
    settingsRepo &&
    typeof settingsRepo.findByUserId === 'function'
  ) {
    userSettings = await settingsRepo.findByUserId(userId);
  }
  const pollStartedAt = deps.now
    ? typeof deps.now === 'function'
      ? deps.now()
      : new Date(deps.now)
    : new Date();
  const emails = await gmail.fetchNewEmails({
    ...user,
    refreshToken: tokenRecord.refreshToken,
    connectedAt: tokenRecord.updatedAt || null,
    lastCheckedAt: userSettings?.lastCheckedAt || null
  });

  const canUpdateLastChecked =
    (!deps.userRepository || deps.userSettingsRepository) &&
    settingsRepo &&
    typeof settingsRepo.updateLastCheckedAt === 'function';

  const summary = {
    fetched: Array.isArray(emails) ? emails.length : 0,
    spam: 0,
    sent: 0,
    skipped: 0,
    failed: 0,
    held: 0
  };

  if (!Array.isArray(emails) || emails.length === 0) {
    if (canUpdateLastChecked) {
      await settingsRepo.updateLastCheckedAt(userId, pollStartedAt);
    }
    return summary;
  }

  const whitelistRules =
    whitelist && typeof whitelist.listRules === 'function'
      ? whitelist.listRules({ userId })
      : [];
  let routingRoles = [];
  let routingRules = [];
  if (routingRepo) {
    try {
      [routingRoles, routingRules] = await Promise.all([
        routingRepo.listRoles(userId),
        routingRepo.listRules(userId)
      ]);
    } catch {
      routingRoles = [];
      routingRules = [];
    }
  }
  const useProcessedGuard =
    Boolean(deps.processedEmailStore) ||
    (!deps.userRepository && process.env.NODE_ENV !== 'test');
  let sentAttemptsInRun = 0;

  for (const email of emails) {
    const emailKey = processedStore.computeEmailKey(email);
    if (useProcessedGuard && processedStore.hasProcessedEmail(userId, emailKey, deps.processedFilePath)) {
      summary.skipped += 1;
      continue;
    }

    const pending = await notifications.createPendingIfNew({
      userId,
      emailId: email.messageId,
      sender: email.sender,
      subject: email.subject,
      matchReason: null
    });

    if (!pending.created) {
      // Duplicate (user_id, email_id): already processed earlier
      if (useProcessedGuard) {
        processedStore.markEmailProcessed(userId, emailKey, deps.processedFilePath);
      }
      continue;
    }

    if (useProcessedGuard) {
      processedStore.markEmailProcessed(userId, emailKey, deps.processedFilePath);
    }

    const classification = await spam.classify(email, preferences, whitelistRules);

    if (classification && classification.isSpam) {
      await notifications.updateStatusById(pending.id, userId, {
        status: 'skipped',
        matchReason: classification.reason || 'Spam detected'
      });
      summary.spam += 1;
      continue;
    }

    const isWhitelisted = Boolean(classification && classification.isWhitelisted);
    const { priority, actionNeeded } = tagger.tagEmailPriority(email, { isWhitelisted });
    const isExplicitlyPreferred = Boolean(classification && classification.isPreferred);
    const isBulkOrLow = priority === 'LOW' || isAutomatedOrPromotional(email);
    const hasConnectedPersonalWa = Boolean(
      whatsappWeb &&
        typeof whatsappWeb.isConnected === 'function' &&
        whatsappWeb.isConnected(userId)
    );
    const hasDefaultRole =
      Array.isArray(routingRoles) &&
      routingRoles.some((r) => r && r.enabled && r.isDefault && r.whatsappNumber);
    const hasPreAiRuleMatch = hasExplicitRoutingRuleMatch(
      email,
      priority,
      routingRoles,
      routingRules,
      router
    );

    // For unmatched non-spam emails that are clearly LOW urgency or automated bulk mail,
    // skip immediately without spending an AI call or triggering an alert.
    if (!isExplicitlyPreferred && !hasPreAiRuleMatch && isBulkOrLow) {
      await notifications.updateStatusById(pending.id, userId, {
        status: 'skipped',
        matchReason: (classification && classification.reason) || 'Not preferred',
        urgency: priority
      });
      summary.skipped += 1;
      continue;
    }

    let aiSummary = null;
    let aiUrgency = isWhitelisted ? 'HIGH' : null;
    let outboundEmail = email;

    if (userSettings && userSettings.aiSummaryEnabled) {
      const result = await summarizer.summarize(email);
      aiSummary = result.summary || null;
      aiUrgency = isWhitelisted ? 'HIGH' : result.urgency || null;
      outboundEmail = {
        ...email,
        body: aiUrgency ? `[${aiUrgency}] ${aiSummary}` : aiSummary || email.body
      };
    }

    const effectivePriority = aiUrgency || priority;
    const hasExplicitRuleMatch =
      hasPreAiRuleMatch ||
      hasExplicitRoutingRuleMatch(
        email,
        effectivePriority,
        routingRoles,
        routingRules,
        router
      );

    let matchedRule = (classification && classification.reason) || 'Preferred email';
    if (!isExplicitlyPreferred) {
      if (hasExplicitRuleMatch) {
        matchedRule = 'Routing rule matched';
      } else if (aiUrgency === 'HIGH' || (effectivePriority === 'HIGH' && !isBulkOrLow)) {
        matchedRule = 'High urgency (auto-alert)';
      } else if ((hasConnectedPersonalWa || hasDefaultRole) && !isBulkOrLow) {
        matchedRule = 'Personal inbox (auto-alert)';
      } else {
        await notifications.updateStatusById(pending.id, userId, {
          status: 'skipped',
          matchReason: (classification && classification.reason) || 'Not preferred',
          summary: aiSummary,
          urgency: aiUrgency || priority
        });
        summary.skipped += 1;
        continue;
      }
    }
    const suggestedReplies = suggester.generateSuggestedReplies(email, {
      priority: effectivePriority,
      actionNeeded
    });
    const structuredSummary = tagger.buildStructuredSummary(email, {
      summary: aiSummary || String(email.body || '').replace(/\s+/g, ' ').trim().slice(0, 180),
      priority: effectivePriority,
      actionNeeded
    });

    // Quiet Hours: hold MEDIUM and LOW; send HIGH or empty urgency immediately
    const inQuietHours = Boolean(
      userSettings &&
        userSettings.quietEnabled &&
        quietHours.isWithinQuietHours(
          now,
          userSettings.quietStart || '23:00',
          userSettings.quietEnd || '07:00',
          userSettings.timezone || 'Asia/Kolkata'
        )
    );
    if (inQuietHours && (aiUrgency === 'MEDIUM' || aiUrgency === 'LOW')) {
      await notifications.updateStatusById(pending.id, userId, {
        status: 'held',
        matchReason: matchedRule || 'Held during quiet hours',
        summary: aiSummary,
        urgency: aiUrgency
      });
      summary.held += 1;
      continue;
    }

    const routing = router.resolveRoutingTargets({
      email,
      priority: effectivePriority,
      roles: routingRoles,
      rules: routingRules,
      fallbackNumber: user.whatsappNumber
    });
    const targets =
      routing.targets.length > 0
        ? routing.targets
        : [{ roleId: null, roleName: null, whatsappNumber: user.whatsappNumber }];

    let result = null;
    for (const target of targets) {
      if (sentAttemptsInRun > 0 && sendDelayMs > 0) {
        await waitMs(sendDelayMs);
      }
      sentAttemptsInRun += 1;

      let single;
      try {
        single = await deliverAlertWithFallback({
          userId,
          phone: target.whatsappNumber,
          outboundEmail,
          userSettings,
          whatsappWeb,
          whatsapp,
          telegram
        });
      } catch (deliveryErr) {
        single = {
          success: false,
          deliveryChannel: null,
          waMessageId: null,
          fallbackError: null,
          error: deliveryErr && deliveryErr.message ? deliveryErr.message : 'WhatsApp delivery error'
        };
      }
      if (!result || single.success) {
        result = single;
      }
    }

    if (result.success) {
      await notifications.updateStatusById(pending.id, userId, {
        status: 'sent',
        deliveryChannel: result.deliveryChannel,
        matchedRole: routing.matchedRoleLabel,
        matchReason:
          result.deliveryChannel === 'telegram'
            ? `Fallback via Telegram (${result.fallbackError})`.slice(0, 255)
            : matchedRule || 'Preferred email',
        waMessageId: result.waMessageId,
        sentAt: new Date(),
        summary: aiSummary || structuredSummary.summary,
        urgency: aiUrgency
      });
      if (deliveryLogs && typeof deliveryLogs.recordDeliveryLog === 'function' && !deps.userRepository) {
        deliveryLogs.recordDeliveryLog({
          userId,
          notificationId: pending.id,
          emailSubject: email.subject,
          sender: email.sender,
          recipient: targets.map((t) => t.whatsappNumber).join(', '),
          twilioSid: result.waMessageId,
          status: 'sent',
          errorMessage: null,
          summary: structuredSummary.summary,
          priority: effectivePriority,
          actionNeeded,
          suggestedReplies
        });
      }
      summary.sent += 1;
    } else {
      const logStatus = process.env.MOCK_MODE === 'true' ? 'preview_only' : 'failed';
      await notifications.updateStatusById(pending.id, userId, {
        status: 'failed',
        matchedRole: routing.matchedRoleLabel,
        matchReason: result.error,
        summary: aiSummary || structuredSummary.summary,
        urgency: aiUrgency
      });
      if (deliveryLogs && typeof deliveryLogs.recordDeliveryLog === 'function' && !deps.userRepository) {
        deliveryLogs.recordDeliveryLog({
          userId,
          notificationId: pending.id,
          emailSubject: email.subject,
          sender: email.sender,
          recipient: targets.map((t) => t.whatsappNumber).join(', '),
          twilioSid: null,
          status: logStatus,
          errorMessage: result.error,
          summary: structuredSummary.summary,
          priority: effectivePriority,
          actionNeeded,
          suggestedReplies
        });
      }
      summary.failed += 1;
    }
  }

  if (canUpdateLastChecked) {
    await settingsRepo.updateLastCheckedAt(userId, pollStartedAt);
  }

  return summary;
}

async function checkAllUsers(deps = {}) {
  if (isPollingInProgress) {
    return {
      skippedOverlap: true,
      usersChecked: 0,
      results: []
    };
  }

  isPollingInProgress = true;
  try {
    const settingsRepo = deps.userSettingsRepository || userSettingsRepository;
    const userIds = await settingsRepo.listAutoPollUserIds();
    const results = [];

    for (const uid of userIds) {
      try {
        const summary = await checkUserEmails(uid, deps);
        results.push({ userId: uid, ...summary });
      } catch (err) {
        const message = err && err.message ? err.message : 'Unknown polling error';
        const needsReconnect = /reconnect gmail|invalid_grant|revoked|expired/i.test(message);
        results.push({ userId: uid, error: message, needsReconnect });
      }
    }

    let digest = null;
    const quietHours = deps.quietHoursService || quietHoursService;
    if (
      (!deps.userRepository || deps.quietHoursService) &&
      quietHours &&
      typeof quietHours.sendMorningDigests === 'function'
    ) {
      digest = await quietHours.sendMorningDigests(deps);
    }

    return {
      skippedOverlap: false,
      usersChecked: userIds.length,
      results,
      digest
    };
  } finally {
    isPollingInProgress = false;
  }
}

function isPollingRunning() {
  return isPollingInProgress;
}

function startPolling(intervalMs = 5 * 60 * 1000, { runImmediately = true } = {}) {
  if (pollTimer) return pollTimer;
  if (runImmediately) {
    checkAllUsers().catch((err) => {
      console.error('[emailProcessor] Startup catch-up poll error:', err.message);
    });
  }
  pollTimer = setInterval(() => {
    checkAllUsers().catch((err) => {
      console.error('[emailProcessor] Background poll error:', err.message);
    });
  }, intervalMs);
  if (typeof pollTimer.unref === 'function') {
    pollTimer.unref();
  }
  return pollTimer;
}

function stopPolling() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

module.exports = {
  isAutomatedOrPromotional,
  deliverAlertWithFallback,
  checkUserEmails,
  checkAllUsers,
  isPollingRunning,
  startPolling,
  stopPolling
};
