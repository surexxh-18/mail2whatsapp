# Mail2WhatsApp — Backend & Database Analysis (Simple Thanglish)

Idhu namba `backend/` matrum `database/` folders-oda **current real state** analysis. Endha code-um mathala, `.env` values edhuvum print pannala. Ella file names-um direct-aa check panni eludhirukken.

---

## 1. Folder Tree & Oru-Line Explanation

*(Note: `node_modules/` ignore panniyachu.)*

```text
database/
├── schema.sql                  # MySQL 8-la 4 tables (users, preferences, notifications, gmail_tokens) create panra SQL structure.
└── seed.sql                    # Local testing-kaga demo user, preferences, oru sample notification insert panra SQL data.

backend/
├── .env                        # Real local secrets & DB password irukura file (Git-la ignore aagum; values inga kaattala).
├── .env.example                # Team-mates enna env variables set pannanum nu kaatura sample template.
├── .gitignore                  # node_modules/, .env, backend_backup/, *.log Git-la pogama thadukura file.
├── API.md                      # API documentation file (WARNING: idhu innum pazhaya pre-refactor docs-aa irukku; Phase 5-la update pannanum).
├── app.js                      # Express 5 app setup: CORS, JSON + rawBody parser, /api/health, routes, 404 & error handler.
├── package.json                # Backend dependencies (express 5, mysql2, bcrypt, jsonwebtoken, dotenv, cors) & npm scripts.
├── package-lock.json           # Installed npm packages-oda exact version lock file.
├── server.js                   # Backend server-a PORT-la start pannum; optional ENABLE_AUTO_POLL=true irundha timer start pannum.
│
├── config/
│   └── db.js                   # mysql2/promise connection pool; NODE_ENV=test na separate TEST_DB_NAME use pannum.
│
├── middleware/
│   ├── auth.js                 # Request header-la vara Bearer JWT token-a verify panni req.user set panra guard.
│   └── errorHandler.js         # AppError class, 404 notFoundHandler, centralized JSON errorHandler.
│
├── controllers/
│   ├── authController.js       # Register, login, /me handle panna vendiya controller (ippo 501 stub).
│   ├── dashboardController.js  # Dashboard summary counts thara vendiya controller (ippo 501 stub).
│   ├── emailController.js      # Manual email check trigger panna vendiya controller (ippo 501 stub).
│   ├── gmailController.js      # Gmail OAuth connect URL & callback handle panna vendiya controller (ippo 501 stub).
│   ├── notificationController.js # User notifications list thara vendiya controller (ippo 501 stub).
│   ├── preferenceController.js # User preferences get/update panna vendiya controller (ippo 501 stub).
│   └── webhookController.js    # WhatsApp webhook verify & delivery status handle panna vendiya controller (ippo 501 stub).
│
├── routes/
│   ├── authRoutes.js           # /api/auth/* routes (/register, /login, /me) map pannudhu.
│   ├── dashboardRoutes.js      # /api/dashboard/summary route (auth protected) map pannudhu.
│   ├── emailRoutes.js          # /api/emails/check route (auth protected) map pannudhu.
│   ├── gmailRoutes.js          # /api/gmail/connect-url (protected) & /callback (public) map pannudhu.
│   ├── notificationRoutes.js   # /api/notifications route (auth protected) map pannudhu.
│   ├── preferenceRoutes.js     # /api/preferences GET & PUT routes (auth protected) map pannudhu.
│   └── webhookRoutes.js        # /api/webhooks/whatsapp GET & POST routes map pannudhu.
│
├── repositories/
│   ├── gmailTokenRepository.js # gmail_tokens table queries + token encryption/decryption (ippo empty {} stub).
│   ├── notificationRepository.js # notifications table queries (ippo empty {} stub).
│   ├── preferenceRepository.js # preferences table queries (ippo empty {} stub).
│   └── userRepository.js       # users table queries (ippo empty {} stub).
│
├── services/
│   ├── emailProcessor.js       # Email -> SpamFilter -> WhatsApp main engine (ippo polling scaffold + error stub).
│   ├── gmailService.js         # Teammate placeholder: Gmail OAuth URL, callback, sample emails return pannudhu.
│   ├── spamFilter.js           # Teammate placeholder: keyword vechu spam & preferred classify pannudhu.
│   └── whatsappService.js      # Teammate placeholder: phone validate panni fake wamid return pannudhu.
│
└── tests/
    ├── phase1.test.js          # Express 5 health, 404, JWT 401 guard, & teammate placeholder contracts test pannudhu.
    └── phase2.test.js          # Separate test DB isolation & live MySQL 8 schema tables/FKs/indexes test pannudhu.
```

