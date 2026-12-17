/**
 * Base pay on a job post. PayRanker ranks jobs by pay and never shows one
 * without it, so a post with no usable pay would be invisible to workers.
 * Amounts are hourly cents.
 */
export const PAY_REQUIRED_MESSAGE =
  "Please enter the base pay for this job. PayRanker ranks jobs by pay and only shows jobs that list it.";
export const PAY_UNCLEAR_MESSAGE =
  "Please check the pay and the period you chose (/hour, /month or /year). It works out to less than $7.25 or more than $500 an hour.";

/** US federal minimum wage. */
const MIN_CENTS = 725;
const MAX_CENTS = 50000;

export type PayPeriod = "year" | "month" | "hour";
const HOURS: Record<PayPeriod, number> = { hour: 1, month: 2080 / 12, year: 2080 };

/** "$24", "24.50", "$80,000", "80k", "$24 - $30" → hourly cents, or null if there's no amount. */
export function parsePay(text: string, period: PayPeriod): { payMin: number; payMax: number } | null {
  const amounts = [...text.replace(/,/g, "").matchAll(/(\d+(?:\.\d+)?|\.\d+)\s*(k\b)?/gi)]
    .map((m) => parseFloat(m[1]) * (m[2] ? 1000 : 1))
    .map((n) => Math.round((n / HOURS[period]) * 100))
    .filter((n) => n > 0);
  if (amounts.length === 0 || amounts.length > 2) return null;
  return { payMin: Math.min(...amounts), payMax: Math.max(...amounts) };
}

/** Why this pay can't be posted, or null when it's fine. */
export function payProblem(payMin: unknown, payMax: unknown): string | null {
  if (typeof payMin !== "number" || !Number.isFinite(payMin) || payMin <= 0) return PAY_REQUIRED_MESSAGE;
  const max = payMax === null || payMax === undefined ? payMin : payMax;
  if (typeof max !== "number" || !Number.isFinite(max) || max < payMin) return PAY_UNCLEAR_MESSAGE;
  if (payMin < MIN_CENTS || max > MAX_CENTS) return PAY_UNCLEAR_MESSAGE;
  return null;
}
