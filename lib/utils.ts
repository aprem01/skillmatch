import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatPay(cents: number): string {
  return `$${(cents / 100).toFixed(0)}`;
}

export function formatPayRange(min: number, max: number, type?: string): string {
  const minStr = formatPay(min);
  const maxStr = formatPay(max);
  const suffix = type === "salary" ? "/yr" : "/hr";
  return `${minStr}–${maxStr}${suffix}`;
}

export function generateAnonymousHandle(): string {
  // Abstract, friendly handles like social media usernames
  // No real words to avoid unintended meaning (Caroline's feedback)
  const syllables = [
    "kee", "joo", "mee", "too", "noo", "bee", "zee", "loo",
    "poo", "roo", "woo", "doo", "foo", "hoo", "koo", "yoo",
    "ka", "to", "bu", "mi", "ze", "ri", "lu", "na", "fi", "da",
  ];
  const s1 = syllables[Math.floor(Math.random() * syllables.length)];
  const s2 = syllables[Math.floor(Math.random() * syllables.length)];
  const num = Math.floor(100 + Math.random() * 900);
  return `${s1}${s2}${num}`;
}

/**
 * Escape text for interpolation into an HTML body.
 *
 * Needed because the contact route sends an HTML notification email that
 * embeds the sender's name, company, message and campaign. Those all
 * originate outside our control — the message from a form field, the
 * campaign from the landing URL's query string by way of a cookie — so
 * each one is an injection vector into the mail we read.
 */
export function escapeHtml(raw: string | null | undefined): string {
  return String(raw ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Strip CR/LF so a value cannot break out of an email subject line. */
export function singleLine(raw: string | null | undefined): string {
  return String(raw ?? "").replace(/[\r\n]+/g, " ").trim();
}
