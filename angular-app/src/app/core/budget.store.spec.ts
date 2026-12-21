import { BudgetStore } from './budget.store';
import { monthKey } from './models';

function keyOffset(months: number): string {
  const d = new Date();
  const x = new Date(d.getFullYear(), d.getMonth() + months, 1);
  return monthKey(x.getFullYear(), x.getMonth());
}

describe('BudgetStore', () => {
  beforeEach(() => localStorage.clear());

  it('carries the latest earlier budget into a month without one', () => {
    localStorage.setItem(
      'bgt3',
      JSON.stringify({
        [keyOffset(-3)]: { totalBudget: 500, catBudgets: { Food: 100 }, expenses: [] },
        [keyOffset(-2)]: { totalBudget: 900, catBudgets: { Food: 300 }, expenses: [] },
        // Old-app month that only has expenses: no budget of its own.
        [keyOffset(-1)]: { totalBudget: 0, catBudgets: { Food: 0 }, expenses: [{ id: 1, date: 'x', cat: 'Food', amount: 5, note: '' }] },
      }),
    );
    const store = new BudgetStore();
    const info = store.budgetInfo();
    expect(info.source).toEqual({ kind: 'carried', from: keyOffset(-2) });
    expect(info.budget.totalBudget).toBe(900);
    expect(info.budget.catBudgets['Food']).toBe(300);
  });

  it('uses its own budget once saved, and adds/edits expenses', () => {
    localStorage.setItem('bgt3', JSON.stringify({ [keyOffset(-1)]: { totalBudget: 900, catBudgets: {}, expenses: [] } }));
    const store = new BudgetStore();
    store.saveBudget({ totalBudget: 1000, catBudgets: { Food: 200 } });
    expect(store.budgetInfo().source.kind).toBe('own');
    expect(store.totals().budget).toBe(1000);

    store.addExpense({ date: `${store.currentKey}-01`, cat: 'Food', amount: 5.59, note: '', expr: '2.03+3.56' });
    const [e] = store.expenses();
    store.updateExpense({ ...e, amount: 7, cat: 'Transport' });
    expect(store.totals().byCat['Food']).toBe(0);
    expect(store.totals().byCat['Transport']).toBe(7);

    // Persisted in the same format as the old app.
    const saved = JSON.parse(localStorage.getItem('bgt3')!);
    expect(saved[store.currentKey].expenses[0].amount).toBe(7);
  });

  it('refuses to save a budget without a total above 0', () => {
    const store = new BudgetStore();
    store.saveBudget({ totalBudget: 0, catBudgets: { Food: 50 } });
    expect(store.budgetInfo().source.kind).toBe('none');
    store.saveBudget({ totalBudget: -5, catBudgets: {} });
    expect(store.budgetInfo().source.kind).toBe('none');
    store.saveBudget({ totalBudget: 500, catBudgets: { Food: 50 } });
    expect(store.totals().budget).toBe(500);
  });

  it('allows expenses in past months but keeps their budget locked', () => {
    const store = new BudgetStore();
    store.changeMonth(-1);
    store.addExpense({ date: `${keyOffset(-1)}-05`, cat: 'Food', amount: 7, note: '' });
    expect(store.expenses().length).toBe(1);
    expect(store.totals().total).toBe(7);

    store.saveBudget({ totalBudget: 999, catBudgets: {} });
    expect(store.totals().budget).toBe(0);

    // The expense landed in the past month, not the current one.
    store.changeMonth(1);
    expect(store.expenses().length).toBe(0);
  });

  it('adds custom categories that show up in budgets and totals', () => {
    const store = new BudgetStore();
    expect(store.addCategory('  Kids ', '🧸')).toBeNull();
    expect(store.addCategory('kids', '')).toContain('already exists');
    expect(store.addCategory('', '')).toBe('Enter a category name');
    expect(store.categories().at(-1)).toEqual(catLike('Kids', '🧸'));

    store.saveBudget({ totalBudget: 100, catBudgets: { Kids: 40 } });
    store.addExpense({ date: `${store.currentKey}-02`, cat: 'Kids', amount: 12.5, note: '' });
    expect(store.totals().catBudgets['Kids']).toBe(40);
    expect(store.totals().byCat['Kids']).toBe(12.5);

    // Survives a reload.
    expect(new BudgetStore().categories().some((c) => c.name === 'Kids')).toBe(true);
  });

  it('only removes a category that has no expenses', () => {
    const store = new BudgetStore();
    store.addCategory('Pets', '');
    store.addExpense({ date: `${store.currentKey}-02`, cat: 'Pets', amount: 3, note: '' });
    expect(store.removeCategory('Pets')).toContain('has expenses this month');
    store.deleteExpense(store.expenses()[0].id);
    expect(store.removeCategory('Pets')).toBeNull();
    expect(store.isCustomCategory('Pets')).toBe(false);
    expect(localStorage.getItem('bgt3-cats')).not.toContain('Pets');
  });

  it('removes a category used last month from this month on, keeping last month intact', () => {
    const store = new BudgetStore();
    store.addCategory('Gym', '');
    store.changeMonth(-1);
    store.addExpense({ date: `${keyOffset(-1)}-10`, cat: 'Gym', amount: 30, note: '' });
    store.changeMonth(1);

    expect(store.removeCategory('Gym')).toBeNull();
    expect(store.categories().some((c) => c.name === 'Gym')).toBe(false);

    // Last month still shows it, with its expense.
    store.changeMonth(-1);
    expect(store.isCustomCategory('Gym')).toBe(true);
    expect(store.totals().byCat['Gym']).toBe(30);

    // Adding it again brings back the same category instead of a duplicate.
    store.changeMonth(1);
    expect(store.addCategory('gym', '')).toBeNull();
    expect(store.categories().filter((c) => c.name === 'Gym').length).toBe(1);
  });
});

function catLike(name: string, icon: string) {
  return expect.objectContaining({ name, icon });
}
