import { typeOf, type Plane } from '../scenario/scenario.ts';

/** Wake turbulence categories, and how far an aircraft has to stay behind another one because of them. */

const types = (text: string): ReadonlySet<string> => new Set(text.split(' '));

/** Heavy and light types as in ICAO Doc 8643, and B77F, as scenarios call a 777 freighter. All others are medium. */
const HEAVY = types(
    'A124 A225 A306 A30B A310 A332 A333 A337 A338 A339 A342 A343 A345 A346 A358 A359 A35K A3ST A400 A50 AN22 B1 B2 B52 B703 B741 B742 ' +
    'B743 B744 B748 B74D B74R B74S B762 B763 B764 B772 B773 B778 B779 B77L B77W B788 B789 B78X BLCF BSCA C135 C141 C17 C5 C5M CONC DC10 ' +
    'DC85 DC86 DC87 DC8Q E3CF E3TF E6 E767 IL62 IL76 IL86 IL96 K35A K35E K35R KC2 KE3 L101 MD11 MYA4 R135 SLCH T144 T160 TU95 VC10 VMT ' +
    'Y20 B77F',
);
const LIGHT = types(
    'A109 A129 AA5 AC11 AC50 AC56 AC68 AC6L AC95 AEST AN2 AN28 AS50 B06 B230 B350 B412 B430 BDOG BE10 BE20 BE23 BE30 BE33 BE36 BE50 ' +
    'BE55 BE58 BE60 BE70 BE76 BE80 BE95 BE99 BE9L BN2 BN2P BN2T C06T C150 C152 C172 C177 C182 C206 C207 C208 C210 C25A C25B C25M C303 ' +
    'C310 C337 C340 C402 C404 C414 C421 C425 C441 C500 C501 C510 C525 C526 C550 C551 C55B C72R C82R CP23 CRUZ D228 D28D DA20 DA40 DA42 ' +
    'DA50 DA62 DA64 DHC6 DR40 DV20 E110 E121 E50P EC30 F26T F406 G115 G3 GY80 H66 JS1 JS20 JS3 JS31 L39 L410 LJ25 M18 M20P M20T M339 MI2 MU2 ' +
    'P180 P28A P28R P28T P32R P32T P46T P68 P808 PA18 PA23 PA24 PA27 PA28 PA31 PA32 PA34 PA38 PA44 PA46 PAY1 PAY2 PAY3 PAY4 PC12 PC6T ' +
    'PC7 PC9 PRM1 PZ04 R22 R44 R66 RALL S601 SB05 SC7 SR20 SR22 SW2 SW3 SW4 T37 T38 TAMP TB30 TBM7 TBM8 TBM9 TOBA TRIN TRIS TUCA UH1 ' +
    'VL3',
);

/**
 * RECAT-EU has six categories, after weight and wingspan. The types are those that EUROCONTROL's paper names, and what
 * else is of that size. https://code7700.com/pdfs/wake_turbulence_recat-eu-september-2015.pdf
 */
const RECAT = {
  A: types('A124 A225 A388'),
  B: types('A332 A333 A337 A338 A339 A342 A343 A345 A346 A358 A359 A35K AN22 B741 B742 B743 B744 B748 B74D B74R B74S B772 B773 B778 B779 B77F B77L B77W B788 B789 B78X BLCF BSCA C5 C5M IL96'),
  D: types('A19N A20N A21N A318 A319 A320 A321 AN12 AN70 B37M B38M B39M B3XM B720 B722 B736 B737 B738 B739 BCS1 BCS3 C130 C160 C30J E290 E295 IL18 MD81 MD82 MD83 MD87 MD88 MD90 T154 T204 YK42'),
  F: types('ASTR B190 BE40 BE4W C212 C25C C560 C56X C650 C680 C68A D328 E120 E55P FA10 FA20 G150 H25A H25B H25C JS32 JS41 LJ31 LJ35 LJ40 LJ45 LJ55 LJ60 N262 SBR2 SF34 SH33 SH36'),
};
const LOWER_HEAVY = types('B752 B753');

export type Scheme = 'ICAO' | 'RECAT-EU';

/**
 * Nautical miles behind each category, by the category that follows. Where nothing is given, the radar minimum counts.
 * ICAO's are those of EASA, AMC6 ATS.TR.220.
 */
const BEHIND: Record<Scheme, Record<string, Record<string, number>>> = {
  ICAO: { J: { H: 6, M: 7, L: 8 }, H: { H: 4, M: 5, L: 6 }, M: { L: 5 } },
  'RECAT-EU': {
    A: { A: 3, B: 4, C: 5, D: 5, E: 6, F: 8 },
    B: { B: 3, C: 4, D: 4, E: 5, F: 7 },
    C: { C: 3, D: 3, E: 4, F: 6 },
    D: { F: 5 },
    E: { F: 4 },
    F: { F: 3 },
  },
};
export const wakeMiles = (ahead: string, behind: string, scheme: Scheme): number => BEHIND[scheme][ahead]?.[behind] ?? 0;

/** Super, heavy or light. Undefined for a medium type, and for one that nobody knows. */
export const weightOf = (type: string): 'J' | 'H' | 'L' | undefined => (type === 'A388' ? 'J' : HEAVY.has(type) ? 'H' : LIGHT.has(type) ? 'L' : undefined);

/** The category of an aircraft: J, H, M or L, or A to F. */
export function wakeOf(p: Plane, scheme: Scheme): string {
  const type = typeOf(p).toUpperCase();
  // What a flight plan says is only of use for types that nobody knows: the L in B738/L stands for equipment.
  const said = /^([JHML])\/|\/([JHML])-/.exec(p.plan?.type ?? '');
  const icao = weightOf(type) ?? said?.[1] ?? said?.[2] ?? 'M';
  if (scheme === 'ICAO') return icao;
  for (const [category, list] of Object.entries(RECAT)) if (list.has(type)) return category;
  return icao === 'J' ? 'A' : icao === 'H' || LOWER_HEAVY.has(type) ? 'C' : icao === 'L' ? 'F' : 'E';
}
