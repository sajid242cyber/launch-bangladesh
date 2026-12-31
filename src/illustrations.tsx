// Launch Bangladesh — detailed painterly vector illustration system.
//
// Every scene is hand-drawn SVG modelled on real Bangladeshi river launches
// (Parabat / Surovi class): long white three-deck superstructure with rows
// of arched balcony openings, pillars and railings, passengers visible on
// deck, bridge with tinted glass, funnel smoke, tire fenders, rust-streaked
// hull, Bangla name and route boards. Shading is layered gradients, haze,
// water texture and reflections rather than flat cartoon fills, and the
// river journey animates with parallax banks, passing vessels and birds.
// Animation classes live in theme.css and respect prefers-reduced-motion.

import { createContext, memo, useContext, useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";

export type SceneVariant = "hero" | "terminal" | "boat" | "cabin";

const C = {
  navy: "#051C36",
  ink: "#0A2A47",
  ocean: "#0B5A8F",
  oceanDeep: "#07456F",
  sky: "#3EA6E3",
  skyPale: "#C7E7F8",
  mist: "#EFF7FC",
  gold: "#DCB877",
  goldSoft: "#F0DFB4",
  goldLit: "#F7CE7B",
  white: "#FFFFFF",
  windowDark: "#14344F",
  green: "#2E7D5B",
  greenDark: "#1C5A41",
  greenLight: "#74BE93",
  coral: "#E4572E",
  red: "#C1272D",
  wood: "#7A4A2B",
  woodDark: "#4E2F1B",
};

const BN: CSSProperties = { fontFamily: "'Hind Siliguri','Plus Jakarta Sans',sans-serif" };

/**
 * Illustration language follows the interface: English mode shows English
 * boards/signs, Bangla mode Bangla ones — never mixed. The main hero is
 * exempt (Sajid: never change it) and always renders exactly as before,
 * via the "hero" context value in HeroScene. Company-entered boards stay
 * verbatim in both languages (proper nouns).
 */
let ILLUS_LANG: "en" | "bn" = "en";
export function setIllustrationLang(lang: "en" | "bn") { ILLUS_LANG = lang; }
const IllusCtx = createContext<"en" | "bn" | "hero">("bn");
function useIllusLang(): "en" | "bn" {
  const ctx = useContext(IllusCtx);
  return ctx === "hero" ? "bn" : ILLUS_LANG;
}

const ACCENTS = ["#0B5A8F", "#0B7E8C", "#1E7A5A", "#1D4E9E", "#0A6E8A", "#8A6A24"];
const SHIP_NAMES: [string, string][] = [
  ["মেঘনা-৯", "MEGHNA-9"],
  ["সুরমা-৭", "SURMA-7"],
  ["পদ্মা-৫", "PADMA-5"],
  ["যমুনা-৩", "JAMUNA-3"],
  ["ধলেশ্বরী-৪", "DHALESHWARI-4"],
  ["বুড়িগঙ্গা-২", "BURIGANGA-2"],
];
const SHIP_ROUTES = [
  "ঢাকা – বরিশাল – ঢাকা",
  "ঢাকা – ভোলা – ঢাকা",
  "ঢাকা – চাঁদপুর – ঢাকা",
  "ঢাকা – পটুয়াখালী – ঢাকা",
  "ঢাকা – হাতিয়া – ঢাকা",
  "ঢাকা – বরগুনা – ঢাকা",
];
const SHIP_ROUTES_EN = [
  "Dhaka – Barishal – Dhaka",
  "Dhaka – Bhola – Dhaka",
  "Dhaka – Chandpur – Dhaka",
  "Dhaka – Patuakhali – Dhaka",
  "Dhaka – Hatiya – Dhaka",
  "Dhaka – Barguna – Dhaka",
];

const PORT_BN: Record<string, string> = {
  Dhaka: "ঢাকা", Barishal: "বরিশাল", Bhola: "ভোলা", Patuakhali: "পটুয়াখালী",
  Barguna: "বরগুনা", Jhalokathi: "ঝালকাঠি", Hularhat: "হুলারহাট", Chandpur: "চাঁদপুর",
  Hatiya: "হাতিয়া", Lalmohan: "লালমোহন", Monpura: "মনপুরা",
};
const LAUNCH_BN: Record<string, string> = {
  "MV Meghna Queen": "মেঘনা কুইন", "MV Kirtankhola Star": "কীর্তনখোলা স্টার",
  "MV Tetulia Express": "তেতুলিয়া এক্সপ্রেস", "MV Payra Princess": "পায়রা প্রিন্সেস",
  "MV Bishkhali": "বিষখালী", "MV Sugandha": "সুগন্ধা", "MV Baleshwar": "বলেশ্বর",
  "MV Meghna Dawn": "মেঘনা ডন", "MV Hatiya Islander": "হাতিয়া আইল্যান্ডার",
  "MV Lalmohan": "লালমোহন", "MV Monpura": "মনপুরা", "MV Buriganga Night": "বুড়িগঙ্গা নাইট",
};

export interface ShipIdentity {
  nameBn: string; nameEn: string; routeBn: string; routeEn?: string;
  /** Company banner text, verbatim, for company-published launches. */
  company?: string;
  /** Company-entered boards stay exactly as written in both languages. */
  verbatim?: boolean;
}

export interface ShipBoardProps {
  /** Interface language; passed explicitly so memoized scenes re-render
   *  their boards when the language switches (and only then). */
  lang?: "en" | "bn";
  shipName?: string; shipFrom?: string; shipTo?: string;
  /** Company-published launch: boards show the company's own words exactly. */
  shipVerbatim?: boolean;
  shipCompany?: string;
  shipRouteBoard?: string;
}

/** Name/route boards that match the card the artwork sits on. */
function resolveShip(p: ShipBoardProps): ShipIdentity | undefined {
  const { shipName: name, shipFrom: from, shipTo: to } = p;
  if (!name && !from && !to) return undefined;
  if (p.shipVerbatim && name) {
    // Exactly what the company wrote — e.g. সুরভী-৮, ঢাকা–ইলিশা–ঢাকা.
    return {
      nameBn: name,
      nameEn: /[A-Za-z]/.test(name) ? name.replace(/^MV /i, "").toUpperCase() : "",
      routeBn: p.shipRouteBoard?.trim()
        || `${from ?? ""} – ${to ?? ""} – ${from ?? ""}`,
      routeEn: p.shipRouteBoard?.trim()
        || `${from ?? ""} – ${to ?? ""} – ${from ?? ""}`,
      company: p.shipCompany?.trim() || undefined,
      verbatim: true,
    };
  }
  const fromBn = PORT_BN[from ?? "Dhaka"] ?? from ?? "ঢাকা";
  const toBn = PORT_BN[to ?? "Barishal"] ?? to ?? "বরিশাল";
  return {
    nameBn: (name && LAUNCH_BN[name]) || "মেঘনা-৯",
    nameEn: (name ?? "MEGHNA-9").replace(/^MV /, "").toUpperCase(),
    routeBn: `${fromBn} – ${toBn} – ${fromBn}`,
    routeEn: `${from ?? "Dhaka"} – ${to ?? "Barishal"} – ${from ?? "Dhaka"}`,
  };
}

function hashSeed(seed: string): number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return h;
}
const accentFor = (seed: string) => ACCENTS[hashSeed(seed) % ACCENTS.length] as string;

/** Deterministic pseudo-random generator so texture is stable per scene. */
function rng(seed: number) {
  let a = seed >>> 0 || 1;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* --------------------------------- people -------------------------------- */

const SKINS = ["#8A5A3B", "#A06A42", "#7A4E30", "#B07B4F", "#96603A"];
const SHIRTS = ["#2E6DA4", "#C0392B", "#1E7A5A", "#E8E3D8", "#7D3C98", "#D4820A", "#2471A3", "#F2F2F2", "#154360", "#B03A5B"];
const SARIS = ["#C1272D", "#1E7A5A", "#7D3C98", "#D4820A", "#2471A3", "#B03A5B", "#117A65"];
const PANTS = ["#2C3E50", "#5D4037", "#37474F", "#6D4C41", "#1A5276", "#4A4A4A"];

/**
 * A small but fully-formed passenger: hair, face shading, shirt / panjabi /
 * sari, arms in a pose, legs or lungi. Origin at the feet, ~37 units tall.
 */
function Figure({ x, y, s = 1, seed = 1, kind = "man", pose = "rail", flip = false }: {
  x: number; y: number; s?: number; seed?: number;
  kind?: "man" | "woman" | "child";
  pose?: "rail" | "phone" | "bag" | "stand" | "point" | "sit" | "carry" | "tea";
  flip?: boolean;
}) {
  const r = rng(seed * 7919 + 13);
  const skin = SKINS[Math.floor(r() * SKINS.length)] as string;
  const shirt = kind === "woman"
    ? (SARIS[Math.floor(r() * SARIS.length)] as string)
    : (SHIRTS[Math.floor(r() * SHIRTS.length)] as string);
  const pants = PANTS[Math.floor(r() * PANTS.length)] as string;
  const hair = r() > 0.82 ? "#3A3A3A" : "#171310";
  const beard = kind === "man" && r() > 0.62;
  const cap = kind === "man" && r() > 0.78;
  const burqa = kind === "woman" && r() > 0.74;
  const lungi = kind === "man" && r() > 0.72;
  const arm = (x1: number, y1: number, x2: number, y2: number, x3: number, y3: number) => (
    <g fill="none" strokeLinecap="round">
      <path d={`M${x1} ${y1} L${x2} ${y2}`} stroke={shirt} strokeWidth={3.4} />
      <path d={`M${x2} ${y2} L${x3} ${y3}`} stroke={skin} strokeWidth={2.7} />
      <circle cx={x3} cy={y3} r={1.7} fill={skin} stroke="none" />
    </g>
  );
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -s : s} ${s})`}>
      <ellipse cx="0" cy="0.6" rx="6.5" ry="1.6" fill={C.navy} opacity={0.22} />
      {burqa ? (
        <>
          <path d="M-6 0 L-4.6 -26 Q0 -30 4.6 -26 L6 0 Q0 1.8 -6 0 Z" fill="#1C1E24" />
          <path d="M-4.6 -26 Q-1 -28.6 1.5 -27.6 L1.2 0 L-2.4 0 Q-3.6 -14 -4.6 -26 Z" fill={C.white} opacity={0.13} />
        </>
      ) : kind === "woman" ? (
        <>
          <path d="M-5.5 0 L-4 -21 Q0 -24 4 -21 L5.5 0 Q0 1.8 -5.5 0 Z" fill={shirt} />
          <path d="M-4.6 -20 Q2 -17 4.8 -8 L5.4 0 L1.8 0 Q1 -12 -4.2 -15 Z" fill={C.white} opacity={0.28} />
          <path d="M-5.5 -3.5 Q0 -1.8 5.5 -3.5 L5.5 0 Q0 1.8 -5.5 0 Z" fill={C.gold} opacity={0.85} />
        </>
      ) : pose === "sit" ? (
        <>
          <path d="M-4.5 -12 L5 -12 L7 -1 L2.5 -1 L0.5 -8 L-2 -1 L-6 -1 Z" fill={pants} />
          <path d="M-5 -12 L-4.4 -24 Q0 -26.5 4.4 -24 L5 -12 Z" fill={shirt} />
        </>
      ) : (
        <>
          {lungi ? (
            <path d="M-4.8 0 L-4.2 -14 L4.2 -14 L4.8 0 Q0 1.6 -4.8 0 Z" fill={pants} opacity={0.92} />
          ) : (
            <path d="M-4.6 0 L-3.6 -14 L-0.6 -14 L-0.4 0 Z M0.6 0 L0.8 -14 L3.8 -14 L4.8 0 Z" fill={pants} />
          )}
          <path d="M-5.2 -13.5 L-4.6 -25 Q0 -27.5 4.6 -25 L5.2 -13.5 Q0 -11.8 -5.2 -13.5 Z" fill={shirt} />
          <path d="M-5.2 -13.5 L-4.6 -25 Q-2 -26.6 0 -26.8 L0 -12.4 Q-2.6 -12.4 -5.2 -13.5 Z" fill={C.navy} opacity={0.14} />
        </>
      )}
      {pose === "rail" && <>{arm(-4.4, -23.5, -8, -18, -9.5, -13)}{arm(4.4, -23.5, 8.5, -19, 11, -14.5)}</>}
      {pose === "phone" && <>{arm(-4.4, -23.5, -7, -17.5, -2.5, -15.5)}{arm(4.4, -23.5, 7, -17.5, 2.5, -15.5)}
        <rect x="-2.6" y="-19.5" width="5.2" height="7.5" rx="1.2" fill={C.ink} transform="rotate(-8)" /></>}
      {pose === "bag" && <>{arm(-4.4, -23.5, -7.5, -17, -8, -11)}{arm(4.4, -23.5, 7.5, -17.5, 8.5, -12)}
        <path d="M4.5 -12 h8 l1.2 9 h-10.4 Z" fill="#8A6238" /><path d="M6 -12 q2.5 -4 5 0" fill="none" stroke="#5C4020" strokeWidth="1.6" /></>}
      {pose === "point" && <>{arm(-4.4, -23.5, -8, -18, -9, -12.5)}{arm(4.4, -23.5, 9.5, -25.5, 14.5, -27.5)}</>}
      {(pose === "stand" || pose === "sit") && <>{arm(-4.4, -23.5, -7, -17, -7.5, -11.5)}{arm(4.4, -23.5, 7, -17, 7.5, -11.5)}</>}
      {pose === "carry" && <>{arm(-4.4, -23.5, -7.5, -29, -4.5, -35)}{arm(4.4, -23.5, 7.5, -29, 4.5, -35)}
        <path d="M-10 -35 Q0 -46 10 -35 Q11 -28 0 -27.5 Q-11 -28 -10 -35 Z" fill="#C9B18A" />
        <path d="M-10 -35 Q0 -30.5 10 -35" fill="none" stroke="#A68B5E" strokeWidth="2" /></>}
      {pose === "tea" && <>{arm(-4.4, -23.5, -8.5, -19, -10, -13.5)}{arm(4.4, -23.5, 8, -18, 10.5, -15)}
        <path d="M7.5 -15 h7 l-1.2 6.5 h-4.6 Z" fill="#B9C9D6" />
        <path d="M14.5 -14.4 q3.4 0.6 2.6 3.4" fill="none" stroke="#8FA6B8" strokeWidth="1.8" />
        <path d="M9.4 -15 q1.6 -3 3.4 -3.4" fill="none" stroke="#5A6E7E" strokeWidth="1.8" />
        <path d="M-13.5 -13.5 h7 M-12 -13.5 v4 M-8 -13.5 v4" stroke="#8FA6B8" strokeWidth="1.8" fill="none" />
        <rect x="-13.8" y="-9.5" width="7.6" height="4.6" rx="1.4" fill="#E8EEF2" /></>}
      {/* head: hair mass behind, shaded face in front */}
      <circle cx="0" cy="-31.5" r="4.7" fill={burqa ? "#1C1E24" : hair} />
      {kind === "woman" && !burqa && <circle cx="-4.6" cy="-29.5" r="2.4" fill={hair} />}
      <ellipse cx="0.4" cy="-30.4" rx={burqa ? 2.9 : 3.9} ry={burqa ? 3.6 : 4.2} fill={skin} />
      <path d="M-4.3 -32.6 Q0 -37.4 4.5 -32.4 Q2 -34.6 0 -34.4 Q-2.4 -34.6 -4.3 -32.6 Z" fill={hair} />
      {beard && <path d="M-3 -28.6 Q0.4 -25.4 3.8 -28.6 Q3.4 -26 0.4 -25.8 Q-2.6 -26 -3 -28.6 Z" fill={hair} opacity={0.9} />}
      {cap && <path d="M-4.6 -33.4 Q0 -37.6 4.6 -33.4 L4.6 -32.2 L-4.6 -32.2 Z" fill={C.white} />}
      <circle cx="2.2" cy="-30.8" r="0.55" fill="#241A12" />
    </g>
  );
}

/** Head-and-shoulders passenger seen inside an arched balcony opening. */
function Bust({ x, y, s = 1, seed = 1 }: { x: number; y: number; s?: number; seed?: number }) {
  const r = rng(seed * 104729 + 7);
  const skin = SKINS[Math.floor(r() * SKINS.length)] as string;
  const woman = r() > 0.68;
  const burqa = woman && r() > 0.76;
  const shirt = woman
    ? (SARIS[Math.floor(r() * SARIS.length)] as string)
    : (SHIRTS[Math.floor(r() * SHIRTS.length)] as string);
  const hair = "#171310";
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M-7.5 0 Q-7 -9 0 -9.5 Q7 -9 7.5 0 Z" fill={burqa ? "#1C1E24" : shirt} />
      {woman && <path d="M-6.5 -7.5 Q2 -4 7 0 L3 0 Q-1 -4.5 -6.5 -4 Z" fill={C.white} opacity={0.3} />}
      <circle cx="0" cy="-14.5" r="4.6" fill={burqa ? "#1C1E24" : hair} />
      {woman && !burqa && <circle cx="-4.4" cy="-12.6" r="2.3" fill={hair} />}
      <ellipse cx="0.4" cy="-13.4" rx={burqa ? 2.8 : 3.8} ry={burqa ? 3.5 : 4.1} fill={skin} />
      <path d="M-4.2 -15.6 Q0 -20.2 4.4 -15.4 Q2 -17.6 0 -17.4 Q-2.4 -17.6 -4.2 -15.6 Z" fill={hair} />
      <circle cx="2.1" cy="-13.8" r="0.55" fill="#241A12" />
      <circle cx="-1.3" cy="-13.8" r="0.55" fill="#241A12" />
    </g>
  );
}

/* --------------------------------- nature -------------------------------- */

/** Layered cumulus with shaded underside — soft, not a cartoon blob. */
function Cumulus({ x, y, s = 1, opacity = 0.95, delay = 0, warm = false }: {
  x: number; y: number; s?: number; opacity?: number; delay?: number; warm?: boolean;
}) {
  const shade = warm ? "#E8C4A8" : "#B8D2E6";
  const mid = warm ? "#F7E3CE" : "#DCEBF6";
  const puffs: [number, number, number, number][] = [
    [-58, 8, 44, 17], [-30, -4, 40, 21], [2, -14, 46, 25], [36, -6, 42, 21],
    [64, 7, 38, 15], [-8, 6, 52, 18], [22, -24, 30, 17], [-38, -18, 28, 15],
  ];
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} opacity={opacity}>
      <g className="lb-drift" style={{ animationDelay: `${delay}s` }}>
        {puffs.map(([cx, cy, rx, ry], i) => (
          <ellipse key={`s${i}`} cx={cx} cy={cy + 7} rx={rx} ry={ry} fill={shade} opacity={0.75} />
        ))}
        {puffs.map(([cx, cy, rx, ry], i) => (
          <ellipse key={`m${i}`} cx={cx} cy={cy + 2.5} rx={rx} ry={ry} fill={mid} opacity={0.9} />
        ))}
        {puffs.map(([cx, cy, rx, ry], i) => (
          <ellipse key={`t${i}`} cx={cx - 3} cy={cy - 3} rx={rx * 0.86} ry={ry * 0.82} fill={C.white} opacity={0.96} />
        ))}
      </g>
    </g>
  );
}

function Gull({ x, y, s = 1, delay = 0, opacity = 0.75 }: {
  x: number; y: number; s?: number; delay?: number; opacity?: number;
}) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} opacity={opacity}>
      <g className="lb-flap" style={{ animationDelay: `${delay}s` }}>
        <path d="M-26 -4 Q-14 -14 -2 -2 L0 1 L2 -2 Q14 -14 26 -4 Q14 -7 3 2 L0 4 L-3 2 Q-14 -7 -26 -4 Z"
          fill="#22384C" />
        <ellipse cx="0" cy="2.5" rx="6" ry="2.6" fill="#E8EEF2" />
        <circle cx="6.5" cy="1" r="2.2" fill="#E8EEF2" />
        <path d="M8.4 0.6 L12 1.6 L8.4 2.4 Z" fill="#D4820A" />
      </g>
    </g>
  );
}

function BirdFlock({ x, y, s = 1, opacity = 0.6 }: {
  x: number; y: number; s?: number; opacity?: number;
}) {
  const birds: [number, number, number][] = [
    [0, 0, 1], [64, 24, 0.8], [-66, 28, 0.85],
    [128, 54, 0.6], [-130, 60, 0.56], [34, -30, 0.7], [-24, 66, 0.5],
  ];
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} opacity={opacity}>
      {birds.map(([bx, by, bs], i) => (
        <Gull key={i} x={bx} y={by} s={bs} delay={i * 0.14} />
      ))}
    </g>
  );
}

/** Dense riverbank tree: branched trunk, many-toned canopy, lit crown. */
function Tree({ x, y, s = 1, seed = 1, dark = false, haze = 0 }: {
  x: number; y: number; s?: number; seed?: number; dark?: boolean; haze?: number;
}) {
  const r = rng(seed * 31337 + 5);
  const greens = dark
    ? ["#143D2B", "#1C5A41", "#256B4C", "#2E7D5B"]
    : ["#1F6B45", "#2E7D5B", "#3E9468", "#57AC7B", "#74BE93"];
  const blobs = Array.from({ length: 16 }, (_, i) => {
    const ang = (i / 16) * Math.PI * 2 + r() * 0.5;
    const dist = 8 + r() * 26;
    return {
      cx: Math.cos(ang) * dist * 1.25,
      cy: -58 + Math.sin(ang) * dist * 0.72,
      rad: 13 + r() * 15,
      fill: greens[Math.floor(r() * greens.length)] as string,
    };
  }).sort((a, b) => a.cy - b.cy);
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <ellipse cx="2" cy="2" rx="34" ry="5" fill={C.navy} opacity={0.18} />
      <path d="M-3.5 0 L-2 -34 L2 -34 L4 0 Z" fill="#4A3220" />
      <g stroke="#4A3220" strokeWidth="3.4" strokeLinecap="round" fill="none">
        <path d="M0 -30 Q-14 -44 -26 -50" />
        <path d="M0 -32 Q12 -48 24 -54" />
        <path d="M0 -34 Q-4 -52 -10 -62" />
        <path d="M1 -34 Q8 -54 16 -64" />
      </g>
      {blobs.map((b, i) => (
        <circle key={i} cx={b.cx} cy={b.cy} r={b.rad} fill={b.fill} />
      ))}
      {blobs.slice(0, 6).map((b, i) => (
        <circle key={`h${i}`} cx={b.cx - 5} cy={b.cy - 6} r={b.rad * 0.5}
          fill={dark ? "#3E9468" : "#9AD3AE"} opacity={0.55} />
      ))}
      {haze > 0 && <ellipse cx="0" cy="-58" rx="52" ry="40" fill="#DCEBF6" opacity={haze} />}
    </g>
  );
}

function Palm({ x, y, s = 1, flip = false, dark = false }: {
  x: number; y: number; s?: number; flip?: boolean; dark?: boolean;
}) {
  const leaf = dark ? "#17452F" : "#256B4C";
  const leafLit = dark ? "#256B4C" : "#3E9468";
  const fronds = [-158, -128, -98, -66, -34, -6, 22].map((deg) => {
    const rad = (deg * Math.PI) / 180;
    const len = 62 + ((deg * 7) % 17);
    const ex = 22 + Math.cos(rad) * len;
    const ey = -92 + Math.sin(rad) * len * 0.62 + 16;
    const mx = 22 + Math.cos(rad) * len * 0.55;
    const my = -92 + Math.sin(rad) * len * 0.5 - 12;
    return { d: `M22 -92 Q${mx} ${my} ${ex} ${ey} Q${mx} ${my + 7} 22 -88 Z`, deg };
  });
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -s : s} ${s})`}>
      <ellipse cx="4" cy="2" rx="26" ry="4.5" fill={C.navy} opacity={0.18} />
      <path d="M-4 0 Q2 -48 16 -90 L24 -88 Q12 -46 6 0 Z" fill="#6B4A30" />
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <path key={i} d={`M${-2 + i * 2.6} ${-12 - i * 14} q6 3 11 1`} fill="none"
          stroke="#4E3420" strokeWidth="2.2" opacity={0.7} />
      ))}
      {fronds.map((f, i) => (
        <path key={i} d={f.d} fill={i % 2 ? leaf : leafLit} opacity={0.96} />
      ))}
      <circle cx="16" cy="-84" r="5.5" fill="#8A6238" />
      <circle cx="27" cy="-82" r="5" fill="#75522E" />
      <circle cx="21" cy="-78" r="4.6" fill="#8A6238" />
    </g>
  );
}

