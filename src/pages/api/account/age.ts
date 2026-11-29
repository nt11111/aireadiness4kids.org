/**
 * POST /api/account/age: "Update my age" for a 13+ learner account. Takes the new age band only (the
 * browser works it out from the birth month and year, which never leave it) and only ever moves the
 * band up (raiseAgeBand). Parent accounts get 403.
 */
import { z } from "astro/zod";
import { requireUser } from "../../../lib/authz";
import { methodNotAllowed, postRoute } from "../../../lib/api";
import { AgeBandInput, raiseAgeBand } from "../../../lib/accounts";
export const prerender = false;

// Strict: a request that also sends a birth month or year is refused, so no date can slip in.
const Body = z.object({ ageBand: AgeBandInput }).strict();

export const POST = postRoute({ schema: Body }, async ({ locals }, body) => {
  const { uid } = requireUser(locals);
  const result = await raiseAgeBand(uid, body.ageBand);
  return { ok: true, changed: result.changed };
});

export const ALL = methodNotAllowed;
