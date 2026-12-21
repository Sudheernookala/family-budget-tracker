import { Component, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BudgetStore } from '../core/budget.store';
import { evalAmount, isCalculation } from '../core/amount-expr';
import { DEFAULT_CATS, lastDayOfMonth, localDate, monthLabel } from '../core/models';
import { ToastService } from '../core/toast.service';
import { CurrencyService } from '../core/currency.service';
import { copyText, exportPdf } from '../core/export';
import { AmountInput } from '../shared/amount-input';
import { ExpenseItem } from '../shared/expense-item';
import { ExpenseEditorService } from '../shared/expense-editor';

@Component({
  selector: 'app-log-page',
  imports: [FormsModule, AmountInput, ExpenseItem],
  template: `
    <div class="card">
      <div class="card-header">➕ Add Expense</div>
      <div class="card-body">
        @if (store.readOnly()) {
          <div class="info-banner" style="margin-bottom:11px">📅 Adding to {{ monthName() }} (a past month)</div>
        }
        <div class="form-row">
          <label class="form-label" for="expDate">Date</label>
          <input class="form-input" type="date" id="expDate" [(ngModel)]="date"
                 [min]="minDate()" [max]="maxDate()" />
        </div>
        <div class="form-row">
          <label class="form-label" for="expCat">Category</label>
          <select class="form-input" id="expCat" [(ngModel)]="cat">
            @for (c of store.categories(); track c.name) {
              <option [value]="c.name">{{ c.icon }} {{ c.name }}</option>
            }
          </select>
        </div>
        <div class="form-row">
          <label class="form-label" for="expAmount">Amount ({{ cur.symbol() }})</label>
          <app-amount-input inputId="expAmount" [(value)]="amountText" />
        </div>
        <div class="form-row">
          <label class="form-label" for="expNote">Note (optional)</label>
          <input class="form-input" type="text" id="expNote" placeholder="e.g. Grocery run"
                 [(ngModel)]="note" />
        </div>
        <button class="btn btn-green" style="margin-top:4px" (click)="add()">+ Add Expense</button>
      </div>
    </div>

    <div class="card">
      <div class="card-header">🧾 Expense Log</div>
      <div class="card-body">
        @for (e of store.expenses(); track e.docId ?? e.id) {
          <app-expense-item [expense]="e" [editable]="true" (edit)="editor.open($event)" />
        } @empty {
          <div class="empty"><div class="empty-icon">🧾</div><div class="empty-text">{{ store.loading() ? 'Loading…' : 'No expenses this month' }}</div></div>
        }
      </div>
    </div>

    <div class="card">
      <div class="card-header">📤 Export</div>
      <div class="card-body">
        <div class="btn-row">
          <button class="btn btn-primary" (click)="pdf()">⬇ PDF</button>
          <button class="btn btn-outline" (click)="copy()">📋 Copy</button>
        </div>
      </div>
    </div>
  `,
})
export class LogPage {
  protected readonly store = inject(BudgetStore);
  protected readonly editor = inject(ExpenseEditorService);
  private readonly toast = inject(ToastService);
  protected readonly cur = inject(CurrencyService);

  protected readonly date = signal(localDate());
  protected readonly cat = signal(DEFAULT_CATS[0].name);
  protected readonly amountText = signal('');
  protected readonly note = signal('');

  protected readonly minDate = computed(() => `${this.store.viewKey()}-01`);
  protected readonly maxDate = computed(() => lastDayOfMonth(this.store.viewKey()));
  protected readonly monthName = computed(() => monthLabel(this.store.viewKey()));

  constructor() {
    // Default the date to today, or to the 1st when viewing a past month.
    effect(() => {
      this.date.set(this.store.isCurrentMonth() ? localDate() : this.minDate());
    });
  }

  protected add(): void {
    const text = this.amountText().trim();
    const amount = evalAmount(text);
    const date = this.date();
    if (!date || !this.cat() || amount === null || amount <= 0) {
      this.toast.show('Fill in date, category & amount', 'err');
      return;
    }
    if (date < this.minDate() || date > this.maxDate()) {
      this.toast.show('Date must be in this month', 'err');
      return;
    }
    this.store.addExpense({
      date,
      cat: this.cat(),
      amount,
      note: this.note().trim(),
      ...(isCalculation(text) ? { expr: text } : {}),
    });
    this.amountText.set('');
    this.note.set('');
    this.toast.show(`Expense added ✓ ${this.cur.format(amount)}`);
  }

  protected async pdf(): Promise<void> {
    try {
      await exportPdf(this.store, this.cur);
    } catch {
      this.toast.show('PDF export failed', 'err');
    }
  }

  protected async copy(): Promise<void> {
    try {
      await copyText(this.store, this.cur);
      this.toast.show('Copied ✓');
    } catch {
      this.toast.show('Copy failed', 'err');
    }
  }
}
