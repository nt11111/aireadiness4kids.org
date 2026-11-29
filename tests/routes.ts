import { readdirSync } from "node:fs";

// Every page touched so far. Add new routes here as phases land.
// Module pages mirror src/content/modules/<track>/<slug>/ (checked by a test in a11y.spec.ts).
export const MODULES = [
  "aware/what-is-ai",
  "aware/ai-helpers",
  "aware/smart-ai-user",
  "aware/kindness-feelings-and-ai",
  "aware/my-digital-footprint",
  "literate/how-ai-actually-works",
  "literate/bias-in-ai",
  "literate/ai-and-schoolwork",
  "literate/deepfakes-and-misinformation",
  "literate/privacy-and-your-data",
  "literate/ethical-dilemmas-in-ai",
  "fluent/ai-landscape-today",
  "fluent/ai-ethics-and-the-rules",
  "fluent/algorithmic-bias-and-justice",
  "fluent/ai-and-the-future-of-work",
  "fluent/building-responsibly",
  "fluent/advocacy-and-action",
];

// The sample module's lesson steps, in order (src/content/modules/literate/bias-in-ai/NN-*.mdx).
export const BIAS_MODULE = "/courses/literate/bias-in-ai";
export const BIAS_STEPS = ["what-is-bias", "where-it-comes-from", "scenario-hiring-bot", "check", "reflect", "recap"];

/** A module's step slugs in order, read from its NN-slug.mdx files. */
export const stepSlugs = (m: string) =>
  readdirSync(`src/content/modules/${m}`).filter((f) => /^\d{2}-.+\.mdx$/.test(f)).sort().map((f) => f.slice(3, -4));

// One whole module per course, screenshotted and checked step by step; every other module gets its overview, step 1, and guide.
export const FULL_MODULES = ["aware/what-is-ai", "literate/deepfakes-and-misinformation", "fluent/ai-landscape-today"];
const NEW_MODULES = MODULES.filter((m) => m !== "literate/bias-in-ai");

/**
 * auth: sign in as this kind of account first (steps 2+ and account pages need a session).
 * progress: give that account saved progress first (3 steps, or all of them, and the pre-check of
 * Bias in AI; parents get two learner profiles, the first with that progress). See support/routes.ts.
 */
export type Route = {
  name: string;
  path: string;
  lesson?: boolean;
  auth?: "learner" | "parent" | "facilitator" | "admin";
  /** "complete": every step of Bias in AI done. A path with "{cert}" gets a certificate issued for it. */
  progress?: true | "complete" | "course";
  /** Set up the account (and certificate), but look at the page signed out. */
  signedOut?: boolean;
  /** A learner account's age band (default 13to15). "13to17" is an account from before the split. */
  ageBand?: "13to15" | "16to17" | "18plus" | "13to17";
};

