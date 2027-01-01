-- Migration 001: Create user_settings table for automation features
-- Additive only: does not delete or modify any existing tables or data.
-- All feature toggles default to OFF (0).

CREATE TABLE IF NOT EXISTS user_settings (
  user_id INT UNSIGNED NOT NULL,
  auto_poll_enabled TINYINT(1) NOT NULL DEFAULT 0,
  ai_summary_enabled TINYINT(1) NOT NULL DEFAULT 0,
  quiet_enabled TINYINT(1) NOT NULL DEFAULT 0,
  quiet_start TIME NOT NULL DEFAULT '22:00:00',
  quiet_end TIME NOT NULL DEFAULT '07:00:00',
  timezone VARCHAR(64) NOT NULL DEFAULT 'Asia/Kolkata',
  fallback_enabled TINYINT(1) NOT NULL DEFAULT 0,
  telegram_chat_id VARCHAR(64) NULL DEFAULT NULL,
  last_checked_at TIMESTAMP NULL DEFAULT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id),
  CONSTRAINT fk_user_settings_user
    FOREIGN KEY (user_id) REFERENCES users (id)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
