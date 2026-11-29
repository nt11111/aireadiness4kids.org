import { useEffect, useRef, useState } from "react";
import { ArrowRight, Award, ExternalLink, Printer } from "lucide-react";
import type { Question } from "../../../lib/lesson-types";
import { track } from "../../../lib/analytics";
import { post } from "../../lib/post";
import { Check } from "./Check";
import { Button, buttonVariants } from "../ui/button";
import { cn } from "../ui/utils";
import { CertificateShare, type ShareAudience } from "../site/CertificateShare";

type Score = { score: number; outOf: number };

/**
 * A small burst of confetti when the page opens (brief section 3), only if motion is allowed.
 * The library loads only then, so reduced-motion visitors never download it.
 */
export function Celebrate() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let cancelled = false;
    void import("canvas-confetti").then(({ default: confetti }) => {
      if (cancelled) return;
      void confetti({ particleCount: 90, spread: 70, startVelocity: 38, origin: { y: 0.3 }, colors: ["#1F6F5C", "#F2A93B", "#C9503A", "#3D4FA8"], disableForReducedMotion: true });
    });
    return () => { cancelled = true; };
  }, []);
  return <span hidden />;
}

/** "You beat your starting score: 1/3 at the start, 3/3 now." (brief section 7), said kindly whichever way it went. */
export function compareLine(pre: Score, after: Score) {
  if (after.score > pre.score) return `You beat your starting score: ${pre.score}/${pre.outOf} at the start, ${after.score}/${after.outOf} now.`;
  if (after.score === pre.score) return `You got ${after.score}/${after.outOf} before and after.`;
  return `You got ${pre.score}/${pre.outOf} before and ${after.score}/${after.outOf} after. The recap is a good place for a second look.`;
}

type PostCheckProps = { moduleId: string; learnerId: string; questions: Question[]; pre: Score | null; after: Score | null };

/**
 * The optional post-check: the pre-check's questions again, scored on the server. With both
 * results, it shows how far the learner came; the first "after" result is the one kept.
 */
