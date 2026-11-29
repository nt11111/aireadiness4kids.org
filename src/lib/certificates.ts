/**
 * Certificates (brief sections 7 and 8.2), server only. Three kinds, all in one collection:
 *
 *   certificates/{certId}   certId = 128 random bits, base64url (unguessable)
 *     uid, learnerId, scope, refId, displayName, issuedAt, public
 *
 *   scope "module"   one per finished module (refId: module id), issued from the learner's account
 *   scope "course"   one per finished course, every module in a track (refId: track id), issued
 *                    from the learner's account once the last module is done
 *   scope "creator"  "designed and wrote the course" (refId: track id). Only a founder issues these,
 *                    with scripts/issue-creator-credential.ts; there's no route for them.
 *
 * 13+ learners' certificates are public, so /verify/{certId} can confirm them (display name, module,
 * date, nothing else). A parent's child profile gets a printable certificate only: public is always
 * false, and /verify answers "not found" exactly as it does for an id that doesn't exist.
 *
 * A module's progress doc keeps its certificate id, and the learner doc keeps course certificate
 * ids (courseCertificates.{track}), so issuing twice (a double click, two tabs) returns the same
 * certificate and counts it once.
 */
import { randomBytes } from "node:crypto";
import { Timestamp } from "firebase-admin/firestore";
import { db } from "./firebase-admin";
import { HttpError, requireLearner } from "./authz";
import { getProfile } from "./accounts";
import { getCatalog, moduleDocId } from "./catalog";
import { bumpStats } from "./stats";

export const CERT_ID = /^[A-Za-z0-9_-]{22}$/;

export type CertificateScope = "module" | "course" | "creator";

export type Certificate = {
  id: string;
  learnerId: string;
  scope: CertificateScope;
  /** A module id ("fluent/ai-landscape-today") for module certificates, a track id ("fluent") otherwise. */
  refId: string;
  displayName: string;
  issuedAt: string;
  public: boolean;
};

const toCert = (id: string, d: FirebaseFirestore.DocumentData): Certificate => ({
  id,
  learnerId: String(d.learnerId),
  scope: d.scope === "course" || d.scope === "creator" ? d.scope : "module",
  refId: String(d.refId),
  displayName: String(d.displayName),
  issuedAt: d.issuedAt instanceof Timestamp ? d.issuedAt.toDate().toISOString() : "",
  public: d.public === true,
});

/** Issues the certificate for a module the learner has finished, or returns the one already issued. */
export async function issueCertificate(uid: string, learnerId: string, moduleId: string): Promise<Certificate & { issued: boolean }> {
  const learner = await requireLearner(uid, learnerId);
  if (!(await getCatalog()).has(moduleId)) throw new HttpError(404, "unknown-module");
  const profile = await getProfile(uid);
  if (!profile) throw new HttpError(404, "no-profile");
  // Only a 13+ learner's own profile gets a public, verifiable certificate; children's never do.
  const isPublic = profile.accountType === "learner" && learner.isSelf;
  const progressRef = learner.ref.collection("progress").doc(moduleDocId(moduleId));

  return db().runTransaction(async (tx) => {
    const progress = await tx.get(progressRef);
    if (!progress.get("completedAt")) throw new HttpError(409, "not-complete");
    const existing = progress.get("certificateId");
    if (typeof existing === "string") {
      const snap = await tx.get(db().doc(`certificates/${existing}`));
      if (snap.exists) return { ...toCert(snap.id, snap.data()!), issued: false };
    }
    const id = randomBytes(16).toString("base64url");
    const now = Timestamp.now();
    const data = { uid, learnerId: learner.id, scope: "module", refId: moduleId, displayName: learner.nickname, issuedAt: now, public: isPublic };
    tx.create(db().doc(`certificates/${id}`), data);
    tx.update(progressRef, { certificateId: id });
    bumpStats(tx, { certificates: 1 }, { src: profile.firstSrc, moduleId, at: now.toDate() });
    return { ...toCert(id, data), issued: true };
  });
}

/** The modules a course certificate needs: every module in the track that has lesson steps. */
async function trackModules(trackId: string) {
  return [...(await getCatalog()).values()].filter((m) => m.track === trackId && m.steps.length > 0);
}

/**
 * Issues the certificate for a whole course (every module in a track) once the learner has finished
 * all of them, or returns the one already issued. Public on the same terms as module certificates.
 */
