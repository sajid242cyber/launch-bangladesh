// Launch Bangladesh shared data shapes.
//
// There is no demo catalog: every launch, schedule, fare and payment number
// shown in the app comes from a verified company (server data). This file
// only holds the inventory/payment shapes, facility options, FAQ text and
// real port geography (terminal names/rivers/coordinates, geocoded at build
// time) used for search suggestions and approximate route distances.

export interface Port {
  name: string;
  terminal: string;
  lat: number;
  lng: number;
  river: string;
}

export const PORTS: Port[] = [
  { name: "Dhaka", terminal: "Sadarghat Launch Terminal", lat: 23.70752, lng: 90.41393, river: "Buriganga" },
  { name: "Barishal", terminal: "Barishal Launch Ghat", lat: 22.69436, lng: 90.36342, river: "Kirtankhola" },
  { name: "Bhola", terminal: "Bhola Launch Ghat", lat: 22.6768, lng: 90.6507, river: "Tetulia" },
  { name: "Patuakhali", terminal: "Patuakhali Launch Ghat", lat: 22.35839, lng: 90.33644, river: "Laukathi" },
  { name: "Barguna", terminal: "Barguna Launch Ghat", lat: 22.16103, lng: 90.12224, river: "Payra" },
  { name: "Jhalokathi", terminal: "Jhalokathi Launch Ghat", lat: 22.64288, lng: 90.20245, river: "Sugandha" },
  { name: "Hularhat", terminal: "Hularhat Launch Ghat", lat: 22.57929, lng: 89.97633, river: "Baleshwar" },
  { name: "Chandpur", terminal: "Chandpur Launch Terminal", lat: 23.22276, lng: 90.66024, river: "Meghna" },
  { name: "Hatiya", terminal: "Hatiya Launch Ghat", lat: 22.31356, lng: 91.11385, river: "Meghna estuary" },
  { name: "Lalmohan", terminal: "Lalmohan Launch Ghat", lat: 22.34358, lng: 90.73697, river: "Tetulia" },
  { name: "Monpura", terminal: "Monpura Launch Ghat", lat: 22.21212, lng: 90.94582, river: "Meghna estuary" },
];

export const portByName = (name: string): Port =>
  PORTS.find((p) => p.name === name) ?? (PORTS[0] as Port);

/** Bangla names for the known ports/terminals/rivers (interface language
 *  only — company-entered terminal text is always shown verbatim). */
export const PORT_BN: Record<string, { name: string; terminal: string; river: string }> = {
  Dhaka: { name: "ঢাকা", terminal: "সদরঘাট লঞ্চ টার্মিনাল", river: "বুড়িগঙ্গা" },
  Barishal: { name: "বরিশাল", terminal: "বরিশাল লঞ্চঘাট", river: "কীর্তনখোলা" },
  Bhola: { name: "ভোলা", terminal: "ভোলা লঞ্চঘাট", river: "তেতুলিয়া" },
  Patuakhali: { name: "পটুয়াখালী", terminal: "পটুয়াখালী লঞ্চঘাট", river: "লাউকাঠী" },
  Barguna: { name: "বরগুনা", terminal: "বরগুনা লঞ্চঘাট", river: "পায়রা" },
  Jhalokathi: { name: "ঝালকাঠি", terminal: "ঝালকাঠি লঞ্চঘাট", river: "সুগন্ধা" },
  Hularhat: { name: "হুলারহাট", terminal: "হুলারহাট লঞ্চঘাট", river: "বলেশ্বর" },
  Chandpur: { name: "চাঁদপুর", terminal: "চাঁদপুর লঞ্চ টার্মিনাল", river: "মেঘনা" },
  Hatiya: { name: "হাতিয়া", terminal: "হাতিয়া লঞ্চঘাট", river: "মেঘনা মোহনা" },
  Lalmohan: { name: "লালমোহন", terminal: "লালমোহন লঞ্চঘাট", river: "তেতুলিয়া" },
  Monpura: { name: "মনপুরা", terminal: "মনপুরা লঞ্চঘাট", river: "মেঘনা মোহনা" },
  Ilisha: { name: "ইলিশা", terminal: "ইলিশা লঞ্চ টার্মিনাল", river: "মেঘনা" },
};