function Banana({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  const leaves: [number, number, number][] = [[-34, -52, -38], [-16, -66, -16], [4, -72, 4], [24, -62, 24], [40, -44, 44]];
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M-3 0 L-2 -34 L3 -34 L4 0 Z" fill="#7A9A52" />
      {leaves.map(([lx, ly, rot], i) => (
        <ellipse key={i} cx={lx / 2} cy={ly / 2 - 14} rx="30" ry="8.5"
          transform={`rotate(${rot} ${lx / 2} ${ly / 2 - 14})`}
          fill={i % 2 ? "#3E9468" : "#57AC7B"} opacity={0.95} />
      ))}
    </g>
  );
}

function Bush({ x, y, s = 1, dark = false, seed = 3 }: {
  x: number; y: number; s?: number; dark?: boolean; seed?: number;
}) {
  const r = rng(seed * 999 + 1);
  const greens = dark ? ["#17452F", "#1F6B45", "#2E7D5B"] : ["#2E7D5B", "#3E9468", "#57AC7B"];
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      {Array.from({ length: 9 }, (_, i) => (
        <circle key={i} cx={-26 + i * 6.5 + r() * 5} cy={-7 - r() * 9} r={8 + r() * 7}
          fill={greens[Math.floor(r() * greens.length)] as string} />
      ))}
    </g>
  );
}

function GrassTuft({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} fill="none"
      stroke="#3E9468" strokeWidth="3" strokeLinecap="round">
      <path d="M0 0 Q-7 -16 -15 -22" /><path d="M0 0 Q-3 -19 -6 -28" />
      <path d="M0 0 Q1 -20 5 -29" /><path d="M0 0 Q7 -15 16 -20" />
      <path d="M0 0 Q-10 -10 -19 -12" /><path d="M0 0 Q11 -9 20 -10" />
    </g>
  );
}

function Haystack({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <ellipse cx="0" cy="1" rx="30" ry="4.5" fill={C.navy} opacity={0.16} />
      <path d="M-28 0 Q-26 -50 0 -60 Q26 -50 28 0 Z" fill="#D9B96A" />
      <path d="M-28 0 Q-26 -50 0 -60 Q6 -30 4 0 Z" fill="#C4A254" />
      <g fill="none" stroke="#A8873F" strokeWidth="2.4" opacity={0.8}>
        <path d="M-24 -13 Q0 -21 24 -13" /><path d="M-20 -27 Q0 -34 20 -27" />
        <path d="M-14 -41 Q0 -47 14 -41" /><path d="M-7 -52 Q0 -56 7 -52" />
      </g>
      <line x1="0" y1="-60" x2="0" y2="-70" stroke="#8A6238" strokeWidth="3" strokeLinecap="round" />
    </g>
  );
}

/* ------------------------------- structures ------------------------------ */

function VillageHouse({ x, y, s = 1, wall = "#F3EDE0", roof = "#8A4B3A", seed = 1 }: {
  x: number; y: number; s?: number; wall?: string; roof?: string; seed?: number;
}) {
  const tin = seed % 3 === 0;
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <ellipse cx="0" cy="2" rx="48" ry="5" fill={C.navy} opacity={0.16} />
      <rect x="-38" y="-5" width="76" height="7" rx="2.5" fill="#9A7B58" />
      <rect x="-34" y="-46" width="68" height="43" fill={wall} />
      <rect x="-34" y="-46" width="68" height="43" fill={C.navy} opacity={0.06} />
      <rect x="14" y="-46" width="20" height="43" fill={C.navy} opacity={0.1} />
      <path d="M-46 -44 L0 -72 L46 -44 L38 -44 L0 -64 L-38 -44 Z" fill={roof} />
      {tin
        ? [-30, -18, -6, 6, 18, 30].map((lx) => (
            <line key={lx} x1={lx} y1={-46 - (34 - Math.abs(lx)) * 0.62} x2={lx} y2="-45"
              stroke={C.white} strokeOpacity={0.35} strokeWidth="2.4" />
          ))
        : [-24, -12, 0, 12, 24].map((lx) => (
            <path key={lx} d={`M${lx - 14} -45 Q${lx} ${-58 - (24 - Math.abs(lx)) * 0.3} ${lx + 14} -45`}
              fill="none" stroke={C.navy} strokeOpacity={0.18} strokeWidth="2.4" />
          ))}
      <rect x="-46" y="-47" width="92" height="5" rx="2.5" fill={roof} opacity={0.9} />
      <rect x="-8" y="-29" width="16" height="29" rx="2" fill="#4E3420" />
      <rect x="-6" y="-27" width="12" height="10" fill="#2E4A5E" opacity={0.85} />
      <circle cx="4.5" cy="-14" r="1.5" fill={C.gold} />
      <rect x="-28" y="-37" width="14" height="16" rx="2" fill="#22384C" />
      <rect x="-28" y="-37" width="14" height="16" rx="2" fill={C.sky} opacity={0.35} />
      <line x1="-21" y1="-37" x2="-21" y2="-21" stroke={wall} strokeWidth="2" />
      <rect x="15" y="-37" width="14" height="16" rx="2" fill="#F7CE7B" opacity={0.92} />
      <line x1="22" y1="-37" x2="22" y2="-21" stroke={wall} strokeWidth="2" />
      <rect x="-34" y="-12" width="68" height="3" fill={C.navy} opacity={0.12} />
    </g>
  );
}

function Skyline({ x, y, s = 1, opacity = 0.3, lit = false, seed = 1 }: {
  x: number; y: number; s?: number; opacity?: number; lit?: boolean; seed?: number;
}) {
  const r = rng(seed * 4243 + 2);
  const towers: { tx: number; tw: number; th: number }[] = [];
  let cx = 0;
  while (cx < 330) {
    const tw = 22 + r() * 22;
    towers.push({ tx: cx, tw, th: 44 + r() * 96 });
    cx += tw + 4 + r() * 10;
  }
  const col = lit ? "#0A2A47" : "#5E84A3";
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} opacity={opacity}>
      {towers.map((t, i) => (
        <g key={i}>
          <rect x={t.tx} y={-t.th} width={t.tw} height={t.th} fill={col} />
          <rect x={t.tx} y={-t.th} width={t.tw * 0.4} height={t.th} fill={C.white} opacity={0.14} />
          {i % 4 === 1 && <rect x={t.tx + t.tw * 0.3} y={-t.th - 9} width={t.tw * 0.4} height="9" fill={col} />}
          {lit && Array.from({ length: 10 }, (_, j) => (
            <rect key={j} x={t.tx + 4 + ((j * 13 + i * 7) % Math.max(6, t.tw - 11))}
              y={-t.th + 9 + j * (t.th / 11)} width="4.4" height="6" fill={C.goldLit} opacity={0.9} />
          ))}
        </g>
      ))}
      {/* mosque dome + minaret in the haze */}
      <g fill={col}>
        <rect x="356" y="-34" width="52" height="34" />
        <path d="M362 -34 Q382 -66 402 -34 Z" />
        <rect x="379" y="-74" width="5" height="12" />
        <rect x="418" y="-92" width="9" height="92" />
        <path d="M415 -92 L422.5 -108 L430 -92 Z" />
        <rect x="414" y="-66" width="17" height="5" />
      </g>
    </g>
  );
}

/** Steel truss river bridge, hazed into the far bank. */
function Bridge({ x, y, s = 1, opacity = 0.4 }: {
  x: number; y: number; s?: number; opacity?: number;
}) {
  const spans = [-240, -80, 80];
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} opacity={opacity}>
      <g stroke="#3D5A73" fill="none" strokeLinecap="round">
        <line x1="-320" y1="-6" x2="320" y2="-6" strokeWidth="7" />
        <line x1="-320" y1="-58" x2="320" y2="-58" strokeWidth="5" />
        {spans.map((sx) => (
          <g key={sx} strokeWidth="3.6">
            {Array.from({ length: 5 }, (_, i) => (
              <path key={i} d={`M${sx + i * 32} -6 L${sx + i * 32 + 16} -58 L${sx + i * 32 + 32} -6`} />
            ))}
          </g>
        ))}
        {[-320, -160, 0, 160, 320].map((px) => (
          <line key={px} x1={px} y1="-58" x2={px} y2="-6" strokeWidth="5" />
        ))}
      </g>
      {[-160, 0, 160].map((px) => (
        <g key={px}>
          <rect x={px - 11} y="-6" width="22" height="54" fill="#4A6A86" />
          <rect x={px - 16} y="42" width="32" height="9" rx="3" fill="#3D5A73" />
        </g>
      ))}
      {/* tiny vehicles crossing */}
      <g fill="#22384C">
        <rect x="-196" y="-17" width="26" height="9" rx="3" />
        <rect x="58" y="-16" width="20" height="8" rx="3" />
        <rect x="212" y="-17" width="30" height="9" rx="3" />
      </g>
    </g>
  );
}

function ElectricPole({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M-3 0 L-1.6 -100 L1.6 -100 L3 0 Z" fill="#5A4632" />
      <rect x="-23" y="-94" width="46" height="5" rx="2" fill="#4E3B28" />
      <rect x="-16" y="-80" width="32" height="4.4" rx="2" fill="#4E3B28" />
      {[-20, 0, 20].map((px) => (
        <g key={px}><rect x={px - 2} y="-102" width="4" height="8" rx="2" fill="#D8E2EA" /></g>
      ))}
      <rect x="-7" y="-58" width="14" height="18" rx="2" fill="#3D5A73" />
      <path d="M-7 -52 h14 M-7 -46 h14" stroke="#2A4258" strokeWidth="2" />
    </g>
  );
}

function LampPost({ x, y, s = 1, delay = 0 }: { x: number; y: number; s?: number; delay?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M-2.6 0 L-1.6 -66 L1.6 -66 L2.6 0 Z" fill="#1E3A52" />
      <path d="M0 -66 Q14 -70 20 -62" fill="none" stroke="#1E3A52" strokeWidth="4" strokeLinecap="round" />
      <circle cx="21" cy="-58" r="17" fill={C.goldLit} opacity={0.3} className="lb-twinkle" style={{ animationDelay: `${delay}s` }} />
      <path d="M14 -63 h14 l-2.5 8 h-9 Z" fill="#1E3A52" />
      <circle cx="21" cy="-56" r="4.6" fill="#FFE9B8" />
    </g>
  );
}

function StringLights({ x1, y1, x2, y2, sag = 30, count = 9 }: {
  x1: number; y1: number; x2: number; y2: number; sag?: number; count?: number;
}) {
  const mx = (x1 + x2) / 2;
  const my = Math.max(y1, y2) + sag;
  return (
    <g>
      <path d={`M${x1} ${y1} Q${mx} ${my} ${x2} ${y2}`} fill="none" stroke="#1E3A52" strokeOpacity={0.55} strokeWidth={1.8} />
      {Array.from({ length: count }, (_, i) => {
        const t = (i + 1) / (count + 1);
        const bx = (1 - t) * (1 - t) * x1 + 2 * (1 - t) * t * mx + t * t * x2;
        const by = (1 - t) * (1 - t) * y1 + 2 * (1 - t) * t * my + t * t * y2;
        return (
          <g key={i}>
            <line x1={bx} y1={by} x2={bx} y2={by + 4} stroke="#1E3A52" strokeWidth="1.4" />
            <circle cx={bx} cy={by + 8} r="8.5" fill={C.goldLit} opacity={0.28} className="lb-twinkle"
              style={{ animationDelay: `${i * 0.32}s` }} />
            <circle cx={bx} cy={by + 8} r="3.4" fill="#FFE9B8" className="lb-twinkle"
              style={{ animationDelay: `${i * 0.32}s` }} />
          </g>
        );
      })}
    </g>
  );
}

/** Ghat terminal shed with arched openings, sign board and waiting people. */
function TerminalBuilding({ x, y, s = 1, lit = true }: {
  x: number; y: number; s?: number; lit?: boolean;
}) {
  const lang = useIllusLang();
  const inHero = useContext(IllusCtx) === "hero";
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <rect x="0" y="0" width="308" height="198" fill="#EDF2F6" />
      <rect x="0" y="0" width="308" height="198" fill={C.navy} opacity={0.05} />
      <rect x="252" y="0" width="56" height="198" fill={C.navy} opacity={0.1} />
      <rect x="-14" y="-18" width="336" height="21" rx="7" fill="#122E4A" />
      <rect x="-14" y="-18" width="336" height="6" rx="3" fill="#2A4E73" />
      <rect x="74" y="-58" width="160" height="42" rx="8" fill={C.ocean} />
      <rect x="74" y="-58" width="160" height="42" rx="8" fill={C.navy} opacity={0.12} />
      {inHero ? (
        <>
          <text x="154" y="-31" textAnchor="middle" fontSize="24" fontWeight="700" fill={C.white} style={BN}>
            লঞ্চ ঘাট
          </text>
          <text x="154" y="-20" textAnchor="middle" fontSize="8.5" letterSpacing="2.4" fill={C.skyPale} style={BN}>
            LAUNCH TERMINAL
          </text>
        </>
      ) : lang === "bn" ? (
        <text x="154" y="-27" textAnchor="middle" fontSize="25" fontWeight="700" fill={C.white} style={BN}>
          লঞ্চ ঘাট
        </text>
      ) : (
        <text x="154" y="-27" textAnchor="middle" fontSize="16.5" fontWeight="700" letterSpacing="1.6" fill={C.white} style={BN}>
          LAUNCH TERMINAL
        </text>
      )}
      <rect x="0" y="62" width="308" height="9" fill={C.gold} opacity={0.92} />
      {Array.from({ length: 6 }, (_, i) => (
        <g key={i}>
          <rect x={22 + i * 47} y={20} width={31} height={32} rx={4}
            fill={lit && i % 2 ? "#F8D894" : "#2E4A5E"} />
          <path d={`M${22 + i * 47} 52 L${38 + i * 47} 20 L${46 + i * 47} 20 L${30 + i * 47} 52 Z`}
            fill={C.white} opacity={0.18} />
          <line x1={37.5 + i * 47} y1="20" x2={37.5 + i * 47} y2="52" stroke="#EDF2F6" strokeWidth="2.4" />
        </g>
      ))}
      {Array.from({ length: 5 }, (_, i) => {
        const ax = 22 + i * 58;
        return (
          <g key={i}>
            <path d={`M${ax} 198 v-88 a22 22 0 0 1 44 0 v88 Z`} fill={lit ? "#F2C063" : "#33506E"} />
            <path d={`M${ax} 198 v-88 a22 22 0 0 1 44 0 v88 Z`} fill={C.navy} opacity={0.16} />
            <path d={`M${ax + 4} 198 v-84 a18 18 0 0 1 36 0 v84 Z`} fill={lit ? "#F8D894" : "#3D5A73"} />
            {lit && <Figure x={ax + 22} y={198} s={0.92} seed={40 + i * 7} kind={i % 3 === 1 ? "woman" : "man"} pose="bag" />}
            <path d={`M${ax} 198 v-88 a22 22 0 0 1 44 0 v88`} fill="none" stroke="#C9D6E2" strokeWidth="3.4" />
          </g>
        );
      })}
    </g>
  );
}

function ChannelMarker({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <ellipse cx="0" cy="4" rx="26" ry="5" fill={C.white} opacity={0.35} className="lb-bowfoam" />
      <path d="M-14 2 L-7 -76 L7 -76 L14 2 Z" fill="#E8EEF2" />
      <path d="M-11.5 -26 L11.5 -26 L13 -8 L-13 -8 Z" fill={C.red} opacity={0.88} />
      <path d="M-9.5 -54 L9.5 -54 L10.8 -38 L-10.8 -38 Z" fill={C.red} opacity={0.88} />
      <rect x="-11" y="-84" width="22" height="9" rx="3" fill="#22384C" />
      <circle cx="0" cy="-94" r="13" fill={C.goldLit} opacity={0.35} className="lb-blink" />
      <circle cx="0" cy="-94" r="5.6" fill="#FFE9B8" className="lb-blink" />
      <path d="M-14 2 Q0 8 14 2 L12 10 Q0 15 -12 10 Z" fill={C.navy} opacity={0.25} />
    </g>
  );
}


/** Village mosque: white dome, arched windows, slender minaret. */
function Mosque({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <ellipse cx="6" cy="2" rx="62" ry="5.5" fill={C.navy} opacity={0.16} />
      <rect x="-52" y="-52" width="104" height="52" fill="#F4F7F2" />
      <rect x="28" y="-52" width="24" height="52" fill={C.navy} opacity={0.09} />
      <rect x="-56" y="-58" width="112" height="8" rx="3" fill="#1E7A5A" />
      <path d="M-34 -58 Q0 -104 34 -58 Z" fill="#2E9E73" />
      <path d="M-34 -58 Q-12 -92 2 -98 Q-16 -78 -18 -58 Z" fill={C.white} opacity={0.3} />
      <line x1="0" y1="-100" x2="0" y2="-112" stroke="#C4A254" strokeWidth="3" strokeLinecap="round" />
      <path d="M3.5 -118 a6 6 0 1 0 4 10.4 a7.4 7.4 0 1 1 -4 -10.4 Z" fill={C.gold} />
      {[-38, -14, 14, 38].map((ax) => (
        <path key={ax} d={`M${ax - 7} 0 v-26 a7 7 0 0 1 14 0 v26 Z`} fill="#1E5A46" opacity={0.9} />
      ))}
      <path d="M-8 0 v-32 a8 8 0 0 1 16 0 v32 Z" fill="#123E30" />
      {/* minaret */}
      <g>
        <rect x="58" y="-118" width="13" height="118" fill="#EDF3EE" />
        <rect x="65" y="-118" width="6" height="118" fill={C.navy} opacity={0.1} />
        <rect x="53" y="-88" width="23" height="6" rx="2.5" fill="#1E7A5A" />
        <rect x="53" y="-58" width="23" height="6" rx="2.5" fill="#1E7A5A" />
        <path d="M55 -118 Q64.5 -140 74 -118 Z" fill="#2E9E73" />
        <line x1="64.5" y1="-138" x2="64.5" y2="-146" stroke="#C4A254" strokeWidth="2.6" strokeLinecap="round" />
        <circle cx="64.5" cy="-149" r="3" fill={C.gold} />
        {[0, 1, 2].map((i) => (
          <rect key={i} x="61.5" y={-108 + i * 30} width="6" height="11" rx="3" fill="#1E5A46" />
        ))}
      </g>
    </g>
  );
}

