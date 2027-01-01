# Mail2WhatsApp — Full Project Audit Report

> **Date:** 2026-12-28 · **Scope:** Report only (no code/data/schema/.env modified during audit, no secrets printed, no git commands run).

---

## 1. Executive Health Snapshot

| Layer | Status | Evidence |
| :--- | :--- | :--- |
| **Backend Tests** (`backend/`, `npm test`, mocks + test DB) | **PASS** | **80 / 80 passed**, 30 suites, 0 failed (`40.57s`) |
| **Frontend Lint** (`frontend/`, `tsc --noEmit`) | **PASS** | 0 TypeScript errors |
| **Frontend Build** (`frontend/`, `vite build`) | **PASS** | Built cleanly (`index-7RGo8v5d.css` 54.41 kB, `index-C_1nS4Pa.js` 849.59 kB — chunk warning only) |
| **Real DB** (`mail2whatsapp`, read-only audit) | **SYNCED** | 5 tables, 4 `ON DELETE CASCADE` FKs, migrations `001`–`004` applied |
| **Live Gmail OAuth + WhatsApp Delivery** | **WORKING** | User-confirmed real email reached WhatsApp; all 8 OAuth step logs `ok` (`task-1266`) |

---

## 2. Database & Migrations Audit (`mail2whatsapp`)

### Live Tables & Row Counts
| Table | Rows | Key Notes |
| :--- | ---: | :--- |
| `users` | 3 | `fk` parent (`ON DELETE CASCADE`) |
| `preferences` | 3 | JSON `preferred_senders`, `priority_keywords`, `spam_keywords` |
| `gmail_tokens` | 2 | `refresh_token` encrypted with AES-256-GCM (`TOKEN_ENCRYPTION_KEY`) |
| `user_settings` | 1 | `auto_poll_enabled=1`, `ai_summary_enabled=1`, `fallback_enabled=0`, `quiet_enabled=0` |
| `notifications` | 9 | `sent=1`, `skipped=8`; columns include `summary`, `urgency`, `delivery_channel`, `digest_sent_at`, `status` ENUM with `'held'` |

### Migration Status
- `001_create_user_settings.sql` — Applied on `mail2whatsapp` & `mail2whatsapp_test`.
- `002_add_ai_summary_columns.sql` — Applied on `mail2whatsapp` & `mail2whatsapp_test`.
- `003_add_delivery_channel.sql` — Applied on `mail2whatsapp` & `mail2whatsapp_test`.
- `004_add_quiet_hours_digest.sql` — Applied on `mail2whatsapp` & `mail2whatsapp_test`.
- **Gap:** `database/schema.sql` only defines the base 4 tables (`users`, `preferences`, `notifications`, `gmail_tokens`). Fresh installs must also run `001`–`004` manually (`setupTestDatabase()` applies them automatically only when `NODE_ENV=test`).

---

## 3. Environment Configuration Audit (`backend/.env`, values masked)

| Key | State | Audit Note |
| :--- | :--- | :--- |
| `PORT` / `CORS_ORIGIN` | `5000` / `http://localhost:5173` | OK |
| `DB_NAME` / `TEST_DB_NAME` | `mail2whatsapp` / `mail2whatsapp_test` | Properly isolated |
| `ENABLE_AUTO_POLL` | `true` | Active on server |
| `AUTO_POLL_INTERVAL_MINUTES` | `5` | Overrides `POLL_INTERVAL_MS=60000` (runs every **5 min**, not 1 min) |
| `MOCK_MODE` / `WHATSAPP_PROVIDER` | `false` / `twilio` | Live Twilio Sandbox |
| `TWILIO_ACCOUNT_SID` / `AUTH_TOKEN` / `FROM` | `SET` (34 / 32 / 21 chars) | Valid format, angle brackets removed |
| `WHATSAPP_TOKEN` / `PHONE_NUMBER_ID` | `UNSET_OR_EMPTY` | Expected while using Twilio |
| `MOCK_GMAIL` / `GMAIL_CLIENT_ID` / `SECRET` | `false` / `SET` (72 / 35 chars) | Live OAuth working |
| `GMAIL_REDIRECT_URI` | `http://localhost:5000/api/gmail/callback` | Matches Google Cloud Console |
| `MOCK_AI` / `GEMINI_API_KEY` / `GEMINI_MODEL` | `false` / `SET` (53) / `gemini-3.5-flash-lite` | `AI_TIMEOUT_MS` unset (defaults to `5000ms`) |
| `MOCK_TELEGRAM` / `TELEGRAM_BOT_TOKEN` | `<UNSET>` / `UNSET_OR_EMPTY` | **Not configured** — enabling fallback now will fail |
| `JWT_SECRET` / `TOKEN_ENCRYPTION_KEY` / `GMAIL_STATE_SECRET` | `SET` (96 / 64 / 64 chars) | Strong lengths |

