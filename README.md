<div align="center">

# 🚢 Launch Bangladesh

### Your Journey. Our Rivers. Live Connected.

**Verified river launch schedules, cabins and ticket booking for Bangladesh —
no demo data, ever. Every launch, schedule and fare is published by a company
the Super Admin approved, and verified before it can sell a single ticket.**

[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Vite](https://img.shields.io/badge/Vite-6-646CFF?logo=vite&logoColor=white)](https://vite.dev)
[![Supabase](https://img.shields.io/badge/Supabase-Auth%20%2B%20Postgres%20%2B%20RLS-3ECF8E?logo=supabase&logoColor=white)](https://supabase.com)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-38BDF8?logo=tailwindcss&logoColor=white)](https://tailwindcss.com)

**🌐 Live demo:** _coming soon — Vercel deployment is the next step._

</div>

---

## ✨ What it does

Launch Bangladesh connects passengers with verified launch companies on
Bangladesh's rivers — Dhaka (Sadarghat), Barishal, Bhola, Patuakhali, Chandpur,
Hatiya and beyond. The interface is fully **English or fully Bangla** (never
mixed), and company-entered names, terminals, route boards and fares are always
shown exactly as the company wrote them.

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

## 🔐 Security & honesty rules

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
- The frontend uses only the Supabase **publishable (anon) key** from
  environment variables. There is **no service-role/secret key anywhere** in
  this repository, and `.env` is gitignored.

## 🧱 Tech stack

| Layer | Choice |
| --- | --- |
| Frontend | React 19 + TypeScript + Vite 6 |
| Styling | Tailwind CSS 4, Plus Jakarta Sans + Hind Siliguri |
| Data fetching | TanStack Query |
| Backend | Supabase — Auth, PostgreSQL + RLS, Storage (launch photos) |
| Icons / QR | Lucide, react-qr-code |
| Hosting | Vercel (next step) |

The animated river-journey hero (এমভি সাজিদ, ঢাকা–ভোলা–ঢাকা) and every other
scene are hand-built SVG/CSS in `src/illustrations.tsx` — no stock imagery, no
AI-generated launch photos. Real company-uploaded photos are primary inside a
launch; animation is only the card/hero thumbnail.

## 🚀 Run locally

```bash
npm install
cp .env.example .env   # fill in your Supabase URL + publishable key
npm run dev
```

### Environment variables

| Variable | Where | Notes |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | `.env` / Vercel | Your Supabase project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | `.env` / Vercel | Publishable (anon) key only — **never** the service-role/secret key |

### Supabase setup (once)

1. Create a Supabase project.
2. **Authentication → Sign In / Providers → User Signups:** turn **Confirm
   email** off (so passengers and companies can register without an email
   confirmation step).
3. Open the **SQL Editor**, paste all of [`supabase/setup.sql`](supabase/setup.sql)
   and run it. It creates the profiles/roles system, every `lb_*` table, RLS
   policies, guard triggers, privacy RPCs and the `launch-photos` storage
   bucket (public read, company-own-folder write, 5 MB JPG/PNG/WebP limit).
4. Register in the app with the Super Admin email as a **Passenger** — the
   system recognises that one email and opens the Super Admin dashboard.
   Companies register as **Launch company** and stay pending until approved.

## ☁️ Deploy on Vercel

1. Import this repository into Vercel (framework preset: **Vite**).
2. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` as environment
   variables.
3. Deploy. `vercel.json` already carries the SPA rewrite and security headers
   (CSP, `X-Frame-Options`, `nosniff`, Referrer-Policy, Permissions-Policy).
4. In Supabase **Authentication → URL Configuration**, set the Site URL to the
   deployed domain.

No serverless functions are needed: the browser talks to Supabase directly and
RLS + RPCs enforce every rule that used to need a server proxy.

## 📁 Project structure

```
├── index.html              # fonts, meta, favicon
├── src/
│   ├── App.tsx             # the whole product UI (passenger/company/admin)
│   ├── api.ts              # data layer: Supabase tables + RPCs, booking rules
│   ├── supabase.ts         # Supabase client + Auth (roles, approval status)
│   ├── data.ts             # ports, inventory/payment shapes, FAQ (EN + BN)
│   ├── illustrations.tsx   # animated SVG river scenes (hero journey etc.)
│   ├── theme.css           # design tokens + animation system
│   └── main.tsx            # entry point
├── supabase/
│   └── setup.sql           # one-shot database setup (tables, RLS, RPCs)
├── docs/screenshots/       # guest/empty-state screenshots (no personal data)
├── .env.example            # variable names only — never real keys
└── vercel.json             # SPA rewrite + security headers
```

## 📬 Contact

Help / Call Center is email-only: **sajid242-15-137@diu.edu.bd** ·
Location: সদরঘাট, ঢাকা, বাংলাদেশ (Sadarghat, Dhaka, Bangladesh)

---

<div align="center">

**এই অ্যাপটি তৈরি করেছেন আদিব মাহমুদ সাজিদ**
<br>
Created by **Adib Mahamud Sajid**

</div>
