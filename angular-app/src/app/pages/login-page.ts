import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BudgetStore } from '../core/budget.store';
import { FamilyService, friendlyError } from '../core/family.service';
import { ToastService } from '../core/toast.service';
import { SetupGuide, savedSetupStep } from '../shared/setup-guide';

/** What people see until they are in their family. It always opens on the login form. */
@Component({
  selector: 'app-login-page',
  imports: [FormsModule, SetupGuide],
  template: `
    @if (family.notice()) { <div class="readonly-banner" role="alert">⚠️ {{ family.notice() }}</div> }

    @switch (screen()) {
      @case ('login') {
        <div class="card">
          <form class="card-body login" (ngSubmit)="signIn()">
            <h2 class="login-title">{{ isNew() ? 'Create your account' : 'Log in' }}</h2>
            @if (family.invited()) {
              <p class="family-text">🎉 You are invited to a family. Log in or create an account to join.</p>
            } @else {
              <p class="family-text">See and share your family's budget.</p>
            }
            <button type="button" class="btn btn-primary" (click)="google()" [disabled]="busy()">Continue with Google</button>
            <div class="family-or">or use email and password</div>
            <div class="form-row">
              <label class="form-label" for="famEmail">Email</label>
              <input class="form-input" id="famEmail" name="email" type="email" autocomplete="username" [(ngModel)]="email" />
            </div>
            <div class="form-row">
              <label class="form-label" for="famPass">Password</label>
              <input class="form-input" id="famPass" name="password" type="password" [attr.autocomplete]="isNew() ? 'new-password' : 'current-password'" [(ngModel)]="password" />
            </div>
            <button class="btn btn-outline" [disabled]="busy()">{{ isNew() ? 'Create account' : 'Log in' }}</button>
            <div class="login-links">
              <button type="button" class="family-link" (click)="isNew.set(!isNew())">{{ isNew() ? 'I have an account' : 'Create an account' }}</button>
              @if (!isNew() && family.connection()) { <button type="button" class="family-link" (click)="reset()">Forgot password</button> }
            </div>
          </form>
        </div>
        <div class="login-links login-more">
          @if (family.connection()) {
            <button type="button" class="family-link" (click)="disconnect()">Use a different family</button>
          } @else {
            <button type="button" class="family-link" (click)="view.set('setup')">{{ setupStep ? 'Continue creating a family (step ' + setupStep + ' of 5)' : 'Create a new family' }}</button>
            <button type="button" class="family-link" (click)="family.useAlone(true)">Use without a family, on this device only</button>
          }
        </div>
      }

      @case ('link') {
        <div class="card">
          <div class="card-body login">
            <h2 class="login-title">Which family?</h2>
            <p class="family-text">{{ family.isDefault() ? 'Paste the link of the other family.' : "This device doesn't know your family yet. Paste the link you got from your family." }} <b>You do this only once on this device.</b></p>
            <input class="form-input" aria-label="Family link" placeholder="https://…#join=…" autocomplete="off" [(ngModel)]="linkText" (keydown.enter)="useLink()" />
            <button class="btn btn-primary family-btn" (click)="useLink()">Continue</button>
            <details class="setup-help"><summary>Where do I find the link?</summary>
              <ul>
                <li><b>Already in the family?</b> On a device where you are logged in, open the <b>Family</b> or <b>Admin</b> tab and tap <b>Send device link</b>.</li>
                <li><b>New to the family?</b> Ask the family admin for an invite link.</li>
                <li><b>Are you the admin, and logged in nowhere?</b> Paste the <code>firebaseConfig</code> from your Firebase project settings instead.</li>
              </ul>
            </details>
            @if (family.isDefault()) { <button type="button" class="btn btn-outline family-btn" (click)="view.set('setup')">Create a new family</button> }
            <button type="button" class="btn btn-outline family-btn" (click)="view.set('login')">← Back</button>
          </div>
        </div>
      }

      @case ('setup') {
        <button type="button" class="btn btn-outline" (click)="view.set('login')">← Back to login</button>
        <app-setup-guide />
      }

      @case ('connecting') {
        <div class="empty"><div class="empty-icon">👨‍👩‍👧</div><div class="empty-text">Opening your family…</div></div>
        @if (family.slow()) {
          <div class="card"><div class="card-body about-text">
            <p><b>This is taking longer than usual.</b> Please check:</p>
            <ul>
              <li>You have an internet connection.</li>
              @if (!family.connection()?.member) {
                <li>The <b>Firestore</b> database exists (not only a Realtime Database), and its ID is <code>(default)</code>.</li>
                <li>If you made the database just now, wait a minute.</li>
              }
            </ul>
            <button class="btn btn-primary family-btn" (click)="reload()">Try again</button>
            @if (!family.connection()?.member) { <button class="btn btn-outline family-btn" (click)="cancel()">Start over</button> }
          </div></div>
        }
      }

      @case ('failed') {
        <div class="card"><div class="card-body">
          <p class="family-text">Could not open the family database. Check your internet connection and try again.</p>
          <button class="btn btn-primary" (click)="reload()">Try again</button>
          <button class="btn btn-outline family-btn" (click)="disconnect()">Use a different family</button>
        </div></div>
      }

      @case ('noFamily') {
        <div class="info-banner">Logged in as {{ family.email() }}.
          <button type="button" class="family-link" (click)="family.switchAccount()">Use another account</button>
        </div>
        @if (family.connection()?.known) {
          <div class="card"><div class="card-body">
            <p class="family-text"><b>This account is not in the family.</b> Use the account you joined with, or ask the family admin for an invite link.</p>
            <button class="btn btn-outline" (click)="disconnect()">Use a different family</button>
          </div></div>
        } @else {
          <div class="card">
            <form class="card-body login" (ngSubmit)="enter()">
              <h2 class="login-title">{{ family.invited() ? 'Join the family' : 'Create your family' }}</h2>
              @if (!family.invited()) { <p class="family-text">You will be the <b>admin</b>: you invite people and set the budget.</p> }
              <div class="form-row">
                <label class="form-label" for="famName">Your name, as the family sees it</label>
                <input class="form-input" id="famName" name="name" maxlength="30" autocomplete="given-name" [(ngModel)]="name" />
              </div>
              @if (!family.invited() && hasDeviceData()) {
                <label class="family-check">
                  <input type="checkbox" name="copy" [(ngModel)]="copyData" />
                  Copy the budgets and expenses already on this device ({{ device().expenses.length }}). Everyone in the family will see them.
                </label>
              }
              <button class="btn btn-green" [disabled]="busy()">{{ family.invited() ? 'Join' : 'Create family' }}</button>
              <button type="button" class="btn btn-outline family-btn" (click)="cancel()">Cancel</button>
            </form>
          </div>
        }
      }
    }
  `,
})
export class LoginPage {
  protected readonly family = inject(FamilyService);
  private readonly store = inject(BudgetStore);
  private readonly toast = inject(ToastService);

