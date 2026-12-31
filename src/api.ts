// Launch Bangladesh data layer — Supabase direct + Row Level Security.
//
// There is no demo catalog: the only launches, schedules and fares that
// exist are the ones verified companies publish (Super Admin approves the
// company first, then verifies each launch). Payment is online to the
// company's own bKash/Nagad/Rocket number or bank account (passenger
// submits the Transaction ID, the owning company approves), or cash on
// delivery at the ghat/launch (company approves after receiving cash).
//
// Every read/write below runs as the signed-in user (or guest) against
// Supabase; supabase/setup.sql enforces the same scoping in the database:
// passengers see only their own tickets, companies only their own
// launches/tickets/reviews (passenger mobile numbers never reach a
// company), and the Super Admin sees everything. Double-booking of a seat,
// sofa, cabin room or Transaction ID is prevented by unique indexes, and
// ticket QR verification / seat availability / public reviews go through
// security-definer RPCs that return no personal data.
import {
  allCabinRooms, categoriesFromInventory, emptyPayment, normalizeInventory,
  parseRoomRanges, seatLabelsFor, sofaLabelsFor,
  type Inventory, type LaunchPayment, type LaunchStop, type PhotoKind,
} from "./data";
import { ADMIN_EMAIL, db, restoreUser, type AuthUser } from "./supabase";

export type ApiResponse<T, K extends keyof T> =
  T[K] extends (...args: never[]) => Promise<infer R> ? R : never;

type Row = Record<string, unknown>;
const s = (v: unknown): string => (typeof v === "string" ? v : v == null ? "" : String(v));
const n = (v: unknown): number => (typeof v === "number" ? v : Number(v ?? 0) || 0);

function fail(error: { message?: string } | null, fallback: string): never {
  throw new Error(error?.message || fallback);
}

async function caller(): Promise<AuthUser | null> {
  return restoreUser();
}
async function requireCaller(): Promise<AuthUser> {
  const user = await caller();
  if (!user) throw new Error("Please log in to continue.");
  return user;
}
async function requireAdmin(): Promise<AuthUser> {
  const user = await requireCaller();
  if (user.role !== "admin") {
    throw new Error("This action is restricted to the Super Admin.");
  }
  return user;
}

/** Approved company identity, or throw the pending-approval message. */
async function requireApprovedCompany(): Promise<{ user: AuthUser; companyName: string; ownerEmail: string }> {
  const user = await requireCaller();
  if (user.role === "company" && user.companyStatus === "approved") {
    return { user, companyName: user.companyName, ownerEmail: user.email };
  }
  // Fallback: an approved platform application under the same email.
  const { data } = await db()
    .from("lb_company_applications")
    .select("company_name, contact_email, status")
    .eq("status", "approved");
  const byEmail = (data ?? []).find(
    (a) => s(a.contact_email).trim().toLowerCase() === user.email,
  );
  if (byEmail && user.role !== "passenger") {
    return { user, companyName: s(byEmail.company_name), ownerEmail: user.email };
  }
  if (user.role === "admin") {
    const approved = (data ?? [])[0];
    if (approved) {
      return {
        user,
        companyName: s(approved.company_name),
        ownerEmail: s(approved.contact_email),
      };
    }
  }
  throw new Error(
    "Your company registration is still pending Super Admin approval. You can add or publish launches, schedules and fares only after approval.",
  );
}

function ownsLaunch(
  launch: { owner_email?: unknown; company_name?: unknown },
  approved: { companyName: string; ownerEmail: string },
): boolean {
  const owner = s(launch.owner_email);
  if (owner && approved.ownerEmail) {
    return owner.toLowerCase() === approved.ownerEmail.toLowerCase();
  }
  return !!s(launch.company_name) && s(launch.company_name) === approved.companyName;
}

async function audit(actor: string, action: string, target: string, detail = "") {
  try {
    await db().from("lb_audit_logs").insert({ actor, action, target, detail });
  } catch { /* audit is best-effort */ }
}

/** Notifications are stored in English and Bangla (interface is one language). */
async function notify(
  kind: string, title: string, body: string,
  titleBn = "", bodyBn = "", targets: string[] = [""],
) {
  const unique = [...new Set(targets.map((t) => t.trim().toLowerCase()))];
  try {
    await db().from("lb_notifications").insert(
      unique.map((user_email) => ({
        kind, title, body,
        title_bn: titleBn || title, body_bn: bodyBn || body, user_email,
      })),
    );
  } catch { /* notification is best-effort */ }
}

function code(prefix: string) {
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `${prefix}-${rand}`;
}

// ---- shapes returned to the UI (same as the original server actions) ----

export interface BookingOut {
  id: number; ref: string; launchId: string; launchName: string;
  companyName: string; fromPort: string; toPort: string;
  journeyDate: string; departureTime: string; cabinCategory: string;
  passengers: number; passengerName: string; passengerPhone: string;
  fareBdt: number; paymentMethod: string; paymentDestination: string;
  paymentStatus: string;
  transactionId: string | null; senderNumber: string | null;
  status: string; ticketCode: string; createdAt: string;
  verifiedBy: string | null; companyLaunchId: number | null;
  seatLabels: string; cabinRoom: string | null;
  launchContactMobile: string; launchContactEmail: string;
}

function bookingOut(r: Row): BookingOut {
  return {
    id: n(r.id), ref: s(r.ref), launchId: s(r.launch_id),
    launchName: s(r.launch_name), companyName: s(r.company_name),
    fromPort: s(r.from_port), toPort: s(r.to_port),
    journeyDate: s(r.journey_date), departureTime: s(r.departure_time),
    cabinCategory: s(r.cabin_category), passengers: n(r.passengers),
    passengerName: s(r.passenger_name), passengerPhone: s(r.passenger_phone),
    fareBdt: n(r.fare_bdt), paymentMethod: s(r.payment_method),
    paymentDestination: s(r.payment_destination),
    paymentStatus: s(r.payment_status),
    transactionId: (r.transaction_id as string | null) ?? null,
    senderNumber: (r.sender_number as string | null) ?? null,
    status: s(r.status), ticketCode: s(r.ticket_code),
    createdAt: s(r.created_at),
    verifiedBy: (r.verified_by as string | null) ?? null,
    companyLaunchId: r.company_launch_id == null ? null : n(r.company_launch_id),
    seatLabels: s(r.seat_labels),
    cabinRoom: (r.cabin_room as string | null) ?? null,
    launchContactMobile: s(r.launch_contact_mobile),
    launchContactEmail: s(r.launch_contact_email),
  };
}

export interface CompanyLaunchOut {
  id: number; companyName: string; ownerEmail: string; name: string;
  routeFrom: string; routeTo: string;
  departureTime: string; arriveTime: string;
  journeyDate: string | null; routeBoard: string;
  stops: LaunchStop[];
  deckFare: number; acCabinFare: number; nonAcCabinFare: number;
  description: string; capacity: number; status: string;
  contactMobile: string; contactEmail: string;
  payment: LaunchPayment;
  featuredRank: number | null;
  delayedDepartureTime: string | null; delayNote: string;
  inventory: Inventory;
  facilities: string[];
  photos: Record<PhotoKind, string | null>;
}

function parsePayment(v: unknown): LaunchPayment {
  const base = emptyPayment();
  if (!v || typeof v !== "object") return base;
  const p = v as Partial<LaunchPayment>;
  return {
    numbers: Array.isArray(p.numbers) ? p.numbers : [],
    bank: { ...base.bank, ...(p.bank ?? {}) },
    cashOnDelivery: p.cashOnDelivery !== false,
  };
}
function normalizePayment(pay: LaunchPayment): LaunchPayment {
  const byNumber = new Map<string, LaunchPayment["numbers"][number]>();
  for (const num of pay.numbers) {
    if (!num.bkash && !num.nagad && !num.rocket) continue;
    const prev = byNumber.get(num.number);
    if (prev) {
      prev.bkash = prev.bkash || num.bkash;
      prev.nagad = prev.nagad || num.nagad;
      prev.rocket = prev.rocket || num.rocket;
    } else {
      byNumber.set(num.number, { ...num });
    }
  }
  return { ...pay, numbers: [...byNumber.values()] };
}
const hasBank = (pay: LaunchPayment) =>
  !!(pay.bank.bankName.trim() && pay.bank.accountNumber.trim());