---

## 2. Oru Request Eppadi Flow Aagudhu? (Route -> Middleware -> Controller -> Service/Repository -> MySQL)

### General Flow
1. Client request `backend/server.js` start panna Express app (`backend/app.js`) kitta varum.
2. `backend/app.js`-la CORS (`cors`), JSON body parser (`express.json` + `rawBody` capture), apram URL path matching nadakkum (`/api/auth`, `/api/preferences`, etc.).
3. Route file (`backend/routes/*.js`) request-a correct controller method-ku anuppum; login thevai-na munnadiye `authenticate` (`backend/middleware/auth.js`) run aagum.
4. Controller (`backend/controllers/*.js`) input validate panni `backend/services/*` (business logic) illa `backend/repositories/*` (SQL queries) call pannum.
5. Repository `backend/config/db.js` pool moolama MySQL 8-kitta parameterized query (`?`) run panni result eduthu varum.
6. Error vandha Express 5 adha `backend/middleware/errorHandler.js` kitta anuppi `{ success: false, error: { message, code } }` format-la return pannum.

### Real Example 1 (Currently Working Flow): `GET /api/auth/me` (without token -> 401, with valid token -> reaches controller)
1. **App entry (`backend/app.js`):** `/api/auth` prefix matches `authRoutes` (`backend/routes/authRoutes.js`).
2. **Route (`backend/routes/authRoutes.js`):** `router.get('/me', authenticate, authController.getMe);`
3. **Middleware (`backend/middleware/auth.js`):** `authenticate` function `Authorization: Bearer <token>` header check pannudhu:
   - Header illa-na `AppError('Authentication required. Provide Bearer token.', 401)` throw panni `backend/middleware/errorHandler.js` ku pogum.
   - Token valid-aa irundha `jwt.verify(token, JWT_SECRET)` run panni `req.user = { id: payload.userId, email: payload.email }` set pannittu `next()` call pannum.
4. **Controller (`backend/controllers/authController.js`):** `getMe` call aagum. *Current state:* ippo indha file-la `notReady('GET /api/auth/me')` irukuradhala `501` error varum (`errorHandler.js` handles it). Phase 3 mudinja apram idhu `userRepository.findById(req.user.id)` -> `backend/config/db.js` -> MySQL `users` table-la irundhu user data return pannum.

### Real Example 2 (Working End-to-End Today): `GET /api/health`
1. `backend/app.js` directly handles `app.get('/api/health', ...)`.
2. Direct-aa `200 OK` JSON `{ success: true, data: { status: 'ok', service: 'mail2whatsapp-backend', timestamp } }` return pannudhu (DB call ippo illa).

---

## 3. Ella API Endpoints Status Table

Ellaa APIs-um `backend/app.js`-la mount aayirukku. Standard response envelope `{ success: true, data }` illa `{ success: false, error }`.

