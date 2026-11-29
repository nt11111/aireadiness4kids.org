/**
 * "Add to LinkedIn" for a certificate: a link to LinkedIn's Add to Profile form with the
 * certification filled in. Pure (no imports, no env), so the server, islands, and tests share it.
 *
 *   name       "<module title> (<course title>, ARK)"
 *   organization  organizationId (ARK's company page, so LinkedIn shows the logo) when the
 *                 caller passes one (normally ARK_LINKEDIN_ORG_ID), else organizationName
 *   issueYear / issueMonth   from the certificate's issue date, in UTC like the printed date
 *   certUrl    the absolute /verify/<id> link
 *   certId     the certificate id (LinkedIn's "Credential ID")
 *
 * No expiration fields: ARK certificates don't expire. It's an outbound link only; no LinkedIn
 * script or pixel loads, so the CSP needs no change.
 */
export const LINKEDIN_ORG_NAME = "ARK (AI Readiness Kollective)";
/** ARK's LinkedIn company page. PUBLIC_LINKEDIN_ORG_ID overrides the id (for a test page, say). */
export const ARK_LINKEDIN_ORG_ID = "144187544";
export const ARK_LINKEDIN_URL = "https://www.linkedin.com/company/ai-readiness-kollective";

export type LinkedInCert = {
  moduleTitle: string;
  courseTitle: string;
  /** ISO date the certificate was issued. */
  issuedAt: string;
  certId: string;
  /** Absolute URL of the certificate's public verify page. */
  verifyUrl: string;
  /** ARK's LinkedIn organization id (PUBLIC_LINKEDIN_ORG_ID). Ignored unless it's all digits. */
  orgId?: string | null;
};

export const credentialName = (moduleTitle: string, courseTitle: string) => `${moduleTitle} (${courseTitle}, ARK)`;

export function linkedInAddUrl(c: LinkedInCert): string {
  const params = new URLSearchParams({ startTask: "CERTIFICATION_NAME", name: credentialName(c.moduleTitle, c.courseTitle) });
  const orgId = c.orgId?.trim();
  if (orgId && /^\d+$/.test(orgId)) params.set("organizationId", orgId);
  else params.set("organizationName", LINKEDIN_ORG_NAME);
  const issued = new Date(c.issuedAt);
  if (!Number.isNaN(issued.getTime())) {
    params.set("issueYear", String(issued.getUTCFullYear()));
    params.set("issueMonth", String(issued.getUTCMonth() + 1));
  }
  params.set("certUrl", c.verifyUrl);
  params.set("certId", c.certId);
  return `https://www.linkedin.com/profile/add?${params.toString()}`;
}
