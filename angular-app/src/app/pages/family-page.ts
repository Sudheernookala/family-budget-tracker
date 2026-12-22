import { Component, inject, output, signal } from '@angular/core';
import { FamilyService, Member, friendlyError } from '../core/family.service';
import { ToastService } from '../core/toast.service';

/** Admin: everything needed to run the family. Member: who is in the family. */
@Component({
  selector: 'app-family-page',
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
          @for (m of family.members(); track m.uid) {
            <div class="person-row">
              <span>{{ m.name }}{{ m.uid === family.uid() ? ' (you)' : '' }}</span>
              <span class="person-side">
                <span class="role-pill" [class.admin]="m.uid === family.ownerUid()">{{ m.uid === family.ownerUid() ? 'Admin' : 'Member' }}</span>
                @if (family.isOwner() && m.uid !== family.uid()) {
                  <button class="btn-icon-sm" (click)="remove(m)" [attr.aria-label]="'Remove ' + m.name">Remove</button>
                }
              </span>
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

        <div class="card">
          <div class="card-header">⚙️ Budget settings</div>
          <div class="card-body">
            <p class="family-text">Only you can change the monthly budget, the categories and the currency.</p>
            <button class="btn btn-outline" (click)="openBudget.emit()">Open budget settings</button>
          </div>
        </div>
      }

      <div class="card">
        <div class="card-header">🔗 Your family's link to the app</div>
        <div class="card-body">
          <p class="family-text">Everyone who is already in the family opens the app with this link, on any phone, laptop or tablet, and only has to log in. <b>Save it as a bookmark or on the Home Screen.</b> It does not let new people in.</p>
          <button class="btn btn-outline" (click)="share(family.familyLink(), 'Our family budget. Open this link and log in:')">📤 Send family link</button>
          <button class="btn btn-outline family-btn" (click)="copy(family.familyLink(), 'Link copied ✓')">📋 Copy family link</button>
        </div>
      </div>

      <div class="card">
        <div class="card-header">👤 Your account</div>
        <div class="card-body">
          <p class="family-text">Logged in as <b>{{ family.email() }}</b>. You stay logged in when you close the app.</p>
          <button class="btn btn-danger-soft" (click)="logOut()" [disabled]="busy()">Log out</button>
        </div>
      </div>
    }
  `,
})
export class FamilyPage {
  protected readonly family = inject(FamilyService);
  private readonly toast = inject(ToastService);
  readonly openBudget = output<void>();

  protected readonly link = signal('');
  protected readonly busy = signal(false);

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

  protected logOut(): Promise<void> | void {
    if (!confirm('Log out? Your data stays safe in the family database. Log in again to see it.')) return;
    return this.run(() => this.family.signOut());
  }

  protected async copy(text: string, done: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.toast.show(done);
    } catch {
      this.toast.show('Copy failed', 'err');
    }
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