const hasOnline = (pay: LaunchPayment) => pay.numbers.length > 0 || hasBank(pay);

function checkPayment(payIn: LaunchPayment) {
  for (const num of payIn.numbers) {
    if (!/^01[3-9]\d{8}$/.test(num.number.trim())) {
      throw new Error("Enter each payment mobile number as 11 digits starting with 01.");
    }
    if (!num.bkash && !num.nagad && !num.rocket) {
      throw new Error(`Tick at least one of bKash / Nagad / Rocket for payment number ${num.number}, or remove that number.`);
    }
  }
  const pay = normalizePayment(payIn);
  const bankTouched = [pay.bank.bankName, pay.bank.accountName,
    pay.bank.accountNumber, pay.bank.branch].some((x) => x.trim());
  if (bankTouched && !(pay.bank.bankName.trim() && pay.bank.accountName.trim()
    && pay.bank.accountNumber.trim())) {
    throw new Error("For bank payment, give the bank name, account name and account number (branch is optional) — or clear the bank fields.");
  }
  if (!hasOnline(pay) && !pay.cashOnDelivery) {
    throw new Error("Give passengers a way to pay: add a payment mobile number (tick bKash / Nagad / Rocket) or bank details, or keep cash on delivery on.");
  }
}

function launchOut(r: Row, mineOrAdmin: boolean): CompanyLaunchOut {
  const photos = (r.photos && typeof r.photos === "object" ? r.photos : {}) as Record<string, string>;
  return {
    id: n(r.id), companyName: s(r.company_name),
    ownerEmail: mineOrAdmin ? s(r.owner_email) : "",
    name: s(r.name),
    routeFrom: s(r.route_from), routeTo: s(r.route_to),
    departureTime: s(r.departure_time), arriveTime: s(r.arrive_time),
    journeyDate: (r.journey_date as string | null) ?? null,
    routeBoard: s(r.route_board),
    stops: Array.isArray(r.stops) ? (r.stops as LaunchStop[]) : [],
    deckFare: n(r.deck_fare), acCabinFare: n(r.ac_cabin_fare),
    nonAcCabinFare: n(r.non_ac_cabin_fare),
    description: s(r.description), capacity: n(r.capacity),
    status: s(r.status),
    // Launch contact is revealed on the ticket after booking; only the
    // owning company / Super Admin sees it in listings.
    contactMobile: mineOrAdmin ? s(r.contact_mobile) : "",
    contactEmail: mineOrAdmin ? s(r.contact_email) : "",
    // Payment numbers/bank details are public by design: passengers pay
    // to exactly these at checkout.
    payment: parsePayment(r.payment),
    featuredRank: r.featured_rank == null ? null : n(r.featured_rank),
    delayedDepartureTime: (r.delayed_departure_time as string | null) ?? null,
    delayNote: s(r.delay_note),
    inventory: normalizeInventory(r.inventory as Partial<Inventory> | undefined),
    facilities: Array.isArray(r.facilities) ? (r.facilities as string[]) : [],
    photos: {
      main: photos.main ?? null, single: photos.single ?? null,
      double: photos.double ?? null, family: photos.family ?? null,
      vip: photos.vip ?? null,
    },
  };
}

const normPort = (x: string) => x.trim().toLowerCase();
function sameTerminal(a: string, b: string): boolean {
  const x = normPort(a), y = normPort(b);
  if (!x || !y) return false;
  return x === y || x.includes(y) || y.includes(x);
}
interface RoutePoint { name: string; time: string }
function routeSequence(from: string, stops: LaunchStop[], to: string, depart: string, arrive: string): RoutePoint[] {
  return [
    { name: from, time: depart },
    ...stops.map((x) => ({ name: x.name, time: x.time })),
    { name: to, time: arrive },
  ];
}
function resolveSegment(
  seq: RoutePoint[], fromPort: string, toPort: string,
): { fromPort: string; toPort: string; departureTime: string } {
  const fromIdx = seq.findIndex((pt) => sameTerminal(pt.name, fromPort));
  const toIdx = seq.findIndex((pt) => sameTerminal(pt.name, toPort));
  if (fromIdx === -1 || toIdx === -1 || fromIdx >= toIdx) {
    throw new Error(
      `This launch sails ${seq.map((pt) => pt.name).join(" → ")}. Choose a boarding ghat before your destination ghat.`,
    );
  }
  const from = seq[fromIdx] as RoutePoint;
  const to = seq[toIdx] as RoutePoint;
  return { fromPort: from.name, toPort: to.name, departureTime: from.time };
}

export interface CompanyLaunchFields {
  name: string; routeFrom: string; routeTo: string;
  departureTime: string; arriveTime: string;
  journeyDate: string | null; routeBoard: string;
  stops: LaunchStop[];
  deckFare: number; acCabinFare: number; nonAcCabinFare: number;
  description: string; contactMobile: string; contactEmail: string;
  capacity: number; payment: LaunchPayment;
  inventory: Inventory; facilities: string[];
}

function checkCompanyLaunch(args: CompanyLaunchFields) {
  checkPayment(args.payment);
  if (!/^01[3-9]\d{8}$/.test(args.contactMobile.trim())) {
    throw new Error("Enter the launch contact mobile number (11 digits, starting 01).");
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(args.contactEmail.trim())) {
    throw new Error("Enter the launch contact email address.");
  }
  if (args.routeFrom.trim().toLowerCase() === args.routeTo.trim().toLowerCase()) {
    throw new Error("Departure terminal and destination must differ.");
  }
  const stops = (args.stops ?? []).filter((x) => x.name.trim());
  if (stops.length > 9) {
    throw new Error("A launch can list at most 9 intermediate ghats.");
  }
  const seen = new Set<string>();
  for (const stop of stops) {
    const key = normPort(stop.name);
    if (seen.has(key)) {
      throw new Error(`Intermediate ghat "${stop.name}" is listed more than once.`);
    }
    seen.add(key);
    if (sameTerminal(stop.name, args.routeFrom) || sameTerminal(stop.name, args.routeTo)) {
      throw new Error(`"${stop.name}" is already the departure or destination terminal — intermediate ghats are the stops in between.`);
    }
  }
  const cats = categoriesFromInventory(args.inventory, args.deckFare);
  const legacyFare = args.acCabinFare + args.nonAcCabinFare + args.deckFare > 0;
  if (cats.length === 0 && !legacyFare) {
    throw new Error("Add at least one sellable category with a fare — deck tickets, bus seats, or a cabin (room numbers + fare) — so passengers can book.");
  }
  const rooms = allCabinRooms(args.inventory);
  const dupe = rooms.find((r, i) => rooms.indexOf(r) !== i);
  if (dupe) {
    throw new Error(`Room ${dupe} is listed more than once (AC/Non-AC or washroom/balcony sections). Put each room in only one section.`);
  }
}

/** Legacy AC/Non-AC fare columns kept in sync from the inventory. */
function legacyFares(inv: Inventory, deckFare: number) {
  const cats = categoriesFromInventory(inv, deckFare).filter((c) => c.kind === "cabin");
  return {
    deck_fare: deckFare,
    ac_cabin_fare: cats.find((c) => c.ac)?.fareBdt ?? 0,
    non_ac_cabin_fare: cats.find((c) => !c.ac)?.fareBdt ?? 0,
  };
}

function launchRowValues(args: CompanyLaunchFields) {
  return {
    name: args.name.trim(),
    route_from: args.routeFrom.trim(),
    route_to: args.routeTo.trim(),
    departure_time: args.departureTime,
    arrive_time: args.arriveTime ?? "",
    journey_date: args.journeyDate ?? null,
    route_board: args.routeBoard ?? "",
    stops: (args.stops ?? []).filter((x) => x.name.trim()),
    ...legacyFares(args.inventory, args.deckFare),
    description: args.description ?? "",
    contact_mobile: args.contactMobile.trim(),
    contact_email: args.contactEmail.trim(),
    capacity: args.capacity,
    payment: normalizePayment(args.payment),
    inventory: args.inventory,
    facilities: args.facilities ?? [],
  };
}

