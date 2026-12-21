import { CurrencyService, detectCurrency } from './currency.service';

describe('currency', () => {
  beforeEach(() => localStorage.clear());

  it('picks the currency from the phone region', () => {
    expect(detectCurrency('en-IN')).toBe('INR');
    expect(detectCurrency('hi')).toBe('INR'); // Hindi → India
    expect(detectCurrency('de-DE')).toBe('EUR');
    expect(detectCurrency('en-US')).toBe('USD');
    expect(detectCurrency('en-GB')).toBe('GBP');
    expect(detectCurrency('xx-ZZ')).toBe('EUR'); // unknown → fallback
  });

  it('keeps euros for people who already have data', () => {
    localStorage.setItem('bgt3', JSON.stringify({ '2026-01': { totalBudget: 1, catBudgets: {}, expenses: [] } }));
    expect(new CurrencyService().code()).toBe('EUR');
  });

  it('remembers the chosen currency and formats amounts with it', () => {
    new CurrencyService().set('INR');
    const cur = new CurrencyService();
    expect(cur.code()).toBe('INR');
    expect(cur.symbol()).toBe('₹');
    expect(cur.format(1234.5)).toContain('₹');
    expect(cur.format(1234.5)).toContain('1,234.50');
  });

  it('uses the currency code in the PDF when the font has no symbol', () => {
    const cur = new CurrencyService();
    cur.set('INR');
    expect(cur.formatPdf(10)).toMatch(/INR/);
    cur.set('EUR');
    expect(cur.formatPdf(10)).toContain('€');
  });

  it('ignores unknown currency codes', () => {
    const cur = new CurrencyService();
    cur.set('EUR');
    cur.set('XYZ');
    expect(cur.code()).toBe('EUR');
  });
});
