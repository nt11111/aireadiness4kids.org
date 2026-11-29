/**
 * Sharing certificates on LinkedIn and elsewhere, the split 13 to 17 age band, "Update my age", and
 * the /verify rate limit. Emulators only.
 *
 *   16 and over       "Add it to your LinkedIn" with the button, credential id and URL
 *   13 to 15          "Show this certificate off!", the same rows, a plain LinkedIn link + age note
 *   old "13to17"      read as under 16 until the learner updates their age
 *   children          no card, no code: the certificate stays private
 */
import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { BIAS_MODULE, BIAS_STEPS } from "./routes";
import { account, adminDb, BASE, call, createUser, idTokenFor, signInBrowser, unique, type TestAgeBand } from "./support/firebase";
import { beforeHydration, hydrated } from "./support/hydration";

const MOD = "literate/bias-in-ai";

async function learnerWithCert(ageBand: TestAgeBand, name = "Robin") {
  const acct = await account("learner", { ageBand, name });
  const learnerId = (await adminDb.collection(`users/${acct.uid}/learners`).get()).docs[0].id;
  for (const step of BIAS_STEPS) await call("/api/progress/step", { cookie: acct.cookie, body: { learnerId, moduleId: MOD, step } });
  const res = await call("/api/certificates/issue", { cookie: acct.cookie, body: { learnerId, moduleId: MOD } });
  expect(res.json).toMatchObject({ ok: true, public: true });
  expect(Date.parse(res.json?.issuedAt)).not.toBeNaN();
  return { ...acct, learnerId, certId: res.json?.id as string };
}

async function noSeriousAxe(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.help}`)).toEqual([]);
}

function expectLinkedInHref(href: string | null, certId: string) {
  const url = new URL(href ?? "");
  expect(url.origin + url.pathname).toBe("https://www.linkedin.com/profile/add");
  expect(url.searchParams.get("startTask")).toBe("CERTIFICATION_NAME");
  expect(url.searchParams.get("name")).toBe("Bias in AI (AI Literate, ARK)");
  expect(url.searchParams.get("certId")).toBe(certId);
  expect(url.searchParams.get("certUrl")).toBe(`https://aireadiness4kids.org/verify/${certId}`);
  expect(url.searchParams.get("issueYear")).toMatch(/^\d{4}$/);
  expect(url.searchParams.get("issueMonth")).toMatch(/^([1-9]|1[0-2])$/);
  // ARK's LinkedIn page (ARK_LINKEDIN_ORG_ID), so LinkedIn shows its name and logo.
  expect(url.searchParams.get("organizationId")).toBe("144187544");
  expect(url.searchParams.has("organizationName")).toBe(false);
}