| Method | URL | Login Needed? | Expected Request | Current / Expected Response | Status (Current Code) | Files |
|---|---|---|---|---|---|---|
| `GET` | `/api/health` | No | None | `200` `{ success: true, data: { status: "ok", service, timestamp } }` | **Working** | `backend/app.js` |
| `POST` | `/api/auth/register` | No | `{ name, email, password, whatsappNumber }` | Currently `501`; target `201` `{ user, token }` | **Not built** (`501`) | `backend/routes/authRoutes.js`, `backend/controllers/authController.js` |
| `POST` | `/api/auth/login` | No | `{ email, password }` | Currently `501`; target `200` `{ user, token }` | **Not built** (`501`) | `backend/routes/authRoutes.js`, `backend/controllers/authController.js` |
| `GET` | `/api/auth/me` | Yes (JWT) | Header `Authorization: Bearer <token>` | `401` if no/bad token; currently `501` when token valid; target `200` `{ user }` | **Not built** (`auth` working, controller `501`) | `backend/routes/authRoutes.js`, `backend/middleware/auth.js`, `backend/controllers/authController.js` |
| `GET` | `/api/preferences` | Yes (JWT) | Header `Authorization: Bearer <token>` | `401` if no token; currently `501`; target `200` `{ preferredSenders, priorityKeywords, spamKeywords }` | **Not built** (`auth` working, controller `501`) | `backend/routes/preferenceRoutes.js`, `backend/controllers/preferenceController.js` |
| `PUT` | `/api/preferences` | Yes (JWT) | `{ preferredSenders, priorityKeywords, spamKeywords }` | Currently `501`; target `200` updated preferences | **Not built** (`501`) | `backend/routes/preferenceRoutes.js`, `backend/controllers/preferenceController.js` |
| `GET` | `/api/gmail/connect-url` | Yes (JWT) | Header `Authorization: Bearer <token>` | `401` if no token; currently `501`; target `200` `{ url }` | **Not built** (`auth` working, controller `501`) | `backend/routes/gmailRoutes.js`, `backend/controllers/gmailController.js` |
| `GET` | `/api/gmail/callback` | No (uses OAuth `state`) | Query `?code=...&state=...` | Currently `501`; target `200` / redirect after verifying `state` | **Not built** (`501`) | `backend/routes/gmailRoutes.js`, `backend/controllers/gmailController.js` |
| `POST` | `/api/emails/check` | Yes (JWT) | Header `Authorization: Bearer <token>` | `401` if no token; currently `501`; target `200` `{ fetched, spam, sent, skipped, failed }` | **Not built** (`auth` working, controller `501`) | `backend/routes/emailRoutes.js`, `backend/controllers/emailController.js` |
| `GET` | `/api/notifications` | Yes (JWT) | Query optional (pagination/status) | `401` if no token; currently `501`; target `200` user's notifications | **Not built** (`auth` working, controller `501`) | `backend/routes/notificationRoutes.js`, `backend/controllers/notificationController.js` |
| `GET` | `/api/dashboard/summary` | Yes (JWT) | Header `Authorization: Bearer <token>` | `401` if no token; currently `501`; target `200` counts summary | **Not built** (`auth` working, controller `501`) | `backend/routes/dashboardRoutes.js`, `backend/controllers/dashboardController.js` |
| `GET` | `/api/webhooks/whatsapp` | No (verify token) | Query `hub.mode`, `hub.verify_token`, `hub.challenge` | Currently `501`; target `200` plain `hub.challenge` | **Not built** (`501`) | `backend/routes/webhookRoutes.js`, `backend/controllers/webhookController.js` |
| `POST` | `/api/webhooks/whatsapp` | No (HMAC signature) | Header `X-Hub-Signature-256` + WhatsApp status payload | Currently `501`; target `200` after updating notification status | **Not built** (`501`) | `backend/routes/webhookRoutes.js`, `backend/controllers/webhookController.js` |

*(Plus `backend/middleware/errorHandler.js` handles unknown routes with `404` `{ success: false, error: { message, code: "NOT_FOUND" } }` — **Working**.)*

---

## 4. Database: Tables, Columns, Keys & Endha Code Use Pannudhu?

Schema full-aa `database/schema.sql`-la irukku; sample data `database/seed.sql`-la irukku; connection pool `backend/config/db.js`-la irukku.

### 1. `users`
- **Columns:** `id` (`INT UNSIGNED AUTO_INCREMENT`), `name` (`VARCHAR(120)`), `email` (`VARCHAR(255)`), `password_hash` (`VARCHAR(255)`), `whatsapp_number` (`VARCHAR(32)`), `created_at` (`TIMESTAMP`)
- **Keys:** `PRIMARY KEY (id)`, `UNIQUE KEY uq_users_email (email)`
- **Code using it:** Ippo `backend/tests/phase2.test.js` schema verify panna mattum check pannudhu. `backend/repositories/userRepository.js` innum `{}` stub (Phase 3-la implement aagum). `database/seed.sql`-la 1 demo user irukku.

