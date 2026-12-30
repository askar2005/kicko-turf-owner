export const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

const pad2 = (n: number): string => String(n).padStart(2, '0');

/**
 * Returns YYYY-MM-DD in Asia/Kolkata (+05:30).
 */
export const getIstDateString = (now: Date = new Date()): string => {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  return `${ist.getUTCFullYear()}-${pad2(ist.getUTCMonth() + 1)}-${pad2(ist.getUTCDate())}`;
};

/**
 * Returns a Date N days ago in Asia/Kolkata (+05:30) as YYYY-MM-DD.
 */
export const getIstDateDaysAgo = (daysAgo: number, now: Date = new Date()): string => {
  return getIstDateString(new Date(now.getTime() - daysAgo * 24 * 60 * 60 * 1000));
};

/**
 * Normalizes a booking date string (YYYY-MM-DD or ISO) to YYYY-MM-DD in IST.
 */
export const normalizeBookingDateIst = (dateValue: string): string => {
  const raw = String(dateValue || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;
  return getIstDateString(parsed);
};
