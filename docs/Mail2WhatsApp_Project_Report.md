# Mail2WhatsApp: Automated Priority Email to WhatsApp Alert System

**Internship Project Report**

- **Author:** Suresh Manikandan S
- **Register No:** 711624AD154
- **Program:** B.Tech Artificial Intelligence & Data Science
- **Institution:** Kathir College of Engineering, Coimbatore
- **Role:** Backend & Full-Stack Intern
- **Date:** December 2026

---

## Table of Contents

1. Title Page
2. Abstract
3. Problem Statement
4. Objectives
5. Literature Review
6. Methodology
7. System Design
8. Implementation
9. UI/UX Screenshots & Visuals
10. Results & Testing
11. Conclusion
12. Future Scope

---

## 1. Title Page

**Mail2WhatsApp: Automated Priority Email to WhatsApp Alert System**

Submitted in partial fulfillment of the internship requirement for **B.Tech Artificial Intelligence & Data Science** at **Kathir College of Engineering, Coimbatore**.

- **Submitted by:** Suresh Manikandan S (Register No: 711624AD154)
- **Role:** Backend & Full-Stack Intern
- **Tech Stack:** Node.js, Express 5, MySQL 8, Google Gmail API (OAuth 2.0), Google Gemini AI, Baileys WhatsApp Web, Twilio WhatsApp Sandbox, React 19, TypeScript, Vite, Tailwind CSS v4

---

## 2. Abstract

Students, developers, and office teams receive dozens of promotional emails, newsletters, and automated notices every day, which easily hide urgent messages such as interview invites, project deadlines, and personal notes. Mail2WhatsApp is a full-stack web application built to monitor a user's Gmail inbox securely and forward only important, non-spam alerts straight to WhatsApp. The backend uses Google OAuth 2.0 with the least-privilege `gmail.readonly` scope and stores encrypted refresh tokens in MySQL using `AES-256-GCM`. Incoming messages pass through a rule-based spam filter, custom whitelist, priority tagger, optional Google Gemini AI summary and urgency classifier, and a role-based routing engine. For delivery, the system supports both personal WhatsApp Web linking via `@whiskeysockets/baileys` (QR code or 8-digit pairing code) and Twilio WhatsApp Sandbox as a fallback, with optional Telegram fallback and quiet-hours digest queuing. A React 19 + TypeScript dashboard provides real-time KPIs, analytics charts, delivery logs, and a message preview drawer. The backend test suite passed **104 / 104 tests (44 suites)** after the personal email auto-alert upgrade, and **105 / 105 tests (45 suites, 0 failed)** in the latest repository run after adding the lightweight `/api/status` check, alongside a clean TypeScript check (`tsc --noEmit`: 0 errors) and Vite production build.

---

## 3. Problem Statement

Email remains the primary channel for academic notices, job interviews, client approvals, and official billing reminders, yet most people do not check their inbox continuously. At the same time, standard inbox notifications trigger for every incoming message—newsletters, automated digests, marketing promos, and spam—leading users to mute notifications altogether. When notifications are muted, critical time-sensitive messages are missed or read hours too late.

Instant messaging apps like WhatsApp, on the other hand, are opened immediately throughout the day. Bridging Gmail and WhatsApp safely requires solving four practical problems:

1. Accessing Gmail securely without asking users for their Google password.
2. Filtering out spam, bulk newsletters, and promotional clutter without hiding genuine personal or urgent emails.
3. Delivering alerts reliably without depending solely on paid business templates or fragile single-channel setups.
4. Giving users clear visibility into what was skipped, held, sent, or failed, along with role-based forwarding for team use.

---

## 4. Objectives

1. **Secure Read-Only Gmail Integration:** Connect user inboxes through Google OAuth 2.0 (`https://www.googleapis.com/auth/gmail.readonly`) with signed state verification and `AES-256-GCM` encryption for stored refresh tokens in MySQL.
2. **Accurate Spam & Newsletter Filtering:** Block known spam keywords, ALL-CAPS subjects, suspicious links, and automated bulk senders (`noreply`, newsletters, digests) while letting whitelisted rules bypass the filter.
3. **Personal & High-Urgency Auto-Alerts:** Ensure genuine personal or `HIGH`-urgency non-spam emails are never silently skipped simply because they lack an explicit keyword match.
4. **Dual WhatsApp Delivery with Fallback:** Support personal WhatsApp Web linking (`@whiskeysockets/baileys` QR scan and 8-digit pairing code) as the primary channel, with Twilio WhatsApp Sandbox and optional Telegram fallback when needed.
5. **Role-Based Routing & Quiet Hours:** Route alerts to team roles (e.g., HR, Manager, Developer, Finance) based on keyword, sender, domain, or priority rules, and hold `MEDIUM`/`LOW` alerts during quiet hours for a morning digest.
6. **Observability & Analytics Dashboard:** Build a responsive React + TypeScript interface featuring KPI cards, 60-second auto-check polling, classification and trend charts, delivery logs with inline retry, smart reply chips, and light/dark themes.

