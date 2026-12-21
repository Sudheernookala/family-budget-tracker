import { Component, computed, inject, input, output } from '@angular/core';
import { BudgetStore } from '../core/budget.store';
import { CurrencyService } from '../core/currency.service';
import { Expense } from '../core/models';

@Component({
  selector: 'app-expense-item',
  template: `
    <div class="expense-item">
      <div class="exp-ico" [style.background]="cat().color + '22'" [style.color]="cat().color">{{ cat().icon }}</div>
      <div class="exp-info">
        <div class="exp-cat">{{ expense().cat }}</div>
        <div class="exp-note">{{ expense().note || '—' }}</div>
        <div class="exp-date">
          {{ expense().date }}
          @if (expense().byName) {
            <span>· {{ expense().byName }}</span>
          }
          @if (expense().expr) {
            <span class="exp-expr">· {{ expense().expr }}</span>
          }
        </div>
      </div>
      <div class="exp-right">
        <div class="exp-amt">{{ cur.format(expense().amount) }}</div>
        @if (editable()) {
          <button class="btn-edit-sm" (click)="edit.emit(expense())">✏️ Edit</button>
        }
      </div>
    </div>
  `,
})
export class ExpenseItem {
  readonly expense = input.required<Expense>();
  readonly editable = input(false);
  readonly edit = output<Expense>();
  private readonly store = inject(BudgetStore);
  protected readonly cur = inject(CurrencyService);
  protected readonly cat = computed(() => this.store.catInfo(this.expense().cat));
}
