// The cafe runs on Jakarta time (WIB, UTC+7, no daylight saving).
export const TZ = "Asia/Jakarta";

/** YYYY-MM-DD of an instant in Jakarta time. */
export function jakartaDate(d: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

export function formatTime(d: Date | string): string {
  return new Intl.DateTimeFormat("id-ID", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(new Date(d));
}

export function formatDate(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Intl.DateTimeFormat("id-ID", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(
    new Date(Date.UTC(y, m - 1, d)),
  );
}

export function addDays(ymd: string, days: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function isYmd(s: unknown): s is string {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
}

export function monthRange(ymd: string): { from: string; to: string } {
  const [y, m] = ymd.split("-").map(Number);
  const from = `${y}-${String(m).padStart(2, "0")}-01`;
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from, to: `${y}-${String(m).padStart(2, "0")}-${String(last).padStart(2, "0")}` };
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, mei: 5, jun: 6, jul: 7, aug: 8, agu: 8, agt: 8,
  sep: 9, oct: 10, okt: 10, nov: 11, dec: 12, des: 12,
};

/**
 * Parses Grab report dates, read as Jakarta local time:
 * "11 Oct 2026 12:16 PM", "12/10/2026 02:38" (day/month/year), or a Date object from Excel.
 * Returns an ISO timestamp with +07:00, or null.
 */
export function parseGrabDate(v: unknown): string | null {
  if (v instanceof Date) {
    // Excel stores wall-clock time with no zone; exceljs exposes it as UTC fields.
    const p = (n: number) => String(n).padStart(2, "0");
    return `${v.getUTCFullYear()}-${p(v.getUTCMonth() + 1)}-${p(v.getUTCDate())}T${p(v.getUTCHours())}:${p(v.getUTCMinutes())}:00+07:00`;
  }
  if (typeof v !== "string") return null;
  const s = v.trim();
  const p = (n: number) => String(n).padStart(2, "0");
  let m = s.match(/^(\d{1,2})\s+([A-Za-z]{3})[a-z]*\s+(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?)?$/i);
  if (m) {
    const month = MONTHS[m[2].toLowerCase()];
    if (!month) return null;
    let h = m[4] ? Number(m[4]) : 0;
    const ap = m[6]?.toUpperCase();
    if (ap === "PM" && h < 12) h += 12;
    if (ap === "AM" && h === 12) h = 0;
    return `${m[3]}-${p(month)}-${p(Number(m[1]))}T${p(h)}:${m[5] ?? "00"}:00+07:00`;
  }
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/);
  if (m) {
    return `${m[3]}-${p(Number(m[2]))}-${p(Number(m[1]))}T${p(Number(m[4] ?? 0))}:${m[5] ?? "00"}:00+07:00`;
  }
  return null;
}
