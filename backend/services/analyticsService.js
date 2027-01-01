const deliveryLogStore = require('./deliveryLogStore');
const notificationRepository = require('../repositories/notificationRepository');

function toDateKey(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

async function buildAnalyticsSummary(userId, deps = {}) {
  const logsStore = deps.deliveryLogStore || deliveryLogStore;
  const notifRepo = deps.notificationRepository || notificationRepository;

  const logs = logsStore.listDeliveryLogs({ userId, filePath: deps.logsFilePath });

  let dbItems = [];
  if (typeof deps.notificationsList === 'function') {
    dbItems = await deps.notificationsList(userId);
  } else if (Array.isArray(deps.notifications)) {
    dbItems = deps.notifications;
  } else if (notifRepo && typeof notifRepo.findByUserId === 'function') {
    try {
      const res = await notifRepo.findByUserId(userId, { limit: 100, offset: 0 });
      dbItems = Array.isArray(res?.items) ? res.items : [];
    } catch {
      dbItems = [];
    }
  }

  const dailyMap = new Map();
  const ensureDay = (dateKey) => {
    if (!dailyMap.has(dateKey)) {
      dailyMap.set(dateKey, {
        date: dateKey,
        emailsScanned: 0,
        spamBlocked: 0,
        alertsSent: 0,
        alertsFailed: 0
      });
    }
    return dailyMap.get(dateKey);
  };

  const priorityBreakdown = { HIGH: 0, MEDIUM: 0, LOW: 0 };
  let totalScanned = 0;
  let totalSpamBlocked = 0;
  let totalAlertsSent = 0;
  let totalFailed = 0;

  if (dbItems.length > 0) {
    for (const item of dbItems) {
      totalScanned += 1;
      const dateKey = toDateKey(item.sentAt) || new Date().toISOString().slice(0, 10);
      const day = ensureDay(dateKey);
      day.emailsScanned += 1;

      const isSpam = item.status === 'skipped' && /^spam\b/i.test(item.matchReason || '');
      if (isSpam) {
        totalSpamBlocked += 1;
        day.spamBlocked += 1;
      } else if (['sent', 'delivered', 'read'].includes(item.status)) {
        totalAlertsSent += 1;
        day.alertsSent += 1;
      } else if (item.status === 'failed') {
        totalFailed += 1;
        day.alertsFailed += 1;
      }

      const p = String(item.urgency || '').toUpperCase();
      if (p === 'HIGH' || p === 'MEDIUM' || p === 'LOW') {
        priorityBreakdown[p] += 1;
      }
    }
  }

  // Merge delivery logs (fills priority when DB row had urgency=null, and works standalone when DB empty)
  for (const log of logs) {
    const dateKey = toDateKey(log.timestamp) || new Date().toISOString().slice(0, 10);
    const day = ensureDay(dateKey);

    if (dbItems.length === 0) {
      totalScanned += 1;
      day.emailsScanned += 1;
      if (log.status === 'sent' || log.status === 'delivered') {
        totalAlertsSent += 1;
        day.alertsSent += 1;
      } else if (log.status === 'failed' || log.status === 'preview_only') {
        totalFailed += 1;
        day.alertsFailed += 1;
      }
    }

    const p = String(log.priority || '').toUpperCase();
    if (dbItems.length === 0 && (p === 'HIGH' || p === 'MEDIUM' || p === 'LOW')) {
      priorityBreakdown[p] += 1;
    }
  }

  // If priority counts are still 0 while logs exist with priority, count from logs
  if (
    priorityBreakdown.HIGH === 0 &&
    priorityBreakdown.MEDIUM === 0 &&
    priorityBreakdown.LOW === 0 &&
    logs.length > 0
  ) {
    for (const log of logs) {
      const p = String(log.priority || '').toUpperCase();
      if (p === 'HIGH' || p === 'MEDIUM' || p === 'LOW') {
        priorityBreakdown[p] += 1;
      }
    }
  }

  const daily = Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date));

  return {
    daily,
    totals: {
      totalScanned,
      totalSpamBlocked,
      totalAlertsSent,
      totalFailed
    },
    priorityBreakdown
  };
}

module.exports = {
  buildAnalyticsSummary
};