/** Two-storey primary school with sign board and Bangladesh flag. */
function School({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  const lang = useIllusLang();
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <ellipse cx="0" cy="2" rx="76" ry="5.5" fill={C.navy} opacity={0.16} />
      <rect x="-68" y="-78" width="136" height="78" fill="#F6EFE2" />
      <rect x="40" y="-78" width="28" height="78" fill={C.navy} opacity={0.09} />
      <rect x="-74" y="-88" width="148" height="12" rx="4" fill="#8A4B3A" />
      <rect x="-60" y="-106" width="120" height="19" rx="4" fill={C.ocean} />
      <text x="0" y="-92.5" textAnchor="middle" fontSize={lang === "bn" ? 10.5 : 9} fontWeight="700" fill={C.white} style={BN}
        {...(lang === "en" ? { textLength: 112, lengthAdjust: "spacingAndGlyphs" as const } : {})}>
        {lang === "bn" ? "সরকারি প্রাথমিক বিদ্যালয়" : "GOVT. PRIMARY SCHOOL"}
      </text>
      <rect x="-68" y="-40" width="136" height="6" fill="#C96F4A" opacity={0.85} />
      {[-52, -28, 16, 40].map((wx) => (
        <g key={wx}>
          <rect x={wx} y="-70" width="17" height="22" rx="2" fill="#2E4A5E" />
          <path d={`M${wx} -48 L${wx + 11} -70 h6 L${wx + 6} -48 Z`} fill={C.white} opacity={0.2} />
          <rect x={wx} y="-32" width="17" height="22" rx="2" fill="#33506E" />
        </g>
      ))}
      <rect x="-9" y="-34" width="18" height="34" rx="2" fill="#4E3420" />
      <line x1="84" y1="0" x2="84" y2="-96" stroke="#5A4632" strokeWidth="3.6" strokeLinecap="round" />
      <g className="lb-flag">
        <path d="M84 -96 Q98 -100 112 -95 L112 -80 Q98 -85 84 -81 Z" fill="#006A4E" />
        <circle cx="97" cy="-88" r="5" fill="#F42A41" />
      </g>
      <Figure x={-30} y={0} s={0.58} seed={301} kind="child" pose="bag" />
      <Figure x={26} y={0} s={0.56} seed={302} kind="child" pose="point" />
    </g>
  );
}

/** Riverside tea stall: tin shed, steaming kettle, jars, bench, customers. */
function TeaStall({ x, y, s = 1, flip = false }: { x: number; y: number; s?: number; flip?: boolean }) {
  const lang = useIllusLang();
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -s : s} ${s})`}>
      <ellipse cx="0" cy="2" rx="54" ry="5" fill={C.navy} opacity={0.18} />
      <rect x="-42" y="-52" width="84" height="52" fill="#8A6A4E" />
      <rect x="-42" y="-52" width="84" height="52" fill={C.navy} opacity={0.14} />
      {[-30, -14, 2, 18, 32].map((lx) => (
        <line key={lx} x1={lx} y1="-52" x2={lx} y2="0" stroke="#6B4E34" strokeWidth="2.6" opacity={0.7} />
      ))}
      <path d="M-54 -50 L0 -74 L54 -50 L46 -46 L0 -64 L-46 -46 Z" fill="#5C7A8A" />
      {[-36, -20, -4, 12, 28].map((lx) => (
        <line key={lx} x1={lx} y1={-52 - (44 - Math.abs(lx)) * 0.42} x2={lx} y2="-48"
          stroke={C.white} strokeOpacity={0.35} strokeWidth="2.2" />
      ))}
      <rect x="-39" y="-64" width="78" height="15" rx="3.5" fill={C.red} />
      <text x="0" y="-52.5" textAnchor="middle" fontSize="10.5" fontWeight="700" fill={C.white} style={BN}>
        {lang === "bn" ? "চা স্টল" : "TEA STALL"}
      </text>
      {/* counter with kettle, jars, bananas */}
      <rect x="-40" y="-26" width="80" height="7" rx="2.5" fill="#5C4020" />
      <rect x="-38" y="-19" width="6" height="19" fill="#4E3420" />
      <rect x="32" y="-19" width="6" height="19" fill="#4E3420" />
      <g>
        <path d="M-30 -26 l2.5 -11 h11 l2.5 11 Z" fill="#B9C9D6" />
        <path d="M-16.5 -34 q6 -1 5 4" fill="none" stroke="#8FA6B8" strokeWidth="2.2" />
        <path d="M-27 -37 q2 -4 5 -4.4" fill="none" stroke="#5A6E7E" strokeWidth="2" />
        <g className="lb-smoke"><ellipse cx="-24" cy="-46" rx="6" ry="3.6" fill={C.white} opacity={0.65} /></g>
        <circle cx="-24" cy="-28.5" r="3" fill="#E4572E" opacity={0.85} />
      </g>
      {[-6, 6, 18].map((jx, i) => (
        <g key={jx}>
          <rect x={jx} y="-40" width="10" height="14" rx="2.5" fill="#DCEBF6" opacity={0.75} />
          <rect x={jx + 1.5} y={-34 + (i % 2) * 2} width="7" height={7 - (i % 2) * 2} rx="1.6"
            fill={["#D4820A", "#B03A5B", "#1E7A5A"][i]} opacity={0.9} />
          <rect x={jx - 0.5} y="-42.5" width="11" height="3.4" rx="1.6" fill={C.red} />
        </g>
      ))}
      <g stroke="#D9B96A" strokeWidth="3" strokeLinecap="round" fill="none">
        <path d="M36 -48 q-3 9 -8 12" /><path d="M38 -48 q0 10 -4 14" /><path d="M40 -48 q3 9 0 14" />
      </g>
      {/* bench + customers */}
      <rect x="-34" y="-8" width="52" height="5" rx="2.4" fill="#6B4A30" />
      <Figure x={-20} y={-9} s={0.86} seed={311} pose="sit" />
      <Figure x={2} y={-9} s={0.84} seed={312} pose="sit" flip />
      <Figure x={30} y={0} s={0.92} seed={313} pose="tea" />
    </g>
  );
}

/** Rickshaw van loaded with sacks, puller at the handlebars. */
function RickshawVan({ x, y, s = 1, flip = false }: { x: number; y: number; s?: number; flip?: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -s : s} ${s})`}>
      <ellipse cx="6" cy="2" rx="62" ry="5" fill={C.navy} opacity={0.18} />
      <g stroke="#22384C" strokeWidth="3.4" fill="none">
        <circle cx="-34" cy="-15" r="15" />
        <circle cx="38" cy="-15" r="15" />
      </g>
      <g stroke="#5A6E7E" strokeWidth="1.8">
        {[-34, 38].map((cx) => (
          <g key={cx}>
            <line x1={cx - 13} y1="-15" x2={cx + 13} y2="-15" />
            <line x1={cx} y1="-28" x2={cx} y2="-2" />
            <line x1={cx - 9} y1="-24" x2={cx + 9} y2="-6" />
            <line x1={cx - 9} y1="-6" x2={cx + 9} y2="-24" />
          </g>
        ))}
      </g>
      <rect x="-52" y="-38" width="104" height="9" rx="3" fill="#7A5A34" />
      {[-44, -22, 0, 22, 42].map((lx) => (
        <line key={lx} x1={lx} y1="-38" x2={lx} y2="-29" stroke="#5C4020" strokeWidth="2.4" />
      ))}
      <path d="M-46 -38 Q-40 -58 -18 -57 Q2 -58 4 -38 Z" fill="#C9B18A" />
      <path d="M-2 -38 Q4 -54 24 -53 Q42 -54 44 -38 Z" fill="#B89A6E" />
      <path d="M-30 -56 Q-14 -66 2 -57 Q-12 -50 -30 -56 Z" fill="#D8C49C" />
      <g stroke="#A68B5E" strokeWidth="2.2" fill="none">
        <path d="M-44 -46 Q-20 -40 2 -46" /><path d="M2 -45 Q22 -40 42 -45" />
      </g>
      <line x1="52" y1="-34" x2="74" y2="-26" stroke="#33506E" strokeWidth="4" strokeLinecap="round" />
      <line x1="74" y1="-26" x2="74" y2="-34" stroke="#33506E" strokeWidth="3.4" strokeLinecap="round" />
      <Figure x={86} y={0} s={0.96} seed={321} pose="stand" flip />
    </g>
  );
}

/** Green CNG auto-rickshaw waiting at the ghat. */
function AutoRickshaw({ x, y, s = 1, flip = false }: { x: number; y: number; s?: number; flip?: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -s : s} ${s})`}>
      <ellipse cx="0" cy="2" rx="50" ry="5" fill={C.navy} opacity={0.2} />
      <path d="M-44 -6 L-40 -44 Q-38 -58 -22 -60 L22 -60 Q40 -58 44 -40 L46 -6 Z" fill="#1E7A5A" />
      <path d="M-44 -6 L-40 -44 Q-38 -58 -22 -60 L-8 -60 L-10 -6 Z" fill={C.white} opacity={0.16} />
      <path d="M14 -54 L30 -54 Q38 -52 40 -38 L14 -38 Z" fill="#14344F" />
      <path d="M-34 -54 L6 -54 L6 -38 L-36 -38 Z" fill="#2E4A5E" />
      <path d="M-30 -38 L-12 -54 h8 L-22 -38 Z" fill={C.white} opacity={0.22} />
      <Figure x={-16} y={-34} s={0.62} seed={331} pose="sit" />
      <rect x="-46" y="-24" width="94" height="5" fill={C.gold} opacity={0.9} />
      <circle cx="42" cy="-28" r="4.4" fill="#FFE9B8" />
      <circle cx="-30" cy="-8" r="10" fill="#191D20" /><circle cx="-30" cy="-8" r="4.4" fill="#B9C9D6" />
      <circle cx="32" cy="-8" r="10" fill="#191D20" /><circle cx="32" cy="-8" r="4.4" fill="#B9C9D6" />
    </g>
  );
}

/** Brick kiln with smoking chimney and stacked bricks — a riverbank staple. */
function BrickKiln({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <ellipse cx="0" cy="2" rx="76" ry="5.5" fill={C.navy} opacity={0.16} />
      <g fill="#9AA7B2">
        {([[66, -168, 11, 0.5, 0], [50, -182, 16, 0.4, 0.9], [26, -194, 21, 0.3, 1.8],
          [-4, -202, 26, 0.2, 2.7]] as [number, number, number, number, number][]).map(([cx, cy, r, op, d], i) => (
          <g key={i} className="lb-smoke" style={{ animationDelay: `${d}s` }}>
            <ellipse cx={cx} cy={cy} rx={r * 1.4} ry={r * 0.66} opacity={op} />
          </g>
        ))}
      </g>
      <path d="M56 0 L62 -158 L80 -158 L86 0 Z" fill="#A8543C" />
      <path d="M56 0 L62 -158 L68 -158 L66 0 Z" fill={C.white} opacity={0.16} />
      {[-140, -116, -92, -68, -44, -20].map((by) => (
        <line key={by} x1={58 + (by + 158) * 0.02} y1={by} x2={84 - (by + 158) * 0.02} y2={by}
          stroke="#7E3B28" strokeWidth="3" opacity={0.65} />
      ))}
      <rect x="59" y="-164" width="24" height="8" rx="2.5" fill="#5C3428" />
      <path d="M-72 0 L-58 -34 L34 -34 L50 0 Z" fill="#B86244" />
      <path d="M-72 0 L-58 -34 L-30 -34 L-36 0 Z" fill={C.navy} opacity={0.14} />
      <path d="M-14 0 v-20 a11 11 0 0 1 22 0 v20 Z" fill="#3A241C" />
      <circle cx="-3" cy="-8" r="5" fill="#E4572E" opacity={0.8} className="lb-twinkle" />
      {[-64, -40, 18].map((bx, i) => (
        <g key={bx}>
          {[0, 1, 2].map((row) => (
            <g key={row}>
              {[0, 1, 2].map((col) => (
                <rect key={col} x={bx + col * 13 + (row % 2) * 5} y={-8 - row * 7.5} width="12" height="6.6"
                  fill={(row + col + i) % 2 ? "#A8543C" : "#BE6A4A"} />
              ))}
            </g>
          ))}
        </g>
      ))}
    </g>
  );
}

/** Lattice transmission pylon carrying lines across the river. */
function TransmissionPylon({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} stroke="#3D4E5E" strokeLinecap="round" fill="none">
      <path d="M-30 0 L-7 -148 M30 0 L7 -148" strokeWidth="5" />
      <path d="M-24 -36 L24 -36 M-19 -72 L19 -72 M-14 -108 L14 -108" strokeWidth="3.6" />
      <path d="M-27 -18 L21 -54 M27 -18 L-21 -54 M-21 -54 L16 -90 M21 -54 L-16 -90 M-16 -90 L11 -126 M16 -90 L-11 -126" strokeWidth="2.8" />
      <path d="M-52 -138 L52 -138 M-44 -122 L44 -122" strokeWidth="4.4" />
      <path d="M-7 -148 L0 -162 L7 -148" strokeWidth="4" />
      <g strokeWidth="3">
        <path d="M-52 -138 v12 M52 -138 v12 M-44 -122 v11 M44 -122 v11" />
      </g>
    </g>
  );
}

/** Sand dredger: barge, crane arm, discharge pipe and sand heap. */
function Dredger({ x, y, s = 1, flip = false }: { x: number; y: number; s?: number; flip?: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -s : s} ${s})`}>
      <ellipse cx="80" cy="26" rx="96" ry="7" fill="#04263F" opacity={0.24} />
      <g fill={C.white} opacity={0.75}>
        <ellipse cx="168" cy="22" rx="30" ry="5" className="lb-bowfoam" />
        <ellipse cx="-8" cy="24" rx="26" ry="4.6" className="lb-bowfoam" style={{ animationDelay: "0.8s" }} />
      </g>
      <path d="M0 0 H172 L156 24 H16 Z" fill="#33506E" />
      <path d="M0 0 H172 L166 9 H6 Z" fill="#8A4B3A" />
      <path d="M52 0 Q84 -30 118 0 Z" fill="#E3CD96" />
      <path d="M52 0 Q84 -30 118 0 L96 0 Q82 -16 70 0 Z" fill="#CDB27C" />
      <rect x="8" y="-30" width="36" height="30" rx="3" fill="#E8EEF2" />
      <rect x="13" y="-25" width="12" height="11" fill="#14344F" />
      <rect x="29" y="-25" width="11" height="11" fill="#2E4A5E" />
      <rect x="5" y="-36" width="42" height="7" rx="3" fill="#8A4B3A" />
      <line x1="128" y1="0" x2="128" y2="-58" stroke="#22384C" strokeWidth="6" strokeLinecap="round" />
      <line x1="128" y1="-54" x2="188" y2="-16" stroke="#22384C" strokeWidth="5" strokeLinecap="round" />
      <line x1="128" y1="-58" x2="96" y2="-34" stroke="#5A6E7E" strokeWidth="2.6" />
      <line x1="176" y1="-24" x2="176" y2="-6" stroke="#5A6E7E" strokeWidth="2.6" />
      <path d="M166 -6 h20 l-4 12 h-12 Z" fill="#4E3420" />
      <path d="M140 2 Q176 16 214 30" fill="none" stroke="#7A8A96" strokeWidth="8" strokeLinecap="round" />
      <path d="M140 2 Q176 16 214 30" fill="none" stroke="#A9BCCB" strokeWidth="3" strokeLinecap="round" strokeDasharray="7 9" />
      <Figure x={64} y={0} s={0.86} seed={341} pose="stand" />
    </g>
  );
}

/** Long sand barge with heaped cargo and a small stern cabin. */
function SandBarge({ x, y, s = 1, flip = false }: { x: number; y: number; s?: number; flip?: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -s : s} ${s})`}>
      <ellipse cx="118" cy="28" rx="132" ry="7.5" fill="#04263F" opacity={0.24} />
      <g fill={C.white}>
        {[0, 1].map((i) => (
          <ellipse key={i} cx={8 - i * 8} cy={24 + i * 4} rx={36} ry={5.5}
            className="lb-wake" style={{ animationDelay: `${i * 1.1}s`, animationDuration: "3s" }} />
        ))}
        <ellipse cx="240" cy="24" rx="28" ry="5.5" className="lb-bowfoam" />
      </g>
      <g className="lb-bob" style={{ animationDuration: "6.5s" }}>
        <path d="M0 0 H246 L228 26 H20 Z" fill="#24425F" />
        <path d="M0 0 H246 L240 9 H7 Z" fill="#8A4B3A" />
        {[34, 92, 150].map((mx, i) => (
          <g key={mx}>
            <path d={`M${mx} 0 Q${mx + 26} ${-30 - (i % 2) * 7} ${mx + 54} 0 Z`} fill="#E3CD96" />
            <path d={`M${mx} 0 Q${mx + 26} ${-30 - (i % 2) * 7} ${mx + 54} 0 L${mx + 36} 0 Q${mx + 26} -16 ${mx + 16} 0 Z`}
              fill="#CDB27C" />
          </g>
        ))}
        <rect x="204" y="-34" width="34" height="34" rx="3" fill="#E8EEF2" />
        <rect x="209" y="-28" width="11" height="11" fill="#14344F" />
        <rect x="224" y="-28" width="10" height="11" fill="#2E4A5E" />
        <rect x="201" y="-40" width="40" height="7" rx="3" fill="#33506E" />
        <line x1="221" y1="-40" x2="221" y2="-58" stroke="#22384C" strokeWidth="3.4" strokeLinecap="round" />
        <path d="M221 -57 L239 -52 L221 -46 Z" fill="#006A4E" className="lb-flag" />
        <Figure x={196} y={0} s={0.84} seed={351} pose="stand" />
        {[26, 78, 130, 182].map((cx) => (
          <g key={cx}>
            <line x1={cx} y1="2" x2={cx} y2="11" stroke="#5A4632" strokeWidth="2.4" />
            <circle cx={cx} cy={17} r={7} fill="none" stroke="#191D20" strokeWidth={4.6} />
          </g>
        ))}
      </g>
    </g>
  );
}

/** Bamboo fishing-net poles with a sagging mesh net in the shallows. */
function FishingNet({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <ellipse cx="0" cy="8" rx="74" ry="7" fill="#04263F" opacity={0.2} />
      <g stroke="#6B4A30" strokeLinecap="round">
        <line x1="-58" y1="10" x2="-50" y2="-64" strokeWidth="5" />
        <line x1="58" y1="10" x2="50" y2="-64" strokeWidth="5" />
        <line x1="0" y1="12" x2="0" y2="-44" strokeWidth="4" />
      </g>
      <path d="M-50 -64 Q0 -44 50 -64 L44 2 Q0 14 -44 2 Z" fill="#DCEBF6" opacity={0.3} />
      <g stroke="#EAF4FA" strokeWidth="1.5" opacity={0.75}>
        {[-40, -28, -16, -4, 8, 20, 32, 42].map((lx) => (
          <path key={lx} d={`M${lx} ${-58 + Math.abs(lx) * 0.28} L${lx * 0.88} 4`} fill="none" />
        ))}
        {[-48, -34, -20, -6].map((ly) => (
          <path key={ly} d={`M-47 ${ly} Q0 ${ly + 13} 47 ${ly}`} fill="none" />
        ))}
      </g>
      <path d="M-50 -64 Q0 -44 50 -64" fill="none" stroke="#8A6238" strokeWidth="3.4" />
      {[-36, -12, 12, 36].map((fx) => (
        <circle key={fx} cx={fx} cy={-56 + Math.abs(fx) * 0.3} r="3.6" fill="#E4572E" />
      ))}
      <ellipse cx="-58" cy="12" rx="17" ry="4" fill={C.white} opacity={0.45} className="lb-bowfoam" />
      <ellipse cx="58" cy="12" rx="17" ry="4" fill={C.white} opacity={0.45} className="lb-bowfoam" style={{ animationDelay: "0.7s" }} />
    </g>
  );
}

/** Grazing cow on the char. */
function Cow({ x, y, s = 1, flip = false }: { x: number; y: number; s?: number; flip?: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -s : s} ${s})`}>
      <ellipse cx="2" cy="2" rx="42" ry="5" fill={C.navy} opacity={0.18} />
      <g stroke="#6E4A34" strokeWidth="6" strokeLinecap="round">
        <line x1="-26" y1="-26" x2="-27" y2="-2" /><line x1="-16" y1="-26" x2="-15" y2="-2" />
        <line x1="20" y1="-26" x2="19" y2="-2" /><line x1="30" y1="-26" x2="31" y2="-2" />
      </g>
      <path d="M-38 -52 Q-40 -30 -24 -26 L28 -26 Q42 -28 40 -46 Q38 -60 20 -61 L-22 -61 Q-36 -60 -38 -52 Z" fill="#8A5A40" />
      <path d="M-38 -52 Q-40 -30 -24 -26 L-6 -26 Q-14 -44 -10 -61 L-22 -61 Q-36 -60 -38 -52 Z" fill="#F0E6DA" opacity={0.9} />
      <ellipse cx="16" cy="-44" rx="13" ry="10" fill="#F0E6DA" opacity={0.85} />
      <path d="M-8 -61 Q0 -70 10 -61 Q2 -57 -8 -61 Z" fill="#75502F" />
      <path d="M38 -56 Q52 -50 54 -36 Q55 -26 46 -24 Q38 -26 36 -36 Z" fill="#8A5A40" />
      <ellipse cx="50" cy="-27" rx="7" ry="5.6" fill="#C9A189" />
      <circle cx="44" cy="-44" r="2.2" fill="#241A12" />
      <path d="M36 -58 Q30 -66 24 -65 M44 -58 Q46 -67 52 -68" fill="none" stroke="#E8DCC2" strokeWidth="3.6" strokeLinecap="round" />
      <ellipse cx="32" cy="-52" rx="7" ry="3.6" fill="#75502F" transform="rotate(-24 32 -52)" />
      <path d="M-38 -54 Q-48 -36 -44 -16" fill="none" stroke="#6E4A34" strokeWidth="4" strokeLinecap="round" />
      <ellipse cx="-44" cy="-12" rx="4" ry="7" fill="#4E3420" />
    </g>
  );
}