---

## 5. Literature Review

Several existing methods attempt to surface important emails faster, each with clear trade-offs in privacy, setup effort, reliability, and cost.

| Approach | Authentication / Access | Filtering & AI | WhatsApp Delivery | Key Limitations |
|---|---|---|---|---|
| **Standard Email Clients & Push Alerts** | Native OAuth | Basic Priority Inbox | None (email app only) | Mixed with promo noise; easily muted or missed |
| **IMAP Password-Based Polling** | Username + App Password | Custom scripts only | Manual integration | High credential risk; fragile sync rules |
| **No-Code Automation (Zapier / Make)** | Third-party cloud OAuth | Simple rule blocks | Paid add-on webhooks | Monthly cost; email bodies pass through external SaaS |
| **Twilio-Only WhatsApp Business API** | Cloud API / Sandbox | Separate backend needed | Business templates (`ContentSid`) | Trial sandbox requires join codes and 24-hour window |
| **Mail2WhatsApp (This Project)** | OAuth 2.0 (`gmail.readonly`) + `AES-256-GCM` | Rule spam filter + whitelist + Gemini AI + auto-alert | Dual: Baileys QR/Pairing + Twilio Sandbox (+ Telegram fallback) | Personal QR sessions can expire; Meta Cloud API planned for scale |

Our design avoids storing passwords, keeps user emails isolated in a local MySQL database, minimizes external AI exposure (sending only sender, subject, and the first 2,000 characters of non-spam eligible emails when AI summary is enabled), and maintains delivery continuity through layered fallbacks.

---

## 6. Methodology

The project followed an **iterative, modular development workflow**:

- **Phase-by-Phase Delivery:** Core authentication and MySQL schema were built first, followed by Gmail OAuth and spam filtering, WhatsApp delivery, automation settings (auto-poll, AI summary, Telegram fallback, quiet hours), personal WhatsApp Web (`Baileys`), role-based routing, analytics, and UI/UX polish.
- **Git Feature-Branch Workflow:** Changes were designed around isolated, reviewable modules so each backend service and frontend view could be verified independently before integration.
- **Mock-Driven Automated Testing:** All unit and integration tests run under Node's built-in test runner (`node --test --test-concurrency=1 tests/*.test.js`) with environment flags `MOCK_GMAIL=true`, `MOCK_AI=true`, `MOCK_MODE=true`, and `MOCK_TELEGRAM=true`. This allows repeatable testing of OAuth flows, spam filtering, quiet hours, retry logic, and delivery fallbacks without touching live Gmail accounts, spending AI quota, or sending real WhatsApp messages.
- **Modular Separation:**
  - `backend/`: Express 5 API layered into `routes/`, `controllers/`, `services/`, `repositories/`, and `middleware/`.
  - `frontend/`: React 19 + TypeScript components with a centralized typed `src/lib/apiClient.ts` and `src/types/app.ts`.
  - `database/`: Versioned SQL migrations (`001`–`005`) plus consolidated `schema.sql` for fresh installs.

---

## 7. System Design

### 7.1 End-to-End Architecture

```text
Gmail Inbox
  -> Google OAuth 2.0 (gmail.readonly, signed state)
  -> Node.js / Express 5 Backend (60s Dashboard Auto-Check + 5m Server Auto-Poll)
  -> Spam Filter + Custom Whitelist + Priority Tagger + Gemini AI Summary/Urgency
  -> MySQL 8 (7 tables, AES-256-GCM encrypted refresh tokens)
  -> Dual Delivery Layer:
       Primary: Personal WhatsApp Web (@whiskeysockets/baileys)
       Fallback 1: Twilio WhatsApp Sandbox (ContentSid or Body mode)
       Fallback 2: Telegram Bot Alert (optional)
  -> React 19 + TypeScript + Vite Dashboard (KPIs, Charts, Logs, Preview Drawer)
```

### 7.2 Database Schema Summary (MySQL 8)

The database uses seven InnoDB tables with `ON DELETE CASCADE` foreign keys so deleting a user removes all associated data cleanly.

