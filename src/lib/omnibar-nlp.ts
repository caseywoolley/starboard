// chrono-node is a moderately heavy NLP date library used only for free-form
// typed date expressions (the common phrases below are handled by fast regexes).
// Load it lazily so it stays out of the main bundle / boot path.
let chrono: typeof import("chrono-node") | null = null;
let chronoLoading: Promise<void> | null = null;

export function warmDateParser(): Promise<void> {
  if (chrono) return Promise.resolve();
  if (!chronoLoading) {
    chronoLoading = import("chrono-node").then((mod) => {
      chrono = mod;
    });
  }
  return chronoLoading;
}

// Warm at idle after module load (client only) so chrono is usually ready by
// the time the user types a free-form date into the omnibar.
if (typeof window !== "undefined") {
  const idle = typeof requestIdleCallback === "function"
    ? (fn: () => void) => requestIdleCallback(fn, { timeout: 5000 })
    : (fn: () => void) => setTimeout(fn, 1500);
  idle(() => { warmDateParser().catch(() => {}); });
}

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

  const year = lower.match(/^(before|after|since|in|during)\s+(\d{4})$/);
  if (year) {
    const y = Number(year[2]);
    switch (year[1]) {
      case "before": return { before: `${y - 1}-12-31`, label: `before ${y}` };
      case "after": return { after: `${y + 1}-01-01`, label: `after ${y}` };
      case "since": return { after: `${y}-01-01`, label: `since ${y}` };
      default: return { after: `${y}-01-01`, before: `${y}-12-31`, label: `in ${y}` };
    }
  }

  const lastN = lower.match(/\b(?:past|last)\s+(\d+)\s+(day|week|month|year)s?\b/);
  if (lastN) {
    const n = Number(lastN[1]);
    const days = n * { day: 1, week: 7, month: 30, year: 365 }[lastN[2] as "day" | "week" | "month" | "year"];
    return { after: fmt(daysAgo(days)), label: `past ${n} ${lastN[2]}${n === 1 ? "" : "s"}` };
  }

  if (/\bthis\s+week\b/.test(lower)) {
    const d = todayStart();
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return { after: fmt(d), label: "this week" };
  }
  if (/\bthis\s+month\b/.test(lower)) {
    const d = todayStart();
    d.setDate(1);
    return { after: fmt(d), label: "this month" };
  }
  if (/\bthis\s+year\b/.test(lower)) {
    return { after: `${new Date().getFullYear()}-01-01`, label: "this year" };
  }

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

  // Not loaded yet (first ms after boot): kick the load and parse nothing.
  // The common phrases above still work; free-form parsing resumes on the
  // next keystroke once the module arrives.
  if (!chrono) {
    warmDateParser().catch(() => {});
    return null;
  }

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