export type PhotoKind = "main" | "single" | "double" | "family" | "vip";
export const PHOTO_KINDS: { kind: PhotoKind; label: string; labelBn: string }[] = [
  { kind: "main", label: "Launch photo", labelBn: "লঞ্চের আসল ছবি" },
  { kind: "single", label: "Single cabin photo", labelBn: "সিঙ্গেল কেবিনের ছবি" },
  { kind: "double", label: "Double cabin photo", labelBn: "ডাবল কেবিনের ছবি" },
  { kind: "family", label: "Family cabin photo", labelBn: "ফ্যামিলি কেবিনের ছবি" },
  { kind: "vip", label: "VIP cabin photo", labelBn: "ভিআইপি কেবিনের ছবি" },
];

/** The four cabin sections every cabin type (single / double / family /
 *  VIP) is split into, exactly as Sajid specified: attached washroom only,
 *  balcony only, both, or neither — each priced separately for AC and
 *  Non-AC by the company. */
export type CabinVariantKey = "both" | "washroom" | "balcony" | "neither";
export const CABIN_VARIANTS: {
  key: CabinVariantKey; label: string; labelBn: string;
  washroom: boolean; balcony: boolean;
}[] = [
  { key: "both", label: "Balcony + Attached Washroom", labelBn: "বারান্দা ও সংযুক্ত ওয়াশরুম", washroom: true, balcony: true },
  { key: "washroom", label: "Attached Washroom", labelBn: "সংযুক্ত ওয়াশরুম", washroom: true, balcony: false },
  { key: "balcony", label: "Balcony", labelBn: "বারান্দা", washroom: false, balcony: true },
  { key: "neither", label: "No Washroom · No Balcony", labelBn: "ওয়াশরুম ও বারান্দা নেই", washroom: false, balcony: false },
];

/** One section of a cabin type: its own floor, AC / Non-AC room numbers
 *  (e.g. Non-AC "205", AC "206-210", VIP "VIP-1, VIP-2") and its own fare
 *  per room for AC and for Non-AC. */
export interface CabinVariant {
  floor: number;
  acRooms: string;
  nonAcRooms: string;
  acFare: number;
  nonAcFare: number;
}
export type CabinVariants = Record<CabinVariantKey, CabinVariant>;

/** One cabin type as the company publishes it, split into the four
 *  washroom/balcony sections above. The flat floor/acRooms/... fields are
 *  the pre-2026-12-31 shape, kept so launches saved before the sections
 *  existed still load (they are folded into the matching section). */
export interface CabinGroup {
  floor: number;
  acRooms: string;
  nonAcRooms: string;
  acFare: number;
  nonAcFare: number;
  attachedWashroom: boolean;
  variants: CabinVariants;
}

/** Full sellable inventory of a launch. Bus seats and sofa zone each carry
 *  one single fare; every cabin section + AC/Non-AC carries its own. */
export interface Inventory {
  deckCount: number; // deck tickets available
  seatTotal: number; // bus-type seats, numbered A1-A10, B1-B10, ...
  seatsPerRow: number;
  seatFare: number; // one fare for every bus seat
  sofaTotal: number; // sofa zone, numbered S1, S2, S3, ...
  sofaFare: number; // one fare for every sofa
  single: CabinGroup;
  double: CabinGroup;
  family: CabinGroup;
  vip: CabinGroup; // rooms named VIP-1, VIP-2, ... in the four sections
  // Legacy VIP summary (pre-sections), kept in sync for counts/badges.
  vipCount: number;
  vipFloor: number;
  vipFare: number;
  vipAttachedWashroom: boolean;
}

export const emptyCabinVariant = (floor = 2): CabinVariant => ({
  floor, acRooms: "", nonAcRooms: "", acFare: 0, nonAcFare: 0,
});
export const emptyCabinVariants = (floor = 2): CabinVariants => ({
  both: emptyCabinVariant(floor), washroom: emptyCabinVariant(floor),
  balcony: emptyCabinVariant(floor), neither: emptyCabinVariant(floor),
});
export const emptyCabinGroup = (floor = 2): CabinGroup => ({
  floor, acRooms: "", nonAcRooms: "", acFare: 0, nonAcFare: 0,
  attachedWashroom: false, variants: emptyCabinVariants(floor),
});
export const emptyInventory = (): Inventory => ({
  deckCount: 0, seatTotal: 0, seatsPerRow: 10, seatFare: 0, sofaTotal: 0, sofaFare: 0,
  single: emptyCabinGroup(2), double: emptyCabinGroup(3), family: emptyCabinGroup(3),
  vip: emptyCabinGroup(4),
  vipCount: 0, vipFloor: 4, vipFare: 0, vipAttachedWashroom: true,
});

