/**
 * Course certificates (every module in a track) and creator credentials, on the emulators only.
 *
 *   course   issued from the learner's account once every module in the course is finished; public
 *            on the same terms as module certificates; counted once in stats/*
 *   creator  only scripts/issue-creator-credential.ts can issue one; public; "designed and wrote"
 */
import { spawnSync } from "node:child_process";
import { test, expect } from "@playwright/test";
import { EMULATORS } from "../scripts/test-env.mjs";
import { MODULES, stepSlugs } from "./routes";
import { account, adminDb, adminAuth, call, signInBrowser, unique } from "./support/firebase";
import { finishCourse } from "./support/routes";
import { hydrated } from "./support/hydration";

const LITERATE = MODULES.filter((m) => m.startsWith("literate/"));
const issueCourse = (cookie: string, learnerId: string, trackId = "literate") => call("/api/certificates/issue-course", { cookie, body: { learnerId, trackId } });
const selfLearner = async (uid: string) => (await adminDb.collection(`users/${uid}/learners`).get()).docs[0].id;

test.describe("course certificates", () => {
  test("only once every module is done; public, issued once, and counted once", async () => {
    const src = `t-${unique()}`.toLowerCase().slice(0, 40);
    const a = await account("learner");
    await adminDb.doc(`users/${a.uid}`).update({ firstSrc: src });
    const learnerId = await selfLearner(a.uid);
    // Every module but the last one's final step.
    for (const m of LITERATE) {
      const steps = stepSlugs(m);
      for (const step of m === LITERATE.at(-1) ? steps.slice(0, -1) : steps) await call("/api/progress/step", { cookie: a.cookie, body: { learnerId, moduleId: m, step } });
    }
    expect((await issueCourse(a.cookie, learnerId)).json).toEqual({ error: "not-complete" });
    await call("/api/progress/step", { cookie: a.cookie, body: { learnerId, moduleId: LITERATE.at(-1), step: stepSlugs(LITERATE.at(-1)!).at(-1) } });

    const first = await issueCourse(a.cookie, learnerId);
    expect(first.json).toMatchObject({ ok: true, public: true, issued: true });
    const id = first.json?.id as string;
    expect((await issueCourse(a.cookie, learnerId)).json).toMatchObject({ id, issued: false });
    expect((await adminDb.doc(`certificates/${id}`).get()).data()).toMatchObject({ uid: a.uid, learnerId, scope: "course", refId: "literate", public: true });
    expect((await adminDb.doc(`stats/bySrc_${src}`).get()).get("courseCertificates")).toBe(1);

    const verify = await call(`/verify/${id}`, { method: "GET" });
    expect(verify.status).toBe(200);
    expect(verify.text).toContain("completed the course");
    expect(verify.text).toContain("Course certificate");
    expect(verify.text).toContain(`all ${LITERATE.length} modules`);
  });

  test("unknown courses, other people's learners, and signed-out calls are refused", async () => {
    const a = await account("learner");
    const b = await account("learner");
    const learnerId = await selfLearner(a.uid);
    expect((await issueCourse(a.cookie, learnerId, "nope")).status).toBe(404);
    expect((await issueCourse(b.cookie, learnerId)).status).toBe(404);
    expect((await call("/api/certificates/issue-course", { body: { learnerId, trackId: "literate" } })).status).toBe(401);
  });

  test("a child's course certificate is private", async () => {
    const p = await account("parent");
    const kid = (await call("/api/account/learners/create", { cookie: p.cookie, body: { nickname: "Sunny", gradeBand: "6-8" } })).json?.learner.id as string;
    for (const m of LITERATE) for (const step of stepSlugs(m)) await call("/api/progress/step", { cookie: p.cookie, body: { learnerId: kid, moduleId: m, step } });
    const res = await issueCourse(p.cookie, kid);
    expect(res.json).toMatchObject({ ok: true, public: false });
    expect((await call(`/verify/${res.json?.id}`, { method: "GET" })).status).toBe(404);
  });

  test("finishing the last module offers the course certificate, with its LinkedIn card", async ({ page, context }) => {
    const a = await account("learner", { ageBand: "16to17" });
    await finishCourse(a, "literate");
    await signInBrowser(context, a);
    await page.goto(`/courses/${LITERATE.at(-1)}/complete`, { waitUntil: "networkidle" });
    const panel = page.locator("[data-certificate-panel=course]");
    await expect(panel.getByRole("heading", { name: "Your AI Literate course certificate" })).toBeVisible();
    await hydrated(page);
    await panel.getByRole("button", { name: "Get my course certificate" }).click();
    const card = panel.locator("[data-certificate-share='16plus']");
    await expect(card).toBeVisible();
    const href = await card.getByRole("link", { name: "Add to LinkedIn (opens in a new tab)" }).getAttribute("href");
    expect(new URL(href!).searchParams.get("name")).toBe("AI Literate course (ARK)");

    await page.goto("/my-learning");
    const section = page.locator("[data-course-certificates]");
    await expect(section.getByRole("link", { name: /View and print/ })).toBeVisible();
    await page.goto(`/certificates/${new URL(href!).searchParams.get("certId")}`);
    await expect(page.locator("[data-cert-heading]")).toHaveText("Course certificate");
    await expect(page.locator("[data-cert-action]")).toHaveText("completed the course");
    await expect(page.locator("[data-cert-module]")).toHaveText("AI Literate");
  });

  test("a course that isn't finished shows no course panel", async ({ page, context }) => {
    const a = await account("learner");
    const learnerId = await selfLearner(a.uid);
    for (const step of stepSlugs(LITERATE[0])) await call("/api/progress/step", { cookie: a.cookie, body: { learnerId, moduleId: LITERATE[0], step } });
    await signInBrowser(context, a);
    await page.goto(`/courses/${LITERATE[0]}/complete`);
    await expect(page.locator("[data-certificate-panel=module]")).toBeVisible();
    await expect(page.locator("[data-certificate-panel=course]")).toHaveCount(0);
  });
});