/** Hawker with a shoulder pole and two baskets. */
function Hawker({ x, y, s = 1, seed = 361 }: { x: number; y: number; s?: number; seed?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <line x1="-34" y1="-42" x2="34" y2="-36" stroke="#6B4A30" strokeWidth="3.6" strokeLinecap="round" />
      {[-30, 30].map((bx, i) => (
        <g key={bx}>
          <line x1={bx} y1={i ? -36.6 : -41.4} x2={bx - 9} y2="-26" stroke="#5A4632" strokeWidth="1.8" />
          <line x1={bx} y1={i ? -36.6 : -41.4} x2={bx + 9} y2="-26" stroke="#5A4632" strokeWidth="1.8" />
          <path d={`M${bx - 12} -26 h24 l-4 13 h-16 Z`} fill="#A67C4E" />
          <path d={`M${bx - 11} -21 h22 M${bx - 9} -16 h18`} stroke="#7A5A34" strokeWidth="2" />
          <ellipse cx={bx} cy="-27.5" rx="11" ry="4.6" fill={i ? "#E8A13A" : "#57AC7B"} />
          <circle cx={bx - 5} cy="-29" r="3.4" fill={i ? "#F2B95C" : "#74BE93"} />
          <circle cx={bx + 4} cy="-29.5" r="3.2" fill={i ? "#D4820A" : "#3E9468"} />
        </g>
      ))}
      <Figure x={0} y={0} s={0.98} seed={seed} pose="stand" />
    </g>
  );
}

/* ---------------------------------- water -------------------------------- */

/**
 * River surface texture: many short horizontal glints, denser and longer
 * toward the viewer, with a warm glitter column under the sun.
 */
function WaterTexture({ y0, y1, w, seed = 1, sunX, tone = "day" }: {
  y0: number; y1: number; w: number; seed?: number; sunX?: number;
  tone?: "day" | "dawn" | "dusk";
}) {
  const r = rng(seed * 6151 + 3);
  const rows: ReactNode[] = [];
  const rowCount = 13;
  for (let i = 0; i < rowCount; i++) {
    const t = i / (rowCount - 1);
    const y = y0 + 8 + t * (y1 - y0 - 16);
    const count = Math.round((w / 95) * (0.7 + t * 0.7));
    for (let j = 0; j < count; j++) {
      const x = r() * w;
      const len = 12 + r() * (26 + t * 60);
      const nearSun = sunX !== undefined && Math.abs(x - sunX) < 90 + t * 130;
      const warm = nearSun || tone === "dawn";
      rows.push(
        <rect key={`${i}-${j}`} x={x} y={y + r() * 5} width={len} height={1.8 + t * 2.2} rx={1.6}
          fill={warm ? "#F6C177" : tone === "dusk" ? "#9FC6E4" : "#D8EEFB"}
          opacity={(nearSun ? 0.5 : 0.16) + r() * 0.3}
          className={r() > 0.72 ? "lb-twinkle" : undefined}
          style={{ animationDelay: `${r() * 2.6}s` }} />,
      );
    }
    // darker trough strokes between glints for wave relief
    for (let j = 0; j < count / 2; j++) {
      rows.push(
        <rect key={`d${i}-${j}`} x={r() * w} y={y + 4 + r() * 6} width={20 + r() * 55}
          height={2 + t * 2} rx={1.6} fill="#06283F" opacity={0.1 + r() * 0.13} />,
      );
    }
  }
  return <g>{rows}</g>;
}

function FlowLines({ y, count = 3, gap = 34, opacity = 0.3, w = 900, slow = false, seed = 0 }: {
  y: number; count?: number; gap?: number; opacity?: number; w?: number; slow?: boolean; seed?: number;
}) {
  return (
    <g fill="none" stroke={C.white} strokeLinecap="round">
      {Array.from({ length: count }, (_, i) => {
        const dash = 46 + ((i * 29 + seed * 13) % 44);
        return (
          <line key={i} x1={-60} y1={y + i * gap} x2={w} y2={y + i * gap}
            strokeWidth={4.2 - i * 0.7} opacity={opacity - i * 0.06}
            strokeDasharray={`${dash} ${120 - dash}`}
            className={slow ? "lb-flow-slow" : "lb-flow"}
            style={{ animationDelay: `${-i * 0.9}s` }} />
        );
      })}
    </g>
  );
}

function wavePath(y: number, amp: number, width = 1900): string {
  let d = `M-200 ${y} q25 ${-amp} 50 0`;
  for (let x = -150; x < width; x += 50) d += " t50 0";
  return d;
}

function WaveRow({ y, amp = 7, opacity = 0.3, width = 5, fast = false, delay = 0 }: {
  y: number; amp?: number; opacity?: number; width?: number; fast?: boolean; delay?: number;
}) {
  return (
    <path d={wavePath(y, amp)} fill="none" stroke={C.white} strokeWidth={width}
      strokeLinecap="round" opacity={opacity}
      className={fast ? "lb-wave-fast" : "lb-wave"} style={{ animationDelay: `${delay}s` }} />
  );
}

function Sun({ x, y, r = 42, core = "#F7CE7B" }: { x: number; y: number; r?: number; core?: string }) {
  return (
    <g>
      <circle cx={x} cy={y} r={r * 3.1} fill={core} opacity={0.1} />
      <circle cx={x} cy={y} r={r * 2.1} fill={core} opacity={0.15} />
      <circle cx={x} cy={y} r={r * 1.45} fill={core} opacity={0.24} />
      <circle cx={x} cy={y} r={r} fill={core} />
      <circle cx={x - r * 0.22} cy={y - r * 0.22} r={r * 0.72} fill="#FFF3D6" opacity={0.85} />
    </g>
  );
}

function Moon({ x, y, r = 28 }: { x: number; y: number; r?: number }) {
  return (
    <g>
      <circle cx={x} cy={y} r={r * 2.2} fill={C.goldSoft} opacity={0.1} />
      <circle cx={x} cy={y} r={r * 1.5} fill={C.goldSoft} opacity={0.16} />
      <circle cx={x} cy={y} r={r} fill="#F6ECD2" />
      <circle cx={x - r * 0.34} cy={y - r * 0.18} r={r * 0.17} fill="#E2D0A8" />
      <circle cx={x + r * 0.28} cy={y + r * 0.34} r={r * 0.12} fill="#E2D0A8" />
      <circle cx={x + r * 0.42} cy={y - r * 0.4} r={r * 0.09} fill="#E2D0A8" />
    </g>
  );
}

function Stars({ seed = 1, count = 34, w = 800, h = 240 }: {
  seed?: number; count?: number; w?: number; h?: number;
}) {
  const r = rng(seed * 271 + 9);
  return (
    <g fill={C.white}>
      {Array.from({ length: count }, (_, i) => (
        <circle key={i} cx={r() * w} cy={r() * h} r={0.9 + r() * 1.7}
          opacity={0.45 + r() * 0.55} className="lb-twinkle"
          style={{ animationDelay: `${r() * 2.8}s` }} />
      ))}
    </g>
  );
}

/* ------------------------------- the launch ------------------------------ */

function Railing({ x, y, w, color = "#33506E" }: { x: number; y: number; w: number; color?: string }) {
  return (
    <g stroke={color} strokeLinecap="round" opacity={0.88}>
      <line x1={x} y1={y} x2={x + w} y2={y} strokeWidth={2.4} />
      <line x1={x} y1={y + 7} x2={x + w} y2={y + 7} strokeWidth={1.7} />
      {Array.from({ length: Math.floor(w / 15) + 1 }, (_, i) => (
        <line key={i} x1={x + i * 15} y1={y} x2={x + i * 15} y2={y + 14} strokeWidth={1.7} />
      ))}
    </g>
  );
}

function LifeRing({ cx, cy, r = 10 }: { cx: number; cy: number; r?: number }) {
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="#F4F6F8" strokeWidth={r * 0.52} />
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="#E4572E" strokeWidth={r * 0.52}
        strokeDasharray={`${r * 1.05} ${r * 0.52}`} transform={`rotate(24 ${cx} ${cy})`} />
      <circle cx={cx} cy={cy} r={r * 0.72} fill="none" stroke={C.navy} strokeOpacity={0.18} strokeWidth={1.4} />
    </g>
  );
}

/** One deck's row of arched balcony openings with people inside. */
function ArchRow({ x, y, h, count, step, archW, seed, lit, uid }: {
  x: number; y: number; h: number; count: number; step: number; archW: number;
  seed: number; lit?: boolean; uid: string;
}) {
  const r = rng(seed * 8191 + 11);
  const curtains = ["#B03A5B", "#2471A3", "#1E7A5A", "#D4820A", "#7D3C98"];
  return (
    <g>
      {Array.from({ length: count }, (_, i) => {
        const wx = x + i * step;
        const warm = lit && r() > 0.24;
        const hasPerson = r() > 0.42;
        const curtain = r() > 0.62;
        const arch = `M${wx} ${y + h} v${-h + archW / 2} a${archW / 2} ${archW / 2} 0 0 1 ${archW} 0 v${h - archW / 2} Z`;
        return (
          <g key={i}>
            <path d={arch} fill={warm ? `url(#archLit-${uid})` : `url(#archIn-${uid})`} />
            <path d={arch} fill="none" stroke="#A9BCCB" strokeWidth={1.6} />
            <path d={`M${wx + 2} ${y + h} v${-h + archW / 2 + 2} a${archW / 2 - 2} ${archW / 2 - 2} 0 0 1 ${archW - 4} 0`}
              fill="none" stroke={C.navy} strokeOpacity={0.28} strokeWidth={2.6} />
            {curtain && (
              <path d={`M${wx + 2} ${y + h} v${-h + archW / 2 + 3} q${archW * 0.24} 6 ${archW * 0.3} ${h * 0.34} l0 ${h * 0.5} Z`}
                fill={curtains[Math.floor(r() * curtains.length)]} opacity={0.88} />
            )}
            {hasPerson && <Bust x={wx + archW / 2 + (r() * 6 - 3)} y={y + h - 1} s={h / 30} seed={seed * 100 + i * 17} />}
            {!warm && (
              <path d={`M${wx + 4} ${y + h} L${wx + archW * 0.62} ${y + 3} L${wx + archW * 0.8} ${y + 3} L${wx + archW * 0.34} ${y + h} Z`}
                fill={C.white} opacity={0.1} />
            )}
          </g>
        );
      })}
      <Railing x={x - 5} y={y + h - 13} w={count * step - (step - archW) + 10} />
    </g>
  );
}

/**
 * The flagship vessel, modelled on Parabat/Surovi-class launches: three
 * white decks of arched balconies with passengers, red route banner, bridge
 * with tinted glass and name board, funnel smoke, tire fenders, rust
 * streaks, teal bottom paint, churned wake and a shimmering reflection.
 * Local canvas ≈ 660 × 300, waterline at y = 212, mast top at y = -70.
 */