/** "201-205, 208" -> ["201","202","203","204","205","208"] */
export function parseRoomRanges(text: string): string[] {
  const out: string[] = [];
  for (const part of text.split(",")) {
    const t = part.trim();
    if (!t) continue;
    const m = t.match(/^(\d+)\s*-\s*(\d+)$/);
    if (m) {
      const a = Number(m[1]), b = Number(m[2]);
      for (let n = Math.min(a, b); n <= Math.max(a, b) && out.length < 500; n++) out.push(String(n));
    } else if (/^[A-Za-z0-9-]+$/.test(t)) out.push(t.toUpperCase());
  }
  return [...new Set(out)];
}

/** Bus-type seat labels: rows A, B, C... each 1..seatsPerRow (A1-A10...). */
export function seatLabelsFor(total: number, perRow: number): string[] {
  const out: string[] = [];
  const rows = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  for (let i = 0; i < total; i++) {
    const row = Math.floor(i / Math.max(1, perRow));
    const label = row < 26 ? rows[row] : `${rows[Math.floor(row / 26) - 1]}${rows[row % 26]}`;
    out.push(`${label}${(i % Math.max(1, perRow)) + 1}`);
  }
  return out;
}

/** Sofa-zone labels: S1, S2, S3, ... */
export const sofaLabelsFor = (total: number): string[] =>
  Array.from({ length: total }, (_, i) => `S${i + 1}`);

/** Canonical facility values stored on a launch (English keys); the UI
 *  shows them fully in the chosen language via FACILITY_BN. */
export const FACILITY_OPTIONS = [
  "Mosque / Prayer room", "Cafeteria", "Restaurant",
  "Attached washroom cabins", "AC cabins", "Family cabins", "VIP cabins",
  "Charging points", "CCTV", "Life jackets", "Wi-Fi", "TV / Entertainment",
  "Luggage space", "Wheelchair access", "Medical / first aid",
] as const;

export const FACILITY_BN: Record<string, string> = {
  "Mosque / Prayer room": "মসজিদ / নামাজের জায়গা",
  "Cafeteria": "ক্যাফেটেরিয়া",
  "Restaurant": "রেস্তোরাঁ",
  "Attached washroom cabins": "সংযুক্ত ওয়াশরুমসহ কেবিন",
  "AC cabins": "এসি কেবিন",
  "Family cabins": "ফ্যামিলি কেবিন",
  "VIP cabins": "ভিআইপি কেবিন",
  "Charging points": "চার্জিং পয়েন্ট",
  "CCTV": "সিসিটিভি",
  "Life jackets": "লাইফ জ্যাকেট",
  "Wi-Fi": "ওয়াই-ফাই",
  "TV / Entertainment": "টিভি / বিনোদন",
  "Luggage space": "মালপত্র রাখার জায়গা",
  "Wheelchair access": "হুইলচেয়ার সুবিধা",
  "Medical / first aid": "চিকিৎসা / প্রাথমিক সেবা",
  "AC lounge": "এসি লাউঞ্জ",
  // Legacy stored values (pre-2026-12-31) shown cleanly in both languages.
  "Cafeteria (ক্যাফেটেরিয়া)": "ক্যাফেটেরিয়া",
};
export const FACILITY_EN: Record<string, string> = {
  "Mosque / Prayer room": "Mosque / Prayer room",
  "Cafeteria (ক্যাফেটেরিয়া)": "Cafeteria",
};

export interface Cabin {
  category: string;
  /** Seat-type family shown as the first-level designer card. */
  baseCategory: string;
  fareBdt: number;
  seatsLeft: number;
  ac: boolean;
  sleeps: number;
  kind: "deck" | "seat" | "sofa" | "cabin";
  rooms?: string[]; // selectable room numbers (cabins)
  floor?: number;
  attachedWashroom?: boolean;
  balcony?: boolean;
  variant?: CabinVariantKey;
  variantLabel?: string;
  photoKind?: PhotoKind;
  totalCount?: number;
}

