# mail2whatsapp
# 📬 Mail2WhatsApp

> **Your Important Emails, Delivered Instantly to WhatsApp** 🚀

**Mail2WhatsApp** is a full-stack automation system that securely monitors your Gmail inbox via **OAuth 2.0 (read-only)**, filters out spam and newsletters, summarizes urgent messages using **Gemini AI**, and delivers real-time priority alerts straight to **WhatsApp** — with role-based team routing, quiet hours, and a clean React dashboard.

---

## ✨ Key Features

- 🔐 **Secure Gmail OAuth 2.0 (`gmail.readonly`)** — No password stored; refresh tokens are encrypted using **AES-256-GCM** before saving to MySQL.
- 🛡️ **Smart Spam Filtering & Auto-Alert** — Automatically blocks spam, `noreply`, and newsletters while ensuring genuine personal & `HIGH` urgency emails are never missed.
- 🔄 **Catch-Up Polling ("Resume Where You Left Off")** — Tracks `last_checked_at` with a 2-minute safety overlap so restarting the backend catches up on missed emails without duplicates.
- 📱 **Dual WhatsApp Delivery**
  - **Primary:** Personal WhatsApp via **Baileys** (QR Code or 8-digit Pairing Code)
  - **Fallback:** **Twilio Sandbox** template mode
- 🤖 **Gemini AI Summaries & Urgency Scoring** — Generates short 1–2 line summaries and tags alerts as `HIGH`, `MEDIUM`, or `LOW` (with rule-based fallback).
- 👥 **Role-Based Routing & Quiet Hours** — Route emails to roles (`Admin`, `HR`, `Manager`, `Finance`) and hold `LOW`/`MEDIUM` alerts during quiet hours.
- 📊 **Interactive Dashboard & Analytics** — Real-time KPIs, Message-Preview Drawer (`3EB...` vs `MM...` Message ID), donut chart breakdown, CSV/PDF export, and **Light / Dark Mode**.

---

## 🛠️ Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React, TypeScript, Vite, Tailwind CSS |
| **Backend** | Node.js, Express.js |
| **Database** | MySQL 8 |
| **Auth & Security** | Google OAuth 2.0 (`gmail.readonly`), JWT, bcrypt, AES-256-GCM |
| **Messaging** | Baileys (`@whiskeysockets/baileys`), Twilio Sandbox |
| **AI** | Google Gemini AI |

---

## 📁 Project Structure

```text
Mail2WhatsApp/
├── backend/          # Express API, Gmail poller, spam filter, Baileys & Twilio, tests
├── frontend/         # React + TypeScript + Vite dashboard
├── database/         # MySQL schema.sql (tables & migrations)
└── README.md
🚀 How to Run Locally
1️⃣ Prerequisites
Node.js (v18+)

MySQL 8 running locally

Google Cloud Console OAuth 2.0 Client (gmail.readonly enabled)

(Optional) Gemini API Key & Twilio Sandbox credentials

2️⃣ Clone the Repository
Bash
git clone [https://github.com/surexxh-18/mail2whatsapp.git](https://github.com/surexxh-18/mail2whatsapp.git)
cd mail2whatsapp
3️⃣ Setup Database
Create a MySQL database and run the schema file:

SQL
CREATE DATABASE mail2whatsapp;
Import database/schema.sql into the mail2whatsapp database.

4️⃣ Setup Backend
Bash
cd backend
npm install
Copy .env.example to .env and fill in your credentials (DB_*, JWT_SECRET, TOKEN_ENCRYPTION_KEY, GMAIL_*, GEMINI_API_KEY, etc.), then start the server:

Bash
npm start
Backend runs on http://localhost:5000 (health check: /api/health).

5️⃣ Setup Frontend
Open a new terminal:

Bash
cd frontend
npm install
Set VITE_API_URL=http://localhost:5000/api in frontend/.env, then run:

Bash
npm run dev
Frontend runs on http://localhost:5173.

🧪 Running Tests
Run the backend unit test suite (mocked Gmail, AI, WhatsApp & Telegram):

Bash
cd backend
MOCK_AI=true MOCK_GMAIL=true MOCK_MODE=true MOCK_TELEGRAM=true npm test
✅ 108 / 108 tests passed (46 suites, 0 failed)

🔮 Future Enhancements
💬 Rocket.Chat Incoming Webhooks for 50+ employee team channels (#hr, #manager, #finance) with full privacy and no QR expiry

🌅 Scheduled Morning Digest for held LOW / MEDIUM priority emails

☁️ Cloud Deployment with automated backups and monitoring


