import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BudgetStore } from '../core/budget.store';
import { FamilyService, Member, friendlyError } from '../core/family.service';
import { ToastService } from '../core/toast.service';
import { SetupGuide } from '../shared/setup-guide';

/** Set up sharing, join with an invite, and manage who is in the family. */
@Component({
  selector: 'app-family-page',
  imports: [FormsModule, SetupGuide],
  template: `
    @if (family.notice()) { <div class="readonly-banner" role="alert">⚠️ {{ family.notice() }}</div> }

    @switch (family.status()) {
      @case ('off') {
        <div class="card">
          <div class="card-header">✉️ I have an invite</div>
          <div class="card-body">
            <p class="family-text">Paste the invite link you got from your family.</p>
            <p class="family-text"><b>On an iPhone:</b> first add this app to your Home Screen, open it from there, and paste the link here. The app and Safari don't share data.</p>
            <input class="form-input" aria-label="Invite link" placeholder="https://…#join=…" autocomplete="off" [(ngModel)]="inviteText" />
            <button class="btn btn-green family-btn" (click)="useInvite()">Join family</button>
          </div>
        </div>

        <app-setup-guide />
      }

      @case ('connecting') { 
        <div class="empty"><div class="empty-text">Connecting to your family…</div></div>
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
            @if (!family.connection()?.member) { <button class="btn btn-outline family-btn" (click)="cancel()">Back to setup</button> }
          </div></div>
        }
      }

      @case ('failed') {
        <div class="card"><div class="card-body">
          <p class="family-text">Could not open the family database. Check your internet connection and try again.</p>
          <button class="btn btn-primary" (click)="reload()">Try again</button>
          <button class="btn btn-outline family-btn" (click)="cancel()">Remove this connection</button>
        </div></div>
      }

      @case ('signedOut') {
        <div class="card">
          <div class="card-header">🔑 {{ isNew() ? 'Create your account' : 'Sign in' }}</div>
          <form class="card-body" (ngSubmit)="signIn()">
            <p class="family-text">
              {{ family.invited() ? 'You were invited to a family.' : 'Sign in to open your family.' }}
              Each person uses their own account. Database: <b>{{ family.connection()?.config?.projectId }}</b>
            </p>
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
            <button class="btn btn-outline" [disabled]="busy()">{{ isNew() ? 'Create account' : 'Sign in' }}</button>
            <button type="button" class="btn btn-outline family-btn" (click)="isNew.set(!isNew())">{{ isNew() ? 'I have an account' : 'I need an account' }}</button>
            @if (!isNew()) { <button type="button" class="btn btn-outline family-btn" (click)="reset()">Forgot password</button> }
            @if (family.connection()?.known) {
              <button type="button" class="btn btn-danger-soft family-btn" (click)="disconnect()">Remove family from this device</button>
            } @else if (!family.connection()?.member) {
              <button type="button" class="btn btn-danger-soft family-btn" (click)="cancel()">Cancel</button>
            }
          </form>
        </div>
      }

      @case ('noFamily') {
        <div class="info-banner">Signed in as {{ family.email() }}.
          <button type="button" class="family-link" (click)="family.switchAccount()">Use another account</button>
        </div>
        @if (family.connection()?.known) {
          <div class="card"><div class="card-body">
            <p class="family-text"><b>This account is not in the family.</b> Use the account you joined with, or ask the owner for an invite link.</p>
            <button class="btn btn-danger-soft" (click)="disconnect()">Remove family from this device</button>
          </div></div>
        } @else {
        <div class="card">
          <div class="card-header">👋 {{ family.invited() ? 'Join the family' : 'Create your family' }}</div>
          <form class="card-body" (ngSubmit)="enter()">
            <div class="form-row">
              <label class="form-label" for="famName">Your name, as the family sees it</label>
              <input class="form-input" id="famName" name="name" maxlength="30" autocomplete="given-name" [(ngModel)]="name" />
            </div>
            @if (!family.invited() && hasDeviceData()) {
              <label class="family-check">
                <input type="checkbox" name="copy" [(ngModel)]="copyData" />
                Copy the budgets and {{ device().expenses.length }} expenses already on this device. Everyone in the family will see them.
              </label>
            }
            <button class="btn btn-green" [disabled]="busy()">{{ family.invited() ? 'Join' : 'Create family' }}</button>
            <button type="button" class="btn btn-danger-soft family-btn" (click)="cancel()">Cancel</button>
          </form>
        </div>
        }
      }

      @case ('ready') {
        <div class="card">
          <div class="card-header">👨‍👩‍👧 Family members</div>
          <div class="card-body">
            @for (m of family.members(); track m.uid) {
              <div class="person-row">
                <span>{{ m.name }}{{ m.uid === family.uid() ? ' (you)' : '' }}{{ m.uid === family.ownerUid() ? ' · owner' : '' }}</span>
                @if (family.isOwner() && m.uid !== family.uid()) {
                  <button class="btn-icon-sm" (click)="remove(m)" [attr.aria-label]="'Remove ' + m.name">Remove</button>
                }
              </div>
            }
          </div>
        </div>

        @if (family.isOwner()) {
          <div class="card">
            <div class="card-header">✉️ Invite someone</div>
            <div class="card-body">
              <p class="family-text">Each link works for <b>one person, once</b>, for 7 days. Send it privately: whoever opens it first can join and see your expenses.</p>
              <button class="btn btn-green" (click)="invite()" [disabled]="busy()">Create invite link</button>
              @if (link()) {
                <input class="form-input family-btn" readonly aria-label="New invite link" [value]="link()" />
                <button class="btn btn-outline family-btn" (click)="share(link(), 'Join our family budget:')">📤 Send link</button>
              }
            </div>
          </div>
        }

        <div class="card">
          <div class="card-header">💻 Use your other devices</div>
          <div class="card-body">
            <p class="family-text">Send this link to <b>yourself</b> and open it once on your laptop, phone or tablet. Then sign in with the same account. It does not let new people in; use an invite for that.</p>
            <button class="btn btn-outline" (click)="share(family.deviceLink(), 'Open our family budget and sign in:')">📤 Send device link</button>
            <button class="btn btn-outline family-btn" (click)="copy(family.deviceLink(), 'Link copied ✓')">📋 Copy device link</button>
          </div>
        </div>

        <div class="card">
          <div class="card-header">📱 This device</div>
          <div class="card-body">
            <p class="family-text">Signed in as <b>{{ family.email() }}</b>. Changes made without internet are sent when you are online again.</p>
            <button class="btn btn-danger-soft" (click)="signOut()" [disabled]="busy()">Sign out on this device</button>
          </div>
        </div>
      }
    }
  `,
})
export class FamilyPage {
  protected readonly family = inject(FamilyService);
  private readonly store = inject(BudgetStore);
  private readonly toast = inject(ToastService);