| Table | Purpose | Key Columns |
|---|---|---|
| `users` | Registered user accounts | `id`, `name`, `email` (unique), `password_hash`, `whatsapp_number`, `created_at` |
| `preferences` | Per-user filter rules | `user_id` (unique FK), `preferred_senders` (JSON), `priority_keywords` (JSON), `spam_keywords` (JSON) |
| `gmail_tokens` | Encrypted OAuth tokens | `user_id` (PK/FK), `refresh_token` (`AES-256-GCM` ciphertext), `updated_at` |
| `notifications` | Email processing & alert log | `user_id`, `email_id` (unique pair), `sender`, `subject`, `summary`, `urgency`, `match_reason`, `status` (enum incl. `held`), `delivery_channel`, `matched_role`, `wa_message_id`, `sent_at`, `digest_sent_at` |
| `user_settings` | Automation & quiet hours | `user_id` (PK/FK), `auto_poll_enabled`, `ai_summary_enabled`, `quiet_enabled`, `quiet_start`, `quiet_end`, `timezone`, `fallback_enabled`, `telegram_chat_id`, `last_checked_at` |
| `routing_roles` | Team WhatsApp recipients | `id`, `user_id`, `role_name`, `whatsapp_number`, `is_default`, `enabled` |
| `routing_rules` | Dynamic routing matchers | `id`, `user_id`, `role_id` (FK), `match_type` (`keyword`/`sender`/`domain`/`priority`), `match_value`, `priority_order`, `enabled` |

Versioned migrations `001` through `005` (`001_create_user_settings.sql`, `002_add_ai_summary_columns.sql`, `003_add_delivery_channel.sql`, `004_add_quiet_hours_digest.sql`, and `005_add_role_routing.sql`) are all applied on the active `mail2whatsapp` database and mirrored inside `database/schema.sql`.

### 7.3 Security Design

- **Least-Privilege OAuth:** Requests only `https://www.googleapis.com/auth/gmail.readonly` with signed, expiring `state` parameters to prevent CSRF during callbacks.
- **Token Encryption at Rest:** `gmailTokenRepository.js` encrypts every refresh token using `AES-256-GCM` (`iv:authTag:ciphertext`) with `TOKEN_ENCRYPTION_KEY` from environment configuration.
- **Authentication & Isolation:** Passwords are hashed with `bcrypt` (v6), sessions use signed `jsonwebtoken` JWTs verified against live MySQL user rows on every protected request, and login/register endpoints include rate limiting.
- **Secret Hygiene:** Safe error loggers redact tokens, codes, and credentials; `backend/data/wa-sessions/` and `.env` remain excluded from source control.

---

## 8. Implementation

### 8.1 Key Backend Modules (`backend/`)

- **Express 5 Application (`app.js`, `server.js`):** Mounts `/api/health`, `/api/status`, `/api/auth`, `/api/preferences`, `/api/gmail`, `/api/emails`, `/api/notifications`, `/api/dashboard`, `/api/webhooks`, `/api/automation`, `/api/whatsapp`, `/api/whitelist`, `/api/analytics`, and `/api/routing`, plus safe `EADDRINUSE`, `unhandledRejection`, and `uncaughtException` logging.
- **Email Processing Pipeline (`services/emailProcessor.js`):** Deduplicates via `processedEmailStore.js` and a unique `(user_id, email_id)` row created in `pending` state, runs spam filtering, tags priority, optionally calls Gemini AI, checks quiet hours, resolves target role numbers, applies a 1.5-second rate-limit delay between outbound messages, and records delivery history in `deliveryLogStore.js`.
- **Spam Filter & Whitelist (`services/spamFilter.js`, `services/whitelistStore.js`):** Evaluates custom whitelist overrides first, then checks built-in plus user spam keywords, ALL-CAPS subjects, raw IP URLs, and suspicious shortener domains before checking preferred senders and priority keywords.
- **Priority Tagging & Smart Replies (`services/priorityTagger.js`, `services/replySuggester.js`):** Tags `HIGH`, `MEDIUM`, or `LOW`, extracts `actionNeeded` (`Verify Now`, `Join Meeting`, `Reply Required`, `Action Required`, or `Read Only`), and builds 2–3 contextual reply suggestions.
- **Role-Based Routing (`services/routingService.js`, `repositories/routingRepository.js`):** Matches enabled `keyword`, `sender`, `domain`, or `priority` rules in priority order, deduplicates phone numbers so no recipient receives duplicate alerts, falls back to the `is_default` role or user's own number, and persists `matched_role`.
- **Dual WhatsApp Delivery (`services/whatsappWebService.js`, `services/whatsappService.js`):**
  - *Primary (Personal WhatsApp Web):* Uses `@whiskeysockets/baileys` (`^7.3.1`) and `qrcode` (`^1.5.4`) with isolated per-user session directories (`backend/data/wa-sessions/<userId>/`), supporting both QR scan and 8-digit pairing codes. Sends alerts directly to the user's own `Message Yourself` JID. When WhatsApp closes the socket during transient stream restarts (such as Baileys status `515 restartRequired`), the handler automatically re-initializes the socket without deleting session credentials unless the user explicitly logs out or disconnects.
  - *Fallback (Twilio Sandbox & Telegram):* Falls back to Twilio WhatsApp (`ContentSid` template mode or plain-text `Body` mode within the 24-hour sandbox window), and optionally to `telegramService.js` if WhatsApp fails.