function LaunchShip({ x, y, s = 1, flip = false, lit = false, accent = C.ocean,
  bobDelay = 0, still = false, seedName = "meghna", nameIdx, routeIdx, identity, flagship = false }: {
  x: number; y: number; s?: number; flip?: boolean; lit?: boolean; accent?: string;
  bobDelay?: number; still?: boolean; seedName?: string; nameIdx?: number; routeIdx?: number;
  identity?: ShipIdentity; flagship?: boolean;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const illusLang = useIllusLang();
  const h = hashSeed(seedName);
  const [genBn, genEn] = SHIP_NAMES[(nameIdx ?? h) % SHIP_NAMES.length] as [string, string];
  // Only the main hero flagship carries the Sajid name (MV Sajid). Every
  // other animation board is cleaned of it, whatever name was passed in.
  const clean = (t: string) => flagship ? t
    : t.replace(/সাজিদ/g, "মেঘনা").replace(/sajid/gi, (m) => m === m.toUpperCase() ? "MEGHNA" : "Meghna");
  const rawNameBn = clean(identity?.nameBn ?? genBn);
  const rawNameEn = clean(identity?.nameEn ?? genEn);
  const verbatim = identity?.verbatim ?? false;
  // Boards follow the interface language; company-entered text is verbatim.
  const enBoards = !flagship && illusLang === "en" && !verbatim;
  const nameBn = enBoards && rawNameEn ? rawNameEn : rawNameBn;
  const nameEn = flagship ? rawNameEn : "";
  const route = clean(enBoards
    ? (identity?.routeEn ?? (SHIP_ROUTES_EN[(routeIdx ?? h) % SHIP_ROUTES_EN.length] as string))
    : (identity?.routeBn ?? (SHIP_ROUTES[(routeIdx ?? h) % SHIP_ROUTES.length] as string)));
  const company = clean(identity?.company ?? (flagship
    ? "মেসার্স সাজিদ শিপিং লাইন্স"
    : enBoards
      ? `M/S ${(rawNameEn || "MEGHNA").split(/[\s-–]/)[0]} SHIPPING LINES`
      : `মেসার্স ${rawNameBn.split(/[\s-–]/)[0]} শিপিং লাইন্স`));
  const registryBn = flagship || illusLang === "bn";
  const hull = "M26 158 L512 158 C564 158 606 176 630 198 C612 208 586 212 552 212 L98 212 C58 212 34 194 26 158 Z";
  const roofPeople: [number, "man" | "woman" | "child", "rail" | "phone" | "bag" | "stand" | "point"][] = [
    [118, "man", "rail"], [142, "woman", "rail"], [176, "man", "phone"], [208, "child", "point"],
    [232, "woman", "rail"], [268, "man", "bag"], [300, "man", "rail"], [330, "woman", "phone"],
    [392, "man", "stand"], [414, "woman", "rail"],
  ];
  const deckBody = (dx: number, dy: number, dw: number, dh: number) => (
    <g>
      <rect x={dx} y={dy} width={dw} height={dh} rx={9} fill={`url(#deckG-${uid})`} />
      <rect x={dx + dw - 26} y={dy} width={26} height={dh} rx={9} fill={C.white} opacity={0.35} />
      <rect x={dx} y={dy} width={17} height={dh} rx={8} fill={C.navy} opacity={0.1} />
      <rect x={dx} y={dy + dh - 5} width={dw} height={5} fill={C.navy} opacity={0.16} />
      <rect x={dx} y={dy} width={dw} height={dh} rx={9} fill="none" stroke="#9FB4C6" strokeWidth={1.6} />
    </g>
  );
  const bulbs = (bx: number, by: number, bw: number) =>
    lit ? (
      <g fill="#FFE9B8">
        {Array.from({ length: Math.floor(bw / 21) }, (_, i) => (
          <circle key={i} cx={bx + 10 + i * 21} cy={by} r={2.6} className="lb-twinkle"
            style={{ animationDelay: `${i * 0.22}s` }} />
        ))}
      </g>
    ) : null;

  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -s : s} ${s})`}>
      <defs>
        <linearGradient id={`hullG-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FEFEFE" />
          <stop offset="52%" stopColor="#EAF2F8" />
          <stop offset="100%" stopColor="#B4CCDD" />
        </linearGradient>
        <linearGradient id={`deckG-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="58%" stopColor="#EEF4F9" />
          <stop offset="100%" stopColor="#C7D8E5" />
        </linearGradient>
        <linearGradient id={`archIn-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#2A4A66" />
          <stop offset="100%" stopColor="#0E2438" />
        </linearGradient>
        <linearGradient id={`archLit-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFE3A8" />
          <stop offset="100%" stopColor="#E8A94E" />
        </linearGradient>
        <linearGradient id={`glassG-${uid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#7FB8D8" />
          <stop offset="45%" stopColor="#1E4A68" />
          <stop offset="100%" stopColor="#0C2C44" />
        </linearGradient>
        <linearGradient id={`bottomG-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#2A7E7A" />
          <stop offset="100%" stopColor="#123F45" />
        </linearGradient>
        <filter id={`soft-${uid}`} x="-20%" y="-40%" width="140%" height="180%">
          <feGaussianBlur stdDeviation="3.2" />
        </filter>
        <clipPath id={`hullC-${uid}`}><path d={hull} /></clipPath>
      </defs>

      {/* reflection: broken colour streaks under the hull */}
      <g className="lb-reflect" filter={`url(#soft-${uid})`}>
        <path d="M40 216 H590 L548 246 H96 Z" fill={C.white} opacity={0.5} />
        <rect x="70" y="222" width="430" height="6" rx="3" fill="#DCEBF6" opacity={0.75} />
        <rect x="96" y="232" width="360" height="5" rx="2.5" fill={C.red} opacity={0.5} />
        <rect x="130" y="241" width="300" height="5" rx="2.5" fill="#2A7E7A" opacity={0.65} />
        <rect x="180" y="250" width="220" height="4" rx="2" fill={C.goldLit} opacity={0.55} />
      </g>
      <ellipse cx="322" cy="217" rx="296" ry="10" fill="#04263F" opacity={0.28} filter={`url(#soft-${uid})`} />

      {/* trailing wake: V arms + churned foam astern */}
      {!still && (
        <g fill="none" stroke={C.white} strokeLinecap="round">
          <path d="M44 202 L-250 160" strokeWidth={5} opacity={0.42} strokeDasharray="36 28" className="lb-flow" />
          <path d="M44 210 L-260 248" strokeWidth={5} opacity={0.36} strokeDasharray="32 32" className="lb-flow" style={{ animationDelay: "-1.2s" }} />
          <path d="M30 207 L-290 207" strokeWidth={8} opacity={0.3} strokeDasharray="48 36" className="lb-flow" style={{ animationDelay: "-0.6s" }} />
          <path d="M52 196 L-170 172" strokeWidth={3.4} opacity={0.34} strokeDasharray="22 30" className="lb-flow" style={{ animationDelay: "-1.8s" }} />
          <path d="M52 214 L-180 236" strokeWidth={3.4} opacity={0.3} strokeDasharray="22 30" className="lb-flow" style={{ animationDelay: "-0.3s" }} />
        </g>
      )}
      {!still && (
        <g fill={C.white}>
          {[0, 1, 2, 3].map((i) => (
            <ellipse key={i} cx={18 - i * 10} cy={206 + (i % 2) * 5} rx={44} ry={7.5}
              className="lb-wake" style={{ animationDelay: `${i * 0.65 + bobDelay}s` }} />
          ))}
          <ellipse cx="-6" cy="209" rx="58" ry="9" opacity={0.55} className="lb-bowfoam" />
          <ellipse cx="-44" cy="214" rx="42" ry="7" opacity={0.4} className="lb-bowfoam" style={{ animationDelay: "0.9s" }} />
          {[[6, 198, 4], [-14, 212, 3.4], [26, 214, 3], [-30, 202, 2.8], [-58, 208, 3.2], [-82, 213, 2.6]].map(([cx, cy, r], i) => (
            <circle key={`f${i}`} cx={cx} cy={cy} r={r} opacity={0.8} className="lb-bowfoam"
              style={{ animationDelay: `${i * 0.4 + bobDelay}s` }} />
          ))}
        </g>
      )}

      <g className={still ? undefined : "lb-sail"} style={{ animationDelay: `${bobDelay}s` }}>
        {/* funnel smoke drifting astern */}
        <g fill="#AEBBC7">
          {([[164, -30, 10, 0.5, 0], [142, -42, 15, 0.42, 0.8], [114, -53, 20, 0.33, 1.6],
            [80, -62, 25, 0.24, 2.4], [40, -69, 30, 0.16, 3.2]] as [number, number, number, number, number][]).map(([cx, cy, r, op, d], i) => (
            <g key={i} className="lb-smoke" style={{ animationDelay: `${d}s` }}>
              <ellipse cx={cx} cy={cy} rx={r * 1.35} ry={r * 0.72} opacity={op} />
              <ellipse cx={cx - r * 0.4} cy={cy - r * 0.3} rx={r * 0.8} ry={r * 0.5} opacity={op * 0.8} />
            </g>
          ))}
        </g>
        {/* auxiliary exhaust stack */}
        <g>
          <path d="M122 38 L125 2 L141 2 L144 38 Z" fill="#2A4258" />
          <ellipse cx="133" cy="2" rx="8" ry="3" fill="#0C1E30" />
          <g className="lb-smoke" style={{ animationDelay: "1.4s" }}>
            <ellipse cx="126" cy="-8" rx="13" ry="6" fill="#AEBBC7" opacity={0.4} />
          </g>
        </g>
        {/* funnel with Bangladesh-flag band and company medallion */}
        <g>
          <path d="M148 38 L152 -14 L196 -14 L200 38 Z" fill="#22384C" />
          <path d="M148 38 L152 -14 L166 -14 L164 38 Z" fill={C.white} opacity={0.14} />
          <rect x="150" y="-4" width="48" height="15" fill="#006A4E" />
          <circle cx="174" cy="3.5" r="5.6" fill="#F42A41" />
          <rect x="150" y="11" width="48" height="4" fill={C.gold} />
          <rect x="150" y="19" width="48" height="12" fill={accent} />
          <circle cx="174" cy="25" r="7.6" fill={C.white} />
          <path d="M168.5 27.5 q2.8 -3.4 5.5 0 t5.5 0" fill="none" stroke={accent} strokeWidth={2} strokeLinecap="round" />
          <path d="M170 22.5 h8 l1.8 -2.4 -.8 4.4 h-8 Z" fill={C.red} />
          <ellipse cx="174" cy="-14" rx="22" ry="5.5" fill="#0C1E30" />
          <path d="M160 -8 q3 22 1 40" stroke="#0C1E30" strokeOpacity={0.35} strokeWidth={5} fill="none" />
        </g>
        {/* red company banner across the top deck, as on real launches */}
        <g>
          <line x1="214" y1="36" x2="214" y2="-12" stroke="#33506E" strokeWidth={3.4} strokeLinecap="round" />
          <line x1="416" y1="36" x2="416" y2="-12" stroke="#33506E" strokeWidth={3.4} strokeLinecap="round" />
          <rect x="206" y="-16" width="218" height="24" rx="4" fill={C.red} />
          <rect x="206" y="-16" width="218" height="6" rx="3" fill={C.white} opacity={0.22} />
          <circle cx="222" cy="-4" r="7" fill={C.white} />
          <path d="M217.5 -2 q2.3 -2.8 4.5 0 t4.5 0" fill="none" stroke={C.ocean} strokeWidth={1.8} strokeLinecap="round" />
          <circle cx="408" cy="-4" r="7" fill={C.white} />
          <path d="M403.5 -2 q2.3 -2.8 4.5 0 t4.5 0" fill="none" stroke={C.ocean} strokeWidth={1.8} strokeLinecap="round" />
          <text x="315" y="1.5" textAnchor="middle" fontSize={company.length > 24 ? 12 : 14.5}
            fontWeight="700" fill={C.white} style={BN}
            {...(company.length > 26 ? { textLength: 196, lengthAdjust: "spacingAndGlyphs" as const } : {})}>
            {company}
          </text>
        </g>

        {/* open top deck: passengers, life rafts, AC boxes */}
        <rect x="104" y="24" width="34" height="13" rx="3" fill="#B9C9D6" />
        <path d="M108 28 h26 M108 32 h26" stroke="#8FA6B8" strokeWidth="2" />
        {roofPeople.map(([px, kind, pose], i) => (
          <Figure key={i} x={px} y={38} s={kind === "child" ? 0.66 : 0.98}
            seed={h % 97 + i * 31} kind={kind} pose={pose} flip={i % 4 === 3} />
        ))}
        {/* water drums, crates and stacked life jackets on the open deck */}
        {[58, 75].map((cx, i) => (
          <g key={cx}>
            <rect x={cx - 7} y={16} width={14} height={22} rx={3} fill={i ? "#2471A3" : "#1D6E8C"} />
            <path d={`M${cx - 7} 22 h14 M${cx - 7} 30 h14`} stroke="#0F4A63" strokeWidth={2.2} />
            <ellipse cx={cx} cy={16} rx={7} ry={2.6} fill="#7FB8D8" />
          </g>
        ))}
        <g>
          <rect x="84" y="22" width="20" height="16" rx="2" fill="#A67C4E" />
          <path d="M84 30 h20 M94 22 v16" stroke="#7A5A34" strokeWidth={2.2} />
          <rect x="88" y="9" width="16" height="13" rx="2" fill="#B98A5C" />
          <path d="M88 15.5 h16" stroke="#7A5A34" strokeWidth={2} />
        </g>
        {[0, 1, 2].map((i) => (
          <rect key={i} x={424} y={30 - i * 6} width={17} height={6.5} rx={3} fill="#E4572E" opacity={0.92 - i * 0.12} />
        ))}
        <Figure x={118} y={6} s={0.6} seed={h % 61 + 9} kind="child" pose="point" />
        <Figure x={356} y={38} s={0.94} seed={h % 67 + 4} pose="tea" />
        {[352, 394].map((cx) => (
          <g key={cx}>
            <rect x={cx - 17} y={22} width={34} height={15} rx={7.5} fill="#F4F6F8" stroke="#B9C9D6" strokeWidth={1.6} />
            <rect x={cx - 17} y={27.5} width={34} height={4} fill="#E4572E" />
            <path d={`M${cx - 12} 37 l4 -6 M${cx + 12} 37 l-4 -6`} stroke="#5A6E7E" strokeWidth={2.4} />
          </g>
        ))}

        {/* bridge deck */}
        <g>
          <rect x="428" y="-2" width="122" height="40" rx={8} fill={`url(#deckG-${uid})`} />
          <rect x="428" y="-2" width="122" height="40" rx={8} fill="none" stroke="#9FB4C6" strokeWidth={1.6} />
          <path d="M470 5 L530 5 L545 29 L470 29 Z" fill={lit ? `url(#archLit-${uid})` : `url(#glassG-${uid})`} />
          <rect x="437" y="5" width="27" height="24" rx="3" fill={lit ? `url(#archLit-${uid})` : `url(#glassG-${uid})`} />
          <Bust x={502} y={29} s={0.72} seed={h % 53 + 5} />
          <g stroke="#E8EEF2" strokeWidth={2.2} opacity={0.85}>
            <line x1="490" y1="5" x2="493" y2="29" /><line x1="512" y1="5" x2="518" y2="29" />
            <line x1="450" y1="5" x2="450" y2="29" />
          </g>
          <path d="M478 27 L488 12 M522 27 L528 13" stroke="#122E4A" strokeWidth={1.8} strokeLinecap="round" />
          <path d="M474 29 L516 5 L528 5 L492 29 Z" fill={C.white} opacity={0.16} />
          {/* roof slab + name board */}
          <rect x="420" y="-16" width="140" height="15" rx={6} fill="#122E4A" />
          <text x="490" y="-4.5" textAnchor="middle" fontSize={nameBn.length > 10 ? 10 : 12.5} fontWeight="700" fill={C.white} style={BN}
            {...(nameBn.length > 13 ? { textLength: 128, lengthAdjust: "spacingAndGlyphs" as const } : {})}>
            {nameBn}
          </text>
          {/* navigation lights */}
          <circle cx="552" cy="16" r="3.4" fill="#2ECC71" className={lit ? "lb-blink" : undefined} />
          <circle cx="426" cy="16" r="3.4" fill="#E74C3C" className={lit ? "lb-blink" : undefined} />
          {/* solar panel + loudspeakers on the bridge roof */}
          <g transform="rotate(-9 438 -22)">
            <rect x="420" y="-30" width="37" height="15" rx="2.5" fill="#14406B" />
            <path d="M429 -30 v15 M438 -30 v15 M447 -30 v15 M420 -22.5 h37" stroke="#3EA6E3" strokeWidth={1.6} opacity={0.8} />
          </g>
          <path d="M424 2 l-13 -6 v13 Z" fill="#B9C9D6" />
          <path d="M552 2 l13 -6 v13 Z" fill="#B9C9D6" />
          {/* radar dome, horn, searchlight */}
          <path d="M440 -16 a11 9 0 0 1 22 0 Z" fill="#E8EEF2" stroke="#B9C9D6" strokeWidth={1.4} />
          <path d="M532 -16 l14 -5 v9 Z" fill="#B9C9D6" />
          <circle cx="540" cy="-24" r="6" fill="#22384C" />
          <circle cx="542" cy="-24" r="3.6" fill={lit ? "#FFE9B8" : "#7FB8D8"} />
          {/* mast (plain pole, company pennant, no crossbar) */}
          <line x1="494" y1="-16" x2="494" y2="-68" stroke="#22384C" strokeWidth={4.4} strokeLinecap="round" />
          <g className="lb-radar">
            <rect x="474" y="-60" width="40" height="4.6" rx="2.3" fill="#E8EEF2" stroke="#B9C9D6" strokeWidth={1.2} />
          </g>
          <circle cx="494" cy="-57.6" r="3.6" fill="#33506E" />
          <line x1="522" y1="-16" x2="526" y2="-54" stroke="#22384C" strokeWidth={2.2} strokeLinecap="round" />
          <path d="M494 -66 L524 -58.5 L494 -50 Z" fill={C.gold} className="lb-flag" />
          <circle cx="494" cy="-71" r="10" fill={C.goldLit} opacity={0.32} className="lb-blink" />
          <circle cx="494" cy="-71" r="4.6" fill="#FFE9B8" className="lb-blink" />
          {/* bridge support pillars */}
          <rect x="536" y="38" width="7" height="38" fill="#D8E4EE" />
          <rect x="434" y="38" width="6" height="38" fill="#D8E4EE" />
        </g>

        {/* deck C (top cabin deck) */}
        {deckBody(84, 36, 428, 40)}
        <rect x="84" y="36" width="428" height="8" rx={4} fill={accent} />
        {bulbs(88, 40, 420)}
        <ArchRow x={104} y={47} h={25} count={10} step={38} archW={29} seed={h % 89 + 3} lit={lit} uid={uid} />
        <rect x="488" y="46" width="18" height="27" rx="3" fill="#33506E" />
        <rect x="491" y="49" width="12" height="11" fill={lit ? "#F8D894" : "#7FB8D8"} opacity={0.9} />
        <LifeRing cx={300} cy={59} r={9} />
        <Railing x={88} y={21} w={336} />
        {/* laundry drying on the top-deck railing */}
        {[[128, "#E8E3D8"], [152, "#B03A5B"], [262, "#2471A3"], [286, "#F2F2F2"], [404, "#D4820A"]].map(([lx, col]) => (
          <path key={lx as number} d={`M${lx} 22 h17 l-1.6 13 q-6.8 2.6 -13.8 0 Z`} fill={col as string} opacity={0.94} />
        ))}

        {/* deck B with red route banner */}
        {deckBody(58, 76, 494, 44)}
        <rect x="58" y="76" width="494" height="16" rx={6} fill={C.red} />
        <rect x="58" y="76" width="494" height="5" rx={2.5} fill={C.white} opacity={0.22} />
        <text x="305" y="88.5" textAnchor="middle" fontSize="13" fontWeight="700" fill={C.white} style={BN}
          {...(route.length > 24 ? { textLength: 300, lengthAdjust: "spacingAndGlyphs" as const } : {})}>
          {route}
        </text>
        {nameEn ? (
          <text x="86" y="88" fontSize={nameEn.length > 12 ? 7.5 : 9} fontWeight="700" fill="#FFE9B8" style={BN}>{nameEn}</text>
        ) : null}
        <text x="540" y="89" textAnchor="end" fontSize={nameBn.length > 10 ? 11 : 13} fontWeight="700" fill={C.white} style={BN}
          {...(nameBn.length > 11 ? { textLength: 86, lengthAdjust: "spacingAndGlyphs" as const } : {})}>{nameBn}</text>
        <ArchRow x={78} y={95} h={22} count={12} step={36} archW={27} seed={h % 83 + 7} lit={lit} uid={uid} />
        <rect x="514" y="94" width="30" height="24" rx="3" fill="#33506E" />
        <rect x="518" y="97" width="22" height="12" fill={lit ? "#F8D894" : "#7FB8D8"} opacity={0.9} />
        <rect x="66" y="98" width="9" height="16" rx="2" fill={C.red} opacity={0.9} />

        {/* deck A (main deck) */}
        {deckBody(44, 120, 522, 42)}
        <rect x="44" y="120" width="522" height="8" rx={4} fill={accent} opacity={0.92} />
        {bulbs(48, 124, 514)}
        <ArchRow x={66} y={131} h={27} count={12} step={39} archW={30} seed={h % 79 + 13} lit={lit} uid={uid} />
        <rect x="538" y="130" width="20" height="29" rx="3" fill="#33506E" />
        <rect x="541" y="133" width="14" height="12" fill={lit ? "#F8D894" : "#7FB8D8"} opacity={0.9} />
        <LifeRing cx={238} cy={144} r={9.5} />
        <LifeRing cx={428} cy={144} r={9.5} />
        <g>
          <rect x="452" y="133" width="82" height="17" rx="3" fill={C.white} stroke="#C9D6E2" strokeWidth={1.6} />
          <text x="493" y="145.5" textAnchor="middle" fontSize="10.5" fontWeight="700" fill={C.red} style={BN}
            {...(route.length > 15 ? { textLength: 76, lengthAdjust: "spacingAndGlyphs" as const } : {})}>{route}</text>
        </g>
        <g>
          <rect x="52" y="140" width="8" height="18" rx="3.4" fill="#C0392B" />
          <rect x="54.6" y="136" width="2.8" height="5" fill="#22384C" />
          <rect x="52" y="146" width="8" height="4" fill={C.white} opacity={0.85} />
        </g>
        <g stroke="#8FA6B8" strokeWidth="2.2">
          <path d="M50 134 h10 M50 140 h10 M50 146 h10" />
        </g>

        {/* stern flag: Bangladesh colours */}
        <line x1="38" y1="122" x2="38" y2="68" stroke="#22384C" strokeWidth={3.6} strokeLinecap="round" />
        <g className="lb-flag">
          <path d="M38 68 Q56 63 74 69 L74 88 Q56 82 38 87 Z" fill="#006A4E" />
          <circle cx="54" cy="77.5" r="6.4" fill="#F42A41" />
        </g>

        {/* hull */}
        <g clipPath={`url(#hullC-${uid})`}>
          <rect x="16" y="150" width="624" height="64" fill={`url(#hullG-${uid})`} />
          <rect x="16" y="162" width="624" height="7" fill={accent} />
          <rect x="16" y="169" width="624" height="2.6" fill={C.gold} />
          <rect x="16" y="190" width="624" height="4.5" fill="#8A3B2E" opacity={0.85} />
          <rect x="16" y="194.5" width="624" height="20" fill={`url(#bottomG-${uid})`} />
          <rect x="16" y="150" width="70" height="64" fill={C.navy} opacity={0.1} />
          <path d="M470 150 L640 150 L640 214 L560 214 Q520 182 470 150 Z" fill={C.white} opacity={0.28} />
          {/* portholes with rims */}
          {Array.from({ length: 9 }, (_, i) => (
            <g key={i}>
              <circle cx={126 + i * 46} cy={181} r={5.4} fill="#B9C9D6" />
              <circle cx={126 + i * 46} cy={181} r={4.1} fill={lit ? "#F8D894" : "#14344F"} />
              <circle cx={124.6 + i * 46} cy={179.6} r={1.4} fill={C.white} opacity={0.7} />
            </g>
          ))}
          {/* rust streaks bleeding from scuppers */}
          {[104, 218, 332, 446, 528].map((rx, i) => (
            <path key={rx} d={`M${rx} 170 q2.4 ${14 + i * 3} 0.6 ${26 + i * 4} q-2.6 -12 -3.4 ${-26 - i * 4} Z`}
              fill="#9A5A34" opacity={0.2} />
          ))}
          <path d="M40 196 q180 8 360 2 q120 -4 220 4 l0 12 l-580 0 Z" fill="#0C2C33" opacity={0.35} />
          {/* hull plate seams + algae-stained waterline */}
          {[150, 240, 330, 420].map((sx) => (
            <line key={sx} x1={sx} y1="162" x2={sx} y2="196" stroke="#7E97AB" strokeWidth={1.6} opacity={0.5} />
          ))}
          <path d="M30 202 q150 7 300 3 q150 -4 296 3 l0 6 l-596 0 Z" fill="#2E7D5B" opacity={0.4} />
          {[160, 276, 392, 492].map((rx, i) => (
            <path key={rx} d={`M${rx} 172 q2 ${12 + i * 2} 0.4 ${22 + i * 3} q-2.2 -10 -2.8 ${-22 - i * 3} Z`}
              fill="#8A4B2E" opacity={0.16} />
          ))}
        </g>
        <path d={hull} fill="none" stroke="#7E97AB" strokeWidth={1.8} />
        {/* open gangway door with a crew member, port of registry */}
        <rect x="56" y="164" width="30" height="42" rx="3" fill="#0E2438" />
        <rect x="56" y="164" width="30" height="42" rx="3" fill="none" stroke="#7E97AB" strokeWidth={2.2} />
        <Figure x={71} y={206} s={0.92} seed={h % 71 + 6} pose="rail" />
        <path d="M52 206 h38 M56 211 h30" stroke="#5A6E7E" strokeWidth={2.6} strokeLinecap="round" />
        {flagship ? (
          <>
            <text x="104" y="176" fontSize="10.5" fontWeight="700" fill="#33506E" style={BN}>ঢাকা</text>
            <text x="104" y="187" fontSize="7" letterSpacing="1.6" fill="#5A7A94" style={BN}>DHAKA</text>
          </>
        ) : registryBn ? (
          <text x="104" y="182" fontSize="11" fontWeight="700" fill="#33506E" style={BN}>ঢাকা</text>
        ) : (
          <text x="104" y="182" fontSize="8.5" letterSpacing="1.6" fontWeight="700" fill="#33506E" style={BN}>DHAKA</text>
        )}
        {/* tire fenders on ropes */}
        {[186, 262, 338, 412].map((cx) => (
          <g key={cx}>
            <line x1={cx} y1="160" x2={cx} y2="182" stroke="#5A4632" strokeWidth={2.6} />
            <circle cx={cx} cy={193} r={10} fill="none" stroke="#191D20" strokeWidth={6.4} />
            <path d={`M${cx - 7.5} 186 a10 10 0 0 1 10 -5`} fill="none" stroke="#5A6E7E" strokeWidth={2.4} strokeLinecap="round" />
          </g>
        ))}
        {/* foredeck windlass, rope coil and bollards */}
        <g>
          <rect x="548" y="146" width="26" height="13" rx="3" fill="#33506E" />
          <circle cx="561" cy="152.5" r="5" fill="#5A7A94" />
          <ellipse cx="596" cy="156" rx="13" ry="4.6" fill="none" stroke="#A68B5E" strokeWidth={3.4} />
          <ellipse cx="596" cy="154" rx="9" ry="3.4" fill="none" stroke="#8A6E46" strokeWidth={3} />
          {[524, 618].map((bx) => (
            <g key={bx} fill="#22384C">
              <rect x={bx - 3} y="148" width="6" height="12" rx="2.4" />
              <rect x={bx - 5} y="146" width="10" height="4.4" rx="2.2" />
            </g>
          ))}
        </g>
        {/* bow name in red, company medallion, hawse pipes, Plimsoll mark */}
        <circle cx="462" cy="190" r="13" fill={C.white} stroke="#B9C9D6" strokeWidth={2} />
        <path d="M453 193 q4.5 -5 9 0 t9 0" fill="none" stroke={accent} strokeWidth={2.6} strokeLinecap="round" />
        <path d="M456 186.5 h12 l2.6 -3.4 -1.2 6 h-12 Z" fill={C.red} />
        <text x="522" y="189" textAnchor="middle" fontSize={nameBn.length > 10 ? 13 : 17.5} fontWeight="700" fill={C.red} style={BN}
          {...(nameBn.length > 13 ? { textLength: 150, lengthAdjust: "spacingAndGlyphs" as const } : {})}>
          {nameBn}
        </text>
        {nameEn ? (
          <text x="522" y="202" textAnchor="middle" fontSize="8.5" letterSpacing="2.4" fontWeight="700" fill="#1D4E9E" style={BN}>
            {nameEn}
          </text>
        ) : null}
        {[492, 556].map((hx) => (
          <g key={hx}>
            <circle cx={hx} cy="207" r="5" fill="#22384C" />
            <circle cx={hx} cy="207" r="5" fill="none" stroke="#7E97AB" strokeWidth={1.8} />
            <circle cx={hx - 1.4} cy="205.4" r="1.5" fill={C.white} opacity={0.6} />
          </g>
        ))}
        <g stroke="#33506E" strokeWidth={2.2} fill="none" opacity={0.85}>
          <circle cx="448" cy="196" r="7" />
          <line x1="436" y1="196" x2="460" y2="196" />
        </g>
        <text x="594" y="200" fontSize="8.5" fill="#33506E" opacity={0.75} style={BN}>4M</text>
        <text x="598" y="210" fontSize="8.5" fill="#33506E" opacity={0.75} style={BN}>2M</text>
        <g stroke="#22384C" strokeWidth={3} strokeLinecap="round" fill="none" opacity={0.85}>
          <path d="M566 162 q4 10 2 20" strokeDasharray="3.4 3" />
          <line x1="568" y1="182" x2="568" y2="198" />
          <path d="M556 192 Q568 204 580 192" />
          <path d="M556 192 l-3 -6 M580 192 l3 -6" />
        </g>
        {/* water streaming along the hull side */}
        {!still && (
          <path d="M52 208 H596" fill="none" stroke={C.white} strokeWidth={3.6}
            strokeLinecap="round" strokeDasharray="30 44" opacity={0.6} className="lb-flow" />
        )}
      </g>

      {/* churned bow wave + spray */}
      {!still && (
        <g fill={C.white}>
          <ellipse cx="618" cy="210" rx="46" ry="8.5" className="lb-bowfoam" style={{ animationDelay: `${bobDelay}s` }} />
          <ellipse cx="648" cy="216" rx="32" ry="6" opacity={0.7} className="lb-bowfoam" style={{ animationDelay: `${0.7 + bobDelay}s` }} />
          <ellipse cx="588" cy="216" rx="30" ry="5.5" opacity={0.65} className="lb-bowfoam" style={{ animationDelay: `${1.15 + bobDelay}s` }} />
          <ellipse cx="600" cy="204" rx="34" ry="7" opacity={0.8} className="lb-bowfoam" style={{ animationDelay: `${0.45 + bobDelay}s` }} />
          {[[632, 198, 4.6], [650, 206, 3.6], [616, 192, 3.2], [662, 212, 2.8],
            [640, 188, 3], [622, 182, 2.6], [656, 196, 2.4], [606, 190, 2.8], [676, 206, 2.2]].map(([cx, cy, r], i) => (
            <circle key={i} cx={cx} cy={cy} r={r} opacity={0.85} className="lb-bowfoam"
              style={{ animationDelay: `${0.3 + i * 0.35 + bobDelay}s` }} />
          ))}
        </g>
      )}
    </g>
  );
}

/* ------------------------------- small boats ----------------------------- */

/**
 * Wooden dinghy with planked hull: rowing boatman with passengers, a patched
 * sail, or a canopied motor dinghy. Local canvas ≈ 160 wide, waterline y=28.
 */
function SmallBoat({ x, y, s = 1, flip = false, delay = 0, sail = false, seed = 1 }: {
  x: number; y: number; s?: number; flip?: boolean; delay?: number; sail?: boolean; seed?: number;
}) {
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -s : s} ${s})`}>
      <ellipse cx="76" cy="34" rx="78" ry="6.5" fill="#04263F" opacity={0.26} />
      <g fill={C.white}>
        {[0, 1].map((i) => (
          <ellipse key={i} cx={14} cy={29 + i * 4} rx={34} ry={5.5}
            className="lb-wake" style={{ animationDelay: `${i * 1.3 + delay}s`, animationDuration: "3.4s" }} />
        ))}
        <ellipse cx="146" cy="29" rx="24" ry="5" className="lb-bowfoam" style={{ animationDelay: `${delay}s` }} />
        <path d="M18 32 L-90 44 M18 27 L-84 14" stroke={C.white} strokeWidth={3.4} fill="none"
          strokeLinecap="round" strokeDasharray="20 18" opacity={0.4} className="lb-flow" />
      </g>
      <g className="lb-sail" style={{ animationDelay: `${delay}s`, animationDuration: "7.5s" }}>
        {sail ? (
          <g>
            <line x1="78" y1="4" x2="78" y2="-104" stroke="#4E3420" strokeWidth="5" strokeLinecap="round" />
            <path d="M82 -102 Q104 -52 128 -8 L82 -8 Z" fill="#F7F3E8" />
            <path d="M82 -102 Q104 -52 128 -8 L82 -8 Z" fill={C.navy} opacity={0.07} />
            <path d="M84 -78 Q100 -44 114 -10 M84 -52 Q94 -30 102 -10" fill="none"
              stroke="#C9BFA8" strokeWidth="2.2" />
            <rect x="92" y="-46" width="17" height="14" fill="#E8DCC2" transform="rotate(14 100 -39)" />
            <path d="M74 -96 Q52 -50 34 -8 L74 -8 Z" fill="#EFE3C8" />
            <path d="M74 -96 Q52 -50 34 -8 L74 -8 Z" fill={C.navy} opacity={0.1} />
            <Figure x={52} y={6} s={0.92} seed={seed * 3 + 1} pose="sit" />
            <Figure x={104} y={6} s={0.9} seed={seed * 5 + 2} kind="woman" pose="sit" />
          </g>
        ) : (
          <g>
            <Figure x={44} y={8} s={0.95} seed={seed * 7 + 3} kind="woman" pose="sit" />
            <g>
              <line x1="52" y1="-6" x2="58" y2="-46" stroke="#4E3420" strokeWidth="3.4" strokeLinecap="round" />
              <path d="M22 -44 Q58 -70 94 -44 Q76 -52 58 -44 Q40 -52 22 -44 Z" fill="#B03A5B" />
              <path d="M40 -52 Q58 -62 76 -52" fill="none" stroke="#8A2A46" strokeWidth="2.6" />
            </g>
            <Figure x={66} y={8} s={0.62} seed={seed * 11 + 4} kind="child" pose="point" />
            {/* basket + bundle */}
            <path d="M84 -2 h20 l-3 10 h-14 Z" fill="#A67C4E" />
            <path d="M85 2 h18 M87 6 h14" stroke="#7A5A34" strokeWidth="2" />
            <ellipse cx="94" cy="-4" rx="10" ry="4.5" fill="#57AC7B" />
            {/* boatman rowing, oar sweeping */}
            <Figure x={122} y={10} s={1.02} seed={seed * 13 + 6} pose="stand" flip />
            <g className="lb-row">
              <line x1="114" y1="-16" x2="66" y2="30" stroke="#6B4A30" strokeWidth="4.6" strokeLinecap="round" />
              <path d="M72 20 L52 38 L62 44 L80 28 Z" fill="#8A6238" />
            </g>
          </g>
        )}
        {/* planked hull */}
        <path d="M2 -2 Q76 34 154 -2 L134 25 Q76 44 20 25 Z" fill="#6B4A30" />
        <path d="M2 -2 Q76 34 154 -2 L148 7 Q76 38 8 7 Z" fill="#4E3420" />
        <path d="M14 12 Q76 36 142 12 M24 20 Q76 40 130 20" fill="none"
          stroke="#3E2A18" strokeWidth="2.4" opacity={0.75} />
        <path d="M10 4 Q76 30 146 4" fill="none" stroke="#A67C4E" strokeWidth="3" opacity={0.8} />
        <rect x="34" y="4" width="86" height="6" rx="3" fill="#8A6238" />
        <g>
          <path d="M96 -4 h18 l-3 9 h-12 Z" fill="#A67C4E" />
          <ellipse cx="105" cy="-5.5" rx="9" ry="3.6" fill="#B9C9D6" />
          <path d="M100 -6 q5 -4 10 0" fill="none" stroke="#5A7A94" strokeWidth="2.2" />
        </g>
        <path d="M2 -2 Q-4 -12 4 -18 Q10 -10 10 -2 Z" fill="#4E3420" />
        <path d="M154 -2 Q162 -14 152 -20 Q146 -10 146 -2 Z" fill="#4E3420" />
        <path d="M20 25 Q76 44 134 25 L128 30 Q76 47 27 30 Z" fill="#2A7E7A" opacity={0.55} />
      </g>
    </g>
  );
}

function MotorDinghy({ x, y, s = 1, flip = false, seed = 2 }: {
  x: number; y: number; s?: number; flip?: boolean; seed?: number;
}) {
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -s : s} ${s})`}>
      <ellipse cx="72" cy="30" rx="84" ry="7" fill="#04263F" opacity={0.26} />
      <g fill={C.white}>
        {[0, 1, 2].map((i) => (
          <ellipse key={i} cx={6 - i * 6} cy={24 + i * 4} rx={38} ry={6}
            className="lb-wake" style={{ animationDelay: `${i * 0.7}s`, animationDuration: "2.2s" }} />
        ))}
        <ellipse cx="146" cy="25" rx="26" ry="5.5" className="lb-bowfoam" />
        <path d="M8 28 L-120 40 M8 22 L-110 8" stroke={C.white} strokeWidth={3.6} fill="none"
          strokeLinecap="round" strokeDasharray="24 18" opacity={0.42} className="lb-flow" />
      </g>
      <g className="lb-sail" style={{ animationDuration: "5.5s" }}>
        <Figure x={52} y={4} s={0.9} seed={seed * 17} kind="woman" pose="sit" />
        <Figure x={78} y={4} s={0.92} seed={seed * 19} pose="sit" />
        <Figure x={116} y={6} s={0.98} seed={seed * 23} pose="stand" />
        <path d="M18 2 Q24 -14 38 -13 Q50 -14 52 2 Z" fill="#C9B18A" />
        <path d="M20 -6 Q35 -2 50 -6" fill="none" stroke="#A68B5E" strokeWidth="2.2" />
        {[46, 72].map((lx) => (
          <path key={lx} d={`M${lx} -16 h13 l2 13 h-17 Z`} fill="#E4572E" opacity={0.92} />
        ))}
        {/* striped canopy */}
        <path d="M30 -44 Q72 -56 114 -44 L110 -36 Q72 -46 34 -36 Z" fill="#2471A3" />
        {[44, 62, 80, 98].map((cx) => (
          <path key={cx} d={`M${cx} -48 L${cx - 2} -38`} stroke={C.white} strokeWidth={6} opacity={0.75} />
        ))}
        <line x1="38" y1="-37" x2="38" y2="2" stroke="#33506E" strokeWidth="3.6" strokeLinecap="round" />
        <line x1="106" y1="-37" x2="106" y2="2" stroke="#33506E" strokeWidth="3.6" strokeLinecap="round" />
        {/* hull + outboard motor */}
        <path d="M0 0 H144 L124 27 H22 Z" fill="#1D6E8C" />
        <path d="M0 0 H144 L138 10 H7 Z" fill="#F4F6F8" />
        <path d="M14 17 H130" stroke="#0F4A63" strokeWidth="3.4" />
        <path d="M30 22 q40 5 84 0" stroke={C.white} strokeOpacity={0.4} strokeWidth={2.6} fill="none" />
        <rect x="-13" y="-20" width="16" height="30" rx="5" fill="#22384C" />
        <rect x="-13" y="-20" width="16" height="8" rx="4" fill={C.red} />
        <line x1="-5" y1="10" x2="-9" y2="26" stroke="#22384C" strokeWidth="4.4" strokeLinecap="round" />
      </g>
    </g>
  );
}