### 2. `preferences`
- **Columns:** `id` (`INT UNSIGNED AUTO_INCREMENT`), `user_id` (`INT UNSIGNED`), `preferred_senders` (`JSON`), `priority_keywords` (`JSON`), `spam_keywords` (`JSON`), `updated_at` (`TIMESTAMP`)
- **Keys:** `PRIMARY KEY (id)`, `UNIQUE KEY uq_preferences_user_id (user_id)`, `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- **Code using it:** Ippo `backend/tests/phase2.test.js` mattum schema check pannudhu. `backend/repositories/preferenceRepository.js` innum `{}` stub. `database/seed.sql`-la 1 sample row irukku.

### 3. `notifications`
- **Columns:** `id` (`INT UNSIGNED AUTO_INCREMENT`), `user_id` (`INT UNSIGNED`), `email_id` (`VARCHAR(255)`), `sender` (`VARCHAR(255)`), `subject` (`VARCHAR(500)`), `match_reason` (`VARCHAR(255) NULL`), `status` (`ENUM('pending','sent','delivered','read','failed','skipped')`), `wa_message_id` (`VARCHAR(255) NULL`), `sent_at` (`TIMESTAMP NULL`)
- **Keys:** `PRIMARY KEY (id)`, `UNIQUE KEY uq_notifications_user_email (user_id, email_id)`, `KEY idx_wa_message_id (wa_message_id)`, `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- **Code using it:** Ippo `backend/tests/phase2.test.js` mattum schema check pannudhu. `backend/repositories/notificationRepository.js` innum `{}` stub. `database/seed.sql`-la 1 sample row irukku.

### 4. `gmail_tokens`
- **Columns:** `user_id` (`INT UNSIGNED`), `refresh_token` (`TEXT` — encrypted store panna plan), `updated_at` (`TIMESTAMP`)
- **Keys:** `PRIMARY KEY (user_id)`, `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- **Code using it:** Ippo `backend/tests/phase2.test.js` mattum schema check pannudhu. `backend/repositories/gmailTokenRepository.js` innum `{}` stub.

---

## 5. Email to WhatsApp Flow (Step by Step: Enna Real, Enna Fake?)

Honest-aa sollanumna, **ippo indha flow backend-la end-to-end connect aagala** (Phase 4-la connect pannanum). Aana ella building blocks enga irukku, edhu real, edhu fake nu paapom:

1. **Trigger (`POST /api/emails/check` or Auto Poll):**
   - *Real:* `backend/routes/emailRoutes.js` + `backend/middleware/auth.js` (JWT verify) + `backend/server.js`-la `ENABLE_AUTO_POLL=true` irundha `emailProcessor.startPolling()` call aagum.
   - *Not built:* `backend/controllers/emailController.js` ippo `501` return pannudhu; `emailProcessor.checkUserEmails()` call aana `"will be implemented in Phase 4"` error throw pannudhu; `checkAllUsers()` empty `{ usersChecked: 0, results: [] }` return pannudhu.
2. **Fetch Emails (`backend/services/gmailService.js`):**
   - *Fake (Placeholder):* `fetchNewEmails(user)` real Gmail API call pannadhu — hardcoded `SAMPLE_EMAILS` array-la irundhu 4 sample emails return pannudhu (`gm_msg_101` to `gm_msg_104`).
3. **Deduplication (Save `pending` first in MySQL):**
   - *Real DB design:* `database/schema.sql`-la `UNIQUE KEY uq_notifications_user_email (user_id, email_id)` matrum `status ENUM('pending', ...)` ready-aa irukku.
   - *Not built:* `backend/repositories/notificationRepository.js` & `backend/services/emailProcessor.js`-la insert logic innum eludhala.
4. **Spam & Preference Check (`backend/services/spamFilter.js`):**
   - *Fake (Placeholder):* `classify(email, preferences)` simple keyword string matching pannudhu (`DEFAULT_SPAM_KEYWORDS` + user's `spamKeywords`, `preferredSenders`, `priorityKeywords`). Real ML/NLP logic illa.
5. **Send Alert (`backend/services/whatsappService.js`):**
   - *Fake (Placeholder):* `sendAlert(phone, email)` E.164 phone regex check panni `formatFixedAlert(email)` build pannudhu, aana Meta/WhatsApp API-ku real message anuppadhu — fake `wamid.<16 hex chars>` generate panni `{ success: true, waMessageId, error: null }` return pannudhu.
6. **Status Update & Webhook (`backend/controllers/webhookController.js`):**
   - *Real prep:* `backend/app.js` `req.rawBody` buffer save pannudhu (signature verify panna).
   - *Not built:* `webhookController.js` ippo `501` return pannudhu.

---

## 6. Teammate Functions: Exact Names, Inputs & Outputs

Ippo `backend/services/`-la irukura 3 teammate placeholder files:

### A. `backend/services/gmailService.js`
1. `getAuthUrl(userId, stateToken)`
   - **Input:** `userId` (number/string), optional `stateToken` (string)
   - **Output:** `Promise<string>` — Google OAuth consent URL string (e.g. `https://accounts.google.com/o/oauth2/v2/auth?...`)
