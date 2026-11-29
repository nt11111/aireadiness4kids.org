// Account rules shared by the server (validation) and the browser (form hints). No imports, so islands can use it.

/** Grade bands a learner can pick. Stored as-is; never a birth date or age. */
export const GRADE_BANDS = [
  { id: "k-2", label: "Kindergarten to grade 2" },
  { id: "3-5", label: "Grades 3 to 5" },
  { id: "6-8", label: "Grades 6 to 8" },
  { id: "9-12", label: "Grades 9 to 12" },
  { id: "adult", label: "Adult learner" },
] as const;
export type GradeBand = (typeof GRADE_BANDS)[number]["id"];

/**
 * Age bands stored on an account (brief section 8.2). Under-13s never get an account of their own.
 * 16 is LinkedIn's minimum age (and GDPR's default age of digital consent), so 13 to 17 is split there.
 */
export type AgeBand = "13to15" | "16to17" | "18plus";
export const AGE_BANDS: readonly AgeBand[] = ["13to15", "16to17", "18plus"];
/**
 * What a stored profile can hold: accounts made before the December 2026 split still say "13to17".
 * Read those as under 16 (the safer answer) until the learner updates their age on /account.
 */
export type StoredAgeBand = AgeBand | "13to17";

/** Order of the bands, so an age update only ever moves up. The old "13to17" ranks with 13to15. */
const RANK: Record<StoredAgeBand, number> = { "13to15": 1, "13to17": 1, "16to17": 2, "18plus": 3 };

/** 16 or older: old "13to17" accounts count as under 16. */
export const is16Plus = (band: StoredAgeBand | null | undefined) => band === "16to17" || band === "18plus";

/**
 * Whether an age update may replace `from` with `to`: only to a higher band, or from the old
 * "13to17" to the more precise "13to15". Never down.
 */
export const canRaiseBand = (from: StoredAgeBand, to: AgeBand) => RANK[to] > RANK[from] || (from === "13to17" && to === "13to15");
export type AccountType = "learner" | "parent";

/**
 * Display names and nicknames: letters, numbers, spaces, and . ' - only, up to 30 characters.
 * That rules out emails, links, and phone numbers, so a child's profile can't hold contact details.
 */
export const NAME_PATTERN = /^[\p{L}\p{M}0-9 .'’-]{1,30}$/u;
export const NAME_HINT = "Use letters, numbers, spaces, and . ' - only (up to 30 characters).";

export const MIN_PASSWORD = 10;
export const MAX_LEARNERS = 10;

/** Version of the parent notice a parent agreed to (stored with their consent). */
export const PARENT_NOTICE_VERSION = "draft-2026-09";

export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] as const;

/** Age band from a birth month (1-12) and year. Only the band leaves the browser, never the date. */
export function ageBandFrom(month: number, year: number, now = new Date()): "under13" | AgeBand {
  // The day isn't asked, so a birthday this month counts as not yet reached (the safer, younger answer).
  const age = now.getFullYear() - year - (now.getMonth() + 1 <= month ? 1 : 0);
  if (age < 13) return "under13";
  if (age < 16) return "13to15";
  return age < 18 ? "16to17" : "18plus";
}
