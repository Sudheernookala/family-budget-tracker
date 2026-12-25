import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BudgetStore } from '../core/budget.store';
import { FamilyService, friendlyError } from '../core/family.service';
import { ToastService } from '../core/toast.service';

/** What people see until they are in their family. */
@Component({
  selector: 'app-login-page',
  imports: [FormsModule],
  template: `
    @if (family.notice()) { <div class="readonly-banner" role="alert">⚠️ {{ family.notice() }}</div> }

    @switch (family.status()) {
      @case ('signedOut') {
        <div class="card">
          <div class="card-body login">
            <h2 class="login-title">Log in</h2>
            <p class="family-text">
              {{ family.invite() ? '🎉 You are invited to a family. Log in with the Google account that got the invite.' : "See and share your family's budget." }}
            </p>
            <button class="btn btn-primary" (click)="family.login()" [disabled]="!family.configured">Continue with Google</button>
            @if (!family.configured) { <p class="family-text family-btn">Google login is not set up in this app yet. See GOOGLE-SETUP.md.</p> }
            <p class="login-small">Your expenses are kept in a Google sheet in your family's own Google Drive. The app can only open that sheet, not your other files. <a href="privacy.html">Privacy policy</a> · <a href="home.html">About the app</a></p>
          </div>
        </div>
        <div class="login-links login-more">
          <button class="family-link" (click)="family.useAlone(true)">Use without a family, on this device only</button>
        </div>
      }

      @case ('connecting') {
        <div class="empty"><div class="empty-icon">👨‍👩‍👧</div><div class="empty-text">Opening your family…</div></div>
      }

      @case ('failed') {
        <div class="card"><div class="card-body">
          <p class="family-text">Your family could not be opened.</p>
          <button class="btn btn-primary" (click)="retry()">Try again</button>
          <button class="btn btn-outline family-btn" (click)="family.logOut()">Log out</button>
        </div></div>
      }

      @case ('choose') {
        <div class="card"><div class="card-body login">
          <h2 class="login-title">Which family do you want to open?</h2>
          @for (f of family.families(); track f.id) {
            <button class="btn btn-outline family-btn" (click)="choose(f.id)" [disabled]="busy()">{{ f.name }}{{ f.owner ? ' · by ' + f.owner : '' }}</button>
          }
        </div></div>
      }

      @case ('noFamily') {
        <div class="info-banner">Logged in as {{ family.email() }}.
          <button class="family-link" (click)="family.logOut()">Use another account</button>
        </div>
        <div class="card">
          <form class="card-body login" (ngSubmit)="joining() ? join() : create()">
            <h2 class="login-title">{{ joining() ? 'Join your family' : 'Create your family' }}</h2>
            @if (joining()) {
              <p class="family-text">Google now shows the family sheet. Tap it, then tap <b>Select</b>. You do this only once.</p>
            } @else {
              <p class="family-text">You will be the <b>admin</b>: you invite people and set the budget. The app makes one Google sheet in your Drive.</p>
            }
            <div class="form-row">
              <label class="form-label" for="famName">Your name, as the family sees it</label>
              <input class="form-input" id="famName" name="name" maxlength="30" autocomplete="given-name" [(ngModel)]="name" />
            </div>
            @if (!joining() && hasDeviceData()) {
              <label class="family-check">
                <input type="checkbox" name="copy" [(ngModel)]="copyData" />
                Copy the budgets and expenses already on this device ({{ device().expenses.length }}). Everyone in the family will see them.
              </label>
            }
            <button class="btn btn-green" [disabled]="busy()">{{ joining() ? 'Select the family sheet' : 'Create family' }}</button>
          </form>
        </div>
        <div class="login-links login-more">
          <button class="family-link" (click)="switch()">{{ joining() ? 'Create a new family instead' : 'Someone invited me to their family' }}</button>
        </div>
      }
    }
  `,
})
export class LoginPage {
  protected readonly family = inject(FamilyService);
  private readonly store = inject(BudgetStore);
  private readonly toast = inject(ToastService);

  private readonly wantsToJoin = signal(false);
  protected readonly joining = computed(() => !!this.family.invite() || this.wantsToJoin());
  protected readonly name = signal('');
  protected readonly copyData = signal(false);
  protected readonly busy = signal(false);
  protected readonly device = computed(() => this.store.deviceData());
  protected readonly hasDeviceData = computed(() => this.device().expenses.length + this.device().months.length > 0);

  constructor() {
    effect(() => {
      const name = this.family.session()?.name;
      if (name && !untracked(this.name)) this.name.set(name);
    });
  }

  protected switch(): void {
    this.wantsToJoin.set(!this.joining());
    this.family.clearInvite();
  }

  protected create(): Promise<void> {
    return this.run(async () => {
      await this.family.createFamily(this.checkedName(), this.copyData());
      this.toast.show('Your family is ready ✓');
    });
  }

  protected join(): Promise<void> {
    return this.run(async () => {
      if (await this.family.joinFamily(this.checkedName())) this.toast.show('Welcome to the family ✓');
      else throw new Error('No sheet was selected. If Google showed no sheet, check that you are logged in with the account that got the invite.');
    });
  }

  protected choose(id: string): Promise<void> {
    return this.run(() => this.family.choose(id));
  }

  protected retry(): void {
    location.reload();
  }

  private checkedName(): string {
    const name = this.name().trim();
    if (!name) throw new Error('Enter your name.');
    return name;
  }

  private async run(job: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.family.notice.set('');
    try {
      await job();
    } catch (err) {
      this.family.notice.set(friendlyError(err));
    } finally {
      this.busy.set(false);
    }
  }
}
