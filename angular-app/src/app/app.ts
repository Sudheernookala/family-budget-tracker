import { Component, computed, effect, inject, signal } from '@angular/core';
import { SwUpdate } from '@angular/service-worker';
import { BudgetStore } from './core/budget.store';
import { FamilyService } from './core/family.service';
import { monthLabel } from './core/models';
import { ToastService } from './core/toast.service';
import { AboutPage } from './pages/about-page';
import { BudgetPage } from './pages/budget-page';
import { FamilyPage } from './pages/family-page';
import { LogPage } from './pages/log-page';
import { LoginPage } from './pages/login-page';
import { SummaryPage } from './pages/summary-page';
import { ExpenseEditor } from './shared/expense-editor';

type Tab = 'budget' | 'summary' | 'log' | 'family' | 'about';

@Component({
  selector: 'app-root',
  imports: [BudgetPage, SummaryPage, LogPage, LoginPage, FamilyPage, AboutPage, ExpenseEditor],
  template: `
    @if (family.needsLogin()) {
      <header class="header"><div class="header-top"><h1>📊 Family Budget</h1></div></header>
      <main class="pages"><app-login-page class="page" /></main>
    } @else {
    <header class="header">
      <div class="header-top">
        <h1>📊 Family Budget</h1>
        @if (family.status() === 'ready') { <span class="role-pill" [class.admin]="family.isOwner()">{{ family.isOwner() ? 'Admin' : 'Member' }}</span> }
        @if (store.readOnly()) { <span class="past-pill">PAST</span> }
      </div>
      <div class="month-nav">
        <button (click)="store.changeMonth(-1)" aria-label="Previous month">&#8592;</button>
        <span>{{ label() }}</span>
        <button (click)="store.changeMonth(1)" [disabled]="store.isCurrentMonth()" aria-label="Next month">&#8594;</button>
      </div>
    </header>

    <main class="pages">
      @if (family.status() === 'ready') {
        @if (family.loginEnded()) {
          <div class="info-banner">Google wants you to log in again.
            @if (family.waiting()) { <b>{{ family.waiting() }} not sent yet.</b> }
            <button class="family-link" (click)="family.login()">Log in</button>
          </div>
        } @else if (family.offline()) {
          <div class="info-banner">No internet. @if (family.waiting()) { {{ family.waiting() }} change(s) will be sent later. }</div>
        }
      }
      @switch (tab()) {
        @case ('budget') { <app-budget-page class="page" /> }
        @case ('log') { <app-log-page class="page" /> }
        @case ('summary') { <app-summary-page class="page" /> }
        @case ('family') { <app-family-page class="page" (openBudget)="tab.set('budget')" /> }
        @case ('about') { <app-about-page class="page" /> }
      }
    </main>

    <nav class="tab-bar">
      @for (t of tabs(); track t.id) {
        <button class="tab-btn" [class.active]="tab() === t.id" (click)="tab.set(t.id)">
          <span class="ti">{{ t.icon }}</span>{{ t.label }}
        </button>
      }
    </nav>

    }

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
  protected readonly tab = signal<Tab>('log');
  protected readonly label = computed(() => monthLabel(this.store.viewKey()));
  protected readonly tabs = computed<{ id: Tab; icon: string; label: string }[]>(() => [
    { id: 'budget', icon: '⚙️', label: 'Budget' },
    { id: 'log', icon: '🧾', label: 'Log' },
    { id: 'summary', icon: '📈', label: 'Summary' },
    { id: 'family', icon: '👨‍👩‍👧', label: this.family.isOwner() ? 'Admin' : 'Family' },
    { id: 'about', icon: 'ℹ️', label: 'About' },
  ]);

  constructor() {
    // After logging in, start on the Log tab. A new admin starts where people are invited.
    effect(() => {
      if (this.family.needsLogin()) this.tab.set('log');
      else if (this.family.justCreated()) {
        this.family.justCreated.set(false);
        this.tab.set('family');
      }
    });
    // Show a new version right away if it is found while the app is opening.
    const opened = Date.now();
    inject(SwUpdate).versionUpdates.subscribe((e) => {
      if (e.type === 'VERSION_READY' && Date.now() - opened < 10000) location.reload();
    });
  }
}