async function getLaunchRow(id: number): Promise<Row | null> {
  const { data, error } = await db()
    .from("lb_company_launches").select("*").eq("id", id).maybeSingle();
  if (error) fail(error, "Launch could not be loaded.");
  return (data as Row | null) ?? null;
}

const PAYMENT_LABEL: Record<string, string> = {
  bkash: "bKash", nagad: "Nagad", rocket: "Rocket",
  bank: "bank transfer", cod: "cash on delivery",
};
const PAYMENT_LABEL_BN: Record<string, string> = {
  bkash: "বিকাশ", nagad: "নগদ", rocket: "রকেট",
  bank: "ব্যাংক ট্রান্সফার", cod: "ক্যাশ অন ডেলিভারি",
};

export const api = {
  /** Scoped state: public verified launches for everyone; the rest is
   *  filtered by Row Level Security to the signed-in account. */
  async getState(_args: { authToken?: string } = {}) {
    const user = await caller();
    const isAdmin = user?.role === "admin";
    const [bookings, favorites, notifications, launches, applications, reviews, auditLogs] =
      await Promise.all([
        db().from("lb_bookings").select("*").order("id", { ascending: false }).limit(200),
        db().from("lb_favorites").select("*").order("id", { ascending: false }),
        db().from("lb_notifications").select("*").order("id", { ascending: false }).limit(100),
        db().from("lb_company_launches").select("*").order("id", { ascending: false }),
        db().from("lb_company_applications").select("*").order("id", { ascending: false }),
        db().rpc("lb_public_reviews"),
        isAdmin
          ? db().from("lb_audit_logs").select("*").order("id", { ascending: false }).limit(150)
          : Promise.resolve({ data: [] as Row[], error: null }),
      ]);
    for (const r of [bookings, favorites, notifications, launches, applications]) {
      if (r.error) fail(r.error, "Data could not be loaded. Please try again.");
    }
    const launchRows = (launches.data ?? []) as Row[];
    const isMine = (l: Row) =>
      user?.role === "company" && s(l.owner_email).toLowerCase() === user.email;
    let profile = {
      name: user?.name || "Guest Passenger", email: user?.email ?? "", phone: "",
      homePort: "Dhaka (Sadarghat)", language: "en",
      notifyBooking: true, notifyDelay: true, notifyPromo: false,
    };
    if (user?.email) {
      const { data: up } = await db()
        .from("lb_user_profiles").select("*").eq("email", user.email).maybeSingle();
      if (up) {
        profile = {
          name: s(up.name) || profile.name, email: user.email, phone: s(up.phone),
          homePort: s(up.home_port) || profile.homePort,
          language: s(up.language) || "en",
          notifyBooking: up.notify_booking !== false,
          notifyDelay: up.notify_delay !== false,
          notifyPromo: up.notify_promo === true,
        };
      }
    }
    return {
      bookings: ((bookings.data ?? []) as Row[]).map(bookingOut),
      favorites: ((favorites.data ?? []) as Row[]).map((f) => ({
        id: n(f.id), routeKey: s(f.route_key),
        fromPort: s(f.from_port), toPort: s(f.to_port),
      })),
      notifications: ((notifications.data ?? []) as Row[])
        .filter((row) => isAdmin
          ? s(row.user_email) === "" || s(row.user_email) === user?.email
          : true)
        .map((row) => ({
          id: n(row.id), kind: s(row.kind), title: s(row.title), body: s(row.body),
          titleBn: s(row.title_bn) || s(row.title),
          bodyBn: s(row.body_bn) || s(row.body),
          isRead: row.is_read === true, createdAt: s(row.created_at),
        })),
      companyLaunches: launchRows.map((l) => launchOut(l, isAdmin || isMine(l))),
      companyApplications: ((applications.data ?? []) as Row[]).map((a) => ({
        id: n(a.id), companyName: s(a.company_name),
        contactEmail: s(a.contact_email), fleetSize: n(a.fleet_size),
        status: s(a.status), createdAt: s(a.created_at),
      })),
      // Public list: reviews only, never complaints or mobile numbers.
      reviews: ((reviews.data ?? []) as Row[]).map((r) => ({
        id: n(r.id), launchName: s(r.launch_name), author: s(r.author),
        rating: n(r.rating), body: s(r.body), createdAt: s(r.created_at),
        kind: s(r.kind) || "review", companyName: s(r.company_name),
      })),
      profile,
      auditLogs: ((auditLogs.data ?? []) as Row[]).map((a) => ({
        id: n(a.id), actor: s(a.actor), action: s(a.action),
        target: s(a.target), detail: s(a.detail), createdAt: s(a.created_at),
      })),
    };
  },

  async createBooking(argsIn: {
    launchId: string; companyLaunchId: number | null;
    launchName: string; companyName: string;
    fromPort: string; toPort: string; journeyDate: string;
    departureTime: string; cabinCategory: string;
    passengers: number; passengerName: string; passengerPhone: string;
    fareBdt: number;
    paymentMethod: "bkash" | "nagad" | "rocket" | "bank" | "cod";
    paymentDestination?: string;
    transactionId?: string; senderNumber?: string;
    seatLabels?: string[]; cabinRoom?: string | null;
    authToken?: string;
  }): Promise<{ booking: BookingOut }> {
    const user = await caller();
    let args = {
      ...argsIn,
      paymentDestination: argsIn.paymentDestination ?? "",
      transactionId: (argsIn.transactionId ?? "").trim().toUpperCase(),
      senderNumber: argsIn.senderNumber ?? "",
      seatLabels: (argsIn.seatLabels ?? []).map((x) => x.trim().toUpperCase()),
      cabinRoom: argsIn.cabinRoom ? argsIn.cabinRoom.trim().toUpperCase() : null,
    };
    if (!args.companyLaunchId) {
      throw new Error("This launch is not available for booking right now. It may be awaiting verification or suspended.");
    }
    const launch = await getLaunchRow(args.companyLaunchId);
    if (!launch || s(launch.status) !== "active") {
      throw new Error("This launch is not available for booking right now. It may be awaiting verification or suspended.");
    }
    const inv = normalizeInventory(launch.inventory as Partial<Inventory> | undefined);
    const hasInv = inv.deckCount > 0 || inv.seatTotal > 0 || inv.sofaTotal > 0
      || allCabinRooms(inv).length > 0;
    const capacity = n(launch.capacity);
    const launchContactMobile = s(launch.contact_mobile);
    const launchContactEmail = s(launch.contact_email);
    const launchOwnerEmail = s(launch.owner_email);
    // Validate the payment route against the company's own setup.
    const pay = parsePayment(launch.payment);
    let paymentDestination = "";
    if (args.paymentMethod === "cod") {
      if (!pay.cashOnDelivery) {
        throw new Error(`${s(launch.company_name)} has not switched on cash on delivery for this launch. Please pay online.`);
      }
      args = { ...args, transactionId: "", senderNumber: "" };
    } else if (args.paymentMethod === "bank") {
      if (!hasBank(pay)) {
        throw new Error(`${s(launch.company_name)} has not given bank payment details for this launch. Choose another payment method.`);
      }
      paymentDestination = pay.bank.accountNumber.trim();
    } else {
      const method = args.paymentMethod;
      const match = pay.numbers.find(
        (num) => num[method] && num.number === args.paymentDestination.trim());
      if (!match) {
        throw new Error(`Pay to the ${PAYMENT_LABEL[method]} number shown at checkout for this launch, then submit the Transaction ID.`);
      }
      paymentDestination = match.number;
    }
    if (args.paymentMethod !== "cod") {
      if (!/^[A-Z0-9]{8,20}$/.test(args.transactionId)) {
        throw new Error("Enter the 8–20 character Transaction ID (TrxID) from your payment confirmation.");
      }
      if (args.paymentMethod !== "bank"
        && !/^01[3-9]\d{8}$/.test(args.senderNumber.trim())) {
        throw new Error("Enter the 11-digit mobile number you paid from.");
      }
    }
    const segment = resolveSegment(
      routeSequence(
        s(launch.route_from),
        Array.isArray(launch.stops) ? (launch.stops as LaunchStop[]) : [],
        s(launch.route_to),
        s(launch.delayed_departure_time) || s(launch.departure_time),
        s(launch.arrive_time),
      ),
      args.fromPort, args.toPort,
    );
    args = {
      ...args,
      launchId: `company-${n(launch.id)}`,
      launchName: s(launch.name),
      companyName: s(launch.company_name),
      fromPort: segment.fromPort,
      toPort: segment.toPort,
      departureTime: segment.departureTime
        || s(launch.delayed_departure_time) || s(launch.departure_time),
      journeyDate: s(launch.journey_date) || args.journeyDate,
    };
    // Availability (sold seats/rooms/deck) — no personal data.
    const { data: availRows, error: availError } = await db().rpc("lb_availability", {
      p_launch_id: args.launchId, p_journey_date: args.journeyDate,
    });
    if (availError) fail(availError, "Availability could not be checked. Please try again.");
    const avail = ((availRows ?? []) as Row[])[0] ?? {};
    const soldSeats = new Set((avail.sold_seats as string[] | undefined) ?? []);
    const soldRooms = new Set(
      (((avail.sold_rooms as Row[] | undefined) ?? [])).map((r) => s(r.room)),
    );
    const deckSold = n(avail.deck_sold);
    const bookedPax = n(avail.booked_passengers);
    if (!hasInv) {
      const fareByCategory: Record<string, number> = {
        "Deck Seat": n(launch.deck_fare), "Deck Ticket": n(launch.deck_fare),
        "AC Cabin": n(launch.ac_cabin_fare), "Non-AC Cabin": n(launch.non_ac_cabin_fare),
      };
      const unitFare = fareByCategory[args.cabinCategory] ?? 0;
      if (unitFare <= 0) {
        throw new Error(`${args.cabinCategory} is not offered on ${s(launch.name)}. Choose another category.`);
      }
      args = { ...args, fareBdt: unitFare * args.passengers, seatLabels: [], cabinRoom: null };
    } else {
      const cat = categoriesFromInventory(inv, n(launch.deck_fare))
        .find((c) => c.category === args.cabinCategory);
      if (!cat) {
        throw new Error(`${args.cabinCategory} is not offered on ${args.launchName}. Choose another category.`);
      }
      if (capacity > 0 && bookedPax + args.passengers > capacity) {
        throw new Error(`Only ${Math.max(0, capacity - bookedPax)} passenger place(s) left on ${args.launchName} for ${args.journeyDate} (capacity ${capacity}).`);
      }
      if (cat.kind === "seat" || cat.kind === "sofa") {
        const valid = new Set(cat.kind === "sofa"
          ? sofaLabelsFor(inv.sofaTotal)
          : seatLabelsFor(inv.seatTotal, inv.seatsPerRow));
        const chosen = [...new Set(args.seatLabels)];
        if (chosen.length !== args.passengers) {
          throw new Error(cat.kind === "sofa"
            ? `Select exactly ${args.passengers} sofa(s) in the sofa zone (e.g. S1, S2).`
            : `Select exactly ${args.passengers} seat(s) on the seat map (e.g. B5, C5).`);
        }
        const bad = chosen.find((x) => !valid.has(x));
        if (bad) throw new Error(`${cat.kind === "sofa" ? "Sofa" : "Seat"} ${bad} does not exist on ${args.launchName}.`);
        const taken = chosen.find((x) => soldSeats.has(x));
        if (taken) throw new Error(`${cat.kind === "sofa" ? "Sofa" : "Seat"} ${taken} was just booked by another passenger. Please choose another ${cat.kind === "sofa" ? "sofa" : "seat"}.`);
        args = { ...args, seatLabels: chosen, cabinRoom: null, fareBdt: cat.fareBdt * args.passengers };
      } else if (cat.kind === "cabin") {
        const rooms = cat.rooms ?? [];
        if (!args.cabinRoom || !rooms.includes(args.cabinRoom)) {
          throw new Error(`Select a specific ${cat.category} room (${rooms.join(", ")}).`);
        }
        if (args.passengers > cat.sleeps) {
          throw new Error(`${cat.category} sleeps ${cat.sleeps}. Reduce passengers or choose a larger cabin.`);
        }
        if (soldRooms.has(args.cabinRoom)) {
          throw new Error(`Room ${args.cabinRoom} (${cat.category}) was just booked by another passenger. Please choose another room.`);
        }
        args = { ...args, seatLabels: [], fareBdt: cat.fareBdt };
      } else {
        if (deckSold + args.passengers > inv.deckCount) {
          throw new Error(`Only ${Math.max(0, inv.deckCount - deckSold)} deck ticket(s) left on ${args.launchName} for ${args.journeyDate}.`);
        }
        args = { ...args, seatLabels: [], cabinRoom: null, fareBdt: cat.fareBdt * args.passengers };
      }
    }
    const ref = code("LB");
    const ticketCode = code("TKT");
    const { data: row, error } = await db()
      .from("lb_bookings")
      .insert({
        ref, ticket_code: ticketCode,
        launch_id: args.launchId, company_launch_id: args.companyLaunchId,
        launch_name: args.launchName, company_name: args.companyName,
        from_port: args.fromPort, to_port: args.toPort,
        journey_date: args.journeyDate, departure_time: args.departureTime,
        cabin_category: args.cabinCategory, passengers: args.passengers,
        passenger_name: args.passengerName.trim(),
        passenger_email: user?.email ?? "",
        passenger_phone: args.passengerPhone.trim(),
        fare_bdt: args.fareBdt, payment_method: args.paymentMethod,
        payment_destination: paymentDestination,
        transaction_id: args.transactionId || null,
        sender_number: args.senderNumber.trim() || null,
        payment_status: "pending_verification", status: "confirmed",
        seat_labels: args.seatLabels.join(","),
        cabin_room: args.cabinRoom,
        launch_contact_mobile: launchContactMobile,
        launch_contact_email: launchContactEmail,
      })
      .select("*")
      .single();
    if (error || !row) {
      // Unique indexes are the last line against double-booking.
      const msg = error?.message ?? "";
      if (/transaction_id/.test(msg)) {
        throw new Error("This Transaction ID has already been used for another ticket. Check the TrxID in your payment confirmation and try again.");
      }
      if (/cabin_room|seat/.test(msg)) {
        throw new Error("That seat/room was just booked by another passenger. Please choose another.");
      }
      if (/duplicate|unique/.test(msg)) {
        throw new Error("A confirmed booking already exists for this launch, date, cabin and phone number. Cancel it first or use a different cabin.");
      }
      fail(error, "Booking could not be created.");
    }
    const cod = args.paymentMethod === "cod";
    await notify(
      "booking",
      cod ? "Ticket issued — pay cash at the ghat" : "Ticket issued — payment pending verification",
      cod
        ? `${args.launchName} · ${args.fromPort} → ${args.toPort} on ${args.journeyDate}. Reference ${ref}. Pay ${args.fareBdt} BDT in cash at the ghat/launch before boarding; ${args.companyName} will approve the ticket after receiving the cash (the Super Admin oversees it). Until then it stays Pending.`
        : `${args.launchName} · ${args.fromPort} → ${args.toPort} on ${args.journeyDate}. Reference ${ref}. Your ticket was sent to ${args.companyName} for approval (the Super Admin oversees it) to verify your ${PAYMENT_LABEL[args.paymentMethod]} TrxID ${args.transactionId}. Keep your payment confirmation until it is verified.`,
      cod ? "টিকিট তৈরি হয়েছে — ঘাটে নগদ টাকা দিন" : "টিকিট তৈরি হয়েছে — পেমেন্ট যাচাই বাকি",
      cod
        ? `${args.launchName} · ${args.fromPort} → ${args.toPort}, তারিখ ${args.journeyDate}। রেফারেন্স ${ref}। ওঠার আগে ঘাটে/লঞ্চে নগদ ${args.fareBdt} টাকা দিন; টাকা পেলে ${args.companyName} টিকিটটি অনুমোদন করবে (সুপার অ্যাডমিন তদারকি করেন)। ততক্ষণ টিকিটটি অপেক্ষমাণ থাকবে।`
        : `${args.launchName} · ${args.fromPort} → ${args.toPort}, তারিখ ${args.journeyDate}। রেফারেন্স ${ref}। আপনার টিকিট অনুমোদনের জন্য ${args.companyName}-এর কাছে পাঠানো হয়েছে (সুপার অ্যাডমিন তদারকি করেন) — তারা আপনার ${PAYMENT_LABEL_BN[args.paymentMethod]} ট্রানজেকশন আইডি ${args.transactionId} যাচাই করবে। যাচাই না হওয়া পর্যন্ত পেমেন্টের প্রমাণটি রেখে দিন।`,
      [user?.email ?? "", launchOwnerEmail, ""],
    );
    await audit(args.passengerName, "booking.create", ref,
      `${args.launchName} ${args.fromPort}→${args.toPort} ${args.journeyDate} ${args.cabinCategory}${args.seatLabels.length ? ` seats ${args.seatLabels.join(",")}` : ""}${args.cabinRoom ? ` room ${args.cabinRoom}` : ""} ${args.paymentMethod}${args.transactionId ? ` TrxID ${args.transactionId}` : " (pay cash at ghat)"}`);
    return { booking: bookingOut(row as Row) };
  },

  async cancelBooking(args: { id: number; authToken?: string }) {
    await requireCaller();
    const { data: row } = await db()
      .from("lb_bookings").select("*").eq("id", args.id).maybeSingle();
    if (!row) throw new Error("Booking not found.");
    const { error } = await db()
      .from("lb_bookings")
      .update({ status: "cancelled", payment_status: "refunded" })
      .eq("id", args.id);
    if (error) fail(error, "This booking belongs to another account.");
    await notify("booking", "Booking cancelled",
      `${s(row.launch_name)} on ${s(row.journey_date)} (ref ${s(row.ref)}) was cancelled. Any refund follows the operator's policy through the original payment channel.`,
      "বুকিং বাতিল হয়েছে",
      `${s(row.launch_name)}, তারিখ ${s(row.journey_date)} (রেফারেন্স ${s(row.ref)}) বাতিল হয়েছে। ফেরত পেলে তা কোম্পানির নিয়ম অনুযায়ী মূল পেমেন্ট মাধ্যমেই যাবে।`,
      [s(row.passenger_email), ""]);
    await audit(s(row.passenger_name), "booking.cancel", s(row.ref));
    return { ok: true };
  },

  async verifyBookingPayment(args: {
    id: number; decision: "verified" | "rejected";
    actor?: "super_admin" | "company"; authToken?: string;
  }) {
    const user = await requireCaller();
    const actor = user.role === "admin" ? "super_admin" as const
      : user.role === "company" ? "company" as const : null;
    if (!actor) throw new Error("Please log in with a company or Super Admin account to decide tickets.");
    const { data: row } = await db()
      .from("lb_bookings").select("*").eq("id", args.id).maybeSingle();
    if (!row) throw new Error("Booking not found.");
    if (actor === "company") {
      const approved = await requireApprovedCompany();
      const launch = row.company_launch_id == null
        ? null : await getLaunchRow(n(row.company_launch_id));
      if (!launch || !ownsLaunch(launch, approved)) {
        throw new Error("This ticket belongs to another company — only that company or the Super Admin can verify it.");
      }
    }
    if (s(row.payment_status) !== "pending_verification" || s(row.status) === "cancelled") {
      throw new Error(
        `This ticket was already decided (${s(row.payment_status).replace(/_/g, " ")}${row.verified_by ? ` by ${row.verified_by === "company" ? "the company" : "the Super Admin"}` : ""}).`,
      );
    }
    const { error } = await db()
      .from("lb_bookings")
      .update(args.decision === "verified"
        ? { payment_status: "verified", verified_by: actor }
        : { payment_status: "rejected", status: "cancelled", verified_by: actor })
      .eq("id", args.id);
    if (error) fail(error, "Could not update the ticket.");
    const method = s(row.payment_method) in PAYMENT_LABEL ? s(row.payment_method) : "bkash";
    const cod = method === "cod";
    const decidedBy = actor === "company" ? s(row.company_name) : "the Super Admin";
    await notify("booking",
      args.decision === "verified" ? "Payment verified" : "Payment could not be verified",
      args.decision === "verified"
        ? cod
          ? `Your cash payment for ${s(row.launch_name)} on ${s(row.journey_date)} was received and approved by ${decidedBy}. Ticket ${s(row.ref)} is ready for boarding — open My Tickets and download it again so the QR code shows "Verified".`
          : `Your ${PAYMENT_LABEL[method]} payment (TrxID ${s(row.transaction_id) || "—"}) for ${s(row.launch_name)} on ${s(row.journey_date)} was approved by ${decidedBy}. Ticket ${s(row.ref)} is ready for boarding — open My Tickets and download it again so the QR code shows "Verified".`
        : cod
          ? `${decidedBy} did not receive the cash for ticket ${s(row.ref)}, so the ticket was cancelled. Email support at ${ADMIN_EMAIL} if this is a mistake.`
          : `${decidedBy} could not match TrxID ${s(row.transaction_id) || "—"} for ticket ${s(row.ref)}, so the ticket was cancelled. Email support at ${ADMIN_EMAIL} with your payment confirmation.`,
      args.decision === "verified" ? "পেমেন্ট যাচাই সম্পন্ন" : "পেমেন্ট যাচাই করা যায়নি",
      args.decision === "verified"
        ? cod
          ? `${s(row.launch_name)}, তারিখ ${s(row.journey_date)}-এর জন্য আপনার নগদ টাকা পেয়ে ${decidedBy} অনুমোদন করেছে। টিকিট ${s(row.ref)} ওঠার জন্য প্রস্তুত — "আমার টিকিট" থেকে আবার ডাউনলোড করুন, তাহলে কিউআর কোডে "Verified" দেখাবে।`
          : `${s(row.launch_name)}, তারিখ ${s(row.journey_date)}-এর জন্য আপনার ${PAYMENT_LABEL_BN[method]} পেমেন্ট (ট্রানজেকশন আইডি ${s(row.transaction_id) || "—"}) ${decidedBy} অনুমোদন করেছে। টিকিট ${s(row.ref)} ওঠার জন্য প্রস্তুত — "আমার টিকিট" থেকে আবার ডাউনলোড করুন, তাহলে কিউআর কোডে "Verified" দেখাবে।`
        : cod
          ? `${decidedBy} টিকিট ${s(row.ref)}-এর নগদ টাকা পায়নি, তাই টিকিটটি বাতিল হয়েছে। ভুল হয়ে থাকলে ${ADMIN_EMAIL}-এ ইমেইল করুন।`
          : `${decidedBy} টিকিট ${s(row.ref)}-এর ট্রানজেকশন আইডি ${s(row.transaction_id) || "—"} মেলাতে পারেনি, তাই টিকিটটি বাতিল হয়েছে। পেমেন্টের প্রমাণসহ ${ADMIN_EMAIL}-এ ইমেইল করুন।`,
      [s(row.passenger_email), ""]);
    await audit(actor, "booking.payment_verify", s(row.ref),
      `${args.decision} ${s(row.payment_method)}${row.transaction_id ? ` TrxID ${s(row.transaction_id)}` : ""} (${s(row.launch_name)} · ${s(row.company_name)})`);
    return { ok: true };
  },

  /** QR / manual ticket check: ONLY the status word, no passenger data. */
  async verifyTicket(args: { ref: string; ticketCode: string }) {
    const { data, error } = await db().rpc("lb_verify_ticket", {
      p_ref: args.ref.trim().toUpperCase(),
      p_ticket_code: args.ticketCode.trim().toUpperCase(),
    });
    if (error) fail(error, "Verification failed. Please try again.");
    const status = typeof data === "string" && data ? data : null;
    return {
      found: status !== null,
      status: status as "Verified" | "Pending" | "Rejected" | "Cancelled" | null,
    };
  },

  async toggleFavorite(args: {
    routeKey: string; fromPort: string; toPort: string; authToken?: string;
  }) {
    const user = await requireCaller();
    const { data: rows } = await db()
      .from("lb_favorites").select("*")
      .eq("route_key", args.routeKey).eq("user_email", user.email);
    const existing = ((rows ?? []) as Row[])[0];
    if (existing) {
      const { error } = await db()
        .from("lb_favorites").delete().eq("id", n(existing.id));
      if (error) fail(error, "Could not update favorites.");
      return { favorited: false };
    }
    const { error } = await db().from("lb_favorites").insert({
      route_key: args.routeKey, from_port: args.fromPort,
      to_port: args.toPort, user_email: user.email,
    });
    if (error) fail(error, "Could not update favorites.");
    return { favorited: true };
  },

  async markNotificationsRead(args: { id?: number; authToken?: string } = {}) {
    const user = await requireCaller();
    let query = db().from("lb_notifications").update({ is_read: true });
    if (args.id) query = query.eq("id", args.id);
    else if (user.role !== "admin") query = query.eq("user_email", user.email);
    else query = query.in("user_email", ["", user.email]);
    const { error } = await query;
    if (error) fail(error, "Could not mark notifications as read.");
    return { ok: true };
  },

  async addCompanyLaunch(args: CompanyLaunchFields & { authToken?: string }) {
    const approved = await requireApprovedCompany();
    checkCompanyLaunch(args);
    const { data: row, error } = await db()
      .from("lb_company_launches")
      .insert({
        ...launchRowValues(args),
        owner_email: approved.ownerEmail,
        company_name: approved.companyName,
        status: "pending_verification",
        photos: {},
      })
      .select("id")
      .single();
    if (error || !row) fail(error, "Launch could not be registered.");
    await audit("company", "launch.register", args.name,
      `${args.routeFrom}→${args.routeTo} ${args.departureTime} · ${approved.companyName}`);
    await notify("approval", "New launch pending verification",
      `${args.name} (${args.routeFrom} → ${args.routeTo}) was submitted by ${approved.companyName} and is waiting for Super Admin verification before it can sell tickets.`,
      "নতুন লঞ্চ যাচাইয়ের অপেক্ষায়",
      `${args.name} (${args.routeFrom} → ${args.routeTo}) ${approved.companyName} জমা দিয়েছে — টিকিট বিক্রির আগে সুপার অ্যাডমিনের যাচাই বাকি।`,
      ["", approved.ownerEmail]);
    return { id: n(row.id) };
  },

  async updateCompanyLaunch(args: CompanyLaunchFields & { id: number; authToken?: string }) {
    const approved = await requireApprovedCompany();
    checkCompanyLaunch(args);
    const row = await getLaunchRow(args.id);
    if (!row) throw new Error("Launch not found.");
    if (!ownsLaunch(row, approved)) {
      throw new Error("This launch belongs to another company.");
    }
    const { error } = await db()
      .from("lb_company_launches")
      .update({
        ...launchRowValues(args),
        ...(s(row.departure_time) !== args.departureTime
          ? { delayed_departure_time: null, delay_note: "" } : {}),
        company_name: approved.companyName,
        owner_email: s(row.owner_email) || approved.ownerEmail,
      })
      .eq("id", args.id);
    if (error) fail(error, "Launch could not be updated.");
    await audit("company", "launch.update", args.name,
      `${args.routeFrom}→${args.routeTo} ${args.departureTime} · ${approved.companyName}`);
    await notify("approval", "Launch information updated",
      `${approved.companyName} updated ${args.name} (${args.routeFrom} → ${args.routeTo}, departs ${args.departureTime}). Passengers now see the updated information.`,
      "লঞ্চের তথ্য হালনাগাদ হয়েছে",
      `${approved.companyName} ${args.name}-এর তথ্য হালনাগাদ করেছে (${args.routeFrom} → ${args.routeTo}, ছাড়ে ${args.departureTime})। যাত্রীরা এখন হালনাগাদ তথ্যই দেখবে।`);
    return { ok: true };
  },

  async setCompanyLaunchStatus(args: {
    id: number;
    status: "pending_verification" | "active" | "suspended";
    actor: string; authToken?: string;
  }) {
    const user = await requireCaller();
    const row = await getLaunchRow(args.id);
    if (!row) throw new Error("Launch not found.");
    let actor = "super_admin";
    if (user.role !== "admin") {
      const approved = await requireApprovedCompany();
      if (!ownsLaunch(row, approved)) {
        throw new Error("This launch belongs to another company.");
      }
      if (args.status === "active") {
        throw new Error("Only a Super Admin can verify and activate a launch.");
      }
      actor = "company";
    }
    const { error } = await db()
      .from("lb_company_launches").update({ status: args.status }).eq("id", args.id);
    if (error) fail(error, "Launch status could not be updated.");
    await audit(actor, "launch.status", s(row.name), args.status);
    if (actor === "super_admin" && s(row.owner_email)) {
      await notify("approval",
        args.status === "active" ? "Launch verified and live" : "Launch status updated",
        args.status === "active"
          ? `${s(row.name)} (${s(row.route_from)} → ${s(row.route_to)}) was verified by the Super Admin and can now sell tickets.`
          : `${s(row.name)} is now ${args.status.replace(/_/g, " ")}.`,
        args.status === "active" ? "লঞ্চ যাচাই হয়ে চালু হয়েছে" : "লঞ্চের অবস্থা হালনাগাদ হয়েছে",
        args.status === "active"
          ? `${s(row.name)} (${s(row.route_from)} → ${s(row.route_to)}) সুপার অ্যাডমিন যাচাই করেছেন — এখন টিকিট বিক্রি করতে পারবে।`
          : `${s(row.name)}-এর অবস্থা এখন ${args.status}।`,
        [s(row.owner_email)]);
    }
    return { ok: true };
  },

  async submitCompanyApplication(args: {
    companyName: string; contactEmail: string; fleetSize: number;
    authToken?: string;
  }) {
    const user = await requireCaller();
    if (user.role !== "company" && user.role !== "admin") {
      throw new Error("Register a company account first, then submit the company registration.");
    }
    const contactEmail = user.role === "company" ? user.email : args.contactEmail;
    const { data: existingRows } = await db()
      .from("lb_company_applications").select("*")
      .eq("contact_email", contactEmail);
    const existing = (existingRows ?? []) as Row[];
    if (existing.some((a) => s(a.status) === "approved")) {
      throw new Error("A company registration is already approved on this account — no new application is needed.");
    }
    if (existing.some((a) => s(a.status) === "pending")) {
      throw new Error("A company registration is already pending Super Admin approval. Please wait for the decision before applying again.");
    }
    const { data: row, error } = await db()
      .from("lb_company_applications")
      .insert({
        company_name: args.companyName, contact_email: contactEmail,
        fleet_size: args.fleetSize, status: "pending",
      })
      .select("id")
      .single();
    if (error || !row) fail(error, "Application could not be submitted.");
    await audit("company", "company.apply", args.companyName);
    await notify("approval", "Company registration pending approval",
      `${args.companyName} applied to join Launch Bangladesh. The company cannot publish launches, schedules or fares until a Super Admin approves the registration.`,
      "কোম্পানির নিবন্ধন অনুমোদনের অপেক্ষায়",
      `${args.companyName} লঞ্চ বাংলাদেশে যোগ দিতে আবেদন করেছে। সুপার অ্যাডমিন অনুমোদন না দেওয়া পর্যন্ত কোম্পানিটি লঞ্চ, সময়সূচি বা ভাড়া প্রকাশ করতে পারবে না।`,
      ["", contactEmail]);
    return { id: n(row.id) };
  },

  async decideCompanyApplication(args: {
    id: number; status: "approved" | "rejected" | "pending";
    authToken?: string;
  }) {
    await requireAdmin();
    const { data: row } = await db()
      .from("lb_company_applications").select("*").eq("id", args.id).maybeSingle();
    const { error } = await db()
      .from("lb_company_applications").update({ status: args.status }).eq("id", args.id);
    if (error) fail(error, "Could not save the decision.");
    await audit("super_admin", "company.decide",
      row ? s(row.company_name) : `#${args.id}`, args.status);
    if (args.status !== "pending" && row) {
      await notify("approval",
        args.status === "approved" ? "Company registration approved" : "Company registration not approved",
        args.status === "approved"
          ? `${s(row.company_name)} is approved. You can now add launches — each launch still needs Super Admin verification before it sells tickets.`
          : `${s(row.company_name)} was not approved. Please email ${ADMIN_EMAIL} for the reason, then apply again.`,
        args.status === "approved" ? "কোম্পানির নিবন্ধন অনুমোদিত" : "কোম্পানির নিবন্ধন অনুমোদিত হয়নি",
        args.status === "approved"
          ? `${s(row.company_name)} অনুমোদিত হয়েছে। এখন লঞ্চ যোগ করতে পারবেন — টিকিট বিক্রির আগে প্রতিটি লঞ্চের সুপার অ্যাডমিন যাচাই লাগবে।`
          : `${s(row.company_name)} অনুমোদিত হয়নি। কারণ জানতে ${ADMIN_EMAIL}-এ ইমেইল করে আবার আবেদন করুন।`,
        [s(row.contact_email), ""]);
    }
    return { ok: true };
  },

  async decideCompanyProfile(args: {
    email: string; companyName: string;
    status: "approved" | "rejected"; authToken?: string;
  }) {
    await requireAdmin();
    const email = args.email.trim().toLowerCase();
    const { data: apps } = await db()
      .from("lb_company_applications").select("*").eq("contact_email", email);
    const existing = ((apps ?? []) as Row[])[0];
    if (existing) {
      const { error } = await db()
        .from("lb_company_applications")
        .update({ status: args.status, company_name: args.companyName })
        .eq("id", n(existing.id));
      if (error) fail(error, "Could not save the decision.");
    } else {
      const { error } = await db().from("lb_company_applications").insert({
        company_name: args.companyName, contact_email: email,
        fleet_size: 1, status: args.status,
      });
      if (error) fail(error, "Could not save the decision.");
    }
    await audit("super_admin", "company.decide", args.companyName,
      `${args.status} (${email})`);
    await notify("approval",
      args.status === "approved" ? "Company registration approved" : "Company registration not approved",
      args.status === "approved"
        ? `${args.companyName} is approved. You can now add launches — each launch still needs Super Admin verification before it sells tickets.`
        : `${args.companyName} was not approved. Please email ${ADMIN_EMAIL} for the reason.`,
      args.status === "approved" ? "কোম্পানির নিবন্ধন অনুমোদিত" : "কোম্পানির নিবন্ধন অনুমোদিত হয়নি",
      args.status === "approved"
        ? `${args.companyName} অনুমোদিত হয়েছে। এখন লঞ্চ যোগ করতে পারবেন — টিকিট বিক্রির আগে প্রতিটি লঞ্চের সুপার অ্যাডমিন যাচাই লাগবে।`
        : `${args.companyName} অনুমোদিত হয়নি। কারণ জানতে ${ADMIN_EMAIL}-এ ইমেইল করুন।`,
      [email, ""]);
    return { ok: true };
  },

  async updateProfile(args: {
    name: string; email: string; phone: string; homePort: string;
    language: "en" | "bn";
    notifyBooking: boolean; notifyDelay: boolean; notifyPromo: boolean;
    authToken?: string;
  }) {
    const user = await requireCaller();
    const { error } = await db().from("lb_user_profiles").upsert({
      email: user.email, name: args.name, phone: args.phone,
      home_port: args.homePort, language: args.language,
      notify_booking: args.notifyBooking,
      notify_delay: args.notifyDelay,
      notify_promo: args.notifyPromo,
      updated_at: new Date().toISOString(),
    }, { onConflict: "email" });
    if (error) fail(error, "Profile could not be saved.");
    return { ok: true };
  },

  async addReview(args: {
    launchId?: string; companyLaunchId: number | null;
    launchName?: string; author: string; passengerPhone: string;
    kind?: "review" | "complaint"; rating?: number; body: string;
    authToken?: string;
  }) {
    const kind = args.kind ?? "review";
    if (!args.companyLaunchId) {
      throw new Error("Choose a launch from the active launches list first.");
    }
    if (args.author.trim().length < 2) throw new Error("Enter your name.");
    if (!/^01[3-9]\d{8}$/.test(args.passengerPhone.trim())) {
      throw new Error("Enter your 11-digit mobile number so the Admin can contact you if needed.");
    }
    if (kind === "review" && ((args.rating ?? 0) < 1 || (args.rating ?? 0) > 5)) {
      throw new Error("Give the launch a star rating (1–5) for a review.");
    }
    // RPC resolves the launch server-side and stores the mobile privately.
    const { data, error } = await db().rpc("lb_add_review", {
      p_company_launch_id: args.companyLaunchId,
      p_author: args.author.trim(),
      p_passenger_phone: args.passengerPhone.trim(),
      p_kind: kind,
      p_rating: kind === "review" ? (args.rating ?? 0) : 0,
      p_body: args.body.trim(),
    });
    if (error) {
      if (/not currently active/.test(error.message)) {
        throw new Error("That launch is not currently active. Choose a launch from the active list.");
      }
      fail(error, "Your review/complaint could not be saved.");
    }
    const launch = await getLaunchRow(args.companyLaunchId);
    const launchName = launch ? s(launch.name) : (args.launchName ?? "");
    const companyName = launch ? s(launch.company_name) : "";
    await notify(kind,
      kind === "complaint" ? "New passenger complaint" : "New passenger review",
      `${args.author} wrote a ${kind} for ${launchName} (${companyName}). It is visible to the Super Admin (name + mobile) and the owning company (name only).`,
      kind === "complaint" ? "যাত্রীর নতুন অভিযোগ" : "যাত্রীর নতুন রিভিউ",
      `${args.author} ${launchName} (${companyName}) নিয়ে ${kind === "complaint" ? "অভিযোগ" : "রিভিউ"} লিখেছেন। এটি সুপার অ্যাডমিন (নাম ও মোবাইলসহ) এবং ওই লঞ্চের কোম্পানি (শুধু নাম) দেখতে পাবে।`,
      ["", launch ? s(launch.owner_email) : ""]);
    await audit(args.author, `review.${kind}`, launchName, companyName);
    return { id: n(data) };
  },

  async getAdminReviews(_args: { authToken?: string } = {}) {
    await requireAdmin();
    const { data, error } = await db().rpc("lb_admin_reviews");
    if (error) fail(error, "Reviews could not be loaded.");
    return {
      reviews: ((data ?? []) as Row[]).map((r) => ({
        id: n(r.id), launchName: s(r.launch_name), companyName: s(r.company_name),
        author: s(r.author), passengerPhone: s(r.passenger_phone),
        kind: s(r.kind), rating: n(r.rating), body: s(r.body),
        createdAt: s(r.created_at),
      })),
    };
  },

  async getCompanyReviews(_args: { authToken?: string } = {}) {
    await requireApprovedCompany();
    // RPC returns name only — passenger mobile numbers are never included.
    const { data, error } = await db().rpc("lb_company_reviews");
    if (error) fail(error, "Reviews could not be loaded.");
    return {
      reviews: ((data ?? []) as Row[]).map((r) => ({
        id: n(r.id), launchName: s(r.launch_name), author: s(r.author),
        kind: s(r.kind), rating: n(r.rating), body: s(r.body),
        createdAt: s(r.created_at),
      })),
    };
  },

  async setFeaturedRank(args: { id: number; rank: number | null; authToken?: string }) {
    await requireAdmin();
    const row = await getLaunchRow(args.id);
    if (!row) throw new Error("Launch not found.");
    if (args.rank !== null) {
      const { data: launches } = await db()
        .from("lb_company_launches").select("id, featured_rank")
        .eq("featured_rank", args.rank);
      const occupant = ((launches ?? []) as Row[]).find((l) => n(l.id) !== args.id);
      if (occupant) {
        await db().from("lb_company_launches")
          .update({ featured_rank: row.featured_rank ?? null })
          .eq("id", n(occupant.id));
      }
    }
    const { error } = await db()
      .from("lb_company_launches")
      .update({ featured_rank: args.rank }).eq("id", args.id);
    if (error) fail(error, "Featured rank could not be saved.");
    await audit("super_admin", "launch.featured_rank", s(row.name),
      args.rank === null ? "removed from featured" : `rank ${args.rank}`);
    return { ok: true };
  },

  async updateLaunchDelay(args: {
    id: number; delayedDepartureTime: string | null;
    delayNote?: string; authToken?: string;
  }) {
    const approved = await requireApprovedCompany();
    if (args.delayedDepartureTime !== null
      && !/^([01]\d|2[0-3]):[0-5]\d$/.test(args.delayedDepartureTime)) {
      throw new Error("Enter the revised departure time (HH:MM).");
    }
    const row = await getLaunchRow(args.id);
    if (!row) throw new Error("Launch not found.");
    if (!ownsLaunch(row, approved)) {
      throw new Error("This launch belongs to another company.");
    }
    const { error } = await db()
      .from("lb_company_launches")
      .update({
        delayed_departure_time: args.delayedDepartureTime,
        delay_note: args.delayedDepartureTime ? (args.delayNote ?? "") : "",
      })
      .eq("id", args.id);
    if (error) fail(error, "Delay could not be updated.");
    await audit("company", "launch.delay", s(row.name),
      args.delayedDepartureTime
        ? `${s(row.departure_time)} -> ${args.delayedDepartureTime}${args.delayNote ? ` · ${args.delayNote}` : ""}`
        : "delay cleared");
    const { data: ticketRows } = await db()
      .from("lb_bookings").select("passenger_email")
      .eq("company_launch_id", args.id);
    await notify("delay",
      args.delayedDepartureTime ? "Departure delayed" : "Delay cleared",
      args.delayedDepartureTime
        ? `${s(row.name)} (${s(row.route_from)} → ${s(row.route_to)}) will now depart at ${args.delayedDepartureTime} instead of ${s(row.departure_time)}.${args.delayNote ? ` ${args.delayNote}` : ""}`
        : `${s(row.name)} is back to its scheduled departure ${s(row.departure_time)}.`,
      args.delayedDepartureTime ? "ছাড়ার সময় পিছিয়েছে" : "দেরি শেষ — নির্ধারিত সময়েই ছাড়বে",
      args.delayedDepartureTime
        ? `${s(row.name)} (${s(row.route_from)} → ${s(row.route_to)}) এখন ${s(row.departure_time)}-এর বদলে ${args.delayedDepartureTime}-এ ছাড়বে।${args.delayNote ? ` ${args.delayNote}` : ""}`
        : `${s(row.name)} আবার নির্ধারিত সময় ${s(row.departure_time)}-এই ছাড়বে।`,
      ["", s(row.owner_email),
        ...((ticketRows ?? []) as Row[]).map((b) => s(b.passenger_email)).filter(Boolean)]);
    return { ok: true };
  },

  async getAvailability(args: { launchId: string; journeyDate: string }) {
    const { data, error } = await db().rpc("lb_availability", {
      p_launch_id: args.launchId, p_journey_date: args.journeyDate,
    });
    if (error) fail(error, "Availability could not be loaded.");
    const row = ((data ?? []) as Row[])[0] ?? {};
    return {
      soldSeats: (row.sold_seats as string[] | undefined) ?? [],
      soldRooms: (((row.sold_rooms as Row[] | undefined) ?? [])).map((r) => ({
        category: s(r.category), room: s(r.room),
      })),
      deckSold: n(row.deck_sold),
      bookedPassengers: n(row.booked_passengers),
    };
  },

  async uploadLaunchPhoto(args: {
    launchId: number; kind: PhotoKind;
    dataBase64: string; mimeType: string; authToken?: string;
  }) {
    const approved = await requireApprovedCompany();
    const row = await getLaunchRow(args.launchId);
    if (!row) throw new Error("Launch not found.");
    if (!ownsLaunch(row, approved)) {
      throw new Error("This launch belongs to another company.");
    }
    if (!["image/jpeg", "image/png", "image/webp"].includes(args.mimeType)) {
      throw new Error("Please upload a JPG, PNG or WebP photo.");
    }
    const bin = atob(args.dataBase64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    if (bytes.length > 5 * 1024 * 1024) {
      throw new Error("Photo is too large — please upload an image under 5 MB.");
    }
    const ext = args.mimeType === "image/png" ? "png"
      : args.mimeType === "image/webp" ? "webp" : "jpg";
    const path = `${approved.user.id}/${args.launchId}-${args.kind}-${Date.now()}.${ext}`;
    const { error: upError } = await db().storage
      .from("launch-photos")
      .upload(path, bytes, { contentType: args.mimeType, upsert: false });
    if (upError) fail(upError, "Photo could not be uploaded.");
    const { data: pub } = db().storage.from("launch-photos").getPublicUrl(path);
    const photos = (row.photos && typeof row.photos === "object"
      ? { ...(row.photos as Record<string, string>) } : {});
    photos[args.kind] = pub.publicUrl;
    const { error } = await db()
      .from("lb_company_launches").update({ photos }).eq("id", args.launchId);
    if (error) fail(error, "Photo could not be saved.");
    await audit("company", "launch.photo", s(row.name), args.kind);
    return { ok: true };
  },

  async removeLaunchPhoto(args: {
    launchId: number; kind: PhotoKind; authToken?: string;
  }) {
    const approved = await requireApprovedCompany();
    const row = await getLaunchRow(args.launchId);
    if (!row) throw new Error("Launch not found.");
    if (!ownsLaunch(row, approved)) {
      throw new Error("This launch belongs to another company.");
    }
    const photos = (row.photos && typeof row.photos === "object"
      ? { ...(row.photos as Record<string, string>) } : {});
    delete photos[args.kind];
    const { error } = await db()
      .from("lb_company_launches").update({ photos }).eq("id", args.launchId);
    if (error) fail(error, "Photo could not be removed.");
    return { ok: true };
  },

  async deleteCompanyLaunch(args: {
    id: number; actor: "super_admin" | "company"; authToken?: string;
  }) {
    const user = await requireCaller();
    const row = await getLaunchRow(args.id);
    if (!row) throw new Error("Launch not found.");
    let actor = "super_admin";
    if (user.role !== "admin") {
      const approved = await requireApprovedCompany();
      if (!ownsLaunch(row, approved)) {
        throw new Error("This launch belongs to another company — only that company or the Super Admin can delete it.");
      }
      actor = "company";
    }
    const { error } = await db()
      .from("lb_company_launches").delete().eq("id", args.id);
    if (error) fail(error, "Launch could not be deleted.");
    await audit(actor, "launch.delete", s(row.name),
      `${s(row.route_from)}→${s(row.route_to)} · ${s(row.company_name)}`);
    await notify("approval", "Launch post deleted",
      `${s(row.name)} (${s(row.route_from)} → ${s(row.route_to)}) was deleted by ${actor === "company" ? s(row.company_name) : "the Super Admin"} and no longer appears on the platform.`,
      "লঞ্চের পোস্ট মুছে ফেলা হয়েছে",
      `${s(row.name)} (${s(row.route_from)} → ${s(row.route_to)}) ${actor === "company" ? s(row.company_name) : "সুপার অ্যাডমিন"} মুছে ফেলেছে — এটি আর প্ল্যাটফর্মে দেখা যাবে না।`,
      ["", s(row.owner_email)]);
    return { ok: true };
  },

  async deleteReview(args: {
    id: number; actor: "super_admin" | "company"; authToken?: string;
  }) {
    const user = await requireCaller();
    let actor = "super_admin";
    if (user.role !== "admin") {
      await requireApprovedCompany();
      actor = "company";
    }
    // RLS: admin may delete any; a company only its own launches' reviews.
    const { data, error } = await db()
      .from("lb_reviews").delete().eq("id", args.id).select("id, launch_name, kind, author, company_name");
    if (error) fail(error, "Review could not be deleted.");
    const row = ((data ?? []) as Row[])[0];
    if (!row) {
      throw new Error(actor === "company"
        ? "This review is about another company's launch — only that company or the Super Admin can delete it."
        : "Review not found.");
    }
    await audit(actor, "review.delete", s(row.launch_name),
      `${s(row.kind)} by ${s(row.author)} · ${s(row.company_name)}`);
    return { ok: true };
  },
};

export type Api = typeof api;