2. `handleCallback(code)`
   - **Input:** `code` (non-empty string)
   - **Output:** `Promise<{ refreshToken: string, email: string }>` (currently returns `placeholder_refresh_<code>` and `'connected.user@gmail.com'`)
3. `fetchNewEmails(user)`
   - **Input:** `user` object (`{ id, ... }`)
   - **Output:** `Promise<Array<{ messageId: string, sender: string, subject: string, body: string, receivedAt: string }>>` (returns `[]` if `!user || !user.id`, else 4 sample emails)

### B. `backend/services/spamFilter.js`
1. `classify(email, preferences = {})`
   - **Input:**
     - `email`: `{ sender, subject, body }`
     - `preferences`: `{ preferredSenders: string[], priorityKeywords: string[], spamKeywords: string[] }`
   - **Output:** `Promise<{ isSpam: boolean, isPreferred: boolean, reason: string }>`
     - Spam match aana: `{ isSpam: true, isPreferred: false, reason }`
     - Spam illama preferred sender/keyword match aana: `{ isSpam: false, isPreferred: true, reason }`
     - Rendume illana: `{ isSpam: false, isPreferred: false, reason }`

### C. `backend/services/whatsappService.js`
1. `sendAlert(phone, email)`
   - **Input:**
     - `phone`: E.164 string (regex `/^\+[1-9]\d{7,14}$/`, e.g. `"+15551234567"`)
     - `email`: `{ sender, subject, body }`
   - **Output:** `Promise<{ success: boolean, waMessageId: string | null, error: string | null }>`
2. `formatFixedAlert(email)` *(helper also exported)*
   - **Input:** `email` (`{ sender, subject, body }`)
   - **Output:** `string` — fixed 4-line text (`*Mail2WhatsApp Alert*`, `From:`, `Subject:`, `Summary:`).

---

## 7. `npm test` Run Result & Failure Explanation

Ippo `backend/` folder-la `npm test` (`node --test tests/*.test.js`) run pannen:
- **Total tests:** `10` (`3` suites)
- **Passed:** `8`
  - `backend/tests/phase1.test.js`: 5/5 pass (`GET /api/health`, `404`, JWT `401` on 6 protected routes, `gmailService`, `spamFilter`, `whatsappService` contracts).
  - `backend/tests/phase2.test.js` (`Phase 2: DB Config Isolation (unit)`): 3/3 pass (`NODE_ENV=test` uses `TEST_DB_NAME`, throws if `TEST_DB_NAME === DB_NAME`, refuses `setupTestDatabase()` outside `test` mode).
- **Cancelled / Failed:** `2` tests (`Phase 2: MySQL 8 Live Schema & Connection Pool` suite)
  1. `pings MySQL 8 test database successfully` (`backend/tests/phase2.test.js:48`) — `cancelledByParent`
  2. `creates all 4 required tables with CASCADE foreign keys and expected indexes` (`backend/tests/phase2.test.js:53`) — `cancelledByParent`

**Why fail aachu?**
Rendume `before()` hook (`backend/tests/phase2.test.js:41`) fail aanadhala cancel aachu:
- `backend/config/db.js:82` (`mysql.createConnection(...)` inside `setupTestDatabase()`) threw `AggregateError` with `code: 'ECONNREFUSED'`.
- **Reason:** MySQL server connection `127.0.0.1:3306` / `::1:3306` refuse pannudhu. Munnaadiye indha shell-la `Test-NetConnection 127.0.0.1 -Port 3306` check pannappo `TcpTestSucceeded: False` vandhuchu. Idhukku 2 possible reasons irukku (naan unga local Windows services outside sandbox check panna mudiyadhala exact reason confirm panna mudiyala):
  1. Agent run panra sandbox environment `localhost:3306` TCP connection block pannalam, **OR**
  2. Unga system-la MySQL 8 server port `3306`-la running illama irukalam / vera port-la run aagalam.
- **How to be sure:** Neenga unga own Windows PowerShell-la `cd backend; npm test` run panni paathingana idhu sandbox issue-aa illa MySQL server issue-aa nu 100% therinjidum.

---

## 8. Bugs, Security Problems & Missing Pieces (Priority Order)