/** Fold a possibly-legacy cabin group into the four sections. Launches
 *  saved before sections existed stored one AC list + one Non-AC list +
 *  an attached-washroom flag; those rooms land in the washroom (or
 *  neither) section so nothing a company published disappears. */
export function normalizeCabinGroup(
  g: Partial<CabinGroup> | undefined, fallbackFloor = 2,
): CabinGroup {
  const base = emptyCabinGroup(g?.floor ?? fallbackFloor);
  const group: CabinGroup = {
    ...base,
    floor: g?.floor ?? fallbackFloor,
    acRooms: g?.acRooms ?? "", nonAcRooms: g?.nonAcRooms ?? "",
    acFare: g?.acFare ?? 0, nonAcFare: g?.nonAcFare ?? 0,
    attachedWashroom: g?.attachedWashroom ?? false,
    variants: emptyCabinVariants(g?.floor ?? fallbackFloor),
  };
  let hasVariantRooms = false;
  for (const { key } of CABIN_VARIANTS) {
    const v = g?.variants?.[key];
    if (!v) continue;
    group.variants[key] = {
      floor: v.floor ?? group.floor,
      acRooms: v.acRooms ?? "", nonAcRooms: v.nonAcRooms ?? "",
      acFare: v.acFare ?? 0, nonAcFare: v.nonAcFare ?? 0,
    };
    if (group.variants[key].acRooms.trim() || group.variants[key].nonAcRooms.trim()) {
      hasVariantRooms = true;
    }
  }
  if (!hasVariantRooms && (group.acRooms.trim() || group.nonAcRooms.trim())) {
    const key: CabinVariantKey = group.attachedWashroom ? "washroom" : "neither";
    group.variants[key] = {
      floor: group.floor, acRooms: group.acRooms, nonAcRooms: group.nonAcRooms,
      acFare: group.acFare, nonAcFare: group.nonAcFare,
    };
  }
  return group;
}

/** Normalize a whole inventory (legacy VIP count folds into VIP sections). */
export function normalizeInventory(inv: Partial<Inventory> | undefined): Inventory {
  const base = emptyInventory();
  const out: Inventory = {
    ...base, ...(inv ?? {}),
    single: normalizeCabinGroup(inv?.single, 2),
    double: normalizeCabinGroup(inv?.double, 3),
    family: normalizeCabinGroup(inv?.family, 3),
    vip: normalizeCabinGroup(inv?.vip, inv?.vipFloor ?? 4),
  };
  const vipHasRooms = CABIN_VARIANTS.some(({ key }) =>
    out.vip.variants[key].acRooms.trim() || out.vip.variants[key].nonAcRooms.trim());
  if (!vipHasRooms && (inv?.vipCount ?? 0) > 0) {
    const key: CabinVariantKey = inv?.vipAttachedWashroom === false ? "neither" : "washroom";
    out.vip.variants[key] = {
      floor: inv?.vipFloor ?? 4,
      acRooms: Array.from({ length: Math.min(inv?.vipCount ?? 0, 10) }, (_, i) => `VIP-${i + 1}`).join(", "),
      nonAcRooms: "", acFare: inv?.vipFare ?? 0, nonAcFare: 0,
    };
  }
  return out;
}

/** Every cabin room number in an inventory (for duplicate checks). */
export function allCabinRooms(inv: Inventory): string[] {
  const n = normalizeInventory(inv);
  const rooms: string[] = [];
  for (const g of [n.single, n.double, n.family, n.vip]) {
    for (const { key } of CABIN_VARIANTS) {
      rooms.push(...parseRoomRanges(g.variants[key].acRooms));
      rooms.push(...parseRoomRanges(g.variants[key].nonAcRooms));
    }
  }
  return rooms;
}

/** Rooms in one cabin type across its four sections. */
export function cabinGroupRoomCount(g: CabinGroup): number {
  const n = normalizeCabinGroup(g);
  return CABIN_VARIANTS.reduce((sum, { key }) =>
    sum + parseRoomRanges(n.variants[key].acRooms).length
    + parseRoomRanges(n.variants[key].nonAcRooms).length, 0);
}

