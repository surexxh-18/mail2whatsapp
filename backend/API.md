# Mail2WhatsApp Backend API Documentation

Base URL: `http://localhost:5000/api`  
Frontend Origin (CORS): `http://localhost:5173`  
Database: MySQL 8 (`database/schema.sql`, separate `TEST_DB_NAME` for tests)

---

## Conventions

### Authentication
Protected routes require a JWT Bearer token returned by `/api/auth/register` or `/api/auth/login`:

```http
Authorization: Bearer <JWT_TOKEN>
```

> `JWT_SECRET` is required in `backend/.env` (no fallback secret). Every protected request also verifies that the user still exists in MySQL `users`.

### Standard Response Envelopes
Success:
```json
{
  "success": true,
  "data": {}
}
```

Error:
```json
{
  "success": false,
  "error": {
    "message": "Human-readable error message",
    "code": "REQUEST_ERROR"
  }
}
```

---

## 1. Health Check

### `GET /api/health`
Check backend server status. **Public.**

**Example Response (`200 OK`)**
```json
{
  "success": true,
  "data": {
    "status": "ok",
    "service": "mail2whatsapp-backend",
    "timestamp": "2026-12-24T09:30:00.000Z"
  }
}
```

### `GET /api/status`
Get server uptime (in whole seconds) and current server time (ISO 8601). **Public.**

**Example Response (`200 OK`)**
```json
{
  "success": true,
  "data": {
    "uptimeSeconds": 124,
    "serverTime": "2026-12-30T09:30:00.000Z"
  }
}
```

---

## 2. Authentication (`/api/auth`)

### `POST /api/auth/register`
Create a new user account and initialize empty preferences. **Public.**

**Request Body**
```json
{
  "name": "Priya Kumar",
  "email": "priya@example.com",
  "password": "Password123!",
  "whatsappNumber": "+919876543210"
}
```
- `name` (string, required)
- `email` (string, required, valid email, unique)
- `password` (string, required, minimum 6 characters; hashed with `bcrypt`)
- `whatsappNumber` (string, optional, E.164 format e.g. `+919876543210`)

**Example Response (`201 Created`)**
```json
{
  "success": true,
  "data": {
    "user": {
      "id": 1,
      "name": "Priya Kumar",
      "email": "priya@example.com",
      "whatsappNumber": "+919876543210",
      "createdAt": "2026-12-24T09:30:00.000Z"
    },
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
  }
}
```

**Error Responses**
- `400 Bad Request`: Validation failure
- `409 Conflict`: Email already registered

---

### `POST /api/auth/login`
Authenticate an existing user and return a JWT. **Public.**

**Request Body**
```json
{
  "email": "priya@example.com",
  "password": "Password123!"
}
```

**Example Response (`200 OK`)**
```json
{
  "success": true,
  "data": {
    "user": {
      "id": 1,
      "name": "Priya Kumar",
      "email": "priya@example.com",
      "whatsappNumber": "+919876543210",
      "createdAt": "2026-12-24T09:30:00.000Z"
    },
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
  }
}
```

**Error Responses**
- `400 Bad Request`: Missing email or password
- `401 Unauthorized`: Invalid email or password

---

### `GET /api/auth/me`
Return the authenticated user's profile. **Protected.**

**Example Response (`200 OK`)**
```json
{
  "success": true,
  "data": {
    "user": {
      "id": 1,
      "name": "Priya Kumar",
      "email": "priya@example.com",
      "whatsappNumber": "+919876543210",
      "createdAt": "2026-12-24T09:30:00.000Z"
    }
  }
}
```

---

### `PUT /api/auth/me`
Update the authenticated user's name or WhatsApp number. **Protected.**

**Request Body**
```json
{
  "name": "Priya Kumar",
  "whatsappNumber": "+919876500000"
}
```

**Example Response (`200 OK`)**
```json
{
  "success": true,
  "data": {
    "user": {
      "id": 1,
      "name": "Priya Kumar",
      "email": "priya@example.com",
      "whatsappNumber": "+919876500000",
      "createdAt": "2026-12-24T09:30:00.000Z"
    }
  }
}
```

