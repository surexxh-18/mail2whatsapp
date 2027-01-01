-- Migration 003: Add delivery_channel column to notifications
-- Additive only: preserves all existing rows (defaults to NULL).

ALTER TABLE notifications
  ADD COLUMN delivery_channel ENUM('whatsapp', 'telegram') NULL DEFAULT NULL AFTER status;