---

## 4. API Routes & Frontend Feature Status

| Area / Endpoint | Auth | Status | Details |
| :--- | :---: | :--- | :--- |
| `GET /api/health` | No | **Working (tested)** | Returns `{ status: 'ok', service, timestamp }` |
| `POST /api/auth/register`, `login` | No | **Working (tested)** | bcrypt + JWT; **no rate limit** |
| `GET`, `PUT`, `DELETE /api/auth/me` | JWT | **Working (tested)** | Profile edit, WhatsApp number, password-confirmed delete |
| `GET`, `PUT /api/preferences` | JWT | **Working (tested)** | Strict `req.user.id` isolation |
| `GET /api/gmail/connect-url` | JWT | **Working (live)** | Signed HMAC state, `offline`, `consent`, `gmail.readonly` |
| `GET /api/gmail/callback` | Signed state | **Working (live)** | Fixed `/?gmail=connected` or `/?gmail=error` redirect, safe logs |
| `DELETE /api/gmail/disconnect` | JWT | **Working (tested)** | Revokes & deletes encrypted token |
| `POST /api/emails/check` | JWT | **Working (live)** | Deduplicates via `UNIQUE(user_id, email_id)`, updates `last_checked_at` |
| `GET /api/notifications` | JWT | **Working (tested)** | Supports `?status=`, `?limit=`, `?offset=` |
| `GET /api/notifications/export` | JWT | **Working (unit + DB)** | UTF-8 BOM CSV, formula injection guard, `'held'` filter |
| `POST /api/notifications/test` | JWT | **Working (tested)** | 60s in-memory cooldown per user |
| `POST /api/notifications/:id/retry` | JWT | **Working (unit + DB)** | Failed own rows only; does not yet save `delivery_channel` or run AI summary / Telegram fallback |
| `GET /api/dashboard/summary` | JWT | **Working (tested)** | Returns `gmailConnected`, counts (incl. `held`), `preferences`, `recentNotifications` |
| `GET`, `PUT /api/automation` | JWT | **Working (unit + DB)** | Auto-poll, AI summary, quiet hours, Telegram fallback toggles |
| `POST /api/automation/telegram/test` | JWT | **Working (mock test)** | 60s in-memory cooldown; **untested live** (token missing) |
| `GET`, `POST /api/webhooks/whatsapp` | Meta HMAC | **Working (mock test)** | Validates `X-Hub-Signature-256` on `rawBody`; **Meta only** (no Twilio webhook) |
| **Frontend Views** (`DashboardView`, `EmailsView`, `NotificationsView`, `AnalyticsView`, `SettingsView`, `SignedOutView`, `IntroAnimation`) | — | **Build clean** | Light + Dark mode, `WhatsAppPreviewDrawer`, CSV & Print PDF buttons, Getting Started checklist |

---

## 5. Breakdown: Working vs. Not Tested Live vs. Broken / Gaps

### Working (Actually Tested)
- Full Gmail OAuth 2.0 real connect (`task-1266`), encrypted token persistence, real email fetch, spam filtering, and real WhatsApp delivery via Twilio Sandbox.
- Backend automated suite: **80 / 80** passing (unit + mocked API + live `mail2whatsapp_test` MySQL 8 tests).
- Frontend TypeScript check & Vite production bundle (`0` errors).
- CSV export with UTF-8 BOM & formula injection neutralization (`=`, `+`, `-`, `@`, `\t`, `\r`).
- Quiet hours logic (midnight crossing, timezone, chunk splitting, keep `'held'` on send failure, single digest after restart) verified with fake clock & test DB.
- Security basics: parameterized SQL queries throughout, JWT required on all private routes, user-exists check in `authenticate`, strict `CORS_ORIGIN`, AES-256-GCM encrypted refresh tokens, signed OAuth state with `timingSafeEqual`, Meta webhook HMAC on `rawBody`, zero secret/email-body logging in Gmail callbacks.