---

### `DELETE /api/auth/me`
Permanently delete the authenticated user's account and all cascaded data (`preferences`, `notifications`, `gmail_tokens`). Requires current password and explicit confirmation. **Protected.**

**Request Body**
```json
{
  "password": "Password123!",
  "confirm": "DELETE"
}
```

**Example Response (`200 OK`)**
```json
{
  "success": true,
  "data": {
    "deleted": true
  }
}
```

**Error Responses**
- `400 Bad Request`: Missing password or missing confirmation (`confirm: true` or `"DELETE"`)
- `401 Unauthorized`: Incorrect password

---

## 3. Preferences (`/api/preferences`)

All routes in this section are **Protected** and scoped strictly to `req.user.id`.

### `GET /api/preferences`
Fetch the authenticated user's filtering preferences.

**Example Response (`200 OK`)**
```json
{
  "success": true,
  "data": {
    "preferences": {
      "id": 1,
      "userId": 1,
      "preferredSenders": ["@university.edu", "billing@vendor.example"],
      "priorityKeywords": ["urgent", "invoice", "deadline"],
      "spamKeywords": ["lottery", "free money"],
      "updatedAt": "2026-12-24T09:35:00.000Z"
    }
  }
}
```

---

### `PUT /api/preferences`
Update one or more preference lists.

**Request Body**
```json
{
  "preferredSenders": ["@university.edu", "hr@company.com"],
  "priorityKeywords": ["urgent", "invoice", "interview"],
  "spamKeywords": ["lottery", "casino"]
}
```

**Example Response (`200 OK`)**
```json
{
  "success": true,
  "data": {
    "preferences": {
      "id": 1,
      "userId": 1,
      "preferredSenders": ["@university.edu", "hr@company.com"],
      "priorityKeywords": ["urgent", "invoice", "interview"],
      "spamKeywords": ["lottery", "casino"],
      "updatedAt": "2026-12-24T09:36:00.000Z"
    }
  }
}
```

---

## 4. Gmail OAuth (`/api/gmail`)

### `GET /api/gmail/connect-url`
Generate a Google OAuth URL containing an HMAC-SHA256 signed `state` token (`GMAIL_STATE_SECRET`, 15-minute TTL). **Protected.**

**Example Response (`200 OK`)**
```json
{
  "success": true,
  "data": {
    "url": "https://accounts.google.com/o/oauth2/v2/auth?client_id=...&state=..."
  }
}
```

---

### `GET /api/gmail/callback`
Verify the signed OAuth `state`, exchange `code` via `gmailService.handleCallback(code)`, and store the encrypted `refresh_token` in MySQL `gmail_tokens` (AES-256-GCM using `TOKEN_ENCRYPTION_KEY`). **Public (OAuth callback, verified by signed `state`).**

**Query Parameters**
- `code` (string, required)
- `state` (string, required, HMAC-signed state from `/api/gmail/connect-url`)

**Example Response (`200 OK`)**
```json
{
  "success": true,
  "data": {
    "connected": true,
    "email": "connected.user@gmail.com"
  }
}
```

**Error Responses**
- `400 Bad Request`: Missing `code`, missing `state`, or invalid/expired `state`
- `404 Not Found`: User referenced by `state` does not exist

---

### `DELETE /api/gmail/disconnect`
Revoke the stored Google OAuth refresh token (best-effort) and delete it from MySQL `gmail_tokens`. **Protected.**

**Example Response (`200 OK`)**
```json
{
  "success": true,
  "data": {
    "disconnected": true,
    "wasConnected": true
  }
}
```

---

## 5. Email Processing (`/api/emails`)

### `POST /api/emails/check`
Run `emailProcessor.checkUserEmails(req.user.id)`:
1. Fetch new messages via `gmailService.fetchNewEmails(user)`.
2. Insert each message into MySQL `notifications` as `status = 'pending'` first (`UNIQUE(user_id, email_id)` prevents double sends).
3. Classify via `spamFilter.classify(email, preferences)`.
4. Send via `whatsappService.sendAlert(user.whatsappNumber, email)` **only** when `!isSpam && isPreferred`. Mark spam and non-preferred emails as `skipped`.

