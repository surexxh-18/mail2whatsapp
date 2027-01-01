/**
 * Lightweight in-memory fixed-window rate limiter middleware (no extra deps).
 */
function createRateLimiter({ windowMs = 15 * 60 * 1000, max = 20, message } = {}) {
  const hits = new Map();

  function reset() {
    hits.clear();
  }

  function middleware(req, res, next) {
    // Skip default auth limiter during automated tests unless explicitly enabled
    if (process.env.NODE_ENV === 'test' && process.env.ENABLE_RATE_LIMIT_IN_TEST !== 'true') {
      return next();
    }

    const now = Date.now();
    const key = req.ip || req.socket?.remoteAddress || 'unknown';
    const entry = hits.get(key);

    if (!entry || now >= entry.resetAt) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }

    if (entry.count >= max) {
      const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        success: false,
        error: {
          code: 'RATE_LIMITED',
          message: message || `Too many requests. Try again in ${retryAfterSec}s.`
        }
      });
    }

    entry.count += 1;
    return next();
  }

  middleware.reset = reset;
  return middleware;
}

module.exports = {
  createRateLimiter
};