### High Priority (Security & Bugs)
1. **Hardcoded Fallback `JWT_SECRET` (`backend/middleware/auth.js:4`):**
   - `const JWT_SECRET = process.env.JWT_SECRET || 'dev-mail2whatsapp-secret';`
   - `.env`-la `JWT_SECRET` miss aana, public-aa theriyura `'dev-mail2whatsapp-secret'` vechu yaar venalum fake JWT create pannalam. Startup-la `JWT_SECRET` illana error throw pannanum (at least non-test mode-la).
2. **`backend/middleware/auth.js` DB User Check Illa:**
   - Ippo `authenticate` JWT verify mattum pannudhu (`req.user = { id: payload.userId, email: payload.email }`). User DB-la irundhu delete aanalum token expire aagura varaikum valid-aa irukkum. Phase 3-la `userRepository.findById(payload.userId)` check add pannanum.
3. **`backend/middleware/auth.js` doesn't call `dotenv` directly:**
   - `backend/app.js` and `backend/server.js` load `dotenv`, aana `auth.js` standalone-aa import panna `process.env.JWT_SECRET` undefined aagalam.
4. **CORS `origin: '*'` + `credentials: true` conflict (`backend/app.js:15-16`):**
   - `CORS_ORIGIN` `.env`-la illana `corsOrigin = '*'` aagum. Browsers `Access-Control-Allow-Origin: *` kooda `credentials: true` allow pannadhu.
