import { Component, computed, effect, inject, signal } from '@angular/core';
import { BudgetStore } from './core/budget.store';
import { FamilyService } from './core/family.service';
import { monthLabel } from './core/models';
import { ToastService } from './core/toast.service';
import { AboutPage } from './pages/about-page';
import { BudgetPage } from './pages/budget-page';
import { FamilyPage } from './pages/family-page';
import { LogPage } from './pages/log-page';
import { SummaryPage } from './pages/summary-page';
import { ExpenseEditor } from './shared/expense-editor';

type Tab = 'budget' | 'summary' | 'log' | 'family' | 'about';

@Component({
  selector: 'app-root',
  imports: [BudgetPage, SummaryPage, LogPage, FamilyPage, AboutPage, ExpenseEditor],
  template: `
    <header class="header">
      <div class="header-top">
        <h1>📊 Family Budget</h1>
        @if (store.readOnly()) { <span class="past-pill">PAST</span> }
      </div>
      <div class="month-nav">
        <button (click)="store.changeMonth(-1)" aria-label="Previous month">&#8592;</button>
        <span>{{ label() }}</span>
        <button (click)="store.changeMonth(1)" [disabled]="store.isCurrentMonth()" aria-label="Next month">&#8594;</button>
      </div>
    </header>

    <main class="pages">
      @switch (shownTab()) {
        @case ('budget') { <app-budget-page class="page" /> }
        @case ('log') { <app-log-page class="page" /> }
        @case ('summary') { <app-summary-page class="page" /> }
        @case ('family') { <app-family-page class="page" /> }
        @case ('about') { <app-about-page class="page" /> }
      }
    </main>

    <nav class="tab-bar">
      @for (t of tabs; track t.id) {
        <button class="tab-btn" [class.active]="shownTab() === t.id" [disabled]="family.blocked() && t.id !== 'family' && t.id !== 'about'" (click)="tab.set(t.id)">
          <span class="ti">{{ t.icon }}</span>{{ t.label }}
        </button>
      }
    </nav>

    <app-expense-editor />

    @if (toast.message(); as m) {
      <div class="toast" [class.err]="m.type === 'err'">{{ m.text }}</div>
    }
  `,
})
export class App {
  protected readonly store = inject(BudgetStore);
  protected readonly family = inject(FamilyService);
  protected readonly toast = inject(ToastService);
  protected readonly tab = signal<Tab>(this.family.connection()?.member ? 'log' : this.family.connection() || this.family.notice() ? 'family' : 'budget');
  /** Until the family's data is open, only the Family and About tabs can be used. */
  protected readonly shownTab = computed<Tab>(() => (this.family.blocked() && this.tab() !== 'about' ? 'family' : this.tab()));
  protected readonly label = computed(() => monthLabel(this.store.viewKey()));
  protected readonly tabs: { id: Tab; icon: string; label: string }[] = [
    { id: 'budget', icon: '⚙️', label: 'Budget' },
    { id: 'log', icon: '🧾', label: 'Log' },
    { id: 'summary', icon: '📈', label: 'Summary' },
    { id: 'family', icon: '👨‍👩‍👧', label: 'Family' },
    { id: 'about', icon: 'ℹ️', label: 'About' },
  ];

  constructor() {
    // An invite link was opened while the app was on another tab: show the join screen.
    effect(() => {
      if (this.family.invited()) this.tab.set('family');
    });
  }
}
