import { Component, inject, output, signal } from '@angular/core';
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
            <p class="family-text">Google emails them the invite. Only the account you enter here gets access.</p>
            <div class="form-row">
              <label class="form-label" for="inviteEmail">Their Google email</label>
              <input class="form-input" id="inviteEmail" name="email" type="email" autocomplete="off" [(ngModel)]="inviteEmail" />
            </div>
            <button class="btn btn-green" [disabled]="busy()">Invite</button>
            <button type="button" class="btn btn-outline family-btn" (click)="share()">📤 Send the link myself</button>
            <p class="login-small">The link alone lets nobody in. Invite their email first.</p>
          </form>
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
  protected readonly busy = signal(false);

  protected invite(): Promise<void> {
    return this.run(async () => {
      await this.family.invitePerson(this.inviteEmail());
      this.inviteEmail.set('');
      this.toast.show('Invite sent ✓');
    });
  }

  protected async share(): Promise<void> {
    const url = this.family.inviteLink();
    try {
      if (navigator.share) await navigator.share({ title: 'Family Budget', text: 'Our family budget. Log in with the Google account I invited:', url });
      else {
        await navigator.clipboard.writeText(url);
        this.toast.show('Link copied ✓');
      }
    } catch (err) {
      // AbortError: the person closed the share menu.
      if ((err as Error).name !== 'AbortError') this.toast.show('Copy failed', 'err');
    }
  }

  protected remove(m: Member): Promise<void> | void {
    if (!confirm(`Remove ${m.name}? They lose access. Their expenses stay.`)) return;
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
