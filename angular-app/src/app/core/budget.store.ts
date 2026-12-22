import { Injectable, Signal, computed, signal } from '@angular/core';
import { Bill, billDate, dueMonths } from './bills';
import { Budget, BudgetSource, CUSTOM_CAT_COLORS, Category, DEFAULT_CATS, Expense, MonthData, monthKey } from './models';

/** Not "bgt3": that belongs to the personal Budget Tracker, which can run at the same web address. */
const STORAGE_KEY = 'fbt1';
/** User-added categories, kept apart so the month data format stays unchanged. */
const CATS_KEY = 'fbt1-cats';
const BILLS_KEY = 'fbt1-bills';

type State = Record<string, MonthData>;

/** Where changes go while the app is shared with a family (see FamilyService). */
export interface SharedBackend {
  canEditBudget: Signal<boolean>;
  saveBudget(ym: string, budget: Budget): void;
  saveCats(cats: Category[]): void;
  saveBills(bills: Bill[]): void;
  addExpense(e: Expense): void;
  updateExpense(e: Expense): void;
  deleteExpense(e: Expense): void;
}

function loadState(): State {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
  } catch {
    return {};
  }
}

function loadCustomCats(): Category[] {
  try {
    const cats = JSON.parse(localStorage.getItem(CATS_KEY) || '[]');
    return Array.isArray(cats) ? cats : [];
  } catch {
    return [];
  }
}

function loadBills(): Bill[] {
  try {
    const bills = JSON.parse(localStorage.getItem(BILLS_KEY) || '[]');
    return Array.isArray(bills) ? bills : [];
  } catch {
    return [];
  }
}

function emptyMonth(): MonthData {
  return { totalBudget: 0, catBudgets: {}, expenses: [] };
}

/** Did the user set a budget for this month (as opposed to it being empty / carried)? */
function hasOwnBudget(m: MonthData | undefined): boolean {
  if (!m) return false;
  if (m.budgetSet !== undefined) return m.budgetSet;
  // Data from the old app has no flag: treat any non-zero amount as a saved budget.
  return m.totalBudget > 0 || Object.values(m.catBudgets ?? {}).some((v) => v > 0);
}

function withAllCats(cats: Category[], catBudgets: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  cats.forEach((c) => (out[c.name] = catBudgets?.[c.name] || 0));
  return out;
}

@Injectable({ providedIn: 'root' })
export class BudgetStore {
  private readonly today = new Date();
  readonly currentKey = monthKey(this.today.getFullYear(), this.today.getMonth());

  /** Set while sharing. The device's own data is then left alone and the shared data is shown. */
  readonly shared = signal<SharedBackend | null>(null);
  readonly sharedState = signal<State>({});
  readonly sharedCats = signal<Category[]>([]);
  readonly sharedBills = signal<Bill[]>([]);
  /** The shared expenses of this month are still being downloaded. */
  readonly loading = signal(false);

  private readonly deviceState = signal<State>(loadState());
  private readonly state = computed(() => (this.shared() ? this.sharedState() : this.deviceState()));
  readonly viewKey = signal(this.currentKey);

  private readonly deviceBills = signal<Bill[]>(loadBills());
  /** Expenses that come back every month. A family's are added to the sheet by FamilyService. */
  readonly bills = computed(() => [...(this.shared() ? this.sharedBills() : this.deviceBills())].sort((a, b) => a.day - b.day));

  private readonly deviceCats = signal<Category[]>(loadCustomCats());
  private readonly customCats = computed(() => (this.shared() ? this.sharedCats() : this.deviceCats()));
  /** Built-in categories followed by the user's own that are in use for the month being viewed. */
  readonly categories = computed(() => {
    const ym = this.viewKey();
    return [...DEFAULT_CATS, ...this.customCats().filter((c) => !c.hiddenFrom || ym < c.hiddenFrom)];
  });

  constructor() {
    this.addDeviceBills();
  }

  readonly isCurrentMonth = computed(() => this.viewKey() === this.currentKey);
  /** Budgets can only be changed for the current month. Expenses can be added to any month. */
  readonly readOnly = computed(() => !this.isCurrentMonth());

  /** In a family, only the owner sets budgets, categories and the currency. */
  readonly canManage = computed(() => this.shared()?.canEditBudget() ?? true);
  readonly budgetLocked = computed(() => this.readOnly() || !this.canManage());

  private readonly monthRaw = computed(() => this.state()[this.viewKey()] ?? emptyMonth());

