/**
 * Issue a "Course creator" credential: a public, verifiable certificate saying this person designed
 * and wrote one of ARK's courses (scope "creator" in src/lib/certificates.ts). Only someone with the
 * service account can issue one; there's no route for it on the site.
 *
 *   node scripts/issue-creator-credential.ts <email> <aware|literate|fluent> "<Name on the credential>"           (preview)
 *   node scripts/issue-creator-credential.ts <email> <aware|literate|fluent> "<Name on the credential>" --apply   (writes it)
 *
 * The person needs an ARK account with that email; the credential then shows on their My learning
 * page and at /certificates/<id>, with the share card and "Add to LinkedIn". Running it again for
 * the same person and course prints the one already issued instead of making a second.
 *
 * Credentials (never commit them), as for scripts/set-role.ts:
 *   - GOOGLE_APPLICATION_CREDENTIALS=/path/to/service-account.json (delete the file when you're done), or
 *   - FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY, and PUBLIC_FIREBASE_PROJECT_ID in your shell.
 * With FIRESTORE_EMULATOR_HOST and FIREBASE_AUTH_EMULATOR_HOST set, it uses the local emulators.
 */
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { applicationDefault, cert, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, Timestamp } from "firebase-admin/firestore";

const SITE = "https://aireadiness4kids.org";
const args = process.argv.slice(2);
const apply = args.includes("--apply");
const [email, trackId, name] = args.filter((a) => a !== "--apply");
const usage = 'Usage: node scripts/issue-creator-credential.ts <email> <aware|literate|fluent> "<Name on the credential>" [--apply]';

if (!email || !trackId || !name) {
  console.error(usage);
  process.exit(1);
}
if (!/^[a-z]{1,20}$/.test(trackId) || !existsSync(new URL(`../src/content/tracks/${trackId}.md`, import.meta.url))) {
  console.error(`No course called "${trackId}". Use one of the ids in src/content/tracks/ (aware, literate, fluent).`);
  process.exit(1);
}
// Same characters as display names (src/lib/account-rules.ts), a little longer for full names.
if (!/^[\p{L}\p{M}0-9 .'’-]{1,60}$/u.test(name.trim())) {
  console.error("The name can use letters, numbers, spaces, and . ' - only (up to 60 characters).");
  process.exit(1);
}

const projectId = process.env.PUBLIC_FIREBASE_PROJECT_ID ?? process.env.GCLOUD_PROJECT ?? (process.env.FIRESTORE_EMULATOR_HOST ? "demo-ark" : undefined);
const emulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST);
const credential = emulator
  ? undefined
  : process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY
    ? cert({ projectId, clientEmail: process.env.FIREBASE_CLIENT_EMAIL, privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n") })
    : applicationDefault();
initializeApp({ projectId, ...(credential ? { credential } : {}) });
const db = getFirestore();

const user = await getAuth().getUserByEmail(email).catch(() => null);
if (!user) {
  console.error(`No account found for ${email}. They need to sign up on ${SITE} first.`);
  process.exit(1);
}
if (!(await db.doc(`users/${user.uid}`).get()).exists) {
  console.error(`${email} signed in but never finished sign-up. They need to finish creating their ARK account first.`);
  process.exit(1);
}

const existing = (await db.collection("certificates").where("uid", "==", user.uid).get()).docs.filter((d) => d.get("scope") === "creator" && d.get("refId") === trackId);
if (existing.length) {
  console.log(`${email} already has a creator credential for ${trackId}:`);
  for (const d of existing) console.log(`  ${d.id} (name: ${d.get("displayName")})  ${SITE}/verify/${d.id}`);
  process.exit(0);
}

const self = await db.collection(`users/${user.uid}/learners`).where("isSelf", "==", true).limit(1).get();
const data = { uid: user.uid, learnerId: self.docs[0]?.id ?? "", scope: "creator", refId: trackId, displayName: name.trim(), issuedAt: Timestamp.now(), public: true };

if (!apply) {
  console.log(`Preview (nothing written${emulator ? ", emulator" : ""}): a creator credential for ${email}, course "${trackId}", name "${data.displayName}".`);
  console.log("Run again with --apply to issue it.");
  process.exit(0);
}

const id = randomBytes(16).toString("base64url");
await db.doc(`certificates/${id}`).create(data);
console.log(`Issued${emulator ? " (emulator)" : ""}: creator credential ${id} for ${email}, course "${trackId}", name "${data.displayName}".`);
console.log(`  Credential ID:  ${id}`);
console.log(`  Credential URL: ${SITE}/verify/${id}`);
console.log(`  Their page:     ${SITE}/certificates/${id} (signed in; has the Add to LinkedIn button)`);
