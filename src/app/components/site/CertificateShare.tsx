import { useEffect, useId, useRef, useState } from "react";
import { Check, Copy, ExternalLink, Linkedin } from "lucide-react";
import { track } from "../../../lib/analytics";
import { linkedInAddUrl, type LinkedInCert } from "../../../lib/linkedin";
import { Button, buttonVariants } from "../ui/button";
import { useHydrated } from "../ui/use-hydration";
import { cn } from "../ui/utils";
import { ARKMark } from "./Logo";

/**
 * Sharing a public certificate (13+ learners' own). Who sees what is decided on the server from the
 * profile's age band:
 *   "16plus"  "Add it to your LinkedIn": a LinkedIn-blue panel with a big LinkedIn button and a
 *             preview of how the credential will look on their profile, then the credential rows.
 *   "13to15"  "Show this certificate off!": the credential rows, then a plain LinkedIn link with
 *             LinkedIn's age note (LinkedIn accounts are 16+).
 * Children's profiles never get this card: their certificates aren't public.
 *
 * The LinkedIn link is a plain <a>, so it works before the island hydrates. Copy buttons wait for
 * hydration and announce "Copied" through one polite live region.
 */
export type ShareAudience = "16plus" | "13to15";

export function CertificateShare({ audience, cert, headingLevel = 2, className }: { audience: ShareAudience; cert: LinkedInCert; headingLevel?: 2 | 3; className?: string }) {
  const H = headingLevel === 2 ? "h2" : "h3";
  const href = linkedInAddUrl(cert);
  const onLinkedIn = () => track({ name: "certificate_share", props: { method: "linkedin" } });
  const linkedInLabel = <>Add to LinkedIn<span className="sr-only"> (opens in a new tab)</span></>;
  const [announce, setAnnounce] = useState("");
  const headingId = useId();

  return (
    <section aria-labelledby={headingId} className={cn("overflow-hidden border-2 border-ink bg-surface", className)} data-certificate-share={audience}>
      {audience === "16plus" ? (
        <div className="grid gap-6 border-b-2 border-ink bg-[#EEF3F8] p-5 sm:p-6 md:grid-cols-[minmax(0,1fr)_minmax(0,17rem)] md:items-center">
          <div className="min-w-0">
            <H id={headingId} className="font-display text-display-sm font-bold text-ink">Add it to your LinkedIn</H>
            <p className="mt-2 max-w-reading text-ui text-ink-soft">Colleges, internships, and employers look for AI skills. LinkedIn fills in the details for you. It takes about ten seconds.</p>
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onLinkedIn}
              className={cn(buttonVariants({ size: "lg" }), "mt-5 w-full border-[#0A66C2] bg-[#0A66C2] text-white shadow-2 hover-state:border-[#004182] hover-state:bg-[#004182] sm:w-auto")}
              data-linkedin
            >
              <Linkedin aria-hidden="true" className="size-5" /> {linkedInLabel} <ExternalLink aria-hidden="true" />
            </a>
          </div>
          <LinkedInPreview cert={cert} />
        </div>
      ) : (
        <div className="px-5 pt-5 sm:px-6 sm:pt-6">
          <H id={headingId} className="font-display text-title font-bold text-ink">Show this certificate off!</H>
          <p className="mt-2 max-w-reading text-ui text-ink-soft">Put it on a college application, a résumé, or a school portfolio. Anyone can check it's real with your code.</p>
        </div>
      )}

      <div className="px-5 pb-5 sm:px-6 sm:pb-6">
      <dl className={cn("grid gap-4", audience === "16plus" ? "pt-5" : "mt-5 border-t border-line pt-5")}>
        <CopyRow label="Credential ID" value={cert.certId} mono method="copy_code" onCopied={setAnnounce} />
        <CopyRow label="Credential URL" value={cert.verifyUrl} method="copy_link" onCopied={setAnnounce} />
      </dl>
      <p className="sr-only" aria-live="polite">{announce}</p>

      {audience === "16plus" ? (
        <p className="mt-4 text-small text-ink-soft">On LinkedIn, leave the expiration date empty. ARK certificates don't expire.</p>
      ) : (
        <p className="mt-5 text-small text-ink-soft">
          <a href={href} target="_blank" rel="noopener noreferrer" onClick={onLinkedIn} className="font-bold text-brand underline underline-offset-4" data-linkedin>{linkedInLabel}</a>
          <span className="ml-2">LinkedIn accounts are for ages 16 and up.</span>
        </p>
      )}
      </div>
    </section>
  );
}

/**
 * What the credential will look like in "Licenses & certifications" on LinkedIn, so people see the
 * payoff before they click. Decorative: the same facts are in the rows below.
 */
function LinkedInPreview({ cert }: { cert: LinkedInCert }) {
  const issued = cert.issuedAt ? new Date(cert.issuedAt).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" }) : "";
  return (
    <div aria-hidden="true" className="min-w-0 select-none">
      <p className="mb-2 text-small font-bold text-ink-soft">How it shows on your profile</p>
      <div className="rounded-lg border border-line bg-white p-4 shadow-1">
        <p className="text-small font-bold text-ink">Licenses & certifications</p>
        <div className="mt-3 flex gap-3">
          <div className="grid size-12 shrink-0 place-items-center border border-line bg-white"><ARKMark size={34} decorative /></div>
          <div className="min-w-0 text-small leading-snug">
            <p className="line-clamp-2 font-bold text-ink">{cert.name}</p>
            <p className="text-ink">ARK (AI Readiness Kollective)</p>
            {issued && <p className="text-ink-soft">Issued {issued}</p>}
            <p className="truncate text-ink-soft">Credential ID {cert.certId}</p>
            <span className="mt-2 inline-flex rounded-full border border-ink-soft px-3 py-0.5 font-bold text-ink-soft">Show credential</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function CopyRow({ label, value, mono, method, onCopied }: { label: string; value: string; mono?: boolean; method: "copy_code" | "copy_link"; onCopied: (text: string) => void }) {
  const hydrated = useHydrated();
  const [copied, setCopied] = useState(false);
  const timer = useRef<number>();
  useEffect(() => () => window.clearTimeout(timer.current), []);

  async function copy() {
    if (!(await writeClipboard(value))) return;
    track({ name: "certificate_share", props: { method } });
    setCopied(true);
    // Clear first so the same message is announced again on a second copy.
    onCopied("");
    window.setTimeout(() => onCopied(`${label} copied`), 50);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 2500);
  }

  return (
    <div className="grid gap-1.5">
      <dt className="text-small font-bold text-ink-soft">{label}</dt>
      <dd className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className={cn("min-w-0 flex-1 basis-56 break-all text-ink", mono ? "font-mono text-small" : "text-ui")}>{value}</span>
        <Button type="button" variant="outline" size="sm" onClick={() => void copy()} disabled={!hydrated}>
          {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
          {copied ? "Copied" : "Copy"}
          <span className="sr-only"> {label}</span>
        </Button>
      </dd>
    </div>
  );
}

async function writeClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older browsers, or the clipboard permission was refused: fall back to a hidden textarea.
    try {
      const el = document.createElement("textarea");
      el.value = text;
      el.setAttribute("readonly", "");
      el.style.position = "fixed";
      el.style.opacity = "0";
      document.body.appendChild(el);
      el.select();
      const ok = document.execCommand("copy");
      el.remove();
      return ok;
    } catch {
      return false;
    }
  }
}
