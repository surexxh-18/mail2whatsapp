-- Migration 005: Role-Based Email Routing (routing_roles, routing_rules, notifications.matched_role)
-- Additive only: preserves all existing tables and rows.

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

ALTER TABLE notifications
  ADD COLUMN matched_role VARCHAR(100) NULL DEFAULT NULL AFTER delivery_channel;