test.describe("certificate share card", () => {
  test("16 and over: LinkedIn first, with the credential id and URL to copy", async ({ page, context }) => {
    const a = await learnerWithCert("16to17");
    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
    await signInBrowser(context, a);
    await page.goto(`/certificates/${a.certId}`, { waitUntil: "networkidle" });
    const card = page.locator("[data-certificate-share]");
    await expect(card).toHaveAttribute("data-certificate-share", "16plus");
    await expect(card.getByRole("heading", { name: "Add it to your LinkedIn" })).toBeVisible();
    const button = card.getByRole("link", { name: "Add to LinkedIn (opens in a new tab)" });
    await expect(button).toHaveAttribute("target", "_blank");
    await expect(button).toHaveAttribute("rel", "noopener noreferrer");
    expectLinkedInHref(await button.getAttribute("href"), a.certId);
    await expect(card.getByText("On LinkedIn, leave the expiration date empty. ARK certificates don't expire.")).toBeVisible();
    await expect(card.getByText(a.certId, { exact: true })).toBeVisible();
    await expect(card.getByText(`https://aireadiness4kids.org/verify/${a.certId}`)).toBeVisible();

    // Keyboard: Tab reaches the copy buttons; Enter copies and says so to screen readers.
    await hydrated(page);
    const copyId = card.getByRole("button", { name: /Credential ID$/ });
    await copyId.focus();
    await page.keyboard.press("Enter");
    await expect(card.locator("[aria-live=polite]")).toHaveText("Credential ID copied");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(a.certId);
    await expect(copyId).toContainText("Copied");
    await page.keyboard.press("Tab");
    await expect(card.getByRole("button", { name: /Credential URL$/ })).toBeFocused();
    await page.keyboard.press("Enter");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`https://aireadiness4kids.org/verify/${a.certId}`);
    await expect(card.locator("[aria-live=polite]")).toHaveText("Credential URL copied");
    await noSeriousAxe(page);
  });

  test("13 to 15: show it off elsewhere, with LinkedIn as a plain link and its age note", async ({ page, context }) => {
    const a = await learnerWithCert("13to15");
    await signInBrowser(context, a);
    await page.goto(`/certificates/${a.certId}`, { waitUntil: "networkidle" });
    const card = page.locator("[data-certificate-share]");
    await expect(card).toHaveAttribute("data-certificate-share", "13to15");
    await expect(card.getByRole("heading", { name: "Show this certificate off!" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Add it to your LinkedIn" })).toHaveCount(0);
    await expect(card.getByText(a.certId, { exact: true })).toBeVisible();
    await expect(card.getByRole("button", { name: "Copy Credential ID" })).toBeVisible();
    await expect(card.getByRole("button", { name: "Copy Credential URL" })).toBeVisible();
    const link = card.getByRole("link", { name: "Add to LinkedIn (opens in a new tab)" });
    // A text link, not a button.
    await expect(link).not.toHaveAttribute("data-slot", "button");
    expect(await link.evaluate((el) => el.className)).not.toContain("min-h-12");
    expectLinkedInHref(await link.getAttribute("href"), a.certId);
    await expect(card.getByText("LinkedIn accounts are for ages 16 and up.")).toBeVisible();
    await noSeriousAxe(page);
  });

  test("an account from before the split (13to17) counts as under 16", async ({ page, context }) => {
    const a = await learnerWithCert("13to17");
    await signInBrowser(context, a);
    await page.goto(`/certificates/${a.certId}`);
    await expect(page.locator("[data-certificate-share]")).toHaveAttribute("data-certificate-share", "13to15");
  });

  test("a child's certificate gets no card and no code", async ({ page, context }) => {
    const p = await account("parent");
    const kid = (await call("/api/account/learners/create", { cookie: p.cookie, body: { nickname: "Sunny", gradeBand: "3-5" } })).json?.learner.id as string;
    for (const step of BIAS_STEPS) await call("/api/progress/step", { cookie: p.cookie, body: { learnerId: kid, moduleId: MOD, step } });
    const id = (await call("/api/certificates/issue", { cookie: p.cookie, body: { learnerId: kid, moduleId: MOD } })).json?.id as string;
    await signInBrowser(context, p);
    await page.goto(`/certificates/${id}`);
    await expect(page.getByText("It's private: there's no public page for it.")).toBeVisible();
    await expect(page.locator("[data-certificate-share]")).toHaveCount(0);
    await expect(page.locator("[data-linkedin]")).toHaveCount(0);
    expect(await page.content()).not.toContain("linkedin.com/profile/add");

    await page.goto(`${BIAS_MODULE}/complete`);
    await expect(page.getByRole("link", { name: "View and print" })).toBeVisible();
    await expect(page.locator("[data-certificate-share]")).toHaveCount(0);
  });

  test("the completion page shows the card as soon as the certificate is issued", async ({ page, context }) => {
    const a = await account("learner", { ageBand: "16to17" });
    const learnerId = (await adminDb.collection(`users/${a.uid}/learners`).get()).docs[0].id;
    for (const step of BIAS_STEPS) await call("/api/progress/step", { cookie: a.cookie, body: { learnerId, moduleId: MOD, step } });
    await signInBrowser(context, a);
    await page.goto(`${BIAS_MODULE}/complete`, { waitUntil: "networkidle" });
    await expect(page.locator("[data-certificate-share]")).toHaveCount(0);
    await hydrated(page);
    await page.getByRole("button", { name: "Get my certificate" }).click();
    const card = page.locator("[data-certificate-share='16plus']");
    await expect(card).toBeVisible();
    const certId = (await adminDb.doc(`users/${a.uid}/learners/${learnerId}/progress/literate__bias-in-ai`).get()).get("certificateId");
    expectLinkedInHref(await card.getByRole("link", { name: "Add to LinkedIn (opens in a new tab)" }).getAttribute("href"), certId);
    // And on a later visit, from the server render.
    await page.reload();
    await expect(page.locator("[data-certificate-share='16plus']")).toBeVisible();
  });
});

test.describe("age bands and Update my age", () => {
  test("sign-up takes only the new bands", async () => {
    const user = await createUser();
    const res = await call("/api/session", { body: { idToken: await idTokenFor(user), signup: { accountType: "learner", ageBand: "13to17", displayName: "Old" } } });
    expect(res.status).toBe(400);
    expect((await adminDb.doc(`users/${user.uid}`).get()).exists).toBe(false);
  });

  test("the band only moves up, only for learner accounts, and no date is stored", async () => {
    const a = await account("learner", { ageBand: "16to17" });
    const band = async () => (await adminDb.doc(`users/${a.uid}`).get()).get("ageBand");
    expect((await call("/api/account/age", { cookie: a.cookie, body: { ageBand: "13to15" } })).json).toEqual({ ok: true, changed: false });
    expect(await band()).toBe("16to17");
    expect((await call("/api/account/age", { cookie: a.cookie, body: { ageBand: "18plus" } })).json).toEqual({ ok: true, changed: true });
    expect(await band()).toBe("18plus");
    expect((await call("/api/account/age", { cookie: a.cookie, body: { ageBand: "under13" } })).status).toBe(400);
    expect((await call("/api/account/age", { cookie: a.cookie, body: { ageBand: "18plus", month: 1, year: 2000 } })).status).toBe(400);
    const profile = (await adminDb.doc(`users/${a.uid}`).get()).data() ?? {};
    expect(Object.keys(profile).sort()).toEqual(["accountType", "ageBand", "createdAt", "displayName", "firstSrc"]);

    const old = await account("learner", { ageBand: "13to17" });
    expect((await call("/api/account/age", { cookie: old.cookie, body: { ageBand: "13to15" } })).json).toEqual({ ok: true, changed: true });
    expect((await adminDb.doc(`users/${old.uid}`).get()).get("ageBand")).toBe("13to15");

    const parent = await account("parent");
    expect((await call("/api/account/age", { cookie: parent.cookie, body: { ageBand: "18plus" } })).status).toBe(403);
    expect((await call("/api/account/age", { body: { ageBand: "18plus" } })).status).toBe(401);
    expect((await call("/api/account/age", { cookie: a.cookie, body: { ageBand: "18plus" }, origin: "https://evil.example" })).status).toBe(403);
  });

  test("on /account: a learner turning 16 moves up, and the card changes with it", async ({ page, context }) => {
    const a = await learnerWithCert("13to15");
    await signInBrowser(context, a);
    // Chosen before the island hydrates: kept.
    await beforeHydration(page, "/account", () => page.getByLabel("Month").selectOption("1"));
    await page.getByLabel("Year").selectOption(String(new Date().getFullYear() - 16));
    await page.getByRole("button", { name: "Update my age" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Updated. Thanks!" })).toBeVisible();
    expect((await adminDb.doc(`users/${a.uid}`).get()).get("ageBand")).toBe("16to17");
    await page.goto(`/certificates/${a.certId}`);
    await expect(page.locator("[data-certificate-share]")).toHaveAttribute("data-certificate-share", "16plus");

    // A younger answer changes nothing and says the same neutral thing.
    await page.goto("/account");
    await hydrated(page);
    await page.getByLabel("Month").selectOption("1");
    await page.getByLabel("Year").selectOption(String(new Date().getFullYear() - 10));
    await page.getByRole("button", { name: "Update my age" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Thanks. Your account is up to date." })).toBeVisible();
    expect((await adminDb.doc(`users/${a.uid}`).get()).get("ageBand")).toBe("16to17");
  });

  test("parents don't see Update my age", async ({ page, context }) => {
    await signInBrowser(context, await account("parent"));
    await page.goto("/account");
    await expect(page.getByRole("heading", { name: "Profile", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Update my age" })).toHaveCount(0);
  });
});

test.describe("verify page", () => {
  test("labels the id the way LinkedIn does", async () => {
    const a = await learnerWithCert("16to17");
    const res = await call(`/verify/${a.certId}`, { method: "GET" });
    expect(res.status).toBe(200);
    expect(res.text).toContain("Credential ID");
    expect(res.text).toContain(a.certId);
  });

  test("is rate-limited per IP", async () => {
    const ip = `verify-${unique()}`;
    const get = () => call("/verify/AAAAAAAAAAAAAAAAAAAAAA", { method: "GET", headers: { "x-ark-test-ip": ip } });
    for (let i = 0; i < 60; i++) expect((await get()).status).toBe(404);
    const limited = await get();
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBe("600");
    expect(limited.text).toContain("Too many checks for now");
    // Another IP isn't affected.
    expect((await call("/verify/AAAAAAAAAAAAAAAAAAAAAA", { method: "GET", headers: { "x-ark-test-ip": `${ip}-b` } })).status).toBe(404);
  });
});