export async function issueCourseCertificate(uid: string, learnerId: string, trackId: string): Promise<Certificate & { issued: boolean }> {
  const learner = await requireLearner(uid, learnerId);
  const modules = await trackModules(trackId);
  if (!modules.length) throw new HttpError(404, "unknown-course");
  const profile = await getProfile(uid);
  if (!profile) throw new HttpError(404, "no-profile");
  const isPublic = profile.accountType === "learner" && learner.isSelf;
  const progressRefs = modules.map((m) => learner.ref.collection("progress").doc(moduleDocId(m.id)));

  return db().runTransaction(async (tx) => {
    const learnerSnap = await tx.get(learner.ref);
    const progress = await Promise.all(progressRefs.map((ref) => tx.get(ref)));
    if (progress.some((p) => !p.get("completedAt"))) throw new HttpError(409, "not-complete");
    const existing = learnerSnap.get(`courseCertificates.${trackId}`);
    if (typeof existing === "string") {
      const snap = await tx.get(db().doc(`certificates/${existing}`));
      if (snap.exists) return { ...toCert(snap.id, snap.data()!), issued: false };
    }
    const id = randomBytes(16).toString("base64url");
    const now = Timestamp.now();
    const data = { uid, learnerId: learner.id, scope: "course", refId: trackId, displayName: learner.nickname, issuedAt: now, public: isPublic };
    tx.create(db().doc(`certificates/${id}`), data);
    tx.update(learner.ref, { [`courseCertificates.${trackId}`]: id });
    bumpStats(tx, { courseCertificates: 1 }, { src: profile.firstSrc, at: now.toDate() });
    return { ...toCert(id, data), issued: true };
  });
}

/** Track ids whose every module this learner has finished (from learnerProgress). */
export async function finishedCourses(progress: Record<string, { completedAt: string | null }>): Promise<string[]> {
  const byTrack = new Map<string, string[]>();
  for (const m of (await getCatalog()).values()) if (m.steps.length) byTrack.set(m.track, [...(byTrack.get(m.track) ?? []), m.id]);
  return [...byTrack].filter(([, ids]) => ids.every((id) => progress[id]?.completedAt)).map(([track]) => track);
}

/**
 * A certificate for its owner's own page (/certificates/{id}): only if it belongs to this account.
 * Anyone else's id gets the same null as one that doesn't exist.
 */
export async function ownCertificate(uid: string, certId: string): Promise<Certificate | null> {
  if (!CERT_ID.test(certId)) return null;
  const snap = await db().doc(`certificates/${certId}`).get();
  if (!snap.exists || snap.get("uid") !== uid) return null;
  return toCert(snap.id, snap.data()!);
}

/** What /verify/{id} may show: only for public certificates, and only name, what it's for, and date. */
export async function publicCertificate(certId: string): Promise<Pick<Certificate, "id" | "displayName" | "scope" | "refId" | "issuedAt"> | null> {
  if (!CERT_ID.test(certId)) return null;
  const snap = await db().doc(`certificates/${certId}`).get();
  if (!snap.exists || snap.get("public") !== true) return null;
  const c = toCert(snap.id, snap.data()!);
  return { id: c.id, displayName: c.displayName, scope: c.scope, refId: c.refId, issuedAt: c.issuedAt };
}

/** One learner's certificates (My learning): module ones keyed by module id, course ones by track id. */
export async function learnerCertificates(uid: string, learnerId: string): Promise<{ modules: Map<string, Certificate>; courses: Map<string, Certificate> }> {
  const snap = await db().collection("certificates").where("uid", "==", uid).where("learnerId", "==", learnerId).get();
  const certs = snap.docs.map((d) => toCert(d.id, d.data()));
  return {
    modules: new Map(certs.filter((c) => c.scope === "module").map((c) => [c.refId, c])),
    courses: new Map(certs.filter((c) => c.scope === "course").map((c) => [c.refId, c])),
  };
}

/** This account's creator credentials (scope "creator"), for My learning. */
export async function creatorCredentials(uid: string): Promise<Certificate[]> {
  const snap = await db().collection("certificates").where("uid", "==", uid).get();
  return snap.docs.map((d) => toCert(d.id, d.data())).filter((c) => c.scope === "creator");
}

/** "September 26, 2026", the way a certificate shows its date. */
export const certificateDate = (iso: string) => (iso ? new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }) : "");
