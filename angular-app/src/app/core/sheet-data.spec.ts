import { describe, expect, it } from 'vitest';
import { Row, expenseRow, nameRow, readData, readSettings, settingRow, toMonths } from './sheet-data';

const e = { id: 5, docId: '5-a', date: '2026-12-01', cat: 'Food', amount: 5.59, note: 'bread', expr: '2.03+3.56', by: 'a@x.com', byName: 'Asha' };

describe('sheet data', () => {
  it('reads back what it writes', () => {
    expect(readData([expenseRow(e, 'save', 'a@x.com')]).expenses).toEqual([e]);
  });

  it('uses the newest row, and sending a change twice does no harm', () => {
    const edited = expenseRow({ ...e, amount: 7 }, 'save', 'b@x.com');
    const rows = [expenseRow(e, 'save', 'a@x.com'), edited, edited];
    expect(readData(rows).expenses.map((x) => x.amount)).toEqual([7]);
    expect(readData([...rows, expenseRow(e, 'delete', 'b@x.com')]).expenses).toEqual([]);
  });

  it('skips rows broken by hand', () => {
    const rows: Row[] = [[], ['x', 'yesterday', 'Food', 3, '', '', '', '', 'save'], ['y', '2026-12-01', 'Food', 'lots', '', '', '', '', 'save']];
    expect(readData(rows).expenses).toEqual([]);
  });

  it('keeps the latest name of each person', () => {
    expect(readData([nameRow('a@x.com', 'Asha'), nameRow('a@x.com', 'Mum')]).names).toEqual({ 'a@x.com': 'Mum' });
  });

  it('reads settings and puts budgets and expenses in their months', () => {
    const s = readSettings([
      ['Setting', 'Value', 'Changed at'],
      settingRow('currency', 'INR'),
      settingRow('budget:2026-11', { totalBudget: 100, catBudgets: {} }),
      settingRow('budget:2026-11', { totalBudget: 200, catBudgets: { Food: 50 } }),
    ]);
    expect(s.currency).toBe('INR');
    const months = toMonths([e], s.budgets);
    expect(months['2026-11']).toMatchObject({ totalBudget: 200, budgetSet: true });
    expect(months['2026-12']).toMatchObject({ budgetSet: false, expenses: [e] });
  });
});