### 8.2 Key Frontend Views (`frontend/src/`)

- **Login & Auth (`SignedOutView.tsx`, `MailFlowAnimation.tsx`, `IntroAnimation.tsx`):** Email/password authentication, Google Sign-In (`POST /api/auth/google`), and the animated mail-filtering banner.
- **Dashboard (`DashboardView.tsx`):** Connection status pills (Backend, Personal WhatsApp, Twilio mode, Gmail, 60s Auto-check toggle saved in `localStorage`), KPI cards, Message Breakdown donut chart, 7-day trend chart, and Recent Alerts feed.
- **Emails (`EmailsView.tsx`):** Tabbed Inbox / Important / Spam view with search, pagination, priority badges, and horizontal scroll containment.
- **Notifications (`NotificationsView.tsx`, `WhatsAppPreviewDrawer.tsx`):** Audit log table with status/date filters, CSV export, Print/PDF mode, Twilio Delivery History, inline Retry buttons, role badges, and slide-over preview drawer with smart reply copy chips.
- **Analytics (`AnalyticsView.tsx`):** Delivery Rate, Alert Share, Skipped Share, and Spam Blocked KPIs aligned 1:1 with the Email Classification Breakdown donut chart (`Preferred`, `Pending`, `Held`, `Spam`, `Skipped`, `Failed`) and 7-day alert bar chart.
- **Settings (`SettingsView.tsx`):** Personal WhatsApp QR/Pairing setup, Gmail OAuth status, Profile & E.164 WhatsApp number, Smart Filter chips, Auto-Poll / AI Summary / Telegram / Quiet Hours toggles, Custom Whitelist Manager, Roles & WhatsApp Routing, and bottom-anchored Danger Zone.
- **Layout & Navigation (`App.tsx`, `index.css`):** Fixed `100dvh` desktop sidebar with internal `<nav>` scrolling so Sign Out stays visible on short screens, independent right-side content scrolling with scroll-to-top on view change, full Print/PDF overrides, and independent Light/Dark themes.

### 8.3 Personal Email Auto-Alert Bug Fix (`emailProcessor.js`)

