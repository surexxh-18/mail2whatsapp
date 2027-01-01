-- Mail2WhatsApp MySQL 8 Schema (includes migrations 001–004)
-- Run against your target database (e.g. `USE mail2whatsapp;` or `USE mail2whatsapp_test;`).
-- All foreign keys cascade on delete so removing a user cleans up all related records.

CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(255) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  whatsapp_number VARCHAR(32) NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS preferences (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  preferred_senders JSON NOT NULL,
  priority_keywords JSON NOT NULL,
  spam_keywords JSON NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_preferences_user_id (user_id),
  CONSTRAINT fk_preferences_user
    FOREIGN KEY (user_id) REFERENCES users (id)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notifications (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  email_id VARCHAR(255) NOT NULL,
  sender VARCHAR(255) NOT NULL,
  subject VARCHAR(500) NOT NULL,
  summary TEXT NULL DEFAULT NULL,
  urgency ENUM('HIGH', 'MEDIUM', 'LOW') NULL DEFAULT NULL,
  match_reason VARCHAR(255) NULL,
  status ENUM('pending', 'sent', 'delivered', 'read', 'failed', 'skipped', 'held') NOT NULL DEFAULT 'pending',
  delivery_channel ENUM('whatsapp', 'telegram') NULL DEFAULT NULL,
  matched_role VARCHAR(100) NULL DEFAULT NULL,
  wa_message_id VARCHAR(255) NULL,
  sent_at TIMESTAMP NULL DEFAULT NULL,
  digest_sent_at TIMESTAMP NULL DEFAULT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_notifications_user_email (user_id, email_id),
  KEY idx_wa_message_id (wa_message_id),
  CONSTRAINT fk_notifications_user
    FOREIGN KEY (user_id) REFERENCES users (id)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS gmail_tokens (
  user_id INT UNSIGNED NOT NULL,
  refresh_token TEXT NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id),
  CONSTRAINT fk_gmail_tokens_user
    FOREIGN KEY (user_id) REFERENCES users (id)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_settings (
  user_id INT UNSIGNED NOT NULL,
  auto_poll_enabled TINYINT(1) NOT NULL DEFAULT 0,
  ai_summary_enabled TINYINT(1) NOT NULL DEFAULT 0,
  quiet_enabled TINYINT(1) NOT NULL DEFAULT 0,
  quiet_start TIME NOT NULL DEFAULT '23:00:00',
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

CREATE TABLE IF NOT EXISTS routing_roles (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  role_name VARCHAR(100) NOT NULL,
  whatsapp_number VARCHAR(32) NOT NULL,
  is_default TINYINT(1) NOT NULL DEFAULT 0,
  enabled TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_routing_roles_user (user_id),
  CONSTRAINT fk_routing_roles_user
    FOREIGN KEY (user_id) REFERENCES users (id)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS routing_rules (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  role_id INT UNSIGNED NOT NULL,
  match_type ENUM('keyword', 'sender', 'domain', 'priority') NOT NULL,
  match_value VARCHAR(255) NOT NULL,
  priority_order INT NOT NULL DEFAULT 0,
  enabled TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_routing_rules_user (user_id),
  KEY idx_routing_rules_role (role_id),
  CONSTRAINT fk_routing_rules_user
    FOREIGN KEY (user_id) REFERENCES users (id)
    ON DELETE CASCADE,
  CONSTRAINT fk_routing_rules_role
    FOREIGN KEY (role_id) REFERENCES routing_roles (id)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