### Not Tested Live (Mocks Only So Far)
- **Gemini AI Summary live call** (`MOCK_AI=false`, `GEMINI_API_KEY` set, `ai_summary_enabled=1` for 1 user — confirm real response + token usage + fallback on timeout).
- **Telegram Fallback live call** (needs `TELEGRAM_BOT_TOKEN` & chat ID; currently unset).
- **Morning Digest live delivery** (needs quiet hours toggled ON overnight or test row with `status='held'`).
- **Auto-poll 5-minute live cycle** with real Gmail + Twilio (verify `last_checked_at` updates automatically every 5 min).
- **Browser Print / PDF** output formatting in Light & Dark mode & Excel opening UTF-8 BOM CSV with non-ASCII text.
- **Stitch redesigned UI** (`DashboardView`, `EmailsView`, `NotificationsView`, `AnalyticsView`, `SettingsView`, Dark mode, `WhatsAppPreviewDrawer`) end-to-end visual check in browser after the Phase 1–5 updates.

### Broken / Gaps / Technical Debt (Ordered by Priority)

| Priority | Issue | Location | Recommended Fix |
| :---: | :--- | :--- | :--- |
| **P1 (High)** | `TELEGRAM_BOT_TOKEN` missing while `MOCK_TELEGRAM` unset — enabling fallback fails immediately | `backend/.env` | Set `TELEGRAM_BOT_TOKEN` (and `MOCK_TELEGRAM=false` when testing live) or `MOCK_TELEGRAM=true` |
| **P1 (High)** | No Twilio delivery-status webhook handler (only Meta `X-Hub-Signature-256` exists), so `delivered`/`read` updates never arrive after send | `webhookController.js` | Add Twilio status callback verification (`X-Twilio-Signature`) if you want live `delivered`/`read` tracking |
| **P2 (Medium)** | `POST /api/auth/login` and `/register` have no rate limiting; test-alert cooldown maps reset on restart | `authRoutes.js`, `notificationController.js`, `automationController.js` | Add `express-rate-limit` on auth routes (and optional persistent cooldown) |
| **P2 (Medium)** | `retryNotification` skips `deliveryChannel: 'whatsapp'`, AI summary, and Telegram fallback | `notificationController.js` | Reuse delivery helper shared with `emailProcessor.js` |
| **P2 (Medium)** | `database/schema.sql` lacks `user_settings` and columns from migrations `002`–`004` | `database/schema.sql` | Update `schema.sql` to match migrated state (or add a documented migration script) |
| **P2 (Medium)** | `AUTO_POLL_INTERVAL_MINUTES=5` overrides `POLL_INTERVAL_MS=60000` in `.env` — can confuse debugging | `backend/.env`, `server.js` | Remove unused `POLL_INTERVAL_MS` or clarify in `.env.example` |
| **P3 (Low)** | `urgency` (`HIGH`/`MEDIUM`/`LOW`) and AI `summary` are stored in DB but not displayed as badges/preview in `NotificationsView` / `WhatsAppPreviewDrawer` | Frontend components | Render urgency pill & summary in list/drawer |
| **P3 (Low)** | `backend/API.md` missing Phase 1–5 endpoints (`/export`, `/automation`, `/telegram/test`, `'held'`) | `backend/API.md` | Sync docs with live routes |
| **P3 (Low)** | Unused component `ConfirmDialog.tsx` and Vite 849 kB chunk-size warning (Recharts) | `frontend/` | Remove unused file; optional lazy/manual chunking |
| **P3 (Low)** | Verbose `[gmail:step]` info logs added for debugging | `gmailController.js`, `gmailService.js` | Keep only error logs once stable (already safe/redacted) |

---

## 6. Waiting for Approval

No code, data, schema, or `.env` changes were made for Part 2. Reply with which priority items (e.g., **P1**, **P2**, **P3**, or specific rows) you want fixed!
