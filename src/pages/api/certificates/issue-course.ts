/**
 * POST /api/certificates/issue-course: the certificate for a whole course (every module in a track)
 * one of your learners has finished (requireLearner). 409 until every module is done. Issuing again
 * returns the same certificate.
 */
import { z } from "astro/zod";
import { requireUser } from "../../../lib/authz";
import { methodNotAllowed, postRoute } from "../../../lib/api";
import { issueCourseCertificate } from "../../../lib/certificates";
import { LearnerId } from "../../../lib/schemas";
export const prerender = false;

// Checked against the catalog in issueCourseCertificate (unknown tracks get 404).
const Body = z.object({ learnerId: LearnerId, trackId: z.string().regex(/^[a-z]{1,20}$/) });

export const POST = postRoute({ schema: Body }, async ({ locals }, body) => {
  const { uid } = requireUser(locals);
  const cert = await issueCourseCertificate(uid, body.learnerId, body.trackId);
  return { ok: true, id: cert.id, public: cert.public, issued: cert.issued, issuedAt: cert.issuedAt };
});

export const ALL = methodNotAllowed;