test.describe("creator credentials", () => {
  const script = (...args: string[]) =>
    spawnSync(process.execPath, ["scripts/issue-creator-credential.ts", ...args], {
      encoding: "utf8",
      env: { ...process.env, FIRESTORE_EMULATOR_HOST: EMULATORS.firestore, FIREBASE_AUTH_EMULATOR_HOST: EMULATORS.auth, PUBLIC_FIREBASE_PROJECT_ID: "demo-ark" },
    });

  test("only the script issues one: preview, apply, then it won't make a second", async ({ page, context }) => {
    const a = await account("learner", { ageBand: "18plus" });
    const mine = async () => (await adminDb.collection("certificates").where("uid", "==", a.uid).get()).docs.filter((d) => d.get("scope") === "creator");

    const preview = script(a.email, "fluent", "Neil Todkar");
    expect(preview.status, preview.stderr).toBe(0);
    expect(preview.stdout).toContain("Preview (nothing written");
    expect(await mine()).toHaveLength(0);

    const applied = script(a.email, "fluent", "Neil Todkar", "--apply");
    expect(applied.status, applied.stderr).toBe(0);
    const docs = await mine();
    expect(docs).toHaveLength(1);
    const id = docs[0].id;
    expect(docs[0].data()).toMatchObject({ uid: a.uid, scope: "creator", refId: "fluent", displayName: "Neil Todkar", public: true });
    expect(applied.stdout).toContain(`https://aireadiness4kids.org/verify/${id}`);

    const again = script(a.email, "fluent", "Neil Todkar", "--apply");
    expect(again.stdout).toContain("already has a creator credential");
    expect(await mine()).toHaveLength(1);

    const verify = await call(`/verify/${id}`, { method: "GET" });
    expect(verify.status).toBe(200);
    expect(verify.text).toContain("designed and wrote the course");
    expect(verify.text).toContain("Course creator credential");
    expect(verify.text).toContain("Neil Todkar");

    await signInBrowser(context, a);
    await page.goto(`/certificates/${id}`, { waitUntil: "networkidle" });
    await expect(page.locator("[data-cert-heading]")).toHaveText("Course creator");
    await expect(page.locator("[data-cert-action]")).toHaveText("designed and wrote the course");
    const href = await page.locator("[data-certificate-share='16plus']").getByRole("link", { name: "Add to LinkedIn (opens in a new tab)" }).getAttribute("href");
    expect(Object.fromEntries(new URL(href!).searchParams)).toMatchObject({ name: "Course Creator: AI Fluent (ARK)", organizationId: "144187544", certId: id });
    await page.goto("/my-learning");
    await expect(page.locator("[data-creator-credentials]").getByRole("heading", { name: "Course creator: AI Fluent" })).toBeVisible();
  });

  test("the script refuses unknown people, courses, and odd names", async () => {
    expect(script(`nobody-${unique()}@example.test`, "fluent", "Someone", "--apply").status).toBe(1);
    const a = await account("learner");
    expect(script(a.email, "chemistry", "Someone", "--apply").status).toBe(1);
    expect(script(a.email, "fluent", "<script>", "--apply").status).toBe(1);
    expect((await adminDb.collection("certificates").where("uid", "==", a.uid).get()).size).toBe(0);
    await adminAuth.getUser(a.uid); // still there, untouched
  });

  test("there's no route that issues one", async () => {
    const a = await account("learner");
    const learnerId = await selfLearner(a.uid);
    for (const path of ["/api/certificates/issue", "/api/certificates/issue-course"]) {
      const res = await call(path, { cookie: a.cookie, body: { learnerId, trackId: "fluent", moduleId: "fluent", scope: "creator" } });
      expect(res.status).toBeGreaterThanOrEqual(400);
    }
    expect((await adminDb.collection("certificates").where("uid", "==", a.uid).get()).size).toBe(0);
  });
});