  protected readonly inviteText = signal('');
  protected readonly email = signal('');
  protected readonly password = signal('');
  protected readonly name = signal('');
  protected readonly isNew = signal(!this.family.connection()?.member && !this.family.connection()?.known);
  protected readonly copyData = signal(false);
  protected readonly link = signal('');
  protected readonly busy = signal(false);
  protected readonly device = computed(() => this.store.deviceData());
  protected readonly hasDeviceData = computed(() => this.device().expenses.length + this.device().months.length > 0);

  protected useInvite(): void {
    const err = this.family.useInvite(this.inviteText());
    if (err) this.toast.show(err, 'err');
  }

  protected signIn(): Promise<void> {
    return this.run(async () => {
      if (!this.email().trim() || !this.password()) throw new Error('Enter your email and password.');
      await this.family.signIn(this.email().trim(), this.password(), this.isNew());
      this.password.set('');
    });
  }

  protected google(): Promise<void> {
    return this.run(() => this.family.signInWithGoogle());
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
      try {
        if (this.family.invited()) await this.family.joinFamily(name);
        else await this.family.createFamily(name, this.copyData());
      } catch (err) {
        if ((err as { code?: string }).code !== 'permission-denied') throw err;
        throw new Error(
          this.family.invited()
            ? 'This invite was already used or has expired. Ask for a new one.'
            : 'Firebase refused this. Publish the security rules first. If a family already exists here, ask its owner for an invite.',
        );
      }
      this.toast.show('Welcome to the family ✓');
    });
  }

  protected invite(): Promise<void> {
    return this.run(async () => this.link.set(await this.family.createInvite()));
  }

  protected async share(url: string, text: string): Promise<void> {
    if (!navigator.share) return this.copy(url, 'Link copied ✓');
    try {
      await navigator.share({ title: 'Family Budget', text, url });
    } catch {
      // The person closed the share menu.
    }
  }

  protected remove(m: Member): Promise<void> | void {
    if (!confirm(`Remove ${m.name}? They lose access. Their expenses stay.`)) return;
    return this.run(() => this.family.removeMember(m.uid));
  }

  protected signOut(): Promise<void> | void {
    if (!confirm('Sign out? Your data stays safe in the family database. Sign in again to see it.')) return;
    return this.run(() => this.family.signOut());
  }

  protected cancel(): void {
    void this.family.cancel();
  }

  protected disconnect(): void {
    if (confirm('Remove the family from this device? To come back you need a device link or an invite link. The data in the family database is not deleted.')) this.cancel();
  }

  protected reload(): void {
    location.reload();
  }

  protected async copy(text: string, done: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.toast.show(done);
    } catch {
      this.toast.show('Copy failed', 'err');
    }
  }

  constructor() {
    effect(() => {
      const name = this.family.accountName();
      if (name && !untracked(this.name)) this.name.set(name);
    });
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