**Protected.**

**Example Response (`200 OK`)**
```json
{
  "success": true,
  "data": {
    "fetched": 4,
    "spam": 1,
    "sent": 2,
    "skipped": 1,
    "failed": 0,
    "held": 0
  }
}
```

**Error Responses**
- `400 Bad Request`: Gmail is not connected or `whatsappNumber` is not configured.

---

## 6. Notifications (`/api/notifications`)

### `GET /api/notifications`
List notifications belonging to the authenticated user (newest first). **Protected.**

**Query Parameters**
- `status` (optional): `pending` | `sent` | `delivered` | `read` | `failed` | `skipped` | `held`
- `limit` (optional, default `50`, max `100`)
- `offset` (optional, default `0`)

**Example Request**
`GET /api/notifications?status=sent&limit=20&offset=0`

**Example Response (`200 OK`)**
```json
{
  "success": true,
  "data": {
    "items": [
      {
        "id": 12,
        "userId": 1,
        "emailId": "gm_msg_101",
        "sender": "prof.smith@university.edu",
        "subject": "Urgent: Final Project Deadline Extended",
        "summary": "Deadline moved to Friday 5 PM.",
        "urgency": "HIGH",
        "matchReason": "Preferred sender matched: @university.edu",
        "status": "sent",
        "deliveryChannel": "whatsapp",
        "waMessageId": "mock-1735035000000",
        "sentAt": "2026-12-24T09:40:00.000Z",
        "digestSentAt": null
      }
    ],
    "total": 1,
    "limit": 20,
    "offset": 0
  }
}
```

---

### `GET /api/notifications/export`
Export all matching notifications for the authenticated user as UTF-8 CSV with BOM (`\uFEFF`) and CSV formula-injection neutralization (`=`, `+`, `-`, `@`, `\t`, `\r`). **Protected.**

**Query Parameters**
- `status` (optional): `pending` | `sent` | `delivered` | `read` | `failed` | `skipped` | `held`
- `from` (optional): `YYYY-MM-DD` or ISO-8601 start date (`sent_at >= from`)
- `to` (optional): `YYYY-MM-DD` or ISO-8601 end date (`sent_at <= to`)

**Response (`200 OK`)**
- `Content-Type: text/csv; charset=utf-8`
- `Content-Disposition: attachment; filename="mail2whatsapp-notifications.csv"`
- `X-Content-Type-Options: nosniff`

---

### `POST /api/notifications/test`
Send a test WhatsApp notification to the authenticated user's configured `whatsappNumber`. Rate-limited to **once per minute** per user. **Protected.**

**Example Response (`200 OK`)**
```json
{
  "success": true,
  "data": {
    "sent": true,
    "waMessageId": "mock-1735035123456"
  }
}
```

**Error Responses**
- `400 Bad Request`: `whatsappNumber` is not configured
- `429 Too Many Requests`: Called again within 60 seconds

---

### `POST /api/notifications/:id/retry`
Retry a **failed** notification belonging to the authenticated user. Re-fetches the email by `messageId` from Gmail, re-checks spam rules, reuses any saved `summary` / `urgency`, and follows the same WhatsApp → Twilio status check → Telegram fallback rules. **Protected.**

**Example Response (`200 OK`)**
```json
{
  "success": true,
  "data": {
    "notification": {
      "id": 12,
      "userId": 1,
      "emailId": "gm_msg_101",
      "sender": "prof.smith@university.edu",
      "subject": "Urgent: Final Project Deadline Extended",
      "matchReason": "Preferred sender matched: @university.edu",
      "status": "sent",
      "waMessageId": "mock-1735035200000",
      "sentAt": "2026-12-24T09:42:00.000Z"
    }
  }
}
```

**Error Responses**
- `400 Bad Request`: Notification is not in `failed` status or Gmail is not connected
- `404 Not Found`: Notification not found (or belongs to another user), or original email not found in Gmail

---

## 7. Dashboard Summary (`/api/dashboard`)

### `GET /api/dashboard/summary`
Return Gmail connection status, notification status counts, current preferences, and the 5 most recent notifications for the authenticated user. **Protected.**

