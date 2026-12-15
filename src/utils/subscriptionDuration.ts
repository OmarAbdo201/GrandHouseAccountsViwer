import type { Lang } from '../i18n/language';

export interface DurationParts {
  years: number;
  months: number;
  days: number;
}

/**
 * Calendar difference between a subscription start date and `now`,
 * expressed as whole years + months + remaining days.
 * Returns null for missing/invalid/future start dates.
 */
export function subscriptionDurationParts(
  startIso: string | null | undefined,
  now: Date = new Date()
): DurationParts | null {
  if (!startIso) return null;
  const start = new Date(startIso);
  if (Number.isNaN(start.getTime()) || start.getTime() > now.getTime()) {
    return null;
  }

  let years = now.getFullYear() - start.getFullYear();
  let months = now.getMonth() - start.getMonth();
  let days = now.getDate() - start.getDate();

  if (days < 0) {
    months -= 1;
    // Days in the month preceding `now`.
    const prevMonthDays = new Date(now.getFullYear(), now.getMonth(), 0).getDate();
    days += prevMonthDays;
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }
  return { years, months, days };
}

function arabicUnit(n: number, one: string, two: string, few: string, many: string): string {
  if (n === 1) return one;
  if (n === 2) return two;
  if (n >= 3 && n <= 10) return `${n} ${few}`;
  return `${n} ${many}`;
}

function englishUnit(n: number, singular: string, plural: string): string {
  return `${n} ${n === 1 ? singular : plural}`;
}

/**
 * Human label for how long a customer has been subscribed, e.g.
 * Arabic: "اليوم" / "25 يومًا" / "3 شهور و12 يومًا" / "سنة وشهران"
 * English: "Today" / "25 days" / "3 months and 12 days"
 */
export function formatSubscriptionDuration(
  startIso: string | null | undefined,
  lang: Lang,
  now: Date = new Date()
): string {
  const parts = subscriptionDurationParts(startIso, now);
  if (!parts) return '—';
  const { years, months, days } = parts;

  if (years === 0 && months === 0 && days === 0) {
    return lang === 'ar' ? 'اليوم' : 'Today';
  }

  const segments: string[] = [];
  if (lang === 'ar') {
    if (years > 0) segments.push(arabicUnit(years, 'سنة', 'سنتين', 'سنوات', 'سنة'));
    if (months > 0) segments.push(arabicUnit(months, 'شهر', 'شهرين', 'شهور', 'شهرًا'));
    if (days > 0) segments.push(arabicUnit(days, 'يوم', 'يومين', 'أيام', 'يومًا'));
    return segments.join(' و');
  }

  if (years > 0) segments.push(englishUnit(years, 'year', 'years'));
  if (months > 0) segments.push(englishUnit(months, 'month', 'months'));
  if (days > 0) segments.push(englishUnit(days, 'day', 'days'));
  return segments.join(' and ');
}