/** Sellable categories derived from a launch inventory. Deck / bus-seat /
 *  sofa fares are per passenger (one fare each); cabin fares are per room
 *  and differ by section (washroom/balcony/both/neither) and AC/Non-AC. */
export function categoriesFromInventory(invIn: Inventory, deckFare: number): Cabin[] {
  const inv = normalizeInventory(invIn);
  const out: Cabin[] = [];
  if (inv.deckCount > 0 && deckFare > 0) out.push({
    category: "Deck Ticket", baseCategory: "Deck Ticket", fareBdt: deckFare,
    seatsLeft: inv.deckCount, ac: false, sleeps: 1, kind: "deck", totalCount: inv.deckCount,
  });
  if (inv.seatTotal > 0 && inv.seatFare > 0) out.push({
    category: "Bus Seat (Chair)", baseCategory: "Bus Seat (Chair)", fareBdt: inv.seatFare,
    seatsLeft: inv.seatTotal, ac: false, sleeps: 1, kind: "seat", totalCount: inv.seatTotal,
  });
  if (inv.sofaTotal > 0 && inv.sofaFare > 0) out.push({
    category: "Sofa Zone", baseCategory: "Sofa Zone", fareBdt: inv.sofaFare,
    seatsLeft: inv.sofaTotal, ac: false, sleeps: 1, kind: "sofa", totalCount: inv.sofaTotal,
  });
  const groups: [string, CabinGroup, number, PhotoKind][] = [
    ["Single Cabin", inv.single, 1, "single"],
    ["Double Cabin", inv.double, 2, "double"],
    ["Family Cabin", inv.family, 4, "family"],
    ["VIP Cabin", inv.vip, 2, "vip"],
  ];
  for (const [name, g, sleeps, photoKind] of groups) {
    for (const variant of CABIN_VARIANTS) {
      const v = g.variants[variant.key];
      const nonAc = parseRoomRanges(v.nonAcRooms);
      const ac = parseRoomRanges(v.acRooms);
      if (nonAc.length && v.nonAcFare > 0) out.push({
        category: `${name} · ${variant.label} (Non-AC)`, baseCategory: name,
        fareBdt: v.nonAcFare, seatsLeft: nonAc.length, ac: false, sleeps,
        kind: "cabin", rooms: nonAc, floor: v.floor,
        attachedWashroom: variant.washroom, balcony: variant.balcony,
        variant: variant.key, variantLabel: variant.label, photoKind,
        totalCount: nonAc.length,
      });
      if (ac.length && v.acFare > 0) out.push({
        category: `${name} · ${variant.label} (AC)`, baseCategory: name,
        fareBdt: v.acFare, seatsLeft: ac.length, ac: true, sleeps,
        kind: "cabin", rooms: ac, floor: v.floor,
        attachedWashroom: variant.washroom, balcony: variant.balcony,
        variant: variant.key, variantLabel: variant.label, photoKind,
        totalCount: ac.length,
      });
    }
  }
  return out;
}

/** One intermediate ghat (up to 9) with its calling time. */
export interface LaunchStop { name: string; time: string }

/** Company payment setup, exactly as the company entered it: mobile
 *  number(s) ticked for bKash / Nagad / Rocket (one number may carry
 *  several ticks, or each method its own number), optional bank details,
 *  and whether cash on delivery (pay cash at the ghat/launch) is on. */
export type PaymentMethodKey = "bkash" | "nagad" | "rocket";
export interface PaymentNumber {
  number: string;
  bkash: boolean;
  nagad: boolean;
  rocket: boolean;
}
export interface BankPayment {
  bankName: string;
  accountName: string;
  accountNumber: string;
  branch: string;
}
export interface LaunchPayment {
  numbers: PaymentNumber[];
  bank: BankPayment;
  cashOnDelivery: boolean;
}
export const emptyBankPayment = (): BankPayment => ({
  bankName: "", accountName: "", accountNumber: "", branch: "",
});
export const emptyPayment = (): LaunchPayment => ({
  numbers: [], bank: emptyBankPayment(), cashOnDelivery: true,
});
export const PAYMENT_METHODS: {
  key: PaymentMethodKey; label: string; labelBn: string; brand: string;
}[] = [
  { key: "bkash", label: "bKash", labelBn: "বিকাশ", brand: "#E2136E" },
  { key: "nagad", label: "Nagad", labelBn: "নগদ", brand: "#F6921E" },
  { key: "rocket", label: "Rocket", labelBn: "রকেট", brand: "#8C3494" },
];
export const hasBankPayment = (pay: LaunchPayment): boolean =>
  !!(pay.bank.bankName.trim() && pay.bank.accountNumber.trim());
