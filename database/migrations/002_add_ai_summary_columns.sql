-- Migration 002: Add AI summary and urgency columns to notifications
-- Additive only: preserves all existing rows (both columns default to NULL).

ALTER TABLE notifications
  ADD COLUMN summary TEXT NULL DEFAULT NULL AFTER subject,
  ADD COLUMN urgency ENUM('HIGH', 'MEDIUM', 'LOW') NULL DEFAULT NULL AFTER summary;