export function PostCheck({ moduleId, learnerId, questions, pre, after: initial }: PostCheckProps) {
  const [after, setAfter] = useState<Score | null>(initial);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState(false);
  const result = useRef<HTMLParagraphElement>(null);

  useEffect(() => { if (after && !initial) result.current?.focus(); }, [after, initial]);

  // The Check shows its own score right away; the comparison uses the server's (the one that counts).
  async function save(answers: Record<string, string>) {
    setError(false);
    const { data } = await post<Score>("/api/progress/postcheck", { learnerId, moduleId, answers });
    if (data) setAfter({ score: data.score, outOf: data.outOf });
    else setError(true);
  }

  const summary = after && pre ? compareLine(pre, after) : after ? `After the module: ${after.score}/${after.outOf}.` : null;

  return (
    <div className="border-2 border-ink bg-surface p-5 sm:p-6">
      <h2 className="font-display text-title font-bold text-ink">See what you learned</h2>
      {summary ? (
        <>
          <p ref={result} tabIndex={-1} className="mt-2 text-lesson font-bold text-ink focus:outline-none" data-compare>{summary}</p>
          {!pre && <p className="mt-1 text-ui text-ink-soft">You skipped the check at the start, so there's no "before" score to compare. That's fine.</p>}
        </>
      ) : (
        <>
          <p className="mt-1 text-ui text-ink-soft">
            {pre ? `You got ${pre.score}/${pre.outOf} before you started. Try the same ${questions.length} questions again. Optional.` : `${questions.length} quick questions. Optional.`}
          </p>
          {!open && (
            <Button type="button" variant="outline" className="mt-4 min-h-[var(--tap)]" onClick={() => setOpen(true)}>
              Try the questions again
            </Button>
          )}
          {open && (
            <div className="mt-5">
              <Check questions={questions} mode="post" onScore={(_score, _outOf, answers) => void save(answers)} />
            </div>
          )}
          {error && <p role="alert" className="mt-3 text-ui text-ink">We couldn't save that score. Check your connection and reload the page to try again.</p>}
        </>
      )}
    </div>
  );
}

type CertificateProps = {
  learnerId: string;
  /** A module certificate, or the certificate for a whole course (every module in a track). */
  target: { kind: "module"; moduleId: string } | { kind: "course"; trackId: string; title: string };
  certificate: { id: string; public: boolean; issuedAt: string } | null;
  /** A parent's child profile: printable only, no public verify page. */
  child: boolean;
  nickname: string;
  /** 13+ learners' own certificates: who the share card is for (from the age band, on the server) and its LinkedIn name. Null for children's profiles. */
  share?: { audience: ShareAudience; linkedInName: string; siteOrigin: string; orgId: string | null } | null;
};

/**
 * "Get my certificate", then links to print it (and for 13+ learners, the public verify page and
 * the share card with the LinkedIn link and the credential id). Used for module certificates and,
 * once every module in a course is done, the course certificate.
 */
export function CertificatePanel({ learnerId, target, certificate: initial, child, nickname, share }: CertificateProps) {
  const [cert, setCert] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const ready = useRef<HTMLAnchorElement>(null);
  const course = target.kind === "course" ? target : null;

  useEffect(() => { if (cert && !initial) ready.current?.focus(); }, [cert, initial]);

  async function issue() {
    if (busy) return;
    setBusy(true);
    setError(false);
    const { data } = course
      ? await post<{ id: string; public: boolean; issued: boolean; issuedAt: string }>("/api/certificates/issue-course", { learnerId, trackId: course.trackId })
      : await post<{ id: string; public: boolean; issued: boolean; issuedAt: string }>("/api/certificates/issue", { learnerId, moduleId: (target as { moduleId: string }).moduleId });
    setBusy(false);
    if (!data) { setError(true); return; }
    if (data.issued) track({ name: "certificate_issued", props: { scope: course ? "course" : "module" } });
    setCert({ id: data.id, public: data.public, issuedAt: data.issuedAt });
  }

  const what = course ? `${course.title} course certificate` : "certificate";
  return (
    <div className="grid gap-6" data-certificate-panel={target.kind}>
    <div className="flex flex-col gap-5 border-2 border-ink border-l-[10px] border-l-accent bg-surface p-5 sm:flex-row sm:items-start sm:p-6">
      <Award aria-hidden="true" className="size-10 shrink-0 text-accent-strong" />
      <div className="min-w-0 flex-1">
        <h2 className="font-display text-title font-bold text-ink">{course ? `Your ${what}` : "Your certificate"}</h2>
        <p className="mt-1 text-ui text-ink-soft">
          {course && `${child ? `${nickname} finished` : "You finished"} every module in ${course.title}. `}
          {child
            ? `A certificate with the name ${nickname}, ready to print. It stays private: it has no public page.`
            : `With your name and today's date, ready to print or share. It gets its own link anyone can use to check it's real.`}
        </p>
        {cert ? (
          <div className="mt-4 flex flex-wrap gap-3">
            <a ref={ready} href={`/certificates/${cert.id}`} className={buttonVariants()}>
              <Printer aria-hidden="true" /> View and print<span className="sr-only"> the {what}</span>
            </a>
            {cert.public && (
              <a href={`/verify/${cert.id}`} className={buttonVariants({ variant: "outline" })}>
                <ExternalLink aria-hidden="true" /> Public verify page<span className="sr-only"> for the {what}</span>
              </a>
            )}
          </div>
        ) : (
          <Button type="button" className={cn("mt-4 min-h-[var(--tap)]")} onClick={() => void issue()} disabled={busy} aria-busy={busy || undefined}>
            {busy ? "Getting it ready..." : `${child ? "Get the" : "Get my"} ${course ? "course " : ""}certificate`} <ArrowRight aria-hidden="true" />
          </Button>
        )}
        {error && <p role="alert" className="mt-3 text-ui text-ink">Something went wrong making the certificate. Please try again in a moment.</p>}
      </div>
    </div>
    {cert?.public && share && (
      <CertificateShare
        audience={share.audience}
        cert={{ name: share.linkedInName, issuedAt: cert.issuedAt, certId: cert.id, verifyUrl: `${share.siteOrigin}/verify/${cert.id}`, orgId: share.orgId }}
      />
    )}
    </div>
  );
}
