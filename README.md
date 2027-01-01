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

