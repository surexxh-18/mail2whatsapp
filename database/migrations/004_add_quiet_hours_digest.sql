-- Migration 004: Add 'held' status, digest_sent_at column, and 23:00 default quiet_start
-- Additive only: preserves all existing rows.

ALTER TABLE notifications
  MODIFY COLUMN status ENUM('pending', 'sent', 'delivered', 'read', 'failed', 'skipped', 'held') NOT NULL DEFAULT 'pending';

ALTER TABLE notifications
  ADD COLUMN digest_sent_at TIMESTAMP NULL DEFAULT NULL AFTER sent_at;

ALTER TABLE user_settings
  ALTER COLUMN quiet_start SET DEFAULT '23:00:00';
