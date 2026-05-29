import * as chrono from "chrono-node";

/** Format a Date as YYYY-MM-DD */
function fmt(d: Date): string {
  return d.toISOString().split("T")[0];
}

/** Subtract `days` from today, returning midnight local time. */
function daysAgo(days: number): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - days);
  return d;
}

/** Start of today (midnight local). */
function todayStart(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

/** End of today (23:59:59.999 local). */
function todayEnd(): Date {
  const d = new Date();
  d.setHours(23, 59, 59, 999);
  return d;
}

/**
 * Parse a natural-language date expression into a structured date range.
 *
 * Returns `{ after?, before?, label }` where dates are in YYYY-MM-DD format,
 * or `null` if no date expression was found.
 */
export function parseDateExpression(
  input: string
): { after?: string; before?: string; label: string } | null {
  const lower = input.toLowerCase().trim();

  // ── Handle common relative phrases explicitly so the result is always
  //    predictable regardless of chrono's locale quirks. ──────────────

  if (/\b(past|last)\s+month\b/.test(lower) || /\blast\s+30\s+days\b/.test(lower)) {
    return { after: fmt(daysAgo(30)), label: "past month" };
  }

  if (/\b(past|last)\s+week\b/.test(lower)) {
    return { after: fmt(daysAgo(7)), label: "past week" };
  }

  if (/\b(past|last)\s+year\b/.test(lower)) {
    return { after: fmt(daysAgo(365)), label: "past year" };
  }

  if (/\byesterday\b/.test(lower)) {
    const yd = daysAgo(1);
    const ye = new Date(yd);
    ye.setHours(23, 59, 59, 999);
    return { after: fmt(yd), before: fmt(ye), label: "yesterday" };
  }

  if (/\btoday\b/.test(lower)) {
    return { after: fmt(todayStart()), label: "today" };
  }

  // ── Fall back to chrono-node for everything else ───────────────────

  const results = chrono.parse(input);
  if (results.length === 0) return null;

  const first = results[0];
  const startDate = first.start.date();
  const endDate = first.end ? first.end.date() : null;

  const label = first.text || fmt(startDate);

  if (endDate) {
    return { after: fmt(startDate), before: fmt(endDate), label };
  }

  return { after: fmt(startDate), label };
}
