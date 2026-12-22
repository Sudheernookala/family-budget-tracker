import { lastDayOfMonth, monthKey } from './models';

/** An expense that comes back every month, such as rent. The app adds it to each new month by itself. */
export interface Bill {
  id: string;
  name: string;
  cat: string;
  amount: number;
  /** Day of the month, 1 to 31. In shorter months the last day is used. */
  day: number;
  /** First month it is added to (YYYY-MM). */
  from: string;
  /** Without a family: the last month it was added to, so a deleted one does not come back. */
  last?: string;
}

export function nextMonth(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m, 1);
  return monthKey(d.getFullYear(), d.getMonth());
}

/** Months from the bill's first month until now. At most two years, in case a date is wrong. */
export function dueMonths(bill: Bill, now: string): string[] {
  const out: string[] = [];
  for (let ym = bill.from; ym <= now && out.length < 24; ym = nextMonth(ym)) out.push(ym);
  return out;
}

export function billDate(bill: Bill, ym: string): string {
  const date = `${ym}-${String(bill.day).padStart(2, '0')}`;
  const last = lastDayOfMonth(ym);
  return date > last ? last : date;
}

/** The same on every device, so a bill is never added twice, and stays away once it is deleted. */
export function billExpenseId(bill: Bill, ym: string): string {
  return `${bill.id}-${ym}`;
}