export const hasOnlinePayment = (pay: LaunchPayment): boolean =>
  pay.numbers.length > 0 || hasBankPayment(pay);

export interface Launch {
  id: string;
  name: string;
  company: string;
  from: string;
  to: string;
  stops: LaunchStop[];
  depart: string;
  arrive: string;
  capacity: number;
  facilities: string[];
  cabins: Cabin[];
  inventory?: Inventory;
  photos?: Partial<Record<PhotoKind, string>>;
  /** Average of real passenger reviews (0 = none yet). */
  rating: number;
  reviewCount: number;
  blurb: string;
  image: "hero" | "terminal" | "boat" | "cabin";
  companyLaunchId: number;
  /** Company payment setup shown at checkout. */
  payment: LaunchPayment;
  journeyDate?: string;
  routeBoard?: string;
  /** Super Admin Featured Launches rank (1 = first); undefined = not featured. */
  featuredRank?: number;
  /** Scheduled departure when the company has published a delay update. */
  scheduledDepart?: string;
  delayNote?: string;
}

export const FAQS = [
  {
    q: "Are the schedules and fares shown here real?",
    a: "Yes. There is no demo or sample data on Launch Bangladesh. Every launch, schedule and fare is published by a company that a Super Admin approved, and each launch is verified before it can sell tickets. If a section is empty, no verified company has published there yet — we never fill it with made-up data.",
  },
  {
    q: "How do I pay for a ticket?",
    a: "Two ways. Online: pay from your own bKash, Nagad or Rocket account to the company number shown at checkout (each number shows which methods it accepts), or by bank transfer if the company gave bank details — then submit the Transaction ID. Or cash on delivery: book now and pay cash at the ghat or on the launch before boarding. Either way your downloadable QR e-ticket (PDF / image) is created immediately as Pending.",
  },
  {
    q: "How do I know my ticket is approved?",
    a: "Your ticket goes only to the owning launch company for approval (the Super Admin oversees it). For online payment the company matches your Transaction ID against its record; for cash on delivery it approves after receiving the cash. Once approved, scanning the ticket QR shows only 'Verified' — never passenger information. Your ticket in the app updates automatically; if you downloaded a copy earlier, download it again so its QR carries the new status.",
  },
  {
    q: "Can a launch company join the platform?",
    a: "Yes — tap Register and choose 'Launch company' to create a company account with email and password, but a company cannot publish anything directly. A Super Admin must approve the registration first; only then can the company add launches, and each launch stays in 'pending verification' until the Super Admin verifies it. The company also sets its own payment numbers (bKash/Nagad/Rocket ticks), bank details and cash-on-delivery option per launch.",
  },
  {
    q: "What happens if my launch is delayed or cancelled?",
    a: "Passengers receive in-app notifications for delays, schedule changes and cancellations, and a delayed launch stays in Today's Schedule until its revised departure time. There is no live GPS tracking — times are published and updated manually by the company. For help, email sajid242-15-137@diu.edu.bd (also shown in the footer and Help section). Refunds follow the operator's policy through the original payment channel.",
  },
];