function Buoy({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <ellipse cx="0" cy="17" rx="32" ry="6" fill={C.white} opacity={0.4} className="lb-bowfoam" />
      <g className="lb-bob">
        <path d="M-16 15 L0 -28 L16 15 Z" fill="#C0392B" />
        <path d="M-16 15 L0 -28 L3 15 Z" fill={C.white} opacity={0.18} />
        <path d="M-10.5 -6 L10.5 -6 L13 5 L-13 5 Z" fill="#F4F6F8" />
        <rect x="-3" y="-38" width="6" height="12" fill="#22384C" />
        <circle cx="0" cy="-43" r="10" fill={C.goldLit} opacity={0.35} className="lb-blink" />
        <circle cx="0" cy="-43" r="4.8" fill="#FFE9B8" className="lb-blink" />
        <path d="M-16 15 Q0 21 16 15 L13 21 Q0 26 -13 21 Z" fill="#7E241C" />
      </g>
    </g>
  );
}

function Hyacinth({ x, y, s = 1, seed = 1 }: { x: number; y: number; s?: number; seed?: number }) {
  const r = rng(seed * 337 + 4);
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <ellipse cx="0" cy="7" rx="52" ry="9" fill="#0E3A2E" opacity={0.35} />
      {Array.from({ length: 22 }, (_, i) => {
        const cx = -46 + r() * 92;
        const cy = -3 + r() * 9;
        return (
          <ellipse key={i} cx={cx} cy={cy} rx={8 + r() * 9} ry={4.5 + r() * 4}
            fill={i % 3 ? "#2E7D5B" : "#57AC7B"} opacity={0.96} />
        );
      })}
      {Array.from({ length: 6 }, (_, i) => (
        <g key={`f${i}`}>
          <circle cx={-34 + r() * 68} cy={-8 - r() * 5} r={3.6} fill="#B79CE0" />
          <circle cx={-34 + r() * 68} cy={-10 - r() * 4} r={2.2} fill="#D8C6F2" />
        </g>
      ))}
    </g>
  );
}

function Reeds({ x, y = 906, s = 1 }: { x: number; y?: number; s?: number }) {
  const stalks: [number, number, number][] = [
    [-30, -104, -14], [2, -126, 8], [36, -98, 20], [-54, -78, -26], [58, -82, 30], [-12, -112, -4],
  ];
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      {stalks.map(([tx, ty, bend], i) => (
        <g key={i}>
          <path d={`M${i * 7 - 16} 0 Q${bend} ${ty / 2} ${tx} ${ty}`} fill="none"
            stroke={i % 2 ? "#1C5A41" : "#2E7D5B"} strokeWidth="5" strokeLinecap="round" opacity={0.92} />
          <ellipse cx={tx} cy={ty - 9} rx="5.4" ry="14" fill="#6B4A30" />
          <ellipse cx={tx - 1.6} cy={ty - 12} rx="2" ry="9" fill="#8A6238" />
        </g>
      ))}
    </g>
  );
}

/* --------------------------------- scenes -------------------------------- */

type SkyKind = "day" | "dawn" | "dusk";

const SKIES: Record<SkyKind, [string, string, string, string, string]> = {
  // sky top, sky mid, horizon, river top, river bottom
  day: ["#1F6FB4", "#5FA8D8", "#DFF1FA", "#2A7CA6", "#0D425F"],
  dawn: ["#7E7FA8", "#E8A87C", "#FFE9C8", "#3E7E9E", "#123E5C"],
  dusk: ["#04182E", "#12365A", "#2E739E", "#175E8C", "#03101F"],
};

