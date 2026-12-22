import { Bill } from './bills';
import { Category, Expense, MonthData } from './models';

/**
 * How the family sheet is organised.
 *
 * "Data" and "Settings" only ever grow: every change adds a row, and the newest row for an ID or key counts.
 * So two people can never overwrite each other's rows, sending the same change twice does no harm,
 * and the full history stays in the sheet. "Expenses" is a tidy view of Data for people.
 */
export type Cell = string | number;
export type Row = Cell[];

export const DATA_HEADER = ['ID', 'Date', 'Category', 'Amount', 'Note', 'Calculation', 'Added by', 'Name', 'Action', 'Changed at', 'Changed by'];
export const SETTINGS_HEADER = ['Setting', 'Value', 'Changed at'];

const VIEW_FORMULA =
  '=IFERROR(QUERY(SORTN(SORT(INDIRECT("Data!A2:K"),ROW(INDIRECT("Data!A2:A")),FALSE),9^9,2,1,TRUE),' +
  `"select Col2,Col3,Col4,Col5,Col8 where Col9 = 'save' order by Col2 desc ` +
  `label Col2 'Date',Col3 'Category',Col4 'Amount',Col5 'Note',Col8 'Added by'",0),"No expenses yet")`;

export function newId(at = Date.now()): string {
  return `${at}-${crypto.randomUUID().slice(0, 8)}`;
}

export function expenseRow(e: Expense, action: 'save' | 'delete', changedBy: string): Row {
  return [e.docId!, e.date, e.cat, e.amount, e.note, e.expr ?? '', e.by ?? '', e.byName ?? '', action, new Date().toISOString(), changedBy];
}

/** Tells the family what a person wants to be called. */
export function nameRow(email: string, name: string): Row {
  return [`name:${email}`, '', '', '', '', '', email, name, 'name', new Date().toISOString(), email];
}

export function settingRow(key: string, value: unknown): Row {
  return [key, JSON.stringify(value), new Date().toISOString()];
}

/** Newest row per ID. */
function newest(rows: Row[]): Map<string, Row> {
  const out = new Map<string, Row>();
  for (const r of rows) if (r[0]) out.set(String(r[0]), r);
  return out;
}

/** ids: everything that was ever in the sheet, deleted expenses included. */
export function readData(rows: Row[]): { expenses: Expense[]; names: Record<string, string>; ids: Set<string> } {
  const expenses: Expense[] = [];
  const names: Record<string, string> = {};
  const all = newest(rows);
  for (const [docId, r] of all) {
    const [, date, cat, amount, note, expr, by, byName, action] = r;
    if (action === 'name') names[String(by)] = String(byName);
    // Rows changed by hand in the sheet may be broken: skip those.
    if (action !== 'save' || typeof amount !== 'number' || !(amount > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(String(date))) continue;
    expenses.push({
      id: parseInt(docId, 10) || 0,
      docId,
      date: String(date),
      cat: String(cat),
      amount,
      note: String(note ?? ''),
      ...(expr ? { expr: String(expr) } : {}),
      by: String(by ?? ''),
      byName: String(byName ?? ''),
    });
  }
  return { expenses, names, ids: new Set(all.keys()) };
}

export interface FamilySettings {
  currency?: string;
  categories: Category[];
  bills: Bill[];
  people: { email: string; admin?: boolean }[];
  budgets: Record<string, { totalBudget: number; catBudgets: Record<string, number> }>;
}

export function readSettings(rows: Row[]): FamilySettings {
  const out: FamilySettings = { categories: [], bills: [], people: [], budgets: {} };
  for (const [key, r] of newest(rows)) {
    let value;
    try {
      value = JSON.parse(String(r[1]));
    } catch {
      continue; // the header, or changed by hand
    }
    if (key === 'currency' && typeof value === 'string') out.currency = value;
    else if (key === 'categories' && Array.isArray(value)) out.categories = value;
    else if (key === 'bills' && Array.isArray(value)) out.bills = value;
    else if (key === 'people' && Array.isArray(value)) out.people = value;
    else if (/^budget:\d{4}-\d{2}$/.test(key) && value) out.budgets[key.slice(7)] = value;
  }
  return out;
}

export function toMonths(expenses: Expense[], budgets: FamilySettings['budgets']): Record<string, MonthData> {
  const out: Record<string, MonthData> = {};
  const month = (ym: string) => (out[ym] ??= { totalBudget: 0, catBudgets: {}, expenses: [], budgetSet: false });
  for (const [ym, b] of Object.entries(budgets)) Object.assign(month(ym), { totalBudget: b.totalBudget, catBudgets: b.catBudgets, budgetSet: true });
  for (const e of expenses) month(e.date.slice(0, 7)).expenses.push(e);
  return out;
}

/** The request that makes a new family sheet. */
export function newSheet(title: string, adminEmail: string) {
  const header = (names: string[]) => [
    { rowData: [{ values: names.map((n) => ({ userEnteredValue: { stringValue: n }, userEnteredFormat: { textFormat: { bold: true } } })) }] },
  ];
  const warn = (sheetId: number) => [{ range: { sheetId }, description: 'Please make changes in the app', warningOnly: true }];
  return {
    // A fixed locale, because the formula's commas mean something else in some countries.
    properties: { title, locale: 'en_US' },
    sheets: [
      {
        properties: { sheetId: 1, title: 'Expenses', gridProperties: { frozenRowCount: 1 } },
        data: [{ rowData: [{ values: [{ userEnteredValue: { formulaValue: VIEW_FORMULA } }] }] }],
        protectedRanges: warn(1),
      },
      { properties: { sheetId: 2, title: 'Data', gridProperties: { frozenRowCount: 1 } }, data: header(DATA_HEADER), protectedRanges: warn(2) },
      {
        properties: { sheetId: 3, title: 'Settings', gridProperties: { frozenRowCount: 1 } },
        data: header(SETTINGS_HEADER),
        // Enforced by Google: members cannot change budgets, even outside the app.
        protectedRanges: [{ range: { sheetId: 3 }, description: 'Only the family admin', editors: { users: [adminEmail] } }],
      },
    ],
  };
}