export const FAQS_BN = [
  {
    q: "এখানে দেখানো সময়সূচি ও ভাড়া কি আসল?",
    a: "হ্যাঁ। লঞ্চ বাংলাদেশে কোনো ডেমো বা নমুনা তথ্য নেই। প্রতিটি লঞ্চ, সময়সূচি ও ভাড়া সুপার অ্যাডমিনের অনুমোদিত কোম্পানির প্রকাশ করা, আর টিকিট বিক্রির আগে প্রতিটি লঞ্চ যাচাই করা হয়। কোনো অংশ খালি থাকলে বুঝতে হবে সেখানে এখনো কোনো যাচাই করা কোম্পানি তথ্য দেয়নি — আমরা কখনো বানানো তথ্য দিয়ে তা ভরাই না।",
  },
  {
    q: "টিকিটের টাকা কীভাবে দেব?",
    a: "দুইভাবে। অনলাইনে: নিজের বিকাশ, নগদ বা রকেট অ্যাকাউন্ট থেকে চেকআউটে দেখানো কোম্পানির নম্বরে টাকা পাঠান (প্রতিটি নম্বরের পাশে কোন কোন মাধ্যমে টাকা নেওয়া হয় তা দেখা যাবে), অথবা কোম্পানি ব্যাংকের তথ্য দিয়ে থাকলে ব্যাংক ট্রান্সফারে — তারপর ট্রানজেকশন আইডি জমা দিন। অথবা ক্যাশ অন ডেলিভারি: এখন বুক করে ওঠার আগে ঘাটে বা লঞ্চে নগদ টাকা দিন। দুই ক্ষেত্রেই ডাউনলোডযোগ্য কিউআর ই-টিকিট (পিডিএফ / ছবি) সঙ্গে সঙ্গে তৈরি হবে, অবস্থা থাকবে Pending।",
  },
  {
    q: "আমার টিকিট অনুমোদিত হয়েছে কিনা বুঝব কীভাবে?",
    a: "আপনার টিকিট অনুমোদনের জন্য শুধু ওই লঞ্চের কোম্পানির কাছেই যায় (সুপার অ্যাডমিন তদারকি করেন)। অনলাইন পেমেন্টে কোম্পানি তাদের হিসাবের সঙ্গে আপনার ট্রানজেকশন আইডি মেলায়; ক্যাশ অন ডেলিভারিতে নগদ টাকা পাওয়ার পর অনুমোদন দেয়। অনুমোদনের পর টিকিটের কিউআর কোড স্ক্যান করলে শুধু 'Verified' দেখাবে — যাত্রীর কোনো তথ্য নয়। অ্যাপের টিকিট নিজে নিজেই হালনাগাদ হবে; আগে ডাউনলোড করা থাকলে আবার ডাউনলোড করুন যাতে সেই কপির কিউআর কোডে নতুন অবস্থা থাকে।",
  },
  {
    q: "লঞ্চ কোম্পানি কি এই প্ল্যাটফর্মে যোগ দিতে পারে?",
    a: "হ্যাঁ — নিবন্ধন চেপে 'লঞ্চ কোম্পানি' বেছে ইমেইল ও পাসওয়ার্ড দিয়ে কোম্পানি অ্যাকাউন্ট খুলুন, কিন্তু কোম্পানি সরাসরি কিছু প্রকাশ করতে পারে না। আগে সুপার অ্যাডমিনকে নিবন্ধন অনুমোদন দিতে হয়; তারপরই কোম্পানি লঞ্চ যোগ করতে পারে, আর প্রতিটি লঞ্চ সুপার অ্যাডমিন যাচাই না করা পর্যন্ত 'যাচাই বাকি' অবস্থায় থাকে। কোম্পানি প্রতিটি লঞ্চের জন্য নিজের পেমেন্ট নম্বর (বিকাশ/নগদ/রকেট টিকসহ), ব্যাংকের তথ্য ও ক্যাশ অন ডেলিভারির সুযোগও নিজে বসায়।",
  },
  {
    q: "আমার লঞ্চ দেরি করলে বা বাতিল হলে কী হবে?",
    a: "দেরি, সময়সূচির পরিবর্তন ও বাতিলের খবর যাত্রীরা অ্যাপের ভিতরে বিজ্ঞপ্তি হিসেবে পাবেন, আর দেরি করা লঞ্চ সংশোধিত ছাড়ার সময় পর্যন্ত আজকের সময়সূচিতে থাকবে। এখানে লাইভ জিপিএস ট্র্যাকিং নেই — সময় কোম্পানি নিজে প্রকাশ ও হালনাগাদ করে। সাহায্যের জন্য sajid242-15-137@diu.edu.bd-এ ইমেইল করুন (ফুটার ও সাহায্য অংশেও আছে)। টাকা ফেরত কোম্পানির নিয়ম অনুযায়ী মূল পেমেন্ট মাধ্যমেই হবে।",
  },
];

export function haversineKm(a: Port, b: Port): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(s)));
}

