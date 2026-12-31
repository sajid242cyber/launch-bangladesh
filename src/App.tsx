import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SafeAreaTopScrim, fileToBase64 } from "./shims";
import QRCode from "react-qr-code";
import {
  Anchor, ArrowRight, ArrowLeftRight, Armchair, Bath, Bell, BedDouble, BedSingle,
  Camera, CheckCircle2, ChevronDown, Clock, Compass, Crown, DoorOpen, Heart,
  LayoutDashboard, LogIn, MapPin, Menu, Phone, Plus, Search, ShieldCheck, Ship,
  Snowflake, Sofa, Star, Ticket, User, Users, Wind, X, Building2, ClipboardList, ScrollText, Download, ScanLine, BadgeCheck, Mail, MessageSquareWarning, LogOut,
  Trash2, MapPinned, ArrowUp, ArrowDown, Armchair as SeatIcon,
  Banknote, Landmark, Wallet
} from "lucide-react";
import { api, type ApiResponse } from "./api";
import {
  CABIN_VARIANTS, FACILITY_BN, FACILITY_EN, FACILITY_OPTIONS, FAQS, FAQS_BN,
  PAYMENT_METHODS, PHOTO_KINDS, PORTS, PORT_BN,
  allCabinRooms, cabinGroupRoomCount, categoriesFromInventory, emptyInventory,
  emptyPayment, hasBankPayment, hasOnlinePayment, haversineKm,
  normalizeInventory, parseRoomRanges, portByName,
  seatLabelsFor, sofaLabelsFor, type Cabin, type CabinGroup, type CabinVariant,
  type CabinVariantKey, type Inventory, type Launch, type LaunchPayment,
  type LaunchStop, type PaymentMethodKey, type PhotoKind,
} from "./data";
import { DestinationArt, HeroScene, LogoMark, SceneArt, setIllustrationLang, type SceneVariant } from "./illustrations";
import {
  AuthError, currentAccessToken, decideCompanyProfile, listCompanyProfiles,
  refreshUser, requestPasswordReset, restoreUser, signIn, signOut, signUp,
  type AuthUser, type CompanyProfile,
} from "./supabase";

/** Access token for server actions; the server verifies role from it. */
const tok = () => {
  const t = currentAccessToken();
  return t ? { authToken: t } : {};
};

import { FIELDS } from "./fields";

type State = ApiResponse<typeof api, "getState">;
type Booking = State["bookings"][number];
type Role = "passenger" | "company" | "admin";
type View =
  | "home" | "explore" | "detail" | "routes" | "schedules"
  | "about" | "booking" | "dashboard" | "verify";

const SCENE_VARIANTS: SceneVariant[] = ["hero", "terminal", "boat", "cabin"];

const STR = {
  en: {
    home: "Home", explore: "Explore Launches", routes: "Routes",
    schedules: "Schedules", about: "About", login: "Login", register: "Register",
    dashboard: "Dashboard", search: "Search Launches", from: "Departure terminal", to: "Destination terminal",
    date: "Journey date", passengers: "Passengers",
  },
  bn: {
    home: "হোম", explore: "লঞ্চ খুঁজুন", routes: "রুটসমূহ",
    schedules: "সময়সূচি", about: "আমাদের সম্পর্কে", login: "লগইন", register: "নিবন্ধন",
    dashboard: "ড্যাশবোর্ড", search: "লঞ্চ খুঁজুন", from: "ছাড়ার ঘাট", to: "গন্তব্যের ঘাট",
    date: "যাত্রার তারিখ", passengers: "যাত্রী সংখ্যা",
  },
} as const;
type Lang = keyof typeof STR;

/**
 * Interface language: the whole UI is fully English or fully Bangla —
 * never mixed. `tr(en, bn)` picks the current language; App sets
 * CURRENT_LANG before rendering children, and a language switch re-renders
 * the whole tree. Proper nouns and company-entered text (launch name,
 * terminals, route board, description) always stay exactly as written.
 */
let CURRENT_LANG: Lang = "en";
const tr = (en: string, bn: string): string => (CURRENT_LANG === "bn" ? bn : en);
const isBn = () => CURRENT_LANG === "bn";
const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
const bnDigits = (v: string | number): string =>
  isBn() ? String(v).replace(/[0-9]/g, (d) => BN_DIGITS[Number(d)] as string) : String(v);
const num = (n: number): string => bnDigits(n.toLocaleString(isBn() ? "bn-BD" : "en-IN"));
/** "20:30" in the interface language (Bengali digits in Bangla mode). */
const fmtTime = (t: string): string => (t ? bnDigits(t) : t);
/** Known port names in the interface language; free-text company terminals
 *  are returned verbatim. */
const portLabel = (name: string): string =>
  isBn() ? (PORT_BN[name]?.name ?? name) : name;
const terminalLabel = (name: string): string =>
  isBn() ? (PORT_BN[name]?.terminal ?? portByName(name).terminal) : portByName(name).terminal;
const riverLabel = (name: string): string =>
  isBn() ? (PORT_BN[name]?.river ?? portByName(name).river) : portByName(name).river;
/** Company display name: a proper noun, shown exactly as written. */
const companyLabel = (name: string): string => name;
const facilityLabel = (f: string): string =>
  isBn() ? (FACILITY_BN[f] ?? f) : (FACILITY_EN[f] ?? f);
const BASE_CATEGORY_BN: Record<string, string> = {
  "Deck Ticket": "ডেক টিকিট",
  "Bus Seat (Chair)": "বাস সিট (চেয়ার)",
  "Sofa Zone": "সোফা জোন",
  "Single Cabin": "সিঙ্গেল কেবিন",
  "Double Cabin": "ডাবল কেবিন",
  "Family Cabin": "ফ্যামিলি কেবিন",
  "VIP Cabin": "ভিআইপি কেবিন",
  "AC Cabin": "এসি কেবিন",
  "Non-AC Cabin": "নন-এসি কেবিন",
  "Deck Seat": "ডেক টিকিট",
};
const baseCategoryLabel = (base: string): string =>
  isBn() ? (BASE_CATEGORY_BN[base] ?? base) : base;
/** Stored category labels stay canonical English (server); display follows
 *  the interface language. */
function categoryLabel(category: string): string {
  if (!isBn()) return category;
  const [base, rest] = category.split(" · ");
  let out = baseCategoryLabel(base ?? category);
  if (rest) {
    const variant = CABIN_VARIANTS.find((v) => rest.startsWith(v.label));
    const ac = rest.includes("(Non-AC)") ? " (নন-এসি)" : rest.includes("(AC)") ? " (এসি)" : "";
    out += ` · ${variant ? variant.labelBn : rest.replace(/ \((Non-)?AC\)$/, "")}${ac}`;
  }
  return out;
}
const variantLabelOf = (key?: CabinVariantKey, fallback = ""): string => {
  const v = CABIN_VARIANTS.find((x) => x.key === key);
  if (!v) return fallback;
  return isBn() ? v.labelBn : v.label;
};
const launchStatusLabel = (status: string): string => {
  switch (status) {
    case "active": return tr("Verified · selling tickets", "যাচাই সম্পন্ন · টিকিট বিক্রি হচ্ছে");
    case "suspended": return tr("Suspended", "স্থগিত");
    case "pending_verification": return tr("Pending verification", "যাচাই বাকি");
    case "approved": return tr("Approved", "অনুমোদিত");
    case "rejected": return tr("Rejected", "প্রত্যাখ্যাত");
    case "pending": return tr("Pending", "অপেক্ষমাণ");
    default: return status.replace(/_/g, " ");
  }
};
/** Server error messages are English; show them in the interface language. */
function translateError(msg: string): string {
  if (!isBn()) return msg;
  const rules: [RegExp, string][] = [
    [/This action is restricted to the platform owner.*/, "এই কাজটি শুধু প্ল্যাটফর্মের মালিকের জন্য সংরক্ষিত।"],
    [/Your company registration is still pending.*/, "আপনার কোম্পানির নিবন্ধন এখনো সুপার অ্যাডমিনের অনুমোদনের অপেক্ষায়। অনুমোদনের পরই লঞ্চ, সময়সূচি ও ভাড়া প্রকাশ করতে পারবেন।"],
    [/Departure terminal and destination must differ\./, "ছাড়ার ঘাট ও গন্তব্যের ঘাট আলাদা হতে হবে।"],
    [/at most 9 intermediate ghats/, "সর্বোচ্চ ৯টি মাঝের ঘাট দেওয়া যাবে।"],
    [/is listed more than once/, "মাঝের ঘাটটি একাধিকবার দেওয়া হয়েছে।"],
    [/already the departure or destination/, "এটি ইতিমধ্যে ছাড়ার বা গন্তব্যের ঘাট — মাঝের ঘাট হলো মাঝখানের থামাগুলো।"],
    [/Add at least one sellable category.*/, "ভাড়াসহ অন্তত একটি বিক্রিযোগ্য শ্রেণি যোগ করুন — ডেক টিকিট, বাস সিট অথবা কেবিন (রুম নম্বর ও ভাড়া)।"],
    [/is listed more than once \(AC\/Non-AC.*/, "রুমটি একাধিক জায়গায় আছে (এসি/নন-এসি বা ওয়াশরুম/বারান্দা অংশে)। প্রতিটি রুম শুধু একটি অংশেই রাখুন।"],
    [/This launch is not available for booking.*/, "এই লঞ্চে এখন বুকিং করা যাচ্ছে না। হয়তো যাচাই বাকি আছে বা স্থগিত করা হয়েছে।"],
    [/is not offered on/, "এই লঞ্চে এই শ্রেণিটি নেই। অন্য শ্রেণি বেছে নিন।"],
    [/passenger place\(s\) left/, "এই তারিখে এই লঞ্চে যাত্রীর জায়গা প্রায় শেষ।"],
    [/Select exactly/, "যাত্রী সংখ্যার সমান সিট/সোফা বেছে নিন।"],
    [/does not exist on/, "এই সিট/সোফাটি এই লঞ্চে নেই।"],
    [/was just booked by another passenger/, "এটি এইমাত্র অন্য যাত্রী বুক করেছেন। অনুগ্রহ করে অন্য একটি বেছে নিন।"],
    [/Select a specific .* room/, "নির্দিষ্ট রুম নম্বর বেছে নিন।"],
    [/sleeps \d+\. Reduce passengers/, "এই কেবিনে এতজন থাকা যাবে না — যাত্রী কমান বা বড় কেবিন বেছে নিন।"],
    [/deck ticket\(s\) left/, "এই তারিখে ডেক টিকিট প্রায় শেষ।"],
    [/A confirmed booking already exists.*/, "এই লঞ্চ, তারিখ, কেবিন ও মোবাইল নম্বরে ইতিমধ্যে একটি বুকিং আছে। আগে সেটি বাতিল করুন বা অন্য কেবিন বেছে নিন।"],
    [/This Transaction ID has already been used.*/, "এই ট্রানজেকশন আইডি ইতিমধ্যে অন্য টিকিটে ব্যবহার হয়েছে। পেমেন্টের প্রমাণ দেখে আবার চেষ্টা করুন।"],
    [/Booking not found\./, "বুকিং পাওয়া যায়নি।"],
    [/This ticket belongs to another company.*/, "এই টিকিটটি অন্য কোম্পানির — শুধু ওই কোম্পানি বা সুপার অ্যাডমিন এটি যাচাই করতে পারবে।"],
    [/This ticket was already decided.*/, "এই টিকিটের সিদ্ধান্ত ইতিমধ্যে হয়ে গেছে।"],
    [/Launch not found\./, "লঞ্চ পাওয়া যায়নি।"],
    [/This launch belongs to another company.*/, "এই লঞ্চটি অন্য কোম্পানির।"],
    [/Only a Super Admin can verify and activate.*/, "শুধু সুপার অ্যাডমিন লঞ্চ যাচাই করে চালু করতে পারে।"],
    [/A company registration is already approved.*/, "এই অ্যাকাউন্টে ইতিমধ্যে একটি কোম্পানি অনুমোদিত আছে — নতুন আবেদনের দরকার নেই।"],
    [/already pending Super Admin approval/, "একটি কোম্পানির নিবন্ধন ইতিমধ্যে অনুমোদনের অপেক্ষায় আছে। সিদ্ধান্ত না হওয়া পর্যন্ত অপেক্ষা করুন।"],
    [/That launch is not currently active.*/, "ওই লঞ্চটি এখন সক্রিয় নয়। সক্রিয় তালিকা থেকে লঞ্চ বেছে নিন।"],
    [/Choose a launch from the active/, "আগে সক্রিয় লঞ্চের তালিকা থেকে লঞ্চ বেছে নিন।"],
    [/Give the launch a star rating.*/, "রিভিউয়ের জন্য তারকা রেটিং দিন (১–৫)।"],
    [/Photo is too large.*/, "ছবিটি অনেক বড় — ৫ মেগাবাইটের কম ছবি দিন।"],
    [/This launch sails/, "এই লঞ্চের যাত্রাপথে আপনার বেছে নেওয়া ঘাট দুটি এই ক্রমে নেই। গন্তব্যের আগের ঘাট থেকে উঠুন।"],
    [/Review not found\./, "রিভিউ পাওয়া যায়নি।"],
    [/This review is about another company.*/, "এই রিভিউটি অন্য কোম্পানির লঞ্চ নিয়ে — শুধু ওই কোম্পানি বা সুপার অ্যাডমিন এটি মুছতে পারবে।"],
    [/only that company or the Super Admin can delete it/, "শুধু ওই কোম্পানি বা সুপার অ্যাডমিন এটি মুছতে পারবে।"],
    [/Enter the launch contact mobile.*/, "লঞ্চের যোগাযোগের মোবাইল নম্বর দিন (১১ সংখ্যা, ০১ দিয়ে শুরু)।"],
    [/Enter the launch contact email.*/, "লঞ্চের যোগাযোগের ইমেইল ঠিকানা দিন।"],
    [/Enter the 8–20 character Transaction ID.*/, "বিকাশ/নগদের প্রমাণ থেকে ৮–২০ অক্ষরের ট্রানজেকশন আইডি দিন।"],
    [/Enter the 11-digit mobile number you paid from\./, "যে নম্বর থেকে টাকা পাঠিয়েছেন সেই ১১ সংখ্যার মোবাইল নম্বর দিন।"],
    [/Enter your name\./, "আপনার নাম লিখুন।"],
    [/Enter your 11-digit mobile number.*/, "আপনার ১১ সংখ্যার মোবাইল নম্বর দিন — শুধু অ্যাডমিন এটি দেখতে পাবে।"],
    [/has not switched on cash on delivery.*/, "এই লঞ্চে ক্যাশ অন ডেলিভারি চালু নেই। অনুগ্রহ করে অনলাইনে টাকা দিন।"],
    [/has not given bank payment details.*/, "এই লঞ্চের জন্য ব্যাংক পেমেন্টের তথ্য দেওয়া হয়নি। অন্য পেমেন্ট মাধ্যম বেছে নিন।"],
    [/Pay to the .* number shown at checkout.*/, "চেকআউটে দেখানো নম্বরেই টাকা পাঠান, তারপর ট্রানজেকশন আইডি জমা দিন।"],
    [/Tick at least one of bKash.*/, "পেমেন্ট নম্বরটিতে বিকাশ / নগদ / রকেটের অন্তত একটিতে টিক দিন, অথবা নম্বরটি সরিয়ে ফেলুন।"],
    [/For bank payment, give the bank name.*/, "ব্যাংক পেমেন্টের জন্য ব্যাংকের নাম, অ্যাকাউন্টের নাম ও অ্যাকাউন্ট নম্বর দিন (শাখা ঐচ্ছিক) — অথবা ব্যাংকের ঘরগুলো খালি করুন।"],
    [/Give passengers a way to pay.*/, "যাত্রীদের টাকা দেওয়ার উপায় দিন: পেমেন্ট মোবাইল নম্বর (বিকাশ / নগদ / রকেট টিকসহ) বা ব্যাংকের তথ্য যোগ করুন, অথবা ক্যাশ অন ডেলিভারি চালু রাখুন।"],
    [/Enter each payment mobile number.*/, "প্রতিটি পেমেন্ট মোবাইল নম্বর ০১ দিয়ে শুরু ১১ সংখ্যার হতে হবে।"],
  ];
  for (const [re, bn] of rules) if (re.test(msg)) return bn;
  return msg;
}
const errText = (e: unknown, fallbackEn: string, fallbackBn: string): string =>
  e instanceof Error ? translateError(e.message) : tr(fallbackEn, fallbackBn);

const today = () => new Date().toISOString().slice(0, 10);
const fmtDate = (iso: string) =>
  new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString(isBn() ? "bn-BD" : "en-GB", {
    day: "numeric", month: "short", year: "numeric",
  });
const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString(isBn() ? "bn-BD" : "en-GB", {
    day: "numeric", month: "short", hour: "numeric", minute: "2-digit",
  });
const bdt = (n: number) => `৳${num(n)}`;

/** Current date + minutes since midnight in Asia/Dhaka (schedule clock). */
function dhakaNow(at: Date = new Date()): { dateIso: string; minutes: number; label: string } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Dhaka", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hour12: false,
  }).formatToParts(at);
  const get = (t: string) => parts.find((x) => x.type === t)?.value ?? "00";
  const hour = Number(get("hour")) % 24;
  const minute = Number(get("minute"));
  return {
    dateIso: `${get("year")}-${get("month")}-${get("day")}`,
    minutes: hour * 60 + minute,
    label: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
  };
}
/** "20:30" -> minutes since midnight; null when not a clock time. */
function timeToMinutes(t: string): number | null {
  const m = t.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}
/** Live clock ticking every 30s so departed launches leave Today's Schedule. */
function useDhakaClock() {
  const [now, setNow] = useState(() => dhakaNow());
  useEffect(() => {
    const id = setInterval(() => setNow(dhakaNow()), 30_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

// Help / Call Center is email-only (no support phone number).
const SUPPORT_EMAIL = "sajid242-15-137@diu.edu.bd";

function SupportEmail({ compact }: { compact?: boolean }) {
  return (
    <a href={`mailto:${SUPPORT_EMAIL}`}
      className={compact
        ? "inline-flex items-center gap-2 font-semibold text-white/85 transition hover:text-white"
        : "flex items-center gap-4 rounded-2xl bg-[var(--navy)] p-5 text-white transition hover:brightness-125"}
      aria-label={tr(`Email support: ${SUPPORT_EMAIL}`, `সহায়তার জন্য ইমেইল: ${SUPPORT_EMAIL}`)}>
      <span className={compact ? "" : "flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[var(--gold)] text-[#3a2c07]"}>
        <Mail size={compact ? 15 : 22} aria-hidden />
      </span>
      <span className="min-w-0">
        <span className={compact ? "" : "block text-sm text-white/75"}>{tr("Help / Call Center — email us", "সাহায্য / কল সেন্টার — ইমেইল করুন")}</span>
        <span className={compact ? "break-all" : "block break-all text-lg font-bold tracking-wide sm:text-xl"}>
          {compact ? ` ${SUPPORT_EMAIL}` : SUPPORT_EMAIL}
        </span>
      </span>
    </a>
  );
}

function GoldBadge({ label }: { label: string }) {
  const text = label;
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--gold)] px-2 py-0.5 text-[11px] font-bold tracking-wide text-[#2e2205]">
      {text}
    </span>
  );
}

function Stars({ rating }: { rating: number }) {
  return (
    <span className="inline-flex items-center gap-1 text-sm font-semibold">
      <Star size={15} className="fill-[var(--gold)] text-[var(--gold)]" aria-hidden />
      <span className="tnum">{rating.toFixed(1)}</span>
    </span>
  );
}

function SectionTitle({ kicker, title, sub }: { kicker: string; title: ReactNode; sub?: string }) {
  return (
    <div className="mb-9">
      <p className="lb-glass inline-flex items-center gap-2.5 rounded-full border border-[var(--border)] py-1.5 pl-3 pr-4 text-[11px] font-bold uppercase tracking-[0.22em] text-[var(--ocean)] dark:text-[var(--sky)]">
        <span aria-hidden className="h-2 w-2 rounded-full bg-gradient-to-br from-[var(--gold)] to-[#b98a3e] shadow-[0_0_0_3px_rgba(220,184,119,0.25)]" />
        {kicker}
        <span aria-hidden className="h-[2px] w-7 rounded-full bg-gradient-to-r from-[var(--gold)] to-[var(--sky)]" />
      </p>
      <h2 className="font-display mt-3.5 text-[34px] font-extrabold leading-[1.05] tracking-tight text-[var(--text)] sm:text-[44px]">{title}</h2>
      {sub ? <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-[var(--dim)]">{sub}</p> : null}
      <WaveMotif className="mt-4 h-3.5 w-36 text-[var(--sky)]/50" />
    </div>
  );
}

/** Scroll-reveal wrapper: content rises in (staggered by delay) on entry. */
function Reveal({ children, delay = 0, className = "" }: {
  children: ReactNode; delay?: number; className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) { setShown(true); io.disconnect(); }
      },
      { threshold: 0.08, rootMargin: "0px 0px 320px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} style={{ transitionDelay: `${delay}ms` }}
      className={`lb-reveal ${shown ? "lb-reveal-in" : ""} ${className}`}>
      {children}
    </div>
  );
}

/** Decorative flowing river-wave motif. */
function WaveMotif({ className = "" }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 120 14" fill="none" className={className}>
      <path d="M0 7 Q15 1 30 7 T60 7 T90 7 T120 7" stroke="currentColor" strokeWidth="2"
        strokeLinecap="round" strokeDasharray="5 6" className="lb-flow" />
      <path d="M0 12 Q15 7 30 12 T60 12 T90 12 T120 12" stroke="currentColor" strokeWidth="1.6"
        strokeLinecap="round" opacity="0.45" />
    </svg>
  );
}

/** Elegant wave divider between homepage sections, gold dot at centre. */
function WaveDivider() {
  return (
    <div aria-hidden className="flex items-center gap-4 pt-16">
      <span className="h-px flex-1 bg-gradient-to-r from-transparent via-[var(--sky)]/45 to-[var(--gold)]/60" />
      <WaveMotif className="h-4 w-28 shrink-0 text-[var(--sky)]/60" />
      <span className="h-2 w-2 shrink-0 rotate-45 bg-[var(--gold)] shadow-[0_0_0_4px_rgba(220,184,119,0.18)]" />
      <WaveMotif className="h-4 w-28 shrink-0 -scale-x-100 text-[var(--sky)]/60" />
      <span className="h-px flex-1 bg-gradient-to-l from-transparent via-[var(--sky)]/45 to-[var(--gold)]/60" />
    </div>
  );
}

/** "in 45m" / "in 1h 13m" until a departure, from the Dhaka clock. */
function countdownLabel(departMins: number | null, nowMins: number): string | null {
  if (departMins === null) return null;
  const d = departMins - nowMins;
  if (d <= 0) return tr("Departing now", "এখনই ছাড়ছে");
  if (d < 60) return tr(`in ${d}m`, `${bnDigits(d)} মিনিটে`);
  const h = Math.floor(d / 60);
  const m = d % 60;
  return m
    ? tr(`in ${h}h ${String(m).padStart(2, "0")}m`, `${bnDigits(h)} ঘণ্টা ${bnDigits(String(m).padStart(2, "0"))} মিনিটে`)
    : tr(`in ${h}h`, `${bnDigits(h)} ঘণ্টায়`);
}

function EmptyState({ icon, title, body, action }: {
  icon: ReactNode; title: string; body: string; action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-6 py-10 text-center">
      <div className="text-[var(--sky)]">{icon}</div>
      <p className="font-display text-lg font-semibold">{title}</p>
      <p className="max-w-sm text-sm text-[var(--dim)]">{body}</p>
      {action}
    </div>
  );
}

const inputCls =
  "w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm text-[var(--text)] outline-none focus:border-[var(--sky)]";
const labelCls = "mb-1 block text-xs font-semibold uppercase tracking-wide text-[var(--dim)]";
const btnPrimary =
  "lb-shine inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-[var(--ocean)] to-[var(--ocean-deep)] px-5 py-2.5 text-sm font-semibold text-white shadow-[0_8px_20px_rgba(13,71,117,0.32)] ring-1 ring-white/15 transition hover:shadow-[0_12px_28px_rgba(13,71,117,0.4)] disabled:opacity-50";
const btnGold =
  "lb-shine inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-[#ecd09a] via-[var(--gold)] to-[#c9a254] px-5 py-2.5 text-sm font-bold text-[#2e2205] shadow-[0_8px_22px_rgba(214,179,106,0.42)] ring-1 ring-white/40 transition hover:brightness-105 hover:shadow-[0_12px_30px_rgba(214,179,106,0.5)] disabled:opacity-50";
const btnGhost =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-sm font-semibold text-[var(--text)] transition hover:border-[var(--sky)] disabled:opacity-50";
const cardCls =
  "rounded-[22px] border border-[var(--border)] bg-gradient-to-b from-[var(--surface)] to-[var(--surface-2)]/35 shadow-[0_14px_36px_rgba(10,58,97,0.09)]";

interface SearchState { from: string; to: string; date: string; passengers: number }

type CompanyLaunch = State["companyLaunches"][number];

/**
 * A company-published launch as passengers see it: name, terminals,
 * schedule, journey date, route board, fares and payment setup exactly as
 * the company wrote them — never rewritten.
 */
function companyLaunchToLaunch(l: CompanyLaunch): Launch {
  const inv = normalizeInventory(l.inventory as Inventory);
  const fromInv = categoriesFromInventory(inv, l.deckFare);
  const legacy = [
    { category: "Deck Ticket", fareBdt: l.deckFare, ac: false, sleeps: 1, kind: "deck" as const },
    { category: "AC Cabin", fareBdt: l.acCabinFare, ac: true, sleeps: 2, kind: "cabin" as const },
    { category: "Non-AC Cabin", fareBdt: l.nonAcCabinFare, ac: false, sleeps: 2, kind: "cabin" as const },
  ].filter((c) => c.fareBdt > 0).map((c) => ({ ...c, baseCategory: c.category, seatsLeft: l.capacity }));
  const cabins = fromInv.length ? fromInv : legacy;
  const photos: Launch["photos"] = {};
  for (const { kind } of PHOTO_KINDS) {
    const url = l.photos[kind];
    if (url) photos[kind] = url;
  }
  return {
    id: `company-${l.id}`,
    name: l.name,
    company: l.companyName,
    from: l.routeFrom,
    to: l.routeTo,
    stops: l.stops ?? [],
    depart: l.delayedDepartureTime ?? l.departureTime,
    scheduledDepart: l.delayedDepartureTime ? l.departureTime : undefined,
    delayNote: l.delayNote || undefined,
    featuredRank: l.featuredRank ?? undefined,
    arrive: l.arriveTime,
    capacity: l.capacity,
    facilities: l.facilities,
    cabins: cabins.length ? cabins
      : [{ category: "Deck Ticket", baseCategory: "Deck Ticket", fareBdt: 0, seatsLeft: l.capacity, ac: false, sleeps: 1, kind: "deck" as const }],
    inventory: inv,
    photos,
    rating: 0,
    reviewCount: 0,
    blurb: l.description,
    image: "hero",
    companyLaunchId: l.id,
    payment: l.payment as LaunchPayment,
    journeyDate: l.journeyDate ?? undefined,
    routeBoard: l.routeBoard || undefined,
  };
}

/** Animation boards for a launch: the company's own name/route text. */
const shipProps = (l: Launch) => ({
  lang: CURRENT_LANG,
  shipName: l.name, shipFrom: l.from, shipTo: l.to,
  shipVerbatim: true, shipCompany: l.company,
  shipRouteBoard: l.routeBoard,
});

const PORT_BN_ALIAS: Record<string, string> = {
  Dhaka: "ঢাকা", Barishal: "বরিশাল", Bhola: "ভোলা", Patuakhali: "পটুয়াখালী",
  Barguna: "বরগুনা", Jhalokathi: "ঝালকাঠি", Hularhat: "হুলারহাট", Chandpur: "চাঁদপুর",
  Hatiya: "হাতিয়া", Lalmohan: "লালমোহন", Monpura: "মনপুরা", Ilisha: "ইলিশা",
};

/** Does a launch serve the searched route? Company terminals are free text
 *  (e.g. "ঢাকা সদরঘাট", "ইলিশা লঞ্চ টার্মিনাল"), matched by name/alias. */
function portMatches(launchPort: string, searchPort: string): boolean {
  const a = launchPort.trim().toLowerCase();
  const b = searchPort.trim().toLowerCase();
  if (!a || !b) return false;
  if (a === b || a.includes(b) || b.includes(a)) return true;
  const alias = PORT_BN_ALIAS[searchPort];
  if (alias && launchPort.includes(alias)) return true;
  // Search typed in Bangla matches the English port name and vice versa.
  const enName = Object.entries(PORT_BN).find(([, v]) => v.name === searchPort.trim())?.[0];
  return !!enName && a.includes(enName.toLowerCase());
}

/** Ordered sailing sequence: departure, intermediate ghats, destination. */
function routePoints(l: Launch): LaunchStop[] {
  return [
    { name: l.from, time: l.depart },
    ...l.stops,
    { name: l.to, time: l.arrive },
  ];
}
/** Does this launch serve boarding -> alighting (any ghat pair, in order)? */
function servesSegment(l: Launch, from: string, to: string): boolean {
  const pts = routePoints(l);
  const fi = pts.findIndex((pt) => portMatches(pt.name, from));
  const ti = pts.findIndex((pt) => portMatches(pt.name, to));
  return fi !== -1 && ti !== -1 && fi < ti;
}
/** "via Chandpur 23:40 · Ilisha 05:10" in the interface language. */
function stopsSummary(l: Launch): string {
  if (!l.stops.length) return tr("non-stop", "মাঝে থামে না");
  const list = l.stops
    .map((x) => `${portLabel(x.name)}${x.time ? ` ${fmtTime(x.time)}` : ""}`)
    .join(" · ");
  return tr(`via ${list}`, `হয়ে ${list}`);
}

/** Real published routes grouped from verified launches (popular routes /
 *  routes page). Empty when no company has published — never filled with
 *  sample routes. */
interface RouteGroup {
  from: string; to: string; launches: Launch[]; cheapest: number;
}
function routeGroups(launches: Launch[]): RouteGroup[] {
  const map = new Map<string, RouteGroup>();
  for (const l of launches) {
    const key = `${l.from}→${l.to}`;
    const g = map.get(key) ?? { from: l.from, to: l.to, launches: [], cheapest: Infinity };
    g.launches.push(l);
    g.cheapest = Math.min(g.cheapest, ...l.cabins.map((c) => c.fareBdt));
    map.set(key, g);
  }
  return [...map.values()]
    .sort((a, b) => b.launches.length - a.launches.length || a.cheapest - b.cheapest);
}

/** Payment method badges for a launch (online methods + cash on delivery). */
function PaymentBadges({ payment }: { payment: LaunchPayment }) {
  const methods = PAYMENT_METHODS.filter((m) =>
    payment.numbers.some((n) => n[m.key]));
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {methods.map((m) => (
        <span key={m.key}
          className="rounded-full px-2 py-0.5 text-[11px] font-bold text-white"
          style={{ backgroundColor: m.brand }}>
          {isBn() ? m.labelBn : m.label}
        </span>
      ))}
      {hasBankPayment(payment) && (
        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--ocean)] px-2 py-0.5 text-[11px] font-bold text-white">
          <Landmark size={11} aria-hidden /> {tr("Bank", "ব্যাংক")}
        </span>
      )}
      {payment.cashOnDelivery && (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] font-bold text-white">
          <Banknote size={11} aria-hidden /> {tr("Cash on delivery", "ক্যাশ অন ডেলিভারি")}
        </span>
      )}
    </span>
  );
}

/** Two-step delete: first tap arms it, second confirms (no browser dialogs). */
function DeleteButton({ label, confirmLabel, onDelete, pending }: {
  label: string; confirmLabel: string;
  onDelete: () => void; pending?: boolean;
}) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const id = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(id);
  }, [armed]);
  return armed ? (
    <span className="inline-flex items-center gap-1.5">
      <button type="button" disabled={pending} onClick={onDelete}
        className="lb-arm inline-flex items-center gap-1.5 rounded-xl bg-[var(--danger)] px-3.5 py-2.5 text-sm font-bold text-white disabled:opacity-50">
        <Trash2 size={15} aria-hidden /> {confirmLabel}
      </button>
      <button type="button" onClick={() => setArmed(false)}
        className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm font-semibold">
        {tr("Keep", "রেখে দিন")}
      </button>
    </span>
  ) : (
    <button type="button" onClick={() => setArmed(true)}
      className="inline-flex items-center gap-1.5 rounded-xl border border-red-300 px-3.5 py-2.5 text-sm font-semibold text-[var(--danger)] transition hover:bg-red-50">
      <Trash2 size={15} aria-hidden /> {label}
    </button>
  );
}

/** Statistics bucket for a booked category. */
function categoryBucket(category: string):
  "VIP cabin" | "Family cabin" | "Double cabin" | "Single cabin" | "Sofa zone" | "Bus seat" | "Deck" | "AC cabin" | "Non-AC cabin" | "Other" {
  const c = category.toLowerCase();
  if (c.includes("vip")) return "VIP cabin";
  if (c.includes("family")) return "Family cabin";
  if (c.includes("double")) return "Double cabin";
  if (c.includes("single")) return "Single cabin";
  if (c.includes("sofa")) return "Sofa zone";
  if (c.includes("bus seat")) return "Bus seat";
  if (c.includes("deck")) return "Deck";
  if (c.includes("non-ac") || c.includes("non ac")) return "Non-AC cabin";
  if (c.includes("ac")) return "AC cabin";
  return "Other";
}

const sameLocalDay = (iso: string, ref: Date) => {
  const d = new Date(iso);
  return d.getFullYear() === ref.getFullYear()
    && d.getMonth() === ref.getMonth() && d.getDate() === ref.getDate();
};
const sameLocalMonth = (iso: string, ref: Date) => {
  const d = new Date(iso);
  return d.getFullYear() === ref.getFullYear() && d.getMonth() === ref.getMonth();
};

interface AppCtx {
  state: State | undefined;
  /** Verified company launches only — there is no demo catalog. */
  launches: Launch[];
  lang: Lang;
  setLang: (l: Lang) => void;
  t: Record<keyof (typeof STR)["en"], string>;
  /** Role comes only from the signed-in account — never chosen in the UI. */
  role: Role;
  authUser: AuthUser | null;
  authReady: boolean;
  signOutUser: () => void;
  refreshAuth: () => void;
  view: View;
  go: (v: View) => void;
  dashSection: string;
  openDash: (section: string) => void;
  search: SearchState;
  setSearch: (s: SearchState) => void;
  selectedLaunch: Launch | null;
  openLaunch: (l: Launch) => void;
  startBooking: (l: Launch) => void;
  toast: (msg: string) => void;
  refresh: () => void;
  userName: string;
  openAuth: (mode: "login" | "register", preset?: "passenger" | "company") => void;
  openVerify: (ref?: string, ticketCode?: string) => void;
  verifySeed: { ref: string; ticketCode: string };
}

function SearchBar({ ctx, dark }: { ctx: AppCtx; dark?: boolean }) {
  const { search, setSearch, t } = ctx;
  // Typing stays local to the search bar and commits to the app after a
  // short pause (or immediately on submit/blur/swap/date/passengers), so
  // each keystroke no longer re-renders the whole page and its animations.
  const [draft, setDraft] = useState<SearchState>(search);
  const committedRef = useRef<SearchState>(search);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    // External changes (language switch, popular-route card) win.
    if (search !== committedRef.current) {
      committedRef.current = search;
      setDraft(search);
    }
  }, [search]);
  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);
  const commit = (next: SearchState, immediate = false) => {
    setDraft(next);
    if (timerRef.current) clearTimeout(timerRef.current);
    if (immediate) {
      committedRef.current = next;
      setSearch(next);
    } else {
      timerRef.current = setTimeout(() => {
        committedRef.current = next;
        setSearch(next);
      }, 280);
    }
  };
  const swap = () => commit({ ...draft, from: draft.to, to: draft.from }, true);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    commit(draft, true);
    ctx.go("explore");
  };
  const field = dark
    ? "w-full rounded-2xl border border-white/25 bg-white/10 px-3.5 py-3 text-sm text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] outline-none transition placeholder:text-white/55 focus:border-[var(--gold)] focus:bg-white/15"
    : inputCls;
  const lab = dark
    ? "mb-1 block text-xs font-semibold uppercase tracking-wide text-white/70"
    : labelCls;
  // Suggestions only — departure/destination are free text, because there
  // are far too many terminals/ghats for a fixed dropdown list.
  const suggestions = useMemo(() => [...new Set([
    ...PORTS.map((x) => (isBn() ? (PORT_BN[x.name]?.name ?? x.name) : x.name)),
    ...ctx.launches.flatMap((l) => [l.from, l.to, ...l.stops.map((x) => x.name)]),
  ])], [ctx.launches, ctx.lang]);
  const listId = dark ? "terminal-suggestions-hero" : "terminal-suggestions-bar";
  return (
    <form
      onSubmit={submit}
      onBlur={() => { if (draft !== committedRef.current) commit(draft, true); }}
      className={
        dark
          ? "grid grid-cols-2 gap-3 rounded-[26px] border border-white/20 bg-[var(--navy)]/85 p-4 shadow-[0_30px_70px_rgba(5,28,54,0.5)] ring-1 ring-[var(--gold)]/25 backdrop-blur-xl lg:grid-cols-[1fr_auto_1fr_1fr_1fr_auto] sm:p-5"
          : `${cardCls} grid grid-cols-2 gap-3 p-4 lg:grid-cols-[1fr_auto_1fr_1fr_1fr_auto]`
      }
    >
      <datalist id={listId}>
        {suggestions.map((x) => <option key={x} value={x} />)}
      </datalist>
      <div className="col-span-2 lg:col-span-1">
        <label className={lab} htmlFor={`sb-from-${listId}`}>{t.from}</label>
        <input id={`sb-from-${listId}`} className={field} value={portLabel(draft.from)}
          list={listId} autoComplete="off"
          placeholder={tr("Type a terminal, e.g. Sadarghat", "ঘাটের নাম লিখুন, যেমন সদরঘাট")}
          onChange={(e) => commit({ ...draft, from: e.target.value })} />
      </div>
      <div className="hidden items-end pb-1 lg:flex">
        <button type="button" onClick={swap}
          aria-label={tr("Swap departure and destination", "ছাড়ার ঘাট ও গন্তব্য বদলে দিন")}
          className="rounded-full border border-[var(--border)] bg-[var(--surface)] p-2 text-[var(--ocean)] transition hover:rotate-180">
          <ArrowLeftRight size={16} aria-hidden />
        </button>
      </div>
      <div className="col-span-2 lg:col-span-1">
        <label className={lab} htmlFor={`sb-to-${listId}`}>{t.to}</label>
        <input id={`sb-to-${listId}`} className={field} value={portLabel(draft.to)}
          list={listId} autoComplete="off"
          placeholder={tr("Type a terminal, e.g. Ilisha", "ঘাটের নাম লিখুন, যেমন ইলিশা")}
          onChange={(e) => commit({ ...draft, to: e.target.value })} />
      </div>
      <div>
        <label className={lab} htmlFor={`sb-date-${listId}`}>{t.date}</label>
        <input id={`sb-date-${listId}`} type="date" aria-label={t.date} className={field} value={draft.date} min={today()}
          onChange={(e) => commit({ ...draft, date: e.target.value || today() }, true)} />
      </div>
      <div>
        <label className={lab} htmlFor={`sb-pax-${listId}`}>{t.passengers}</label>
        <select id={`sb-pax-${listId}`} className={field} value={draft.passengers}
          onChange={(e) => commit({ ...draft, passengers: Number(e.target.value) }, true)}>
          {[1, 2, 3, 4, 5, 6, 8, 10].map((n) => <option key={n} value={n}>{num(n)}</option>)}
        </select>
      </div>
      <div className="col-span-2 flex items-end lg:col-span-1">
        <button type="submit" className={`${btnGold} w-full lg:w-auto`}>
          <Search size={16} aria-hidden /> {t.search}
        </button>
      </div>
    </form>
  );
}

function VerifiedBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] font-bold tracking-wide text-white">
      <BadgeCheck size={12} aria-hidden /> {tr("VERIFIED COMPANY", "যাচাই করা কোম্পানি")}
    </span>
  );
}

/** Company/admin view of a launch's payment setup, exactly as set. */
function PaymentSummary({ payment }: { payment: LaunchPayment }) {
  return (
    <span className="mt-1.5 block">
      <PaymentBadges payment={payment} />
      {payment.numbers.map((n) => (
        <span key={n.number} className="tnum block text-xs text-[var(--dim)]">
          {bnDigits(n.number)} — {PAYMENT_METHODS.filter((m) => n[m.key])
            .map((m) => (isBn() ? m.labelBn : m.label)).join(" + ")}
        </span>
      ))}
      {hasBankPayment(payment) && (
        <span className="tnum block text-xs text-[var(--dim)]">
          {tr("Bank", "ব্যাংক")}: {payment.bank.bankName} · {payment.bank.accountNumber}
          {payment.bank.accountName ? ` · ${payment.bank.accountName}` : ""}
          {payment.bank.branch ? ` · ${payment.bank.branch}` : ""}
        </span>
      )}
      {!hasOnlinePayment(payment) && !payment.cashOnDelivery && (
        <span className="block text-xs font-semibold text-[var(--danger)]">
          {tr("No payment setup yet", "এখনো পেমেন্ট ব্যবস্থা বসানো হয়নি")}
        </span>
      )}
    </span>
  );
}

const LaunchCard = memo(function LaunchCard({ ctx, launch }: { ctx: AppCtx; launch: Launch }) {
  const cheapest = Math.min(...launch.cabins.map((c) => c.fareBdt));
  return (
    <article className={`${cardCls} lb-card-lift group h-full overflow-hidden`}>
      <div className="relative overflow-hidden">
        <SceneArt variant={launch.image} seed={launch.id} {...shipProps(launch)}
          label={tr(`Illustrated scene of ${launch.name} on the river`, `নদীতে ${launch.name}-এর অ্যানিমেশন`)}
          className="block h-44 w-full transition-transform duration-[1200ms] ease-out group-hover:scale-[1.06]" />
        <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[var(--navy)]/45 to-transparent" />
        <div className="absolute left-3 top-3 flex flex-wrap gap-2">
          <VerifiedBadge />
          {launch.featuredRank ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--navy)] px-2 py-0.5 text-[11px] font-bold text-[var(--gold)]">
              <Star size={11} className="fill-[var(--gold)]" aria-hidden /> {tr("Featured", "বিশেষ")} #{num(launch.featuredRank)}
            </span>
          ) : null}
          {launch.scheduledDepart ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-400 px-2 py-0.5 text-[11px] font-bold text-amber-950">
              <Clock size={11} aria-hidden /> {tr("Delayed", "দেরি হচ্ছে")} · {tr("now", "এখন")} {fmtTime(launch.depart)}
            </span>
          ) : null}
        </div>
      </div>
      <div className="p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="font-display text-lg font-bold leading-tight">{launch.name}</h3>
            <p className="text-xs text-[var(--dim)]">{companyLabel(launch.company)}</p>
          </div>
          {launch.reviewCount > 0 && <Stars rating={launch.rating} />}
        </div>
        <div className="mt-3 flex items-center gap-2 text-sm">
          <span className="font-semibold">{portLabel(launch.from)}</span>
          <span className="tnum text-[var(--dim)]">{fmtTime(launch.depart)}</span>
          <span aria-hidden className="lb-route-line" />
          <Ship size={15} className="shrink-0 text-[var(--sky)] transition-transform duration-500 group-hover:translate-x-1" aria-hidden />
          <span aria-hidden className="lb-route-line" />
          <span className="tnum text-[var(--dim)]">{fmtTime(launch.arrive)}</span>
          <span className="font-semibold">{portLabel(launch.to)}</span>
        </div>
        <p className="mt-1 text-xs text-[var(--dim)]">
          {launch.journeyDate ? `${tr("Journey date", "যাত্রার তারিখ")} ${fmtDate(launch.journeyDate)} · ` : ""}
          {tr(`capacity ${launch.capacity} passengers`, `ধারণক্ষমতা ${num(launch.capacity)} যাত্রী`)}
          {launch.inventory?.deckCount ? ` · ${num(launch.inventory.deckCount)} ${tr("deck tickets", "ডেক টিকিট")}` : ""}
          {launch.inventory?.seatTotal ? ` · ${num(launch.inventory.seatTotal)} ${tr("bus seats", "বাস সিট")}` : ""}
          {launch.inventory?.sofaTotal ? ` · ${num(launch.inventory.sofaTotal)} ${tr("sofa zone", "সোফা জোন")}` : ""}
          {launch.inventory && cabinGroupRoomCount(launch.inventory.vip) ? ` · ${num(cabinGroupRoomCount(launch.inventory.vip))} ${tr("VIP cabins", "ভিআইপি কেবিন")}` : ""}
          {launch.stops.length ? ` · ${stopsSummary(launch)}` : ""}
        </p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {(launch.facilities.length
            ? launch.facilities.slice(0, 4).map((f) => facilityLabel(f))
            : launch.cabins.slice(0, 4).map((c) => `${categoryLabel(c.category)} ${bdt(c.fareBdt)}`)).map((f) => (
            <span key={f} className="tnum rounded-full bg-[var(--surface-2)] px-2 py-0.5 text-[11px] font-medium">{f}</span>
          ))}
        </div>
        <div className="mt-4 flex items-end justify-between gap-2">
          <p className="text-sm text-[var(--dim)]">
            {tr("from", "শুরু")} <span className="tnum text-xl font-bold text-[var(--text)]">{bdt(cheapest)}</span>
          </p>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button type="button" className={btnGhost} onClick={() => ctx.openLaunch(launch)}>{tr("Details", "বিস্তারিত")}</button>
          <button type="button" className={btnPrimary} onClick={() => ctx.startBooking(launch)}>{tr("Book", "টিকিট কাটুন")}</button>
        </div>
      </div>
    </article>
  );
}, (prev, next) => prev.launch === next.launch && prev.ctx.lang === next.ctx.lang);

const Header = memo(function Header({ ctx, lang, setLang }: { ctx: AppCtx; lang: Lang; setLang: (l: Lang) => void }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const unread = ctx.state?.notifications.filter((n) => !n.isRead).length ?? 0;
  const nav: { label: string; view: View }[] = [
    { label: ctx.t.home, view: "home" },
    { label: ctx.t.explore, view: "explore" },
    { label: ctx.t.routes, view: "routes" },
    { label: ctx.t.schedules, view: "schedules" },
    { label: ctx.t.about, view: "about" },
  ];
  const linkCls = (v: View) =>
    `lb-navlink rounded-lg px-3 py-2 text-sm font-semibold transition ${
      ctx.view === v ? "bg-white/15 text-white" : "text-white/80 hover:bg-white/10 hover:text-white"
    }`;
  return (
    <header className="sticky top-0 z-40 bg-[var(--navy)] pt-safe shadow-lg">
      <div className="mx-auto flex max-w-7xl items-center gap-2 px-4 py-3">
        <button type="button" onClick={() => ctx.go("home")}
          className="flex items-center gap-2.5 text-left" aria-label={tr("Launch Bangladesh home", "লঞ্চ বাংলাদেশ হোম")}>
          <LogoMark className="h-11 w-11 shrink-0" />
          <span className="leading-tight">
            <span className="font-display block text-lg font-bold text-white">{tr("Launch Bangladesh", "লঞ্চ বাংলাদেশ")}</span>
            <span className="block text-[11px] tracking-wide text-[var(--gold)]">
              {tr("Your Journey. Our Rivers. Live Connected.", "আপনার যাত্রা। আমাদের নদী। সবসময় সংযুক্ত।")}
            </span>
          </span>
        </button>
        <nav className="ml-4 hidden items-center gap-1 xl:flex" aria-label={tr("Main", "প্রধান")}>
          {nav.map((n) => (
            <button key={n.view} type="button" className={linkCls(n.view)} onClick={() => ctx.go(n.view)}>
              {n.label}
            </button>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <button type="button" aria-label={lang === "en" ? "বাংলায় দেখুন" : "View in English"}
            onClick={() => setLang(lang === "en" ? "bn" : "en")}
            className="min-w-14 whitespace-nowrap rounded-lg border border-white/25 px-3.5 py-2 text-xs font-bold text-white">
            {lang === "en" ? "বাংলা" : "EN"}
          </button>
          <button type="button" aria-label={tr(`Notifications${unread ? `, ${unread} unread` : ""}`, `বিজ্ঞপ্তি${unread ? `, ${num(unread)}টি অপঠিত` : ""}`)}
            onClick={() => ctx.openDash("notifications")}
            className="relative rounded-lg border border-white/25 p-2 text-white">
            <Bell size={17} aria-hidden />
            {unread > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--gold)] px-1 text-[10px] font-bold text-[#3a2c07]">
                {num(unread)}
              </span>
            )}
          </button>
          {ctx.authUser ? (
            <>
              <button type="button" className="hidden max-w-44 items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-semibold text-white hover:bg-white/10 sm:flex"
                onClick={() => ctx.openDash("overview")}>
                <span className="min-w-0">
                  <span className="block truncate">{ctx.authUser.name || ctx.authUser.email}</span>
                  <span className="block text-[10px] font-bold uppercase tracking-wide text-[var(--gold)]">
                    {ctx.role === "admin" ? tr("Super Admin", "সুপার অ্যাডমিন")
                      : ctx.role === "company" ? tr("Launch company", "লঞ্চ কোম্পানি")
                      : tr("Passenger", "যাত্রী")}
                  </span>
                </span>
              </button>
              <button type="button" aria-label={tr("Log out", "লগ আউট")}
                className="hidden rounded-lg border border-white/25 p-2 text-white sm:block"
                onClick={() => ctx.signOutUser()}>
                <LogOut size={16} aria-hidden />
              </button>
            </>
          ) : (
            <>
              <button type="button" className="hidden rounded-lg px-3 py-2 text-sm font-semibold text-white hover:bg-white/10 sm:block"
                onClick={() => ctx.openAuth("login")}>
                {ctx.t.login}
              </button>
              <button type="button" className="hidden rounded-lg bg-[var(--gold)] px-4 py-2 text-sm font-bold text-[#3a2c07] sm:block"
                onClick={() => ctx.openAuth("register")}>
                {ctx.t.register}
              </button>
            </>
          )}
          <button type="button" aria-label={tr("Open menu", "মেনু খুলুন")} aria-expanded={menuOpen}
            onClick={() => setMenuOpen(!menuOpen)}
            className="rounded-lg border border-white/25 p-2 text-white xl:hidden">
            {menuOpen ? <X size={18} aria-hidden /> : <Menu size={18} aria-hidden />}
          </button>
        </div>
      </div>
      {menuOpen && (
        <nav className="border-t border-white/10 px-4 pb-4 pt-2 xl:hidden" aria-label={tr("Mobile", "মোবাইল")}>
          <div className="grid grid-cols-2 gap-1">
            {nav.map((n) => (
              <button key={n.view} type="button" className={`${linkCls(n.view)} text-left`}
                onClick={() => { ctx.go(n.view); setMenuOpen(false); }}>
                {n.label}
              </button>
            ))}
            <button type="button" className={`${linkCls("dashboard")} text-left`}
              onClick={() => { ctx.openDash("overview"); setMenuOpen(false); }}>
              {ctx.t.dashboard}
            </button>
            {ctx.authUser ? (
              <button type="button" className={`${linkCls("home")} text-left`}
                onClick={() => { ctx.signOutUser(); setMenuOpen(false); }}>
                {tr("Log out", "লগ আউট")} ({ctx.authUser.email})
              </button>
            ) : (
              <button type="button" className={`${linkCls("home")} text-left`}
                onClick={() => { ctx.openAuth("login"); setMenuOpen(false); }}>
                {ctx.t.login} / {ctx.t.register}
              </button>
            )}
          </div>
        </nav>
      )}
    </header>
  );
}, (prev, next) =>
  prev.lang === next.lang
  && prev.ctx.view === next.ctx.view
  && prev.ctx.role === next.ctx.role
  && prev.ctx.authUser === next.ctx.authUser
  && prev.ctx.t === next.ctx.t
  && (prev.ctx.state?.notifications.filter((n) => !n.isRead).length ?? 0)
    === (next.ctx.state?.notifications.filter((n) => !n.isRead).length ?? 0));

const Footer = memo(function Footer({ ctx }: { ctx: AppCtx }) {
  const col = "space-y-2 text-sm";
  const link = "block text-white/75 transition hover:text-white";
  return (
    <footer className="mt-16 bg-[var(--navy)] text-white">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 md:grid-cols-4">
        <div>
          <div className="flex items-center gap-2.5">
            <LogoMark className="h-11 w-11 shrink-0" />
            <span className="font-display text-lg font-bold">{tr("Launch Bangladesh", "লঞ্চ বাংলাদেশ")}</span>
          </div>
          <p className="mt-3 text-sm text-white/70">
            {tr(
              "Your Journey. Our Rivers. Live Connected. A smart platform for Bangladesh's river launches — discovery, schedules and online ticketing.",
              "আপনার যাত্রা। আমাদের নদী। সবসময় সংযুক্ত। বাংলাদেশের নদী-লঞ্চের জন্য স্মার্ট প্ল্যাটফর্ম — লঞ্চ খোঁজা, সময়সূচি ও অনলাইন টিকিট।",
            )}
          </p>
          <p className="mt-3 text-xs text-[var(--gold)]">
            {tr(
              "Only verified companies publish launches, schedules and fares here — no demo data. Pay online to the company's bKash/Nagad/Rocket number or bank account, or cash on delivery at the ghat; the owning company approves your ticket.",
              "এখানে শুধু যাচাই করা কোম্পানিই লঞ্চ, সময়সূচি ও ভাড়া প্রকাশ করে — কোনো ডেমো তথ্য নেই। কোম্পানির বিকাশ/নগদ/রকেট নম্বরে বা ব্যাংক অ্যাকাউন্টে অনলাইনে টাকা দিন, অথবা ঘাটে নগদে দিন; ওই লঞ্চের কোম্পানি আপনার টিকিট অনুমোদন করবে।",
            )}
          </p>
        </div>
        <div>
          <h3 className="mb-3 font-display text-base font-bold">{tr("Explore", "খুঁজে দেখুন")}</h3>
          <div className={col}>
            <button type="button" className={link} onClick={() => ctx.go("explore")}>{tr("Explore launches", "লঞ্চ খুঁজুন")}</button>
            <button type="button" className={link} onClick={() => ctx.go("routes")}>{tr("Routes", "রুটসমূহ")}</button>
            <button type="button" className={link} onClick={() => ctx.go("schedules")}>{tr("Schedules", "সময়সূচি")}</button>
            <button type="button" className={link} onClick={() => ctx.go("about")}>{tr("About", "আমাদের সম্পর্কে")}</button>
            <button type="button" className={link} onClick={() => ctx.openVerify()}>{tr("Verify ticket", "টিকিট যাচাই")}</button>
          </div>
        </div>
        <div>
          <h3 className="mb-3 font-display text-base font-bold">{tr("Dashboards", "ড্যাশবোর্ড")}</h3>
          <div className={col}>
            <button type="button" className={link} onClick={() => ctx.openDash("overview")}>{ctx.t.dashboard}</button>
            {ctx.authUser ? (
              <button type="button" className={link} onClick={() => ctx.signOutUser()}>{tr("Log out", "লগ আউট")}</button>
            ) : (
              <>
                <button type="button" className={link} onClick={() => ctx.openAuth("login")}>{ctx.t.login}</button>
                <button type="button" className={link} onClick={() => ctx.openAuth("register", "passenger")}>{tr("Register as passenger", "যাত্রী হিসেবে নিবন্ধন")}</button>
                <button type="button" className={link} onClick={() => ctx.openAuth("register", "company")}>{tr("Register your launch company", "আপনার লঞ্চ কোম্পানি নিবন্ধন করুন")}</button>
              </>
            )}
          </div>
        </div>
        <div>
          <h3 className="mb-3 font-display text-base font-bold">{tr("Contact", "যোগাযোগ")}</h3>
          <div className={col}>
            <p className="flex items-center gap-2 text-white/75"><MapPin size={15} aria-hidden /> {tr("Sadarghat, Dhaka, Bangladesh", "সদরঘাট, ঢাকা, বাংলাদেশ")}</p>
            <SupportEmail compact />
          </div>
        </div>
      </div>
      <div className="border-t border-white/10 px-4 py-5 text-center">
        <p className="text-xs text-white/55">
          {tr("Launch Bangladesh · Built for the rivers of Bangladesh", "লঞ্চ বাংলাদেশ · বাংলাদেশের নদীর জন্য তৈরি")}
        </p>
        <p className="mt-2 text-sm font-bold text-[var(--gold)]">
          {tr("Created by Adib Mahamud Sajid", "এই অ্যাপটি তৈরি করেছেন আদিব মাহমুদ সাজিদ")}
        </p>
      </div>
    </footer>
  );
}, (prev, next) =>
  prev.ctx.lang === next.ctx.lang
  && prev.ctx.authUser === next.ctx.authUser
  && prev.ctx.t === next.ctx.t);

function Landing({ ctx }: { ctx: AppCtx }) {
  const [faqOpen, setFaqOpen] = useState<number | null>(0);
  const clock = useDhakaClock();
  const popular = useMemo(() => routeGroups(ctx.launches).slice(0, 6), [ctx.launches]);
  // Featured Launches are completely controlled by the Super Admin rank
  // (1 first). Unranked launches never appear here automatically.
  const featured = useMemo(() => ctx.launches
    .filter((l) => l.featuredRank !== undefined)
    .sort((a, b) => (a.featuredRank ?? 99) - (b.featuredRank ?? 99))
    .slice(0, 6), [ctx.launches]);
  // Today's Schedule (Asia/Dhaka, live): today's departures in time order.
  // Once a departure time passes, the launch leaves the list automatically;
  // a company delay update moves its time and keeps it listed until then.
  const todaysAll = useMemo(() => ctx.launches
    .filter((l) => !l.journeyDate || l.journeyDate === clock.dateIso)
    .sort((a, b) => (timeToMinutes(a.depart) ?? 9999) - (timeToMinutes(b.depart) ?? 9999)),
  [ctx.launches, clock.dateIso]);
  const todays = useMemo(() => todaysAll.filter((l) => {
    const mins = timeToMinutes(l.depart);
    return mins === null || mins > clock.minutes;
  }), [todaysAll, clock.minutes]);
  const departedCount = todaysAll.length - todays.length;
  return (
    <div>
      {/* Hero — animated river journey, search only (no overlay text) */}
      <section className="relative overflow-hidden bg-[#4FADE8]">
        <HeroScene className="block h-[260px] w-full sm:h-[600px]" />
        <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[var(--bg)]/70 to-transparent" />
        <div className="relative z-10 mx-auto -mt-12 max-w-7xl px-4 pb-2 sm:-mt-20">
          <SearchBar ctx={ctx} dark />
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button type="button" className={`${btnGold} px-6 py-3 text-base`}
              onClick={() => ctx.openDash("overview")}>
              <LayoutDashboard size={18} aria-hidden /> {tr("Open my dashboard", "আমার ড্যাশবোর্ড খুলুন")}
            </button>
          </div>
        </div>
      </section>

      {/* River marquee — ghat names drifting like the current */}
      <div aria-hidden className="lb-marquee overflow-hidden border-y border-[var(--border)]/70 bg-[var(--navy)] py-2.5">
        <div className="lb-marquee-track">
          {[0, 1].map((copy) => (
            <span key={copy} className="flex shrink-0 items-center">
              {[...PORTS.map((x) => x.name), "Ilisha"].map((name) => (
                <span key={`${copy}-${name}`}
                  className="flex items-center gap-3 px-4 text-[13px] font-bold tracking-wide text-white/85">
                  {portLabel(name)}
                  <Ship size={13} className="text-[var(--gold)]" />
                </span>
              ))}
            </span>
          ))}
        </div>
      </div>

      <div className="relative mx-auto max-w-7xl overflow-x-clip px-4">
        <span aria-hidden className="lb-orb pointer-events-none absolute -left-40 top-64 h-96 w-96 rounded-full bg-[var(--sky)]/15 blur-3xl" />
        <span aria-hidden className="lb-orb pointer-events-none absolute -right-40 top-[1500px] h-96 w-96 rounded-full bg-[var(--gold)]/15 blur-3xl" />
        {/* Popular routes — real published routes only */}
        <section className="relative pt-16">
          <SectionTitle kicker={tr("Popular routes", "জনপ্রিয় রুট")}
            title={tr("Where the rivers take you", "নদী যেখানে নিয়ে যায়")}
            sub={tr(
              "Routes published by verified launch companies, with their own fares. No sample routes — when a company publishes, its route appears here.",
              "যাচাই করা লঞ্চ কোম্পানির প্রকাশ করা রুট, তাদের নিজের ভাড়াসহ। কোনো নমুনা রুট নেই — কোম্পানি প্রকাশ করলেই তার রুট এখানে আসবে।",
            )} />
          {popular.length === 0 ? (
            <EmptyState icon={<Compass size={34} aria-hidden />}
              title={tr("No routes published yet", "এখনো কোনো রুট প্রকাশিত হয়নি")}
              body={tr("Verified launch companies have not published routes yet. As soon as a company is approved and its launch verified, the route, schedule and fares will appear here — nothing here is sample data.", "যাচাই করা লঞ্চ কোম্পানিগুলো এখনো কোনো রুট প্রকাশ করেনি। কোম্পানি অনুমোদিত হয়ে লঞ্চ যাচাই হলেই রুট, সময়সূচি ও ভাড়া এখানে আসবে — এখানে কোনো নমুনা তথ্য নেই।")}
              action={(
                <span className="flex flex-wrap justify-center gap-2">
                  <button type="button" className={btnPrimary} onClick={() => ctx.go("explore")}>
                    {tr("Explore launches", "লঞ্চ খুঁজুন")}
                  </button>
                  <button type="button" className={btnGhost} onClick={() => ctx.openAuth("register", "company")}>
                    {tr("Register your company", "আপনার কোম্পানি নিবন্ধন করুন")}
                  </button>
                </span>
              )} />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {popular.map((g, i) => {
                const launch = g.launches[0] as Launch;
                const knownFrom = PORTS.find((x) => portMatches(x.name, g.from));
                const knownTo = PORTS.find((x) => portMatches(x.name, g.to));
                const km = knownFrom && knownTo ? haversineKm(knownFrom, knownTo) : null;
                return (
                  <Reveal key={`${g.from}→${g.to}`} delay={i * 80} className="h-full">
                  <button type="button"
                    onClick={() => {
                      ctx.setSearch({ ...ctx.search, from: g.from, to: g.to });
                      ctx.go("explore");
                    }}
                    className="lb-card-lift group relative block h-full w-full overflow-hidden rounded-[28px] text-left shadow-[0_20px_46px_rgba(5,28,54,0.22)] ring-1 ring-white/25">
                    <DestinationArt index={i} seed={`${g.from}-${g.to}`}
                      {...shipProps(launch)}
                      label={tr(`Illustrated river journey from ${g.from} to ${g.to}`, `${portLabel(g.from)} থেকে ${portLabel(g.to)} অভিমুখে নদীযাত্রার অ্যানিমেশন`)}
                      className="block h-52 w-full transition duration-700 group-hover:scale-[1.04]" />
                    <span className="absolute inset-0 bg-gradient-to-t from-[var(--navy)]/95 via-[var(--navy)]/20 to-transparent" aria-hidden />
                    <span aria-hidden className="pointer-events-none absolute inset-3 rounded-[20px] border border-white/20 transition-colors duration-500 group-hover:border-[var(--gold)]/50" />
                    <span className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-5 text-white">
                      <span className="min-w-0">
                        <span className="font-display block text-2xl font-extrabold tracking-tight">{portLabel(g.from)} → {portLabel(g.to)}</span>
                        <span className="tnum mt-1.5 inline-block rounded-full border border-white/25 bg-white/10 px-2.5 py-1 text-[11px] font-medium text-white/90 backdrop-blur">
                          {tr(`${g.launches.length} launch${g.launches.length > 1 ? "es" : ""}`, `${num(g.launches.length)}টি লঞ্চ`)}
                          {km ? tr(` · approx. ${km} km`, ` · প্রায় ${num(km)} কিলোমিটার`) : ""}
                          {` · ${tr("from", "শুরু")} ${bdt(g.cheapest)}`}
                        </span>
                      </span>
                      <span aria-hidden className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--gold)] text-[#2e2205] shadow-lg transition-transform duration-500 group-hover:translate-x-1 group-hover:scale-110">
                        <ArrowRight size={19} />
                      </span>
                    </span>
                    <span className="absolute right-3 top-3">
                      <VerifiedBadge />
                    </span>
                  </button>
                  </Reveal>
                );
              })}
            </div>
          )}
        </section>

        <WaveDivider />
        {/* Today's schedule — live Asia/Dhaka clock, timeline departures */}
        <section className="relative pt-12">
          <Reveal>
            <div className="mb-9 flex flex-wrap items-end justify-between gap-5">
              <div className="min-w-0">
                <p className="lb-glass inline-flex items-center gap-2.5 rounded-full border border-[var(--border)] py-1.5 pl-3 pr-4 text-[11px] font-bold uppercase tracking-[0.22em] text-[var(--ocean)] dark:text-[var(--sky)]">
                  <span aria-hidden className="lb-live-dot h-2 w-2 rounded-full bg-[var(--sky)]" />
                  {tr("Today's launch schedule", "আজকের লঞ্চের সময়সূচি")}
                  <span aria-hidden className="h-[2px] w-7 rounded-full bg-gradient-to-r from-[var(--gold)] to-[var(--sky)]" />
                </p>
                <h2 className="font-display mt-3.5 text-[34px] font-extrabold leading-[1.05] tracking-tight sm:text-[44px]">
                  {isBn()
                    ? <>ঘাট থেকে <span className="lb-grad-text">ছাড়ার সময়</span></>
                    : <>Departures from the <span className="lb-grad-text">ghat</span></>}
                </h2>
                <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-[var(--dim)]">
                  {tr(
                    "Today's departures from verified companies, exactly as they published them. Departed launches leave this list automatically; if a company updates a delay, the launch stays listed until its revised time.",
                    "যাচাই করা কোম্পানির আজকের ছাড়ার সময়, হুবহু তাদের প্রকাশ করা অনুযায়ী। ছেড়ে যাওয়া লঞ্চ এই তালিকা থেকে নিজে নিজেই সরে যায়; কোম্পানি দেরির খবর হালনাগাদ করলে সংশোধিত সময় পর্যন্ত লঞ্চটি তালিকায় থাকে।",
                  )}
                </p>
              </div>
              <div className="lb-glass flex items-center gap-3.5 rounded-[22px] border border-[var(--border)] px-5 py-4 ring-1 ring-[var(--gold)]/20">
                <span aria-hidden className="lb-live-dot h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--sky)]" />
                <span>
                  <span className="block text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--dim)]">
                    {tr("Live · Bangladesh time", "লাইভ · বাংলাদেশের সময়")}
                  </span>
                  <span className="tnum font-display block text-2xl font-extrabold leading-tight">
                    {fmtTime(clock.label)}
                    <span className="ml-2 align-middle text-xs font-semibold text-[var(--dim)]">{fmtDate(clock.dateIso)}</span>
                  </span>
                </span>
              </div>
            </div>
          </Reveal>

          {todays.length === 0 ? (
            <Reveal>
              <EmptyState icon={<Clock size={34} aria-hidden />}
                title={ctx.launches.length === 0
                  ? tr("No schedule published yet", "এখনো কোনো সময়সূচি প্রকাশিত হয়নি")
                  : tr("All of today's launches have departed", "আজকের সব লঞ্চ ছেড়ে গেছে")}
                body={ctx.launches.length === 0
                  ? tr("No verified company has published a launch yet, so today's schedule is empty. Companies register and get Super Admin approval first — then their real departures appear here.", "এখনো কোনো যাচাই করা কোম্পানি লঞ্চ প্রকাশ করেনি, তাই আজকের সময়সূচি খালি। কোম্পানি প্রথমে নিবন্ধন করে সুপার অ্যাডমিনের অনুমোদন নেয় — তারপর তাদের আসল ছাড়ার সময় এখানে আসবে।")
                  : tr("Today's remaining departures will appear here as companies publish them. Search above for the next journey date.", "কোম্পানিগুলো প্রকাশ করলেই আজকের বাকি ছাড়ার সময় এখানে আসবে। পরের যাত্রার তারিখের জন্য ওপরে খুঁজুন।")}
                action={<button type="button" className={btnPrimary} onClick={() => ctx.go("schedules")}>{tr("See full schedule", "পুরো সময়সূচি দেখুন")}</button>} />
            </Reveal>
          ) : (
            <>
              {todays[0] && countdownLabel(timeToMinutes(todays[0].depart), clock.minutes) && (
                <Reveal>
                  <div className="relative mb-7 overflow-hidden rounded-[28px] bg-gradient-to-r from-[var(--navy)] via-[var(--ocean-deep)] to-[var(--ocean)] p-5 text-white shadow-[0_26px_60px_rgba(5,28,54,0.42)] ring-1 ring-[var(--gold)]/35 sm:p-7">
                    <span aria-hidden className="lb-orb pointer-events-none absolute -right-16 -top-24 h-64 w-64 rounded-full bg-[var(--sky)]/25 blur-3xl" />
                    <span aria-hidden className="pointer-events-none absolute -left-10 -bottom-24 h-56 w-56 rounded-full bg-[var(--gold)]/20 blur-3xl" />
                    <span aria-hidden className="pointer-events-none absolute inset-3 rounded-[20px] border border-white/15" />
                    <WaveMotif className="pointer-events-none absolute -bottom-1 right-4 h-6 w-56 text-[var(--sky)]/50" />
                    <div className="relative flex flex-wrap items-center gap-4">
                      <span className="lb-float flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--gold)] text-[#3a2c07] shadow-lg">
                        <Ship size={24} aria-hidden />
                      </span>
                      <span className="min-w-40 flex-1">
                        <span className="block text-[10px] font-bold uppercase tracking-[0.22em] text-[var(--gold)]">
                          {tr("Next departure", "পরের ছাড়ার সময়")} · {fmtTime(todays[0].depart)}
                        </span>
                        <span className="font-display block text-xl font-extrabold leading-snug sm:text-2xl">
                          {todays[0].name}
                        </span>
                        <span className="block text-sm text-white/80">{portLabel(todays[0].from)} → {portLabel(todays[0].to)}{todays[0].stops.length ? ` · ${stopsSummary(todays[0])}` : ""}</span>
                      </span>
                      <span className="rounded-2xl border border-white/20 bg-white/10 px-5 py-3.5 text-right shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] backdrop-blur">
                        <span className="tnum font-display block text-3xl font-extrabold leading-none text-[var(--gold)] sm:text-4xl">
                          {countdownLabel(timeToMinutes(todays[0].depart), clock.minutes)
                            ?.replace("in ", "").replace(/ (ঘণ্টা|মিনিটে).*$/, (m) => m)}
                        </span>
                        <span className="mt-1 block text-[10px] font-bold uppercase tracking-[0.2em] text-white/70">
                          {tr("to departure", "ছাড়তে বাকি")}
                        </span>
                      </span>
                    </div>
                  </div>
                </Reveal>
              )}

              <div className="relative">
                <span aria-hidden
                  className="lb-timeline absolute bottom-6 left-[104px] top-6 hidden w-[3px] rounded-full sm:block" />
                <ul className="space-y-3">
                  {todays.slice(0, 10).map((l, i) => {
                    const cd = countdownLabel(timeToMinutes(l.depart), clock.minutes);
                    const mins = timeToMinutes(l.depart);
                    const soon = mins !== null && mins - clock.minutes <= 60;
                    return (
                      <li key={l.id}>
                        <Reveal delay={Math.min(i, 6) * 70}>
                          <div className="group flex items-stretch gap-3 sm:gap-4">
                            <div className="w-16 shrink-0 pt-4 text-right sm:w-[72px]">
                              <span className="tnum font-display block text-lg font-extrabold leading-tight sm:text-xl">{fmtTime(l.depart)}</span>
                              {l.scheduledDepart && (
                                <span className="tnum block text-[11px] font-semibold text-[var(--dim)] line-through">{fmtTime(l.scheduledDepart)}</span>
                              )}
                              {cd && (
                                <span className={`tnum mt-1.5 inline-block rounded-full px-2 py-0.5 text-[11px] font-bold ${
                                  soon
                                    ? "bg-[var(--gold)] text-[#2e2205]"
                                    : "bg-[var(--surface-2)] text-[var(--ocean)] dark:text-[var(--sky)]"
                                }`}>
                                  {cd}
                                </span>
                              )}
                            </div>
                            <span aria-hidden className="relative z-10 mt-6 hidden shrink-0 sm:block">
                              <span className={`block rounded-full border-[3px] border-[var(--bg)] transition-transform duration-300 group-hover:scale-125 ${
                                i === 0 ? "lb-live-dot h-4 w-4 bg-[var(--gold)]" : "h-3.5 w-3.5 bg-[var(--sky)]"
                              }`} />
                            </span>
                            <div className={`lb-card-lift min-w-0 flex-1 rounded-[22px] border bg-gradient-to-b from-[var(--surface)] to-[var(--surface-2)]/40 p-4 shadow-[0_14px_36px_rgba(10,58,97,0.09)] sm:px-5 sm:py-5 ${
                              i === 0 ? "border-[var(--gold)]/70" : "border-[var(--border)]"
                            }`}>
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                                <span className="font-display min-w-0 flex-1 truncate text-base font-bold sm:text-lg">{l.name}</span>
                                {i === 0 && (
                                  <span className="rounded-full bg-[var(--gold)] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#2e2205]">{tr("Next", "পরেরটি")}</span>
                                )}
                                <VerifiedBadge />
                                <button type="button" className={`${btnPrimary} shrink-0`} onClick={() => ctx.startBooking(l)}>
                                  {tr("Book", "টিকিট কাটুন")} <ArrowRight size={15} aria-hidden className="transition-transform duration-300 group-hover:translate-x-0.5" />
                                </button>
                              </div>
                              <div className="mt-2 flex min-w-0 items-center gap-2 text-sm sm:gap-2.5">
                                <span className="flex min-w-0 items-center gap-1 font-semibold">
                                  <MapPin size={14} aria-hidden className="shrink-0 text-[var(--sky)]" />
                                  <span className="truncate">{portLabel(l.from)}</span>
                                </span>
                                <span aria-hidden className="lb-route-line" />
                                <Ship size={15} aria-hidden className="hidden shrink-0 text-[var(--ocean)] transition-transform duration-500 group-hover:translate-x-1 dark:text-[var(--sky)] sm:block" />
                                <span aria-hidden className="lb-route-line hidden sm:block" />
                                <span className="min-w-0 truncate font-semibold">{portLabel(l.to)}</span>
                                {l.arrive && <span className="tnum hidden shrink-0 text-xs text-[var(--dim)] md:inline">{tr("arrives", "পৌঁছায়")} {fmtTime(l.arrive)}</span>}
                              </div>
                              <p className="mt-1.5 text-xs text-[var(--dim)]">
                                {companyLabel(l.company)}
                                {l.stops.length ? ` · ${stopsSummary(l)}` : ""}
                                {l.arrive ? <span className="tnum md:hidden"> · {tr("arrives", "পৌঁছায়")} {fmtTime(l.arrive)}</span> : null}
                                {l.journeyDate ? ` · ${fmtDate(l.journeyDate)}` : ""}
                              </p>
                              {l.scheduledDepart && (
                                <p className="mt-1 text-xs font-semibold text-amber-700 dark:text-amber-300">
                                  {tr("Delayed — revised departure", "দেরি হচ্ছে — সংশোধিত ছাড়ার সময়")} {fmtTime(l.depart)}
                                  {l.delayNote ? ` · ${l.delayNote}` : ""}
                                </p>
                              )}
                            </div>
                          </div>
                        </Reveal>
                      </li>
                    );
                  })}
                </ul>
              </div>
              {departedCount > 0 && (
                <Reveal>
                  <p className="mt-4 flex items-center gap-2 text-xs text-[var(--dim)]">
                    <CheckCircle2 size={14} aria-hidden className="shrink-0 text-[var(--sky)]" />
                    {tr(
                      `${departedCount} launch${departedCount === 1 ? "" : "es"} already departed today and removed from this list.`,
                      `আজ ইতিমধ্যে ${num(departedCount)}টি লঞ্চ ছেড়ে গেছে এবং এই তালিকা থেকে সরে গেছে।`,
                    )}
                  </p>
                </Reveal>
              )}
            </>
          )}
        </section>

        <WaveDivider />
        {/* Featured launches */}
        <section className="relative pt-12">
          <SectionTitle kicker={tr("Featured launches", "বিশেষ লঞ্চ")}
            title={tr("Flagships of the Meghna", "মেঘনার সেরা লঞ্চ")}
            sub={tr("Ranked by the Super Admin — #1 appears first, then #2, #3…", "সুপার অ্যাডমিনের ক্রম অনুযায়ী — প্রথমে ১ নম্বর, তারপর ২, ৩…")} />
          {featured.length === 0 ? (
            <EmptyState icon={<Star size={34} aria-hidden />}
              title={tr("No featured launches yet", "এখনো কোনো বিশেষ লঞ্চ নেই")}
              body={tr("The Super Admin ranks verified launches here (1, 2, 3…). Until a launch is ranked, this section stays empty — explore all launches below.", "সুপার অ্যাডমিন এখানে যাচাই করা লঞ্চগুলোকে ক্রম দেন (১, ২, ৩…)। কোনো লঞ্চকে ক্রম না দেওয়া পর্যন্ত এই অংশ খালি থাকবে — নিচে সব লঞ্চ দেখুন।")}
              action={<button type="button" className={btnPrimary} onClick={() => ctx.go("explore")}>{tr("Explore all launches", "সব লঞ্চ দেখুন")}</button>} />
          ) : (
            <div className="grid gap-5 md:grid-cols-3">
              {featured.map((l, i) => (
                <Reveal key={l.id} delay={i * 90} className="h-full">
                  <LaunchCard ctx={ctx} launch={l} />
                </Reveal>
              ))}
            </div>
          )}
          {featured.length > 0 && (
            <div className="mt-6 text-center">
              <button type="button" className={btnPrimary} onClick={() => ctx.go("explore")}>
                {tr("Explore all launches", "সব লঞ্চ দেখুন")} <ArrowRight size={16} aria-hidden />
              </button>
            </div>
          )}
        </section>

        <WaveDivider />
        {/* Why us */}
        <section className="relative pt-12">
          <Reveal>
            <SectionTitle kicker={tr("Why Launch Bangladesh", "কেন লঞ্চ বাংলাদেশ")}
              title={isBn()
                ? <>নদীপথের যাত্রীদের <span className="lb-grad-text">জন্য তৈরি</span></>
                : <>Built for <span className="lb-grad-text">river travellers</span></>} />
          </Reveal>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { icon: <Compass size={24} aria-hidden />, h: tr("Discover with confidence", "নিশ্চিন্তে খুঁজে নিন"), p: tr("Routes, terminals, cabins and facilities in one place — with verification status shown honestly.", "রুট, ঘাট, কেবিন ও সুযোগ-সুবিধা এক জায়গায় — যাচাইয়ের অবস্থা সততার সঙ্গে দেখানো হয়।") },
              { icon: <Clock size={24} aria-hidden />, h: tr("Schedules at a glance", "এক নজরে সময়সূচি"), p: tr("Departure and arrival times, intermediate ghats and journey duration for every route.", "প্রতিটি রুটের ছাড়া ও পৌঁছানোর সময়, মাঝের ঘাট এবং যাত্রার সময়কাল।") },
              { icon: <Ticket size={24} aria-hidden />, h: tr("Book in minutes", "মিনিটেই টিকিট"), p: tr("Pay online to the company's bKash/Nagad/Rocket number or bank account, or cash on delivery at the ghat — then download your QR e-ticket (PDF / image).", "কোম্পানির বিকাশ/নগদ/রকেট নম্বরে বা ব্যাংক অ্যাকাউন্টে অনলাইনে টাকা দিন, অথবা ঘাটে নগদে দিন — তারপর কিউআর ই-টিকিট (পিডিএফ / ছবি) ডাউনলোড করুন।") },
              { icon: <ShieldCheck size={24} aria-hidden />, h: tr("Security first", "নিরাপত্তাই আগে"), p: tr("Role-based dashboards, company data isolation, audit logs and server-side verification.", "ভূমিকা অনুযায়ী ড্যাশবোর্ড, কোম্পানির তথ্যের আলাদা সুরক্ষা, হিসাবের খাতা ও সার্ভারে যাচাই।") },
            ].map((f, i) => (
              <Reveal key={f.h} delay={i * 90} className="h-full">
                <div className="lb-card-lift group relative h-full overflow-hidden rounded-[28px] border border-[var(--border)] bg-gradient-to-b from-[var(--surface)] to-[var(--surface-2)]/45 p-6 shadow-[0_16px_40px_rgba(10,58,97,0.09)] sm:p-7">
                  <span aria-hidden className="pointer-events-none absolute -right-14 -top-14 h-40 w-40 rounded-full bg-[var(--sky)]/15 blur-2xl transition-all duration-700 group-hover:bg-[var(--gold)]/25" />
                  <span aria-hidden className="pointer-events-none absolute inset-2.5 rounded-[20px] border border-[var(--border)]/50 transition-colors duration-500 group-hover:border-[var(--gold)]/40" />
                  <span aria-hidden
                    className="absolute inset-x-0 top-0 h-1 origin-left scale-x-0 bg-gradient-to-r from-[var(--sky)] via-[var(--ocean)] to-[var(--gold)] transition-transform duration-500 group-hover:scale-x-100" />
                  <span aria-hidden
                    className="font-display pointer-events-none absolute -right-1 top-1 select-none text-7xl font-extrabold leading-none text-[var(--sky)]/10 transition-colors duration-500 group-hover:text-[var(--gold)]/20">
                    {bnDigits(String(i + 1).padStart(2, "0"))}
                  </span>
                  <span className={`relative flex h-13 w-13 items-center justify-center rounded-[18px] p-3 shadow-lg ring-4 ring-white/50 transition-transform duration-500 group-hover:-rotate-6 group-hover:scale-110 dark:ring-white/10 ${
                    i % 2 === 1
                      ? "bg-gradient-to-br from-[var(--gold)] to-[#b98a3e] text-[#2e2205] shadow-[0_10px_24px_rgba(185,138,62,0.35)]"
                      : "bg-gradient-to-br from-[var(--sky)] to-[var(--ocean)] text-white shadow-[0_10px_24px_rgba(11,90,143,0.35)]"
                  }`}>
                    {f.icon}
                  </span>
                  <h3 className="font-display relative mt-5 text-xl font-extrabold leading-snug tracking-tight">{f.h}</h3>
                  <p className="relative mt-2 text-sm leading-relaxed text-[var(--dim)]">{f.p}</p>
                  <WaveMotif className="mt-5 h-3.5 w-28 text-[var(--sky)]/45 transition-colors duration-500 group-hover:text-[var(--gold)]" />
                </div>
              </Reveal>
            ))}
          </div>
        </section>

        <WaveDivider />
        {/* FAQ + river animation (animation only, no promo text) */}
        <section className="relative grid gap-8 pb-10 pt-12 lg:grid-cols-[1.4fr_1fr] lg:gap-10">
          <div>
            <Reveal>
              <SectionTitle kicker={tr("FAQ", "সাধারণ প্রশ্ন")}
                title={isBn()
                  ? <>প্রশ্নের উত্তর, <span className="lb-grad-text">সততার সঙ্গে</span></>
                  : <>Questions, answered <span className="lb-grad-text">honestly</span></>} />
            </Reveal>
            <div className="space-y-3">
              {(isBn() ? FAQS_BN : FAQS).map((f, i) => {
                const open = faqOpen === i;
                return (
                  <Reveal key={f.q} delay={i * 70}>
                    <div className={`relative overflow-hidden rounded-[22px] border backdrop-blur transition-all duration-300 ${
                      open
                        ? "border-[var(--sky)]/60 bg-gradient-to-br from-[var(--surface)] to-[var(--surface-2)] shadow-[0_16px_36px_rgba(10,58,97,0.14)]"
                        : "border-[var(--border)] bg-[var(--surface)] shadow-[0_8px_24px_rgba(10,58,97,0.05)] hover:border-[var(--sky)]/50"
                    }`}>
                      <span aria-hidden
                        className="absolute inset-y-0 left-0 w-1 origin-top bg-gradient-to-b from-[var(--gold)] to-[var(--sky)] transition-transform duration-500"
                        style={{ transform: open ? "scaleY(1)" : "scaleY(0)" }} />
                      <button type="button" aria-expanded={open}
                        onClick={() => setFaqOpen(open ? null : i)}
                        className="flex w-full items-center gap-3 px-5 py-[18px] text-left">
                        <span className={`font-display shrink-0 rounded-full px-2.5 py-1 text-[11px] font-extrabold tracking-wide transition-colors duration-300 ${
                          open ? "bg-[var(--gold)] text-[#2e2205]" : "bg-[var(--surface-2)] text-[var(--ocean)] dark:text-[var(--sky)]"
                        }`}>
                          {tr("Q", "প্রশ্ন")} {num(i + 1)}
                        </span>
                        <span className="min-w-0 flex-1 font-semibold leading-snug">{f.q}</span>
                        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-all duration-500 ${
                          open ? "rotate-180 bg-[var(--ocean)] text-white" : "bg-[var(--surface-2)] text-[var(--ocean)] dark:text-[var(--sky)]"
                        }`}>
                          <ChevronDown size={17} aria-hidden />
                        </span>
                      </button>
                      <div className="grid transition-[grid-template-rows] duration-500 ease-in-out"
                        style={{ gridTemplateRows: open ? "1fr" : "0fr" }}>
                        <div className="overflow-hidden">
                          <p className={`px-5 pb-5 text-sm leading-relaxed text-[var(--dim)] transition-all duration-500 sm:pl-[76px] ${
                            open ? "translate-y-0 opacity-100" : "-translate-y-1.5 opacity-0"
                          }`}>
                            {f.a}
                          </p>
                        </div>
                      </div>
                    </div>
                  </Reveal>
                );
              })}
            </div>
          </div>
          <Reveal delay={120} className="h-full">
            <div className="lb-scene-frame group relative h-full min-h-[420px] overflow-hidden rounded-[32px] lg:min-h-full">
              <SceneArt variant="boat" seed="faq-river" lang={ctx.lang}
                label={tr("Animated wooden boat sailing on the river at dawn", "ভোরে নদীতে চলা কাঠের নৌকার অ্যানিমেশন")}
                className="absolute inset-0 block h-full w-full transition-transform duration-[1600ms] ease-out group-hover:scale-[1.06]" />
              <span aria-hidden className="lb-corner lb-corner-tl" />
              <span aria-hidden className="lb-corner lb-corner-tr" />
              <span aria-hidden className="lb-corner lb-corner-bl" />
              <span aria-hidden className="lb-corner lb-corner-br" />
              <WaveMotif className="pointer-events-none absolute bottom-7 left-1/2 z-[4] h-4 w-36 -translate-x-1/2 text-[var(--gold)]/90 drop-shadow-[0_2px_8px_rgba(5,28,54,0.6)]" />
            </div>
          </Reveal>
        </section>
      </div>
    </div>
  );
}

function Explore({ ctx }: { ctx: AppCtx }) {
  const [company, setCompany] = useState("all");
  const [acOnly, setAcOnly] = useState(false);
  const [maxFare, setMaxFare] = useState(10000);
  const [nameQuery, setNameQuery] = useState("");
  const [showAllRoutes, setShowAllRoutes] = useState(false);
  const companyOptions = useMemo(() => {
    const names = new Set<string>();
    ctx.launches.forEach((l) => { if (l.company) names.add(l.company); });
    return [...names];
  }, [ctx.launches]);
  const deferredName = useDeferredValue(nameQuery);
  const deferredFare = useDeferredValue(maxFare);
  const results = useMemo(() => ctx.launches.filter((l) => {
    if (!showAllRoutes && !servesSegment(l, ctx.search.from, ctx.search.to)) return false;
    if (company !== "all" && l.company !== company) return false;
    if (acOnly && !l.cabins.some((c) => c.ac)) return false;
    if (Math.min(...l.cabins.map((c) => c.fareBdt)) > deferredFare) return false;
    if (deferredName && !l.name.toLowerCase().includes(deferredName.toLowerCase())) return false;
    return true;
  }), [ctx.launches, ctx.search, company, acOnly, deferredFare, deferredName, showAllRoutes]);
  return (
    <div className="mx-auto max-w-7xl px-4 pt-8">
      <SectionTitle kicker={tr("Explore launches", "লঞ্চ খুঁজুন")}
        title={`${portLabel(ctx.search.from)} → ${portLabel(ctx.search.to)}`}
        sub={tr(
          `Journey date ${fmtDate(ctx.search.date)} · ${ctx.search.passengers} passenger(s). Launches serving any ghat pair on the route are shown, with the company's own name, terminals, schedule and fares exactly as published.`,
          `যাত্রার তারিখ ${fmtDate(ctx.search.date)} · ${num(ctx.search.passengers)} জন যাত্রী। রুটের যেকোনো দুই ঘাটের মধ্যে চলা লঞ্চ দেখানো হচ্ছে — কোম্পানির নিজের নাম, ঘাট, সময়সূচি ও ভাড়া হুবহু প্রকাশ করা অনুযায়ী।`,
        )} />
      <SearchBar ctx={ctx} />
      <div className={`${cardCls} mt-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5`}>
        <div>
          <label className={labelCls} htmlFor="f-name">{tr("Launch name", "লঞ্চের নাম")}</label>
          <input id="f-name" className={inputCls} placeholder={tr("e.g. Meghna", "যেমন: মেঘনা")} value={nameQuery}
            onChange={(e) => setNameQuery(e.target.value)} />
        </div>
        <div>
          <label className={labelCls} htmlFor="f-company">{tr("Company", "কোম্পানি")}</label>
          <select id="f-company" className={inputCls} value={company} onChange={(e) => setCompany(e.target.value)}>
            <option value="all">{tr("All companies", "সব কোম্পানি")}</option>
            {companyOptions.map((name) => <option key={name} value={name}>{companyLabel(name)}</option>)}
          </select>
        </div>
        <div>
          <label className={labelCls} htmlFor="f-fare">{tr("Max fare", "সর্বোচ্চ ভাড়া")}: {bdt(maxFare)}</label>
          <input id="f-fare" type="range" min={200} max={10000} step={100} value={maxFare}
            onChange={(e) => setMaxFare(Number(e.target.value))} className="w-full accent-[var(--ocean)]" />
        </div>
        <label className="flex items-center gap-2 self-end pb-2 text-sm font-medium">
          <input type="checkbox" checked={acOnly} onChange={(e) => setAcOnly(e.target.checked)}
            className="h-4 w-4 accent-[var(--ocean)]" />
          {tr("AC cabins available", "এসি কেবিন আছে")}
        </label>
        <label className="flex items-center gap-2 self-end pb-2 text-sm font-medium">
          <input type="checkbox" checked={showAllRoutes} onChange={(e) => setShowAllRoutes(e.target.checked)}
            className="h-4 w-4 accent-[var(--ocean)]" />
          {tr("Show all routes", "সব রুট দেখান")}
        </label>
      </div>
      <p className="mt-5 text-sm text-[var(--dim)]" role="status">
        {tr(
          `${results.length} launch${results.length === 1 ? "" : "es"} found`,
          `${num(results.length)}টি লঞ্চ পাওয়া গেছে`,
        )}
        {results.length
          ? tr(" · all from verified companies", " · সবই যাচাই করা কোম্পানির")
          : ""}
      </p>
      {results.length === 0 ? (
        <div className="mt-4">
          <EmptyState icon={<Ship size={34} aria-hidden />}
            title={ctx.launches.length === 0
              ? tr("No launches published yet", "এখনো কোনো লঞ্চ প্রকাশিত হয়নি")
              : tr("No launches match", "কোনো লঞ্চ মেলেনি")}
            body={ctx.launches.length === 0
              ? tr("No verified company has published a launch yet. Companies register first and need Super Admin approval; their real launches, schedules and fares will then appear here.", "এখনো কোনো যাচাই করা কোম্পানি লঞ্চ প্রকাশ করেনি। কোম্পানি প্রথমে নিবন্ধন করে সুপার অ্যাডমিনের অনুমোদন নেয়; তারপর তাদের আসল লঞ্চ, সময়সূচি ও ভাড়া এখানে আসবে।")
              : tr("Try another pair of ghats, raise the fare limit, or show all routes.", "অন্য দুটি ঘাট দিয়ে চেষ্টা করুন, ভাড়ার সীমা বাড়ান, অথবা সব রুট দেখান।")}
            action={<button type="button" className={btnPrimary} onClick={() => setShowAllRoutes(true)}>{tr("Show all routes", "সব রুট দেখান")}</button>} />
        </div>
      ) : (
        <div className="mt-4 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {results.map((l) => <LaunchCard key={l.id} ctx={ctx} launch={l} />)}
        </div>
      )}
    </div>
  );
}

function LaunchDetail({ ctx }: { ctx: AppCtx }) {
  if (!ctx.selectedLaunch) {
    return (
      <div className="mx-auto max-w-3xl px-4 pt-10">
        <EmptyState icon={<Ship size={34} aria-hidden />}
          title={tr("No launch selected", "কোনো লঞ্চ বেছে নেওয়া হয়নি")}
          body={tr("Choose a launch from the list to see its route, schedule, cabins, fares and payment options.", "রুট, সময়সূচি, কেবিন, ভাড়া ও পেমেন্টের উপায় দেখতে তালিকা থেকে একটি লঞ্চ বেছে নিন।")}
          action={<button type="button" className={btnPrimary} onClick={() => ctx.go("explore")}>{tr("Explore launches", "লঞ্চ খুঁজুন")}</button>} />
      </div>
    );
  }
  return <LaunchDetailInner key={ctx.selectedLaunch.id} ctx={ctx} l={ctx.selectedLaunch} />;
}

function LaunchDetailInner({ ctx, l }: { ctx: AppCtx; l: Launch }) {
  const queryClient = useQueryClient();
  const [rating, setRating] = useState(5);
  const [reviewBody, setReviewBody] = useState("");
  const [reviewKind, setReviewKind] = useState<"review" | "complaint">("review");
  const [reviewAuthor, setReviewAuthor] = useState(ctx.userName === "Traveller" ? "" : ctx.userName);
  const [reviewPhone, setReviewPhone] = useState(ctx.state?.profile.phone ?? "");
  // Inside the launch page the company's uploaded REAL photo is primary —
  // the animation is only the card/hero thumbnail. The animation shows
  // inside only when no real photo was uploaded (labelled as animation),
  // or when the passenger taps its thumbnail.
  const [gallery, setGallery] = useState<SceneVariant>(l.image);
  const [photo, setPhoto] = useState<PhotoKind | null>(
    () => (l.photos?.main ? "main" : null));
  useEffect(() => {
    setPhoto(l.photos?.main ? "main" : null);
    setGallery(l.image);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [l.id]);
  const photoUrl = photo ? l.photos?.[photo] : undefined;
  const routeKey = `${l.from}->${l.to}`;
  const isFav = ctx.state?.favorites.some((f) => f.routeKey === routeKey) ?? false;
  const favMut = useMutation({
    mutationFn: () => api.toggleFavorite({ routeKey, fromPort: l.from, toPort: l.to, ...tok() }),
    onSuccess: (r) => {
      ctx.toast(r.favorited
        ? tr("Route saved to favorites.", "রুটটি পছন্দের তালিকায় রাখা হয়েছে।")
        : tr("Route removed from favorites.", "রুটটি পছন্দের তালিকা থেকে সরানো হয়েছে।"));
      queryClient.invalidateQueries({ queryKey: ["state"] });
    },
  });
  const reviewMut = useMutation({
    mutationFn: () => api.addReview({
      launchId: l.id, companyLaunchId: l.companyLaunchId,
      launchName: l.name, author: reviewAuthor.trim(),
      passengerPhone: reviewPhone.trim(), kind: reviewKind,
      rating: reviewKind === "review" ? rating : 0, body: reviewBody.trim(),
      ...tok(),
    }),
    onSuccess: () => {
      setReviewBody("");
      ctx.toast(reviewKind === "complaint"
        ? tr("Complaint sent — the Admin and the owning company will see it.", "অভিযোগ পাঠানো হয়েছে — অ্যাডমিন ও ওই লঞ্চের কোম্পানি দেখতে পাবে।")
        : tr("Thanks — your review was sent to the Admin and the owning company.", "ধন্যবাদ — আপনার রিভিউ অ্যাডমিন ও ওই লঞ্চের কোম্পানির কাছে পাঠানো হয়েছে।"));
      queryClient.invalidateQueries({ queryKey: ["company-reviews"] });
      queryClient.invalidateQueries({ queryKey: ["admin-reviews"] });
      queryClient.invalidateQueries({ queryKey: ["state"] });
    },
    onError: (e) => ctx.toast(errText(e, "Could not send. Please try again.", "পাঠানো যায়নি। আবার চেষ্টা করুন।")),
  });
  const reviews = (ctx.state?.reviews ?? []).filter((r) => r.launchName === l.name);
  return (
    <div className="mx-auto max-w-7xl px-4 pt-8">
      <button type="button" className="mb-4 text-sm font-semibold text-[var(--ocean)] dark:text-[var(--sky)]"
        onClick={() => ctx.go("explore")}>
        ← {tr("Back to launches", "লঞ্চের তালিকায় ফিরুন")}
      </button>
      <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        <div>
          <div className="relative overflow-hidden rounded-3xl">
            {photo && photoUrl ? (
              <img src={photoUrl} decoding="async" alt={tr(`Real photo of ${l.name}`, `${l.name}-এর আসল ছবি`)}
                className="block h-80 w-full object-cover sm:h-96" />
            ) : (
              <SceneArt variant={gallery} seed={l.id} {...shipProps(l)}
                label={tr(`Animated scene of ${l.name}`, `${l.name}-এর অ্যানিমেশন`)}
                className="block h-80 w-full sm:h-96" />
            )}
            <span className="absolute left-4 top-4 flex gap-2">
              <VerifiedBadge />
            </span>
            <span className="absolute bottom-4 left-4 inline-flex items-center gap-1.5 rounded-full bg-[var(--navy)]/88 px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-white">
              {photo && photoUrl ? (
                <><Camera size={12} aria-hidden /> {tr("Real photo", "আসল ছবি")}{photo === "main"
                  ? tr(" — uploaded by the company", " — কোম্পানির দেওয়া")
                  : ` — ${PHOTO_KINDS.find((x) => x.kind === photo) ? (isBn() ? PHOTO_KINDS.find((x) => x.kind === photo)?.labelBn : PHOTO_KINDS.find((x) => x.kind === photo)?.label) : photo}`}</>
              ) : l.photos?.main ? (
                <>{tr("Animation", "অ্যানিমেশন")}</>
              ) : (
                <>{tr("Animation — real photo not uploaded yet", "অ্যানিমেশন — আসল ছবি এখনো দেওয়া হয়নি")}</>
              )}
            </span>
          </div>
          <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={tr("Launch gallery", "লঞ্চের ছবি")}>
            {PHOTO_KINDS.filter(({ kind }) => l.photos?.[kind]).map(({ kind, label, labelBn }) => (
              <button key={kind} type="button" onClick={() => setPhoto(kind)}
                aria-label={tr(`Show real photo: ${label}`, `আসল ছবি দেখুন: ${labelBn}`)} aria-pressed={photo === kind}
                className={`relative overflow-hidden rounded-xl border-2 ${photo === kind ? "border-[var(--gold)]" : "border-transparent"}`}>
                <img src={l.photos?.[kind]} alt="" loading="lazy" decoding="async" className="block h-16 w-24 object-cover" />
                <span className="absolute bottom-1 left-1 rounded bg-[var(--navy)]/85 px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">
                  {kind === "main" ? tr("REAL PHOTO", "আসল ছবি") : tr(`${kind} CABIN`, `${kind === "single" ? "সিঙ্গেল" : kind === "double" ? "ডাবল" : kind === "family" ? "ফ্যামিলি" : "ভিআইপি"} কেবিন`)}
                </span>
              </button>
            ))}
            <button type="button" onClick={() => setPhoto(null)}
              aria-label={tr("Show launch animation", "লঞ্চের অ্যানিমেশন দেখুন")} aria-pressed={!photo}
              className={`relative overflow-hidden rounded-xl border-2 ${!photo ? "border-[var(--gold)]" : "border-transparent"}`}>
              <SceneArt variant={gallery} seed={l.id} {...shipProps(l)}
                label="" className="block h-16 w-24" />
              <span className="absolute bottom-1 left-1 rounded bg-[var(--navy)]/85 px-1.5 py-0.5 text-[10px] font-bold text-white">{tr("ANIMATION", "অ্যানিমেশন")}</span>
            </button>
            {!l.photos?.main && SCENE_VARIANTS.filter((k) => k !== gallery).slice(0, 2).map((k) => (
              <button key={k} type="button" onClick={() => { setGallery(k); setPhoto(null); }}
                aria-label={tr(`Show ${k} illustration`, "অন্য অ্যানিমেশন দেখুন")}
                className="overflow-hidden rounded-xl border-2 border-transparent">
                <SceneArt variant={k} seed={l.id} {...shipProps(l)}
                  label="" className="block h-16 w-24" />
              </button>
            ))}
          </div>
          {!l.photos?.main && (
            <p className="mt-2 text-xs text-[var(--dim)]">
              {tr(
                "The company has not uploaded a real photo of this launch yet, so the labelled animation above stands in — once they upload one, the real photo becomes the main picture here.",
                "কোম্পানি এখনো এই লঞ্চের আসল ছবি দেয়নি, তাই ওপরে চিহ্নিত অ্যানিমেশনটি আছে — ছবি দিলেই আসল ছবিটিই এখানে প্রধান ছবি হবে।",
              )}
            </p>
          )}
          <div className="mt-6 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="font-display text-4xl font-bold">{l.name}</h1>
              <p className="mt-1 text-sm text-[var(--dim)]">
                {tr(`${companyLabel(l.company)} · Verified by Super Admin · Capacity ${l.capacity}`, `${companyLabel(l.company)} · সুপার অ্যাডমিন যাচাই করেছেন · ধারণক্ষমতা ${num(l.capacity)}`)}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {l.reviewCount > 0 && <Stars rating={l.rating} />}
              <button type="button" className={btnGhost} onClick={() => favMut.mutate()}
                aria-pressed={isFav}>
                <Heart size={16} aria-hidden className={isFav ? "fill-red-500 text-red-500" : ""} />
                {isFav ? tr("Saved route", "রুট রাখা আছে") : tr("Save route", "রুট রাখুন")}
              </button>
            </div>
          </div>
          {l.blurb
            ? <p className="mt-4 leading-relaxed text-[var(--dim)]">{l.blurb}</p> : null}

          <div className={`${cardCls} mt-6 p-5`}>
            <h2 className="font-display text-xl font-bold">
              {tr("Route & schedule", "রুট ও সময়সূচি")} <VerifiedBadge />
            </h2>
            <p className="mt-1 text-xs text-[var(--dim)]">
              {tr(
                "Every ghat on this route, in sailing order. You can book between any two ghats.",
                "এই রুটের প্রতিটি ঘাট, যাত্রার ক্রম অনুযায়ী। যেকোনো দুই ঘাটের মধ্যে টিকিট কাটতে পারবেন।",
              )}
            </p>
            <ol className="relative mt-5 space-y-0" aria-label={tr("Route ghats", "রুটের ঘাটসমূহ")}>
              {routePoints(l).map((pt, i, arr) => {
                const first = i === 0;
                const last = i === arr.length - 1;
                return (
                  <li key={`${pt.name}-${i}`} className="relative flex gap-4 pb-5 last:pb-0">
                    {!last && (
                      <span aria-hidden
                        className="lb-timeline absolute bottom-0 left-[7px] top-5 w-[3px] rounded-full" />
                    )}
                    <span aria-hidden
                      className={`lb-stop-dot relative z-10 mt-1 h-[17px] w-[17px] shrink-0 rounded-full border-[3px] border-[var(--surface)] ${
                        first ? "bg-[var(--gold)]" : last ? "bg-[var(--ocean)]" : "bg-[var(--sky)]"}`} />
                    <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-0.5">
                      <strong className="text-[15px]">{portLabel(pt.name)}</strong>
                      {pt.time && (
                        <span className="tnum rounded-full bg-[var(--surface-2)] px-2 py-0.5 text-xs font-bold">
                          {fmtTime(pt.time)}
                        </span>
                      )}
                      <span className="text-xs text-[var(--dim)]">
                        {first
                          ? tr("Departure terminal", "ছাড়ার ঘাট")
                          : last
                            ? tr("Destination terminal", "গন্তব্যের ঘাট")
                            : tr(`Intermediate ghat ${i}`, `মাঝের ঘাট ${num(i)}`)}
                        {PORT_BN[pt.name] ? ` · ${terminalLabel(pt.name)}` : ""}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ol>
            {l.scheduledDepart && (
              <p className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm font-semibold text-amber-900">
                {tr("Delayed: scheduled", "দেরি হচ্ছে: নির্ধারিত")} {fmtTime(l.scheduledDepart)}
                {tr(", revised departure", ", সংশোধিত ছাড়ার সময়")} {fmtTime(l.depart)}
                {l.delayNote ? ` — ${l.delayNote}` : ""} ({tr("updated by", "হালনাগাদ করেছে")} {companyLabel(l.company)})
              </p>
            )}
            <p className="mt-3 text-sm text-[var(--dim)]">
              {l.journeyDate
                ? `${tr("Journey date", "যাত্রার তারিখ")}: ${fmtDate(l.journeyDate)} · `
                : ""}
              {tr(`Published by ${companyLabel(l.company)} exactly as written`, `${companyLabel(l.company)}-এর দেওয়া তথ্য হুবহু`)}
              {l.routeBoard ? <> · {tr("route board", "রুট বোর্ড")}: <strong className="text-[var(--text)]">{l.routeBoard}</strong></> : null}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" className={btnPrimary} onClick={() => ctx.startBooking(l)}>
                <Ticket size={15} aria-hidden /> {tr("Book this launch", "এই লঞ্চের টিকিট কাটুন")}
              </button>
            </div>
          </div>

          <div className={`${cardCls} mt-5 p-5`}>
            {l.facilities.length > 0 && (
              <>
                <h2 className="font-display text-xl font-bold">{tr("Facilities", "সুযোগ-সুবিধা")}</h2>
                <div className="mt-3 flex flex-wrap gap-2">
                  {l.facilities.map((f) => (
                    <span key={f} className="rounded-full bg-[var(--surface-2)] px-3 py-1 text-xs font-medium">{facilityLabel(f)}</span>
                  ))}
                </div>
              </>
            )}
            <h2 className={`font-display text-xl font-bold ${l.facilities.length ? "mt-6" : ""}`}>
              {tr("Cabins & fares", "কেবিন ও ভাড়া")}
            </h2>
            {l.inventory && (
              <p className="tnum mt-2 text-sm text-[var(--dim)]">
                {tr("Passenger capacity", "যাত্রী ধারণক্ষমতা")} <strong className="text-[var(--text)]">{num(l.capacity)}</strong>
                {l.inventory.deckCount > 0 && <> · {tr("deck tickets", "ডেক টিকিট")} <strong className="text-[var(--text)]">{num(l.inventory.deckCount)}</strong></>}
                {l.inventory.seatTotal > 0 && <> · {tr("bus seats", "বাস সিট")} <strong className="text-[var(--text)]">{num(l.inventory.seatTotal)}</strong> (A1–{seatLabelsFor(l.inventory.seatTotal, l.inventory.seatsPerRow).at(-1)})</>}
                {l.inventory.sofaTotal > 0 && <> · {tr("sofa zone", "সোফা জোন")} <strong className="text-[var(--text)]">{num(l.inventory.sofaTotal)}</strong> (S1–S{num(l.inventory.sofaTotal)})</>}
                {cabinGroupRoomCount(l.inventory.vip) > 0 && <> · {tr("VIP cabins", "ভিআইপি কেবিন")} <strong className="text-[var(--text)]">{num(cabinGroupRoomCount(l.inventory.vip))}</strong></>}
              </p>
            )}
            {[...new Set(l.cabins.map((c) => c.baseCategory))].map((base) => (
              <div key={base} className="mt-4">
                <h3 className="font-display flex items-center gap-2 text-sm font-extrabold uppercase tracking-wide text-[var(--ocean)] dark:text-[var(--sky)]">
                  {baseCategoryLabel(base)}
                  <span aria-hidden className="h-px flex-1 bg-gradient-to-r from-[var(--gold)]/70 to-transparent" />
                </h3>
                <ul className="divide-y divide-[var(--border)]">
                  {l.cabins.filter((c) => c.baseCategory === base).map((c) => {
                  const cabinPhoto = c.photoKind ? l.photos?.[c.photoKind] : undefined;
                  return (
                  <li key={c.category}>
                    <button type="button"
                      onClick={() => { if (c.photoKind && cabinPhoto) setPhoto(c.photoKind); }}
                      aria-label={cabinPhoto ? tr(`Show ${c.category} photo`, `${categoryLabel(c.category)}-এর ছবি দেখুন`) : categoryLabel(c.category)}
                      className="flex w-full flex-wrap items-center gap-2 py-3 text-left text-sm">
                      {cabinPhoto ? (
                        <img src={cabinPhoto} alt="" loading="lazy" decoding="async" className="h-11 w-16 shrink-0 rounded-lg object-cover" />
                      ) : (
                        <BedDouble size={17} className="shrink-0 text-[var(--sky)]" aria-hidden />
                      )}
                      <span className="min-w-44 flex-1">
                        <span className="block font-semibold">{categoryLabel(c.category)}</span>
                        <span className="block text-xs text-[var(--dim)]">
                          {c.kind === "deck" && tr(`${c.totalCount ?? c.seatsLeft} deck tickets · per passenger`, `${num(c.totalCount ?? c.seatsLeft)}টি ডেক টিকিট · জনপ্রতি`)}
                          {c.kind === "seat" && tr(`${c.totalCount ?? c.seatsLeft} numbered seats — choose yours (e.g. B5) · per passenger`, `${num(c.totalCount ?? c.seatsLeft)}টি নম্বরযুক্ত সিট — নিজেরটি বেছে নিন (যেমন B5) · জনপ্রতি`)}
                          {c.kind === "sofa" && tr(`${c.totalCount ?? c.seatsLeft} sofas (S1–S${c.totalCount ?? c.seatsLeft}) — choose yours · per passenger`, `${num(c.totalCount ?? c.seatsLeft)}টি সোফা (S1–S${num(c.totalCount ?? c.seatsLeft)}) — নিজেরটি বেছে নিন · জনপ্রতি`)}
                          {c.kind === "cabin" && c.rooms && (
                            <>{tr("Floor", "তলা")} {num(c.floor ?? 0)} · {tr("rooms", "রুম")} {c.rooms.join(", ")} · {tr(`sleeps ${c.sleeps}`, `${num(c.sleeps)} জন থাকতে পারবে`)}
                            {c.balcony ? tr(" · balcony", " · বারান্দা") : ""}{c.attachedWashroom ? tr(" · attached washroom", " · সংযুক্ত ওয়াশরুম") : ""}
                            {!c.balcony && !c.attachedWashroom ? tr(" · no washroom/balcony", " · ওয়াশরুম/বারান্দা নেই") : ""} · {tr("fare per room", "রুমপ্রতি ভাড়া")}</>
                          )}
                          {c.kind === "cabin" && !c.rooms && tr(`sleeps ${c.sleeps} · ${c.ac ? "AC" : "Non-AC"}`, `${num(c.sleeps)} জন · ${c.ac ? "এসি" : "নন-এসি"}`)}
                          {cabinPhoto ? tr(" · tap to see photo", " · ছবি দেখতে চাপ দিন") : ""}
                        </span>
                      </span>
                      <span className="tnum font-bold">{bdt(c.fareBdt)}</span>
                    </button>
                  </li>
                  );

                  })}
                </ul>
              </div>
            ))}
          </div>

          <div className={`${cardCls} mt-5 p-5`}>
            <h2 className="font-display text-xl font-bold">{tr("Passenger reviews & complaints", "যাত্রীদের রিভিউ ও অভিযোগ")}</h2>
            {reviews.length === 0 ? (
              <p className="mt-2 text-sm text-[var(--dim)]">
                {tr(
                  "No passenger reviews yet for this launch. Be the first below.",
                  "এই লঞ্চের জন্য এখনো কোনো যাত্রীর রিভিউ নেই। নিচে প্রথমটি লিখুন।",
                )}
              </p>
            ) : (
              <ul className="mt-3 space-y-4">
                {reviews.map((r) => (
                  <li key={r.id}>
                    <div className="flex items-center gap-2 text-sm">
                      <strong>{r.author}</strong> <Stars rating={r.rating} />
                      <span className="text-xs text-[var(--dim)]">{fmtDate(r.createdAt)}</span>
                    </div>
                    <p className="mt-1 text-sm text-[var(--dim)]">{r.body}</p>
                  </li>
                ))}
              </ul>
            )}
            <form className="mt-5 grid gap-3" onSubmit={(e) => {
              e.preventDefault();
              if (reviewAuthor.trim().length < 2) { ctx.toast(tr("Enter your name.", "আপনার নাম লিখুন।")); return; }
              if (!/^01[3-9]\d{8}$/.test(reviewPhone.trim())) {
                ctx.toast(tr("Enter your 11-digit mobile number so the Admin can contact you.", "আপনার ১১ সংখ্যার মোবাইল নম্বর দিন, যাতে অ্যাডমিন যোগাযোগ করতে পারে।"));
                return;
              }
              if (reviewBody.trim().length >= 3) reviewMut.mutate();
            }}>
              <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={tr("Review or complaint", "রিভিউ বা অভিযোগ")}>
                {([["review", tr("Review", "রিভিউ")], ["complaint", tr("Complaint", "অভিযোগ")]] as const).map(([value, label]) => (
                  <button key={value} type="button" role="radio" aria-checked={reviewKind === value}
                    onClick={() => setReviewKind(value)}
                    className={`rounded-xl border-2 px-3 py-2.5 text-sm font-bold transition ${
                      reviewKind === value ? "border-[var(--gold)] bg-[var(--gold)]/10" : "border-[var(--border)]"}`}>
                    {label}
                  </button>
                ))}
              </div>
              <p className="text-xs text-[var(--dim)]">
                {tr(
                  `Sent to the Super Admin and ${companyLabel(l.company)}. The company sees your name only; the Admin also sees your mobile number to contact you if needed. Complaints are not shown publicly.`,
                  `সুপার অ্যাডমিন ও ${companyLabel(l.company)}-এর কাছে যাবে। কোম্পানি শুধু আপনার নাম দেখবে; অ্যাডমিন প্রয়োজনে যোগাযোগের জন্য মোবাইল নম্বরও দেখবে। অভিযোগ প্রকাশ্যে দেখানো হয় না।`,
                )}
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className={labelCls} htmlFor="rv-author">{tr("Your name", "আপনার নাম")}</label>
                  <input id="rv-author" {...FIELDS.addReview.author} className={inputCls} value={reviewAuthor}
                    onChange={(e) => setReviewAuthor(e.target.value)} placeholder={tr("Full name", "পুরো নাম")} autoComplete="name" />
                </div>
                <div>
                  <label className={labelCls} htmlFor="rv-phone">{tr("Mobile number (Admin only)", "মোবাইল নম্বর (শুধু অ্যাডমিন দেখবে)")}</label>
                  <input id="rv-phone" {...FIELDS.addReview.passengerPhone} className={inputCls} value={reviewPhone}
                    onChange={(e) => setReviewPhone(e.target.value.replace(/[^\d]/g, "").slice(0, 11))}
                    placeholder={tr("11-digit mobile number", "১১ সংখ্যার মোবাইল নম্বর")} inputMode="numeric" autoComplete="tel" />
                </div>
              </div>
              {reviewKind === "review" && (
                <div>
                  <label className={labelCls} htmlFor="rv-rating">{tr("Your rating", "আপনার রেটিং")}</label>
                  <select id="rv-rating" className={inputCls} value={rating}
                    onChange={(e) => setRating(Number(e.target.value))}>
                    {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{tr(`${n} star${n > 1 ? "s" : ""}`, `${num(n)} তারকা`)}</option>)}
                  </select>
                </div>
              )}
              <div>
                <label className={labelCls} htmlFor="rv-body">
                  {reviewKind === "complaint" ? tr("Your complaint", "আপনার অভিযোগ") : tr("Your review", "আপনার রিভিউ")}
                </label>
                <textarea id="rv-body" {...FIELDS.addReview.body} className={inputCls} rows={3} value={reviewBody}
                  onChange={(e) => setReviewBody(e.target.value)}
                  placeholder={reviewKind === "complaint"
                    ? tr("What went wrong? Date, cabin/seat and details help the Admin follow up.", "কী সমস্যা হয়েছিল? তারিখ, কেবিন/সিট ও বিস্তারিত লিখলে অ্যাডমিনের খোঁজ নিতে সুবিধা হবে।")
                    : tr("How was the journey, cabin and crew?", "যাত্রা, কেবিন ও কর্মীরা কেমন ছিল?")} />
              </div>
              <button type="submit" className={`${btnPrimary} justify-self-start`}
                disabled={reviewMut.isPending || reviewBody.trim().length < 3}>
                {reviewKind === "complaint" ? tr("Send complaint", "অভিযোগ পাঠান") : tr("Post review", "রিভিউ পাঠান")}
              </button>
            </form>
          </div>
        </div>

        <aside className="space-y-5">
          <div className={`${cardCls} p-5`}>
            <h2 className="font-display text-xl font-bold">{tr("Company", "কোম্পানি")}</h2>
            <p className="mt-2 flex items-center gap-2 text-sm font-semibold">
              <Building2 size={16} className="text-[var(--sky)]" aria-hidden /> {companyLabel(l.company)}
            </p>
            <p className="mt-2 text-sm text-[var(--dim)]">
              {tr("This company was approved by the Super Admin, and this launch was verified before ticket sales. Your ticket goes to this company for approval; the Super Admin oversees it.", "এই কোম্পানিকে সুপার অ্যাডমিন অনুমোদন দিয়েছেন এবং টিকিট বিক্রির আগে এই লঞ্চটি যাচাই করা হয়েছে। আপনার টিকিট অনুমোদনের জন্য এই কোম্পানির কাছেই যাবে; সুপার অ্যাডমিন তদারকি করেন।")}
            </p>
          </div>
          <div className={`${cardCls} p-5`}>
            <h2 className="font-display flex items-center gap-2 text-xl font-bold">
              <Wallet size={20} className="text-[var(--sky)]" aria-hidden />
              {tr("Payment options", "পেমেন্টের উপায়")}
            </h2>
            <div className="mt-3"><PaymentBadges payment={l.payment} /></div>
            {l.payment.numbers.length > 0 && (
              <ul className="mt-3 space-y-2.5">
                {l.payment.numbers.map((n) => (
                  <li key={n.number} className="rounded-2xl bg-[var(--surface-2)]/70 p-3">
                    <span className="tnum block text-lg font-extrabold tracking-wide">{bnDigits(n.number)}</span>
                    <span className="mt-1 flex flex-wrap gap-1.5">
                      {PAYMENT_METHODS.filter((m) => n[m.key]).map((m) => (
                        <span key={m.key} className="rounded-full px-2 py-0.5 text-[11px] font-bold text-white"
                          style={{ backgroundColor: m.brand }}>
                          ✓ {isBn() ? m.labelBn : m.label}
                        </span>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {hasBankPayment(l.payment) && (
              <div className="mt-3 rounded-2xl bg-[var(--surface-2)]/70 p-3 text-sm">
                <p className="flex items-center gap-1.5 font-bold">
                  <Landmark size={15} className="text-[var(--sky)]" aria-hidden />
                  {l.payment.bank.bankName}
                </p>
                <p className="tnum mt-1">{tr("Account", "অ্যাকাউন্ট")}: <strong>{l.payment.bank.accountNumber}</strong></p>
                {l.payment.bank.accountName && <p>{tr("Account name", "অ্যাকাউন্টের নাম")}: {l.payment.bank.accountName}</p>}
                {l.payment.bank.branch && <p>{tr("Branch", "শাখা")}: {l.payment.bank.branch}</p>}
              </div>
            )}
            {l.payment.cashOnDelivery && (
              <p className="mt-3 flex items-start gap-2 rounded-2xl border border-emerald-300 bg-emerald-50 p-3 text-sm font-medium text-emerald-900">
                <Banknote size={17} className="mt-0.5 shrink-0" aria-hidden />
                {tr("Cash on delivery: book now, pay cash at the ghat or on the launch before boarding.", "ক্যাশ অন ডেলিভারি: এখন বুক করুন, ওঠার আগে ঘাটে বা লঞ্চে নগদ টাকা দিন।")}
              </p>
            )}
            {!hasOnlinePayment(l.payment) && !l.payment.cashOnDelivery && (
              <p className="mt-3 text-sm text-[var(--dim)]">
                {tr("The company has not set up payment for this launch yet.", "কোম্পানি এখনো এই লঞ্চের পেমেন্ট ব্যবস্থা বসায়নি।")}
              </p>
            )}
            <p className="mt-3 text-xs leading-relaxed text-[var(--dim)]">
              {tr("Online: pay to the number above, then submit the Transaction ID at checkout. The company approves your ticket after matching it.", "অনলাইনে: উপরের নম্বরে টাকা পাঠিয়ে চেকআউটে ট্রানজেকশন আইডি জমা দিন। মিলিয়ে দেখে কোম্পানি আপনার টিকিট অনুমোদন করবে।")}
            </p>
            <div className="mt-4"><SupportEmail /></div>
          </div>
          <div className="overflow-hidden rounded-2xl">
            <SceneArt variant="cabin" seed={l.id} {...shipProps(l)}
              label={tr("Illustrated launch cabin interior", "লঞ্চের কেবিনের ভিতরের অ্যানিমেশন")}
              className="block h-52 w-full" />
          </div>
          <div className="rounded-2xl bg-[var(--navy)] p-5 text-white">
            <h2 className="font-display text-xl font-bold">{tr("Ready to sail?", "যাত্রার জন্য প্রস্তুত?")}</h2>
            <p className="mt-1 text-sm text-white/80">
              {tr("Choose a seat or cabin, pay online to the company's number or cash on delivery at the ghat, and download your QR e-ticket.", "সিট বা কেবিন বেছে নিন, কোম্পানির নম্বরে অনলাইনে অথবা ঘাটে নগদে টাকা দিন, তারপর কিউআর ই-টিকিট ডাউনলোড করুন।")}
            </p>
            <button type="button" className={`${btnGold} mt-4 w-full`} onClick={() => ctx.startBooking(l)}>
              <Ticket size={16} aria-hidden /> {tr("Start booking", "বুকিং শুরু করুন")}
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}

function RoutesPage({ ctx }: { ctx: AppCtx }) {
  const groups = routeGroups(ctx.launches);
  return (
    <div className="mx-auto max-w-7xl px-4 pt-8">
      <SectionTitle kicker={tr("Routes", "রুটসমূহ")} title={tr("Published river routes", "প্রকাশিত নদীপথের রুট")}
        sub={tr("Every route below is published by a verified launch company with its own terminals, intermediate ghats and fares. No sample routes are shown.", "নিচের প্রতিটি রুট যাচাই করা লঞ্চ কোম্পানির প্রকাশ করা — নিজের ঘাট, মাঝের ঘাট ও ভাড়াসহ। কোনো নমুনা রুট দেখানো হয় না।")} />
      {groups.length === 0 ? (
        <EmptyState icon={<Compass size={34} aria-hidden />}
          title={tr("No routes published yet", "এখনো কোনো রুট প্রকাশিত হয়নি")}
          body={tr("No verified company has published a launch yet, so there are no routes to show. When a company registers, gets Super Admin approval and its launch is verified, its route will appear here.", "এখনো কোনো যাচাই করা কোম্পানি লঞ্চ প্রকাশ করেনি, তাই দেখানোর মতো কোনো রুট নেই। কোম্পানি নিবন্ধন করে সুপার অ্যাডমিনের অনুমোদন পেলে এবং লঞ্চ যাচাই হলে তার রুট এখানে আসবে।")}
          action={(
            <span className="flex flex-wrap justify-center gap-2">
              <button type="button" className={btnPrimary} onClick={() => ctx.go("explore")}>
                {tr("Explore launches", "লঞ্চ খুঁজুন")}
              </button>
              <button type="button" className={btnGhost} onClick={() => ctx.openAuth("register", "company")}>
                {tr("Register your company", "আপনার কোম্পানি নিবন্ধন করুন")}
              </button>
            </span>
          )} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {groups.map((g, i) => {
            const first = g.launches[0] as Launch;
            const knownFrom = PORTS.find((x) => portMatches(x.name, g.from));
            const knownTo = PORTS.find((x) => portMatches(x.name, g.to));
            const km = knownFrom && knownTo ? haversineKm(knownFrom, knownTo) : null;
            return (
              <article key={`${g.from}→${g.to}`} className={`${cardCls} rise overflow-hidden`}>
                <div className="relative">
                  <DestinationArt index={i} seed={`${g.from}-${g.to}`}
                    {...shipProps(first)}
                    label={tr(`Illustrated river journey from ${g.from} to ${g.to}`, `${portLabel(g.from)} থেকে ${portLabel(g.to)} অভিমুখে নদীযাত্রার অ্যানিমেশন`)} className="block h-40 w-full" />
                  <span className="absolute right-3 top-3">
                    <VerifiedBadge />
                  </span>
                </div>
                <div className="p-4">
                  <h3 className="font-display text-lg font-bold">{portLabel(g.from)} → {portLabel(g.to)}</h3>
                  <p className="tnum mt-0.5 text-xs text-[var(--dim)]">
                    {knownTo ? tr(`${riverLabel(knownTo.name)} river`, `${riverLabel(knownTo.name)} নদী`) : ""}
                    {km ? tr(` · approx. ${km} km`, ` · প্রায় ${num(km)} কিলোমিটার`) : ""}
                    {first.stops.length ? ` · ${stopsSummary(first)}` : ""}
                  </p>
                  <p className="tnum mt-2 text-sm text-[var(--dim)]">
                    {tr(`${g.launches.length} launch${g.launches.length > 1 ? "es" : ""} · from ${bdt(g.cheapest)}`,
                      `${num(g.launches.length)}টি লঞ্চ · শুরু ${bdt(g.cheapest)}`)}
                  </p>
                  <div className="mt-2"><PaymentBadges payment={first.payment} /></div>
                  <button type="button" className={`${btnPrimary} mt-3 w-full`}
                    onClick={() => {
                      ctx.setSearch({ ...ctx.search, from: g.from, to: g.to });
                      ctx.go("explore");
                    }}>
                    <Search size={15} aria-hidden /> {tr("Search this route", "এই রুটে খুঁজুন")}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

function SchedulesPage({ ctx }: { ctx: AppCtx }) {
  const sorted = [...ctx.launches].sort((a, b) => a.depart.localeCompare(b.depart));
  return (
    <div className="mx-auto max-w-5xl px-4 pt-8">
      <SectionTitle kicker={tr("Schedules", "সময়সূচি")} title={tr("Launch departure schedule", "লঞ্চ ছাড়ার সময়সূচি")}
        sub={tr("Verified company departures are shown exactly as the company published them, with every intermediate ghat. No sample timetable is shown.", "যাচাই করা কোম্পানির ছাড়ার সময় মাঝের সব ঘাটসহ হুবহু কোম্পানির দেওয়া অনুযায়ী দেখানো হয়। কোনো নমুনা সময়সূচি দেখানো হয় না।")} />
      {sorted.length === 0 ? (
        <EmptyState icon={<Clock size={34} aria-hidden />}
          title={tr("No schedule published yet", "এখনো কোনো সময়সূচি প্রকাশিত হয়নি")}
          body={tr("No verified company has published a launch yet. Once a company is approved and its launch verified, its real departure times will be listed here.", "এখনো কোনো যাচাই করা কোম্পানি লঞ্চ প্রকাশ করেনি। কোম্পানি অনুমোদিত হয়ে লঞ্চ যাচাই হলেই তার আসল ছাড়ার সময় এখানে তালিকায় আসবে।")}
          action={<button type="button" className={btnPrimary} onClick={() => ctx.openAuth("register", "company")}>{tr("Register your company", "আপনার কোম্পানি নিবন্ধন করুন")}</button>} />
      ) : (
      <div className={`${cardCls} overflow-hidden`}>
        <ul className="divide-y divide-[var(--border)]">
          {sorted.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-3 px-4 py-3.5">
              <span className="tnum w-14 text-lg font-bold">{fmtTime(l.depart)}</span>
              <span className="min-w-40 flex-1">
                <span className="block font-semibold">{l.name}</span>
                <span className="block text-xs text-[var(--dim)]">
                  {portLabel(l.from)} → {portLabel(l.to)}
                  {l.stops.length ? ` · ${stopsSummary(l)}` : ` · ${tr("non-stop", "মাঝে থামে না")}`}
                  {l.arrive ? ` · ${tr("arrives", "পৌঁছায়")} ${fmtTime(l.arrive)}` : ""}
                  {l.journeyDate ? ` · ${fmtDate(l.journeyDate)}` : ""} · {companyLabel(l.company)}
                </span>
              </span>
              <VerifiedBadge />
              <button type="button" className={btnGhost} onClick={() => ctx.openLaunch(l)}>{tr("Details", "বিস্তারিত")}</button>
              <button type="button" className={btnPrimary} onClick={() => ctx.startBooking(l)}>{tr("Book", "টিকিট কাটুন")}</button>
            </li>
          ))}
        </ul>
      </div>
      )}
    </div>
  );
}

function About({ ctx }: { ctx: AppCtx }) {
  return (
    <div className="mx-auto max-w-5xl px-4 pt-8">
      <SectionTitle kicker={tr("About", "আমাদের সম্পর্কে")}
        title={tr("Your Journey. Our Rivers. Live Connected.", "আপনার যাত্রা। আমাদের নদী। সবসময় সংযুক্ত।")}
        sub={tr("Launch Bangladesh is a scheduling, ticketing and management platform for Bangladesh's river launches — built around verified companies and honest information.", "লঞ্চ বাংলাদেশ বাংলাদেশের নদী-লঞ্চের জন্য সময়সূচি, টিকিট ও ব্যবস্থাপনার প্ল্যাটফর্ম — যাচাই করা কোম্পানি ও সৎ তথ্যের ওপর দাঁড়িয়ে।")} />
      <div className="overflow-hidden rounded-3xl">
        <SceneArt variant="terminal" seed="about" lang={ctx.lang}
          label={tr("Illustrated launches at a Bangladeshi river terminal at dusk", "গোধূলিতে বাংলাদেশের নদী-টার্মিনালে লঞ্চের অ্যানিমেশন")}
          className="block h-72 w-full sm:h-96" />
      </div>
      <div className="mt-8 grid gap-5 md:grid-cols-2">
        <div className={`${cardCls} p-6`}>
          <h2 className="font-display text-2xl font-bold">{tr("Verified companies only", "শুধু যাচাই করা কোম্পানি")}</h2>
          <ul className="mt-3 space-y-2 text-sm leading-relaxed text-[var(--dim)]">
            <li>· {tr("A launch company registers first and cannot publish anything directly — a Super Admin approves the registration, and then verifies each launch before it can sell tickets.", "লঞ্চ কোম্পানি প্রথমে নিবন্ধন করে, সরাসরি কিছু প্রকাশ করতে পারে না — সুপার অ্যাডমিন নিবন্ধন অনুমোদন করেন, তারপর টিকিট বিক্রির আগে প্রতিটি লঞ্চ যাচাই করেন।")}</li>
            <li>· {tr("Launch name, terminals, intermediate ghats, schedule, cabins and fares are shown exactly as the company published them.", "লঞ্চের নাম, ঘাট, মাঝের ঘাট, সময়সূচি, কেবিন ও ভাড়া হুবহু কোম্পানির প্রকাশ করা অনুযায়ী দেখানো হয়।")}</li>
            <li>· {tr("There is no demo or sample data anywhere. If a section is empty, no verified company has published there yet.", "কোথাও কোনো ডেমো বা নমুনা তথ্য নেই। কোনো অংশ খালি থাকলে বুঝতে হবে সেখানে এখনো কোনো যাচাই করা কোম্পানি তথ্য দেয়নি।")}</li>
            <li>· {tr("Everyone signs in with their own email and password — passengers see only their tickets, each company sees only its own launches and tickets, and the Super Admin account belongs to one fixed email only.", "সবাই নিজের ইমেইল ও পাসওয়ার্ড দিয়ে লগইন করে — যাত্রী শুধু নিজের টিকিট দেখে, প্রতিটি কোম্পানি শুধু নিজের লঞ্চ ও টিকিট দেখে, আর সুপার অ্যাডমিন অ্যাকাউন্ট শুধু একটি নির্দিষ্ট ইমেইলের।")}</li>
            <li>· {tr("There is no live GPS tracking. Departure times and delay updates are published manually by the company, and passengers are notified in the app.", "এখানে লাইভ জিপিএস ট্র্যাকিং নেই। ছাড়ার সময় ও দেরির খবর কোম্পানি নিজে হাতে প্রকাশ করে, আর যাত্রীরা অ্যাপে বিজ্ঞপ্তি পান।")}</li>
          </ul>
        </div>
        <div className={`${cardCls} p-6`}>
          <h2 className="font-display text-2xl font-bold">{tr("Payment & tickets", "পেমেন্ট ও টিকিট")}</h2>
          <ul className="mt-3 space-y-2 text-sm leading-relaxed text-[var(--dim)]">
            <li>· {tr("Online payment: each company gives its own payment mobile number(s), ticking bKash / Nagad / Rocket on each number — one number may accept several methods, or each method may have its own number. Bank payment details can be given separately.", "অনলাইন পেমেন্ট: প্রতিটি কোম্পানি নিজের পেমেন্ট মোবাইল নম্বর দেয়, প্রতিটি নম্বরে বিকাশ / নগদ / রকেট টিক দিয়ে — এক নম্বরে একাধিক মাধ্যম চলতে পারে, আবার প্রতিটি মাধ্যমের আলাদা নম্বরও হতে পারে। ব্যাংক পেমেন্টের তথ্য আলাদাভাবে দেওয়া যায়।")}</li>
            <li>· {tr("Cash on delivery: book now and pay cash at the ghat or on the launch before boarding.", "ক্যাশ অন ডেলিভারি: এখন বুক করে ওঠার আগে ঘাটে বা লঞ্চে নগদ টাকা দিন।")}</li>
            <li>· {tr("Your ticket is created immediately as Pending and goes only to the owning company for approval (Super Admin oversight) — online payments are matched by Transaction ID, cash tickets are approved after the cash is received.", "আপনার টিকিট সঙ্গে সঙ্গে Pending হিসেবে তৈরি হয়ে অনুমোদনের জন্য শুধু ওই লঞ্চের কোম্পানির কাছেই যায় (সুপার অ্যাডমিন তদারকি করেন) — অনলাইন পেমেন্ট ট্রানজেকশন আইডি মিলিয়ে, আর নগদ টিকিট টাকা পাওয়ার পর অনুমোদন দেওয়া হয়।")}</li>
            <li>· {tr("Download your QR e-ticket as PDF or image. Scanning the QR shows only the status — Verified, Pending or Rejected — never passenger information.", "কিউআর ই-টিকিট পিডিএফ বা ছবি হিসেবে ডাউনলোড করুন। কিউআর স্ক্যান করলে শুধু অবস্থা দেখাবে — Verified, Pending বা Rejected — যাত্রীর কোনো তথ্য নয়।")}</li>
          </ul>
        </div>
      </div>
      <div className={`${cardCls} mt-5 p-6`}>
        <h2 className="font-display text-2xl font-bold">{tr("Contact", "যোগাযোগ")}</h2>
        <p className="mt-2 flex items-center gap-2 text-sm text-[var(--dim)]">
          <MapPin size={16} className="shrink-0 text-[var(--sky)]" aria-hidden />
          {tr("Sadarghat, Dhaka, Bangladesh", "সদরঘাট, ঢাকা, বাংলাদেশ")}
        </p>
        <p className="mt-1 text-sm text-[var(--dim)]">
          {tr("Help / Call Center is by email only — write to us about tickets, payments, refunds or joining as a company.", "সাহায্য / কল সেন্টার শুধু ইমেইলে — টিকিট, পেমেন্ট, ফেরত বা কোম্পানি হিসেবে যোগ দেওয়ার বিষয়ে আমাদের লিখুন।")}
        </p>
        <div className="mt-4 max-w-md"><SupportEmail /></div>
      </div>
      <p className="mt-8 text-center text-sm font-semibold text-[var(--dim)]">
        {tr("Created by Adib Mahamud Sajid", "এই অ্যাপটি তৈরি করেছেন আদিব মাহমুদ সাজিদ")}
      </p>
    </div>
  );
}


/* ------------------------- ticket helpers ------------------------- */

const paymentLabel = (method: string) =>
  method === "bkash" ? tr("bKash", "বিকাশ")
    : method === "nagad" ? tr("Nagad", "নগদ")
    : method === "rocket" ? tr("Rocket", "রকেট")
    : method === "bank" ? tr("Bank transfer", "ব্যাংক ট্রান্সফার")
    : method === "cod" ? tr("Cash on delivery", "ক্যাশ অন ডেলিভারি")
    : method.replace(/_/g, " ");
const isCod = (b: Booking) => b.paymentMethod === "cod";

function paymentStatusInfo(b: Booking): { label: string; cls: string } {
  if (b.paymentStatus === "rejected") return { label: tr("REJECTED", "প্রত্যাখ্যাত"), cls: "bg-red-500/90 text-white" };
  if (b.status === "cancelled") return { label: tr("CANCELLED", "বাতিল"), cls: "bg-red-500/90 text-white" };
  switch (b.paymentStatus) {
    case "verified": return { label: tr("VERIFIED", "যাচাই সম্পন্ন"), cls: "bg-emerald-500/90 text-white" };
    case "pending_verification": return { label: tr("PENDING", "অপেক্ষমাণ"), cls: "bg-amber-400 text-amber-950" };
    case "refunded": return { label: tr("REFUNDED", "ফেরত দেওয়া হয়েছে"), cls: "bg-slate-500 text-white" };
    default: return { label: tr("CONFIRMED", "নিশ্চিত"), cls: "bg-emerald-500/90 text-white" };
  }
}
/** The one word a ticket QR scan shows — never passenger information. */
function ticketQrStatus(b: Booking): "Verified" | "Pending" | "Rejected" | "Cancelled" {
  if (b.paymentStatus === "rejected") return "Rejected";
  if (b.status === "cancelled") return "Cancelled";
  if (b.paymentStatus === "verified" || b.paymentStatus === "sandbox_paid") return "Verified";
  return "Pending";
}

/**
 * Text encoded in the ticket QR: ONLY the status word. Scanning shows
 * "Verified" (after the owning company approves), "Pending" before that,
 * or "Rejected" / "Cancelled" — no passenger or journey information.
 * The QR therefore updates as soon as the ticket is approved; the
 * passenger re-downloads the ticket to carry the new QR.
 */
function ticketQrPayload(b: Booking): string {
  return ticketQrStatus(b);
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * Renders the downloadable premium ticket (passenger info on the ticket
 * face, as always; the QR encodes only the status word) onto a canvas.
 * Labels follow the interface language.
 */
async function renderTicketCanvas(b: Booking, qrSvg: SVGSVGElement | null): Promise<HTMLCanvasElement> {
  const W = 1000, H = 1580;
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const g = canvas.getContext("2d");
  if (!g) throw new Error("Canvas unavailable");
  const NAVY = "#051C36", OCEAN = "#0B5A8F", SKY = "#3EA6E3", GOLD = "#DCB877",
    DIM = "#4C6C87", INK = "#07233C", PAPER = "#F7FBFE";
  const font = (w: number, px: number) => `${w} ${px}px "Plus Jakarta Sans", "Hind Siliguri", system-ui, sans-serif`;
  const fit = (text: string, maxW: number) => {
    let t = text;
    while (g.measureText(t).width > maxW && t.length > 4) t = t.slice(0, -2);
    return t === text ? t : `${t.trimEnd()}…`;
  };
  const qrStatus = ticketQrStatus(b);
  const statusColor = qrStatus === "Verified" ? "#14714A"
    : qrStatus === "Pending" ? "#B97E10" : "#B3261E";

  // paper + outer frame
  g.fillStyle = PAPER; g.fillRect(0, 0, W, H);
  g.strokeStyle = GOLD; g.lineWidth = 4;
  g.beginPath(); g.roundRect(18, 18, W - 36, H - 36, 36); g.stroke();
  g.strokeStyle = "rgba(11,90,143,0.35)"; g.lineWidth = 2;
  g.beginPath(); g.roundRect(30, 30, W - 60, H - 60, 28); g.stroke();

  // header: deep navy gradient with river waves + gold sun
  const head = g.createLinearGradient(0, 0, W, 250);
  head.addColorStop(0, NAVY); head.addColorStop(0.6, "#07456F"); head.addColorStop(1, OCEAN);
  g.save();
  g.beginPath(); g.roundRect(30, 30, W - 60, 226, 28); g.clip();
  g.fillStyle = head; g.fillRect(30, 30, W - 60, 226);
  g.fillStyle = GOLD;
  g.beginPath(); g.arc(W - 150, 108, 34, 0, Math.PI * 2); g.fill();
  g.fillStyle = "rgba(220,184,119,0.25)";
  g.beginPath(); g.arc(W - 150, 108, 52, 0, Math.PI * 2); g.fill();
  for (let row = 0; row < 3; row++) {
    g.strokeStyle = row === 1 ? "rgba(220,184,119,0.85)" : "rgba(62,166,227,0.55)";
    g.lineWidth = 3;
    g.beginPath();
    for (let x = 30; x <= W - 30; x += 8) {
      const y = 196 + row * 20 + Math.sin((x - 30) / 46 + row) * 7;
      if (x === 30) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.stroke();
  }
  g.restore();
  g.fillStyle = "#FFFFFF"; g.font = font(800, 47);
  g.fillText(tr("LAUNCH BANGLADESH", "লঞ্চ বাংলাদেশ"), 64, 104);
  g.fillStyle = GOLD; g.font = font(600, 27);
  g.fillText(tr("Your Journey. Our Rivers. Live Connected.", "আপনার যাত্রা। আমাদের নদী। সবসময় সংযুক্ত।"), 64, 148);
  g.font = font(800, 24); g.fillStyle = "#C7E7F8";
  g.fillText(tr("E-TICKET", "ই-টিকিট"), 64, 188);
  // status pill in header
  const pillText = paymentStatusInfo(b).label;
  g.font = font(800, 23);
  const sw = g.measureText(pillText).width + 48;
  g.fillStyle = qrStatus === "Pending" ? "#F5C86E" : statusColor;
  g.beginPath(); g.roundRect(W - 64 - sw, 150, sw, 50, 25); g.fill();
  g.fillStyle = qrStatus === "Pending" ? "#3A2C07" : "#FFFFFF";
  g.fillText(pillText, W - 64 - sw + 24, 183);

  // launch + route
  g.fillStyle = INK; g.font = font(800, 56);
  g.fillText(fit(b.launchName, W - 128), 64, 348);
  g.fillStyle = DIM; g.font = font(500, 29);
  g.fillText(fit(companyLabel(b.companyName), W - 128), 64, 394);
  // route with ghat dots
  const fromLabel = portLabel(b.fromPort), toLabel = portLabel(b.toPort);
  g.font = font(800, 54);
  const fromW = g.measureText(fit(fromLabel, 360)).width;
  g.fillStyle = OCEAN;
  g.fillText(fit(fromLabel, 360), 64, 482);
  const lineX1 = 64 + fromW + 26, lineX2 = W - 64 - g.measureText(fit(toLabel, 360)).width - 26;
  if (lineX2 > lineX1 + 30) {
    g.strokeStyle = SKY; g.lineWidth = 4; g.setLineDash([14, 10]);
    g.beginPath(); g.moveTo(lineX1, 464); g.lineTo(lineX2, 464); g.stroke(); g.setLineDash([]);
    g.fillStyle = GOLD;
    g.beginPath(); g.arc((lineX1 + lineX2) / 2, 464, 11, 0, Math.PI * 2); g.fill();
    g.fillStyle = NAVY; g.font = font(800, 15); g.textAlign = "center";
    g.fillText("⚓", (lineX1 + lineX2) / 2, 470); g.textAlign = "left";
  }
  g.fillStyle = OCEAN; g.font = font(800, 54);
  const toText = fit(toLabel, 360);
  g.fillText(toText, W - 64 - g.measureText(toText).width, 482);
  g.fillStyle = INK; g.font = font(600, 31);
  g.fillText(
    `${fmtDate(b.journeyDate)}  ·  ${tr("Departs", "ছাড়ে")} ${fmtTime(b.departureTime)}`,
    64, 534,
  );

  // perforation with side notches
  g.fillStyle = PAPER;
  g.beginPath(); g.arc(30, 576, 20, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.arc(W - 30, 576, 20, 0, Math.PI * 2); g.fill();
  g.strokeStyle = "#BCD6EC"; g.lineWidth = 3; g.setLineDash([12, 10]);
  g.beginPath(); g.moveTo(56, 576); g.lineTo(W - 56, 576); g.stroke(); g.setLineDash([]);

  // fields grid (passenger info stays on the ticket face)
  const seatRoom = b.seatLabels || b.cabinRoom
    || (b.cabinCategory.toLowerCase().includes("deck")
      ? tr("Deck", "ডেক") : tr("Not assigned", "নির্ধারিত নয়"));
  const fields: [string, string][] = [
    [tr("PASSENGER", "যাত্রী"), b.passengerName],
    [tr("MOBILE", "মোবাইল"), bnDigits(b.passengerPhone)],
    [tr("SEAT TYPE", "আসনের ধরন"), categoryLabel(b.cabinCategory)],
    [tr("SEAT / ROOM", "সিট / রুম"), seatRoom],
    [tr("PASSENGERS", "যাত্রী সংখ্যা"), num(b.passengers)],
    [tr("FARE", "ভাড়া"), bdt(b.fareBdt)],
    [tr("PAYMENT", "পেমেন্ট"), paymentLabel(b.paymentMethod)],
    ...(isCod(b)
      ? [[tr("PAY CASH AT", "নগদ টাকা দিন"), tr("Ghat / launch, before boarding", "ঘাটে / লঞ্চে, ওঠার আগে")] as [string, string]]
      : [
          [tr("PAID TO", "যে নম্বরে পাঠানো"), b.paymentDestination ? bnDigits(b.paymentDestination) : "—"] as [string, string],
          [tr("TRANSACTION ID", "ট্রানজেকশন আইডি"), b.transactionId ?? "—"] as [string, string],
          ...(b.senderNumber
            ? [[tr("PAID FROM", "যে নম্বর থেকে পাঠানো"), bnDigits(b.senderNumber)] as [string, string]]
            : []),
        ]),
    [tr("BOOKING REF", "বুকিং রেফারেন্স"), b.ref],
    [tr("TICKET CODE", "টিকিট কোড"), b.ticketCode],
    ...(b.launchContactMobile
      ? [[tr("LAUNCH MOBILE", "লঞ্চের মোবাইল"), bnDigits(b.launchContactMobile)] as [string, string]] : []),
    ...(b.launchContactEmail
      ? [[tr("LAUNCH EMAIL", "লঞ্চের ইমেইল"), b.launchContactEmail] as [string, string]] : []),
  ];
  fields.forEach(([k, v], i) => {
    const x = 64 + (i % 2) * 452;
    const y = 632 + Math.floor(i / 2) * 78;
    g.fillStyle = DIM; g.font = font(700, 20);
    g.fillText(k, x, y);
    g.fillStyle = INK; g.font = font(700, 30);
    g.fillText(fit(v, 424), x, y + 38);
  });

  // QR in a gold-ringed card; scan shows only the status word
  const qrSize = 272, qrX = (W - qrSize) / 2, qrY = 1188;
  g.fillStyle = "#FFFFFF";
  g.beginPath(); g.roundRect(qrX - 30, qrY - 30, qrSize + 60, qrSize + 60, 28); g.fill();
  g.strokeStyle = GOLD; g.lineWidth = 4;
  g.beginPath(); g.roundRect(qrX - 30, qrY - 30, qrSize + 60, qrSize + 60, 28); g.stroke();
  g.strokeStyle = "rgba(11,90,143,0.4)"; g.lineWidth = 2;
  g.beginPath(); g.roundRect(qrX - 18, qrY - 18, qrSize + 36, qrSize + 36, 20); g.stroke();
  if (qrSvg) {
    const clone = qrSvg.cloneNode(true) as SVGSVGElement;
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    clone.setAttribute("width", String(qrSize));
    clone.setAttribute("height", String(qrSize));
    const svgUrl = URL.createObjectURL(
      new Blob([new XMLSerializer().serializeToString(clone)], { type: "image/svg+xml;charset=utf-8" }),
    );
    try {
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("QR render failed"));
        img.src = svgUrl;
      });
      g.drawImage(img, qrX, qrY, qrSize, qrSize);
    } finally {
      URL.revokeObjectURL(svgUrl);
    }
  }
  // status stamp over the QR card corner
  g.save();
  g.translate(qrX + qrSize + 6, qrY - 6);
  g.rotate(-0.14);
  g.font = font(800, 30);
  const stampW = g.measureText(qrStatus.toUpperCase()).width + 40;
  g.fillStyle = statusColor;
  g.beginPath(); g.roundRect(-stampW / 2, -26, stampW, 52, 12); g.fill();
  g.fillStyle = "#FFFFFF"; g.textAlign = "center";
  g.fillText(qrStatus.toUpperCase(), 0, 10);
  g.restore();
  g.textAlign = "center";
  g.fillStyle = DIM; g.font = font(600, 25);
  g.fillText(
    tr(
      `Scan the QR — it shows only "${qrStatus}"`,
      `কিউআর স্ক্যান করুন — শুধু "${qrStatus}" দেখাবে`,
    ),
    W / 2, qrY + qrSize + 78,
  );
  g.textAlign = "left";
  return canvas;
}

/** Wraps a canvas JPEG in a minimal single-page PDF (no dependencies). */
function canvasToPdfBlob(canvas: HTMLCanvasElement): Blob {
  const dataUrl = canvas.toDataURL("image/jpeg", 0.92);
  const b64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
  const bin = atob(b64);
  const img = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) img[i] = bin.charCodeAt(i);
  const pageW = 595, pageH = 842, margin = 36;
  const iw = pageW - margin * 2;
  const ih = Math.round((iw * canvas.height) / canvas.width);
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let len = 0;
  const push = (u: Uint8Array) => { parts.push(u); len += u.length; };
  const obj = (n: number, body: string) => {
    offsets[n] = len;
    push(enc.encode(`${n} 0 obj\n${body}\nendobj\n`));
  };
  push(enc.encode("%PDF-1.4\n"));
  obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  obj(2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im1 5 0 R >> >> /Contents 4 0 R >>`);
  const content = `q ${iw} 0 0 ${ih} ${margin} ${pageH - margin - ih} cm /Im1 Do Q`;
  obj(4, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
  offsets[5] = len;
  push(enc.encode(`5 0 obj\n<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.length} >>\nstream\n`));
  push(img);
  push(enc.encode("\nendstream\nendobj\n"));
  const xrefAt = len;
  let xref = "xref\n0 6\n0000000000 65535 f \n";
  for (let n = 1; n <= 5; n++) xref += `${String(offsets[n]).padStart(10, "0")} 00000 n \n`;
  push(enc.encode(`${xref}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF`));
  return new Blob(parts as BlobPart[], { type: "application/pdf" });
}

const TicketCard = memo(function TicketCard({ ctx, booking }: { ctx: AppCtx; booking: Booking }) {
  const queryClient = useQueryClient();
  const qrWrapRef = useRef<HTMLDivElement>(null);
  const [downloading, setDownloading] = useState<"png" | "pdf" | null>(null);
  const cancelMut = useMutation({
    mutationFn: () => api.cancelBooking({ id: booking.id, ...tok() }),
    onSuccess: () => {
      ctx.toast(tr(`Booking ${booking.ref} cancelled.`, `বুকিং ${booking.ref} বাতিল হয়েছে।`));
      queryClient.invalidateQueries({ queryKey: ["state"] });
    },
    onError: (e) => ctx.toast(errText(e, "Could not cancel.", "বাতিল করা যায়নি।")),
  });
  const cancelled = booking.status === "cancelled";
  const status = paymentStatusInfo(booking);
  const qrStatus = ticketQrStatus(booking);
  const download = async (kind: "png" | "pdf") => {
    setDownloading(kind);
    try {
      const svg = qrWrapRef.current?.querySelector("svg") ?? null;
      const canvas = await renderTicketCanvas(booking, svg);
      if (kind === "png") {
        const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
        if (!blob) throw new Error(tr("Could not create the ticket image.", "টিকিটের ছবি তৈরি করা যায়নি।"));
        downloadBlob(blob, `LaunchBangladesh-Ticket-${booking.ref}.png`);
      } else {
        downloadBlob(canvasToPdfBlob(canvas), `LaunchBangladesh-Ticket-${booking.ref}.pdf`);
      }
      ctx.toast(tr(`Ticket ${booking.ref} downloaded (${kind.toUpperCase()}).`, `টিকিট ${booking.ref} ডাউনলোড হয়েছে (${kind.toUpperCase()})।`));
    } catch (e) {
      ctx.toast(errText(e, "Download failed. Please try again.", "ডাউনলোড ব্যর্থ হয়েছে। আবার চেষ্টা করুন।"));
    } finally {
      setDownloading(null);
    }
  };
  const fields: [string, string][] = [
    [tr("Route", "রুট"), `${portLabel(booking.fromPort)} → ${portLabel(booking.toPort)}`],
    [tr("Journey date", "যাত্রার তারিখ"), fmtDate(booking.journeyDate)],
    [tr("Departure", "ছাড়ার সময়"), fmtTime(booking.departureTime)],
    [tr("Seat type", "আসনের ধরন"), categoryLabel(booking.cabinCategory)],
    ...(booking.seatLabels ? [[
      booking.cabinCategory.toLowerCase().includes("sofa") ? tr("Sofa(s)", "সোফা") : tr("Seat(s)", "সিট"),
      booking.seatLabels,
    ] as [string, string]] : []),
    ...(booking.cabinRoom ? [[tr("Room", "রুম"), booking.cabinRoom] as [string, string]] : []),
    [tr("Passenger", "যাত্রী"), booking.passengerName],
    [tr("Mobile", "মোবাইল"), bnDigits(booking.passengerPhone)],
    [tr("Passengers", "যাত্রী সংখ্যা"), num(booking.passengers)],
    [tr("Fare", "ভাড়া"), bdt(booking.fareBdt)],
    [tr("Payment", "পেমেন্ট"), paymentLabel(booking.paymentMethod)],
    ...(isCod(booking)
      ? [[tr("Pay cash at", "নগদ টাকা দিন"), tr("Ghat / launch, before boarding", "ঘাটে / লঞ্চে, ওঠার আগে")] as [string, string]]
      : [
          ...(booking.paymentDestination
            ? [[tr("Paid to", "যে নম্বরে পাঠানো"), bnDigits(booking.paymentDestination)] as [string, string]]
            : []),
          [tr("Transaction ID", "ট্রানজেকশন আইডি"), booking.transactionId ?? "—"] as [string, string],
          ...(booking.senderNumber
            ? [[tr("Paid from", "যে নম্বর থেকে পাঠানো"), bnDigits(booking.senderNumber)] as [string, string]]
            : []),
        ]),
    [tr("Booking ref", "বুকিং রেফারেন্স"), booking.ref],
    [tr("Ticket code", "টিকিট কোড"), booking.ticketCode],
    ...(booking.launchContactMobile ? [[tr("Launch mobile", "লঞ্চের মোবাইল"), bnDigits(booking.launchContactMobile)] as [string, string]] : []),
    ...(booking.launchContactEmail ? [[tr("Launch email", "লঞ্চের ইমেইল"), booking.launchContactEmail] as [string, string]] : []),
    ...(booking.verifiedBy ? [[
      booking.paymentStatus === "verified" ? tr("Approved by", "অনুমোদন করেছে") : tr("Decided by", "সিদ্ধান্ত দিয়েছে"),
      booking.verifiedBy === "company" ? companyLabel(booking.companyName) : tr("Super Admin", "সুপার অ্যাডমিন"),
    ] as [string, string]] : []),
  ];
  return (
    <article className={`relative overflow-hidden rounded-[26px] border border-[var(--gold)]/50 bg-gradient-to-b from-[var(--surface)] to-[var(--surface-2)]/50 shadow-[0_24px_54px_rgba(5,28,54,0.20)] ${cancelled ? "opacity-75" : ""}`}>
      <div className="relative overflow-hidden bg-gradient-to-r from-[var(--navy)] via-[var(--ocean-deep)] to-[var(--ocean)] px-5 pb-5 pt-4 text-white">
        <span aria-hidden className="pointer-events-none absolute -right-10 -top-14 h-40 w-40 rounded-full bg-[var(--gold)]/25 blur-2xl" />
        <WaveMotif className="pointer-events-none absolute -bottom-1 right-3 h-5 w-48 text-[var(--sky)]/60" />
        <div className="relative flex flex-wrap items-center justify-between gap-2">
          <span className="min-w-0">
            <span className="font-display block truncate text-xl font-extrabold">{booking.launchName}</span>
            <span className="block text-xs text-white/75">{companyLabel(booking.companyName)}</span>
          </span>
          <span className={`rounded-full px-3 py-1 text-[11px] font-extrabold uppercase tracking-wide ${status.cls}`}>
            {status.label}
          </span>
        </div>
        <div className="relative mt-3 flex items-center gap-2.5">
          <span className="font-display text-lg font-extrabold">{portLabel(booking.fromPort)}</span>
          <span aria-hidden className="lb-route-line" />
          <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--gold)] text-[#2e2205] shadow">
            <Ship size={16} />
          </span>
          <span aria-hidden className="lb-route-line" />
          <span className="font-display text-lg font-extrabold">{portLabel(booking.toPort)}</span>
        </div>
      </div>
      <div aria-hidden className="lb-ticket-perf mx-5 mt-4" />
      <div className="grid gap-5 p-5 sm:grid-cols-[1fr_auto]">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
          {fields.map(([k, v]) => (
            <div key={k}>
              <dt className="text-[11px] font-semibold uppercase tracking-wide text-[var(--dim)]">{k}</dt>
              <dd className="tnum break-words font-semibold">{v}</dd>
            </div>
          ))}
        </dl>
        <div className="relative flex flex-col items-center gap-1.5 self-start">
          <div ref={qrWrapRef}
            className="relative rounded-2xl bg-white p-3 shadow-[0_14px_34px_rgba(5,28,54,0.18)] ring-2 ring-[var(--gold)]">
            <QRCode value={ticketQrPayload(booking)}
              size={132}
              aria-label={tr(`QR ticket ${booking.ticketCode} — scan shows only "${qrStatus}"`, `কিউআর টিকিট ${booking.ticketCode} — স্ক্যান করলে শুধু "${qrStatus}" দেখাবে`)} />
            <span aria-hidden
              className={`lb-stamp absolute -right-3 -top-3 rounded-lg px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wide text-white shadow-lg ${
                qrStatus === "Verified" ? "bg-emerald-600"
                  : qrStatus === "Pending" ? "bg-amber-500" : "bg-red-600"}`}>
              {qrStatus}
            </span>
          </div>
          <span className="tnum text-xs font-semibold text-[var(--dim)]">{booking.ticketCode}</span>
          <span className="max-w-44 text-center text-[11px] leading-snug text-[var(--dim)]">
            {tr(
              `Scan the QR — it shows only "${qrStatus}"`,
              `কিউআর স্ক্যান করুন — শুধু "${qrStatus}" দেখাবে`,
            )}
          </span>
        </div>
      </div>
      {booking.paymentStatus === "pending_verification" && !cancelled && (
        <p className="mx-5 mb-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-medium leading-relaxed text-amber-900">
          {isCod(booking)
            ? tr(
                `Cash on delivery: pay ${bdt(booking.fareBdt)} in cash at the ghat or on the launch before boarding. ${companyLabel(booking.companyName)} will approve this ticket after receiving the cash (Super Admin oversight) — until then the QR shows "Pending". After approval, download the ticket again so the QR shows "Verified".`,
                `ক্যাশ অন ডেলিভারি: ওঠার আগে ঘাটে বা লঞ্চে নগদ ${bdt(booking.fareBdt)} দিন। টাকা পেলে ${companyLabel(booking.companyName)} এই টিকিট অনুমোদন করবে (সুপার অ্যাডমিন তদারকি করেন) — ততক্ষণ কিউআরে "Pending" দেখাবে। অনুমোদনের পর টিকিটটি আবার ডাউনলোড করলে কিউআরে "Verified" দেখাবে।`,
              )
            : tr(
                `Payment pending: this ticket is with ${companyLabel(booking.companyName)} for approval (Super Admin oversight). They will match the ${paymentLabel(booking.paymentMethod)} Transaction ID ${booking.transactionId ?? ""} against their payment record — keep your payment confirmation until the QR shows "Verified", then download the ticket again.`,
                `পেমেন্ট অপেক্ষমাণ: টিকিটটি অনুমোদনের জন্য ${companyLabel(booking.companyName)}-এর কাছে আছে (সুপার অ্যাডমিন তদারকি করেন)। তারা ${paymentLabel(booking.paymentMethod)} ট্রানজেকশন আইডি ${booking.transactionId ?? ""} তাদের হিসাবের সঙ্গে মেলাবে — কিউআরে "Verified" না আসা পর্যন্ত পেমেন্টের প্রমাণ রেখে দিন, তারপর টিকিটটি আবার ডাউনলোড করুন।`,
              )}
        </p>
      )}
      {booking.paymentStatus === "verified" && !cancelled && (
        <p className="mx-5 mb-4 rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-xs font-medium leading-relaxed text-emerald-900">
          {tr(
            `Approved by ${booking.verifiedBy === "company" ? companyLabel(booking.companyName) : "the Super Admin"}. The QR now shows only "Verified" — this ticket is ready for boarding.`,
            `${booking.verifiedBy === "company" ? companyLabel(booking.companyName) : "সুপার অ্যাডমিন"} অনুমোদন করেছে। কিউআরে এখন শুধু "Verified" দেখাবে — টিকিটটি ওঠার জন্য প্রস্তুত।`,
          )}
        </p>
      )}
      {(booking.launchContactMobile || booking.launchContactEmail) && (
        <p className="mx-5 mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl bg-[var(--surface-2)] p-3 text-sm">
          <strong>{tr("Launch contact:", "লঞ্চের যোগাযোগ:")}</strong>
          {booking.launchContactMobile && (
            <a href={`tel:${booking.launchContactMobile}`}
              className="tnum inline-flex items-center gap-1.5 font-semibold text-[var(--ocean)] dark:text-[var(--sky)]">
              <Phone size={15} aria-hidden /> {bnDigits(booking.launchContactMobile)}
            </a>
          )}
          {booking.launchContactEmail && (
            <a href={`mailto:${booking.launchContactEmail}`}
              className="inline-flex items-center gap-1.5 break-all font-semibold text-[var(--ocean)] dark:text-[var(--sky)]">
              <Mail size={15} aria-hidden /> {booking.launchContactEmail}
            </a>
          )}
        </p>
      )}
      <div className="flex flex-wrap gap-2 border-t border-[var(--border)] px-5 py-3">
        <button type="button" className={btnGold} disabled={downloading !== null}
          onClick={() => download("pdf")}>
          <Download size={15} aria-hidden /> {downloading === "pdf" ? tr("Preparing…", "তৈরি হচ্ছে…") : tr("Download ticket (PDF)", "টিকিট ডাউনলোড (পিডিএফ)")}
        </button>
        <button type="button" className={btnGhost} disabled={downloading !== null}
          onClick={() => download("png")}>
          <Download size={15} aria-hidden /> {downloading === "png" ? tr("Preparing…", "তৈরি হচ্ছে…") : tr("Image (PNG)", "ছবি (পিএনজি)")}
        </button>
        <button type="button" className={btnGhost}
          onClick={() => ctx.openVerify(booking.ref, booking.ticketCode)}>
          <ScanLine size={15} aria-hidden /> {tr("Verify ticket", "টিকিট যাচাই")}
        </button>
        {!cancelled && (
          <DeleteButton
            label={tr("Cancel booking", "বুকিং বাতিল")}
            confirmLabel={tr("Confirm cancel", "বাতিল নিশ্চিত করুন")}
            pending={cancelMut.isPending}
            onDelete={() => cancelMut.mutate()} />
        )}
      </div>
    </article>
  );
}, (prev, next) => prev.booking === next.booking && prev.ctx.lang === next.ctx.lang);

function VerifyTicket({ ctx }: { ctx: AppCtx }) {
  const [ref, setRef] = useState(ctx.verifySeed.ref);
  const [ticketCode, setTicketCode] = useState(ctx.verifySeed.ticketCode);
  const [error, setError] = useState("");
  const verifyMut = useMutation({
    mutationFn: () => api.verifyTicket({ ref: ref.trim(), ticketCode: ticketCode.trim() }),
    onError: (e) => setError(errText(e, "Verification failed. Please try again.", "যাচাই ব্যর্থ হয়েছে। আবার চেষ্টা করুন।")),
  });
  const result = verifyMut.data;
  const status = result?.found ? result.status : null;
  return (
    <div className="mx-auto max-w-3xl px-4 pt-8">
      <SectionTitle kicker={tr("Ticket verification", "টিকিট যাচাই")}
        title={tr("Verify a ticket", "টিকিট যাচাই করুন")}
        sub={tr(
          "Scanning the QR on a ticket shows only its status — Verified, Pending or Rejected — never passenger information. You can also check here with the booking reference and ticket code printed on the ticket; the result is the status word only.",
          "টিকিটের কিউআর কোড স্ক্যান করলে শুধু অবস্থা দেখাবে — Verified, Pending বা Rejected — যাত্রীর কোনো তথ্য নয়। টিকিটে ছাপা বুকিং রেফারেন্স ও টিকিট কোড দিয়েও এখানে যাচাই করতে পারবেন; ফলাফল শুধু অবস্থার শব্দটিই।",
        )} />
      <form className={`${cardCls} p-5`} onSubmit={(e) => {
        e.preventDefault();
        if (ref.trim().length < 4 || ticketCode.trim().length < 4) {
          setError(tr(
            "Enter both the booking reference (e.g. LB-XXXXXX) and the ticket code (e.g. TKT-XXXXXX).",
            "বুকিং রেফারেন্স (যেমন LB-XXXXXX) ও টিকিট কোড (যেমন TKT-XXXXXX) দুটোই দিন।",
          ));
          return;
        }
        setError("");
        verifyMut.mutate();
      }}>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className={labelCls} htmlFor="vf-ref">{tr("Booking reference", "বুকিং রেফারেন্স")}</label>
            <input id="vf-ref" {...FIELDS.verifyTicket.ref} className={`${inputCls} tnum uppercase`} value={ref}
              onChange={(e) => setRef(e.target.value.toUpperCase())} placeholder="LB-XXXXXX" autoComplete="off" />
          </div>
          <div>
            <label className={labelCls} htmlFor="vf-code">{tr("Ticket code", "টিকিট কোড")}</label>
            <input id="vf-code" {...FIELDS.verifyTicket.ticketCode} className={`${inputCls} tnum uppercase`} value={ticketCode}
              onChange={(e) => setTicketCode(e.target.value.toUpperCase())} placeholder="TKT-XXXXXX" autoComplete="off" />
          </div>
        </div>
        {error && <p role="alert" className="mt-3 text-sm font-medium text-[var(--danger)]">{error}</p>}
        <button type="submit" className={`${btnPrimary} mt-5`} disabled={verifyMut.isPending}>
          <ScanLine size={16} aria-hidden /> {verifyMut.isPending ? tr("Verifying…", "যাচাই হচ্ছে…") : tr("Verify ticket", "টিকিট যাচাই করুন")}
        </button>
      </form>

      {result && !result.found && (
        <p role="alert" className="mt-5 rounded-2xl border border-red-300 bg-red-50 p-4 font-semibold text-red-900">
          {tr(
            "No ticket matches that reference and ticket code. Check both codes on the ticket and try again.",
            "ওই রেফারেন্স ও টিকিট কোডে কোনো টিকিট মেলেনি। টিকিটের দুটি কোডই দেখে আবার চেষ্টা করুন।",
          )}
        </p>
      )}
      {status && (
        <div role="status"
          className={`rise mt-6 flex flex-col items-center gap-2 rounded-[28px] border-2 px-6 py-12 text-center shadow-[0_24px_54px_rgba(5,28,54,0.16)] ${
            status === "Verified"
              ? "border-emerald-400 bg-gradient-to-b from-emerald-50 to-emerald-100 text-emerald-900"
              : status === "Pending"
                ? "border-amber-400 bg-gradient-to-b from-amber-50 to-amber-100 text-amber-900"
                : "border-red-400 bg-gradient-to-b from-red-50 to-red-100 text-red-900"}`}>
          <BadgeCheck size={44} aria-hidden />
          <p className="font-display text-5xl font-extrabold tracking-tight sm:text-6xl">{status}</p>
        </div>
      )}
    </div>
  );
}


/** Designer seat-type picker: one illustrated card per seat family
 *  (deck / bus seat / sofa / single / double / family / VIP), then — for
 *  cabins — the four washroom/balcony sections, each with its own AC and
 *  Non-AC fare. Bus seat and sofa carry one single fare. */
const SEAT_TYPE_META: Record<string, {
  icon: typeof Ship; tagline: string; taglineBn: string; gradient: string; glow: string;
}> = {
  "Deck Ticket": {
    icon: Ship, tagline: "Open deck under the river sky", taglineBn: "নদীর আকাশের নিচে খোলা ডেক",
    gradient: "linear-gradient(135deg,#0b5a8f,#3ea6e3 70%,#9fd8f7)",
    glow: "rgba(62,166,227,.45)",
  },
  "Bus Seat (Chair)": {
    icon: Armchair, tagline: "Numbered chair seats — A1, B5, C5…", taglineBn: "নম্বরযুক্ত চেয়ার সিট — A1, B5, C5…",
    gradient: "linear-gradient(135deg,#07456f,#0e7c86 75%,#37b8a5)",
    glow: "rgba(14,124,134,.45)",
  },
  "Sofa Zone": {
    icon: Sofa, tagline: "Relax in the sofa lounge — S1, S2…", taglineBn: "সোফা লাউঞ্জে আরাম — S1, S2…",
    gradient: "linear-gradient(135deg,#123a6d,#5b4b9e 75%,#9a7fd4)",
    glow: "rgba(91,75,158,.45)",
  },
  "Single Cabin": {
    icon: BedSingle, tagline: "A private room of your own", taglineBn: "নিজের একান্ত রুম",
    gradient: "linear-gradient(135deg,#051c36,#0b5a8f 70%,#3ea6e3)",
    glow: "rgba(11,90,143,.5)",
  },
  "Double Cabin": {
    icon: BedDouble, tagline: "Room for two, river at the window", taglineBn: "দুজনের রুম, জানালায় নদী",
    gradient: "linear-gradient(135deg,#062a4a,#126fae 70%,#56b8ec)",
    glow: "rgba(18,111,174,.5)",
  },
  "Family Cabin": {
    icon: Users, tagline: "Space for the whole family", taglineBn: "পুরো পরিবারের জন্য জায়গা",
    gradient: "linear-gradient(135deg,#7a5a1e,#c9a254 65%,#ecd09a)",
    glow: "rgba(201,162,84,.5)",
  },
  "VIP Cabin": {
    icon: Crown, tagline: "The finest cabins on board", taglineBn: "লঞ্চের সেরা কেবিন",
    gradient: "linear-gradient(135deg,#101418,#3a2c07 55%,#b98a3e)",
    glow: "rgba(185,138,62,.55)",
  },
};

function SeatTypePicker({ cabins, cabinIdx, onPick, leftOf, photos }: {
  cabins: Cabin[];
  cabinIdx: number;
  onPick: (i: number) => void;
  leftOf: (c: Cabin) => number;
  photos?: Launch["photos"];
}) {
  const bases: { base: string; items: { c: Cabin; i: number }[] }[] = [];
  cabins.forEach((c, i) => {
    const found = bases.find((b) => b.base === c.baseCategory);
    if (found) found.items.push({ c, i });
    else bases.push({ base: c.baseCategory, items: [{ c, i }] });
  });
  const selected = cabins[cabinIdx] ?? cabins[0];
  const selectedBase = bases.find((b) => b.base === selected?.baseCategory) ?? bases[0];
  const isCabinBase = selectedBase?.items[0]?.c.kind === "cabin";

  return (
    <div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" role="group" aria-label={tr("Choose a seat type", "আসনের ধরন বেছে নিন")}>
        {bases.map(({ base, items }) => {
          const meta = SEAT_TYPE_META[base] ?? SEAT_TYPE_META["Deck Ticket"] as typeof SEAT_TYPE_META[string];
          const Icon = meta.icon;
          const active = selectedBase?.base === base;
          const fromFare = Math.min(...items.map(({ c }) => c.fareBdt));
          const left = items.reduce((sum, { c }) => sum + Math.max(0, leftOf(c)), 0);
          const photoKind = items[0]?.c.photoKind;
          const photo = photoKind ? photos?.[photoKind] : undefined;
          const sleeps = items[0]?.c.sleeps ?? 1;
          return (
            <button key={base} type="button" aria-pressed={active}
              aria-label={tr(`Choose ${base}, from ${bdt(fromFare)}`, `${baseCategoryLabel(base)} বেছে নিন, শুরু ${bdt(fromFare)}`)}
              onClick={() => {
                // Land on the cheapest section of this type first.
                const cheapest = [...items].sort((a, b) => a.c.fareBdt - b.c.fareBdt)[0];
                if (cheapest) onPick(cheapest.i);
              }}
              className={`lb-seat-card group relative overflow-hidden rounded-3xl text-left transition ${
                active
                  ? "ring-[3px] ring-[var(--gold)]"
                  : "ring-1 ring-[var(--border)] hover:ring-2 hover:ring-[var(--sky)]"}`}
              style={{ boxShadow: active ? `0 18px 38px ${meta.glow}` : undefined }}>
              <span className="relative block h-24 overflow-hidden" style={{ background: meta.gradient }}>
                {photo ? (
                  <img src={photo} alt="" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" />
                ) : null}
                <span aria-hidden className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-white/10" />
                <Icon aria-hidden size={92} strokeWidth={0.9}
                  className="absolute -right-3 -top-4 rotate-[-8deg] text-white/25 transition duration-500 group-hover:rotate-0 group-hover:scale-110" />
                <span className="absolute bottom-2.5 left-3.5 flex h-10 w-10 items-center justify-center rounded-2xl bg-white/18 text-white ring-1 ring-white/40 backdrop-blur-sm">
                  <Icon size={21} aria-hidden />
                </span>
                {active && (
                  <span className="absolute right-3 top-3 flex h-6 w-6 items-center justify-center rounded-full bg-[var(--gold)] text-[#2e2205] shadow">
                    <CheckCircle2 size={15} aria-hidden />
                  </span>
                )}
                <span className="tnum absolute bottom-2.5 right-3.5 rounded-full bg-black/45 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur-sm">
                  {left > 0 ? tr(`${left} left`, `${num(left)}টি বাকি`) : tr("Sold out", "শেষ হয়ে গেছে")}
                </span>
              </span>
              <span className="block bg-[var(--surface)] p-3.5">
                <span className="font-display block text-[17px] font-extrabold leading-tight">{baseCategoryLabel(base)}</span>
                <span className="mt-0.5 block text-xs text-[var(--dim)]">{isBn() ? meta.taglineBn : meta.tagline}</span>
                <span className="mt-2.5 flex items-end justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--dim)]">
                    {items[0]?.c.kind === "cabin"
                      ? tr(`Sleeps ${sleeps} · per room`, `${num(sleeps)} জন · রুমপ্রতি`)
                      : tr("Per passenger", "জনপ্রতি")}
                  </span>
                  <span className="tnum text-right">
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-[var(--dim)]">
                      {items.length > 1 ? tr("From", "শুরু") : tr("Fare", "ভাড়া")}
                    </span>
                    <span className="font-display text-lg font-extrabold text-[var(--ocean)] dark:text-[var(--sky)]">
                      {bdt(fromFare)}
                    </span>
                  </span>
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {isCabinBase && selectedBase && (
        <div className="mt-6">
          <h3 className="font-display text-base font-bold">
            {baseCategoryLabel(selectedBase.base)} — {tr("choose your section", "আপনার অংশ বেছে নিন")}
          </h3>
          <p className="mt-0.5 text-xs text-[var(--dim)]">
            {tr(
              "Four sections: attached washroom, balcony, both, or neither — each with its own AC and Non-AC fare, set by the company.",
              "চারটি অংশ: সংযুক্ত ওয়াশরুম, বারান্দা, দুটোই, অথবা একটাও নেই — প্রতিটার এসি ও নন-এসি ভাড়া আলাদা, কোম্পানির বসানো।",
            )}
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {CABIN_VARIANTS.map((variant) => {
              const options = selectedBase.items.filter(({ c }) => c.variant === variant.key);
              const variantActive = options.some(({ i }) => i === cabinIdx);
              return (
                <div key={variant.key}
                  className={`relative overflow-hidden rounded-3xl p-4 transition ${
                    variantActive
                      ? "bg-gradient-to-b from-[var(--gold)]/16 to-[var(--surface)] ring-2 ring-[var(--gold)]"
                      : "bg-[var(--surface)] ring-1 ring-[var(--border)]"}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-display text-[15px] font-extrabold leading-snug">
                        {isBn() ? variant.labelBn : variant.label}
                      </p>
                    </div>
                    <span className="flex shrink-0 gap-1.5" aria-hidden>
                      <span className={`flex h-8 w-8 items-center justify-center rounded-xl ${
                        variant.washroom
                          ? "bg-[var(--ocean)] text-white"
                          : "bg-[var(--surface-2)] text-[var(--dim)] opacity-45"}`}>
                        <Bath size={16} />
                      </span>
                      <span className={`flex h-8 w-8 items-center justify-center rounded-xl ${
                        variant.balcony
                          ? "bg-[#0e7c86] text-white"
                          : "bg-[var(--surface-2)] text-[var(--dim)] opacity-45"}`}>
                        <DoorOpen size={16} />
                      </span>
                    </span>
                  </div>
                  {options.length === 0 ? (
                    <p className="mt-3 rounded-xl bg-[var(--surface-2)] px-3 py-2.5 text-xs font-semibold text-[var(--dim)]">
                      {tr("Not available on this launch", "এই লঞ্চে এই অংশটি নেই")}
                    </p>
                  ) : (
                    <div className="mt-3 grid gap-2">
                      {[...options].sort((a, b) => Number(b.c.ac) - Number(a.c.ac)).map(({ c, i }) => {
                        const left = leftOf(c);
                        const picked = i === cabinIdx;
                        return (
                          <button key={c.category} type="button" disabled={left <= 0}
                            onClick={() => onPick(i)} aria-pressed={picked}
                            aria-label={tr(`${c.category}, ${bdt(c.fareBdt)} per room, ${left} room(s) left`, `${categoryLabel(c.category)}, রুমপ্রতি ${bdt(c.fareBdt)}, ${num(left)}টি রুম বাকি`)}
                            className={`flex items-center gap-2.5 rounded-2xl px-3 py-2.5 text-left transition ${
                              left <= 0
                                ? "cursor-not-allowed bg-[var(--surface-2)] opacity-55"
                                : picked
                                  ? "bg-[var(--navy)] text-white shadow-[0_10px_24px_rgba(5,28,54,.35)]"
                                  : "bg-[var(--surface-2)]/70 ring-1 ring-[var(--border)] hover:ring-[var(--sky)]"}`}>
                            <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                              c.ac
                                ? picked ? "bg-[var(--sky)] text-[var(--navy)]" : "bg-[var(--sky)]/20 text-[var(--sky-ink)]"
                                : picked ? "bg-white/15 text-white" : "bg-[var(--surface)] text-[var(--dim)]"}`}>
                              {c.ac ? <Snowflake size={16} aria-hidden /> : <Wind size={16} aria-hidden />}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block text-sm font-extrabold">{c.ac ? tr("AC", "এসি") : tr("Non-AC", "নন-এসি")}</span>
                              <span className={`tnum block text-[11px] ${picked ? "text-white/75" : "text-[var(--dim)]"}`}>
                                {tr("Floor", "তলা")} {num(c.floor ?? 0)} · {left > 0
                                  ? tr(`${left} of ${c.totalCount ?? left} room(s) left`, `${num(c.totalCount ?? left)}টির মধ্যে ${num(left)}টি রুম বাকি`)
                                  : tr("Sold out", "শেষ হয়ে গেছে")}
                              </span>
                            </span>
                            <span className="tnum shrink-0 text-right">
                              <span className="font-display block text-[15px] font-extrabold">{bdt(c.fareBdt)}</span>
                              <span className={`block text-[10px] font-semibold ${picked ? "text-white/70" : "text-[var(--dim)]"}`}>{tr("per room", "রুমপ্রতি")}</span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
      {selectedBase && !isCabinBase && (
        <p className="mt-4 flex items-center gap-2 rounded-2xl bg-[var(--surface-2)]/70 px-4 py-3 text-xs font-semibold text-[var(--dim)]">
          <Ticket size={15} className="shrink-0 text-[var(--sky)]" aria-hidden />
          {selectedBase.base === "Deck Ticket"
            ? tr("One deck fare for every passenger.", "সব যাত্রীর জন্য একই ডেক ভাড়া।")
            : selectedBase.base === "Sofa Zone"
              ? tr("One single fare for every sofa — pick your number below.", "সব সোফার জন্য একই ভাড়া — নিচে নিজের নম্বরটি বেছে নিন।")
              : tr("One single fare for every bus seat — pick your number below.", "সব বাস সিটের জন্য একই ভাড়া — নিচে নিজের নম্বরটি বেছে নিন।")}
        </p>
      )}
    </div>
  );
}

function BookingFlow({ ctx }: { ctx: AppCtx }) {
  if (!ctx.selectedLaunch) {
    return (
      <div className="mx-auto max-w-3xl px-4 pt-10">
        <EmptyState icon={<Ticket size={34} aria-hidden />}
          title={tr("No launch selected", "কোনো লঞ্চ বেছে নেওয়া হয়নি")}
          body={tr("Choose a launch first, then book your seat or cabin.", "প্রথমে একটি লঞ্চ বেছে নিন, তারপর সিট বা কেবিন বুক করুন।")}
          action={<button type="button" className={btnPrimary} onClick={() => ctx.go("explore")}>{tr("Explore launches", "লঞ্চ খুঁজুন")}</button>} />
      </div>
    );
  }
  return <BookingFlowInner key={ctx.selectedLaunch.id} ctx={ctx} l={ctx.selectedLaunch} />;
}

function BookingFlowInner({ ctx, l }: { ctx: AppCtx; l: Launch }) {
  const queryClient = useQueryClient();
  const [step, setStep] = useState(1);
  const [cabinIdx, setCabinIdx] = useState(0);
  // A company-set journey date is shown and used exactly as published.
  const [date, setDate] = useState(l.journeyDate ?? ctx.search.date);
  const [passengers, setPassengers] = useState(ctx.search.passengers);
  const [name, setName] = useState(ctx.state?.profile.name === "Guest Passenger" ? "" : (ctx.state?.profile.name ?? ""));
  const [phone, setPhone] = useState(ctx.state?.profile.phone ?? "");
  // Payment: online to the company's own number/account, or cash on
  // delivery at the ghat. Defaults follow the company's payment setup.
  const paySetup = l.payment;
  const firstOnline = (() => {
    for (const n of paySetup.numbers) {
      const m = PAYMENT_METHODS.find((x) => n[x.key]);
      if (m) return { method: m.key as PaymentMethodKey | "bank", destination: n.number };
    }
    if (hasBankPayment(paySetup)) {
      return { method: "bank" as const, destination: paySetup.bank.accountNumber };
    }
    return null;
  })();
  const [payMode, setPayMode] = useState<"online" | "cod">(
    firstOnline ? "online" : "cod");
  const [onlineMethod, setOnlineMethod] = useState<PaymentMethodKey | "bank">(
    firstOnline?.method ?? "bkash");
  const [payDestination, setPayDestination] = useState(firstOnline?.destination ?? "");
  const [trxId, setTrxId] = useState("");
  const [sender, setSender] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState<Booking | null>(null);
  const [selectedSeats, setSelectedSeats] = useState<string[]>([]);
  const [selectedRoom, setSelectedRoom] = useState<string | null>(null);
  // Boarding -> alighting: any two ghats on the route, in sailing order.
  // Preselected from the search when that pair is served by this launch.
  const points = routePoints(l);
  const [boardIdx, setBoardIdx] = useState(() => {
    const i = points.findIndex((pt) => portMatches(pt.name, ctx.search.from));
    return i >= 0 && i < points.length - 1 ? i : 0;
  });
  const [alightIdx, setAlightIdx] = useState(() => {
    const i = points.findIndex((pt) => portMatches(pt.name, ctx.search.to));
    return i > 0 ? i : points.length - 1;
  });
  const boardPoint = points[Math.min(boardIdx, points.length - 2)] ?? points[0] as LaunchStop;
  const alightPoint = points[Math.max(alightIdx, boardIdx + 1)] ?? points[points.length - 1] as LaunchStop;
  const cabin = l.cabins[cabinIdx] ?? l.cabins[0];
  // Deck / bus-seat fares are per passenger; cabin fares are per room.
  const total = cabin?.kind === "cabin" ? (cabin?.fareBdt ?? 0) : (cabin?.fareBdt ?? 0) * passengers;
  const availQuery = useQuery({
    queryKey: ["availability", l.id, date],
    queryFn: () => api.getAvailability({ launchId: l.id, journeyDate: date }),
  });
  const soldSeats = new Set(availQuery.data?.soldSeats ?? []);
  const soldRoomNames = new Set((availQuery.data?.soldRooms ?? []).map((r) => r.room));
  const soldRooms = soldRoomNames;
  const leftOf = (c: Cabin): number => {
    if (c.kind === "deck") return deckLeft ?? c.totalCount ?? c.seatsLeft;
    if (c.kind === "seat" && l.inventory) {
      const labels = new Set(seatLabelsFor(l.inventory.seatTotal, l.inventory.seatsPerRow));
      return Math.max(0, (c.totalCount ?? 0) - [...soldSeats].filter((x) => labels.has(x)).length);
    }
    if (c.kind === "sofa" && l.inventory) {
      const labels = new Set(sofaLabelsFor(l.inventory.sofaTotal));
      return Math.max(0, (c.totalCount ?? 0) - [...soldSeats].filter((x) => labels.has(x)).length);
    }
    if (c.kind === "cabin" && c.rooms) {
      return c.rooms.filter((room) => !soldRoomNames.has(room)).length;
    }
    return c.seatsLeft;
  };
  const deckLeft = l.inventory
    ? Math.max(0, l.inventory.deckCount - (availQuery.data?.deckSold ?? 0)) : null;
  const pickCabin = (i: number) => { setCabinIdx(i); setSelectedSeats([]); setSelectedRoom(null); };
  const toggleSeat = (label: string) => {
    setSelectedSeats((prev) => prev.includes(label)
      ? prev.filter((x) => x !== label)
      : prev.length >= passengers ? [...prev.slice(1), label] : [...prev, label]);
  };
  const selectionReady =
    cabin?.kind === "seat" || cabin?.kind === "sofa" ? selectedSeats.length === passengers
    : cabin?.kind === "cabin" && cabin.rooms ? !!selectedRoom && passengers <= cabin.sleeps
    : true;
  const bookMut = useMutation({
    mutationFn: () => api.createBooking({
      launchId: l.id, companyLaunchId: l.companyLaunchId,
      launchName: l.name, companyName: l.company,
      fromPort: boardPoint.name, toPort: alightPoint.name, journeyDate: date,
      departureTime: boardPoint.time || l.depart, cabinCategory: cabin?.category ?? "Deck Seat",
      passengers, passengerName: name.trim(), passengerPhone: phone.trim(),
      fareBdt: total,
      paymentMethod: payMode === "cod" ? "cod" : onlineMethod,
      paymentDestination: payMode === "cod" ? "" : payDestination,
      seatLabels: cabin?.kind === "seat" || cabin?.kind === "sofa" ? selectedSeats : [],
      cabinRoom: cabin?.kind === "cabin" ? selectedRoom : null,
      transactionId: payMode === "cod" ? "" : trxId.trim().toUpperCase(),
      senderNumber: payMode === "cod" ? "" : sender.trim(),
      ...tok(),
    }),
    onSuccess: (r) => {
      setDone(r.booking);
      setStep(5);
      queryClient.invalidateQueries({ queryKey: ["state"] });
      queryClient.invalidateQueries({ queryKey: ["availability"] });
    },
    onError: (e) => setError(errText(e, "Booking failed. Please try again.", "বুকিং ব্যর্থ হয়েছে। আবার চেষ্টা করুন।")),
  });
  const steps = [
    tr("Seat type", "আসনের ধরন"), tr("Passenger", "যাত্রী"), tr("Review", "দেখে নিন"),
    tr("Payment", "পেমেন্ট"), tr("Your ticket", "আপনার টিকিট"),
  ];
  return (
    <div className="mx-auto max-w-4xl px-4 pt-8">
      <button type="button" className="mb-4 text-sm font-semibold text-[var(--ocean)] dark:text-[var(--sky)]"
        onClick={() => ctx.openLaunch(l)}>
        ← {tr(`Back to ${l.name}`, `${l.name}-এ ফিরুন`)}
      </button>
      <SectionTitle kicker={tr("Online ticket booking", "অনলাইন টিকিট বুকিং")}
        title={`${portLabel(boardPoint.name)} → ${portLabel(alightPoint.name)}`}
        sub={tr(
          `${l.name} · departs ${boardPoint.time || l.depart}${l.journeyDate ? ` · ${fmtDate(l.journeyDate)}` : ""} · ${companyLabel(l.company)}`,
          `${l.name} · ছাড়ে ${fmtTime(boardPoint.time || l.depart)}${l.journeyDate ? ` · ${fmtDate(l.journeyDate)}` : ""} · ${companyLabel(l.company)}`,
        )} />
      <div className="relative mb-6 overflow-hidden rounded-3xl">
        {l.photos?.main ? (
          <img src={l.photos.main} decoding="async" alt={tr(`Real photo of ${l.name}`, `${l.name}-এর আসল ছবি`)}
            className="block h-44 w-full object-cover sm:h-56" />
        ) : (
          <SceneArt variant="hero" seed={l.id} {...shipProps(l)}
            label={tr(`Animated scene of ${l.name}`, `${l.name}-এর অ্যানিমেশন`)}
            className="block h-44 w-full sm:h-56" />
        )}
        <span className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-[var(--navy)]/88 px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-white">
          {l.photos?.main
            ? <><Camera size={12} aria-hidden /> {tr("Real photo", "আসল ছবি")} — {l.name}</>
            : <>{tr("Animation — real photo not uploaded yet", "অ্যানিমেশন — আসল ছবি এখনো দেওয়া হয়নি")}</>}
        </span>
      </div>
      <ol className="mb-6 flex flex-wrap gap-2" aria-label={tr("Booking steps", "বুকিংয়ের ধাপ")}>
        {steps.map((s, i) => (
          <li key={s} className={`rounded-full px-3 py-1.5 text-xs font-bold ${
            step === i + 1 ? "bg-[var(--ocean)] text-white"
              : step > i + 1 ? "bg-emerald-100 text-emerald-800" : "bg-[var(--surface-2)] text-[var(--dim)]"}`}>
            {num(i + 1)}. {s}
          </li>
        ))}
      </ol>

      {step === 1 && (
        <div className={`${cardCls} p-5`}>
          <h2 className="font-display text-xl font-bold">
            {tr("Choose a seat type", "আসনের ধরন বেছে নিন")} <VerifiedBadge />
          </h2>
          <p className="mt-1 text-sm text-[var(--dim)]">
            {tr(
              "Deck, bus seat, sofa zone, single / double / family / VIP cabin — every cabin section has its own fare.",
              "ডেক, বাস সিট, সোফা জোন, সিঙ্গেল / ডাবল / ফ্যামিলি / ভিআইপি কেবিন — কেবিনের প্রতিটি অংশের ভাড়া আলাদা।",
            )}
          </p>
          {points.length > 2 && (
            <div className="mt-5 rounded-3xl border border-[var(--gold)]/50 bg-gradient-to-b from-[var(--gold)]/10 to-[var(--surface)] p-4">
              <h3 className="font-display flex items-center gap-2 text-base font-bold">
                <MapPinned size={18} className="text-[var(--ocean)] dark:text-[var(--sky)]" aria-hidden />
                {tr("Boarding & destination ghat", "ওঠার ঘাট ও নামার ঘাট")}
              </h3>
              <p className="mt-0.5 text-xs text-[var(--dim)]">
                {tr(
                  `This launch calls at ${points.length} ghats. Book between any two, in sailing order.`,
                  `এই লঞ্চ ${num(points.length)}টি ঘাটে থামে। যাত্রার ক্রমে যেকোনো দুই ঘাটের মধ্যে টিকিট কাটুন।`,
                )}
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div>
                  <label className={labelCls} htmlFor="bk-board">{tr("Board at", "উঠবেন")}</label>
                  <select id="bk-board" className={inputCls} value={boardIdx}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setBoardIdx(v);
                      if (alightIdx <= v) setAlightIdx(v + 1);
                    }}>
                    {points.slice(0, -1).map((pt, i) => (
                      <option key={`${pt.name}-${i}`} value={i}>
                        {portLabel(pt.name)}{pt.time ? ` · ${fmtTime(pt.time)}` : ""}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelCls} htmlFor="bk-alight">{tr("Get off at", "নামবেন")}</label>
                  <select id="bk-alight" className={inputCls} value={alightIdx}
                    onChange={(e) => setAlightIdx(Number(e.target.value))}>
                    {points.map((pt, i) => (
                      <option key={`${pt.name}-${i}`} value={i} disabled={i <= boardIdx}>
                        {portLabel(pt.name)}{pt.time ? ` · ${fmtTime(pt.time)}` : ""}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <ol aria-hidden className="mt-4 flex items-center gap-1">
                {points.map((pt, i) => (
                  <li key={`${pt.name}-${i}`} className="flex flex-1 items-center gap-1 last:flex-none">
                    <span className={`h-3 w-3 shrink-0 rounded-full border-2 border-[var(--surface)] ${
                      i === boardIdx ? "bg-[var(--gold)] shadow-[0_0_0_3px_rgba(220,184,119,0.4)]"
                        : i === alightIdx ? "bg-[var(--ocean)] shadow-[0_0_0_3px_rgba(62,166,227,0.35)]"
                        : i > boardIdx && i < alightIdx ? "bg-[var(--sky)]"
                        : "bg-[var(--border)]"}`} />
                    {i < points.length - 1 && (
                      <span className={`h-[3px] flex-1 rounded-full ${
                        i >= boardIdx && i < alightIdx ? "bg-gradient-to-r from-[var(--gold)] to-[var(--sky)]" : "bg-[var(--border)]"}`} />
                    )}
                  </li>
                ))}
              </ol>
              <p className="tnum mt-2 text-sm font-semibold" role="status">
                {portLabel(boardPoint.name)}
                {boardPoint.time ? ` · ${tr("departs", "ছাড়ে")} ${fmtTime(boardPoint.time)}` : ""}
                {" → "}
                {portLabel(alightPoint.name)}
                {alightPoint.time ? ` · ${tr("arrives", "পৌঁছায়")} ${fmtTime(alightPoint.time)}` : ""}
              </p>
            </div>
          )}
          <div className="mt-4">
            <SeatTypePicker cabins={l.cabins} cabinIdx={cabinIdx}
              onPick={pickCabin} leftOf={leftOf} photos={l.photos} />
          </div>
          {(cabin?.kind === "seat" || cabin?.kind === "sofa") && l.inventory && (
            <div className={`relative mt-5 overflow-hidden rounded-3xl p-4 ring-1 sm:p-5 ${
              cabin.kind === "sofa"
                ? "bg-gradient-to-b from-[#2a2150] via-[#3d2f73] to-[#241b45] ring-[#9a7fd4]/50"
                : "bg-gradient-to-b from-[var(--navy)] via-[#0a3a5c] to-[#062a44] ring-[var(--sky)]/40"}`}>
              <span aria-hidden className="pointer-events-none absolute -right-16 -top-20 h-52 w-52 rounded-full bg-[var(--gold)]/20 blur-3xl" />
              <WaveMotif className="pointer-events-none absolute bottom-2 right-4 h-4 w-40 text-white/25" />
              <div className="relative flex flex-wrap items-start justify-between gap-3 text-white">
                <div>
                  <h3 className="font-display flex items-center gap-2 text-lg font-extrabold">
                    {cabin.kind === "sofa"
                      ? <Sofa size={21} aria-hidden className="text-[var(--gold)]" />
                      : <SeatIcon size={21} aria-hidden className="text-[var(--gold)]" />}
                    {cabin.kind === "sofa"
                      ? tr("Choose your sofa", "আপনার সোফা বেছে নিন")
                      : tr("Choose your seat", "আপনার সিট বেছে নিন")}
                    {passengers > 1 ? ` (${num(selectedSeats.length)}/${num(passengers)})` : ""}
                  </h3>
                  <p className="mt-0.5 text-xs text-white/75">
                    {cabin.kind === "sofa"
                      ? tr("Sofa zone (S1, S2…) — tap to select.", "সোফা জোন (S1, S2…) — চাপ দিয়ে বেছে নিন।")
                      : tr("Bus-type numbered seats — tap to select.", "বাসের মতো নম্বরযুক্ত সিট — চাপ দিয়ে বেছে নিন।")}
                    {" "}{tr(`Grey ${cabin.kind === "sofa" ? "sofas" : "seats"} are already booked for`, `ধূসর ${cabin.kind === "sofa" ? "সোফা" : "সিট"}গুলো ইতিমধ্যে বুক করা, তারিখ`)} {fmtDate(date)}.
                  </p>
                </div>
                <div className="flex gap-3 text-[11px] font-bold text-white/85">
                  <span className="flex items-center gap-1.5">
                    <span aria-hidden className="h-3.5 w-3.5 rounded bg-white/90" /> {tr("Available", "খালি আছে")}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span aria-hidden className="h-3.5 w-3.5 rounded bg-[var(--gold)]" /> {tr("Selected", "বেছে নেওয়া")}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span aria-hidden className="h-3.5 w-3.5 rounded bg-white/25" /> {tr("Booked", "বুক করা")}
                  </span>
                </div>
              </div>
              {/* bow / front of the launch */}
              <div aria-hidden className="relative mx-auto mt-5 flex max-w-md items-center gap-3 text-white/70">
                <span className="h-px flex-1 bg-gradient-to-r from-transparent to-white/40" />
                <span className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.2em]">
                  <Ship size={14} className="text-[var(--gold)]" />
                  {tr("Front of launch", "লঞ্চের সামনের দিক")}
                </span>
                <span className="h-px flex-1 bg-gradient-to-l from-transparent to-white/40" />
              </div>
              <div className="relative mt-4 space-y-2 overflow-x-auto pb-1" role="group"
                aria-label={cabin.kind === "sofa" ? tr("Sofa map", "সোফার মানচিত্র") : tr("Seat map", "সিটের মানচিত্র")}>
                {(() => {
                  const labels = cabin.kind === "sofa"
                    ? sofaLabelsFor(l.inventory.sofaTotal)
                    : seatLabelsFor(l.inventory.seatTotal, l.inventory.seatsPerRow);
                  const perRow = cabin.kind === "sofa" ? 5 : l.inventory.seatsPerRow;
                  return Array.from(
                    { length: Math.ceil(labels.length / perRow) },
                    (_, row) => labels.slice(row * perRow, (row + 1) * perRow),
                  );
                })().map((rowSeats, rowIdx) => (
                  <div key={rowSeats[0]} className="flex items-stretch gap-1.5">
                    <span aria-hidden className="tnum flex w-6 shrink-0 items-center justify-center text-[11px] font-extrabold text-white/50">
                      {cabin.kind === "sofa" ? num(rowIdx + 1) : rowSeats[0]?.replace(/[0-9]/g, "")}
                    </span>
                    {rowSeats.map((label, colIdx) => {
                      const sold = soldSeats.has(label);
                      const picked = selectedSeats.includes(label);
                      const aisle = cabin.kind === "seat"
                        && colIdx === Math.floor(rowSeats.length / 2) - 1
                        && rowSeats.length > 4;
                      return (
                        <span key={label} className="flex flex-1 items-stretch gap-1.5">
                          <button type="button" disabled={sold}
                            onClick={() => toggleSeat(label)} aria-pressed={picked}
                            aria-label={sold
                              ? tr(`${cabin.kind === "sofa" ? "Sofa" : "Seat"} ${label} booked`, `${cabin.kind === "sofa" ? "সোফা" : "সিট"} ${label} বুক করা`)
                              : tr(`${cabin.kind === "sofa" ? "Sofa" : "Seat"} ${label}`, `${cabin.kind === "sofa" ? "সোফা" : "সিট"} ${label}`)}
                            className={`tnum flex-1 pt-2.5 text-xs font-extrabold ${
                              cabin.kind === "sofa" ? "lb-sofabtn h-12 min-w-14" : "lb-seatbtn h-11 min-w-11"} ${
                              sold
                                ? "cursor-not-allowed bg-white/15 text-white/40 line-through"
                                : picked
                                  ? "bg-gradient-to-b from-[#ecd09a] to-[#c9a254] text-[#2e2205] shadow-[0_10px_24px_rgba(220,184,119,0.45)] ring-2 ring-white/70"
                                  : "bg-gradient-to-b from-white to-[#dbe9f4] text-[var(--navy)] shadow-[0_6px_16px_rgba(0,0,0,0.25)] hover:ring-2 hover:ring-[var(--gold)]"}`}>
                            {label}
                          </button>
                          {aisle && <span aria-hidden className="w-4 shrink-0 sm:w-7" />}
                        </span>
                      );
                    })}
                  </div>
                ))}
              </div>
              <p className="tnum relative mt-3 text-sm font-bold text-white" role="status">
                {selectedSeats.length
                  ? tr(`Selected: ${[...selectedSeats].sort().join(", ")}`, `বেছে নেওয়া: ${[...selectedSeats].sort().join(", ")}`)
                  : cabin.kind === "sofa"
                    ? tr("No sofa selected yet", "এখনো কোনো সোফা বেছে নেওয়া হয়নি")
                    : tr("No seat selected yet", "এখনো কোনো সিট বেছে নেওয়া হয়নি")}
              </p>
            </div>
          )}
          {cabin?.kind === "cabin" && cabin.rooms && (
            <div className="mt-5 rounded-3xl border border-[var(--gold)]/40 bg-gradient-to-b from-[var(--gold)]/8 to-[var(--surface)] p-4 sm:p-5">
              <h3 className="font-display text-base font-bold">
                {tr("Choose your room", "আপনার রুম বেছে নিন")} — {baseCategoryLabel(cabin.baseCategory)} · {variantLabelOf(cabin.variant, cabin.variantLabel)} ({cabin.ac ? tr("AC", "এসি") : tr("Non-AC", "নন-এসি")}), {tr("floor", "তলা")} {num(cabin.floor ?? 0)}
              </h3>
              <p className="mt-0.5 text-xs text-[var(--dim)]">
                {tr(`Sleeps ${cabin.sleeps}`, `${num(cabin.sleeps)} জন থাকতে পারবে`)}
                {cabin.balcony ? tr(" · balcony", " · বারান্দা") : ""}{cabin.attachedWashroom ? tr(" · attached washroom", " · সংযুক্ত ওয়াশরুম") : ""}
                {!cabin.balcony && !cabin.attachedWashroom ? tr(" · no washroom/balcony", " · ওয়াশরুম/বারান্দা নেই") : ""}
                {" "}· {bdt(cabin.fareBdt)} {tr("per room", "রুমপ্রতি")}
                {" "}· {tr(`grey rooms are already booked for ${fmtDate(date)}.`, `ধূসর রুমগুলো ${fmtDate(date)} তারিখের জন্য ইতিমধ্যে বুক করা।`)}
              </p>
              <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={tr("Cabin rooms", "কেবিনের রুম")}>
                {cabin.rooms.map((room) => {
                  const sold = soldRooms.has(room);
                  const picked = selectedRoom === room;
                  return (
                    <button key={room} type="button" disabled={sold}
                      onClick={() => setSelectedRoom(room)} aria-pressed={picked}
                      aria-label={sold ? tr(`Room ${room} booked`, `রুম ${room} বুক করা`) : tr(`Room ${room}`, `রুম ${room}`)}
                      className={`tnum rounded-xl px-4 py-2.5 text-sm font-bold transition ${
                        sold ? "cursor-not-allowed bg-[var(--surface-2)] text-[var(--dim)] line-through opacity-50"
                        : picked ? "bg-[var(--gold)] text-[#2e2205]"
                        : "border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--sky)]"}`}>
                      {room}
                    </button>
                  );
                })}
              </div>
              {passengers > cabin.sleeps && (
                <p role="alert" className="mt-2 text-sm font-medium text-[var(--danger)]">
                  {tr(
                    `${cabin.category} sleeps ${cabin.sleeps} — reduce passengers to ${cabin.sleeps} or choose a larger cabin.`,
                    `${categoryLabel(cabin.category)}-এ ${num(cabin.sleeps)} জন থাকতে পারবে — যাত্রী ${num(cabin.sleeps)} জনে কমান বা বড় কেবিন বেছে নিন।`,
                  )}
                </p>
              )}
              <p className="tnum mt-2 text-sm font-semibold" role="status">
                {selectedRoom ? tr(`Selected room: ${selectedRoom}`, `বেছে নেওয়া রুম: ${selectedRoom}`) : tr("No room selected yet", "এখনো কোনো রুম বেছে নেওয়া হয়নি")}
              </p>
            </div>
          )}
          {cabin?.kind === "deck" && deckLeft !== null && (
            <div className="relative mt-5 overflow-hidden rounded-3xl bg-gradient-to-r from-[var(--navy)] via-[var(--ocean-deep)] to-[var(--ocean)] p-5 text-white ring-1 ring-[var(--sky)]/40">
              <span aria-hidden className="pointer-events-none absolute -right-14 -top-20 h-48 w-48 rounded-full bg-[var(--gold)]/25 blur-3xl" />
              <WaveMotif className="pointer-events-none absolute bottom-2 right-4 h-4 w-44 text-[var(--sky)]/50" />
              <div className="relative flex flex-wrap items-center gap-4">
                <span aria-hidden className="lb-float flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[var(--gold)] text-[#2e2205] shadow-lg">
                  <Ship size={28} />
                </span>
                <div className="min-w-48 flex-1">
                  <p className="font-display text-lg font-extrabold">{tr("Open deck", "খোলা ডেক")}</p>
                  <p className="text-xs text-white/80">
                    {tr("Sit under the river sky — one fare for every passenger.", "নদীর আকাশের নিচে বসুন — সব যাত্রীর জন্য একই ভাড়া।")}
                  </p>
                  <div aria-hidden className="mt-3 h-2.5 overflow-hidden rounded-full bg-white/20">
                    <div className="h-full rounded-full bg-gradient-to-r from-[var(--sky)] to-[var(--gold)] transition-all duration-700"
                      style={{ width: `${l.inventory?.deckCount ? Math.round((deckLeft / l.inventory.deckCount) * 100) : 0}%` }} />
                  </div>
                </div>
                <p className="tnum text-right" role="status">
                  <span className="font-display block text-3xl font-extrabold text-[var(--gold)]">{num(deckLeft)}</span>
                  <span className="block text-[11px] font-bold uppercase tracking-wide text-white/75">
                    {tr(`of ${l.inventory?.deckCount} deck tickets left`, `${num(l.inventory?.deckCount ?? 0)}টির মধ্যে বাকি`)}
                    <span className="block normal-case tracking-normal">{fmtDate(date)}</span>
                  </span>
                </p>
              </div>
            </div>
          )}
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <div>
              <label className={labelCls} htmlFor="bk-date">{tr("Journey date", "যাত্রার তারিখ")}</label>
              <input id="bk-date" type="date" className={inputCls} value={date}
                min={l.journeyDate ?? today()} disabled={!!l.journeyDate}
                onChange={(e) => setDate(e.target.value || today())} />
              {l.journeyDate && (
                <p className="mt-1 text-xs text-[var(--dim)]">
                  {tr(`Date set by ${companyLabel(l.company)}: ${fmtDate(l.journeyDate)}`, `${companyLabel(l.company)}-এর দেওয়া তারিখ: ${fmtDate(l.journeyDate)}`)}
                </p>
              )}
            </div>
            <div>
              <label className={labelCls} htmlFor="bk-pax">{tr("Passengers", "যাত্রী সংখ্যা")}</label>
              <select id="bk-pax" className={inputCls} value={passengers}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  setPassengers(n);
                  setSelectedSeats((prev) => prev.slice(0, n));
                }}>
                {[1, 2, 3, 4, 5, 6, 8, 10].map((n) => <option key={n} value={n}>{num(n)}</option>)}
              </select>
            </div>
          </div>
          {!selectionReady && (
            <p className="mt-3 text-sm font-medium text-[var(--dim)]" role="status">
              {cabin?.kind === "seat" || cabin?.kind === "sofa"
                ? cabin.kind === "sofa"
                  ? tr(`Select ${passengers} sofa(s) to continue.`, `এগিয়ে যেতে ${num(passengers)}টি সোফা বেছে নিন।`)
                  : tr(`Select ${passengers} seat(s) to continue.`, `এগিয়ে যেতে ${num(passengers)}টি সিট বেছে নিন।`)
                : cabin?.kind === "cabin" && cabin.rooms
                  ? passengers > cabin.sleeps
                    ? tr(`This cabin sleeps ${cabin.sleeps} — reduce passengers or pick a larger cabin.`, `এই কেবিনে ${num(cabin.sleeps)} জন থাকতে পারবে — যাত্রী কমান বা বড় কেবিন বেছে নিন।`)
                    : tr("Select a room number to continue.", "এগিয়ে যেতে রুম নম্বর বেছে নিন।")
                  : ""}
            </p>
          )}
          <button type="button" className={`${btnPrimary} mt-6`} disabled={!selectionReady}
            onClick={() => setStep(2)}>
            {tr("Continue", "এগিয়ে যান")} · {tr("total", "মোট")} {bdt(total)} <ArrowRight size={16} aria-hidden />
          </button>
        </div>
      )}

      {step === 2 && (
        <form className={`${cardCls} p-5`} onSubmit={(e) => {
          e.preventDefault();
          if (name.trim().length < 2) { setError(tr("Please enter the passenger's full name.", "যাত্রীর পুরো নাম লিখুন।")); return; }
          if (phone.trim().length < 6) { setError(tr("Please enter a valid mobile number.", "সঠিক মোবাইল নম্বর দিন।")); return; }
          setError("");
          setStep(3);
        }}>
          <h2 className="font-display text-xl font-bold">{tr("Passenger information", "যাত্রীর তথ্য")}</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div>
              <label className={labelCls} htmlFor="bk-name">{tr("Full name", "পুরো নাম")}</label>
              <input id="bk-name" {...FIELDS.createBooking.passengerName} className={inputCls} value={name} onChange={(e) => setName(e.target.value)}
                placeholder={tr("e.g. Rahim Uddin", "যেমন: রহিম উদ্দিন")} autoComplete="name" />
            </div>
            <div>
              <label className={labelCls} htmlFor="bk-phone">{tr("Mobile number", "মোবাইল নম্বর")}</label>
              <input id="bk-phone" {...FIELDS.createBooking.passengerPhone} className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)}
                placeholder={tr("11-digit mobile number", "১১ সংখ্যার মোবাইল নম্বর")} autoComplete="tel" inputMode="tel" />
            </div>
          </div>
          {error && <p role="alert" className="mt-3 text-sm font-medium text-[var(--danger)]">{error}</p>}
          <div className="mt-6 flex gap-2">
            <button type="button" className={btnGhost} onClick={() => setStep(1)}>{tr("Back", "পেছনে")}</button>
            <button type="submit" className={btnPrimary}>{tr("Review booking", "বুকিং দেখে নিন")} <ArrowRight size={16} aria-hidden /></button>
          </div>
        </form>
      )}

      {step === 3 && cabin && (
        <div className={`${cardCls} p-5`}>
          <h2 className="font-display text-xl font-bold">{tr("Review your booking", "আপনার বুকিং দেখে নিন")}</h2>
          <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
            {[
              [tr("Launch", "লঞ্চ"), l.name], [tr("Company", "কোম্পানি"), companyLabel(l.company)],
              [tr("Route", "রুট"), `${portLabel(boardPoint.name)} → ${portLabel(alightPoint.name)}`],
              [tr("Journey date", "যাত্রার তারিখ"), fmtDate(date)],
              [tr("Departure", "ছাড়ার সময়"), fmtTime(boardPoint.time || l.depart)],
              [tr("Arrival", "পৌঁছানোর সময়"), alightPoint.time ? fmtTime(alightPoint.time) : "—"],
              [tr("Seat type", "আসনের ধরন"), categoryLabel(cabin.category)],
              ...(selectedSeats.length ? [[cabin.kind === "sofa" ? tr("Sofa(s)", "সোফা") : tr("Seat(s)", "সিট"), [...selectedSeats].sort().join(", ")] as [string, string]] : []),
              ...(selectedRoom ? [[tr("Room", "রুম"), `${selectedRoom} · ${tr("floor", "তলা")} ${num(cabin.floor ?? 0)}`] as [string, string]] : []),
              [tr("Passengers", "যাত্রী সংখ্যা"), num(passengers)],
              [tr("Passenger", "যাত্রী"), name], [tr("Mobile", "মোবাইল"), bnDigits(phone)],
              [cabin.kind === "cabin" ? tr("Fare per room", "রুমপ্রতি ভাড়া") : tr("Fare per passenger", "জনপ্রতি ভাড়া"), bdt(cabin.fareBdt)],
              [tr("Total to pay", "মোট দিতে হবে"), bdt(total)],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className="text-[11px] font-semibold uppercase tracking-wide text-[var(--dim)]">{k}</dt>
                <dd className="tnum font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 rounded-xl bg-[var(--surface-2)] p-3 text-xs text-[var(--dim)]">
            {tr(
              "Availability is checked on the server when you confirm, and duplicate bookings for the same launch, date, seat type and phone are rejected.",
              "নিশ্চিত করার সময় সার্ভারে খালি আছে কিনা যাচাই করা হয়, এবং একই লঞ্চ, তারিখ, আসনের ধরন ও মোবাইলে দ্বিতীয় বুকিং গ্রহণ করা হয় না।",
            )}
          </p>
          <div className="mt-6 flex gap-2">
            <button type="button" className={btnGhost} onClick={() => setStep(2)}>{tr("Back", "পেছনে")}</button>
            <button type="button" className={btnPrimary} onClick={() => setStep(4)}>
              {tr("Continue to payment", "পেমেন্টে এগিয়ে যান")} <ArrowRight size={16} aria-hidden />
            </button>
          </div>
        </div>
      )}

      {step === 4 && (
        <form className={`${cardCls} p-5`} onSubmit={(e) => {
          e.preventDefault();
          if (payMode === "online") {
            if (onlineMethod !== "bank" && !/^01[3-9]\d{8}$/.test(sender.trim())) {
              setError(tr("Enter the 11-digit mobile number you paid from.", "যে নম্বর থেকে টাকা পাঠিয়েছেন সেই ১১ সংখ্যার মোবাইল নম্বর দিন।"));
              return;
            }
            if (!/^[A-Z0-9]{8,20}$/.test(trxId.trim().toUpperCase())) {
              setError(tr("Enter the Transaction ID from your payment confirmation — 8–20 letters/numbers, no spaces.", "পেমেন্টের প্রমাণ থেকে ট্রানজেকশন আইডি দিন — ৮–২০টি অক্ষর/সংখ্যা, ফাঁক ছাড়া।"));
              return;
            }
          }
          setError("");
          bookMut.mutate();
        }}>
          <h2 className="font-display flex flex-wrap items-center gap-2 text-xl font-bold">
            {tr("How will you pay?", "কীভাবে টাকা দেবেন?")}
            <span className="tnum rounded-full bg-[var(--gold)] px-3 py-1 text-sm font-extrabold text-[#2e2205]">
              {tr("Total", "মোট")} {bdt(total)}
            </span>
          </h2>
          <p className="mt-2 text-sm text-[var(--dim)]">
            {tr(
              "Pay online to the company's own number/account below, or choose cash on delivery and pay at the ghat. Either way the ticket is created immediately as Pending and goes only to ",
              "নিচে কোম্পানির নিজের নম্বর/অ্যাকাউন্টে অনলাইনে টাকা দিন, অথবা ক্যাশ অন ডেলিভারি বেছে ঘাটে নগদ দিন। দুই ক্ষেত্রেই টিকিট সঙ্গে সঙ্গে Pending হিসেবে তৈরি হয়ে শুধু ",
            )}
            <strong>{companyLabel(l.company)}</strong>
            {tr(
              " for approval (Super Admin oversight).",
              "-এর কাছে অনুমোদনের জন্য যাবে (সুপার অ্যাডমিন তদারকি করেন)।",
            )}
          </p>

          <div className="mt-4 grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label={tr("Payment choice", "পেমেন্টের পছন্দ")}>
            <button type="button" role="radio" aria-checked={payMode === "online"}
              disabled={!firstOnline}
              onClick={() => setPayMode("online")}
              className={`rounded-3xl border-2 p-4 text-left transition disabled:cursor-not-allowed disabled:opacity-50 ${
                payMode === "online" ? "border-[var(--gold)] bg-[var(--gold)]/10" : "border-[var(--border)]"}`}>
              <span className="flex items-center gap-2 font-display text-lg font-extrabold">
                <Wallet size={20} className="text-[var(--ocean)] dark:text-[var(--sky)]" aria-hidden />
                {tr("Online payment", "অনলাইন পেমেন্ট")}
              </span>
              <span className="mt-1 block text-xs leading-relaxed text-[var(--dim)]">
                {firstOnline
                  ? tr("bKash / Nagad / Rocket to the company number, or bank transfer — then submit the Transaction ID.", "কোম্পানির নম্বরে বিকাশ / নগদ / রকেট, অথবা ব্যাংক ট্রান্সফার — তারপর ট্রানজেকশন আইডি জমা দিন।")
                  : tr("This company has not added online payment numbers for this launch yet.", "কোম্পানি এখনো এই লঞ্চের জন্য অনলাইন পেমেন্ট নম্বর দেয়নি।")}
              </span>
              <span className="mt-2 block"><PaymentBadges payment={{ ...paySetup, cashOnDelivery: false }} /></span>
            </button>
            <button type="button" role="radio" aria-checked={payMode === "cod"}
              disabled={!paySetup.cashOnDelivery}
              onClick={() => setPayMode("cod")}
              className={`rounded-3xl border-2 p-4 text-left transition disabled:cursor-not-allowed disabled:opacity-50 ${
                payMode === "cod" ? "border-emerald-500 bg-emerald-50" : "border-[var(--border)]"}`}>
              <span className="flex items-center gap-2 font-display text-lg font-extrabold">
                <Banknote size={20} className="text-emerald-600" aria-hidden />
                {tr("Cash on delivery", "ক্যাশ অন ডেলিভারি")}
              </span>
              <span className="mt-1 block text-xs leading-relaxed text-[var(--dim)]">
                {paySetup.cashOnDelivery
                  ? tr("Book now, pay cash at the ghat or on the launch before boarding. No Transaction ID needed.", "এখন বুক করুন, ওঠার আগে ঘাটে বা লঞ্চে নগদ টাকা দিন। ট্রানজেকশন আইডি লাগবে না।")
                  : tr("Cash on delivery is not switched on for this launch — please pay online.", "এই লঞ্চে ক্যাশ অন ডেলিভারি চালু নেই — অনুগ্রহ করে অনলাইনে টাকা দিন।")}
              </span>
            </button>
          </div>

          {payMode === "online" && firstOnline && (
            <div className="mt-5">
              <h3 className="font-display text-base font-bold">
                {tr("Pay to the company's number", "কোম্পানির নম্বরে টাকা পাঠান")}
              </h3>
              <p className="mt-0.5 text-xs text-[var(--dim)]">
                {tr("Each number shows which methods it accepts (✓ tick). Tap the method you will pay with.", "প্রতিটি নম্বরের পাশে কোন কোন মাধ্যমে টাকা নেওয়া হয় তা দেখা যাচ্ছে (✓ টিক)। যে মাধ্যমে টাকা দেবেন সেটিতে চাপ দিন।")}
              </p>
              <div className="mt-3 grid gap-3">
                {paySetup.numbers.map((n) => (
                  <div key={n.number}
                    className={`rounded-3xl border-2 p-4 transition ${
                      payDestination === n.number && onlineMethod !== "bank"
                        ? "border-[var(--gold)] bg-[var(--gold)]/8" : "border-[var(--border)]"}`}>
                    <p className="tnum text-2xl font-extrabold tracking-wide">{bnDigits(n.number)}</p>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--dim)]">
                      {companyLabel(l.company)} · {tr("payment number", "পেমেন্ট নম্বর")}
                    </p>
                    <div className="mt-2.5 flex flex-wrap gap-2" role="group"
                      aria-label={tr(`Payment methods for ${n.number}`, `${bnDigits(n.number)} নম্বরের পেমেন্ট মাধ্যম`)}>
                      {PAYMENT_METHODS.map((m) => {
                        const ticked = n[m.key];
                        const active = ticked && onlineMethod === m.key && payDestination === n.number;
                        return (
                          <button key={m.key} type="button" disabled={!ticked}
                            aria-pressed={active}
                            aria-label={ticked
                              ? tr(`Pay with ${m.label} to ${n.number}`, `${bnDigits(n.number)} নম্বরে ${m.labelBn}-এ টাকা দিন`)
                              : tr(`${m.label} not accepted on ${n.number}`, `${bnDigits(n.number)} নম্বরে ${m.labelBn} নেওয়া হয় না`)}
                            onClick={() => { setOnlineMethod(m.key); setPayDestination(n.number); }}
                            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-extrabold transition ${
                              !ticked
                                ? "cursor-not-allowed bg-[var(--surface-2)] text-[var(--dim)] opacity-45 line-through"
                                : active
                                  ? "text-white shadow-lg ring-2 ring-[var(--gold)]"
                                  : "text-white opacity-80 hover:opacity-100"}`}
                            style={ticked ? { backgroundColor: m.brand } : undefined}>
                            {ticked ? "✓ " : ""}{isBn() ? m.labelBn : m.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
                {hasBankPayment(paySetup) && (
                  <button type="button" aria-pressed={onlineMethod === "bank"}
                    onClick={() => {
                      setOnlineMethod("bank");
                      setPayDestination(paySetup.bank.accountNumber);
                    }}
                    className={`rounded-3xl border-2 p-4 text-left transition ${
                      onlineMethod === "bank"
                        ? "border-[var(--gold)] bg-[var(--gold)]/8" : "border-[var(--border)]"}`}>
                    <span className="flex items-center gap-2 font-display text-lg font-extrabold">
                      <Landmark size={19} className="text-[var(--ocean)] dark:text-[var(--sky)]" aria-hidden />
                      {tr("Bank payment", "ব্যাংক পেমেন্ট")} · {paySetup.bank.bankName}
                    </span>
                    <span className="tnum mt-1.5 block text-sm">
                      {tr("Account", "অ্যাকাউন্ট")}: <strong className="text-base tracking-wide">{paySetup.bank.accountNumber}</strong>
                    </span>
                    {paySetup.bank.accountName && (
                      <span className="block text-sm text-[var(--dim)]">
                        {tr("Account name", "অ্যাকাউন্টের নাম")}: {paySetup.bank.accountName}
                      </span>
                    )}
                    {paySetup.bank.branch && (
                      <span className="block text-sm text-[var(--dim)]">
                        {tr("Branch", "শাখা")}: {paySetup.bank.branch}
                      </span>
                    )}
                  </button>
                )}
              </div>

              <div className="mt-4 rounded-2xl bg-[var(--surface-2)] p-4 text-sm">
                <p className="font-bold">
                  {tr("Send", "পাঠান")} <span className="tnum">{bdt(total)}</span>{" "}
                  {onlineMethod === "bank"
                    ? tr(`to the ${paySetup.bank.bankName} account above`, `উপরের ${paySetup.bank.bankName} অ্যাকাউন্টে`)
                    : tr(`by ${paymentLabel(onlineMethod)} to`, `${paymentLabel(onlineMethod)}-এ`)}{" "}
                  {onlineMethod !== "bank" && <span className="tnum">{bnDigits(payDestination)}</span>}
                </p>
                <ol className="mt-2 list-decimal space-y-1 pl-5 text-[var(--dim)]">
                  {onlineMethod === "bank" ? (
                    <>
                      <li>{tr("Transfer the amount to the bank account above (app, internet banking or branch).", "উপরের ব্যাংক অ্যাকাউন্টে টাকা পাঠান (অ্যাপ, ইন্টারনেট ব্যাংকিং বা শাখা থেকে)।")}</li>
                      <li>{tr("Copy the transaction / reference ID from the confirmation and paste it below.", "প্রমাণ থেকে ট্রানজেকশন / রেফারেন্স আইডি কপি করে নিচে বসান।")}</li>
                    </>
                  ) : (
                    <>
                      <li>{tr(`Open your ${paymentLabel(onlineMethod)} app and choose Send Money (or Payment).`, `আপনার ${paymentLabel(onlineMethod)} অ্যাপ খুলে “সেন্ড মানি” (অথবা পেমেন্ট) বেছে নিন।`)}</li>
                      <li>{tr("Enter the company number above and the amount", "উপরের কোম্পানির নম্বর ও টাকার পরিমাণ দিন")} <strong className="tnum">{bdt(total)}</strong>{tr(".", "।")}</li>
                      <li>{tr("Confirm with your PIN.", "পিন দিয়ে নিশ্চিত করুন।")}</li>
                      <li>{tr("Copy the Transaction ID from the confirmation screen / SMS and paste it below.", "প্রমাণের পর্দা / এসএমএস থেকে ট্রানজেকশন আইডি কপি করে নিচে বসান।")}</li>
                    </>
                  )}
                </ol>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div>
                  <label className={labelCls} htmlFor="bk-sender">
                    {onlineMethod === "bank"
                      ? tr("Your account / mobile (paid from, optional)", "আপনার অ্যাকাউন্ট / মোবাইল (যেখান থেকে পাঠিয়েছেন, ঐচ্ছিক)")
                      : tr(`Your ${paymentLabel(onlineMethod)} number (paid from)`, `আপনার ${paymentLabel(onlineMethod)} নম্বর (যেখান থেকে পাঠিয়েছেন)`)}
                  </label>
                  <input id="bk-sender" {...FIELDS.createBooking.senderNumber} className={inputCls} value={sender}
                    onChange={(e) => setSender(onlineMethod === "bank"
                      ? e.target.value.slice(0, 20)
                      : e.target.value.replace(/[^\d]/g, "").slice(0, 11))}
                    placeholder={onlineMethod === "bank"
                      ? tr("Account or mobile number", "অ্যাকাউন্ট বা মোবাইল নম্বর")
                      : tr("11-digit mobile number", "১১ সংখ্যার মোবাইল নম্বর")}
                    inputMode={onlineMethod === "bank" ? "text" : "numeric"} autoComplete="tel" />
                </div>
                <div>
                  <label className={labelCls} htmlFor="bk-trxid">{tr("Transaction ID", "ট্রানজেকশন আইডি")}</label>
                  <input id="bk-trxid" {...FIELDS.createBooking.transactionId} className={`${inputCls} tnum uppercase`}
                    value={trxId}
                    onChange={(e) => setTrxId(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20))}
                    placeholder={tr("e.g. 9HX7K2LMNP", "যেমন: 9HX7K2LMNP")} autoComplete="off" />
                  <p className="mt-1 text-xs text-[var(--dim)]">
                    {tr(`8–20 letters/numbers from your ${paymentLabel(onlineMethod)} confirmation. Each Transaction ID can be used once.`, `আপনার ${paymentLabel(onlineMethod)} প্রমাণের ৮–২০টি অক্ষর/সংখ্যা। প্রতিটি ট্রানজেকশন আইডি একবারই ব্যবহার করা যাবে।`)}
                  </p>
                </div>
              </div>
            </div>
          )}

          {payMode === "cod" && (
            <div className="mt-5 rounded-3xl border-2 border-emerald-300 bg-emerald-50 p-5">
              <p className="flex items-center gap-2 font-display text-lg font-extrabold text-emerald-900">
                <Banknote size={22} aria-hidden />
                {tr("Pay cash at the ghat", "ঘাটে নগদ টাকা দিন")} · <span className="tnum">{bdt(total)}</span>
              </p>
              <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-emerald-900/80">
                <li>{tr("Book now — your ticket is created immediately as Pending.", "এখন বুক করুন — টিকিট সঙ্গে সঙ্গে Pending হিসেবে তৈরি হবে।")}</li>
                <li>{tr(`Before boarding, pay ${bdt(total)} in cash at the ghat or on the launch to ${companyLabel(l.company)}.`, `ওঠার আগে ঘাটে বা লঞ্চে ${companyLabel(l.company)}-কে নগদ ${bdt(total)} দিন।`)}</li>
                <li>{tr("The company approves the ticket after receiving the cash; then download it again so the QR shows “Verified”.", "টাকা পেলে কোম্পানি টিকিট অনুমোদন করবে; তারপর আবার ডাউনলোড করলে কিউআরে “Verified” দেখাবে।")}</li>
              </ol>
            </div>
          )}

          <p className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-medium text-amber-900">
            {payMode === "cod"
              ? tr(
                  `Your downloadable ticket (PDF / image, with QR) is created right away as “Pending” and goes only to the ${companyLabel(l.company)} portal. Scanning the QR shows only the status word.`,
                  `আপনার ডাউনলোডযোগ্য টিকিট (পিডিএফ / ছবি, কিউআরসহ) সঙ্গে সঙ্গে “অপেক্ষমাণ” হিসেবে তৈরি হয়ে শুধু ${companyLabel(l.company)}-এর পোর্টালে যাবে। কিউআর স্ক্যান করলে শুধু অবস্থার শব্দটি দেখা যাবে।`,
                )
              : tr(
                  `After you submit, your downloadable ticket (PDF / image, with QR) is created right away as “Pending” and goes only to the ${companyLabel(l.company)} portal for approval. Scanning the QR shows only the status word. Keep your payment confirmation until it shows “Verified”, then download the ticket again.`,
                  `জমা দেওয়ার পর আপনার ডাউনলোডযোগ্য টিকিট (পিডিএফ / ছবি, কিউআরসহ) সঙ্গে সঙ্গে “অপেক্ষমাণ” হিসেবে তৈরি হয়ে শুধু ${companyLabel(l.company)}-এর পোর্টালে অনুমোদনের জন্য যাবে। কিউআর স্ক্যান করলে শুধু অবস্থার শব্দটি দেখা যাবে। “Verified” না হওয়া পর্যন্ত পেমেন্টের প্রমাণ রাখুন, তারপর টিকিটটি আবার ডাউনলোড করুন।`,
                )}
          </p>
          {error && <p role="alert" className="mt-3 text-sm font-medium text-[var(--danger)]">{error}</p>}
          <div className="mt-6 flex flex-wrap gap-2">
            <button type="button" className={btnGhost} onClick={() => setStep(3)}>{tr("Back", "পেছনে")}</button>
            <button type="submit" className={btnGold} disabled={bookMut.isPending}>
              {bookMut.isPending
                ? tr("Creating your ticket…", "আপনার টিকিট তৈরি হচ্ছে…")
                : payMode === "cod"
                  ? tr("Book now — pay cash at the ghat", "এখন বুক করুন — ঘাটে নগদ দিন")
                  : tr("Submit Transaction ID & get my ticket", "ট্রানজেকশন আইডি জমা দিয়ে টিকিট নিন")}
            </button>
          </div>
        </form>
      )}

      {step === 5 && done && (
        <div>
          <p className="mb-4 flex items-center gap-2 rounded-2xl border border-emerald-300 bg-emerald-50 p-4 font-semibold text-emerald-900">
            <CheckCircle2 size={20} aria-hidden />
            {done.paymentMethod === "cod"
              ? tr(
                  `Ticket created — pay ${bdt(done.fareBdt)} in cash at the ghat or on the launch before boarding. It was sent only to ${companyLabel(done.companyName)}; they approve it after receiving the cash. Download the ticket below, and after approval download it again so the QR shows “Verified”.`,
                  `টিকিট তৈরি হয়েছে — ওঠার আগে ঘাটে বা লঞ্চে নগদ ${bdt(done.fareBdt)} দিন। টিকিটটি শুধু ${companyLabel(done.companyName)}-এর কাছে গেছে; টাকা পেলে তারা অনুমোদন করবে। নিচে টিকিট ডাউনলোড করুন, অনুমোদনের পর আবার ডাউনলোড করলে কিউআরে “Verified” দেখা যাবে।`,
                )
              : tr(
                  `Ticket created and sent only to ${companyLabel(done.companyName)} for approval — download the ticket (PDF / image) below, or find it anytime under My Tickets. After approval, download it again so the QR shows “Verified”.`,
                  `টিকিট তৈরি হয়ে অনুমোদনের জন্য শুধু ${companyLabel(done.companyName)}-এর কাছে গেছে — নিচে টিকিট (পিডিএফ / ছবি) ডাউনলোড করুন, অথবা যেকোনো সময় “আমার টিকিট”-এ পাবেন। অনুমোদনের পর আবার ডাউনলোড করলে কিউআরে “Verified” দেখা যাবে।`,
                )}
          </p>
          <TicketCard ctx={ctx} booking={done} />
          <div className="mt-5 flex flex-wrap gap-2">
            <button type="button" className={btnPrimary} onClick={() => ctx.openDash("tickets")}>
              {tr("Go to My Tickets", "আমার টিকিটে যান")}
            </button>
            <button type="button" className={btnGhost} onClick={() => ctx.go("home")}>{tr("Back to home", "হোমে ফিরুন")}</button>
          </div>
        </div>
      )}
    </div>
  );
}

interface DashItem { id: string; label: string; labelBn: string; icon: ReactNode }

const DASH_NAV: Record<Role, DashItem[]> = {
  passenger: [
    { id: "overview", label: "Overview", labelBn: "সারসংক্ষেপ", icon: <LayoutDashboard size={17} aria-hidden /> },
    { id: "find", label: "Find Launch", labelBn: "লঞ্চ খুঁজুন", icon: <Search size={17} aria-hidden /> },
    { id: "tickets", label: "My Tickets", labelBn: "আমার টিকিট", icon: <Ticket size={17} aria-hidden /> },
    { id: "favorites", label: "Favorite Routes", labelBn: "প্রিয় রুট", icon: <Heart size={17} aria-hidden /> },
    { id: "reviews", label: "Review / Complaint", labelBn: "রিভিউ / অভিযোগ", icon: <MessageSquareWarning size={17} aria-hidden /> },
    { id: "notifications", label: "Notifications", labelBn: "বিজ্ঞপ্তি", icon: <Bell size={17} aria-hidden /> },
    { id: "profile", label: "Profile & Settings", labelBn: "প্রোফাইল ও সেটিংস", icon: <User size={17} aria-hidden /> },
    { id: "help", label: "Help — Email Support", labelBn: "সাহায্য — ইমেইল সহায়তা", icon: <Mail size={17} aria-hidden /> },
  ],
  company: [
    { id: "overview", label: "Overview", labelBn: "সারসংক্ষেপ", icon: <LayoutDashboard size={17} aria-hidden /> },
    { id: "launches", label: "My Launches", labelBn: "আমার লঞ্চসমূহ", icon: <Ship size={17} aria-hidden /> },
    { id: "add-launch", label: "Add Launch", labelBn: "লঞ্চ যোগ করুন", icon: <Plus size={17} aria-hidden /> },
    { id: "bookings", label: "Ticket Approvals", labelBn: "টিকিট অনুমোদন", icon: <ClipboardList size={17} aria-hidden /> },
    { id: "reviews", label: "Reviews & Complaints", labelBn: "রিভিউ ও অভিযোগ", icon: <MessageSquareWarning size={17} aria-hidden /> },
    { id: "apply", label: "Company Approval", labelBn: "কোম্পানির অনুমোদন", icon: <Building2 size={17} aria-hidden /> },
    { id: "notifications", label: "Notifications", labelBn: "বিজ্ঞপ্তি", icon: <Bell size={17} aria-hidden /> },
  ],
  admin: [
    { id: "overview", label: "Overview", labelBn: "সারসংক্ষেপ", icon: <LayoutDashboard size={17} aria-hidden /> },
    { id: "companies", label: "Company Approvals", labelBn: "কোম্পানি অনুমোদন", icon: <Building2 size={17} aria-hidden /> },
    { id: "launches", label: "Launch Verification", labelBn: "লঞ্চ যাচাই", icon: <Ship size={17} aria-hidden /> },
    { id: "bookings", label: "Bookings & Payments", labelBn: "বুকিং ও পেমেন্ট", icon: <Ticket size={17} aria-hidden /> },
    { id: "reviews", label: "Reviews & Complaints", labelBn: "রিভিউ ও অভিযোগ", icon: <MessageSquareWarning size={17} aria-hidden /> },
    { id: "security", label: "Security", labelBn: "নিরাপত্তা", icon: <ShieldCheck size={17} aria-hidden /> },
    { id: "audit", label: "Audit Logs", labelBn: "কার্যক্রমের রেকর্ড", icon: <ScrollText size={17} aria-hidden /> },
    { id: "notifications", label: "Notifications", labelBn: "বিজ্ঞপ্তি", icon: <Bell size={17} aria-hidden /> },
  ],
};

const ROLE_TITLES: Record<Role, string> = {
  passenger: "Passenger Dashboard",
  company: "Company Dashboard",
  admin: "Super Admin Dashboard",
};
const ROLE_TITLES_BN: Record<Role, string> = {
  passenger: "যাত্রীর ড্যাশবোর্ড",
  company: "কোম্পানির ড্যাশবোর্ড",
  admin: "সুপার অ্যাডমিন ড্যাশবোর্ড",
};

function StatCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className={`${cardCls} p-5`}>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--dim)]">{label}</p>
      <p className="tnum mt-1.5 text-3xl font-bold">{value}</p>
      {sub ? <p className="mt-0.5 text-xs text-[var(--dim)]">{sub}</p> : null}
    </div>
  );
}

function NotificationsPanel({ ctx }: { ctx: AppCtx }) {
  const queryClient = useQueryClient();
  const notes = ctx.state?.notifications ?? [];
  const readMut = useMutation({
    mutationFn: (id?: number) => api.markNotificationsRead(id ? { id, ...tok() } : { ...tok() }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["state"] }),
  });
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-2xl font-bold">{tr("Notification Center", "বিজ্ঞপ্তি কেন্দ্র")}</h2>
        <button type="button" className={btnGhost} onClick={() => readMut.mutate(undefined)}
          disabled={notes.every((n) => n.isRead)}>
          {tr("Mark all read", "সব পড়া হয়েছে")}
        </button>
      </div>
      {notes.length === 0 ? (
        <EmptyState icon={<Bell size={34} aria-hidden />}
          title={tr("No notifications yet", "এখনো কোনো বিজ্ঞপ্তি নেই")}
          body={tr("Booking confirmations, delay alerts, schedule changes and security notices will arrive here.", "বুকিং নিশ্চিতকরণ, দেরির খবর, সময়সূচির পরিবর্তন ও নিরাপত্তা বিজ্ঞপ্তি এখানে আসবে।")} />
      ) : (
        <ul className="space-y-3">
          {notes.map((n) => (
            <li key={n.id} className={`${cardCls} p-4 ${n.isRead ? "" : "border-l-4 border-l-[var(--gold)]"}`}>
              <div className="flex flex-wrap items-center gap-2">
                <strong>{isBn() && n.titleBn ? n.titleBn : n.title}</strong>
                <span className="rounded-full bg-[var(--surface-2)] px-2 py-0.5 text-[11px] font-semibold uppercase">
                  {n.kind === "booking" ? tr("Booking", "বুকিং")
                    : n.kind === "approval" ? tr("Approval", "অনুমোদন")
                    : n.kind === "delay" ? tr("Delay", "দেরি")
                    : n.kind}
                </span>
                <span className="ml-auto text-xs text-[var(--dim)]">{fmtDateTime(n.createdAt)}</span>
              </div>
              <p className="mt-1 text-sm text-[var(--dim)]">{isBn() && n.bodyBn ? n.bodyBn : n.body}</p>
              {!n.isRead && (
                <button type="button" className="mt-2 text-sm font-semibold text-[var(--ocean)] dark:text-[var(--sky)]"
                  onClick={() => readMut.mutate(n.id)}>
                  {tr("Mark read", "পড়া হয়েছে")}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Review / অভিযোগ: sidebar list of currently active launches — click a
 * launch, then write. Goes to the Super Admin (name + mobile) and the
 * owning company (name only).
 */
function ReviewComplaintPanel({ ctx }: { ctx: AppCtx }) {
  const queryClient = useQueryClient();
  const active = ctx.launches;
  const [selectedId, setSelectedId] = useState<string>(active[0]?.id ?? "");
  const selected = active.find((l) => l.id === selectedId) ?? active[0];
  const [kind, setKind] = useState<"review" | "complaint">("review");
  const [rating, setRating] = useState(5);
  const [author, setAuthor] = useState(ctx.userName === "Traveller" ? "" : ctx.userName);
  const [phone, setPhone] = useState(ctx.state?.profile.phone ?? "");
  const [body, setBody] = useState("");
  const [error, setError] = useState("");
  const mut = useMutation({
    mutationFn: () => api.addReview({
      launchId: selected?.id ?? "",
      companyLaunchId: selected?.companyLaunchId ?? null,
      launchName: selected?.name ?? "",
      author: author.trim(), passengerPhone: phone.trim(), kind,
      rating: kind === "review" ? rating : 0, body: body.trim(),
      ...tok(),
    }),
    onSuccess: () => {
      setBody("");
      setError("");
      ctx.toast(kind === "complaint"
        ? tr(`Complaint sent for ${selected?.name} — the owning company (name only) and Super Admin (name + mobile) can see it.`,
            `অভিযোগ পাঠানো হয়েছে — ${selected?.name} · ওই লঞ্চের কোম্পানি (শুধু নাম) ও সুপার অ্যাডমিন (নাম + মোবাইল) দেখতে পাবেন।`)
        : tr(`Review sent for ${selected?.name} — the owning company (name only) and Super Admin (name + mobile) can see it.`,
            `রিভিউ পাঠানো হয়েছে — ${selected?.name} · ওই লঞ্চের কোম্পানি (শুধু নাম) ও সুপার অ্যাডমিন (নাম + মোবাইল) দেখতে পাবেন।`));
      queryClient.invalidateQueries({ queryKey: ["state"] });
      queryClient.invalidateQueries({ queryKey: ["company-reviews"] });
      queryClient.invalidateQueries({ queryKey: ["admin-reviews"] });
    },
    onError: (e) => setError(errText(e, "Could not send. Please try again.", "পাঠানো যায়নি। আবার চেষ্টা করুন।")),
  });
  return (
    <div>
      <h2 className="font-display text-3xl font-bold">{tr("Review / Complaint", "রিভিউ / অভিযোগ")}</h2>
      <p className="mt-1 max-w-2xl text-sm text-[var(--dim)]">
        {tr(
          "Click a launch in the currently active list, then write your review or complaint. It goes to both the Super Admin and the company that owns that launch. The company sees only your name; the Super Admin sees your name and mobile number, so they can contact you if needed.",
          "বর্তমানে চালু লঞ্চের তালিকা থেকে লঞ্চটিতে চাপ দিন, তারপর রিভিউ বা অভিযোগ লিখুন। এটি সুপার অ্যাডমিন ও ওই লঞ্চের কোম্পানি — দুই জায়গাতেই যাবে। কোম্পানি শুধু আপনার নাম দেখবে; সুপার অ্যাডমিন নামের সঙ্গে মোবাইল নম্বরও দেখবেন, যাতে প্রয়োজনে যোগাযোগ করতে পারেন।",
        )}
      </p>
      <p className="mt-2 max-w-2xl rounded-2xl border border-[var(--gold)]/50 bg-[var(--gold)]/10 p-3 text-xs font-medium">
        {tr(
          "Every launch here belongs to a verified company, so your review/complaint reaches that owning company directly — and the Super Admin oversees it.",
          "এখানকার প্রতিটি লঞ্চই যাচাই করা কোম্পানির, তাই আপনার রিভিউ/অভিযোগ সরাসরি ওই কোম্পানির কাছেই পৌঁছায় — আর সুপার অ্যাডমিন তদারকি করেন।",
        )}
      </p>
      {active.length === 0 && (
        <div className="mt-6">
          <EmptyState icon={<Ship size={34} aria-hidden />}
            title={tr("No active launches yet", "এখনো কোনো চালু লঞ্চ নেই")}
            body={tr("Reviews and complaints are written for a specific launch. Once a verified company publishes a launch, it will appear here and you can review it.", "রিভিউ ও অভিযোগ নির্দিষ্ট লঞ্চের জন্যই লেখা হয়। যাচাই করা কোম্পানি লঞ্চ প্রকাশ করলেই তা এখানে আসবে, তখন রিভিউ লিখতে পারবেন।")}
            action={<button type="button" className={btnPrimary} onClick={() => ctx.go("explore")}>{tr("Explore launches", "লঞ্চ খুঁজুন")}</button>} />
        </div>
      )}
      <div className="mt-6 grid items-start gap-5 lg:grid-cols-[300px_1fr]">
        <aside className={`${cardCls} overflow-hidden`} aria-label={tr("Currently active launches", "বর্তমানে চালু লঞ্চসমূহ")}>
          <p className="border-b border-[var(--border)] px-4 py-3 text-xs font-bold uppercase tracking-wide text-[var(--dim)]">
            {tr("Active launches", "চালু লঞ্চ")} ({num(active.length)})
          </p>
          <ul className="max-h-[520px] divide-y divide-[var(--border)] overflow-y-auto">
            {active.map((l) => (
              <li key={l.id}>
                <button type="button" onClick={() => setSelectedId(l.id)}
                  aria-current={selected?.id === l.id ? "true" : undefined}
                  className={`w-full px-4 py-3 text-left transition ${
                    selected?.id === l.id
                      ? "bg-[var(--ocean)] text-white"
                      : "hover:bg-[var(--surface-2)]"}`}>
                  <span className="flex items-center justify-between gap-2">
                    <strong className="text-sm">{l.name}</strong>
                    <VerifiedBadge />
                  </span>
                  <span className={`tnum mt-0.5 block text-xs ${selected?.id === l.id ? "text-white/80" : "text-[var(--dim)]"}`}>
                    {portLabel(l.from)} → {portLabel(l.to)} · {tr("departs", "ছাড়ে")} {fmtTime(l.depart)}
                    {l.scheduledDepart ? tr(` (delayed from ${l.scheduledDepart})`, ` (দেরি, আগে ছিল ${fmtTime(l.scheduledDepart)})`) : ""}
                  </span>
                  <span className={`block text-xs ${selected?.id === l.id ? "text-white/70" : "text-[var(--dim)]"}`}>
                    {companyLabel(l.company)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </aside>

        <form className={`${cardCls} p-6`} onSubmit={(e) => {
          e.preventDefault();
          if (!selected) { setError(tr("Choose a launch from the active list first.", "প্রথমে চালু লঞ্চের তালিকা থেকে একটি লঞ্চ বেছে নিন।")); return; }
          if (author.trim().length < 2) { setError(tr("Enter your name.", "আপনার নাম লিখুন।")); return; }
          if (!/^01[3-9]\d{8}$/.test(phone.trim())) {
            setError(tr("Enter your 11-digit mobile number — only the Super Admin sees it.", "আপনার ১১ সংখ্যার মোবাইল নম্বর দিন — শুধু সুপার অ্যাডমিন দেখবেন।"));
            return;
          }
          if (body.trim().length < 3) { setError(tr("Write your review / complaint first.", "প্রথমে আপনার রিভিউ / অভিযোগ লিখুন।")); return; }
          setError("");
          mut.mutate();
        }}>
          <h3 className="font-display text-xl font-bold">
            {selected ? `${selected.name}` : tr("Choose a launch", "লঞ্চ বেছে নিন")}
          </h3>
          {selected && (
            <p className="tnum mt-0.5 text-sm text-[var(--dim)]">
              {portLabel(selected.from)} → {portLabel(selected.to)} · {tr("departs", "ছাড়ে")} {fmtTime(selected.depart)} · {companyLabel(selected.company)}
            </p>
          )}
          <div className="mt-4 grid grid-cols-2 gap-2" role="radiogroup" aria-label={tr("Review or complaint", "রিভিউ নাকি অভিযোগ")}>
            {([["review", tr("Review", "রিভিউ")], ["complaint", tr("Complaint", "অভিযোগ")]] as const).map(([value, label]) => (
              <button key={value} type="button" role="radio" aria-checked={kind === value}
                onClick={() => setKind(value)}
                className={`rounded-xl border-2 px-3 py-2.5 text-sm font-bold transition ${
                  kind === value ? "border-[var(--gold)] bg-[var(--gold)]/10" : "border-[var(--border)]"}`}>
                {label}
              </button>
            ))}
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div>
              <label className={labelCls} htmlFor="rc-author">{tr("Your name", "আপনার নাম")}</label>
              <input id="rc-author" {...FIELDS.addReview.author} className={inputCls} value={author}
                onChange={(e) => setAuthor(e.target.value)} placeholder={tr("Full name", "পুরো নাম")} autoComplete="name" />
            </div>
            <div>
              <label className={labelCls} htmlFor="rc-phone">{tr("Mobile number (only Super Admin sees it)", "মোবাইল নম্বর (শুধু সুপার অ্যাডমিন দেখবেন)")}</label>
              <input id="rc-phone" {...FIELDS.addReview.passengerPhone} className={inputCls} value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/[^\d]/g, "").slice(0, 11))}
                placeholder={tr("11-digit mobile number", "১১ সংখ্যার মোবাইল নম্বর")} inputMode="numeric" autoComplete="tel" />
            </div>
          </div>
          {kind === "review" && (
            <div className="mt-3">
              <label className={labelCls} htmlFor="rc-rating">{tr("Your rating", "আপনার মূল্যায়ন")}</label>
              <select id="rc-rating" className={inputCls} value={rating}
                onChange={(e) => setRating(Number(e.target.value))}>
                {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{tr(`${n} star${n > 1 ? "s" : ""}`, `${num(n)} তারা`)}</option>)}
              </select>
            </div>
          )}
          <div className="mt-3">
            <label className={labelCls} htmlFor="rc-body">
              {kind === "complaint" ? tr("Your complaint", "আপনার অভিযোগ") : tr("Your review", "আপনার রিভিউ")}
            </label>
            <textarea id="rc-body" {...FIELDS.addReview.body} className={inputCls} rows={4} value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder={kind === "complaint"
                ? tr("What went wrong? Journey date, cabin/seat and details help the Super Admin follow up.", "কী সমস্যা হয়েছে? যাত্রার তারিখ, কেবিন/সিট ও বিস্তারিত লিখলে সুপার অ্যাডমিনের খোঁজ নিতে সুবিধা হবে।")
                : tr("How was the journey, cabin and crew?", "যাত্রা, কেবিন ও কর্মীরা কেমন ছিলেন?")} />
          </div>
          {error && <p role="alert" className="mt-3 text-sm font-medium text-[var(--danger)]">{error}</p>}
          <button type="submit" className={`${btnPrimary} mt-5`} disabled={mut.isPending || !selected}>
            {mut.isPending ? tr("Sending…", "পাঠানো হচ্ছে…")
              : kind === "complaint" ? tr("Send complaint", "অভিযোগ পাঠান") : tr("Send review", "রিভিউ পাঠান")}
          </button>
          <p className="mt-3 text-xs text-[var(--dim)]">
            {tr("Complaints are private — they are not shown on the homepage or launch page.", "অভিযোগ গোপনীয় — হোমপেজ বা লঞ্চের পেজে দেখানো হয় না।")}
          </p>
        </form>
      </div>
    </div>
  );
}

function PassengerOverview({ ctx }: { ctx: AppCtx }) {
  const bookings = ctx.state?.bookings ?? [];
  const upcoming = bookings
    .filter((b) => b.status === "confirmed" && b.journeyDate >= today())
    .sort((a, b) => a.journeyDate.localeCompare(b.journeyDate))[0];
  const favorites = ctx.state?.favorites ?? [];
  const unread = ctx.state?.notifications.filter((n) => !n.isRead).length ?? 0;
  return (
    <div className="space-y-8">
      <div>
        <h2 className="font-display text-3xl font-bold">{tr(`Welcome, ${ctx.userName}`, `স্বাগতম, ${ctx.userName}`)}</h2>
        <p className="mt-1 text-sm text-[var(--dim)]">
          {upcoming
            ? tr(`Next journey: ${upcoming.fromPort} → ${upcoming.toPort} · ${fmtDate(upcoming.journeyDate)}`,
                `পরের যাত্রা: ${portLabel(upcoming.fromPort)} → ${portLabel(upcoming.toPort)} · ${fmtDate(upcoming.journeyDate)}`)
            : tr("No upcoming journey yet.", "এখনো কোনো আসন্ন যাত্রা নেই।")}
        </p>
      </div>

      <section>
        <h3 className="font-display mb-3 text-xl font-bold">{tr("Find a launch", "লঞ্চ খুঁজুন")}</h3>
        <SearchBar ctx={ctx} />
      </section>

      {upcoming ? (
        <section>
          <h3 className="font-display mb-3 text-xl font-bold">{tr("Your next ticket", "আপনার পরের টিকিট")}</h3>
          <TicketCard ctx={ctx} booking={upcoming} />
        </section>
      ) : null}

      <div className="grid grid-cols-3 gap-3">
        <button type="button" onClick={() => ctx.openDash("tickets")} className="text-left">
          <StatCard label={tr("My tickets", "আমার টিকিট")} value={num(bookings.filter((b) => b.status === "confirmed").length)} />
        </button>
        <button type="button" onClick={() => ctx.openDash("favorites")} className="text-left">
          <StatCard label={tr("Favorite routes", "প্রিয় রুট")} value={num(favorites.length)} />
        </button>
        <button type="button" onClick={() => ctx.openDash("notifications")} className="text-left">
          <StatCard label={tr("New alerts", "নতুন বিজ্ঞপ্তি")} value={num(unread)} />
        </button>
      </div>

      <SupportEmail />
    </div>
  );
}

function PassengerSection({ ctx }: { ctx: AppCtx }) {
  const queryClient = useQueryClient();
  const section = ctx.dashSection;
  const bookings = ctx.state?.bookings ?? [];
  const [profileForm, setProfileForm] = useState<null | {
    name: string; email: string; phone: string; homePort: string;
    language: "en" | "bn"; notifyBooking: boolean; notifyDelay: boolean; notifyPromo: boolean;
  }>(null);
  const profileMut = useMutation({
    mutationFn: (v: NonNullable<typeof profileForm>) => api.updateProfile({ ...v, ...tok() }),
    onSuccess: () => {
      ctx.toast(tr("Profile saved.", "প্রোফাইল সংরক্ষিত হয়েছে।"));
      queryClient.invalidateQueries({ queryKey: ["state"] });
    },
  });
  const favMut = useMutation({
    mutationFn: (f: { routeKey: string; fromPort: string; toPort: string }) => api.toggleFavorite({ ...f, ...tok() }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["state"] }),
  });

  if (section === "overview") return <PassengerOverview ctx={ctx} />;
  if (section === "reviews") return <ReviewComplaintPanel ctx={ctx} />;
  if (section === "find") return <Explore ctx={ctx} />;
  if (section === "notifications") return <NotificationsPanel ctx={ctx} />;

  if (section === "bookings" || section === "tickets") {
    const list = bookings;
    return (
      <div>
        <h2 className="font-display mb-4 text-2xl font-bold">
          {tr("My Tickets", "আমার টিকিট")}
        </h2>
        {list.length === 0 ? (
          <EmptyState icon={<Ticket size={34} aria-hidden />}
            title={tr("No tickets yet", "এখনো কোনো টিকিট নেই")}
            body={tr("Book a launch and pay online to the company's number, or cash on delivery at the ghat — your downloadable QR e-ticket will live here.", "লঞ্চ বুক করে কোম্পানির নম্বরে অনলাইনে টাকা দিন, অথবা ঘাটে ক্যাশ অন ডেলিভারিতে দিন — ডাউনলোডযোগ্য কিউআর ই-টিকিট এখানে থাকবে।")}
            action={<button type="button" className={btnPrimary} onClick={() => ctx.openDash("find")}>{tr("Find a launch", "লঞ্চ খুঁজুন")}</button>} />
        ) : (
          <div className="space-y-4">{list.map((b) => <TicketCard key={b.id} ctx={ctx} booking={b} />)}</div>
        )}
      </div>
    );
  }

  if (section === "favorites") {
    const favorites = ctx.state?.favorites ?? [];
    return (
      <div>
        <h2 className="font-display mb-4 text-2xl font-bold">{tr("Favorite Routes", "প্রিয় রুট")}</h2>
        {favorites.length === 0 ? (
          <EmptyState icon={<Heart size={34} aria-hidden />} title={tr("No favorite routes yet", "এখনো কোনো প্রিয় রুট নেই")}
            body={tr("Tap “Save route” on any launch page and it will appear here for one-tap searching.", "যেকোনো লঞ্চের পেজে “রুট সংরক্ষণ করুন” চাপুন, এক চাপে খোঁজার জন্য এখানে থাকবে।")}
            action={<button type="button" className={btnPrimary} onClick={() => ctx.openDash("find")}>{tr("Find a launch", "লঞ্চ খুঁজুন")}</button>} />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {favorites.map((f) => (
              <div key={f.id} className={`${cardCls} p-5`}>
                <h3 className="font-display text-xl font-bold">{portLabel(f.fromPort)} → {portLabel(f.toPort)}</h3>
                <p className="mt-1 text-sm text-[var(--dim)]">
                  {tr(`${ctx.launches.filter((l) => servesSegment(l, f.fromPort, f.toPort)).length} service(s) on this route`,
                    `এই রুটে ${num(ctx.launches.filter((l) => servesSegment(l, f.fromPort, f.toPort)).length)}টি সেবা`)}
                </p>
                <div className="mt-4 flex gap-2">
                  <button type="button" className={btnPrimary}
                    onClick={() => { ctx.setSearch({ ...ctx.search, from: f.fromPort, to: f.toPort }); ctx.go("explore"); }}>
                    {tr("Search route", "রুট খুঁজুন")}
                  </button>
                  <button type="button" className={btnGhost}
                    onClick={() => favMut.mutate({ routeKey: f.routeKey, fromPort: f.fromPort, toPort: f.toPort })}>
                    {tr("Remove", "সরিয়ে ফেলুন")}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (section === "profile" || section === "settings") {
    const p = ctx.state?.profile;
    const form = profileForm ?? (p ? {
      name: p.name, email: p.email, phone: p.phone, homePort: p.homePort,
      language: (p.language === "bn" ? "bn" : "en") as "en" | "bn",
      notifyBooking: p.notifyBooking, notifyDelay: p.notifyDelay, notifyPromo: p.notifyPromo,
    } : null);
    if (!form) return <p className="text-sm text-[var(--dim)]">{tr("Loading profile…", "প্রোফাইল লোড হচ্ছে…")}</p>;
    const set = (patch: Partial<typeof form>) => setProfileForm({ ...form, ...patch });
    return (
      <form className={`${cardCls} max-w-2xl p-6`} onSubmit={(e) => { e.preventDefault(); profileMut.mutate(form); }}>
        <h2 className="font-display text-2xl font-bold">{tr("Profile & Settings", "প্রোফাইল ও সেটিংস")}</h2>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div>
            <label className={labelCls} htmlFor="pf-name">{tr("Full name", "পুরো নাম")}</label>
            <input id="pf-name" {...FIELDS.updateProfile.name} className={inputCls} value={form.name} onChange={(e) => set({ name: e.target.value })} />
          </div>
          <div>
            <label className={labelCls} htmlFor="pf-email">{tr("Email", "ইমেইল")}</label>
            <input id="pf-email" {...FIELDS.updateProfile.email} type="email" className={inputCls} value={form.email} onChange={(e) => set({ email: e.target.value })} />
          </div>
          <div>
            <label className={labelCls} htmlFor="pf-phone">{tr("Mobile number", "মোবাইল নম্বর")}</label>
            <input id="pf-phone" {...FIELDS.updateProfile.phone} className={inputCls} value={form.phone} onChange={(e) => set({ phone: e.target.value })} />
          </div>
          <div>
            <label className={labelCls} htmlFor="pf-port">{tr("Home port", "নিজের ঘাট")}</label>
            <input id="pf-port" {...FIELDS.updateProfile.homePort} className={inputCls} value={form.homePort}
              onChange={(e) => set({ homePort: e.target.value })}
              list="pf-port-suggestions" autoComplete="off"
              placeholder={tr("Type your home terminal", "নিজের ঘাটের নাম লিখুন")} />
            <datalist id="pf-port-suggestions">
              {PORTS.map((x) => <option key={x.name} value={isBn() ? portLabel(x.name) : x.name} />)}
            </datalist>
          </div>
          <div>
            <label className={labelCls} htmlFor="pf-lang">{tr("Language", "ভাষা")}</label>
            <select id="pf-lang" className={inputCls} value={form.language}
              onChange={(e) => {
                const v = e.target.value as "en" | "bn";
                set({ language: v });
                ctx.setLang(v);
              }}>
              <option value="en">English</option>
              <option value="bn">বাংলা</option>
            </select>
          </div>
        </div>
        <fieldset className="mt-6">
          <legend className="text-sm font-bold">{tr("Notifications", "বিজ্ঞপ্তি")}</legend>
          <div className="mt-2 space-y-2 text-sm">
            {([
              ["notifyBooking", tr("Booking & payment confirmations", "বুকিং ও পেমেন্ট নিশ্চিতকরণ")],
              ["notifyDelay", tr("Delay, schedule-change & cancellation alerts", "দেরি, সময়সূচি পরিবর্তন ও বাতিলের খবর")],
              ["notifyPromo", tr("Offers and new-route announcements", "অফার ও নতুন রুটের ঘোষণা")],
            ] as const).map(([key, label]) => (
              <label key={key} className="flex items-center gap-2">
                <input type="checkbox" checked={form[key]}
                  onChange={(e) => set({ [key]: e.target.checked } as Partial<typeof form>)}
                  className="h-4 w-4 accent-[var(--ocean)]" />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        <button type="submit" className={`${btnPrimary} mt-6`} disabled={profileMut.isPending}>
          {profileMut.isPending ? tr("Saving…", "সংরক্ষণ হচ্ছে…") : tr("Save changes", "পরিবর্তন সংরক্ষণ করুন")}
        </button>
        <p className="mt-3 text-xs text-[var(--dim)]">
          {tr("Your profile is stored in the app database.", "আপনার প্রোফাইল অ্যাপের ডেটাবেসে সংরক্ষিত থাকে।")}
        </p>
      </form>
    );
  }

  if (section === "help") {
    return (
      <div className="max-w-2xl space-y-5">
        <div>
          <h2 className="font-display text-2xl font-bold">{tr("Help & Support", "সাহায্য ও সহায়তা")}</h2>
          <p className="mt-1 text-sm text-[var(--dim)]">
            {tr("Help / Call Center is by email only — write to us and we will help with tickets, payments and refunds. For an emergency on a launch, alert the crew first.",
              "সাহায্য / কল সেন্টার শুধু ইমেইলে — আমাদের লিখুন, টিকিট, পেমেন্ট ও ফেরত নিয়ে সাহায্য করব। লঞ্চে জরুরি অবস্থায় প্রথমে কর্মীদের জানান।")}
          </p>
        </div>
        <SupportEmail />
        <div className={`${cardCls} p-5`}>
          <h3 className="font-display text-lg font-bold">{tr("Before you email", "ইমেইল করার আগে")}</h3>
          <ul className="mt-2 space-y-1.5 text-sm text-[var(--dim)]">
            <li>· {tr("Keep your booking reference and ticket code ready (My Tickets).", "বুকিং নম্বর ও টিকিট কোড হাতের কাছে রাখুন (আমার টিকিট)।")}</li>
            <li>· {tr("For payment questions, keep your bKash/Nagad/Rocket/bank Transaction ID and confirmation SMS. Cash-on-delivery tickets are approved by the company after they receive the cash.", "পেমেন্টের প্রশ্নে বিকাশ/নগদ/রকেট/ব্যাংকের ট্রানজেকশন আইডি ও প্রমাণের এসএমএস রাখুন। ক্যাশ অন ডেলিভারি টিকিট কোম্পানি নগদ টাকা পাওয়ার পর অনুমোদন করে।")}</li>
            <li>· {tr("Every schedule and fare here was published by a verified company — there is no demo data. Pay online to the company's bKash/Nagad/Rocket number or bank account, or cash on delivery at the ghat.", "এখানকার প্রতিটি সময়সূচি ও ভাড়া যাচাই করা কোম্পানির দেওয়া — কোনো ডেমো তথ্য নেই। কোম্পানির বিকাশ/নগদ/রকেট নম্বর বা ব্যাংক অ্যাকাউন্টে অনলাইনে, অথবা ঘাটে ক্যাশ অন ডেলিভারিতে টাকা দিন।")}</li>
          </ul>
        </div>
      </div>
    );
  }

  return <PassengerOverview ctx={ctx} />;
}

/** Approve / reject a TrxID from either portal (company or Super Admin). */
function TicketDecision({ ctx, booking, actor }: {
  ctx: AppCtx; booking: Booking; actor: "super_admin" | "company";
}) {
  const queryClient = useQueryClient();
  const mut = useMutation({
    mutationFn: (decision: "verified" | "rejected") =>
      api.verifyBookingPayment({ id: booking.id, decision, actor, ...tok() }),
    onSuccess: (_r, decision) => {
      ctx.toast(decision === "verified"
        ? tr("Ticket approved — payment verified, passenger notified. The QR now shows “Verified” on a fresh download.",
            "টিকিট অনুমোদিত — পেমেন্ট যাচাই হয়েছে, যাত্রীকে জানানো হয়েছে। নতুন ডাউনলোডে কিউআরে এখন “Verified” দেখা যাবে।")
        : tr("Ticket rejected — cancelled, passenger notified.", "টিকিট প্রত্যাখ্যাত — বাতিল হয়েছে, যাত্রীকে জানানো হয়েছে।"));
      queryClient.invalidateQueries({ queryKey: ["state"] });
    },
    onError: (e) => ctx.toast(errText(e, "Could not update the ticket.", "টিকিট হালনাগাদ করা যায়নি।")),
  });
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <p className="text-xs text-[var(--dim)]">
        {companyLabel(booking.companyName)} · {paymentLabel(booking.paymentMethod)} ·{" "}
        {booking.paymentStatus === "pending_verification" ? tr("pending verification", "যাচাই অপেক্ষমাণ")
          : booking.paymentStatus === "verified" ? tr("verified", "যাচাই সম্পন্ন")
          : booking.paymentStatus === "rejected" ? tr("rejected", "প্রত্যাখ্যাত")
          : booking.paymentStatus.replace(/_/g, " ")}
        {isCod(booking)
          ? <> · <strong>{tr("Cash on delivery — approve only after receiving the cash at the ghat/launch", "ক্যাশ অন ডেলিভারি — ঘাটে/লঞ্চে নগদ টাকা পাওয়ার পরই অনুমোদন করুন")}</strong></>
          : <>
              {booking.paymentDestination ? <> · {tr("paid to", "যে নম্বরে পাঠানো")} <span className="tnum font-bold">{bnDigits(booking.paymentDestination)}</span></> : null}
              {booking.transactionId ? <> · {tr("Transaction ID", "ট্রানজেকশন আইডি")} <strong className="tnum">{booking.transactionId}</strong></> : null}
              {booking.senderNumber ? <> · {tr("from", "যেখান থেকে")} <span className="tnum">{bnDigits(booking.senderNumber)}</span></> : null}
            </>}
        {" "}· {tr("booked", "বুক করা")} {fmtDateTime(booking.createdAt)}
        {booking.verifiedBy
          ? <> · {tr("decided by", "সিদ্ধান্ত দিয়েছেন")} {booking.verifiedBy === "company" ? companyLabel(booking.companyName) : tr("Super Admin", "সুপার অ্যাডমিন")}</>
          : null}
      </p>
      {booking.paymentStatus === "pending_verification" && booking.status !== "cancelled" && (
        <>
          <button type="button" className={btnPrimary} disabled={mut.isPending}
            onClick={() => mut.mutate("verified")}>
            <BadgeCheck size={15} aria-hidden /> {isCod(booking)
              ? tr("Cash received — approve ticket", "টাকা পেয়েছি — টিকিট অনুমোদন করুন")
              : tr("Approve ticket", "টিকিট অনুমোদন করুন")}
          </button>
          <button type="button" disabled={mut.isPending}
            className="inline-flex items-center gap-2 rounded-xl border border-red-300 px-4 py-2.5 text-sm font-semibold text-[var(--danger)] disabled:opacity-50"
            onClick={() => mut.mutate("rejected")}>
            {tr("Reject ticket", "টিকিট প্রত্যাখ্যান করুন")}
          </button>
        </>
      )}
    </div>
  );
}

interface LaunchFormState {
  name: string; routeFrom: string; routeTo: string;
  stops: LaunchStop[];
  departureTime: string; arriveTime: string; journeyDate: string;
  routeBoard: string; capacity: number; deckFare: number;
  contactMobile: string; contactEmail: string;
  description: string; inventory: Inventory; facilities: string[];
  payment: LaunchPayment;
}

function FormSection({ title, sub, children }: {
  title: string; sub?: string; children: ReactNode;
}) {
  return (
    <fieldset className="mt-7 rounded-2xl border border-[var(--border)] p-4 sm:p-5">
      <legend className="font-display px-1 text-lg font-bold">{title}</legend>
      {sub ? <p className="-mt-1 mb-3 text-xs leading-relaxed text-[var(--dim)]">{sub}</p> : null}
      {children}
    </fieldset>
  );
}

/**
 * One cabin type (single / double / family / VIP) split into the four
 * sections Sajid specified — attached washroom, balcony, both, neither —
 * each section with its own floor, AC / Non-AC room numbers and its own
 * AC / Non-AC fare per room. Empty section = that section is not offered.
 */
function CabinTypeFields({ typeKey, title, sub, group, onChange, roomHint }: {
  typeKey: "single" | "double" | "family" | "vip";
  title: string;
  sub: string;
  group: CabinGroup;
  onChange: (g: CabinGroup) => void;
  roomHint: string;
}) {
  const [open, setOpen] = useState(typeKey === "single");
  const setVariant = (key: CabinVariantKey, patch: Partial<CabinVariant>) =>
    onChange({ ...group, variants: { ...group.variants, [key]: { ...group.variants[key], ...patch } } });
  const totalRooms = cabinGroupRoomCount(group);
  const sectionsOn = CABIN_VARIANTS.filter(({ key }) =>
    group.variants[key].acRooms.trim() || group.variants[key].nonAcRooms.trim()).length;
  return (
    <FormSection title={title} sub={sub}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="tnum rounded-full bg-[var(--surface-2)] px-3 py-1 text-xs font-bold">
          {tr(`${totalRooms} room(s) · ${sectionsOn}/4 sections`, `${num(totalRooms)}টি রুম · ৪টির মধ্যে ${num(sectionsOn)}টি অংশ`)}
        </span>
        {CABIN_VARIANTS.map((variant) => {
          const v = group.variants[variant.key];
          const n = parseRoomRanges(v.acRooms).length + parseRoomRanges(v.nonAcRooms).length;
          return (
            <span key={variant.key}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                n ? "bg-[var(--ocean)] text-white" : "bg-[var(--surface-2)] text-[var(--dim)] opacity-70"}`}>
              {variant.washroom && <Bath size={11} aria-hidden />}
              {variant.balcony && <DoorOpen size={11} aria-hidden />}
              {!variant.washroom && !variant.balcony && <Wind size={11} aria-hidden />}
              {isBn() ? variant.labelBn : variant.label}{n ? ` · ${num(n)}` : ""}
            </span>
          );
        })}
        <button type="button" className={`${btnGhost} ml-auto !px-3 !py-1.5 text-xs`}
          aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? tr("Hide sections", "অংশগুলো লুকান") : tr("Set rooms & fares", "রুম ও ভাড়া বসান")}
          <ChevronDown size={14} aria-hidden className={open ? "rotate-180 transition" : "transition"} />
        </button>
      </div>
      {open && (
        <div className="mt-4 grid gap-3 lg:grid-cols-2">
          {CABIN_VARIANTS.map((variant) => {
            const v = group.variants[variant.key];
            // Input limits are identical for every type/section in the
            // schema, so the literal FIELDS spreads below (single/both)
            // carry the correct limits for all of them.
            const nonAcCount = parseRoomRanges(v.nonAcRooms).length;
            const acCount = parseRoomRanges(v.acRooms).length;
            const idBase = `cl-${typeKey}-${variant.key}`;
            return (
              <div key={variant.key}
                className="rounded-3xl bg-[var(--surface)] p-4 ring-1 ring-[var(--border)]">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-display text-[15px] font-extrabold leading-snug">{isBn() ? variant.labelBn : variant.label}</p>
                  </div>
                  <span className="flex shrink-0 gap-1.5" aria-hidden>
                    <span className={`flex h-8 w-8 items-center justify-center rounded-xl ${
                      variant.washroom ? "bg-[var(--ocean)] text-white" : "bg-[var(--surface-2)] text-[var(--dim)] opacity-45"}`}>
                      <Bath size={16} />
                    </span>
                    <span className={`flex h-8 w-8 items-center justify-center rounded-xl ${
                      variant.balcony ? "bg-[#0e7c86] text-white" : "bg-[var(--surface-2)] text-[var(--dim)] opacity-45"}`}>
                      <DoorOpen size={16} />
                    </span>
                  </span>
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className={labelCls} htmlFor={`${idBase}-floor`}>{tr("Floor", "তলা")}</label>
                    <input id={`${idBase}-floor`} {...FIELDS.addCompanyLaunch.inventory.single.variants.both.floor} type="number" className={inputCls}
                      value={v.floor}
                      onChange={(e) => setVariant(variant.key, { floor: Number(e.target.value) })} />
                  </div>
                  <p className="tnum self-end pb-2.5 text-xs font-semibold text-[var(--dim)]">
                    {acCount + nonAcCount > 0
                      ? tr(`${acCount} AC · ${nonAcCount} Non-AC room(s)`, `${num(acCount)}টি এসি · ${num(nonAcCount)}টি নন-এসি রুম`)
                      : tr("Leave empty if this section is not offered", "এই অংশ না থাকলে খালি রাখুন")}
                  </p>
                  <div>
                    <label className={labelCls} htmlFor={`${idBase}-nonac-rooms`}>
                      {tr("Non-AC rooms", "নন-এসি রুম")}{nonAcCount ? ` (${num(nonAcCount)})` : ""}
                    </label>
                    <input id={`${idBase}-nonac-rooms`} {...FIELDS.addCompanyLaunch.inventory.single.variants.both.nonAcRooms} className={`${inputCls} tnum`}
                      value={v.nonAcRooms}
                      onChange={(e) => setVariant(variant.key, { nonAcRooms: e.target.value })}
                      placeholder={roomHint} />
                  </div>
                  <div>
                    <label className={labelCls} htmlFor={`${idBase}-nonac-fare`}>
                      {tr("Non-AC fare / room (৳)", "নন-এসি ভাড়া / রুম (৳)")}
                    </label>
                    <input id={`${idBase}-nonac-fare`} {...FIELDS.addCompanyLaunch.inventory.single.variants.both.nonAcFare} type="number" className={inputCls}
                      value={v.nonAcFare}
                      onChange={(e) => setVariant(variant.key, { nonAcFare: Number(e.target.value) })} />
                  </div>
                  <div>
                    <label className={labelCls} htmlFor={`${idBase}-ac-rooms`}>
                      {tr("AC rooms", "এসি রুম")}{acCount ? ` (${num(acCount)})` : ""}
                    </label>
                    <input id={`${idBase}-ac-rooms`} {...FIELDS.addCompanyLaunch.inventory.single.variants.both.acRooms} className={`${inputCls} tnum`}
                      value={v.acRooms}
                      onChange={(e) => setVariant(variant.key, { acRooms: e.target.value })}
                      placeholder={roomHint} />
                  </div>
                  <div>
                    <label className={labelCls} htmlFor={`${idBase}-ac-fare`}>
                      {tr("AC fare / room (৳)", "এসি ভাড়া / রুম (৳)")}
                    </label>
                    <input id={`${idBase}-ac-fare`} {...FIELDS.addCompanyLaunch.inventory.single.variants.both.acFare} type="number" className={inputCls}
                      value={v.acFare}
                      onChange={(e) => setVariant(variant.key, { acFare: Number(e.target.value) })} />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </FormSection>
  );
}


/**
 * Add / edit a company launch with its full inventory: passenger capacity,
 * deck tickets, bus-type numbered seats, single/double/family cabins
 * (floor + AC/Non-AC room ranges), VIP cabins, facilities and real photos.
 * Everything typed here is what passengers see verbatim.
 */
function LaunchForm({ ctx, companyName, initial, launchId, existingPhotos }: {
  ctx: AppCtx; companyName: string;
  initial: LaunchFormState; launchId?: number;
  existingPhotos?: CompanyLaunch["photos"];
}) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<LaunchFormState>(initial);
  const [photoFiles, setPhotoFiles] = useState<Partial<Record<PhotoKind, File>>>({});
  const [photoPreviews, setPhotoPreviews] = useState<Partial<Record<PhotoKind, string>>>({});
  const [removedPhotos, setRemovedPhotos] = useState<PhotoKind[]>([]);
  const [photoError, setPhotoError] = useState("");
  const set = (patch: Partial<LaunchFormState>) => setForm({ ...form, ...patch });
  const setPayment = (patch: Partial<LaunchPayment>) =>
    set({ payment: { ...form.payment, ...patch } });
  // Exactly what passengers will see: empty rows dropped, bank trimmed.
  const cleanPayment: LaunchPayment = {
    numbers: form.payment.numbers
      .map((n) => ({ ...n, number: n.number.trim() }))
      .filter((n) => n.number),
    bank: {
      bankName: form.payment.bank.bankName.trim(),
      accountName: form.payment.bank.accountName.trim(),
      accountNumber: form.payment.bank.accountNumber.trim(),
      branch: form.payment.bank.branch.trim(),
    },
    cashOnDelivery: form.payment.cashOnDelivery,
  };
  const paymentProblem = (() => {
    for (const n of form.payment.numbers) {
      const ticked = n.bkash || n.nagad || n.rocket;
      if (!n.number.trim() && ticked) {
        return tr("A ticked payment method has no mobile number — type the number or remove that row.",
          "টিক দেওয়া পেমেন্ট মাধ্যমের মোবাইল নম্বর দেওয়া হয়নি — নম্বরটি লিখুন অথবা ওই সারি সরান।");
      }
      if (n.number.trim() && !/^01[3-9]\d{8}$/.test(n.number.trim())) {
        return tr(`Payment number ${n.number} is not a valid 11-digit mobile number.`,
          `পেমেন্ট নম্বর ${bnDigits(n.number)} সঠিক ১১ সংখ্যার মোবাইল নম্বর নয়।`);
      }
      if (n.number.trim() && !ticked) {
        return tr(`Tick at least one of bKash / Nagad / Rocket for payment number ${n.number}, or remove that number.`,
          `${bnDigits(n.number)} নম্বরের জন্য বিকাশ / নগদ / রকেটের অন্তত একটিতে টিক দিন, অথবা নম্বরটি সরান।`);
      }
    }
    const seen = cleanPayment.numbers.map((n) => n.number);
    if (new Set(seen).size !== seen.length) {
      return tr("The same payment number is listed twice — keep it once and tick every method it accepts on that one row.",
        "একই পেমেন্ট নম্বর দুবার দেওয়া হয়েছে — একবার রেখে ওই এক সারিতেই সব মাধ্যমের টিক দিন।");
    }
    const bankTouched = Object.values(cleanPayment.bank).some(Boolean);
    if (bankTouched && !(cleanPayment.bank.bankName
      && cleanPayment.bank.accountName && cleanPayment.bank.accountNumber)) {
      return tr("For bank payment, give the bank name, account name and account number (branch is optional) — or clear the bank fields.",
        "ব্যাংক পেমেন্টের জন্য ব্যাংকের নাম, অ্যাকাউন্টের নাম ও অ্যাকাউন্ট নম্বর দিন (শাখা ঐচ্ছিক) — অথবা ব্যাংকের ঘরগুলো খালি করুন।");
    }
    if (!hasOnlinePayment(cleanPayment) && !cleanPayment.cashOnDelivery) {
      return tr("Give passengers a way to pay: add a payment mobile number (tick bKash / Nagad / Rocket) or bank details, or keep cash on delivery on.",
        "যাত্রীদের টাকা দেওয়ার উপায় দিন: পেমেন্ট মোবাইল নম্বর যোগ করুন (বিকাশ / নগদ / রকেটে টিক দিন) অথবা ব্যাংকের তথ্য দিন, নাহলে ক্যাশ অন ডেলিভারি চালু রাখুন।");
    }
    return "";
  })();
  const inv = form.inventory;
  const setInv = (patch: Partial<Inventory>) => set({ inventory: { ...inv, ...patch } });

  const payload = {
    name: form.name.trim(), routeFrom: form.routeFrom.trim(), routeTo: form.routeTo.trim(),
    departureTime: form.departureTime, arriveTime: form.arriveTime,
    journeyDate: form.journeyDate || null, routeBoard: form.routeBoard.trim(),
    stops: form.stops
      .map((st) => ({ name: st.name.trim(), time: st.time }))
      .filter((st) => st.name),
    capacity: form.capacity, deckFare: form.deckFare,
    contactMobile: form.contactMobile.trim(), contactEmail: form.contactEmail.trim(),
    acCabinFare: 0, nonAcCabinFare: 0,
    description: form.description.trim(),
    // Sections are the source of truth; legacy flat fields are cleared so
    // removed rooms never resurrect, and the VIP summary stays in sync.
    inventory: {
      ...inv,
      single: { ...inv.single, acRooms: "", nonAcRooms: "", acFare: 0, nonAcFare: 0 },
      double: { ...inv.double, acRooms: "", nonAcRooms: "", acFare: 0, nonAcFare: 0 },
      family: { ...inv.family, acRooms: "", nonAcRooms: "", acFare: 0, nonAcFare: 0 },
      vip: { ...inv.vip, acRooms: "", nonAcRooms: "", acFare: 0, nonAcFare: 0 },
      vipCount: Math.min(cabinGroupRoomCount(inv.vip), 10),
      vipFare: Math.max(0, ...CABIN_VARIANTS.map(({ key }) =>
        Math.max(inv.vip.variants[key].acFare, inv.vip.variants[key].nonAcFare))),
    },
    facilities: form.facilities,
    payment: cleanPayment,
  };
  const mut = useMutation({
    mutationFn: async () => {
      const id = launchId
        ? (await api.updateCompanyLaunch({ id: launchId, ...payload, ...tok() }), launchId)
        : (await api.addCompanyLaunch({ ...payload, ...tok() })).id;
      for (const { kind } of PHOTO_KINDS) {
        const file = photoFiles[kind];
        if (!file) continue;
        const { dataBase64, mimeType } = await fileToBase64(file);
        if (mimeType !== "image/jpeg" && mimeType !== "image/png" && mimeType !== "image/webp") {
          throw new Error(tr("Photos must be JPG, PNG or WebP images.", "ছবি জেপিজি, পিএনজি বা ওয়েবপি হতে হবে।"));
        }
        await api.uploadLaunchPhoto({ launchId: id, kind, dataBase64, mimeType, ...tok() });
      }
      return id;
    },
    onSuccess: () => {
      ctx.toast(launchId
        ? tr("Launch updated — passengers now see exactly this information, seats, cabins and photos.", "লঞ্চ হালনাগাদ হয়েছে — যাত্রীরা এখন ঠিক এই তথ্য, সিট, কেবিন ও ছবিই দেখবেন।")
        : tr("Launch submitted — pending Super Admin verification.", "লঞ্চ জমা হয়েছে — সুপার অ্যাডমিনের যাচাই অপেক্ষমাণ।"));
      queryClient.invalidateQueries({ queryKey: ["state"] });
      ctx.openDash("launches");
    },
    onError: (e) => ctx.toast(errText(e, "Could not save the launch.", "লঞ্চ সংরক্ষণ করা যায়নি।")),
  });
  const removePhotoMut = useMutation({
    mutationFn: (kind: PhotoKind) => api.removeLaunchPhoto({ launchId: launchId as number, kind, ...tok() }),
    onSuccess: (_r, kind) => {
      setRemovedPhotos((prev) => [...prev, kind]);
      ctx.toast(tr("Photo removed.", "ছবি সরানো হয়েছে।"));
      queryClient.invalidateQueries({ queryKey: ["state"] });
    },
    onError: (e) => ctx.toast(errText(e, "Could not remove the photo.", "ছবি সরানো যায়নি।")),
  });

  const sameTerminals = form.routeFrom.trim().toLowerCase() === form.routeTo.trim().toLowerCase()
    && form.routeFrom.trim() !== "";
  const categories = categoriesFromInventory(inv, form.deckFare);
  const allRooms = allCabinRooms(inv);
  const overlap = allRooms.find((r, i) => allRooms.indexOf(r) !== i);
  const inventoryPersons = inv.deckCount + inv.seatTotal + inv.sofaTotal
    + cabinGroupRoomCount(inv.single)
    + cabinGroupRoomCount(inv.double) * 2
    + cabinGroupRoomCount(inv.family) * 4
    + cabinGroupRoomCount(inv.vip) * 2;
  const stopNames = form.stops.map((st) => st.name.trim().toLowerCase()).filter(Boolean);
  const stopProblem =
    form.stops.length > 9
      ? tr("At most 9 intermediate ghats.", "মাঝের ঘাট সর্বোচ্চ ৯টি।")
      : new Set(stopNames).size !== stopNames.length
        ? tr("An intermediate ghat is listed twice — keep each ghat once.", "একটি মাঝের ঘাট দুবার দেওয়া হয়েছে — প্রতিটি ঘাট একবারই রাখুন।")
        : stopNames.some((n) => n === form.routeFrom.trim().toLowerCase() || n === form.routeTo.trim().toLowerCase())
          ? tr("An intermediate ghat cannot be the departure or destination terminal.", "মাঝের ঘাট ছাড়ার বা গন্তব্যের ঘাট হতে পারবে না।")
          : "";
  const valid = form.name.trim().length >= 2 && form.routeFrom.trim() && form.routeTo.trim()
    && !sameTerminals && !stopProblem && !paymentProblem && categories.length > 0 && !overlap && form.departureTime
    && form.capacity >= 1
    && /^01[3-9]\d{8}$/.test(form.contactMobile.trim())
    && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.contactEmail.trim());
  const previewName = form.name.trim() || tr("Surovi-8", "সুরভী-৮");
  // The preview scene rebuilds at low priority while typing, so the form
  // itself never waits on the animation.
  const deferredPreview = useDeferredValue({
    name: previewName,
    from: form.routeFrom.trim(),
    to: form.routeTo.trim(),
    board: form.routeBoard.trim(),
  });
  const lastSeat = inv.seatTotal > 0
    ? seatLabelsFor(inv.seatTotal, inv.seatsPerRow).at(-1) : null;

  const pickPhoto = (kind: PhotoKind, file: File | undefined) => {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setPhotoError(tr("Photos must be JPG, PNG or WebP images.", "ছবি জেপিজি, পিএনজি বা ওয়েবপি হতে হবে।"));
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setPhotoError(tr("Each photo must be under 5 MB.", "প্রতিটি ছবি ৫ মেগাবাইটের কম হতে হবে।"));
      return;
    }
    setPhotoError("");
    setPhotoFiles((prev) => ({ ...prev, [kind]: file }));
    setPhotoPreviews((prev) => ({ ...prev, [kind]: URL.createObjectURL(file) }));
  };

  return (
    <form className={`${cardCls} mx-auto max-w-3xl p-6 sm:p-8`}
      onSubmit={(e) => { e.preventDefault(); if (valid) mut.mutate(); }}>
      <h2 className="font-display text-3xl font-bold">
        {launchId ? tr("Edit Launch", "লঞ্চ সম্পাদনা করুন") : tr("Add a Launch", "লঞ্চ যোগ করুন")}
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-[var(--dim)]">
        {tr(
          "Give every launch detail — name, terminals, up to 9 intermediate ghats with times, schedule, passenger capacity, deck tickets, bus-type seats and sofa zone (one fare each), single/double/family/VIP cabins in 4 sections each — attached washroom / balcony / both / neither — with floor, room numbers and separate AC/Non-AC fares, facilities, real photos, and your payment setup (mobile number(s) with bKash/Nagad/Rocket ticks, optional bank details, cash on delivery). Passengers see it exactly like this and book a specific seat / cabin room, between any two ghats.",
          "লঞ্চের সব তথ্য দিন — নাম, ঘাট, সময়সহ সর্বোচ্চ ৯টি মাঝের ঘাট, সময়সূচি, মোট যাত্রী ধারণক্ষমতা, ডেক টিকিট, বাসের মতো সিট ও সোফা জোন (প্রতিটার একটাই ভাড়া), সিঙ্গেল/ডাবল/ফ্যামিলি/ভিআইপি কেবিনের ৪টি করে অংশ — সংযুক্ত ওয়াশরুম / বারান্দা / দুটোই / একটাও নেই — প্রতিটার তলা, রুম নম্বর ও এসি/নন-এসি আলাদা ভাড়াসহ, সুযোগ-সুবিধা, আসল ছবি, আর আপনার পেমেন্ট ব্যবস্থা (বিকাশ/নগদ/রকেট টিকসহ মোবাইল নম্বর, ঐচ্ছিক ব্যাংক তথ্য, ক্যাশ অন ডেলিভারি)। যাত্রীরা ঠিক এভাবেই দেখবেন এবং যেকোনো দুই ঘাটের মধ্যে নির্দিষ্ট সিট / কেবিন রুম বেছে টিকিট কাটতে পারবেন।",
        )}
        {launchId
          ? tr(" Changes are shown to passengers right away and the Super Admin is notified.", " পরিবর্তন সঙ্গে সঙ্গে যাত্রীদের দেখা যাবে এবং সুপার অ্যাডমিনকে জানানো হবে।")
          : tr(" The launch is published after Super Admin verification.", " সুপার অ্যাডমিনের যাচাইয়ের পর লঞ্চটি প্রকাশিত হবে।")}
      </p>

      <FormSection title={tr("Launch & route", "লঞ্চ ও রুট")}>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className={labelCls} htmlFor="cl-name">{tr("Launch name", "লঞ্চের নাম")}</label>
            <input id="cl-name" {...FIELDS.addCompanyLaunch.name} className={inputCls} value={form.name}
              onChange={(e) => set({ name: e.target.value })} placeholder={tr("e.g. Surovi-8", "যেমন: সুরভী-৮")} />
          </div>
          <div>
            <label className={labelCls} htmlFor="cl-from">{tr("Departure terminal", "ছাড়ার ঘাট")}</label>
            <input id="cl-from" {...FIELDS.addCompanyLaunch.routeFrom} className={inputCls} value={form.routeFrom}
              onChange={(e) => set({ routeFrom: e.target.value })}
              placeholder={tr("e.g. Dhaka Sadarghat", "যেমন: ঢাকা সদরঘাট")} list="terminal-suggestions" />
          </div>
          <div>
            <label className={labelCls} htmlFor="cl-to">{tr("Destination terminal", "গন্তব্যের ঘাট")}</label>
            <input id="cl-to" {...FIELDS.addCompanyLaunch.routeTo} className={inputCls} value={form.routeTo}
              onChange={(e) => set({ routeTo: e.target.value })}
              placeholder={tr("e.g. Ilisha Launch Terminal", "যেমন: ইলিশা লঞ্চ টার্মিনাল")} list="terminal-suggestions" />
            <datalist id="terminal-suggestions">
              {PORTS.map((p) => (
                <option key={p.name} value={isBn() ? portLabel(p.name) : `${p.name} — ${p.terminal}`} />
              ))}
              {ctx.launches.flatMap((l) => routePoints(l)).map((pt) => pt.name)
                .filter((v, i, a) => a.indexOf(v) === i)
                .map((v) => <option key={v} value={v} />)}
            </datalist>
            <p className="mt-1 text-xs text-[var(--dim)]">
              {tr("Type the terminal exactly as passengers should see it.", "যাত্রীরা যেভাবে দেখবেন ঠিক সেভাবেই ঘাটের নাম লিখুন।")}
            </p>
          </div>
          <div className="sm:col-span-2 rounded-3xl border border-[var(--gold)]/50 bg-[var(--gold)]/8 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display flex items-center gap-2 text-base font-bold">
                <MapPinned size={18} className="text-[var(--ocean)] dark:text-[var(--sky)]" aria-hidden />
                {tr("Intermediate ghats", "মাঝের ঘাটসমূহ")} ({num(form.stops.length)}/{num(9)})
              </h3>
              <button type="button" className={`${btnGhost} !px-3 !py-1.5 text-xs`}
                disabled={form.stops.length >= 9}
                onClick={() => set({ stops: [...form.stops, { name: "", time: "" }] })}>
                <Plus size={14} aria-hidden /> {tr("Add a ghat", "ঘাট যোগ করুন")}
              </button>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[var(--dim)]">
              {tr(
                "If this launch calls at ghats between departure and destination (8–9 is fine), add each one in sailing order with its time. Passengers will see every ghat and can book between any two of them.",
                "ছাড়ার ঘাট ও গন্তব্যের মাঝে লঞ্চ যেসব ঘাটে থামে (৮–৯টি হলেও চলবে), যাত্রার ক্রমে সময়সহ প্রতিটি যোগ করুন। যাত্রীরা সব ঘাট দেখতে পাবেন এবং যেকোনো দুই ঘাটের মধ্যে টিকিট কাটতে পারবেন।",
              )}
            </p>
            {form.stops.length === 0 ? (
              <p className="mt-3 rounded-xl bg-[var(--surface)] px-3 py-2.5 text-xs font-semibold text-[var(--dim)]">
                {tr("No intermediate ghats — direct sailing.", "মাঝে কোনো ঘাট নেই — সরাসরি যাত্রা।")}
              </p>
            ) : (
              <ol className="mt-3 space-y-2">
                {form.stops.map((st, i) => (
                  <li key={i} className="flex flex-wrap items-end gap-2 rounded-2xl bg-[var(--surface)] p-3 ring-1 ring-[var(--border)]">
                    <span aria-hidden className="tnum flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--ocean)] text-sm font-extrabold text-white">
                      {num(i + 1)}
                    </span>
                    <div className="min-w-44 flex-1">
                      <label className={labelCls} htmlFor={`cl-stop-${i}`}>
                        {tr(`Ghat ${i + 1}`, `${num(i + 1)} নম্বর ঘাট`)}
                      </label>
                      <input id={`cl-stop-${i}`} className={inputCls} value={st.name}
                        list="terminal-suggestions" autoComplete="off" maxLength={80}
                        onChange={(e) => set({
                          stops: form.stops.map((x, j) => j === i ? { ...x, name: e.target.value } : x),
                        })}
                        placeholder={tr("e.g. Chandpur Launch Ghat", "যেমন: চাঁদপুর লঞ্চঘাট")} />
                    </div>
                    <div className="w-36">
                      <label className={labelCls} htmlFor={`cl-stop-time-${i}`}>
                        {tr("Time at ghat", "ঘাটে পৌঁছানোর সময়")}
                      </label>
                      <input id={`cl-stop-time-${i}`} type="time" className={inputCls} value={st.time}
                        onChange={(e) => set({
                          stops: form.stops.map((x, j) => j === i ? { ...x, time: e.target.value } : x),
                        })} />
                    </div>
                    <div className="flex gap-1">
                      <button type="button" className={`${btnGhost} !px-2.5 !py-2`} disabled={i === 0}
                        aria-label={tr(`Move ghat ${i + 1} earlier`, `${num(i + 1)} নম্বর ঘাট আগে নিন`)}
                        onClick={() => {
                          const next = [...form.stops];
                          const tmp = next[i - 1] as LaunchStop;
                          next[i - 1] = next[i] as LaunchStop;
                          next[i] = tmp;
                          set({ stops: next });
                        }}>
                        <ArrowUp size={15} aria-hidden />
                      </button>
                      <button type="button" className={`${btnGhost} !px-2.5 !py-2`}
                        disabled={i === form.stops.length - 1}
                        aria-label={tr(`Move ghat ${i + 1} later`, `${num(i + 1)} নম্বর ঘাট পরে নিন`)}
                        onClick={() => {
                          const next = [...form.stops];
                          const tmp = next[i + 1] as LaunchStop;
                          next[i + 1] = next[i] as LaunchStop;
                          next[i] = tmp;
                          set({ stops: next });
                        }}>
                        <ArrowDown size={15} aria-hidden />
                      </button>
                      <DeleteButton label={tr("Remove", "সরান")}
                        confirmLabel={tr("Remove ghat?", "ঘাট সরাবেন?")}
                        onDelete={() => set({ stops: form.stops.filter((_, j) => j !== i) })} />
                    </div>
                  </li>
                ))}
              </ol>
            )}
            <p className="tnum mt-3 text-sm font-semibold" role="status">
              {[form.routeFrom.trim() || tr("Departure", "ছাড়ার ঘাট"),
                ...form.stops.map((st) => st.name.trim()).filter(Boolean),
                form.routeTo.trim() || tr("Destination", "গন্তব্য")].join(" → ")}
            </p>
            {stopProblem && (
              <p role="alert" className="mt-2 text-sm font-medium text-[var(--danger)]">{stopProblem}</p>
            )}
          </div>
          <div>
            <label className={labelCls} htmlFor="cl-time">{tr("Departure time", "ছাড়ার সময়")}</label>
            <input id="cl-time" type="time" className={inputCls} value={form.departureTime}
              onChange={(e) => set({ departureTime: e.target.value })} />
          </div>
          <div>
            <label className={labelCls} htmlFor="cl-arrive">{tr("Arrival time (optional)", "পৌঁছানোর সময় (ঐচ্ছিক)")}</label>
            <input id="cl-arrive" type="time" className={inputCls} value={form.arriveTime}
              onChange={(e) => set({ arriveTime: e.target.value })} />
          </div>
          <div>
            <label className={labelCls} htmlFor="cl-date">{tr("Journey date (optional)", "যাত্রার তারিখ (ঐচ্ছিক)")}</label>
            <input id="cl-date" type="date" className={inputCls} value={form.journeyDate}
              onChange={(e) => set({ journeyDate: e.target.value })} />
            <p className="mt-1 text-xs text-[var(--dim)]">
              {tr("Set it if this launch sails on a specific date; passengers will book that date.", "লঞ্চটি নির্দিষ্ট তারিখে চললে তা দিন; যাত্রীরা ওই তারিখেই বুক করবেন।")}
            </p>
          </div>
          <div>
            <label className={labelCls} htmlFor="cl-board">{tr("Route board text (on the animation)", "রুট বোর্ডের লেখা (অ্যানিমেশনে)")}</label>
            <input id="cl-board" {...FIELDS.addCompanyLaunch.routeBoard} className={inputCls} value={form.routeBoard}
              onChange={(e) => set({ routeBoard: e.target.value })} placeholder={tr("e.g. Dhaka–Ilisha–Dhaka", "যেমন: ঢাকা–ইলিশা–ঢাকা")} />
            <p className="mt-1 text-xs text-[var(--dim)]">
              {tr(`Leave empty to use “${form.routeFrom || "…"} – ${form.routeTo || "…"} – ${form.routeFrom || "…"}”.`,
                `খালি রাখলে “${form.routeFrom || "…"} – ${form.routeTo || "…"} – ${form.routeFrom || "…"}” ব্যবহার হবে।`)}
            </p>
          </div>
          <div>
            <label className={labelCls} htmlFor="cl-contact-mobile">{tr("Launch mobile", "লঞ্চের মোবাইল")}</label>
            <input id="cl-contact-mobile" {...FIELDS.addCompanyLaunch.contactMobile} className={inputCls}
              value={form.contactMobile}
              onChange={(e) => set({ contactMobile: e.target.value.replace(/[^\d]/g, "").slice(0, 11) })}
              placeholder={tr("11-digit mobile number", "১১ সংখ্যার মোবাইল নম্বর")} inputMode="numeric" autoComplete="tel" />
            <p className="mt-1 text-xs text-[var(--dim)]">
              {tr("After booking, the passenger sees this number on the ticket.", "টিকিট কাটার পর যাত্রী টিকিটে এই নম্বর দেখতে পাবেন।")}
            </p>
          </div>
          <div>
            <label className={labelCls} htmlFor="cl-contact-email">{tr("Launch email", "লঞ্চের ইমেইল")}</label>
            <input id="cl-contact-email" {...FIELDS.addCompanyLaunch.contactEmail} type="email" className={inputCls}
              value={form.contactEmail}
              onChange={(e) => set({ contactEmail: e.target.value })}
              placeholder="launch@company.example" autoComplete="email" />
            <p className="mt-1 text-xs text-[var(--dim)]">
              {tr("Shown to the passenger on the ticket after booking.", "বুকিংয়ের পর যাত্রীর টিকিটে দেখানো হবে।")}
            </p>
          </div>
          <div className="sm:col-span-2">
            <label className={labelCls} htmlFor="cl-desc">{tr("Description (optional)", "বিবরণ (ঐচ্ছিক)")}</label>
            <textarea id="cl-desc" {...FIELDS.addCompanyLaunch.description} className={inputCls} rows={2}
              value={form.description} onChange={(e) => set({ description: e.target.value })}
              placeholder={tr("Passengers will read this exactly as written.", "যাত্রীরা ঠিক যেভাবে লিখবেন সেভাবেই পড়বেন।")} />
          </div>
        </div>
      </FormSection>

      <FormSection title={tr("Payment setup — how passengers pay you", "পেমেন্ট ব্যবস্থা — যাত্রীরা কীভাবে টাকা দেবেন")}
        sub={tr(
          "Give the mobile number(s) passengers will send money to, and tick which methods each number accepts. If bKash, Nagad and Rocket are on the same number, tick all of them on that one number; if the numbers are different, add each number separately and tick its method. Bank payment is separate and optional. Passengers see exactly this at checkout.",
          "যাত্রীরা যে মোবাইল নম্বরে টাকা পাঠাবেন তা দিন, আর প্রতিটি নম্বরে কোন কোন মাধ্যমে টাকা নেওয়া হয় টিক দিন। বিকাশ, নগদ ও রকেট একই নম্বরে থাকলে ওই এক নম্বরেই সবগুলোতে টিক দিন; নম্বর আলাদা হলে প্রতিটি নম্বর আলাদাভাবে যোগ করে তার মাধ্যমে টিক দিন। ব্যাংক পেমেন্ট আলাদা ও ঐচ্ছিক। চেকআউটে যাত্রীরা ঠিক এটাই দেখবেন।",
        )}>
        <div className="space-y-3">
          {form.payment.numbers.map((n, i) => (
            <div key={i} className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4">
              <div className="flex flex-wrap items-end gap-2">
                <div className="min-w-52 flex-1">
                  <label className={labelCls} htmlFor={`cl-pay-number-${i}`}>
                    {tr(`Payment mobile number ${i + 1}`, `${num(i + 1)} নম্বর পেমেন্ট মোবাইল`)}
                  </label>
                  <input id={`cl-pay-number-${i}`} className={`${inputCls} tnum text-lg font-bold tracking-wide`}
                    value={n.number} inputMode="numeric" autoComplete="tel" maxLength={11}
                    onChange={(e) => setPayment({
                      numbers: form.payment.numbers.map((x, j) =>
                        j === i ? { ...x, number: e.target.value.replace(/[^\d]/g, "").slice(0, 11) } : x),
                    })}
                    placeholder={tr("11-digit mobile number", "১১ সংখ্যার মোবাইল নম্বর")} />
                </div>
                <button type="button" className={`${btnGhost} !px-3 !py-2 text-xs`}
                  aria-label={tr(`Remove payment number ${i + 1}`, `${num(i + 1)} নম্বর পেমেন্ট নম্বর সরান`)}
                  onClick={() => setPayment({
                    numbers: form.payment.numbers.filter((_, j) => j !== i),
                  })}>
                  <Trash2 size={14} aria-hidden /> {tr("Remove", "সরান")}
                </button>
              </div>
              <p className="mt-3 text-xs font-bold uppercase tracking-wide text-[var(--dim)]">
                {tr("This number accepts (tick):", "এই নম্বরে টাকা নেওয়া হয় (টিক দিন):")}
              </p>
              <div className="mt-1.5 flex flex-wrap gap-2" role="group"
                aria-label={tr(`Methods accepted on payment number ${i + 1}`, `${num(i + 1)} নম্বর পেমেন্ট নম্বরে কোন মাধ্যমে টাকা নেওয়া হয়`)}>
                {PAYMENT_METHODS.map((m) => {
                  const on = n[m.key];
                  return (
                    <button key={m.key} type="button" aria-pressed={on}
                      aria-label={tr(`${m.label} on payment number ${i + 1}`, `${num(i + 1)} নম্বর নম্বরে ${m.labelBn}`)}
                      onClick={() => setPayment({
                        numbers: form.payment.numbers.map((x, j) =>
                          j === i ? { ...x, [m.key]: !x[m.key] } : x),
                      })}
                      className={`inline-flex items-center gap-2 rounded-full border-2 px-4 py-2 text-sm font-extrabold transition ${
                        on ? "text-white shadow" : "bg-[var(--surface)] text-[var(--dim)]"}`}
                      style={on
                        ? { backgroundColor: m.brand, borderColor: m.brand }
                        : { borderColor: m.brand }}>
                      <span aria-hidden className={`flex h-5 w-5 items-center justify-center rounded-md border-2 text-xs ${
                        on ? "border-white bg-white/25" : ""}`}
                        style={on ? undefined : { borderColor: m.brand }}>
                        {on ? "✓" : ""}
                      </span>
                      {isBn() ? m.labelBn : m.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          <button type="button" className={btnGhost} disabled={form.payment.numbers.length >= 6}
            onClick={() => setPayment({
              numbers: [...form.payment.numbers,
                { number: "", bkash: false, nagad: false, rocket: false }],
            })}>
            <Plus size={15} aria-hidden />
            {form.payment.numbers.length === 0
              ? tr("Add a payment mobile number", "পেমেন্ট মোবাইল নম্বর যোগ করুন")
              : tr("Add another number (different method)", "আরেকটি নম্বর যোগ করুন (আলাদা মাধ্যমের জন্য)")}
          </button>
          <p className="text-xs text-[var(--dim)]">
            {tr("Example: one number with bKash + Nagad ticked, and a second number with only Rocket ticked — passengers pick the method and pay to that number.",
              "উদাহরণ: এক নম্বরে বিকাশ + নগদ টিক, আরেক নম্বরে শুধু রকেট টিক — যাত্রী মাধ্যম বেছে ওই নম্বরেই টাকা পাঠাবেন।")}
          </p>
        </div>

        <div className="mt-5 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <h3 className="font-display flex items-center gap-2 text-base font-bold">
            <Landmark size={18} className="text-[var(--ocean)] dark:text-[var(--sky)]" aria-hidden />
            {tr("Bank payment (optional, separate)", "ব্যাংক পেমেন্ট (ঐচ্ছিক, আলাদা)")}
          </h3>
          <p className="mt-0.5 text-xs text-[var(--dim)]">
            {tr("Only if you also take bank transfer. Leave all four empty if not.", "শুধু ব্যাংক ট্রান্সফারেও টাকা নিলে দিন। না নিলে চারটিই খালি রাখুন।")}
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div>
              <label className={labelCls} htmlFor="cl-bank-name">{tr("Bank name", "ব্যাংকের নাম")}</label>
              <input id="cl-bank-name" {...FIELDS.addCompanyLaunch.payment.bank.bankName} className={inputCls}
                value={form.payment.bank.bankName}
                onChange={(e) => setPayment({ bank: { ...form.payment.bank, bankName: e.target.value } })}
                placeholder={tr("e.g. Dutch-Bangla Bank", "যেমন: ডাচ-বাংলা ব্যাংক")} />
            </div>
            <div>
              <label className={labelCls} htmlFor="cl-bank-account-name">{tr("Account name", "অ্যাকাউন্টের নাম")}</label>
              <input id="cl-bank-account-name" {...FIELDS.addCompanyLaunch.payment.bank.accountName} className={inputCls}
                value={form.payment.bank.accountName}
                onChange={(e) => setPayment({ bank: { ...form.payment.bank, accountName: e.target.value } })}
                placeholder={tr("Name on the account", "অ্যাকাউন্টে থাকা নাম")} />
            </div>
            <div>
              <label className={labelCls} htmlFor="cl-bank-account-number">{tr("Account number", "অ্যাকাউন্ট নম্বর")}</label>
              <input id="cl-bank-account-number" {...FIELDS.addCompanyLaunch.payment.bank.accountNumber} className={`${inputCls} tnum`}
                value={form.payment.bank.accountNumber}
                onChange={(e) => setPayment({ bank: { ...form.payment.bank, accountNumber: e.target.value } })}
                placeholder={tr("Bank account number", "ব্যাংক অ্যাকাউন্ট নম্বর")} inputMode="numeric" />
            </div>
            <div>
              <label className={labelCls} htmlFor="cl-bank-branch">{tr("Branch (optional)", "শাখা (ঐচ্ছিক)")}</label>
              <input id="cl-bank-branch" {...FIELDS.addCompanyLaunch.payment.bank.branch} className={inputCls}
                value={form.payment.bank.branch}
                onChange={(e) => setPayment({ bank: { ...form.payment.bank, branch: e.target.value } })}
                placeholder={tr("e.g. Sadarghat Branch", "যেমন: সদরঘাট শাখা")} />
            </div>
          </div>
        </div>

        <button type="button" aria-pressed={form.payment.cashOnDelivery}
          onClick={() => setPayment({ cashOnDelivery: !form.payment.cashOnDelivery })}
          className={`mt-4 flex w-full items-start gap-3 rounded-3xl border-2 p-4 text-left transition ${
            form.payment.cashOnDelivery
              ? "border-emerald-500 bg-emerald-50" : "border-[var(--border)] bg-[var(--surface)]"}`}>
          <span aria-hidden className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2 text-sm font-extrabold ${
            form.payment.cashOnDelivery ? "border-emerald-600 bg-emerald-600 text-white" : "border-[var(--dim)] text-transparent"}`}>
            ✓
          </span>
          <span>
            <span className="flex items-center gap-2 font-display text-base font-extrabold">
              <Banknote size={19} className="text-emerald-600" aria-hidden />
              {tr("Cash on delivery", "ক্যাশ অন ডেলিভারি")}
            </span>
            <span className="mt-0.5 block text-xs leading-relaxed text-[var(--dim)]">
              {tr("Passengers may also book now and pay cash at the ghat or on the launch before boarding. The ticket stays Pending until you receive the cash and approve it in Ticket Approvals.",
                "যাত্রীরা এখন বুক করে ওঠার আগে ঘাটে বা লঞ্চে নগদ টাকাও দিতে পারবেন। টাকা পেয়ে “টিকিট অনুমোদন”-এ অনুমোদন না করা পর্যন্ত টিকিট Pending থাকবে।")}
            </span>
          </span>
        </button>

        <div className="mt-4 rounded-2xl bg-[var(--surface-2)] p-4">
          <p className="font-display text-sm font-bold">
            {tr("What passengers will see at checkout", "চেকআউটে যাত্রীরা যা দেখবেন")}
          </p>
          <div className="mt-2"><PaymentBadges payment={cleanPayment} /></div>
          {cleanPayment.numbers.length > 0 && (
            <ul className="mt-2 space-y-1 text-sm">
              {cleanPayment.numbers.map((n) => (
                <li key={n.number} className="flex flex-wrap items-center gap-2">
                  <span className="tnum font-extrabold tracking-wide">{bnDigits(n.number)}</span>
                  {PAYMENT_METHODS.filter((m) => n[m.key]).map((m) => (
                    <span key={m.key} className="rounded-full px-2 py-0.5 text-[11px] font-bold text-white"
                      style={{ backgroundColor: m.brand }}>
                      ✓ {isBn() ? m.labelBn : m.label}
                    </span>
                  ))}
                </li>
              ))}
            </ul>
          )}
          {hasBankPayment(cleanPayment) && (
            <p className="tnum mt-2 text-sm">
              {tr("Bank", "ব্যাংক")}: <strong>{cleanPayment.bank.bankName}</strong> ·{" "}
              {cleanPayment.bank.accountNumber}
              {cleanPayment.bank.accountName ? ` · ${cleanPayment.bank.accountName}` : ""}
              {cleanPayment.bank.branch ? ` · ${cleanPayment.bank.branch}` : ""}
            </p>
          )}
          {cleanPayment.cashOnDelivery && (
            <p className="mt-2 text-sm font-semibold text-emerald-700">
              {tr("Cash on delivery at the ghat is also available.", "ঘাটে ক্যাশ অন ডেলিভারিও চলবে।")}
            </p>
          )}
          {paymentProblem && (
            <p role="alert" className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-semibold text-amber-900">
              {paymentProblem}
            </p>
          )}
        </div>
      </FormSection>

      <FormSection title={tr("Capacity, deck tickets, bus seats & sofa zone", "ধারণক্ষমতা, ডেক টিকিট, বাস সিট ও সোফা জোন")}
        sub={tr("Total passenger capacity, how many deck tickets, bus-type numbered seats (A1–A10, B1–B10… e.g. B5) and, if there is a sofa zone, how many sofas (S1, S2…) — passengers pick their own seat/sofa. One single fare for bus seats, one for sofas.",
          "মোট যাত্রী ধারণক্ষমতা, ডেক টিকিট কয়টা, বাসের মতো নম্বরযুক্ত সিট (A1–A10, B1–B10… যেমন B5) আর সোফা জোন থাকলে সোফা কয়টা (S1, S2…) — যাত্রীরা নিজে সিট/সোফা বেছে নেবেন। বাস সিটের একটাই ভাড়া, সোফারও একটাই।")}>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className={labelCls} htmlFor="cl-cap">{tr("Passenger capacity", "মোট যাত্রী ধারণক্ষমতা")}</label>
            <input id="cl-cap" {...FIELDS.addCompanyLaunch.capacity} type="number" className={inputCls}
              value={form.capacity} onChange={(e) => set({ capacity: Number(e.target.value) })} />
          </div>
          <div>
            <label className={labelCls} htmlFor="cl-deck-count">{tr("Deck tickets (how many)", "ডেক টিকিট (কয়টা)")}</label>
            <input id="cl-deck-count" {...FIELDS.addCompanyLaunch.inventory.deckCount} type="number"
              className={inputCls} value={inv.deckCount}
              onChange={(e) => setInv({ deckCount: Number(e.target.value) })} />
          </div>
          <div>
            <label className={labelCls} htmlFor="cl-deck">{tr("Deck fare per passenger (৳)", "জনপ্রতি ডেক ভাড়া (৳)")}</label>
            <input id="cl-deck" {...FIELDS.addCompanyLaunch.deckFare} type="number" className={inputCls}
              value={form.deckFare} onChange={(e) => set({ deckFare: Number(e.target.value) })} />
          </div>
          <div>
            <label className={labelCls} htmlFor="cl-seat-total">{tr("Bus-type seats (total)", "বাসের মতো সিট (মোট কয়টা)")}</label>
            <input id="cl-seat-total" {...FIELDS.addCompanyLaunch.inventory.seatTotal} type="number"
              className={inputCls} value={inv.seatTotal}
              onChange={(e) => setInv({ seatTotal: Number(e.target.value) })} />
            {lastSeat && (
              <p className="tnum mt-1 text-xs text-[var(--dim)]">
                {tr(`Seat numbering: A1–A${inv.seatsPerRow}, B1–B${inv.seatsPerRow} … ${lastSeat}`,
                  `সিটের নম্বর: A1–A${num(inv.seatsPerRow)}, B1–B${num(inv.seatsPerRow)} … ${lastSeat}`)}
              </p>
            )}
          </div>
          <div>
            <label className={labelCls} htmlFor="cl-seat-row">{tr("Seats per row", "এক সারিতে সিট")}</label>
            <input id="cl-seat-row" {...FIELDS.addCompanyLaunch.inventory.seatsPerRow} type="number"
              className={inputCls} value={inv.seatsPerRow}
              onChange={(e) => setInv({ seatsPerRow: Number(e.target.value) })} />
          </div>
          <div>
            <label className={labelCls} htmlFor="cl-seat-fare">{tr("Bus seat fare per passenger (৳)", "জনপ্রতি বাস সিটের ভাড়া (৳)")}</label>
            <input id="cl-seat-fare" {...FIELDS.addCompanyLaunch.inventory.seatFare} type="number"
              className={inputCls} value={inv.seatFare}
              onChange={(e) => setInv({ seatFare: Number(e.target.value) })} />
          </div>
          <div>
            <label className={labelCls} htmlFor="cl-sofa-total">{tr("Sofa zone — sofas (how many)", "সোফা জোন — সোফা (কয়টা)")}</label>
            <input id="cl-sofa-total" {...FIELDS.addCompanyLaunch.inventory.sofaTotal} type="number"
              className={inputCls} value={inv.sofaTotal}
              onChange={(e) => setInv({ sofaTotal: Number(e.target.value) })} />
            {inv.sofaTotal > 0 && (
              <p className="tnum mt-1 text-xs text-[var(--dim)]">
                {tr(`Sofa numbering: S1, S2 … S${inv.sofaTotal} — passengers pick their own sofa`,
                  `সোফার নম্বর: S1, S2 … S${num(inv.sofaTotal)} — যাত্রীরা নিজে সোফা বেছে নেবেন`)}
              </p>
            )}
          </div>
          <div>
            <label className={labelCls} htmlFor="cl-sofa-fare">{tr("Sofa fare per passenger (৳)", "জনপ্রতি সোফার ভাড়া (৳)")}</label>
            <input id="cl-sofa-fare" {...FIELDS.addCompanyLaunch.inventory.sofaFare} type="number"
              className={inputCls} value={inv.sofaFare}
              onChange={(e) => setInv({ sofaFare: Number(e.target.value) })} />
          </div>
        </div>
      </FormSection>

      <CabinTypeFields typeKey="single" title={tr("Single cabins", "সিঙ্গেল কেবিন")}
        sub={tr("4 sections — attached washroom, balcony, both, neither. For each section set the floor, AC/Non-AC room numbers (e.g. Non-AC: 201-203, AC: 206-210) and its own fare. Passengers choose a section, then a specific room.",
          "৪টি অংশ — সংযুক্ত ওয়াশরুম, বারান্দা, দুটোই, একটাও নেই। প্রতিটি অংশে তলা, এসি/নন-এসি রুম নম্বর (যেমন নন-এসি: 201-203, এসি: 206-210) আর আলাদা ভাড়া বসান। যাত্রীরা অংশ বেছে নির্দিষ্ট রুম নেবেন।")}
        group={inv.single} onChange={(g) => setInv({ single: g })} roomHint={tr("e.g. 201-205", "যেমন: 201-205")} />
      <CabinTypeFields typeKey="double" title={tr("Double cabins", "ডাবল কেবিন")}
        sub={tr("4 sections — attached washroom, balcony, both, neither. Set each section's AC and Non-AC fare separately.",
          "৪টি অংশ — সংযুক্ত ওয়াশরুম, বারান্দা, দুটোই, একটাও নেই। প্রতিটি অংশের এসি ও নন-এসি ভাড়া আলাদা করে বসান।")}
        group={inv.double} onChange={(g) => setInv({ double: g })} roomHint={tr("e.g. 301-305", "যেমন: 301-305")} />
      <CabinTypeFields typeKey="family" title={tr("Family cabins", "ফ্যামিলি কেবিন")}
        sub={tr("4 sections — attached washroom, balcony, both, neither. Set each section's AC and Non-AC fare separately.",
          "৪টি অংশ — সংযুক্ত ওয়াশরুম, বারান্দা, দুটোই, একটাও নেই। প্রতিটি অংশের এসি ও নন-এসি ভাড়া আলাদা করে বসান।")}
        group={inv.family} onChange={(g) => setInv({ family: g })} roomHint={tr("e.g. 315-318", "যেমন: 315-318")} />
      <CabinTypeFields typeKey="vip" title={tr("VIP cabins", "ভিআইপি কেবিন")}
        sub={tr("Usually at most 4 — VIP-1, VIP-2, VIP-3, VIP-4. VIP also has 4 sections (washroom / balcony / both / neither), each with its own AC/Non-AC fare. Passengers see the VIP photo when they choose a VIP cabin.",
          "সাধারণত সর্বোচ্চ ৪টি — VIP-1, VIP-2, VIP-3, VIP-4। ভিআইপিরও ৪টি অংশ (ওয়াশরুম / বারান্দা / দুটোই / একটাও নেই), প্রতিটির এসি/নন-এসি ভাড়া আলাদা। যাত্রীরা ভিআইপি কেবিন বেছে নিলে ভিআইপি ছবি দেখবেন।")}
        group={inv.vip} onChange={(g) => setInv({ vip: g })} roomHint={tr("e.g. VIP-1, VIP-2", "যেমন: VIP-1, VIP-2")} />

      <FormSection title={tr("Facilities", "সুযোগ-সুবিধা")}
        sub={tr("Tick everything on board — passengers see it on the launch page.", "যা যা আছে টিক দিন — যাত্রীরা লঞ্চের পেজে দেখবেন।")}>
        <div className="flex flex-wrap gap-2">
          {FACILITY_OPTIONS.map((f) => {
            const on = form.facilities.includes(f);
            return (
              <button key={f} type="button" aria-pressed={on}
                onClick={() => set({
                  facilities: on ? form.facilities.filter((x) => x !== f) : [...form.facilities, f],
                })}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                  on ? "bg-[var(--ocean)] text-white" : "border border-[var(--border)] bg-[var(--surface)]"}`}>
                {on ? "✓ " : ""}{facilityLabel(f)}
              </button>
            );
          })}
        </div>
      </FormSection>

      <FormSection title={tr("Real photos", "আসল ছবি")}
        sub={tr("Cards keep the animation; inside the launch page this uploaded real photo is shown first, and each cabin shows its own photo. JPG/PNG/WebP, at most 5 MB.",
          "কার্ডে অ্যানিমেশন থাকবে; লঞ্চের পেজের ভিতরে এই আপলোড করা আসল ছবিই সবার আগে দেখা যাবে, আর প্রতিটি কেবিনে তার নিজের ছবি। জেপিজি/পিএনজি/ওয়েবপি, সর্বোচ্চ ৫ মেগাবাইট।")}>
        <div className="grid gap-4 sm:grid-cols-2">
          {PHOTO_KINDS.map(({ kind, label, labelBn }) => {
            const photoLabel = isBn() ? labelBn : label;
            const existing = existingPhotos?.[kind];
            const preview = photoPreviews[kind]
              ?? (existing && !removedPhotos.includes(kind) ? existing : undefined);
            return (
              <div key={kind}>
                <label className={labelCls} htmlFor={`cl-photo-${kind}`}>{photoLabel}</label>
                {preview ? (
                  <img src={preview} loading="lazy" decoding="async" alt={tr(`${label} preview`, `${labelBn}ের পূর্বরূপ`)}
                    className="mb-2 h-32 w-full rounded-xl object-cover" />
                ) : (
                  <div className="mb-2 flex h-32 items-center justify-center rounded-xl border border-dashed border-[var(--border)] text-xs text-[var(--dim)]">
                    {tr("No photo yet", "এখনো ছবি নেই")}
                  </div>
                )}
                <input id={`cl-photo-${kind}`} type="file" accept="image/jpeg,image/png,image/webp"
                  className="w-full text-sm"
                  onChange={(e) => pickPhoto(kind, e.target.files?.[0])} />
                {existing && !removedPhotos.includes(kind) && launchId && (
                  <button type="button"
                    className="mt-1.5 text-xs font-semibold text-[var(--danger)]"
                    disabled={removePhotoMut.isPending}
                    onClick={() => removePhotoMut.mutate(kind)}>
                    {tr("Remove this photo", "এই ছবি সরান")}
                  </button>
                )}
              </div>
            );
          })}
        </div>
        {photoError && (
          <p role="alert" className="mt-3 text-sm font-medium text-[var(--danger)]">{photoError}</p>
        )}
      </FormSection>

      <div className="mt-7 rounded-2xl bg-[var(--surface-2)] p-4 text-sm">
        <p className="font-display font-bold">{tr("What passengers can book", "যাত্রীরা যা যা বুক করতে পারবেন")}</p>
        {categories.length === 0 ? (
          <p className="mt-1 text-[var(--dim)]">
            {tr("No category yet — add deck tickets, bus seats, or a cabin (room numbers + fare).",
              "এখনো কোনো ধরন তৈরি হয়নি — ডেক টিকিট, বাস সিট অথবা কেবিন (রুম নম্বর + ভাড়া) যোগ করুন।")}
          </p>
        ) : (
          <ul className="tnum mt-2 space-y-1">
            {categories.map((c) => (
              <li key={c.category} className="flex flex-wrap justify-between gap-2">
                <span>
                  {categoryLabel(c.category)}
                  {c.rooms
                    ? tr(` · floor ${c.floor} · rooms ${c.rooms.join(", ")}`, ` · তলা ${num(c.floor ?? 0)} · রুম ${c.rooms.join(", ")}`)
                    : tr(` · ${c.totalCount} available`, ` · ${num(c.totalCount ?? 0)}টি খালি`)}
                </span>
                <strong>{bdt(c.fareBdt)}{c.kind === "cabin" ? tr(" / room", " / রুম") : tr(" / passenger", " / জন")}</strong>
              </li>
            ))}
          </ul>
        )}
        <p className="tnum mt-3 text-xs text-[var(--dim)]">
          {tr(`Inventory totals about ${inventoryPersons} people · passenger capacity ${form.capacity}`,
            `মোট আসন প্রায় ${num(inventoryPersons)} জন · যাত্রী ধারণক্ষমতা ${num(form.capacity)} জন`)}
          {inventoryPersons > form.capacity
            ? tr(" — warning: inventory exceeds capacity, please re-check the numbers.", " — সতর্কতা: আসন ধারণক্ষমতার চেয়ে বেশি, সংখ্যাগুলো মিলিয়ে নিন।")
            : ""}
        </p>
      </div>

      <div className="mt-6">
        <p className={labelCls}>{tr("Animation preview — name & route board as passengers see them", "অ্যানিমেশনের পূর্বরূপ — যাত্রীরা নাম ও রুট বোর্ড যেভাবে দেখবেন")}</p>
        <div className="overflow-hidden rounded-2xl border border-[var(--border)]">
          <SceneArt variant="hero" seed={`preview-${launchId ?? "new"}`} lang={ctx.lang}
            shipName={deferredPreview.name}
            shipFrom={deferredPreview.from || tr("Dhaka Sadarghat", "ঢাকা সদরঘাট")}
            shipTo={deferredPreview.to || tr("Ilisha Launch Terminal", "ইলিশা লঞ্চ টার্মিনাল")}
            shipVerbatim shipCompany={companyName}
            shipRouteBoard={deferredPreview.board || undefined}
            label={tr(`Preview of ${previewName} animation with its name and route boards`, `${previewName} অ্যানিমেশনের পূর্বরূপ, নাম ও রুট বোর্ডসহ`)}
            className="block h-52 w-full sm:h-64" />
        </div>
        <p className="mt-2 text-xs text-[var(--dim)]">
          {previewName} · {form.routeFrom || "…"} → {form.routeTo || "…"}
          {form.departureTime ? tr(` · departs ${form.departureTime}`, ` · ছাড়ে ${fmtTime(form.departureTime)}`) : ""}
          {form.journeyDate ? ` · ${fmtDate(form.journeyDate)}` : ""}
        </p>
      </div>

      {sameTerminals && (
        <p role="alert" className="mt-3 text-sm font-medium text-[var(--danger)]">
          {tr("Departure terminal and destination must differ.", "ছাড়ার ঘাট ও গন্তব্য আলাদা হতে হবে।")}
        </p>
      )}
      {overlap && (
        <p role="alert" className="mt-3 text-sm font-medium text-[var(--danger)]">
          {tr(`Room ${overlap} appears in more than one place (AC/Non-AC or washroom/balcony section) — keep each room in only one section.`,
            `${overlap} রুম একাধিক জায়গায় আছে (এসি/নন-এসি বা ওয়াশরুম/বারান্দা অংশ) — প্রতিটি রুম শুধু একটা অংশে রাখুন।`)}
        </p>
      )}
      {categories.length === 0 && (
        <p role="alert" className="mt-3 text-sm font-medium text-[var(--danger)]">
          {tr("Add at least one sellable category with a fare — deck tickets, bus seats, or a cabin (room numbers + fare).",
            "ভাড়াসহ অন্তত একটি বিক্রিযোগ্য ধরন যোগ করুন — ডেক টিকিট, বাস সিট, অথবা কেবিন (রুম নম্বর + ভাড়া)।")}
        </p>
      )}
      {(!/^01[3-9]\d{8}$/.test(form.contactMobile.trim())
        || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.contactEmail.trim())) && (
        <p role="alert" className="mt-3 text-sm font-medium text-[var(--danger)]">
          {tr("Give the launch mobile number (11 digits) and email — passengers see them on the ticket after booking.",
            "লঞ্চের মোবাইল নম্বর (১১ সংখ্যা) ও ইমেইল দিন — টিকিট কাটলে যাত্রীরা এগুলো দেখতে পাবেন।")}
        </p>
      )}
      <div className="mt-6 flex flex-wrap gap-2">
        <button type="submit" className={btnPrimary} disabled={mut.isPending || !valid}>
          {mut.isPending ? tr("Saving…", "সংরক্ষণ হচ্ছে…")
            : launchId ? tr("Save changes", "পরিবর্তন সংরক্ষণ করুন") : tr("Submit launch for verification", "যাচাইয়ের জন্য লঞ্চ জমা দিন")}
        </button>
        <button type="button" className={btnGhost} onClick={() => ctx.openDash("launches")}>
          {tr("Cancel", "বাতিল করুন")}
        </button>
      </div>
    </form>
  );
}

/** Daily / monthly ticket account for the company, by category and launch. */
function CompanyStats({ bookings, launches }: {
  bookings: Booking[]; launches: CompanyLaunch[];
}) {
  const now = new Date();
  const live = bookings.filter((b) => b.status !== "cancelled");
  const today = live.filter((b) => sameLocalDay(b.createdAt, now));
  const month = live.filter((b) => sameLocalMonth(b.createdAt, now));
  const travellingToday = live.filter((b) => b.journeyDate === todayIso(now));
  const sum = (rows: Booking[], pick: (b: Booking) => number) =>
    rows.reduce((s, b) => s + pick(b), 0);
  const pending = live.filter((b) => b.paymentStatus === "pending_verification");
  const buckets = ["VIP cabin", "Family cabin", "Double cabin", "Single cabin", "Sofa zone", "Bus seat", "Deck", "AC cabin", "Non-AC cabin", "Other"] as const;
  const bucketRows = buckets.map((bucket) => ({
    bucket,
    todayPax: sum(today.filter((b) => categoryBucket(b.cabinCategory) === bucket), (b) => b.passengers),
    monthPax: sum(month.filter((b) => categoryBucket(b.cabinCategory) === bucket), (b) => b.passengers),
    monthTickets: month.filter((b) => categoryBucket(b.cabinCategory) === bucket).length,
  })).filter((r) => r.monthPax > 0 || r.todayPax > 0);
  const maxBucket = Math.max(1, ...bucketRows.map((r) => r.monthPax));
  const launchRows = launches.map((l) => {
    const mine = live.filter((b) => b.companyLaunchId === l.id);
    const mineToday = mine.filter((b) => sameLocalDay(b.createdAt, now));
    const mineMonth = mine.filter((b) => sameLocalMonth(b.createdAt, now));
    return {
      launch: l,
      todayTickets: mineToday.length,
      todayPax: sum(mineToday, (b) => b.passengers),
      monthTickets: mineMonth.length,
      monthPax: sum(mineMonth, (b) => b.passengers),
      monthRevenue: sum(mineMonth, (b) => b.fareBdt),
    };
  });
  const monthLabel = now.toLocaleDateString(isBn() ? "bn-BD" : "en-GB", { month: "long", year: "numeric" });
  const bucketLabel = (b: string) => ({
    "VIP cabin": tr("VIP cabin", "ভিআইপি কেবিন"),
    "Family cabin": tr("Family cabin", "ফ্যামিলি কেবিন"),
    "Double cabin": tr("Double cabin", "ডাবল কেবিন"),
    "Single cabin": tr("Single cabin", "সিঙ্গেল কেবিন"),
    "Sofa zone": tr("Sofa zone", "সোফা জোন"),
    "Bus seat": tr("Bus seat", "বাস সিট"),
    Deck: tr("Deck", "ডেক"),
    "AC cabin": tr("AC cabin", "এসি কেবিন"),
    "Non-AC cabin": tr("Non-AC cabin", "নন-এসি কেবিন"),
    Other: tr("Other", "অন্যান্য"),
  } as Record<string, string>)[b] ?? b;
  return (
    <section className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={tr("Tickets sold today", "আজ বিক্রি হওয়া টিকিট")} value={num(today.length)}
          sub={tr(`${sum(today, (b) => b.passengers)} passengers · ${bdt(sum(today, (b) => b.fareBdt))}`,
            `${num(sum(today, (b) => b.passengers))} জন যাত্রী · ${bdt(sum(today, (b) => b.fareBdt))}`)} />
        <StatCard label={tr(`Tickets sold · ${monthLabel}`, `বিক্রি হওয়া টিকিট · ${monthLabel}`)} value={num(month.length)}
          sub={tr(`${sum(month, (b) => b.passengers)} passengers · ${bdt(sum(month, (b) => b.fareBdt))}`,
            `${num(sum(month, (b) => b.passengers))} জন যাত্রী · ${bdt(sum(month, (b) => b.fareBdt))}`)} />
        <StatCard label={tr("Travelling today", "আজ যাত্রা করছেন")} value={num(sum(travellingToday, (b) => b.passengers))}
          sub={tr(`${travellingToday.length} ticket(s) for today's journeys`, `আজকের যাত্রার ${num(travellingToday.length)}টি টিকিট`)} />
        <StatCard label={tr("Waiting approval", "অনুমোদনের অপেক্ষায়")} value={num(pending.length)}
          sub={tr("Transaction ID tickets to approve / reject", "অনুমোদন / প্রত্যাখ্যানের অপেক্ষায় থাকা টিকিট")} />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <div className={`${cardCls} p-5`}>
          <h3 className="font-display text-lg font-bold">{tr("Passengers by category", "ধরন অনুযায়ী যাত্রী")}</h3>
          <p className="text-xs text-[var(--dim)]">{tr("VIP / Family / Double / Single cabin, sofa, bus seat & deck — sold today and this month", "ভিআইপি / ফ্যামিলি / ডাবল / সিঙ্গেল কেবিন, সোফা, বাস সিট ও ডেক — আজ ও এই মাসে বিক্রি")}</p>
          {bucketRows.length === 0 ? (
            <p className="mt-4 text-sm text-[var(--dim)]">
              {tr("No tickets sold yet this month. Category counts will appear here as passengers book.", "এই মাসে এখনো কোনো টিকিট বিক্রি হয়নি। যাত্রীরা বুক করলে ধরন অনুযায়ী হিসাব এখানে আসবে।")}
            </p>
          ) : (
            <ul className="mt-4 space-y-3.5">
              {bucketRows.map((r) => (
                <li key={r.bucket}>
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <strong>{bucketLabel(r.bucket)}</strong>
                    <span className="tnum text-[var(--dim)]">
                      {tr("today", "আজ")} <strong className="text-[var(--text)]">{num(r.todayPax)}</strong> ·
                      {tr("month", "মাসে")} <strong className="text-[var(--text)]">{num(r.monthPax)}</strong> {tr("passengers", "জন যাত্রী")}
                      ({tr(`${r.monthTickets} tickets`, `${num(r.monthTickets)}টি টিকিট`)})
                    </span>
                  </div>
                  <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-[var(--surface-2)]" aria-hidden>
                    <div className="h-full rounded-full bg-[var(--ocean)]"
                      style={{ width: `${Math.round((r.monthPax / maxBucket) * 100)}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-4 text-xs text-[var(--dim)]">
            {tr(
              `Revenue this month ${bdt(sum(month, (b) => b.fareBdt))} — of which verified ${bdt(sum(month.filter((b) => b.paymentStatus === "verified"), (b) => b.fareBdt))}, pending verification ${bdt(sum(month.filter((b) => b.paymentStatus === "pending_verification"), (b) => b.fareBdt))}.`,
              `এই মাসের আয় ${bdt(sum(month, (b) => b.fareBdt))} — এর মধ্যে যাচাই সম্পন্ন ${bdt(sum(month.filter((b) => b.paymentStatus === "verified"), (b) => b.fareBdt))}, যাচাই অপেক্ষমাণ ${bdt(sum(month.filter((b) => b.paymentStatus === "pending_verification"), (b) => b.fareBdt))}।`,
            )}
          </p>
        </div>

        <div className={`${cardCls} p-5`}>
          <h3 className="font-display text-lg font-bold">{tr("Tickets by launch", "লঞ্চ অনুযায়ী টিকিট")}</h3>
          <p className="text-xs text-[var(--dim)]">{tr(`Today and ${monthLabel}, per launch`, `আজ ও ${monthLabel}, প্রতিটি লঞ্চের হিসাব`)}</p>
          {launchRows.length === 0 ? (
            <p className="mt-4 text-sm text-[var(--dim)]">{tr("Add a launch to start seeing its ticket account here.", "লঞ্চ যোগ করলে তার টিকিটের হিসাব এখানে দেখা যাবে।")}</p>
          ) : (
            <ul className="mt-3 divide-y divide-[var(--border)]">
              {launchRows.map((r) => (
                <li key={r.launch.id} className="flex flex-wrap items-center gap-2 py-3 text-sm">
                  <span className="min-w-36 flex-1">
                    <strong className="block">{r.launch.name}</strong>
                    <span className="text-xs text-[var(--dim)]">
                      {r.launch.routeFrom} → {r.launch.routeTo}
                    </span>
                  </span>
                  <span className="tnum text-right">
                    <span className="block">{tr(`today ${r.todayTickets} tickets · ${r.todayPax} passengers`, `আজ ${num(r.todayTickets)}টি টিকিট · ${num(r.todayPax)} জন`)}</span>
                    <span className="block text-[var(--dim)]">
                      {tr(`month ${r.monthTickets} tickets · ${r.monthPax} passengers`, `মাসে ${num(r.monthTickets)}টি টিকিট · ${num(r.monthPax)} জন`)} · {bdt(r.monthRevenue)}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}

const todayIso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Company delay update: revised departure keeps the launch in Today's
 *  Schedule until the new time passes. */
function DelayControl({ ctx, launch }: { ctx: AppCtx; launch: CompanyLaunch }) {
  const queryClient = useQueryClient();
  const [time, setTime] = useState(launch.delayedDepartureTime ?? launch.departureTime);
  const [note, setNote] = useState(launch.delayNote);
  const mut = useMutation({
    mutationFn: (clear: boolean) => api.updateLaunchDelay({
      id: launch.id,
      delayedDepartureTime: clear ? null : time,
      delayNote: clear ? "" : note.trim(),
      ...tok(),
    }),
    onSuccess: (_r, clear) => {
      ctx.toast(clear
        ? tr(`${launch.name} delay cleared — back to ${launch.departureTime}.`, `${launch.name}-এর দেরি সরানো হয়েছে — আবার ${fmtTime(launch.departureTime)}।`)
        : tr(`${launch.name} delay updated — revised departure ${time}. Passengers notified.`, `${launch.name}-এর দেরি হালনাগাদ হয়েছে — নতুন ছাড়ার সময় ${fmtTime(time)}। যাত্রীদের জানানো হয়েছে।`));
      queryClient.invalidateQueries({ queryKey: ["state"] });
    },
    onError: (e) => ctx.toast(errText(e, "Could not update the delay.", "দেরির তথ্য হালনাগাদ করা যায়নি।")),
  });
  return (
    <div className="border-t border-[var(--border)] px-5 py-4">
      <p className="flex flex-wrap items-center gap-2 text-sm font-bold">
        <Clock size={15} className="text-[var(--sky)]" aria-hidden />
        {tr("Delay update", "দেরির হালনাগাদ")}
        {launch.delayedDepartureTime && (
          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold uppercase text-amber-900">
            {tr(`Delayed ${launch.departureTime} → ${launch.delayedDepartureTime}`, `দেরি ${fmtTime(launch.departureTime)} → ${fmtTime(launch.delayedDepartureTime)}`)}
          </span>
        )}
      </p>
      <p className="mt-1 text-xs text-[var(--dim)]">
        {tr("If the launch is delayed, update the revised departure time — it stays in Today's Schedule until the new time, then drops off.",
          "লঞ্চ দেরি হলে নতুন ছাড়ার সময় হালনাগাদ করুন — আজকের সময়সূচিতে নতুন সময় পর্যন্ত লঞ্চটি থাকবে, তারপর সরে যাবে।")}
        {launch.contactMobile || launch.contactEmail
          ? <> · {tr("Launch contact on tickets:", "টিকিটে লঞ্চের যোগাযোগ:")} <span className="tnum font-semibold">{bnDigits(launch.contactMobile)}</span>
            {launch.contactEmail ? <> · {launch.contactEmail}</> : null}</>
          : tr(" · Edit this launch to add its mobile + email for passenger tickets.", " · যাত্রীর টিকিটের জন্য লঞ্চের মোবাইল ও ইমেইল যোগ করতে সম্পাদনা করুন।")}
      </p>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <div>
          <label className={labelCls} htmlFor={`delay-time-${launch.id}`}>{tr("Revised departure", "নতুন ছাড়ার সময়")}</label>
          <input id={`delay-time-${launch.id}`} type="time" className={`${inputCls} w-36`}
            value={time} onChange={(e) => setTime(e.target.value)} />
        </div>
        <div className="min-w-52 flex-1">
          <label className={labelCls} htmlFor={`delay-note-${launch.id}`}>{tr("Reason / note (optional)", "কারণ / মন্তব্য (ঐচ্ছিক)")}</label>
          <input id={`delay-note-${launch.id}`} {...FIELDS.updateLaunchDelay.delayNote} className={inputCls}
            value={note} onChange={(e) => setNote(e.target.value)}
            placeholder={tr("e.g. Delayed by fog", "যেমন: কুয়াশার কারণে দেরি")} />
        </div>
        <button type="button" className={btnPrimary} disabled={mut.isPending || !time}
          onClick={() => mut.mutate(false)}>
          {tr("Update delay", "দেরি হালনাগাদ করুন")}
        </button>
        {launch.delayedDepartureTime && (
          <button type="button" className={btnGhost} disabled={mut.isPending}
            onClick={() => mut.mutate(true)}>
            {tr("Clear delay", "দেরি সরান")}
          </button>
        )}
      </div>
    </div>
  );
}

/** Company view of reviews/complaints: passenger name only, never mobile. */
function CompanyReviewsPanel({ ctx }: { ctx: AppCtx }) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["company-reviews"],
    queryFn: () => api.getCompanyReviews({ ...tok() }),
  });
  const deleteMut = useMutation({
    mutationFn: (id: number) => api.deleteReview({ id, actor: "company", ...tok() }),
    onSuccess: () => {
      ctx.toast(tr("Post deleted.", "পোস্ট মুছে ফেলা হয়েছে।"));
      queryClient.invalidateQueries({ queryKey: ["company-reviews"] });
      queryClient.invalidateQueries({ queryKey: ["admin-reviews"] });
      queryClient.invalidateQueries({ queryKey: ["state"] });
    },
    onError: (e) => ctx.toast(errText(e, "Could not delete the post.", "পোস্ট মুছা যায়নি।")),
  });
  const rows = query.data?.reviews ?? [];
  return (
    <div>
      <h2 className="font-display text-3xl font-bold">{tr("Reviews & Complaints", "রিভিউ ও অভিযোগ")}</h2>
      <p className="mt-1 max-w-2xl text-sm text-[var(--dim)]">
        {tr("Reviews and complaints about your launches arrive here. You see only the passenger's name — the mobile number is visible to the Super Admin only. You can delete posts about your own launches.",
          "আপনার লঞ্চগুলোর রিভিউ ও অভিযোগ এখানে আসে। যাত্রীর শুধু নাম দেখা যাবে — মোবাইল নম্বর শুধু সুপার অ্যাডমিন দেখতে পান। নিজের লঞ্চের পোস্ট আপনি মুছতেও পারবেন।")}
      </p>
      {query.isPending ? (
        <p className="mt-5 text-sm text-[var(--dim)]" role="status">{tr("Loading reviews…", "রিভিউ লোড হচ্ছে…")}</p>
      ) : query.isError ? (
        <p role="alert" className="mt-5 rounded-2xl border border-red-300 bg-red-50 p-4 text-sm text-red-900">
          {tr("Reviews could not be loaded.", "রিভিউ লোড করা যায়নি।")}{" "}
          <button type="button" className="font-bold underline" onClick={() => query.refetch()}>{tr("Retry", "আবার চেষ্টা করুন")}</button>
        </p>
      ) : rows.length === 0 ? (
        <div className="mt-5">
          <EmptyState icon={<MessageSquareWarning size={34} aria-hidden />}
            title={tr("No reviews or complaints yet", "এখনো কোনো রিভিউ বা অভিযোগ নেই")}
            body={tr("When a passenger reviews or complains about one of your launches, it will appear here and in the Super Admin dashboard.", "কোনো যাত্রী আপনার লঞ্চ নিয়ে রিভিউ বা অভিযোগ করলে তা এখানে ও সুপার অ্যাডমিনের ড্যাশবোর্ডে দেখা যাবে।")} />
        </div>
      ) : (
        <ul className="mt-5 space-y-3">
          {rows.map((r) => (
            <li key={r.id} className={`${cardCls} p-4`}>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                  r.kind === "complaint" ? "bg-red-100 text-red-900" : "bg-emerald-100 text-emerald-900"}`}>
                  {r.kind === "complaint" ? tr("Complaint", "অভিযোগ") : tr("Review", "রিভিউ")}
                </span>
                <strong>{r.launchName}</strong>
                {r.kind === "review" && <Stars rating={r.rating} />}
                <span className="text-[var(--dim)]">{tr(`by ${r.author}`, `${r.author}`)} · {fmtDateTime(r.createdAt)}</span>
                <span className="ml-auto">
                  <DeleteButton label={tr("Delete post", "পোস্ট মুছুন")}
                    confirmLabel={tr("Delete this post?", "এই পোস্ট মুছবেন?")}
                    pending={deleteMut.isPending}
                    onDelete={() => deleteMut.mutate(r.id)} />
                </span>
              </div>
              <p className="mt-1.5 text-sm text-[var(--dim)]">{r.body}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function CompanySection({ ctx }: { ctx: AppCtx }) {
  const queryClient = useQueryClient();
  const section = ctx.dashSection;
  const applications = ctx.state?.companyApplications ?? [];
  const auth = ctx.authUser;
  // Approval comes from the company account itself; the platform
  // application filed under the same email is the fallback record.
  const myApplication = applications.find(
    (a) => auth && a.contactEmail.toLowerCase() === auth.email);
  const accountStatus = auth?.companyStatus || myApplication?.status || "pending";
  const companyName = auth?.companyName || myApplication?.companyName || "";
  const approved = accountStatus === "approved"
    ? { companyName, contactEmail: auth?.email ?? "", fleetSize: myApplication?.fleetSize ?? 0, createdAt: myApplication?.createdAt ?? "" }
    : undefined;
  const pending = !approved && accountStatus !== "rejected"
    ? { companyName, contactEmail: auth?.email ?? "", fleetSize: myApplication?.fleetSize ?? 0, createdAt: myApplication?.createdAt ?? "" }
    : undefined;
  const rejected = !approved && accountStatus === "rejected"
    ? { companyName, contactEmail: auth?.email ?? "", fleetSize: myApplication?.fleetSize ?? 0, createdAt: myApplication?.createdAt ?? "" }
    : undefined;
  const myLaunches = (ctx.state?.companyLaunches ?? []).filter((l) =>
    (auth && l.ownerEmail && l.ownerEmail.toLowerCase() === auth.email)
    || (!l.ownerEmail && !!companyName && l.companyName === companyName));
  const myLaunchIds = new Set(myLaunches.map((l) => l.id));
  // Only this company's tickets reach its portal (the Super Admin sees all).
  const bookings = (ctx.state?.bookings ?? []).filter((b) =>
    b.companyLaunchId !== null && myLaunchIds.has(b.companyLaunchId));
  const [appForm, setAppForm] = useState({
    companyName: auth?.companyName ?? "",
    contactEmail: auth?.email ?? "",
    fleetSize: 3,
  });
  const [editingId, setEditingId] = useState<number | null>(null);
  const statusMut = useMutation({
    mutationFn: (v: { id: number; status: "pending_verification" | "suspended" }) =>
      api.setCompanyLaunchStatus({ ...v, actor: "company", ...tok() }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["state"] }),
    onError: (e) => ctx.toast(errText(e, "Could not update the launch.", "লঞ্চ হালনাগাদ করা যায়নি।")),
  });
  const deleteLaunchMut = useMutation({
    mutationFn: (id: number) => api.deleteCompanyLaunch({ id, actor: "company", ...tok() }),
    onSuccess: () => {
      ctx.toast(tr("Launch post deleted.", "লঞ্চের পোস্ট মুছে ফেলা হয়েছে।"));
      queryClient.invalidateQueries({ queryKey: ["state"] });
    },
    onError: (e) => ctx.toast(errText(e, "Could not delete the launch.", "লঞ্চ মুছা যায়নি।")),
  });
  const applyMut = useMutation({
    mutationFn: () => api.submitCompanyApplication({ ...appForm, ...tok() }),
    onSuccess: () => {
      ctx.toast(tr("Registration submitted — pending Super Admin approval.", "নিবন্ধন জমা হয়েছে — সুপার অ্যাডমিনের অনুমোদন অপেক্ষমাণ।"));
      ctx.refreshAuth();
      queryClient.invalidateQueries({ queryKey: ["state"] });
    },
    onError: (e) => ctx.toast(errText(e, "Could not submit the registration.", "নিবন্ধন জমা দেওয়া যায়নি।")),
  });

  if (section === "notifications") return <NotificationsPanel ctx={ctx} />;
  if (section === "reviews" && approved) return <CompanyReviewsPanel ctx={ctx} />;

  // Approval gate: until a Super Admin approves the registration, the company
  // cannot add or publish launches, schedules or fares (server enforces too).
  if (!approved && section !== "apply") {
    return (
      <div className="mx-auto max-w-2xl space-y-5">
        <div className={`${cardCls} p-6 sm:p-8`}>
          <span className="inline-flex rounded-full bg-amber-100 px-3 py-1 text-xs font-bold uppercase tracking-wide text-amber-900">
            {pending ? tr("Pending Super Admin approval", "সুপার অ্যাডমিনের অনুমোদন অপেক্ষমাণ")
              : rejected ? tr("Not approved", "অনুমোদিত হয়নি")
              : tr("Registration required", "নিবন্ধন প্রয়োজন")}
          </span>
          <h2 className="font-display mt-3 text-3xl font-bold">
            {pending ? tr(`${pending.companyName} is awaiting approval`, `${pending.companyName} অনুমোদনের অপেক্ষায়`)
              : rejected ? tr(`${rejected.companyName} was not approved`, `${rejected.companyName} অনুমোদিত হয়নি`)
              : tr("Register your launch company", "আপনার লঞ্চ কোম্পানি নিবন্ধন করুন")}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[var(--dim)]">
            {tr("A launch company cannot upload or publish any information directly. First register, then a Super Admin reviews and approves the company — only after approval can you add launches, schedules and fares. Each launch is then verified by the Super Admin before it sells tickets.",
              "লঞ্চ কোম্পানি সরাসরি কোনো তথ্য আপলোড বা প্রকাশ করতে পারবে না। প্রথমে নিবন্ধন করুন, তারপর সুপার অ্যাডমিন যাচাই করে কোম্পানি অনুমোদন করবেন — অনুমোদনের পরই লঞ্চ, সময়সূচি ও ভাড়া যোগ করা যাবে। এরপর প্রতিটি লঞ্চ টিকিট বিক্রির আগে সুপার অ্যাডমিন যাচাই করবেন।")}
          </p>
          <ol className="mt-5 space-y-2.5 text-sm">
            {[
              [tr("1. Register", "১. নিবন্ধন"), tr("Company account with email and password, plus company name and fleet size.", "ইমেইল ও পাসওয়ার্ডে কোম্পানি অ্যাকাউন্ট, সঙ্গে কোম্পানির নাম ও লঞ্চের সংখ্যা।")],
              [tr("2. Super Admin approval", "২. সুপার অ্যাডমিনের অনুমোদন"), tr("We review the company before anything is published.", "কিছু প্রকাশের আগে আমরা কোম্পানি যাচাই করি।")],
              [tr("3. Manage your launches", "৩. আপনার লঞ্চ পরিচালনা"), tr("Add launches; each one is verified before ticket sales.", "লঞ্চ যোগ করুন; টিকিট বিক্রির আগে প্রতিটি যাচাই করা হয়।")],
            ].map(([h, d]) => (
              <li key={h} className="rounded-xl bg-[var(--surface-2)] p-3.5">
                <strong>{h}</strong> <span className="text-[var(--dim)]">— {d}</span>
              </li>
            ))}
          </ol>
          <button type="button" className={`${btnPrimary} mt-6`} onClick={() => ctx.openDash("apply")}>
            {pending ? tr("View approval status", "অনুমোদনের অবস্থা দেখুন")
              : rejected ? tr("Apply again", "আবার আবেদন করুন")
              : tr("Register company", "কোম্পানি নিবন্ধন করুন")}
          </button>
        </div>
        <SupportEmail />
      </div>
    );
  }

  if (section === "apply") {
    if (approved || pending) {
      const a = approved ?? pending;
      return (
        <div className="mx-auto max-w-2xl space-y-5">
          <div className={`${cardCls} p-6 sm:p-8`}>
            <span className={`inline-flex rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wide ${
              approved ? "bg-emerald-100 text-emerald-900" : "bg-amber-100 text-amber-900"}`}>
              {approved ? tr("Approved by Super Admin", "সুপার অ্যাডমিন অনুমোদিত") : tr("Pending Super Admin approval", "সুপার অ্যাডমিনের অনুমোদন অপেক্ষমাণ")}
            </span>
            <h2 className="font-display mt-3 text-3xl font-bold">{a?.companyName}</h2>
            <p className="mt-2 text-sm text-[var(--dim)]">
              {a?.contactEmail} · {tr(`fleet of ${a?.fleetSize}`, `${num(a?.fleetSize ?? 0)}টি লঞ্চ`)} · {tr("applied", "আবেদন")} {a ? fmtDate(a.createdAt) : ""}
            </p>
            <p className="mt-3 text-sm leading-relaxed text-[var(--dim)]">
              {approved
                ? tr("Your company is approved. You can add launches now — each launch stays pending verification until a Super Admin activates it. Passenger tickets for your launches arrive only in your portal for approval (Super Admin oversight).",
                    "আপনার কোম্পানি অনুমোদিত। এখন লঞ্চ যোগ করতে পারবেন — সুপার অ্যাডমিন চালু না করা পর্যন্ত প্রতিটি লঞ্চ যাচাই অপেক্ষমাণ থাকবে। আপনার লঞ্চের যাত্রী টিকিট অনুমোদনের জন্য শুধু আপনার পোর্টালেই আসবে (সুপার অ্যাডমিন তদারকি করেন)।")
                : tr("Your registration is with the Super Admin. Until it is approved, you cannot add or publish launches, schedules or fares. We will notify you here when the decision is made.",
                    "আপনার নিবন্ধন সুপার অ্যাডমিনের কাছে আছে। অনুমোদন না হওয়া পর্যন্ত লঞ্চ, সময়সূচি বা ভাড়া যোগ বা প্রকাশ করতে পারবেন না। সিদ্ধান্ত হলে এখানেই জানানো হবে।")}
            </p>
            {approved && (
              <button type="button" className={`${btnPrimary} mt-5`}
                onClick={() => { setEditingId(null); ctx.openDash("add-launch"); }}>
                <Plus size={15} aria-hidden /> {tr("Add a launch", "লঞ্চ যোগ করুন")}
              </button>
            )}
          </div>
          <SupportEmail />
        </div>
      );
    }
    return (
      <form className={`${cardCls} mx-auto max-w-2xl p-6 sm:p-8`}
        onSubmit={(e) => { e.preventDefault(); applyMut.mutate(); }}>
        <h2 className="font-display text-3xl font-bold">{tr("Register Your Company", "আপনার কোম্পানি নিবন্ধন করুন")}</h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--dim)]">
          {tr("Registration goes to the Super Admin for approval. Nothing you submit is published, and you cannot add launches or fares until the company is approved.",
            "নিবন্ধন অনুমোদনের জন্য সুপার অ্যাডমিনের কাছে যাবে। জমা দেওয়া কিছুই প্রকাশিত হবে না, এবং কোম্পানি অনুমোদিত না হওয়া পর্যন্ত লঞ্চ বা ভাড়া যোগ করা যাবে না।")}
          {rejected ? tr(" Your previous application was not approved — please email sajid242-15-137@diu.edu.bd for the reason before applying again.",
            " আপনার আগের আবেদন অনুমোদিত হয়নি — আবার আবেদনের আগে কারণ জানতে sajid242-15-137@diu.edu.bd-এ ইমেইল করুন।") : ""}
        </p>
        <div className="mt-6 grid gap-4">
          <div>
            <label className={labelCls} htmlFor="ca-name">{tr("Company name", "কোম্পানির নাম")}</label>
            <input id="ca-name" {...FIELDS.submitCompanyApplication.companyName} className={inputCls} value={appForm.companyName}
              onChange={(e) => setAppForm({ ...appForm, companyName: e.target.value })}
              placeholder={tr("e.g. Padma Navigation Ltd.", "যেমন: পদ্মা নেভিগেশন লিমিটেড")} />
          </div>
          <div>
            <label className={labelCls} htmlFor="ca-email">{tr("Contact email", "যোগাযোগের ইমেইল")}</label>
            <input id="ca-email" {...FIELDS.submitCompanyApplication.contactEmail} type="email" className={inputCls} value={appForm.contactEmail}
              readOnly aria-readonly="true"
              placeholder="ops@company.example" />
            <p className="mt-1 text-xs text-[var(--dim)]">
              {tr("This is your company account email — the registration is bound to it.", "এটি আপনার কোম্পানি অ্যাকাউন্টের ইমেইল — নিবন্ধন এই ইমেইলের সঙ্গেই যুক্ত থাকবে।")}
            </p>
          </div>
          <div>
            <label className={labelCls} htmlFor="ca-fleet">{tr("Fleet size (launches)", "লঞ্চের সংখ্যা")}</label>
            <input id="ca-fleet" {...FIELDS.submitCompanyApplication.fleetSize} type="number" className={inputCls} value={appForm.fleetSize}
              onChange={(e) => setAppForm({ ...appForm, fleetSize: Number(e.target.value) })} />
          </div>
        </div>
        <button type="submit" className={`${btnPrimary} mt-6`}
          disabled={applyMut.isPending || appForm.companyName.trim().length < 2 || !appForm.contactEmail.includes("@")}>
          {tr("Submit for Super Admin approval", "সুপার অ্যাডমিনের অনুমোদনের জন্য জমা দিন")}
        </button>
      </form>
    );
  }

  if (section === "add-launch" && approved) {
    const editing = editingId !== null
      ? myLaunches.find((l) => l.id === editingId) : undefined;
    return (
      <LaunchForm key={editing ? `edit-${editing.id}` : "new"}
        ctx={ctx} companyName={approved.companyName} launchId={editing?.id}
        existingPhotos={editing?.photos}
        initial={editing ? {
          name: editing.name, routeFrom: editing.routeFrom, routeTo: editing.routeTo,
          departureTime: editing.departureTime, arriveTime: editing.arriveTime,
          journeyDate: editing.journeyDate ?? "", routeBoard: editing.routeBoard,
          capacity: editing.capacity, deckFare: editing.deckFare,
          contactMobile: editing.contactMobile, contactEmail: editing.contactEmail,
          stops: editing.stops ?? [],
          description: editing.description,
          inventory: normalizeInventory(editing.inventory as Inventory),
          facilities: editing.facilities,
          payment: editing.payment.numbers.length > 0
            ? editing.payment
            : { ...editing.payment,
                numbers: [{ number: "", bkash: true, nagad: false, rocket: false }] },
        } : {
          name: "", routeFrom: "", routeTo: "", departureTime: "20:30",
          arriveTime: "", journeyDate: "", routeBoard: "", capacity: 600,
          deckFare: 0, contactMobile: "", contactEmail: "", description: "", stops: [],
          inventory: emptyInventory(), facilities: [],
          payment: { ...emptyPayment(),
            numbers: [{ number: "", bkash: true, nagad: false, rocket: false }] },
        }} />
    );
  }

  if (section === "launches") {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-3xl font-bold">{tr("My Launches", "আমার লঞ্চসমূহ")} ({num(myLaunches.length)})</h2>
            <p className="mt-1 text-sm text-[var(--dim)]">
              {tr("One company can add as many launches as it likes — each launch is listed separately with its own name, schedule, intermediate ghats and fares. You can delete your own launch posts.",
                "এক কোম্পানি যত ইচ্ছা লঞ্চ যোগ করতে পারবে — প্রতিটি লঞ্চ আলাদা নাম, সময়সূচি, মাঝের ঘাট ও ভাড়া নিয়ে আলাদাভাবে তালিকায় যাবে। নিজের লঞ্চের পোস্ট আপনি মুছতেও পারবেন।")}
            </p>
          </div>
          <button type="button" className={btnPrimary}
            onClick={() => { setEditingId(null); ctx.openDash("add-launch"); }}>
            <Plus size={15} aria-hidden /> {myLaunches.length ? tr("Add another launch", "আরেকটি লঞ্চ যোগ করুন") : tr("Add launch", "লঞ্চ যোগ করুন")}
          </button>
        </div>
        {myLaunches.length === 0 ? (
          <EmptyState icon={<Ship size={34} aria-hidden />} title={tr("No launches yet", "এখনো কোনো লঞ্চ নেই")}
            body={tr("Add your first launch — it will wait for Super Admin verification before selling tickets.", "আপনার প্রথম লঞ্চ যোগ করুন — টিকিট বিক্রির আগে সুপার অ্যাডমিনের যাচাইয়ের অপেক্ষা করবে।")}
            action={(
              <button type="button" className={btnPrimary}
                onClick={() => { setEditingId(null); ctx.openDash("add-launch"); }}>
                {tr("Add a launch", "লঞ্চ যোগ করুন")}
              </button>
            )} />
        ) : (
          <ul className="space-y-3">
            {myLaunches.map((l) => (
              <li key={l.id} className={`${cardCls} overflow-hidden`}>
                <div className="grid sm:grid-cols-[220px_1fr]">
                  <SceneArt variant="hero" seed={`company-${l.id}`}
                    {...shipProps(companyLaunchToLaunch(l))}
                    label={tr(`Animation of ${l.name} with its name and route boards`, `${l.name}-এর অ্যানিমেশন, নাম ও রুট বোর্ডসহ`)}
                    className="block h-36 w-full sm:h-full" />
                  <div className="flex flex-wrap items-center gap-3 p-5">
                    <span className="min-w-48 flex-1">
                      <strong className="block text-lg">{l.name}</strong>
                      <span className="tnum block text-sm text-[var(--dim)]">
                        {l.routeFrom} → {l.routeTo} · {tr("departs", "ছাড়ে")} {fmtTime(l.departureTime)}
                        {l.arriveTime ? tr(` · arrives ${l.arriveTime}`, ` · পৌঁছায় ${fmtTime(l.arriveTime)}`) : ""}
                        {l.journeyDate ? ` · ${fmtDate(l.journeyDate)}` : ""}
                        {" "}· {tr(`capacity ${l.capacity}`, `ধারণক্ষমতা ${num(l.capacity)}`)}
                      </span>
                      {(l.stops?.length ?? 0) > 0 && (
                        <span className="block text-sm text-[var(--dim)]">
                          {tr("Intermediate ghats:", "মাঝের ঘাট:")}{" "}
                          {(l.stops ?? []).map((st) => st.time ? `${st.name} ${fmtTime(st.time)}` : st.name).join(" → ")}
                        </span>
                      )}
                      <span className="tnum block text-sm text-[var(--dim)]">
                        {categoriesFromInventory(l.inventory as Inventory, l.deckFare)
                          .map((c) => `${categoryLabel(c.category)} ${bdt(c.fareBdt)}`).join(" · ")
                          || tr("No inventory set — edit to add deck/seats/cabins", "কোনো আসন দেওয়া হয়নি — ডেক/সিট/কেবিন যোগ করতে সম্পাদনা করুন")}
                        {l.routeBoard ? tr(` · board: ${l.routeBoard}`, ` · বোর্ড: ${l.routeBoard}`) : ""}
                      </span>
                      {l.facilities.length > 0 && (
                        <span className="block text-xs text-[var(--dim)]">
                          {l.facilities.map(facilityLabel).join(" · ")}
                        </span>
                      )}
                      <PaymentSummary payment={l.payment} />
                    </span>
                    <span className={`rounded-full px-3 py-1 text-[11px] font-bold uppercase ${
                      l.status === "active" ? "bg-emerald-100 text-emerald-900"
                        : l.status === "suspended" ? "bg-red-100 text-red-900"
                        : "bg-amber-100 text-amber-900"}`}>
                      {launchStatusLabel(l.status)}
                    </span>
                    <button type="button" className={btnGhost}
                      onClick={() => { setEditingId(l.id); ctx.openDash("add-launch"); }}>
                      {tr("Edit", "সম্পাদনা")}
                    </button>
                    {l.status !== "suspended" ? (
                      <button type="button" className={btnGhost}
                        onClick={() => statusMut.mutate({ id: l.id, status: "suspended" })}>
                        {tr("Suspend", "বন্ধ রাখুন")}
                      </button>
                    ) : (
                      <button type="button" className={btnGhost}
                        onClick={() => statusMut.mutate({ id: l.id, status: "pending_verification" })}>
                        {tr("Request re-verification", "আবার যাচাইয়ের অনুরোধ")}
                      </button>
                    )}
                    <DeleteButton label={tr("Delete post", "পোস্ট মুছুন")}
                      confirmLabel={tr("Delete this launch?", "এই লঞ্চ মুছবেন?")}
                      pending={deleteLaunchMut.isPending}
                      onDelete={() => deleteLaunchMut.mutate(l.id)} />
                  </div>
                </div>
                <DelayControl key={`${l.id}-${l.delayedDepartureTime ?? "ontime"}`} ctx={ctx} launch={l} />
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  if (section === "bookings") {
    const sorted = [...bookings].sort((a, b) => {
      const rank = (x: Booking) =>
        x.paymentStatus === "pending_verification" && x.status !== "cancelled" ? 0 : 1;
      return rank(a) - rank(b) || b.id - a.id;
    });
    const waiting = bookings.filter(
      (b) => b.paymentStatus === "pending_verification" && b.status !== "cancelled").length;
    return (
      <div className="space-y-5">
        <div>
          <h2 className="font-display text-3xl font-bold">{tr("Ticket Approvals", "টিকিট অনুমোদন")}</h2>
          <p className="mt-1 text-sm text-[var(--dim)]">
            {tr("Passenger tickets for your launches arrive only here, in your company portal, for approval (the Super Admin oversees). Online tickets: match the Transaction ID with your bKash/Nagad/Rocket/bank record. Cash-on-delivery tickets: approve only after receiving the cash at the ghat/launch. After approval the passenger downloads the ticket again and its QR shows only “Verified”.",
              "আপনার লঞ্চের যাত্রী টিকিট অনুমোদনের জন্য শুধু এখানে, আপনার কোম্পানির পোর্টালেই আসে (সুপার অ্যাডমিন তদারকি করেন)। অনলাইন টিকিটে বিকাশ/নগদ/রকেট/ব্যাংকের রেকর্ডের সঙ্গে ট্রানজেকশন আইডি মেলান। ক্যাশ অন ডেলিভারি টিকিটে ঘাটে/লঞ্চে নগদ টাকা পাওয়ার পরই অনুমোদন করুন। অনুমোদনের পর যাত্রী টিকিট আবার ডাউনলোড করলে কিউআরে শুধু “Verified” দেখা যাবে।")}
            {waiting > 0 ? tr(` ${waiting} ticket(s) waiting for your decision.`, ` ${num(waiting)}টি টিকিট আপনার সিদ্ধান্তের অপেক্ষায়।`) : ""}
          </p>
        </div>
        {bookings.length === 0 ? (
          <EmptyState icon={<ClipboardList size={34} aria-hidden />} title={tr("No tickets yet", "এখনো কোনো টিকিট নেই")}
            body={tr("When a passenger books one of your launches, the ticket will appear here for approval.", "কোনো যাত্রী আপনার লঞ্চ বুক করলে টিকিটটি অনুমোদনের জন্য এখানে আসবে।")} />
        ) : (
          <div className="space-y-4">
            {sorted.map((b) => (
              <div key={b.id}>
                <TicketCard ctx={ctx} booking={b} />
                <TicketDecision ctx={ctx} booking={b} actor="company" />
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // overview (approved companies only — gate above handles the rest)
  const waiting = bookings.filter(
    (b) => b.paymentStatus === "pending_verification" && b.status !== "cancelled").length;
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <span className="inline-flex rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold uppercase tracking-wide text-emerald-900">
            {tr("Approved company", "অনুমোদিত কোম্পানি")}
          </span>
          <h2 className="font-display mt-2 text-3xl font-bold">{approved?.companyName}</h2>
          <p className="mt-1 text-sm text-[var(--dim)]">
            {tr(`${myLaunches.length} launch(es) · ${myLaunches.filter((l) => l.status === "active").length} selling tickets`,
              `${num(myLaunches.length)}টি লঞ্চ · ${num(myLaunches.filter((l) => l.status === "active").length)}টি টিকিট বিক্রি করছে`)}
            {waiting > 0 ? tr(` · ${waiting} ticket(s) waiting approval`, ` · ${num(waiting)}টি টিকিট অনুমোদনের অপেক্ষায়`) : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {waiting > 0 && (
            <button type="button" className={btnGold} onClick={() => ctx.openDash("bookings")}>
              <BadgeCheck size={15} aria-hidden /> {tr("Approve tickets", "টিকিট অনুমোদন করুন")} ({num(waiting)})
            </button>
          )}
          <button type="button" className={btnPrimary}
            onClick={() => { setEditingId(null); ctx.openDash("add-launch"); }}>
            <Plus size={15} aria-hidden /> {tr("Add a launch", "লঞ্চ যোগ করুন")}
          </button>
        </div>
      </div>

      <CompanyStats bookings={bookings} launches={myLaunches} />

      {myLaunches.length > 0 ? (
        <section>
          <h3 className="font-display mb-3 text-xl font-bold">{tr("Launches", "লঞ্চসমূহ")}</h3>
          <ul className="space-y-3">
            {myLaunches.slice(0, 3).map((l) => (
              <li key={l.id} className={`${cardCls} flex flex-wrap items-center gap-3 p-5`}>
                <span className="min-w-48 flex-1">
                  <strong className="block">{l.name}</strong>
                  <span className="text-sm text-[var(--dim)]">
                    {l.routeFrom} → {l.routeTo} · {fmtTime(l.departureTime)}
                    {(l.stops?.length ?? 0) > 0
                      ? tr(` · via ${(l.stops ?? []).map((st) => st.name).join(", ")}`, ` · হয়ে ${(l.stops ?? []).map((st) => st.name).join(", ")}`)
                      : ""}
                    {l.journeyDate ? ` · ${fmtDate(l.journeyDate)}` : ""}
                  </span>
                </span>
                <span className="rounded-full bg-[var(--surface-2)] px-3 py-1 text-[11px] font-bold uppercase">
                  {launchStatusLabel(l.status)}
                </span>
              </li>
            ))}
          </ul>
          <button type="button" className={`${btnGhost} mt-4`} onClick={() => ctx.openDash("launches")}>
            {tr("View all launches", "সব লঞ্চ দেখুন")}
          </button>
        </section>
      ) : (
        <EmptyState icon={<Ship size={34} aria-hidden />} title={tr("No launches yet", "এখনো কোনো লঞ্চ নেই")}
          body={tr("Add your first launch — a Super Admin verifies it before ticket sales begin.", "আপনার প্রথম লঞ্চ যোগ করুন — টিকিট বিক্রি শুরুর আগে সুপার অ্যাডমিন যাচাই করবেন।")}
          action={(
            <button type="button" className={btnPrimary}
              onClick={() => { setEditingId(null); ctx.openDash("add-launch"); }}>
              {tr("Add a launch", "লঞ্চ যোগ করুন")}
            </button>
          )} />
      )}
    </div>
  );
}

/** Super Admin Featured Launches rank: 1 shows first on the homepage. */
function FeaturedRankControl({ ctx, launch }: { ctx: AppCtx; launch: CompanyLaunch }) {
  const queryClient = useQueryClient();
  const mut = useMutation({
    mutationFn: (rank: number | null) => api.setFeaturedRank({ id: launch.id, rank, ...tok() }),
    onSuccess: (_r, rank) => {
      ctx.toast(rank === null
        ? tr(`${launch.name} removed from Featured Launches.`, `${launch.name} বিশেষ লঞ্চের তালিকা থেকে সরানো হয়েছে।`)
        : tr(`${launch.name} is now Featured #${rank} on the homepage.`, `${launch.name} এখন হোমপেজে বিশেষ লঞ্চ #${num(rank)}।`));
      queryClient.invalidateQueries({ queryKey: ["state"] });
    },
    onError: (e) => ctx.toast(errText(e, "Could not set the rank.", "ক্রম বসানো যায়নি।")),
  });
  return (
    <span className="flex items-center gap-2">
      <label className="text-xs font-bold uppercase tracking-wide text-[var(--dim)]"
        htmlFor={`rank-${launch.id}`}>
        {tr("Featured rank", "বিশেষ ক্রম")}
      </label>
      <select id={`rank-${launch.id}`} className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-2 text-sm font-bold"
        value={launch.featuredRank ?? ""}
        disabled={mut.isPending}
        onChange={(e) => mut.mutate(e.target.value === "" ? null : Number(e.target.value))}>
        <option value="">{tr("Not featured", "বিশেষ নয়")}</option>
        {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
          <option key={n} value={n}>#{num(n)}</option>
        ))}
      </select>
      {launch.featuredRank ? (
        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--navy)] px-2 py-0.5 text-[11px] font-bold text-[var(--gold)]">
          <Star size={11} className="fill-[var(--gold)]" aria-hidden /> #{num(launch.featuredRank)}
        </span>
      ) : null}
    </span>
  );
}

/** Super Admin view: reviews + complaints with passenger name AND mobile. */
function AdminReviewsPanel({ ctx }: { ctx: AppCtx }) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["admin-reviews"],
    queryFn: () => api.getAdminReviews({ ...tok() }),
  });
  const deleteMut = useMutation({
    mutationFn: (id: number) => api.deleteReview({ id, actor: "super_admin", ...tok() }),
    onSuccess: () => {
      ctx.toast(tr("Post deleted.", "পোস্ট মুছে ফেলা হয়েছে।"));
      queryClient.invalidateQueries({ queryKey: ["admin-reviews"] });
      queryClient.invalidateQueries({ queryKey: ["company-reviews"] });
      queryClient.invalidateQueries({ queryKey: ["state"] });
    },
    onError: (e) => ctx.toast(errText(e, "Could not delete the post.", "পোস্ট মুছা যায়নি।")),
  });
  const rows = query.data?.reviews ?? [];
  const complaints = rows.filter((r) => r.kind === "complaint").length;
  return (
    <div>
      <h2 className="font-display text-3xl font-bold">{tr("Reviews & Complaints", "রিভিউ ও অভিযোগ")}</h2>
      <p className="mt-1 max-w-2xl text-sm text-[var(--dim)]">
        {tr("Every review/complaint goes to you and to the company that owns that launch. The company sees only the passenger's name; you see the name and mobile number, so you can contact the passenger. You can delete any post.",
          "প্রতিটি রিভিউ/অভিযোগ আপনার কাছে ও ওই লঞ্চের কোম্পানির কাছে যায়। কোম্পানি শুধু যাত্রীর নাম দেখে; আপনি নামের সঙ্গে মোবাইল নম্বরও দেখতে পাবেন, যাতে যাত্রীর সঙ্গে যোগাযোগ করতে পারেন। যেকোনো পোস্ট আপনি মুছতেও পারবেন।")}
        {rows.length ? tr(` ${rows.length} total · ${complaints} complaint(s).`, ` মোট ${num(rows.length)}টি · ${num(complaints)}টি অভিযোগ।`) : ""}
      </p>
      {query.isPending ? (
        <p className="mt-5 text-sm text-[var(--dim)]" role="status">{tr("Loading reviews…", "রিভিউ লোড হচ্ছে…")}</p>
      ) : query.isError ? (
        <p role="alert" className="mt-5 rounded-2xl border border-red-300 bg-red-50 p-4 text-sm text-red-900">
          {tr("Reviews could not be loaded.", "রিভিউ লোড করা যায়নি।")}{" "}
          <button type="button" className="font-bold underline" onClick={() => query.refetch()}>{tr("Retry", "আবার চেষ্টা করুন")}</button>
        </p>
      ) : rows.length === 0 ? (
        <div className="mt-5">
          <EmptyState icon={<MessageSquareWarning size={34} aria-hidden />}
            title={tr("No reviews or complaints yet", "এখনো কোনো রিভিউ বা অভিযোগ নেই")}
            body={tr("Passengers write from the active-launch list in their dashboard (Review / Complaint) or a launch page; everything lands here and with the owning company.", "যাত্রীরা ড্যাশবোর্ডের চালু লঞ্চের তালিকা (রিভিউ / অভিযোগ) বা লঞ্চের পেজ থেকে লেখেন; সবকিছু এখানে ও ওই লঞ্চের কোম্পানির কাছে পৌঁছায়।")} />
        </div>
      ) : (
        <ul className="mt-5 space-y-3">
          {rows.map((r) => (
            <li key={r.id} className={`${cardCls} p-4`}>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                  r.kind === "complaint" ? "bg-red-100 text-red-900" : "bg-emerald-100 text-emerald-900"}`}>
                  {r.kind === "complaint" ? tr("Complaint", "অভিযোগ") : tr("Review", "রিভিউ")}
                </span>
                <strong>{r.launchName}</strong>
                {r.kind === "review" && <Stars rating={r.rating} />}
                <span className="text-[var(--dim)]">{companyLabel(r.companyName)} · {fmtDateTime(r.createdAt)}</span>
                <span className="ml-auto">
                  <DeleteButton label={tr("Delete post", "পোস্ট মুছুন")}
                    confirmLabel={tr("Delete this post?", "এই পোস্ট মুছবেন?")}
                    pending={deleteMut.isPending}
                    onDelete={() => deleteMut.mutate(r.id)} />
                </span>
              </div>
              <p className="mt-1.5 text-sm text-[var(--dim)]">{r.body}</p>
              <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <User size={15} aria-hidden /> {r.author}
                </span>
                {r.passengerPhone ? (
                  <a href={`tel:${r.passengerPhone}`}
                    className="tnum inline-flex items-center gap-1.5 font-semibold text-[var(--ocean)] dark:text-[var(--sky)]">
                    <Phone size={15} aria-hidden /> {bnDigits(r.passengerPhone)}
                  </a>
                ) : (
                  <span className="text-[var(--dim)]">{tr("No mobile given", "মোবাইল নম্বর দেওয়া হয়নি")}</span>
                )}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function AdminSection({ ctx }: { ctx: AppCtx }) {
  const queryClient = useQueryClient();
  const section = ctx.dashSection;
  const s = ctx.state;
  const bookings = s?.bookings ?? [];
  const applications = s?.companyApplications ?? [];
  const companyLaunches = s?.companyLaunches ?? [];
  const audit = s?.auditLogs ?? [];
  const decideMut = useMutation({
    mutationFn: (v: { id: number; status: "approved" | "rejected" | "pending" }) =>
      api.decideCompanyApplication({ ...v, ...tok() }),
    onSuccess: () => {
      ctx.toast(tr("Company application updated and audit-logged.", "কোম্পানির আবেদন হালনাগাদ হয়েছে এবং রেকর্ডে রাখা হয়েছে।"));
      queryClient.invalidateQueries({ queryKey: ["state"] });
    },
    onError: (e) => ctx.toast(errText(e, "Could not update the company.", "কোম্পানি হালনাগাদ করা যায়নি।")),
  });
  // Registered company accounts awaiting / holding approval.
  const profilesQuery = useQuery({
    queryKey: ["company-profiles", ctx.authUser?.email ?? ""],
    queryFn: () => listCompanyProfiles(currentAccessToken()),
    enabled: ctx.role === "admin" && !!ctx.authUser,
  });
  const companyProfiles: CompanyProfile[] = profilesQuery.data ?? [];
  const decideProfileMut = useMutation({
    mutationFn: async (v: { profile: CompanyProfile; status: "approved" | "rejected" }) => {
      const ok = await decideCompanyProfile(
        currentAccessToken(), v.profile.id, v.status);
      if (!ok) throw new Error("Could not update the company account.");
      await api.decideCompanyProfile({
        email: v.profile.email, companyName: v.profile.companyName || v.profile.email,
        status: v.status, ...tok(),
      });
    },
    onSuccess: () => {
      ctx.toast(tr("Company decision saved and audit-logged.", "কোম্পানির সিদ্ধান্ত সংরক্ষিত হয়েছে এবং রেকর্ডে রাখা হয়েছে।"));
      queryClient.invalidateQueries({ queryKey: ["company-profiles"] });
      queryClient.invalidateQueries({ queryKey: ["state"] });
    },
    onError: (e) => ctx.toast(errText(e, "Could not update the company.", "কোম্পানি হালনাগাদ করা যায়নি।")),
  });
  const launchStatusMut = useMutation({
    mutationFn: (v: { id: number; status: "pending_verification" | "active" | "suspended" }) =>
      api.setCompanyLaunchStatus({ ...v, actor: "super_admin", ...tok() }),
    onSuccess: () => {
      ctx.toast(tr("Launch status updated and audit-logged.", "লঞ্চের অবস্থা হালনাগাদ হয়েছে এবং রেকর্ডে রাখা হয়েছে।"));
      queryClient.invalidateQueries({ queryKey: ["state"] });
    },
  });
  const deleteLaunchMut = useMutation({
    mutationFn: (id: number) => api.deleteCompanyLaunch({ id, actor: "super_admin", ...tok() }),
    onSuccess: () => {
      ctx.toast(tr("Launch post deleted.", "লঞ্চের পোস্ট মুছে ফেলা হয়েছে।"));
      queryClient.invalidateQueries({ queryKey: ["state"] });
    },
    onError: (e) => ctx.toast(errText(e, "Could not delete the launch.", "লঞ্চ মুছা যায়নি।")),
  });

  if (section === "notifications") return <NotificationsPanel ctx={ctx} />;

  if (section === "overview") {
    const pendingCompanies = companyProfiles.length > 0
      ? companyProfiles.filter((c) => c.companyStatus === "pending").length
      : applications.filter((a) => a.status === "pending").length;
    const pendingLaunches = companyLaunches.filter((l) => l.status === "pending_verification").length;
    const pendingPayments = bookings.filter(
      (b) => b.paymentStatus === "pending_verification" && b.status !== "cancelled").length;
    const attention: [string, number, string][] = [
      [tr("Company registrations waiting for approval", "অনুমোদনের অপেক্ষায় থাকা কোম্পানি নিবন্ধন"), pendingCompanies, "companies"],
      [tr("Launches waiting for verification", "যাচাইয়ের অপেক্ষায় থাকা লঞ্চ"), pendingLaunches, "launches"],
      [tr("Payments (Transaction ID) waiting for verification", "যাচাইয়ের অপেক্ষায় থাকা পেমেন্ট (ট্রানজেকশন আইডি)"), pendingPayments, "bookings"],
    ];
    return (
      <div className="space-y-8">
        <div>
          <h2 className="font-display text-3xl font-bold">{tr("Super Admin", "সুপার অ্যাডমিন")}</h2>
          <p className="mt-1 text-sm text-[var(--dim)]">
            {tr("Approve companies and verify launches. Ticket approval belongs to the owning company; you oversee and can delete any post. Nothing is published without you.",
              "কোম্পানি অনুমোদন করুন ও লঞ্চ যাচাই করুন। টিকিট অনুমোদন ওই লঞ্চের কোম্পানির কাজ; আপনি তদারকি করেন এবং যেকোনো পোস্ট মুছতে পারেন। আপনার অনুমোদন ছাড়া কিছু প্রকাশিত হয় না।")}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label={tr("Pending approvals", "অপেক্ষমাণ অনুমোদন")} value={num(pendingCompanies + pendingLaunches)} />
          <StatCard label={tr("Pending payments", "অপেক্ষমাণ পেমেন্ট")} value={num(pendingPayments)} />
          <StatCard label={tr("Bookings", "বুকিং")} value={num(bookings.length)} />
          <StatCard label={tr("Approved companies", "অনুমোদিত কোম্পানি")} value={num(companyProfiles.length > 0
            ? companyProfiles.filter((c) => c.companyStatus === "approved").length
            : applications.filter((a) => a.status === "approved").length)} />
        </div>
        <section>
          <h3 className="font-display mb-3 text-xl font-bold">{tr("Needs your attention", "আপনার মনোযোগ প্রয়োজন")}</h3>
          <ul className="space-y-3">
            {attention.map(([label, count, target]) => (
              <li key={target}>
                <button type="button" onClick={() => ctx.openDash(target)}
                  className={`${cardCls} flex w-full items-center gap-3 p-5 text-left`}>
                  <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-base font-bold ${
                    count > 0 ? "bg-amber-100 text-amber-900" : "bg-[var(--surface-2)] text-[var(--dim)]"}`}>
                    {num(count)}
                  </span>
                  <span className="flex-1 font-semibold">{label}</span>
                  <ArrowRight size={17} className="text-[var(--dim)]" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>
    );
  }

  if (section === "companies") {
    const profileEmails = new Set(companyProfiles.map((c) => c.email.toLowerCase()));
    const platformOnly = applications.filter(
      (a) => !profileEmails.has(a.contactEmail.toLowerCase()));
    const statusPill = (status: string) => (
      <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold uppercase ${
        status === "approved" ? "bg-emerald-100 text-emerald-900"
          : status === "rejected" ? "bg-red-100 text-red-900"
          : "bg-amber-100 text-amber-900"}`}>
        {status === "approved" ? tr("Approved", "অনুমোদিত")
          : status === "rejected" ? tr("Rejected", "প্রত্যাখ্যাত")
          : tr("Pending", "অপেক্ষমাণ")}
      </span>
    );
    return (
      <div className="space-y-6">
        <div>
          <h2 className="font-display mb-1 text-3xl font-bold">{tr("Company Approvals", "কোম্পানি অনুমোদন")}</h2>
          <p className="mb-4 text-sm text-[var(--dim)]">
            {tr("A company registers with email and password, then waits here. It cannot publish launches, schedules or fares until you approve it — and after approval it sees only its own launches, tickets and reviews.",
              "কোম্পানি ইমেইল ও পাসওয়ার্ড দিয়ে নিবন্ধন করে এখানে অপেক্ষা করে। আপনি অনুমোদন না দিলে লঞ্চ, সময়সূচি বা ভাড়া প্রকাশ করতে পারে না — অনুমোদনের পরও শুধু নিজের লঞ্চ, টিকিট ও রিভিউই দেখে।")}
          </p>
          {companyProfiles.length === 0 && platformOnly.length === 0 ? (
            <EmptyState icon={<Building2 size={34} aria-hidden />} title={tr("No companies waiting", "কোনো কোম্পানি অপেক্ষমাণ নেই")}
              body={tr("When a launch company registers an account, it will appear here for your approval. Every decision is audit-logged.", "কোনো লঞ্চ কোম্পানি অ্যাকাউন্ট নিবন্ধন করলে আপনার অনুমোদনের জন্য এখানে আসবে। প্রতিটি সিদ্ধান্ত রেকর্ডে থাকে।")} />
          ) : (
            <ul className="space-y-3">
              {companyProfiles.map((c) => (
                <li key={c.id} className={`${cardCls} flex flex-wrap items-center gap-3 p-4`}>
                  <span className="min-w-52 flex-1">
                    <strong className="block">{c.companyName || c.email}</strong>
                    <span className="text-sm text-[var(--dim)]">
                      {c.email}{c.fullName ? ` · ${c.fullName}` : ""}
                      {c.createdAt ? ` · ${tr("registered", "নিবন্ধন")} ${fmtDate(c.createdAt.slice(0, 10))}` : ""}
                    </span>
                  </span>
                  {statusPill(c.companyStatus)}
                  <button type="button" className={btnPrimary} disabled={decideProfileMut.isPending || c.companyStatus === "approved"}
                    onClick={() => decideProfileMut.mutate({ profile: c, status: "approved" })}>{tr("Approve", "অনুমোদন করুন")}</button>
                  <button type="button" className={btnGhost} disabled={decideProfileMut.isPending || c.companyStatus === "rejected"}
                    onClick={() => decideProfileMut.mutate({ profile: c, status: "rejected" })}>{tr("Reject", "প্রত্যাখ্যান করুন")}</button>
                </li>
              ))}
              {platformOnly.map((a) => (
                <li key={`app-${a.id}`} className={`${cardCls} flex flex-wrap items-center gap-3 p-4`}>
                  <span className="min-w-52 flex-1">
                    <strong className="block">{a.companyName}</strong>
                    <span className="text-sm text-[var(--dim)]">
                      {a.contactEmail} · {tr(`fleet of ${a.fleetSize}`, `${num(a.fleetSize)}টি লঞ্চ`)} · {fmtDate(a.createdAt)}
                    </span>
                  </span>
                  {statusPill(a.status)}
                  <button type="button" className={btnPrimary} disabled={decideMut.isPending || a.status === "approved"}
                    onClick={() => decideMut.mutate({ id: a.id, status: "approved" })}>{tr("Approve", "অনুমোদন করুন")}</button>
                  <button type="button" className={btnGhost} disabled={decideMut.isPending || a.status === "rejected"}
                    onClick={() => decideMut.mutate({ id: a.id, status: "rejected" })}>{tr("Reject", "প্রত্যাখ্যান করুন")}</button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    );
  }

  if (section === "launches") {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="font-display mb-1 text-3xl font-bold">{tr("Launch Verification", "লঞ্চ যাচাই")}</h2>
          <p className="mb-4 text-sm text-[var(--dim)]">
            {tr("Launches from approved companies wait here. Verify before they can sell tickets. Featured Launches on the homepage are fully under your control — set rank #1, #2, #3… and the homepage shows them in that order. You can delete any launch post.",
              "অনুমোদিত কোম্পানির লঞ্চ এখানে অপেক্ষা করে। টিকিট বিক্রির আগে যাচাই করুন। হোমপেজের বিশেষ লঞ্চ সম্পূর্ণ আপনার নিয়ন্ত্রণে — ক্রম #১, #২, #৩… বসান, হোমপেজ সেই ক্রমেই দেখাবে। যেকোনো লঞ্চের পোস্ট আপনি মুছতেও পারবেন।")}
          </p>
          {companyLaunches.length === 0 ? (
            <EmptyState icon={<Ship size={34} aria-hidden />} title={tr("Nothing awaiting verification", "যাচাইয়ের অপেক্ষায় কিছু নেই")}
              body={tr("Launches registered by companies appear here. Verify registration, route and fares before activating.", "কোম্পানির নিবন্ধিত লঞ্চ এখানে আসে। চালু করার আগে নিবন্ধন, রুট ও ভাড়া যাচাই করুন।")}
              />
          ) : (
            <ul className="space-y-3">
              {companyLaunches.map((l) => (
                <li key={l.id} className={`${cardCls} flex flex-wrap items-center gap-3 p-4`}>
                  <span className="hidden w-36 shrink-0 overflow-hidden rounded-xl sm:block">
                    <SceneArt variant="hero" seed={`company-${l.id}`}
                      {...shipProps(companyLaunchToLaunch(l))}
                      label={tr(`Animation of ${l.name} with its name and route boards`, `${l.name}-এর অ্যানিমেশন, নাম ও রুট বোর্ডসহ`)}
                      className="block h-24 w-full" />
                  </span>
                  <span className="min-w-52 flex-1">
                    <strong className="block">{l.name}</strong>
                    <span className="tnum block text-sm text-[var(--dim)]">
                      {companyLabel(l.companyName)} · {l.routeFrom} → {l.routeTo} · {tr("departs", "ছাড়ে")} {fmtTime(l.departureTime)}
                      {l.arriveTime ? tr(` · arrives ${l.arriveTime}`, ` · পৌঁছায় ${fmtTime(l.arriveTime)}`) : ""}
                      {l.journeyDate ? ` · ${fmtDate(l.journeyDate)}` : ""}
                      {" "}· {tr(`capacity ${l.capacity}`, `ধারণক্ষমতা ${num(l.capacity)}`)}
                    </span>
                    {(l.stops?.length ?? 0) > 0 && (
                      <span className="block text-sm text-[var(--dim)]">
                        {tr("Intermediate ghats:", "মাঝের ঘাট:")}{" "}
                        {(l.stops ?? []).map((st) => st.time ? `${st.name} ${fmtTime(st.time)}` : st.name).join(" → ")}
                      </span>
                    )}
                    <span className="tnum block text-sm text-[var(--dim)]">
                      {categoriesFromInventory(l.inventory as Inventory, l.deckFare)
                        .map((c) => `${categoryLabel(c.category)} ${bdt(c.fareBdt)}`).join(" · ")
                        || tr("No inventory set", "কোনো আসন দেওয়া হয়নি")}
                      {l.routeBoard ? tr(` · board: ${l.routeBoard}`, ` · বোর্ড: ${l.routeBoard}`) : ""}
                    </span>
                    <span className="block text-xs text-[var(--dim)]">
                      {l.inventory.deckCount > 0 && tr(`${l.inventory.deckCount} deck · `, `${num(l.inventory.deckCount)}টি ডেক · `)}
                      {l.inventory.seatTotal > 0 && tr(`${l.inventory.seatTotal} bus seats · `, `${num(l.inventory.seatTotal)}টি বাস সিট · `)}
                      {l.inventory.sofaTotal > 0 && tr(`${l.inventory.sofaTotal} sofa · `, `${num(l.inventory.sofaTotal)}টি সোফা · `)}
                      {cabinGroupRoomCount(normalizeInventory(l.inventory as Inventory).vip) > 0 && tr(`${cabinGroupRoomCount(normalizeInventory(l.inventory as Inventory).vip)} VIP · `, `${num(cabinGroupRoomCount(normalizeInventory(l.inventory as Inventory).vip))}টি ভিআইপি · `)}
                      {l.facilities.length > 0 && `${l.facilities.map(facilityLabel).join(", ")} · `}
                      {tr(`${PHOTO_KINDS.filter(({ kind }) => l.photos[kind]).length} photo(s) uploaded`, `${num(PHOTO_KINDS.filter(({ kind }) => l.photos[kind]).length)}টি ছবি আপলোড করা`)}
                      {l.contactMobile ? tr(` · contact ${l.contactMobile}`, ` · যোগাযোগ ${bnDigits(l.contactMobile)}`) : tr(" · no launch contact yet", " · লঞ্চের যোগাযোগ এখনো নেই")}
                      {l.contactEmail ? ` · ${l.contactEmail}` : ""}
                      {l.delayedDepartureTime ? tr(` · delayed to ${l.delayedDepartureTime}`, ` · দেরি, নতুন সময় ${fmtTime(l.delayedDepartureTime)}`) : ""}
                    </span>
                    <PaymentSummary payment={l.payment} />
                  </span>
                  <span className="rounded-full bg-[var(--surface-2)] px-2.5 py-1 text-[11px] font-bold uppercase">
                    {launchStatusLabel(l.status)}
                  </span>
                  <FeaturedRankControl ctx={ctx} launch={l} />
                  <button type="button" className={btnPrimary} disabled={launchStatusMut.isPending}
                    onClick={() => launchStatusMut.mutate({ id: l.id, status: "active" })}>{tr("Verify & activate", "যাচাই করে চালু করুন")}</button>
                  <button type="button" className={btnGhost} disabled={launchStatusMut.isPending}
                    onClick={() => launchStatusMut.mutate({ id: l.id, status: "suspended" })}>{tr("Suspend", "বন্ধ রাখুন")}</button>
                  <DeleteButton label={tr("Delete post", "পোস্ট মুছুন")}
                    confirmLabel={tr("Delete this launch?", "এই লঞ্চ মুছবেন?")}
                    pending={deleteLaunchMut.isPending}
                    onDelete={() => deleteLaunchMut.mutate(l.id)} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    );
  }

  if (section === "bookings") {
    return (
      <div>
        <h2 className="font-display mb-4 text-2xl font-bold">{tr("Bookings & Payments", "বুকিং ও পেমেন্ট")}</h2>
        <p className="mb-4 text-sm text-[var(--dim)]">
          {tr("Ticket approval belongs to the owning launch company — tickets go only into that company's portal. This page is your oversight view, and you can also decide here if needed. For online payments, match the Transaction ID against the company's payment record; for cash on delivery, approve only after the company has received the cash.",
            "টিকিট অনুমোদন ওই লঞ্চের কোম্পানির কাজ — টিকিট শুধু সেই কোম্পানির পোর্টালেই যায়। এই পেজটি আপনার তদারকির জন্য, প্রয়োজনে এখান থেকেও সিদ্ধান্ত দিতে পারবেন। অনলাইন পেমেন্টে ট্রানজেকশন আইডি কোম্পানির হিসাবের সঙ্গে মেলান; ক্যাশ অন ডেলিভারিতে কোম্পানি নগদ টাকা পাওয়ার পরই অনুমোদন করুন।")}
        </p>
        {bookings.length === 0 ? (
          <EmptyState icon={<Ticket size={34} aria-hidden />} title={tr("No bookings on the platform yet", "প্ল্যাটফর্মে এখনো কোনো বুকিং নেই")}
            body={tr("Bookings and their Transaction ID payment records will be monitored here.", "বুকিং ও ট্রানজেকশন আইডি পেমেন্টের রেকর্ড এখানে তদারকি করা হবে।")} />
        ) : (
          <div className="space-y-4">
            {[...bookings].sort((a, b) => {
              const rank = (x: Booking) =>
                x.paymentStatus === "pending_verification" && x.status !== "cancelled" ? 0 : 1;
              return rank(a) - rank(b) || b.id - a.id;
            }).map((b) => (
              <div key={b.id}>
                <TicketCard ctx={ctx} booking={b} />
                <TicketDecision ctx={ctx} booking={b} actor="super_admin" />
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (section === "reviews") {
    return <AdminReviewsPanel ctx={ctx} />;
  }

  if (section === "security") {
    const rows: [string, string, string][] = [
      [tr("Authentication", "পরিচয় যাচাই"), tr("Email + password accounts", "ইমেইল ও পাসওয়ার্ডের অ্যাকাউন্ট"), tr("Passengers and companies register with email and password. The Super Admin is one fixed email only — nobody can choose or claim that role.", "যাত্রী ও কোম্পানি ইমেইল ও পাসওয়ার্ড দিয়ে নিবন্ধন করে। সুপার অ্যাডমিন শুধু একটি নির্দিষ্ট ইমেইল — কেউ সেই ভূমিকা বেছে নিতে বা দাবি করতে পারে না।")],
      [tr("Authorization", "অনুমতি"), tr("Server-verified roles", "সার্ভারে যাচাই করা ভূমিকা"), tr("Every action verifies the signed-in account on the server; the role is never taken from the page. A company publishes nothing until you approve it.", "প্রতিটি কাজে সার্ভার লগইন করা অ্যাকাউন্ট যাচাই করে; ভূমিকা কখনো পেজ থেকে নেওয়া হয় না। আপনি অনুমোদন না দিলে কোম্পানি কিছু প্রকাশ করতে পারে না।")],
      [tr("Company isolation", "কোম্পানির পৃথকীকরণ"), tr("Scoped company portal", "সীমাবদ্ধ কোম্পানি পোর্টাল"), tr("A company sees only its own launches, tickets and reviews; ticket approval goes only to the owning company", "কোম্পানি শুধু নিজের লঞ্চ, টিকিট ও রিভিউ দেখে; টিকিট অনুমোদন শুধু ওই লঞ্চের কোম্পানির কাছেই যায়")],
      [tr("Payments", "পেমেন্ট"), tr("Company payment numbers (bKash/Nagad/Rocket ticks) + bank + cash on delivery; Transaction ID or cash approved by the owning company", "কোম্পানির পেমেন্ট নম্বর (বিকাশ/নগদ/রকেট টিক) + ব্যাংক + ক্যাশ অন ডেলিভারি; ট্রানজেকশন আইডি বা নগদ টাকা ওই লঞ্চের কোম্পানি অনুমোদন করে"), tr("Paid-to number is validated server-side against the launch setup; duplicate Transaction IDs are rejected; the ticket QR shows only Verified / Pending / Rejected", "যে নম্বরে টাকা পাঠানো হয়েছে তা সার্ভারে লঞ্চের ব্যবস্থার সঙ্গে মেলানো হয়; একই ট্রানজেকশন আইডি দ্বিতীয়বার প্রত্যাখ্যাত হয়; টিকিটের কিউআরে শুধু Verified / Pending / Rejected দেখা যায়")],
      [tr("Secrets", "গোপন তথ্য"), tr("None in client", "ক্লায়েন্টে কিছুই নেই"), tr("Service-role and gateway keys stay in server environment variables", "সার্ভিস ও গেটওয়ের চাবি সার্ভারের পরিবেশ চলকেই থাকে")],
      [tr("Audit", "রেকর্ড"), tr(`${audit.length} events recorded`, `${num(audit.length)}টি ঘটনা রেকর্ড করা`), tr("Audit log for approvals, deletions, permission and schedule changes", "অনুমোদন, মুছে ফেলা, অনুমতি ও সময়সূচি পরিবর্তনের রেকর্ড")],
      [tr("Abuse controls", "অপব্যবহার রোধ"), tr("Input validation", "তথ্য যাচাই"), tr("Rate limiting, upload type/size checks, private document storage", "হার সীমা, আপলোডের ধরন/আকার যাচাই, ব্যক্তিগত নথি সংরক্ষণ")],
    ];
    return (
      <div>
        <h2 className="font-display mb-2 flex items-center gap-2 text-2xl font-bold">
          <ShieldCheck size={24} className="text-[var(--sky)]" aria-hidden /> {tr("Security Center", "নিরাপত্তা কেন্দ্র")}
        </h2>
        <p className="mb-5 max-w-3xl text-sm text-[var(--dim)]">
          {tr("Accounts are real: email + password login, one fixed Super Admin email, company approval before publishing, and each company/passenger sees only its own data. Payments stay manual — Transaction ID or cash approved by the owning company, with your oversight.",
            "অ্যাকাউন্ট আসল: ইমেইল ও পাসওয়ার্ডে লগইন, একটি নির্দিষ্ট সুপার অ্যাডমিন ইমেইল, প্রকাশের আগে কোম্পানির অনুমোদন, এবং প্রতিটি কোম্পানি/যাত্রী শুধু নিজের তথ্যই দেখে। পেমেন্ট হাতে করা থাকে — ট্রানজেকশন আইডি বা নগদ টাকা ওই লঞ্চের কোম্পানি অনুমোদন করে, আপনার তদারকিতে।")}
        </p>
        <div className={`${cardCls} overflow-hidden`}>
          <ul className="divide-y divide-[var(--border)]">
            {rows.map(([area, now, prod]) => (
              <li key={area} className="grid gap-1 px-5 py-4 text-sm sm:grid-cols-[180px_1fr_1.4fr] sm:gap-4">
                <strong>{area}</strong>
                <span><GoldBadge label={tr("NOW", "এখন")} /> <span className="ml-1">{now}</span></span>
                <span className="text-[var(--dim)]">{prod}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    );
  }

  if (section === "audit") {
    return (
      <div>
        <h2 className="font-display mb-4 text-2xl font-bold">{tr("Audit Logs", "কার্যক্রমের রেকর্ড")}</h2>
        {audit.length === 0 ? (
          <EmptyState icon={<ScrollText size={34} aria-hidden />} title={tr("No audit events yet", "এখনো কোনো রেকর্ড নেই")}
            body={tr("Bookings, approvals, deletions and payment decisions are recorded here with actor, action and target.", "বুকিং, অনুমোদন, মুছে ফেলা ও পেমেন্টের সিদ্ধান্ত কর্তা, কাজ ও লক্ষ্যসহ এখানে রেকর্ড থাকে।")} />
        ) : (
          <div className={`${cardCls} overflow-hidden`}>
            <ul className="divide-y divide-[var(--border)]">
              {audit.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-2 px-4 py-3 text-sm">
                  <span className="rounded-full bg-[var(--surface-2)] px-2 py-0.5 text-[11px] font-bold uppercase">
                    {a.actor === "super_admin" ? tr("Super Admin", "সুপার অ্যাডমিন")
                      : a.actor === "company" ? tr("Company", "কোম্পানি")
                      : a.actor === "passenger" ? tr("Passenger", "যাত্রী")
                      : a.actor}
                  </span>
                  <strong>{({
                    "booking.create": tr("Booking created", "বুকিং তৈরি"),
                    "booking.cancel": tr("Booking cancelled", "বুকিং বাতিল"),
                    "booking.payment_verify": tr("Ticket decision", "টিকিটের সিদ্ধান্ত"),
                    "company.apply": tr("Company applied", "কোম্পানির আবেদন"),
                    "company.decide": tr("Company decision", "কোম্পানির সিদ্ধান্ত"),
                    "launch.register": tr("Launch registered", "লঞ্চ নিবন্ধন"),
                    "launch.update": tr("Launch updated", "লঞ্চ হালনাগাদ"),
                    "launch.status": tr("Launch status", "লঞ্চের অবস্থা"),
                    "launch.delete": tr("Launch deleted", "লঞ্চ মুছে ফেলা"),
                    "launch.delay": tr("Delay update", "দেরির হালনাগাদ"),
                    "launch.photo": tr("Launch photo", "লঞ্চের ছবি"),
                    "launch.featured_rank": tr("Featured rank", "বিশেষ ক্রম"),
                    "review.delete": tr("Review/complaint deleted", "রিভিউ/অভিযোগ মুছে ফেলা"),
                  } as Record<string, string>)[a.action] ?? a.action}</strong>
                  <span className="text-[var(--dim)]">{a.target}{a.detail ? ` · ${a.detail}` : ""}</span>
                  <span className="ml-auto text-xs text-[var(--dim)]">{fmtDateTime(a.createdAt)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    );
  }

  return <AdminSection ctx={{ ...ctx, dashSection: "overview" }} />;
}

function Dashboard({ ctx }: { ctx: AppCtx }) {
  const items = DASH_NAV[ctx.role];
  const section = items.some((i) => i.id === ctx.dashSection)
    ? ctx.dashSection : "overview";
  const effCtx = { ...ctx, dashSection: section };
  return (
    <div className="mx-auto max-w-7xl px-4 pt-6">
      <div className="grid gap-6 lg:grid-cols-[250px_1fr]">
        <aside className="hidden lg:block">
          <div className="sticky top-24 rounded-3xl bg-[var(--navy)] p-4 text-white">
            <p className="px-2 pb-1 text-[11px] font-bold uppercase tracking-[0.16em] text-[var(--gold)]">
              {isBn() ? ROLE_TITLES_BN[ctx.role] : ROLE_TITLES[ctx.role]}
            </p>
            <p className="px-2 pb-3 text-sm text-white/75">{ctx.authUser?.companyName || ctx.userName}</p>
            <nav className="space-y-1" aria-label={isBn() ? ROLE_TITLES_BN[ctx.role] : ROLE_TITLES[ctx.role]}>
              {items.map((i) => (
                <button key={i.id} type="button" onClick={() => ctx.openDash(i.id)}
                  aria-current={section === i.id ? "page" : undefined}
                  className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition ${
                    section === i.id ? "bg-[var(--ocean)] text-white" : "text-white/80 hover:bg-white/10"}`}>
                  {i.icon} {isBn() ? i.labelBn : i.label}
                </button>
              ))}
            </nav>
            <div className="mt-4 border-t border-white/10 px-2 pt-3">
              <p className="truncate text-xs text-white/60">{ctx.authUser?.email}</p>
              <button type="button" onClick={() => ctx.signOutUser()}
                className="mt-2 flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-white/85 hover:bg-white/10">
                <LogOut size={16} aria-hidden /> {tr("Log out", "লগ আউট")}
              </button>
            </div>
          </div>
        </aside>
        <div className="min-w-0 pb-24 lg:pb-0">
          <div className="mb-4 flex gap-2 overflow-x-auto pb-1 lg:hidden" role="navigation" aria-label={isBn() ? ROLE_TITLES_BN[ctx.role] : ROLE_TITLES[ctx.role]}>
            {items.map((i) => (
              <button key={i.id} type="button" onClick={() => ctx.openDash(i.id)}
                aria-current={section === i.id ? "page" : undefined}
                className={`flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold ${
                  section === i.id ? "bg-[var(--ocean)] text-white" : "bg-[var(--surface-2)] text-[var(--text)]"}`}>
                {i.icon} {isBn() ? i.labelBn : i.label}
              </button>
            ))}
          </div>
          {ctx.role === "passenger" && <PassengerSection ctx={effCtx} />}
          {ctx.role === "company" && <CompanySection ctx={effCtx} />}
          {ctx.role === "admin" && <AdminSection ctx={effCtx} />}
        </div>
      </div>
    </div>
  );
}

function authErrorText(e: unknown): string {
  const code = e instanceof AuthError ? e.code.toLowerCase() : "";
  const msg = e instanceof Error ? e.message.toLowerCase() : "";
  const has = (x: string) => code.includes(x) || msg.includes(x);
  if (has("invalid login") || has("invalid_credentials") || has("invalid credentials")) {
    return tr("Wrong email or password. Please check and try again.",
      "ইমেইল বা পাসওয়ার্ড ভুল। যাচাই করে আবার চেষ্টা করুন।");
  }
  if (has("email not confirmed") || has("email_not_confirmed")) {
    return tr("Your email is not confirmed yet. Open the confirmation link sent to your email, then log in.",
      "আপনার ইমেইল এখনো নিশ্চিত হয়নি। ইমেইলে পাঠানো নিশ্চিতকরণ লিংকটি খুলুন, তারপর লগইন করুন।");
  }
  if (has("already registered") || has("user_already_exists") || has("already exists")) {
    return tr("An account with this email already exists. Please log in instead.",
      "এই ইমেইলে ইতিমধ্যে অ্যাকাউন্ট আছে। অনুগ্রহ করে লগইন করুন।");
  }
  if (has("password") && (has("weak") || has("short") || has("at least") || has("6"))) {
    return tr("Password is too short — use at least 8 characters.",
      "পাসওয়ার্ড খুব ছোট — অন্তত ৮ অক্ষরের পাসওয়ার্ড দিন।");
  }
  if (has("network")) {
    return tr("Network problem — check your connection and try again.",
      "নেটওয়ার্ক সমস্যা — সংযোগ যাচাই করে আবার চেষ্টা করুন।");
  }
  if (has("rate") || has("too many")) {
    return tr("Too many attempts. Please wait a little and try again.",
      "অনেকবার চেষ্টা হয়েছে। কিছুক্ষণ অপেক্ষা করে আবার চেষ্টা করুন।");
  }
  return tr("Something went wrong. Please try again.", "কিছু একটা ভুল হয়েছে। আবার চেষ্টা করুন।");
}

function AuthModal({ ctx, mode, preset, close, onSignedIn }: {
  ctx: AppCtx;
  mode: "login" | "register";
  preset: "passenger" | "company";
  close: () => void;
  onSignedIn: (user: AuthUser) => void;
}) {
  const [tab, setTab] = useState<"login" | "register">(mode);
  const [accountType, setAccountType] = useState<"passenger" | "company">(preset);
  const [name, setName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fleetSize, setFleetSize] = useState(3);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setNotice("");
    if (tab === "register") {
      if (name.trim().length < 2) {
        setError(tr("Enter your full name.", "আপনার পুরো নাম লিখুন।"));
        return;
      }
      if (accountType === "company" && companyName.trim().length < 2) {
        setError(tr("Enter your company name.", "আপনার কোম্পানির নাম লিখুন।"));
        return;
      }
      if (password.length < 8) {
        setError(tr("Password is too short — use at least 8 characters.",
          "পাসওয়ার্ড খুব ছোট — অন্তত ৮ অক্ষরের পাসওয়ার্ড দিন।"));
        return;
      }
    }
    setBusy(true);
    try {
      if (tab === "login") {
        const user = await signIn(email, password);
        onSignedIn(user);
        close();
        ctx.toast(user.role === "admin"
          ? tr("Welcome, Super Admin.", "স্বাগতম, সুপার অ্যাডমিন।")
          : user.role === "company"
            ? tr(`Welcome back, ${user.companyName || user.name || user.email}.`,
              `আবার স্বাগতম, ${user.companyName || user.name || user.email}।`)
            : tr("Welcome back!", "আবার স্বাগতম!"));
      } else {
        const { user, needsEmailConfirm } = await signUp({
          name, email, password, role: accountType, companyName,
        });
        if (needsEmailConfirm || !user) {
          setNotice(tr(
            "Account created. We sent a confirmation link to your email — open it, then log in here.",
            "অ্যাকাউন্ট তৈরি হয়েছে। আপনার ইমেইলে নিশ্চিতকরণ লিংক পাঠানো হয়েছে — সেটি খুলে এখানে লগইন করুন।"));
          setTab("login");
          return;
        }
        // Company registration also files the approval application (fleet
        // size) so the Super Admin sees it with full details.
        if (user.role === "company") {
          try {
            await api.submitCompanyApplication({
              companyName: companyName.trim(), contactEmail: user.email,
              fleetSize, ...tok(),
            });
          } catch { /* account itself is already pending approval */ }
        }
        onSignedIn(user);
        close();
        ctx.toast(user.role === "company"
          ? tr("Company account created — pending Super Admin approval. You can publish launches only after approval.",
            "কোম্পানি অ্যাকাউন্ট তৈরি হয়েছে — সুপার অ্যাডমিনের অনুমোদন অপেক্ষমাণ। অনুমোদনের পরই লঞ্চ প্রকাশ করতে পারবেন।")
          : tr("Account created. Welcome aboard!", "অ্যাকাউন্ট তৈরি হয়েছে। স্বাগতম!"));
      }
    } catch (err) {
      setError(authErrorText(err));
    } finally {
      setBusy(false);
    }
  };

  const forgot = async () => {
    setError("");
    setNotice("");
    if (!email.includes("@")) {
      setError(tr("Enter your email first, then tap Forgot password.",
        "আগে আপনার ইমেইল লিখুন, তারপর পাসওয়ার্ড ভুলে গেছি চাপুন।"));
      return;
    }
    setBusy(true);
    try {
      await requestPasswordReset(email);
      setNotice(tr("If an account exists for this email, a password reset link has been sent to it.",
        "এই ইমেইলে অ্যাকাউন্ট থাকলে পাসওয়ার্ড বদলের লিংক পাঠানো হয়েছে।"));
    } catch (err) {
      setError(authErrorText(err));
    } finally {
      setBusy(false);
    }
  };

  const tabCls = (active: boolean) =>
    `flex-1 rounded-xl px-4 py-2.5 text-sm font-bold transition ${
      active ? "bg-[var(--ocean)] text-white" : "bg-[var(--surface-2)] text-[var(--text)]"}`;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[var(--navy)]/70 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog" aria-modal="true" aria-label={tab === "login" ? tr("Login", "লগইন") : tr("Register", "নিবন্ধন")}>
      <div className="rise max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-[var(--surface)] p-6 pb-safe sm:rounded-3xl">
        <div className="flex items-start justify-between">
          <div>
            <h2 className="font-display text-2xl font-bold">
              {tab === "login" ? tr("Welcome back", "আবার স্বাগতম") : tr("Join Launch Bangladesh", "লঞ্চ বাংলাদেশে যোগ দিন")}
            </h2>
            <p className="mt-1 text-sm text-[var(--dim)]">
              {tab === "login"
                ? tr("Log in with your email and password. Your dashboard opens according to your account — passenger, company or Super Admin.",
                  "ইমেইল ও পাসওয়ার্ড দিয়ে লগইন করুন। আপনার অ্যাকাউন্ট অনুযায়ী ড্যাশবোর্ড খুলবে — যাত্রী, কোম্পানি বা সুপার অ্যাডমিন।")
                : tr("Create your account with email and password. Launch companies wait for Super Admin approval before publishing anything.",
                  "ইমেইল ও পাসওয়ার্ড দিয়ে অ্যাকাউন্ট খুলুন। লঞ্চ কোম্পানিকে কিছু প্রকাশের আগে সুপার অ্যাডমিনের অনুমোদনের অপেক্ষা করতে হয়।")}
            </p>
          </div>
          <button type="button" aria-label={tr("Close", "বন্ধ করুন")} onClick={close}
            className="rounded-lg border border-[var(--border)] p-2">
            <X size={17} aria-hidden />
          </button>
        </div>
        <div className="mt-5 flex gap-2" role="tablist" aria-label={tr("Login or register", "লগইন বা নিবন্ধন")}>
          <button type="button" role="tab" aria-selected={tab === "login"}
            className={tabCls(tab === "login")} onClick={() => { setTab("login"); setError(""); }}>
            {tr("Login", "লগইন")}
          </button>
          <button type="button" role="tab" aria-selected={tab === "register"}
            className={tabCls(tab === "register")} onClick={() => { setTab("register"); setError(""); }}>
            {tr("Register", "নিবন্ধন")}
          </button>
        </div>
        <form className="mt-5 grid gap-3" onSubmit={submit}>
          {tab === "register" && (
            <>
              <div>
                <span className={labelCls}>{tr("I am joining as", "আমি যোগ দিচ্ছি")}</span>
                <div className="mt-1 grid grid-cols-2 gap-2">
                  <button type="button" aria-pressed={accountType === "passenger"}
                    onClick={() => setAccountType("passenger")}
                    className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-3 text-sm font-bold ${
                      accountType === "passenger"
                        ? "border-[var(--ocean)] bg-[var(--surface-2)] text-[var(--ocean)] dark:text-[var(--sky)]"
                        : "border-[var(--border)] text-[var(--dim)]"}`}>
                    <User size={16} aria-hidden /> {tr("Passenger", "যাত্রী")}
                  </button>
                  <button type="button" aria-pressed={accountType === "company"}
                    onClick={() => setAccountType("company")}
                    className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-3 text-sm font-bold ${
                      accountType === "company"
                        ? "border-[var(--ocean)] bg-[var(--surface-2)] text-[var(--ocean)] dark:text-[var(--sky)]"
                        : "border-[var(--border)] text-[var(--dim)]"}`}>
                    <Building2 size={16} aria-hidden /> {tr("Launch company", "লঞ্চ কোম্পানি")}
                  </button>
                </div>
                {accountType === "company" && (
                  <p className="mt-2 rounded-xl bg-amber-50 p-3 text-xs leading-relaxed text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                    {tr("After registration your company stays pending. A Super Admin reviews and approves it — only then can you add launches, schedules and fares.",
                      "নিবন্ধনের পর আপনার কোম্পানি অপেক্ষমাণ থাকবে। সুপার অ্যাডমিন যাচাই করে অনুমোদন দিলে তবেই লঞ্চ, সময়সূচি ও ভাড়া যোগ করতে পারবেন।")}
                  </p>
                )}
              </div>
              <div>
                <label className={labelCls} htmlFor="auth-name">{tr("Full name", "পুরো নাম")}</label>
                <input id="auth-name" {...FIELDS.updateProfile.name} className={inputCls} value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={tr("Your name", "আপনার নাম")} autoComplete="name" required />
              </div>
              {accountType === "company" && (
                <>
                  <div>
                    <label className={labelCls} htmlFor="auth-company">{tr("Company name", "কোম্পানির নাম")}</label>
                    <input id="auth-company" {...FIELDS.submitCompanyApplication.companyName} className={inputCls} value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      placeholder={tr("e.g. Padma Navigation Ltd.", "যেমন: পদ্মা নেভিগেশন লিমিটেড")} required />
                  </div>
                  <div>
                    <label className={labelCls} htmlFor="auth-fleet">{tr("Fleet size (launches)", "লঞ্চের সংখ্যা")}</label>
                    <input id="auth-fleet" {...FIELDS.submitCompanyApplication.fleetSize} type="number" className={inputCls} aria-label={tr("Fleet size (launches)", "লঞ্চের সংখ্যা")}
                      value={fleetSize}
                      onChange={(e) => setFleetSize(Number(e.target.value))} />
                  </div>
                </>
              )}
            </>
          )}
          <div>
            <label className={labelCls} htmlFor="auth-email">{tr("Email", "ইমেইল")}</label>
            <input id="auth-email" {...FIELDS.submitCompanyApplication.contactEmail} type="email" className={inputCls} value={email}
              onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com"
              autoComplete="email" required />
          </div>
          <div>
            <label className={labelCls} htmlFor="auth-password">{tr("Password", "পাসওয়ার্ড")}</label>
            <input id="auth-password" type="password" className={inputCls} value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={tab === "register"
                ? tr("At least 8 characters", "অন্তত ৮ অক্ষর")
                : tr("Your password", "আপনার পাসওয়ার্ড")}
              autoComplete={tab === "register" ? "new-password" : "current-password"} required />
          </div>
          {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-medium text-red-900 dark:bg-red-950/40 dark:text-red-200">{error}</p>}
          {notice && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm font-medium text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">{notice}</p>}
          <button type="submit" className={`${btnPrimary} mt-2 w-full`} disabled={busy}>
            <LogIn size={16} aria-hidden />
            {busy
              ? tr("Please wait…", "অপেক্ষা করুন…")
              : tab === "login" ? tr("Login", "লগইন করুন") : tr("Create account", "অ্যাকাউন্ট খুলুন")}
          </button>
          {tab === "login" && (
            <button type="button" onClick={forgot} disabled={busy}
              className="text-sm font-semibold text-[var(--ocean)] underline dark:text-[var(--sky)]">
              {tr("Forgot password?", "পাসওয়ার্ড ভুলে গেছেন?")}
            </button>
          )}
        </form>
      </div>
    </div>
  );
}

// Views re-render only when the shared ctx actually changes (data, view,
// language, search…), not on unrelated App renders such as toasts or the
// auth modal opening.
const LandingView = memo(Landing);
const ExploreView = memo(Explore);
const LaunchDetailView = memo(LaunchDetail);
const RoutesView = memo(RoutesPage);
const SchedulesView = memo(SchedulesPage);
const AboutView = memo(About);
const BookingView = memo(BookingFlow);
const VerifyView = memo(VerifyTicket);
const DashboardView = memo(Dashboard);

export function App() {
  const queryClient = useQueryClient();
  // Real account session. Role is derived from the signed-in account only —
  // there is no role switcher anywhere in the UI.
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  useEffect(() => {
    let alive = true;
    void restoreUser().then((user) => {
      if (!alive) return;
      setAuthUser(user);
      setAuthReady(true);
    });
    return () => { alive = false; };
  }, []);
  const role: Role = authUser?.role ?? "passenger";
  const stateQuery = useQuery({
    queryKey: ["state", authUser?.email ?? "guest"],
    queryFn: () => api.getState({ ...tok() }),
    enabled: authReady,
  });
  const [view, setView] = useState<View>("home");
  const [dashSection, setDashSection] = useState("overview");
  const [lang, setLangState] = useState<Lang>(() => {
    try { return localStorage.getItem("lb-lang") === "bn" ? "bn" : "en"; }
    catch { return "en"; }
  });
  const [search, setSearch] = useState<SearchState>(() => ({
    from: "Dhaka", to: "Barishal", date: today(), passengers: 1,
  }));
  // Full language separation: switching converts known port names in the
  // search boxes too, so no Bangla lingers in English mode (or the reverse).
  // Free-typed company terminals stay exactly as written.
  const setLang = useCallback((next: Lang) => {
    if (next === lang) return;
    const convert = (value: string) => {
      const v = value.trim();
      if (next === "bn") return PORT_BN[v]?.name ?? value;
      const en = Object.entries(PORT_BN).find(([, bn]) => bn.name === v)?.[0];
      return en ?? value;
    };
    setSearch((prev) => ({ ...prev, from: convert(prev.from), to: convert(prev.to) }));
    setLangState(next);
    try { localStorage.setItem("lb-lang", next); } catch { /* storage unavailable */ }
  }, [lang]);
  CURRENT_LANG = lang;
  setIllustrationLang(lang);
  useEffect(() => {
    document.documentElement.lang = lang === "bn" ? "bn" : "en";
  }, [lang]);
  const [selectedLaunch, setSelectedLaunch] = useState<Launch | null>(null);
  const [authMode, setAuthMode] = useState<"login" | "register" | null>(null);
  const [authPreset, setAuthPreset] = useState<"passenger" | "company">("passenger");
  const [verifySeed, setVerifySeed] = useState({ ref: "", ticketCode: "" });
  const [toastMsg, setToastMsg] = useState("");
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (lang === "bn") {
      setSearch((prev) => ({
        ...prev,
        from: PORT_BN[prev.from.trim()]?.name ?? prev.from,
        to: PORT_BN[prev.to.trim()]?.name ?? prev.to,
      }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const toast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(""), 4200);
  }, []);
  const scrollTop = () => window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  const signOutUser = useCallback(() => {
    void signOut().then(() => {
      setAuthUser(null);
      setView("home");
      queryClient.invalidateQueries({ queryKey: ["state"] });
      toast(tr("Logged out.", "লগ আউট হয়েছে।"));
    });
  }, [queryClient, toast]);
  const refreshAuth = useCallback(() => {
    void refreshUser().then((user) => {
      if (user) setAuthUser(user);
      queryClient.invalidateQueries({ queryKey: ["state"] });
    });
  }, [queryClient]);
  // A pending company account files its approval application once, so the
  // Super Admin sees company name + fleet details even before approval.
  const filedApplicationFor = useRef("");
  useEffect(() => {
    if (!authUser || authUser.role !== "company" || !stateQuery.data) return;
    if (filedApplicationFor.current === authUser.email) return;
    const has = stateQuery.data.companyApplications.some(
      (a) => a.contactEmail.toLowerCase() === authUser.email);
    if (has) { filedApplicationFor.current = authUser.email; return; }
    filedApplicationFor.current = authUser.email;
    void api.submitCompanyApplication({
      companyName: authUser.companyName || authUser.name || authUser.email,
      contactEmail: authUser.email, fleetSize: 1, ...tok(),
    }).then(() => queryClient.invalidateQueries({ queryKey: ["state"] }))
      .catch(() => { /* already filed or approved */ });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authUser?.email, stateQuery.data]);
  const remember = useCallback((l: Launch) => {
    try {
      const prev = JSON.parse(localStorage.getItem("lb-recent") ?? "[]") as string[];
      localStorage.setItem("lb-recent", JSON.stringify([l.id, ...prev.filter((x) => x !== l.id)].slice(0, 6)));
    } catch { /* storage unavailable */ }
  }, []);

  const profileName = stateQuery.data?.profile.name;
  // Only real, verified company launches — exactly as the company
  // published them. There is no demo catalog; empty means unpublished.
  // Ratings come from real passenger reviews only.
  const launches: Launch[] = useMemo(() => {
    const reviewAgg = new Map<string, { sum: number; count: number }>();
    for (const r of stateQuery.data?.reviews ?? []) {
      if (r.kind !== "review" || r.rating <= 0) continue;
      const cur = reviewAgg.get(r.launchName) ?? { sum: 0, count: 0 };
      cur.sum += r.rating;
      cur.count += 1;
      reviewAgg.set(r.launchName, cur);
    }
    return (stateQuery.data?.companyLaunches ?? [])
    // Public only once verified AND priced (legacy rows without fares stay
    // in the company portal until the company sets fares).
    .filter((l) => l.status === "active"
      && categoriesFromInventory(l.inventory as Inventory, l.deckFare).length > 0)
    .map((l) => {
      const launch = companyLaunchToLaunch(l);
      const agg = reviewAgg.get(launch.name);
      if (agg && agg.count > 0) {
        launch.rating = Math.round((agg.sum / agg.count) * 10) / 10;
        launch.reviewCount = agg.count;
      }
      return launch;
    });
  }, [stateQuery.data]);
  const ctx: AppCtx = useMemo(() => ({
    state: stateQuery.data,
    launches,
    lang,
    setLang,
    t: STR[lang],
    role,
    authUser,
    authReady,
    signOutUser,
    refreshAuth,
    view,
    go: (v) => { setView(v); scrollTop(); },
    dashSection,
    openDash: (section) => {
      // Dashboard requires a real account; guests are asked to log in.
      if (!authUser) {
        setAuthPreset("passenger");
        setAuthMode("login");
        return;
      }
      // Sections that belong to another role fall back to the overview.
      const allowed = DASH_NAV[authUser.role].some((i) => i.id === section);
      setDashSection(allowed ? section : "overview");
      setView("dashboard");
      scrollTop();
    },
    search,
    setSearch,
    selectedLaunch,
    openLaunch: (l) => { setSelectedLaunch(l); remember(l); setView("detail"); scrollTop(); },
    startBooking: (l) => { setSelectedLaunch(l); remember(l); setView("booking"); scrollTop(); },
    toast,
    refresh: () => queryClient.invalidateQueries({ queryKey: ["state"] }),
    userName: authUser?.name
      || (profileName && profileName !== "Guest Passenger" ? profileName : tr("Traveller", "যাত্রী")),
    openAuth: (mode, preset = "passenger") => {
      setAuthPreset(preset);
      setAuthMode(mode);
    },
    openVerify: (ref = "", ticketCode = "") => {
      setVerifySeed({ ref, ticketCode });
      setView("verify");
      scrollTop();
    },
    verifySeed,
  }), [stateQuery.data, launches, lang, setLang, role, authUser, authReady,
    signOutUser, refreshAuth, view, dashSection, search, selectedLaunch,
    toast, profileName, verifySeed, queryClient, remember]);

  const bottomNav: { label: string; icon: ReactNode; active: boolean; onClick: () => void }[] = [
    { label: tr("Home", "হোম"), icon: <Anchor size={19} aria-hidden />, active: view === "home", onClick: () => ctx.go("home") },
    { label: tr("Explore", "খুঁজুন"), icon: <Search size={19} aria-hidden />, active: view === "explore", onClick: () => ctx.go("explore") },
    { label: tr("Schedules", "সময়সূচি"), icon: <Clock size={19} aria-hidden />, active: view === "schedules", onClick: () => ctx.go("schedules") },
    { label: tr("Tickets", "টিকিট"), icon: <Ticket size={19} aria-hidden />, active: view === "dashboard" && dashSection === "tickets", onClick: () => ctx.openDash("tickets") },
    { label: tr("Dashboard", "ড্যাশবোর্ড"), icon: <LayoutDashboard size={19} aria-hidden />, active: view === "dashboard" && dashSection !== "tickets", onClick: () => ctx.openDash("overview") },
  ];

  return (
    <div className="min-h-screen bg-[var(--bg)] pb-20 text-[var(--text)] lg:pb-0">
      <SafeAreaTopScrim backgroundColor="var(--navy)" />
      <Header ctx={ctx} lang={lang} setLang={setLang} />
      <main>
        {stateQuery.isPending && view === "dashboard" ? (
          <p className="mx-auto max-w-7xl px-4 pt-10 text-sm text-[var(--dim)]" role="status">
            {tr("Loading your dashboard…", "আপনার ড্যাশবোর্ড লোড হচ্ছে…")}
          </p>
        ) : null}
        {stateQuery.isError ? (
          <div className="mx-auto max-w-7xl px-4 pt-6">
            <p role="alert" className="rounded-2xl border border-red-300 bg-red-50 p-4 text-sm text-red-900">
              {tr("Your saved data could not be loaded. Browsing still works —", "আপনার সংরক্ষিত তথ্য লোড করা যায়নি। ঘুরে দেখা চলবে —")}{" "}
              <button type="button" className="font-bold underline" onClick={() => stateQuery.refetch()}>
                {tr("retry loading", "আবার লোড করুন")}
              </button>
              {tr(".", "।")}
            </p>
          </div>
        ) : null}
        {view === "home" && <LandingView ctx={ctx} />}
        {view === "explore" && <ExploreView ctx={ctx} />}
        {view === "detail" && <LaunchDetailView ctx={ctx} />}
        {view === "routes" && <RoutesView ctx={ctx} />}
        {view === "schedules" && <SchedulesView ctx={ctx} />}
        {view === "about" && <AboutView ctx={ctx} />}
        {view === "booking" && <BookingView ctx={ctx} />}
        {view === "verify" && (
          <VerifyView key={`${verifySeed.ref}|${verifySeed.ticketCode}`} ctx={ctx} />
        )}
        {view === "dashboard" && (authUser ? <DashboardView ctx={ctx} /> : (
          <div className="mx-auto max-w-xl px-4 pt-10">
            <EmptyState icon={<LogIn size={34} aria-hidden />}
              title={tr("Log in to open your dashboard", "ড্যাশবোর্ড খুলতে লগইন করুন")}
              body={tr("Passengers, launch companies and the Super Admin each sign in with their own email and password. There is no shared or demo dashboard.",
                "যাত্রী, লঞ্চ কোম্পানি ও সুপার অ্যাডমিন — প্রত্যেকে নিজের ইমেইল ও পাসওয়ার্ড দিয়ে লগইন করেন। কোনো ভাগ করা বা ডেমো ড্যাশবোর্ড নেই।")}
              action={(
                <span className="flex flex-wrap justify-center gap-2">
                  <button type="button" className={btnPrimary} onClick={() => ctx.openAuth("login")}>
                    {tr("Login", "লগইন করুন")}
                  </button>
                  <button type="button" className={btnGhost} onClick={() => ctx.openAuth("register")}>
                    {tr("Register", "নিবন্ধন করুন")}
                  </button>
                </span>
              )} />
          </div>
        ))}
      </main>
      <Footer ctx={ctx} />

      <nav aria-label={tr("Mobile", "মোবাইল")} className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-[var(--navy)] pb-safe lg:hidden">
        <div className="grid grid-cols-5">
          {bottomNav.map((n) => (
            <button key={n.label} type="button" onClick={n.onClick} aria-current={n.active ? "page" : undefined}
              className={`flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-semibold ${
                n.active ? "text-[var(--gold)]" : "text-white/70"}`}>
              {n.icon}
              {n.label}
            </button>
          ))}
        </div>
      </nav>

      {authMode && (
        <AuthModal ctx={ctx} mode={authMode} preset={authPreset}
          close={() => setAuthMode(null)}
          onSignedIn={(user) => {
            setAuthUser(user);
            queryClient.invalidateQueries({ queryKey: ["state"] });
            // Open the signed-in user's dashboard directly (the modal's
            // ctx still holds the pre-login authUser).
            setDashSection("overview");
            setView("dashboard");
            scrollTop();
          }} />
      )}
      {toastMsg && (
        <div role="status" className="fixed bottom-24 left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 rounded-2xl bg-[var(--navy)] px-5 py-3.5 text-center text-sm font-semibold text-white shadow-2xl lg:bottom-8">
          {toastMsg}
        </div>
      )}
    </div>
  );
}
