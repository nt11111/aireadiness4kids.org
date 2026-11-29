// The "Add to LinkedIn" link builder (src/lib/linkedin.ts) and the age bands that decide who sees it
// (src/lib/account-rules.ts). Pure functions: no page, no emulator data.
import { expect, test } from "@playwright/test";
import { courseCredentialName, creatorCredentialName, LINKEDIN_ORG_NAME, linkedInAddUrl, moduleCredentialName } from "../src/lib/linkedin";
import { ageBandFrom, canRaiseBand, is16Plus } from "../src/lib/account-rules";

const base = {
  name: moduleCredentialName("Bias in AI", "AI Literate"),
  issuedAt: "2026-11-30T23:30:00.000Z",
  certId: "AbCdEfGhIjKlMnOpQrSt_-",
  verifyUrl: "https://aireadiness4kids.org/verify/AbCdEfGhIjKlMnOpQrSt_-",
};

test.describe("LinkedIn link", () => {
  test("fills in every field LinkedIn's Add to Profile form takes", () => {
    const url = new URL(linkedInAddUrl({ ...base, orgId: "12345678" }));
    expect(url.origin + url.pathname).toBe("https://www.linkedin.com/profile/add");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      startTask: "CERTIFICATION_NAME",
      name: "Bias in AI (AI Literate, ARK)",
      organizationId: "12345678",
      issueYear: "2026",
      issueMonth: "11", // UTC, like the printed date: 23:30 UTC on Nov 30 is still November
      certUrl: base.verifyUrl,
      certId: base.certId,
    });
    expect(url.searchParams.has("organizationName")).toBe(false);
    expect([...url.searchParams.keys()].some((k) => /expir/i.test(k))).toBe(false);
  });

  test("falls back to the organization name without a numeric org id", () => {
    for (const orgId of [undefined, null, "", "  ", "ark", "123abc"]) {
      const url = new URL(linkedInAddUrl({ ...base, orgId }));
      expect(url.searchParams.get("organizationName")).toBe(LINKEDIN_ORG_NAME);
      expect(url.searchParams.has("organizationId")).toBe(false);
    }
  });

  test("encodes titles with & and apostrophes so they can't break the query", () => {
    const url = linkedInAddUrl({ ...base, name: moduleCredentialName("AI & Schoolwork: Where's the Line?", "Kids' AI & You") });
    expect(url).not.toContain("& ");
    expect(url).toContain("name=AI+%26+Schoolwork%3A+Where%27s+the+Line%3F+%28Kids%27+AI+%26+You%2C+ARK%29");
    const params = new URL(url).searchParams;
    expect(params.get("name")).toBe("AI & Schoolwork: Where's the Line? (Kids' AI & You, ARK)");
    expect(params.get("certId")).toBe(base.certId);
    expect(params.get("certUrl")).toBe(base.verifyUrl);
  });

  test("names course certificates and creator credentials", () => {
    expect(courseCredentialName("AI Fluent")).toBe("AI Fluent course (ARK)");
    expect(creatorCredentialName("AI Fluent")).toBe("Course Creator: AI Fluent (ARK)");
    expect(new URL(linkedInAddUrl({ ...base, name: creatorCredentialName("AI Fluent") })).searchParams.get("name")).toBe("Course Creator: AI Fluent (ARK)");
  });

  test("leaves out the issue date when it's missing", () => {
    const params = new URL(linkedInAddUrl({ ...base, issuedAt: "" })).searchParams;
    expect(params.has("issueYear")).toBe(false);
    expect(params.has("issueMonth")).toBe(false);
  });
});

test.describe("age bands", () => {
  const now = new Date("2026-11-15T12:00:00Z");
  test("13 to 17 splits at 16", () => {
    expect(ageBandFrom(1, 2014, now)).toBe("under13"); // 12
    expect(ageBandFrom(1, 2013, now)).toBe("13to15"); // 13
    expect(ageBandFrom(1, 2011, now)).toBe("13to15"); // 15
    expect(ageBandFrom(11, 2010, now)).toBe("13to15"); // turns 16 this month: counts as not yet
    expect(ageBandFrom(10, 2010, now)).toBe("16to17"); // 16
    expect(ageBandFrom(1, 2009, now)).toBe("16to17"); // 17
    expect(ageBandFrom(1, 2008, now)).toBe("18plus");
  });

  test("old 13to17 accounts read as under 16, and bands only move up", () => {
    expect(is16Plus("13to17")).toBe(false);
    expect(is16Plus("13to15")).toBe(false);
    expect(is16Plus("16to17")).toBe(true);
    expect(is16Plus("18plus")).toBe(true);
    expect(canRaiseBand("13to17", "13to15")).toBe(true);
    expect(canRaiseBand("13to17", "16to17")).toBe(true);
    expect(canRaiseBand("13to15", "16to17")).toBe(true);
    expect(canRaiseBand("16to17", "18plus")).toBe(true);
    expect(canRaiseBand("13to15", "13to15")).toBe(false);
    expect(canRaiseBand("16to17", "13to15")).toBe(false);
    expect(canRaiseBand("18plus", "16to17")).toBe(false);
  });
});
