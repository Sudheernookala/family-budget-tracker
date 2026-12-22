import { Component, computed, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FamilyService, Member, friendlyError } from '../core/family.service';
import { ToastService } from '../core/toast.service';

/** Admin: everything needed to run the family. Member: who is in the family. */
@Component({
  selector: 'app-family-page',
  imports: [FormsModule],
  template: `
    @if (family.notice()) { <div class="readonly-banner" role="alert">⚠️ {{ family.notice() }}</div> }

    @if (family.status() !== 'ready') {
      <div class="card">
        <div class="card-header">👨‍👩‍👧 Share with your family</div>
        <div class="card-body">
          <p class="family-text">You are using the app on this device only. Log in to share a budget with your family.</p>
          <button class="btn btn-primary" (click)="family.useAlone(false)">Log in or create a family</button>
        </div>
      </div>
    } @else {
      <div class="card">
        <div class="card-header">👨‍👩‍👧 {{ family.isOwner() ? 'Manage family members' : 'Who is in the family' }}</div>
        <div class="card-body">
          @for (m of family.members(); track m.email) {
            <div class="person-row">
              <span>{{ m.name }}{{ m.email === family.email() ? ' (you)' : '' }}</span>
              <span class="person-side">
                <span class="role-pill" [class.admin]="m.admin">{{ m.admin ? 'Admin' : m.joined ? 'Member' : 'Invited' }}</span>
                @if (family.isOwner() && !m.joined) {
                  <button class="family-link" (click)="sendTo.set(m.email)">Send link</button>
                }
                @if (family.isOwner() && !m.admin) {
                  <button class="btn-icon-sm" (click)="remove(m)" [disabled]="busy()" [attr.aria-label]="'Remove ' + m.name">Remove</button>
                }
              </span>
            </div>
          }
        </div>
      </div>

      @if (family.isOwner()) {
        <div class="card">
          <div class="card-header">✉️ Invite someone</div>
          <form class="card-body" (ngSubmit)="invite()">
            <p class="family-text">Enter their Google email, then send them the link to join. Only that account can join.</p>
            <div class="form-row">
              <label class="form-label" for="inviteEmail">Their Google email</label>
              <input class="form-input" id="inviteEmail" name="email" type="email" autocomplete="off" [(ngModel)]="inviteEmail" />
            </div>
            <button class="btn btn-green" [disabled]="busy()">Invite</button>
          </form>
          @if (sendTo(); as to) {
            <div class="card-body send-link" role="status">
              <p class="family-text"><b>{{ to }} can join now.</b> Send them the link to the app:</p>
              <a class="btn btn-primary sheet-link" [href]="mailLink()">✉️ Send by email</a>
              <a class="btn btn-outline sheet-link family-btn" [href]="whatsAppLink()" target="_blank" rel="noopener">💬 Send by WhatsApp</a>
              <button class="btn btn-outline family-btn" (click)="copy()">📋 Copy link</button>
              <p class="login-small">They open the link, log in with <b>{{ to }}</b> and select the family sheet once. After that they only log in.</p>
            </div>
          }
        </div>

        <div class="card">
          <div class="card-header">⚙️ Budget settings</div>
          <div class="card-body">
            <p class="family-text">Only you can change the monthly budget, the categories and the currency.</p>
            <button class="btn btn-outline" (click)="openBudget.emit()">Open budget settings</button>
          </div>
        </div>
      }

      <div class="card">
        <div class="card-header">📄 The family sheet</div>
        <div class="card-body">
          <p class="family-text">All expenses are in one Google sheet in the admin's Drive. You can look at them there. <b>Make changes in the app</b>, not in the sheet.</p>
          <a class="btn btn-outline sheet-link" [href]="family.sheetLink()" target="_blank" rel="noopener">Open in Google Sheets</a>
        </div>
      </div>

      <div class="card">
        <div class="card-header">👤 Your account</div>
        <div class="card-body">
          <p class="family-text">Logged in as <b>{{ family.email() }}</b>. On another phone or computer, open the app and log in with the same account.</p>
          <button class="btn btn-danger-soft" (click)="logOut()">Log out</button>
        </div>
      </div>
    }
  `,
})
export class FamilyPage {
  protected readonly family = inject(FamilyService);
  private readonly toast = inject(ToastService);
  readonly openBudget = output<void>();

  protected readonly inviteEmail = signal('');
  /** The invited person to send the link to. */
  protected readonly sendTo = signal('');
  private readonly message = computed(
    () =>
      `Hi! ${this.family.session()?.name} invites you to our Family Budget app.\n\n` +
      `1. Open this link in Chrome or Safari:\n${this.family.inviteLink()}\n\n` +
      `2. Log in with this Google account: ${this.sendTo()}\n` +
      `3. Tap "Select the family sheet" and pick the sheet. You do this only once.`,
  );
  protected readonly mailLink = computed(
    () => `mailto:${encodeURIComponent(this.sendTo())}?subject=${encodeURIComponent('Join our Family Budget')}&body=${encodeURIComponent(this.message().replace(/\n/g, '\r\n'))}`,
  );
  protected readonly whatsAppLink = computed(() => `https://wa.me/?text=${encodeURIComponent(this.message())}`);
  protected readonly busy = signal(false);

  protected invite(): Promise<void> {
    return this.run(async () => {
      this.sendTo.set(await this.family.invitePerson(this.inviteEmail()));
      this.inviteEmail.set('');
    });
  }

  protected async copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.family.inviteLink());
      this.toast.show('Link copied ✓');
    } catch {
      this.toast.show('Copy failed', 'err');
    }
  }

  protected remove(m: Member): Promise<void> | void {
    if (!confirm(`Remove ${m.name}? They lose access. Their expenses stay.`)) return;
    if (this.sendTo() === m.email) this.sendTo.set('');
    return this.run(() => this.family.removeMember(m.email));
  }

  protected logOut(): void {
    const n = this.family.waiting();
    const text = n
      ? `${n} change${n > 1 ? 's are' : ' is'} not in the family sheet yet and will be LOST if you log out now. Log out anyway?`
      : 'Log out? Your data stays safe in the family sheet. Log in again to see it.';
    if (confirm(text)) this.family.logOut();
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