function SceneBase({ uid, sky, w = 800, h = 500, riverY = 308 }: {
  uid: string; sky: SkyKind; w?: number; h?: number; riverY?: number;
}) {
  const [top, mid, horizon, riverTop, riverBottom] = SKIES[sky];
  return (
    <>
      <defs>
        <linearGradient id={`sky-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={top} />
          <stop offset="55%" stopColor={mid} />
          <stop offset="100%" stopColor={horizon} />
        </linearGradient>
        <linearGradient id={`river-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={riverTop} />
          <stop offset="45%" stopColor={riverTop} stopOpacity={0.92} />
          <stop offset="100%" stopColor={riverBottom} />
        </linearGradient>
        <radialGradient id={`vig-${uid}`} cx="0.5" cy="0.42" r="0.85">
          <stop offset="62%" stopColor="#051C36" stopOpacity={0} />
          <stop offset="100%" stopColor="#051C36" stopOpacity={0.2} />
        </radialGradient>
        <filter id={`grain-${uid}`}>
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
        </filter>
      </defs>
      <rect x="0" y="0" width={w} height={riverY + 2} fill={`url(#sky-${uid})`} />
      <rect x="0" y={riverY} width={w} height={h - riverY} fill={`url(#river-${uid})`} />
      {/* horizon haze band where sky meets water */}
      <rect x="0" y={riverY - 16} width={w} height="18" fill={horizon} opacity={sky === "dusk" ? 0.14 : 0.4} />
    </>
  );
}

function SceneFinish({ uid, w = 800, h = 500 }: { uid: string; w?: number; h?: number }) {
  return (
    <>
      <rect x="0" y="0" width={w} height={h} fill={`url(#vig-${uid})`} pointerEvents="none" />
      <rect x="0" y="0" width={w} height={h} filter={`url(#grain-${uid})`} opacity={0.035} pointerEvents="none" />
    </>
  );
}

/** Distant treeline silhouette with canopy texture. */
function Treeline({ y, w = 800, color = "#2E6B57", opacity = 0.5, seed = 1 }: {
  y: number; w?: number; color?: string; opacity?: number; seed?: number;
}) {
  const r = rng(seed * 1543 + 6);
  const bumps: ReactNode[] = [];
  let x = -20;
  let i = 0;
  while (x < w + 20) {
    const rad = 16 + r() * 26;
    bumps.push(<circle key={i} cx={x} cy={y - rad * 0.32} r={rad} fill={color} />);
    x += rad * (0.9 + r() * 0.7);
    i++;
  }
  return (
    <g opacity={opacity}>
      <rect x="0" y={y - 6} width={w} height="26" fill={color} />
      {bumps}
    </g>
  );
}

function SailScene({ uid, accent, seedName, identity, sky = "day" }: {
  uid: string; accent: string; seedName: string; sky?: SkyKind; identity?: ShipIdentity;
}) {
  const dusk = sky === "dusk";
  return (
    <>
      <SceneBase uid={uid} sky={sky} riverY={316} />
      {dusk ? <><Stars seed={5} /><Moon x={668} y={88} /></> : <Sun x={652} y={96} r={40} />}
      <Cumulus x={150} y={78} s={0.95} opacity={dusk ? 0.22 : 0.95} />
      <Cumulus x={442} y={52} s={0.62} delay={2.4} opacity={dusk ? 0.16 : 0.88} />
      <Cumulus x={706} y={168} s={0.5} delay={4} opacity={dusk ? 0.14 : 0.8} />
      <BirdFlock x={168} y={150} s={0.72} opacity={dusk ? 0.3 : 0.5} />
      <g className="lb-parallax-far">
        <Skyline x={-30} y={318} s={0.82} opacity={dusk ? 0.55 : 0.26} lit={dusk} seed={3} />
        <Bridge x={572} y={312} s={0.72} opacity={dusk ? 0.5 : 0.34} />
        <Treeline y={316} color={dusk ? "#0E2E22" : "#3E7E66"} opacity={dusk ? 0.85 : 0.42} seed={7} />
      </g>
      <g className="lb-parallax-near">
        <path d="M560 316 Q660 296 800 310 L800 336 L560 336 Z" fill={dusk ? "#123B2E" : "#4E9A6B"} opacity={0.95} />
        <Tree x={712} y={320} s={0.86} seed={11} dark={dusk} />
        <Palm x={766} y={324} s={0.82} flip dark={dusk} />
        <Banana x={648} y={322} s={0.8} />
      </g>
      <g opacity={dusk ? 0.75 : 0.9}>
        <Mosque x={736} y={324} s={0.58} />
      </g>
      <g opacity={0.6}>
        <BrickKiln x={84} y={320} s={0.5} />
      </g>
      <LaunchShip x={66} y={138} s={1.0} accent={accent} lit={dusk} seedName={seedName} identity={identity} />
      <FishingNet x={716} y={392} s={0.94} />
      <SmallBoat x={44} y={414} s={0.92} delay={1.2} seed={4} />
      <WaterTexture y0={320} y1={500} w={800} seed={hashSeed(seedName) % 91 + 2}
        sunX={dusk ? undefined : 652} tone={sky} />
      <FlowLines y={366} count={2} gap={46} opacity={0.26} seed={2} />
      <WaveRow y={452} amp={8} opacity={0.3} fast delay={0.6} />
      <SceneFinish uid={uid} />
    </>
  );
}

function TerminalScene({ uid, accent, seedName, identity }: { uid: string; accent: string; seedName: string; identity?: ShipIdentity }) {
  return (
    <>
      <SceneBase uid={uid} sky="dusk" riverY={372} />
      <Stars seed={9} />
      <Moon x={722} y={74} r={25} />
      <Cumulus x={336} y={66} s={0.66} opacity={0.16} delay={1.6} />
      <Skyline x={452} y={372} s={0.78} opacity={0.5} lit seed={6} />
      <Treeline y={370} color="#0A2A20" opacity={0.8} seed={12} />
      <TerminalBuilding x={26} y={174} s={0.98} />
      <rect x="0" y="360" width="800" height="15" fill="#1E3A52" />
      <rect x="0" y="360" width="800" height="4" fill={C.gold} opacity={0.5} />
      {[40, 130, 220, 310, 400, 490, 580, 670, 760].map((px) => (
        <rect key={px} x={px} y={374} width={9} height={34} fill="#122E4A" />
      ))}
      <LaunchShip x={300} y={188} s={0.8} accent={accent} lit bobDelay={0.8} seedName={seedName} identity={identity} />
      <StringLights x1={322} y1={176} x2={566} y2={158} sag={28} />
      <StringLights x1={40} y1={166} x2={322} y2={176} sag={24} count={8} />
      <LampPost x={352} y={362} delay={0.2} />
      <LampPost x={748} y={362} delay={1.1} />
      <Figure x={396} y={362} s={0.98} seed={21} pose="bag" />
      <Figure x={424} y={362} s={0.95} seed={22} kind="woman" pose="stand" />
      <Figure x={452} y={362} s={0.66} seed={23} kind="child" pose="point" />
      <Figure x={694} y={362} s={0.98} seed={24} pose="phone" />
      <TeaStall x={606} y={364} s={0.94} />
      <Figure x={516} y={362} s={0.96} seed={25} pose="bag" />
      <Figure x={542} y={362} s={0.94} seed={26} kind="woman" pose="bag" />
      <Figure x={568} y={362} s={0.96} seed={27} pose="carry" />
      <Hawker x={486} y={362} s={0.92} seed={28} />
      <RickshawVan x={128} y={364} s={0.88} />
      <AutoRickshaw x={726} y={364} s={0.8} flip />
      {/* warm window reflections on the water */}
      <g fill="#F6C177">
        {[64, 122, 180, 238].map((x, i) => (
          <rect key={x} x={x} y={388 + i * 17} width={46 - i * 6} height={5} rx={2.5}
            opacity={0.55} className="lb-twinkle" style={{ animationDelay: `${i * 0.4}s` }} />
        ))}
        {[452, 528, 604, 668].map((x, i) => (
          <rect key={x} x={x} y={394 + i * 19} width={54 - i * 7} height={5} rx={2.5}
            opacity={0.5} className="lb-twinkle" style={{ animationDelay: `${0.3 + i * 0.45}s` }} />
        ))}
      </g>
      <WaterTexture y0={376} y1={500} w={800} seed={17} tone="dusk" />
      <FlowLines y={412} count={2} gap={42} opacity={0.22} slow seed={5} />
      <SceneFinish uid={uid} />
    </>
  );
}

function BoatScene({ uid, accent, seedName, identity }: { uid: string; accent: string; seedName: string; identity?: ShipIdentity }) {
  return (
    <>
      <SceneBase uid={uid} sky="dawn" riverY={304} />
      <Sun x={572} y={256} r={48} core="#F2A65A" />
      <Cumulus x={168} y={82} s={0.85} opacity={0.85} warm />
      <Cumulus x={664} y={68} s={0.6} delay={2} opacity={0.75} warm />
      <Cumulus x={420} y={140} s={0.5} delay={3.4} opacity={0.6} warm />
      <BirdFlock x={308} y={122} s={0.8} opacity={0.48} />
      <Treeline y={302} color="#274E3E" opacity={0.75} seed={15} />
      <g className="lb-parallax-near">
        <path d="M0 304 Q120 286 260 300 L260 326 L0 326 Z" fill="#1C5A41" />
        <Palm x={62} y={312} s={1.02} dark />
        <Palm x={138} y={316} s={0.78} flip dark />
        <Banana x={196} y={314} s={0.9} />
        <path d="M612 304 Q716 288 800 300 L800 326 L612 326 Z" fill="#1C5A41" />
        <Tree x={722} y={314} s={0.96} seed={19} dark />
        <Tree x={656} y={318} s={0.72} seed={23} dark />
      </g>
      <Dredger x={636} y={322} s={0.52} />
      <LaunchShip x={414} y={206} s={0.46} accent={accent} bobDelay={0.5} seedName={seedName} identity={identity} />
      <FishingNet x={442} y={368} s={0.9} />
      <SmallBoat x={118} y={362} s={1.62} seed={8} />
      <SmallBoat x={606} y={428} s={0.84} sail delay={1.6} seed={9} />
      <WaterTexture y0={308} y1={500} w={800} seed={29} sunX={572} tone="dawn" />
      <FlowLines y={414} count={2} gap={46} opacity={0.24} seed={8} />
      <SceneFinish uid={uid} />
    </>
  );
}

function CabinScene({ uid, accent, seedName, identity }: { uid: string; accent: string; seedName: string; identity?: ShipIdentity }) {
  return (
    <>
      <defs>
        <linearGradient id={`csky-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#2E84C4" />
          <stop offset="100%" stopColor="#E8F6FD" />
        </linearGradient>
        <clipPath id={`win-${uid}`}>
          <path d="M112 358 V178 a148 116 0 0 1 296 0 V358 Z" />
        </clipPath>
      </defs>
      <rect x="0" y="0" width="800" height="500" fill="#EDF1F4" />
      {[0, 1, 2, 3, 4].map((i) => (
        <line key={i} x1={540 + i * 62} y1="0" x2={540 + i * 62} y2="394" stroke="#DCE4EC" strokeWidth="3" />
      ))}
      <rect x="0" y="394" width="800" height="106" fill="#B98A5C" />
      {[414, 442, 470].map((y) => (
        <line key={y} x1="0" y1={y} x2="800" y2={y} stroke="#A1764C" strokeWidth="3" />
      ))}
      {[90, 230, 370, 510, 650].map((x, i) => (
        <line key={x} x1={x} y1={394 + (i % 3) * 28} x2={x} y2={422 + (i % 3) * 28} stroke="#A1764C" strokeWidth="3" />
      ))}
      <ellipse cx="402" cy="456" rx="302" ry="30" fill={C.ocean} opacity={0.18} />
      <ellipse cx="402" cy="456" rx="252" ry="22" fill="none" stroke={C.gold} strokeOpacity={0.5} strokeWidth="3" />
      {/* arched window with a live river view */}
      <g clipPath={`url(#win-${uid})`}>
        <rect x="102" y="42" width="316" height="328" fill={`url(#csky-${uid})`} />
        <Sun x={350} y={126} r={29} />
        <Cumulus x={198} y={112} s={0.52} />
        <Treeline y={264} w={460} color="#3E7E66" opacity={0.5} seed={21} />
        <rect x="102" y="264" width="316" height="106" fill="#1E86BC" />
        <LaunchShip x={118} y={176} s={0.44} accent={accent} bobDelay={0.4} seedName={seedName} identity={identity} />
        <WaterTexture y0={268} y1={366} w={460} seed={31} sunX={350} />
        <FlowLines y={306} count={2} gap={30} opacity={0.34} w={460} seed={3} />
      </g>
      <path d="M112 358 V178 a148 116 0 0 1 296 0 V358" fill="none" stroke="#122E4A" strokeWidth="13" />
      <line x1="260" y1="64" x2="260" y2="358" stroke="#122E4A" strokeWidth="8" />
      <line x1="112" y1="358" x2="408" y2="358" stroke="#122E4A" strokeWidth="13" strokeLinecap="round" />
      {/* curtains with folds */}
      {[0, 1].map((side) => (
        <g key={side} transform={side ? "translate(520 0) scale(-1 1)" : undefined}>
          <path d="M98 82 Q132 200 106 358 L72 358 Q82 210 68 94 Z" fill="#E4C98F" />
          {[0, 1, 2].map((i) => (
            <path key={i} d={`M${84 + i * 9} 96 Q${96 + i * 8} 220 ${86 + i * 7} 356`} fill="none"
              stroke="#C4A254" strokeWidth="3.4" opacity={0.75} />
          ))}
          <path d="M70 300 Q92 312 108 302 L106 322 Q88 330 72 320 Z" fill={C.red} opacity={0.85} />
        </g>
      ))}
      <rect x="60" y="64" width="400" height="12" rx="6" fill="#122E4A" />
      <circle cx="60" cy="70" r="9" fill={C.gold} /><circle cx="460" cy="70" r="9" fill={C.gold} />
      {/* framed river art */}
      <g>
        <rect x="576" y="62" width="154" height="108" rx="8" fill={C.white} stroke="#122E4A" strokeWidth="7" />
        <rect x="586" y="72" width="134" height="88" fill="#DFF1FA" />
        <circle cx="688" cy="96" r="14" fill="#F7CE7B" />
        <path d="M586 128 Q640 112 720 124 L720 160 L586 160 Z" fill="#1E86BC" />
        <path d="M606 132 h64 l8 -7 -2 12 a5 5 0 0 1 -5 4 h-56 a8 8 0 0 1 -8 -6 Z" fill={C.white} />
        <rect x="618" y="116" width="42" height="10" rx="3" fill={C.white} />
        {[626, 638, 650].map((cx) => <circle key={cx} cx={cx} cy="121" r="2.6" fill="#14344F" />)}
      </g>
      {/* bed with folded throw */}
      <g>
        <ellipse cx="622" cy="412" rx="158" ry="13" fill={C.navy} opacity={0.16} />
        <rect x="468" y="302" width="304" height="104" rx="14" fill="#122E4A" />
        <rect x="468" y="250" width="36" height="124" rx="13" fill="#1D4E73" />
        {[0, 1, 2].map((i) => (
          <line key={i} x1={478 + i * 9} y1="262" x2={478 + i * 9} y2="362" stroke="#122E4A" strokeWidth="3" opacity={0.6} />
        ))}
        <rect x="488" y="318" width="284" height="56" rx="12" fill="#F7FAFC" />
        <path d="M488 340 Q580 330 660 340 T772 338 L772 374 L488 374 Z" fill="#E2EBF2" />
        <path d="M566 318 h206 v56 H566 Q542 346 566 318 Z" fill={accent} />
        <path d="M566 318 h206 v10 H560 Q562 322 566 318 Z" fill={C.white} opacity={0.25} />
        <rect x="566" y="334" width="206" height="8" fill={C.gold} />
        {[0, 1, 2, 3].map((i) => (
          <path key={i} d={`M${592 + i * 44} 352 q16 8 32 0`} fill="none" stroke={C.white} strokeOpacity={0.4} strokeWidth="3" />
        ))}
        <rect x="500" y="296" width="80" height="36" rx="15" fill={C.white} stroke="#DCE4EC" strokeWidth="3" />
        <rect x="544" y="306" width="54" height="29" rx="13" fill="#F0DFB4" />
        <circle cx="571" cy="320" r="4" fill={C.gold} />
      </g>
      {/* side table, lamp, book and tea */}
      <g>
        <rect x="450" y="358" width="54" height="10" rx="5" fill="#6B4A30" />
        <rect x="471" y="368" width="12" height="40" fill="#4E3420" />
        <circle cx="477" cy="308" r="36" fill={C.goldLit} opacity={0.3} className="lb-twinkle" />
        <path d="M456 324 L467 288 h20 l11 36 Z" fill="#D9A94E" />
        <path d="M456 324 L467 288 h8 l-6 36 Z" fill="#B98A34" />
        <line x1="477" y1="324" x2="477" y2="358" stroke="#122E4A" strokeWidth="5" strokeLinecap="round" />
        <rect x="452" y="348" width="24" height="7" rx="2" fill={C.red} transform="rotate(-5 464 352)" />
      </g>
      {/* ceiling fan, wall clock, suitcase and sandals */}
      <g>
        <line x1="640" y1="0" x2="640" y2="26" stroke="#33506E" strokeWidth="5" />
        <g className="lb-fan">
          {[0, 120, 240].map((deg) => (
            <ellipse key={deg} cx="640" cy="34" rx="52" ry="9" fill="#B9C9D6" opacity={0.85}
              transform={`rotate(${deg} 640 34)`} />
          ))}
        </g>
        <circle cx="640" cy="34" r="9" fill="#33506E" />
        <circle cx="512" cy="96" r="24" fill={C.white} stroke="#122E4A" strokeWidth="5" />
        <path d="M512 96 L512 82 M512 96 L522 102" stroke="#122E4A" strokeWidth="3.6" strokeLinecap="round" />
        <circle cx="512" cy="96" r="3" fill={C.red} />
        <g>
          <rect x="96" y="420" width="64" height="44" rx="8" fill="#7D3C98" />
          <rect x="96" y="420" width="64" height="44" rx="8" fill={C.navy} opacity={0.12} />
          <path d="M114 420 v-8 a14 10 0 0 1 28 0 v8" fill="none" stroke="#4A235A" strokeWidth="5" />
          <path d="M96 438 h64 M112 420 v44 M144 420 v44" stroke="#4A235A" strokeWidth="3.4" opacity={0.7} />
          <circle cx="108" cy="468" r="5" fill="#22384C" /><circle cx="148" cy="468" r="5" fill="#22384C" />
        </g>
        <g fill="#8A4B3A">
          <ellipse cx="196" cy="462" rx="17" ry="6" transform="rotate(-8 196 462)" />
          <ellipse cx="232" cy="466" rx="17" ry="6" transform="rotate(6 232 466)" />
        </g>
        <g stroke="#5C3428" strokeWidth="2.6" fill="none">
          <path d="M186 460 q10 -8 20 0" /><path d="M222 464 q10 -8 20 0" />
        </g>
      </g>
      {/* plant */}
      <g>
        <path d="M50 406 h58 l-8 52 H58 Z" fill="#B8542E" />
        <rect x="48" y="400" width="62" height="10" rx="4" fill="#9A4526" />
        <Banana x={79} y={404} s={0.92} />
      </g>
      <SceneFinish uid={uid} />
    </>
  );
}

const DESTINATION_CONFIG: { sky: SkyKind; landmark: "bridge" | "palms" | "skyline" | "terminal" | "island" | "mangrove" }[] = [
  { sky: "day", landmark: "bridge" },
  { sky: "dawn", landmark: "palms" },
  { sky: "day", landmark: "skyline" },
  { sky: "dusk", landmark: "terminal" },
  { sky: "day", landmark: "island" },
  { sky: "dawn", landmark: "mangrove" },
];

function DestinationScene({ uid, accent, index, seedName, identity }: {
  uid: string; accent: string; index: number; seedName: string; identity?: ShipIdentity;
}) {
  const cfg = DESTINATION_CONFIG[index % DESTINATION_CONFIG.length] as (typeof DESTINATION_CONFIG)[number];
  const dusk = cfg.sky === "dusk";
  return (
    <>
      <SceneBase uid={uid} sky={cfg.sky} riverY={322} />
      {dusk ? <><Stars seed={index + 2} /><Moon x={676} y={82} r={25} /></>
        : cfg.sky === "dawn" ? <Sun x={624} y={242} r={44} core="#F2A65A" />
        : <Sun x={662} y={92} r={38} />}
      <Cumulus x={162} y={74} s={0.8} opacity={dusk ? 0.18 : 0.92} warm={cfg.sky === "dawn"} />
      <Cumulus x={470} y={48} s={0.55} delay={2.2} opacity={dusk ? 0.14 : 0.85} warm={cfg.sky === "dawn"} />
      <BirdFlock x={258} y={132} s={0.74} opacity={dusk ? 0.3 : 0.48} />
      {cfg.landmark === "bridge" && (
        <>
          <Skyline x={-24} y={324} s={0.8} opacity={0.24} seed={index + 4} />
          <Bridge x={436} y={316} s={0.92} opacity={0.4} />
          <Treeline y={322} color="#3E7E66" opacity={0.45} seed={index + 8} />
        </>
      )}
      {cfg.landmark === "skyline" && (
        <>
          <Skyline x={20} y={324} s={1.05} opacity={0.32} seed={index + 5} />
          <Skyline x={478} y={324} s={0.82} opacity={0.22} seed={index + 9} />
          <Treeline y={322} color="#3E7E66" opacity={0.4} seed={index + 3} />
        </>
      )}
      {(cfg.landmark === "palms" || cfg.landmark === "mangrove") && (
        <>
          <Treeline y={318} color="#274E3E" opacity={0.8} seed={index + 6} />
          <path d="M0 322 Q200 304 420 318 T800 314 L800 340 L0 340 Z" fill="#1C5A41" />
          <Palm x={68} y={328} s={1.0} dark />
          <Palm x={148} y={332} s={0.76} flip dark />
          <Banana x={212} y={330} s={0.85} />
          <Tree x={716} y={330} s={0.96} seed={index + 14} dark />
          <Tree x={642} y={334} s={0.7} seed={index + 18} dark />
          {cfg.landmark === "mangrove" && (
            <>
              <Tree x={338} y={332} s={0.62} seed={index + 22} dark />
              <g stroke="#3E2A18" strokeWidth="3.4" strokeLinecap="round">
                <path d="M318 336 q6 -12 14 -16 M344 336 q-4 -12 -12 -16 M331 338 v-14" fill="none" />
              </g>
            </>
          )}
        </>
      )}
      {cfg.landmark === "island" && (
        <>
          <ellipse cx="400" cy="338" rx="336" ry="32" fill="#2E7D5B" />
          <ellipse cx="400" cy="328" rx="302" ry="26" fill="#57AC7B" />
          <ellipse cx="400" cy="322" rx="240" ry="18" fill="#74BE93" opacity={0.8} />
          <Palm x={148} y={330} s={0.92} />
          <Palm x={644} y={332} s={1.0} flip />
          <Tree x={252} y={334} s={0.8} seed={index + 26} />
          <Tree x={542} y={336} s={0.76} seed={index + 30} />
          <VillageHouse x={398} y={330} s={0.72} seed={index + 2} />
          <Haystack x={478} y={334} s={0.66} />
        </>
      )}
      {cfg.landmark === "terminal" && (
        <>
          <Skyline x={430} y={356} s={0.72} opacity={0.45} lit seed={index + 7} />
          <TerminalBuilding x={30} y={180} s={0.9} />
          <rect x="0" y="356" width="800" height="14" fill="#1E3A52" />
          <StringLights x1={308} y1={176} x2={556} y2={192} sag={26} />
          <LampPost x={738} y={358} delay={0.6} />
          <Figure x={664} y={358} s={0.96} seed={index + 40} pose="bag" />
        </>
      )}
      {(cfg.landmark === "palms" || cfg.landmark === "mangrove") && (
        <>
          <Mosque x={718} y={336} s={0.6} />
          <TeaStall x={62} y={344} s={0.72} />
        </>
      )}
      {cfg.landmark === "island" && (
        <>
          <Cow x={648} y={350} s={0.6} />
          <Mosque x={118} y={342} s={0.5} />
        </>
      )}
      {cfg.landmark === "bridge" && (
        <g opacity={0.6}>
          <TransmissionPylon x={96} y={326} s={0.78} />
          <TransmissionPylon x={716} y={326} s={0.78} />
          <path d="M58 218 Q406 282 754 218" fill="none" stroke="#3D4E5E" strokeOpacity={0.55} strokeWidth="2" />
        </g>
      )}
      {cfg.landmark === "skyline" && <School x={708} y={332} s={0.6} />}
      {cfg.landmark === "terminal" && (
        <>
          <TeaStall x={600} y={360} s={0.86} />
          <Figure x={520} y={358} s={0.94} seed={index + 44} pose="carry" />
          <Hawker x={488} y={358} s={0.88} seed={index + 45} />
        </>
      )}
      <LaunchShip
        x={cfg.landmark === "terminal" ? 322 : 96}
        y={cfg.landmark === "island" ? 196 : 176}
        s={cfg.landmark === "terminal" ? 0.76 : 0.92}
        accent={accent}
        lit={dusk}
        bobDelay={index * 0.35}
        seedName={seedName}
        identity={identity}
      />
      {cfg.landmark !== "terminal" && <FishingNet x={150} y={402} s={0.82} />}
      <SmallBoat x={cfg.landmark === "terminal" ? 84 : 622} y={414} s={0.78}
        delay={0.9} sail={index % 2 === 1} seed={index + 3} />
      <WaterTexture y0={326} y1={500} w={800} seed={index * 7 + 41}
        sunX={cfg.sky === "dawn" ? 624 : dusk ? undefined : 662} tone={cfg.sky} />
      <FlowLines y={386} count={2} gap={44} opacity={0.24} seed={index + 1} />
      <SceneFinish uid={uid} />
    </>
  );
}

/* --------------------- front-page river journey --------------------- */
/*
 * The hero is a voyage, not a backdrop: the flagship launch sails in place
 * while 1600-unit scenery tiles stream past at depth-graded speeds (clouds
 * → far bank → village/ghat/char bank → foreground water props), an
 * oncoming launch passes in the far lane, small boats cross, and bird
 * flocks fly through. Tile content is duplicated once so the scroll loops
 * seamlessly; passing vessels hold off-screen between encounters.
 */

function CloudTile() {
  return (
    <>
      <Cumulus x={210} y={122} s={1.35} />
      <Cumulus x={650} y={78} s={0.92} delay={2} opacity={0.92} />
      <Cumulus x={1050} y={212} s={0.7} delay={4} opacity={0.84} />
      <Cumulus x={1410} y={130} s={1.08} delay={1} opacity={0.95} />
      <Cumulus x={1568} y={268} s={0.52} delay={3} opacity={0.74} />
      <Cumulus x={880} y={300} s={0.44} delay={5} opacity={0.66} />
    </>
  );
}

/** Far bank: hazy skyline, truss bridge, treeline, channel marker. */
function FarBankTile() {
  return (
    <>
      <Skyline x={36} y={534} s={1.12} opacity={0.2} seed={31} />
      <Skyline x={1240} y={534} s={0.92} opacity={0.16} seed={37} />
      <Bridge x={820} y={526} s={1.18} opacity={0.32} />
      {/* transmission pylons carrying lines across the river */}
      <g opacity={0.62}>
        <TransmissionPylon x={372} y={536} s={1.06} />
        <TransmissionPylon x={1336} y={536} s={1.06} />
        <g fill="none" stroke="#3D4E5E" strokeOpacity={0.55} strokeWidth="2.2">
          <path d="M320 390 Q854 478 1388 390" />
          <path d="M424 390 Q854 472 1284 390" />
          <path d="M328 407 Q854 488 1380 407" />
        </g>
      </g>
      <g opacity={0.55}>
        <BrickKiln x={1506} y={536} s={0.72} />
      </g>
      <ChannelMarker x={1176} y={540} s={0.92} />
      <Treeline y={532} w={1600} color="#3E7E66" opacity={0.44} seed={41} />
      <Treeline y={540} w={1600} color="#2E6B57" opacity={0.4} seed={43} />
    </>
  );
}

/**
 * Near bank, one full stretch of river life per tile: a village with tin
 * roofs and haystacks, a tree grove over paddy plots, a ghat with terminal
 * shed, jetty and moored boat, a sandy char with egrets, then another
 * village with electric poles — so the scenery keeps changing.
 */
function MidBankTile() {
  return (
    <>
      <path d={`M0 530 q100 -13 200 0 ${"t200 0 ".repeat(7)}L1600 572 L0 572 Z`} fill="#4E9A6B" />
      <path d={`M0 530 q100 -13 200 0 ${"t200 0 ".repeat(7)}L1600 544 L0 544 Z`} fill="#74BE93" opacity={0.8} />
      <path d="M0 562 L1600 562 L1600 574 L0 574 Z" fill="#8A7A52" opacity={0.55} />
      {/* paddy plots with water sheen */}
      <g>
        {[286, 354, 422, 490].map((x, i) => (
          <g key={x}>
            <rect x={x} y={540} width={66} height={26} fill={i % 2 ? "#478C60" : "#6FB586"} />
            <path d={`M${x + 6} 548 h54 M${x + 6} 556 h54`} stroke="#D8EEFB" strokeOpacity={0.5} strokeWidth={2.4} />
          </g>
        ))}
        {[1150, 1218].map((x, i) => (
          <g key={x}>
            <rect x={x} y={540} width={66} height={26} fill={i % 2 ? "#6FB586" : "#478C60"} />
            <path d={`M${x + 6} 548 h54 M${x + 6} 556 h54`} stroke="#D8EEFB" strokeOpacity={0.5} strokeWidth={2.4} />
          </g>
        ))}
      </g>

      {/* village A, with its school behind the houses */}
      <School x={172} y={540} s={0.88} />
      <Palm x={56} y={540} s={1.04} />
      <VillageHouse x={124} y={538} s={1.04} seed={1} />
      <VillageHouse x={212} y={540} s={0.84} wall="#F3E4C8" roof="#5C7A8A" seed={2} />
      <Haystack x={266} y={540} s={0.88} />
      <VillageHouse x={322} y={538} s={0.94} wall="#E8F0F6" roof="#7A5A3A" seed={3} />
      <Bush x={170} y={542} s={0.9} seed={5} />
      <Banana x={366} y={542} s={0.82} />
      <g stroke="#5A4632" strokeWidth="3.6" strokeLinecap="round" opacity={0.75}>
        {[84, 104, 124, 144].map((x) => (
          <line key={x} x1={x} y1={542} x2={x} y2={526} />
        ))}
        <line x1="80" y1="532" x2="148" y2="532" />
      </g>
      <Figure x={238} y={542} s={0.9} seed={51} pose="bag" />
      <Figure x={258} y={542} s={0.6} seed={52} kind="child" pose="stand" />

      {/* grove, brick kiln smoking behind the trees */}
      <g opacity={0.85}>
        <BrickKiln x={578} y={542} s={0.62} />
      </g>
      <Tree x={424} y={542} s={1.04} seed={53} />
      <Palm x={484} y={544} s={0.94} flip />
      <Tree x={546} y={544} s={0.8} seed={57} />
      <VillageHouse x={602} y={542} s={0.66} seed={4} />
      <Bush x={456} y={546} dark seed={7} />

      {/* ghat: terminal shed, platform, jetty, moored boat */}
      <g>
        <rect x="662" y="448" width="198" height="90" fill="#EDF2F6" />
        <rect x="810" y="448" width="50" height="90" fill={C.navy} opacity={0.1} />
        <rect x="650" y="434" width="222" height="17" rx="7" fill="#122E4A" />
        <rect x="706" y="400" width="110" height="36" rx="8" fill={C.ocean} />
        <text x="761" y="424" textAnchor="middle" fontSize="19" fontWeight="700" fill={C.white} style={BN}>
          লঞ্চ ঘাট
        </text>
        {[0, 1, 2].map((i) => {
          const ax = 684 + i * 58;
          return (
            <g key={i}>
              <path d={`M${ax} 538 v-54 a19 19 0 0 1 38 0 v54 Z`} fill={i % 2 ? "#F8D894" : "#F2C063"} />
              <Figure x={ax + 19} y={538} s={0.86} seed={60 + i * 7}
                kind={i === 1 ? "woman" : "man"} pose="bag" />
              <path d={`M${ax} 538 v-54 a19 19 0 0 1 38 0 v54`} fill="none" stroke="#C9D6E2" strokeWidth="3" />
            </g>
          );
        })}
        <rect x="662" y="476" width="198" height="7" fill={C.gold} opacity={0.92} />
        <rect x="622" y="534" width="340" height="11" rx="4" fill="#33506E" />
        <rect x="622" y="534" width="340" height="4" fill={C.gold} opacity={0.6} />
        {[646, 714, 782, 850, 928].map((x) => (
          <rect key={x} x={x} y={544} width={9} height={38} fill="#24425F" />
        ))}
        <rect x="900" y="560" width="158" height="9" rx="4" fill="#33506E" />
        {[922, 982, 1036].map((x) => (
          <rect key={x} x={x} y={568} width={8} height={30} fill="#24425F" />
        ))}
        <StringLights x1={664} y1={438} x2={856} y2={438} sag={22} count={8} />
        <LampPost x={636} y={536} s={0.82} delay={0.4} />
        <LampPost x={946} y={536} s={0.82} delay={1.2} />
        <Figure x={700} y={536} s={0.92} seed={71} pose="bag" />
        <Figure x={726} y={536} s={0.9} seed={72} kind="woman" pose="stand" />
        <Figure x={896} y={536} s={0.9} seed={73} pose="phone" />
        {/* boarding queue, porter, hawker and tea stall at the ghat */}
        <Figure x={762} y={536} s={0.92} seed={74} pose="bag" />
        <Figure x={788} y={536} s={0.9} seed={75} kind="woman" pose="bag" />
        <Figure x={814} y={536} s={0.92} seed={76} pose="carry" />
        <Figure x={842} y={536} s={0.6} seed={77} kind="child" pose="stand" />
        <Hawker x={668} y={536} s={0.9} seed={78} />
        <TeaStall x={584} y={538} s={0.86} />
        <RickshawVan x={1006} y={544} s={0.82} flip />
        <SmallBoat x={880} y={574} s={0.62} delay={0.9} seed={12} />
      </g>

      {/* char: sandbar with grass, egrets and a beached boat */}
      <g>
        <ellipse cx="1114" cy="582" rx="178" ry="17" fill="#E9D9AC" />
        <ellipse cx="1114" cy="578" rx="142" ry="12" fill="#F2E5C0" />
        <GrassTuft x={1020} y={578} s={0.9} />
        <GrassTuft x={1094} y={574} />
        <GrassTuft x={1178} y={578} s={0.85} />
        <GrassTuft x={1234} y={582} s={0.7} />
        {[[1062, 576], [1150, 572], [1206, 578]].map(([ex, ey], i) => (
          <g key={i} transform={`translate(${ex} ${ey}) scale(${i % 2 ? -1 : 1} 1)`}>
            <path d="M0 0 Q2 -12 8 -16" fill="none" stroke="#F4F6F8" strokeWidth="3.4" strokeLinecap="round" />
            <ellipse cx="-2" cy="-3" rx="8" ry="4.4" fill="#F4F6F8" />
            <circle cx="9" cy="-17" r="3" fill="#F4F6F8" />
            <path d="M11.5 -17.5 L18 -16 L11.5 -15 Z" fill="#D4820A" />
            <path d="M-2 1 L-3 8 M2 1 L3 8" stroke="#5A4632" strokeWidth="1.8" />
          </g>
        ))}
        <Cow x={1136} y={584} s={0.78} />
        <Figure x={1196} y={584} s={0.88} seed={81} pose="stand" />
        <g transform="translate(1044 562) rotate(-4)">
          <path d="M2 0 Q52 24 104 0 L90 19 Q52 32 15 19 Z" fill="#6B4A30" />
          <path d="M2 0 Q52 24 104 0 L98 7 Q52 27 8 7 Z" fill="#4E3420" />
          <path d="M12 9 Q52 26 94 9" fill="none" stroke="#3E2A18" strokeWidth="2.2" />
          <line x1="52" y1="2" x2="52" y2="-44" stroke="#4E3420" strokeWidth="4" strokeLinecap="round" />
          <path d="M55 -42 Q72 -22 86 -4 L55 -4 Z" fill="#EFE3C8" />
        </g>
      </g>

      {/* village B with its mosque, electric poles and birds on the wire */}
      <Mosque x={1432} y={540} s={0.92} />
      <Tree x={1308} y={542} s={1.16} seed={79} />
      <VillageHouse x={1376} y={538} s={1.06} wall="#EAF2F8" seed={5} />
      <Haystack x={1450} y={540} s={0.84} />
      <VillageHouse x={1522} y={540} s={0.86} wall="#F6E8DC" roof="#4E7A5A" seed={6} />
      <Palm x={1576} y={542} s={0.94} flip />
      <Bush x={1340} y={546} s={0.85} dark seed={9} />
      <ElectricPole x={1248} y={540} />
      <ElectricPole x={1550} y={540} />
      <g fill="none" stroke="#122E4A" strokeOpacity={0.5} strokeWidth="2.4">
        <path d="M1228 448 Q1389 482 1530 448" />
        <path d="M1268 448 Q1399 482 1570 448" />
      </g>
      <FishingNet x={196} y={600} s={0.92} />
      <Dredger x={336} y={594} s={0.8} />
      <FishingNet x={1264} y={606} s={0.8} />
      {[[1346, 464], [1372, 468], [1428, 466]].map(([bx, by], i) => (
        <g key={i} transform={`translate(${bx} ${by})`} fill="#22384C">
          <ellipse cx="0" cy="-4" rx="5" ry="3.6" />
          <circle cx="4.6" cy="-7" r="2.6" />
          <path d="M-4.6 -4 L-10 -1 L-4.4 -1.4 Z" />
        </g>
      ))}
    </>
  );
}

/** Foreground water props streaming past fastest, closest to the viewer. */
function ForegroundTile() {
  return (
    <>
      <Buoy x={260} y={668} />
      <Buoy x={1012} y={720} s={0.82} />
      <Buoy x={1462} y={650} s={0.62} />
      <Hyacinth x={582} y={706} s={1.12} seed={3} />
      <Hyacinth x={1302} y={748} s={0.92} seed={5} />
      <Hyacinth x={122} y={762} s={0.82} seed={7} />
      {/* bamboo raft with a hut and a standing boatman */}
      <g transform="translate(762 764)">
        <ellipse cx="66" cy="18" rx="92" ry="7.5" fill="#04263F" opacity={0.24} />
        {[0, 1, 2].map((i) => (
          <rect key={i} x={-18 + i * 6} y={i * 7} width={168 - i * 12} height={9} rx={4.5}
            fill={i % 2 ? "#A67C4E" : "#8A6238"} />
        ))}
        {[8, 44, 80, 116].map((lx) => (
          <line key={lx} x1={lx} y1="-2" x2={lx} y2="20" stroke="#5C4020" strokeWidth="3" opacity={0.7} />
        ))}
        <rect x="16" y="-28" width="44" height="30" rx="4" fill="#7A5A34" />
        <path d="M10 -28 L38 -48 L66 -28 Z" fill="#5C7A8A" />
        <path d="M16 -28 L38 -44 L60 -28" fill="none" stroke="#46606E" strokeWidth="2.6" />
        <rect x="31" y="-20" width="14" height="18" fill="#3E2A18" />
        <Figure x={104} y={2} s={0.98} seed={83} pose="stand" />
        <line x1="112" y1="-18" x2="142" y2="20" stroke="#4E3420" strokeWidth="4.4" strokeLinecap="round" />
        <ellipse cx="84" cy="-4" rx="13" ry="6" fill="#57AC7B" />
      </g>
      <ellipse cx="422" cy="920" rx="276" ry="46" fill="#E9D9AC" opacity={0.88} />
      <ellipse cx="422" cy="908" rx="220" ry="34" fill="#F2E5C0" opacity={0.9} />
      <GrassTuft x={332} y={892} s={1.25} />
      <GrassTuft x={502} y={898} s={1.05} />
      <GrassTuft x={420} y={884} s={0.9} />
      <FishingNet x={1146} y={724} s={1.18} />
      <Reeds x={72} s={1.05} />
      <Reeds x={1182} s={0.88} />
      <Reeds x={1532} s={1.12} />
    </>
  );
}

/**
 * Performance gate for the heavy animated scenes — visuals and animation
 * are unchanged while a scene is on screen:
 * - a below-fold scene's SVG is only built once it nears the viewport
 *   (900px ahead, so it is ready before it scrolls into view), and
 * - a scene's CSS animations pause while it is off screen, so the hero,
 *   cards and FAQ boat never compete for the frame budget at once.
 * The hero mounts eagerly (it is the first thing seen).
 */
function useSceneGate(eager: boolean) {
  const ref = useRef<SVGSVGElement | null>(null);
  const [mounted, setMounted] = useState(eager);
  const [onScreen, setOnScreen] = useState(true);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setMounted(true);
      return;
    }
    const near = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setMounted(true);
          near.disconnect();
        }
      },
      { rootMargin: "900px 0px" },
    );
    const visible = new IntersectionObserver(
      (entries) => {
        for (const e of entries) setOnScreen(e.isIntersecting);
      },
      { rootMargin: "160px 0px" },
    );
    near.observe(el);
    visible.observe(el);
    return () => { near.disconnect(); visible.disconnect(); };
  }, [mounted]);
  return { ref, mounted, paused: !onScreen };
}

