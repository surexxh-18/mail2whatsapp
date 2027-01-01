require('dotenv').config();
const express = require('express');
const cors = require('cors');

const authRoutes = require('./routes/authRoutes');
const preferenceRoutes = require('./routes/preferenceRoutes');
const gmailRoutes = require('./routes/gmailRoutes');
const emailRoutes = require('./routes/emailRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const webhookRoutes = require('./routes/webhookRoutes');
const automationRoutes = require('./routes/automationRoutes');
const whatsappRoutes = require('./routes/whatsappRoutes');
const whitelistRoutes = require('./routes/whitelistRoutes');
const analyticsRoutes = require('./routes/analyticsRoutes');
const routingRoutes = require('./routes/routingRoutes');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');

const app = express();

const configuredOrigin = (process.env.CORS_ORIGIN || '').trim();
const allowedOrigin =
  configuredOrigin && configuredOrigin !== '*' ? configuredOrigin : 'http://localhost:5173';

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || origin === allowedOrigin) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true
  })
);

// Preserve rawBody for WhatsApp webhook HMAC-SHA256 signature verification
app.use(
  express.json({
    limit: '1mb',
    verify: (req, res, buf) => {
      req.rawBody = buf;
    }
  })
);

app.get('/api/health', (req, res) => {
  res.status(200).json({
    success: true,
    data: {
      status: 'ok',
      service: 'mail2whatsapp-backend',
      timestamp: new Date().toISOString()
    }
  });
});

app.get('/api/status', (req, res) => {
  res.json({
    success: true,
    data: {
      uptimeSeconds: Math.floor(process.uptime()),
      serverTime: new Date().toISOString(),
    },
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/preferences', preferenceRoutes);
app.use('/api/gmail', gmailRoutes);
app.use('/api/emails', emailRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/webhooks', webhookRoutes);
app.use('/api/automation', automationRoutes);
app.use('/api/whatsapp', whatsappRoutes);
app.use('/api/whitelist', whitelistRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/routing', routingRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