**Example Response (`200 OK`)**
```json
{
  "success": true,
  "data": {
    "gmailConnected": true,
    "summary": {
      "total": 4,
      "pending": 0,
      "sent": 2,
      "delivered": 0,
      "read": 0,
      "failed": 0,
      "skipped": 2,
      "held": 0
    },
    "preferences": {
      "id": 1,
      "userId": 1,
      "preferredSenders": ["@university.edu"],
      "priorityKeywords": ["invoice"],
      "spamKeywords": ["lottery"],
      "updatedAt": "2026-12-24T09:35:00.000Z"
    },
    "recentNotifications": []
  }
}
```

---

## 8. Automation & Fallbacks (`/api/automation`)

All routes in this section are **Protected** and scoped strictly to `req.user.id`. All toggles default to `false` (OFF).

### `GET /api/automation`
Fetch the authenticated user's automation settings.

**Example Response (`200 OK`)**
```json
{
  "success": true,
  "data": {
    "settings": {
      "userId": 1,
      "autoPollEnabled": false,
      "aiSummaryEnabled": false,
      "quietEnabled": false,
      "quietStart": "23:00",
      "quietEnd": "07:00",
      "timezone": "Asia/Kolkata",
      "fallbackEnabled": false,
      "telegramChatId": null,
      "lastCheckedAt": null,
      "updatedAt": null
    }
  }
}
```

---

### `PUT /api/automation`
Update one or more automation settings for the authenticated user.

**Request Body** (all fields optional)
```json
{
  "autoPollEnabled": true,
  "aiSummaryEnabled": true,
  "quietEnabled": true,
  "quietStart": "23:00",
  "quietEnd": "07:00",
  "timezone": "Asia/Kolkata",
  "fallbackEnabled": true,
  "telegramChatId": "123456789"
}
```

---

### `POST /api/automation/telegram/test`
Send a test Telegram fallback message to the authenticated user's saved `telegramChatId`. Rate-limited to **once per minute** per user (`429` within 60s).

**Example Response (`200 OK`)**
```json
{
  "success": true,
  "data": {
    "sent": true,
    "messageId": "tg-mock-1735035123456"
  }
}
```

---

## 9. WhatsApp Cloud API Webhook (`/api/webhooks`)

### `GET /api/webhooks/whatsapp`
Meta WhatsApp Cloud API webhook verification challenge. **Public (verified with `WHATSAPP_VERIFY_TOKEN`).**

**Query Parameters**
- `hub.mode` (`subscribe`)
- `hub.verify_token` (must match `WHATSAPP_VERIFY_TOKEN`)
- `hub.challenge` (echoed back as plain text on success)

**Example Response (`200 OK`)**
```text
998877
```

**Error Responses**
- `403 Forbidden`: Verification token mismatch or invalid `hub.mode`
- `500 Internal Server Error`: `WHATSAPP_VERIFY_TOKEN` not configured

---

### `POST /api/webhooks/whatsapp`
Receive WhatsApp Cloud API status updates (`sent`, `delivered`, `read`, `failed`). Verifies `X-Hub-Signature-256` (`sha256=<hmac>`) against `req.rawBody` using `WHATSAPP_APP_SECRET`, then updates `notifications.status` by `wa_message_id`. **Public (HMAC signature required).**

**Request Headers**
```http
Content-Type: application/json
X-Hub-Signature-256: sha256=<64-hex-hmac-of-raw-body>
```

**Example Request Body**
```json
{
  "object": "whatsapp_business_account",
  "entry": [
    {
      "changes": [
        {
          "value": {
            "statuses": [
              {
                "id": "wamid.HBgMOTE5ODc2NTQzMjEw",
                "status": "delivered"
              }
            ]
          }
        }
      ]
    }
  ]
}
```

**Example Response (`200 OK`)**
```json
{
  "success": true,
  "data": {
    "received": true,
    "updatedCount": 1
  }
}
```

**Error Responses**
- `401 Unauthorized`: Missing or invalid `X-Hub-Signature-256`
- `500 Internal Server Error`: `WHATSAPP_APP_SECRET` not configured

