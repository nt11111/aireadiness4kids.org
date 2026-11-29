import type { Page } from "@playwright/test";
import { Timestamp } from "firebase-admin/firestore";
import type { Route } from "../routes";
import { randomBytes } from "node:crypto";
import { account, adminDb, call, signInBrowser, type Account } from "./firebase";
import { MODULES, stepSlugs } from "../routes";

const BIAS = "literate/bias-in-ai";
const BIAS_STEPS = ["what-is-bias", "where-it-comes-from", "scenario-hiring-bot", "check", "reflect", "recap"];

/**
 * Saved progress for the route's account: 3 of Bias in AI's 6 steps and its pre-check, or with
 * "complete", every step (parents get two learner profiles, the first with that progress).
 * Returns the learner id that has it.
 */
async function seedProgress(acct: Account, kind: "learner" | "parent", amount: true | "complete") {
  let learnerId: string;
  if (kind === "parent") {
    learnerId = (await call("/api/account/learners/create", { cookie: acct.cookie, body: { nickname: "Sam", gradeBand: "6-8" } })).json?.learner.id;
    await call("/api/account/learners/create", { cookie: acct.cookie, body: { nickname: "Kit", gradeBand: "3-5" } });
  } else {
    learnerId = (await adminDb.collection(`users/${acct.uid}/learners`).get()).docs[0].id;
  }
  const at = Timestamp.now();
  const steps = amount === "complete" ? BIAS_STEPS : BIAS_STEPS.slice(0, 3);
  await adminDb.doc(`users/${acct.uid}/learners/${learnerId}/progress/${BIAS.replace("/", "__")}`).set({
    moduleId: BIAS,
    steps: Object.fromEntries(steps.map((s) => [s, at])),
    startedAt: at,
    updatedAt: at,
    ...(amount === "complete" ? { completedAt: at } : {}),
    pre: { score: amount === "complete" ? 1 : 2, outOf: 3, at },
  });
  return learnerId;
}

/**
 * Gets the route's account ready (signing the page's browser in unless the route is looked at
 * signed out), and returns the path to open: "{cert}" in a route's path becomes the id of a
 * certificate issued for it, "{courseCert}" a course certificate for AI Literate (route progress
 * "course": every AI Literate module finished), and "{creatorCert}" a creator credential for AI
 * Fluent, written the way scripts/issue-creator-credential.ts writes it.
 */
export async function prepare(page: Page, route: Route): Promise<string> {
  if (!route.auth) return route.path;
  const kind = route.auth === "parent" ? "parent" : "learner";
  const acct = kind === "parent" ? await account("parent") : await account("learner", route.auth === "learner" ? { ageBand: route.ageBand } : { role: route.auth as "admin" | "facilitator" });
  let path = route.path;
  if (route.progress === "course") {
    const learnerId = await finishCourse(acct, "literate");
    path = path.replace("{courseCert}", await issued("/api/certificates/issue-course", acct, { learnerId, trackId: "literate" }));
  } else if (route.progress) {
    const learnerId = await seedProgress(acct, kind, route.progress);
    if (path.includes("{cert}")) {
      const res = await call("/api/certificates/issue", { cookie: acct.cookie, body: { learnerId, moduleId: BIAS } });
      if (res.status !== 200) throw new Error(`certificate: ${res.status} ${res.text}`);
      path = path.replace("{cert}", res.json?.id);
    }
  }
  if (path.includes("{creatorCert}")) {
    const id = randomBytes(16).toString("base64url");
    await adminDb.doc(`certificates/${id}`).create({ uid: acct.uid, learnerId: "", scope: "creator", refId: "fluent", displayName: "Sample Creator", issuedAt: Timestamp.now(), public: true });
    path = path.replace("{creatorCert}", id);
  }
  if (!route.signedOut) await signInBrowser(page.context(), acct);
  return path;
}

async function issued(route: string, acct: Account, body: unknown): Promise<string> {
  const res = await call(route, { cookie: acct.cookie, body });
  if (res.status !== 200) throw new Error(`${route}: ${res.status} ${res.text}`);
  return res.json?.id;
}

/** Every step of every module in a track, through the real progress route. Returns the learner id. */
export async function finishCourse(acct: Account, trackId: string): Promise<string> {
  const learnerId = (await adminDb.collection(`users/${acct.uid}/learners`).get()).docs[0].id;
  for (const m of MODULES.filter((id) => id.startsWith(`${trackId}/`))) {
    for (const step of stepSlugs(m)) {
      const res = await call("/api/progress/step", { cookie: acct.cookie, body: { learnerId, moduleId: m, step } });
      if (res.status !== 200) throw new Error(`step ${m}/${step}: ${res.status} ${res.text}`);
    }
  }
  return learnerId;
}
