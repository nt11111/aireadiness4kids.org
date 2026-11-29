import { useEffect, useId, useRef, useState } from "react";
import { Check, Copy, ExternalLink } from "lucide-react";
import { track } from "../../../lib/analytics";
import { linkedInAddUrl, type LinkedInCert } from "../../../lib/linkedin";
import { Button, buttonVariants } from "../ui/button";
import { useHydrated } from "../ui/use-hydration";
import { cn } from "../ui/utils";

/**
 * Sharing a public certificate (13+ learners' own). Who sees what is decided on the server from the
 * profile's age band:
 *   "16plus"  "Add it to your LinkedIn": the LinkedIn button first, then the credential rows.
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
    <section aria-labelledby={headingId} className={cn("border-2 border-ink bg-surface p-5 sm:p-6", className)} data-certificate-share={audience}>
      {audience === "16plus" ? (
        <>
          <H id={headingId} className="font-display text-title font-bold text-ink">Add it to your LinkedIn</H>
          <p className="mt-2 max-w-reading text-ui text-ink-soft">Colleges, internships, and employers look for AI skills. LinkedIn fills in the details for you. It takes about ten seconds.</p>
          <a href={href} target="_blank" rel="noopener noreferrer" onClick={onLinkedIn} className={cn(buttonVariants(), "mt-5")} data-linkedin>
            {linkedInLabel} <ExternalLink aria-hidden="true" />
          </a>
        </>
      ) : (
        <>
          <H id={headingId} className="font-display text-title font-bold text-ink">Show this certificate off!</H>
          <p className="mt-2 max-w-reading text-ui text-ink-soft">Put it on a college application, a résumé, or a school portfolio. Anyone can check it's real with your code.</p>
        </>
      )}

      <dl className="mt-5 grid gap-4 border-t border-line pt-5">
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
    </section>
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
