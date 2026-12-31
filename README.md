<div align="center">

<img src="https://launch-bangladesh.vercel.app/api/img?name=home" alt="Launch Bangladesh — Your Journey. Our Rivers. Live Connected." width="100%"/>

# 🚢 Launch Bangladesh

### Your Journey. Our Rivers. Live Connected.
### আপনার যাত্রা। আমাদের নদী। সবসময় সংযুক্ত।

**Verified river launch schedules, cabins and ticket booking for Bangladesh —
no demo data, ever. Every launch, schedule and fare is published by a company
the Super Admin approved, and verified before it can sell a single ticket.**

[![Live Demo](https://img.shields.io/badge/🌐_Live_Demo-launch--bangladesh.vercel.app-0b5a8f?style=for-the-badge)](https://launch-bangladesh.vercel.app)

[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Vite](https://img.shields.io/badge/Vite-6-646CFF?logo=vite&logoColor=white)](https://vite.dev)
[![Supabase](https://img.shields.io/badge/Supabase-Auth%20%2B%20Postgres%20%2B%20RLS-3ECF8E?logo=supabase&logoColor=white)](https://supabase.com)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-38BDF8?logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![Vercel](https://img.shields.io/badge/Deploy-Vercel-000?logo=vercel&logoColor=white)](https://vercel.com)

</div>

---

## 📖 পরিচিতি · About

Launch Bangladesh connects passengers with verified launch companies on
Bangladesh's rivers — Dhaka (Sadarghat), Barishal, Bhola, Patuakhali, Chandpur,
Hatiya and beyond. The interface is fully **English or fully Bangla** (never
mixed), and company-entered names, terminals, route boards and fares are always
shown exactly as the company wrote them.

## 🖼️ Screenshots

Guest view with honest empty states — no personal data, no invented launches.
As soon as a verified company publishes, its real routes, schedules and fares
appear here.

| Today's Schedule | Featured Launches |
|---|---|
| ![Today's Schedule](https://launch-bangladesh.vercel.app/api/img?name=schedule) | ![Featured Launches](https://launch-bangladesh.vercel.app/api/img?name=featured) |

| FAQ | Mobile |
|---|---|
| ![FAQ](https://launch-bangladesh.vercel.app/api/img?name=faq) | <img src="https://launch-bangladesh.vercel.app/api/img?name=mobile" alt="Launch Bangladesh mobile view" width="300"/> |

<div align="center"><i>মোবাইলেও সম্পূর্ণ responsive — designed for phones first, not just shrunk.</i></div>

## ✨ Features

### 🧭 For passengers
- Search launches by departure/destination ghat (including up to **9 intermediate
  ghats** — board and alight at any two stops in sailing order), date and
  passenger count
- **Today's Schedule** on Asia/Dhaka time — departed launches drop off, company
  delay updates keep a launch listed until its revised time
- Pick your exact place: **deck ticket, bus-type seat (A1, B5…), sofa zone
  (S1, S2…), or a specific cabin room** — single / double / family / VIP, each
  split into four sections (balcony + attached washroom / washroom only /
  balcony only / neither), each with its own AC and Non-AC fare
- Pay **online** to the company's own bKash / Nagad / Rocket number (each number
  shows which methods it accepts) or bank account, then submit the Transaction
  ID — or choose **cash on delivery** and pay cash at the ghat/launch
- Downloadable **QR e-ticket (PDF / PNG)** issued immediately as *Pending*; once
  the owning company approves, scanning the QR shows only **“Verified”** —
  never any passenger information
- Reviews and complaints (অভিযোগ) per launch, favorite routes, in-app
  notifications, and email-only help

### 🏢 For launch companies
- Register with email + password, then wait for **Super Admin approval** —
  nothing can be published before that
- Full launch inventory: capacity, deck count, bus seats, sofa zone, cabin
  floors/room numbers/fares per section, facilities checklist, real photo
  uploads (launch + each cabin type), contact mobile/email shown on the ticket
- Own payment setup per launch: mobile number(s) ticked for bKash/Nagad/Rocket,
  optional bank details, cash-on-delivery switch
- Ticket approval queue (only your launches' tickets reach you), delay updates,
  and today/month ticket, passenger and income statistics by category and launch
- Passenger reviews/complaints for your launches — **name only, never the
  passenger's mobile number**

### 🛡️ For the Super Admin
- Exactly one admin account; nobody can self-select the role (no role dropdown)
- Approve/reject company registrations, verify/suspend/delete launches,
  rank **Featured Launches**, oversee ticket decisions
- All reviews/complaints with passenger name + mobile, audit log, notifications

## 🔐 Security

- **No demo data.** Empty sections stay empty until a verified company
  publishes — schedules and fares are never invented.
- **No fake payment success.** A ticket is *Pending* until the owning company
  verifies the Transaction ID or receives the cash.
- **No live GPS claims.** Times are published and updated manually by companies.
- Supabase Auth + PostgreSQL **Row Level Security** on every table; role and
  approval status live server-side in the profile row, never trusted from the
  frontend. Guard triggers stop a company activating/feature-ranking its own
  launch or deciding another company's ticket.
- Double-booking a seat, sofa, cabin room or reusing a Transaction ID is
  blocked by **unique indexes in the database**.
- QR verification, seat availability and public/company reviews run through
  security-definer RPCs that return **no personal data**.
- **Ticket fare, seat/room validity, capacity, payment destination and route
  segment are re-derived in the database**, not trusted from the browser;
  ticket references/codes are generated server-side. A company cannot
  self-approve its own registration.
- Launch contact mobile/email and the owner account email are hidden by
  **column privileges** — passengers see the contact only on their own ticket.
- Notifications and audit entries are generated by database triggers from
  real events — direct inserts are revoked, so they cannot be forged.
- Bookings and reviews are rate limited; reviews require login; photo uploads
  are signature-checked (JPG/PNG/WebP, 5 MB) and photo URLs must point at the
  project's own storage bucket.
- The frontend uses only the Supabase **publishable (anon) key** from
  environment variables. There is **no service-role/secret key anywhere** in
  this repository, and `.env` is gitignored.

## 🛠️ Tech Stack

| Layer | Choice |
| --- | --- |
| Frontend | React 19 + TypeScript + Vite 6 |
| Styling | Tailwind CSS 4, Plus Jakarta Sans + Hind Siliguri |
| Data fetching | TanStack Query |
| Backend | Supabase — Auth, PostgreSQL + RLS, Storage (launch photos) |
| Icons / QR | Lucide, react-qr-code |
| Hosting | Vercel (GitHub push → auto-deploy) |

The animated river-journey hero (এমভি সাজিদ, ঢাকা–ভোলা–ঢাকা) and every other
scene are hand-built SVG/CSS in `src/illustrations.tsx` — no stock imagery, no
AI-generated launch photos. Real company-uploaded photos are primary inside a
launch; animation is only the card/hero thumbnail.

## 🏗️ Architecture

```
Browser (React SPA, Vercel)
   │
   ├── Supabase Auth ────────── email + password; one fixed Super Admin email
   ├── Supabase PostgreSQL ──── lb_* tables + profiles
   │                            RLS on every table + guard triggers:
   │                            fare/seat/room/payment re-derived in the DB,
   │                            notifications + audit generated by triggers
   ├── Supabase Storage ─────── launch-photos bucket (public read,
   │                            company-own-folder write, 5 MB JPG/PNG/WebP)
   │
   └── Vercel serverless /api/img ── README screenshots only
```

## 🚀 Local Setup

```bash
git clone https://github.com/sajid242cyber/launch-bangladesh.git
cd launch-bangladesh
npm install
cp .env.example .env   # fill in your own Supabase values
npm run dev
```

## 🔑 Environment Variables

| Variable | Where | Notes |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | `.env` / Vercel | Your Supabase project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | `.env` / Vercel | Publishable (anon) key only — **never** the service-role/secret key |

## 🗄️ Supabase Setup (once)

1. Create a Supabase project.
2. **Authentication → Sign In / Providers → User Signups:** turn **Confirm
   email** off (so passengers and companies can register without an email
   confirmation step).
3. Open the **SQL Editor**, paste all of [`supabase/setup.sql`](supabase/setup.sql)
   and run it. It creates the profiles/roles system, every `lb_*` table, RLS
   policies, guard triggers, privacy RPCs and the `launch-photos` storage
   bucket (public read, company-own-folder write, 5 MB JPG/PNG/WebP limit).
   The file is idempotent — safe to re-run. (An existing database can
   instead run just
   [`supabase/security-hardening-2027-01-01.sql`](supabase/security-hardening-2027-01-01.sql).)
4. Register in the app with the Super Admin email as a **Passenger** — the
   system recognises that one email and opens the Super Admin dashboard.
   Companies register as **Launch company** and stay pending until approved.
5. **Authentication → URL Configuration:** set the Site URL to your deployed
   domain (e.g. `https://launch-bangladesh.vercel.app`).

## ▲ Vercel Deploy

1. Import this repository into Vercel (framework preset: **Vite**).
2. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` as environment
   variables.
3. Deploy. `vercel.json` already carries the SPA rewrite and security headers
   (CSP, `X-Frame-Options`, `nosniff`, Referrer-Policy, Permissions-Policy).
4. Set the Supabase Site URL as in step 5 above.

No other serverless functions are needed: the browser talks to Supabase
directly and RLS + RPCs + triggers enforce every rule in the database.

## 📁 Project structure

```
├── index.html              # fonts, meta, favicon
├── api/
│   └── img.ts              # README screenshots (guest/empty states)
├── src/
│   ├── App.tsx             # the whole product UI (passenger/company/admin)
│   ├── api.ts              # data layer: Supabase tables + RPCs, booking rules
│   ├── supabase.ts         # Supabase client + Auth (roles, approval status)
│   ├── data.ts             # ports, inventory/payment shapes, FAQ (EN + BN)
│   ├── illustrations.tsx   # animated SVG river scenes (hero journey etc.)
│   ├── theme.css           # design tokens + animation system
│   └── main.tsx            # entry point
├── supabase/
│   ├── setup.sql           # one-shot database setup (tables, RLS, RPCs)
│   └── security-hardening-2027-01-01.sql
├── docs/screenshots/       # guest/empty-state screenshots (no personal data)
├── .env.example            # variable names only — never real keys
└── vercel.json             # SPA rewrite + security headers
```

## 📬 Contact

Help / Call Center is email-only: **sajid242-15-137@diu.edu.bd** ·
Location: সদরঘাট, ঢাকা, বাংলাদেশ (Sadarghat, Dhaka, Bangladesh)

## 👤 Author

<div align="center">

### Adib Mahamud Sajid

**CSE, Daffodil International University**

[![GitHub](https://img.shields.io/badge/GitHub-sajid242cyber-181717?logo=github)](https://github.com/sajid242cyber)

</div>

## 📄 License

© 2027 Adib Mahamud Sajid. **All rights reserved.** অনুমতি ছাড়া এই code
ব্যবহার, অনুলিপি বা বিতরণ করা যাবে না।

---

<div align="center">

**এই অ্যাপটি তৈরি করেছেন আদিব মাহমুদ সাজিদ**
<br>
Created by **Adib Mahamud Sajid**

<i>Your Journey. Our Rivers. Live Connected.</i> 🚢

</div>