  /** The person can leave the login form to choose or create another family. */
  protected readonly view = signal<'login' | 'link' | 'setup'>('login');
  protected readonly screen = computed(() => {
    const status = this.family.status();
    if (status === 'off' || (this.view() !== 'login' && status !== 'connecting')) return this.view();
    return status === 'signedOut' ? 'login' : status;
  });
  protected readonly setupStep = savedSetupStep();
  protected readonly linkText = signal('');
  protected readonly email = signal('');
  protected readonly password = signal('');
  protected readonly name = signal('');
  protected readonly isNew = signal(false);
  protected readonly copyData = signal(false);
  protected readonly busy = signal(false);
  protected readonly device = computed(() => this.store.deviceData());
  protected readonly hasDeviceData = computed(() => this.device().expenses.length + this.device().months.length > 0);

  constructor() {
    // New families and invited people usually have no account yet.
    effect(() => {
      const c = this.family.connection();
      if (c) this.isNew.set(!c.member && !c.known);
      this.view.set('login'); // a family was just chosen: continue with logging in
    });
    effect(() => {
      const name = this.family.accountName();
      if (name && !untracked(this.name)) this.name.set(name);
    });
  }

  protected google(): Promise<void> | void {
    if (!this.family.connection()) return this.view.set('link');
    return this.run(() => this.family.signInWithGoogle());
  }

  protected signIn(): Promise<void> | void {
    if (!this.family.connection()) return this.view.set('link');
    return this.run(async () => {
      if (!this.email().trim() || !this.password()) throw new Error('Enter your email and password.');
      await this.family.signIn(this.email().trim(), this.password(), this.isNew());
      this.password.set('');
    });
  }

  protected useLink(): void {
    this.family.notice.set('');
    const err = this.family.useLink(this.linkText());
    if (err) return this.family.notice.set(err);
    this.view.set('login');
    this.toast.show('Family found ✓ Now log in');
  }

  protected reset(): Promise<void> {
    return this.run(async () => {
      if (!this.email().trim()) throw new Error('Enter your email first.');
      await this.family.resetPassword(this.email().trim());
      this.toast.show('Check your email for a reset link');
    });
  }

  protected enter(): Promise<void> {
    return this.run(async () => {
      const name = this.name().trim();
      if (!name) throw new Error('Enter your name.');
      const invited = this.family.invited();
      try {
        if (invited) await this.family.joinFamily(name);
        else await this.family.createFamily(name, this.copyData());
      } catch (err) {
        if ((err as { code?: string }).code !== 'permission-denied') throw err;
        throw new Error(
          invited
            ? 'This invite was already used or has expired. Ask for a new one.'
            : 'Firebase refused this. Publish the security rules first. If a family already exists here, ask its admin for an invite.',
        );
      }
      this.toast.show('Welcome to the family ✓');
    });
  }

  protected disconnect(): void {
    if (this.family.isDefault()) return this.view.set('link');
    if (confirm('Use a different family on this device? To come back you need a device link or an invite link. Nothing in the family database is deleted.')) this.cancel();
  }

  protected cancel(): void {
    void this.family.cancel();
  }

  protected reload(): void {
    location.reload();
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