---

## 10. Service Contracts (`backend/services/`)

- **`gmailService.js`** (Official `googleapis` OAuth 2.0 with `gmail.readonly` scope only; `MOCK_GMAIL=true` returns sample emails)
  - `getAuthUrl(userId, stateToken)` -> `Promise<string>`
  - `handleCallback(code)` -> `Promise<{ refreshToken, email }>`
  - `fetchNewEmails(user)` -> `Promise<Array<{ messageId, sender, subject, body, receivedAt }>>` (unread inbox emails after `connectedAt`, limit 20, plain text body; throws `401` `"Reconnect Gmail"` if expired/revoked)
- **`spamFilter.js`** (Rule-based, no outside AI: blocked keywords + spam patterns; spam always overrides preferred)
  - `classify(email, preferences)` -> `Promise<{ isSpam, isPreferred, reason }>`
- **`whatsappService.js`**
  - `sendAlert(phone, email)` -> `Promise<{ success, waMessageId, error }>` (supports `WHATSAPP_PROVIDER=meta`, `WHATSAPP_PROVIDER=twilio` plain-text `Body` for Sandbox or optional `TWILIO_CONTENT_SID`, or skips HTTP when `MOCK_MODE=true`)
  - `fetchTwilioMessageStatus(messageSid)` -> `Promise<{ status, error }>`
- **`summaryService.js`** (Google Gemini REST API; sends only `sender`, `subject`, and first `2000` chars of `body`; `MOCK_AI=true` supported; falls back to snippet with `urgency: null` on error/timeout)
  - `summarize(email)` -> `Promise<{ summary, urgency, usedAi, error }>`
- **`telegramService.js`** (Telegram Bot fallback; `MOCK_TELEGRAM=true` supported)
  - `sendAlert(chatId, email)` -> `Promise<{ success, messageId, error }>`
- **`quietHoursService.js`** (Timezone-aware midnight-crossing quiet hours & chunked morning digest)
  - `isWithinQuietHours(now, quietStart, quietEnd, timezone)` -> `boolean`
  - `buildDigestChunks(items, maxChars)` -> `string[]`
  - `sendMorningDigestForUser(userId, deps)` / `sendMorningDigests(deps)`

---

## 11. Security Notes

- `POST /api/auth/login` and `POST /api/auth/register` are rate-limited (`20` requests per `15` minutes per IP, returning `429 RATE_LIMITED` + `Retry-After`).
- `POST /api/notifications/test` and `POST /api/automation/telegram/test` are rate-limited to once per `60` seconds per user.

---

## 12. Quick Local Demo Steps

1. **MySQL 8 Setup:** Start MySQL 8 on `localhost:3306`, create databases `mail2whatsapp` and `mail2whatsapp_test`, and run `database/schema.sql` (and optionally `database/seed.sql`) on `mail2whatsapp`.
2. **Backend Env (`backend/.env`):** Ensure `DB_PASSWORD`, `JWT_SECRET`, `TOKEN_ENCRYPTION_KEY`, `GMAIL_STATE_SECRET`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET`, `MOCK_GMAIL=true`, and `MOCK_MODE=true` (for demo without live Google/Meta credentials) are set.
3. **Start Backend (port 5000):**
   ```powershell
   cd backend
   npm start
   ```
4. **Start Frontend (port 5173):**
   ```powershell
   cd frontend
   npm run dev
   ```
5. **Demo Flow in Browser (`http://localhost:5173`):**
   - Register a user with an E.164 WhatsApp number (e.g. `+919876543210`), or sign in with seeded `demo@mail2whatsapp.local` / `Password123!`.
   - Go to **Settings**, add preferred senders (e.g. `@university.edu`) & priority keywords (e.g. `invoice`), and click **Save Preferences**.
   - Click **Connect Gmail** (or call `/api/gmail/callback?code=demo&state=<state>` using the placeholder OAuth URL's `state`).
   - Go to **Dashboard** and click **Check Emails Now** to process unread emails, skip spam/non-preferred messages, and view sent alerts in **Notifications** & **Analytics**.