  /**
   * The month's own budget if it has one, otherwise the most recent earlier month's.
   * This is what makes budgets roll over to the next month without re-entering them.
   */
  readonly budgetInfo = computed<{ budget: Budget; source: BudgetSource }>(() => {
    const ym = this.viewKey();
    const s = this.state();
    const cats = this.categories();
    if (hasOwnBudget(s[ym])) {
      return { budget: { totalBudget: s[ym].totalBudget || 0, catBudgets: withAllCats(cats, s[ym].catBudgets) }, source: { kind: 'own' } };
    }
    const from = Object.keys(s)
      .filter((k) => k < ym && hasOwnBudget(s[k]))
      .sort()
      .pop();
    if (from) {
      return { budget: { totalBudget: s[from].totalBudget || 0, catBudgets: withAllCats(cats, s[from].catBudgets) }, source: { kind: 'carried', from } };
    }
    return { budget: { totalBudget: 0, catBudgets: withAllCats(cats, {}) }, source: { kind: 'none' } };
  });

  /** Newest first (by date, then by when it was added). */
  readonly expenses = computed(() =>
    [...this.monthRaw().expenses].sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id),
  );

  readonly totals = computed(() => {
    const byCat: Record<string, number> = {};
    this.categories().forEach((c) => (byCat[c.name] = 0));
    let cents = 0;
    for (const e of this.monthRaw().expenses) {
      byCat[e.cat] = Math.round(((byCat[e.cat] || 0) + e.amount) * 100) / 100;
      cents += Math.round(e.amount * 100);
    }
    const { totalBudget, catBudgets } = this.budgetInfo().budget;
    return { total: cents / 100, byCat, byPerson: this.byPerson(), budget: totalBudget, catBudgets };
  });

  /** What each person added this month, highest first. Empty when not sharing. */
  private byPerson(): { uid: string; name: string; amount: number }[] {
    const people = new Map<string, { uid: string; name: string; amount: number }>();
    for (const e of this.monthRaw().expenses) {
      if (!e.by) continue;
      const p = people.get(e.by) ?? { uid: e.by, name: e.byName ?? '', amount: 0 };
      p.amount = Math.round((p.amount + e.amount) * 100) / 100;
      people.set(e.by, p);
    }
    return [...people.values()].sort((a, b) => b.amount - a.amount);
  }

  /** Everything saved on this device, for copying into a new family. */
  deviceData(): { months: (Budget & { ym: string })[]; expenses: Expense[]; cats: Category[]; bills: Bill[] } {
    const entries = Object.entries(this.deviceState());
    return {
      months: entries.filter(([, m]) => hasOwnBudget(m) && m.totalBudget > 0).map(([ym, m]) => ({ ym, totalBudget: m.totalBudget, catBudgets: m.catBudgets })),
      expenses: entries.flatMap(([, m]) => m.expenses).filter((e) => /^\d{4}-\d{2}-\d{2}$/.test(e.date) && e.amount > 0),
      cats: this.deviceCats(),
      bills: this.deviceBills(),
    };
  }

  /** Colour/icon for a category name. Unknown names (e.g. from old data) get a grey tag. */
  catInfo(name: string): Category {
    return this.categories().find((c) => c.name === name) ?? { name, color: '#94a3b8', icon: '🏷️' };
  }

  /** A user-added category shown in the month being viewed. */
  isCustomCategory(name: string): boolean {
    return this.categories().some((c) => c.name === name && !DEFAULT_CATS.includes(c));
  }

  /** Adds a category for all months. Returns an error message, or null on success. */
  addCategory(rawName: string, rawIcon: string): string | null {
    const name = rawName.trim().replace(/\s+/g, ' ');
    if (!name) return 'Enter a category name';
    if (name.length > 20) return 'Name is too long (max 20 characters)';
    if (this.categories().some((c) => c.name.toLowerCase() === name.toLowerCase())) return `"${name}" already exists`;
    // Adding back a category removed earlier: show it again instead of making a duplicate.
    const removed = this.customCats().find((c) => c.name.toLowerCase() === name.toLowerCase());
    if (removed) {
      this.saveCustomCats(this.customCats().map((c) => (c === removed ? { name: c.name, icon: c.icon, color: c.color } : c)));
      return null;
    }
    const icon = [...rawIcon.trim()].slice(0, 2).join('') || '🏷️';
    const color = CUSTOM_CAT_COLORS[this.customCats().length % CUSTOM_CAT_COLORS.length];
    this.saveCustomCats([...this.customCats(), { name, icon, color }]);
    return null;
  }

  /**
   * Removes a user-added category from the current month onward.
   * - Never used: deleted completely.
   * - Used only in earlier months: hidden from now on, but kept in those months so their
   *   expenses and totals stay the same.
   * - Used this month: refused, because those expenses would lose their category.
   */
  removeCategory(name: string): string | null {
    const state = this.shared() ? this.sharedState() : loadState();
    const from = this.currentKey;
    const usedFrom = Object.entries(state).some(([k, m]) => k >= from && m.expenses?.some((e) => e.cat === name));
    if (usedFrom) return `"${name}" has expenses this month. Move them to another category or delete them first.`;
    const bill = this.bills().find((b) => b.cat === name);
    if (bill) return `The monthly expense "${bill.name}" uses "${name}". Change or stop it first.`;
    // While sharing only this month is loaded, so assume earlier months used it and hide it.
    const usedBefore = !!this.shared() || Object.values(state).some((m) => m.expenses?.some((e) => e.cat === name));
    this.saveCustomCats(
      usedBefore
        ? this.customCats().map((c) => (c.name === name ? { ...c, hiddenFrom: from } : c))
        : this.customCats().filter((c) => c.name !== name),
    );
    return null;
  }

  private saveCustomCats(cats: Category[]): void {
    const shared = this.shared();
    if (shared) return shared.saveCats(cats);
    try {
      localStorage.setItem(CATS_KEY, JSON.stringify(cats));
    } catch (err) {
      console.warn('Storage error', err);
    }
    this.deviceCats.set(cats);
  }

  // ── Monthly expenses ──────────────────────────────────────────────────────
  /** Adds a monthly expense, or changes the one with this id. Returns an error message, or null on success. */
  saveBill(b: Omit<Bill, 'id' | 'last'> & { id?: string }): string | null {
    if (!this.canManage()) return 'Only the family admin can do this';
    const name = b.name.trim().replace(/\s+/g, ' ');
    if (!name) return 'Enter a name, e.g. Rent';
    if (!(b.amount > 0)) return 'Enter an amount greater than 0';
    const list = this.shared() ? this.sharedBills() : loadBills();
    const old = list.find((x) => x.id === b.id);
    const bill: Bill = { ...old, ...b, name, id: old?.id ?? `${Date.now()}-${crypto.randomUUID().slice(0, 8)}` };
    this.storeBills(old ? list.map((x) => (x === old ? bill : x)) : [...list, bill]);
    return null;
  }

  /** Not added to new months any more. Expenses already in the log stay. */
  removeBill(id: string): void {
    if (!this.canManage()) return;
    this.storeBills((this.shared() ? this.sharedBills() : loadBills()).filter((b) => b.id !== id));
  }

  private storeBills(bills: Bill[]): void {
    const shared = this.shared();
    if (shared) return shared.saveBills(bills);
    this.saveDeviceBills(bills);
    this.addDeviceBills();
  }

  private saveDeviceBills(bills: Bill[]): void {
    try {
      localStorage.setItem(BILLS_KEY, JSON.stringify(bills));
    } catch (err) {
      console.warn('Storage error', err);
    }
    this.deviceBills.set(bills);
  }

  private addDeviceBills(): void {
    let id = Date.now();
    let added = false;
    const bills = loadBills().map((b) => {
      for (const ym of dueMonths(b, this.currentKey)) {
        if (b.last && ym <= b.last) continue;
        const e: Expense = { id: id++, date: billDate(b, ym), cat: b.cat, amount: b.amount, note: b.name };
        this.updateMonth((m) => ({ ...m, expenses: [e, ...m.expenses] }), ym);
        b = { ...b, last: ym };
        added = true;
      }
      return b;
    });
    if (added) this.saveDeviceBills(bills);
  }

  // ── Month navigation ───────────────────────────────────────────────────────
  changeMonth(dir: number): void {
    const [y, m] = this.viewKey().split('-').map(Number);
    const d = new Date(y, m - 1 + dir, 1);
    const next = monthKey(d.getFullYear(), d.getMonth());
    if (next > this.currentKey) return;
    this.viewKey.set(next);
  }

  // ── Mutations ─────────────────────────────────────────────────────────────
  saveBudget(budget: Budget): void {
    if (this.budgetLocked()) return; // past budgets stay as they were
    if (!(budget.totalBudget > 0)) return; // a total budget is required
    const catBudgets = withAllCats(this.categories(), budget.catBudgets);
    const shared = this.shared();
    if (shared) return shared.saveBudget(this.viewKey(), { totalBudget: budget.totalBudget, catBudgets });
    this.updateMonth((m) => ({ ...m, totalBudget: budget.totalBudget, catBudgets, budgetSet: true }));
  }

  addExpense(e: Omit<Expense, 'id'>): void {
    const shared = this.shared();
    if (shared) return shared.addExpense({ id: Date.now(), ...e });
    this.updateMonth((m) => ({ ...m, expenses: [{ id: Date.now(), ...e }, ...m.expenses] }));
  }

  updateExpense(updated: Expense): void {
    const shared = this.shared();
    if (shared) return shared.updateExpense(updated);
    this.updateMonth((m) => ({ ...m, expenses: m.expenses.map((e) => (e.id === updated.id ? updated : e)) }));
  }

  deleteExpense(expense: Expense): void {
    const shared = this.shared();
    if (shared) return shared.deleteExpense(expense);
    this.updateMonth((m) => ({ ...m, expenses: m.expenses.filter((e) => e.id !== expense.id) }));
  }

  private updateMonth(fn: (m: MonthData) => MonthData, ym = this.viewKey()): void {
    // Re-read storage first so we never overwrite changes made in another tab.
    const s = { ...loadState() };
    s[ym] = fn(s[ym] ?? emptyMonth());
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
    } catch (err) {
      console.warn('Storage error', err);
    }
    this.deviceState.set(s);
  }
}
