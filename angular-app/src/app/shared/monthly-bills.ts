import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { evalAmount } from '../core/amount-expr';
import { Bill, nextMonth } from '../core/bills';
import { BudgetStore } from '../core/budget.store';
import { CurrencyService } from '../core/currency.service';
import { DEFAULT_CATS, monthLabel } from '../core/models';
import { ToastService } from '../core/toast.service';
import { AmountInput } from './amount-input';

/** Rent, electricity, insurance …: entered once, added to every month. */
@Component({
  selector: 'app-monthly-bills',
  imports: [FormsModule, AmountInput],
  template: `
    <div class="card">
      <div class="card-header">🔁 Monthly expenses</div>
      <div class="card-body">
        <p class="family-text">Rent, electricity, insurance, subscriptions: enter them once. The app adds them to the log every month.</p>
        @for (b of store.bills(); track b.id) {
          <div class="person-row bill-row">
            <span>{{ store.catInfo(b.cat).icon }} {{ b.name }}<br /><small>day {{ b.day }}{{ b.from > store.currentKey ? ' · from ' + month(b.from) : '' }}</small></span>
            <span class="person-side">
              <b>{{ cur.format(b.amount) }}</b>
              @if (store.canManage()) {
                <button type="button" class="family-link" (click)="edit(b)" [attr.aria-label]="'Change ' + b.name">Change</button>
                <button type="button" class="cat-remove" (click)="remove(b)" [attr.aria-label]="'Stop ' + b.name">✕</button>
              }
            </span>
          </div>
        }
        @if (store.bills().length > 1) {
          <div class="person-row bill-row"><b>Total every month</b><b>{{ cur.format(total()) }}</b></div>
        }

        @if (store.canManage()) {
          @if (open()) {
            <div class="add-cat-block">
              <div class="form-row">
                <label class="form-label" for="billName">Name</label>
                <input class="form-input" id="billName" maxlength="40" placeholder="e.g. Rent" autocomplete="off" [(ngModel)]="name" />
              </div>
              <div class="form-row">
                <label class="form-label" for="billCat">Category</label>
                <select class="form-input" id="billCat" [(ngModel)]="cat">
                  @for (c of store.categories(); track c.name) { <option [value]="c.name">{{ c.icon }} {{ c.name }}</option> }
                </select>
              </div>
              <div class="form-row">
                <label class="form-label" for="billAmount">Amount every month ({{ cur.symbol() }})</label>
                <app-amount-input inputId="billAmount" [(value)]="amountText" />
              </div>
              <div class="form-row">
                <label class="form-label" for="billDay">Day of the month</label>
                <select class="form-input" id="billDay" [(ngModel)]="day">
                  @for (d of days; track d) { <option [ngValue]="d">{{ d }}</option> }
                </select>
              </div>
              @if (!editing()) {
                <div class="form-row">
                  <label class="form-label" for="billFrom">Start</label>
                  <select class="form-input" id="billFrom" [(ngModel)]="from">
                    <option [ngValue]="store.currentKey">This month ({{ month(store.currentKey) }})</option>
                    <option [ngValue]="next">Next month, this month is already in the log</option>
                  </select>
                </div>
              } @else {
                <p class="login-small">The change counts from the next month it is added. To change this month, edit it in the Log tab.</p>
              }
              <button type="button" class="btn btn-green family-btn" (click)="save()">{{ editing() ? 'Save change' : 'Add monthly expense' }}</button>
              <button type="button" class="btn btn-outline family-btn" (click)="open.set(false)">Cancel</button>
            </div>
          } @else {
            <button type="button" class="btn btn-outline family-btn" (click)="add()">+ Add a monthly expense</button>
          }
        }
      </div>
    </div>
  `,
})
export class MonthlyBills {
  protected readonly store = inject(BudgetStore);
  protected readonly cur = inject(CurrencyService);
  private readonly toast = inject(ToastService);

  protected readonly days = Array.from({ length: 31 }, (_, i) => i + 1);
  protected readonly next = nextMonth(this.store.currentKey);
  protected readonly month = monthLabel;
  protected readonly total = computed(() => this.store.bills().reduce((sum, b) => sum + Math.round(b.amount * 100), 0) / 100);

  protected readonly open = signal(false);
  protected readonly editing = signal<Bill | null>(null);
  protected readonly name = signal('');
  protected readonly cat = signal(DEFAULT_CATS[0].name);
  protected readonly amountText = signal('');
  protected readonly day = signal(1);
  protected readonly from = signal(this.store.currentKey);

  protected add(): void {
    this.fill(null);
  }

  protected edit(b: Bill): void {
    this.fill(b);
  }

  private fill(b: Bill | null): void {
    this.editing.set(b);
    this.name.set(b?.name ?? '');
    this.cat.set(b?.cat ?? DEFAULT_CATS[0].name);
    this.amountText.set(b ? String(b.amount) : '');
    this.day.set(b?.day ?? 1);
    this.from.set(b?.from ?? this.store.currentKey);
    this.open.set(true);
  }

  protected save(): void {
    const old = this.editing();
    const err = this.store.saveBill({
      ...(old ? { id: old.id } : {}),
      name: this.name(),
      cat: this.cat(),
      amount: evalAmount(this.amountText()) ?? 0,
      day: this.day(),
      from: this.from(),
    });
    if (err) return this.toast.show(err, 'err');
    this.open.set(false);
    this.toast.show(old ? 'Monthly expense changed ✓' : 'Monthly expense added ✓');
  }

  protected remove(b: Bill): void {
    if (!confirm(`Stop adding "${b.name}" from next month?\nWhat is already in the log stays.`)) return;
    if (this.editing()?.id === b.id) this.open.set(false);
    this.store.removeBill(b.id);
    this.toast.show(`"${b.name}" stopped ✓`);
  }
}