export const ROUTES: Route[] = [
  { name: "home", path: "/" },
  { name: "courses", path: "/courses" },
  { name: "course-aware", path: "/courses/aware" },
  { name: "course-literate", path: "/courses/literate" },
  { name: "course-fluent", path: "/courses/fluent" },
  ...MODULES.map((m) => ({ name: `module-${m.replace("/", "-")}`, path: `/courses/${m}` })),
  ...BIAS_STEPS.map((s, i): Route => ({ name: `step-${s}`, path: `${BIAS_MODULE}/${s}`, lesson: true, ...(i > 0 ? { auth: "learner" } : {}) })),
  ...NEW_MODULES.flatMap((m) =>
    stepSlugs(m)
      .map((s, i): Route => ({ name: `step-${m.replace("/", "-")}-${i + 1}`, path: `/courses/${m}/${s}`, lesson: true, ...(i > 0 ? { auth: "learner" } : {}) }))
      .filter((_r, i) => i === 0 || FULL_MODULES.includes(m)),
  ),
  // AI Fluent's fairness slider: a Try it with no AI tool and no warning.
  { name: "step-fluent-algorithmic-bias-and-justice-4", path: `/courses/fluent/algorithmic-bias-and-justice/${stepSlugs("fluent/algorithmic-bias-and-justice")[3]}`, lesson: true, auth: "learner" },
  // A Try it that links to the ARK practice tool, and the tool itself (for a learner, and closed for a parent).
  { name: "step-fluent-building-responsibly-4", path: `/courses/fluent/building-responsibly/${stepSlugs("fluent/building-responsibly")[3]}`, lesson: true, auth: "learner" },
  { name: "practice", path: `/practice?step=fluent/building-responsibly/${stepSlugs("fluent/building-responsibly")[3]}`, auth: "learner" },
  { name: "practice-parent", path: "/practice", auth: "parent" },
  ...["1", "2", "3"].map((n) => ({ name: `dev-aware-preview-${n}`, path: `/dev/lesson-preview/${n}`, lesson: true })),
  { name: "educators", path: "/educators" },
  { name: "educators-guide-bias-in-ai", path: "/educators/literate/bias-in-ai" },
  ...NEW_MODULES.map((m) => ({ name: `educators-guide-${m.replace("/", "-")}`, path: `/educators/${m}` })),
  { name: "signin", path: "/signin" },
  { name: "signup", path: "/signup" },
  { name: "reset-password", path: "/reset-password" },
  { name: "auth-callback-invalid", path: "/auth/callback" },
  { name: "account-deleted", path: "/account-deleted" },
  { name: "account-learner", path: "/account", auth: "learner" },
  { name: "account-parent", path: "/account", auth: "parent" },
  { name: "add-first-learner", path: "/account/add-learner?next=%2Fcourses%2Fliterate%2Fbias-in-ai%2Fwhere-it-comes-from", auth: "parent" },
  { name: "my-learning-empty", path: "/my-learning", auth: "learner" },
  { name: "my-learning-progress", path: "/my-learning", auth: "learner", progress: true },
  { name: "my-learning-parent-progress", path: "/my-learning", auth: "parent", progress: true },
  { name: "home-continue", path: "/", auth: "learner", progress: true },
  { name: "course-literate-progress", path: "/courses/literate", auth: "learner", progress: true },
  { name: "module-bias-in-ai-progress", path: BIAS_MODULE, auth: "learner", progress: true },
  { name: "check-bias-in-ai-pre", path: "/check/bias-in-ai/pre" },
  { name: "check-bias-in-ai-post", path: "/check/bias-in-ai/post?src=test-workshop" },
  { name: "complete-not-yet", path: `${BIAS_MODULE}/complete`, auth: "learner", progress: true },
  { name: "complete-learner", path: `${BIAS_MODULE}/complete`, auth: "learner", progress: "complete" },
  { name: "complete-learner-16plus", path: `${BIAS_MODULE}/complete`, auth: "learner", progress: "complete", ageBand: "16to17" },
  { name: "complete-parent", path: `${BIAS_MODULE}/complete`, auth: "parent", progress: "complete" },
  { name: "certificate-learner", path: "/certificates/{cert}", auth: "learner", progress: "complete" },
  { name: "certificate-learner-16plus", path: "/certificates/{cert}", auth: "learner", progress: "complete", ageBand: "16to17" },
  { name: "certificate-learner-old-band", path: "/certificates/{cert}", auth: "learner", progress: "complete", ageBand: "13to17" },
  { name: "certificate-child", path: "/certificates/{cert}", auth: "parent", progress: "complete" },
  { name: "certificate-course", path: "/certificates/{courseCert}", auth: "learner", progress: "course", ageBand: "16to17" },
  { name: "certificate-creator", path: "/certificates/{creatorCert}", auth: "learner", ageBand: "18plus" },
  { name: "verify-course", path: "/verify/{courseCert}", auth: "learner", progress: "course", signedOut: true },
  { name: "verify-creator", path: "/verify/{creatorCert}", auth: "learner", signedOut: true },
  { name: "my-learning-course-done", path: "/my-learning", auth: "learner", progress: "course", ageBand: "16to17" },
  { name: "verify", path: "/verify/{cert}", auth: "learner", progress: "complete", signedOut: true },
  { name: "verify-not-found", path: "/verify/AAAAAAAAAAAAAAAAAAAAAA" },
  { name: "admin", path: "/admin", auth: "admin" },
  { name: "admin-filtered", path: "/admin?source=_none&from=2026-01-01", auth: "admin" },
  { name: "present-index", path: "/present", auth: "facilitator" },
  { name: "present-check-slide", path: "/present/literate/bias-in-ai?src=test-workshop#slide-5", auth: "facilitator" },
  { name: "forbidden", path: "/admin", auth: "learner" },
  { name: "present", path: "/present/literate/bias-in-ai", auth: "facilitator" },
  { name: "about", path: "/about" },
  { name: "get-involved", path: "/get-involved" },
  { name: "donate", path: "/donate" },
  { name: "contact", path: "/contact" },
  { name: "workshops", path: "/workshops" },
  { name: "privacy", path: "/privacy" },
  { name: "terms", path: "/terms" },
  { name: "accessibility", path: "/accessibility" },
  { name: "dev-components", path: "/dev/components" },
  { name: "404", path: "/this-page-does-not-exist" },
];
