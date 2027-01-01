-- Mail2WhatsApp Local Development Seed Data
-- Demo user password: Password123!
-- Note: Never put real Gmail refresh tokens or production secrets in seed.sql.

INSERT IGNORE INTO users (id, name, email, password_hash, whatsapp_number)
VALUES (
  1,
  'Demo User',
  'demo@mail2whatsapp.local',
  '$2b$10$yL36rABDIx16USyLmQ.pnuD59sbTf4mfeUiD5y0sdVR2cs94HuUgq',
  '+15551234567'
);

INSERT IGNORE INTO preferences (user_id, preferred_senders, priority_keywords, spam_keywords)
VALUES (
  1,
  JSON_ARRAY('@university.edu', 'billing@vendor.example'),
  JSON_ARRAY('urgent', 'deadline', 'invoice', 'payment'),
  JSON_ARRAY('lottery', 'free money', 'cash prize')
);

INSERT IGNORE INTO notifications (user_id, email_id, sender, subject, match_reason, status, wa_message_id, sent_at)
VALUES (
  1,
  'gm_seed_001',
  'billing@vendor.example',
  'Invoice #4821 due tomorrow',
  'Preferred sender matched: billing@vendor.example',
  'sent',
  'wamid.seed0001',
  CURRENT_TIMESTAMP
);