5. **Unprotected OAuth `state` default (`backend/services/gmailService.js:42`):**
   - `stateToken` pass pannalana `state = String(userId)` use pannudhu. Idhu unsafe — Phase 4-la `gmailController.js` HMAC-SHA256 signed `state` generate panni `/callback`-la verify pannanum (preventing CSRF / someone linking their Gmail to another user's ID).
6. **Database SQL Split & Identifier Safety (`backend/config/db.js:76-85`):**
   - `setupTestDatabase()` uses `schemaSql.split(/;\s*(?:\r?\n|$)/)`. Ippo work aagum, aana future SQL comments/strings-la `;` irundha break aagalam. Also `testDbName` `[a-zA-Z0-9_]+` regex validate panradhu safer.

### Medium Priority (Missing Pieces — Phases 3, 4, 5)
1. **All 4 Repositories Empty (`backend/repositories/*.js`):** `userRepository`, `preferenceRepository`, `notificationRepository`, `gmailTokenRepository` ellam `{}` stub-aa irukku. AES-256-GCM `refresh_token` encryption innum implement aagala.
2. **All 7 Controllers Return `501` (`backend/controllers/*.js`):** Auth, Preferences, Gmail OAuth, Email Check, Notifications, Dashboard, Webhook ellame `501` stub.
3. **`backend/services/emailProcessor.js` Incomplete:** `checkUserEmails()` throws Error; `pending`-first deduplication + spam skip + WhatsApp alert pipeline innum eludhala.
4. **Webhook Signature Verification Not Built (`backend/controllers/webhookController.js`):** `X-Hub-Signature-256` HMAC verification & `hub.verify_token` check innum illa (`app.js` already captures `req.rawBody` ready-aa vechirukku).
5. **`backend/API.md` Outdated:** `backend/API.md` innum pazhaya Phase 0 design-a (`/api/settings`, `/api/rules`, `placeholders/`) kaattudhu — Phase 5-la full-aa update pannanum.
6. **Live MySQL Tests Passing Illa & Phase 3–5 Tests Illa:** `phase2.test.js` live DB suite `ECONNREFUSED`-la nikudhu; auth, preferences, email flow, webhook tests innum eludhala.

### Low Priority (Minor Code Cleanup)
1. **Unused `asyncHandler` (`backend/middleware/errorHandler.js:10-12`):** Express 5 automatically catches rejected promises in async route handlers, so `asyncHandler` optional dhaan (current controllers don't even import it).
2. **`database/seed.sql` Not Automated in Tests/Scripts:** `seed.sql` manually run pannanum; `setupTestDatabase()` schema mattum load pannudhu.
3. **`GET /api/health` Doesn't Check MySQL (`backend/app.js:27-35`):** Future-la `db.ping()` status-um health response-la kaattalam.

---

## 9. Frontend & WhatsApp Integration-ku Indha Backend-la Irundhu Enna Venum?

### Frontend Teammates-ku Venum-na:
- **Working Auth APIs:** `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me` returning `{ success: true, data: { user, token } }` (never exposing `password_hash`).
- **Proper CORS:** `CORS_ORIGIN` matching frontend URL (e.g., `http://localhost:3000` or `http://localhost:5173`).
- **Preferences APIs:** `GET` & `PUT /api/preferences` accepting/returning arrays `preferredSenders`, `priorityKeywords`, `spamKeywords`.
- **Gmail Connect Flow:** `GET /api/gmail/connect-url` returning Google URL + `GET /api/gmail/callback` saving token and redirecting/responding clearly to frontend, plus `gmailConnected: boolean` info inside `/api/auth/me` or `/api/dashboard/summary`.
- **Dashboard & Logs:** `POST /api/emails/check`, `GET /api/notifications`, `GET /api/dashboard/summary` with clean `{ success, data }` JSON.
- **Updated `backend/API.md`:** Exact request/response examples matching the new endpoints.

### WhatsApp Integration Teammate-ku Venum-na:
- **`services/whatsappService.js` Contract Match:** Real API logic (Meta WhatsApp Cloud API / Twilio / etc.) inside `sendAlert(phone, email)` returning `{ success, waMessageId, error }`, using the fixed notification format (`From`, `Subject`, `Summary`) and never logging email bodies.
- **Webhook Endpoints (`routes/webhookRoutes.js` & `controllers/webhookController.js`):**
  - `GET /api/webhooks/whatsapp` to pass Meta's `hub.verify_token` challenge.
  - `POST /api/webhooks/whatsapp` using `req.rawBody` (`backend/app.js`) + `WHATSAPP_APP_SECRET` to verify `X-Hub-Signature-256`, and `notificationRepository` to update `status` (`delivered` / `read` / `failed`) using `wa_message_id` (`idx_wa_message_id`).

---

## 10. Project Guide Kekka Koodiya 5 Questions & Simple Answers

1. **Question: "Same email-a rendu thadava WhatsApp-ku anupama eppadi thaduppinga?"**
   - **Answer:** `database/schema.sql`-la `notifications` table-la `UNIQUE KEY uq_notifications_user_email (user_id, email_id)` potrukom. `services/emailProcessor.js` WhatsApp anupuradhuku **munnadiye** row-a `status = 'pending'` nu insert pannum. Same email thirumba vandha duplicate key error / `INSERT IGNORE` adha skip pannidum, so double alert pogadhu.
2. **Question: "Spam filter teammate code innum ready illana unga backend eppadi test pannuvinga?"**
   - **Answer:** `backend/services/`-la teammate modules (`gmailService.js`, `spamFilter.js`, `whatsappService.js`) ku exact function names & return shapes (`classify`, `fetchNewEmails`, `sendAlert`) vechu placeholder files potrukom. Teammate real code podumbodhu indha function signatures mattum same-aa vecha podhum, `emailProcessor.js` change panna theva illa.
3. **Question: "Gmail `refresh_token`-a database-la plain text-aa save pannalama? Security problem illaya?"**
   - **Answer:** Plain text-aa save panna database leak aana attacker-ku user Gmail access kidaichidum. Adhanala `gmail_tokens.refresh_token` column-la `backend/repositories/gmailTokenRepository.js` moolama AES-256-GCM encryption (`TOKEN_ENCRYPTION_KEY` from `.env`) panni encrypted-aa save pannuvom, apram tokens-a console-la log panna maatom.
4. **Question: "Automated tests run pannumbodhu real user data delete aagama eppadi pathuppinga?"**
   - **Answer:** `backend/config/db.js`-la `NODE_ENV === 'test'` irundha automatic-aa `DB_NAME` (`mail2whatsapp`) badhila separate `TEST_DB_NAME` (`mail2whatsapp_test`) use aagum. Rendu DB name-um same-aa irundha `getDatabaseName()` error throw panni stop pannidum, `setupTestDatabase()` non-test mode-la run aagadhu.
5. **Question: "WhatsApp webhook endpoint public-aa irukkume — yaar venalum fake delivery status anuppa mudiyadha?"**
   - **Answer:** Mudiyadhu. `backend/app.js` raw request bytes-a `req.rawBody`-la capture pannudhu. `POST /api/webhooks/whatsapp` (`webhookController.js`) request-oda `X-Hub-Signature-256` header-a `WHATSAPP_APP_SECRET` vechu HMAC-SHA256 verify pannitu dhaan `notifications.status`-a `delivered` or `read` nu update pannum.
