/**
 * How each kind of certificate reads, shared by /certificates/[id], /verify/[id], and the share
 * card, so the printed certificate, the public check, and LinkedIn always say the same thing.
 */
import { getCourses, moduleHref, trackHref } from "./courses";
import type { Certificate } from "./certificates";
import { courseCredentialName, creatorCredentialName, moduleCredentialName } from "./linkedin";

export type CertView = {
  /** Small heading on the certificate. */
  heading: string;
  /** The line under the name: "completed the module". */
  action: string;
  /** What it's for: the module title, or the course title. */
  title: string;
  /** Under the title: "AI Literate · Grades 6-8" or "All 6 modules · Grades 9-12". */
  detail: string;
  trackId: string;
  trackTitle: string;
  grades: string;
  /** Where the title links. */
  href: string;
  /** The certification's name on LinkedIn. */
  linkedInName: string;
};

export async function describeCertificate(cert: Pick<Certificate, "scope" | "refId">): Promise<CertView | null> {
  const courses = await getCourses();
  if (cert.scope === "module") {
    const course = courses.find((c) => c.modules.some((m) => m.id === cert.refId));
    const mod = course?.modules.find((m) => m.id === cert.refId);
    if (!course || !mod) return null;
    const { title: trackTitle, grades } = course.track.data;
    return {
      heading: "Certificate of completion",
      action: "completed the module",
      title: mod.data.title,
      detail: `${trackTitle} · Grades ${grades}`,
      trackId: course.track.id,
      trackTitle,
      grades,
      href: moduleHref(mod),
      linkedInName: moduleCredentialName(mod.data.title, trackTitle),
    };
  }
  const course = courses.find((c) => c.track.id === cert.refId);
  if (!course) return null;
  const { title: trackTitle, grades } = course.track.data;
  const base = { title: trackTitle, trackId: course.track.id, trackTitle, grades, href: trackHref(course.track) };
  if (cert.scope === "course") {
    const n = course.modules.filter((m) => (course.steps.get(m.id) ?? []).length > 0).length;
    return { ...base, heading: "Course certificate", action: "completed the course", detail: `All ${n} modules · Grades ${grades}`, linkedInName: courseCredentialName(trackTitle) };
  }
  return { ...base, heading: "Course creator", action: "designed and wrote the course", detail: `A free AI course for grades ${grades}`, linkedInName: creatorCredentialName(trackTitle) };
}