Previously, any email that was not spam and did not match an explicit `preferredSenders`, `priorityKeywords`, or whitelist entry was skipped immediately with `"Not spam, no preference matched"`. That caused genuine personal notes and urgent emails (for example, an interview slot confirmation from a new recruiter or a colleague's urgent call request) to be dropped silently before AI urgency or delivery channels were checked.

To fix this safely without letting noise through:

1. **Spam check stays first:** Every spam match is still blocked unconditionally.
2. **Bulk/LOW fast-skip:** Added `isAutomatedOrPromotional(email)` matching automated senders (`no-reply`, `noreply`, `do-not-reply`, `billing`, `newsletter`, `digest`, `promotions`, `marketing`, `automated`, `mailer-daemon`, `bounce`, `bulk`) and bulk content markers (`unsubscribe`, `opt out`, `weekly roundup/digest/newsletter`). Unmatched emails tagged `LOW` or matching those patterns skip immediately without spending an AI call.
3. **Auto-alert rules:**
   - Unmatched non-spam email matching an enabled routing rule → **Sent** (`matchReason: "Routing rule matched"`).
   - Unmatched non-spam email with `HIGH` AI urgency (or `HIGH` keyword priority when AI is off) → **Sent** (`matchReason: "High urgency (auto-alert)"`).
   - Unmatched non-spam genuine personal email (`MEDIUM`, non-bulk) when the user has a connected Personal WhatsApp or an enabled Default routing role → **Sent** (`matchReason: "Personal inbox (auto-alert)"`).

---

## 9. UI/UX Screenshots & Visuals

All personal emails, names, and phone numbers in captured screenshots are blurred/redacted for privacy.

- **Figure 1: Login & Animated Mail Banner (Light Mode)** — `../report_screenshots/light_login.png`
- **Figure 2: Dashboard Overview (KPIs, Auto-check 60s, Recent Alerts)** — `../report_screenshots/shot2_dashboard.png` *(captured prior to adding the Auto-check 60s pill)*
- **Figure 3: Notifications Log & Message Preview Drawer (`3EB...` Baileys ID vs `SM...`/`MM...` Twilio SID)** — `../report_screenshots/shot6_preview_drawer.png`
- **Figure 4: Analytics — Email Classification Breakdown Donut Chart** — *[Placeholder: drop fresh `AnalyticsView` PNG here]*
- **Figure 5: Settings — Gmail OAuth, Quiet Hours, Personal WhatsApp Connected (`+91...`), and Roles & Routing** — `../report_screenshots/shot3_settings_gmail.png`, `../report_screenshots/shot4_settings_prefs.png` *(add fresh Personal WhatsApp & Routing screenshot with phone number blurred)*

---

## 10. Results & Testing

### 10.1 Backend Test Suite (`npm test`)

Executed with `MOCK_AI=true`, `MOCK_GMAIL=true`, `MOCK_MODE=true`, and `MOCK_TELEGRAM=true`:

| Milestone | Tests Passed | Suites | Failures | Notes |
|---|---:|---:|---:|---|
| After `emailAutoAlert.test.js` | **104 / 104** | 44 | 0 | Verified AI `HIGH`, keyword `HIGH`, personal WA, and default-role auto-alert rules |
| Latest repository run (incl. `status.test.js`) | **105 / 105** | 45 | 0 | Added `GET /api/status` test (`uptimeSeconds`, `serverTime`); duration `37.78s` |

### 10.2 Frontend Verification

- **`npm run lint` (`tsc --noEmit`):** 0 TypeScript errors.
- **`npm run build` (`vite build`):** Clean production build (`2296` modules transformed; `dist/assets/index-*.js` ~908 kB, `dist/assets/index-*.css` ~64 kB).

### 10.3 Sample Alert Output Comparison (Before vs. After Fix)

| Test Scenario | Before Fix | After Fix |
|---|---|---|
| `manager@company.example` — *"Please call me back"* (AI urgency: `HIGH`, no keyword match) | Skipped (`Not spam, no preference matched`) | **Sent** (`matchReason: "High urgency (auto-alert)"`) |
| `hr@acme.example` — *"Interview slot confirmation"* (keyword `HIGH`, AI off) | Skipped (`Not spam, no preference matched`) | **Sent** (`matchReason: "High urgency (auto-alert)"`) |
| `friend@gmail.com` — *"Reaching home by 6 PM"* (Personal WA connected) | Skipped (`Not spam, no preference matched`) | **Sent** via Personal WA (`matchReason: "Personal inbox (auto-alert)"`) |
| `newsletter@digest.example` — *"Weekly Tech Roundup"* (`unsubscribe`) | Skipped | **Skipped** (bulk/LOW preserved) |
| `scam@bad.example` — *"URGENT lottery cash prize winner!"* | Skipped (Spam) | **Skipped (Spam)** (spam guard preserved) |

---

## 11. Conclusion

Mail2WhatsApp delivers a practical, security-conscious pipeline that moves critical email notifications from cluttered inboxes to instant WhatsApp alerts. By combining least-privilege Gmail OAuth 2.0, `AES-256-GCM` token storage, layered spam and bulk filtering, optional Gemini AI summarization, role-based routing, quiet hours, and dual WhatsApp delivery (`Baileys` + Twilio fallback), the project solves real day-to-day alert fatigue while staying maintainable and fully testable with automated mock suites (`105 / 105` backend tests passing and zero frontend lint/build errors).

---

## 12. Future Scope

1. **Rocket.Chat Incoming Webhooks for Teams:** For organizations with 50+ employees, dedicated Rocket.Chat channels (`#hr`, `#manager`, `#finance`) eliminate personal WhatsApp QR expiry, enforce stronger workspace data privacy, and scale cleanly via standard HTTP webhooks.
2. **Scheduled Morning Digest Delivery:** Automate daily cron-based morning summaries for held `MEDIUM` and `LOW` emails with configurable digest times and one-click preview links.
3. **Cloud Deployment, Monitoring & Backups:** Containerize backend, frontend, and MySQL with HTTPS termination, uptime/error monitoring, automated daily database backups, and optional Meta WhatsApp Cloud API integration for business-grade throughput.
