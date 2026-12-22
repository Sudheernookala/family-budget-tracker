import { Bill, billDate, dueMonths, nextMonth } from './bills';
import { BudgetStore } from './budget.store';

const rent: Bill = { id: '1-a', name: 'Rent', cat: 'Housing', amount: 800, day: 31, from: '2026-11' };

describe('monthly expenses', () => {
  beforeEach(() => localStorage.clear());

  it('finds the months and dates a bill is due', () => {
    expect(nextMonth('2026-12')).toBe('2027-01');
    expect(dueMonths(rent, '2027-01')).toEqual(['2026-11', '2026-12', '2027-01']);
    expect(dueMonths(rent, '2026-10')).toEqual([]);
    expect(billDate(rent, '2026-11')).toBe('2026-11-30');
    expect(billDate(rent, '2027-02')).toBe('2027-02-28');
    expect(billDate({ ...rent, day: 5 }, '2026-11')).toBe('2026-11-05');
  });

  it('adds a bill once, and not again after it is deleted', () => {
    const store = new BudgetStore();
    expect(store.saveBill({ name: 'Rent', cat: 'Housing', amount: 800, day: 1, from: store.currentKey })).toBeNull();
    expect(store.expenses().map((e) => [e.note, e.amount])).toEqual([['Rent', 800]]);
    expect(new BudgetStore().expenses().length).toBe(1);
    store.deleteExpense(store.expenses()[0]);
    expect(new BudgetStore().expenses().length).toBe(0);
  });

  it('adds it to months in which the app was not opened', () => {
    const store = new BudgetStore();
    const d = new Date();
    const two = new Date(d.getFullYear(), d.getMonth() - 2, 1);
    const from = `${two.getFullYear()}-${String(two.getMonth() + 1).padStart(2, '0')}`;
    localStorage.setItem('fbt1-bills', JSON.stringify([{ ...rent, from, last: from }]));
    const again = new BudgetStore();
    expect(again.expenses().length).toBe(1);
    again.changeMonth(-1);
    expect(again.expenses().length).toBe(1);
    again.changeMonth(-1);
    expect(again.expenses().length).toBe(0); // was already added there before
    expect(store.currentKey).toBe(again.currentKey);
  });

  it('starts next month when asked, and keeps the category from being removed', () => {
    const store = new BudgetStore();
    store.addCategory('Kids', '');
    store.saveBill({ name: 'School', cat: 'Kids', amount: 50, day: 1, from: nextMonth(store.currentKey) });
    expect(store.expenses()).toEqual([]);
    expect(store.removeCategory('Kids')).toContain('School');
    store.removeBill(store.bills()[0].id);
    expect(store.removeCategory('Kids')).toBeNull();
  });
});
