import { useState, type FormEvent } from "react";
import { ageBandFrom, MONTHS } from "../../../lib/account-rules";
import { apiErrorMessage, postJSON } from "../../auth/api";
import { Notice, SelectField, SubmitButton } from "../auth/Field";

/**
 * "Update my age" on /account (learner accounts). Asks for the birth month and year again and sends
 * only the age band they work out to; the server only ever moves it up. An answer under 13 sends
 * nothing and gets the same reply as one that changes nothing, so the form never hints at a path.
 */
export function AgeUpdate() {
  const [month, setMonth] = useState("");
  const [year, setYear] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const now = new Date();
  const years = Array.from({ length: 100 }, (_, i) => String(now.getFullYear() - i));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setStatus(null);
    const m = Number(month);
    const y = Number(year);
    if (!m || !y) return setStatus({ kind: "error", text: "Choose a month and a year." });
    if (y === now.getFullYear() && m > now.getMonth() + 1) return setStatus({ kind: "error", text: "Choose a month and year that have already happened." });
    const band = ageBandFrom(m, y, now);
    if (band === "under13") return setStatus({ kind: "success", text: "Thanks. Your account is up to date." });
    setBusy(true);
    const res = await postJSON<{ changed?: boolean }>("/api/account/age", { ageBand: band });
    setBusy(false);
    if (!res.ok) return setStatus({ kind: "error", text: apiErrorMessage(res.data.error) });
    setMonth("");
    setYear("");
    setStatus({ kind: "success", text: res.data.changed ? "Updated. Thanks!" : "Thanks. Your account is up to date." });
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      <fieldset className="grid gap-3">
        <legend className="mb-1 text-ui text-ink-soft">Choose the month and year you were born.</legend>
        <div className="grid grid-cols-2 gap-3">
          <SelectField label="Month" value={month} onChange={setMonth} placeholder="Month" options={MONTHS.map((label, i) => ({ id: String(i + 1), label }))} />
          <SelectField label="Year" value={year} onChange={setYear} placeholder="Year" options={years.map((v) => ({ id: v, label: v }))} />
        </div>
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton loading={busy}>Update my age</SubmitButton>
        {status && <div className="min-w-0 flex-1"><Notice kind={status.kind}>{status.text}</Notice></div>}
      </div>
    </form>
  );
}