function JourneyTile({ className, children }: { className: string; children: ReactNode }) {
  return (
    <g className={className}>
      {children}
      <g transform="translate(1600 0)">{children}</g>
    </g>
  );
}

/**
 * Wide cinematic hero — a living river journey. The flagship launch sails
 * mid-river while clouds, the far bank, villages/ghat/char and foreground
 * water stream past in parallax; an oncoming launch passes in the far
 * lane, small boats cross, and bird flocks fly through the sky.
 */
export const HeroScene = memo(function HeroScene({ className }: { className?: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const gate = useSceneGate(true);
  return (
    <IllusCtx.Provider value="hero">
    <svg ref={gate.ref} viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice"
      className={`lb-scene lb-hero-scene ${gate.paused ? "lb-anim-paused " : ""}${className ?? ""}`}
      role="img" aria-label="Detailed illustration of MV Sajid, a three-deck Bangladeshi launch on the Dhaka to Bhola route, sailing past villages, a mosque, school, tea stall, ghat crowds, fishing nets, a sand barge, other boats and birds">
      <SceneBase uid={uid} sky="day" w={1600} h={900} riverY={566} />
      <Sun x={1308} y={152} r={50} />
      <JourneyTile className="lb-journey-clouds"><CloudTile /></JourneyTile>
      <g className="lb-fly-right" style={{ animationDelay: "-18s" }}>
        <BirdFlock x={260} y={116} s={0.82} opacity={0.4} />
      </g>
      <JourneyTile className="lb-journey-far"><FarBankTile /></JourneyTile>
      <JourneyTile className="lb-journey-mid"><MidBankTile /></JourneyTile>
      <g className="lb-fly-left" style={{ animationDelay: "-6s" }}>
        <BirdFlock x={1080} y={202} s={1.18} opacity={0.58} />
      </g>
      {/* far-lane traffic, passing behind the flagship */}
      <g className="lb-overtake" style={{ animationDelay: "-55s" }}>
        <LaunchShip x={180} y={484} s={0.44} accent="#1D4E9E" bobDelay={1.1} seedName="surma" />
      </g>
      <g className="lb-overtake" style={{ animationDelay: "-44s" }}>
        <SandBarge x={240} y={574} s={0.92} />
      </g>
      <g className="lb-boat-sail" style={{ animationDelay: "-34s" }}>
        <SmallBoat x={1180} y={556} s={0.86} flip sail delay={0.8} seed={14} />
      </g>
      <g className="lb-oncoming" style={{ animationDelay: "-5s" }}>
        <LaunchShip x={1560} y={454} s={0.58} flip accent="#0B7E8C" bobDelay={0.6} seedName="padma" />
      </g>
      {/* the flagship, sailing on */}
      <LaunchShip x={452} y={336} s={1.24} accent={C.ocean} seedName="flagship" flagship
        identity={{ nameBn: "এমভি সাজিদ", nameEn: "MV SAJID", routeBn: "ঢাকা – ভোলা – ঢাকা" }} />
      {/* near-lane small boats, crossing in front */}
      <g className="lb-boat-motor" style={{ animationDelay: "-3s" }}>
        <MotorDinghy x={900} y={650} s={0.98} flip seed={4} />
      </g>
      <g className="lb-boat-rowing" style={{ animationDelay: "-16s" }}>
        <SmallBoat x={210} y={680} s={1.08} delay={0.7} seed={16} />
      </g>
      <JourneyTile className="lb-journey-fore"><ForegroundTile /></JourneyTile>
      <WaterTexture y0={574} y1={900} w={1600} seed={47} sunX={1308} />
      <FlowLines y={630} count={3} gap={68} opacity={0.26} w={1700} seed={6} />
      <WaveRow y={724} amp={10} opacity={0.3} width={6} fast delay={0.6} />
      <WaveRow y={812} amp={11} opacity={0.26} width={7} delay={1.3} />
      <SceneFinish uid={uid} w={1600} h={900} />
    </svg>
    </IllusCtx.Provider>
  );
});

/* ------------------------------ public API ------------------------------- */

export const SceneArt = memo(function SceneArt({ variant, seed = variant, className, label, lang: _lang, ...ship }: {
  variant: SceneVariant; seed?: string; className?: string; label?: string;
} & ShipBoardProps) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const gate = useSceneGate(false);
  const accent = accentFor(seed);
  const identity = resolveShip(ship);
  const aria = label ?? "Detailed illustrated river launch scene";
  if (!gate.mounted) {
    // Same box, same label — the detailed scene builds just before it
    // scrolls into view, keeping first load and scrolling smooth.
    return (
      <svg ref={gate.ref} viewBox="0 0 800 500" preserveAspectRatio="xMidYMid slice"
        className={`lb-scene ${className ?? ""}`} role="img" aria-label={aria} />
    );
  }
  return (
    <svg ref={gate.ref} viewBox="0 0 800 500" preserveAspectRatio="xMidYMid slice"
      className={`lb-scene ${gate.paused ? "lb-anim-paused " : ""}${className ?? ""}`}
      role="img" aria-label={aria}>
      {variant === "hero" && <SailScene uid={uid} accent={accent} seedName={seed} identity={identity} />}
      {variant === "terminal" && <TerminalScene uid={uid} accent={accent} seedName={seed} identity={identity} />}
      {variant === "boat" && <BoatScene uid={uid} accent={accent} seedName={seed} identity={identity} />}
      {variant === "cabin" && <CabinScene uid={uid} accent={accent} seedName={seed} identity={identity} />}
    </svg>
  );
});

export const DestinationArt = memo(function DestinationArt({ index, seed = `dest-${index}`, className, label, lang: _lang, ...ship }: {
  index: number; seed?: string; className?: string; label?: string;
} & ShipBoardProps) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const gate = useSceneGate(false);
  const aria = label ?? "Detailed illustrated river destination";
  if (!gate.mounted) {
    return (
      <svg ref={gate.ref} viewBox="0 0 800 500" preserveAspectRatio="xMidYMid slice"
        className={`lb-scene ${className ?? ""}`} role="img" aria-label={aria} />
    );
  }
  return (
    <svg ref={gate.ref} viewBox="0 0 800 500" preserveAspectRatio="xMidYMid slice"
      className={`lb-scene ${gate.paused ? "lb-anim-paused " : ""}${className ?? ""}`}
      role="img" aria-label={aria}>
      <DestinationScene uid={uid} accent={accentFor(seed)} index={index} seedName={seed}
        identity={resolveShip(ship)} />
    </svg>
  );
});

/** Brand mark: three-deck launch over a gold wave on deep ocean. */
export const LogoMark = memo(function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} role="img" aria-label="Launch Bangladesh logo">
      <defs>
        <linearGradient id="logoG" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#0E6BA8" />
          <stop offset="100%" stopColor="#07456F" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="46" height="46" rx="12" fill="url(#logoG)" />
      <circle cx="37" cy="11" r="4.4" fill={C.gold} />
      <circle cx="37" cy="11" r="7.5" fill={C.gold} opacity={0.25} />
      <g fill={C.white}>
        <rect x="15" y="12" width="15" height="5.6" rx="2.4" />
        <rect x="11" y="18.6" width="23" height="6" rx="2.4" />
        <rect x="8" y="25.4" width="27" height="6" rx="2.4" />
        <path d="M5.5 32.6 h32 l4.6 -3.8 -2.2 8.2 a4 4 0 0 1 -4 3.1 H12.6 a6.4 6.4 0 0 1 -6.2 -4.8 Z" />
      </g>
      <g fill="#14344F">
        {[17.5, 22.5, 27.5].map((cx) => <circle key={cx} cx={cx} cy="21.6" r="1.6" />)}
        {[13, 18.5, 24, 29.5].map((cx) => <circle key={cx} cx={cx} cy="28.4" r="1.6" />)}
        <rect x="25" y="13.4" width="3.6" height="3" rx="1" />
      </g>
      <rect x="8" y="25.4" width="27" height="1.7" fill={C.red} />
      <path d="M7 42.5 q5.5 -4.5 11 0 t11 0 t11 0" fill="none" stroke={C.gold}
        strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
});
