require('dotenv').config();
const app = require('./app');
const emailProcessor = require('./services/emailProcessor');

const PORT = parseInt(process.env.PORT, 10) || 5000;
const ENABLE_AUTO_POLL = process.env.ENABLE_AUTO_POLL === 'true';
const DEFAULT_POLL_MINUTES = parseFloat(process.env.AUTO_POLL_INTERVAL_MINUTES);
const POLL_INTERVAL_MS =
  Number.isFinite(DEFAULT_POLL_MINUTES) && DEFAULT_POLL_MINUTES > 0
    ? Math.round(DEFAULT_POLL_MINUTES * 60 * 1000)
    : parseInt(process.env.POLL_INTERVAL_MS, 10) || 5 * 60 * 1000;

let isShuttingDown = false;

function sanitizeLogText(raw, maxLen = 500) {
  if (!raw) return null;
  return String(raw)
    .replace(/GOCSPX-[A-Za-z0-9_-]+/g, '[REDACTED]')
    .replace(/AIza[A-Za-z0-9_-]{20,}/g, '[REDACTED]')
    .replace(/ya29\.[A-Za-z0-9._-]+/g, '[REDACTED]')
    .replace(/1\/\/[A-Za-z0-9._-]+/g, '[REDACTED]')
    .replace(/AC[0-9a-fA-F]{32}/g, '[REDACTED_SID]')
    .replace(/bot\d+:[A-Za-z0-9_-]+/g, 'bot[REDACTED]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [REDACTED]')
    .replace(/Basic\s+\S+/gi, 'Basic [REDACTED]')
    .replace(
      /([?&](?:code|state|token|refresh_token|access_token|client_secret|key)=)[^&\s]+/gi,
      '$1[REDACTED]'
    )
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[EMAIL]')
    .slice(0, maxLen);
}

function formatSafeError(err) {
  if (!err || typeof err !== 'object') {
    return {
      name: typeof err,
      message: sanitizeLogText(String(err), 300)
    };
  }
  const safeStack = err.stack
    ? sanitizeLogText(String(err.stack).split('\n').slice(0, 8).join('\n'), 1000)
    : undefined;
  return {
    name: err.name || 'Error',
    code: err.code || undefined,
    status: err.statusCode || err.status || err.response?.status || undefined,
    message: sanitizeLogText(err.message || 'Unknown error', 300),
    stack: safeStack
  };
}

const server = app.listen(PORT, () => {
  console.log(`Mail2WhatsApp backend running on http://localhost:${PORT}`);
  if (ENABLE_AUTO_POLL) {
    emailProcessor.startPolling(POLL_INTERVAL_MS, { runImmediately: true });
    console.log(`Auto-polling enabled (startup catch-up + every ${POLL_INTERVAL_MS}ms)`);
  }
});

server.on('error', (err) => {
  if (err && err.code === 'EADDRINUSE') {
    console.error('[server] Port already in use', { port: PORT, code: 'EADDRINUSE' });
  } else {
    console.error('[server] HTTP server error', formatSafeError(err));
  }
  emailProcessor.stopPolling();
  process.exit(1);
});

const shutdown = (signal = 'UNKNOWN', exitCode = 0) => {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log('[server] shutdown', { signal, exitCode });
  emailProcessor.stopPolling();

  const forceTimer = setTimeout(() => {
    console.error('[server] Forced exit after shutdown timeout', { signal, exitCode });
    process.exit(exitCode || 1);
  }, 5000);
  if (typeof forceTimer.unref === 'function') {
    forceTimer.unref();
  }

  server.close(() => {
    clearTimeout(forceTimer);
    process.exit(exitCode);
  });
};

process.on('unhandledRejection', (reason) => {
  console.error('[server] unhandledRejection', formatSafeError(reason));
});

process.on('uncaughtException', (err) => {
  console.error('[server] uncaughtException', formatSafeError(err));
  shutdown('uncaughtException', 1);
});

process.on('exit', (code) => {
  console.log('[server] exit', { code });
});

process.on('SIGINT', () => shutdown('SIGINT', 0));
process.on('SIGTERM', () => shutdown('SIGTERM', 0));
process.on('SIGBREAK', () => shutdown('SIGBREAK', 0));

module.exports = server;
