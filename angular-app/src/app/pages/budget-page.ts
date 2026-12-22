import { Component, ElementRef, effect, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BudgetStore } from '../core/budget.store';
import { monthLabel } from '../core/models';
import { ToastService } from '../core/toast.service';
import { CURRENCIES, CurrencyService } from '../core/currency.service';
import { FamilyService } from '../core/family.service';
import { AddCategory } from '../shared/add-category';
import { MonthlyBills } from '../shared/monthly-bills';

@Component({
  selector: 'app-budget-page',
  imports: [FormsModule, AddCategory, MonthlyBills],
  template: `
    @if (store.readOnly()) {
      <div class="readonly-banner">⚠️ Past month — budget is read only. You can still add or edit expenses in the Log tab.</div>
    }

    @if (!store.canManage()) {
      <div class="info-banner">👨‍👩‍👧 Only the family admin can change budgets, monthly expenses, categories and the currency.</div>
    }

    @if (carriedFrom(); as from) {
      <div class="info-banner">
        🔁 Budget carried over from {{ from }}.@if (!store.budgetLocked()) { Edit and save to change it from this month on.}
      </div>
    }

    <div class="budget-hero">
      <div class="budget-hero-label">Total Monthly Budget <span class="required">*</span></div>
      <div class="budget-hero-row">
        <span class="budget-hero-sym">{{ cur.symbol() }}</span>
        <input #totalBox class="budget-hero-input" type="number" inputmode="decimal" min="0" placeholder="0"
               [ngModel]="total()" (ngModelChange)="total.set($event); totalError.set('')"
               [class.invalid]="totalError()" [attr.aria-invalid]="!!totalError()"
               [disabled]="store.budgetLocked()" aria-label="Total monthly budget" aria-describedby="totalError" />
      </div>
      @if (totalError()) {
        <div class="budget-hero-error" id="totalError" role="alert">⚠️ {{ totalError() }}</div>
      }
    </div>

    <div class="card">
      <div class="card-header">🎯 Category Limits</div>
      <div class="card-body">
        @for (c of store.categories(); track c.name) {
          <div class="cat-limit-row">
            <div class="cat-dot" [style.background]="c.color"></div>
            <label class="cat-limit-name" [for]="'cl_' + c.name">{{ c.icon }} {{ c.name }}</label>
            <input class="cat-limit-input" type="number" inputmode="decimal" min="0" step="0.01" [placeholder]="cur.symbol() + '0'"
                   [id]="'cl_' + c.name" [ngModel]="catValues()[c.name]" (ngModelChange)="setCat(c.name, $event)"
                   [disabled]="store.budgetLocked()" />
            @if (store.isCustomCategory(c.name) && !store.budgetLocked()) {
              <button type="button" class="cat-remove" (click)="remove(c.name)" [attr.aria-label]="'Remove ' + c.name">✕</button>
            }
          </div>
        }
        @if (!store.budgetLocked()) {
          <div class="add-cat-block">
            <div class="form-label">Add your own category</div>
            <app-add-category />
          </div>
        }
      </div>
    </div>

    <button class="btn btn-primary" (click)="save()" [disabled]="store.budgetLocked()">💾 Save Budgets</button>

    @if (store.isCurrentMonth() && (store.canManage() || store.bills().length)) { <app-monthly-bills /> }

    <div class="card">
      <div class="card-header">💱 Currency</div>
      <div class="card-body">
        <select class="form-input" aria-label="Currency" [disabled]="!store.canManage()" [value]="cur.code()" (change)="setCurrency($any($event.target).value)">
          @for (c of currencies; track c.code) {
            <option [value]="c.code" [selected]="c.code === cur.code()">{{ c.code }} — {{ c.name }}</option>
          }
        </select>
        <div class="currency-note">
          Used everywhere in the app and in exports. Changing it does not convert amounts you have already entered.
        </div>
      </div>
    </div>
  `,
})
export class BudgetPage {
  protected readonly store = inject(BudgetStore);
  private readonly toast = inject(ToastService);
  protected readonly cur = inject(CurrencyService);
  private readonly family = inject(FamilyService);
  protected readonly currencies = CURRENCIES;

  protected readonly total = signal<number | null>(null);
  protected readonly totalError = signal('');
  private readonly totalBox = viewChild<ElementRef<HTMLInputElement>>('totalBox');
  protected readonly catValues = signal<Record<string, number | null>>({});

  constructor() {
    // Reload the form when the month or the saved budget changes. When only a category was
    // added, keep what the user has typed but not saved yet.
    let lastSig = '';
    effect(() => {
      const { totalBudget, catBudgets } = this.store.budgetInfo().budget;
      const vals: Record<string, number | null> = {};
      this.store.categories().forEach((c) => (vals[c.name] = catBudgets[c.name] || null));
      const saved = Object.entries(catBudgets).filter(([, v]) => v > 0);
      const sig = JSON.stringify([this.store.viewKey(), totalBudget, saved]);
      if (sig !== lastSig) {
        lastSig = sig;
        this.total.set(totalBudget || null);
        this.totalError.set('');
        this.catValues.set(vals);
      } else {
        this.catValues.update((typed) => ({ ...vals, ...typed }));
      }
    });
  }

  protected carriedFrom(): string {
    const src = this.store.budgetInfo().source;
    return src.kind === 'carried' ? monthLabel(src.from) : '';
  }

  protected setCat(name: string, value: number | null): void {
    this.catValues.update((v) => ({ ...v, [name]: value }));
  }

  protected remove(name: string): void {
    if (!confirm(`Remove "${name}" from this month onward?\nEarlier months keep it, with their expenses.`)) return;
    const err = this.store.removeCategory(name);
    this.toast.show(err ?? `Removed "${name}" ✓`, err ? 'err' : 'ok');
  }

  protected setCurrency(code: string): void {
    if (this.store.shared()) this.family.setCurrency(code);
    else this.cur.set(code);
    this.toast.show(`Currency set to ${code} ✓`);
  }

  protected save(): void {
    // The total budget is required and must be more than 0.
    const raw = this.total();
    const totalBudget = Number(raw);
    if (raw === null || String(raw).trim() === '' || !Number.isFinite(totalBudget) || totalBudget <= 0) {
      this.totalError.set('Enter a total monthly budget greater than 0.');
      this.toast.show('Total monthly budget is required', 'err');
      this.totalBox()?.nativeElement.focus();
      return;
    }
    const catBudgets: Record<string, number> = {};
    this.store.categories().forEach((c) => (catBudgets[c.name] = Math.max(0, Number(this.catValues()[c.name]) || 0)));
    this.store.saveBudget({ totalBudget, catBudgets });
    this.toast.show('Budgets saved ✓');
  }
}
